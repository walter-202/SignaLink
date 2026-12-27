"use client";
import {useEffect,useRef,useState} from "react";
import {ArrowRight,Download,ShieldCheck} from "lucide-react";
import {available,compareBank,reserve} from "./training-bank-run";
import {assertSeal,basic,type Dataset,type Model,type Seal} from "./training-bank";
import TrainingRegistry from "./TrainingRegistry";
import {applyChange,loadLedger,matches,type Ledger} from "./training-registry";
import "./training-bank.css";

type Report=Awaited<ReturnType<typeof compareBank>>;
const dimensions=["Nivel","Departamento","Participante","Seña"] as const;
const percent=(n:number)=>n.toLocaleString("es-BO",{style:"percent",maximumFractionDigits:1});
function download(name:string,content:unknown){
 const a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)],{type:"application/json"}));
 a.download=name+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}

function Results({report:r}:{report:Report}){
 const [dimension,change]=useState<typeof dimensions[number]>("Nivel");
 const [limit,more]=useState(10);
 const groups=r.groups[dimension];
 const t=r.total;
 const delta=(gain:number,loss:number)=>gain+" "+(gain===1?"ganado":"ganados")+" · "+loss+" "+(loss===1?"perdido":"perdidos");
 const reason=r.drops.length?"Se perdieron aciertos básicos en "+r.drops.join(", ")+".":
  t.lost?"La candidata perdió aciertos que la base conservaba.":null;
 const incomplete=r.absent.length>0||r.missing.length>0;
 return <div className="bk-results" data-testid="bank-result">
  <div className="bk-metrics">
   <div>Aciertos de la base<strong>{t.before} de {t.n}</strong>{percent(t.before/t.n)} de las tomas</div>
   <div>Aciertos de la candidata<strong>{t.after} de {t.n}</strong>{percent(t.after/t.n)} de las tomas</div>
   <div>Promedio por seña<strong>{percent(r.macroBefore)} → {percent(r.macroAfter)}</strong>Mismo peso por glosa</div>
  </div>
  <div className="bk-verdict" data-alert={!!reason||incomplete} role="status">
   <b>{reason|| (incomplete?"Falta evidencia del nivel básico.":"Sin aciertos perdidos en esta prueba.")}</b>
   <div>{delta(t.gained,t.lost)} · {basic.length-r.missing.length} de {basic.length} glosas básicas evaluadas.</div>
   {!!r.absent.length&&<div>La candidata no incluye {r.absent.join(", ")}.</div>}
   {!!r.missing.length&&<div>Faltan ejemplos de {r.missing.join(", ")}.</div>}
  </div>
  <div className="bk-coverage">{r.coverage.map(g=><div key={g.name}>
   <b>{g.name}</b> · {g.name==="Nuevas"?g.after+" de "+g.n+" aciertos en la candidata":
     g.name==="Sin cobertura"?g.n+" tomas":g.before+"/"+g.n+" → "+g.after+"/"+g.n+" aciertos"}
  </div>)}</div>
  <div className="tr-line">
   <h3>Resultados por grupo</h3>
   <select aria-label="Agrupar resultados" value={dimension} onChange={e=>{change(e.target.value as typeof dimension);more(10)}}>
    {dimensions.map(name=><option key={name}>{name}</option>)}
   </select>
  </div>
  <div className="bk-groups">
   {groups.slice(0,limit).map(g=><div key={g.name} className="bk-row">
    <div><b>{g.name}</b><span>{g.people} {g.people===1?"persona":"personas"} · {g.n} {g.n===1?"toma":"tomas"}</span></div>
    <div className="bk-pair"><span>Base <b>{g.before}/{g.n}</b></span><ArrowRight size={14} aria-hidden="true"/>
     <span>Candidata <b>{g.after}/{g.n}</b></span></div>
    <div className="bk-delta" data-drop={g.lost>0}>{delta(g.gained,g.lost)}</div>
   </div>)}
  </div>
  {groups.length>limit&&<button onClick={()=>more(limit+20)}>Mostrar más grupos</button>}
  <p>Los niveles siguen el vocabulario de SignaLink. Cada persona tiene un alias en este banco. Los grupos pequeños requieren más evidencia. Ningún resultado publica un modelo.</p>
  <button onClick={()=>download("SignaLink-banco-v"+r.seal.version+"-comparacion",r)}><Download size={15}/>Descargar comparación</button>
 </div>;
}

