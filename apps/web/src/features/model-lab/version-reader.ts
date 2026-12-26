import { createClient } from "@/lib/supabase/client";
import type { comparison } from "./training-models";

type Batch = (Parameters<ReturnType<typeof comparison>["append"]>[0][number] & {sha256:string})[];
type Meta = {version:number; synthetic:boolean; expected:number};
export async function readVersion(meta:Meta, consume:(batch:Batch)=>void, signal?:AbortSignal){
 const db=createClient();
 const {data,error}=await db.from("studio_versions").select("payload")
   .eq("version",meta.version).is("withdrawn_at",null).single();
 const p=data?.payload;
 if(error||!p||p.version!==meta.version||p.synthetic!==meta.synthetic||
   (!p.synthetic&&p.trainingAllowed!==true)||!Array.isArray(p.samples)||p.samples.length!==meta.expected||
   meta.expected<1||meta.expected>10000)throw Error("Versión inválida");
 signal?.throwIfAborted();
 if(p.schema==="signalink-lsb-138/v1")consume(p.samples);
 else if(p.schema==="signalink-lsb-138/v2"){
  for(let i=0;i<meta.expected;i+=32){
   signal?.throwIfAborted();
   const page=await db.rpc("studio_sample_page",{p_version:meta.version,p_offset:i,p_limit:32});
   signal?.throwIfAborted();
   if(page.error||!Array.isArray(page.data)||page.data.length!==Math.min(32,meta.expected-i)||
     page.data.some((s:{sha256:string},j:number)=>s.sha256!==p.samples[i+j].sha256))throw Error("Lote inválido");
   consume(page.data);
  }
 }else throw Error("Formato desconocido");
 const header={...p};
 delete header.samples;
 return header;
}

// Keep encoded chunks instead of retaining all decoded matrices.
export async function exportVersion(meta:Meta){
 const parts:BlobPart[]=[];
 const header=await readVersion(meta,batch=>{
  const chunk=JSON.stringify(batch).slice(1,-1);
  parts.push(new Blob([parts.length?",":"",chunk]));
 });
 return new Blob([JSON.stringify(header).slice(0,-1),',"samples":[',...parts,']}'],{type:"application/json"});
}
