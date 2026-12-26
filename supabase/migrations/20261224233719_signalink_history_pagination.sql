-- El orden total permite paginar filas con timestamps idénticos.
create index if not exists signalink_attention_page
  on public.attentions (owner_id, started_at desc, id asc);
create index if not exists signalink_attention_status_page
  on public.attentions (owner_id, status, started_at desc, id asc);
create index if not exists signalink_attention_preview
  on public.attention_messages (attention_id, owner_id, created_at desc, id desc);

create or replace function public.attention_history_page(
  p_page integer default 1,
  p_page_size integer default 10,
  p_query text default '',
  p_status text default null,
  p_from timestamptz default null,
  p_until timestamptz default null,
  p_reference text default null,
  p_snapshot timestamptz default null
) returns jsonb
language plpgsql stable security invoker
set search_path = ''
set plan_cache_mode = 'force_custom_plan'
as $history$
declare
  -- El cliente reutiliza el valor exacto al cambiar de página bajo los mismos filtros.
  cutoff timestamptz := least(coalesce(p_snapshot, statement_timestamp()), statement_timestamp());
  wanted text := nullif(p_status,'all');
  ref text := nullif(btrim(p_reference),'');
  term text := lower(btrim(coalesce(p_query,'')));
begin
  if p_page is null or p_page < 1 or p_page_size is null or p_page_size not between 1 and 50
     or (wanted is not null and wanted not in ('active','completed','cancelled'))
     or (p_from is not null and p_until is not null and p_until < p_from)
     or char_length(term) > 500 then
    raise exception 'Página o filtros del historial no válidos' using errcode = '22023';
  end if;

  -- Una sola sentencia comparte snapshot para conteo, página y resumen.
  -- La búsqueda es literal y conserva tildes. No se interpretan comodines.
  return (
    with eligible as not materialized (
      select a.id, a.reference, a.procedure_type, a.status, a.started_at, a.session_started_at,
             a.duration_minutes, a.notes, a.notes_revision
      from public.attentions a
      where a.owner_id = (select auth.uid())
        and a.started_at <= cutoff
        and (wanted is null or a.status = wanted)
        and (ref is null or a.reference = ref)
        and (p_from is null or a.started_at >= p_from)
        and (p_until is null or a.started_at < p_until)
    ), hits as materialized (
      -- Acotar por fecha, estado y referencia antes de comparar texto.
      -- OFFSET 0 mantiene la búsqueda correlacionada y se detiene en la primera coincidencia.
      select a.id as attention_id
      from eligible a
      where term <> '' and exists (
        select 1 from public.attention_messages m
        where m.attention_id = a.id and m.owner_id = (select auth.uid())
          and strpos(lower(m.body), term) > 0
        limit 1 offset 0
      )
    ), filtered as not materialized (
      select a.* from eligible a
      where (term = ''
          or strpos(lower(a.reference), term) > 0
          or strpos(lower(a.procedure_type), term) > 0
          or strpos(lower(a.notes), term) > 0
          or a.id in (select h.attention_id from hits h))
    ), meta as materialized (
      select count(*) as total,
        least(p_page::bigint, 1 + greatest(count(*) - 1, 0) / p_page_size) as page
      from filtered
    ), slice as materialized (
      select f.* from filtered f
      order by f.started_at desc, f.id asc
      limit p_page_size offset (select (page - 1) * p_page_size from meta)
    )
    select jsonb_build_object(
      'snapshot', cutoff, 'page', meta.page, 'page_size', p_page_size, 'total', meta.total,
      'items', coalesce((
        select jsonb_agg(
          to_jsonb(s) || jsonb_build_object(
            'message_count', (
              select count(*) from public.attention_messages m
              where m.attention_id = s.id and m.owner_id = (select auth.uid())
            ),
            'messages', coalesce((
              select jsonb_agg(to_jsonb(last_four) order by last_four.created_at asc, last_four.id asc)
              from (
                select m.id, m.attention_id, m.sender, m.body, m.source, m.state, m.created_at
                from public.attention_messages m
                where m.attention_id = s.id and m.owner_id = (select auth.uid())
                order by m.created_at desc, m.id desc
                limit 4
              ) last_four
            ), '[]'::jsonb)
          ) order by s.started_at desc, s.id asc
        ) from slice s
      ), '[]'::jsonb)
    ) from meta
  );
end
$history$;

revoke all on function public.attention_history_page(integer,integer,text,text,timestamptz,timestamptz,text,timestamptz)
  from public, anon;
grant execute on function public.attention_history_page(integer,integer,text,text,timestamptz,timestamptz,text,timestamptz)
  to authenticated;
