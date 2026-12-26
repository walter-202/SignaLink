-- QA training queue. Owners can train only their own valid snapshots.
-- The reviewer runs the worker with their own authenticated session.
-- Scores are worker reports, never authorization to promote an artifact.
create table public.studio_nn_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  version int not null,
  revision int not null check (revision > 0),
  synthetic boolean not null,
  epochs int not null check (epochs between 1 and 30),
  status text not null default 'queued' check (status in
    ('queued','running','succeeded','failed','cancelled','withdrawn')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  metrics jsonb,
  model_sha256 text,
  error text,
  unique (owner_id,revision),
  foreign key (owner_id,version) references public.studio_versions(owner_id,version) on delete cascade
);
create unique index studio_nn_one_active on public.studio_nn_jobs(owner_id)
  where status in ('queued','running');
create index studio_nn_dataset on public.studio_nn_jobs(owner_id,version);

-- Keep model bytes out of the dashboard's realtime/listing payload.
create table public.studio_nn_models (
  job_id uuid primary key references public.studio_nn_jobs(id) on delete cascade,
  artifact bytea not null check (octet_length(artifact) between 1 and 4194304)
);
alter table public.studio_nn_jobs enable row level security;
alter table public.studio_nn_models enable row level security;
revoke all on public.studio_nn_jobs,public.studio_nn_models from public,anon,authenticated;
grant select on public.studio_nn_jobs to authenticated;
create policy nn_jobs_own on public.studio_nn_jobs for select to authenticated using (
  owner_id=(select auth.uid()) and exists (
    select 1 from public.studio_members m join public.staff_access s using(user_id)
    where m.user_id=studio_nn_jobs.owner_id and m.can_review and s.is_active
      and m.synthetic_qa=studio_nn_jobs.synthetic
  )
);

-- Only invoked from the definer RPCs below. Serialize per member, then lock
-- the source row before modifying jobs to coordinate with studio_invalidate.
create function public.studio_nn_lock(p_version int) returns boolean
language plpgsql security invoker set search_path='' as $$
declare u uuid:=auth.uid(); simulation boolean;
begin
  select m.synthetic_qa into strict simulation
  from public.studio_members m join public.staff_access s using(user_id)
  where m.user_id=u and m.can_review and s.is_active
  for update of m;
  perform 1 from public.studio_versions v
  where v.owner_id=u and v.version=p_version and v.withdrawn_at is null
    and v.synthetic=simulation and v.items between 1 and 10000
    and v.payload->>'schema'='signalink-lsb-138/v2'
    and v.payload->'synthetic'=to_jsonb(simulation)
    and v.payload->'trainingAllowed'=to_jsonb(not simulation)
    and v.payload->'version'=to_jsonb(v.version)
    and jsonb_array_length(v.payload->'samples')=v.items
  for share;
  if not found then raise exception 'Dataset unavailable'; end if;
  return simulation;
end;$$;
revoke execute on function public.studio_nn_lock(int) from public,anon,authenticated;

create function public.studio_nn_enqueue(p_version int,p_epochs int) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); simulation boolean; job uuid;
begin
  simulation:=public.studio_nn_lock(p_version);
  insert into public.studio_nn_jobs(owner_id,version,revision,synthetic,epochs)
  select u,p_version,coalesce(max(revision),0)+1,simulation,p_epochs
  from public.studio_nn_jobs where owner_id=u
  returning id into job;
  return job;
end;$$;

create function public.studio_nn_claim(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); j public.studio_nn_jobs%rowtype;
begin
  perform public.studio_nn_lock((select version from public.studio_nn_jobs where id=p_id and owner_id=u));
  update public.studio_nn_jobs set status='running',started_at=clock_timestamp()
  where id=p_id and owner_id=u and status='queued' returning * into strict j;
  return to_jsonb(j);
end;$$;

