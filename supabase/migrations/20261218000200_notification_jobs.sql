-- Phase 7: notification jobs (one per automation × appointment occurrence) and append-only execution logs.

create type public.notification_status as enum
  ('scheduled', 'processing', 'sent', 'skipped', 'cancelled', 'failed', 'dead_letter');

create table public.notification_jobs (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete cascade,
  rule_key            public.automation_key not null,
  appointment_id      uuid not null,
  client_id           uuid not null,
  -- {ruleKey}:{offset}:{appointmentId}:{appointmentVersion} — the same occurrence can never be scheduled twice.
  dedupe_key          text not null check (char_length(dedupe_key) between 8 and 200),
  status              public.notification_status not null default 'scheduled',
  run_at              timestamptz not null,
  -- Tolerance: a job claimed after this instant is skipped (never a late or past reminder).
  not_after           timestamptz not null,
  appointment_version integer not null,
  -- Revalidation key: rescheduling creates a new appointment, so a changed start means the job is stale.
  appointment_start_at timestamptz not null,
  attempts            integer not null default 0,
  max_attempts        integer not null default 3 check (max_attempts between 1 and 10),
  locked_by           text,
  locked_until        timestamptz,
  skip_reason         text check (skip_reason is null or skip_reason ~ '^[a-z_]{1,60}$'),
  last_error          text check (last_error is null or char_length(last_error) <= 200),
  message_id          uuid references public.messages (id) on delete set null,
  channel             public.channel_type,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint notification_jobs_dedupe unique (workspace_id, dedupe_key),
  constraint notification_jobs_window check (not_after >= run_at),
  constraint notification_jobs_appointment_fk foreign key (workspace_id, appointment_id)
    references public.appointments (workspace_id, id) on delete cascade deferrable initially deferred,
  constraint notification_jobs_client_fk foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id) on delete cascade deferrable initially deferred
);
comment on table public.notification_jobs is
  'Scheduled automation messages. Written by triggers and service-role workers only; members can read.';
create index notification_jobs_due_idx on public.notification_jobs (run_at) where status in ('scheduled', 'failed');
create index notification_jobs_appointment_idx on public.notification_jobs (workspace_id, appointment_id);
create index notification_jobs_workspace_idx on public.notification_jobs (workspace_id, status, run_at);

create trigger notification_jobs_set_updated_at before update on public.notification_jobs
  for each row execute function public.set_updated_at();

create table public.automation_execution_logs (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete cascade,
  notification_job_id uuid not null references public.notification_jobs (id) on delete cascade,
  rule_key            public.automation_key not null,
  outcome             text not null check (outcome in ('sent', 'skipped', 'cancelled', 'failed', 'dead_letter')),
  reason              text check (reason is null or reason ~ '^[A-Za-z0-9_]{1,80}$'),
  channel             public.channel_type,
  created_at          timestamptz not null default now()
);
comment on table public.automation_execution_logs is
  'Append-only outcome log (codes only, never message text). Retention 180 days (purge_automation_history).';
create index automation_logs_workspace_idx on public.automation_execution_logs (workspace_id, created_at desc);

-- Append-only: no updates. Deletes only by cascade (client erasure, workspace deletion) or the retention purge.
create trigger automation_execution_logs_append_only before update on public.automation_execution_logs
  for each row execute function public.prevent_mutation();

alter table public.notification_jobs enable row level security;
alter table public.notification_jobs force row level security;
alter table public.automation_execution_logs enable row level security;
alter table public.automation_execution_logs force row level security;

create policy notification_jobs_select_member on public.notification_jobs for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy automation_logs_select_member on public.automation_execution_logs for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));

revoke all on public.notification_jobs, public.automation_execution_logs from anon, authenticated;
grant select on public.notification_jobs, public.automation_execution_logs to authenticated;
