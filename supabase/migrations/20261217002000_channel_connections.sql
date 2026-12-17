-- Channel connections (Phase 5). Each professional connects her own accounts (D-06, ADR-0006).
-- Credentials are AES-256-GCM ciphertext produced by the app (ADR-0008); users can never read them back.
-- See docs/DATABASE_SCHEMA.md §3.4 and docs/MESSAGING_INTEGRATIONS.md.

create type public.connection_status as enum ('pending', 'connected', 'degraded', 'disconnected', 'revoked');

create table public.channel_connections (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null references public.workspaces (id) on delete cascade,
  channel                public.channel_type not null,
  status                 public.connection_status not null default 'pending',
  -- WhatsApp phone number id / Instagram account id / LINE bot user id (webhook `destination`) / sandbox id.
  external_account_id    text not null check (char_length(btrim(external_account_id)) between 1 and 200),
  display_handle         text check (display_handle is null or char_length(display_handle) <= 120),
  credentials_ciphertext bytea,
  credentials_key_id     text,
  scopes                 text[] not null default '{}',
  -- LINE push quota (messages/month) as reported by the provider; null = unknown/not applicable.
  monthly_quota          integer check (monthly_quota is null or monthly_quota >= 0),
  quota_used             integer check (quota_used is null or quota_used >= 0),
  last_health_check_at   timestamptz,
  last_error             text check (last_error is null or char_length(last_error) <= 200),
  connected_by           uuid references auth.users (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint channel_connections_credentials_pair
    check ((credentials_ciphertext is null) = (credentials_key_id is null)),
  -- One provider account belongs to exactly one workspace (global uniqueness).
  constraint channel_connections_account_unique unique (channel, external_account_id),
  constraint channel_connections_ws_id_unique unique (workspace_id, id)
);
comment on table public.channel_connections is
  'A professional''s own channel account. credentials_ciphertext is never granted to users; workers decrypt it.';
comment on column public.channel_connections.last_error is 'Stable error code only, never provider payloads or tokens.';
-- MVP: one live connection per channel per workspace.
create unique index channel_connections_one_per_channel
  on public.channel_connections (workspace_id, channel) where status not in ('disconnected', 'revoked');

create trigger channel_connections_set_updated_at before update on public.channel_connections
  for each row execute function public.set_updated_at();

alter table public.channel_connections enable row level security;
alter table public.channel_connections force row level security;
create policy channel_connections_select on public.channel_connections for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
revoke all on public.channel_connections from anon, authenticated;
-- Column-level grant: everything except the credentials.
grant select (id, workspace_id, channel, status, external_account_id, display_handle, credentials_key_id, scopes,
              monthly_quota, quota_used, last_health_check_at, last_error, connected_by, created_at, updated_at)
  on public.channel_connections to authenticated;
-- Writes go through server code with the service role (credentials are encrypted in the app) or the RPCs below.

-- Identities created by webhooks point at their connection.
alter table public.client_identities
  add constraint client_identities_connection_fk foreign key (workspace_id, channel_connection_id)
    references public.channel_connections (workspace_id, id) on delete set null (channel_connection_id);

-- The professional disconnects a channel: credentials are wiped, history is kept.
create or replace function public.disconnect_channel(p_connection_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  select workspace_id into v_ws from public.channel_connections where id = p_connection_id for update;
  if v_ws is null or not public.can_write_workspace(v_ws) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  update public.channel_connections
     set status = 'disconnected', credentials_ciphertext = null, credentials_key_id = null, last_error = null
   where id = p_connection_id;
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id)
  values (v_ws, 'user', auth.uid(), 'channel.disconnected', 'channel_connection', p_connection_id);
end;
$$;
revoke all on function public.disconnect_channel(uuid) from public, anon;
grant execute on function public.disconnect_channel(uuid) to authenticated;