create function public.studio_nn_cancel(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
  perform public.studio_nn_lock((select version from public.studio_nn_jobs where id=p_id and owner_id=u));
  update public.studio_nn_jobs set status='cancelled',finished_at=clock_timestamp()
  where id=p_id and owner_id=u and status in ('queued','running');
  if not found then raise exception 'Job not active'; end if;
end;$$;

create function public.studio_nn_finish(
  p_id uuid,p_metrics jsonb,p_onnx_base64 text,p_error text
) returns void language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  dataset int;
  model bytea;
  k text;
begin
  select version into strict dataset from public.studio_nn_jobs where id=p_id and owner_id=u;
  perform public.studio_nn_lock(dataset);
  perform 1 from public.studio_nn_jobs where id=p_id and owner_id=u and status='running' for update;
  if not found then raise exception 'Job not running'; end if;

  if p_error is not null then
    if nullif(btrim(p_error),'') is null or p_metrics is not null or p_onnx_base64 is not null
    then raise exception 'Invalid failure'; end if;
    update public.studio_nn_jobs set status='failed',error=left(p_error,300),finished_at=clock_timestamp()
    where id=p_id;
    return;
  end if;

  if jsonb_typeof(p_metrics) is distinct from 'object' or octet_length(p_metrics::text)>131072
    or jsonb_typeof(p_metrics->'labels') is distinct from 'array'
  then raise exception 'Invalid report'; end if;
  foreach k in array array['accuracy','macro_f1','loss','parity_max_abs','train','validation','test'] loop
    if jsonb_typeof(p_metrics->k) is distinct from 'number' or (p_metrics->>k)::numeric<0
    then raise exception 'Invalid metric'; end if;
  end loop;
  foreach k in array array['train','validation','test'] loop
    if (p_metrics->>k)::numeric not between 1 and 10000
      or (p_metrics->>k)::numeric<>trunc((p_metrics->>k)::numeric)
    then raise exception 'Invalid split size'; end if;
  end loop;
  if (p_metrics->>'accuracy')::numeric>1 or (p_metrics->>'macro_f1')::numeric>1
    or (p_metrics->>'loss')::numeric>1000000 or (p_metrics->>'parity_max_abs')::numeric>0.001
    or jsonb_array_length(p_metrics->'labels') not between 2 and 512
    or exists(select from jsonb_array_elements(p_metrics->'labels') l
       where jsonb_typeof(l)<>'string' or length(btrim(l#>>'{}')) not between 1 and 64)
    or (select count(distinct upper(btrim(l))) from jsonb_array_elements_text(p_metrics->'labels') l)
       <>jsonb_array_length(p_metrics->'labels')
  then raise exception 'Invalid model report'; end if;
  if not exists (
    select 1 from public.studio_versions v cross join lateral jsonb_array_elements(v.payload->'samples') s
    where v.owner_id=u and v.version=dataset
    group by v.items
    having count(*) filter(where s->>'split'='train')=(p_metrics->>'train')::numeric
       and count(*) filter(where s->>'split'='validation')=(p_metrics->>'validation')::numeric
       and count(*) filter(where s->>'split'='test')=(p_metrics->>'test')::numeric
       and count(*) filter(where s->>'split' in ('train','validation','test'))=v.items
       and array_agg(distinct upper(btrim(s->>'gloss')) order by upper(btrim(s->>'gloss')))
           =(select array_agg(upper(btrim(l)) order by upper(btrim(l)))
             from jsonb_array_elements_text(p_metrics->'labels') l)
  ) then raise exception 'Inconsistent dataset report'; end if;

  if p_onnx_base64 is null or octet_length(p_onnx_base64) not between 4 and 5592408
  then raise exception 'Invalid artifact size'; end if;
  model:=decode(p_onnx_base64,'base64');
  insert into public.studio_nn_models(job_id,artifact) values(p_id,model);
  update public.studio_nn_jobs
    set status='succeeded',metrics=p_metrics,model_sha256=encode(sha256(model),'hex'),finished_at=clock_timestamp()
  where id=p_id;
end;$$;

create function public.studio_nn_download(p_id uuid) returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result text;
begin
  perform public.studio_nn_lock((select version from public.studio_nn_jobs where id=p_id and owner_id=u));
  select replace(encode(m.artifact,'base64'),E'\n','') into strict result
  from public.studio_nn_jobs j join public.studio_nn_models m on m.job_id=j.id
  where j.id=p_id and j.owner_id=u and j.status='succeeded';
  return result;
end;$$;

create function public.studio_nn_withdraw() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  with retired as (
    update public.studio_nn_jobs set status='withdrawn',metrics=null,model_sha256=null,error=null,
      finished_at=coalesce(finished_at,clock_timestamp())
    where owner_id=old.owner_id and version=old.version returning id
  )
  delete from public.studio_nn_models where job_id in (select id from retired);
  return new;
end;$$;
create trigger studio_nn_on_withdraw after update on public.studio_versions
for each row when (new.withdrawn_at is not null or new.payload is null)
execute function public.studio_nn_withdraw();
revoke execute on function public.studio_nn_withdraw() from public,anon,authenticated;
revoke execute on function public.studio_nn_enqueue(int,int),public.studio_nn_claim(uuid),
  public.studio_nn_cancel(uuid),public.studio_nn_finish(uuid,jsonb,text,text),public.studio_nn_download(uuid)
from public,anon,authenticated;
grant execute on function public.studio_nn_enqueue(int,int),public.studio_nn_claim(uuid),
  public.studio_nn_cancel(uuid),public.studio_nn_finish(uuid,jsonb,text,text),public.studio_nn_download(uuid)
to authenticated;
