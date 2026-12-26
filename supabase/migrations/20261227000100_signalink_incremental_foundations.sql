-- Additive: legacy v1 snapshots and their export format stay readable.
alter table public.studio_assessments add column time_ms integer[];

create function public.studio_analyze_v2(p_id uuid,p_revision int,p_frames int,p_hands int,
 p_framing int,p_motion int,p_features jsonb,p_time_ms int[])
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_time_ms is null or array_ndims(p_time_ms) is distinct from 1 or array_lower(p_time_ms,1)<>1
 or cardinality(p_time_ms)<>p_frames or exists (
   select 1 from generate_subscripts(p_time_ms,1) i where p_time_ms[i] is null
   or p_time_ms[i] not between 0 and 17000 or p_time_ms[i]<=p_time_ms[i-1]
 ) then raise exception 'Invalid timeline'; end if;
 -- Original checks for membership, ownership, revision, dimensions and byte limits.
 perform public.studio_analyze(p_id,p_revision,p_frames,p_hands,p_framing,p_motion,p_features);
 update public.studio_assessments set time_ms=p_time_ms where take_id=p_id and revision=p_revision;
end;$$;

create function public.studio_freeze_v2() returns int language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); test boolean; v int; docs jsonb; ids uuid[];
begin
 select m.synthetic_qa into strict test from public.studio_members m join public.staff_access s using(user_id)
 where m.user_id=u and s.is_active and m.can_review for update of m;
 select max(version)+1 into v from public.studio_versions where owner_id=u;
 v:=coalesce(v,1);
 select array_agg(id order by id), jsonb_agg(jsonb_build_object(
 'participant',participant,'split',case when bucket<80 then 'train' when bucket<90 then 'validation' else 'test' end,
 'region',region,'batch',batch,'intent',intent,'gloss',gloss,'sha256',sha256,'revision',revision,
 'durationMs',duration_ms,'frames',frames,'hands',hands,'framing',framing,'motion',motion,'timing',timing) order by id)
 into ids,docs from (
 select t.*,a.gloss,a.frames,a.hands,a.framing,a.motion,a.time_ms is not null as timing,
 (('x'||substr(md5('lsb-v1/'||t.participant),1,6))::bit(24)::int%100) bucket
 from public.studio_takes t join public.studio_assessments a on a.take_id=t.id and a.revision=t.revision
 where t.owner_id=u and t.status='pending' and t.consent_confirmed and a.authorized and a.passed
 and a.decision='approved' and a.synthetic=test and exists(select from storage.objects o where o.bucket_id='signalink-studio-qa'
 and o.name=u::text||'/'||t.id::text||case when t.mime='video/mp4' then '.mp4' else '.webm' end)
 order by t.id limit 10001 for update of t) eligible;
 if ids is null or cardinality(ids)>10000 or exists(select from public.studio_versions where owner_id=u and sources=ids and payload->>'schema'='signalink-lsb-138/v2' and withdrawn_at is null)
 then raise exception 'Empty, duplicate or oversized cohort'; end if;
 insert into public.studio_versions(owner_id,version,synthetic,items,sources,payload)
 values(u,v,test,cardinality(ids),ids,jsonb_build_object('schema','signalink-lsb-138/v2','version',v,'synthetic',test,
 'trainingAllowed',not test,'extractor','mediapipe-holistic-1.1.1/model-1','sampling','timestamps-ms-or-legacy-max100','samples',docs));
 return v;
end;$$;

create or replace function public.studio_training_summary(p_version int) returns jsonb
language sql stable security invoker set search_path='' as $$
select jsonb_build_object('version',v.version,'synthetic',v.synthetic,'samples',
 (select jsonb_agg(jsonb_build_object('participant',s->>'participant','split',s->>'split','region',s->>'region',
 'gloss',s->>'gloss','intent',s->'intent','sha256',s->>'sha256','variant',l.variant) order by s->>'sha256')
 from jsonb_array_elements(v.payload->'samples') s left join public.studio_variant_labels l
 on l.owner_id=v.owner_id and l.version=v.version and l.sha256=s->>'sha256'))
from public.studio_versions v where v.owner_id=(select auth.uid()) and v.version=p_version
and v.payload is not null and v.withdrawn_at is null and v.payload->>'schema' in ('signalink-lsb-138/v1','signalink-lsb-138/v2')
and v.synthetic=(v.payload->>'synthetic')::boolean and (v.synthetic or v.payload->>'trainingAllowed'='true');
$$;

