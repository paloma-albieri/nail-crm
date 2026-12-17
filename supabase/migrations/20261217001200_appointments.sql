-- Appointments, items, status history and the domain events outbox (Phase 3, P3-04).
-- See docs/DATABASE_SCHEMA.md §3.4 and §4, docs/SCHEDULING_ENGINE.md §5–§8, BR-030..BR-039.

create type public.appointment_status as enum
  ('requested', 'pending_approval', 'confirmed', 'completed', 'cancelled', 'no_show', 'rejected', 'expired');
create type public.attendance_status as enum ('not_requested', 'requested', 'confirmed', 'declined', 'no_response');
create type public.appointment_source as enum ('professional', 'ai', 'client_link', 'import');
create type public.item_type as enum ('service', 'addon');
create type public.status_actor as enum ('professional', 'ai', 'system', 'client');

create table public.appointments (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null references public.workspaces (id) on delete cascade,
  client_id              uuid not null,
  source                 public.appointment_source not null,
  status                 public.appointment_status not null,
  attendance_status      public.attendance_status not null default 'not_requested',
  start_at               timestamptz not null,
  end_at                 timestamptz not null,
  blocked_until          timestamptz not null,
  -- [start, end + buffer): the time this appointment occupies in the calendar.
  slot                   tstzrange generated always as (tstzrange(start_at, blocked_until, '[)')) stored,
  blocks_time            boolean generated always as (status in ('requested', 'pending_approval', 'confirmed')) stored,
  hold_expires_at        timestamptz,
  total_price_minor      bigint check (total_price_minor is null or total_price_minor >= 0),
  currency               char(3) not null,
  price_is_estimate      boolean not null default false,
  total_duration_minutes integer not null check (total_duration_minutes between 5 and 1440),
  buffer_minutes         integer not null default 0 check (buffer_minutes between 0 and 240),
  notes                  text check (notes is null or char_length(notes) <= 1000),
  cancel_reason          text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  rescheduled_from_id    uuid,
  idempotency_key        text not null check (char_length(idempotency_key) between 8 and 100),
  created_by             uuid,
  version                integer not null default 1,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint appointments_workspace_id_id_key unique (workspace_id, id),
  constraint appointments_idempotency_key unique (workspace_id, idempotency_key),
  constraint appointments_client_fk foreign key (workspace_id, client_id) references public.clients (workspace_id, id)
    deferrable initially deferred,
  -- Deferred so deleting a workspace (account deletion, BR-111) can cascade through clients, catalog and appointments.
  constraint appointments_rescheduled_from_fk foreign key (workspace_id, rescheduled_from_id)
    references public.appointments (workspace_id, id) deferrable initially deferred,
  constraint appointments_time_order check (end_at > start_at and blocked_until >= end_at),
  constraint appointments_hold_required check (
    status not in ('requested', 'pending_approval') or hold_expires_at is not null
  ),
  -- BR-030: the database, not the application, prevents double booking.
  constraint appointments_no_overlap exclude using gist (workspace_id with =, slot with &&) where (blocks_time)
);
create index appointments_workspace_start_idx on public.appointments (workspace_id, start_at);
create index appointments_client_idx on public.appointments (workspace_id, client_id, start_at desc);
create index appointments_holds_idx on public.appointments (hold_expires_at) where blocks_time and hold_expires_at is not null;
comment on table public.appointments is
  'Appointments. Created/changed only through book_appointment / transition_appointment / reschedule_appointment.';

create trigger appointments_set_updated_at before update on public.appointments
  for each row execute function public.set_updated_at();
create trigger appointments_bump_version before update on public.appointments
  for each row execute function public.bump_version();

create table public.appointment_items (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null,
  appointment_id   uuid not null,
  item_type        public.item_type not null,
  service_id       uuid,
  addon_id         uuid,
  name_snapshot    jsonb not null,
  price_minor      bigint,
  duration_minutes integer not null,
  buffer_minutes   integer not null default 0,
  position         integer not null,
  constraint appointment_items_appointment_fk foreign key (workspace_id, appointment_id)
    references public.appointments (workspace_id, id) on delete cascade,
  constraint appointment_items_service_fk foreign key (workspace_id, service_id) references public.services (workspace_id, id)
    deferrable initially deferred,
  constraint appointment_items_addon_fk foreign key (workspace_id, addon_id) references public.service_addons (workspace_id, id)
    deferrable initially deferred,
  constraint appointment_items_type_match check (
    (item_type = 'service' and service_id is not null and addon_id is null)
    or (item_type = 'addon' and addon_id is not null and service_id is null)
  )
);
create index appointment_items_appointment_idx on public.appointment_items (appointment_id, position);
comment on table public.appointment_items is 'Snapshot of name, price and duration at booking time (BR-023).';

create table public.appointment_status_history (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  appointment_id uuid not null,
  from_status    public.appointment_status,
  to_status      public.appointment_status not null,
  actor_type     public.status_actor not null,
  actor_id       uuid,
  reason         text check (reason is null or char_length(reason) <= 300),
  occurred_at    timestamptz not null default now(),
  constraint appointment_status_history_appointment_fk foreign key (workspace_id, appointment_id)
    references public.appointments (workspace_id, id) on delete cascade
);
create index appointment_status_history_appointment_idx on public.appointment_status_history (appointment_id, occurred_at);
create trigger appointment_status_history_append_only before update or delete on public.appointment_status_history
  for each row when (pg_trigger_depth() = 0) execute function public.prevent_mutation();

-- Transactional outbox (consumed by automations, finance and the inbox in later phases).
create table public.domain_events (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  type           text not null check (type ~ '^[a-z_]+\.[a-z_]+$'),
  aggregate_type text not null,
  aggregate_id   uuid not null,
  payload        jsonb not null default '{}'::jsonb,
  occurred_at    timestamptz not null default now(),
  processed_at   timestamptz
);
create index domain_events_unprocessed_idx on public.domain_events (occurred_at) where processed_at is null;
comment on table public.domain_events is 'Outbox written in the same transaction as the change. No personal data in payload.';

alter table public.appointments enable row level security;
alter table public.appointments force row level security;
alter table public.appointment_items enable row level security;
alter table public.appointment_items force row level security;
alter table public.appointment_status_history enable row level security;
alter table public.appointment_status_history force row level security;
alter table public.domain_events enable row level security;
alter table public.domain_events force row level security;

create policy appointments_select_member on public.appointments for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy appointment_items_select_member on public.appointment_items for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy appointment_status_history_select_member on public.appointment_status_history for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
-- domain_events: no policy for authenticated → invisible; workers use the service role.

revoke all on public.appointments, public.appointment_items, public.appointment_status_history, public.domain_events
  from anon, authenticated;
grant select on public.appointments, public.appointment_items, public.appointment_status_history to authenticated;
