-- Phase 7: automation rules (per workspace), message template overrides and client opt-out (docs/AUTOMATION_ENGINE.md).
-- Automations never use the AI: localized templates + deterministic rules.

create type public.automation_key as enum (
  'appointment_confirmation',
  'appointment_reminder',
  'attendance_confirmation',
  'appointment_rescheduled',
  'appointment_cancelled',
  'post_appointment_followup',
  'maintenance_reminder'
);
create type public.template_provider_status as enum ('not_submitted', 'pending', 'approved', 'rejected');

-- ---------------------------------------------------------------------------
-- Timing validation (one shape per key; all values in minutes).
-- ---------------------------------------------------------------------------
create or replace function public.is_valid_automation_timing(p_key public.automation_key, p_timing jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_offsets jsonb;
  v_n integer;
begin
  if p_timing is null or jsonb_typeof(p_timing) <> 'object' then
    return false;
  end if;
  case p_key
    when 'appointment_reminder' then
      if (select count(*) from jsonb_object_keys(p_timing) k where k <> 'offsets_minutes') > 0 then return false; end if;
      v_offsets := p_timing -> 'offsets_minutes';
      if v_offsets is null or jsonb_typeof(v_offsets) <> 'array' then return false; end if;
      v_n := jsonb_array_length(v_offsets);
      if v_n < 1 or v_n > 3 then return false; end if;
      if exists (select 1 from jsonb_array_elements(v_offsets) e
                  where jsonb_typeof(e) <> 'number' or (e::text)::numeric <> trunc((e::text)::numeric)
                     or (e::text)::numeric not between 30 and 10080) then
        return false;
      end if;
      return (select count(distinct e::text) from jsonb_array_elements(v_offsets) e) = v_n;
    when 'attendance_confirmation' then
      return (select count(*) from jsonb_object_keys(p_timing)) = 1
         and jsonb_typeof(p_timing -> 'offset_minutes') = 'number'
         and ((p_timing ->> 'offset_minutes')::numeric) = trunc((p_timing ->> 'offset_minutes')::numeric)
         and ((p_timing ->> 'offset_minutes')::numeric) between 60 and 10080;
    when 'post_appointment_followup' then
      return (select count(*) from jsonb_object_keys(p_timing)) = 1
         and jsonb_typeof(p_timing -> 'delay_minutes') = 'number'
         and ((p_timing ->> 'delay_minutes')::numeric) = trunc((p_timing ->> 'delay_minutes')::numeric)
         and ((p_timing ->> 'delay_minutes')::numeric) between 60 and 20160;
    else
      -- Immediate keys and the maintenance reminder (uses each service's maintenance interval) take no timing.
      return p_timing = '{}'::jsonb;
  end case;
end;
$$;

-- ---------------------------------------------------------------------------
-- automation_rules
-- ---------------------------------------------------------------------------
create table public.automation_rules (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  key          public.automation_key not null,
  enabled      boolean not null,
  timing       jsonb not null default '{}'::jsonb,
  version      integer not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (workspace_id, key),
  constraint automation_rules_timing_valid check (public.is_valid_automation_timing(key, timing))
);
comment on table public.automation_rules is
  'One row per automation per workspace (seeded on workspace creation). Changed only through update_automation_rule().';

create trigger automation_rules_set_updated_at before update on public.automation_rules
  for each row execute function public.set_updated_at();
create trigger automation_rules_bump_version before update on public.automation_rules
  for each row execute function public.bump_version();

-- Defaults: transactional messages on; follow-up and maintenance (may be marketing) off until the professional opts in.
create or replace function public._seed_automation_rules(p_workspace_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.automation_rules (workspace_id, key, enabled, timing) values
    (p_workspace_id, 'appointment_confirmation', true, '{}'),
    (p_workspace_id, 'appointment_reminder', true, '{"offsets_minutes":[1440,120]}'),
    (p_workspace_id, 'attendance_confirmation', false, '{"offset_minutes":1440}'),
    (p_workspace_id, 'appointment_rescheduled', true, '{}'),
    (p_workspace_id, 'appointment_cancelled', true, '{}'),
    (p_workspace_id, 'post_appointment_followup', false, '{"delay_minutes":1440}'),
    (p_workspace_id, 'maintenance_reminder', false, '{}')
  on conflict do nothing;
$$;
revoke all on function public._seed_automation_rules(uuid) from public, anon, authenticated;

create or replace function public.workspaces_seed_automation_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._seed_automation_rules(new.id);
  return new;
end;
$$;
revoke all on function public.workspaces_seed_automation_rules() from public, anon, authenticated;
create trigger workspaces_seed_automation_rules after insert on public.workspaces
  for each row execute function public.workspaces_seed_automation_rules();

select public._seed_automation_rules(id) from public.workspaces;

-- ---------------------------------------------------------------------------
-- message_templates: workspace overrides of the platform defaults (defaults live in code, pt-BR + ja-JP).
-- ---------------------------------------------------------------------------
create table public.message_templates (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null references public.workspaces (id) on delete cascade,
  key                    public.automation_key not null,
  locale                 text not null check (locale in ('pt-BR', 'ja-JP')),
  body                   text not null check (char_length(btrim(body)) between 1 and 1000),
  -- WhatsApp template registered in the professional's WABA. Status is synced from Meta by the service role only.
  whatsapp_template_name text check (whatsapp_template_name is null or (whatsapp_template_name ~ '^[a-z0-9_]+$' and char_length(whatsapp_template_name) <= 512)),
  whatsapp_language      text check (whatsapp_language is null or whatsapp_language ~ '^[a-z]{2}(_[A-Z]{2})?$'),
  provider_status        public.template_provider_status not null default 'not_submitted',
  updated_by             uuid references auth.users (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint message_templates_unique unique (workspace_id, key, locale),
  -- Only the documented variables may appear between braces.
  constraint message_templates_variables check (
    body !~ '\{(?!(client_name|service_list|date|time|business_name|reschedule_hint)\})'
  )
);
comment on table public.message_templates is
  'Workspace overrides of default automation texts. No client data: variables are filled at send time.';

create trigger message_templates_set_updated_at before update on public.message_templates
  for each row execute function public.set_updated_at();

alter table public.automation_rules enable row level security;
alter table public.automation_rules force row level security;
alter table public.message_templates enable row level security;
alter table public.message_templates force row level security;

create policy automation_rules_select_member on public.automation_rules for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));
create policy message_templates_select_member on public.message_templates for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));

