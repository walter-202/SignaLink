-- Explicit enrollment. No legacy conversation is imported into an organization.
create schema signalink_enterprise;
revoke all on schema signalink_enterprise from public, anon, authenticated;
grant usage on schema signalink_enterprise to authenticated;

create table signalink_enterprise.organizations (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(btrim(name)) between 1 and 120),
 kind text not null check(kind in ('public','private')),
 revision int not null default 1,
 settings jsonb not null default '{}',
 catalog jsonb not null default '{"procedures":[],"phrases":[],"resources":[],"departments":[],"desks":[]}'
);
create table signalink_enterprise.branches (
 id uuid primary key default gen_random_uuid(),
 org uuid not null references signalink_enterprise.organizations,
 name text not null check(length(btrim(name)) between 1 and 120),
 active boolean not null default true,
 unique(org,id)
);
create unique index branch_names on signalink_enterprise.branches(org,lower(btrim(name)));
create table signalink_enterprise.members (
 uid uuid primary key references public.staff_access(user_id) on delete cascade,
 org uuid not null references signalink_enterprise.organizations,
 branch uuid,
 name text not null check(length(btrim(name)) between 1 and 120),
 role text not null check(role in ('admin','supervisor','agent','auditor')),
 active boolean not null default true,
 check(branch is not null or role='auditor'),
 foreign key(org,branch) references signalink_enterprise.branches(org,id)
);
create index members_org on signalink_enterprise.members(org,branch);
alter table public.attentions
 add column enterprise_org uuid,
 add column enterprise_branch uuid,
 add constraint attention_branch foreign key(enterprise_org,enterprise_branch)
 references signalink_enterprise.branches(org,id) match full;
create index attention_org_recent on public.attentions(enterprise_org,started_at desc) where enterprise_org is not null;
create index attention_branch_recent on public.attentions(enterprise_branch,started_at desc) where enterprise_branch is not null;
create table signalink_enterprise.requests (
 id uuid primary key default gen_random_uuid(),
 org uuid not null,
 branch uuid not null,
 case_id uuid not null references public.attentions on delete cascade,
 kind text not null check(kind in ('transfer','interpreter','support')),
 status text not null default 'open' check(status in ('open','resolved')),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(org,branch) references signalink_enterprise.branches(org,id)
);
create index requests_queue on signalink_enterprise.requests(org,status,created_at desc);
create unique index one_open_request on signalink_enterprise.requests(case_id,kind) where status='open';
create table signalink_enterprise.events (
 org uuid not null references signalink_enterprise.organizations,
 at timestamptz not null default clock_timestamp(),
 actor uuid not null, action text not null, target uuid
);
create index events_org on signalink_enterprise.events(org,at desc);
alter table signalink_enterprise.organizations enable row level security;
alter table signalink_enterprise.branches enable row level security;
alter table signalink_enterprise.members enable row level security;
alter table signalink_enterprise.requests enable row level security;
alter table signalink_enterprise.events enable row level security;
revoke all on all tables in schema signalink_enterprise from public,anon,authenticated;

