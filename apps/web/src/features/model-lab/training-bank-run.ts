import {createClient} from "@/lib/supabase/client";
import {readVersion} from "./version-reader";
import {verifiedModel,resample} from "./training-inference";
import {inspect,independent,norm,hash,fingerprint,assertSeal,summarize,validHash,
 type Model,type Dataset,type Seal,type Meta} from "./training-bank";

const architecture="temporal-conv-16/v1";
const fields="id,revision,version,synthetic,parent_id,model_sha256,metrics";
const query=(synthetic:boolean)=>createClient().from("studio_nn_jobs").select(fields)
 .eq("status","succeeded").eq("synthetic",synthetic).eq("metrics->>architecture",architecture);
function valid(job:Model,synthetic:boolean){
 const labels=job?.metrics?.labels;
 return job?.synthetic===synthetic&&job.metrics?.architecture===architecture&&validHash(job.model_sha256)&&
  typeof job.id==="string"&&!!job.id&&Number.isSafeInteger(job.revision)&&job.revision>0&&
  Number.isSafeInteger(job.version)&&job.version>0&&(job.parent_id===null||!!job.parent_id)&&
  Array.isArray(labels)&&labels.length>=2&&labels.length<=512&&new Set(labels).size===labels.length&&
  labels.every(l=>typeof l==="string"&&l.length<=64&&!!norm(l)&&l===norm(l));
}
export async function available(synthetic:boolean){
 const result=await query(synthetic).order("revision",{ascending:false}).limit(100);
 if(result.error||!result.data)throw Error("No se pudieron consultar las revisiones.");
 return (result.data as Model[]).filter(j=>valid(j,synthetic));
}

const identity=(row:Meta)=>[row.sha256,norm(row.participant),norm(row.gloss),row.region];
const signature=(data:Dataset)=>fingerprint(inspect(data).map(identity));

export async function reserve(data:Dataset,signal:AbortSignal){
 const bank=inspect(data);
 if(!bank.length||bank.length>2048)throw Error("Elige un dataset con entre 1 y 2048 tomas de prueba.");
 const index=new Map(bank.map((r,i)=>[r.sha256,i]));
 const samples=new Float32Array(bank.length*4140);
 await readVersion({version:data.version,synthetic:data.synthetic,expected:data.samples.length},batch=>{
  for(const r of batch){
   if(r.split!=="test")continue;
   const i=index.get(r.sha256);
   if(i===undefined||!("region" in r)||typeof r.region!=="string"||JSON.stringify(identity({...r,region:r.region}))!==JSON.stringify(identity(bank[i])))
    throw Error("Las tomas ya no coinciden con el dataset.");
   resample(samples,i*4140,r);
   index.delete(r.sha256);
  }
 },signal);
 if(index.size)throw Error("Faltan tomas de prueba.");
 const seal:Seal={schema:"signalink.bank/v1",version:data.version,synthetic:data.synthetic,total:bank.length,
  sha256:await fingerprint(["lsb-30x138/v1",data.version,data.synthetic,await signature(data),await hash(samples.buffer)])};
 return {bank,samples,seal};
}

function describe(j:Model){
 return {revision:j.revision,version:j.version,sha256:j.model_sha256,labels:j.metrics.labels};
}

// Follow actual parent pointers, even when an ancestor isn't in the latest 100 jobs.
async function audit(data:Dataset,bank:Meta[],models:Model[],signal:AbortSignal){
 const checked=new Map<string,Model>(),sources=new Map<number,string>();
 const synthetic=data.synthetic;
 async function checkData(version:number){
  if(sources.has(version))return;
  signal.throwIfAborted();
  const response=await createClient().rpc("studio_training_summary",{p_version:version});
  const source:Dataset=response.data;
  if(response.error||source?.version!==version||source.synthetic!==synthetic)
   throw Error("Dataset retirado o inaccesible.");
  independent(bank,source);
  if(version===data.version&&await signature(source)!==await signature(data))throw Error("Cambió el banco.");
  sources.set(version,await fingerprint(source.samples.map(r=>[...identity(r),r.split])));
 }
 await checkData(data.version);
 for(const selected of models){
  let id:string|null=selected.id,child:Model|undefined;
  const chain=new Set<string>();
  while(id!==null){
   signal.throwIfAborted();
   if(chain.has(id))throw Error("Ciclo en las revisiones.");
   chain.add(id);
   let job:Model|undefined=checked.get(id);
   if(!job){
    const result=await query(synthetic).eq("id",id).maybeSingle();
    if(result.error||result.data?.id!==id||!valid(result.data,synthetic))throw Error("Revisión retirada o incompatible.");
    job=result.data as Model;
    checked.set(id,job);
    await checkData(job.version);
   }
   if(child){
    if(child.version<=job.version||child.metrics.parent_sha256!==job.model_sha256||
       child.metrics.parent_revision!==job.revision)throw Error("No se pudo verificar el origen de los pesos.");
   }else if(JSON.stringify(describe(job))!==JSON.stringify(describe(selected))||selected.parent_id!==job.parent_id)
    throw Error("La revisión seleccionada cambió.");
   if(job.parent_id===null&&(job.metrics.parent_sha256!=null||job.metrics.parent_revision!=null))
    throw Error("Falta la revisión base.");
   child=job;id=job.parent_id;
  }
 }
 return fingerprint([[...sources],[...checked.values()].map(describe)]);
}