export default function TrainingBank({data}:{data:Dataset}){
 const [jobs,setJobs]=useState<Model[]>([]),[base,setBase]=useState(""),[candidate,setCandidate]=useState("");
 const [ledger,updateLedger]=useState<Ledger>();
 const [seal,setSeal]=useState<Seal>(),[report,setReport]=useState<Report>();
 const [message,notify]=useState(""),[busy,setBusy]=useState(false),[loaded,ready]=useState(false);
 const active=useRef<AbortController|null>(null),picker=useRef<HTMLInputElement>(null);
 useEffect(()=>{
  let live=true;
  available(data.synthetic).then(rows=>{
   if(!live)return;
   setJobs(rows);setBase(rows[1]?.id??"");setCandidate(rows[0]?.id??"");ready(true);
  }).catch(()=>{if(live)notify("No se pudieron consultar las revisiones. Actualiza el panel.")});
  return ()=>{live=false;active.current?.abort();active.current=null};
 },[data.synthetic]);
 const a=jobs.find(j=>j.id===base),b=jobs.find(j=>j.id===candidate);
 const same=!!a&&!!b&&a.model_sha256===b.model_sha256;
 function selectReference(state:Ledger,options=jobs){
  updateLedger(state);
  const ref=state.stack.at(-1);
  if(ref){
   const selected=options.find(j=>matches(j,ref));
   setBase(selected?.id??"");
   setCandidate(options.find(j=>j.revision>ref.revision&&j.model_sha256!==ref.sha256)?.id??"");
  }
 }
 async function run(kind:"seal"|"compare"|"promote"|"rollback"|"stage",file?:File,share?:number){
  if(active.current)return;
  const ctrl=new AbortController();
  active.current=ctrl;
  const timer=setTimeout(()=>ctrl.abort(),180000);
  if(kind==="seal"||kind==="compare")setReport(undefined);
  setBusy(true);
  notify(kind==="seal"?"Verificando las tomas de prueba…":kind==="compare"?"Verificando el banco y ejecutando ambos modelos…":"Verificando la vigencia de las revisiones…");
  try{
   if(kind==="seal"){
    setSeal(undefined);updateLedger(undefined);
    const {seal:current}=await reserve(data,ctrl.signal);
    if(file){
     if(file.size>4096)throw Error("Manifiesto inválido.");
     assertSeal(JSON.parse(await file.text()),current);
    }
    ctrl.signal.throwIfAborted();
    setSeal(current);
    const [state,options]=await Promise.all([loadLedger(current).catch(()=>undefined),available(data.synthetic).catch(()=>jobs)]);
    ctrl.signal.throwIfAborted();
    setJobs(options);
    if(state)selectReference(state,options);
   }else if((kind==="promote"||kind==="rollback"||kind==="stage")&&ledger&&seal){
    const change=kind==="stage"?{kind,share:share!} as const:kind==="rollback"?{kind} as const:a&&b&&report?{kind,base:a,candidate:b,report} as const:null;
    if(!change)throw Error("Repite la comparación.");
    const state=await applyChange(data,seal,ledger,change,ctrl.signal);
    ctrl.signal.throwIfAborted();
    selectReference(state);setReport(undefined);
    notify(kind==="stage"?"Distribución actualizada.":kind==="promote"?"Referencia central actualizada.":"Se restauró la referencia anterior y se pausó la distribución.");
    return;
   }else if(kind==="compare"&&a&&b&&seal){
    const result=await compareBank(data,seal,a,b,ctrl.signal);
    ctrl.signal.throwIfAborted();
    setReport(result);
   }
   notify("");
  }catch(error){
   if(active.current===ctrl){
    if(kind==="compare")setSeal(undefined);
    if(kind==="promote"||kind==="rollback"||kind==="stage"){setReport(undefined);updateLedger(undefined)}
    notify(ctrl.signal.aborted?"Comparación interrumpida.":error instanceof Error&&error.message&&!/JSON|unexpected/i.test(error.message)
      ?error.message:"No se pudo verificar el banco. Comprueba el archivo y la conexión.");
   }
  }finally{
   clearTimeout(timer);
   if(active.current===ctrl){active.current=null;setBusy(false)}
  }
 }
 return <section className="bk" aria-label="Banco de evaluación LSB">
  <div className="tr-line"><h2>Banco de evaluación LSB</h2><span className="bk-chip"><ShieldCheck size={15}/>Solo prueba · v{data.version}</span></div>
  <p>Compara dos revisiones en las mismas tomas, sin entrenar ni activar la cámara.
  {data.synthetic&&" Simulación con datos sintéticos. No mide la precisión de LSB real."}</p>
  <div className="bk-seal">
   <div>{seal?<><b>{seal.total} tomas fijadas</b><span title={seal.sha256}>SHA-256 · {seal.sha256.slice(0,16)}…</span></>:
    <><b>Fija la reserva de este dataset</b><span>Guarda su manifiesto para repetir la prueba mientras la versión siga vigente.</span></>}</div>
   <div className="bk-actions">
    {seal?<><button disabled={busy} onClick={()=>run("seal")}>Actualizar banco</button><button disabled={busy} onClick={()=>download("SignaLink-banco-v"+data.version,seal)}>Guardar manifiesto</button></>:
     <button disabled={busy||!loaded} className="primary" onClick={()=>run("seal")}>Fijar banco</button>}
    <input ref={picker} type="file" accept=".json" hidden aria-label="Manifiesto del banco"
     onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void run("seal",file)}}/>
    <button disabled={busy||!loaded} onClick={()=>picker.current?.click()}>Abrir manifiesto</button>
   </div>
  </div>
  <div className="bk-controls">
   {(["Base","Candidata"] as const).map((name,i)=><label key={name}>{name}
    <select aria-label={name} disabled={busy} value={i?candidate:base}
     onChange={e=>{setReport(undefined);notify("");(i?setCandidate:setBase)(e.target.value)}}>
     <option value="">Selecciona una revisión</option>
     {jobs.map(j=><option key={j.id} value={j.id}>r{j.revision} · Dataset v{j.version} · {j.metrics.labels.length} glosas</option>)}
    </select></label>)}
   <button className="primary" disabled={busy||!seal||!a||!b||same} onClick={()=>run("compare")}>Comparar modelos</button>
  </div>
  {loaded&&jobs.length<2&&<p>Necesitas dos revisiones neuronales terminadas del mismo tipo de datos.</p>}
  {jobs.length===100&&<p>Se muestran las últimas cien revisiones compatibles.</p>}
  {same&&<p>Elige dos modelos con pesos distintos.</p>}
  {message&&<p role="status">{message}</p>}
  {busy&&<button onClick={()=>active.current?.abort()}>Cancelar evaluación</button>}
  {report&&<Results report={report}/>}
  {seal&&ledger&&<TrainingRegistry key={[base,candidate,ledger.events.length,!!report].join("-")} ledger={ledger} base={a} seal={seal} report={report} busy={busy} data={data} current={jobs.find(j=>ledger.stack.length&&matches(j,ledger.stack.at(-1)!))} change={(kind,share)=>void run(kind,undefined,share)} save={download}/>}
  {seal&&!ledger&&!busy&&<p role="alert">Registro central no disponible. Verifica la sesión y pulsa Actualizar banco antes de hacer otro cambio.</p>}
 </section>;
}
