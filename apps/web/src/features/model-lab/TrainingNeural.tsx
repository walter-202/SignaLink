"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {Download,RefreshCw} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import type {OpenRequest} from "./training-requests";
import TrainingRequests,{BasicReport} from "./TrainingRequests";
import {planPilot, pilotOutputs} from "./training-priorities";
import "./training-neural.css";

type Dataset = {version:number; synthetic:boolean; samples:{gloss:string;participant:string;split:string}[]};
type Comparison = {
 samples:number; before:{accuracy:number;macro_f1:number}; after:{accuracy:number;macro_f1:number};
 classes:{label:string;n:number;before:number;after:number}[];
 new_classes:{label:string;n:number;correct:number}[];
 regressed:boolean; regressions:string[];
};
type Priority = {label:string;n:number;errors:number;uncertainty:number;priority:number;confused_with:string|null};
type Metrics = {
 active?:{policy:string;classes:Priority[];truncated?:boolean;total?:number};
 replay?:{policy?:string;truncated?:boolean;total?:number;allocation?:{label:string;available:number;retained:number}[];
   limit:number;available:number;retained:number;added:number;used:number;selection_sha256:string};
 resources?:{steps:number;train_tensor_bytes:number;fit_ms:number;cpu_ms:number};
 comparison?:Comparison; parent_revision?:number; parent_sha256?:string;
 history?:{epoch:number;train_loss:number;val_loss:number}[];
 best_epoch?:number; f1_by_label?:number[];
 accuracy:number; macro_f1:number; loss:number; parity_max_abs:number;
 train:number; validation:number; test:number; labels:string[];
};
const states = {
 queued:"En cola", running:"En curso", succeeded:"Completado",
 failed:"Fallido", cancelled:"Cancelado", withdrawn:"Retirado"
};
type Job = {
 id:string; version:number; revision:number; synthetic:boolean; epochs:number;
 status:keyof typeof states; created_at:string; metrics:Metrics|null;
 model_sha256:string|null; error:string|null; parent_id:string|null;
};

type Parent = Pick<Job,"id"|"version"|"revision">;
const architecture="temporal-conv-16/v1";

function readiness(data:Dataset) {
 const owners=new Map<string,string>(), labels=new Map<string,Set<string>>();
 for(const row of data.samples){
  const who=row.participant.trim().toUpperCase();
  const sign=row.gloss.normalize("NFC").trim().replace(/\s+/gu," ").toUpperCase();
  if(!sign||!who||!["train","validation","test"].includes(row.split))return "Revisa los datos incompletos.";
  if(owners.has(who)&&owners.get(who)!==row.split)return "Un participante está en varios grupos. Revisa la versión.";
  owners.set(who,row.split);
  const parts=labels.get(sign)??new Set<string>();
  parts.add(row.split);
  labels.set(sign,parts);
 }
 if(labels.size<2)return "Se necesitan dos señas como mínimo.";
 const missing=[...labels.values()].filter(p=>p.size<3).length;
 if(missing)return "Cada seña requiere entrenamiento, validación y prueba con personas distintas. Señas incompletas · "+missing;
 return "";
}

function save(blob:Blob,name:string) {
 const a=document.createElement("a");
 a.href=URL.createObjectURL(blob); a.download=name; a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}

function filename(job:Job) {
 return "SignaLink-"+(job.synthetic?"QA-":"")+"v"+job.version+"-r"+job.revision;
}

async function verifiedModel(job:Job) {
 const result=await createClient().rpc("studio_nn_download",{p_id:job.id});
 if(result.error||!result.data||typeof result.data!=="string"||result.data.length>6000000)throw Error();
 const bytes=Uint8Array.from(atob(result.data),c=>c.charCodeAt(0));
 if(bytes.length<1||bytes.length>4194304)throw Error();
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 const hex=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
 if(hex!==job.model_sha256)throw Error();
 return new Blob([bytes],{type:"application/octet-stream"});
}

function metadata(job:Job){
 const doc={
  dataset:job.version,parent_id:job.parent_id,revision:job.revision,synthetic:job.synthetic,epochs:job.epochs,
  created_at:job.created_at,sha256:job.model_sha256,labels:job.metrics?.labels,
  input:{name:"input",shape:[1,30,138],dtype:"float32"},output:"logits",metrics:job.metrics
 };
 save(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}),filename(job)+".json");
}

