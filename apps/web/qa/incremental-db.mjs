// Run from repository root with @electric-sql/pglite installed in an isolated test project.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync,readdirSync } from "node:fs";
import assert from "node:assert/strict";
const db=new PGlite();
const owner="11111111-1111-4111-8111-111111111111";
const other="22222222-2222-4222-8222-222222222222";
const scalar=async sql=>Object.values((await db.query(sql)).rows[0])[0];
try {
 await db.exec(`
 create role anon; create role authenticated; create schema auth; create schema storage;
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${owner}'),('${other}');
 create table public.staff_access(user_id uuid primary key,is_active boolean);
 insert into public.staff_access select id,true from auth.users;
 create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
 set test.uid='${owner}';
 create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text, primary key(bucket_id,name));
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 grant usage on schema auth,storage to authenticated;
 grant select on public.staff_access,storage.objects to authenticated;`);
 const folder="supabase/migrations/";
 for(const file of readdirSync(folder).filter(f=>/signalink_(qa_private_studio_takes|studio_quality_versions|training_dashboard|incremental_foundations)\.sql$/.test(f)).sort())
   await db.exec(readFileSync(folder+file,"utf8"));
 await db.exec(`
 insert into studio_members(user_id,can_review,synthetic_qa) select id,true,true from auth.users;
 insert into studio_takes(id,participant,consent_ref,consent_confirmed,intent,batch,region,mime,bytes,duration_ms,sha256,status)
 select gen_random_uuid(),'P-'||(100+i),'C-100',true,1,1,'LP','video/webm',512,1000,lpad(i::text,64,'0'),'pending' from generate_series(1,580)i;
 insert into storage.objects select 'signalink-studio-qa',owner_id||'/'||id||'.webm' from studio_takes;
 create temporary table demo as select to_jsonb(array_fill(0,array[5,138])) features;
 grant select on demo to authenticated;
 set role authenticated;`);
 const first=await scalar("select id from studio_takes order by id limit 1");
 const analyze=t=>"select studio_analyze_v2('"+first+"',0,5,90,90,10,features,array["+t+"]) from demo";
 await assert.rejects(db.exec(analyze("0,100,100,300,400")),/Invalid timeline/);
 await db.exec(analyze("0,100,200,300,400"));
 await db.exec("select studio_decide(take_id,run,'approved',null,'A',true) from studio_assessments");
 assert.equal(await scalar("select studio_freeze()"),1);
 await db.exec(`reset role;
 insert into studio_assessments(take_id,revision,frames,hands,framing,motion,features,synthetic,decision,authorized,gloss)
 select id,0,5,90,90,0,features,true,'approved',true,'B' from studio_takes cross join demo where id<>'${first}';
 set role authenticated;`);
 assert.deepEqual(await scalar("select studio_cohort_status()"),{items:580,same:false});
 assert.equal(await scalar("select studio_freeze_v2()"),2);
 assert.deepEqual(await scalar("select studio_cohort_status()"),{items:580,same:true});
 await assert.rejects(db.exec("select studio_freeze_v2()"),/duplicate/);
 assert.equal(await scalar("select jsonb_array_length(studio_training_summary(1)->'samples')"),1);
 assert.equal(await scalar("select jsonb_array_length(studio_training_summary(2)->'samples')"),580);
 assert.equal(await scalar("select payload->'samples'->0 ? 'features' from studio_versions where version=2"),false);
 assert.deepEqual(await scalar("select studio_sample_page(2,0,1)->0->'timeMs'"),[0,100,200,300,400]);
 let n=0;
 while(n<580)n+=await scalar("select jsonb_array_length(studio_sample_page(2,"+n+",32))");
 assert.equal(n,580);
 await assert.rejects(db.exec("select studio_sample_page(2,0,33)"),/Invalid range/);
 await db.exec("set test.uid='"+other+"'");
 await assert.rejects(db.exec("select studio_sample_page(2,0,1)"),/no rows/);
 assert.equal(await scalar("select count(*)::int from studio_versions"),0);
 await db.exec("set test.uid='"+owner+"';update studio_takes set revision=revision+1 where id='"+first+"'");
 await assert.rejects(db.exec("select studio_sample_page(2,0,1)"),/no rows/);
 assert.equal(await scalar("select count(*)::int from studio_versions where withdrawn_at is not null and payload is null"),2);
 console.log("OK · 580 muestras, páginas, v1/v2, tiempos, duplicados, aislamiento y retiro");
} finally {await db.close()}
