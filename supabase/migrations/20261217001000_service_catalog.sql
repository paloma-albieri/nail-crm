-- Service catalog and add-ons (Phase 3, P3-02). See docs/DATABASE_SCHEMA.md §3.3, BR-020..BR-024.

-- Localised text: { "pt-BR": "...", "ja-JP": "..." } with at least one non-empty value.
create or replace function public.is_localized_text(value jsonb, max_len integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(value) = 'object'
     and not exists (select 1 from jsonb_object_keys(value) k where k not in ('pt-BR', 'ja-JP'))
     and not exists (
       select 1 from jsonb_each(value) e
        where jsonb_typeof(e.value) <> 'string' or char_length(e.value #>> '{}') > max_len
     )
     and exists (select 1 from jsonb_each_text(value) e where btrim(e.value) <> '');
$$;

create table public.services (
  id                        uuid primary key default gen_random_uuid(),
  workspace_id              uuid not null references public.workspaces (id) on delete cascade,
  name                      jsonb not null check (public.is_localized_text(name, 120)),
  description               jsonb check (description is null or jsonb_typeof(description) = 'object'),
  price_minor               bigint check (price_minor is null or price_minor between 0 and 100000000),
  currency                  char(3) not null,
  duration_minutes          integer not null check (duration_minutes between 5 and 600),
  buffer_minutes            integer not null default 0 check (buffer_minutes between 0 and 240),
  maintenance_interval_days integer check (maintenance_interval_days is null or maintenance_interval_days between 1 and 365),
  requires_manual_quote     boolean not null default false,
  is_active                 boolean not null default true,
  position                  integer not null default 0,
  archived_at               timestamptz,
  version                   integer not null default 1,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  constraint services_workspace_id_id_key unique (workspace_id, id),
  constraint services_price_or_quote check (requires_manual_quote or price_minor is not null)
);
comment on table public.services is 'Bookable services. Names are localised; price in minor units of the workspace currency.';

create table public.service_addons (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  name             jsonb not null check (public.is_localized_text(name, 120)),
  price_minor      bigint not null check (price_minor between 0 and 100000000),
  currency         char(3) not null,
  duration_minutes integer not null check (duration_minutes between 0 and 240),
  is_active        boolean not null default true,
  position         integer not null default 0,
  archived_at      timestamptz,
  version          integer not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint service_addons_workspace_id_id_key unique (workspace_id, id)
);
comment on table public.service_addons is 'Optional extras (e.g. nail art) that add price and time to a service.';

create table public.service_addon_links (
  workspace_id uuid not null,
  service_id   uuid not null,
  addon_id     uuid not null,
  primary key (service_id, addon_id),
  foreign key (workspace_id, service_id) references public.services (workspace_id, id) on delete cascade,
  foreign key (workspace_id, addon_id) references public.service_addons (workspace_id, id) on delete cascade
);
create index service_addon_links_addon_idx on public.service_addon_links (addon_id);
comment on table public.service_addon_links is 'Which add-ons can be combined with which service. Composite FKs keep both in one workspace.';

-- Currency always equals the workspace currency (BR-021): set on insert, never trusted from the client.
create or replace function public.set_catalog_currency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select w.currency into new.currency from public.workspaces w where w.id = new.workspace_id;
  return new;
end;
$$;
revoke all on function public.set_catalog_currency() from public, anon, authenticated;

create trigger services_set_currency before insert on public.services
  for each row execute function public.set_catalog_currency();
create trigger service_addons_set_currency before insert on public.service_addons
  for each row execute function public.set_catalog_currency();

create trigger services_set_updated_at before update on public.services
  for each row execute function public.set_updated_at();
create trigger services_bump_version before update on public.services
  for each row execute function public.bump_version();
create trigger service_addons_set_updated_at before update on public.service_addons
  for each row execute function public.set_updated_at();
create trigger service_addons_bump_version before update on public.service_addons
  for each row execute function public.bump_version();

-- BR-011: the workspace currency is fixed once the catalog has items.
create or replace function public.prevent_currency_change_with_catalog()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.currency is distinct from old.currency and (
    exists (select 1 from public.services where workspace_id = new.id)
    or exists (select 1 from public.service_addons where workspace_id = new.id)
  ) then
    raise exception 'currency is locked once services exist' using errcode = 'P0001', hint = 'CURRENCY_LOCKED';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_currency_change_with_catalog() from public, anon, authenticated;
create trigger workspaces_lock_currency before update of currency on public.workspaces
  for each row execute function public.prevent_currency_change_with_catalog();

alter table public.services enable row level security;
alter table public.services force row level security;
alter table public.service_addons enable row level security;
alter table public.service_addons force row level security;
alter table public.service_addon_links enable row level security;
alter table public.service_addon_links force row level security;

create policy services_select_member on public.services for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy services_insert_owner on public.services for insert to authenticated
  with check ((select public.can_write_workspace(workspace_id)));
create policy services_update_owner on public.services for update to authenticated
  using ((select public.can_write_workspace(workspace_id)))
  with check ((select public.can_write_workspace(workspace_id)));

create policy service_addons_select_member on public.service_addons for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy service_addons_insert_owner on public.service_addons for insert to authenticated
  with check ((select public.can_write_workspace(workspace_id)));
create policy service_addons_update_owner on public.service_addons for update to authenticated
  using ((select public.can_write_workspace(workspace_id)))
  with check ((select public.can_write_workspace(workspace_id)));

create policy service_addon_links_select_member on public.service_addon_links for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy service_addon_links_insert_owner on public.service_addon_links for insert to authenticated
  with check ((select public.can_write_workspace(workspace_id)));
create policy service_addon_links_delete_owner on public.service_addon_links for delete to authenticated
  using ((select public.can_write_workspace(workspace_id)));

revoke all on public.services, public.service_addons, public.service_addon_links from anon, authenticated;
grant select on public.services, public.service_addons, public.service_addon_links to authenticated;
grant insert (workspace_id, currency, name, description, price_minor, duration_minutes, buffer_minutes, maintenance_interval_days,
  requires_manual_quote, is_active, position) on public.services to authenticated;
grant update (name, description, price_minor, duration_minutes, buffer_minutes, maintenance_interval_days,
  requires_manual_quote, is_active, position, archived_at) on public.services to authenticated;
grant insert (workspace_id, currency, name, price_minor, duration_minutes, is_active, position) on public.service_addons to authenticated;
grant update (name, price_minor, duration_minutes, is_active, position, archived_at) on public.service_addons to authenticated;
grant insert (workspace_id, service_id, addon_id), delete on public.service_addon_links to authenticated;
