-- Identity, workspaces, legal acceptance and audit log (Phase 1, P1-10).
-- See docs/DATABASE_SCHEMA.md §3.1 and §5.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('workspace_owner');
create type public.platform_role as enum ('platform_admin');
create type public.workspace_status as enum ('onboarding', 'active', 'suspended', 'pending_deletion', 'deleted');
create type public.legal_document_kind as enum ('terms', 'privacy');
create type public.audit_actor_type as enum ('user', 'platform_admin', 'system', 'ai');

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  display_name  text check (display_name is null or char_length(display_name) between 1 and 120),
  ui_locale     text not null default 'pt-BR' check (ui_locale in ('pt-BR', 'ja-JP')),
  platform_role public.platform_role,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.profiles is 'Application profile for each auth user. platform_role is only settable by service role.';

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- workspaces (tenant root)
-- ---------------------------------------------------------------------------
create table public.workspaces (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 120),
  slug         text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$'),
  country_code char(2) not null check (country_code in ('JP', 'BR')),
  locale       text not null check (locale in ('pt-BR', 'ja-JP')),
  currency     char(3) not null check (currency in ('JPY', 'BRL')),
  timezone     text not null,
  status       public.workspace_status not null default 'onboarding',
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.workspaces is 'Tenant. Country, locale, currency and timezone are independent settings (BR-010).';

create trigger workspaces_set_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();

-- Validates IANA timezone names.
create or replace function public.validate_workspace_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'invalid timezone: %', new.timezone using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger workspaces_validate_timezone before insert or update of timezone on public.workspaces
  for each row execute function public.validate_workspace_timezone();

-- ---------------------------------------------------------------------------
-- workspace_members
-- ---------------------------------------------------------------------------
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         public.member_role not null default 'workspace_owner',
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_id_idx on public.workspace_members (user_id);
comment on table public.workspace_members is 'Membership of users in workspaces. MVP: one workspace_owner per workspace.';

-- ---------------------------------------------------------------------------
-- Authorisation helpers (SECURITY DEFINER to avoid RLS recursion)
-- ---------------------------------------------------------------------------
create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_workspace_role(ws uuid, required public.member_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = required
  );
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = (select auth.uid()) and p.platform_role = 'platform_admin'
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.has_workspace_role(uuid, public.member_role) from public;
revoke all on function public.is_platform_admin() from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.has_workspace_role(uuid, public.member_role) to authenticated;
grant execute on function public.is_platform_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Legal documents and acceptances
-- ---------------------------------------------------------------------------
create table public.legal_documents (
  id           uuid primary key default gen_random_uuid(),
  kind         public.legal_document_kind not null,
  locale       text not null check (locale in ('pt-BR', 'ja-JP')),
  version      text not null check (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(\.[0-9]+)?$'),
  published_at timestamptz not null default now(),
  content_path text not null,
  created_at   timestamptz not null default now(),
  unique (kind, locale, version)
);
comment on table public.legal_documents is 'Versioned terms of use and privacy policy per locale.';

create table public.legal_acceptances (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  legal_document_id uuid not null references public.legal_documents (id) on delete restrict,
  accepted_at       timestamptz not null default now(),
  unique (user_id, legal_document_id)
);
create index legal_acceptances_document_idx on public.legal_acceptances (legal_document_id);
comment on table public.legal_acceptances is 'Append-only record of which legal document versions a user accepted.';

create trigger legal_acceptances_append_only before update or delete on public.legal_acceptances
  for each row when (pg_trigger_depth() = 0)
  execute function public.prevent_mutation();

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete set null,
  actor_type   public.audit_actor_type not null,
  actor_id     uuid,
  action       text not null check (char_length(action) between 3 and 100),
  target_type  text,
  target_id    uuid,
  metadata     jsonb not null default '{}'::jsonb,
  occurred_at  timestamptz not null default now()
);
create index audit_logs_workspace_idx on public.audit_logs (workspace_id, occurred_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, occurred_at desc);
comment on table public.audit_logs is 'Append-only audit trail. Never store secrets or message bodies in metadata.';

