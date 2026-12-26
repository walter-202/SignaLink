-- QA functional checks only. Run the whole transaction and leave ROLLBACK in place.
-- Small opaque bytes test storage integrity here. Neural parity is tested separately.
begin;
set local statement_timeout='15s';
select set_config('qa.nn_owner',gen_random_uuid()::text,true);
select set_config('qa.nn_other',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('qa.nn_owner')::uuid),(current_setting('qa.nn_other')::uuid);
insert into public.staff_access(user_id)
values(current_setting('qa.nn_owner')::uuid),(current_setting('qa.nn_other')::uuid);
insert into public.studio_members(user_id,can_review,synthetic_qa)
values(current_setting('qa.nn_owner')::uuid,true,true),(current_setting('qa.nn_other')::uuid,true,true);
insert into public.studio_versions(owner_id,version,items,synthetic,sources,payload)
select current_setting('qa.nn_owner')::uuid,i,6,true,'{}'::uuid[],jsonb_build_object(
  'schema',case when i=2 then 'signalink-lsb-138/v1' else 'signalink-lsb-138/v2' end,
  'version',i,'synthetic',true,'trainingAllowed',i=3,
  'samples',(select jsonb_agg(jsonb_build_object('gloss',g,'split',s))
    from unnest(array['A','B']) g cross join unnest(array['train','validation','test']) s))
from generate_series(1,3) i;

set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.nn_owner'),true);
do $$
declare
  job uuid; job2 uuid; job3 uuid; claim jsonb;
  scores jsonb:='{"train":2,"validation":2,"test":2,"loss":0.4,"accuracy":0.5,"macro_f1":0.4,"parity_max_abs":0.00001,"labels":["A","B"]}';
  bytes text:=replace(encode(convert_to(repeat('qa',90),'UTF8'),'base64'),E'\n','');
  patch jsonb;
begin
  if has_function_privilege('anon','public.studio_nn_download(uuid)','execute')
    or has_table_privilege('authenticated','public.studio_nn_models','select')
    or has_table_privilege('authenticated','public.studio_nn_jobs','insert')
    or has_function_privilege('authenticated','public.studio_nn_lock(int)','execute')
  then raise exception 'Unexpected grants'; end if;
  begin
    perform public.studio_nn_enqueue(1,31);
    raise exception 'Invalid epochs accepted';
  exception when check_violation then null; end;
  begin
    perform public.studio_nn_enqueue(2,10);
    raise exception 'v1 accepted';
  exception when raise_exception then
    if sqlerrm<>'Dataset unavailable' then raise; end if;
  end;
  begin
    perform public.studio_nn_enqueue(3,10);
    raise exception 'Synthetic marked trainable accepted';
  exception when raise_exception then
    if sqlerrm<>'Dataset unavailable' then raise; end if;
  end;
  job:=public.studio_nn_enqueue(1,10);
  begin
    perform public.studio_nn_enqueue(1,10);
    raise exception 'Second pending job accepted';
  exception when unique_violation then null; end;
  claim:=public.studio_nn_claim(job);
  if claim->>'status' is distinct from 'running' or claim->>'revision' is distinct from '1'
    or claim->>'synthetic' is distinct from 'true' then raise exception 'Claim mismatch'; end if;
  begin
    perform public.studio_nn_claim(job);
    raise exception 'Multiple claims';
  exception when no_data_found then null; end;
  foreach patch in array array[
    '{"accuracy":1.1}'::jsonb,'{"loss":-1}','{"parity_max_abs":0.2}','{"test":1}',
    '{"macro_f1":"NaN"}','{"labels":["A","C"]}','{"labels":["A","A"]}'
  ] loop
    begin
      perform public.studio_nn_finish(job,scores||patch,bytes,null);
      raise exception 'Bad report accepted';
    exception when raise_exception then
      if sqlerrm not in ('Invalid metric','Invalid model report','Inconsistent dataset report')
      then raise; end if;
    end;
  end loop;
  perform public.studio_nn_finish(job,scores,bytes,null);
  if public.studio_nn_download(job) is distinct from bytes or not exists(
    select 1 from public.studio_nn_jobs where id=job and status='succeeded' and metrics=scores
      and model_sha256=encode(sha256(decode(bytes,'base64')),'hex'))
  then raise exception 'Bad round trip'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('qa.nn_other'),true);
  if exists(select 1 from public.studio_nn_jobs where id=job) then raise exception 'Visible across accounts'; end if;
  begin
    perform public.studio_nn_download(job);
    raise exception 'Another account downloaded artifact';
  exception when raise_exception then
    if sqlerrm<>'Dataset unavailable' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('qa.nn_owner'),true);
  job2:=public.studio_nn_enqueue(1,5);
  perform public.studio_nn_claim(job2);
  perform public.studio_nn_cancel(job2);
  begin
    perform public.studio_nn_finish(job2,scores,bytes,null);
    raise exception 'Cancelled job accepted';
  exception when raise_exception then
    if sqlerrm<>'Job not running' then raise; end if;
  end;
  job3:=public.studio_nn_enqueue(1,6);
  perform public.studio_nn_claim(job3);
  perform public.studio_nn_finish(job3,null,null,'QA simulation');
  if not exists(select 1 from public.studio_nn_jobs where id=job3 and revision=3 and status='failed')
  then raise exception 'Failed revision missing'; end if;
  perform public.studio_nn_enqueue(1,6);
  perform set_config('qa.nn_job',job::text,true);
end;$$;
reset role;
update public.studio_versions set payload=null,withdrawn_at=clock_timestamp()
 where owner_id=current_setting('qa.nn_owner')::uuid and version=1;
do $$begin
 if exists(select 1 from public.studio_nn_models where job_id=current_setting('qa.nn_job')::uuid)
 then raise exception 'Artifact survived withdrawal'; end if;
end;$$;
set local role authenticated;
do $$begin
 if (select count(*) from public.studio_nn_jobs where owner_id=auth.uid() and status='withdrawn'
  and metrics is null and model_sha256 is null and error is null)<>4 then raise exception 'Incomplete withdrawal'; end if;
 begin
   perform public.studio_nn_download(current_setting('qa.nn_job')::uuid);
   raise exception 'Withdrawn artifact available';
 exception when raise_exception then
   if sqlerrm<>'Dataset unavailable' then raise; end if;
 end;
end;$$;
select 'ok' as result,count(*) as withdrawn from public.studio_nn_jobs where owner_id=auth.uid();
rollback;