-- Additional restrictive policies retain the original account ownership checks.
create function signalink_enterprise.visible(o uuid,b uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and coalesce((
  select m.active and m.role in ('admin','agent') and m.org=o and (m.role='admin' or m.branch=b)
  from signalink_enterprise.members m where uid=auth.uid()
 ),o is null and not exists(select from signalink_enterprise.members where uid=auth.uid()))
$$;
revoke all on function signalink_enterprise.visible(uuid,uuid) from public,anon,authenticated;
grant execute on function signalink_enterprise.visible(uuid,uuid) to authenticated;
create policy enterprise_attention on public.attentions as restrictive to authenticated
 using (signalink_enterprise.visible(enterprise_org,enterprise_branch))
 with check (signalink_enterprise.visible(enterprise_org,enterprise_branch));
create policy enterprise_messages on public.attention_messages as restrictive to authenticated
 using (exists(select from public.attentions a where a.id=attention_id))
 with check (exists(select from public.attentions a where a.id=attention_id));

create function signalink_enterprise.stamp() returns trigger
language plpgsql security definer set search_path='' as $$
declare m signalink_enterprise.members; items jsonb;
begin
 if tg_op='UPDATE' and (new.enterprise_org,new.enterprise_branch) is distinct from
     (old.enterprise_org,old.enterprise_branch) then raise exception 'Sede inmutable'; end if;
 select * into m from signalink_enterprise.members where uid=new.owner_id for share;
 if tg_op='INSERT' then
  new.enterprise_org:=m.org;
  new.enterprise_branch:=m.branch;
 end if;
 if m.org is null then return new; end if;
 if new.owner_id is distinct from auth.uid() or not m.active or m.role not in ('admin','agent')
   or m.org is distinct from new.enterprise_org then raise exception 'Sin acceso a atención'; end if;
 if tg_op='INSERT' or new.procedure_type is distinct from old.procedure_type then
  select catalog->'procedures' into strict items from signalink_enterprise.organizations where id=m.org;
  if new.procedure_type <> 'Orientación general' and not (
    (items='[]' and new.procedure_type in ('Registro ciudadano','Certificado de nacimiento','Renovación de documento',
     'Solicitud de información','Atención de servicios','Consulta sobre un contrato'))
    or exists(select from jsonb_array_elements(items) p where p->>'name'=new.procedure_type and p->'active'='true')
  ) then raise exception 'Trámite no habilitado'; end if;
 end if;
 return new;
end $$;
revoke all on function signalink_enterprise.stamp() from public,anon,authenticated;
create trigger enterprise_stamp before insert or update on public.attentions
 for each row execute function signalink_enterprise.stamp();

-- Catalog and equipment IDs survive edits so historical references cannot be reused.
create function signalink_enterprise.check_list(o uuid,k text,items jsonb,previous jsonb) returns void
language plpgsql set search_path='' as $$
declare r jsonb; field text:=case when k='phrases' then 'text' else 'name' end;
begin
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>200 then raise exception 'Lista no válida'; end if;
 if exists(select from jsonb_array_elements(previous) olditem where not exists(
    select from jsonb_array_elements(items) x where x->>'id'=olditem->>'id'))
 then raise exception 'Desactiva el elemento sin borrar su identificador'; end if;
 if exists(select from jsonb_array_elements(items) x group by (x->>'id')::uuid having count(*)>1)
    or exists(select from jsonb_array_elements(items) x group by lower(btrim(x->>field)) having count(*)>1)
 then raise exception 'Hay elementos duplicados'; end if;
 for r in select value from jsonb_array_elements(items) loop
  if (r->>'id')::uuid is null or jsonb_typeof(r->field) is distinct from 'string'
   or length(btrim(r->>field))<1 or length(r->>field)>(case when k='phrases' then 500 else 120 end)
   or jsonb_typeof(r->'active') is distinct from 'boolean'
   or (k='procedures' and (jsonb_typeof(r->'requirements') is distinct from 'string' or length(r->>'requirements')>1000))
   or (k='resources' and (coalesce(r->>'url','') !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?$' or length(r->>'url')>1000))
   or (k in ('desks','devices') and not exists(select from signalink_enterprise.branches b
    where b.org=o and b.id=(r->>'branchId')::uuid and (b.active or r->'active'='false')))
  then raise exception 'Elemento no válido en %',k; end if;
 end loop;
end $$;
revoke all on function signalink_enterprise.check_list(uuid,text,jsonb,jsonb) from public,anon,authenticated;

create function signalink_enterprise.run(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); m signalink_enterprise.members; o signalink_enterprise.organizations;
 dest uuid; target uuid; k text; cfg jsonb; active_flag boolean; administrative boolean;
 role_name text:=p_data->>'role'; label text:=btrim(p_data->>'name'); scope_all boolean;
 light boolean:=coalesce(p_action='read' and p_data->>'scope' in ('desk','shell'),false);
begin
 if u is null or not exists(select from public.staff_access where user_id=u and is_active)
 then raise exception 'Personal no habilitado'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>1048576
  or p_action is null or p_action not in ('read','setup','settings','branch','catalog','member','request','resolve')
 then raise exception 'Solicitud no válida'; end if;
 if p_action='setup' then
  perform 1 from public.staff_access where user_id=u and is_active for update;
  if not found or exists(select from signalink_enterprise.members where uid=u)
    or exists(select from public.attentions where owner_id=u and status='active')
  then raise exception 'Comprueba tu cuenta y cierra la atención pendiente'; end if;
  insert into signalink_enterprise.organizations(name,kind) values(label,p_data->>'kind') returning * into o;
  insert into signalink_enterprise.branches(org,name) values(o.id,btrim(p_data->>'branchName')) returning id into dest;
  insert into signalink_enterprise.members(uid,org,branch,name,role)
   values(u,o.id,dest,btrim(p_data->>'adminName'),'admin');
  target:=o.id;
 end if;
 select * into m from signalink_enterprise.members where uid=u;
 if not found and p_action='read' then return null; end if;
 if m.active is not true then raise exception 'Acceso institucional no habilitado'; end if;
 if p_action='read' then
  select * into strict o from signalink_enterprise.organizations where id=m.org;
 else
  select * into strict o from signalink_enterprise.organizations where id=m.org for update;
  select * into strict m from signalink_enterprise.members where uid=u and active and org=o.id;
 end if;
 administrative:=p_action in ('settings','branch','catalog','member');
 if administrative then
  if m.role<>'admin' then raise exception 'Solo administración'; end if;
  if (p_data->>'revision')::int is distinct from o.revision then
   raise exception 'Conflicto de revision. Otra persona actualizó la organización. Actualiza e intenta de nuevo.' using errcode='40001';
  end if;
 end if;
 if p_action in ('branch','member') then
  if jsonb_typeof(p_data->'active') is distinct from 'boolean' then raise exception 'Falta estado'; end if;
  active_flag:=(p_data->>'active')::boolean;
 end if;
 if p_action='settings' then
  target:=o.id;
  cfg:=p_data->'settings';
  if jsonb_typeof(cfg) is distinct from 'object' or octet_length(cfg::text)>65536
    or coalesce(cfg->>'brand','') !~ '^(#[A-Fa-f0-9]{6})?$'
    or length(cfg->>'hours')>500 or length(cfg->>'contact')>500
    or length(cfg->>'interpreter')>2000 or length(cfg->>'privacy')>2000
    or coalesce(cfg->>'logoUrl','') !~ '^(https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?)?$'
    or coalesce(cfg->>'serviceUrl','') !~ '^(https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?)?$'
    or length(cfg->>'serviceUrl')>1000 or length(cfg->>'logoUrl')>1000 or (cfg->>'retentionDays')::int not between 1 and 3650
    or exists(select from jsonb_each(cfg) x where
      x.key not in ('recognitionEnabled','serviceUrl','devices','retentionDays','contact','brand','logoUrl','privacy','hours','interpreter')
      or jsonb_typeof(x.value)<>case x.key when 'recognitionEnabled' then 'boolean' when 'devices' then 'array' when 'retentionDays' then 'number' else 'string' end)
   then raise exception 'Configuración no válida'; end if;
  perform signalink_enterprise.check_list(o.id,'devices',coalesce(cfg->'devices','[]'),o.settings->'devices');
  update signalink_enterprise.organizations set name=label,kind=p_data->>'kind',settings=cfg where id=o.id;
 elsif p_action='catalog' then
  target:=o.id;
  cfg:=p_data->'catalog';
  foreach k in array array['procedures','phrases','resources','departments','desks'] loop
   perform signalink_enterprise.check_list(o.id,k,cfg->k,o.catalog->k);
  end loop;
  update signalink_enterprise.organizations set catalog=cfg where id=o.id;
 elsif p_action='branch' then
  target:=(p_data->>'id')::uuid;
  if target is null then
   insert into signalink_enterprise.branches(org,name,active) values(o.id,label,active_flag) returning id into target;
  else
   if not active_flag and (exists(select from signalink_enterprise.members where org=o.id and branch=target and active)
     or exists(select from signalink_enterprise.requests where org=o.id and branch=target and status='open')
     or exists(select from jsonb_array_elements((o.catalog->'desks')||coalesce(o.settings->'devices','[]')) x
      where (x->>'branchId')::uuid=target and x->'active'='true')
     or exists(select from public.attentions where enterprise_branch=target and status='active'))
   then raise exception 'Sucursal con dependencias activas'; end if;
   update signalink_enterprise.branches set name=label,active=active_flag where org=o.id and id=target;
   if not found then raise exception 'Sucursal no disponible'; end if;
  end if;
 elsif p_action='member' then
  target:=(p_data->>'userId')::uuid;
  dest:=(p_data->>'branchId')::uuid;
  perform 1 from public.staff_access where user_id=target and is_active for update;
  if not found or exists(select from signalink_enterprise.members where uid=target and org<>o.id)
    or (dest is not null and not exists(select from signalink_enterprise.branches where id=dest and org=o.id and (active or not active_flag)))
  then raise exception 'Cuenta o sucursal no disponible'; end if;
  if target=u and (not active_flag or role_name<>'admin') then raise exception 'No puedes retirar tu acceso'; end if;
  perform 1 from signalink_enterprise.members where uid=target for update;
  if exists(select from public.attentions where owner_id=target and status='active' and
   (enterprise_branch is distinct from dest or not active_flag or role_name not in ('admin','agent')))
  then raise exception 'Cierra la atención activa antes de reasignar'; end if;
  insert into signalink_enterprise.members(uid,org,branch,name,role,active)
    values(target,o.id,dest,label,role_name,active_flag)
    on conflict(uid) do update set branch=excluded.branch,name=excluded.name,role=excluded.role,active=excluded.active
     where signalink_enterprise.members.org=excluded.org;
  if not found then raise exception 'Cuenta no disponible'; end if;
 elsif p_action='request' then
  dest:=(p_data->>'branchId')::uuid;
  k:=p_data->>'kind';
  if m.role not in ('agent','admin') or (k='transfer')=(dest=m.branch)
    or not exists(select from signalink_enterprise.branches where id=dest and org=o.id and active)
  then raise exception 'Destino no válido'; end if;
  perform 1 from public.attentions where id=(p_data->>'caseId')::uuid and owner_id=u
    and enterprise_org=o.id and enterprise_branch=m.branch and status='active' for share;
  if not found then raise exception 'Se requiere una atención propia activa'; end if;
  insert into signalink_enterprise.requests(org,branch,case_id,kind)
   values(o.id,dest,(p_data->>'caseId')::uuid,k) returning id into target;
 elsif p_action='resolve' then
  target:=(p_data->>'id')::uuid;
  update signalink_enterprise.requests set status='resolved' where id=target and org=o.id and status='open'
    and (m.role='admin' or (m.role='supervisor' and m.branch=branch));
  if not found then raise exception 'Solicitud no disponible'; end if;
 end if;
 if administrative then
  update signalink_enterprise.organizations set revision=revision+1 where id=o.id returning * into o;
  select * into strict m from signalink_enterprise.members where uid=u and active;
 end if;
 if p_action<>'read' then
  insert into signalink_enterprise.events(org,actor,action,target)
   values(o.id,u,case when p_action='request' then 'request.'||k else p_action end,target);
 end if;
 scope_all:=m.role in ('admin','auditor');
 return jsonb_build_object(
 'userId',u,'role',m.role,'branchId',m.branch,'revision',o.revision,
 'organization',jsonb_build_object('id',o.id,'name',o.name,'kind',o.kind,'settings',o.settings),
 'catalog',case when light then jsonb_build_object(
   'procedures',case when p_data->>'scope'='desk' then o.catalog->'procedures' else '[]'::jsonb end,
   'phrases',case when p_data->>'scope'='desk' then o.catalog->'phrases' else '[]'::jsonb end,
   'resources','[]'::jsonb,'desks','[]'::jsonb,'departments','[]'::jsonb)
   else o.catalog end,
 'branches',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'active',b.active) order by b.name)
  from signalink_enterprise.branches b where b.org=o.id and (scope_all or b.active) and (not light or b.id=m.branch)),'[]'),
 -- Same visibility rule and 200-row ceiling as the full navigation badge.
 'openRequestCount',case when light then (select count(*) from (select 1 from signalink_enterprise.requests r join public.attentions a on a.id=r.case_id and a.enterprise_org=r.org
  where r.org=o.id and (scope_all or (m.role='supervisor' and m.branch in (r.branch,a.enterprise_branch))
    or (a.owner_id=u and a.enterprise_branch=m.branch))
 and r.status='open' limit 200) pending) end,
 'members',case when light then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('userId',x.uid,'name',x.name,'role',x.role,'branchId',x.branch,'active',x.active) order by x.name)
  from signalink_enterprise.members x where x.org=o.id and (scope_all or x.uid=u or (m.role='supervisor' and x.branch=m.branch))),'[]') end,
 'cases',case when light then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(t)) from (
    select id,reference,procedure_type as procedure,status,started_at as "startedAt",finished_at as "finishedAt",
      enterprise_branch as "branchId",owner_id as "ownerId"
    from public.attentions where enterprise_org=o.id and
     (scope_all or (m.role='supervisor' and enterprise_branch=m.branch) or (owner_id=u and enterprise_branch=m.branch))
    order by started_at desc,id limit 500) t),'[]') end,
 'requests',case when light then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(t)) from (
  select r.id,r.case_id as "caseId",r.kind,r.branch as "branchId",r.status,r.created_at as "createdAt"
  from signalink_enterprise.requests r join public.attentions a on a.id=r.case_id and a.enterprise_org=r.org
  where r.org=o.id and (scope_all or (m.role='supervisor' and m.branch in (r.branch,a.enterprise_branch))
    or (a.owner_id=u and a.enterprise_branch=m.branch))
  order by r.status,r.created_at desc,r.id limit 200) t),'[]') end,
 'events',case when light then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(t)) from (
  select at,action,actor,e.target from signalink_enterprise.events e where org=o.id and scope_all order by at desc limit 100) t),'[]') end
 );
end $$;
revoke all on function signalink_enterprise.run(text,jsonb) from public,anon,authenticated;
grant execute on function signalink_enterprise.run(text,jsonb) to authenticated;

create function public.enterprise_qa(p_action text,p_data jsonb default '{}') returns jsonb
 language sql security invoker set search_path='' as $$
 select signalink_enterprise.run(p_action,p_data)
$$;
revoke all on function public.enterprise_qa(text,jsonb) from public,anon,authenticated;
grant execute on function public.enterprise_qa(text,jsonb) to authenticated;
