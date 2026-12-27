// Isolated QA using the actual migrations. Neither network requests nor real accounts.
import assert from "node:assert/strict";
import {createHash, randomUUID} from "node:crypto";
import {readdir, readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";

const directory=new URL("../../../supabase/migrations/",import.meta.url);
const bucket="signalink-studio-qa";

async function install(db) {
  // Auth and Storage normally belong to the Supabase platform. Stub only the
  // schema used here, including RLS on the object metadata queried by downloads.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.uid',true),'')::uuid
    $$;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(
      bucket_id text references storage.buckets, name text, primary key(bucket_id,name)
    );
    create function storage.foldername(text) returns text[] language sql immutable as $$
      select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1]
    $$;
    create function storage.allow_only_operation(text) returns boolean language sql stable as $$
      select current_setting('test.operation',true)=$1
    $$;
    alter table storage.objects enable row level security;
    grant usage on schema storage,auth to authenticated,anon;
    grant select,insert,delete on storage.objects to authenticated;
  `);
  for(const file of (await readdir(directory)).filter(n=>n.endsWith(".sql")).sort()) {
    try{await db.exec(await readFile(new URL(file,directory),"utf8"))}
    catch(error){throw Error(file+" · "+error.message)}
  }
}

export async function setupCollaboration({
  clips=[Buffer.from("synthetic")],mime="video/webm",ownerCanReview=true,durationMs=1800
}={}){
  const db=new PGlite();
  const users={A:randomUUID(),B:randomUUID(),C:randomUUID()};
  // One transaction per request. Test context is local to the transaction,
  // even if the caller switches roles immediately after a database error.
  async function act(role,query,params=[],operation=""){
    assert.ok(Object.hasOwn(users,role)||role==="anon");
    return db.transaction(async tx=>{
      await tx.exec(role==="anon"?"set local role anon":"set local role authenticated");
      await tx.query("select set_config('test.uid',$1,true), set_config('test.operation',$2,true)",[users[role]??"",operation]);
      return (await tx.query(query,params)).rows;
    });
  }
  async function rpc(role,name,args={}){
    assert.match(name,/^studio_[a-z0-9_]+$/);
    const params=Object.keys(args).map((key,i)=>{
      assert.match(key,/^p_[a-z0-9_]+$/);
      return key+"=>$"+(i+1);
    });
    try {
      const [result]=await act(role,"select public."+name+"("+params.join(",")+") as value",Object.values(args));
      return {data:result.value,error:null};
    } catch(e){
      return {data:null,error:{message:e.message,code:e.code}};
    }
  }
  const canRead=async(role,path,operation="object.get_authenticated")=>!!(await act(role,
    "select 1 from storage.objects where bucket_id=$1 and name=$2",[bucket,path],operation)).length;
  try {
    await install(db);
    for(const [role,id] of Object.entries(users)){
      await db.query("insert into auth.users values ($1)",[id]);
      await db.query("insert into staff_access(user_id) values ($1)",[id]);
      await db.query("insert into studio_members(user_id,can_review,synthetic_qa) values ($1,$2,true)",
        [id,role!=="A"||ownerCanReview]);
    }
    const takes=[];
    for(const [i,clip] of clips.entries()){
      const id=randomUUID();
      const path=users.A+"/"+id+(mime==="video/webm"?".webm":".mp4");
      const sha256=createHash("sha256").update(clip).digest("hex");
      const number=String(i+1).padStart(3,"0");
      await act("A",`insert into studio_takes(id,participant,consent_ref,consent_confirmed,intent,batch,region,mime,bytes,duration_ms,sha256)
        values ($1,$2,$3,true,$4,$5,$6,$7,$8,$9,$10)`,[id,"P-"+number,"C-"+number,i%20,i+1,
        ["LP","CB","SC"][i%3],mime,clip.byteLength,durationMs,sha256]);
      await act("A","insert into storage.objects(bucket_id,name) values ($1,$2)",[bucket,path]);
      const [take]=await act("A","update studio_takes set status='pending',revision=1 where id=$1 returning *",[id]);
      const frames=8;
      await act("A","select studio_analyze_v2($1,1,$2,96,93,77,$3,$4)",[id,frames,
        JSON.stringify(Array.from({length:frames},()=>Array(138).fill(0))),
        Array.from({length:frames},(_,i)=>i*100)]);
      const [{run}]=await act("A","select run from studio_assessments where take_id=$1",[id]);
      takes.push({...take,run,path});
    }
    return {db,users,takes,rpc,canRead,act};
  } catch(error) {
    await db.close();
    throw error;
  }
}

async function exercise({db,users,takes,rpc,canRead,act}){
  const call=async(role,action,input={})=>{
    const response=await rpc(role,"studio_collab",{p_action:action,p_input:input});
    if(response.error)throw Error(action+" · "+response.error.message);
    return response.data;
  };
  const denied=async(role,action,input={})=>{
    const {error}=await rpc(role,"studio_collab",{p_action:action,p_input:input});
    assert.ok(error?.code,role+" unexpectedly permitted to "+action);
  };
  const [first,second,third,fourth,fifth,sixth]=takes;
  const assign=(t,code,training=true)=>({take_id:t.id,run:t.run,code,consent:true,training});
  const approve=id=>({id,decision:"approved",gloss:"TURNO",reason:"",note:"Glosa revisada",confirmed:true});
  const submitted=async(t,reviewer)=> (await call("A","assign",assign(t,reviewer))).id;
  const frozen=()=>rpc("A","studio_freeze_v2");
  const setReviewer=async flag=>db.query("update studio_members set can_review=$1 where user_id=$2",[flag,users.B]);

  await denied("anon","list");
  assert.equal((await call("A","list")).ready.length,takes.length);
  for(const relation of ["studio_review_tasks","studio_review_codes"]){
    await assert.rejects(act("A","select * from public."+relation),{code:"42501"});
  }
  const [{code:owner},{code:reviewer}]=await Promise.all([call("A","code"),call("B","code")]);
  assert.ok(owner&&reviewer&&owner!==reviewer);
  assert.equal((await call("B","code")).code,reviewer);
  await denied("A","assign",assign(first,owner));
  await denied("B","assign",assign(first,owner));
  await denied("A","assign",{...assign(first,reviewer),run:randomUUID()});
  await denied("A","assign",{...assign(first,reviewer),consent:false});
  const self=()=>rpc("A","studio_decide",{
    p_id:first.id,p_run:first.run,p_decision:"approved",p_reason:"",p_gloss:"TURNO",p_authorized:true
  });
  assert.ok((await self()).error,"Prior decision endpoint must not permit an owner approval");
  assert.equal(await canRead("B",first.path),false);
  const id=await submitted(first,reviewer);
  assert.ok((await self()).error);
  await denied("A","assign",assign(first,reviewer));
  await denied("C","clip",{id});
  await denied("C","decide",approve(id));
  await denied("A","decide",approve(id));
  await denied("B","revoke",{id});
  await denied("B","decide",approve(id));
  await call("B","clip",{id});
  await denied("B","decide",{...approve(id),confirmed:false});
  await denied("B","decide",{...approve(id),gloss:"  "});
  await denied("B","decide",{...approve(id),gloss:"A".repeat(65)});
  await denied("B","decide",{...approve(id),note:"A".repeat(241)});
  await denied("B","decide",{...approve(id),decision:"repeat",reason:""});
  assert.equal((await call("C","list")).inbox.length,0);
  const {inbox}=await call("B","list");
  assert.deepEqual(inbox.map(t=>t.id),[id]);
  for(const sensitive of [users.A,first.participant,first.consent_ref,first.sha256,first.path])
    assert.ok(!JSON.stringify(inbox).includes(sensitive));
  assert.deepEqual(await act("B","select id from studio_takes"),[]);
  assert.deepEqual(await act("B","select take_id from studio_assessments"),[]);
  assert.equal(await canRead("C",first.path),false);
  assert.equal(await canRead("B",second.path),false);
  assert.equal(await canRead("B",first.path,"object.list"),false);
  assert.equal(await canRead("B",first.path,"object.sign"),false);
  assert.equal(await canRead("B",first.path),true);
  const clip=await call("B","clip",{id});
  assert.equal(clip.path,first.path);
  assert.equal(clip.sha256,first.sha256);
  assert.equal(clip.bytes,first.bytes);
  assert.equal(clip.mime,first.mime);
  await setReviewer(false);
  assert.equal(await canRead("B",first.path),false);
  await denied("B","clip",{id});
  await denied("B","decide",approve(id));
  await setReviewer(true);
  await db.query("update staff_access set is_active=false where user_id=$1",[users.B]);
  assert.equal(await canRead("B",first.path),false);
  await denied("B","decide",approve(id));
  await db.query("update staff_access set is_active=true where user_id=$1",[users.B]);
  await db.query("update studio_members set synthetic_qa=false where user_id=$1",[users.B]);
  await denied("A","assign",assign(second,reviewer));
  await denied("B","clip",{id});
  await denied("B","decide",approve(id));
  assert.equal(await canRead("B",first.path),false);
  await db.query("update studio_members set synthetic_qa=true where user_id=$1",[users.B]);
  console.log("OK · consent, role, identity, cohort, isolated download, no self approval");

  // One in-memory connection serializes the two requests. This checks a stale
  // second decision without claiming simultaneous Postgres transactions.
  const race=await Promise.allSettled([call("B","decide",approve(id)),call("B","decide",approve(id))]);
  assert.equal(race.filter(r=>r.status==="fulfilled").length,1);
  assert.equal((await call("A","list")).sent.find(t=>t.id===id).status,"approved");
  await denied("B","clip",{id});
  assert.equal(await canRead("B",first.path),false);
  const {id:reviewOnly}=await call("A","assign",assign(second,reviewer,false));
  await call("B","clip",{id:reviewOnly});
  await call("B","decide",approve(reviewOnly));
  assert.equal((await call("A","list")).sent.find(t=>t.id===reviewOnly).status,"approved");
  const {data:version,error}=await frozen();
  assert.ifError(error);
  const [snapshot]=await act("A","select items,sources,payload from studio_versions where version=$1",[version]);
  assert.equal(snapshot.items,1);
  assert.deepEqual(snapshot.sources,[first.id]);
  assert.equal(snapshot.payload.trainingAllowed,false);
  assert.equal(snapshot.payload.samples[0].gloss,"TURNO");
  assert.deepEqual(await act("B","select version from studio_versions"),[]);
  const job=await rpc("A","studio_nn_enqueue",{p_version:version,p_epochs:1});
  assert.ifError(job.error);
  await call("A","revoke",{id});
  assert.equal((await call("A","list")).sent.find(t=>t.id===id).status,"revoked");
  const [withdrawn]=await act("A","select withdrawn_at,payload from studio_versions where version=$1",[version]);
  assert.ok(withdrawn.withdrawn_at);
  assert.equal(withdrawn.payload,null);
  assert.equal((await act("A","select status from studio_nn_jobs where id=$1",[job.data]))[0].status,"withdrawn");
  assert.ok((await frozen()).error);
  console.log("OK · one decision, review-only excluded, revocation retires dataset and dependent job");

  const pending=await submitted(third,reviewer);
  await call("A","revoke",{id:pending});
  assert.equal(await canRead("B",third.path),false);
  await denied("B","decide",approve(pending));
  const reissued=await submitted(third,reviewer);
  assert.notEqual(reissued,pending);
  await denied("B","decide",approve(pending));
  await call("B","clip",{id:reissued});
  await call("B","decide",{...approve(reissued),decision:"repeat",reason:"framing",gloss:""});
  await denied("A","assign",assign(third,reviewer));
  const rejected=await submitted(fourth,reviewer);
  await call("B","clip",{id:rejected});
  await call("B","decide",{...approve(rejected),decision:"rejected",reason:"consent",gloss:""});
  await denied("A","assign",assign(fourth,reviewer));
  assert.equal((await call("A","list")).sent.find(t=>t.id===rejected).status,"rejected");

  const old=await submitted(fifth,reviewer);
  await act("A","update studio_takes set revision=revision+1,intent=10 where id=$1",[fifth.id]);
  await denied("B","clip",{id:old});
  await denied("B","decide",approve(old));
  assert.equal(await canRead("B",fifth.path),false);

  await db.query("update studio_members set can_review=false where user_id=$1",[users.A]);
  await denied("A","code");
  const byRecorder=await submitted(sixth,reviewer);
  await call("B","clip",{id:byRecorder});
  await call("B","decide",approve(byRecorder));
  assert.equal((await call("A","list")).sent.find(t=>t.id===byRecorder).status,"approved");
  assert.ok((await frozen()).error,"Recorder must not gain training permissions");
  await call("A","revoke",{id:byRecorder});
  console.log("OK · revoke before decision, reassign, repeat, reject, relabel and recorder-only account");
}

// Emit an optional, self-contained engine check. No connection parameters, no
// references to live schemas or accounts. All test functions and relations are
// session-local and the subtransaction is rolled back even on a successful run.
// This deliberately does NOT assert Auth, the Storage API or actual RLS in QA.
async function transactionScript(){
  const files=await readdir(directory);
  async function copy(suffix,begin,end){
    const matches=files.filter(path=>path.endsWith(suffix+".sql"));
    assert.equal(matches.length,1);
    const text=await readFile(new URL(matches[0],directory),"utf8");
    const start=text.indexOf(begin);
    const finish=text.indexOf(end,start+begin.length);
    assert.ok(start>=0&&finish>start);
    return text.slice(start,finish).replaceAll("public.","pg_temp.")
      .replaceAll("auth.uid()","pg_temp.subject()").replaceAll("storage.objects","pg_temp.objects")
      .replaceAll("create table pg_temp.","create temporary table pg_temp.");
  }
  const collab="_signalink_studio_collaboration";
  const tables=await copy(collab,"create table public.studio_review_codes","alter table public.studio_review_codes");
  const guard=await copy(collab,"create function public.studio_independent_review","revoke all on function public.studio_independent_review");
  const review=await copy(collab,"create function public.studio_collab","revoke all on function public.studio_collab");
  const freeze=await copy("_signalink_incremental_foundations","create function public.studio_freeze_v2","create or replace function public.studio_training_summary");
  const script=`
-- Engine-only exercise with simulated subjects and synthetic data. No deployed
-- function is called. Every relation and routine belongs to pg_temp.
do $isolated_test$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  take uuid:=gen_random_uuid(); run_id uuid:=gen_random_uuid(); task uuid;
  code_a text; code_b text; request jsonb; decision jsonb; v int;
begin
  begin
    create temporary table pg_temp.fixture_actor(id uuid);
    create function pg_temp.subject() returns uuid language sql stable as $s$
      select id from pg_temp.fixture_actor
    $s$;
    create temporary table pg_temp.staff_access(user_id uuid primary key,is_active boolean);
    create temporary table pg_temp.studio_members(user_id uuid primary key,can_review boolean,synthetic_qa boolean);
    create temporary table pg_temp.objects(bucket_id text,name text);
    create temporary table pg_temp.studio_takes(
      id uuid primary key,owner_id uuid,revision int,status text,participant text,consent_ref text,
      consent_confirmed boolean,mime text,sha256 text,bytes int,intent int,batch int,region text,
      created_at timestamptz default now(),duration_ms int default 1500
    );
    create temporary table pg_temp.studio_assessments(
      take_id uuid primary key,revision int,run uuid,passed boolean,synthetic boolean,
      reviewed_at timestamptz,reviewed_by uuid,decision text,authorized boolean default false,
      gloss text,reason text,frames int,hands int,framing int,motion int,time_ms int[]
    );
    create temporary table pg_temp.studio_versions(
      owner_id uuid,version int,synthetic boolean,items int,sources uuid[],payload jsonb,withdrawn_at timestamptz
    );
    ${tables}
    ${guard}
    create trigger independent_review before update of decision on pg_temp.studio_assessments
      for each row execute function pg_temp.studio_independent_review();
    ${review}
    ${freeze}
    insert into pg_temp.fixture_actor values(a);
    insert into pg_temp.staff_access values(a,true),(b,true),(c,true);
    insert into pg_temp.studio_members values(a,true,true),(b,true,true),(c,true,true);
    insert into pg_temp.studio_takes(id,owner_id,revision,status,participant,consent_ref,consent_confirmed,mime,sha256,bytes,intent,batch,region)
      values(take,a,1,'pending','P-001','C-001',true,'video/webm',repeat('f',64),10,0,1,'LP');
    insert into pg_temp.studio_assessments(take_id,revision,run,passed,synthetic,frames,hands,framing,motion,time_ms)
      values(take,1,run_id,true,true,5,90,88,70,array[0,100,200,300,400]);
    insert into pg_temp.objects values ('signalink-studio-qa',a::text||'/'||take::text||'.webm');
    code_a:=pg_temp.studio_collab('code','{}')->>'code';
    update pg_temp.fixture_actor set id=b;
    code_b:=pg_temp.studio_collab('code','{}')->>'code';
    update pg_temp.fixture_actor set id=a;
    request:=jsonb_build_object('take_id',take,'run',run_id,'code',code_b,'consent',true,'training',true);
    begin
      perform pg_temp.studio_collab('assign',request||jsonb_build_object('code',code_a));
      raise exception using errcode='XZ001',message='Owner assignment accepted';
    exception when raise_exception then null; end;
    begin
      perform pg_temp.studio_collab('assign',request||jsonb_build_object('consent',false));
      raise exception using errcode='XZ002',message='Missing consent accepted';
    exception when raise_exception then null; end;
    begin
      update pg_temp.studio_assessments set decision='approved',reviewed_by=a,authorized=true;
      raise exception using errcode='XZ003',message='Self approval accepted';
    exception when raise_exception then null; end;
    task:=(pg_temp.studio_collab('assign',request)->>'id')::uuid;
    update pg_temp.fixture_actor set id=c;
    if jsonb_array_length(pg_temp.studio_collab('list','{}')->'inbox')<>0 then raise exception 'Unrelated inbox'; end if;
    begin
      perform pg_temp.studio_collab('clip',jsonb_build_object('id',task));
      raise exception using errcode='XZ004',message='Unrelated reviewer accepted';
    exception when no_data_found or raise_exception then null; end;
    update pg_temp.fixture_actor set id=b;
    if (pg_temp.studio_collab('list','{}')#>>'{inbox,0,id}') is distinct from task::text then raise exception 'Missing task'; end if;
    decision:=jsonb_build_object('id',task,'decision','approved','gloss','TURNO','confirmed',true);
    begin
      perform pg_temp.studio_collab('decide',decision);
      raise exception using errcode='XZ005',message='Decision before opening';
    exception when raise_exception then null; end;
    perform pg_temp.studio_collab('clip',jsonb_build_object('id',task));
    perform pg_temp.studio_collab('decide',decision);
    begin
      perform pg_temp.studio_collab('decide',decision);
      raise exception using errcode='XZ006',message='Duplicate decision accepted';
    exception when no_data_found or raise_exception then null; end;
    update pg_temp.fixture_actor set id=a;
    v:=pg_temp.studio_freeze_v2();
    if not exists(select 1 from pg_temp.studio_versions where version=v and items=1 and synthetic and payload#>>'{samples,0,gloss}'='TURNO')
      then raise exception 'Missing frozen sample'; end if;
    perform pg_temp.studio_collab('revoke',jsonb_build_object('id',task));
    if not exists(select 1 from pg_temp.studio_versions where version=v and withdrawn_at is not null and payload is null)
      then raise exception 'Dataset still active'; end if;
    raise exception using errcode='XZ999',message='Rollback isolated check';
  exception when sqlstate 'XZ999' then
    if sqlerrm<>'Rollback isolated check' then raise; end if;
  end;
end;
$isolated_test$;
select 'OK' as isolated_engine_test, 'temporary subjects only' as scope, 'rolled back' as result;
`;
  assert.doesNotMatch(script,/\b(?:public|storage|auth)\./i);
  assert.doesNotMatch(script,/\b(?:create role|set role|drop |delete from |truncate |grant |revoke all|alter table )/i);
  return script;
}

if(import.meta.main){
  if(process.argv[2]==="--transaction"){
    const script=await transactionScript();
    const db=new PGlite();
    try{
      const check=await db.exec(script);
      assert.equal(check.at(-1).rows[0].isolated_engine_test,"OK");
      assert.equal((await db.query("select to_regclass('pg_temp.studio_review_tasks') as t")).rows[0].t,null);
      process.stdout.write(script);
    } catch(error){console.error(error.message,error.position,error.where);process.exitCode=1}
    finally{await db.close()}
  }else{
    const fixture=await setupCollaboration({clips:Array.from({length:6},(_,i)=>Buffer.from("qa-"+i))});
    try{await exercise(fixture)}finally{await fixture.db.close()}
  }
}