create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function public.prevent_mutation();

create or replace function public.write_audit_log(
  p_workspace_id uuid, p_actor_type public.audit_actor_type, p_actor_id uuid,
  p_action text, p_target_type text, p_target_id uuid, p_metadata jsonb default '{}'::jsonb
) returns uuid
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (p_workspace_id, p_actor_type, p_actor_id, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb))
  returning id;
$$;
revoke all on function public.write_audit_log(uuid, public.audit_actor_type, uuid, text, text, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- New user bootstrap: profile + legal acceptances from sign-up metadata
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_locale text := coalesce(new.raw_user_meta_data ->> 'ui_locale', 'pt-BR');
  v_doc_ids uuid[];
begin
  if v_locale not in ('pt-BR', 'ja-JP') then
    v_locale := 'pt-BR';
  end if;

  insert into public.profiles (user_id, display_name, ui_locale)
  values (new.id, nullif(left(new.raw_user_meta_data ->> 'display_name', 120), ''), v_locale);

  -- accepted_legal_document_ids is set by the sign-up server action; only existing ids are recorded.
  select coalesce(array_agg(d.id), '{}')
    into v_doc_ids
    from public.legal_documents d
   where d.id::text in (
     select jsonb_array_elements_text(coalesce(new.raw_user_meta_data -> 'accepted_legal_document_ids', '[]'::jsonb))
   );

  insert into public.legal_acceptances (user_id, legal_document_id)
  select new.id, unnest(v_doc_ids)
  on conflict do nothing;

  insert into public.audit_logs (actor_type, actor_id, action, target_type, target_id, metadata)
  values ('user', new.id, 'user.signed_up', 'user', new.id,
          jsonb_build_object('legal_documents_accepted', coalesce(array_length(v_doc_ids, 1), 0)));
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.workspaces enable row level security;
alter table public.workspaces force row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_members force row level security;
alter table public.legal_documents enable row level security;
alter table public.legal_documents force row level security;
alter table public.legal_acceptances enable row level security;
alter table public.legal_acceptances force row level security;
alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

-- profiles: a user sees and edits only their own row; platform_role is not user-editable.
create policy profiles_select_own on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke update on public.profiles from authenticated;
grant update (display_name, ui_locale) on public.profiles to authenticated;

-- workspaces: members read; owners update. Creation goes through a server-side function (Phase 2).
create policy workspaces_select_member on public.workspaces for select to authenticated
  using ((select public.is_workspace_member(id)));
create policy workspaces_update_owner on public.workspaces for update to authenticated
  using ((select public.has_workspace_role(id, 'workspace_owner')))
  with check ((select public.has_workspace_role(id, 'workspace_owner')));
revoke update on public.workspaces from authenticated;
grant update (name, locale, timezone) on public.workspaces to authenticated;

-- workspace_members: members see the membership list of their own workspaces only.
create policy workspace_members_select_member on public.workspace_members for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));

-- legal_documents: public read (needed on sign-up page).
create policy legal_documents_select_all on public.legal_documents for select to anon, authenticated
  using (true);

-- legal_acceptances: users read their own.
create policy legal_acceptances_select_own on public.legal_acceptances for select to authenticated
  using (user_id = (select auth.uid()));

-- audit_logs: workspace owners read their workspace's entries; users read entries about themselves.
create policy audit_logs_select_owner on public.audit_logs for select to authenticated
  using (
    (workspace_id is not null and (select public.has_workspace_role(workspace_id, 'workspace_owner')))
    or (workspace_id is null and actor_id = (select auth.uid()))
  );

-- Explicit table privileges (defence in depth on top of RLS).
revoke all on public.profiles, public.workspaces, public.workspace_members,
  public.legal_documents, public.legal_acceptances, public.audit_logs from anon;
grant select on public.legal_documents to anon;
revoke insert, delete on public.profiles, public.workspaces, public.workspace_members,
  public.legal_documents, public.legal_acceptances, public.audit_logs from authenticated;
revoke update on public.workspace_members, public.legal_documents,
  public.legal_acceptances, public.audit_logs from authenticated;
