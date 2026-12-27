"use client";
import {useState,useEffect,useRef} from "react";
import {Video, Circle, Square, ShieldCheck, Trash2, Film, RefreshCw} from "lucide-react";
import {useOffline} from "@/components/Pwa";
import {verifyRequest,type Request} from "./training-requests";
import {proposals} from "./catalog";
import {listTakes,download,update,save,remove,maxBytes,digest,type Take,type Draft} from "./studio-db";
import "./studio.css";

const regions={BO:"Sin especificar",LP:"La Paz",CB:"Cochabamba",SC:"Santa Cruz",OR:"Oruro",PT:"Potosí",CH:"Chuquisaca",TJ:"Tarija",BE:"Beni",PD:"Pando"};
const seconds=(ms:number)=>(ms/1000).toFixed(1).replace(".",",")+" s";
export default function Studio({batchNo,initialIntent,targetLabel,request}:{request?:Request;batchNo:number;initialIntent?:number;targetLabel?:string}){
 const [participant,setP]=useState(""), [consent,setC]=useState(""), [approved,approve]=useState(false);
 const [intent,choose]=useState(initialIntent!==undefined&&proposals[initialIntent]?String(initialIntent):""),[region,area]=useState("BO"),[batch,setBatch]=useState(batchNo);
 const [rows,setRows]=useState<Take[]>([]),[edit,editing]=useState<Take|null>(null),[confirm,ask]=useState("");
 const [draft,setDraft]=useState<Draft|null>(null),[current,show]=useState<Take|null>(null);
 const [stream,setStream]=useState<MediaStream|null>(null),[playback,play]=useState<Blob|null>(null);
 const [recording,record]=useState(false), [elapsed,tick]=useState(0),[busy,wait]=useState(false);
 const [notice,say]=useState(""), [failure,warn]=useState("");
 const alive=useRef(false), video=useRef<HTMLVideoElement>(null), live=useRef<MediaStream|null>(null);
 const recorder=useRef<MediaRecorder|null>(null),timer=useRef(0),stopAt=useRef(0),lock=useRef(false);
 const offline=useOffline();
 const participantOK=/^P-[0-9]{3,8}$/.test(participant);
 const consentOK=/^C-[0-9]{3,8}$/.test(consent);
 const batchOK=Number.isInteger(batch)&&batch>=1&&batch<=999;
 const issue=request&&intent!==String(request.id)?"Comprueba la intención de la solicitud.":
   intent===""?"Selecciona una intención.":
   !participantOK?"Escribe P- seguido de 3 a 8 cifras en Participante.":
   !consentOK?"Escribe C- seguido de 3 a 8 cifras en Consentimiento.":
   !batchOK?"Elige un lote entero del 1 al 999.":
   !approved?"Verifica el permiso y marca Autorización registrada.":"";
 const valid=!issue;
 const blocked=!!(busy||stream||draft||edit);
 function clearTimers(){window.clearInterval(timer.current);window.clearTimeout(stopAt.current)}
 function stopTracks(){
   clearTimers();
   const s=live.current;live.current=null;s?.getTracks().forEach(t=>t.stop());
 }
 function discard(){
   stopTracks();setStream(null);play(null);setDraft(null);show(null);record(false);tick(0);warn("");say("");
 }
 async function task(fn:()=>Promise<void>,msg:string){
   if(lock.current)return;
   lock.current=true;wait(true);warn("");say("");
   try{await fn()}catch{if(alive.current)warn(msg)}finally{lock.current=false;if(alive.current)wait(false)}
 }
 const refresh=async()=>{const data=await listTakes();if(alive.current)setRows(data)};
 useEffect(()=>{
   alive.current=true;
   void task(refresh,"No se pudo cargar la lista. Verifica tu conexión y actualiza.");
   function release(){
     const r=recorder.current;
     if(r?.state==="recording")r.stop();
     stopTracks();setStream(null);
   }
   function hidden(){if(document.hidden)release()}
   document.addEventListener("visibilitychange",hidden);
   window.addEventListener("pagehide",release);
   return ()=>{
     alive.current=false;
     document.removeEventListener("visibilitychange",hidden);
     window.removeEventListener("pagehide",release);
     if(recorder.current)recorder.current.onstop=null;
     release();
   }
 },[]);
 useEffect(()=>{
   if(!draft&&!recording)return;
   const prevent=(e:BeforeUnloadEvent)=>e.preventDefault();
   window.addEventListener("beforeunload",prevent);return ()=>window.removeEventListener("beforeunload",prevent)
 },[draft,recording]);
 useEffect(()=>{
   const el=video.current;
   if(!el||(!stream&&!playback))return;
   const url=playback?URL.createObjectURL(playback):"";
   if(stream)el.srcObject=stream;else el.src=url;
   if(window.innerWidth<=850)el.closest("section")?.scrollIntoView({block:"center"});
   void el.play().catch(()=>{});
   return ()=>{el.pause();el.srcObject=null;el.removeAttribute("src");el.load();if(url)URL.revokeObjectURL(url)};
 },[stream,playback]);
 async function authorized(){
   if(!request)return true;
   try{await verifyRequest(request,participant);return alive.current&&!document.hidden}
   catch(error){
     if(alive.current)warn(error instanceof Error&&error.message==="participant"
       ?"Este participante está reservado para validación o prueba. Elige otra persona."
       :"No se pudo verificar la solicitud. Revisa la conexión y la vigencia de la versión.");
     return false;
   }
 }
 function camera(){
   if(!valid)return;
   void task(async()=>{
     if(!await authorized())return;
     discard();ask("");
     if(!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia)throw Error();
     const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:"user",width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30}}});
     if(!alive.current||document.hidden){s.getTracks().forEach(t=>t.stop());return}
     live.current=s;setStream(s);
     s.getVideoTracks()[0].onended=()=>{if(live.current===s){stopTracks();setStream(null);warn("La cámara se desconectó.")}};
   },"No se pudo abrir la cámara. Revisa el permiso y usa un navegador con grabación de video en HTTPS.");
 }
 function start(){
   if(!stream||!valid||recorder.current?.state==="recording")return;
   try{
     const mimeType=["video/webm;codecs=vp8","video/webm","video/mp4"].find(x=>MediaRecorder.isTypeSupported(x));
     if(!mimeType)throw Error();
     const rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:1800000});
     const parts:Blob[]=[];let size=0,failed=false;
     recorder.current=rec;
     rec.ondataavailable=e=>{
       size+=e.data.size;
       if(size>maxBytes){failed=true;if(rec.state==="recording")rec.stop()}
       else if(e.data.size)parts.push(e.data);
     };
     rec.onerror=()=>{failed=true;stopTracks();record(false);setStream(null);warn("Grabación interrumpida. Repite la toma.")};
     const then=performance.now();
     rec.onstop=()=>{
       if(!alive.current)return;
       const duration_ms=Math.round(performance.now()-then);
       stopTracks();setStream(null);record(false);
       if(failed||duration_ms<500||duration_ms>16000||!size){warn("Toma inválida. Graba de 1 a 15 segundos, hasta 8 MB.");return}
       const media=new Blob(parts,{type:mimeType.split(";")[0]});
       void task(async()=>{
         const sha256=await digest(media);
         if(alive.current){setDraft({media,duration_ms,id:crypto.randomUUID(),sha256});play(media)}
       },"No se pudo preparar la toma. Graba de nuevo.");
     };
     rec.start(500);record(true);tick(0);
     timer.current=window.setInterval(()=>tick(Math.floor((performance.now()-then)/1000)),200);
     stopAt.current=window.setTimeout(()=>{if(rec.state==="recording")rec.stop()},15000);
   }catch{discard();warn("Este dispositivo no admite los formatos de grabación disponibles.")}
 }
 function persist(){
   if(!draft||!valid||offline)return;
   void task(async()=>{
     if(!await authorized())return;
     const row=await save(draft,{participant,consent_ref:consent,consent_confirmed:true,intent:Number(intent),batch,region});
     setRows(old=>[row,...old.filter(t=>t.id!==row.id)]);setDraft(null);show(row);approve(false);setP("");setC("");
     say("Toma guardada en QA. Pendiente de revisión lingüística.");
   },"No se pudo confirmar el guardado. La toma sigue aquí. Reintenta con conexión o actualiza la lista.");
 }
 function change(r:Take){
   video.current?.closest(".st-grid")?.scrollIntoView({block:"start"});
   editing(r);choose(String(r.intent));area(r.region);setBatch(r.batch);
   setP(r.participant);setC(r.consent_ref);approve(false);ask("");say("");warn("");
 }
 function finishEdit(){editing(null);setP("");setC("");approve(false);choose(request?String(request.id):"");show(null);play(null)}
 function modify(){
   if(!edit||intent==="")return;
   void task(async()=>{
     const next=await update(edit,Number(intent),region);
     setRows(old=>old.map(r=>r.id===next.id?next:r));finishEdit();say("Etiqueta actualizada.");
   },"No se pudo editar. Cancela y actualiza la lista para comprobar la última versión.");
 }
 const ready=rows.filter(r=>r.status==="pending");
 const title=recording?"Grabando":stream?"Cámara activa":draft?"Vista previa":current?"Reproducción":"Cámara apagada";
 return <div className="studio" data-unsaved-take={!!(recording||draft||edit)}>
   <div className="st-head"><div><h2>Estudio de grabación</h2><p>Lengua de Señas Boliviana · Video sin audio</p></div>
   <span className="tag"><ShieldCheck size={16}/> Archivo privado</span></div>
   {offline&&<p className="warning" role="status">Sin conexión. {draft?"La toma sigue en memoria. ":""}Reconéctate para guardar. No cierres esta pantalla.</p>}
   {notice&&<div role="status">{notice}</div>}
   {failure&&<p role="alert" className="warning">{failure}</p>}
   <div className="st-grid">
    <section className="st-camera">
     <div className="st-monitor">
      {(stream||playback)?<video ref={video} data-testid="studio-video" autoPlay muted playsInline controls={!!playback} aria-label={title}/>:
       <div className="st-idle"><Video size={36}/><strong>Prepara el encuadre</strong><span>Mantén visibles la cara, el torso y ambas manos.</span></div>}
      <span className={"st-live"+(recording?" is-rec":"")}>{recording&&<i/>}{title}{recording?" · 00:"+String(elapsed).padStart(2,"0"):""}</span>
     </div>
     <div className="st-buttons">
     {stream?recording?<button className="st-stop" onClick={()=>{if(recorder.current?.state==="recording")recorder.current.stop()}}><Square size={15} fill="currentColor"/>Detener</button>:
     <><button className="primary" onClick={start}><Circle size={14} fill="currentColor"/>Grabar</button><button onClick={discard}>Apagar cámara</button></>:
     draft?<><button className="primary" onClick={persist} disabled={busy||offline||!valid}>Guardar en QA</button>
      <button disabled={busy} onClick={discard}>Descartar</button></>:
     edit?<><button className="primary" disabled={busy||offline||intent===""} onClick={modify}>Guardar cambios</button>
     <button disabled={busy} onClick={finishEdit}>Cancelar</button></>:
     <button className="primary" onClick={camera} disabled={busy||!valid} aria-describedby="st-ready"><Video size={17}/>Activar cámara</button>}
     </div>
     {!stream&&!draft&&!edit&&<p id="st-ready" role="status" aria-atomic="true" className="quiet">
       {busy?"":issue||"Datos completos. Activa la cámara cuando estés listo."}
     </p>}
     <em>{busy?"Procesando…":draft?seconds(draft.duration_ms)+" · Solo en memoria hasta guardar.":current?current.participant+" · "+proposals[current.intent]+" · "+seconds(current.duration_ms):"Máximo 15 s por toma · 8 MB · Sin micrófono"}</em>
    </section>
    <section className="st-form"><h3>{edit?"Corregir etiqueta":"Datos de la toma"}</h3>
      {!edit&&request&&<p className="st-request">Refuerzo del dataset v{request.version}{request.origin?" · revisión "+request.origin.revision:""} · Prioriza participantes nuevos. La solicitud no autoriza el uso para entrenamiento.</p>}
      {!edit&&targetLabel&&intent===String(initialIntent)&&<p role="note">
       Objetivo de la toma · <strong>{targetLabel}</strong>. Es una orientación en español.
       La glosa se asigna durante la revisión lingüística.
      </p>}
     {!edit&&<em id="st-codes">Usa códigos sin nombres. Escribe P- y C- seguidos de 3 a 8 cifras cada uno.</em>}
     <fieldset disabled={!!(busy||stream)}>
      <label>Intención<select aria-label="Intención" required disabled={!!request&&!edit} value={intent} onChange={e=>choose(e.target.value)}>
       <option value="" disabled>Selecciona una intención</option>
       {proposals.map((x,i)=><option value={i} key={i}>{x}</option>)}</select></label>
      <div className="st-pair"><label>Participante<input aria-label="Participante" placeholder="P-001" disabled={!!(draft||edit)} required aria-describedby={edit?undefined:"st-codes"} aria-invalid={!!participant&&!participantOK} value={participant} onChange={e=>{approve(false);setP(e.target.value.trim().toUpperCase())}}/></label>
       <label>Consentimiento<input aria-label="Consentimiento" placeholder="C-001" disabled={!!(draft||edit)} required aria-describedby={edit?undefined:"st-codes"} aria-invalid={!!consent&&!consentOK} value={consent} onChange={e=>{approve(false);setC(e.target.value.trim().toUpperCase())}}/></label></div>
      <div className="st-pair"><label>Región<select value={region} onChange={e=>area(e.target.value)}>{Object.entries(regions).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
       <label>Lote<input type="number" required aria-invalid={!batchOK} aria-describedby="st-batch" min={1} max={999} disabled={!!(draft||edit)} value={batch||""} onChange={e=>setBatch(+e.target.value)}/></label></div>
      <em id="st-batch">Lote del 1 al 999, sin decimales. La región es opcional.</em>
      {!edit&&<label className="st-auth"><input type="checkbox" required aria-describedby="st-permission" checked={approved} onChange={e=>approve(e.target.checked)}/>Autorización registrada</label>}
     </fieldset>
     {!edit&&<em id="st-permission">Confirma que la persona autorizó la grabación y la revisión. El entrenamiento requiere un permiso adicional.</em>}
    </section>
   </div>
   <section className="st-library">
    <div className="st-head"><div><h3>Mis tomas · {ready.length}</h3><p>Últimos 100 registros privados de esta cuenta. Otras cuentas no ven tus tomas.</p></div>
    <button disabled={busy||offline||recording} onClick={()=>void task(refresh,"No se pudo actualizar la lista.")}><RefreshCw size={15}/>Actualizar</button></div>
    {!rows.length&&!busy&&<div className="st-empty"><Film size={20}/>Aún no hay tomas guardadas.</div>}
    {rows.map(r=><div data-testid="studio-row" className="st-row" key={r.id}>
      <div><strong>{proposals[r.intent]}</strong><em>{r.participant} · Lote {r.batch} · {r.region} · {seconds(r.duration_ms)} · {new Date(r.created_at).toLocaleDateString("es-BO")}</em></div>
      <span className="st-pending">{r.status==="pending"?"Pendiente de revisión":"Subida incompleta"}</span>
      <div className="st-buttons">
       {confirm===r.id?<><button className="st-stop" disabled={blocked||offline} onClick={()=>void task(async()=>{
         await remove(r);if(current?.id===r.id)discard();setRows(old=>old.filter(t=>t.id!==r.id));ask("");say("Toma eliminada de QA.");
       },"No se pudo completar la eliminación. Actualiza y vuelve a intentarlo.")}>Sí, eliminar</button><button onClick={()=>ask("")}>Cancelar</button></>:
       <>{r.status==="pending"&&<><button disabled={blocked||offline} onClick={()=>void task(async()=>{
          const blob=await download(r);play(blob);show(r);
       },"No se pudo verificar el archivo. Revisa tu conexión y vuelve a intentarlo.")}>Reproducir</button>
       <button disabled={blocked||offline} onClick={()=>change(r)}>Editar etiqueta</button></>}
       <button className="st-trash" disabled={blocked||offline} onClick={()=>ask(r.id)}><Trash2 size={15}/>Eliminar toma</button></>}
      </div>
    </div>)}
   </section>
 </div>;
}
