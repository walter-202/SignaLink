"""Generate a rollback-only QA check for adaptive rehearsal. No network access.

python test_flow.py fixture > active_fixture.sql
# Save the synthetic fixture query result as result.json, then run:
python incremental_replay.py expand result.json ./input
# Train r1 and r2 from those inputs as in the guide. Then run:
python test_flow.py render r1 r2 > private_active_qa.sql
Only use the entire generated transaction in isolated QA. Do not commit its output.
"""
import argparse
from pathlib import Path
import re
import sys

from incremental_replay import render as render_incremental


def replace_once(source, before, after):
    if source.count(before) != 1:
        raise ValueError("Incremental QA template has changed")
    return source.replace(before, after, 1)


def controlled_fixture(source):
    source = replace_once(
        source,
        "  -- A/B/C use one rising block, D falls across all three blocks. Preserve hashes 1..30.",
        """  -- Controlled ambiguity. Hashes 19 and 22 are QA-A validation rows.
  -- Give them the QA-B pattern. All training and test features are unchanged.""",
    )
    return replace_once(source, "d/46=t.intent",
                        "d/46=(case when t.sha256::int in (19,22) then 1 else t.intent end)")


# The fixture has one training take per participant and label, all from LP.
# Hash order therefore fully resolves participant and region ties.
SELECTION = """
    if (select count(*) from jsonb_array_elements(v2) s
        where (s->>'sha256')::int in (19,22) and s->>'split'='validation'
        and s->>'gloss'='QA-A' and (s->'features'->0->>46)::numeric > 0.5)<>2
    then raise exception 'Unexpected validation fixture'; end if;
    if base_report#>>'{active,policy}' is distinct from 'validation/v1'
      or next_report#>>'{active,policy}' is distinct from 'validation/v1'
      or next_report#>>'{replay,policy}' is distinct from 'adaptive/v1'
      or jsonb_array_length(base_report#>'{active,classes}') is distinct from 3
      or jsonb_array_length(next_report#>'{active,classes}') is distinct from 4
      or jsonb_array_length(next_report#>'{replay,allocation}') is distinct from 3
    then raise exception 'Missing adaptive diagnostics'; end if;
    if not exists (
      select 1 from jsonb_array_elements(base_report#>'{active,classes}') a
      where a @> '{"label":"QA-A","n":2,"errors":2,"confused_with":"QA-B"}'
        and (a->>'priority')::numeric > all(
          select (b->>'priority')::numeric from jsonb_array_elements(base_report#>'{active,classes}') b
          where b->>'label'<>'QA-A')
    ) then raise exception 'The deliberate validation conflict was not identified'; end if;
    if not (
      select count(distinct r.label)=3 and bool_and(r.label in ('QA-A','QA-B','QA-C'))
        and count(r.retained)=3 and count(r.available)=3 and bool_and(r.available=6 and r.retained between 1 and 6)
        and sum(r.retained)=6 and max(r.retained) filter (where r.label='QA-A')
          > max(r.retained) filter (where r.label<>'QA-A')
      from jsonb_to_recordset(next_report#>'{replay,allocation}') as r(label text,available int,retained int)
    ) then raise exception 'Invalid budget or priority'; end if;
    with ranked as (
      select s,row_number() over(partition by s->>'gloss',s->>'split' order by s->>'sha256') as pos
      from jsonb_array_elements(v2) s
    ), picked as (
      select s from ranked
      left join jsonb_to_recordset(next_report#>'{replay,allocation}') r(label text, retained int)
        on r.label=s->>'gloss'
      where s->>'split'<>'train' or s->>'gloss'='QA-D' or pos<=r.retained
    )
    select array_agg(s->>'sha256' order by s->>'sha256' desc),
      jsonb_agg(s order by s->>'sha256' desc) into hashes,expected from picked;
    if (select encode(sha256(convert_to(string_agg(s->>'sha256','' order by s->>'sha256'),'UTF8')),'hex')
        from jsonb_array_elements(expected) s where s->>'split'='train')
       is distinct from next_report#>>'{replay,selection_sha256}'
    then raise exception 'Selected rows do not match the rehearsal fingerprint'; end if;
"""

# The inherited round trip already compares the full stored reports to the
# originals, checks both ONNX files byte for byte and verifies account isolation.
RESULT = """
select 'ok' as outcome,current_setting('qa.rejected')::int as rejected_reports,
  current_setting('qa.memory_rows')::int as selected_rows,
  p.metrics->'active'->>'policy' as priority_policy,
  c.metrics->'replay'->>'policy' as memory_policy,
  c.metrics->'replay'->'allocation' as allocation,
  c.metrics->'active'->'classes' as next_priorities
from public.studio_nn_jobs p join public.studio_nn_jobs c on c.parent_id=p.id
where p.id=current_setting('qa.parent')::uuid and c.id=current_setting('qa.child')::uuid;
reset role;
rollback;
"""


def render(parent, child):
    sql = controlled_fixture(render_incremental(parent, child))
    sql, boundary, _ = sql.partition("reset role;\n-- Withdraw exactly one assessment")
    if not boundary:
        raise ValueError("Unexpected withdrawal section")
    start = sql.index("    -- Probe a non-contiguous batch backwards.")
    end = sql.index("    if cardinality(hashes)<>28", start)
    sql = sql[:start] + SELECTION + sql[end:] + RESULT
    return replace_once(sql, "  if memory_mode then\n    if not (next_report",
                        "  if memory_mode is not true then raise exception 'Replay required'; end if;\n"
                        "  if memory_mode then\n    if not (next_report")


def checked(sql):
    if (len(sql.encode("utf-8")) > 1_950_000
            or sql.count("begin;") != 1 or sql.count("rollback;") != 1
            or not sql.rstrip().endswith("rollback;")
            or re.search(r"\b(commit|delete|update|truncate|alter|drop)\b", sql, re.I)):
        raise ValueError("Expected a single rollback-only QA transaction")
    return sql


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("fixture")
    replay = sub.add_parser("render")
    replay.add_argument("parent", type=Path)
    replay.add_argument("child", type=Path)
    args = parser.parse_args()
    if args.action == "fixture":
        script = controlled_fixture(Path(__file__).with_name("incremental_fixture.sql").read_text(encoding="utf-8"))
    else:
        script = render(args.parent, args.child)
    sys.stdout.write(checked(script))
