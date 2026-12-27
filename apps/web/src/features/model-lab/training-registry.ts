import {createClient} from "@/lib/supabase/client";
import {fingerprint,type Model,type Seal} from "./training-bank";
import {checkOrigin,type compareBank,type PerformanceSample} from "./training-bank-run";
import type {Dataset} from "./training-bank";

export type Report=Awaited<ReturnType<typeof compareBank>>;
export const policy={id:"lsb-qa/v1",people:3,minRecall:.8,maxP95:33,maxBytes:64*1024*1024} as const;

export function footprint(p:PerformanceSample){
 const bytes=[p.modelBytes,p.wasmBytes,p.bankBytes,p.ioBytes];
 if(bytes.some(n=>n===null||!Number.isSafeInteger(n)||n<=0))return null;
 return p.modelBytes+p.wasmBytes!+p.bankBytes+p.ioBytes;
}

// A promotion changes the comparison baseline in this browser only.
// It never grants camera execution, including for non-synthetic jobs.
export function assess(report:Report){
 const [base,candidate]=report.models;
 const p=report.performance[1],memory=footprint(p);
 const signs=new Map(report.groups.Seña.map(g=>[g.name,g]));
 const introduced=candidate.labels.filter(l=>!base.labels.includes(l));
 const weak=candidate.labels.filter(l=>{
  const g=signs.get(l);
  return !g||g.people<policy.people||g.after/g.n<policy.minRecall;
 });
 const reasons:string[]=[];
 if(base.sha256===candidate.sha256||candidate.revision<=base.revision)
  reasons.push("Elige una revisión posterior con pesos distintos.");
 if(report.missing.length||report.absent.length)
  reasons.push("Faltan glosas básicas en el banco o en la candidata.");
 if(base.labels.some(l=>!candidate.labels.includes(l)))
  reasons.push("La candidata elimina salidas de la base.");
 if(report.total.lost>0)
  reasons.push(report.drops.length?"Hay pérdidas básicas en "+report.drops.join(", ")+".":"Se perdieron aciertos de la base.");
 if(!introduced.length||report.total.after<=report.total.before||report.macroAfter<report.macroBefore)
  reasons.push("Se necesita ampliar el vocabulario, ganar aciertos y mantener el promedio por seña.");
 if(weak.length)reasons.push("Sin evidencia suficiente o por debajo del mínimo · "+weak.slice(0,8).join(", ")+(weak.length>8?"…":""));
 if(!Number.isFinite(p.p95Ms)||!Number.isFinite(p.p50Ms)||p.p50Ms<0||p.p95Ms<p.p50Ms||
    p.p95Ms>policy.maxP95||p.count!==report.total.n||p.count<30)
  reasons.push("La latencia supera el límite o faltan mediciones.");
 if(memory===null||memory>policy.maxBytes||p.bankBytes!==p.count*4140*4)
  reasons.push("La memoria supera el límite o no pudo medirse.");
 return {policy,memory,introduced,reasons};
}

type Ref={id:string;revision:number;version:number;sha256:string};
function ref(job:Model):Ref{
 return {id:job.id,revision:job.revision,version:job.version,sha256:job.model_sha256};
}
export function matches(job:Model,target:Ref){
 return job.id===target.id&&job.revision===target.revision&&job.version===target.version&&job.model_sha256===target.sha256;
}
type Event={kind:"promote"|"rollback";at:string;from:Ref;to:Ref;lineage:string;
 evidence?:{policy:typeof policy;performance:PerformanceSample;before:number;after:number;total:number}};
export type Ledger={key:string;stack:Ref[];events:Event[]};
const store="banks";
async function scope(seal:Seal){
 const auth=await createClient().auth.getUser();
 if(auth.error||!auth.data?.user?.id)throw Error("No se pudo verificar la cuenta.");
 return fingerprint(["qa-registry/1",auth.data.user.id,seal.synthetic,seal.sha256]);
}
function transact(key:string,change?:(current:Ledger)=>Ledger):Promise<Ledger>{
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open("signalink-lsb-lab",1);
  request.onupgradeneeded=()=>request.result.createObjectStore(store);
  request.onerror=()=>reject(Error("No se pudo abrir el registro local."));
  request.onsuccess=()=>{
   const db=request.result;
   const tx=db.transaction(store,change?"readwrite":"readonly");
   db.close();
   const bucket=tx.objectStore(store),read=bucket.get(key);
   let result:Ledger;
   tx.onabort=()=>reject(Error("El registro local no pudo guardar el cambio."));
   tx.oncomplete=()=>resolve(result);
   read.onsuccess=()=>{
    try{
     const value:Ledger=read.result??{key,stack:[],events:[]};
     if(value.key!==key||!Array.isArray(value.stack)||!Array.isArray(value.events))
      throw Error("Registro local incompatible.");
     result=change?change(value):value;
     if(change)bucket.put(result,key);
    }catch(error){reject(error);tx.abort()}
   };
  };
 });
}
export async function loadLedger(seal:Seal){
 return transact(await scope(seal));
}

type Action={kind:"promote";report:Report;base:Model;candidate:Model}|{kind:"rollback"};
export async function applyChange(data:Dataset,seal:Seal,snapshot:Ledger,action:Action,signal:AbortSignal){
 const key=await scope(seal);
 if(snapshot.key!==key)throw Error("La sesión cambió. Abre de nuevo el banco.");
 const head=snapshot.stack.at(-1);
 let event:Event;
 if(action.kind==="promote"){
  const {base,candidate,report}=action;
  const verdict=assess(report);
  if(verdict.reasons.length||seal.sha256!==report.seal.sha256||report.seal.synthetic!==seal.synthetic||
     base.model_sha256!==report.models[0].sha256||candidate.model_sha256!==report.models[1].sha256||
     (head&&!matches(base,head)))throw Error("La comparación ya no es válida para esta base.");
  const lineage=await checkOrigin(data,seal,[base,candidate],signal);
  if(lineage!==report.lineage)throw Error("El origen cambió. Repite la evaluación.");
  event={kind:"promote",at:new Date().toISOString(),from:ref(base),to:ref(candidate),lineage,
    evidence:{policy,performance:report.performance[1],before:report.total.before,after:report.total.after,total:report.total.n}};
 }else{
  const target=snapshot.stack.at(-2);
  if(!head||!target)throw Error("No hay una base anterior.");
  const {data:job,error}=await createClient().from("studio_nn_jobs")
   .select("id,revision,version,synthetic,parent_id,model_sha256,metrics").eq("id",target.id)
   .eq("status","succeeded").eq("synthetic",seal.synthetic).maybeSingle();
  if(error||!job||!matches(job,target))throw Error("La revisión anterior se retiró o cambió.");
  // A retired current job must not prevent rollback to a still-authorized predecessor.
  const lineage=await checkOrigin(data,seal,[job],signal);
  event={kind:"rollback",at:new Date().toISOString(),from:head,to:target,lineage};
 }
 if(await scope(seal)!==key)throw Error("La sesión cambió.");
 signal.throwIfAborted();
 return transact(key,current=>{
  signal.throwIfAborted();
  if(current.events.length!==snapshot.events.length)
   throw Error("Otra pestaña actualizó el registro. Vuelve a abrir el banco.");
  const stack=event.kind==="rollback"?current.stack.slice(0,-1):
    [...(current.stack.length?current.stack:[event.from]),event.to];
  return {key,stack,events:[...current.events,event]};
 });
}
