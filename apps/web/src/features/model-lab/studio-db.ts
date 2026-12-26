import { createClient } from "@/lib/supabase/client";

export type Labels = { participant:string; consent_ref:string; consent_confirmed:boolean; intent:number; batch:number; region:string };
export type Take = Labels & {
  id:string; owner_id:string; mime:string; duration_ms:number; bytes:number; sha256:string;
  status:"uploading"|"pending"; revision:number; created_at:string;
};
export type Draft = {id:string; media:Blob; duration_ms:number; sha256:string};
export const maxBytes=8*1024*1024;
const db=()=>createClient().from("studio_takes");
const storage=()=>createClient().storage.from("signalink-studio-qa");
const path=(r:Take)=>r.owner_id+"/"+r.id+(r.mime==="video/mp4"?".mp4":".webm");
export async function digest(media:Blob) {
  const value=await crypto.subtle.digest("SHA-256",await media.arrayBuffer());
  return Array.from(new Uint8Array(value),x=>x.toString(16).padStart(2,"0")).join("");
}
export async function listTakes(page=0,pendingOnly=false) {
  const query=db().select("*").order("created_at",{ascending:false}).order("id");
  if(pendingOnly)query.eq("status","pending");
  const {error,data}=await query.range(page*100,page*100+99);
  if(error) throw error;
  return data as Take[];
}
export async function download(r:Take){
  const {error,data}=await storage().download(path(r));
  if(error||!data||data.size!==r.bytes||await digest(data)!==r.sha256)throw Error("media");
  return new Blob([data],{type:r.mime});
}
export async function update(r:Take,intent:number,region:string):Promise<Take>{
  const {data,error}=await db().update({intent,region,revision:r.revision+1,status:"pending"})
    .eq("id",r.id).eq("revision",r.revision).select("*").single();
  if(error||!data)throw Error("revision");
  return data as Take;
}
export async function save(d:Draft,labels:Labels){
  // One ID per capture. Recover after an ambiguous response without replacing a clip.
  const {data:existing,error:lookup}=await db().select("*").eq("id",d.id).maybeSingle();
  if(lookup)throw lookup;
  let row=existing as Take|null;
  if(!row){
    const {data,error}=await db().insert({...labels,id:d.id,consent_confirmed:true,mime:d.media.type,
      bytes:d.media.size,duration_ms:d.duration_ms,sha256:d.sha256}).select("*").single();
    if(error||!data)throw Error("insert");
    row=data as Take;
  }
  if(row.sha256!==d.sha256||row.consent_ref!==labels.consent_ref||row.participant!==labels.participant)throw Error("mismatch");
  if(row.status==="pending")return row;
  const {error}=await storage().upload(path(row),d.media,{upsert:false,contentType:row.mime,cacheControl:"0"});
  if(error)await download(row); // Only a byte-identical, already uploaded clip is recoverable.
  return update(row,labels.intent,labels.region);
}
export async function remove(r:Take){
  const {error}=await storage().remove([path(r)]);
  if(error) throw Error("remove");
  const result=await db().delete().eq("id",r.id).select("id").single();
  if(result.error||!result.data)throw Error("cleanup");
}
