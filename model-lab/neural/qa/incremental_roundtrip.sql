-- Suffix appended by incremental_replay.py to incremental_fixture.sql, in one transaction.
-- Never execute this fragment on its own. The two artifacts must come from the synthetic fixture.
do $$
declare
  base_report jsonb:='__PARENT_METRICS_JSON__'::jsonb;
  base_onnx text:='__PARENT_ONNX_BASE64__';
  base_sha text:='__PARENT_SHA256__';
  next_report jsonb:='__CHILD_METRICS_JSON__'::jsonb;
  next_onnx text:='__CHILD_ONNX_BASE64__';
  next_sha text:='__CHILD_SHA256__';
  v1 jsonb:=public.studio_sample_page(1,0,30);
  v2 jsonb:=public.studio_sample_page(2,0,30)||public.studio_sample_page(2,30,10);
  memory_mode boolean:=next_report ? 'replay';
  hashes text[];
  expected jsonb;
  parent uuid; child uuid; job uuid; claimed jsonb; invalid jsonb; rejected int:=0;
begin
  if jsonb_array_length(v1)<>30 or jsonb_array_length(v2)<>40
    or v1 is distinct from public.studio_sample_page(2,0,30)
    or (select count(distinct s->>'participant') from jsonb_array_elements(v2) s)<>10
    or exists(select 1 from jsonb_array_elements(v2) s group by s->>'participant'
       having count(distinct s->>'split')<>1 or count(distinct s->>'gloss')<>4)
  then raise exception 'Unexpected cumulative fixture'; end if;
  if encode(sha256(decode(base_onnx,'base64')),'hex') is distinct from base_sha
    or encode(sha256(decode(next_onnx,'base64')),'hex') is distinct from next_sha
    or next_sha=base_sha then raise exception 'Incorrect local artifacts'; end if;

  parent:=public.studio_nn_enqueue(1,20);
  claimed:=public.studio_nn_claim(parent);
  if not (claimed @> jsonb_build_object('id',parent,'revision',1,'version',1,'epochs',20,
    'synthetic',true,'status','running','parent_id',null)) then raise exception 'Invalid r1 claim'; end if;
  perform public.studio_nn_finish(parent,base_report,base_onnx,null);
  if public.studio_nn_download(parent) is distinct from base_onnx
    or not exists(select 1 from public.studio_nn_jobs where id=parent and status='succeeded'
      and metrics=base_report and model_sha256=base_sha)
  then raise exception 'Invalid r1 artifact'; end if;
  begin
    perform public.studio_nn_enqueue_incremental(1,12,parent);
    raise exception 'Same version accepted';
  exception when raise_exception then
    if sqlerrm<>'Parent unavailable' then raise; end if; end;

  if memory_mode then
    if not (next_report @> '{"train":24,"replay":{"limit":2,"available":18,"retained":6,"added":6,"used":12}}')
    then raise exception 'Unexpected memory fixture'; end if;
    child:=public.studio_nn_enqueue_replay(2,12,parent,2);
  else
    child:=public.studio_nn_enqueue_incremental(2,12,parent);
  end if;
  begin
    perform public.studio_nn_enqueue_incremental(2,12,parent);
    raise exception 'Duplicate running job accepted';
  exception when unique_violation then null; end;
  claimed:=public.studio_nn_claim(child);
  if not (claimed @> jsonb_build_object('id',child,'revision',2,'version',2,'epochs',12,
    'synthetic',true,'status','running','parent_id',parent)) then raise exception 'Invalid r2 claim'; end if;
  begin
    perform public.studio_nn_claim(child);
    raise exception 'Duplicate claim accepted';
  exception when no_data_found then null; end;

  if memory_mode then
    if claimed->'replay_limit' is distinct from '2'::jsonb
    then raise exception 'Wrong memory limit'; end if;
    -- Probe a non-contiguous batch backwards. This tests the RPC independently
    -- of the worker's ranking, using the same number of rows per split.
    select array_agg(s->>'sha256' order by n desc),jsonb_agg(s order by n desc)
      into hashes,expected from jsonb_array_elements(v2) with ordinality a(s,n)
      where n<=6 or s->>'split'<>'train' or s->>'gloss'='QA-D';
    if cardinality(hashes)<>28 or public.studio_nn_selected_page(child,hashes) is distinct from expected
    then raise exception 'Selected page differs from full samples'; end if;
    perform set_config('request.jwt.claim.sub',current_setting('qa.other_id'),true);
    begin
      perform public.studio_nn_selected_page(child,hashes);
      raise exception 'Other account can read training data' using errcode='P9999';
    exception when raise_exception then
      if sqlerrm<>'Replay job unavailable' then raise; end if;
    end;
    perform set_config('request.jwt.claim.sub',current_setting('qa.owner_id'),true);
    perform set_config('qa.memory_rows',cardinality(hashes)::text,true);
  end if;

  foreach invalid in array array[
    next_report||jsonb_build_object('parent_sha256',next_sha),
    next_report||'{"parent_revision":2}'::jsonb,
    next_report||'{"architecture":"incorrect"}'::jsonb,
    next_report-'comparison',
    next_report||'{"comparison":{}}'::jsonb
  ] loop
    begin
      perform public.studio_nn_finish(child,invalid,next_onnx,null);
      raise exception 'Inconsistent incremental report accepted';
    exception when raise_exception then
      if sqlerrm<>'Invalid incremental report' then raise; end if;
      rejected:=rejected+1;
    end;
  end loop;
  begin
    perform public.studio_nn_finish(child,next_report||'{"train":3}'::jsonb,next_onnx,null);
    raise exception 'Invalid train count accepted';
  exception when raise_exception then
    if sqlerrm<>'Inconsistent dataset report' then raise; end if; rejected:=rejected+1; end;
  begin
    perform public.studio_nn_finish(child,next_report||'{"parity_max_abs":0.2}'::jsonb,next_onnx,null);
    raise exception 'Invalid parity accepted';
  exception when raise_exception then
    if sqlerrm<>'Invalid model report' then raise; end if; rejected:=rejected+1; end;

  perform public.studio_nn_finish(child,next_report,next_onnx,null);
  if public.studio_nn_download(child) is distinct from next_onnx
    or public.studio_nn_download(parent) is distinct from base_onnx
    or not exists(select 1 from public.studio_nn_jobs where id=child and status='succeeded'
      and parent_id=parent and metrics=next_report and model_sha256=next_sha)
  then raise exception 'Invalid r2 artifact or r1 overwritten'; end if;
  perform set_config('qa.parent',parent::text,true);
  perform set_config('qa.child',child::text,true);
  perform set_config('qa.rejected',rejected::text,true);
  perform set_config('qa.parent_sha',base_sha,true);
  perform set_config('qa.child_sha',next_sha,true);
  perform set_config('request.jwt.claim.sub',current_setting('qa.other_id'),true);
  if exists(select 1 from public.studio_nn_jobs where id in (parent,child))
  then raise exception 'Other account sees these jobs'; end if;
  foreach job in array array[parent,child] loop
    begin
      perform public.studio_nn_download(job);
      raise exception 'Other account sees these artifacts';
    exception when raise_exception then
      if sqlerrm<>'Dataset unavailable' then raise; end if;
    end;
  end loop;
  perform set_config('request.jwt.claim.sub',current_setting('qa.owner_id'),true);
