-- Operational memory rules feed the scheduling engine (Phase 4, P4-05, BR-054, T-SCH-05).
-- Replaces _book_appointment from 20261217001300 with: + rule minutes in the duration, manual-approval rule forcing
-- pending_approval for AI/client bookings. Everything else is unchanged.

create or replace function public._book_appointment(
  p_workspace_id uuid,
  p_client_id uuid,
  p_service_ids uuid[],
  p_addon_ids uuid[],
  p_start_at timestamptz,
  p_status public.appointment_status,
  p_source public.appointment_source,
  p_idempotency_key text,
  p_notes text,
  p_override boolean,
  p_actor_type public.status_actor,
  p_actor_id uuid,
  p_rescheduled_from uuid
) returns public.appointments
language plpgsql
set search_path = ''
as $$
declare
  v_existing public.appointments;
  v_row public.appointments;
  v_tz text;
  v_currency char(3);
  v_settings public.business_settings;
  v_extra integer;
  v_service_ids uuid[] := array(select distinct unnest(coalesce(p_service_ids, '{}')));
  v_addon_ids uuid[] := array(select distinct unnest(coalesce(p_addon_ids, '{}')));
  v_svc record;
  v_add record;
  v_duration integer;
  v_end timestamptz;
  v_blocked_until timestamptz;
  v_local_start timestamp;
  v_local_end timestamp;
  v_start_min integer;
  v_end_min integer;
  v_overrides text[] := '{}';
  v_status public.appointment_status := p_status;
  v_rule_minutes integer := 0;
  v_rule_manual boolean := false;
