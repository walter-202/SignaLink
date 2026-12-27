import {useState,useEffect} from "react";
import {History,ShieldCheck,Undo2} from "lucide-react";
import {legacyEvents,assess,footprint,matches,policy,type Ledger,type Report} from "./training-registry";
import TrainingDistribution from "./TrainingDistribution";
import type {Dataset,Model,Seal} from "./training-bank";
import "./training-registry.css";

const size=(value:number|null)=>value===null?"Sin medición":(value/1048576).toLocaleString("es-BO",{maximumFractionDigits:2})+" MiB";
const ms=(n:number)=>n<.1?"< 0,1 ms":n.toLocaleString("es-BO",{maximumFractionDigits:2})+" ms";

export default function TrainingRegistry({ledger,report,base,seal,busy,change,save,data,current}:{
 ledger:Ledger;report?:Report;base?:Model;seal:Seal;busy:boolean;
 current?:Model;data:Dataset;change:(kind:"promote"|"rollback"|"stage",share?:number)=>void;save:(name:string,value:unknown)=>void
}){
 const [legacy,setLegacy]=useState(false);
 useEffect(()=>{let live=true; legacyEvents(seal).then(rows=>{if(live)setLegacy(!!rows.length)}).catch(()=>{});
   return ()=>{live=false}},[seal]);
 const [confirm,setConfirm]=useState<"promote"|"rollback">();
 const head=ledger.stack.at(-1),previous=ledger.stack.at(-2);
 const blocked=head&&(!base||!matches(base,head));
 const verdict=report&&assess(report);
 const allowed=!!verdict&&!verdict.reasons.length&&!blocked;
 const candidate=report?.models[1];
 const hasHistory=ledger.events.length>0;
 return <div className="rg" data-testid="registry">
  <div className="tr-line">
   <div><small>REGISTRO DE MODELOS · {seal.synthetic?"SIMULACIÓN":"LABORATORIO"}</small>
    <h3>{head?"Referencia central · r"+head.revision:"Sin promoción central"}</h3></div>
   <span className="bk-chip"><ShieldCheck size={15}/>Atención sin cambios</span>
  </div>
  <p>La promoción fija la base de este banco en Supabase QA para tus dispositivos. No publica modelos ni habilita la cámara.</p>
  {blocked&&<p role="alert">Compara desde la referencia r{head.revision} antes de promover otra revisión.</p>}
  {report&&verdict&&<>
   <div className="rg-grid">
    {report.performance.map((p,i)=><div key={i}>
     <b>{i?"Candidata":"Base"} · r{report.models[i].revision}</b>
     <div>Inferencia p95 <strong>{ms(p.p95Ms)}</strong></div>
     <div>Memoria medida <strong>{size(footprint(p))}</strong></div>
     <div>Inicio de sesión ONNX <strong>{ms(p.startupMs)}</strong></div>
    </div>)}
   </div>
   <div className="rg-result" data-ok={allowed} role="status">
    <b>{allowed?"Apta para el laboratorio":"Promoción bloqueada"}</b>
    {!!verdict.reasons.length&&<ul>{verdict.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>}
    {allowed&&<div>Conserva las glosas básicas y añade {verdict.introduced.length} con evidencia.</div>}
   </div>
   <details><summary>Ver criterios y límites de medición</summary>
    <p>Política {policy.id} · Mantener todas las salidas y los aciertos, evaluar las 42 glosas básicas, ampliar cobertura y mejorar el total sin bajar el promedio por seña. Mínimo de {policy.people} participantes y {policy.minRecall*100} % de aciertos por glosa de la candidata.</p>
    <p>Presupuesto de ensayo · {policy.maxP95} ms en el percentil 95 con al menos 30 inferencias y {size(policy.maxBytes)} para memoria lineal WASM, modelo, banco y tensores de entrada y salida. No mide la RAM total, la cámara ni MediaPipe. El rendimiento corresponde a este navegador.</p>
   </details>
  </>}
  <div className="rg-actions">
   {candidate&&<button className="primary" disabled={busy||!allowed} onClick={()=>setConfirm("promote")}>Promover r{candidate.revision} en QA</button>}
   {previous&&<button disabled={busy} onClick={()=>setConfirm("rollback")}><Undo2 size={15}/>Volver a r{previous.revision}</button>}
  </div>
  {confirm&&<div className="rg-confirm">
   <p>{confirm==="promote"?"La candidata será la referencia de este banco. La prueba empieza en el 10 % de tus navegadores.":"Se verificará la referencia anterior y se pausará la distribución."}</p>
   <div className="rg-actions">
    <button disabled={busy||(confirm==="promote"&&!allowed)} onClick={()=>{setConfirm(undefined);change(confirm)}}>
     {confirm==="promote"?"Confirmar promoción":"Confirmar reversión"}</button>
    <button disabled={busy} onClick={()=>setConfirm(undefined)}>Cancelar</button>
   </div>
  </div>}
  {head&&<TrainingDistribution ledger={ledger} data={data} seal={seal} current={current} busy={busy||!!confirm} stage={share=>change("stage",share)}/>}
  {legacy&&<button onClick={async()=>save("SignaLink-historial-anterior",{seal,events:await legacyEvents(seal)})}>Descargar historial local anterior</button>}
  {hasHistory&&<details><summary><History size={14}/> Historial central · {ledger.events.length}</summary>
   <ol>{[...ledger.events].reverse().map((e,i)=><li key={i}>
    <b>{e.kind==="stage"?"Distribución · "+e.share+" % · r"+e.to.revision:(e.kind==="promote"?"Promoción":"Reversión")+" · r"+e.from.revision+" → r"+e.to.revision}</b>
    <div>{new Date(e.at!).toLocaleString("es-BO")} · SHA-256 {e.to.sha256.slice(0,12)}…</div>
   </li>)}</ol>
   <button onClick={()=>save("SignaLink-registro-v"+seal.version,{seal,events:ledger.events})}>Descargar historial</button>
  </details>}
 </div>;
}
