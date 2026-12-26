create schema if not exists signalink_internal;
revoke all on schema signalink_internal from public, anon, authenticated;
alter table public.attentions
  add column notes_revision integer not null default 0 check (notes_revision >= 0),
  add column duration_remainder_ms integer not null default 0
    check (duration_remainder_ms between 0 and 59999);
-- Los mensajes anteriores no contienen una hora de sesión verificable.
alter table public.attention_messages add column session_started_at timestamptz;

create function signalink_internal.attention_state() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  stamp timestamptz := clock_timestamp();
  ms bigint;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'active' then
      raise exception 'La atención debe iniciarse activa' using errcode = '23514';
    end if;
    new.started_at := stamp;
    new.session_started_at := stamp;
    new.finished_at := null;
    new.duration_minutes := 0;
    new.duration_remainder_ms := 0;
    new.notes_revision := 0;
    return new;
  end if;

  if (new.id, new.owner_id, new.reference, new.started_at, new.created_at)
      is distinct from (old.id, old.owner_id, old.reference, old.started_at, old.created_at) then
    raise exception 'Identidad de atención inmutable' using errcode = '23514';
  end if;
  new.session_started_at := old.session_started_at;
  new.finished_at := old.finished_at;
  new.duration_minutes := old.duration_minutes;
  new.duration_remainder_ms := old.duration_remainder_ms;
  new.notes_revision := old.notes_revision;

  if old.status = 'active' and new.status = 'active' then
    if new.notes is distinct from old.notes then
      new.notes_revision := old.notes_revision + 1;
    end if;
    return new;
  end if;
  if (new.notes, new.procedure_type) is distinct from (old.notes, old.procedure_type) then
    raise exception 'Guarda los cambios antes de cambiar el estado' using errcode = '23514';
  end if;
  if old.status = 'active' and new.status in ('completed','cancelled') then
    new.finished_at := greatest(stamp, old.session_started_at);
    ms := old.duration_remainder_ms +
      floor(extract(epoch from (new.finished_at - old.session_started_at)) * 1000)::bigint;
    new.duration_minutes := old.duration_minutes + ms / 60000;
    new.duration_remainder_ms := ms % 60000;
  elsif old.status = 'completed' and new.status = 'active' then
    new.session_started_at := greatest(stamp, old.session_started_at + interval '1 microsecond');
    new.finished_at := null;
  else
    raise exception 'Transición de atención inválida' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger signalink_attention_state before insert or update on public.attentions
for each row execute function signalink_internal.attention_state();

create function signalink_internal.check_message() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  -- Serializa el mensaje y el cierre sobre la misma fila hasta confirmar la transacción.
  perform 1 from public.attentions a
   where a.id = new.attention_id and a.owner_id = new.owner_id
     and a.status = 'active' and a.session_started_at = new.session_started_at
   for update;
  if not found then
    raise exception 'Atención cerrada o sesión desactualizada' using errcode = '23514';
  end if;
  if new.body !~ '[^[:space:]]' or not (
    (new.sender = 'citizen' and new.source = 'reviewed-sign' and new.state = 'confirmed') or
    (new.sender = 'staff' and new.source in ('typed','frequent-phrase','dictation') and new.state = 'sent')
  ) then
    raise exception 'Mensaje sin confirmar o incoherente' using errcode = '23514';
  end if;
  new.created_at := clock_timestamp();
  return new;
end $$;
create trigger signalink_check_message before insert on public.attention_messages
for each row execute function signalink_internal.check_message();
revoke execute on function signalink_internal.attention_state() from public, anon, authenticated;
revoke execute on function signalink_internal.check_message() from public, anon, authenticated;
