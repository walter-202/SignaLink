import {createClient} from "@/lib/supabase/client";

export async function verifiedModel(job:{id:string;model_sha256:string|null}) {
 const result=await createClient().rpc("studio_nn_download",{p_id:job.id});
 if(result.error||!result.data||typeof result.data!=="string"||result.data.length>6000000)throw Error();
 const bytes=Uint8Array.from(atob(result.data),c=>c.charCodeAt(0));
 if(bytes.length<1||bytes.length>4194304)throw Error();
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 const hex=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
 if(hex!==job.model_sha256)throw Error();
 return new Blob([bytes],{type:"application/octet-stream"});
}

export function resample(out:Float32Array,offset:number,r:{features:number[][];timeMs?:number[]|null;timing?:boolean}){
 const x=r.features;
 if(!Array.isArray(x)||x.length<5||x.length>100||x.some(v=>!Array.isArray(v)||v.length!==138||
   v.some(n=>!Number.isFinite(n)||Math.abs(n)>1e6))||(r.timeMs==null&&r.timing))throw Error();
 const t=r.timeMs??x.map((_,i)=>i);
 if(!Array.isArray(t)||t.length!==x.length||t.some((n,i)=>!Number.isInteger(n)||n<0||n>17000||(i&&n<=t[i-1])))throw Error();
 for(let j=0,k=1;j<30;j++){
  const at=t[0]+j*(t[t.length-1]-t[0])/29;
  while(k<t.length-1&&t[k]<at)k++;
  const w=(at-t[k-1])/(t[k]-t[k-1]);
  for(let i=0;i<138;i++)out[offset++]=x[k-1][i]*(1-w)+x[k][i]*w;
 }
}
