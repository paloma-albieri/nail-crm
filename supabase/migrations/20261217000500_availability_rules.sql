-- Weekly working hours (Phase 2, P2-03; consumed by the Scheduling Engine in Phase 3).
-- See docs/DATABASE_SCHEMA.md §3.3 and docs/SCHEDULING_ENGINE.md §2.

create table public.availability_rules (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  weekday      smallint not null check (weekday between 0 and 6),
  start_time   time not null,
  end_time     time not null,
  valid_from   date,
  valid_to     date,
  minutes      int4range generated always as (
                 -- least/greatest keep the expression valid so the time-order CHECK reports bad input (23514).
                 int4range(
                   least(extract(hour from start_time) * 60 + extract(minute from start_time),
                         extract(hour from end_time) * 60 + extract(minute from end_time))::integer,
                   greatest(extract(hour from start_time) * 60 + extract(minute from start_time),
                            extract(hour from end_time) * 60 + extract(minute from end_time))::integer
                 )
               ) stored,
  validity     daterange generated always as (
                 daterange(coalesce(valid_from, '-infinity'::date), coalesce(valid_to, 'infinity'::date), '[]')
               ) stored,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint availability_rules_time_order check (start_time < end_time),
  constraint availability_rules_validity_order check (valid_from is null or valid_to is null or valid_from <= valid_to),
  constraint availability_rules_workspace_id_id_key unique (workspace_id, id),
  constraint availability_rules_no_overlap exclude using gist (
    workspace_id with =, weekday with =, minutes with &&, validity with &&
  )
);
comment on table public.availability_rules is
  'Working hours per weekday (0 = Sunday) in the workspace timezone (local time). Overlaps are rejected by the database.';

create trigger availability_rules_set_updated_at before update on public.availability_rules
  for each row execute function public.set_updated_at();

alter table public.availability_rules enable row level security;
alter table public.availability_rules force row level security;

create policy availability_rules_select_member on public.availability_rules for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));

-- Writes only through set_availability_rules() (atomic replace + audit).
revoke all on public.availability_rules from anon, authenticated;
grant select on public.availability_rules to authenticated;

-- ---------------------------------------------------------------------------
-- set_availability_rules: atomically replaces the weekly working hours.
-- p_rules: [{ "weekday": 1, "start_time": "09:00", "end_time": "18:00" }, ...]
-- ---------------------------------------------------------------------------
create or replace function public.set_availability_rules(p_workspace_id uuid, p_rules jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rules) <> 'array' or jsonb_array_length(p_rules) > 28 then
    raise exception 'invalid rules payload' using errcode = '22023';
  end if;

  delete from public.availability_rules where workspace_id = p_workspace_id;

  insert into public.availability_rules (workspace_id, weekday, start_time, end_time)
  select p_workspace_id, r.weekday, r.start_time, r.end_time
    from jsonb_to_recordset(p_rules) as r(weekday smallint, start_time time, end_time time);
  get diagnostics v_count = row_count;

  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (p_workspace_id, 'user', auth.uid(), 'availability_rules.replaced', 'workspace', p_workspace_id,
          jsonb_build_object('rules', v_count));
  return v_count;
end;
$$;
comment on function public.set_availability_rules(uuid, jsonb) is
  'Owner-only atomic replacement of working hours. Overlapping intervals fail with exclusion_violation (23P01).';
revoke all on function public.set_availability_rules(uuid, jsonb) from public, anon;
grant execute on function public.set_availability_rules(uuid, jsonb) to authenticated;
