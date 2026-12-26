import {createClient} from "@/lib/supabase/client";
import type {Take} from "./studio-db";

type Observation={label:string;n:number;errors:number;uncertainty:number;priority:number};
type Report={id:string;revision:number;version:number;synthetic:boolean;
 metrics:{active:{policy:string;classes:Observation[]}}};
type Sample={split:string;participant:string;intent:number;gloss:string};
type Quality={take_id:string;revision:number;synthetic:boolean;passed:boolean;decision:string|null};
type Page={takes:Take[];metrics:Quality[];test:boolean;allowed:boolean};
type Group={people:Set<string>;labels:Set<string>};
type Candidate={take:Take;signal:Observation;support:number};
export type Priorities={revision:number;version:number;ranked:Candidate[];ambiguous:number;unseen:number};

const normalize=(s:string)=>s.trim().normalize("NFC").toUpperCase();
const rate=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1;

export function rankPending(page:Page,job:Report,rows:Sample[]):Priorities{
 const signals=new Map<string,Observation>();
 const active=job.metrics?.active;
 if(!page.allowed||job.synthetic!==page.test||active?.policy!=="validation/v1"||
    !Array.isArray(active.classes)||!active.classes.length||active.classes.length>512||
    !Array.isArray(rows)||rows.length>10000)throw Error("Sin informe compatible");
 for(const c of active.classes){
  const label=normalize(c.label);
  if(!label||signals.has(label)||!Number.isSafeInteger(c.n)||c.n<1||
     !Number.isSafeInteger(c.errors)||c.errors<0||c.errors>c.n||
     !rate(c.uncertainty)||!rate(c.priority))throw Error("Informe inválido");
  signals.set(label,c);
 }
 const groups=new Map<number,Group>();
 const reserved=new Set<string>(),known=new Set<string>();
 for(const row of rows){
  const person=normalize(row.participant);
  if(row.split!=="train"){
   reserved.add(person);
   continue;
  }
  known.add(person);
  const group=groups.get(row.intent)??{people:new Set<string>(),labels:new Set<string>()};
  group.people.add(person);
  group.labels.add(normalize(row.gloss));
  groups.set(row.intent,group);
 }
 const ranked:Candidate[]=[];
 let ambiguous=0,unseen=0;
 const metrics=new Map(page.metrics.map(m=>[m.take_id,m]));
 for(const take of page.takes){
  const q=metrics.get(take.id);
  if(take.status!=="pending"||!take.consent_confirmed||!q?.passed||q.revision!==take.revision||
     q.synthetic!==page.test||q.decision!==null||reserved.has(normalize(take.participant)))continue;
  if(!known.has(normalize(take.participant))){unseen++;continue}
  const group=groups.get(take.intent);
  if(group&&group.labels.size>1){ambiguous++;continue}
  const signal=group&&signals.get([...group.labels][0]);
  if(!group||!signal){unseen++;continue}
  ranked.push({take,signal,support:group.people.size});
 }
 // Retain chronological order when all three criteria tie.
 ranked.sort((a,b)=>b.signal.priority-a.signal.priority||
  b.signal.errors/b.signal.n-a.signal.errors/a.signal.n||a.support-b.support);
 return {revision:job.revision,version:job.version,ranked,ambiguous,unseen};
}

export async function prioritize(page:Page):Promise<Priorities|null>{
 if(!page.allowed)throw Error("Sin permiso");
 const db=createClient();
 const query=()=>db.from("studio_nn_jobs").select("id,version,revision,synthetic,metrics")
   .eq("synthetic",page.test).eq("status","succeeded")
   .eq("metrics->active->>policy","validation/v1").order("revision",{ascending:false}).limit(1).maybeSingle();
 const {data:job,error}=await query();
 if(error)throw Error("Consulta fallida");
 if(!job)return null;
 const {data:summary,error:failure}=await db.rpc("studio_training_summary",{p_version:job.version});
 if(failure||summary?.version!==job.version||summary.synthetic!==page.test)throw Error("Versión retirada");
 const current=await db.from("studio_nn_jobs").select("id").eq("id",job.id)
   .eq("synthetic",page.test).eq("status","succeeded").maybeSingle();
 if(current.error||current.data?.id!==job.id)throw Error("Revisión retirada");
 return rankPending(page,job,summary.samples);
}
