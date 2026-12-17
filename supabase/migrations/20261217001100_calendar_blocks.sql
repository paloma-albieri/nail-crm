-- Calendar blocks: holidays, days off, breaks, manual blocks (Phase 3, P3-03). See docs/SCHEDULING_ENGINE.md §2.

create type public.block_kind as enum ('holiday', 'day_off', 'break', 'manual');

create table public.calendar_blocks (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind         public.block_kind not null default 'manual',
  period       tstzrange not null check (not isempty(period) and lower_inc(period) and not upper_inc(period)
                                         and lower(period) is not null and upper(period) is not null),
  reason       text check (reason is null or char_length(reason) <= 200),
  created_at   timestamptz not null default now(),
  constraint calendar_blocks_workspace_id_id_key unique (workspace_id, id)
);
create index calendar_blocks_period_idx on public.calendar_blocks using gist (workspace_id, period);
comment on table public.calendar_blocks is 'Periods when the professional does not take appointments. Written via create_calendar_block().';

alter table public.calendar_blocks enable row level security;
alter table public.calendar_blocks force row level security;
create policy calendar_blocks_select_member on public.calendar_blocks for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy calendar_blocks_delete_owner on public.calendar_blocks for delete to authenticated
  using ((select public.can_write_workspace(workspace_id)));

revoke all on public.calendar_blocks from anon, authenticated;
grant select, delete on public.calendar_blocks to authenticated;
