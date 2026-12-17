-- Conversations and messages (Phase 5). Users read under RLS; every write goes through RPCs
-- (manual sends) or the service role (webhooks, workers). See docs/DATABASE_SCHEMA.md §3.4.

create type public.conversation_status as enum
  ('open', 'waiting_for_customer', 'waiting_for_professional', 'resolved', 'archived');
create type public.control_mode as enum ('ai', 'human', 'paused');
create type public.message_direction as enum ('inbound', 'outbound');
create type public.message_author as enum ('client', 'professional', 'ai', 'system');
create type public.message_content_type as enum ('text', 'image', 'template', 'system', 'unsupported');
create type public.delivery_status as enum ('queued', 'sent', 'delivered', 'read', 'failed');

create table public.conversations (
  id                        uuid primary key default gen_random_uuid(),
  workspace_id              uuid not null references public.workspaces (id) on delete cascade,
  client_id                 uuid not null,
  client_identity_id        uuid not null,
  channel_connection_id     uuid not null,
  channel                   public.channel_type not null,
  status                    public.conversation_status not null default 'open',
  -- AI arrives in Phase 6; until then every conversation is handled by the professional.
  control_mode              public.control_mode not null default 'human',
  last_message_at           timestamptz,
  last_inbound_at           timestamptz,
  -- WhatsApp/Instagram free-form window (24 h after the client's last message). Null = no window concept (LINE).
  service_window_expires_at timestamptz,
  unread_count              integer not null default 0 check (unread_count >= 0),
  last_message_preview      text check (last_message_preview is null or char_length(last_message_preview) <= 120),
  taken_over_by             uuid references auth.users (id) on delete set null,
  taken_over_at             timestamptz,
  version                   integer not null default 1,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  constraint conversations_ws_id_unique unique (workspace_id, id),
  constraint conversations_client_fk foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id) on delete cascade deferrable initially deferred,
  constraint conversations_connection_fk foreign key (workspace_id, channel_connection_id)
    references public.channel_connections (workspace_id, id) on delete cascade
);
comment on table public.conversations is 'One thread per client identity and channel connection.';
create unique index conversations_one_active
  on public.conversations (channel_connection_id, client_identity_id) where status <> 'archived';
create index conversations_inbox_idx on public.conversations (workspace_id, status, last_message_at desc);
create index conversations_client_idx on public.conversations (workspace_id, client_id);
alter table public.conversations
  add constraint conversations_identity_fk foreign key (client_identity_id)
    references public.client_identities (id) on delete cascade;

create trigger conversations_set_updated_at before update on public.conversations
  for each row execute function public.set_updated_at();

create table public.messages (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null references public.workspaces (id) on delete cascade,
  conversation_id       uuid not null,
  channel_connection_id uuid not null,
  direction             public.message_direction not null,
  author_type           public.message_author not null,
  author_user_id        uuid references auth.users (id) on delete set null,
  content_type          public.message_content_type not null default 'text',
  body                  text check (body is null or char_length(body) <= 4096),
  media                 jsonb,
  provider_message_id   text check (provider_message_id is null or char_length(provider_message_id) <= 300),
  -- Null for inbound messages.
  delivery_status       public.delivery_status,
  error_code            text check (error_code is null or char_length(error_code) <= 100),
  idempotency_key       text check (idempotency_key is null or char_length(idempotency_key) between 8 and 200),
  sent_at               timestamptz,
  delivered_at          timestamptz,
  read_at               timestamptz,
  created_at            timestamptz not null default clock_timestamp(),
  constraint messages_conversation_fk foreign key (workspace_id, conversation_id)
    references public.conversations (workspace_id, id) on delete cascade,
  constraint messages_direction_status check ((direction = 'inbound') = (delivery_status is null)),
  constraint messages_direction_author check ((direction = 'inbound') = (author_type = 'client'))
);
comment on table public.messages is
  'Message bodies are client data: never log them. Inbound rows are written by the webhook pipeline only.';
create unique index messages_provider_unique
  on public.messages (channel_connection_id, provider_message_id) where provider_message_id is not null;
create unique index messages_idempotency_unique
  on public.messages (workspace_id, idempotency_key) where idempotency_key is not null;
create index messages_conversation_idx on public.messages (conversation_id, created_at desc);

alter table public.conversations enable row level security;
alter table public.conversations force row level security;
alter table public.messages enable row level security;
alter table public.messages force row level security;
create policy conversations_select on public.conversations for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy messages_select on public.messages for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
revoke all on public.conversations, public.messages from anon, authenticated;
grant select on public.conversations, public.messages to authenticated;
