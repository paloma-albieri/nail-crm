-- CRM fields on clients, duplicate suggestions and reversible merge (Phase 4, P4-01/P4-03).
-- See docs/DATABASE_SCHEMA.md §3.2, BR-050, BR-051.

create extension if not exists pg_trgm with schema extensions;

alter table public.clients
  add column birth_date date check (birth_date is null or birth_date between date '1900-01-01' and current_date),
  add column first_visit_on date,
  add column next_recommended_visit_on date,
  add column merged_into_client_id uuid;
alter table public.clients
  add constraint clients_merged_into_fk foreign key (workspace_id, merged_into_client_id)
    references public.clients (workspace_id, id) deferrable initially deferred,
  add constraint clients_not_merged_into_self check (merged_into_client_id is null or merged_into_client_id <> id);
comment on column public.clients.merged_into_client_id is 'Set on the source client of a merge; the row is soft-deleted until the merge is reverted.';

create index clients_name_trgm_idx on public.clients using gin (lower(full_name) extensions.gin_trgm_ops)
  where deleted_at is null;

grant insert (birth_date) on public.clients to authenticated;
grant update (birth_date) on public.clients to authenticated;

-- "These two are not the same person": hides a pair from duplicate suggestions.
create table public.client_duplicate_dismissals (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  client_a     uuid not null,
  client_b     uuid not null,
  dismissed_by uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  primary key (workspace_id, client_a, client_b),
  constraint client_duplicate_dismissals_order check (client_a < client_b),
  foreign key (workspace_id, client_a) references public.clients (workspace_id, id) on delete cascade,
  foreign key (workspace_id, client_b) references public.clients (workspace_id, id) on delete cascade
);
alter table public.client_duplicate_dismissals enable row level security;
alter table public.client_duplicate_dismissals force row level security;
create policy client_duplicate_dismissals_select on public.client_duplicate_dismissals for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy client_duplicate_dismissals_insert on public.client_duplicate_dismissals for insert to authenticated
  with check ((select public.can_write_workspace(workspace_id)));
revoke all on public.client_duplicate_dismissals from anon, authenticated;
grant select, insert (workspace_id, client_a, client_b) on public.client_duplicate_dismissals to authenticated;

create table public.client_merge_events (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces (id) on delete cascade,
  source_client_id  uuid not null,
  target_client_id  uuid not null,
  performed_by      uuid references auth.users (id) on delete set null,
  snapshot          jsonb not null,
  created_at        timestamptz not null default now(),
  reverted_at       timestamptz,
  reverted_by       uuid references auth.users (id) on delete set null,
  constraint client_merge_events_distinct check (source_client_id <> target_client_id),
  foreign key (workspace_id, source_client_id) references public.clients (workspace_id, id) deferrable initially deferred,
  foreign key (workspace_id, target_client_id) references public.clients (workspace_id, id) deferrable initially deferred
);
comment on table public.client_merge_events is 'Audited client merges (BR-051). snapshot lists the ids moved, so a merge can be reverted for 30 days.';
create index client_merge_events_ws_idx on public.client_merge_events (workspace_id, created_at desc);
alter table public.client_merge_events enable row level security;
alter table public.client_merge_events force row level security;
create policy client_merge_events_select on public.client_merge_events for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
revoke all on public.client_merge_events from anon, authenticated;
grant select on public.client_merge_events to authenticated;

-- Suggestions only, never automatic (BR-050): same phone, same e-mail, or similar name.
create or replace function public.find_client_duplicates(p_workspace_id uuid)
returns table (client_a uuid, client_b uuid, reason text, score real)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, b.id,
         case when a.phone_e164 = b.phone_e164 then 'phone'
              when a.email = b.email then 'email'
              else 'name' end,
         extensions.similarity(lower(a.full_name), lower(b.full_name))
    from public.clients a
    join public.clients b on b.workspace_id = a.workspace_id and a.id < b.id
   where a.workspace_id = p_workspace_id
     and a.deleted_at is null and b.deleted_at is null
     and (a.phone_e164 = b.phone_e164
          or a.email = b.email
          or extensions.similarity(lower(a.full_name), lower(b.full_name)) >= 0.6)
     and not exists (select 1 from public.client_duplicate_dismissals d
                      where d.workspace_id = a.workspace_id and d.client_a = a.id and d.client_b = b.id)
   order by 4 desc
   limit 100;
$$;
revoke all on function public.find_client_duplicates(uuid) from public, anon;
grant execute on function public.find_client_duplicates(uuid) to authenticated;
