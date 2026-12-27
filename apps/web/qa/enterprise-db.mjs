// Run from apps/web: node qa/enterprise-db.mjs. Temporary PostgreSQL, never a live project.
import {setupCollaboration} from "./collaboration-db.mjs";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

const {db,users,act}=await setupCollaboration({clips:[]});
const rpc=async (who,action="read",args={})=>
 (await act(who,"select public.enterprise_qa($1,$2) snapshot",[action,args]))[0].snapshot;
const onboard=(who,name)=>rpc(who,"setup",{name,kind:"public",branchName:"Central",adminName:name+" admin"});
const fail=(run,pattern)=>assert.rejects(run,pattern);
try{
 for(const who of ["D","E","F"]){
  users[who]=randomUUID();
  await db.query("insert into auth.users values ($1)",[users[who]]);
  await db.query("insert into staff_access(user_id) values ($1)",[users[who]]);
 }
 await fail(rpc("anon"),/permission denied/);
 await fail(act("A","select * from signalink_enterprise.members"),/permission denied/);
 assert.equal(await rpc("A"),null);
 const [legacy]=await act("A","insert into attentions default values returning id");
 await fail(onboard("A","Uno"),/pendiente/);
 await act("A","update attentions set status='completed' where id=$1",[legacy.id]);
 let a=await onboard("A","Uno");
 const b=await onboard("B","Dos"),central=a.branchId;
 assert.notEqual(a.organization.id,b.organization.id);
 assert.equal(a.cases.length,0);
 assert.equal(a.userId,users.A);
 const admin=async (action,payload)=>a=await rpc("A",action,{revision:a.revision,...payload});
 const member=(who,role,branchId=central,active=true)=>admin("member",{userId:users[who],role,branchId,active,name:"Empleado "+who});
 await fail(member("B","agent"),/Cuenta/);
 await fail(member("A","agent"),/acceso/);
 await fail(member("C","agent",b.branchId),/disponible/);
 await admin("branch",{name:"Sur",active:true});
 const south=a.branches.find(row=>row.name==="Sur").id;
 await fail(admin("branch",{id:b.branchId,name:"No",active:true}),/disponible/);
 await fail(admin("branch",{revision:1,name:"Caduco",active:true}),/actualiz/);
 await member("C","agent");
 await member("D","supervisor",south);
 await member("E","auditor",null);
 await member("F","supervisor");
 await fail(admin("branch",{id:south,name:"Sur",active:false}),/dependencias/);
 await fail(rpc("E","catalog",{revision:a.revision,catalog:a.catalog}),/administraci/);
 const settings={recognitionEnabled:false,serviceUrl:"https://example.org/turnos",hours:"9–17",brand:"#1f5052",retentionDays:30};
 await admin("settings",{settings,kind:"private",name:"Uno"});
 assert.deepEqual(a.organization.settings,settings);
 assert.deepEqual((await rpc("C")).organization.settings,settings);
 assert.equal((await rpc("B")).organization.settings.serviceUrl,undefined);
 for(const invalid of [{recognitionEnabled:"yes"},{serviceUrl:"http://example.org"}])
  await fail(admin("settings",{settings:invalid,kind:"private",name:"Uno"}),/Configuraci/);
 await fail(admin("settings",{settings:{brand:"bad"},kind:"private",name:"Uno"}),/Configuraci/);
 const item={id:randomUUID(),name:"Estado de cuenta",active:true,requirements:"Cédula"};
 await admin("catalog",{catalog:{...a.catalog,procedures:[item]}});
 assert.deepEqual((await rpc("C")).catalog.procedures,[item]);
 assert.deepEqual((await rpc("B")).catalog.procedures,[]);
 await fail(admin("catalog",{catalog:{...a.catalog,procedures:[]}}),/Desactiva/);
 await fail(admin("catalog",{catalog:{...a.catalog,desks:[{...item,branchId:b.branchId}]}}),/Elemento/);
 await fail(act("D","insert into attentions default values"),/acceso/);
 await fail(act("E","insert into attentions default values"),/acceso/);
 await fail(act("C","insert into attentions(procedure_type) values ('Otro')"),/Trámite/);
 const [c]=await act("C","insert into attentions(enterprise_org,enterprise_branch,procedure_type,notes) values ($1,$2,$3,'nota privada') returning *",
  [b.organization.id,b.branchId,item.name]);
 assert.equal(c.enterprise_branch,central);assert.equal(c.enterprise_org,a.organization.id);
 await act("C","insert into attention_messages(attention_id,sender,body,source,state,session_started_at) select id,'staff','mensaje privado','typed','sent',session_started_at from attentions where id=$1",[c.id]);
 await fail(act("C","update attentions set enterprise_branch=$1 where id=$2",[south,c.id]),/inmutable/);
 await fail(member("C","agent",south),/Cierra/);
 for(const who of ["A","B","D","E","F"]){
  const s=await rpc(who);
  assert.equal(s.cases.length,["A","E","F"].includes(who)?1:0);
  assert.doesNotMatch(JSON.stringify(s),/nota privada|mensaje privado/);
  assert.equal((await act(who,"select * from attentions where id=$1",[c.id])).length,0);
  assert.equal((await act(who,"select * from attention_messages where attention_id=$1",[c.id])).length,0);
 }
 const transfer={caseId:c.id,kind:"transfer",branchId:south};
 await fail(rpc("C","request",{...transfer,branchId:b.branchId}),/Destino/);
 const {requests:[request]}=await rpc("C","request",transfer);
 await fail(rpc("C","request",transfer),/duplicate/);
 for(const who of ["A","B","C","D","E","F"]){
  const full=await rpc(who);
  for (const scope of ["desk","shell"]){
   const view=await rpc(who,"read",{scope});
   assert.equal(view.openRequestCount,full.requests.filter(r=>r.status==="open").length);
   assert.deepEqual(view.organization,full.organization);
   assert.deepEqual(view.branches,full.branches.filter(b=>b.id===full.branchId));
   for(const field of ["events","members","requests","cases"]) assert.deepEqual(view[field],[]);
   for(const key of ["procedures","phrases"]) assert.deepEqual(view.catalog[key],scope==="desk"?full.catalog[key]:[]);
  }
 }
 assert.equal((await rpc("D")).requests[0].id,request.id);
 assert.equal((await rpc("B")).requests.length,0);
 for(const who of ["B","C","E","F"])await fail(rpc(who,"resolve",{id:request.id}),/disponible/);
 assert.equal((await rpc("D","resolve",{id:request.id})).requests[0].status,"resolved");
 await fail(rpc("D","resolve",{id:request.id}),/disponible/);
 assert.equal((await rpc("C")).events.length,0);
 assert.equal((await rpc("E")).events[0].action,"resolve");
 await act("C","update attentions set status='completed' where id=$1",[c.id]);
 await member("C","agent",central,false);
 await fail(rpc("C"),/habilitado/);
 await fail(act("C","insert into attentions default values"),/acceso/);
 assert.equal((await act("C","select * from attentions")).length,0);
 assert.equal((await act("C","select * from attention_messages")).length,0);
 assert.equal((await act("C","select attention_history_page() p"))[0].p.total,0);
 await fail(onboard("C","Nueva"),/pendiente/);
 await fail(rpc("B","member",{revision:b.revision,userId:users.C,role:"admin",branchId:b.branchId,active:true,name:"Invitado"}),/Cuenta/);
 await act("A",`do $test$ declare created uuid;
 begin
  for n in 1..500 loop
   insert into attentions(procedure_type) values ('Estado de cuenta') returning id into created;
   update attentions set status='completed' where id=created;
  end loop;
 end $test$`);
 const sizes={};
 for(const scope of ["full","desk","shell"]){
  const state=await rpc("A","read",{scope});
  assert.equal(state.cases.length,scope==="full"?500:0);
  sizes[scope]=Buffer.byteLength(JSON.stringify(state));
 }
 assert.ok(sizes.desk<sizes.full/10);
 console.log("Bytes JSON sin comprimir",sizes);
 console.log("OK · 2 organizaciones, 3 sedes, 6 cuentas, 4 roles, catálogos, revisión, derivación, historial y baja.");
}finally{await db.close()}
