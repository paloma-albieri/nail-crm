-- Phase 7: scheduling from appointment events, invalidation, execution-time revalidation, worker RPCs and settings RPCs.

-- Expected appointment status when a job runs.
create or replace function public._automation_expected_status(p_key public.automation_key)
returns public.appointment_status
language sql
immutable
set search_path = ''
as $$
  select case p_key
    when 'appointment_cancelled' then 'cancelled'::public.appointment_status
    when 'post_appointment_followup' then 'completed'::public.appointment_status
    when 'maintenance_reminder' then 'completed'::public.appointment_status
    else 'confirmed'::public.appointment_status
  end;
$$;

create or replace function public._automation_log(
  p_job public.notification_jobs, p_outcome text, p_reason text, p_channel public.channel_type default null
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.automation_execution_logs (workspace_id, notification_job_id, rule_key, outcome, reason, channel)
  values (p_job.workspace_id, p_job.id, p_job.rule_key, p_outcome, p_reason, p_channel);
$$;

-- Inserts one job unless the same occurrence already exists (dedupe key).
create or replace function public._schedule_notification(
  p_appt public.appointments, p_key public.automation_key, p_suffix text, p_run_at timestamptz, p_not_after timestamptz
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notification_jobs (workspace_id, rule_key, appointment_id, client_id, dedupe_key, run_at, not_after,
                                        appointment_version, appointment_start_at)
  select p_appt.workspace_id, p_key, p_appt.id, p_appt.client_id,
         p_key::text || ':' || p_suffix || ':' || p_appt.id::text || ':' || p_appt.version::text,
         p_run_at, greatest(p_not_after, p_run_at), p_appt.version, p_appt.start_at
  where p_not_after > now()
  on conflict (workspace_id, dedupe_key) do nothing;
$$;

-- Cancels pending jobs of an appointment (all keys, or the given ones).
create or replace function public._cancel_notifications(
  p_workspace_id uuid, p_appointment_id uuid, p_reason text, p_keys public.automation_key[] default null
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.notification_jobs;
  v_n integer := 0;
begin
  for v_job in
    update public.notification_jobs
       set status = 'cancelled', skip_reason = p_reason, locked_by = null, locked_until = null
     where workspace_id = p_workspace_id and appointment_id = p_appointment_id
       and status in ('scheduled', 'failed')
       and (p_keys is null or rule_key = any (p_keys))
    returning *
  loop
    perform public._automation_log(v_job, 'cancelled', p_reason);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

/*
 * Schedules the time-based jobs of a confirmed appointment (reminders, attendance confirmation) for the given keys.
 * Never schedules a reminder whose time has already passed (booked inside the reminder window).
 */
create or replace function public._schedule_upcoming(p_appt public.appointments, p_keys public.automation_key[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule public.automation_rules;
  v_offset integer;
  v_run timestamptz;
begin
  if p_appt.status <> 'confirmed' or p_appt.start_at <= now() then
    return;
  end if;
  for v_rule in
    select * from public.automation_rules
     where workspace_id = p_appt.workspace_id and enabled
       and key in ('appointment_reminder', 'attendance_confirmation') and key = any (p_keys)
  loop
    for v_offset in
      select (e::text)::integer from jsonb_array_elements(
        case when v_rule.key = 'appointment_reminder' then v_rule.timing -> 'offsets_minutes'
             else jsonb_build_array(v_rule.timing -> 'offset_minutes') end) e
    loop
      v_run := p_appt.start_at - make_interval(mins => v_offset);
      if v_run > now() then
        -- Tolerance: half the offset, at most one hour, and never after the start.
        perform public._schedule_notification(p_appt, v_rule.key, v_offset::text, v_run,
          least(p_appt.start_at, v_run + least(interval '60 minutes', make_interval(mins => v_offset / 2))));
      end if;
    end loop;
  end loop;
end;
$$;

-- True when the AI made the appointment's current status (booked/cancelled it inside the chat).
create or replace function public._changed_by_ai(p_appt public.appointments)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select h.actor_type = 'ai' from public.appointment_status_history h
                    where h.appointment_id = p_appt.id and h.to_status = p_appt.status
                    order by h.occurred_at desc limit 1), false);
$$;

/*
 * Immediate message (confirmation, rescheduled, cancelled) when the rule is enabled. When the AI made the change,
 * the job waits 2 minutes so the AI's own chat reply lands first and the duplicate check can see it.
 */
create or replace function public._schedule_immediate(p_appt public.appointments, p_key public.automation_key)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.automation_rules
              where workspace_id = p_appt.workspace_id and key = p_key and enabled) then
    perform public._schedule_notification(p_appt, p_key, 'now',
      now() + case when public._changed_by_ai(p_appt) then interval '2 minutes' else interval '0' end,
      case when p_key = 'appointment_cancelled' then now() + interval '6 hours'
           else least(p_appt.start_at, now() + interval '6 hours') end);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Consumer of appointment domain events (runs in the same transaction as the change).
-- ---------------------------------------------------------------------------
create or replace function public.domain_events_automations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appt public.appointments;
  v_from uuid := nullif(new.payload ->> 'rescheduled_from_id', '')::uuid;
  v_rule public.automation_rules;
  v_days integer;
  v_run timestamptz;
begin
  if new.aggregate_type <> 'appointment' then
    return new;
  end if;
  select * into v_appt from public.appointments where id = new.aggregate_id;
  if not found then
    return new;
  end if;

  if v_from is not null then
    perform public._cancel_notifications(new.workspace_id, v_from, 'rescheduled');
  end if;

  case new.type
    when 'appointment.confirmed' then
      perform public._schedule_immediate(v_appt,
        case when v_from is null then 'appointment_confirmation' else 'appointment_rescheduled' end::public.automation_key);
      perform public._schedule_upcoming(v_appt, enum_range(null::public.automation_key));
    when 'appointment.cancelled' then
      perform public._cancel_notifications(new.workspace_id, v_appt.id, 'appointment_cancelled');
      -- Only appointments the client already had confirmed get a cancellation notice.
      if new.payload ->> 'from' = 'confirmed' and coalesce(v_appt.cancel_reason, '') <> 'rescheduled' then
        perform public._schedule_immediate(v_appt, 'appointment_cancelled');
      end if;
    when 'appointment.completed' then
      perform public._cancel_notifications(new.workspace_id, v_appt.id, 'appointment_completed');
      select * into v_rule from public.automation_rules
       where workspace_id = v_appt.workspace_id and key = 'post_appointment_followup' and enabled;
      if found then
        v_run := greatest(v_appt.end_at, now()) + make_interval(mins => (v_rule.timing ->> 'delay_minutes')::integer);
        perform public._schedule_notification(v_appt, 'post_appointment_followup', 'after', v_run,
          v_run + interval '12 hours');
      end if;
      if exists (select 1 from public.automation_rules
                  where workspace_id = v_appt.workspace_id and key = 'maintenance_reminder' and enabled) then
        select max(s.maintenance_interval_days) into v_days
          from public.appointment_items i join public.services s on s.id = i.service_id
         where i.appointment_id = v_appt.id and i.item_type = 'service';
        if v_days is not null then
          v_run := v_appt.start_at + make_interval(days => v_days);
          perform public._schedule_notification(v_appt, 'maintenance_reminder', v_days::text, v_run,
            v_run + interval '7 days');
        end if;
      end if;
    when 'appointment.no_show', 'appointment.rejected', 'appointment.expired' then
      perform public._cancel_notifications(new.workspace_id, v_appt.id, replace(new.type, '.', '_'));
    else
      null;
  end case;
  return new;
end;
$$;
revoke all on function public.domain_events_automations() from public, anon, authenticated;
create trigger domain_events_automations after insert on public.domain_events
  for each row execute function public.domain_events_automations();

-- ---------------------------------------------------------------------------
-- Worker RPCs (service role only).
-- ---------------------------------------------------------------------------
create or replace function public.claim_notification_jobs(p_worker text, p_limit integer default 20)
returns setof public.notification_jobs
language sql
security definer
set search_path = ''
as $$
  update public.notification_jobs j
     set status = 'processing', locked_by = p_worker, locked_until = now() + interval '2 minutes',
         attempts = j.attempts + 1
   where j.id in (
     select id from public.notification_jobs
      where (status in ('scheduled', 'failed') and run_at <= now())
         or (status = 'processing' and locked_until < now())
      order by run_at
      limit least(greatest(p_limit, 1), 50)
      for update skip locked)
  returning j.*;
$$;

create or replace function public._finish_notification(
  p_job public.notification_jobs, p_status public.notification_status, p_reason text,
  p_channel public.channel_type default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notification_jobs
     set status = p_status, skip_reason = case when p_status = 'skipped' then p_reason else skip_reason end,
         locked_by = null, locked_until = null, channel = coalesce(p_channel, channel)
   where id = p_job.id;
  perform public._automation_log(p_job, p_status::text, p_reason, p_channel);
end;
$$;

create or replace function public.automation_skip_job(p_job_id uuid, p_reason text, p_channel public.channel_type default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.notification_jobs;
begin
  select * into v_job from public.notification_jobs where id = p_job_id and status = 'processing' for update;
  if found then
    perform public._finish_notification(v_job, 'skipped', lower(left(p_reason, 60)), p_channel);
  end if;
end;
$$;

create or replace function public.automation_fail_job(p_job_id uuid, p_error text, p_retryable boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.notification_jobs;
begin
  select * into v_job from public.notification_jobs where id = p_job_id and status = 'processing' for update;
  if not found then return; end if;
  if p_retryable and v_job.attempts < v_job.max_attempts
     and now() + public._retry_delay(v_job.attempts) <= v_job.not_after then
    update public.notification_jobs
       set status = 'failed', last_error = left(p_error, 200), run_at = now() + public._retry_delay(v_job.attempts),
           locked_by = null, locked_until = null
     where id = v_job.id;
    perform public._automation_log(v_job, 'failed', left(regexp_replace(p_error, '[^A-Za-z0-9_]', '_', 'g'), 80));
  else
    update public.notification_jobs set last_error = left(p_error, 200) where id = v_job.id;
    perform public._finish_notification(v_job, 'dead_letter',
      left(regexp_replace(p_error, '[^A-Za-z0-9_]', '_', 'g'), 80));
  end if;
end;
$$;

/*
 * Execution-time revalidation (AUTOMATION_ENGINE §4). Returns the rendering context, or null after marking the job
 * skipped. Checks: job still processing; workspace usable; rule enabled; appointment still in the expected status
 * and at the same start; not too late; consent; no duplicate of a reply the AI just sent; a reachable channel.
 * Channel/window/template policy is decided by the caller (Messaging Policy Engine) from the candidates returned.
 */
create or replace function public.automation_job_context(p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.notification_jobs;
  v_ws public.workspaces;
  v_appt public.appointments;
  v_client public.clients;
  v_reason text;
  v_candidates jsonb;
  v_templates jsonb;
  v_services jsonb;
  v_marketing_consent boolean;
begin
  select * into v_job from public.notification_jobs where id = p_job_id and status = 'processing' for update;
  if not found then return null; end if;
  select * into v_ws from public.workspaces where id = v_job.workspace_id;
  select * into v_appt from public.appointments where id = v_job.appointment_id;
  select * into v_client from public.clients where id = v_job.client_id;

  v_reason := case
    when v_ws.status in ('suspended', 'pending_deletion', 'deleted') then 'workspace_inactive'
    when not exists (select 1 from public.automation_rules
                      where workspace_id = v_job.workspace_id and key = v_job.rule_key and enabled) then 'rule_disabled'
    when v_appt.id is null or v_client.id is null or v_client.deleted_at is not null then 'appointment_missing'
    when v_appt.status <> public._automation_expected_status(v_job.rule_key) then 'appointment_status_changed'
    when v_appt.start_at <> v_job.appointment_start_at then 'appointment_rescheduled'
    when now() > v_job.not_after then 'too_late'
    when v_job.rule_key in ('appointment_reminder', 'attendance_confirmation', 'appointment_confirmation',
                            'appointment_rescheduled') and now() >= v_appt.start_at then 'appointment_started'
  end;

  -- Consent: transactional messages stop only on an explicit withdrawal; marketing-like content needs an opt-in.
  if v_reason is null then
    v_marketing_consent := public.has_consent(v_job.workspace_id, v_job.client_id, 'messaging_marketing');
    if exists (select 1 from public.current_consents c
                where c.workspace_id = v_job.workspace_id and c.client_id = v_job.client_id
                  and c.purpose = 'messaging_transactional' and not c.granted) then
      v_reason := 'consent_withdrawn';
    elsif v_job.rule_key = 'maintenance_reminder' and not v_marketing_consent then
      v_reason := 'consent_required';
    end if;
  end if;

  -- The AI already told the client in chat (booked/cancelled in the same conversation): avoid a duplicate message.
  if v_reason is null and v_job.rule_key in ('appointment_confirmation', 'appointment_rescheduled', 'appointment_cancelled')
     and public._changed_by_ai(v_appt)
     and exists (select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
                  where c.workspace_id = v_job.workspace_id and c.client_id = v_job.client_id
                    and m.direction = 'outbound' and m.author_type = 'ai'
                    and m.created_at >= v_job.created_at - interval '5 minutes') then
    v_reason := 'ai_already_replied';
  end if;

  if v_reason is null then
    select coalesce(jsonb_agg(jsonb_build_object(
             'conversationId', c.id, 'channel', c.channel, 'connectionStatus', cc.status,
             'windowExpiresAt', c.service_window_expires_at, 'optedOut', i.opted_out_at is not null)
             order by c.last_inbound_at desc nulls last), '[]'::jsonb)
      into v_candidates
      from public.conversations c
      join public.channel_connections cc on cc.id = c.channel_connection_id
      join public.client_identities i on i.id = c.client_identity_id
     where c.workspace_id = v_job.workspace_id and c.client_id = v_job.client_id and c.status <> 'archived';
    if jsonb_array_length(v_candidates) = 0 then
      v_reason := 'no_channel';
    end if;
  end if;

  if v_reason is not null then
    perform public._finish_notification(v_job, 'skipped', v_reason);
    return null;
  end if;

  select coalesce(jsonb_object_agg(t.locale, jsonb_build_object(
           'body', t.body, 'whatsappTemplateName', t.whatsapp_template_name,
           'whatsappLanguage', t.whatsapp_language, 'providerStatus', t.provider_status)), '{}'::jsonb)
    into v_templates
    from public.message_templates t where t.workspace_id = v_job.workspace_id and t.key = v_job.rule_key;
  select coalesce(jsonb_agg(i.name_snapshot order by i.position), '[]'::jsonb) into v_services
    from public.appointment_items i where i.appointment_id = v_appt.id and i.item_type = 'service';

  return jsonb_build_object(
    'jobId', v_job.id, 'ruleKey', v_job.rule_key, 'attempt', v_job.attempts,
    'workspace', jsonb_build_object('id', v_ws.id, 'name', v_ws.name, 'locale', v_ws.locale, 'timezone', v_ws.timezone),
    'client', jsonb_build_object('name', coalesce(nullif(v_client.preferred_name, ''), v_client.full_name),
                                 'locale', v_client.preferred_locale,
                                 'marketingConsent', v_marketing_consent),
    'appointment', jsonb_build_object('startAt', v_appt.start_at, 'services', v_services),
    'templates', v_templates,
    'candidates', v_candidates);
end;
$$;

/*
 * Queues the rendered message on the chosen conversation (idempotency notif:{jobId}) and marks the job sent.
 * Re-checks connection, opt-out and the free-form window (a template is required outside it).
 */
create or replace function public.automation_enqueue_message(
  p_job_id uuid, p_conversation_id uuid, p_body text, p_template jsonb default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.notification_jobs;
  v_conv public.conversations;
  v_conn public.channel_connections;
  v_msg public.messages;
  v_key text := 'notif:' || p_job_id::text;
begin
  select * into v_job from public.notification_jobs where id = p_job_id for update;
  if not found then return null; end if;
  select * into v_msg from public.messages where workspace_id = v_job.workspace_id and idempotency_key = v_key;
  if found then return v_msg.id; end if;
  if v_job.status <> 'processing' then return null; end if;
  if char_length(btrim(coalesce(p_body, ''))) = 0 or char_length(p_body) > 4096 then
    raise exception 'invalid body' using errcode = '22023';
  end if;

  select * into v_conv from public.conversations
   where id = p_conversation_id and workspace_id = v_job.workspace_id and client_id = v_job.client_id for update;
  if not found then
    perform public._fail('NOT_FOUND');
  end if;
  select * into v_conn from public.channel_connections where id = v_conv.channel_connection_id;
  if v_conn.status <> 'connected' then
    perform public._fail('CHANNEL_NOT_CONNECTED');
  end if;
  if exists (select 1 from public.client_identities where id = v_conv.client_identity_id and opted_out_at is not null) then
    perform public._fail('OPTED_OUT');
  end if;
  if public._service_window(v_conn.channel) is not null and p_template is null
     and (v_conv.service_window_expires_at is null or v_conv.service_window_expires_at <= now()) then
    perform public._fail('WINDOW_CLOSED');
  end if;
  if p_template is not null and v_conn.channel <> 'whatsapp' then
    raise exception 'templates are WhatsApp only' using errcode = '22023';
  end if;

  insert into public.messages (workspace_id, conversation_id, channel_connection_id, direction, author_type,
                               content_type, body, media, delivery_status, idempotency_key)
  values (v_job.workspace_id, v_conv.id, v_conn.id, 'outbound', 'system',
          case when p_template is null then 'text' else 'template' end::public.message_content_type,
          p_body, case when p_template is null then null else jsonb_build_object('template', p_template) end,
          'queued', v_key)
  returning * into v_msg;
  insert into public.outbound_message_jobs (workspace_id, conversation_id, message_id, channel_connection_id,
                                            idempotency_key)
  values (v_job.workspace_id, v_conv.id, v_msg.id, v_conn.id, v_key);
  update public.conversations
     set last_message_at = v_msg.created_at, last_message_preview = left(p_body, 120), version = version + 1
   where id = v_conv.id;

  update public.notification_jobs set message_id = v_msg.id where id = v_job.id;
  perform public._finish_notification(v_job, 'sent', null, v_conn.channel);
  if v_job.rule_key = 'attendance_confirmation' then
    update public.appointments set attendance_status = 'requested'
     where id = v_job.appointment_id and attendance_status = 'not_requested';
  end if;
  return v_msg.id;
end;
$$;

-- Retention: logs 180 days; finished jobs 180 days after their run time.
create or replace function public.purge_automation_history()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.automation_execution_logs where created_at < now() - interval '180 days';
  delete from public.notification_jobs
   where status in ('sent', 'skipped', 'cancelled', 'dead_letter') and run_at < now() - interval '180 days';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public._automation_expected_status(public.automation_key) from public, anon;
revoke all on function public._automation_log(public.notification_jobs, text, text, public.channel_type) from public, anon, authenticated;
revoke all on function public._schedule_notification(public.appointments, public.automation_key, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public._cancel_notifications(uuid, uuid, text, public.automation_key[]) from public, anon, authenticated;
revoke all on function public._schedule_upcoming(public.appointments, public.automation_key[]) from public, anon, authenticated;
revoke all on function public._changed_by_ai(public.appointments) from public, anon, authenticated;
revoke all on function public._schedule_immediate(public.appointments, public.automation_key) from public, anon, authenticated;
revoke all on function public._finish_notification(public.notification_jobs, public.notification_status, text, public.channel_type) from public, anon, authenticated;
revoke all on function public.claim_notification_jobs(text, integer) from public, anon, authenticated;
revoke all on function public.automation_skip_job(uuid, text, public.channel_type) from public, anon, authenticated;
revoke all on function public.automation_fail_job(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.automation_job_context(uuid) from public, anon, authenticated;
revoke all on function public.automation_enqueue_message(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.purge_automation_history() from public, anon, authenticated;
grant execute on function public.claim_notification_jobs(text, integer) to service_role;
grant execute on function public.automation_skip_job(uuid, text, public.channel_type) to service_role;
grant execute on function public.automation_fail_job(uuid, text, boolean) to service_role;
grant execute on function public.automation_job_context(uuid) to service_role;
grant execute on function public.automation_enqueue_message(uuid, uuid, text, jsonb) to service_role;
grant execute on function public.purge_automation_history() to service_role;

-- ---------------------------------------------------------------------------
-- Settings RPCs (professional). Audited.
-- ---------------------------------------------------------------------------
create or replace function public.update_automation_rule(
  p_workspace_id uuid, p_key public.automation_key, p_enabled boolean, p_timing jsonb, p_expected_version integer
) returns public.automation_rules
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.automation_rules;
  v_row public.automation_rules;
  v_appt public.appointments;
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_old from public.automation_rules where workspace_id = p_workspace_id and key = p_key for update;
  if not found then
    perform public._fail('NOT_FOUND');
  end if;
  if v_old.version <> p_expected_version then
    perform public._fail('VERSION_CONFLICT');
  end if;
  update public.automation_rules set enabled = p_enabled, timing = coalesce(p_timing, timing)
   where workspace_id = p_workspace_id and key = p_key
  returning * into v_row;

  -- Pending jobs follow the new setting: cancel them, then (re)schedule upcoming time-based ones.
  if v_old.enabled <> v_row.enabled or v_old.timing <> v_row.timing then
    perform public._cancel_notifications(p_workspace_id, j.appointment_id, 'rule_changed', array[p_key])
       from (select distinct appointment_id from public.notification_jobs
              where workspace_id = p_workspace_id and rule_key = p_key and status in ('scheduled', 'failed')) j;
    if v_row.enabled and p_key in ('appointment_reminder', 'attendance_confirmation') then
      for v_appt in select * from public.appointments
                     where workspace_id = p_workspace_id and status = 'confirmed' and start_at > now()
      loop
        perform public._schedule_upcoming(v_appt, array[p_key]);
      end loop;
    end if;
  end if;

  perform public.write_audit_log(p_workspace_id, 'user', auth.uid(), 'automation_rule.updated', 'automation_rule', null,
    jsonb_build_object('key', p_key, 'enabled', v_row.enabled, 'timing', v_row.timing));
  return v_row;
end;
$$;

create or replace function public.save_message_template(
  p_workspace_id uuid, p_key public.automation_key, p_locale text, p_body text
) returns public.message_templates
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.message_templates;
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.message_templates (workspace_id, key, locale, body, updated_by)
  values (p_workspace_id, p_key, p_locale, btrim(p_body), auth.uid())
  on conflict (workspace_id, key, locale) do update set body = excluded.body, updated_by = excluded.updated_by
  returning * into v_row;
  perform public.write_audit_log(p_workspace_id, 'user', auth.uid(), 'message_template.saved', 'message_template', v_row.id,
    jsonb_build_object('key', p_key, 'locale', p_locale));
  return v_row;
end;
$$;

-- Back to the platform default text (removes the workspace's customised text only).
create or replace function public.reset_message_template(p_workspace_id uuid, p_key public.automation_key, p_locale text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.message_templates where workspace_id = p_workspace_id and key = p_key and locale = p_locale;
  perform public.write_audit_log(p_workspace_id, 'user', auth.uid(), 'message_template.reset', 'message_template', null,
    jsonb_build_object('key', p_key, 'locale', p_locale));
end;
$$;

revoke all on function public.update_automation_rule(uuid, public.automation_key, boolean, jsonb, integer) from public, anon;
revoke all on function public.save_message_template(uuid, public.automation_key, text, text) from public, anon;
revoke all on function public.reset_message_template(uuid, public.automation_key, text) from public, anon;
grant execute on function public.update_automation_rule(uuid, public.automation_key, boolean, jsonb, integer) to authenticated;
grant execute on function public.save_message_template(uuid, public.automation_key, text, text) to authenticated;
grant execute on function public.reset_message_template(uuid, public.automation_key, text) to authenticated;