const pct=(v:number)=>v.toLocaleString("es-BO",{style:"percent",maximumFractionDigits:1});
const count=(v:number,n:number)=>Number.isSafeInteger(v)&&v>=0&&v<=n;
const rate=(v:number)=>Number.isFinite(v)&&v>=0&&v<=1;
function validComparison(c:Comparison,m:Metrics){
 if(!Number.isSafeInteger(c.samples)||c.samples<=0||
   ![c.before,c.after].every(s=>s&&rate(s.accuracy)&&rate(s.macro_f1))||
   !Array.isArray(c.classes)||!Array.isArray(c.new_classes)||!Array.isArray(c.regressions)||
   typeof c.regressed!=="boolean"||!Array.isArray(m.labels))return false;
 const all=[...c.classes,...c.new_classes];
 return all.length===m.labels.length&&new Set(all.map(r=>r?.label)).size===all.length&&
   all.every(r=>typeof r?.label==="string"&&m.labels.includes(r.label)&&count(r.n,m.test)&&r.n>0)&&
   c.classes.every(r=>count(r.before,r.n)&&count(r.after,r.n))&&
   c.new_classes.every(r=>count(r.correct,r.n))&&
   c.classes.reduce((s,r)=>s+r.n,0)===c.samples&&all.reduce((s,r)=>s+r.n,0)===m.test;
}

function Change({value}:{value:number}){
 const delta=(value*100).toLocaleString("es-BO",{maximumFractionDigits:2,signDisplay:"exceptZero"});
 return <strong className={value<0?"nn-drop":""}>{value!==0&&Math.abs(value)<.00005?(value<0?"−<0,01":"+<0,01"):delta} pp</strong>;
}

function ComparisonPanel({m,revision}:{m:Metrics;revision:number}){
 const c=m.comparison;
 if(!c||!validComparison(c,m)||!Number.isSafeInteger(m.parent_revision))
  return <p role="alert">Comparación incompleta. No se puede descartar una regresión.</p>;
 const acc=c.after.accuracy-c.before.accuracy;
 const f1=c.after.macro_f1-c.before.macro_f1;
 const drops=c.classes.filter(r=>r.after<r.before).length;
 const regressed=c.regressed||c.regressions.length>0||acc<0||f1<0||drops>0;
 return <section className="nn-compare" data-testid="nn-comparison">
  <h3>Comparación · r{m.parent_revision} → r{revision}</h3>
  <p>Ambas revisiones se evaluaron con las mismas {c.samples} muestras de señas conocidas. El cambio se mide en puntos porcentuales (pp).</p>
  {regressed?<p className="nn-flag" role="alert" data-testid="nn-regression">
    <b>Regresión detectada.</b> {acc<0&&"Bajó la exactitud. "}{f1<0&&"Bajó el F1 macro. "}
    {drops>0&&"Señas con menos aciertos: "+drops+". "}Revisa el resultado antes de usarlo.
   </p>:<p className="nn-clear">Sin regresiones en las muestras comparadas.</p>}
  <BasicReport rows={c.classes.map(r=>({...r,common:r.n}))}/>
  <table aria-label="Cambios en las señas conocidas">
   <thead><tr><th scope="col">Métrica</th><th scope="col">Base</th><th scope="col">Nueva</th><th scope="col">Cambio</th></tr></thead>
   <tbody>
    <tr><th scope="row">Exactitud</th><td>{pct(c.before.accuracy)}</td><td>{pct(c.after.accuracy)}</td><td><Change value={acc}/></td></tr>
    <tr><th scope="row">F1 macro</th><td>{pct(c.before.macro_f1)}</td><td>{pct(c.after.macro_f1)}</td><td><Change value={f1}/></td></tr>
   </tbody>
   <tbody>
    <tr><th scope="rowgroup" colSpan={4}>Aciertos por seña</th></tr>
    {[...c.classes].sort((a,b)=>(a.after-a.before)/a.n-(b.after-b.before)/b.n).map(r=>
     <tr key={r.label} className={r.after<r.before?"nn-drop":""}>
      <th scope="row">{r.label}</th><td>{r.before}/{r.n}</td><td>{r.after}/{r.n}</td><td><Change value={(r.after-r.before)/r.n}/></td>
     </tr>)}
   </tbody>
  </table>
  {c.new_classes.length>0&&<table data-testid="nn-new-classes">
   <caption>Señas nuevas · sin referencia previa</caption>
   <thead><tr><th scope="col">Seña</th><th scope="col">Aciertos</th><th scope="col">Exactitud</th></tr></thead>
   <tbody>{c.new_classes.map(r=><tr key={r.label}>
    <th scope="row">{r.label}</th><td>{r.correct}/{r.n}</td><td>{pct(r.correct/r.n)}</td>
   </tr>)}</tbody>
  </table>}
 </section>;
}

