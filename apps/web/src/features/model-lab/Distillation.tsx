"use client";
import {useEffect,useRef,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import {readVersion} from "./version-reader";
import "./distillation.css";

const titles={
 teacher:"Maestro FP32",control:"Compacto FP32",student:"Destilado FP32",
 int8:"Destilado INT8","control-int8":"Compacto INT8"
};
type Name=keyof typeof titles;
const names=Object.keys(titles) as Name[];
type Data={version:number;synthetic:boolean;samples:{sha256:string;participant:string;gloss:string;split:string}[]};
type Row={name:Name;bytes:number;hits:number;f1:number;correct:number[];p50:number;p95:number;startup:number;
 parent?:Name;drops?:string[];disagreements?:number;matches:boolean};
type Report={version:number;synthetic:boolean;source_sha256:string;labels:string[];models:Record<Name,string>;total:number;results:Row[]};
const fmt=(x:number)=>x.toLocaleString("es",{maximumFractionDigits:1});
const norm=(s:string)=>s.trim().normalize("NFC").toUpperCase();
// Python sorts normalized labels by Unicode code point, not UTF-16 units.
const labelKey=(s:string)=>Array.from(s,c=>c.codePointAt(0)!.toString(16).padStart(6,"0")).join("");
async function sha(bytes:ArrayBuffer){
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
}
function signature(d:Data){
 const rows=d.samples.map(r=>[r.sha256,r.participant,r.gloss,r.split]).sort(([a],[b])=>a<b?-1:a>b?1:0);
 return sha(new TextEncoder().encode(JSON.stringify(rows)).buffer);
}
async function current(report:Report){
 const {data,error}=await createClient().rpc("studio_training_summary",{p_version:report.version});
 if(error||data?.version!==report.version||data.synthetic!==report.synthetic||await signature(data)!==report.source_sha256)throw Error();
}
function resample(out:Float32Array,offset:number,r:{features:number[][];timeMs?:number[]|null;timing?:boolean}){
 const x=r.features;
 if(!Array.isArray(x)||x.length<5||x.length>100||x.some(v=>!Array.isArray(v)||v.length!==138||
   v.some(n=>!Number.isFinite(n)||Math.abs(n)>1e6))||(r.timeMs==null&&r.timing))throw Error();
 const t=r.timeMs??x.map((_,i)=>i);
 if(!Array.isArray(t)||t.length!==x.length||t.some((n,i)=>!Number.isInteger(n)||n<0||n>17000||(i&&n<=t[i-1])))throw Error();
 for(let j=0,k=1;j<30;j++){
  const at=t[0]+j*(t[t.length-1]-t[0])/29;
  while(k<t.length-1&&t[k]<at)k++;
  const w=(at-t[k-1])/(t[k]-t[k-1]);
  for(let i=0;i<138;i++)out[offset++]=x[k-1][i]*(1-w)+x[k][i]*w;
 }
}
async function prepare(data:Data,files:File[],signal:AbortSignal){
 const manifest=files.find(f=>f.name==="comparison.json");
 if(files.length!==6||!manifest||manifest.size>524288)throw Error();
 const m=JSON.parse(await manifest.text()),labels:string[]=m.labels;
 const total=data.samples.filter(s=>s.split==="test").length;
 const known=new Set(data.samples.map(s=>norm(s.gloss)));
 if(m.schema!=="signalink-distill/v1"||m.version!==data.version||m.synthetic!==data.synthetic||
   m.source_sha256!==await signature(data)||JSON.stringify(m.input)!=="[1,30,138]"||m.counts.test!==total||
   total<2||total>2048||!Array.isArray(labels)||labels.length<2||labels.length>512||
   known.size!==labels.length||labels.some((l,i)=>!known.delete(l)||(i>0&&labelKey(l)<=labelKey(labels[i-1]))))throw Error();
 const models=await Promise.all(names.map(async name=>{
  const info=m.models[name],f=files.find(x=>x.name===name+".onnx");
  if(!f||info.file!==f.name||!f.size||f.size>4194304||f.size!==info.bytes)throw Error();
  const bytes=new Uint8Array(await f.arrayBuffer());
  if(await sha(bytes.buffer)!==info.sha256)throw Error();
  return {name,bytes};
 }));
 const samples=new Float32Array(total*4140),truth:number[]=[];
 const expected=new Map(data.samples.map(s=>[s.sha256,s]));
 const header=await readVersion({...data,expected:data.samples.length},batch=>{
  for(const r of batch){
   const s=expected.get(r.sha256);
   if(!s||s.gloss!==r.gloss||s.participant!==r.participant||s.split!==r.split)throw Error();
   expected.delete(r.sha256);
   if(r.split==="test"){
    resample(samples,truth.length*4140,r);
    truth.push(labels.indexOf(norm(r.gloss)));
   }
  }
 },signal);
 if(header.schema!=="signalink-lsb-138/v2"||truth.length!==total||expected.size)throw Error();
 return {m,models,samples,truth,labels};
}
export default function Distillation({data}:{data:Data}){
 const [files,choose]=useState<File[]>([]),[report,set]=useState<Report>();
 const [status,msg]=useState(""),[busy,toggle]=useState(false);
 const task=useRef<AbortController|null>(null);
 useEffect(()=>()=>task.current?.abort(),[]);
 async function start(){
  const controller=new AbortController(),signal=controller.signal;
  task.current=controller;
  set(undefined);toggle(true);msg("Verificando archivos y versión…");
  const timeout=setTimeout(()=>controller.abort("timeout"),180000);
  let worker:Worker|undefined;
  try{
   const {m,models,samples,truth,labels}=await prepare(data,files,signal);
   signal.throwIfAborted();
   const results=await new Promise<Row[]>((resolve,reject)=>{
    const w=worker=new Worker("/distillation-worker-v1.mjs",{type:"module"});
    signal.addEventListener("abort",()=>{w.terminate();reject()},{once:true});
    w.onerror=()=>reject();
    w.onmessage=({data:d})=>{
     if(d.progress)msg("Midiendo "+titles[d.progress as Name]+"…");
     else if(d.results)resolve(d.results);
     else reject();
    };
    w.postMessage({models,samples,truth,labels},[samples.buffer,...models.map(o=>o.bytes.buffer)]);
   });
   for(const r of results){
    const a=m.models[r.name];
    r.matches=r.hits===a.hits&&Math.abs(r.f1-a.macro_f1)<1e-6&&JSON.stringify(r.correct)===JSON.stringify(a.correct);
   }
   const result={schema:"signalink-browser-benchmark/v1",backend:"wasm",threads:1,series:40,callsPerSeries:32,warmup:20,unit:"ms",evaluatedAt:new Date().toISOString(),version:data.version,synthetic:data.synthetic,source_sha256:m.source_sha256,labels,
    models:Object.fromEntries(names.map(n=>[n,m.models[n].sha256])) as Record<Name,string>,total:truth.length,results};
   await current(result);
   signal.throwIfAborted();
   set(result);msg("");
  }catch{
   msg(signal.aborted&&signal.reason!=="timeout"?"Evaluación cancelada.":"No se pudo evaluar. Revisa los archivos, la vigencia de la versión v2 y el soporte de WASM.");
  }finally{clearTimeout(timeout);worker?.terminate();task.current=null;toggle(false)}
 }
 async function save(result:Report){
  try{
   await current(result);
   const a=document.createElement("a");
   a.href=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:"application/json"}));
   a.download="rendimiento-v"+result.version+".json";a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }catch{set(undefined);msg("No se pudo verificar la versión. Actualiza el panel.")}
 }
 return <section className="kd">
  <div className="tr-line"><h2>Rendimiento en este equipo</h2><strong>ONNX · WASM · 1 hilo</strong></div>
  <p>Compara cinco modelos con las mismas tomas de prueba. Los archivos se procesan aquí y ningún modelo se activa.</p>
  <details><summary>Cómo preparar el ensayo</summary>
   <p>Exporta este dataset v2 desde Datasets. Ejecuta en el entorno de entrenamiento
    <code>python model-lab/neural/distill.py dataset.json ensayo</code>
    {data.synthetic?"":"Añade --allow-authorized solo si el permiso de entrenamiento sigue vigente."}</p>
   Selecciona comparison.json y los cinco ONNX de una fuente de confianza. El hash comprueba integridad y no acredita al autor. Hasta 2.048 tomas de prueba y 4 MiB por modelo.
  </details>
  <div className="tr-line kd-files"><label>Archivos del ensayo <span className="kd-picker">Seleccionar archivos<input aria-label="Archivos del ensayo" multiple type="file" accept=".json,.onnx" disabled={busy}
   onChange={e=>{choose(Array.from(e.target.files??[]));set(undefined);msg("")}}/></span><span>{files.length} de 6</span></label>
   {busy?<button onClick={()=>task.current?.abort()}>Cancelar</button>:
   <button className="primary" disabled={files.length!==6} onClick={start}>Evaluar en este equipo</button>}</div>
  {files.length>0&&files.length!==6&&<p>Selecciona el manifiesto JSON y los cinco modelos juntos.</p>}
  <div role="status">{status}</div>
  {report&&<>
   <div className="tr-line"><h3>{report.total} tomas de prueba · {report.labels.length} clases</h3>
    <button onClick={()=>save(report)}>Descargar informe</button></div>
   <div className="kd-grid">{report.results.map(r=><article key={r.name} data-testid="kd-score">
    <div className="tr-line"><strong>{titles[r.name]}</strong><b>{fmt(r.bytes/1024)} KiB</b></div>
    <dl>{[["Exactitud",fmt(100*r.hits/report.total)+" %"],["Aciertos",r.hits+"/"+report.total],["F1 macro",fmt(100*r.f1)+" %"],
     ["P50",fmt(1000*r.p50)+" µs"],["P95",fmt(1000*r.p95)+" µs"],["Inicio",fmt(r.startup)+" ms"]].map(([k,v])=>
      <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {r.parent&&<small>{r.disagreements} {r.disagreements===1?"cambio":"cambios"} de predicción frente a {titles[r.parent]}</small>}
    {!!r.drops?.length&&<div className="kd-warn">Menos aciertos en {r.drops.join(", ")}</div>}
    {!r.matches&&<div className="kd-warn">Diferencia con las métricas de Python</div>}
   </article>)}</div>
   <div className="tr-note">{data.synthetic&&"Simulación sin validez lingüística. "}P50 y P95 resumen el tiempo medio por inferencia de 40 series de 32 llamadas tras calentar. El primer inicio incluye cargar WASM. Revisa las caídas por clase antes de elegir.</div>
  </>}
 </section>;
}
