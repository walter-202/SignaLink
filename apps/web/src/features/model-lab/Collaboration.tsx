"use client";

import {useEffect, useRef, useState} from "react";
import {CheckCircle2, ClipboardCopy, Eye, LockKeyhole, RefreshCw, Send, ShieldCheck, X} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import {proposals} from "./catalog";
import {digest, maxBytes} from "./studio-db";
import "./collaboration.css";

type Ready = {take_id:string; run:string; revision:number; participant:string; consent_ref:string; intent:number; region:string};
const labels = {pending:"Pendiente", approved:"Aprobada", repeat:"Repetición solicitada", rejected:"Rechazada", revoked:"Consentimiento retirado", stale:"Sin vigencia"};
const reasons = {hands:"Visibilidad de manos",framing:"Encuadre",meaning:"Significado incorrecto",variant:"Variante por confirmar",consent:"Sin autorización",other:"Otro motivo"};
type Task = {
  id:string; intent:number; region:string; status:keyof typeof labels; training:boolean;
  created_at:string; gloss:string|null; reason:keyof typeof reasons|null; note:string|null;
};
type Sent = Task & Pick<Ready,"take_id"|"participant"|"consent_ref">;
type Queue = {reviewer:boolean; synthetic:boolean; code:string|null; ready:Ready[]; sent:Sent[]; inbox:Task[]};
type Clip = {path:string; sha256:string; mime:string; bytes:number};
type Mutation = "assign"|"revoke"|"decide";
type Write = (action:Mutation,input:Record<string,unknown>)=>Promise<void>;
type Tab = "Recibidas"|"Asignar toma"|"Enviadas";
type Decision = "approved"|"repeat"|"rejected";
const isCode = (value:string)=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

async function request<T>(action:Mutation|"list"|"code"|"clip",input:Record<string,unknown>={}):Promise<T>{
  const {data,error}=await createClient().rpc("studio_collab",{p_action:action,p_input:input});
  if(error||!data)throw Error("collaboration");
  return data;
}

function Assignment({queue,busy,write,onQuality}:{queue:Queue;busy:boolean;write:Write;onQuality:()=>void}){
  const [id,pick]=useState("");
  const [code,type]=useState("");
  const [consent,share]=useState(false);
  const [training,train]=useState(false);
  const row=queue.ready.find(r=>r.take_id===id);
  const own=!!code&&queue.code?.toLowerCase()===code.toLowerCase();
  const valid=isCode(code)&&!own;
  function reset(){
    share(false);
    train(false);
  }
  return <div className="co-grid">
    <section className="co-stack">
      <small>Envío privado</small>
      <h3>Solicitar una revisión independiente</h3>
      {!queue.ready.length?<div className="co-stack">
        <p>No hay tomas disponibles. Graba en Estudio y comprueba la calidad con MediaPipe. Aquí aparecen solo las tomas aptas que puedes asignar.</p>
        <div className="co-tools"><button onClick={onQuality}>Comprobar calidad</button></div>
      </div>:<form className="co-stack" onSubmit={event=>{
        event.preventDefault();
        if(row&&consent&&valid&&!busy)void write("assign",{take_id:row.take_id,run:row.run,code,consent,training});
      }}>
        <label className="co-field">Toma para revisión
          <select aria-label="Toma para revisión" required disabled={busy} value={id} onChange={e=>{reset();pick(e.target.value)}}>
            <option value="">Elige una toma apta</option>
            {queue.ready.map(t=><option key={t.run} value={t.take_id}>{proposals[t.intent]} · {t.participant} · {t.region} · {t.take_id.slice(0,8)}</option>)}
          </select>
        </label>
        <label className="co-field">Código del revisor
          <input type="text" aria-label="Código del revisor" autoComplete="off" spellCheck={false} required disabled={busy}
            placeholder="Pega el código privado" aria-invalid={!!code&&!valid} value={code}
            onChange={e=>{reset();type(e.target.value.trim())}}/>
        </label>
        {!!code&&!valid&&<p role="alert" className="co-critical">{own?"Elige a otra persona. Tu código no es válido para una toma propia.":"Copia el código completo de 36 caracteres, incluidos los guiones."}</p>}
        <div className="co-frame">
          <h3>Alcance del consentimiento</h3>
          <p>{row?"Comprueba el permiso "+row.consent_ref+" antes de enviar.":"Elige una toma y verifica el permiso registrado."}</p>
        </div>
        <label className="co-check">
          <input type="checkbox" aria-label="Autorizo la revisión externa" checked={consent} disabled={!row||busy} required
            onChange={e=>{share(e.target.checked);if(!e.target.checked)train(false)}}/>
          <span>Confirmo el permiso para compartir este vídeo con el revisor elegido.</span>
        </label>
        <label className="co-check">
          <input type="checkbox" aria-label="Autorizo el entrenamiento" checked={training} disabled={!consent||busy} onChange={e=>train(e.target.checked)}/>
          <span>{queue.synthetic?"Simular permiso de entrenamiento en QA.":"Confirmo también el permiso para entrenar con esta toma."} <strong>Opcional.</strong></span>
        </label>
        <div className="co-row">
          <em>{training?(queue.synthetic?"Solo simulación":"Revisión y entrenamiento"):"Solo revisión lingüística"}</em>
          <button type="submit" className="primary" disabled={busy||!row||!consent||!valid}><Send/>Asignar tarea</button>
        </div>
      </form>}
    </section>
    <section className="co-stack co-privacy">
      <div className="co-tools"><ShieldCheck aria-hidden/><h3>Antes de compartir</h3></div>
      <ol>
        <li>Pide al revisor su código en <strong>Tareas → Recibidas → Mostrar código</strong>. Confirma su identidad por un canal privado.</li>
        <li>La otra cuenta verá la toma, la intención y la región. El vídeo puede identificar a la persona.</li>
        <li>Consulta la decisión o retira el consentimiento en <strong>Enviadas</strong>.</li>
      </ol>
      <p>La aprobación lingüística por sí sola no autoriza el uso para entrenar.</p>
    </section>
  </div>;
}

