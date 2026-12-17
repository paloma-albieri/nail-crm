-- Business settings and appointment policies, 1:1 with workspaces (Phase 2, P2-02).
-- See docs/DATABASE_SCHEMA.md §3.1, docs/SCHEDULING_ENGINE.md §2.

create table public.business_settings (
  workspace_id             uuid primary key references public.workspaces (id) on delete cascade,
  description              text check (description is null or char_length(description) <= 1000),
  address                  jsonb not null default '{}'::jsonb
                             check (jsonb_typeof(address) = 'object' and pg_column_size(address) <= 2048),
  min_lead_minutes         integer not null default 120 check (min_lead_minutes between 0 and 10080),
  max_lead_days            integer not null default 60 check (max_lead_days between 1 and 365),
  slot_granularity_minutes integer not null default 15 check (slot_granularity_minutes in (5, 10, 15, 20, 30, 60)),
  pending_hold_minutes     integer not null default 120 check (pending_hold_minutes between 10 and 2880),
  auto_confirm             boolean not null default false,
  cancellation_policy      jsonb not null default '{"min_notice_hours": 24}'::jsonb
                             check (
                               jsonb_typeof(cancellation_policy -> 'min_notice_hours') = 'number'
                               and (cancellation_policy ->> 'min_notice_hours')::numeric between 0 and 168
                             ),
  reschedule_policy        jsonb not null default '{"min_notice_hours": 24}'::jsonb
                             check (
                               jsonb_typeof(reschedule_policy -> 'min_notice_hours') = 'number'
                               and (reschedule_policy ->> 'min_notice_hours')::numeric between 0 and 168
                             ),
  enabled_payment_methods  text[] not null default '{}',
  version                  integer not null default 1,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
comment on table public.business_settings is
  'Per-workspace business profile and booking policies. Created by create_workspace(); updated with optimistic concurrency (version).';
comment on column public.business_settings.min_lead_minutes is 'Minimum notice for AI/client bookings (BR-036).';
comment on column public.business_settings.pending_hold_minutes is 'How long requested/pending appointments hold the slot (BR-037).';
comment on column public.business_settings.auto_confirm is 'When false, AI bookings for new clients need manual approval.';

create trigger business_settings_set_updated_at before update on public.business_settings
  for each row execute function public.set_updated_at();
create trigger business_settings_bump_version before update on public.business_settings
  for each row execute function public.bump_version();
create trigger business_settings_audit_update after update on public.business_settings
  for each row execute function public.audit_row_update('workspace_id');

alter table public.business_settings enable row level security;
alter table public.business_settings force row level security;

create policy business_settings_select_member on public.business_settings for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy business_settings_update_owner on public.business_settings for update to authenticated
  using ((select public.can_write_workspace(workspace_id)))
  with check ((select public.can_write_workspace(workspace_id)));

revoke all on public.business_settings from anon, authenticated;
grant select on public.business_settings to authenticated;
grant update (description, address, min_lead_minutes, max_lead_days, slot_granularity_minutes, pending_hold_minutes,
  auto_confirm, cancellation_policy, reschedule_policy) on public.business_settings to authenticated;