revoke all on public.automation_rules, public.message_templates from anon, authenticated;
grant select on public.automation_rules, public.message_templates to authenticated;

-- ---------------------------------------------------------------------------
-- Opt-out per channel identity (LINE unfollow, STOP keywords). Proactive messages skip opted-out identities.
-- ---------------------------------------------------------------------------
alter table public.client_identities add column opted_out_at timestamptz;
comment on column public.client_identities.opted_out_at is
  'Set when the client unfollows (LINE) or sends a stop keyword; cleared on follow or a start keyword.';

create or replace function public.set_identity_opt_out(p_connection_id uuid, p_external_user_id text, p_opted_out boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conn public.channel_connections;
begin
  select * into v_conn from public.channel_connections where id = p_connection_id;
  if not found then return false; end if;
  update public.client_identities
     set opted_out_at = case when p_opted_out then coalesce(opted_out_at, now()) else null end
   where workspace_id = v_conn.workspace_id and channel = v_conn.channel and external_user_id = p_external_user_id;
  return found;
end;
$$;
revoke all on function public.set_identity_opt_out(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.set_identity_opt_out(uuid, text, boolean) to service_role;

-- Whole-message keywords only (a sentence that merely contains "parar" is not an opt-out).
create or replace function public.messages_opt_out_keywords()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_text text := lower(btrim(coalesce(new.body, '')));
  v_identity uuid;
begin
  if new.direction <> 'inbound' or new.content_type <> 'text' then
    return new;
  end if;
  select client_identity_id into v_identity from public.conversations where id = new.conversation_id;
  if v_text in ('stop', 'parar', 'sair', '配信停止', '停止') then
    update public.client_identities set opted_out_at = coalesce(opted_out_at, now()) where id = v_identity;
  elsif v_text in ('start', 'voltar', '配信再開', '再開') then
    update public.client_identities set opted_out_at = null where id = v_identity;
  end if;
  return new;
end;
$$;
revoke all on function public.messages_opt_out_keywords() from public, anon, authenticated;
create trigger messages_opt_out_keywords after insert on public.messages
  for each row execute function public.messages_opt_out_keywords();