function Curve({m}:{m:Metrics}){
 const rows=m.history;
 if(!Array.isArray(rows)||rows.length<2||rows.length>30||
   !rows.every(p=>Number.isFinite(p?.train_loss)&&Number.isFinite(p?.val_loss)&&p.train_loss>=0&&p.val_loss>=0))return null;
 const max=Math.max(.000001,...rows.flatMap(p=>[p.train_loss,p.val_loss]));
 const points=(key:"train_loss"|"val_loss")=>rows.map((r,i)=>
   (3+594*i/(rows.length-1))+","+(93-86*r[key]/max)).join(" ");
 return <figure className="nn-curve">
  <figcaption>Pérdida por época · {rows.length} épocas
   {Number.isInteger(m.best_epoch)&&<span>Mejor validación · época {m.best_epoch}</span>}
  </figcaption>
  <svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label="Evolución de las pérdidas de entrenamiento y validación">
   <path d="M3 7H597 M3 50H597 M3 93H597" stroke="#dce6ec" fill="none"/>
   <polyline fill="none" stroke="#006c70" strokeWidth="2.5" vectorEffect="non-scaling-stroke" points={points("train_loss")}/>
   <polyline fill="none" stroke="#5a50af" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeDasharray="6 3" points={points("val_loss")}/>
  </svg>
  <div><span>Entrenamiento · {rows.at(-1)!.train_loss.toPrecision(3)}</span>
   <span>Validación · {rows.at(-1)!.val_loss.toPrecision(3)}</span></div>
 </figure>;
}