end;$$;
reset role;
-- Withdraw exactly one assessment shared between the two synthetic datasets.
delete from public.studio_assessments where take_id=(
 select id from public.studio_takes where owner_id=current_setting('qa.owner_id')::uuid
 and sha256=lpad('1',64,'0'));
do $$begin
 if exists(select 1 from public.studio_nn_models where job_id in
  (current_setting('qa.parent')::uuid,current_setting('qa.child')::uuid))
 then raise exception 'Artifacts not purged'; end if;
end;$$;
set local role authenticated;
do $$
declare job uuid;
begin
  if (select count(*) from public.studio_nn_jobs where owner_id=auth.uid()
    and status='withdrawn' and model_sha256 is null and metrics is null)<>2
  then raise exception 'Incomplete withdrawal'; end if;
  if current_setting('qa.memory_rows',true)='28' then
    begin
      perform public.studio_nn_selected_page(current_setting('qa.child')::uuid,array[lpad('1',64,'0')]);
      raise exception 'Withdrawn data accessible' using errcode='P9999';
    exception when raise_exception then
      if sqlerrm<>'Replay job unavailable' then raise; end if;
    end;
  end if;
  foreach job in array array[current_setting('qa.parent')::uuid,current_setting('qa.child')::uuid] loop
    begin
      perform public.studio_nn_download(job);
      raise exception 'Withdrawn model available';
    exception when raise_exception then
      if sqlerrm<>'Dataset unavailable' then raise; end if;
    end;
  end loop;
end;$$;
select 'ok' as outcome,current_setting('qa.parent_sha') as r1_sha256,current_setting('qa.child_sha') as r2_sha256,
 current_setting('qa.rejected')::int as rejected_reports,2 as withdrawn,2 as purged,
 current_setting('qa.memory_rows',true) as selected_rows;
reset role;
rollback;
