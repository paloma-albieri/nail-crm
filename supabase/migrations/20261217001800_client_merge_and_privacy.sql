-- Client merge/revert (BR-050, BR-051), client data export and erasure (BR-110, T-PRIV-01). Phase 4, P4-03 / P4-07.
-- Legal review: what must be retained after erasure (fiscal records) is an open item in docs/PRIVACY.md.

create or replace function public.merge_clients(p_source_client_id uuid, p_target_client_id uuid)
returns public.client_merge_events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_src public.clients;
  v_tgt public.clients;
  v_snapshot jsonb;
  v_event public.client_merge_events;
begin
  select * into v_src from public.clients where id = p_source_client_id for update;
  select * into v_tgt from public.clients where id = p_target_client_id for update;
  if v_src.id is null or v_tgt.id is null or v_src.workspace_id <> v_tgt.workspace_id
     or not public.can_write_workspace(v_src.workspace_id) then
    raise exception 'client not found' using errcode = 'P0002';
  end if;
  if v_src.id = v_tgt.id or v_src.deleted_at is not null or v_tgt.deleted_at is not null then
    perform public._fail('INVALID_MERGE');
  end if;
  -- Same lock as bookings, so no appointment is created for the source while it moves.
  perform pg_advisory_xact_lock(hashtext('booking:' || v_src.workspace_id::text));

  v_snapshot := jsonb_build_object(
    'appointments', coalesce((select jsonb_agg(id) from public.appointments where client_id = v_src.id), '[]'::jsonb),
    'identities', coalesce((select jsonb_agg(id) from public.client_identities where client_id = v_src.id), '[]'::jsonb),
    'memory', coalesce((select jsonb_agg(id) from public.client_memory where client_id = v_src.id), '[]'::jsonb),
    'consents', coalesce((select jsonb_agg(id) from public.consent_records where client_id = v_src.id), '[]'::jsonb)
  );

  perform set_config('app.client_merge', 'on', true);
  update public.appointments set client_id = v_tgt.id where client_id = v_src.id;
  update public.client_identities set client_id = v_tgt.id where client_id = v_src.id;
  update public.client_memory set client_id = v_tgt.id where client_id = v_src.id;
  update public.consent_records set client_id = v_tgt.id where client_id = v_src.id;
  perform set_config('app.client_merge', 'off', true);
  update public.clients set merged_into_client_id = v_tgt.id, deleted_at = now() where id = v_src.id;

  insert into public.client_merge_events (workspace_id, source_client_id, target_client_id, performed_by, snapshot)
  values (v_src.workspace_id, v_src.id, v_tgt.id, auth.uid(), v_snapshot)
  returning * into v_event;
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (v_src.workspace_id, 'user', auth.uid(), 'client.merged', 'client', v_tgt.id,
          jsonb_build_object('source_client_id', v_src.id, 'merge_event_id', v_event.id));
  return v_event;
end;
$$;

-- Moves back exactly what the merge moved, within 30 days (BR-051).
create or replace function public.revert_client_merge(p_event_id uuid)
returns public.client_merge_events
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.client_merge_events;
  v_ids jsonb;
begin
  select * into v_event from public.client_merge_events where id = p_event_id for update;
  if not found or not public.can_write_workspace(v_event.workspace_id) then
    raise exception 'merge not found' using errcode = 'P0002';
  end if;
  if v_event.reverted_at is not null or v_event.created_at < now() - interval '30 days' then
    perform public._fail('MERGE_NOT_REVERTIBLE');
  end if;
  perform pg_advisory_xact_lock(hashtext('booking:' || v_event.workspace_id::text));
  v_ids := v_event.snapshot;

  update public.clients set merged_into_client_id = null, deleted_at = null where id = v_event.source_client_id;
  perform set_config('app.client_merge', 'on', true);
  update public.appointments set client_id = v_event.source_client_id
   where client_id = v_event.target_client_id
     and id in (select (jsonb_array_elements_text(v_ids -> 'appointments'))::uuid);
  update public.client_identities set client_id = v_event.source_client_id
   where client_id = v_event.target_client_id
     and id in (select (jsonb_array_elements_text(v_ids -> 'identities'))::uuid);
  update public.client_memory set client_id = v_event.source_client_id
   where client_id = v_event.target_client_id
     and id in (select (jsonb_array_elements_text(v_ids -> 'memory'))::uuid);
  update public.consent_records set client_id = v_event.source_client_id
   where client_id = v_event.target_client_id
     and id in (select (jsonb_array_elements_text(v_ids -> 'consents'))::uuid);
  perform set_config('app.client_merge', 'off', true);

  update public.client_merge_events set reverted_at = now(), reverted_by = auth.uid() where id = p_event_id
  returning * into v_event;
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (v_event.workspace_id, 'user', auth.uid(), 'client.merge_reverted', 'client', v_event.source_client_id,
          jsonb_build_object('merge_event_id', v_event.id));
  return v_event;
end;
$$;

-- Everything stored about one client, for a data-subject request (BR-110). Restricted text is included: it is theirs.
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
                                from public.appointments a where a.client_id = v_client.id), '[]'::jsonb)
  );
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id)
  values (v_client.workspace_id, 'user', auth.uid(), 'client.exported', 'client', v_client.id);
  return v_out;
end;
$$;

-- Erases a client's personal data. Without appointments the row is deleted; with appointments it is anonymised so
-- the business's own records (dates, amounts) remain. Retention rules need legal review (docs/PRIVACY.md).
create or replace function public.erase_client(p_client_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client public.clients;
begin
  select * into v_client from public.clients where id = p_client_id for update;
  if not found or not public.can_write_workspace(v_client.workspace_id) then
    raise exception 'client not found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('booking:' || v_client.workspace_id::text));
  if exists (select 1 from public.appointments a
              where a.client_id = v_client.id and a.blocks_time and a.end_at > now()) then
    perform public._fail('CLIENT_HAS_UPCOMING');
  end if;

  perform set_config('app.client_erasure', 'on', true);
  delete from public.consent_records where client_id = v_client.id;
  perform set_config('app.client_erasure', 'off', true);
  delete from public.client_memory where client_id = v_client.id;
  delete from public.client_identities where client_id = v_client.id;
  delete from public.client_duplicate_dismissals where client_a = v_client.id or client_b = v_client.id;

  if exists (select 1 from public.appointments where client_id = v_client.id)
     or exists (select 1 from public.client_merge_events
                 where source_client_id = v_client.id or target_client_id = v_client.id) then
    update public.appointments set notes = null where client_id = v_client.id;
    update public.clients set full_name = '—', preferred_name = null, preferred_locale = null, phone_e164 = null,
                              email = null, birth_date = null, extra_minutes_default = 0,
                              deleted_at = coalesce(deleted_at, now())
     where id = v_client.id;
  else
    delete from public.clients where id = v_client.id;
  end if;
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id)
  values (v_client.workspace_id, 'user', auth.uid(), 'client.erased', 'client', v_client.id);
end;
$$;

revoke all on function public.merge_clients(uuid, uuid) from public, anon;
grant execute on function public.merge_clients(uuid, uuid) to authenticated;
revoke all on function public.revert_client_merge(uuid) from public, anon;
grant execute on function public.revert_client_merge(uuid) to authenticated;
revoke all on function public.export_client_data(uuid) from public, anon;
grant execute on function public.export_client_data(uuid) to authenticated;
revoke all on function public.erase_client(uuid) from public, anon;
grant execute on function public.erase_client(uuid) to authenticated;
