"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Camera, MessageSquareText, Download, Upload, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { defaultNotes, essentials, fields, intentId, keyOf, parseDraft, properties, reference,
  section, serialize, situations, summarize, terms, type Attribute, type Draft } from "./attention-catalog";
import {pilotTerms} from "./training-priorities";
import "./attention-catalog.css";

type Props={draft:Draft;change:(d:Draft)=>void;open:(id:number,label:string)=>void};
const titles:Record<Attribute,string>={priority:"Prioridad",movement:"Movimiento",hands:"Manos",face:"Componente facial",region:"Región por revisar"};
const filters=["Todas","Esenciales","Sin cámara","Con referencia","Sin clip","Básico","Presentación","Profesiones","Ciudades","Trámites"];
const searchKey=(v:string)=>keyOf(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const context=(label:string)=>situations.find(s=>s[1]===label);
const cameraCount=terms.filter(t=>reference(t).inCamera).length;

function useEvidence(){
 const [versions,list]=useState<number[]>([]),[version,select]=useState(0),[refresh,tick]=useState(0);
 const [report,update]=useState<ReturnType<typeof summarize>>(),[error,warn]=useState(false);
 useEffect(()=>{
  let live=true;
  async function read(){
   const db=createClient();
   const v=await db.from("studio_versions").select("version").is("withdrawn_at",null).order("version",{ascending:false});
   if(!live)return;
   if(v.error)throw Error();
   const ids=v.data.map((r:{version:number})=>Number(r.version));
   list(ids);
   const chosen=version||ids[0];
   if(!ids.includes(chosen)){if(version)throw Error();return}
   const result=await db.rpc("studio_training_summary",{p_version:chosen});
   if(!live)return;
   if(result.error||!result.data)throw Error();
   const jobs=await db.from("studio_nn_jobs").select("version,revision,synthetic,metrics")
     .eq("version",chosen).eq("synthetic",result.data.synthetic).eq("status","succeeded")
     .order("revision",{ascending:false}).limit(1);
   if(!live)return;
   if(jobs.error)throw Error();
   update(summarize(result.data,chosen,jobs.data[0]));
  }
  read().catch(()=>{if(live)warn(true)});
  return ()=>{live=false};
 },[version,refresh]);
 function reload(id:number){warn(false);update(undefined);select(id);tick(v=>v+1)}
 return {versions,version,report,error,reload};
}
function Evidence({label,source}:{label:string;source:ReturnType<typeof useEvidence>}){
 const {versions,version,report,error,reload}=source;
 const r=report?.stats.get(label);
 return <div className="ac-evidence">
  <div className="ac-line"><h3>Evidencia del laboratorio</h3>
   {versions.length>0&&<select aria-label="Versión para comparar" value={version||versions[0]} onChange={e=>reload(Number(e.target.value))}>
    {versions.map(v=><option key={v} value={v}>Dataset v{v}</option>)}</select>}
   <button onClick={()=>reload(0)}>Actualizar</button></div>
  {error?<p role="alert">No se pudo comprobar la versión. Vuelve a cargar los datos.</p>:report&&r?
   <><em>{report.synthetic?"Simulación · Datos sintéticos":"Tomas revisadas"} · {report.revision?"Revisión "+report.revision:"Sin revisión exitosa"}</em>
    <dl>{[["Tomas",r.count],["Participantes",r.people],["Regiones",r.regions],["Variantes",r.variants],
      ["F1 en prueba",r.f1===null?"—":(r.f1*100).toFixed(1)+" %"],["Confusión en validación",r.confusion??"—"]].map(([k,v])=>
     <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <em>Coincidencia por glosa exacta. Un guion indica que falta evidencia. Las métricas del candidato no califican a v4 ni al avatar.</em></>:
   <em>{versions.length?"Consultando versión…":"Sin versión cargada. El catálogo se puede consultar sin muestras."}</em>}
 </div>;
}
export default function AttentionCatalog({draft,change,open}:Props){
 const source=useEvidence();
 const {report,error}=source;
 const [q,search]=useState(""),[filter,select]=useState("Esenciales"),[selected,pick]=useState("AYUDA");
 const [selectedContext,setContext]=useState("");
 const [message,say]=useState("");
 const file=useRef<HTMLInputElement>(null),detail=useRef<HTMLElement>(null);
 const matches=terms.filter(t=>{
  const ref=reference(t);
  return (filter==="Todas"||filter===section(t)||(filter==="Esenciales"&&essentials.includes(t))||
   (filter==="Sin cámara"&&!ref.inCamera)||(filter==="Con referencia"&&ref.page)||(filter==="Sin clip"&&!ref.preview))&&
   searchKey(t+" "+(context(t)?.[0]??"")).includes(searchKey(q));
 });
 const label=matches.includes(selected)?selected:matches[0];
 const ref=label?reference(label):null;
 const situation=context(label);
 const intent=situation?intentId(situation):selectedContext===""?-1:Number(selectedContext);
 const notes=draft[label]??defaultNotes(label);
 function focus(t:string){
  pick(t);setContext("");
  if(window.innerWidth<800)requestAnimationFrame(()=>detail.current?.focus());
 }
 function save(){
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([serialize(draft)],{type:"application/json"}));
  a.download="catalogo-atencion-lsb.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  say("Se exportaron únicamente las fichas de planificación editadas.");
 }
 async function restore(f:File){
  try{
   if(f.size>100000)throw Error();
   const next=parseDraft(await f.text());
   if(Object.keys(draft).length&&!window.confirm("¿Reemplazar los cambios de planificación de esta sesión?"))return;
   change(next);say("Plan de trabajo importado.");
  }catch{say("Archivo incompatible. Se conservan las fichas actuales.")}
 }
 return <div className="ac">
  <div className="ac-line"><div><small>LSB · Atención presencial</small><h2>Catálogo de atención</h2></div>
   <div className="tools"><button onClick={()=>file.current?.click()}><Upload size={16}/> Importar plan</button>
    <input hidden ref={file} type="file" accept=".json" aria-label="Archivo de fichas" onChange={e=>{
     const f=e.target.files?.[0];e.target.value="";if(f)void restore(f);
    }}/>
    <button onClick={save}><Download size={16}/> Exportar plan</button></div></div>
  <p>Identifica qué puede expresar una persona sorda y cómo puede responder el personal durante un trámite.</p>
  <div role="status">{message}</div>
  <div className="ac-overview">
   <div><strong>{situations.length}</strong>Trámites y consultas</div>
   <div><strong>{cameraCount}</strong>Etiquetas de cámara sin contar el espacio</div>
   <div><strong>{essentials.filter(t=>!reference(t).inCamera).length}</strong>Esenciales pendientes en cámara</div>
  </div>
  <section className="ac-pilot" aria-label="Prioridades de grabación">
   <div className="ac-line"><h3>Primera tanda · Solicitar un turno</h3>
    <small>{report?(report.synthetic?"Simulación":"Tomas revisadas")+" · Dataset v"+report.version:
      error?"Versión no disponible":"Sin versión cargada"}</small></div>
   <p>Selecciona un objetivo para preparar una toma. Los cuatro faltan en la cámara v4.</p>
   <div className="ac-targets">
    {pilotTerms.map((term,i)=>{
     const row=report?.pilot.rows[i];
     return <button key={term} aria-label={"Preparar objetivo "+term} aria-pressed={term===label}
       onClick={()=>{search("");select("Todas");focus(term)}}>
      <span><strong>{term}</strong><ArrowRight size={16} aria-hidden="true"/></span>
      {row?<><span>{row.count} tomas · {row.participants} personas</span><em>{row.next}</em></>:
       <em>Consultar ficha</em>}
     </button>;
    })}
   </div>
   <em>Meta inicial de 10 tomas por objetivo. Se requieren personas distintas en entrenamiento, validación y prueba.</em>
  </section>
  <div className="ac-body">
   <section className="ac-list"><h3>Vocabulario de trabajo</h3>
    <label className="ac-find"><Search size={17}/><input type="search" aria-label="Buscar término o trámite" placeholder="Buscar término o trámite" value={q}
     onChange={e=>{setContext("");search(e.target.value);if(e.target.value)select("Todas")}}/></label>
    <select aria-label="Filtrar catálogo" value={filter} onChange={e=>{setContext("");select(e.target.value)}}>
     {filters.map(f=><option key={f}>{f}</option>)}</select>
    <em aria-live="polite">{matches.length} de {terms.length} términos · Español de referencia</em>
    <div className="ac-scroll">{matches.map(t=><button key={t} aria-pressed={label===t} onClick={()=>focus(t)}>
     <span><strong>{t}</strong><em>{context(t)?.[0]??section(t)}</em></span><ArrowRight size={16}/></button>)}</div>
    {!matches.length&&<button onClick={()=>{search("");select("Todas")}}>Quitar filtros</button>}
   </section>
   {!ref?<section><h3>Sin coincidencias</h3><p>Busca otro término o quita el filtro.</p></section>:
   <section ref={detail} tabIndex={-1} aria-label="Ficha de atención">
    <div className="ac-line"><small>{section(label)} · {notes.priority}</small>
     {intent>=0&&<button className="primary" onClick={()=>open(intent,label)}>
      Preparar toma <ArrowRight size={16}/></button>}</div>
    <h2>{label}</h2>
    <em>{situation?situation[0]+" · ":""}Objetivo en español sujeto a revisión lingüística.</em>
    <div className="ac-directions">
     <div><Camera size={21}/><h3>Solicitud en LSB</h3>
      <b>{ref.inCamera?"Etiqueta experimental en v4":"Falta en cámara v4"}</b>
      <p>{ref.inCamera?"Revisar el borrador con la persona antes de confirmarlo.":"Ofrecer escritura o apoyo de un intérprete de LSB. Confirmar el mensaje con la persona."}</p></div>
     <div><MessageSquareText size={21}/><h3>Respuesta del personal</h3>
      <b>{ref.preview??"Sin clip para este término"}</b>
      <p>{ref.page?"Referencia del módulo 1, pág. "+ref.page+". ":""}{ref.preview?"Sin validación lingüística. ":""}Mostrar la respuesta por escrito y comprobar que se entendió.</p></div>
    </div>
    {situation&&<div className="ac-example"><small>Ejemplo escrito para revisar</small>
     <p>{situation[2]}</p><em>La frase completa requiere su propia revisión en LSB.</em></div>}
    {!situation&&<label>Contexto para preparar una toma
     <select className="ac-context" value={selectedContext} onChange={e=>setContext(e.target.value)}>
      <option value="">Elegir una situación del estudio</option>
      {situations.filter(s=>intentId(s)>=0).map(s=><option key={s[0]} value={intentId(s)}>{s[0]}</option>)}
     </select></label>}
    <Evidence label={label} source={source}/>
    <details><summary>Editar ficha de planificación</summary>
     <em>Hipótesis para revisión con personas sordas. Solo se conservan en esta sesión del laboratorio. Exporta el plan para retomarlo.</em>
     <div className="ac-editor">{fields.map(field=><label key={field}>{titles[field]}
      <select value={notes[field]} disabled={field==="priority"&&defaultNotes(label).priority==="Obligatoria"}
       onChange={e=>{change({...draft,[label]:{...notes,[field]:e.target.value}});say("Cambio en memoria. Exporta el plan para conservarlo.")}}>
       {properties[field].map(x=><option key={x}>{x}</option>)}</select></label>)}</div>
     <em>Estas decisiones no cambian la cámara, las glosas aprobadas ni el avatar.</em></details>
   </section>}
  </div>
 </div>;
}
