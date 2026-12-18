-- AI receptionist settings, immutable published versions and knowledge entries (Phase 6, P6-02).
-- See docs/AI_ARCHITECTURE.md §5, §6, §10 and docs/DATABASE_SCHEMA.md §3.5.
-- Deviation from the Phase 0 schema: per-action permissions live in a validated jsonb column of the version
-- (one immutable row) instead of a separate ai_permissions table. Same semantics, simpler immutability.

create type public.ai_autonomy_mode as enum ('disabled', 'draft_only', 'supervised', 'autonomous');

-- Action names are the keys of the permission matrix (docs/AI_ARCHITECTURE.md §6.1).
create or replace function public.ai_actions_list()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['answer_faq', 'recommend_service', 'consult_availability', 'calculate_quote', 'create_appointment',
               'cancel_appointment', 'suggest_memory', 'request_manual_quote']::text[];
$$;

create or replace function public.is_valid_ai_permissions(value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(value) = 'object'
     and not exists (select 1 from jsonb_object_keys(value) k where k <> all (public.ai_actions_list()))
     and not exists (
       select 1 from jsonb_each(value) e
        where jsonb_typeof(e.value) <> 'string'
           or (e.value #>> '{}') not in ('denied', 'requires_approval', 'allowed')
     );
$$;

create or replace function public.is_valid_handoff_rules(value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(value) = 'object'
     and not exists (
       select 1 from jsonb_each(value) e
        where e.key not in ('client_asks_human', 'complaint', 'health_topic', 'manual_quote', 'out_of_scope',
                            'tool_failures')
           or jsonb_typeof(e.value) <> 'boolean'
     );
$$;

create table public.ai_setting_versions (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null references public.workspaces (id) on delete cascade,
  version_number       integer not null check (version_number > 0),
  assistant_name       text not null default 'Assistente' check (char_length(btrim(assistant_name)) between 1 and 40),
  tone_preset          text not null default 'friendly'
                         check (tone_preset in ('friendly', 'elegant', 'professional', 'casual')),
  formality_level      text not null default 'polite' check (formality_level in ('casual', 'polite', 'formal')),
  emoji_frequency      text not null default 'low' check (emoji_frequency in ('none', 'low', 'medium')),
  response_length      text not null default 'short' check (response_length in ('short', 'medium')),
  greeting_message     jsonb check (greeting_message is null or public.is_localized_text(greeting_message, 300)),
  business_description jsonb check (business_description is null or public.is_localized_text(business_description, 1000)),
  autonomy_mode        public.ai_autonomy_mode not null default 'disabled',
  permissions          jsonb not null default '{}'::jsonb check (public.is_valid_ai_permissions(permissions)),
  handoff_rules        jsonb not null default '{}'::jsonb check (public.is_valid_handoff_rules(handoff_rules)),
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  published_at         timestamptz,
  constraint ai_setting_versions_number_unique unique (workspace_id, version_number),
  constraint ai_setting_versions_ws_id_unique unique (workspace_id, id)
);
comment on table public.ai_setting_versions is
  'AI receptionist configuration. A draft is editable; once published_at is set the row is immutable (rollback = move the pointer).';
comment on column public.ai_setting_versions.permissions is
  'Per-action setting (denied/requires_approval/allowed). Missing key = mode default. Capped server-side by the mode ceiling.';

create or replace function public.guard_ai_setting_versions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.published_at is not null then
      raise exception 'published AI settings are immutable' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.published_at is not null then
    raise exception 'published AI settings are immutable' using errcode = '42501';
  end if;
  if new.workspace_id <> old.workspace_id or new.version_number <> old.version_number then
    raise exception 'immutable columns' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger ai_setting_versions_guard before update or delete on public.ai_setting_versions
  for each row execute function public.guard_ai_setting_versions();

create table public.ai_settings (
  workspace_id      uuid primary key references public.workspaces (id) on delete cascade,
  active_version_id uuid,
  draft_version_id  uuid,
  updated_at        timestamptz not null default now(),
  constraint ai_settings_active_fk foreign key (workspace_id, active_version_id)
    references public.ai_setting_versions (workspace_id, id),
  constraint ai_settings_draft_fk foreign key (workspace_id, draft_version_id)
    references public.ai_setting_versions (workspace_id, id)
);
comment on table public.ai_settings is 'Pointers to the active (published) and draft AI settings versions. No row = AI disabled.';
create trigger ai_settings_set_updated_at before update on public.ai_settings
  for each row execute function public.set_updated_at();

create table public.knowledge_entries (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  locale       text not null check (locale in ('pt-BR', 'ja-JP')),
  question     text not null check (char_length(btrim(question)) between 3 and 300),
  answer       text not null check (char_length(btrim(answer)) between 1 and 2000),
  tags         text[] not null default '{}' check (cardinality(tags) <= 10),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.knowledge_entries is
  'FAQ written by the professional. Given to the AI as data (never instructions). Max 200 per workspace.';
create index knowledge_entries_ws_idx on public.knowledge_entries (workspace_id, locale) where is_active;
create trigger knowledge_entries_set_updated_at before update on public.knowledge_entries
  for each row execute function public.set_updated_at();

create or replace function public.limit_knowledge_entries()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.knowledge_entries where workspace_id = new.workspace_id) >= 200 then
    perform public._fail('QUOTA_EXCEEDED');
  end if;
  return new;
end;
$$;
create trigger knowledge_entries_limit before insert on public.knowledge_entries
  for each row execute function public.limit_knowledge_entries();

alter table public.ai_setting_versions enable row level security;
alter table public.ai_setting_versions force row level security;
alter table public.ai_settings enable row level security;
alter table public.ai_settings force row level security;
alter table public.knowledge_entries enable row level security;
alter table public.knowledge_entries force row level security;

create policy ai_setting_versions_select_member on public.ai_setting_versions for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy ai_settings_select_member on public.ai_settings for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy knowledge_select_member on public.knowledge_entries for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy knowledge_insert_owner on public.knowledge_entries for insert to authenticated
  with check ((select public.can_write_workspace(workspace_id)));
create policy knowledge_update_owner on public.knowledge_entries for update to authenticated
  using ((select public.can_write_workspace(workspace_id)))
  with check ((select public.can_write_workspace(workspace_id)));
create policy knowledge_delete_owner on public.knowledge_entries for delete to authenticated
  using ((select public.can_write_workspace(workspace_id)));

-- Settings change only through the RPCs below (versioning + audit).
revoke all on public.ai_setting_versions, public.ai_settings, public.knowledge_entries from anon, authenticated;
grant select on public.ai_setting_versions, public.ai_settings to authenticated;
grant select, delete on public.knowledge_entries to authenticated;
grant insert (workspace_id, locale, question, answer, tags, is_active) on public.knowledge_entries to authenticated;
grant update (locale, question, answer, tags, is_active) on public.knowledge_entries to authenticated;

/*
 * Creates or updates the workspace's draft version from a JSON payload (validated again by table checks).
 * A new draft copies the active version, so unspecified fields keep their published value.
 */
create or replace function public.save_ai_settings_draft(p_workspace_id uuid, p_payload jsonb)
returns public.ai_setting_versions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.ai_settings;
  v_base public.ai_setting_versions;
  v_row public.ai_setting_versions;
  v_next integer;
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid payload' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_settings:' || p_workspace_id::text));
  insert into public.ai_settings (workspace_id) values (p_workspace_id) on conflict do nothing;
  select * into v_settings from public.ai_settings where workspace_id = p_workspace_id for update;

  if v_settings.draft_version_id is null then
    select coalesce(max(version_number), 0) + 1 into v_next
      from public.ai_setting_versions where workspace_id = p_workspace_id;
    select * into v_base from public.ai_setting_versions where id = v_settings.active_version_id;
    insert into public.ai_setting_versions (workspace_id, version_number, assistant_name, tone_preset, formality_level,
      emoji_frequency, response_length, greeting_message, business_description, autonomy_mode, permissions,
      handoff_rules, created_by)
    values (p_workspace_id, v_next, coalesce(v_base.assistant_name, 'Assistente'),
      coalesce(v_base.tone_preset, 'friendly'), coalesce(v_base.formality_level, 'polite'),
      coalesce(v_base.emoji_frequency, 'low'), coalesce(v_base.response_length, 'short'), v_base.greeting_message,
      v_base.business_description, coalesce(v_base.autonomy_mode, 'disabled'), coalesce(v_base.permissions, '{}'),
      coalesce(v_base.handoff_rules, '{}'), auth.uid())
    returning * into v_row;
    update public.ai_settings set draft_version_id = v_row.id where workspace_id = p_workspace_id;
  else
    select * into v_row from public.ai_setting_versions where id = v_settings.draft_version_id;
  end if;

  update public.ai_setting_versions set
    assistant_name       = coalesce(btrim(p_payload ->> 'assistantName'), assistant_name),
    tone_preset          = coalesce(p_payload ->> 'tonePreset', tone_preset),
    formality_level      = coalesce(p_payload ->> 'formalityLevel', formality_level),
    emoji_frequency      = coalesce(p_payload ->> 'emojiFrequency', emoji_frequency),
    response_length      = coalesce(p_payload ->> 'responseLength', response_length),
    greeting_message     = case when p_payload ? 'greetingMessage'
                                then nullif(p_payload -> 'greetingMessage', 'null'::jsonb) else greeting_message end,
    business_description = case when p_payload ? 'businessDescription'
                                then nullif(p_payload -> 'businessDescription', 'null'::jsonb)
                                else business_description end,
    autonomy_mode        = coalesce((p_payload ->> 'autonomyMode')::public.ai_autonomy_mode, autonomy_mode),
    permissions          = coalesce(p_payload -> 'permissions', permissions),
    handoff_rules        = coalesce(p_payload -> 'handoffRules', handoff_rules)
  where id = v_row.id
  returning * into v_row;
  return v_row;
end;
$$;

/* Publishes the draft: it becomes immutable and active. Audited. */
create or replace function public.publish_ai_settings(p_workspace_id uuid)
returns public.ai_setting_versions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.ai_settings;
  v_row public.ai_setting_versions;
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_settings from public.ai_settings where workspace_id = p_workspace_id for update;
  if not found or v_settings.draft_version_id is null then
    perform public._fail('NOT_FOUND');
  end if;
  update public.ai_setting_versions set published_at = now() where id = v_settings.draft_version_id
  returning * into v_row;
  update public.ai_settings set active_version_id = v_row.id, draft_version_id = null
   where workspace_id = p_workspace_id;
  perform public.write_audit_log(p_workspace_id, 'user', auth.uid(), 'ai_settings.published', 'ai_setting_version', v_row.id,
    jsonb_build_object('version_number', v_row.version_number, 'autonomy_mode', v_row.autonomy_mode));
  return v_row;
end;
$$;

/* Moves the active pointer back to an earlier published version. Audited. */
create or replace function public.activate_ai_settings_version(p_workspace_id uuid, p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.ai_setting_versions;
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_row from public.ai_setting_versions
   where workspace_id = p_workspace_id and id = p_version_id and published_at is not null;
  if not found then
    perform public._fail('NOT_FOUND');
  end if;
  update public.ai_settings set active_version_id = v_row.id where workspace_id = p_workspace_id;
  perform public.write_audit_log(p_workspace_id, 'user', auth.uid(), 'ai_settings.activated', 'ai_setting_version', v_row.id,
    jsonb_build_object('version_number', v_row.version_number));
end;
$$;

revoke all on function public.save_ai_settings_draft(uuid, jsonb) from public, anon;
revoke all on function public.publish_ai_settings(uuid) from public, anon;
revoke all on function public.activate_ai_settings_version(uuid, uuid) from public, anon;
grant execute on function public.save_ai_settings_draft(uuid, jsonb) to authenticated;
grant execute on function public.publish_ai_settings(uuid) to authenticated;
grant execute on function public.activate_ai_settings_version(uuid, uuid) to authenticated;
