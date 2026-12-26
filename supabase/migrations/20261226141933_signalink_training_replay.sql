-- A null budget keeps the existing full-data training contract.
alter table public.studio_nn_jobs add column replay_limit int
  check (replay_limit is null or (parent_id is not null and replay_limit between 1 and 64));

create function public.studio_nn_enqueue_replay(
  p_version int,p_epochs int,p_parent_id uuid,p_limit int
) returns uuid language plpgsql security definer set search_path='' as $$
declare job uuid;
begin
  if p_limit is null or p_limit not between 1 and 64 then raise exception 'Invalid replay limit'; end if;
  -- Inherit account, lineage, consent, unique active job and split checks.
  job:=public.studio_nn_enqueue_incremental(p_version,p_epochs,p_parent_id);
  update public.studio_nn_jobs set replay_limit=p_limit
    where id=job and owner_id=auth.uid() and status='queued';
  if not found then raise exception 'Replay job unavailable'; end if;
  return job;
end;$$;
revoke execute on function public.studio_nn_enqueue_replay(int,int,uuid,int) from public,anon,authenticated;
grant execute on function public.studio_nn_enqueue_replay(int,int,uuid,int) to authenticated;

-- Return only the selected sequences. Validate the same live conditions as
-- studio_sample_page, with the requested order independent of snapshot order.
create function public.studio_nn_selected_page(p_id uuid,p_hashes text[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  v public.studio_versions%rowtype;
  batch jsonb;
begin
  if p_hashes is null or cardinality(p_hashes) not between 1 and 32
    or array_ndims(p_hashes)<>1
    or exists(select from unnest(p_hashes) h where h is null or h !~ '^[0-9a-f]{64}$')
    or (select count(distinct h) from unnest(p_hashes) h)<>cardinality(p_hashes)
  then raise exception 'Invalid replay page'; end if;

  select x.* into v from public.studio_nn_jobs j
  join public.studio_versions x on x.owner_id=j.owner_id and x.version=j.version
  join public.studio_members m on m.user_id=x.owner_id
  join public.staff_access s on s.user_id=m.user_id
  where j.id=p_id and j.owner_id=u and j.status='running' and j.replay_limit is not null
    and s.is_active and m.can_review and m.synthetic_qa=x.synthetic and x.synthetic=j.synthetic
    and x.withdrawn_at is null and x.payload->>'schema'='signalink-lsb-138/v2'
    and x.payload->'synthetic'=to_jsonb(x.synthetic)
    and x.payload->'trainingAllowed'=to_jsonb(not x.synthetic);
  if not found then raise exception 'Replay job unavailable'; end if;

  -- Lookup by the existing unique (owner_id, sha256) index. A take must also
  -- be a source of this exact snapshot and match the frozen hash and revision.
  with selected as materialized (
    select t.id,t.sha256,t.revision,h.ord,
      v.payload->'samples'->(array_position(v.sources,t.id)-1) as sample
    from unnest(p_hashes) with ordinality h(digest,ord)
    join public.studio_takes t on t.owner_id=u and t.sha256=h.digest
    where t.consent_confirmed and t.status='pending'
  )
  select jsonb_agg(t.sample||jsonb_build_object('features',a.features,'timeMs',a.time_ms) order by t.ord)
    into batch
  from selected t join public.studio_assessments a on a.take_id=t.id and a.revision=t.revision
  where a.decision='approved' and a.authorized and a.passed and a.synthetic=v.synthetic
    and t.sha256=t.sample->>'sha256' and a.revision=(t.sample->>'revision')::int;
  if jsonb_array_length(batch) is distinct from cardinality(p_hashes)
  then raise exception 'Unavailable sample'; end if;
  return batch;
end;$$;
revoke execute on function public.studio_nn_selected_page(uuid,text[]) from public,anon,authenticated;
grant execute on function public.studio_nn_selected_page(uuid,text[]) to authenticated;

-- studio_nn_finish verifies train against the complete destination snapshot.
-- The trigger independently verifies historical support and the effective
-- training count. The selection digest is a worker attestation, not proof
-- that those examples entered the optimizer.
create function public.studio_nn_verify_replay() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  r jsonb:=new.metrics->'replay';
  available int;
  retained int;
  added int;
begin
  if new.replay_limit is null then
    if r is not null then raise exception 'Unexpected replay report'; end if;
    return new;
  end if;
  select sum(n),sum(least(n,new.replay_limit)) into available,retained from (
    select count(*) n
    from public.studio_nn_jobs p
    join public.studio_versions v on v.owner_id=p.owner_id and v.version=p.version
    cross join lateral jsonb_array_elements(v.payload->'samples') s
    where p.id=new.parent_id and p.owner_id=new.owner_id and p.status='succeeded'
      and v.withdrawn_at is null and s->>'split'='train'
    group by upper(btrim(s->>'gloss'))
  ) per_gloss;
  added:=(new.metrics->>'train')::numeric::int-available;
  if available is null or added<1 or jsonb_typeof(r) is distinct from 'object'
    or jsonb_typeof(r->'selection_sha256') is distinct from 'string'
    or r->>'selection_sha256' !~ '^[0-9a-f]{64}$'
    or not (r @> jsonb_build_object('limit',new.replay_limit,'available',available,
       'retained',retained,'added',added,'used',retained+added))
  then raise exception 'Invalid replay report'; end if;
  return new;
end;$$;
revoke execute on function public.studio_nn_verify_replay() from public,anon,authenticated;
create trigger studio_nn_check_replay before update of status on public.studio_nn_jobs
for each row when (new.status='succeeded') execute function public.studio_nn_verify_replay();
