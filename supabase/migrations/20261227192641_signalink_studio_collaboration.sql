-- One opaque routing code per reviewer. Knowing it never grants access to a take.
create table public.studio_review_codes (
  reviewer uuid primary key references public.studio_members(user_id) on delete cascade,
  code uuid not null unique default gen_random_uuid()
);
create table public.studio_review_tasks (
  id uuid primary key default gen_random_uuid(),
  take_id uuid not null references public.studio_takes on delete cascade,
  owner_id uuid not null references public.studio_members(user_id) on delete cascade,
  reviewer uuid not null,
  run uuid not null,
  revision int not null,
  synthetic boolean not null,
  shared_consent boolean not null check(shared_consent),
  training boolean not null,
  status text not null default 'pending' check(status in ('pending','approved','repeat','rejected','revoked')),
  created_at timestamptz not null default now(),
  opened_at timestamptz, decided_at timestamptz, revoked_at timestamptz,
  gloss text, reason text, note text check(length(note)<=240),
  check (owner_id<>reviewer)
);
create unique index studio_review_pending on public.studio_review_tasks(run) where status='pending';
create index studio_review_received on public.studio_review_tasks(reviewer,created_at desc);
create index studio_review_sent on public.studio_review_tasks(owner_id,created_at desc);
create index studio_review_take on public.studio_review_tasks(take_id);
alter table public.studio_review_codes enable row level security;
alter table public.studio_review_tasks enable row level security;
revoke all on public.studio_review_tasks,public.studio_review_codes from public,anon,authenticated;

-- Also covers the legacy studio_decide path and any old browser tab.
create function public.studio_independent_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare owner_key uuid;
begin
 if new.decision is null then return new; end if;
 select owner_id into strict owner_key from public.studio_takes where id=new.take_id;
 if new.decision='approved' and (new.reviewed_by is null or owner_key=new.reviewed_by
    or not exists(select 1 from public.studio_review_tasks r where r.run=new.run
     and r.take_id=new.take_id and r.reviewer=new.reviewed_by and r.owner_id=owner_key
     and r.status='approved' and r.revoked_at is null and r.training=new.authorized))
 then raise exception 'Independent review required'; end if;
 if new.reviewed_by=owner_key and exists(select 1 from public.studio_review_tasks
     where run=new.run and status='pending') then raise exception 'Already assigned'; end if;
 return new;
end;$$;
revoke all on function public.studio_independent_review() from public,anon,authenticated;
create trigger independent_review before update of decision on public.studio_assessments
for each row execute function public.studio_independent_review();

-- Scope the additional Storage permission to the exact authenticated GET.
-- No list, upload, delete, transformation or signed URL for assigned reviewers.
create function public.studio_can_review_object(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.studio_review_tasks r
   join public.studio_takes t on t.id=r.take_id and t.owner_id=r.owner_id and t.revision=r.revision
   join public.studio_assessments a on a.take_id=t.id and a.run=r.run and a.revision=t.revision
   join public.studio_members m on m.user_id=r.reviewer and m.can_review and m.synthetic_qa=r.synthetic
   join public.studio_members o on o.user_id=r.owner_id and o.synthetic_qa=r.synthetic
   join public.staff_access sm on sm.user_id=m.user_id and sm.is_active
   join public.staff_access so on so.user_id=o.user_id and so.is_active
   where r.reviewer=auth.uid() and r.status='pending' and r.shared_consent and r.revoked_at is null
    and t.status='pending' and t.consent_confirmed and a.passed and a.synthetic=r.synthetic and a.decision is null
    and p_name=t.owner_id::text||'/'||t.id::text||case when t.mime='video/mp4' then '.mp4' else '.webm' end
 );
$$;
revoke all on function public.studio_can_review_object(text) from public,anon,authenticated;
grant execute on function public.studio_can_review_object(text) to authenticated;
create policy studio_review_download on storage.objects for select to authenticated
using (bucket_id='signalink-studio-qa' and storage.allow_only_operation('object.get_authenticated')
 and public.studio_can_review_object(name));

