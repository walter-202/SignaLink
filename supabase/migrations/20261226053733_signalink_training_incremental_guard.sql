create or replace function public.studio_nn_enqueue_incremental(p_version int,p_epochs int,p_parent_id uuid)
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
    -- studio_invalidate may already hold an older version while waiting for
    -- p_version. Never wait backwards for that lock. Retry the whole request.
    begin
      perform 1 from public.studio_versions v
        where v.owner_id=u and v.version=base_version for share nowait;
    exception when lock_not_available then
      raise exception 'Dataset busy, retry';
    end;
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

-- Reject malformed worker reports. The database knows the held-out support
-- per class. Reconstruct accuracy and the regression flag, not the unavailable
-- per-example predictions or false-positive counts used to compute macro F1.
create function public.studio_nn_comparison_ok(old_labels jsonb, report jsonb, samples jsonb)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare
  c jsonb:=report->'comparison';
  item jsonb; counts jsonb; label text; k text; side text; known boolean;
  n int; hits int; prior int;
  total int:=0; shared int:=0; prev_hits int:=0; common_hits int:=0; all_hits int:=0;
  losses jsonb:='[]'::jsonb;
  decline boolean:=false;
  tolerance numeric:=0.000000000001;
begin
  if jsonb_typeof(c->'classes') is distinct from 'array'
    or jsonb_typeof(c->'new_classes') is distinct from 'array'
    or jsonb_typeof(c->'regressions') is distinct from 'array'
    or jsonb_typeof(c->'regressed') is distinct from 'boolean'
    or jsonb_typeof(c->'samples') is distinct from 'number'
  then return false; end if;
  if jsonb_array_length(c->'classes')<>jsonb_array_length(old_labels)
    or jsonb_array_length(c->'classes')+jsonb_array_length(c->'new_classes')
      <>jsonb_array_length(report->'labels')
  then return false; end if;

  foreach k in array array['accuracy','macro_f1'] loop
    foreach side in array array['before','after'] loop
      if jsonb_typeof(c->side->k) is distinct from 'number' then return false; end if;
      if (c->side->>k)::numeric not between 0 and 1 then return false; end if;
    end loop;
    decline:=decline or (c->'after'->>k)::numeric+tolerance < (c->'before'->>k)::numeric;
  end loop;

  select jsonb_object_agg(gloss,support) into counts from (
    select upper(btrim(s->>'gloss')) as gloss,count(*) as support
    from jsonb_array_elements(samples) s where s->>'split'='test' group by 1
  ) by_gloss;
  for item,known in
    select value,true from jsonb_array_elements(c->'classes')
    union all select value,false from jsonb_array_elements(c->'new_classes')
  loop
    label:=item->>'label';
    if jsonb_typeof(item->'label') is distinct from 'string'
      or not ((report->'labels') ? label) or (old_labels ? label)<>known
      or counts->label is null or item->'n' is distinct from counts->label
    then return false; end if;
    n:=(counts->>label)::int;
    counts:=counts-label; -- Each test label must occur exactly once.
    k:=case when known then 'after' else 'correct' end;
    if jsonb_typeof(item->k) is distinct from 'number' or item->>k !~ '^[0-9]{1,5}$'
    then return false; end if;
    hits:=(item->>k)::int;
    if hits>n then return false; end if;
    total:=total+n;
    all_hits:=all_hits+hits;
    if known then
      if jsonb_typeof(item->'before') is distinct from 'number'
        or item->>'before' !~ '^[0-9]{1,5}$' then return false; end if;
      prior:=(item->>'before')::int;
      if prior>n then return false; end if;
      if hits<prior then losses:=losses||jsonb_build_array(label); end if;
      shared:=shared+n;
      prev_hits:=prev_hits+prior;
      common_hits:=common_hits+hits;
    end if;
  end loop;
  if shared=0 or total=0 then return false; end if;
  return counts='{}'::jsonb
    and c->'samples'=to_jsonb(shared) and report->'test'=to_jsonb(total)
    and abs((c->'before'->>'accuracy')::numeric-prev_hits::numeric/shared)<=tolerance
    and abs((c->'after'->>'accuracy')::numeric-common_hits::numeric/shared)<=tolerance
    and abs((report->>'accuracy')::numeric-all_hits::numeric/total)<=tolerance
    and c->'regressions' @> losses
    and jsonb_array_length(c->'regressions')=jsonb_array_length(losses)
    and c->'regressed'=to_jsonb(decline or jsonb_array_length(losses)>0);
end;$$;
revoke execute on function public.studio_nn_comparison_ok(jsonb,jsonb,jsonb) from public,anon,authenticated;

create or replace function public.studio_nn_verify_parent() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if jsonb_typeof(new.metrics->'comparison') is distinct from 'object'
    or new.metrics->'comparison'='{}'::jsonb
    or not exists (
      select from public.studio_nn_jobs j
      join public.studio_versions v on v.owner_id=new.owner_id and v.version=new.version
      where j.id=new.parent_id and j.status='succeeded'
        and j.owner_id=new.owner_id and j.synthetic=new.synthetic and j.version<new.version
        and j.metrics->>'architecture'='temporal-conv-16/v1'
        and new.metrics->>'architecture'=j.metrics->>'architecture'
        and new.metrics->'parent_revision'=to_jsonb(j.revision)
        and new.metrics->>'parent_sha256'=j.model_sha256
        and public.studio_nn_comparison_ok(j.metrics->'labels',new.metrics,v.payload->'samples')
    )
  then raise exception 'Invalid incremental report'; end if;
  return new;
end;$$;
revoke execute on function public.studio_nn_verify_parent() from public,anon,authenticated;
