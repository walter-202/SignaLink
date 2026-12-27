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

// A promotion changes the comparison baseline for the reviewer's authorized devices.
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
type Event={kind:"promote"|"rollback"|"stage";share:number;from:Ref;to:Ref;lineage?:string;at?:string;
 evidence?:{policy:string;lost:number;minRecall:number;performance:PerformanceSample;before:number;after:number;total:number}};
export type Ledger={key:string;stack:Ref[];events:Event[];share:number};
async function scope(seal:Seal){
 const auth=await createClient().auth.getUser();
 if(auth.error||!auth.data?.user?.id)throw Error("No se pudo verificar la cuenta.");
 const account=auth.data.user.id;
 return {account,key:await fingerprint(["qa-registry/1",account,seal.synthetic,seal.sha256])};
}

// No local write fallback. A lost response may already have committed in Postgres.
async function registry(seal:Seal,snapshot?:Ledger,change?:Event):Promise<Ledger>{
 const {key,account}=await scope(seal);
 if(snapshot&&key!==snapshot.key)throw Error("La sesión cambió. Abre de nuevo el banco.");
 const {data,error}=await createClient().rpc("studio_registry_qa",{
  p_account:account,p_seal:seal,p_expected:snapshot?.events.length??null,p_change:change??null
 });
 if(error?.message?.includes("Registry conflict"))throw Error("Otra pestaña o dispositivo actualizó el registro. Actualiza el banco.");
 if(error||!data||!Array.isArray(data.stack)||!Array.isArray(data.events)||![0,10,50,100].includes(data.share)
    ||(change&&data.events.length!==snapshot!.events.length+1))
  throw Error("No se pudo confirmar el registro central. Actualiza el banco y comprueba el historial.");
 if((await scope(seal)).key!==key)throw Error("La sesión cambió. Abre de nuevo el banco.");
 return {key,stack:data.stack,events:data.events,share:data.share};
}
export const loadLedger=(seal:Seal)=>registry(seal);

// Old QA events are available for export only. Never import an offline promotion.
export async function legacyEvents(seal:Seal){
 const {key}=await scope(seal);
 if(!globalThis.indexedDB||!indexedDB.databases||
   !(await indexedDB.databases()).some(db=>db.name==="signalink-lsb-lab"))return [];
 return new Promise<unknown[]>((resolve,reject)=>{
  const r=indexedDB.open("signalink-lsb-lab");
  r.onerror=()=>reject(Error());
  r.onsuccess=()=>{
   const db=r.result;
   if(!db.objectStoreNames.contains("banks")){db.close();resolve([]);return}
   const row=db.transaction("banks").objectStore("banks").get(key);
   db.close();
   row.onerror=()=>reject(Error());
   row.onsuccess=()=>resolve(row.result?.events??[]);
  };
 });
}
type Action={kind:"promote";report:Report;base:Model;candidate:Model}|{kind:"rollback"}|{kind:"stage";share:number};
export async function applyChange(data:Dataset,seal:Seal,snapshot:Ledger,action:Action,signal:AbortSignal){
 const {key}=await scope(seal);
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
  event={kind:"promote",share:10,from:ref(base),to:ref(candidate),lineage,
    evidence:{policy:policy.id,lost:report.total.lost,
     minRecall:Math.min(...report.groups.Seña.filter(g=>candidate.metrics.labels.includes(g.name)).map(g=>g.after/g.n)),
     performance:report.performance[1],before:report.total.before,after:report.total.after,total:report.total.n}};
 }else if(action.kind==="stage"){
  if(!head)throw Error("Primero promueve una revisión.");
  event={kind:"stage",share:action.share,from:head,to:head};
 }else{
  const target=snapshot.stack.at(-2);
  if(!head||!target)throw Error("No hay una base anterior.");
  const {data:job,error}=await createClient().from("studio_nn_jobs")
   .select("id,revision,version,synthetic,parent_id,model_sha256,metrics").eq("id",target.id)
   .eq("status","succeeded").eq("synthetic",seal.synthetic).maybeSingle();
  if(error||!job||!matches(job,target))throw Error("La revisión anterior se retiró o cambió.");
  // A retired current job must not prevent rollback to a still-authorized predecessor.
  const lineage=await checkOrigin(data,seal,[job],signal);
  event={kind:"rollback",share:0,from:head,to:target,lineage};
 }
 signal.throwIfAborted();
 return registry(seal,snapshot,event);
}
