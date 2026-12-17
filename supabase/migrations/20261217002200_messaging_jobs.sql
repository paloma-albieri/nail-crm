-- Webhook inbox and outbound job table (ADR-0004). Service role only; claimed with FOR UPDATE SKIP LOCKED.

create type public.webhook_processing_status as enum ('received', 'processing', 'processed', 'failed', 'dead_letter', 'ignored');
create type public.job_status as enum ('scheduled', 'running', 'succeeded', 'failed', 'dead_letter', 'cancelled');

create table public.webhook_events (
  id                    uuid primary key default gen_random_uuid(),
  provider              public.channel_type not null,
  external_event_id     text not null check (char_length(external_event_id) between 1 and 300),
  channel_connection_id uuid references public.channel_connections (id) on delete set null,
  payload               jsonb not null,
  signature_valid       boolean not null,
  received_at           timestamptz not null default now(),
  processing_status     public.webhook_processing_status not null default 'received',
  processed_at          timestamptz,
  attempts              integer not null default 0,
  run_after             timestamptz not null default now(),
  locked_until          timestamptz,
  last_error            text check (last_error is null or char_length(last_error) <= 200),
  constraint webhook_events_unique unique (provider, external_event_id)
);
comment on table public.webhook_events is
  'Raw provider events stored before acknowledging (dedupe by provider id). Retention 30 days. Service role only.';
create index webhook_events_pending_idx on public.webhook_events (run_after)
  where processing_status in ('received', 'failed');
create index webhook_events_received_idx on public.webhook_events (received_at);

create table public.outbound_message_jobs (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null references public.workspaces (id) on delete cascade,
  conversation_id       uuid not null,
  message_id            uuid not null references public.messages (id) on delete cascade,
  channel_connection_id uuid not null references public.channel_connections (id) on delete cascade,
  idempotency_key       text not null check (char_length(idempotency_key) between 8 and 200),
  status                public.job_status not null default 'scheduled',
  run_after             timestamptz not null default now(),
  attempts              integer not null default 0,
  max_attempts          integer not null default 5 check (max_attempts between 1 and 10),
  last_error            text check (last_error is null or char_length(last_error) <= 200),
  locked_by             text,
  locked_until          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint outbound_jobs_idempotency unique (workspace_id, idempotency_key),
  constraint outbound_jobs_conversation_fk foreign key (workspace_id, conversation_id)
    references public.conversations (workspace_id, id) on delete cascade
);
comment on table public.outbound_message_jobs is 'Outbound sends with retries and dead-letter. Service role only.';
create index outbound_jobs_due_idx on public.outbound_message_jobs (run_after) where status in ('scheduled', 'failed');

create trigger outbound_message_jobs_set_updated_at before update on public.outbound_message_jobs
  for each row execute function public.set_updated_at();

alter table public.webhook_events enable row level security;
alter table public.webhook_events force row level security;
alter table public.outbound_message_jobs enable row level security;
alter table public.outbound_message_jobs force row level security;
-- No policies and no grants: only the service role (which bypasses RLS) touches these tables.
revoke all on public.webhook_events, public.outbound_message_jobs from anon, authenticated;

-- Backoff for attempt n (1-based): 1m, 5m, 15m, 1h, 6h (docs/MESSAGING_INTEGRATIONS.md §4).
create or replace function public._retry_delay(p_attempt integer)
returns interval
language sql
immutable
set search_path = ''
as $$
  select (array['1 minute', '5 minutes', '15 minutes', '1 hour', '6 hours']::interval[])[least(greatest(p_attempt, 1), 5)];
$$;

create or replace function public.claim_webhook_events(p_limit integer default 20)
returns setof public.webhook_events
language sql
set search_path = ''
as $$
  update public.webhook_events w
     set processing_status = 'processing', attempts = w.attempts + 1, locked_until = now() + interval '2 minutes'
   where w.id in (
     select id from public.webhook_events
      where (processing_status in ('received', 'failed') and run_after <= now())
         or (processing_status = 'processing' and locked_until < now())
      order by received_at
      limit greatest(1, least(p_limit, 100))
      for update skip locked)
  returning w.*;
$$;

create or replace function public.finish_webhook_event(p_id uuid, p_ok boolean, p_error text default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_attempts integer;
begin
  select attempts into v_attempts from public.webhook_events where id = p_id for update;
  if p_ok then
    update public.webhook_events
       set processing_status = 'processed', processed_at = now(), locked_until = null, last_error = null
     where id = p_id;
  else
    update public.webhook_events
       set processing_status = case when v_attempts >= 5 then 'dead_letter' else 'failed' end::public.webhook_processing_status,
           run_after = now() + public._retry_delay(v_attempts), locked_until = null, last_error = left(p_error, 200)
     where id = p_id;
  end if;
end;
$$;

create or replace function public.claim_outbound_jobs(p_worker text, p_limit integer default 20)
returns setof public.outbound_message_jobs
language sql
set search_path = ''
as $$
  update public.outbound_message_jobs j
     set status = 'running', attempts = j.attempts + 1, locked_by = p_worker,
         locked_until = now() + interval '2 minutes'
   where j.id in (
     select id from public.outbound_message_jobs
      where (status in ('scheduled', 'failed') and run_after <= now())
         or (status = 'running' and locked_until < now())
      order by run_after
      limit greatest(1, least(p_limit, 100))
      for update skip locked)
  returning j.*;
$$;

create or replace function public.purge_old_webhook_events()
returns integer
language sql
set search_path = ''
as $$
  with d as (delete from public.webhook_events where received_at < now() - interval '30 days' returning 1)
  select count(*)::integer from d;
$$;

revoke all on function public._retry_delay(integer) from public, anon, authenticated;
revoke all on function public.claim_webhook_events(integer) from public, anon, authenticated;
revoke all on function public.finish_webhook_event(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.claim_outbound_jobs(text, integer) from public, anon, authenticated;
revoke all on function public.purge_old_webhook_events() from public, anon, authenticated;
grant execute on function public.claim_webhook_events(integer) to service_role;
grant execute on function public.finish_webhook_event(uuid, boolean, text) to service_role;
grant execute on function public.claim_outbound_jobs(text, integer) to service_role;
grant execute on function public.purge_old_webhook_events() to service_role;
