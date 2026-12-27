import {createClient} from "@/lib/supabase/client";
import {levels} from "../sign-recognition/application/recognition-levels";
import {proposals} from "./catalog";

type Sample={gloss:string;participant:string;split:string;intent?:number};
export type Source={version:number;synthetic:boolean;samples:Sample[]};
export type Origin={id:string;revision:number;model_sha256:string|null};
export type Request={label:string;id:number;version:number;origin?:Origin};
export type OpenRequest=(request:Request)=>void;
export type Signal={label:string;errors:number;n:number;priority:number;uncertainty?:number;lost?:number};
const norm=(s:string)=>s.normalize("NFC").trim().replace(/\s+/gu," ").toUpperCase();
const basic=new Set<string>(levels.basic.labels.filter(s=>s!==" "));

export function basicCheck(rows:{label:string;common:number;before:number;after:number;lost?:number}[]){
 const comparable=new Map(rows.filter(r=>r.common>0&&basic.has(r.label)).map(r=>[r.label,r]));
 const missing=[...basic].filter(label=>!comparable.has(label));
 const lost=[...comparable.values()].filter(r=>r.before>r.after||!!r.lost).map(r=>r.label);
 return {missing,lost,total:basic.size,comparable:comparable.size};
}

// Only the training split links a verified gloss to recording instructions.
// No inference from predictions, test data, or a Spanish translation.
function links(samples:Sample[]){
 const intents=new Map<string,Set<number>>();
 for(const row of samples){
  if(row.split!=="train"||typeof row.gloss!=="string"||typeof row.intent!=="number"||
    !Number.isSafeInteger(row.intent)||!proposals[row.intent])continue;
  const label=norm(row.gloss);
  if(!intents.has(label))intents.set(label,new Set());
  intents.get(label)!.add(row.intent);
 }
 return intents;
}

export function requests(samples:Sample[],signals:Signal[]){
 const labels=links(samples);
 return signals.filter(r=>r.label.trim()&&r.n>0&&(r.errors>0||r.lost||r.priority>0))
  .map(r=>({...r,basic:basic.has(r.label),options:[...(labels.get(r.label)??[])].sort((a,b)=>a-b)}))
  .sort((a,b)=>Number(b.basic)-Number(a.basic)||(b.lost??0)-(a.lost??0)||
    b.priority-a.priority||a.label.localeCompare(b.label,"es"));
}

// Check again before camera access and before saving. Keep validation and test
// participants out of requests for additional training material. A normal studio recording has no training request.
export async function verifyRequest(request:Request,participant:string){
 const db=createClient();
 const {version,origin,label,id}=request;
 const {data,error}=await db.rpc("studio_training_summary",{p_version:version});
 if(error||data?.synthetic!==false||data.version!==version||!Array.isArray(data.samples)||
   !links(data.samples).get(label)?.has(id))throw Error("source");
 if(data.samples.some((r:Sample)=>!r.participant||(norm(r.participant)===norm(participant)&&r.split!=="train")))
  throw Error("participant");
 if(origin){
  const job=await db.from("studio_nn_jobs").select("id,revision,model_sha256")
   .eq("id",origin.id).eq("version",version).eq("synthetic",false).eq("status","succeeded").maybeSingle();
  if(job.error||job.data?.id!==origin.id||job.data.revision!==origin.revision||
    !origin.model_sha256||job.data.model_sha256!==origin.model_sha256)throw Error("source");
 }
}
