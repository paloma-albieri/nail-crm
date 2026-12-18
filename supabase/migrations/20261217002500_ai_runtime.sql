-- AI receptionist runtime: turn jobs, runs, tool actions, approval requests and usage metering (Phase 6, P6-03).
-- See docs/AI_ARCHITECTURE.md §3, §7, §11. Users read under RLS; every write goes through service-role workers or
-- the RPCs in the next migration.

create type public.ai_run_mode as enum ('live', 'playground');
create type public.ai_run_status as enum ('running', 'replied', 'drafted', 'handed_off', 'skipped', 'dropped', 'failed');
create type public.ai_action_decision as enum ('executed', 'denied', 'needs_approval', 'failed');
create type public.approval_status as enum ('pending', 'approved', 'rejected', 'expired', 'cancelled');

alter table public.conversations
  add column ai_lock_run_id    uuid,
  add column ai_lock_expires_at timestamptz,
  add column ai_draft_run_id   uuid;
comment on column public.conversations.ai_lock_run_id is 'Run currently generating a reply (one at a time per conversation).';
comment on column public.conversations.ai_draft_run_id is 'Latest AI draft waiting for the professional (draft_only mode).';

create table public.ai_runs (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete cascade,
  conversation_id     uuid,
  trigger_message_id  uuid,
  mode                public.ai_run_mode not null,
  settings_version_id uuid,
  provider            text not null check (char_length(provider) <= 40),
  model               text check (model is null or char_length(model) <= 100),
  status              public.ai_run_status not null default 'running',
  autonomy_mode       public.ai_autonomy_mode,
  input_tokens        integer not null default 0 check (input_tokens >= 0),
  output_tokens       integer not null default 0 check (output_tokens >= 0),
  tool_calls          integer not null default 0 check (tool_calls >= 0),
  latency_ms          integer check (latency_ms is null or latency_ms >= 0),
  error_code          text check (error_code is null or char_length(error_code) <= 100),
  handoff_reason      text check (handoff_reason is null or char_length(handoff_reason) <= 60),
  prompt_hash         text check (prompt_hash is null or char_length(prompt_hash) <= 128),
  context_memory_ids  uuid[] not null default '{}',
  -- Draft text for draft_only mode; null otherwise. Client data: never log it.
  draft_reply         text check (draft_reply is null or char_length(draft_reply) <= 4096),
  created_at          timestamptz not null default clock_timestamp(),
  finished_at         timestamptz,
  constraint ai_runs_ws_id_unique unique (workspace_id, id),
  constraint ai_runs_conversation_fk foreign key (workspace_id, conversation_id)
    references public.conversations (workspace_id, id) on delete cascade,
  constraint ai_runs_live_has_conversation check (mode = 'playground' or conversation_id is not null)
);
comment on table public.ai_runs is 'One AI turn. Detail retained 90 days (purge job). No prompts stored, only a hash.';
create index ai_runs_conversation_idx on public.ai_runs (workspace_id, conversation_id, created_at desc);
create index ai_runs_created_idx on public.ai_runs (created_at);

alter table public.messages add column ai_run_id uuid;
alter table public.messages
  add constraint messages_ai_run_fk foreign key (workspace_id, ai_run_id)
    references public.ai_runs (workspace_id, id) on delete set null (ai_run_id);

create table public.ai_actions (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  ai_run_id       uuid not null,
  tool_name       text not null check (char_length(tool_name) <= 60),
  -- Redacted arguments: ids, dates and codes only (no free text from the client).
  arguments       jsonb not null default '{}'::jsonb check (pg_column_size(arguments) <= 4096),
  decision        public.ai_action_decision not null,
  result_code     text check (result_code is null or char_length(result_code) <= 60),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 200),
  created_at      timestamptz not null default clock_timestamp(),
  constraint ai_actions_run_fk foreign key (workspace_id, ai_run_id)
    references public.ai_runs (workspace_id, id) on delete cascade,
  constraint ai_actions_idempotency unique (workspace_id, idempotency_key)
);
comment on table public.ai_actions is 'Tool calls of a run with the server decision. Retained with ai_runs.';
create index ai_actions_run_idx on public.ai_actions (ai_run_id);

