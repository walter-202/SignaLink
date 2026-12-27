-- QA only. No email, password, storage objects or real customer data.
begin;
set local statement_timeout = '15s';
select set_config('qa.owner_id',gen_random_uuid()::text,true);
select set_config('qa.other_id',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('qa.owner_id')::uuid),(current_setting('qa.other_id')::uuid);
insert into public.staff_access(user_id) values(current_setting('qa.owner_id')::uuid),(current_setting('qa.other_id')::uuid);
insert into public.studio_members(user_id,can_review,synthetic_qa)
values(current_setting('qa.owner_id')::uuid,true,true),(current_setting('qa.other_id')::uuid,true,true);
insert into public.studio_takes(id,owner_id,participant,consent_ref,consent_confirmed,intent,batch,region,mime,bytes,duration_ms,sha256,status)
select gen_random_uuid(),current_setting('qa.owner_id')::uuid,'P-'||(100+i),'C-100',true,1,1,'LP','video/webm',512,1000,lpad(i::text,64,'0'),'pending'
from generate_series(1,128)i;
-- This temporary fixture disappears with the transaction.
create temporary table qa_features(take_id uuid primary key, features jsonb not null);
grant insert on pg_temp.qa_features to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.owner_id'),true);
do $$
declare t record; r uuid; f jsonb:=to_jsonb(array_fill(0,array[5,138]));
begin
 for t in select id,revision,sha256 from public.studio_takes where owner_id=auth.uid() loop
  -- The denied decision also rolls back its analysis in this subtransaction.
  begin
    perform public.studio_analyze_v2(t.id,t.revision,5,90,90,10,f,array[0,33,66,99,132]);
    select run into strict r from public.studio_assessments where take_id=t.id;
    perform public.studio_decide(t.id,r,'approved',null,case when right(t.sha256,1)::int%2=0 then 'QA-A' else 'QA-B' end,true);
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
  case when right(t.sha256,1)::int%2=0 then 'QA-A' else 'QA-B' end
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
select r.take_id,r.revision,r.run,5,90,90,10,f.features,array[0,33,66,99,132],
 true,r.reviewer,r.decided_at,r.status,r.gloss,r.training
from reviewed r join pg_temp.qa_features f on f.take_id=r.take_id;
set local role authenticated;
do $$begin
 if (public.studio_cohort_status()->>'items')::int<>0 then raise exception 'missing storage check'; end if;
 begin
  perform public.studio_freeze_v2();
  raise exception 'accepted absent video';
 exception when raise_exception then
  if sqlerrm not like 'Empty, duplicate or oversized cohort%' then raise; end if;
 end;
end;$$;
reset role;
-- Simulate a frozen fixture without inserting directly into storage.objects.
insert into public.studio_versions(owner_id,version,synthetic,items,sources,payload)
select t.owner_id,1,true,count(*),array_agg(t.id order by t.id),
 jsonb_build_object('schema','signalink-lsb-138/v2','version',1,'synthetic',true,'trainingAllowed',false,
 'samples',jsonb_agg(jsonb_build_object('participant',t.participant,'gloss',a.gloss,'sha256',t.sha256,
 'region',t.region,'revision',t.revision,'split','train') order by t.id))
from public.studio_takes t join public.studio_assessments a on t.id=a.take_id
where t.owner_id=current_setting('qa.owner_id')::uuid group by t.owner_id;
set local role authenticated;
do $$
declare i int; batch jsonb; n int:=0;
begin
 if jsonb_array_length(public.studio_training_summary(1)->'samples') is distinct from 128 then raise exception 'summary'; end if;
 for i in 0..3 loop
  batch:=public.studio_sample_page(1,32*i,32);
  if batch->0->'timeMs' is distinct from '[0,33,66,99,132]'::jsonb then raise exception 'timeline'; end if;
  n:=n+jsonb_array_length(batch);
 end loop;
 if n is distinct from 128 then raise exception 'paging'; end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.other_id'),true);
 if public.studio_training_summary(1) is not null then raise exception 'cross-account'; end if;
 begin
  perform public.studio_sample_page(1,0,1);
  raise exception 'second account could read';
 exception when no_data_found then null; end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner_id'),true);
end;$$;
reset role;
delete from public.studio_assessments where take_id=(select id from public.studio_takes where owner_id=current_setting('qa.owner_id')::uuid limit 1);
set local role authenticated;
do $$begin
 begin
  perform public.studio_sample_page(1,0,1);
  raise exception 'withdrawn read';
 exception when no_data_found then null; end;
end;$$;
select 'ok' as outcome, count(*) as withdrawn from public.studio_versions where owner_id=auth.uid() and withdrawn_at is not null and payload is null;
rollback;
