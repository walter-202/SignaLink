-- QA only. No email, password, storage objects or real customer data.
begin;
set local statement_timeout = '15s';
select set_config('qa.owner_id',gen_random_uuid()::text,true);
select set_config('qa.other_id',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('qa.owner_id')::uuid),(current_setting('qa.other_id')::uuid);
insert into public.staff_access(user_id) values(current_setting('qa.owner_id')::uuid),(current_setting('qa.other_id')::uuid);
insert into public.studio_members(user_id,can_review,synthetic_qa)
values(current_setting('qa.owner_id')::uuid,true,true),(current_setting('qa.other_id')::uuid,true,true);
-- Select 10 artificial signers using the same split as studio_freeze_v2.
with candidates as (
 select 'P-'||i as code, (('x'||substr(md5('lsb-v1/P-'||i),1,6))::bit(24)::int%100) as bucket
 from generate_series(101,700)i
), numbered as (
 select code,grp,row_number() over(partition by grp order by code) n from
 (select code,case when bucket<80 then 0 when bucket<90 then 1 else 2 end grp from candidates)c
), samples as (
 select code, cls, row_number() over(order by (cls=3),grp,n,cls) i
 from numbered cross join generate_series(0,3) cls where n<=case when grp=0 then 6 else 2 end
)
insert into public.studio_takes(id,owner_id,participant,consent_ref,consent_confirmed,intent,batch,region,mime,bytes,duration_ms,sha256,status)
select gen_random_uuid(),current_setting('qa.owner_id')::uuid,code,'C-100',true,cls,1,'LP','video/webm',512,1000,lpad(i::text,64,'0'),'pending'
from samples;
-- This temporary fixture disappears with the transaction.
create temporary table qa_features(take_id uuid primary key, features jsonb not null);
grant insert on pg_temp.qa_features to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.owner_id'),true);
do $$
declare t record; r uuid; f jsonb;
begin
 for t in select id,revision,sha256,intent from public.studio_takes where owner_id=auth.uid() loop
  -- A/B/C use one rising block, D falls across all three blocks. Preserve hashes 1..30.
  select jsonb_agg(to_jsonb(array(
    select (case when t.intent=3 then 82-10*k when d/46=t.intent then 60+8*k else 3+k end + ((t.sha256::int-1)/3)%5)*0.01
    from generate_series(0,137)d order by d)) order by k)
    into f from generate_series(0,4)k;
  -- The denied decision also rolls back its analysis in this subtransaction.
  begin
    perform public.studio_analyze_v2(t.id,t.revision,5,90,90,10,f,array[0,200,400,600,800]);
    select run into strict r from public.studio_assessments where take_id=t.id;
    perform public.studio_decide(t.id,r,'approved',null,'QA-'||chr(65+t.intent),true);
    raise exception 'Owner approval unexpectedly accepted';
  exception when raise_exception then
    if sqlerrm<>'Independent review required' then raise; end if;
  end;
  insert into pg_temp.qa_features values(t.id,f);
 end loop;
end;$$;
reset role;
-- No video exists in these fixtures. Seed the synthetic result of review by
-- the second disposable account. The actual RPC path is covered by collaboration-db.mjs.
with reviewed as (
 insert into public.studio_review_tasks(take_id,owner_id,reviewer,run,revision,synthetic,
  shared_consent,training,status,opened_at,decided_at,gloss)
 select t.id,t.owner_id,m.user_id,gen_random_uuid(),t.revision,true,true,true,'approved',now(),now(),
  'QA-'||chr(65+t.intent)
 from public.studio_takes t
 join pg_temp.qa_features f on f.take_id=t.id
 join public.studio_members o on o.user_id=t.owner_id and o.synthetic_qa
 join public.studio_members m on m.user_id=current_setting('qa.other_id')::uuid and m.can_review and m.synthetic_qa
 where t.owner_id=current_setting('qa.owner_id')::uuid and m.user_id<>t.owner_id
  and t.consent_confirmed and t.status='pending'
 returning take_id,revision,run,reviewer,decided_at,status,gloss,training
)
insert into public.studio_assessments(take_id,revision,run,frames,hands,framing,motion,features,time_ms,
 synthetic,reviewed_by,reviewed_at,decision,gloss,authorized)
select r.take_id,r.revision,r.run,5,90,90,10,f.features,array[0,200,400,600,800],
 true,r.reviewer,r.decided_at,r.status,r.gloss,r.training
from reviewed r join pg_temp.qa_features f on f.take_id=r.take_id;
-- The fixture contains no actual video. Simulate a frozen v2 under a synthetic-only account.
insert into public.studio_versions(owner_id,version,synthetic,items,sources,payload)
select t.owner_id,v,true,count(*),array_agg(t.id order by t.sha256),
 jsonb_build_object('schema','signalink-lsb-138/v2','version',v,'synthetic',true,'trainingAllowed',false,
 'extractor','mediapipe-holistic-1.1.1/model-1','sampling','timestamps-ms-or-legacy-max100',
 'samples',jsonb_agg(jsonb_build_object('participant',t.participant,'gloss',a.gloss,'sha256',t.sha256,
 'region',t.region,'batch',t.batch,'intent',t.intent,'durationMs',t.duration_ms,'frames',a.frames,'hands',a.hands,
 'framing',a.framing,'motion',a.motion,'timing',true,'revision',t.revision,
 'split',case when bucket<80 then 'train' when bucket<90 then 'validation' else 'test' end) order by t.sha256))
from public.studio_takes t join public.studio_assessments a on t.id=a.take_id
cross join lateral (select (('x'||substr(md5('lsb-v1/'||t.participant),1,6))::bit(24)::int%100) bucket)b
cross join generate_series(1,2) v
where t.owner_id=current_setting('qa.owner_id')::uuid and (v=2 or t.intent<3) group by t.owner_id,v order by v;
set local role authenticated;
-- Lossless compression of equal-valued blocks of 46 dimensions for the QA connector.
with data as (select public.studio_sample_page(2,0,30)||public.studio_sample_page(2,30,10) as batch), compact as (
select jsonb_agg((s - 'features') || jsonb_build_object('blocks46',(
 select jsonb_agg(jsonb_build_array(row_data->0,row_data->46,row_data->92) order by i)
 from jsonb_array_elements(s->'features') with ordinality f(row_data,i))) order by j) rows,
 bool_and(not exists(
  select 1 from jsonb_array_elements(s->'features') frame,
  generate_series(0,137) d where frame->d is distinct from frame->(46*(d/46))
 )) as lossless
from data,jsonb_array_elements(batch) with ordinality a(s,j))
select rows,lossless,public.studio_sample_page(1,0,30) = public.studio_sample_page(2,0,30) as identical from compact;
reset role;
rollback;
