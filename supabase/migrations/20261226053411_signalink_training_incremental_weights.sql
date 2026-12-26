-- The original queue still owns authorization, revision numbers, cancellation,
-- parity limits, report validation and artifact persistence for all jobs.
alter table public.studio_nn_jobs
  add column parent_id uuid references public.studio_nn_jobs(id) on delete cascade;
create index studio_nn_children on public.studio_nn_jobs(parent_id) where parent_id is not null;

-- Rehearsal uses the complete original cohort. A new validation/test row alone
-- is not an incremental training example. Compare identities, not array order.
create function public.studio_nn_extends(previous_samples jsonb, next_samples jsonb)
returns boolean language sql immutable security invoker set search_path='' as $$
  with samples as (
    select false as added, a.* from jsonb_to_recordset(previous_samples)
      a(sha256 text, participant text, split text, gloss text, revision jsonb)
    union all
    select true, b.* from jsonb_to_recordset(next_samples)
      b(sha256 text, participant text, split text, gloss text, revision jsonb)
  )
  select not exists (
    select from samples where sha256 is null or sha256 !~ '^[0-9a-f]{64}$'
      or nullif(btrim(participant),'') is null or nullif(btrim(gloss),'') is null
      or split is null or split not in ('train','test','validation')
      or jsonb_typeof(revision) is distinct from 'number' or revision::text !~ '^[0-9]+$'
  ) and not exists (
    select from samples group by added,sha256 having count(*)>1
  ) and not exists (
    select from samples group by participant having count(distinct split)>1
  ) and not exists (
    select sha256,participant,split,gloss,revision from samples where not added
    except
    select sha256,participant,split,gloss,revision from samples where added
  ) and exists (
    select sha256 from samples where added and split='train'
    except
    select sha256 from samples where not added
  );
$$;
revoke execute on function public.studio_nn_extends(jsonb,jsonb) from public,anon,authenticated;

create function public.studio_nn_enqueue_incremental(p_version int,p_epochs int,p_parent_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  simulation boolean;
  base_version int;
  job uuid;
begin
  simulation:=public.studio_nn_lock(p_version);
  -- Lock all earlier snapshots before rechecking the source. If an ancestor
  -- is withdrawn concurrently its trigger must see this job, or we must fail.
  for base_version in
    with recursive lineage as (
      select id,version,parent_id from public.studio_nn_jobs where owner_id=u and id=p_parent_id
      union all
      select j.id,j.version,j.parent_id from public.studio_nn_jobs j
        join lineage l on j.id=l.parent_id where j.owner_id=u
    )
    select version from lineage order by version
  loop
    perform public.studio_nn_lock(base_version);
  end loop;

  select j.version into base_version from public.studio_nn_jobs j
    join public.studio_nn_models m on m.job_id=j.id
    where j.id=p_parent_id and j.owner_id=u and j.synthetic=simulation
      and j.version<p_version and j.status='succeeded'
      and j.metrics->>'architecture'='temporal-conv-16/v1'
      and j.model_sha256=encode(sha256(m.artifact),'hex');
  if not found then raise exception 'Parent unavailable'; end if;
  if not exists (
    select from public.studio_versions a join public.studio_versions b using(owner_id)
    where a.owner_id=u and a.version=base_version and b.version=p_version
      and a.items<b.items
      and a.payload->'extractor' is not distinct from b.payload->'extractor'
      and a.payload->'sampling' is not distinct from b.payload->'sampling'
      and public.studio_nn_extends(a.payload->'samples',b.payload->'samples')
  ) then raise exception 'Incompatible incremental dataset'; end if;
  insert into public.studio_nn_jobs(owner_id,version,revision,synthetic,epochs,parent_id)
  select u,p_version,coalesce(max(revision),0)+1,simulation,p_epochs,p_parent_id
  from public.studio_nn_jobs where owner_id=u
  returning id into job;
  return job;
end;$$;
revoke execute on function public.studio_nn_enqueue_incremental(int,int,uuid) from public,anon,authenticated;
grant execute on function public.studio_nn_enqueue_incremental(int,int,uuid) to authenticated;

-- This runs inside studio_nn_finish. Rejection rolls back the new model bytes too.
create function public.studio_nn_verify_parent() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if jsonb_typeof(new.metrics->'comparison') is distinct from 'object'
    or new.metrics->'comparison'='{}'::jsonb
    or not exists (
      select from public.studio_nn_jobs j
      where j.id=new.parent_id and j.status='succeeded'
        and j.owner_id=new.owner_id and j.synthetic=new.synthetic and j.version<new.version
        and j.metrics->>'architecture'='temporal-conv-16/v1'
        and new.metrics->>'architecture'=j.metrics->>'architecture'
        and new.metrics->'parent_revision'=to_jsonb(j.revision)
        and new.metrics->>'parent_sha256'=j.model_sha256
    )
  then raise exception 'Invalid incremental report'; end if;
  return new;
end;$$;
revoke execute on function public.studio_nn_verify_parent() from public,anon,authenticated;
create trigger studio_nn_check_parent before update of status on public.studio_nn_jobs
for each row when (new.parent_id is not null and new.status='succeeded')
execute function public.studio_nn_verify_parent();

-- A direct retirement can affect a single source snapshot. Traverse model
-- dependencies too, leaving unrelated cold-start jobs on later versions alone.
create or replace function public.studio_nn_withdraw() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  with recursive affected(id) as (
    select id from public.studio_nn_jobs where owner_id=old.owner_id and version=old.version
    union
    select j.id from public.studio_nn_jobs j join affected a on j.parent_id=a.id
  ), retired as (
    update public.studio_nn_jobs set status='withdrawn',metrics=null,model_sha256=null,error=null,
      finished_at=coalesce(finished_at,clock_timestamp())
    where id in (select id from affected) returning id
  )
  delete from public.studio_nn_models where job_id in (select id from retired);
  return new;
end;$$;
revoke execute on function public.studio_nn_withdraw() from public,anon,authenticated;