-- v2 metadata and sources are sorted by take UUID. Each request checks the current
-- reviewer and revision again. Relabel/delete already invalidates affected versions.
create function public.studio_sample_page(p_version int,p_offset int,p_limit int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 v public.studio_versions%rowtype;
 batch jsonb;
begin
 if p_offset is null or p_offset<0 or p_limit is null or p_limit not between 1 and 32
 then raise exception 'Invalid range'; end if;
 select x.* into strict v from public.studio_versions x
 join public.studio_members m on m.user_id=x.owner_id
 join public.staff_access s on s.user_id=m.user_id
 where x.owner_id=u and s.is_active and m.can_review and m.synthetic_qa=x.synthetic
 and x.version=p_version and x.withdrawn_at is null and x.payload->>'schema'='signalink-lsb-138/v2'
 and x.synthetic=(x.payload->>'synthetic')::boolean and (x.synthetic or x.payload->>'trainingAllowed'='true');
 if p_offset>=v.items then raise exception 'Invalid offset'; end if;
 select jsonb_agg((v.payload->'samples'->(i-1)) ||
   jsonb_build_object('features',a.features,'timeMs',a.time_ms) order by i)
 into batch from generate_series(p_offset+1,least(v.items,p_offset+p_limit)) i
 join public.studio_takes t on t.id=v.sources[i] and t.owner_id=u
 join public.studio_assessments a on a.take_id=t.id and a.revision=t.revision
 where t.consent_confirmed and t.status='pending' and a.decision='approved'
 and a.authorized and a.passed and a.synthetic=v.synthetic
 and t.sha256=v.payload->'samples'->(i-1)->>'sha256'
 and a.revision=(v.payload->'samples'->(i-1)->>'revision')::int;
 if jsonb_array_length(batch) is distinct from least(p_limit,v.items-p_offset)
 then raise exception 'Unavailable sample'; end if;
 return batch;
end;$$;

-- Candidates are metadata only. They never activate a model in the PWA.
create table public.studio_candidates(
 owner_id uuid not null, version int not null, model_sha256 text not null check(model_sha256 ~ '^[a-f0-9]{64}$'),
 parent_sha256 text check(parent_sha256 ~ '^[a-f0-9]{64}$' and parent_sha256<>model_sha256),
 profile text not null check(profile in ('lite','standard','advanced','teacher')),
 extractor text not null check(length(extractor) between 1 and 120),
 label_map_sha256 text not null check(label_map_sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),
 primary key(owner_id,model_sha256),
 foreign key(owner_id,version) references public.studio_versions(owner_id,version) on delete cascade
);
alter table public.studio_candidates enable row level security;
revoke all on public.studio_candidates from public,anon,authenticated;
grant select on public.studio_candidates to authenticated;
create policy candidate_owner on public.studio_candidates for select to authenticated using(
 owner_id=(select auth.uid()) and exists(select 1 from public.studio_versions v
 where v.owner_id=studio_candidates.owner_id and v.version=studio_candidates.version
 and v.withdrawn_at is null and not v.synthetic and v.payload->>'trainingAllowed'='true'));

revoke execute on function public.studio_analyze_v2(uuid,int,int,int,int,int,jsonb,int[]),
 public.studio_freeze_v2(),public.studio_sample_page(int,int,int) from public,anon,authenticated;
grant execute on function public.studio_analyze_v2(uuid,int,int,int,int,int,jsonb,int[]),
 public.studio_freeze_v2(),public.studio_sample_page(int,int,int) to authenticated;

-- Count across all reviews, independently from the most recent 100 visible clips.
create function public.studio_cohort_status() returns jsonb language sql stable security invoker set search_path='' as $$
 with eligible as (
   select array_agg(a.take_id order by a.take_id) ids
   from public.studio_assessments a join public.studio_takes t on a.take_id=t.id and t.revision=a.revision
   join public.studio_members m on m.user_id=t.owner_id and a.synthetic=m.synthetic_qa
   where t.owner_id=(select auth.uid()) and t.status='pending' and t.consent_confirmed
     and a.passed and a.authorized and a.decision='approved'
     and exists(select 1 from storage.objects o where o.bucket_id='signalink-studio-qa'
       and o.name=t.owner_id::text||'/'||t.id::text||case when t.mime='video/mp4' then '.mp4' else '.webm' end)
 )
 select jsonb_build_object('items',coalesce(cardinality(ids),0),'same',exists(
   select 1 from public.studio_versions where withdrawn_at is null and sources=ids
    and payload->>'schema'='signalink-lsb-138/v2')) from eligible;
$$;
revoke execute on function public.studio_cohort_status() from public,anon,authenticated;
grant execute on function public.studio_cohort_status() to authenticated;