function ReviewCode({value}:{value:string|null}){
  const [code,reveal]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,notify]=useState("");
  const requestId=useRef(0);
  useEffect(()=>{
    const hide=()=>{if(document.hidden){requestId.current++;reveal("");notify("");setBusy(false)}};
    document.addEventListener("visibilitychange",hide);
    return ()=>{requestId.current++;document.removeEventListener("visibilitychange",hide)};
  },[]);
  async function show(){
    const id=++requestId.current;
    notify("");setBusy(true);
    try{
      const token=value||(await request<{code:string}>("code")).code;
      if(!isCode(token))throw Error();
      if(id===requestId.current)reveal(token);
    }catch{if(id===requestId.current)notify("No se pudo obtener tu código. Actualiza la bandeja.")}
    finally{if(id===requestId.current)setBusy(false)}
  }
  return <div className="co-note co-stack">
    <div className="co-row">
      <div className="co-tools"><LockKeyhole size={17}/><strong>Mi código de revisor</strong></div>
      {code?<div className="co-tools">
        <button onClick={async()=>{
          try{await navigator.clipboard.writeText(code);notify("Código copiado.")}
          catch{notify("Selecciona el código para copiarlo manualmente.")}
        }}><ClipboardCopy/>Copiar</button>
        <button onClick={()=>{reveal("");notify("")}}>Ocultar código</button>
      </div>:<button onClick={show} disabled={busy}><Eye/>Mostrar código</button>}
    </div>
    {code&&<><code data-testid="review-code">{code}</code><p>Compártelo solo con quien deba asignarte una toma.</p></>}
    {notice&&<p role="status">{notice}</p>}
  </div>;
}

