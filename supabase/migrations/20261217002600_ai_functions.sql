-- AI receptionist database functions (Phase 6, P6-04). docs/AI_ARCHITECTURE.md §3, §5, §7, §9.
-- Service-role functions are called by the worker after the server decided the permission; they re-check
-- conversation state (control mode, lock, window) so a stale run can never act. Authenticated RPCs are the
-- professional's controls (take over, hand back, decide approvals).

-- Active settings of a workspace (null = AI disabled).
create or replace function public._active_ai_settings(p_workspace_id uuid)
returns public.ai_setting_versions
language sql
stable
set search_path = ''
as $$
  select v.* from public.ai_settings s
    join public.ai_setting_versions v on v.id = s.active_version_id
   where s.workspace_id = p_workspace_id;
$$;
revoke all on function public._active_ai_settings(uuid) from public, anon, authenticated;

-- New conversations start in AI mode when the workspace has an enabled AI receptionist.
create or replace function public.conversations_default_control_mode()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.ai_setting_versions := public._active_ai_settings(new.workspace_id);
begin
  if v_settings.id is not null and v_settings.autonomy_mode <> 'disabled' then
    new.control_mode := 'ai';
  end if;
  return new;
end;
$$;
create trigger conversations_default_control_mode before insert on public.conversations
  for each row execute function public.conversations_default_control_mode();

/*
 * After a message is stored:
 * - client message in an AI conversation → schedule (or push back) the AI turn: debounce of 3 s batches bursts;
 * - professional message → clears the AI draft; in supervised/autonomous mode it is a takeover (control → human).
 */
create or replace function public.messages_ai_hooks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_settings public.ai_setting_versions;
begin
  select * into v_conv from public.conversations where id = new.conversation_id;
  v_settings := public._active_ai_settings(new.workspace_id);
  if new.direction = 'inbound' then
    if v_conv.control_mode = 'ai' and v_settings.id is not null and v_settings.autonomy_mode <> 'disabled'
       and new.content_type = 'text' then
      insert into public.ai_turn_jobs (workspace_id, conversation_id, trigger_message_id, run_after)
      values (new.workspace_id, new.conversation_id, new.id, now() + interval '3 seconds')
      on conflict (conversation_id) where status = 'scheduled'
      do update set trigger_message_id = excluded.trigger_message_id, run_after = excluded.run_after;
    end if;
  elsif new.author_type = 'professional' then
    update public.conversations
       set ai_draft_run_id = null,
           control_mode = case when control_mode = 'ai' and coalesce(v_settings.autonomy_mode, 'disabled')
                                    in ('supervised', 'autonomous') then 'human'::public.control_mode
                               else control_mode end,
           taken_over_by = case when control_mode = 'ai' and coalesce(v_settings.autonomy_mode, 'disabled')
                                     in ('supervised', 'autonomous') then new.author_user_id else taken_over_by end,
           taken_over_at = case when control_mode = 'ai' and coalesce(v_settings.autonomy_mode, 'disabled')
                                     in ('supervised', 'autonomous') then now() else taken_over_at end
     where id = new.conversation_id;
    update public.ai_turn_jobs set status = 'cancelled'
     where conversation_id = new.conversation_id and status = 'scheduled'
       and coalesce(v_settings.autonomy_mode, 'disabled') in ('supervised', 'autonomous');
  end if;
  return null;
end;
$$;
create trigger messages_ai_hooks after insert on public.messages
  for each row execute function public.messages_ai_hooks();

-- Professional: take over (human) or hand the conversation back to the AI.
create or replace function public.set_conversation_control_mode(p_conversation_id uuid, p_mode public.control_mode)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_settings public.ai_setting_versions;
begin
  select * into v_conv from public.conversations where id = p_conversation_id for update;
  if not found or not public.can_write_workspace(v_conv.workspace_id) then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  if p_mode = 'paused' then
    perform public._fail('INVALID_TRANSITION');
  end if;
  if p_mode = 'ai' then
    v_settings := public._active_ai_settings(v_conv.workspace_id);
    if v_settings.id is null or v_settings.autonomy_mode = 'disabled' then
      perform public._fail('AI_DISABLED');
    end if;
  end if;
  update public.conversations
     set control_mode = p_mode,
         taken_over_by = case when p_mode = 'human' then auth.uid() else null end,
         taken_over_at = case when p_mode = 'human' then now() else null end,
         ai_lock_run_id = case when p_mode = 'human' then null else ai_lock_run_id end,
         ai_lock_expires_at = case when p_mode = 'human' then null else ai_lock_expires_at end,
         version = version + 1
   where id = p_conversation_id;
  if p_mode = 'human' then
    update public.ai_turn_jobs set status = 'cancelled'
     where conversation_id = p_conversation_id and status = 'scheduled';
  end if;
  perform public.write_audit_log(v_conv.workspace_id, 'user', auth.uid(), 'conversation.control_changed',
    'conversation', p_conversation_id, jsonb_build_object('from', v_conv.control_mode, 'to', p_mode));
