-- Privacy requests and professional account deletion with a 30-day grace period (Phase 2, P2-06).
-- See docs/BUSINESS_RULES.md BR-110/BR-111, docs/PRIVACY.md and docs/DATABASE_SCHEMA.md §7.

create type public.privacy_request_subject as enum ('account', 'client');
create type public.privacy_request_type as enum ('export', 'correction', 'deletion');
create type public.privacy_request_status as enum ('received', 'verifying', 'in_progress', 'completed', 'rejected', 'cancelled');

create table public.privacy_requests (
  id            uuid primary key default gen_random_uuid(),
  subject_type  public.privacy_request_subject not null,
  type          public.privacy_request_type not null,
  status        public.privacy_request_status not null default 'received',
  user_id       uuid references auth.users (id) on delete set null,
  workspace_id  uuid references public.workspaces (id) on delete set null,
  client_id     uuid,
  requested_via text not null default 'app' check (requested_via in ('app', 'support', 'channel')),
  due_at        timestamptz,
  cancelled_at  timestamptz,
  completed_at  timestamptz,
  metadata      jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.privacy_requests is
  'Tracked privacy workflows (BR-110). Account deletion: due_at = request + 30 days (BR-111). client_id FK is added in Phase 4.';
comment on column public.privacy_requests.metadata is
  'For account deletion: workspaces affected and their previous status. Never personal data.';

create unique index privacy_requests_one_open_account_deletion
  on public.privacy_requests (user_id)
  where subject_type = 'account' and type = 'deletion' and status in ('received', 'in_progress');
create index privacy_requests_due_idx on public.privacy_requests (due_at) where status = 'in_progress';

create trigger privacy_requests_set_updated_at before update on public.privacy_requests
  for each row execute function public.set_updated_at();

alter table public.privacy_requests enable row level security;
alter table public.privacy_requests force row level security;

create policy privacy_requests_select_own on public.privacy_requests for select to authenticated
  using (subject_type = 'account' and user_id = (select auth.uid()));

revoke all on public.privacy_requests from anon, authenticated;
grant select on public.privacy_requests to authenticated;

-- ---------------------------------------------------------------------------
-- request_account_deletion: starts the grace period. Owned workspaces become read-only (pending_deletion).
-- ---------------------------------------------------------------------------
create or replace function public.request_account_deletion()
returns public.privacy_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_workspaces jsonb;
  v_row public.privacy_requests;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.privacy_requests
     where user_id = v_uid and subject_type = 'account' and type = 'deletion' and status in ('received', 'in_progress')
  ) then
    raise exception 'deletion already requested' using errcode = '23505';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'previous_status', w.status)), '[]'::jsonb)
    into v_workspaces
    from public.workspaces w
    join public.workspace_members m on m.workspace_id = w.id
   where m.user_id = v_uid and m.role = 'workspace_owner' and w.status in ('onboarding', 'active', 'suspended');

  update public.workspaces w
     set status = 'pending_deletion'
   where w.id in (select (e ->> 'id')::uuid from jsonb_array_elements(v_workspaces) e);

  insert into public.privacy_requests (subject_type, type, status, user_id, due_at, metadata)
  values ('account', 'deletion', 'in_progress', v_uid, now() + interval '30 days',
          jsonb_build_object('workspaces', v_workspaces))
  returning * into v_row;

  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  select (e ->> 'id')::uuid, 'user'::public.audit_actor_type, v_uid, 'account.deletion_requested', 'privacy_request', v_row.id,
         jsonb_build_object('due_at', v_row.due_at)
    from jsonb_array_elements(v_workspaces) e
  union all
  select null::uuid, 'user'::public.audit_actor_type, v_uid, 'account.deletion_requested', 'privacy_request', v_row.id,
         jsonb_build_object('due_at', v_row.due_at);
  return v_row;
end;
$$;
revoke all on function public.request_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;

-- ---------------------------------------------------------------------------
-- cancel_account_deletion: allowed during the grace period; restores previous workspace status.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_account_deletion()
returns public.privacy_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.privacy_requests;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  select * into v_row from public.privacy_requests
   where user_id = v_uid and subject_type = 'account' and type = 'deletion' and status = 'in_progress'
   for update;
  if not found then
    raise exception 'no pending deletion' using errcode = 'P0002';
  end if;

  update public.workspaces w
     set status = (e ->> 'previous_status')::public.workspace_status
    from jsonb_array_elements(v_row.metadata -> 'workspaces') e
   where w.id = (e ->> 'id')::uuid and w.status = 'pending_deletion';

  update public.privacy_requests set status = 'cancelled', cancelled_at = now() where id = v_row.id
  returning * into v_row;

  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  select (e ->> 'id')::uuid, 'user'::public.audit_actor_type, v_uid, 'account.deletion_cancelled', 'privacy_request', v_row.id, '{}'::jsonb
    from jsonb_array_elements(v_row.metadata -> 'workspaces') e
  union all
  select null::uuid, 'user'::public.audit_actor_type, v_uid, 'account.deletion_cancelled', 'privacy_request', v_row.id, '{}'::jsonb;
  return v_row;
end;
$$;
revoke all on function public.cancel_account_deletion() from public, anon;
grant execute on function public.cancel_account_deletion() to authenticated;

-- ---------------------------------------------------------------------------
-- purge_due_account_deletions: hard-deletes accounts whose grace period ended.
-- Service role only; wired to the maintenance worker in Phase 5 (ADR-0004).
-- Retention of billing/tax records is a legal-review item (docs/PRIVACY.md); no billing data exists yet.
-- ---------------------------------------------------------------------------
create or replace function public.purge_due_account_deletions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.privacy_requests;
  v_count integer := 0;
begin
  for v_req in
    select * from public.privacy_requests
     where subject_type = 'account' and type = 'deletion' and status = 'in_progress' and due_at <= now()
     order by due_at
     for update skip locked
  loop
    insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
    values (null, 'system', null, 'account.deleted', 'privacy_request', v_req.id,
            jsonb_build_object('workspaces', jsonb_array_length(v_req.metadata -> 'workspaces')));

    delete from public.workspaces w
     where w.id in (select (e ->> 'id')::uuid from jsonb_array_elements(v_req.metadata -> 'workspaces') e)
       and w.status = 'pending_deletion';

    update public.privacy_requests set status = 'completed', completed_at = now() where id = v_req.id;
    delete from auth.users where id = v_req.user_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.purge_due_account_deletions() from public, anon, authenticated;
grant execute on function public.purge_due_account_deletions() to service_role;

-- Hard deletion of a workspace sets audit_logs.workspace_id to null through the FK (ON DELETE SET NULL).
-- Allow that referential action while still rejecting any direct UPDATE/DELETE on the audit log.
drop trigger audit_logs_append_only on public.audit_logs;
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row when (pg_trigger_depth() = 0)
  execute function public.prevent_mutation();