function ActivePlan({job,m,disabled,data,open}:{job:Job;m:Metrics;disabled:boolean;data:Dataset;open?:OpenRequest}){
 const a=m.active;
 if(a===undefined)return <p>Esta revisión no incluye prioridades de grabación. Entrena una nueva revisión para calcularlas.</p>;
 const rows=a?.classes;
 const labels=new Set(m.labels);
 const partial=a?.truncated===true;
 const total=Array.isArray(rows)?rows.reduce((n,r)=>n+(Number.isSafeInteger(r?.n)?r.n:0),0):0;
 if(a?.policy!=="validation/v1"||!Array.isArray(rows)||rows.length===0||rows.length>512||
   (partial?(a.total!==labels.size||rows.length>=labels.size||total>m.validation-(labels.size-rows.length)):
     rows.length!==labels.size||total!==m.validation)||new Set(rows.map(r=>r?.label)).size!==rows.length||
   !rows.every(r=>typeof r?.label==="string"&&labels.has(r.label)&&count(r.n,m.validation)&&r.n>0&&
     count(r.errors,r.n)&&rate(r.priority)&&rate(r.uncertainty)&&
     (r.confused_with===null||r.confused_with!==r.label&&labels.has(r.confused_with))))
  return <p role="alert">Diagnóstico de validación incompleto. Revisa el informe antes de planificar grabaciones.</p>;
 const ordered=[...rows].sort((x,y)=>y.priority-x.priority||y.errors/y.n-x.errors/x.n||x.label.localeCompare(y.label,"es"));
 const first=ordered[0];
 const plan=()=>{
  const doc={truncated:partial,total:labels.size,policy:a.policy,split:"validation",dataset:job.version,revision:job.revision,
   synthetic:job.synthetic,model_sha256:job.model_sha256,
   priorities:ordered.map(({label,n,errors,uncertainty,priority,confused_with},i)=>
    ({rank:i+1,label,n,errors,uncertainty,priority,confused_with}))};
  save(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}),filename(job)+"-plan.json");
 };
 const item=(r:Priority)=><li key={r.label}>
  <div className="nn-sign"><b>{r.label}</b>{r.confused_with&&<span>Se confunde con {r.confused_with}</span>}</div>
  <div className="nn-score"><strong>{pct(r.priority)}</strong><meter min={0} max={1} value={r.priority} aria-label={"Prioridad de "+r.label}/></div>
  <span>Errores · {r.errors}/{r.n}</span>
  <span>Duda · {pct(r.uncertainty)}</span>
 </li>;
 return <section className="nn-plan" data-testid="nn-plan">
  <div className="tr-line">
   <div><small>Aprendizaje activo · Validación</small><h3>Prioridades de grabación</h3></div>
   <button onClick={plan} disabled={disabled}><Download size={16}/> Descargar plan JSON</button>
  </div>
  {first.priority>0?<p className="nn-next">{open?"Mayor puntuación · ":"Empieza por "}<b>{first.label}</b>. Pide nuevas tomas a personas distintas con consentimiento.
   {first.confused_with&&<> Revisa la diferencia con <b>{first.confused_with}</b> antes de etiquetar.</>}</p>:
   <p>Sin errores ni dudas en las señas mostradas. Comprueba la diversidad de las grabaciones.</p>}
  {partial&&<p>Señas prioritarias incluidas en el informe y el plan · {rows.length} de {labels.size}.</p>}
  {job.version===data.version&&job.synthetic===data.synthetic&&
   <TrainingRequests key={job.id} source={data} signals={ordered} open={open} disabled={disabled}
    origin={{id:job.id,revision:job.revision,model_sha256:job.model_sha256}}/>}
  <ol>{ordered.slice(0,5).map(item)}</ol>
  {ordered.length>5&&<details><summary>Ver más señas ({ordered.length-5})</summary>
   <ol start={6}>{ordered.slice(5).map(item)}</ol></details>}
  <details><summary>Cómo se ordenan las señas</summary>
   <p>La prioridad combina la tasa de error (65 %) y la duda media (35 %) del grupo de validación.
    La duda aumenta cuando las dos opciones más probables tienen puntuaciones parecidas.
    Las clases con pocas tomas requieren revisión. La prueba final se mantiene aparte.</p>
  </details>
 </section>;
}

function AllocationTable({r,m}:{r:NonNullable<Metrics["replay"]>;m:Metrics}){
 const rows=r.allocation;
 if(r.policy!=="adaptive/v1")return null;
 const known=m.comparison?.classes;
 const partial=r.truncated===true;
 if(!Array.isArray(rows)||!rows.length||!Array.isArray(known)||
    (partial?(r.total!==known.length||rows.length>=known.length):rows.length!==known.length)||
    new Set(rows.map(a=>a?.label)).size!==rows.length||
    !rows.every(a=>typeof a?.label==="string"&&known.some(k=>k?.label===a.label)&&count(a.available,r.available)&&
      a.available>0&&count(a.retained,a.available)&&a.retained>0)||
    !(["available","retained"] as const).every(field=>{
     const sum=rows.reduce((s,a)=>s+a[field],0);
     return partial?sum<=r[field]-(known.length-rows.length):sum===r[field];
    }))
  return <p role="alert">El reparto adaptativo no coincide con las tomas anteriores.</p>;
 return <div data-testid="nn-allocation">
  <p>La validación de la revisión base orientó el reparto de las tomas anteriores.</p>
  {partial&&<p>El desglose muestra {rows.length} de {known.length} señas anteriores.</p>}
  <ul>{[...rows].sort((a,b)=>b.retained-a.retained).map(a=>
   <li key={a.label}><b>{a.label}</b><span>{a.retained} de {a.available}</span></li>)}</ul>
 </div>;
}