end;
$$;
revoke all on function public.set_conversation_control_mode(uuid, public.control_mode) from public, anon;
grant execute on function public.set_conversation_control_mode(uuid, public.control_mode) to authenticated;

-- ---------------------------------------------------------------------------
-- Worker (service role)
-- ---------------------------------------------------------------------------
-- p_ahead_seconds > 0 (inline runs right after a user action) skips the debounce wait.
create or replace function public.claim_ai_turn_jobs(p_worker text, p_limit integer default 10,
                                                     p_ahead_seconds integer default 0)
returns setof public.ai_turn_jobs
language sql
security definer
set search_path = ''
as $$
  update public.ai_turn_jobs j
     set status = 'running', attempts = j.attempts + 1, locked_by = p_worker,
         locked_until = now() + interval '4 minutes'
   where j.id in (
     select id from public.ai_turn_jobs
      where (status in ('scheduled', 'failed')
             and run_after <= now() + make_interval(secs => least(greatest(p_ahead_seconds, 0), 10)))
         or (status = 'running' and locked_until < now())
      order by run_after
      limit p_limit
      for update skip locked)
  returning j.*;
$$;

/*
 * Starts a run for a job. Returns the run, or null when the turn must not happen now: the job is cancelled when the
 * conversation left AI mode or AI is disabled, and pushed back 5 s while another run holds the lock.
 * Rate limit: 30 runs per conversation per hour, then handoff.
 */
create or replace function public.ai_begin_run(p_job_id uuid, p_provider text, p_model text)
returns public.ai_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.ai_turn_jobs;
  v_conv public.conversations;
  v_settings public.ai_setting_versions;
  v_run public.ai_runs;
begin
  select * into v_job from public.ai_turn_jobs where id = p_job_id;
  if not found then return null; end if;
  select * into v_conv from public.conversations where id = v_job.conversation_id for update;
  v_settings := public._active_ai_settings(v_conv.workspace_id);
  if v_conv.control_mode <> 'ai' or v_settings.id is null or v_settings.autonomy_mode = 'disabled' then
    update public.ai_turn_jobs set status = 'cancelled', locked_until = null where id = p_job_id;
    return null;
  end if;
  if v_conv.ai_lock_run_id is not null and v_conv.ai_lock_expires_at > now() then
    begin
      update public.ai_turn_jobs set status = 'scheduled', run_after = now() + interval '5 seconds', locked_until = null
       where id = p_job_id;
    exception when unique_violation then
      -- A newer turn is already scheduled for this conversation and will see the same history.
      update public.ai_turn_jobs set status = 'cancelled', locked_until = null where id = p_job_id;
    end;
    return null;
  end if;
  if (select count(*) from public.ai_runs r
       where r.conversation_id = v_conv.id and r.mode = 'live' and r.created_at > now() - interval '1 hour') >= 30 then
    update public.conversations set control_mode = 'paused', status = 'waiting_for_professional', version = version + 1
     where id = v_conv.id;
    insert into public.ai_runs (workspace_id, conversation_id, trigger_message_id, mode, settings_version_id, provider,
                                model, status, autonomy_mode, error_code, handoff_reason, finished_at)
    values (v_conv.workspace_id, v_conv.id, v_job.trigger_message_id, 'live', v_settings.id, p_provider, p_model,
            'handed_off', v_settings.autonomy_mode, 'RATE_LIMITED', 'rate_limited', clock_timestamp())
    returning * into v_run;
    update public.ai_turn_jobs set status = 'cancelled', locked_until = null where id = p_job_id;
    return v_run;
  end if;
  insert into public.ai_runs (workspace_id, conversation_id, trigger_message_id, mode, settings_version_id, provider,
                              model, autonomy_mode)
  values (v_conv.workspace_id, v_conv.id, v_job.trigger_message_id, 'live', v_settings.id, p_provider, p_model,
          v_settings.autonomy_mode)
  returning * into v_run;
  update public.conversations set ai_lock_run_id = v_run.id, ai_lock_expires_at = now() + interval '3 minutes'
   where id = v_conv.id;
  return v_run;