function DecisionForm({task,busy,write}:{task:Task;busy:boolean;write:Write}){
  const [src,show]=useState("");
  const [played,mark]=useState(false);
  const [error,fail]=useState(false);
  const [gloss,type]=useState("");
  const [reason,pick]=useState("");
  const [note,comment]=useState("");
  const [confirmed,check]=useState(false);
  const [decision,choose]=useState<Decision>();
  useEffect(()=>{
    let live=true,url="";
    async function get(){
      const clip=await request<Clip>("clip",{id:task.id});
      if(!live)return;
      if(!["video/webm","video/mp4"].includes(clip.mime)||clip.bytes<1||clip.bytes>maxBytes)throw Error();
      const {data,error}=await createClient().storage.from("signalink-studio-qa").download(clip.path);
      if(!live)return;
      if(error||!data||data.size!==clip.bytes||await digest(data)!==clip.sha256)throw Error();
      if(!live)return;
      url=URL.createObjectURL(new Blob([data],{type:clip.mime}));
      show(url);
    }
    get().catch(()=>{if(live)fail(true)});
    return ()=>{live=false;if(url)URL.revokeObjectURL(url)};
  },[task.id]);
  if(error)return <p role="alert" className="co-critical">No se pudo verificar o reproducir el vídeo. Actualiza la bandeja y comprueba si sigue disponible.</p>;
  if(!src)return <p role="status">Verificando el vídeo privado…</p>;
  return <div className="co-grid co-frame">
    <div className="co-stack">
      <video controls playsInline controlsList="nodownload" disablePictureInPicture preload="metadata" src={src}
        aria-label="Vídeo privado de la toma" onError={()=>fail(true)} onEnded={()=>mark(true)} />
      <p>Revisa el significado, las manos, la orientación, el movimiento y la expresión facial. No guardes ni compartas copias.</p>
    </div>
    {decision?<div className="co-stack co-note">
      <h3>Revisar antes de guardar</h3>
      <strong>{labels[decision]}</strong>
      <p>{decision==="approved"?gloss.trim().toUpperCase():reasons[reason as keyof typeof reasons]}</p>
      {note.trim()&&<p>{note.trim()}</p>}
      <p>La decisión quedará registrada para esta toma y se cerrará el acceso al vídeo.</p>
      <div className="co-tools">
        <button disabled={busy} onClick={()=>choose(undefined)}>Volver a editar</button>
        <button className="primary" disabled={busy} onClick={()=>void write("decide",{
          id:task.id,decision,confirmed,gloss:decision==="approved"?gloss.trim():"",
          reason:decision==="approved"?"":reason,note:note.trim()
        })}>Confirmar decisión</button>
      </div>
    </div>:<div className="co-stack">
      <h3>Decisión lingüística</h3>
      <label className="co-field">Observación opcional
        <textarea aria-label="Observación" placeholder="Evita nombres y otros datos personales" rows={2} maxLength={240} value={note} onChange={e=>comment(e.target.value)}/>
      </label>
      {!played&&<p className="co-note">Reproduce el vídeo hasta el final para habilitar la decisión.</p>}
      <label className="co-check">
        <input type="checkbox" aria-label="He revisado la toma" disabled={!played} checked={confirmed} onChange={e=>check(e.target.checked)}/>
        <span>He revisado la toma y puedo emitir una decisión independiente.</span>
      </label>
      <label className="co-field">Glosa LSB
        <input aria-label="Glosa LSB" type="text" placeholder="Escribe la glosa para aprobar" value={gloss} maxLength={64} onChange={e=>type(e.target.value)}/>
      </label>
      <button className="primary" disabled={busy||!confirmed||!gloss.trim()} onClick={()=>choose("approved")}><CheckCircle2/>Aprobar glosa</button>
      <label className="co-field co-frame">Motivo para devolver o rechazar
        <select aria-label="Motivo" value={reason} onChange={e=>pick(e.target.value)}>
          <option value="">Selecciona el motivo</option>
          {Object.entries(reasons).map(([id,title])=><option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      <div className="co-tools">
        <button disabled={busy||!confirmed||!reason} onClick={()=>choose("repeat")}>Solicitar otra toma</button>
        <button className="co-danger" disabled={busy||!confirmed||!reason} onClick={()=>choose("rejected")}>Rechazar</button>
      </div>
    </div>}
  </div>;
}

function TaskItem({task,open,toggle,busy,write,synthetic}:{
  task:Task|Sent;open:boolean;toggle:()=>void;busy:boolean;write:Write;synthetic:boolean
}){
  const sent="participant" in task;
  const canWithdraw=sent&&task.status!=="revoked"&&task.status!=="stale";
  const active=task.status==="pending";
  return <section className="co-stack">
    <div className="co-row">
      <div className="co-stack">
        <small>Tarea {task.id.slice(0,8)} · {task.region}</small>
        <h3>{proposals[task.intent]}</h3>
      </div>
      <span className="co-badge" data-state={task.status}>{labels[task.status]}</span>
    </div>
    <div className="co-row">
      <div>
        {sent&&<em>{task.participant} · Permiso {task.consent_ref}</em>}
        <em>{new Date(task.created_at).toLocaleString("es-BO",{dateStyle:"medium",timeStyle:"short"})}</em>
      </div>
      {!sent&&active&&<button disabled={busy} className={open?"":"primary"} onClick={toggle} aria-expanded={open}>
        {open?<><X/>Cerrar toma</>:<><Eye/>Abrir toma</>}
      </button>}
      {canWithdraw&&!open&&<button className="co-danger" disabled={busy} onClick={toggle}>Retirar consentimiento</button>}
    </div>
    {(active||task.status==="approved")&&<p>{!task.training?"Solo revisión · Sin uso para entrenamiento":synthetic?
      "Permiso de entrenamiento simulado · Solo QA":"Permiso para revisión y entrenamiento"}</p>}
    {task.gloss&&<p><strong>Glosa aprobada · {task.gloss}</strong></p>}
    {task.reason&&<p>Motivo · {reasons[task.reason]}</p>}
    {task.note&&<p className="co-note">{task.note}</p>}
    {sent&&(task.status==="repeat"||task.status==="rejected")&&<p>Para volver a solicitar una revisión, graba una toma nueva y comprueba su calidad.</p>}
    {open&&canWithdraw&&<div className="co-stack co-critical">
      <strong>¿Retirar el permiso de esta toma?</strong>
      El revisor perderá el acceso y se invalidará el uso de la toma en los conjuntos de datos afectados. Una copia ya descargada no puede recuperarse.
      <div className="co-tools">
        <button disabled={busy} onClick={toggle}>Cancelar</button>
        <button className="co-danger" disabled={busy} onClick={()=>void write("revoke",{id:task.id})}>Confirmar retiro</button>
      </div>
    </div>}
    {open&&!sent&&active&&<DecisionForm task={task} busy={busy} write={write}/>}
  </section>;
}

export default function Collaboration({reviewer,onQuality}:{reviewer:boolean;onQuality:()=>void}){
  const [queue,setQueue]=useState<Queue>();
  const [tab,navigate]=useState<Tab>(reviewer?"Recibidas":"Asignar toma");
  const [open,expand]=useState("");
  const [busy,block]=useState(false);
  const [error,fail]=useState("");
  const [message,notify]=useState("");
  const pending=useRef(false);
  const generation=useRef(0);

  useEffect(()=>{
    const id=++generation.current;
    block(true);
    request<Queue>("list").then(result=>{
      if(id!==generation.current)return;
      setQueue(result);
      if(!result.reviewer)navigate("Asignar toma");
    }).catch(()=>{
      if(id===generation.current)fail("No se pudo abrir la bandeja. Comprueba el acceso y pulsa Actualizar.");
    }).finally(()=>{if(id===generation.current)block(false)});
    const hide=()=>{if(document.hidden)expand("")};
    document.addEventListener("visibilitychange",hide);
    return ()=>{generation.current++;document.removeEventListener("visibilitychange",hide)};
  },[]);

  async function refresh(action?:Mutation,input?:Record<string,unknown>){
    if(pending.current||busy)return;
    pending.current=true;
    const id=++generation.current;
    block(true);fail("");notify("");expand("");
    let saved=false;
    try{
      if(action){
        await request(action,input);
        saved=true;
      }
      if(id!==generation.current)return;
      setQueue(undefined);
      const result=await request<Queue>("list");
      if(id!==generation.current)return;
      setQueue(result);
      if(action==="assign")navigate("Enviadas");
      else if(!result.reviewer&&tab==="Recibidas")navigate("Asignar toma");
      notify(action==="assign"?"Tarea asignada. Sigue su estado en Enviadas.":
        action==="revoke"?"Consentimiento retirado. Se cerró el acceso a la toma.":
        action==="decide"?"Decisión guardada. La persona que envió la toma puede consultarla en Enviadas.":"Bandeja actualizada.");
    }catch{
      if(id!==generation.current)return;
      fail(saved?"Cambio guardado. Pulsa Actualizar para consultar el estado.":action==="assign"?
        "No se pudo confirmar la asignación. Comprueba el código, la vigencia de la toma y Enviadas antes de reintentar.":
        "No se pudo confirmar la operación. Verifica tu conexión y pulsa Actualizar antes de reintentar.");
    }finally{
      pending.current=false;
      if(id===generation.current)block(false);
    }
  }

  const allowed=reviewer&&queue?.reviewer;
  const tabs:Tab[]=allowed?["Recibidas","Asignar toma","Enviadas"]:["Asignar toma","Enviadas"];
  const tasks=tab==="Recibidas"?queue?.inbox:queue?.sent;
  return <div className="collab">
    <div className="co-row">
      <div><small>{queue?.synthetic?"Simulación de QA":"Lengua de señas boliviana"}</small><h2>Revisión entre cuentas</h2></div>
      <button onClick={()=>void refresh()} disabled={busy}><RefreshCw/>Actualizar</button>
    </div>
    {busy&&<p role="status">Actualizando tareas…</p>}
    {message&&<p role="status">{message}</p>}
    {error&&<p className="co-critical" role="alert">{error}</p>}
    {queue&&<>
      <div className="co-tabs" role="group" aria-label="Bandejas de tareas">
        {tabs.map(t=><button key={t} disabled={busy} aria-pressed={t===tab} onClick={()=>{
          expand("");navigate(t);fail("");notify("");
        }}>{t}</button>)}
      </div>
      {tab==="Asignar toma"?<Assignment queue={queue} busy={busy} write={refresh} onQuality={onQuality}/>:<>
        {tab==="Recibidas"&&allowed&&<ReviewCode value={queue.code}/>}
        {!tasks?.length?<section className="co-stack">
          <h3>{tab==="Recibidas"?"No tienes tareas asignadas":"Todavía no has enviado tomas"}</h3>
          <p>{tab==="Recibidas"?"Comparte tu código con quien grabó la toma y pulsa Actualizar cuando te avise.":"Abre Asignar toma para enviar una grabación apta con permiso de revisión."}</p>
        </section>:tasks.map(task=><TaskItem key={task.id} task={task} open={open===task.id}
          toggle={()=>expand(open===task.id?"":task.id)} synthetic={queue.synthetic} busy={busy} write={refresh}/>)}
      </>}
    </>}
  </div>;
}
