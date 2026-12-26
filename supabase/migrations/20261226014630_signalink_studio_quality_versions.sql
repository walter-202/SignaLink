alter table public.studio_members add column can_review boolean not null default false,
 add column synthetic_qa boolean not null default false;

create table public.studio_assessments (
 take_id uuid primary key references public.studio_takes on delete cascade,
 revision int not null, run uuid unique not null default gen_random_uuid(),
 frames int not null check(frames between 1 and 100),
 hands int not null check(hands between 0 and 100),
 framing int not null check(framing between 0 and 100),
 motion int not null check(motion between 0 and 100),
 passed boolean generated always as (frames>=5 and hands>=70 and framing>=70) stored,
 features jsonb not null, synthetic boolean not null,
 reviewed_by uuid, reviewed_at timestamptz, decision text check(decision in ('approved','repeat','rejected')),
 reason text, gloss text, authorized boolean not null default false
);
create table public.studio_versions (
 owner_id uuid not null references public.studio_members on delete cascade,
 version int not null, created_at timestamptz not null default now(),
 synthetic boolean not null, items int not null, sources uuid[] not null,
 payload jsonb, withdrawn_at timestamptz, primary key(owner_id,version)
);
alter table public.studio_assessments enable row level security;
alter table public.studio_versions enable row level security;
revoke all on public.studio_assessments,public.studio_versions from public,anon,authenticated;
grant select(take_id,revision,run,frames,hands,framing,motion,passed,synthetic,reviewed_at,decision,reason,gloss,authorized)
 on public.studio_assessments to authenticated;
grant select on public.studio_versions to authenticated;
create policy studio_metrics_self on public.studio_assessments for select to authenticated
 using (exists(select 1 from public.studio_takes t where t.id=take_id and t.owner_id=(select auth.uid()) and t.revision=studio_assessments.revision));
create policy studio_version_self on public.studio_versions for select to authenticated
 using (owner_id=(select auth.uid()) and exists(select 1 from public.studio_members m where m.user_id=owner_id and m.can_review and m.synthetic_qa=synthetic));

create function public.studio_invalidate() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='studio_takes' then
   delete from public.studio_assessments where take_id=old.id;
 else
   update public.studio_versions set payload=null,withdrawn_at=now(),sources='{}'
    where old.take_id=any(sources) and withdrawn_at is null;
 end if;
 return old;
end;$$;
create trigger studio_relabel after update on public.studio_takes for each row execute function public.studio_invalidate();
create trigger studio_withdraw after delete on public.studio_assessments for each row execute function public.studio_invalidate();

create function public.studio_analyze(p_id uuid,p_revision int,p_frames int,p_hands int,p_framing int,p_motion int,p_features jsonb)
 returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); test boolean;
begin
 select m.synthetic_qa into strict test from public.studio_members m join public.staff_access s using(user_id)
 where m.user_id=u and s.is_active for update of m;
 perform 1 from public.studio_takes t where t.owner_id=u and t.id=p_id and t.status='pending' and t.revision=p_revision for update;
 if not found then raise exception 'Stale take'; end if;
 if p_frames not between 1 and 100 or jsonb_array_length(p_features)<>p_frames or octet_length(p_features::text)>300000
 or exists(select from jsonb_array_elements(p_features) f where jsonb_array_length(f)<>138
 or exists(select from jsonb_array_elements(f) n where jsonb_typeof(n)<>'number' or abs(n::numeric)>1000000))
 then raise exception 'Invalid feature shape'; end if;
 insert into public.studio_assessments(take_id,revision,frames,hands,framing,motion,features,synthetic)
 values(p_id,p_revision,p_frames,p_hands,p_framing,p_motion,p_features,test);
end;$$;

create function public.studio_decide(p_id uuid,p_run uuid,p_decision text,p_reason text,p_gloss text,p_authorized boolean)
 returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); test boolean; rev int;
begin
 select m.synthetic_qa into strict test from public.studio_members m join public.staff_access s using(user_id)
 where m.user_id=u and s.is_active and m.can_review for update of m;
 select revision into strict rev from public.studio_takes where id=p_id and owner_id=u and status='pending' and consent_confirmed for update;
 if p_decision='approved' then
   if p_authorized is not true or coalesce(length(trim(p_gloss)),0) not between 1 and 64 then raise exception 'Missing authorization or gloss'; end if;
 elsif p_decision is null or p_decision not in ('repeat','rejected') or coalesce(p_reason,'') not in ('hands','framing','meaning','variant','consent','other')
 then raise exception 'Invalid review'; end if;
 update public.studio_assessments set decision=p_decision,reviewed_by=u,reviewed_at=now(),
 reason=case when p_decision<>'approved' then p_reason end,
 gloss=case when p_decision='approved' then upper(trim(p_gloss)) end,authorized=p_decision='approved'
 where take_id=p_id and run=p_run and revision=rev and synthetic=test and decision is null and (passed or p_decision<>'approved');
 if not found then raise exception 'Invalid or closed review'; end if;
end;$$;

create function public.studio_freeze() returns int language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); test boolean; v int; docs jsonb; ids uuid[];
begin
 select m.synthetic_qa into strict test from public.studio_members m join public.staff_access s using(user_id)
 where m.user_id=u and s.is_active and m.can_review for update of m;
 select max(version)+1 into v from public.studio_versions where owner_id=u;
 v:=coalesce(v,1);
 select array_agg(id order by id), jsonb_agg(jsonb_build_object(
 'participant',participant,'split',case when bucket<80 then 'train' when bucket<90 then 'validation' else 'test' end,
 'region',region,'batch',batch,'intent',intent,'gloss',gloss,'sha256',sha256,'revision',revision,
 'durationMs',duration_ms,'frames',frames,'hands',hands,'framing',framing,'motion',motion,'features',features) order by id)
 into ids,docs from (
 select t.*,a.gloss,a.frames,a.hands,a.framing,a.motion,a.features,
 (('x'||substr(md5('lsb-v1/'||t.participant),1,6))::bit(24)::int%100) bucket
 from public.studio_takes t join public.studio_assessments a on a.take_id=t.id and a.revision=t.revision
 where t.owner_id=u and t.status='pending' and t.consent_confirmed and a.authorized and a.passed
 and a.decision='approved' and a.synthetic=test and exists(select from storage.objects o where o.bucket_id='signalink-studio-qa'
 and o.name=u::text||'/'||t.id::text||case when t.mime='video/mp4' then '.mp4' else '.webm' end)
 order by t.id limit 101 for update of t) eligible;
 if ids is null or cardinality(ids)>100 or exists(select from public.studio_versions where owner_id=u and sources=ids and withdrawn_at is null)
 then raise exception 'Empty, duplicate or oversized cohort'; end if;
 insert into public.studio_versions(owner_id,version,synthetic,items,sources,payload)
 values(u,v,test,cardinality(ids),ids,jsonb_build_object('schema','signalink-lsb-138/v1','version',v,'synthetic',test,
 'trainingAllowed',not test,'extractor','mediapipe-holistic-1.1.1/model-1','sampling','target-10Hz-max100','samples',docs));
 return v;
end;$$;
revoke execute on function public.studio_invalidate() from public,anon,authenticated;
revoke execute on function public.studio_analyze(uuid,int,int,int,int,int,jsonb),public.studio_decide(uuid,uuid,text,text,text,boolean),public.studio_freeze() from public,anon,authenticated;
grant execute on function public.studio_analyze(uuid,int,int,int,int,int,jsonb),public.studio_decide(uuid,uuid,text,text,text,boolean),public.studio_freeze() to authenticated;
