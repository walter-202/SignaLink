"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { download, listTakes, type Take } from "./studio-db";
import { exportVersion } from "./version-reader";
import { proposals } from "./catalog";
import {prioritize,type Priorities} from "./active-review";
import "./review.css";

type Metric = {
 take_id:string; revision:number; run:string; frames:number; hands:number; motion:number; framing:number;
 passed:boolean; decision:"approved"|"repeat"|"rejected"|null; gloss:string|null; reason:string|null; synthetic:boolean;
};
type Snapshot = { version:number; created_at:string; items:number; withdrawn_at:string|null };
type State = {cohort:{items:number;same:boolean};takes:Take[]; metrics:Metric[]; versions:Snapshot[]; test:boolean; allowed:boolean};
const decisions={approved:"Aprobada",repeat:"Repetición solicitada",rejected:"Rechazada"};
const reasons:Record<string,string>={hands:"Visibilidad de manos",framing:"Encuadre",meaning:"Significado incorrecto",variant:"Variante por confirmar",consent:"Sin autorización",other:"Otro motivo"};
const fields="take_id,revision,run,frames,hands,motion,framing,passed,decision,gloss,reason,synthetic";
async function load(page:number):Promise<State>{
 const db=createClient();
 const takes=await listTakes(page,true);
 const [m,a,v,c]=await Promise.all([db.from("studio_members").select("can_review,synthetic_qa").single(),
   takes.length?db.from("studio_assessments").select(fields).in("take_id",takes.map(t=>t.id)):Promise.resolve({data:[],error:null}),db.from("studio_versions").select("version,created_at,items,withdrawn_at").order("version",{ascending:false}),db.rpc("studio_cohort_status")]);
 if(!m.data||a.error||v.error||c.error||!c.data)throw Error("load");
 return {cohort:c.data,takes:takes.filter(t=>t.status==="pending"),metrics:a.data as Metric[],versions:v.data as Snapshot[],test:m.data.synthetic_qa,allowed:m.data.can_review};
}
function Gauge({name,n,goal}:{name:string;n:number;goal?:number}){
 return <div className="rv-meter"><span>{name}</span><div><i style={{width:n+"%",background:!goal?"#6592aa":n>=goal?"#078277":"#ce782b"}}/></div><strong>{n}%</strong></div>;
}
function Clip({take:t,metric:q,allowed,test,refresh}:{take:Take;metric?:Metric;allowed:boolean;test:boolean;refresh:()=>Promise<void>}){
 const [src,url]=useState(""),[error,warn]=useState(""),[busy,lock]=useState("");
 const [reason,choose]=useState("hands"),[gloss,write]=useState(""),[ok,check]=useState(false);
 const media=useRef<Blob|null>(null), controller=useRef<AbortController|null>(null);
 useEffect(()=>{
   const c=new AbortController();controller.current=c;
   let object="";
   download(t).then(blob=>{if(!c.signal.aborted){media.current=blob;object=URL.createObjectURL(blob);url(object)}})
     .catch(()=>{if(!c.signal.aborted)warn("No se pudo verificar el video. Vuelve a abrir la toma.")});
   return ()=>{c.abort();media.current=null;if(object)URL.revokeObjectURL(object)};
 },[t.id,t.sha256]);
 async function submit(action:string){
   if(busy||!controller.current||!media.current)return;
   const signal=controller.current.signal;
   lock(action);warn("");
   try{
     const db=createClient();
     if(!q){
       const {analyze}=await import("./quality");
       const result=await analyze(media.current,signal,t.duration_ms);
       signal.throwIfAborted();
       const {error}=await db.rpc("studio_analyze_v2",{p_id:t.id,p_revision:t.revision,p_frames:result.frames,
         p_hands:result.hands,p_framing:result.framing,p_motion:result.motion,p_features:result.features,p_time_ms:result.timeMs});
       if(error)throw error;
     }else{
       const {error}=await db.rpc("studio_decide",{p_id:t.id,p_run:q.run,p_decision:action,p_reason:reason,p_gloss:gloss,p_authorized:ok});
       if(error)throw error;
     }
     if(!signal.aborted)await refresh();
   }catch{if(!signal.aborted)warn("No se completó la operación. Comprueba la conexión y actualiza la cola antes de reintentar.")}
   finally{lock("")}
 }
 return <div className="rv-grid">
  <section>
   <small>Toma · {t.participant}　/　{t.region}</small><h2>{proposals[t.intent]}</h2>
   <video controls muted playsInline src={src||undefined} aria-label="Toma guardada"/>
   <div className="line"><em>Lote {t.batch} · {(t.duration_ms/1000).toFixed(1)} s · Sin audio</em><b>{src?"SHA-256 verificado":"Verificando…"}</b></div>
   <div className="rv-divider"/>
   <div className="line"><h3>Calidad de captura</h3>{q&&<span className={"tag "+(!q.passed?"rv-amber":"")}>{q.passed?"Calidad suficiente":"Repetir captura"}</span>}</div>
   {q?<><Gauge name="Manos" n={q.hands} goal={70}/><Gauge name="Encuadre" n={q.framing} goal={70}/><Gauge name="Movimiento" n={q.motion}/>
    <em>MediaPipe · {q.frames} fotogramas · Movimiento informativo</em></>:
    <button className="primary" disabled={!!busy||!src} onClick={()=>submit("scan")}>{busy?"Analizando en este dispositivo…":"Analizar con MediaPipe"}</button>}
   <p className="quiet">Mínimo 5 fotogramas. Al menos una mano completa en el 70 % y nariz y hombros visibles en el 70 %.</p>
   {error&&<p className="warning" role="alert">{error}</p>}
  </section>
  <section>
   <small>Lengua de señas boliviana</small><h2>Revisión lingüística</h2>
   <p>Reproduce la toma y comprueba el significado, la configuración de las manos, la orientación, el movimiento y la expresión facial.</p>
   <div className="rv-note">{test?"Ensayo sintético · Excluido del entrenamiento":"Verifica el consentimiento de uso antes de aprobar."}</div>
   {q?.decision?<div role="status"><h3>{decisions[q.decision]}</h3><p>{q.gloss||reasons[q.reason||""]}</p><em>Decisión guardada en QA · Revisión {q.revision}</em></div>:
    !allowed?<p>Se requiere el rol de revisión.</p>:<>
    {q?.passed&&<>
      <label>Glosa LSB<input placeholder="Escribe la glosa revisada" value={gloss} maxLength={64} onChange={e=>write(e.target.value)}/></label>
      <label className="rv-check"><input type="checkbox" checked={ok} onChange={e=>check(e.target.checked)}/>{test?"Confirmo la simulación solo para QA":"Verifiqué la seña y el permiso de entrenamiento en "+t.consent_ref}</label>
    </>}
    <button className="primary" disabled={!q?.passed||!ok||!gloss.trim()||!!busy||!src} onClick={()=>submit("approved")}>Aprobar</button>
    {!q?.passed&&<p className="quiet">{q?"La captura no cumple los mínimos de calidad.":"Analiza la toma antes de decidir."}</p>}
    <div className="rv-divider"/>
    <label>Motivo<select aria-label="Motivo" value={reason} onChange={e=>choose(e.target.value)}>{Object.entries(reasons).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    <div className="tools"><button disabled={!q||!!busy||!src} onClick={()=>submit("repeat")}>Solicitar otra toma</button>
    <button className="rv-reject" disabled={!q||!!busy||!src} onClick={()=>submit("rejected")}>Rechazar</button></div></>}
  </section>
 </div>;
}
function Versions({state:s,refresh}:{state:State;refresh:()=>Promise<void>}){
 const {items,same}=s.cohort;
 const [busy,lock]=useState(false),[error,warn]=useState("");
 async function act(version?:number){
   if(busy)return;
   lock(true);warn("");
   try{
     const db=createClient();
     if(!version){
       const {error}=await db.rpc("studio_freeze_v2");
       if(error)throw error;
       await refresh();
     }else{
       const snapshot=s.versions.find(v=>v.version===version);
       if(!snapshot||snapshot.withdrawn_at)throw Error("version");
       const url=URL.createObjectURL(await exportVersion({version,expected:snapshot.items,synthetic:s.test}));
       const a=document.createElement("a");a.href=url;a.download="SignaLink-LSB-"+(s.test?"QA-":"")+"v"+version+".json";a.click();
       setTimeout(()=>URL.revokeObjectURL(url),5000);
     }
   }catch{warn("No se completó la operación. Actualiza para comprobar las versiones disponibles.")}
   finally{lock(false)}
 }
 return <div className="rv-grid"><section>
   <small>Dataset incremental · LSB</small><h2 data-testid="dataset-count">{items} {items===1?"toma apta":"tomas aptas"}</h2>
   <p>Solo se incluyen tomas con calidad suficiente, glosa revisada y autorización confirmada.</p>
   {s.test&&<div className="rv-note">Ensayo sintético · Excluido del entrenamiento</div>}
   <button className="primary" disabled={busy||!s.allowed||same||!items||items>10000} onClick={()=>act()}>Crear versión</button>
   <p className="quiet">{same?"Esta selección ya tiene una versión.":!s.allowed?"Se requiere el rol de revisión.":"Hasta 10 000 tomas por versión. Se leen en lotes de 32."}</p>
   <div className="rv-divider"/><h3>Separación por participante</h3>
   <div className="rv-split"/><em>Objetivo de reparto · 80 % entrenamiento · 10 % validación · 10 % prueba</em>
   <p>Las tomas de una misma persona conservan su grupo entre versiones. Los grupos pequeños pueden quedar incompletos.</p>
 </section><section>
   <small>Historial · Supabase QA</small><h2>Versiones guardadas</h2>
   <p>Cada JSON contiene las glosas y 138 valores por fotograma. Los videos quedan en el estudio privado.</p>
   {!s.versions.length&&<div className="rv-note">Aún no se generaron versiones.</div>}
   {s.versions.map(v=><div key={v.version} className="line rv-version">
    <div><strong>LSB v{v.version}</strong><em>{v.items} {v.items===1?"toma":"tomas"} · {new Date(v.created_at).toLocaleDateString("es-BO")}</em></div>
    {v.withdrawn_at?<em>Retirada</em>:<button disabled={busy} aria-label={"Descargar v"+v.version} onClick={()=>act(v.version)}>Descargar JSON ↓</button>}</div>)}
   <em>Al corregir o eliminar una toma, las versiones afectadas se retiran. Elimina también las copias descargadas.</em>
   {error&&<p className="warning" role="alert">{error}</p>}
 </section></div>;
}
export default function Review({datasets}:{datasets:boolean}){
 const [state,set]=useState<State>(),[id,select]=useState(""),[error,warn]=useState(false);
 const [page,turn]=useState(0);
 const [ranking,rank]=useState<Priorities>(),[message,notify]=useState(""),[loading,spin]=useState(false);
 const request=useRef(0);
 function reset(){
   request.current++;rank(undefined);notify("");spin(false);
 }
 useEffect(()=>()=>{request.current++},[]);
 async function refresh(){
   reset();
   const ticket=request.current;
   const data=await load(page);
   if(ticket===request.current){set(data);warn(false)}
 }
 async function reorder(){
   const ticket=++request.current;
   spin(true);notify("");
   try{
     const fresh=await load(page);
     if(ticket!==request.current)return;
     set(fresh);
     const result=await prioritize(fresh);
     if(ticket!==request.current)return;
     if(!result){notify("Sin informe de validación vigente. Se conserva el orden original.");return}
     rank(result);
     if(!result.ranked.length)notify("No hay tomas con evidencia suficiente en esta página.");
   }catch{
     if(ticket===request.current)notify("No se pudo verificar la prioridad. Se conserva el orden original.");
   }finally{if(ticket===request.current)spin(false)}
 }
 useEffect(()=>{let live=true;load(page).then(s=>{if(live)set(s)}).catch(()=>{if(live)warn(true)});return()=>{live=false}},[page]);
 if(error)return <button onClick={()=>refresh().catch(()=>warn(true))}>Reintentar carga</button>;
 if(!state)return <p role="status">Cargando estudio…</p>;
 if(datasets)return <div className="rv"><Versions state={state} refresh={refresh}/></div>;
 const visible=state.allowed?ranking:undefined;
 const choices=new Map(visible?.ranked.map((c,i)=>[c.take.id,{...c,index:i+1}]));
 const list=visible?[...visible.ranked.map(c=>c.take),...state.takes.filter(x=>!choices.has(x.id))]:state.takes;
 const t=list.find(x=>x.id===id)||list[0];
 const selected=t&&choices.get(t.id);
 function move(n:number){reset();set(undefined);select("");turn(n)}
 const pager=<div className="line">
  {page>0&&<button onClick={()=>move(page-1)}>Anterior</button>}
  <span>Página {page+1}</span>
  {state.takes.length===100&&<button onClick={()=>move(page+1)}>Siguiente</button>}
 </div>;
 if(!t&&page>0)return <section>{pager}<p>No hay más tomas.</p></section>;
 if(!t)return <section><h2>Sin tomas para revisar</h2><p>Graba una toma y guárdala en el Estudio.</p></section>;
 return <div className="rv">
  {state.allowed&&<div className="rv-active">
   <div className="line"><strong>Aprendizaje activo · Revisión</strong>
    <button aria-pressed={!!visible} disabled={loading} onClick={visible?reset:reorder}>
     {loading?"Verificando…":visible?"Volver al orden original":"Priorizar esta página"}</button>
   </div>
   <div role="status">
    {message&&<p>{message}</p>}
    {!visible&&!message&&<p>Ordena tomas sin etiquetar de participantes de entrenamiento según la validación por seña.</p>}
    {visible&&<>
     <small>Revisión {visible.revision} · Dataset v{visible.version} · {visible.ranked.length} con prioridad</small>
     {selected&&<p data-testid="active-reason"><strong>Prioridad {selected.index}</strong> · {selected.signal.errors} errores en {selected.signal.n} validaciones · Incertidumbre del grupo {Math.round(selected.signal.uncertainty*100)} % · {selected.support} participantes de entrenamiento</p>}
     <p>La prioridad corresponde al grupo de la propuesta. Revisa cada video antes de asignar la glosa.</p>
     {(visible.ambiguous>0||visible.unseen>0)&&<p>Sin clasificar por ambigüedad ({visible.ambiguous}) o por falta de historial ({visible.unseen}).</p>}
    </>}
   </div>
  </div>}
  <div className="rv-list" aria-label="Tomas por página">{pager}{list.map(x=>
   <button key={x.id} aria-pressed={x.id===t.id} onClick={()=>select(x.id)}>{choices.has(x.id)&&<b>{choices.get(x.id)?.index} · </b>}{x.participant} · {proposals[x.intent]}</button>)}</div>
  <Clip key={t.id+"-"+t.revision} take={t} metric={state.metrics.find(a=>a.take_id===t.id&&a.revision===t.revision)} allowed={state.allowed} test={state.test} refresh={refresh}/>
 </div>;
}
