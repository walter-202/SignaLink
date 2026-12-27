"use client";
import {lazy,Suspense,useState,useEffect,useRef} from "react";
import {Hand,Users,MapPin,Clapperboard,Search,RefreshCw,ArrowRight} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import {comparison} from "./training-models";
import {readVersion} from "./version-reader";
import Learning from "./TrainingLearning";
import "./training.css";
import Distillation from "./Distillation";
import type {OpenRequest} from "./training-requests";
import TrainingNeural from "./TrainingNeural";

type Row={gloss:string;region:string;participant:string;split:string;sha256:string;variant:string|null};
type Data={version:number;synthetic:boolean;samples:Row[]};
const colors:Record<string,string>={CB:"#047c74",LP:"#5276be",SC:"#c47935",OR:"#6a54ac",PT:"#c45269",CH:"#397998",TJ:"#48605e",BE:"#567632",PD:"#935778",BO:"#577184"};
const takes=(n:number)=>n+(n===1?" toma":" tomas");
const regions:Record<string,string>={LP:"La Paz",CB:"Cochabamba",SC:"Santa Cruz",OR:"Oruro",PT:"Potosí",CH:"Chuquisaca",TJ:"Tarija",BE:"Beni",PD:"Pando",BO:"Sin departamento"};
const groups:Record<string,string>={train:"Entrenamiento",validation:"Validación",test:"Prueba"};
const Bank = lazy(()=>import("./TrainingBank"));
const DialogueLab = lazy(()=>import("./TrainingDialogue"));
const sections=["Cobertura","Participantes","Variantes","Modelos","Aprendizaje","Red neuronal","Rendimiento","Banco LSB","Diálogos"];
const distinct=(rows:Row[],key:keyof Row)=>Array.from(new Set(rows.map(r=>r[key]).filter((x):x is string=>!!x))).sort();
const fold=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const fmt=(x:number)=>x.toLocaleString("es-BO",{maximumFractionDigits:1})+" %";
const title=(s:string)=>s[0]+s.slice(1).toLocaleLowerCase("es");
function Summary({rows}:{rows:Row[]}){
 const stats=[
  ["signs","Señas",distinct(rows,"gloss").length,Hand],
  ["people","Participantes",distinct(rows,"participant").length,Users],
  ["regions","Departamentos",distinct(rows,"region").filter(r=>r!=="BO").length,MapPin],
  ["samples","Tomas",rows.length,Clapperboard]
 ] as const;
 return <div className="tr-stats">{stats.map(([key,label,value,Icon])=>
  <div key={key}><span><Icon size={19}/></span><div>{label}<strong data-testid={"k-"+key}>{value}</strong></div></div>)}</div>;
}
function grouped(rows:Row[],key:"gloss"|"participant"){
 const map=new Map<string,Row[]>();
 for(const row of rows){
  const id=row[key],group=map.get(id);
  if(group)group.push(row);else map.set(id,[row]);
 }
 return [...map.entries()].sort(([a],[b])=>a.localeCompare(b,"es"));
}
function Coverage({rows,goal,setGoal}:{rows:Row[];goal:number;setGoal:(n:number)=>void}){
 const signs=grouped(rows,"gloss").map(([g,matches])=>{
   return {g,n:matches.length,people:distinct(matches,"participant").length};
 }).sort((a,b)=>a.n-b.n||a.g.localeCompare(b.g,"es"));
 const missing=signs.reduce((k,s)=>k+Math.max(0,goal-s.n),0);
 return <div className="tr-columns">
 <section><div className="tr-line"><h2>Cobertura por seña</h2>
  <select aria-label="Meta de tomas" value={goal} onChange={e=>setGoal(+e.target.value)}>
   {[5,10,20,50].map(n=><option key={n} value={n}>Meta de {n} tomas</option>)}</select></div>
 <div className="tr-table tr-head"><span>Glosa</span><span>Personas</span><span>Tomas</span><span>Avance</span></div>
 {signs.map(({g,n,people})=><div key={g} className="tr-table">
  <strong>{title(g)}</strong><span>{people}</span><span>{n}</span>
  <div className="tr-progress"><div><i style={{width:Math.min(100,100*n/goal)+"%"}}/></div><b>{Math.min(100,Math.round(100*n/goal))}%</b></div>
 </div>)}
 <div className="tr-note">{missing?(missing===1?"Falta ":"Faltan ")+takes(missing)+" para alcanzar la meta en las señas visibles.":"Todas las señas visibles alcanzan la meta."} La meta es de planificación.</div>
 </section>
 <section><h2>Distribución regional</h2><em>Tomas por departamento</em>
 {distinct(rows,"region").map(reg=>{
  const n=rows.filter(x=>x.region===reg).length;
  return <div key={reg} className="tr-dist"><div className="tr-line"><strong>{regions[reg]}</strong><span>{n} · {fmt(100*n/rows.length)}</span></div>
  <div className="tr-track"><i style={{width:(100*n/rows.length)+"%",background:colors[reg]}}/></div></div>;
 })}
 <hr/><h3>Grupos del dataset</h3>
 {Object.entries(groups).map(([k,label])=><div className="tr-line tr-group" key={k}><span>{label}</span><strong>{takes(rows.filter(s=>s.split===k).length)}</strong></div>)}
 </section></div>;
}
function Signers({rows}:{rows:Row[]}){
 const [size,more]=useState(50);
 const people=grouped(rows,"participant");
 return <section><h2>Participantes</h2><em>Códigos seudónimos del estudio · Cada persona debe pertenecer a un solo grupo.</em>
 <div className="tr-people tr-head"><span>Código</span><span>Señas</span><span>Tomas</span><span>Grupo</span></div>
 {people.slice(0,size).map(([id,r])=>{
  return <div className="tr-people" key={id} data-testid="signer"><strong>{id}</strong><span>{distinct(r,"gloss").length}</span><span>{r.length}</span>
  <b>{distinct(r,"split").length===1?groups[r[0].split]:"Revisar cruce"}</b></div>;
 })}
 {size<people.length&&<button onClick={()=>more(n=>n+50)}>Ver más participantes</button>}</section>;
}
function LabelEditor({row,version,refresh}:{row:Row;version:number;refresh:()=>void}){
 const [label,set]=useState(row.variant||""),[status,msg]=useState("");
 async function save(){
  msg("Guardando…");
  try{
   const {error}=await createClient().rpc("studio_tag_variant",{p_version:version,p_sha:row.sha256,p_previous:row.variant,p_variant:label.trim()});
   if(error)throw error;
   refresh();
  }catch{msg("No se guardó. Actualiza y vuelve a comprobar la toma.")}
 }
 return <div className="tr-editor"><label>{row.participant} · {row.sha256.slice(0,8)}
 <input value={label} placeholder="Sin clasificar" maxLength={32} onChange={e=>set(e.target.value)}/></label>
 <button disabled={label.trim()===(row.variant||"")||status==="Guardando…"} onClick={save}>Guardar</button>
 {status&&<em role="status">{status}</em>}</div>;
}
function Variants({rows,version,refresh}:{rows:Row[];version:number;refresh:()=>void}){
 const [open,setOpen]=useState<Set<string>>(()=>new Set());
 const [limits,expand]=useState<Record<string,number>>({});
 return <section data-testid="variants"><h2>Variantes regionales</h2>
 <em>Abre una seña para registrar una variante ya revisada. El departamento indica procedencia. La etiqueta se guarda aparte para esta versión.</em>
 {grouped(rows,"gloss").map(([g,matches])=>{
  const labels=distinct(matches,"variant");
  return <details key={g} open={open.has(g)} onToggle={e=>{
   const visible=e.currentTarget.open;
   setOpen(prev=>{
    if(visible===prev.has(g))return prev;
    const next=new Set(prev);
    if(visible)next.add(g);else next.delete(g);
    return next;
   });
  }}><summary>{title(g)} · {labels.length} {labels.length===1?"variante":"variantes"}</summary>
  {open.has(g)&&distinct(matches,"region").map(reg=>{
    const local=matches.filter(s=>s.region===reg),key=reg+"/"+g,size=limits[key]??25;
    return <div key={reg}><h3>{regions[reg]} · {takes(local.length)}</h3>
    {reg!=="BO"?local.slice(0,size).map(r=><LabelEditor key={r.sha256} row={r} version={version} refresh={refresh}/>):<em>Falta el departamento de la toma.</em>}
    {reg!=="BO"&&local.length>size&&<button onClick={()=>expand(prev=>({...prev,[key]:size+25}))}>Ver más tomas</button>}</div>;
  })}</details>;
 })}
 <div className="tr-note">Para retirar una etiqueta, deja el campo vacío y guarda. No incluyas nombres ni documentos.</div></section>;
}
function Models({data}:{data:Data}){
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 const [progress,showProgress]=useState(0);
 const [result,set]=useState<ReturnType<ReturnType<typeof comparison>["finish"]>>(),[busy,lock]=useState(false),[error,warn]=useState(false);
 async function compare(){
  lock(true);warn(false);set(undefined);
  try{
   const controller=new AbortController();
   active.current=controller;
   const run=comparison();
   let n=0;
   showProgress(0);
   await readVersion({version:data.version,synthetic:data.synthetic,expected:data.samples.length},batch=>{
     run.append(batch);
     showProgress(n+=batch.length);
   },controller.signal);
   set(run.finish());
  }catch{warn(true)}finally{lock(false)}
 }
 return <section><div className="tr-line"><div><small>Dataset v{data.version} · LSB</small><h2>Comparación de modelos</h2></div>
 <button className="primary" disabled={busy} onClick={compare}>{busy?"Calculando…":"Comparar modelos"} <ArrowRight size={16}/></button></div>
 <p>Compara clasificadores de referencia con las mismas personas de prueba. El cálculo se realiza en este navegador y no modifica el modelo activo.</p>
 {busy&&<p role="status">Procesando {progress} de {data.samples.length} tomas</p>}
 {error&&<p role="alert">No se pudo leer la versión. Actualiza el panel.</p>}
 {result?.error?<div className="tr-note">{result.error}</div>:result&&<div data-testid="results">
 <em>{result.classes} señas · {result.train} tomas de entrenamiento · {result.test} de prueba</em>
 <div className="tr-score tr-head"><span>Clasificador</span><span>Exactitud</span><span>F1 macro</span></div>
 {result.results.map(r=><div data-testid={r.name==="Centroide temporal"?"temporal-score":"model-score"} className="tr-score" key={r.name}><strong>{r.name}</strong><b>{fmt(r.accuracy)}</b><b>{fmt(r.f1)}</b></div>)}
 {result.limited&&<p>Se omitió vecino más cercano por el costo de las comparaciones.</p>}
 {result.legacy>0&&<p>{result.legacy} tomas sin reloj usan el orden de los cuadros.</p>}
 </div>}
 <div className="tr-note">{data.synthetic?"Simulación con datos artificiales. Estas cifras no miden el reconocimiento de LSB. ":""}El centroide temporal añade el cambio entre la primera y la segunda mitad de la toma a los 138 promedios. La exactitud cuenta aciertos y F1 macro da el mismo peso a cada seña.</div></section>;
}
export default function Training({open}:{open?:OpenRequest}){
 const [versions,list]=useState<number[]>([]),[version,pick]=useState(0),[data,set]=useState<Data>();
 const [pilotOnly,requirePilot]=useState(false);
 const [section,show]=useState(sections[0]),[reg,filter]=useState("all"),[search,find]=useState(""),[goal,target]=useState(10);
 const [reload,tick]=useState(0),[error,warn]=useState(false),[empty,none]=useState(false);
 useEffect(()=>{
  let live=true;
  async function read(){
   warn(false);none(false);set(undefined);
   const db=createClient();
   const v=await db.from("studio_versions").select("version").is("withdrawn_at",null).order("version",{ascending:false});
   if(!live)return;
   if(v.error)throw v.error;
   const ids=v.data.map((o:{version:number})=>Number(o.version));
   list(ids);
   if(!ids.length){none(true);return}
   const current=ids.includes(version)?version:ids[0];
   const {data:d,error}=await db.rpc("studio_training_summary",{p_version:current});
   if(!live)return;
   if(error||!d||!Array.isArray(d.samples)||!d.samples.length)throw Error();
   set(d as Data);
  }
  read().catch(()=>{if(live)warn(true)});
  return ()=>{live=false};
 },[version,reload]);
 const refresh=()=>tick(n=>n+1);
 const tabs=<div className="tr-tabs">{sections.map(t=><button key={t} aria-pressed={section===t} onClick={()=>show(t)}>{t}</button>)}</div>;
 if(section==="Diálogos")return <div className="tr">
  <div className="tr-line tr-controls"><h2>Panel de entrenamiento</h2><em>Laboratorio · Datos sintéticos</em></div>
  <div className="tr-line tr-options">{tabs}</div>
  <Suspense fallback={<p role="status">Cargando el ensayo de diálogos…</p>}><DialogueLab/></Suspense>
 </div>;
 if(!data)return <section className="tr"><h2>Entrenamiento</h2><p role="status">{error?"No se pudo cargar el dataset.":empty?"Sin versiones disponibles. Crea una en Datasets con una cuenta revisora.":"Cargando versiones…"}</p>
 {(error||empty)&&<button onClick={refresh}>Actualizar</button>}
  <button onClick={()=>show("Diálogos")}>Diálogos</button></section>;
 const learning=section==="Aprendizaje";
 const neural=section==="Red neuronal";
 const benchmark=section==="Rendimiento";
 const bank=section==="Banco LSB";
 const model=bank||section==="Modelos"||learning||neural||benchmark;
 const rows=model?data.samples:data.samples.filter(r=>(reg==="all"||r.region===reg)&&fold(r.gloss).includes(fold(search)));
 return <div className="tr" data-testid="panel-ready">
  <div className="tr-line tr-controls"><div><h2>Panel de entrenamiento</h2><em>{data.synthetic?"Simulación QA · Datos sintéticos":"LSB · Tomas revisadas"}</em></div>
   <div className="tr-tools"><select aria-label="Dataset" value={data.version} onChange={e=>{set(undefined);pick(+e.target.value);tick(n=>n+1);filter("all");find("")}}>
    {versions.map(id=><option key={id} value={id}>Dataset v{id}</option>)}</select>
    <button aria-label="Actualizar panel" onClick={refresh}><RefreshCw size={16}/></button></div>
  </div>
  <Summary rows={rows}/>
  <div className="tr-line tr-options">
   {tabs}
   {!model&&<div className="tr-tools"><div className="tr-find"><Search size={16}/><input type="search" aria-label="Buscar seña" placeholder="Buscar seña" value={search} onChange={e=>find(e.target.value)}/></div>
   <select aria-label="Departamento" value={reg} onChange={e=>filter(e.target.value)}><option value="all">Todo el país</option>
    {distinct(data.samples,"region").map(r=><option key={r} value={r}>{regions[r]}</option>)}</select></div>}
  </div>
  {!rows.length?<section><h2>Sin coincidencias</h2><button onClick={()=>{find("");filter("all")}}>Limpiar filtros</button></section>:
  bank?<Suspense fallback={<p role="status">Abriendo el banco…</p>}><Bank key={data.version} data={data}/></Suspense>:
  benchmark?<Distillation key={data.version} data={data}/>:neural?<TrainingNeural open={open} key={data.version} data={data} goal={goal} pilotOnly={pilotOnly} requirePilot={requirePilot}/>:learning?<Learning open={open} key={data.version} data={data} versions={versions} goal={goal} onGoal={target}/>:model?<Models data={data}/>:section==="Cobertura"?<Coverage rows={rows} goal={goal} setGoal={target}/>:
  section==="Participantes"?<Signers rows={rows}/>:<Variants rows={rows} version={data.version} refresh={refresh}/>}
 </div>;
}
