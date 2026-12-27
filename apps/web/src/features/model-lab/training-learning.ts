import { temporalVector } from "./training-models";

export type Metadata = {sha256:string; participant:string; gloss:string; split:string};
type Sample = Metadata & Parameters<typeof temporalVector>[0];
type Center = {count:number; mean:number[]};
type Model = Map<string,Center>;
const normalize=(s:string)=>s.normalize("NFC").trim().replace(/\s+/gu," ").toUpperCase();

function update(model:Model,label:string,x:number[]){
 const entry=model.get(label);
 if(!entry){model.set(label,{count:1,mean:x.slice()});return}
 entry.count++;
 for(let i=0;i<x.length;i++)entry.mean[i]+=(x[i]-entry.mean[i])/entry.count;
}

function closest(model:Model,x:number[]){
 let best=Infinity,guess="";
 for(const [label,{mean}] of model){
  let distance=0;
  for(let i=0;i<x.length;i++)distance+=(mean[i]-x[i])**2;
  if(distance<best||(distance===best&&label<guess)){best=distance;guess=label}
 }
 return guess;
}

function index(rows:Metadata[]){
 const map=new Map<string,Metadata>();
 if(!Array.isArray(rows)||rows.length>10000)throw Error("Versión inválida.");
 for(const row of rows){
  if(!/^[0-9a-f]{64}$/.test(row.sha256)||map.has(row.sha256)||
     !normalize(row.participant)||!normalize(row.gloss)||!["train","validation","test"].includes(row.split))
   throw Error("Muestra inválida o duplicada.");
  map.set(row.sha256,row);
 }
 return map;
}

function matches(a:Metadata|undefined,b:Metadata){
 return a&&normalize(a.gloss)===normalize(b.gloss)&&a.split===b.split&&
  normalize(a.participant)===normalize(b.participant);
}

// Versions in a cohort are cumulative. A new or corrected cohort needs a fresh baseline.
export function learningRun(rows:Metadata[],previous:Metadata[]=[]){
 const old=index(previous),current=index(rows);
 const owners=new Map<string,string>(),seen=new Set<string>();
 const prior:Model=new Map(),additions:Model=new Map();
 const people=new Map<string,Set<string>>();
 const validation:{label:string;x:number[];shared:boolean}[]=[];
 const labels=new Set<string>();
 let newCount=0;
 for(const [hash,row] of old){
  if(!matches(current.get(hash),row))throw Error("La base no es un subconjunto compatible.");
 }
 for(const r of current.values()){
  const id=normalize(r.participant);
  if(owners.has(id)&&owners.get(id)!==r.split)throw Error("Participante en más de un grupo.");
  owners.set(id,r.split);
 }
 function append(batch:Sample[]){
  for(const sample of batch){
   const {sha256,split}=sample;
   if(!matches(current.get(sha256),sample)||seen.has(sha256))throw Error("Lote inconsistente.");
   seen.add(sha256);
   if(split==="test")continue;
   const label=normalize(sample.gloss),shared=old.has(sha256);
   labels.add(label);
   const x=temporalVector(sample);
   if(split==="validation"){validation.push({label,x,shared});continue}
   const ids=people.get(label)??new Set<string>();
   ids.add(normalize(sample.participant));
   people.set(label,ids);
   if(!shared)newCount++;
   update(shared?prior:additions,label,x);
  }
 }

 function finish(goal:number){
  if(seen.size!==current.size||!Number.isInteger(goal)||goal<1||goal>10000)throw Error("Versión incompleta.");
  const model:Model=new Map(prior);
  for(const [label,added] of additions){
   const base=prior.get(label);
   if(!base){model.set(label,added);continue}
   const count=base.count+added.count;
   model.set(label,{count,mean:base.mean.map((v,i)=>v+(added.mean[i]-v)*added.count/count)});
  }
  if((prior.size+model.size)*validation.length>500000)throw Error("Supera el presupuesto local.");
  const scores=new Map(Array.from(labels,label=>[label,{
   label,train:model.get(label)?.count??0,people:people.get(label)?.size??0,
   checked:0,hits:0,common:0,lost:0,before:0,after:0,errors:new Map<string,number>()
  }]));
  for(const v of validation){
   const s=scores.get(v.label)!;
   if(model.size<2||!model.has(v.label))continue;
   const pred=closest(model,v.x);
   s.checked++;
   if(pred===v.label)s.hits++;
   else s.errors.set(pred,(s.errors.get(pred)??0)+1);
   if(v.shared&&prior.size>=2&&prior.has(v.label)){
    s.common++;
    if(closest(prior,v.x)===v.label){s.before++;if(pred!==v.label)s.lost++}
    if(pred===v.label)s.after++;
   }
  }
  const priorities=[...scores.values()].map(s=>{
   const missing=Math.max(0,goal-s.train);
   const confusion=[...s.errors].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0];
   const regression=s.lost>0;
   const action=regression?"Revisar retroceso":!s.train?"Iniciar entrenamiento":confusion?
    "Revisar confusión":s.people<2?"Sumar participantes":missing?"Grabar más":!s.checked?"Validar con otras personas":"Meta cubierta";
   const rank=regression?0:!s.train?1:confusion?2:s.people<2?3:missing?4:!s.checked?5:6;
   return {...s,rank,missing,confusion,action,regression};
  }).sort((a,b)=>a.rank-b.rank||b.missing-a.missing||a.label.localeCompare(b.label,"es"));
  return {priorities,newCount,classes:model.size,common:priorities.reduce((n,p)=>n+p.common,0),
   regressions:priorities.filter(p=>p.regression).length,validated:priorities.reduce((n,p)=>n+p.checked,0)};
 }
 return {append,finish};
}