create table public.approval_requests (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  ai_run_id        uuid,
  conversation_id  uuid,
  client_id        uuid not null,
  action           text not null check (action in ('create_appointment', 'cancel_appointment', 'manual_quote')),
  appointment_id   uuid,
  proposed_payload jsonb not null default '{}'::jsonb check (pg_column_size(proposed_payload) <= 4096),
  status           public.approval_status not null default 'pending',
  decided_by       uuid references auth.users (id) on delete set null,
  decided_at       timestamptz,
  expires_at       timestamptz not null default now() + interval '48 hours',
  created_at       timestamptz not null default now(),
  constraint approval_requests_run_fk foreign key (workspace_id, ai_run_id)
    references public.ai_runs (workspace_id, id) on delete set null (ai_run_id),
  constraint approval_requests_conversation_fk foreign key (workspace_id, conversation_id)
    references public.conversations (workspace_id, id) on delete set null (conversation_id),
  constraint approval_requests_client_fk foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id) on delete cascade,
  constraint approval_requests_appointment_fk foreign key (workspace_id, appointment_id)
    references public.appointments (workspace_id, id) on delete cascade,
  constraint approval_requests_decided check (status in ('pending', 'expired') or decided_at is not null)
);
comment on table public.approval_requests is 'Critical AI actions waiting for the professional (supervised mode, business-rule gates).';
create index approval_requests_pending_idx on public.approval_requests (workspace_id, created_at desc) where status = 'pending';
create unique index approval_requests_one_pending_per_appointment
  on public.approval_requests (appointment_id, action) where status = 'pending' and appointment_id is not null;

create table public.usage_events (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  metric          text not null check (metric in ('ai_requests', 'ai_input_tokens', 'ai_output_tokens')),
  quantity        bigint not null check (quantity >= 0),
  occurred_at     timestamptz not null default now(),
  source_ref      uuid,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 200),
  constraint usage_events_idempotency unique (workspace_id, idempotency_key)
);
comment on table public.usage_events is 'Metering for quotas and billing (Phase 8). Append-only.';
create index usage_events_ws_metric_idx on public.usage_events (workspace_id, metric, occurred_at);
create trigger usage_events_append_only before update or delete on public.usage_events
  for each row execute function public.prevent_mutation();

create table public.ai_turn_jobs (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete cascade,
  conversation_id    uuid not null,
  trigger_message_id uuid not null,
  status             public.job_status not null default 'scheduled',
  run_after          timestamptz not null default now(),
  attempts           integer not null default 0,
  max_attempts       integer not null default 2 check (max_attempts between 1 and 5),
  last_error         text check (last_error is null or char_length(last_error) <= 200),
  locked_by          text,
  locked_until       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint ai_turn_jobs_conversation_fk foreign key (workspace_id, conversation_id)
    references public.conversations (workspace_id, id) on delete cascade
);
comment on table public.ai_turn_jobs is
  'Pending AI turns. One scheduled job per conversation; new client messages push run_after (debounce). Service role only.';
create unique index ai_turn_jobs_one_scheduled on public.ai_turn_jobs (conversation_id) where status = 'scheduled';
create index ai_turn_jobs_due_idx on public.ai_turn_jobs (run_after) where status in ('scheduled', 'failed');
create trigger ai_turn_jobs_set_updated_at before update on public.ai_turn_jobs
  for each row execute function public.set_updated_at();

alter table public.ai_runs enable row level security;
alter table public.ai_runs force row level security;
alter table public.ai_actions enable row level security;
alter table public.ai_actions force row level security;
alter table public.approval_requests enable row level security;
alter table public.approval_requests force row level security;
alter table public.usage_events enable row level security;
alter table public.usage_events force row level security;
alter table public.ai_turn_jobs enable row level security;
alter table public.ai_turn_jobs force row level security;

create policy ai_runs_select_member on public.ai_runs for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy ai_actions_select_member on public.ai_actions for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy approval_requests_select_member on public.approval_requests for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy usage_events_select_member on public.usage_events for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
-- ai_turn_jobs: no policies (service role only).

revoke all on public.ai_runs, public.ai_actions, public.approval_requests, public.usage_events, public.ai_turn_jobs
  from anon, authenticated;
grant select on public.ai_runs, public.ai_actions, public.approval_requests, public.usage_events to authenticated;
