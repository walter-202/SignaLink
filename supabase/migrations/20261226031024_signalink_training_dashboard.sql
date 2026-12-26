-- Annotations are scoped to one frozen snapshot. No write access to dataset payloads.
create table public.studio_variant_labels(
 owner_id uuid not null default auth.uid(),
 version int not null,
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 variant text not null check(variant=trim(variant) and length(variant) between 1 and 32 and variant !~ '[[:cntrl:]]'),
 primary key(owner_id,version,sha256),
 foreign key(owner_id,version) references public.studio_versions(owner_id,version) on delete cascade
);
alter table public.studio_variant_labels enable row level security;
revoke all on public.studio_variant_labels from public,anon,authenticated;
grant select on public.studio_variant_labels to authenticated;
create policy own_variant on public.studio_variant_labels for select to authenticated using(
 owner_id=(select auth.uid()) and exists (select 1 from public.studio_versions v
 where v.owner_id=studio_variant_labels.owner_id and v.version=studio_variant_labels.version and v.withdrawn_at is null));

create function public.studio_training_summary(p_version int) returns jsonb
language sql stable security invoker set search_path='' as $$
select jsonb_build_object('version',v.version,'synthetic',v.synthetic,'samples',
 (select jsonb_agg(jsonb_build_object('participant',s->>'participant','split',s->>'split','region',s->>'region',
 'gloss',s->>'gloss','intent',s->'intent','sha256',s->>'sha256','variant',l.variant) order by s->>'sha256')
 from jsonb_array_elements(v.payload->'samples') s left join public.studio_variant_labels l
 on l.owner_id=v.owner_id and l.version=v.version and l.sha256=s->>'sha256'))
from public.studio_versions v where v.owner_id=(select auth.uid()) and v.version=p_version
and v.payload is not null and v.withdrawn_at is null and v.payload->>'schema'='signalink-lsb-138/v1'
and v.synthetic=(v.payload->>'synthetic')::boolean and (v.synthetic or v.payload->>'trainingAllowed'='true');
$$;
create function public.studio_tag_variant(p_version int,p_sha text,p_variant text,p_previous text)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); previous_label text;
begin
 perform 1 from public.studio_versions v join public.studio_members m on m.user_id=v.owner_id
 join public.staff_access a on a.user_id=m.user_id
 where v.owner_id=u and m.can_review and a.is_active and v.synthetic=m.synthetic_qa
 and v.version=p_version and v.withdrawn_at is null
 and exists(select from jsonb_array_elements(v.payload->'samples') s where s->>'sha256'=p_sha and s->>'region'<>'BO')
 for update of v;
 if not found then raise exception 'Version or sample unavailable'; end if;
 select variant into previous_label from public.studio_variant_labels where owner_id=u and version=p_version and sha256=p_sha;
 if previous_label is distinct from p_previous then raise exception 'Variant changed'; end if;
 if nullif(trim(p_variant),'') is null then
  delete from public.studio_variant_labels where owner_id=u and version=p_version and sha256=p_sha;
 else
  insert into public.studio_variant_labels(owner_id,version,sha256,variant) values(u,p_version,p_sha,upper(trim(p_variant)))
  on conflict(owner_id,version,sha256) do update set variant=excluded.variant;
 end if;
end;$$;
create function public.studio_clear_labels() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.studio_variant_labels where owner_id=old.owner_id and version=old.version;
 return new;
end;$$;
create trigger studio_clear_when_withdrawn after update on public.studio_versions
for each row when(new.withdrawn_at is not null or new.payload is null) execute function public.studio_clear_labels();
revoke execute on function public.studio_clear_labels() from public,anon,authenticated;
revoke execute on function public.studio_training_summary(int),public.studio_tag_variant(int,text,text,text) from public,anon,authenticated;
grant execute on function public.studio_training_summary(int),public.studio_tag_variant(int,text,text,text) to authenticated;