end;
$$;

-- Playground runs: no conversation, no lock, no outbound.
create or replace function public.ai_begin_playground_run(p_workspace_id uuid, p_settings_version_id uuid,
                                                          p_provider text, p_model text)
returns public.ai_runs
language sql
security definer
set search_path = ''
as $$
  insert into public.ai_runs (workspace_id, mode, settings_version_id, provider, model, autonomy_mode)
  select p_workspace_id, 'playground', v.id, p_provider, p_model, v.autonomy_mode
    from public.ai_setting_versions v where v.workspace_id = p_workspace_id and v.id = p_settings_version_id
  returning *;
$$;

-- Internal: the run must be live, running and still own the conversation (AI mode + lock).
create or replace function public._ai_run_conversation(p_run_id uuid)
returns public.conversations
language plpgsql
set search_path = ''
as $$
declare
  v_run public.ai_runs;
  v_conv public.conversations;
begin
  select * into v_run from public.ai_runs where id = p_run_id;
  if not found or v_run.mode <> 'live' or v_run.status <> 'running' then
    perform public._fail('RUN_NOT_ACTIVE');
  end if;
  select * into v_conv from public.conversations where id = v_run.conversation_id for update;
  if v_conv.control_mode <> 'ai' or v_conv.ai_lock_run_id is distinct from p_run_id then
    perform public._fail('RUN_NOT_ACTIVE');
  end if;
  return v_conv;
end;
$$;
revoke all on function public._ai_run_conversation(uuid) from public, anon, authenticated;

/*
 * Queues the AI reply. Returns the message id, or null when the reply is dropped (professional took over,
 * lock lost, window closed or channel disconnected). Idempotent per run.
 */
