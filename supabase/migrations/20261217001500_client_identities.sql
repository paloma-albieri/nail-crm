-- Channel identities of a client (Phase 4, P4-02). Manual linking now; channel connections arrive in Phase 5.
-- See docs/DATABASE_SCHEMA.md §3.2 and docs/CUSTOMER_MEMORY_ENGINE.md §6 (cross-channel history only via verified links).

create type public.channel_type as enum ('whatsapp', 'instagram', 'line', 'sandbox');
create type public.identity_verification as enum ('unverified', 'channel_verified', 'professional_verified');

create table public.client_identities (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null references public.workspaces (id) on delete cascade,
  client_id             uuid not null,
  channel               public.channel_type not null,
  -- FK to channel_connections is added in Phase 5; null = entered manually by the professional.
  channel_connection_id uuid,
  external_user_id      text not null check (char_length(btrim(external_user_id)) between 1 and 200),
  display_name          text check (display_name is null or char_length(display_name) <= 120),
  verification_status   public.identity_verification not null default 'unverified',
  linked_by             uuid references auth.users (id) on delete set null,
  linked_at             timestamptz not null default now(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint client_identities_client_fk foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id) on delete cascade deferrable initially deferred,
  constraint client_identities_unique_external unique (workspace_id, channel, external_user_id)
);
comment on table public.client_identities is
  'A client''s account on a channel. Only channel_verified/professional_verified identities may join cross-channel history.';
create index client_identities_client_idx on public.client_identities (workspace_id, client_id);

create trigger client_identities_set_updated_at before update on public.client_identities
  for each row execute function public.set_updated_at();

alter table public.client_identities enable row level security;
alter table public.client_identities force row level security;
create policy client_identities_select on public.client_identities for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy client_identities_insert on public.client_identities for insert to authenticated
  with check ((select public.can_write_workspace(workspace_id)));
create policy client_identities_update on public.client_identities for update to authenticated
  using ((select public.can_write_workspace(workspace_id)))
  with check ((select public.can_write_workspace(workspace_id)));
create policy client_identities_delete on public.client_identities for delete to authenticated
  using ((select public.can_write_workspace(workspace_id)));

revoke all on public.client_identities from anon, authenticated;
grant select, delete on public.client_identities to authenticated;
-- A professional linking an identity by hand vouches for it; channel verification comes from webhooks (service role).
grant insert (workspace_id, client_id, channel, external_user_id, display_name, verification_status)
  on public.client_identities to authenticated;
grant update (display_name, verification_status) on public.client_identities to authenticated;

-- Users may only set 'unverified' or 'professional_verified'; 'channel_verified' is reserved to the service role.
create or replace function public.guard_identity_verification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.verification_status = 'channel_verified'
     and (tg_op = 'INSERT' or old.verification_status <> 'channel_verified')
     and coalesce(auth.role(), '') <> 'service_role' and current_user <> 'postgres' then
    raise exception 'channel verification is set by the channel integration' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.linked_by := coalesce(new.linked_by, auth.uid());
  end if;
  return new;
end;
$$;
create trigger client_identities_guard_verification before insert or update on public.client_identities
  for each row execute function public.guard_identity_verification();
