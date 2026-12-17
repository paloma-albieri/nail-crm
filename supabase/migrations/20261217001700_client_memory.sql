-- Customer Memory Engine storage (Phase 4, P4-04). docs/CUSTOMER_MEMORY_ENGINE.md, ADR-0005 (D-02 approved 2026-12-17).
-- Preferences, notes, private observations, AI suggestions and operational instructions are all rows here.

create type public.memory_category as enum (
  'aesthetic_preference', 'color_preference', 'shape_preference', 'service_preference', 'schedule_preference',
  'communication_preference', 'product_restriction', 'operational_instruction', 'commercial_preference',
  'personal_preference', 'administrative_note', 'other'
);
create type public.memory_visibility as enum ('personalization', 'operational', 'private', 'restricted');
create type public.memory_source as enum ('professional', 'client', 'ai_suggestion', 'appointment_history');
create type public.memory_approval_status as enum ('pending', 'approved', 'rejected', 'archived');

-- Operational rules are versioned JSON (docs/CUSTOMER_MEMORY_ENGINE.md §5). Service references use service ids.
create or replace function public.is_valid_operational_rule(v jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(v) = 'object'
     and (v ->> 'schemaVersion') = '1'
     and (v -> 'appliesTo' is null or v -> 'appliesTo' = 'null'::jsonb
          or (jsonb_typeof(v -> 'appliesTo') = 'object'
              and jsonb_typeof(coalesce(v -> 'appliesTo' -> 'serviceIds', '[]'::jsonb)) = 'array'))
     and case v ->> 'type'
           when 'additional_appointment_duration' then
             jsonb_typeof(v -> 'minutes') = 'number' and (v ->> 'minutes')::numeric between 5 and 240
             and (v ->> 'minutes')::numeric % 5 = 0
           when 'requires_manual_approval' then true
           when 'preferred_daypart' then jsonb_typeof(v -> 'dayparts') = 'array'
           when 'do_not_contact_proactively' then true
           else false
         end;
$$;

create table public.client_memory (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete cascade,
  client_id           uuid not null,
  category            public.memory_category not null,
  visibility          public.memory_visibility not null,
  source              public.memory_source not null,
  approval_status     public.memory_approval_status not null,
  title               text not null check (char_length(btrim(title)) between 1 and 120),
  -- null for restricted rows: their text lives in client_memory_restricted, readable only through an audited RPC.
  content             text check (content is null or char_length(content) <= 2000),
  structured_value    jsonb,
  confidence          numeric(3, 2) check (confidence is null or confidence between 0 and 1),
  locale              text check (locale is null or locale in ('pt-BR', 'ja-JP')),
  evidence_message_id uuid,
  supersedes_id       uuid,
  created_by          uuid references auth.users (id) on delete set null,
  reviewed_by         uuid references auth.users (id) on delete set null,
  reviewed_at         timestamptz,
  last_confirmed_at   timestamptz,
  expires_at          timestamptz,
  version             integer not null default 1,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint client_memory_workspace_id_id_key unique (workspace_id, id),
  constraint client_memory_client_fk foreign key (workspace_id, client_id)
    references public.clients (workspace_id, id) on delete cascade deferrable initially deferred,
  constraint client_memory_supersedes_fk foreign key (workspace_id, supersedes_id)
    references public.client_memory (workspace_id, id) on delete set null (supersedes_id) deferrable initially deferred,
  -- The AI never creates private/restricted memories and never approves its own suggestions (BR-052, BR-053).
  constraint client_memory_ai_visibility check (source <> 'ai_suggestion' or visibility in ('personalization', 'operational')),
  constraint client_memory_ai_reviewed check (
    source <> 'ai_suggestion' or approval_status in ('pending', 'rejected') or reviewed_by is not null),
  constraint client_memory_restricted_content check ((visibility = 'restricted') = (content is null)),
  constraint client_memory_operational_rule check (
    category <> 'operational_instruction' or approval_status <> 'approved'
    or (structured_value is not null and public.is_valid_operational_rule(structured_value))),
  constraint client_memory_structured_only_operational check (
    structured_value is null or category = 'operational_instruction')
);
comment on table public.client_memory is
  'Single source of client memory (ADR-0005). Visibility decides what may reach the AI: never private, restricted only as a flag.';
create index client_memory_lookup_idx on public.client_memory (workspace_id, client_id, approval_status, visibility);

create table public.client_memory_restricted (
  memory_id    uuid primary key,
  workspace_id uuid not null,
  content      text not null check (char_length(content) between 1 and 2000),
  constraint client_memory_restricted_memory_fk foreign key (workspace_id, memory_id)
    references public.client_memory (workspace_id, id) on delete cascade
);
comment on table public.client_memory_restricted is
  'Text of restricted memories (e.g. allergies, D-10). No user grants: read only via reveal_restricted_memory(), audited.';

create trigger client_memory_set_updated_at before update on public.client_memory
  for each row execute function public.set_updated_at();
create trigger client_memory_bump_version before update on public.client_memory
  for each row execute function public.bump_version();

alter table public.client_memory enable row level security;
alter table public.client_memory force row level security;
create policy client_memory_select on public.client_memory for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
alter table public.client_memory_restricted enable row level security;
alter table public.client_memory_restricted force row level security;

revoke all on public.client_memory, public.client_memory_restricted from anon, authenticated;
grant select on public.client_memory to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs (all writes go through here so the visibility/consent rules live in one place)
-- ---------------------------------------------------------------------------

-- Professional creates or edits a memory. Restricted memories need the client's sensitive_data consent (D-10).
create or replace function public.save_client_memory(
  p_client_id uuid,
  p_memory_id uuid,
  p_category public.memory_category,
  p_visibility public.memory_visibility,
  p_title text,
  p_content text,
  p_structured_value jsonb default null,
  p_expected_version integer default null,
  p_expires_at timestamptz default null
) returns public.client_memory
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_old public.client_memory;
  v_row public.client_memory;
  v_text text := nullif(btrim(coalesce(p_content, '')), '');
begin
  select c.workspace_id into v_ws from public.clients c where c.id = p_client_id and c.deleted_at is null;
  if not found or not public.can_write_workspace(v_ws) then
    raise exception 'client not found' using errcode = 'P0002';
  end if;
  if p_visibility = 'restricted' then
    if v_text is null then perform public._fail('CONTENT_REQUIRED'); end if;
    if not public.has_consent(v_ws, p_client_id, 'sensitive_data') then perform public._fail('CONSENT_REQUIRED'); end if;
  end if;
  if p_category = 'operational_instruction' and p_visibility not in ('operational', 'private') then
    perform public._fail('INVALID_VISIBILITY');
  end if;

  if p_memory_id is null then
    insert into public.client_memory (workspace_id, client_id, category, visibility, source, approval_status, title,
                                      content, structured_value, created_by, reviewed_by, reviewed_at, expires_at)
    values (v_ws, p_client_id, p_category, p_visibility, 'professional', 'approved', btrim(p_title),
            case when p_visibility = 'restricted' then null else coalesce(v_text, '') end,
            p_structured_value, auth.uid(), auth.uid(), now(), p_expires_at)
    returning * into v_row;
  else
    select * into v_old from public.client_memory m
     where m.id = p_memory_id and m.workspace_id = v_ws and m.client_id = p_client_id for update;
    if not found then raise exception 'memory not found' using errcode = 'P0002'; end if;
    if p_expected_version is distinct from v_old.version then perform public._fail('VERSION_CONFLICT'); end if;
    if v_old.approval_status <> 'approved' then perform public._fail('INVALID_TRANSITION'); end if;
    update public.client_memory set
      category = p_category, visibility = p_visibility, title = btrim(p_title),
      content = case when p_visibility = 'restricted' then null else coalesce(v_text, '') end,
      structured_value = p_structured_value, expires_at = p_expires_at, last_confirmed_at = now()
     where id = v_old.id
    returning * into v_row;
    delete from public.client_memory_restricted where memory_id = v_row.id;
  end if;

  if p_visibility = 'restricted' then
    insert into public.client_memory_restricted (memory_id, workspace_id, content) values (v_row.id, v_ws, v_text);
    insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id)
    values (v_ws, 'user', auth.uid(), 'client_memory.restricted_saved', 'client_memory', v_row.id);
  end if;
  return v_row;
