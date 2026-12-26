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
-- D1 has 6 samples. D2 and D3 add training examples. D4..D12 each
-- introduce an incompatible change or no new training examples.
with fixtures as (
  select owner,v, i, case when i in (1,2,7,8) then 'train'
                         when i in (3,4) then 'validation' else 'test' end as part
  from unnest(array[current_setting('qa.nn_owner')::uuid,current_setting('qa.nn_other')::uuid]) owner
  cross join generate_series(1,12) v
  cross join lateral generate_series(1,case when v in (1,12) then 6 when v=3 then 8 else 7 end) i
)
insert into public.studio_versions(owner_id,version,items,synthetic,sources,payload)
select owner,v,count(*),true,'{}'::uuid[],jsonb_build_object(
  'schema','signalink-lsb-138/v2','version',v,'synthetic',true,'trainingAllowed',false,
  'samples',jsonb_agg(jsonb_build_object(
    'sha256',lpad((case when v=4 and i=1 then 10 when v=5 and i=7 then 1 else i end)::text,64,'0'),
    'revision',case when v=6 and i=1 then 2 else 1 end,
    'participant','P-'||case when v=7 and i=1 then 99 when v=8 and i=7 then 3 else i end,
    'gloss',case when v=9 and i=1 then 'B' when i%2=0 then 'B' else 'A' end,
    'split',case when (v=10 and i=1) or (v=11 and i=7) then 'test' else part end
  ) order by i desc))
from fixtures group by owner,v;

set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('qa.nn_owner'),true);
do $$
declare
  root_job uuid; candidate uuid; leaf uuid; cancelled uuid; isolated uuid; j int;
  scores jsonb:='{"architecture":"temporal-conv-16/v1","train":2,"validation":2,"test":2,"loss":0.4,"accuracy":0.5,"macro_f1":0.4,"parity_max_abs":0.00001,"labels":["A","B"]}';
  bytes text:=replace(encode(convert_to(repeat('qa',90),'UTF8'),'base64'),E'\n','');
  report jsonb; patch jsonb;
begin
  if has_function_privilege('anon','public.studio_nn_enqueue_incremental(int,int,uuid)','execute')
    or has_function_privilege('authenticated','public.studio_nn_extends(jsonb,jsonb)','execute')
    or has_table_privilege('authenticated','public.studio_nn_jobs','update')
  then raise exception 'Unexpected grants'; end if;

  root_job:=public.studio_nn_enqueue(1,2);
  perform public.studio_nn_claim(root_job);
  perform public.studio_nn_finish(root_job,scores,bytes,null);
  perform set_config('qa.nn_root',root_job::text,true);
  perform set_config('request.jwt.claim.sub',current_setting('qa.nn_other'),true);
  begin
    perform public.studio_nn_enqueue_incremental(2,1,root_job);
    raise exception 'Another reviewer reused source';
  exception when raise_exception then
    if sqlerrm<>'Parent unavailable' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('qa.nn_owner'),true);
  begin
    perform public.studio_nn_enqueue_incremental(1,1,root_job);
    raise exception 'Same dataset accepted';
  exception when raise_exception then
    if sqlerrm<>'Parent unavailable' then raise; end if;
  end;
  for j in 4..12 loop
    begin
      perform public.studio_nn_enqueue_incremental(j,1,root_job);
      raise exception 'Incompatible dataset % accepted',j;
    exception when raise_exception then
      if sqlerrm<>'Incompatible incremental dataset' then raise; end if;
    end;
  end loop;
  cancelled:=public.studio_nn_enqueue_incremental(2,1,root_job);
  begin
    perform public.studio_nn_enqueue_incremental(2,1,root_job);
    raise exception 'Duplicate active job';
  exception when unique_violation then null; end;
  perform public.studio_nn_claim(cancelled);
  perform public.studio_nn_cancel(cancelled);
  begin
    perform public.studio_nn_finish(cancelled,scores,bytes,null);
    raise exception 'Cancelled job accepted';
  exception when raise_exception then
    if sqlerrm<>'Job not running' then raise; end if;
  end;
  begin
    perform public.studio_nn_enqueue_incremental(3,1,cancelled);
    raise exception 'Cancelled parent accepted';
  exception when raise_exception then
    if sqlerrm<>'Parent unavailable' then raise; end if;
  end;
  candidate:=public.studio_nn_enqueue_incremental(2,1,root_job);
  if public.studio_nn_claim(candidate)->>'parent_id' is distinct from root_job::text
  then raise exception 'Parent id missing from claim'; end if;
  report:=scores||jsonb_build_object('train',3,'parent_revision',1,
    'parent_sha256',encode(sha256(decode(bytes,'base64')),'hex'),
    'comparison','{
      "samples":2,"before":{"accuracy":0.5,"macro_f1":0.3333333333333333},
      "after":{"accuracy":0.5,"macro_f1":0.3333333333333333},
      "classes":[{"label":"A","n":1,"before":1,"after":0},
                 {"label":"B","n":1,"before":0,"after":1}],
      "new_classes":[],"regressions":["A"],"regressed":true
    }'::jsonb);
  foreach patch in array array[
    '{"parent_sha256":"bad"}'::jsonb,'{"parent_revision":2}','{"parent_revision":"1"}',
    '{"comparison":null}','{"comparison":[]}','{"comparison":{}}',
    '{"architecture":"other"}','{"parity_max_abs":0.002}'
  ] loop
    begin
      perform public.studio_nn_finish(candidate,report||patch,bytes,null);
      raise exception 'Invalid child accepted %',patch;
    exception when raise_exception then
      if sqlerrm not in ('Invalid incremental report','Invalid model report') then raise; end if;
    end;
  end loop;
  -- Losing A while gaining B leaves global accuracy unchanged. It must still alert.
  foreach patch in array array[
    '{"samples":1}'::jsonb,'{"samples":"2"}','{"before":{"accuracy":0.5,"macro_f1":-1}}',
    '{"after":{"accuracy":1,"macro_f1":0.4}}','{"before":{"accuracy":0.5,"macro_f1":"0.4"}}',
    '{"classes":{}}','{"new_classes":null}','{"regressed":false}','{"regressed":"true"}',
    '{"regressions":["B"]}','{"regressions":["A","A"]}',
    jsonb_set(report->'comparison','{classes,0,n}','2'),
    jsonb_set(report->'comparison','{classes,0,before}','-1'),
    jsonb_set(report->'comparison','{classes,0,after}','1.5'),
    jsonb_set(report->'comparison','{classes,0,label}','"Z"'),
    jsonb_set(report->'comparison','{classes,0,label}','"B"')
  ] loop
    begin
      perform public.studio_nn_finish(candidate,
        report||jsonb_build_object('comparison',(report->'comparison')||patch),bytes,null);
      raise exception 'Malformed comparison accepted %',patch;
    exception when raise_exception then
      if sqlerrm<>'Invalid incremental report' then raise; end if;
    end;
  end loop;
  perform public.studio_nn_finish(candidate,report,bytes,null);
  leaf:=public.studio_nn_enqueue_incremental(3,1,candidate);
  perform public.studio_nn_claim(leaf);
  perform public.studio_nn_finish(leaf,report||'{"train":4,"parent_revision":3}'::jsonb,bytes,null);
  if public.studio_nn_download(leaf) is distinct from bytes then raise exception 'Download failed'; end if;
  -- An unrelated run on the same dataset must survive a parent-only withdrawal.
  isolated:=public.studio_nn_enqueue(3,1);
  perform public.studio_nn_claim(isolated);
  perform public.studio_nn_finish(isolated,scores||'{"train":4}'::jsonb,bytes,null);
  perform public.studio_nn_enqueue_incremental(3,1,candidate);
  perform set_config('qa.nn_isolated',isolated::text,true);
  perform set_config('qa.nn_leaf',leaf::text,true);
