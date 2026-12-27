// Node 24, @electric-sql/pglite in the QA workspace. No network or external database.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const sql = name => readFile(new URL("../../../supabase/migrations/"+name+".sql",import.meta.url),"utf8");

export async function setupRegistry() {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('test.uid',true),'')::uuid
      $$;
      grant usage on schema auth to anon, authenticated;
      create table public.studio_members(user_id uuid primary key,can_review boolean,synthetic_qa boolean);
      create table public.staff_access(user_id uuid primary key,is_active boolean);
      create table public.studio_versions(
        owner_id uuid,version int,withdrawn_at timestamptz,items int,payload jsonb,synthetic boolean,
        primary key(owner_id, version)
      );
      grant select on public.studio_members,public.staff_access,public.studio_versions to authenticated;
      alter table public.staff_access enable row level security;
      alter table public.studio_members enable row level security;
      alter table public.studio_versions enable row level security;
      create policy qa_staff on public.staff_access using (user_id=auth.uid());
      create policy qa_member on public.studio_members using (user_id=auth.uid()
        and exists(select 1 from public.staff_access where user_id=auth.uid() and is_active));
      create policy qa_versions on public.studio_versions using (owner_id=auth.uid()
        and exists(select 1 from public.studio_members where user_id=auth.uid()
          and can_review and synthetic_qa=studio_versions.synthetic));
    `);
    // Load the actual job and artifact tables, RLS, membership lock and incremental columns.
    for (const [migration,stop] of [
      ["20261226043155_signalink_training_neural_jobs","create function public.studio_nn_enqueue("],
      ["20261226053411_signalink_training_incremental_weights","create function public.studio_nn_extends("],
      ["20261226141933_signalink_training_replay","create function public.studio_nn_enqueue_replay("],
    ]) {
      const body = await sql(migration);
      assert.ok(body.includes(stop),migration);
      await db.exec(body.slice(0,body.indexOf(stop)));
    }
    await db.exec(await sql("20261227190537_signalink_training_registry"));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

async function testRegistry(db) {
  const owner="11111111-1111-4111-8111-111111111111";
  const other="22222222-2222-4222-8222-222222222222";
  const labels=[..."ABCDEFGHIJKL","LL",..."MNÑOPQRSTUVWXYZ123456789","10","HOLA","BUENOS DIAS","GRACIAS","POR FAVOR"];
  assert.equal(labels.length,42);
  const expanded=[...labels,"AYUDA","TURNO"];
  const samples=expanded.flatMap(gloss=>["P-001","P-002","P-003"].map(participant=>({participant,gloss,split:"test"})));
  const total=samples.length;
  const seal={version:3,total,synthetic:true,schema:"signalink.bank/v1",sha256:"c".repeat(64)};
  const empty={stack:[],events:[],share:0};
  const identity=async uid=>db.exec(`reset role; set test.uid='${uid}'; set role authenticated;`);
  const fixture=async statement=>db.exec("reset role; "+statement+"; set role authenticated");
  const call=async(expected=null,change=null,bank=seal,account=owner)=>
    (await db.query("select public.studio_registry_qa($1,$2,$3,$4) as result",[account,bank,expected,change])).rows[0].result;
  const byAccount=[];
  for(const id of [owner,other]) {
    await db.query("insert into studio_members values ($1,true,true)",[id]);
    await db.query("insert into staff_access values ($1,true)",[id]);
    for(const version of [1,2,3]) {
      const items=version===3?samples:[{split:"train",gloss:"HOLA",participant:"P-004"}];
      const payload={schema:"signalink-lsb-138/v2",trainingAllowed:false,synthetic:true,version,samples:items};
      await db.query("insert into studio_versions values ($1,$2,null,$3,$4,true)",[id,version,items.length,payload]);
    }
    const refs=[];
    for(const [i,vocab] of [labels,expanded].entries()) {
      const version=i+1,revision=5+i,sha256=(i?"b":"a").repeat(64);
      const job=(await db.query(`insert into studio_nn_jobs(owner_id,version,revision,synthetic,epochs,status,metrics,model_sha256)
        values ($1,$2,$3,true,1,'succeeded',$4,$5) returning id`,[id,version,revision,{labels:vocab,architecture:"temporal-conv-16/v1"},sha256])).rows[0].id;
      await db.query("insert into studio_nn_models values ($1,decode('01020304','hex'))",[job]);
      refs.push({id:job,version,revision,sha256});
    }
    byAccount.push(refs);
  }

  const [from,to]=byAccount[0];
  const performance={count:total,modelBytes:4,bankBytes:total*16560,wasmBytes:16777216,
    ioBytes:16560+expanded.length*4,p50Ms:1,p95Ms:2,startupMs:99};
  const evidence={total,before:126,after:132,minRecall:1,lost:0,performance};
  const lineage="d".repeat(64);
  const promote={kind:"promote",from,to,lineage,evidence};
  const stage=share=>({kind:"stage",share});
  const rollback={kind:"rollback",lineage};
  const noRows={code:"P0002"};
  const denied={code:"42501"};

  // Authorization must hold on reads and writes, including after a reviewer was disabled.
  await db.exec("set role anon");
  await assert.rejects(call(),denied);
  await identity("");
  await assert.rejects(call(),/Invalid scope/);
  await identity(owner);
  await assert.rejects(db.query("select * from studio_training_registry"),denied);
  await assert.rejects(db.query("update studio_training_registry set share=100"),denied);
  await assert.rejects(db.query("select studio_nn_lock(3)"),denied);
  await assert.rejects(call(0,promote,seal,other),/Invalid scope/);
  await assert.rejects(call(0,{...promote,to:byAccount[1][1]}),noRows);
  await assert.rejects(call(0,promote,{...seal,synthetic:false}),/Invalid cohort/);
  await assert.rejects(call(0,promote,{...seal,total:total-1}),/Invalid bank/);
  await assert.rejects(call(0,{...promote,to:{...to,sha256:"e".repeat(64)}}),/Invalid destination/);
  await assert.rejects(call(0,stage(10)),/Invalid stage/);
  await assert.rejects(call(0,rollback),/Missing predecessor/);
  for(const delta of [{lost:1},{minRecall:.79},{after:126},{performance:{...performance,p95Ms:34}},
    {performance:{...performance,modelBytes:5}},{performance:{...performance,wasmBytes:67108864}}]) {
    await assert.rejects(call(0,{...promote,evidence:{...evidence,...delta}}),/Insufficient evidence/);
  }
  assert.deepEqual(await call(),empty);
  const initial=await call(0,promote);
  assert.equal(initial.share,10);
  assert.deepEqual(initial.stack,[from,to]);
  assert.equal(initial.events.length,1);

  await identity(other);
  assert.deepEqual(await call(null,null,seal,other),empty);
  await assert.rejects(call(),/Invalid scope/);
  await assert.rejects(call(0,promote,seal,other),noRows);
  await identity(owner);
  for(const [table,field] of [["staff_access","is_active"],["studio_members","can_review"],["studio_members","synthetic_qa"]]){
    const reason=field==="synthetic_qa"?/Dataset unavailable/:noRows;
    await fixture(`update ${table} set ${field}=false where user_id='${owner}'`);
    await assert.rejects(call(),reason);
    await assert.rejects(call(1,stage(50)),reason);
    await fixture(`update ${table} set ${field}=true where user_id='${owner}'`);
  }
  assert.deepEqual(await call(),initial);
  await assert.rejects(call(1,stage(50),{...seal,sha256:"e".repeat(64)}),/Bank changed/);
  await assert.rejects(call(1,stage(100)),/Invalid stage/);
  assert.equal((await call(1,stage(50))).share,50);
  // The second writer uses a stale snapshot. PGlite has a single connection.
  await assert.rejects(call(1,stage(0)),/Registry conflict/);
  assert.equal((await call(2,stage(100))).share,100);
  const withdrawn=async(version,retired)=>fixture(`update studio_versions set withdrawn_at=${retired?"now()":"null"} where version=${version} and owner_id='${owner}'`);
  await withdrawn(1,true);
  await assert.rejects(call(3,rollback),/Dataset unavailable/);
  await withdrawn(1,false);
  await withdrawn(2,true);
  assert.equal((await call(3,stage(0))).share,0);
  await assert.rejects(call(4,stage(10)),/Dataset unavailable/);
  const result=await call(4,rollback);
  assert.deepEqual(result.stack,[from]);
  assert.equal(result.share,0);
  assert.deepEqual(result.events.map(e=>e.kind),["promote","stage","stage","stage","rollback"]);
  await withdrawn(3,true);
  await assert.rejects(call(),/Dataset unavailable/);
  await assert.rejects(call(5,promote),/Dataset unavailable/);
  console.log("OK · registro SQL local, roles, cuenta, cohorte, evidencia, estado obsoleto, retiro, pausa y reversión");
}

if (import.meta.main) {
  const db=await setupRegistry();
  try { await testRegistry(db); }
  finally { await db.close(); }
}