-- Mutations always lock the take first, then the task. The run binds a review
-- to one analysis and one label revision. No email or participant list is exposed.
create function public.studio_collab(p_action text,p_input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); can_decide boolean; sim boolean; recipient uuid; target uuid;
 t public.studio_takes%rowtype; r public.studio_review_tasks%rowtype;
 a public.studio_assessments%rowtype;
 route uuid; ready jsonb; sent jsonb; inbox jsonb; object_name text;
 verdict text:=p_input->>'decision'; label text:=upper(btrim(p_input->>'gloss'));
 why text:=p_input->>'reason'; observation text:=nullif(btrim(p_input->>'note'),'');
begin
 if u is null or jsonb_typeof(p_input) is distinct from 'object' or pg_column_size(p_input)>4096
    then raise exception 'Invalid request'; end if;
 select m.can_review,m.synthetic_qa into strict can_decide,sim
 from public.studio_members m join public.staff_access s using(user_id)
 where m.user_id=u and s.is_active for share of m,s;
 if p_action='code' and can_decide then
  insert into public.studio_review_codes(reviewer) values(u) on conflict do nothing;
  select code into strict route from public.studio_review_codes where reviewer=u;
  return jsonb_build_object('code',route);
 end if;
 if p_action='list' then
  if can_decide then select code into route from public.studio_review_codes where reviewer=u; end if;
  select jsonb_agg(jsonb_build_object('take_id',t0.id,'run',a0.run,'revision',t0.revision,
    'participant',t0.participant,'consent_ref',t0.consent_ref,'intent',t0.intent,'region',t0.region)
    order by t0.created_at desc,t0.id)
   into ready from public.studio_takes t0 join public.studio_assessments a0 on a0.take_id=t0.id
   where t0.owner_id=u and t0.status='pending' and t0.consent_confirmed and a0.passed and a0.synthetic=sim
    and a0.revision=t0.revision and a0.decision is null and not exists (
     select 1 from public.studio_review_tasks x where x.run=a0.run and x.status='pending');
  with mine as (
   select x.owner_id,x.reviewer,x.created_at,x.id,x.take_id,t0.participant,t0.consent_ref,
    jsonb_build_object('id',x.id,'intent',t0.intent,'region',t0.region,'created_at',x.created_at,
     'status',case when x.status='revoked' then x.status
      when t0.revision<>x.revision or a0.run is distinct from x.run then 'stale' else x.status end,
     'training',x.training and x.status<>'revoked','gloss',x.gloss,'reason',x.reason,'note',x.note) item
   from public.studio_review_tasks x join public.studio_takes t0 on t0.id=x.take_id and t0.owner_id=x.owner_id
    left join public.studio_assessments a0 on a0.take_id=x.take_id
   where x.owner_id=u or (can_decide and x.reviewer=u and x.synthetic=sim and x.status<>'revoked'
    and x.revision=t0.revision and x.run=a0.run and t0.consent_confirmed
    and exists(select 1 from public.studio_members m join public.staff_access s using(user_id)
     where m.user_id=x.owner_id and s.is_active and m.synthetic_qa=sim))
  )
  select jsonb_agg(item||jsonb_build_object('take_id',take_id,'participant',participant,'consent_ref',consent_ref)
     order by created_at desc,id) filter(where owner_id=u),
    jsonb_agg(item order by created_at desc,id) filter(where reviewer=u) into sent,inbox from mine;
  return jsonb_build_object('reviewer',can_decide,'synthetic',sim,'code',route,'ready',coalesce(ready,'[]'),
   'sent',coalesce(sent,'[]'),'inbox',coalesce(inbox,'[]'));
 end if;
 if p_action='assign' then
  if p_input->'consent' is distinct from 'true'::jsonb or jsonb_typeof(p_input->'training') is distinct from 'boolean'
   then raise exception 'Explicit consent required'; end if;
  select c.reviewer into recipient from public.studio_review_codes c
   join public.studio_members m on c.reviewer=m.user_id join public.staff_access s using(user_id)
   where c.code=(p_input->>'code')::uuid and c.reviewer<>u and m.can_review and s.is_active and m.synthetic_qa=sim
   for share of m,s;
  if recipient is null then raise exception 'Reviewer unavailable'; end if;
  target:=(p_input->>'take_id')::uuid;
 elsif p_action in ('revoke','clip','decide') then
  select take_id into target from public.studio_review_tasks where id=(p_input->>'id')::uuid
   and ((p_action='revoke' and owner_id=u) or (p_action<>'revoke' and reviewer=u and can_decide and synthetic=sim));
 else raise exception 'Invalid action'; end if;
 select * into strict t from public.studio_takes where id=target and status='pending'
   and (p_action<>'assign' or owner_id=u) for update;
 if p_action<>'assign' then
  select * into strict r from public.studio_review_tasks where id=(p_input->>'id')::uuid and take_id=t.id for update;
  if p_action='revoke' then
   if r.owner_id<>u or r.status='revoked' then raise exception 'Task closed'; end if;
   update public.studio_review_tasks set status='revoked',revoked_at=clock_timestamp() where id=r.id;
   if r.status='approved' then
    update public.studio_assessments set authorized=false where take_id=t.id and run=r.run and authorized;
    if found then
     update public.studio_versions set payload=null,withdrawn_at=now(),sources='{}'
      where owner_id=u and t.id=any(sources) and withdrawn_at is null;
    end if;
   end if;
   return jsonb_build_object('id',r.id);
  end if;
  if r.reviewer<>u or not can_decide or r.status<>'pending' or r.revision<>t.revision or r.synthetic<>sim
   then raise exception 'Task closed'; end if;
  perform 1 from public.studio_members m join public.staff_access s using(user_id)
   where m.user_id=t.owner_id and s.is_active and m.synthetic_qa=sim for share of m,s;
  if not found then raise exception 'Owner unavailable'; end if;
 end if;
 select * into strict a from public.studio_assessments where take_id=t.id and revision=t.revision
  and synthetic=sim and passed and decision is null for update;
 object_name:=t.owner_id::text||'/'||t.id::text||case when t.mime='video/mp4' then '.mp4' else '.webm' end;
 if not t.consent_confirmed or not exists(select from storage.objects where bucket_id='signalink-studio-qa' and name=object_name)
   then raise exception 'Take unavailable'; end if;
 if p_action='assign' then
  if a.run is distinct from (p_input->>'run')::uuid then raise exception 'Stale take'; end if;
  insert into public.studio_review_tasks(take_id,owner_id,reviewer,run,revision,synthetic,shared_consent,training)
   values(t.id,u,recipient,a.run,t.revision,sim,true,(p_input->>'training')::boolean) returning id into target;
  return jsonb_build_object('id',target);
 end if;
 if a.run<>r.run then raise exception 'Stale take'; end if;
 if p_action='clip' then
  update public.studio_review_tasks set opened_at=coalesce(opened_at,clock_timestamp()) where id=r.id;
  return jsonb_build_object('path',object_name,'sha256',t.sha256,'mime',t.mime,'bytes',t.bytes);
 end if;
 if r.opened_at is null or p_input->'confirmed' is distinct from 'true'::jsonb
  or verdict is null or verdict not in ('approved','repeat','rejected')
  or (verdict='approved' and (jsonb_typeof(p_input->'gloss') is distinct from 'string'
       or coalesce(length(label),0) not between 1 and 64 or label!~'[^[:space:]]'))
  or (verdict<>'approved' and coalesce(why,'') not in ('hands','framing','meaning','variant','consent','other'))
  or coalesce(length(observation),0)>240 then raise exception 'Invalid decision'; end if;
 update public.studio_review_tasks set status=verdict,decided_at=clock_timestamp(),
  gloss=case when verdict='approved' then label end,reason=case when verdict<>'approved' then why end,note=observation
  where id=r.id;
 update public.studio_assessments set reviewed_at=now(),reviewed_by=u,decision=verdict,
  authorized=(verdict='approved' and r.training),gloss=case when verdict='approved' then label end,
  reason=case when verdict<>'approved' then why end where take_id=t.id and run=a.run and decision is null;
 if not found then raise exception 'Task changed'; end if;
 return jsonb_build_object('id',r.id);
end;$$;
revoke all on function public.studio_collab(text,jsonb) from public,anon,authenticated;
grant execute on function public.studio_collab(text,jsonb) to authenticated;