end;$$;
reset role;
-- The already queued descendant would hit the active-job index if the
-- authorization and synthetic/cohort checks were not enforced first.
update public.studio_members set can_review=false where user_id=current_setting('qa.nn_owner')::uuid;
set local role authenticated;
do $$begin
  begin
    perform public.studio_nn_enqueue_incremental(2,1,current_setting('qa.nn_root')::uuid);
    raise exception 'Reviewer permission ignored';
  exception when no_data_found then null; end;
end;$$;
reset role;
update public.studio_members set can_review=true,synthetic_qa=false
where user_id=current_setting('qa.nn_owner')::uuid;
set local role authenticated;
do $$begin
  begin
    perform public.studio_nn_enqueue_incremental(2,1,current_setting('qa.nn_root')::uuid);
    raise exception 'Synthetic mismatch accepted';
  exception when raise_exception then
    if sqlerrm<>'Dataset unavailable' then raise; end if;
  end;
end;$$;
reset role;
update public.studio_members set synthetic_qa=true where user_id=current_setting('qa.nn_owner')::uuid;
update public.studio_versions set payload=null,withdrawn_at=clock_timestamp()
 where owner_id=current_setting('qa.nn_owner')::uuid and version=1;
do $$begin
 if exists(select 1 from public.studio_nn_models m join public.studio_nn_jobs j on m.job_id=j.id
    where j.owner_id=current_setting('qa.nn_owner')::uuid and j.status='withdrawn')
 then raise exception 'Artifact survived withdrawal'; end if;
end;$$;
set local role authenticated;
do $$begin
 if (select count(*) from public.studio_nn_jobs where owner_id=auth.uid() and status='withdrawn'
    and metrics is null and model_sha256 is null and error is null)<>5
 then raise exception 'Incomplete withdrawal'; end if;
 perform public.studio_nn_download(current_setting('qa.nn_isolated')::uuid);
 begin
   perform public.studio_nn_download(current_setting('qa.nn_leaf')::uuid);
   raise exception 'Grandchild survived withdrawal';
 exception when no_data_found then null; end;
 begin
   perform public.studio_nn_enqueue_incremental(2,1,current_setting('qa.nn_root')::uuid);
   raise exception 'Withdrawn source accepted';
 exception when raise_exception then
   if sqlerrm not in ('Dataset unavailable','Parent unavailable') then raise; end if;
 end;
end;$$;
select 'ok' as result,count(*) filter(where status='withdrawn') as withdrawn,
 count(*) filter(where status='succeeded') as preserved
 from public.studio_nn_jobs where owner_id=auth.uid();
rollback;