end;
$$;

-- Approve (optionally edited) or reject a pending suggestion (BR-053). Approving archives what it supersedes.
create or replace function public.review_client_memory(
  p_memory_id uuid, p_approve boolean, p_title text default null, p_content text default null
) returns public.client_memory
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.client_memory;
begin
  select * into v_row from public.client_memory where id = p_memory_id for update;
  if not found or not public.can_write_workspace(v_row.workspace_id) then
    raise exception 'memory not found' using errcode = 'P0002';
  end if;
  if v_row.approval_status <> 'pending' then perform public._fail('INVALID_TRANSITION'); end if;
  update public.client_memory set
    approval_status = case when p_approve then 'approved' else 'rejected' end::public.memory_approval_status,
    title = coalesce(nullif(btrim(p_title), ''), title),
    content = coalesce(nullif(btrim(p_content), ''), content),
    reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_memory_id
  returning * into v_row;
  if p_approve and v_row.supersedes_id is not null then
    update public.client_memory set approval_status = 'archived' where id = v_row.supersedes_id;
  end if;
  return v_row;
end;
$$;

create or replace function public.archive_client_memory(p_memory_id uuid) returns public.client_memory
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.client_memory;
begin
  select * into v_row from public.client_memory where id = p_memory_id for update;
  if not found or not public.can_write_workspace(v_row.workspace_id) then
    raise exception 'memory not found' using errcode = 'P0002';
  end if;
  update public.client_memory set approval_status = 'archived' where id = p_memory_id returning * into v_row;
  delete from public.client_memory_restricted where memory_id = p_memory_id;
  return v_row;