function ReplaySummary({m}:{m:Metrics}){
 const r=m.replay;
 if(!r)return null;
 if(!count(r.limit,64)||!r.limit||!count(r.available,m.train)||!count(r.retained,r.available)||
   !r.retained||!count(r.added,m.train)||!r.added||r.available+r.added!==m.train||
   r.used!==r.retained+r.added||!/^[0-9a-f]{64}$/.test(r.selection_sha256))
  return <p role="alert">Recuento de memoria inválido. Revisa el informe del entrenamiento.</p>;
 return <section className="nn-memory" data-testid="nn-replay">
  <h3>{r.policy==="adaptive/v1"?"Memoria adaptativa":"Memoria representativa"} · {r.used} de {m.train} tomas</h3>
  <p>Se usaron {r.retained} de {r.available} tomas anteriores. Tomas nuevas incluidas · {r.added}.
   Presupuesto por seña · {r.limit}.</p>
  <meter min={0} max={m.train} value={r.used} aria-label="Tomas de entrenamiento utilizadas"/>
  <p>{r.used===m.train?"Todas las tomas caben en el límite elegido.":
    pct((m.train-r.used)/m.train)+" menos tomas por época frente al conjunto completo."}</p>
  <AllocationTable r={r} m={m}/>
 </section>;
}

function Resources({m}:{m:Metrics}){
 const r=m.resources;
 if(!r||!count(r.steps,Number.MAX_SAFE_INTEGER)||!r.steps||
    !count(r.train_tensor_bytes,Number.MAX_SAFE_INTEGER)||!r.train_tensor_bytes||
    ![r.fit_ms,r.cpu_ms].every(n=>Number.isFinite(n)&&n>=0))return null;
 const fmt=(n:number)=>n.toLocaleString("es-BO",{maximumFractionDigits:2});
 return <section data-testid="nn-resources">
  <h3>Recursos del ajuste</h3>
  <dl className="nn-grid nn-resources">
   <div><dt>Tiempo transcurrido</dt><dd>{fmt(r.fit_ms)} ms</dd></div>
   <div><dt>Tiempo de CPU</dt><dd>{fmt(r.cpu_ms)} ms</dd></div>
   <div><dt>Pasos del optimizador</dt><dd>{fmt(r.steps)}</dd></div>
   <div><dt>Tensor de entrenamiento</dt><dd>{fmt(r.train_tensor_bytes/1024)} KiB</dd></div>
  </dl>
  <p>La CPU suma el tiempo de los hilos. El tensor es solo una parte de la memoria del proceso.</p>
 </section>;
}

function Measurements({m}:{m:Metrics}){
 return <>
  <dl className="nn-grid">
   <div><dt>Exactitud</dt><dd>{pct(m.accuracy)}</dd></div>
   <div><dt>F1 macro</dt><dd>{pct(m.macro_f1)}</dd></div>
   <div><dt>Pérdida</dt><dd>{m.loss.toLocaleString("es-BO",{maximumSignificantDigits:4})}</dd></div>
   <div><dt>Diferencia máx. ONNX</dt><dd>{m.parity_max_abs.toExponential(2)}</dd></div>
  </dl>
  <Curve m={m}/>
  <p>Entrenamiento disponible · {m.train} &nbsp; Validación · {m.validation} &nbsp; Prueba · {m.test}</p>
  <Resources m={m}/>
 </>;
}

const pageSize=10;
function OutputCoverage({labels}:{labels:string[]}) {
 const {missingBasic,missingPilot,duplicate}=pilotOutputs(labels);
 const absent=missingBasic.filter(x=>x!==" ");
 return <div className="nn-memory">
  <h3>Cobertura del candidato · Solicitud de turno</h3>
  {duplicate?<p>Hay etiquetas duplicadas. Revisa las salidas del modelo.</p>:<>
   <p>{absent.length?"Glosas básicas ausentes · "+absent.join(", ")+".":"Incluye todas las glosas básicas."}
    {missingBasic.includes(" ")&&" Falta la salida de control de espacio para la cámara."}</p>
   <p>{missingPilot.length?"Objetivos ausentes · "+missingPilot.join(", "):"Incluye los cuatro objetivos del piloto."}</p>
  </>}
  <p>La presencia de una etiqueta no garantiza su exactitud. Esta revisión permanece en el laboratorio.</p>
 </div>;
}