begin
  -- One booking at a time per workspace: removes the block-vs-booking race (DATABASE_SCHEMA §4).
  perform pg_advisory_xact_lock(hashtext('booking:' || p_workspace_id::text));

  select * into v_existing from public.appointments
   where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
  if found then
    return v_existing; -- BR-035 idempotent replay
  end if;

  if p_status not in ('requested', 'pending_approval', 'confirmed') then
    perform public._fail('INVALID_TRANSITION');
  end if;

  select w.timezone, w.currency into v_tz, v_currency from public.workspaces w where w.id = p_workspace_id;
  select * into v_settings from public.business_settings where workspace_id = p_workspace_id;

  select c.extra_minutes_default into v_extra from public.clients c
   where c.workspace_id = p_workspace_id and c.id = p_client_id and c.deleted_at is null;
  if not found then
    perform public._fail('CLIENT_NOT_FOUND');
  end if;

  if cardinality(v_service_ids) = 0 then
    perform public._fail('INVALID_ITEMS');
  end if;

  select count(*) as n,
         coalesce(sum(s.duration_minutes), 0) as duration,
         coalesce(max(s.buffer_minutes), 0) as buffer,
         coalesce(bool_or(s.requires_manual_quote), false) as manual,
         coalesce(sum(s.price_minor), 0) as price,
         coalesce(bool_and(s.is_active and s.archived_at is null), false) as all_active
    into v_svc
    from public.services s
   where s.workspace_id = p_workspace_id and s.id = any (v_service_ids);
  if v_svc.n <> cardinality(v_service_ids) then
    perform public._fail('INVALID_ITEMS');
  end if;
  if not v_svc.all_active then
    if not p_override then perform public._fail('SERVICE_INACTIVE'); end if;
    v_overrides := array_append(v_overrides, 'service_inactive'::text);
  end if;

  -- Add-ons must be active and linked to at least one selected service.
  select count(*) as n, coalesce(sum(a.duration_minutes), 0) as duration, coalesce(sum(a.price_minor), 0) as price
    into v_add
    from public.service_addons a
   where a.workspace_id = p_workspace_id
     and a.id = any (v_addon_ids)
     and a.is_active and a.archived_at is null
     and exists (select 1 from public.service_addon_links l where l.addon_id = a.id and l.service_id = any (v_service_ids));
  if v_add.n <> cardinality(v_addon_ids) then
    perform public._fail('INVALID_ITEMS');
  end if;

  -- BR-054: approved operational rules of this client (memory), no AI involved. A rule without appliesTo.serviceIds
  -- applies to every service; otherwise to the listed ones.
  select coalesce(sum((r ->> 'minutes')::integer) filter (where r ->> 'type' = 'additional_appointment_duration'), 0),
         coalesce(bool_or(r ->> 'type' = 'requires_manual_approval'), false)
    into v_rule_minutes, v_rule_manual
    from public.client_operational_rules(p_workspace_id, p_client_id) as r
   where coalesce(jsonb_array_length(r -> 'appliesTo' -> 'serviceIds'), 0) = 0
      or exists (select 1 from jsonb_array_elements_text(r -> 'appliesTo' -> 'serviceIds') s
                  where s.value::uuid = any (v_service_ids));
  -- A matching manual-approval rule turns AI/client bookings into requests the professional must approve.
  if v_rule_manual and p_source <> 'professional' and v_status = 'confirmed' then
    v_status := 'pending_approval';
  end if;

  -- BR-033: duration = services + add-ons + client extra minutes + operational rule minutes; buffer = largest buffer.
  v_duration := v_svc.duration + v_add.duration + coalesce(v_extra, 0) + v_rule_minutes;
  v_end := p_start_at + make_interval(mins => v_duration);
  v_blocked_until := v_end + make_interval(mins => v_svc.buffer);

  -- BR-036: min lead time applies to AI/client bookings; the professional's own bookings only must not be in
  -- the past. Max lead applies to everyone. Overrides are audited.
  if p_start_at < now() + make_interval(mins => case when p_source = 'professional' then 0
                                                     else v_settings.min_lead_minutes end)
     or p_start_at > now() + make_interval(days => v_settings.max_lead_days) then
    if not p_override then perform public._fail('LEAD_TIME_VIOLATION'); end if;
    v_overrides := array_append(v_overrides, 'lead_time'::text);
  end if;

  -- Working hours, in the workspace's local time (handles DST through IANA rules).
  v_local_start := p_start_at at time zone v_tz;
  v_local_end := v_end at time zone v_tz;
  v_start_min := extract(hour from v_local_start)::integer * 60 + extract(minute from v_local_start)::integer;
  v_end_min := case
    when v_local_end::date = v_local_start::date + 1 and v_local_end::time = time '00:00' then 1440
    when v_local_end::date = v_local_start::date
      then extract(hour from v_local_end)::integer * 60 + extract(minute from v_local_end)::integer
    else -1
  end;
  if v_end_min < 0 or not exists (
    select 1 from public.availability_rules r
     where r.workspace_id = p_workspace_id
       and r.weekday = extract(dow from v_local_start)
       and r.validity @> v_local_start::date
       and v_end_min > v_start_min
       and r.minutes @> int4range(v_start_min, v_end_min)
  ) then
    if not p_override then perform public._fail('OUTSIDE_WORKING_HOURS'); end if;
    v_overrides := array_append(v_overrides, 'working_hours'::text);
  end if;

  -- Calendar blocks are never overridden here: delete the block first.
  if exists (
    select 1 from public.calendar_blocks b
     where b.workspace_id = p_workspace_id and b.period && tstzrange(p_start_at, v_blocked_until, '[)')
  ) then
    perform public._fail('BLOCKED');
  end if;

  -- A stale hold must never block a real booking (BR-037).
  perform public._expire_holds(p_workspace_id, tstzrange(p_start_at, v_blocked_until, '[)'));

  insert into public.appointments (
    workspace_id, client_id, source, status, start_at, end_at, blocked_until, hold_expires_at,
    total_price_minor, currency, price_is_estimate, total_duration_minutes, buffer_minutes, notes,
    rescheduled_from_id, idempotency_key, created_by
  ) values (
    p_workspace_id, p_client_id, p_source, v_status, p_start_at, v_end, v_blocked_until,
    case when v_status in ('requested', 'pending_approval')
         then now() + make_interval(mins => v_settings.pending_hold_minutes) end,
    case when v_svc.manual then null else v_svc.price + v_add.price end,
    v_currency, v_svc.manual, v_duration, v_svc.buffer, nullif(btrim(p_notes), ''),
    p_rescheduled_from, p_idempotency_key, p_actor_id
  ) returning * into v_row; -- exclusion_violation (23P01) here = slot taken

  insert into public.appointment_items (workspace_id, appointment_id, item_type, service_id, name_snapshot, price_minor,
                                        duration_minutes, buffer_minutes, position)
  select p_workspace_id, v_row.id, 'service', s.id, s.name, s.price_minor, s.duration_minutes, s.buffer_minutes, o.ord
    from unnest(v_service_ids) with ordinality as o(id, ord)
    join public.services s on s.id = o.id and s.workspace_id = p_workspace_id;

  insert into public.appointment_items (workspace_id, appointment_id, item_type, addon_id, name_snapshot, price_minor,
                                        duration_minutes, position)
  select p_workspace_id, v_row.id, 'addon', a.id, a.name, a.price_minor, a.duration_minutes, 1000 + o.ord
    from unnest(v_addon_ids) with ordinality as o(id, ord)
    join public.service_addons a on a.id = o.id and a.workspace_id = p_workspace_id;

  insert into public.appointment_status_history (workspace_id, appointment_id, from_status, to_status, actor_type, actor_id)
  values (p_workspace_id, v_row.id, null, v_status, p_actor_type, p_actor_id);

  insert into public.domain_events (workspace_id, type, aggregate_type, aggregate_id, payload)
  values (p_workspace_id, 'appointment.' || v_status::text, 'appointment', v_row.id,
          jsonb_build_object('start_at', v_row.start_at, 'source', p_source,
                             'rescheduled_from_id', p_rescheduled_from));

  if cardinality(v_overrides) > 0 then
    insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
    values (p_workspace_id, 'user', p_actor_id, 'appointment.rules_overridden', 'appointment', v_row.id,
            jsonb_build_object('overrides', v_overrides));
  end if;
  return v_row;
end;
$$;
