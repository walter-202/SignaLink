"use client";
import {useEffect,useRef,useState} from "react";
import {Download,RefreshCw} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import "./training-neural.css";

type Dataset = {version:number; synthetic:boolean; samples:{gloss:string;participant:string;split:string}[]};
type Metrics = {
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
 model_sha256:string|null; error:string|null;
};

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
  dataset:job.version,revision:job.revision,synthetic:job.synthetic,epochs:job.epochs,
  created_at:job.created_at,sha256:job.model_sha256,labels:job.metrics?.labels,
  input:{name:"input",shape:[1,30,138],dtype:"float32"},output:"logits",metrics:job.metrics
 };
 save(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}),filename(job)+".json");
}

const pct=(v:number)=>v.toLocaleString("es-BO",{style:"percent",maximumFractionDigits:1});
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

function Measurements({m}:{m:Metrics}){
 return <>
  <dl className="nn-grid">
   <div><dt>Exactitud</dt><dd>{pct(m.accuracy)}</dd></div>
   <div><dt>F1 macro</dt><dd>{pct(m.macro_f1)}</dd></div>
   <div><dt>Pérdida</dt><dd>{m.loss.toLocaleString("es-BO",{maximumSignificantDigits:4})}</dd></div>
   <div><dt>Diferencia máx. ONNX</dt><dd>{m.parity_max_abs.toExponential(2)}</dd></div>
  </dl>
  <Curve m={m}/>
  <p>Entrenamiento · {m.train} &nbsp; Validación · {m.validation} &nbsp; Prueba · {m.test}</p>
 </>;
}

const pageSize=10;
export default function TrainingNeural({data}:{data:Dataset}){
 const [epochs,setEpochs]=useState("10");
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
    const res=await createClient().from("studio_nn_jobs")
      .select("id,version,revision,synthetic,epochs,status,created_at,metrics,model_sha256,error")
      .eq("version",data.version).eq("synthetic",data.synthetic)
      .order("revision",{ascending:false}).range(page*pageSize,(page+1)*pageSize);
    if(res.error||!res.data)throw Error();
    if(!current)return;
    const rows=res.data as Job[];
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
   if(kind==="queue"&&(reason||!valid||active||page>0))return;
   if(kind==="cancel"&&!job)return;
   const db=createClient();
   const result=kind==="queue"
    ?await db.rpc("studio_nn_enqueue",{p_version:data.version,p_epochs:+epochs})
    :await db.rpc("studio_nn_cancel",{p_id:job?.id});
   if(result.error)throw Error();
   if(live.current){
    if(kind==="queue")choose(result.data);
    refresh(0);
   }
  }catch{
   if(live.current)warn(kind==="download"?"No se pudo verificar el ONNX. Se bloqueó la descarga.":
    "Actualiza el historial antes de reintentar. Revisa los permisos y si ya hay un trabajo activo en otra versión.");
  }finally{if(live.current)lock(false)}
 }

 return <section className="nn">
  <div className="tr-line">
   <div><small>PyTorch · Dataset v{data.version}</small><h2>Entrenamiento neuronal</h2></div>
   <button disabled={disabled} onClick={()=>refresh()}><RefreshCw size={15}/> Actualizar trabajos</button>
  </div>
  {data.synthetic&&<p className="nn-sim">Simulación de QA · Datos sintéticos. Los resultados no miden la precisión de LSB real.</p>}
  <div className="nn-form">
   <p>El proceso externo de CPU toma los trabajos de la cola. Actualiza para consultar su estado. El modelo de Atención sigue igual.</p>
   <label>Épocas
    <input type="number" min={1} max={30} step={1} disabled={disabled} value={epochs}
      aria-invalid={!valid} onChange={e=>setEpochs(e.target.value)}/>
   </label>
   <button className="primary" disabled={disabled||!ready||!!reason||!valid||active||page>0} onClick={()=>action("queue")}>Poner en cola</button>
  </div>
  {reason&&<p>{reason}</p>}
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
    <Measurements m={job.metrics}/>
    <div className="nn-export">
     <button disabled={disabled} onClick={()=>action("download")}><Download size={16}/> Descargar ONNX</button>
     <button disabled={disabled} onClick={()=>metadata(job)}>Etiquetas y métricas JSON</button>
    </div>
    <details><summary>Ver SHA-256 y orden de las {job.metrics.labels.length} etiquetas</summary>
     <code>{job.model_sha256}</code><ol start={0}>{job.metrics.labels.map((label,i)=><li key={i}>{label}{Array.isArray(job.metrics?.f1_by_label)&&Number.isFinite(job.metrics.f1_by_label[i])&&" · F1 "+pct(job.metrics.f1_by_label[i])}</li>)}</ol>
    </details>
   </>}
  </>}
  {page>0&&<button disabled={disabled} onClick={()=>refresh(page-1)}>Más recientes</button>}
  {jobs.length>pageSize&&<button disabled={disabled} onClick={()=>refresh(page+1)}>Más antiguos</button>}
 </section>;
}
