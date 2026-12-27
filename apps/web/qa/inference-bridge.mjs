// Run against a disposable loopback instance of services/inference/server.py.
import assert from "node:assert/strict";
import {build} from "esbuild";

const url="http://localhost/api/laboratorio/inferencia";
const headers={"origin":"http://localhost","x-signalink-probe":"1"};
const target=process.env.SIGNALINK_INFERENCE_URL;
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(target))throw Error("Local QA worker required");
process.env.SIGNALINK_LAB_ADMIN_IDS="qa";
const mock=`
export function createClient(){
 const role=process.env.QA_ROLE;
 return {
  auth:{async getUser(){return {data:{user:role==="guest"?null:{id:role==="outside"?"other":"qa"}}}}},
  from(table){return {
   select(){return this},eq(k,v){this[k]=v;return this},
   async maybeSingle(){
    if(this.user_id!=="qa")throw Error("Identity");
    if(table==="staff_access"&&this.is_active===true)return {data:role==="inactive"?null:{user_id:"qa"}};
    if(table!=="studio_members")throw Error("Unexpected query");
    if(role==="unavailable")return {error:true};
    return {data:role==="staff"?null:{can_review:role==="reviewer"}};
   }
  }}
 }
}`;
const built=await build({
 entryPoints:["src/app/api/laboratorio/inferencia/route.ts"],bundle:true,write:false,
 platform:"node",format:"esm",plugins:[{name:"accounts",setup(ctx){
  ctx.onResolve({filter:/^@\/lib\/supabase\/server$/},()=>({namespace:"mock",path:"auth"}));
  ctx.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:mock}));
 }}],
});
export const {POST:probe}=await import("data:text/javascript;base64,"+Buffer.from(built.outputFiles[0].contents).toString("base64"));
async function check(status,opts={},suffix=""){
 const res=await probe(new Request(url+suffix,{method:"POST",headers,...opts}));
 assert.equal(res.status,status);
 assert.match(res.headers.get("cache-control"),/no-store/);
 return res.json();
}
for(const role of ["inactive","guest","outside","staff","recorder","unavailable"]){
 process.env.QA_ROLE=role;
 await check(403);
}
process.env.QA_ROLE="reviewer";
await check(403,{headers:{...headers,origin:"https://example.org"}});
await check(400,{body:"unwanted"});
await check(400,{},"?x=1");
delete process.env.SIGNALINK_INFERENCE_URL;
assert.equal((await check(503)).error,"disabled");
process.env.SIGNALINK_INFERENCE_URL=target;
process.env.SIGNALINK_INFERENCE_SHA256="0".repeat(64);
assert.equal((await check(502)).error,"mismatch");
delete process.env.SIGNALINK_INFERENCE_SHA256;
const res=await check(200);
assert.deepEqual(Object.keys(res).sort(),["classes","inferenceMs","model"]);
assert.equal(res.classes,58);
console.log("Real ONNX, synthetic window, simulated Supabase roles",res);
