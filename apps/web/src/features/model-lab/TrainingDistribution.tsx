import {useEffect,useRef,useState} from "react";
import {deliveryProfiles,levels,levelIds,planDelivery,type Level} from "./training-delivery";
import type {Dataset,Model,Seal} from "./training-bank";
import {probeDelivery,type PerformanceSample} from "./training-bank-run";
import {footprint,loadLedger,type Ledger} from "./training-registry";

function device(){
 const nav=navigator as Navigator & {deviceMemory?:number;connection?:{saveData?:boolean}};
 return {memoryGiB:nav.deviceMemory,cores:nav.hardwareConcurrency,online:nav.onLine,
  saveData:nav.connection?.saveData,wasm:typeof WebAssembly!=="undefined"};
}

// An advisory sample for the owner's QA browsers, never an authorization check.
function cohort(key:string){
 try{
  const name="signalink.rollout."+key;
  const previous=localStorage.getItem(name);
  if(previous!==null&&/^\d{1,2}$/.test(previous))return Number(previous);
  const value=Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/4294967296*100);
  localStorage.setItem(name,String(value));
  return value;
 }catch{return -1}
}

export default function TrainingDistribution({ledger,data,seal,current,busy,stage}:{
 ledger:Ledger;data:Dataset;seal:Seal;current?:Model;busy:boolean;stage:(share:number)=>void
}){
 const [bucket,assign]=useState(-1);
 const [level,choose]=useState<Level>("basic");
 const [confirm,ask]=useState<number>();
 const [loading,setLoading]=useState(false);
 const [message,notify]=useState("");
 const [profile,refresh]=useState(device);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>{
  assign(cohort(ledger.key));
  function update(){refresh(device());notify("")}
  window.addEventListener("offline",update);window.addEventListener("online",update);
  return ()=>{active.current?.abort();window.removeEventListener("offline",update);window.removeEventListener("online",update)};
 },[ledger.key]);
 useEffect(()=>{if(busy){ask(undefined);active.current?.abort()}},[busy]);
 const share=ledger.share;
 const next=share===0?10:share===10?50:share===50?100:null;
 const perf=[...ledger.events].reverse().find(e=>e.kind==="promote"&&e.to.id===current?.id)?.evidence?.performance;
 const plan=(p:PerformanceSample,hardware=profile)=>planDelivery(level,{labels:current?.metrics.labels??[],
    modelBytes:p.modelBytes,memoryBytes:footprint(p)??0,p95Ms:p.p95Ms},hardware,share,bucket);
 const result=perf&&plan(perf);
 const budget=result&&deliveryProfiles[result.profile];
 async function test(){
  if(!current||!perf||active.current||busy)return;
  const ctrl=new AbortController();active.current=ctrl;
  const timeout=setTimeout(()=>ctrl.abort(),180000);
  async function verify(){
   const fresh=await loadLedger(seal);
   ctrl.signal.throwIfAborted();
   if(fresh.key!==ledger.key||fresh.events.length!==ledger.events.length||fresh.share!==share||
      fresh.stack.at(-1)?.sha256!==current?.model_sha256)throw Error();
  }
  setLoading(true);notify("Verificando la etapa y el origen del modelo…");
  try{
   await verify();
   const pre=plan(perf,device());
   if(!pre.eligible){notify(pre.reason);return}
   const sample=await probeDelivery(data,seal,current,ctrl.signal,verify);
   await verify();
   const local=plan(sample,device());
   notify(local.eligible&&local.level?
    "Prueba completada · "+levels[local.level].title+" · "+sample.count+" tomas · p95 "+
    (sample.p95Ms<.1?"< 0,1":sample.p95Ms.toLocaleString("es-BO",{maximumFractionDigits:2}))+" ms · "+
    ((footprint(sample)??0)/1048576).toLocaleString("es-BO",{maximumFractionDigits:2})+" MiB.":local.reason);
  }catch{notify(ctrl.signal.aborted?"Prueba interrumpida.":"No se pudo verificar la prueba. Actualiza el banco y revisa la etapa.")}
  finally{clearTimeout(timeout);setLoading(false);active.current=null}
 }
 return <section aria-label="Distribución progresiva" className="rg-confirm">
  <h3>Distribución de prueba · {share===0?"Pausada":share+" %"}</h3>
  <p>La etapa selecciona una proporción aproximada de tus navegadores. Cada equipo prueba la referencia al solicitarlo. La cámara sigue sin cambios.</p>
  {perf&&result&&budget?<><label>Nivel de prueba
   <select style={{display:"block",width:"100%",maxWidth:"100%",minWidth:0}} value={level} disabled={busy||loading}
    onChange={e=>{choose(e.target.value as Level);notify("")}}>
    {levelIds.map(id=><option key={id} value={id}>{levels[id].title}</option>)}
   </select></label>
   <p>Perfil {budget.title} · descarga hasta {budget.modelBytes/1048576} MiB · memoria hasta {budget.memoryBytes/1048576} MiB · p95 hasta {budget.p95Ms} ms.</p>
   <p role="status">{result.reason}</p>
   {!!result.missing.length&&<details><summary>Ver señas faltantes ({result.missing.length})</summary>{result.missing.join(", ")}</details>}
   {result.level&&<button disabled={busy||loading} onClick={test}>Probar en este dispositivo</button>}
  </>:<p>{ledger.stack.length===1?"Promueve otra candidata para iniciar una nueva prueba.":"La referencia no está disponible. Actualiza el banco o vuelve a una revisión anterior."}</p>}
  {loading&&<button onClick={()=>active.current?.abort()}>Cancelar prueba</button>}
  {message&&<p style={{marginTop:10}} role="status">{message}</p>}
  <div className="rg-actions">
   {next&&perf&&<button disabled={busy||loading} onClick={()=>ask(next)}>{share?"Ampliar al ":"Reanudar al "}{next} %</button>}
   {share>0&&<button disabled={busy||loading} onClick={()=>ask(0)}>Pausar distribución</button>}
  </div>
  {confirm!==undefined&&<div className="rg-actions"><p>{confirm?"La prueba pasará al "+confirm+" % de los navegadores de tu cuenta.":"Se detendrán las nuevas pruebas."}</p>
   <button disabled={busy||loading} onClick={()=>{stage(confirm);ask(undefined)}}>Confirmar etapa</button>
   <button onClick={()=>ask(undefined)}>Cancelar cambio</button>
  </div>}
 </section>;
}
