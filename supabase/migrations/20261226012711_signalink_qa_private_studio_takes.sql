-- Private QA recordings. Member enrollment is server-managed.
create table public.studio_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table public.studio_members enable row level security;
revoke all on public.studio_members from public,anon,authenticated;
grant select on public.studio_members to authenticated;
create policy studio_self on public.studio_members for select to authenticated
using (user_id=(select auth.uid()) and exists (select 1 from public.staff_access s where s.user_id=(select auth.uid()) and s.is_active));

create table public.studio_takes (
 id uuid primary key,
 owner_id uuid not null default auth.uid() references public.studio_members(user_id) on delete restrict,
 participant text not null check (participant ~ '^P-[0-9]{3,8}$'),
 consent_ref text not null check (consent_ref ~ '^C-[0-9]{3,8}$'),
 consent_confirmed boolean not null check(consent_confirmed),
 intent smallint not null check(intent between 0 and 19),
 batch smallint not null check(batch between 1 and 999),
 region text not null check(region in ('BO','LP','CB','SC','OR','PT','CH','TJ','BE','PD')),
 mime text not null check(mime in ('video/webm','video/mp4')),
 bytes int not null check(bytes between 1 and 8388608),
 duration_ms int not null check(duration_ms between 500 and 16000),
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 status text not null default 'uploading' check(status in ('uploading','pending')),
 revision int not null default 0 check(revision>=0),
 created_at timestamptz not null default now(),
 unique(owner_id,sha256)
);
create index studio_takes_owner_created on public.studio_takes(owner_id,created_at desc);
alter table public.studio_takes enable row level security;
revoke all on public.studio_takes from public,anon,authenticated;
grant select,delete on public.studio_takes to authenticated;
grant insert(id,participant,consent_ref,consent_confirmed,intent,batch,region,mime,bytes,duration_ms,sha256) on public.studio_takes to authenticated;
grant update(intent,region,status,revision) on public.studio_takes to authenticated;
create policy studio_owner on public.studio_takes for all to authenticated
using (owner_id=(select auth.uid()) and owner_id in (select user_id from public.studio_members))
with check(owner_id=(select auth.uid()) and owner_id in (select user_id from public.studio_members));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('signalink-studio-qa','signalink-studio-qa',false,8388608,array['video/webm','video/mp4']);

create policy studio_read on storage.objects for select to authenticated
using (bucket_id='signalink-studio-qa' and (storage.foldername(name))[1]=(select auth.uid())::text
 and (select auth.uid()) in (select user_id from public.studio_members));
create policy studio_upload on storage.objects for insert to authenticated
with check (bucket_id='signalink-studio-qa' and exists (
 select 1 from public.studio_takes t where t.owner_id=(select auth.uid()) and t.status='uploading'
 and name=t.owner_id::text||'/'||t.id::text||case when t.mime='video/mp4' then '.mp4' else '.webm' end
));
create policy studio_remove on storage.objects for delete to authenticated
using (bucket_id='signalink-studio-qa' and (storage.foldername(name))[1]=(select auth.uid())::text
 and (select auth.uid()) in (select user_id from public.studio_members));
create function public.check_studio_take() returns trigger language plpgsql security invoker set search_path='' as $$
declare found_file boolean;
begin
 select exists(select 1 from storage.objects o where o.bucket_id='signalink-studio-qa'
   and o.name=old.owner_id::text||'/'||old.id::text||case when old.mime='video/mp4' then '.mp4' else '.webm' end)
 into found_file;
 if tg_op='DELETE' then
   if found_file then raise exception 'Remove clip before deleting metadata'; end if;
   return old;
 end if;
 if not found_file or new.status<>'pending' or new.revision<>old.revision+1
 then raise exception 'Invalid take transition'; end if;
 return new;
end; $$;
revoke execute on function public.check_studio_take() from public,anon,authenticated;
create trigger check_studio_take before update or delete on public.studio_takes
for each row execute function public.check_studio_take();
