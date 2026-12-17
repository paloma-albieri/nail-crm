-- Consent records for clients (Phase 4, P4-06). Append-only; the latest row per purpose is the current state.
-- See docs/DATABASE_SCHEMA.md §3.2 and docs/PRIVACY.md. Not a claim of LGPD/APPI compliance (legal review pending).

create type public.consent_purpose as enum (
  'messaging_transactional', 'messaging_marketing', 'ai_processing', 'photo_storage', 'sensitive_data',
  'cross_border_transfer'
);
create type public.consent_source as enum ('channel', 'form', 'professional_attested');

create table public.consent_records (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  client_id    uuid not null,
  purpose      public.consent_purpose not null,
  granted      boolean not null,
  source       public.consent_source not null,
  evidence     jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object'),
  recorded_by  uuid references auth.users (id) on delete set null,
  recorded_at  timestamptz not null default clock_timestamp(),
  constraint consent_records_client_fk foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id) on delete cascade deferrable initially deferred
);
comment on table public.consent_records is
  'Append-only consent history per client and purpose (grant or withdrawal). Current state = latest row per purpose.';
create index consent_records_lookup_idx on public.consent_records (workspace_id, client_id, purpose, recorded_at desc);

-- Never edited (a merge may only re-point client_id). Deleted only by cascades (client/workspace deletion, depth > 0) or by the client-erasure function,
-- which sets a transaction-local flag (BR-110 deletion requests).
create or replace function public.guard_consent_records()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and current_setting('app.client_erasure', true) = 'on' then
    return old;
  end if;
  -- A client merge (or its revert) re-points records to the other client; nothing else may change.
  if tg_op = 'UPDATE' and current_setting('app.client_merge', true) = 'on'
     and (to_jsonb(new) - 'client_id') = (to_jsonb(old) - 'client_id') then
    return new;
  end if;
  raise exception 'consent_records is append-only' using errcode = '42501';
end;
$$;
create trigger consent_records_append_only before update or delete on public.consent_records
  for each row when (pg_trigger_depth() = 0) execute function public.guard_consent_records();

alter table public.consent_records enable row level security;
alter table public.consent_records force row level security;
create policy consent_records_select on public.consent_records for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
revoke all on public.consent_records from anon, authenticated;
grant select on public.consent_records to authenticated;

create view public.current_consents with (security_invoker = true) as
  select distinct on (workspace_id, client_id, purpose)
         workspace_id, client_id, purpose, granted, source, recorded_at
    from public.consent_records
   order by workspace_id, client_id, purpose, recorded_at desc, id desc;
comment on view public.current_consents is 'Latest consent decision per client and purpose (RLS of consent_records applies).';
grant select on public.current_consents to authenticated;

create or replace function public.has_consent(p_workspace_id uuid, p_client_id uuid, p_purpose public.consent_purpose)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((select c.granted from public.current_consents c
                    where c.workspace_id = p_workspace_id and c.client_id = p_client_id and c.purpose = p_purpose), false);
$$;
grant execute on function public.has_consent(uuid, uuid, public.consent_purpose) to authenticated;

-- The professional records what the client agreed to (attested), e.g. on a paper form or in person.
create or replace function public.record_consent(
  p_client_id uuid, p_purpose public.consent_purpose, p_granted boolean, p_note text default null
) returns public.consent_records
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_row public.consent_records;
begin
  select c.workspace_id into v_ws from public.clients c where c.id = p_client_id and c.deleted_at is null;
  if not found or not public.can_write_workspace(v_ws) then
    raise exception 'client not found' using errcode = 'P0002';
  end if;
  if p_note is not null and char_length(p_note) > 300 then
    raise exception 'note too long' using errcode = '22023';
  end if;
  insert into public.consent_records (workspace_id, client_id, purpose, granted, source, evidence, recorded_by)
  values (v_ws, p_client_id, p_purpose, p_granted, 'professional_attested',
          case when nullif(btrim(p_note), '') is null then '{}'::jsonb else jsonb_build_object('note', btrim(p_note)) end,
          auth.uid())
  returning * into v_row;
  return v_row;
end;
$$;
revoke all on function public.record_consent(uuid, public.consent_purpose, boolean, text) from public, anon;
grant execute on function public.record_consent(uuid, public.consent_purpose, boolean, text) to authenticated;
