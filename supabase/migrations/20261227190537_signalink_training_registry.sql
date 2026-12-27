-- QA only. No new access to the model artifacts, camera or Atención.
-- The existing reviewer remains the sole owner across all of their devices.
create table public.studio_training_registry (
  owner_id uuid not null,
  version int not null,
  bank_sha text not null check(bank_sha ~ '^[0-9a-f]{64}$'),
  stack jsonb not null default '[]',
  events jsonb not null default '[]',
  share int not null default 0 check(share in (0,10,50,100)),
  primary key(owner_id,version),
  foreign key(owner_id,version) references public.studio_versions(owner_id,version) on delete cascade
);
alter table public.studio_training_registry enable row level security;
revoke all on public.studio_training_registry from public,anon,authenticated;

-- Definer is needed to serialize writes without granting direct table updates.
-- studio_nn_lock checks staff, reviewer, cohort and dataset and locks membership.
create function public.studio_registry_qa(p_account uuid,p_seal jsonb,p_expected int,p_change jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 v int:=(p_seal->>'version')::int;
 h text:=p_seal->>'sha256';
 kind text:=p_change->>'kind';
 sim boolean;
 state public.studio_training_registry%rowtype;
 a public.studio_nn_jobs%rowtype;
 b public.studio_nn_jobs%rowtype;
 head jsonb;
 target jsonb;
 proof jsonb:=p_change->'evidence';
 perf jsonb:=proof->'performance';
 evidence jsonb;
 rate int;
 n int;
 artifact_bytes int;
 minimum_labels jsonb:='["A","B","C","D","E","F","G","H","I","J","K","L","LL","M","N","Ñ","O","P","Q","R","S","T","U","V","W","X","Y","Z","1","2","3","4","5","6","7","8","9","10","HOLA","BUENOS DIAS","GRACIAS","POR FAVOR"]';
begin
 if u is null or u is distinct from p_account or (h ~ '^[a-f0-9]{64}$') is not true
    or p_seal->>'schema' is distinct from 'signalink.bank/v1' then raise exception 'Invalid scope'; end if;
 sim:=public.studio_nn_lock(v);
 if p_seal->'synthetic' is distinct from to_jsonb(sim) then raise exception 'Invalid cohort'; end if;
 select count(*) into n from public.studio_versions d, lateral jsonb_array_elements(d.payload->'samples') s
  where d.owner_id=u and d.version=v and s->>'split'='test';
 if n not between 1 and 2048 or p_seal->'total' is distinct from to_jsonb(n) then raise exception 'Invalid bank'; end if;
 select * into state from public.studio_training_registry where owner_id=u and version=v for update;
 if not found then
  state.stack:='[]'; state.events:='[]'; state.share:=0;
 elsif state.bank_sha<>h then raise exception 'Bank changed'; end if;
 if p_change is not null then
  if p_expected is distinct from jsonb_array_length(state.events) then raise exception 'Registry conflict'; end if;
  if kind is null or kind not in ('promote','rollback','stage') or pg_column_size(p_change)>8192
   then raise exception 'Invalid change'; end if;
  head:=state.stack->-1;
  if kind='stage' then
   target:=head;
   rate:=(p_change->>'share')::int;
   if head is null or jsonb_array_length(state.stack)<2 or rate is null or rate=state.share
     or (rate<>0 and rate<>case state.share when 0 then 10 when 10 then 50 when 50 then 100 else 0 end)
     then raise exception 'Invalid stage'; end if;
  elsif kind='rollback' then
   target:=state.stack->-2;
   if target is null then raise exception 'Missing predecessor'; end if;
   state.stack:=state.stack - (-1);
   rate:=0;
  else
   target:=p_change->'to';
   if head is null then
    head:=p_change->'from';
    state.stack:=jsonb_build_array(head);
   end if;
   if head is distinct from p_change->'from' then raise exception 'Invalid baseline'; end if;
   select * into strict a from public.studio_nn_jobs where owner_id=u and id=(head->>'id')::uuid
    and status='succeeded' and synthetic=sim for share;
   perform public.studio_nn_lock(a.version);
   if head is distinct from jsonb_build_object('id',a.id,'revision',a.revision,'version',a.version,'sha256',a.model_sha256)
     then raise exception 'Invalid source'; end if;
   state.stack:=state.stack || jsonb_build_array(target);
   rate:=10;
  end if;
  -- Pausing must work even if the current revision was retired.
  if kind<>'stage' or rate<>0 then
   select * into strict b from public.studio_nn_jobs where owner_id=u and id=(target->>'id')::uuid
    and status='succeeded' and synthetic=sim and metrics->>'architecture'='temporal-conv-16/v1' for share;
   perform public.studio_nn_lock(b.version);
   select octet_length(artifact) into strict artifact_bytes from public.studio_nn_models where job_id=b.id;
   if target is distinct from jsonb_build_object('id',b.id,'revision',b.revision,'version',b.version,'sha256',b.model_sha256)
    then raise exception 'Invalid destination'; end if;
  end if;
  if kind='promote' then
   -- Timings and scores are client reports. They never authorize a production release.
   if (b.revision>a.revision and b.model_sha256<>a.model_sha256
    and b.metrics->'labels' @> minimum_labels and b.metrics->'labels' @> (a.metrics->'labels')
    and jsonb_array_length(b.metrics->'labels')>jsonb_array_length(a.metrics->'labels')
    and n>=30 and (proof->>'total')::int=n and (proof->>'before')::int>=0
    and (proof->>'after')::int between (proof->>'before')::int+1 and n
    and proof->'lost'='0'::jsonb and (proof->>'minRecall')::numeric between 0.8 and 1
    and (perf->>'count')::int=n and (perf->>'modelBytes')::int=artifact_bytes
    and (perf->>'bankBytes')::int=n*16560 and (perf->>'wasmBytes')::int>0
    and (perf->>'ioBytes')::int=16560+4*jsonb_array_length(b.metrics->'labels')
    and (perf->>'wasmBytes')::bigint+n*16560+artifact_bytes+(perf->>'ioBytes')::int<=67108864
    and (perf->>'p50Ms')::numeric between 0 and (perf->>'p95Ms')::numeric
    and (perf->>'p95Ms')::numeric<=33 and (perf->>'startupMs')::numeric between 0 and 180000
    and not exists (
     select 1 from jsonb_array_elements_text(b.metrics->'labels') l
     left join (
      select upper(btrim(s->>'gloss')) label,count(distinct upper(btrim(s->>'participant'))) people
      from public.studio_versions d, lateral jsonb_array_elements(d.payload->'samples') s
      where d.owner_id=u and d.version=v and s->>'split'='test' group by 1
     ) g on g.label=l.value where coalesce(g.people,0)<3
    )) is not true then raise exception 'Insufficient evidence'; end if;
   evidence:=jsonb_build_object('policy','lsb-qa/v1','before',(proof->>'before')::int,'after',(proof->>'after')::int,
    'total',n,'minRecall',(proof->>'minRecall')::numeric,'lost',0,'performance',jsonb_build_object(
    'count',n,'modelBytes',artifact_bytes,'bankBytes',n*16560,'wasmBytes',(perf->>'wasmBytes')::int,
    'ioBytes',(perf->>'ioBytes')::int,'p50Ms',(perf->>'p50Ms')::numeric,'p95Ms',(perf->>'p95Ms')::numeric,
    'startupMs',(perf->>'startupMs')::numeric));
  end if;
  if kind<>'stage' and (p_change->>'lineage' ~ '^[0-9a-f]{64}$') is not true then raise exception 'Invalid lineage'; end if;
  state.share:=rate;
  state.events:=state.events||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'at',clock_timestamp(),'kind',kind,'from',head,'to',target,'share',rate,'evidence',evidence,
    'lineage',case when kind<>'stage' then p_change->>'lineage' end)));
  insert into public.studio_training_registry(owner_id,version,bank_sha,stack,events,share)
   values(u,v,h,state.stack,state.events,state.share)
   on conflict(owner_id,version) do update set stack=excluded.stack,events=excluded.events,share=excluded.share;
 end if;
 return jsonb_build_object('stack',state.stack,'events',state.events,'share',state.share);
end;$$;
revoke execute on function public.studio_registry_qa(uuid,jsonb,int,jsonb) from public,anon,authenticated;
grant execute on function public.studio_registry_qa(uuid,jsonb,int,jsonb) to authenticated;