end;
$$;

-- Restricted text is shown only on explicit request and every view is audited (docs §4).
create or replace function public.reveal_restricted_memory(p_memory_id uuid) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_text text;
begin
  select m.workspace_id into v_ws from public.client_memory m
   where m.id = p_memory_id and m.visibility = 'restricted' and m.approval_status = 'approved';
  if not found or not public.is_workspace_member(v_ws)
     or not exists (select 1 from public.workspace_members wm
                     where wm.workspace_id = v_ws and wm.user_id = auth.uid() and wm.role = 'workspace_owner') then
    raise exception 'memory not found' using errcode = 'P0002';
  end if;
  select r.content into v_text from public.client_memory_restricted r where r.memory_id = p_memory_id;
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id)
  values (v_ws, 'user', auth.uid(), 'client_memory.restricted_revealed', 'client_memory', p_memory_id);
  return v_text;
end;
$$;

-- Approved, unexpired operational rules for a client (BR-054). Used by the scheduling engine, no AI involved.
create or replace function public.client_operational_rules(p_workspace_id uuid, p_client_id uuid)
returns setof jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select m.structured_value from public.client_memory m
   where m.workspace_id = p_workspace_id and m.client_id = p_client_id
     and m.category = 'operational_instruction' and m.approval_status = 'approved'
     and m.structured_value is not null
     and (m.expires_at is null or m.expires_at > now());
$$;

revoke all on function public.save_client_memory(uuid, uuid, public.memory_category, public.memory_visibility, text, text,
  jsonb, integer, timestamptz) from public, anon;
grant execute on function public.save_client_memory(uuid, uuid, public.memory_category, public.memory_visibility, text,
  text, jsonb, integer, timestamptz) to authenticated;
revoke all on function public.review_client_memory(uuid, boolean, text, text) from public, anon;
grant execute on function public.review_client_memory(uuid, boolean, text, text) to authenticated;
revoke all on function public.archive_client_memory(uuid) from public, anon;
grant execute on function public.archive_client_memory(uuid) to authenticated;
revoke all on function public.reveal_restricted_memory(uuid) from public, anon;
grant execute on function public.reveal_restricted_memory(uuid) to authenticated;
grant execute on function public.client_operational_rules(uuid, uuid) to authenticated;