type Props = {open?:OpenRequest;data:Dataset;goal:number;pilotOnly:boolean;requirePilot:(value:boolean)=>void};
export default function TrainingNeural({open,data,goal,pilotOnly,requirePilot}:Props){
 const pilot=useMemo(()=>planPilot(data.samples,goal),[data.samples,goal]);
 const [epochs,setEpochs]=useState("10");
 const [parents,setParents]=useState<Parent[]>([]);
 const [parentId,setParentId]=useState("");
 const [memory,setMemory]=useState("all");
 const [limit,setLimit]=useState("8");
 const [parentError,setParentError]=useState(false);
 const [jobs,setJobs]=useState<Job[]>([]);
 const [cursor,go]=useState({page:0});
 const [selected,choose]=useState("");
 const [busy,lock]=useState(false);
 const [loading,load]=useState(true);
 const [warning,warn]=useState("");
 const [notice,tell]=useState("");
 const [ready,setReady]=useState(false);
 const live=useRef(false);
 const {page}=cursor;
 useEffect(()=>{
  live.current=true;
  return ()=>{live.current=false};
 },[]);
 useEffect(()=>{
  let current=true;
  async function read(){
   load(true);warn("");setReady(false);
   try{
    const db=createClient();
    const [res,bases]=await Promise.all([
     db.from("studio_nn_jobs")
      .select("id,version,revision,synthetic,epochs,status,created_at,metrics,model_sha256,error,parent_id")
      .eq("version",data.version).eq("synthetic",data.synthetic)
      .order("revision",{ascending:false}).range(page*pageSize,(page+1)*pageSize),
     db.from("studio_nn_jobs").select("id,version,revision")
      .eq("synthetic",data.synthetic).eq("status","succeeded").lt("version",data.version)
      .eq("metrics->>architecture",architecture).order("revision",{ascending:false}).limit(100)
    ]);
    if(res.error||!res.data)throw Error();
    if(!current)return;
    const rows=res.data as Job[];
    setParents(bases.error?[]:bases.data??[]);
    setParentError(!!bases.error);
    setJobs(rows);setReady(true);
    choose(id=>rows.slice(0,pageSize).some(j=>j.id===id)?id:rows[0]?.id??"");
   }catch{
    if(current){setJobs([]);warn("No se pudo consultar el historial. Vuelve a actualizar.")}
   }finally{if(current)load(false)}
  }
  void read();
  return ()=>{current=false};
 },[cursor,page,data.version,data.synthetic]);

 const job=jobs.find(j=>j.id===selected);
 const active=jobs.some(j=>j.status==="running"||j.status==="queued");
 const reason=readiness(data);
 const valid=Number.isInteger(+epochs)&&+epochs>=1&&+epochs<=30;
 const disabled=busy||loading;
 const missingParent=!!parentId&&!parents.some(p=>p.id===parentId);
 const replay=!!parentId&&memory==="replay";
 const validLimit=!replay||(Number.isInteger(+limit)&&+limit>=1&&+limit<=64);
 const blocked=(pilotOnly&&!pilot.complete)||!validLimit||disabled||!ready||!!reason||!valid||active||page>0||missingParent;
 function refresh(next=page){load(true);tell("");go({page:next})}
 async function action(kind:"queue"|"cancel"|"download"){
  if(disabled||!ready)return;
  lock(true);warn("");tell("");
  try{
   if(kind==="download"&&job){
    const blob=await verifiedModel(job);
    if(live.current){save(blob,filename(job)+".onnx");tell("ONNX verificado con SHA-256.")}
    return;
   }
   if(kind==="queue"&&blocked)return;
   if(kind==="cancel"&&!job)return;
   const db=createClient();
   const args={p_version:data.version,p_epochs:+epochs};
   const result=kind==="cancel"?await db.rpc("studio_nn_cancel",{p_id:job?.id})
    :replay?await db.rpc("studio_nn_enqueue_replay",{...args,p_parent_id:parentId,p_limit:+limit})
    :parentId?await db.rpc("studio_nn_enqueue_incremental",{...args,p_parent_id:parentId})
    :await db.rpc("studio_nn_enqueue",args);
   if(result.error)throw Error();
   if(live.current){
    if(kind==="queue")choose(result.data);
    refresh(0);
   }
  }catch{
   if(live.current)warn(kind==="download"?"No se pudo verificar el ONNX. Se bloqueó la descarga.":
    kind==="queue"&&parentId?"No se pudo iniciar el entrenamiento incremental. Actualiza las revisiones y comprueba que el dataset incluya las señas de la base y mantenga la separación de participantes.":
    "Actualiza el historial antes de reintentar. Revisa los permisos y si ya hay un trabajo activo en otra versión.");
  }finally{if(live.current)lock(false)}
 }

 return <section className="nn">
  <div className="tr-line">
   <div><small>PyTorch · Dataset v{data.version}</small><h2>Entrenamiento neuronal</h2></div>
   <button disabled={disabled} onClick={()=>refresh()}><RefreshCw size={15}/> Actualizar trabajos</button>
  </div>
  {data.synthetic&&<p className="nn-sim">Simulación de QA · Datos sintéticos. Los resultados no miden la precisión de LSB real.</p>}
  <p>El entrenamiento se ejecuta fuera del navegador. Actualiza para ver el progreso. El modelo de Atención sigue igual.</p>
  <div className="nn-memory">
   <h3>Preparación del dataset · Solicitud de turno</h3>
   <label>Objetivo de entrenamiento
    <select value={pilotOnly?"pilot":"experiment"} disabled={disabled}
     onChange={e=>requirePilot(e.target.value==="pilot")}>
     <option value="experiment">Experimento del laboratorio</option>
     <option value="pilot">Turno con vocabulario básico</option>
    </select>
   </label>
   {pilot.conflict?<p>Revisa las glosas y la separación de participantes.</p>:<>
    <p>Básico con los tres grupos · {pilot.totalBasic-pilot.missingBasic.length} de {pilot.totalBasic} glosas.
     El espacio es un control de cámara.</p>
    {!!pilot.missingBasic.length&&<details><summary>Ver glosas básicas incompletas</summary>
     <p>{pilot.missingBasic.join(", ")}</p></details>}
    <p>Meta de Cobertura · {goal} tomas por objetivo, con personas distintas en entrenamiento, validación y prueba.</p>
    <div className="pilot-grid">{pilot.rows.map(r=><div key={r.label}>
     <strong>{r.label}</strong> · {r.count} {r.count===1?"toma":"tomas"}
     <p>{r.next}</p>
     {r.deficit>0&&<span>{r.deficit===1?"Falta al menos 1 toma":"Faltan al menos "+r.deficit+" tomas"}</span>}
    </div>)}</div>
   </>}
   <p aria-live="polite">{pilotOnly?(pilot.complete?"Cobertura mínima del piloto completa. Revisa los demás requisitos.":
    "Piloto pendiente. Completa el básico y los cuatro objetivos antes de ponerlo en cola."):
    "Puedes entrenar un experimento parcial. La cámara mantiene su modelo actual."}</p>
  </div>
  <div className="nn-form">
   <label className="nn-base">Pesos iniciales
    <select aria-label="Pesos iniciales" disabled={disabled||!ready} value={parentId} onChange={e=>{setParentId(e.target.value);setMemory("all");warn("");tell("")}}>
     <option value="">Desde cero</option>
     {missingParent&&<option disabled value={parentId}>Base no disponible</option>}
     {parents.map(p=><option key={p.id} value={p.id}>Revisión {p.revision} · Dataset v{p.version}</option>)}
    </select>
   </label>
   {parentId&&<label className="nn-sampling">Tomas anteriores
    <select aria-label="Tomas anteriores" value={memory} disabled={disabled||missingParent}
      onChange={e=>{setMemory(e.target.value);warn("");tell("")}}>
     <option value="all">Todas</option>
     <option value="replay">Memoria representativa</option>
    </select>
   </label>}
   {replay&&<label className="nn-quota">Presupuesto por seña
    <input type="number" min={1} max={64} step={1} value={limit} aria-invalid={!validLimit}
      disabled={disabled||missingParent} onChange={e=>setLimit(e.target.value)}/>
   </label>}
   <label>Épocas
    <input type="number" min={1} max={30} step={1} disabled={disabled} value={epochs}
      aria-invalid={!valid} onChange={e=>setEpochs(e.target.value)}/>
   </label>
   <button className="primary" disabled={blocked} onClick={()=>action("queue")}>Poner en cola</button>
  </div>
  {ready&&(parentError?<p role="alert">No se pudieron consultar las revisiones base. Actualiza los trabajos.</p>:
   missingParent?<p role="alert">La revisión base ya no está disponible. Elige otra opción.</p>:
   replay?<p>El presupuesto fija el total de tomas anteriores. Con un diagnóstico de validación compatible se reparte según la dificultad de cada seña. Sin él se usa el mismo límite por seña. Se incluyen todas las tomas nuevas, de validación y de prueba.</p>:
   parentId?<p>Entrenamiento incremental · Incluye las señas anteriores y las nuevas. Cada participante debe seguir en su grupo original.</p>:
   !parents.length?<p>Para reutilizar pesos necesitas una revisión compatible de un dataset anterior.</p>:
   parents.length===100?<p>Se muestran las 100 revisiones base más recientes.</p>:null)}
  {reason&&<p>{reason}</p>}
  {!validLimit&&<p role="alert">Elige de 1 a 64 tomas por seña, en números enteros.</p>}
  {!valid&&<p role="alert">Elige un número entero de 1 a 30.</p>}
  {page>0&&<button disabled={disabled} onClick={()=>refresh(0)}>Volver a los últimos trabajos</button>}
  {warning&&<p role="alert">{warning}</p>}
  <div role="status">{loading?"Consultando trabajos…":notice}</div>
  {!loading&&ready&&!job&&<p>Sin trabajos en esta página.</p>}
  {ready&&job&&<>
   <div className="tr-line nn-history">
    <label>Historial
     <select disabled={disabled} value={selected} onChange={e=>{choose(e.target.value);warn("");tell("")}}>
      {jobs.slice(0,pageSize).map(j=><option key={j.id} value={j.id}>Revisión {j.revision} · {states[j.status]}</option>)}
     </select>
    </label>
    <span>{job.epochs} épocas · {new Date(job.created_at).toLocaleString("es-BO",{dateStyle:"short",timeStyle:"short"})}</span>
   </div>
   {(job.status==="queued"||job.status==="running")&&<button disabled={disabled} onClick={()=>action("cancel")}>Cancelar trabajo</button>}
   {job.status==="failed"&&<p role="alert">Falló el trabajo. {job.error||"Revisa los datos y el proceso de entrenamiento."}</p>}
   {job.status==="withdrawn"&&<p>Este resultado fue retirado. La descarga ya no está disponible.</p>}
   {job.status==="succeeded"&&job.metrics&&job.model_sha256&&<>
    <OutputCoverage labels={job.metrics.labels}/>
    <ActivePlan open={open} data={data} job={job} m={job.metrics} disabled={disabled}/>
    <ReplaySummary m={job.metrics}/>
    {(job.parent_id||job.metrics.comparison)&&<ComparisonPanel m={job.metrics} revision={job.revision}/>}
    {job.parent_id&&<h3>Resultado global · todas las señas</h3>}
    <Measurements m={job.metrics}/>
    <div className="nn-export">
     <button disabled={disabled} onClick={()=>action("download")}><Download size={16}/> Descargar ONNX</button>
     <button disabled={disabled} onClick={()=>metadata(job)}>Etiquetas y métricas JSON</button>
    </div>
    <details><summary>Ver SHA-256 y orden de las {job.metrics.labels.length} etiquetas</summary>
     <code>{job.model_sha256}</code>
     {typeof job.metrics.replay?.selection_sha256==="string"&&<>SHA-256 de la selección<code>{job.metrics.replay.selection_sha256}</code></>}
     {typeof job.metrics.parent_sha256==="string"&&<>SHA-256 de la base<code>{job.metrics.parent_sha256}</code></>}<ol start={0}>{job.metrics.labels.map((label,i)=><li key={i}>{label}{Array.isArray(job.metrics?.f1_by_label)&&Number.isFinite(job.metrics.f1_by_label[i])&&" · F1 "+pct(job.metrics.f1_by_label[i])}</li>)}</ol>
    </details>
   </>}
  </>}
  {page>0&&<button disabled={disabled} onClick={()=>refresh(page-1)}>Más recientes</button>}
  {jobs.length>pageSize&&<button disabled={disabled} onClick={()=>refresh(page+1)}>Más antiguos</button>}
 </section>;
}