create or replace function public.ai_post_reply(p_run_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.ai_runs;
  v_conv public.conversations;
  v_conn public.channel_connections;
  v_msg public.messages;
  v_key text := 'ai:' || p_run_id::text;
begin
  select * into v_run from public.ai_runs where id = p_run_id;
  if not found then return null; end if;
  select * into v_msg from public.messages where workspace_id = v_run.workspace_id and idempotency_key = v_key;
  if found then return v_msg.id; end if;
  begin
    v_conv := public._ai_run_conversation(p_run_id);
  exception when sqlstate 'P0001' then
    return null;
  end;
  if char_length(btrim(coalesce(p_body, ''))) = 0 or char_length(p_body) > 4096 then
    raise exception 'invalid body' using errcode = '22023';
  end if;
  select * into v_conn from public.channel_connections where id = v_conv.channel_connection_id;
  if v_conn.status <> 'connected' then return null; end if;
  if v_conn.channel = 'instagram' and octet_length(convert_to(p_body, 'UTF8')) > 1000 then return null; end if;
  if public._service_window(v_conn.channel) is not null
     and (v_conv.service_window_expires_at is null or v_conv.service_window_expires_at <= now()) then
    return null;
  end if;
  insert into public.messages (workspace_id, conversation_id, channel_connection_id, direction, author_type,
                               content_type, body, delivery_status, idempotency_key, ai_run_id)
  values (v_conv.workspace_id, v_conv.id, v_conn.id, 'outbound', 'ai', 'text', p_body, 'queued', v_key, p_run_id)
  returning * into v_msg;
  insert into public.outbound_message_jobs (workspace_id, conversation_id, message_id, channel_connection_id,
                                            idempotency_key)
  values (v_conv.workspace_id, v_conv.id, v_msg.id, v_conn.id, v_key);
  update public.conversations
     set last_message_at = v_msg.created_at, status = 'waiting_for_customer',
         last_message_preview = left(p_body, 120), version = version + 1
   where id = v_conv.id;
  return v_msg.id;
end;
$$;

-- draft_only: keeps the suggested reply for the professional instead of sending it.
create or replace function public.ai_save_draft(p_run_id uuid, p_body text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
begin
  begin
    v_conv := public._ai_run_conversation(p_run_id);
  exception when sqlstate 'P0001' then
    return false;
  end;
  update public.ai_runs set draft_reply = left(p_body, 4096) where id = p_run_id;
  update public.conversations set ai_draft_run_id = p_run_id where id = v_conv.id;
  return true;
end;
$$;

-- Handoff (§9): the professional must answer; the AI stops until she hands the conversation back.
create or replace function public.ai_handoff(p_run_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.ai_runs;
begin
  select * into v_run from public.ai_runs where id = p_run_id;
  if not found or v_run.mode <> 'live' then return; end if;
  update public.conversations
     set control_mode = case when control_mode = 'ai' then 'paused'::public.control_mode else control_mode end,
         status = 'waiting_for_professional', version = version + 1
   where id = v_run.conversation_id;
  update public.ai_runs set handoff_reason = left(p_reason, 60) where id = p_run_id;
end;
$$;

/*
 * Closes a run: stats, usage metering (idempotent per run), lock release, job completion.
 * p_job_ok = false schedules a retry (1 min) until max_attempts, then dead-letters the job and hands off.
 */
create or replace function public.ai_finish_run(
  p_run_id uuid,
  p_status public.ai_run_status,
  p_input_tokens integer,
  p_output_tokens integer,
  p_tool_calls integer,
  p_latency_ms integer,
  p_error_code text,
  p_prompt_hash text,
  p_memory_ids uuid[],
  p_job_id uuid,
  p_job_ok boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.ai_runs;
  v_job public.ai_turn_jobs;
begin
  update public.ai_runs
     set status = case when status = 'running' then p_status else status end,
         input_tokens = greatest(p_input_tokens, 0), output_tokens = greatest(p_output_tokens, 0),
         tool_calls = greatest(p_tool_calls, 0), latency_ms = p_latency_ms, error_code = left(p_error_code, 100),
         prompt_hash = left(p_prompt_hash, 128), context_memory_ids = coalesce(p_memory_ids, '{}'),
         finished_at = clock_timestamp()
   where id = p_run_id
  returning * into v_run;
  if not found then return; end if;

  insert into public.usage_events (workspace_id, metric, quantity, source_ref, idempotency_key)
  values (v_run.workspace_id, 'ai_requests', 1, v_run.id, 'ai_requests:' || v_run.id),
         (v_run.workspace_id, 'ai_input_tokens', v_run.input_tokens, v_run.id, 'ai_input_tokens:' || v_run.id),
         (v_run.workspace_id, 'ai_output_tokens', v_run.output_tokens, v_run.id, 'ai_output_tokens:' || v_run.id)
  on conflict (workspace_id, idempotency_key) do nothing;

  if v_run.conversation_id is not null then
    update public.conversations set ai_lock_run_id = null, ai_lock_expires_at = null
     where id = v_run.conversation_id and ai_lock_run_id = v_run.id;
  end if;

  if p_job_id is not null then
    select * into v_job from public.ai_turn_jobs where id = p_job_id for update;
    if p_job_ok then
      update public.ai_turn_jobs set status = 'succeeded', locked_by = null, locked_until = null where id = p_job_id;
    elsif v_job.attempts >= v_job.max_attempts then
      update public.ai_turn_jobs set status = 'dead_letter', last_error = left(p_error_code, 200), locked_until = null
       where id = p_job_id;
      perform public.ai_handoff(p_run_id, 'ai_failure');
    else
      update public.ai_turn_jobs
         set status = 'failed', last_error = left(p_error_code, 200), run_after = now() + interval '1 minute',
             locked_until = null
       where id = p_job_id;
    end if;
  end if;
end;
$$;

/*
 * Booking by the AI (tool create_appointment). Client comes from the run's conversation, never from arguments.
 * Status: confirmed, unless the server permission said requires_approval, the workspace does not auto-confirm
 * new clients, or a memory rule requires manual approval (inside _book_appointment). A pending_approval booking
 * holds the slot and gets an approval request.
 */
create or replace function public.ai_book_appointment(
  p_run_id uuid,
  p_service_ids uuid[],
  p_addon_ids uuid[],
  p_start_at timestamptz,
  p_requires_approval boolean,
  p_idempotency_key text
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_run public.ai_runs;
  v_settings public.business_settings;
  v_status public.appointment_status := 'confirmed';
  v_row public.appointments;
begin
  v_conv := public._ai_run_conversation(p_run_id);
  select * into v_run from public.ai_runs where id = p_run_id;
  select * into v_settings from public.business_settings where workspace_id = v_conv.workspace_id;
  if p_requires_approval
     or (not v_settings.auto_confirm and not exists (
           select 1 from public.appointments a
            where a.workspace_id = v_conv.workspace_id and a.client_id = v_conv.client_id and a.status = 'completed')) then
    v_status := 'pending_approval';
  end if;
  v_row := public._book_appointment(v_conv.workspace_id, v_conv.client_id, p_service_ids, coalesce(p_addon_ids, '{}'),
                                    p_start_at, v_status, 'ai', p_idempotency_key, null, false, 'ai', null, null);
  if v_row.status = 'pending_approval' then
    insert into public.approval_requests (workspace_id, ai_run_id, conversation_id, client_id, action, appointment_id,
                                          proposed_payload, expires_at)
    values (v_conv.workspace_id, p_run_id, v_conv.id, v_conv.client_id, 'create_appointment', v_row.id,
            jsonb_build_object('start_at', v_row.start_at), coalesce(v_row.hold_expires_at, now() + interval '48 hours'))
    on conflict do nothing;
  end if;
  return v_row;
end;
$$;

/*
 * Cancellation by the AI: only the client's own upcoming appointment. Returns 'cancelled' or 'needs_approval'.
 */
create or replace function public.ai_cancel_appointment(
  p_run_id uuid,
  p_appointment_id uuid,
  p_requires_approval boolean
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_row public.appointments;
  v_from public.appointment_status;
begin
  v_conv := public._ai_run_conversation(p_run_id);
  select * into v_row from public.appointments
   where id = p_appointment_id and workspace_id = v_conv.workspace_id and client_id = v_conv.client_id
   for update;
  if not found or v_row.status not in ('requested', 'pending_approval', 'confirmed') or v_row.start_at <= now() then
    perform public._fail('APPOINTMENT_NOT_FOUND');
  end if;
  if p_requires_approval then
    insert into public.approval_requests (workspace_id, ai_run_id, conversation_id, client_id, action, appointment_id)
    values (v_conv.workspace_id, p_run_id, v_conv.id, v_conv.client_id, 'cancel_appointment', v_row.id)
    on conflict do nothing;
    return 'needs_approval';
  end if;
  v_from := v_row.status;
  update public.appointments set status = 'cancelled', cancel_reason = 'client_request_via_ai'
   where id = v_row.id returning * into v_row;
  insert into public.appointment_status_history (workspace_id, appointment_id, from_status, to_status, actor_type, reason)
  values (v_row.workspace_id, v_row.id, v_from, 'cancelled', 'ai', 'client_request_via_ai');
  insert into public.domain_events (workspace_id, type, aggregate_type, aggregate_id, payload)
  values (v_row.workspace_id, 'appointment.cancelled', 'appointment', v_row.id,
          jsonb_build_object('from', v_from, 'start_at', v_row.start_at, 'actor', 'ai'));
  return 'cancelled';
end;
$$;

-- Manual quote / custom design: the professional must answer; creates a request and hands off.
create or replace function public.ai_request_manual_quote(p_run_id uuid, p_service_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_id uuid;
begin
  v_conv := public._ai_run_conversation(p_run_id);
  insert into public.approval_requests (workspace_id, ai_run_id, conversation_id, client_id, action, proposed_payload)
  values (v_conv.workspace_id, p_run_id, v_conv.id, v_conv.client_id, 'manual_quote',
          jsonb_build_object('service_ids', to_jsonb(coalesce(p_service_ids, '{}'))))
  returning id into v_id;
  return v_id;
end;
$$;

-- AI memory suggestion (BR-053): always pending, never private/restricted, reviewed by the professional.
create or replace function public.ai_suggest_memory(
  p_run_id uuid,
  p_category public.memory_category,
  p_title text,
  p_content text,
  p_evidence_message_id uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_id uuid;
begin
  v_conv := public._ai_run_conversation(p_run_id);
  if p_category in ('operational_instruction', 'administrative_note', 'commercial_preference') then
    perform public._fail('INVALID_VISIBILITY');
  end if;
  if (select count(*) from public.client_memory m
       where m.workspace_id = v_conv.workspace_id and m.client_id = v_conv.client_id
         and m.source = 'ai_suggestion' and m.approval_status = 'pending') >= 10 then
    perform public._fail('QUOTA_EXCEEDED');
  end if;
  insert into public.client_memory (workspace_id, client_id, category, visibility, source, approval_status, title,
                                    content, confidence, evidence_message_id)
  values (v_conv.workspace_id, v_conv.client_id, p_category, 'personalization', 'ai_suggestion', 'pending',
          left(btrim(p_title), 120), left(btrim(coalesce(p_content, '')), 500), 0.5,
          (select m.id from public.messages m
            where m.id = p_evidence_message_id and m.conversation_id = v_conv.id))
  returning id into v_id;
  return v_id;
end;
$$;

-- Retention (§11): run detail 90 days. Usage events stay (billing).
create or replace function public.purge_old_ai_runs()
returns integer
language sql
security definer
set search_path = ''
as $$
  with d as (delete from public.ai_runs where created_at < now() - interval '90 days' returning 1)
  select count(*)::integer from d;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.claim_ai_turn_jobs(text, integer, integer)',
    'public.ai_begin_run(uuid, text, text)',
    'public.ai_begin_playground_run(uuid, uuid, text, text)',
    'public.ai_post_reply(uuid, text)',
    'public.ai_save_draft(uuid, text)',
    'public.ai_handoff(uuid, text)',
    'public.ai_finish_run(uuid, public.ai_run_status, integer, integer, integer, integer, text, text, uuid[], uuid, boolean)',
    'public.ai_book_appointment(uuid, uuid[], uuid[], timestamptz, boolean, text)',
    'public.ai_cancel_appointment(uuid, uuid, boolean)',
    'public.ai_request_manual_quote(uuid, uuid[])',
    'public.ai_suggest_memory(uuid, public.memory_category, text, text, uuid)',
    'public.purge_old_ai_runs()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approvals (professional)
-- ---------------------------------------------------------------------------
/*
 * Approve or reject a pending request. create_appointment: confirms or rejects the held booking.
 * cancel_appointment: approving cancels it. manual_quote: closes the request (the professional answers herself).
 */
create or replace function public.decide_approval_request(p_request_id uuid, p_approve boolean)
returns public.approval_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.approval_requests;
  v_appt public.appointments;
begin
  select * into v_req from public.approval_requests where id = p_request_id for update;
  if not found or not public.can_write_workspace(v_req.workspace_id) then
    raise exception 'approval request not found' using errcode = 'P0002';
  end if;
  if v_req.status <> 'pending' then
    perform public._fail('INVALID_TRANSITION');
  end if;
  if v_req.expires_at <= now() then
    update public.approval_requests set status = 'expired' where id = p_request_id;
    perform public._fail('APPROVAL_EXPIRED');
  end if;

  if v_req.appointment_id is not null then
    select * into v_appt from public.appointments where id = v_req.appointment_id;
    if v_req.action = 'create_appointment' then
      perform public.transition_appointment(v_appt.id,
        case when p_approve then 'confirmed' else 'rejected' end::public.appointment_status, v_appt.version);
    elsif v_req.action = 'cancel_appointment' and p_approve then
      perform public.transition_appointment(v_appt.id, 'cancelled', v_appt.version, 'client_request_via_ai');
    end if;
  end if;

  update public.approval_requests
     set status = case when p_approve then 'approved' else 'rejected' end::public.approval_status,
         decided_by = auth.uid(), decided_at = now()
   where id = p_request_id
  returning * into v_req;
  perform public.write_audit_log(v_req.workspace_id, 'user', auth.uid(), 'approval_request.decided',
    'approval_request', v_req.id, jsonb_build_object('action', v_req.action, 'status', v_req.status));
  return v_req;
end;
$$;
revoke all on function public.decide_approval_request(uuid, boolean) from public, anon;
grant execute on function public.decide_approval_request(uuid, boolean) to authenticated;

-- A booking decided elsewhere (calendar) closes its pending create request.
create or replace function public.appointments_close_approvals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending_approval' and new.status <> 'pending_approval' then
    update public.approval_requests
       set status = 'cancelled', decided_at = now()
     where appointment_id = new.id and action = 'create_appointment' and status = 'pending';
  end if;
  if new.status in ('cancelled', 'rejected', 'expired') then
    update public.approval_requests
       set status = 'cancelled', decided_at = now()
     where appointment_id = new.id and action = 'cancel_appointment' and status = 'pending';
  end if;
  return null;
end;
$$;
create trigger appointments_close_approvals after update of status on public.appointments
  for each row execute function public.appointments_close_approvals();