export type PerformanceSample={
 modelBytes:number;wasmBytes:number|null;bankBytes:number;ioBytes:number;
 startupMs:number;count:number;p50Ms:number;p95Ms:number;
};

async function infer(job:Model,samples:Float32Array,signal:AbortSignal){
 let bytes:Uint8Array<ArrayBuffer>;
 try{bytes=new Uint8Array(await (await verifiedModel(job)).arrayBuffer())}
 catch{throw Error("Falló la descarga o la verificación SHA-256 de un modelo.")}
 signal.throwIfAborted();
 const worker=new Worker("/evaluation-worker-v2.mjs",{type:"module"});
 const n=samples.length/4140;
 try{
  return await new Promise<{samples:Float32Array<ArrayBuffer>;answers:string[];perf:PerformanceSample}>((resolve,reject)=>{
   const fail=()=>reject(Error("No se pudo ejecutar ONNX en este navegador."));
   signal.addEventListener("abort",fail,{once:true});
   worker.onerror=fail;
   worker.onmessage=({data})=>{
    if(!Array.isArray(data?.answers)||data.answers.length!==n||data.perf?.count!==n||
       !(data.samples instanceof Float32Array)||data.samples.length!==n*4140)return fail();
    resolve(data);
   };
   worker.postMessage({samples,model:{labels:job.metrics.labels,bytes}},[samples.buffer,bytes.buffer]);
  });
 }finally{worker.terminate()}
}

export async function checkOrigin(data:Dataset,seal:Seal,models:Model[],signal:AbortSignal){
 const {bank,seal:current}=await reserve(data,signal);
 assertSeal(seal,current);
 const lineage=await audit(data,bank,models,signal);
 for(const model of models){
  signal.throwIfAborted();
  await verifiedModel(model);
 }
 const latest=await audit(data,bank,models,signal);
 if(lineage!==latest)throw Error("Cambió el origen del modelo.");
 return lineage;
}

export async function compareBank(data:Dataset,seal:Seal,parent:Model,candidate:Model,signal:AbortSignal){
 if(!parent||!candidate||parent.id===candidate.id||parent.model_sha256===candidate.model_sha256)
  throw Error("Elige dos modelos con pesos distintos.");
 const models=[parent,candidate];
 const {bank,samples,seal:actual}=await reserve(data,signal);
 assertSeal(seal,actual);
 const lineage=await audit(data,bank,models,signal);
 const before=await infer(parent,samples,signal);
 signal.throwIfAborted();
 const after=await infer(candidate,before.samples,signal);
 if(lineage!==await audit(data,bank,models,signal))throw Error("El origen de los modelos cambió.");
 signal.throwIfAborted();
 return {seal:actual,models:models.map(describe),lineage,
   performance:[before.perf,after.perf],
   ...summarize(bank,before.answers,after.answers,parent.metrics.labels,candidate.metrics.labels)};
}

// A device evaluates only the assigned model, never all alternative weights.
export async function probeDelivery(data:Dataset,seal:Seal,model:Model,signal:AbortSignal,verify:()=>Promise<void>){
 const {bank,samples,seal:actual}=await reserve(data,signal);
 assertSeal(seal,actual);
 const lineage=await audit(data,bank,[model],signal);
 signal.throwIfAborted();
 await verify();
 const {perf}=await infer(model,samples,signal);
 if(lineage!==await audit(data,bank,[model],signal))throw Error("El origen cambió durante la prueba.");
 return perf;
}
