-- Minimal client records needed to book appointments (Phase 3, P3-01).
-- Phase 4 extends this table (identities, duplicates/merge, memory, media, consents). See docs/DATABASE_SCHEMA.md §3.2.

create table public.clients (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null references public.workspaces (id) on delete cascade,
  full_name             text not null check (char_length(btrim(full_name)) between 1 and 120),
  preferred_name        text check (preferred_name is null or char_length(preferred_name) <= 60),
  preferred_locale      text check (preferred_locale is null or preferred_locale in ('pt-BR', 'ja-JP')),
  phone_e164            text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  email                 extensions.citext check (email is null or char_length(email) <= 254),
  extra_minutes_default integer not null default 0 check (extra_minutes_default between 0 and 240),
  deleted_at            timestamptz,
  version               integer not null default 1,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint clients_workspace_id_id_key unique (workspace_id, id)
);
comment on table public.clients is 'Clients of a professional (tenant data). Minimal in Phase 3; extended in Phase 4.';
comment on column public.clients.extra_minutes_default is 'Extra minutes added to every appointment of this client (BR-033).';

create unique index clients_workspace_phone_key on public.clients (workspace_id, phone_e164)
  where deleted_at is null and phone_e164 is not null;
create index clients_workspace_name_idx on public.clients (workspace_id, lower(full_name)) where deleted_at is null;

create trigger clients_set_updated_at before update on public.clients
  for each row execute function public.set_updated_at();
create trigger clients_bump_version before update on public.clients
  for each row execute function public.bump_version();

alter table public.clients enable row level security;
alter table public.clients force row level security;

create policy clients_select_member on public.clients for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy clients_insert_owner on public.clients for insert to authenticated
  with check ((select public.can_write_workspace(workspace_id)));
create policy clients_update_owner on public.clients for update to authenticated
  using ((select public.can_write_workspace(workspace_id)))
  with check ((select public.can_write_workspace(workspace_id)));

revoke all on public.clients from anon, authenticated;
grant select on public.clients to authenticated;
grant insert (workspace_id, full_name, preferred_name, preferred_locale, phone_e164, email, extra_minutes_default)
  on public.clients to authenticated;
grant update (full_name, preferred_name, preferred_locale, phone_e164, email, extra_minutes_default, deleted_at)
  on public.clients to authenticated;
