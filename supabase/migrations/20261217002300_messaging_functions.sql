-- Messaging functions (Phase 5): inbound ingestion with identity resolution, manual sends, delivery status,
-- outbound job completion. Inbound/worker functions are service role only. docs/MESSAGING_INTEGRATIONS.md §4–5.

-- Conversations follow their identity when clients are merged or a merge is reverted.
create or replace function public.conversations_follow_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.client_id is distinct from old.client_id then
    update public.conversations set client_id = new.client_id where client_identity_id = new.id;
  end if;
  return new;
end;
$$;
create trigger client_identities_move_conversations after update of client_id on public.client_identities
  for each row execute function public.conversations_follow_identity();

-- Window length per channel (null = no free-form window concept).
create or replace function public._service_window(p_channel public.channel_type)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case p_channel when 'whatsapp' then interval '24 hours' when 'instagram' then interval '24 hours' end;
$$;

/*
 * Stores one inbound message. Identity resolution: existing identity on this channel, otherwise a new client and a
 * channel_verified identity. Never merges automatically (BR-050): a WhatsApp number equal to an existing client's
 * phone only shows up as a duplicate suggestion. Idempotent on (connection, provider message id).
 * Returns the message id, or null when it was a duplicate delivery.
 */
create or replace function public.ingest_inbound_message(
  p_connection_id uuid,
  p_external_user_id text,
  p_profile_name text,
  p_provider_message_id text,
  p_sent_at timestamptz,
  p_content_type public.message_content_type,
  p_body text,
  p_media jsonb default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conn public.channel_connections;
  v_identity public.client_identities;
  v_client_id uuid;
  v_conv public.conversations;
  v_msg_id uuid;
  v_name text;
  v_sent timestamptz := least(coalesce(p_sent_at, now()), now());
begin
  select * into v_conn from public.channel_connections where id = p_connection_id;
  if not found or v_conn.status in ('disconnected', 'revoked') then
    raise exception 'connection not found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('identity:' || v_conn.id::text || ':' || p_external_user_id));

  select * into v_identity from public.client_identities
   where workspace_id = v_conn.workspace_id and channel = v_conn.channel and external_user_id = p_external_user_id;
  if not found then
    v_name := nullif(btrim(left(coalesce(p_profile_name, ''), 120)), '');
    insert into public.clients (workspace_id, full_name)
    values (v_conn.workspace_id, coalesce(v_name, initcap(v_conn.channel::text) || ' ' || right(p_external_user_id, 4)))
    returning id into v_client_id;
    insert into public.client_identities (workspace_id, client_id, channel, channel_connection_id, external_user_id,
                                          display_name, verification_status)
    values (v_conn.workspace_id, v_client_id, v_conn.channel, v_conn.id, p_external_user_id, v_name, 'channel_verified')
    returning * into v_identity;
  elsif v_identity.channel_connection_id is null then
    update public.client_identities set channel_connection_id = v_conn.id where id = v_identity.id
    returning * into v_identity;
  end if;

  select * into v_conv from public.conversations
   where channel_connection_id = v_conn.id and client_identity_id = v_identity.id and status <> 'archived'
   for update;
  if not found then
    insert into public.conversations (workspace_id, client_id, client_identity_id, channel_connection_id, channel)
    values (v_conn.workspace_id, v_identity.client_id, v_identity.id, v_conn.id, v_conn.channel)
    returning * into v_conv;
  end if;

  insert into public.messages (workspace_id, conversation_id, channel_connection_id, direction, author_type,
                               content_type, body, media, provider_message_id, sent_at)
  values (v_conn.workspace_id, v_conv.id, v_conn.id, 'inbound', 'client', p_content_type,
          left(p_body, 4096), p_media, p_provider_message_id, v_sent)
  on conflict (channel_connection_id, provider_message_id) where provider_message_id is not null do nothing
  returning id into v_msg_id;
  if v_msg_id is null then
    return null;
  end if;

  update public.conversations
     set last_message_at = greatest(coalesce(last_message_at, v_sent), v_sent),
         last_inbound_at = greatest(coalesce(last_inbound_at, v_sent), v_sent),
         service_window_expires_at = case when public._service_window(channel) is null then null
                                          else greatest(coalesce(service_window_expires_at, v_sent),
                                                        v_sent + public._service_window(channel)) end,
         unread_count = unread_count + 1,
         status = 'waiting_for_professional',
         last_message_preview = left(coalesce(p_body, ''), 120),
         version = version + 1
   where id = v_conv.id;
  return v_msg_id;
end;
$$;

/*
 * Manual message from the professional (Phase 5). Re-checks connection and free-form window in the database,
 * then queues the message and its outbound job in one transaction. Idempotent per workspace + key.
 */
create or replace function public.send_manual_message(p_conversation_id uuid, p_body text, p_idempotency_key text)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_conn public.channel_connections;
  v_msg public.messages;
begin
  select * into v_conv from public.conversations where id = p_conversation_id for update;
  if not found or not public.can_write_workspace(v_conv.workspace_id) then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  select * into v_msg from public.messages
   where workspace_id = v_conv.workspace_id and idempotency_key = p_idempotency_key;
  if found then
    return v_msg;
  end if;
  if char_length(btrim(coalesce(p_body, ''))) = 0 or char_length(p_body) > 4096 then
    raise exception 'invalid body' using errcode = '22023';
  end if;
  select * into v_conn from public.channel_connections where id = v_conv.channel_connection_id;
  if v_conn.status <> 'connected' then
    perform public._fail('CHANNEL_NOT_CONNECTED');
  end if;
  if v_conn.channel = 'instagram' and octet_length(convert_to(p_body, 'UTF8')) > 1000 then
    raise exception 'too long for instagram' using errcode = '22023';
  end if;
  if public._service_window(v_conn.channel) is not null
     and (v_conv.service_window_expires_at is null or v_conv.service_window_expires_at <= now()) then
    perform public._fail('WINDOW_CLOSED');
  end if;

  insert into public.messages (workspace_id, conversation_id, channel_connection_id, direction, author_type,
                               author_user_id, content_type, body, delivery_status, idempotency_key)
  values (v_conv.workspace_id, v_conv.id, v_conn.id, 'outbound', 'professional', auth.uid(), 'text', p_body, 'queued',
          p_idempotency_key)
  returning * into v_msg;
  insert into public.outbound_message_jobs (workspace_id, conversation_id, message_id, channel_connection_id,
                                            idempotency_key)
  values (v_conv.workspace_id, v_conv.id, v_msg.id, v_conn.id, p_idempotency_key);
  update public.conversations
     set last_message_at = v_msg.created_at, status = 'waiting_for_customer', unread_count = 0,
         last_message_preview = left(p_body, 120), version = version + 1
   where id = v_conv.id;
  return v_msg;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  select workspace_id into v_ws from public.conversations where id = p_conversation_id;
  if v_ws is null or not public.is_workspace_member(v_ws) then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  update public.conversations set unread_count = 0 where id = p_conversation_id and unread_count <> 0;
end;
$$;

create or replace function public.set_conversation_status(p_conversation_id uuid, p_status public.conversation_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  select workspace_id into v_ws from public.conversations where id = p_conversation_id for update;
  if v_ws is null or not public.can_write_workspace(v_ws) then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  if p_status not in ('open', 'resolved') then
    perform public._fail('INVALID_TRANSITION');
  end if;
  update public.conversations set status = p_status, version = version + 1 where id = p_conversation_id;
end;
$$;

-- Provider receipts (WhatsApp/Instagram). Status only moves forward; failed is final.
create or replace function public.record_delivery_status(
  p_connection_id uuid, p_provider_message_id text, p_status public.delivery_status, p_error_code text default null
) returns boolean
language sql
security definer
set search_path = ''
as $$
  with u as (
    update public.messages m
       set delivery_status = p_status,
           error_code = case when p_status = 'failed' then left(p_error_code, 100) else m.error_code end,
           delivered_at = case when p_status in ('delivered', 'read') then coalesce(m.delivered_at, now()) else m.delivered_at end,
           read_at = case when p_status = 'read' then coalesce(m.read_at, now()) else m.read_at end
     where m.channel_connection_id = p_connection_id and m.provider_message_id = p_provider_message_id
       and m.direction = 'outbound' and m.delivery_status <> 'failed'
       and array_position(array['queued','sent','delivered','read']::public.delivery_status[], m.delivery_status)
           < coalesce(array_position(array['queued','sent','delivered','read']::public.delivery_status[], p_status), 99)
    returning 1)
  select exists (select 1 from u);
$$;

create or replace function public.complete_outbound_job(p_job_id uuid, p_provider_message_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.outbound_message_jobs;
begin
  update public.outbound_message_jobs
     set status = 'succeeded', locked_by = null, locked_until = null, last_error = null
   where id = p_job_id and status = 'running'
  returning * into v_job;
  if not found then
    return;
  end if;
  update public.messages
     set delivery_status = case when delivery_status = 'queued' then 'sent' else delivery_status end,
         provider_message_id = coalesce(provider_message_id, p_provider_message_id),
         sent_at = coalesce(sent_at, now())
   where id = v_job.message_id;
end;
$$;

-- p_retryable false (e.g. invalid recipient, window closed) dead-letters at once.
create or replace function public.fail_outbound_job(p_job_id uuid, p_error_code text, p_retryable boolean)
returns public.job_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.outbound_message_jobs;
  v_status public.job_status;
begin
  select * into v_job from public.outbound_message_jobs where id = p_job_id and status = 'running' for update;
  if not found then
    return null;
  end if;
  v_status := case when p_retryable and v_job.attempts < v_job.max_attempts then 'failed' else 'dead_letter' end;
  update public.outbound_message_jobs
     set status = v_status, last_error = left(p_error_code, 200), locked_by = null, locked_until = null,
         run_after = now() + public._retry_delay(v_job.attempts)
   where id = p_job_id;
  if v_status = 'dead_letter' then
    update public.messages set delivery_status = 'failed', error_code = left(p_error_code, 100)
     where id = v_job.message_id;
  end if;
  return v_status;
end;
$$;

-- A WhatsApp identity whose number equals another client's phone is suggested as a duplicate (never merged).
create or replace function public.find_client_duplicates(p_workspace_id uuid)
returns table (client_a uuid, client_b uuid, reason text, score real)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, b.id,
         case when a.phone_e164 = b.phone_e164
                or exists (select 1 from public.client_identities i
                            where i.workspace_id = a.workspace_id and i.channel = 'whatsapp'
                              and ((i.client_id = b.id and '+' || i.external_user_id = a.phone_e164)
                                or (i.client_id = a.id and '+' || i.external_user_id = b.phone_e164))) then 'phone'
              when a.email = b.email then 'email'
              else 'name' end,
         extensions.similarity(lower(a.full_name), lower(b.full_name))
    from public.clients a
    join public.clients b on b.workspace_id = a.workspace_id and a.id < b.id
   where a.workspace_id = p_workspace_id
     and a.deleted_at is null and b.deleted_at is null
     and (a.phone_e164 = b.phone_e164
          or a.email = b.email
          or extensions.similarity(lower(a.full_name), lower(b.full_name)) >= 0.6
          or exists (select 1 from public.client_identities i
                      where i.workspace_id = a.workspace_id and i.channel = 'whatsapp'
                        and ((i.client_id = b.id and '+' || i.external_user_id = a.phone_e164)
                          or (i.client_id = a.id and '+' || i.external_user_id = b.phone_e164))))
     and not exists (select 1 from public.client_duplicate_dismissals d
                      where d.workspace_id = a.workspace_id and d.client_a = a.id and d.client_b = b.id)
   order by 4 desc
   limit 100;
$$;

-- Client export now includes the conversation history (T-PRIV-01).
create or replace function public.export_client_data(p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client public.clients;
  v_out jsonb;
begin
  select * into v_client from public.clients where id = p_client_id;
  if not found or not public.can_write_workspace(v_client.workspace_id) then
    raise exception 'client not found' using errcode = 'P0002';
  end if;
  v_out := jsonb_build_object(
    'exported_at', now(),
    'client', to_jsonb(v_client) - 'workspace_id',
    'identities', coalesce((select jsonb_agg(to_jsonb(i) - 'workspace_id' order by i.created_at)
                              from public.client_identities i where i.client_id = v_client.id), '[]'::jsonb),
    'memory', coalesce((select jsonb_agg((to_jsonb(m) - 'workspace_id')
                                         || jsonb_build_object('content', coalesce(m.content, r.content))
                                         order by m.created_at)
                          from public.client_memory m
                          left join public.client_memory_restricted r on r.memory_id = m.id
                         where m.client_id = v_client.id), '[]'::jsonb),
    'consents', coalesce((select jsonb_agg(to_jsonb(c) - 'workspace_id' order by c.recorded_at)
                            from public.consent_records c where c.client_id = v_client.id), '[]'::jsonb),
    'appointments', coalesce((select jsonb_agg(jsonb_build_object(
                                 'id', a.id, 'status', a.status, 'start_at', a.start_at, 'end_at', a.end_at,
                                 'total_price_minor', a.total_price_minor, 'currency', a.currency, 'notes', a.notes,
                                 'items', (select jsonb_agg(jsonb_build_object('name', it.name_snapshot,
                                                                              'price_minor', it.price_minor))
                                             from public.appointment_items it where it.appointment_id = a.id))
                                 order by a.start_at)
                                from public.appointments a where a.client_id = v_client.id), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object(
                             'channel', cv.channel, 'direction', m.direction, 'author_type', m.author_type,
                             'content_type', m.content_type, 'body', m.body, 'created_at', m.created_at)
                             order by m.created_at)
                            from public.messages m join public.conversations cv on cv.id = m.conversation_id
                           where cv.client_id = v_client.id), '[]'::jsonb)
  );
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id)
  values (v_client.workspace_id, 'user', auth.uid(), 'client.exported', 'client', v_client.id);
  return v_out;
end;
$$;

revoke all on function public.conversations_follow_identity() from public, anon, authenticated;
revoke all on function public._service_window(public.channel_type) from public, anon;
revoke all on function public.ingest_inbound_message(uuid, text, text, text, timestamptz, public.message_content_type, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.ingest_inbound_message(uuid, text, text, text, timestamptz, public.message_content_type, text, jsonb)
  to service_role;
revoke all on function public.record_delivery_status(uuid, text, public.delivery_status, text) from public, anon, authenticated;
grant execute on function public.record_delivery_status(uuid, text, public.delivery_status, text) to service_role;
revoke all on function public.complete_outbound_job(uuid, text) from public, anon, authenticated;
grant execute on function public.complete_outbound_job(uuid, text) to service_role;
revoke all on function public.fail_outbound_job(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.fail_outbound_job(uuid, text, boolean) to service_role;
revoke all on function public.send_manual_message(uuid, text, text) from public, anon;
grant execute on function public.send_manual_message(uuid, text, text) to authenticated;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
revoke all on function public.set_conversation_status(uuid, public.conversation_status) from public, anon;
grant execute on function public.set_conversation_status(uuid, public.conversation_status) to authenticated;
