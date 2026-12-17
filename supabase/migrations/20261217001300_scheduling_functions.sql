-- Scheduling RPCs (Phase 3, P3-05): booking, transitions, reschedule, holds, calendar blocks.
-- See docs/SCHEDULING_ENGINE.md §5–§8. Errors: SQLSTATE P0001 with a stable HINT used by the app:
--   CLIENT_NOT_FOUND, INVALID_ITEMS, SERVICE_INACTIVE, LEAD_TIME_VIOLATION, OUTSIDE_WORKING_HOURS, BLOCKED,
--   VERSION_CONFLICT, INVALID_TRANSITION, NOT_STARTED, APPOINTMENTS_IN_PERIOD.
-- Overlap with another appointment surfaces as exclusion_violation (23P01) → SLOT_UNAVAILABLE.

-- ---------------------------------------------------------------------------
-- State machine (single SQL source; mirrored in src/modules/scheduling/domain/state-machine.ts)
-- ---------------------------------------------------------------------------
create or replace function public.appointment_transition_allowed(
  p_from public.appointment_status, p_to public.appointment_status
) returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_from, p_to) in (
    ('requested', 'pending_approval'), ('requested', 'confirmed'), ('requested', 'expired'), ('requested', 'cancelled'),
    ('pending_approval', 'confirmed'), ('pending_approval', 'rejected'), ('pending_approval', 'expired'),
    ('pending_approval', 'cancelled'),
    ('confirmed', 'completed'), ('confirmed', 'no_show'), ('confirmed', 'cancelled')
  );
$$;

create or replace function public._fail(p_hint text, p_message text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', coalesce(p_message, p_hint) using errcode = 'P0001', hint = p_hint;
end;
$$;

-- Moves holds whose time is over to `expired` (BR-037). Optionally only those overlapping a range.
create or replace function public._expire_holds(p_workspace_id uuid, p_range tstzrange)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  with expired as (
    update public.appointments a
       set status = 'expired'
     where a.blocks_time
       and a.hold_expires_at is not null
       and a.hold_expires_at <= now()
       and (p_workspace_id is null or a.workspace_id = p_workspace_id)
       and (p_range is null or a.slot && p_range)
    returning a.workspace_id, a.id, a.start_at
  ), history as (
    insert into public.appointment_status_history (workspace_id, appointment_id, from_status, to_status, actor_type, reason)
    select e.workspace_id, e.id, null, 'expired', 'system', 'hold_expired' from expired e
  ), events as (
    insert into public.domain_events (workspace_id, type, aggregate_type, aggregate_id, payload)
    select e.workspace_id, 'appointment.expired', 'appointment', e.id, jsonb_build_object('start_at', e.start_at)
      from expired e
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal booking (no permission check; callers check it). Server-side price/duration, never client values.
-- ---------------------------------------------------------------------------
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

  -- BR-033: duration = services + add-ons + client extra minutes; buffer = largest service buffer.
  v_duration := v_svc.duration + v_add.duration + coalesce(v_extra, 0);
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
    p_workspace_id, p_client_id, p_source, p_status, p_start_at, v_end, v_blocked_until,
    case when p_status in ('requested', 'pending_approval')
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
  values (p_workspace_id, v_row.id, null, p_status, p_actor_type, p_actor_id);

  insert into public.domain_events (workspace_id, type, aggregate_type, aggregate_id, payload)
  values (p_workspace_id, 'appointment.' || p_status::text, 'appointment', v_row.id,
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
revoke all on function public._book_appointment(uuid, uuid, uuid[], uuid[], timestamptz, public.appointment_status,
  public.appointment_source, text, text, boolean, public.status_actor, uuid, uuid) from public, anon, authenticated;
revoke all on function public._expire_holds(uuid, tstzrange) from public, anon, authenticated;
revoke all on function public._fail(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public RPCs for the professional (owner of a writable workspace)
-- ---------------------------------------------------------------------------
create or replace function public.book_appointment(
  p_workspace_id uuid,
  p_client_id uuid,
  p_service_ids uuid[],
  p_addon_ids uuid[],
  p_start_at timestamptz,
  p_idempotency_key text,
  p_status public.appointment_status default 'confirmed',
  p_notes text default null,
  p_override boolean default false
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return public._book_appointment(p_workspace_id, p_client_id, p_service_ids, p_addon_ids, p_start_at, p_status,
    'professional', p_idempotency_key, p_notes, p_override, 'professional', auth.uid(), null);
end;
$$;
revoke all on function public.book_appointment(uuid, uuid, uuid[], uuid[], timestamptz, text, public.appointment_status,
  text, boolean) from public, anon;
grant execute on function public.book_appointment(uuid, uuid, uuid[], uuid[], timestamptz, text, public.appointment_status,
  text, boolean) to authenticated;

create or replace function public.transition_appointment(
  p_appointment_id uuid,
  p_to public.appointment_status,
  p_expected_version integer,
  p_reason text default null
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.appointments;
  v_from public.appointment_status;
begin
  select * into v_row from public.appointments where id = p_appointment_id for update;
  if not found or not public.can_write_workspace(v_row.workspace_id) then
    raise exception 'appointment not found' using errcode = 'P0002';
  end if;
  if v_row.version <> p_expected_version then
    perform public._fail('VERSION_CONFLICT');
  end if;
  if not public.appointment_transition_allowed(v_row.status, p_to) then
    perform public._fail('INVALID_TRANSITION');
  end if;
  if p_to in ('completed', 'no_show') and v_row.start_at > now() then
    perform public._fail('NOT_STARTED');
  end if;

  v_from := v_row.status;
  update public.appointments
     set status = p_to,
         hold_expires_at = case when p_to = 'confirmed' then null else hold_expires_at end,
         cancel_reason = case when p_to in ('cancelled', 'rejected') then nullif(btrim(p_reason), '') else cancel_reason end
   where id = p_appointment_id
  returning * into v_row; -- confirming re-checks the exclusion constraint

  insert into public.appointment_status_history (workspace_id, appointment_id, from_status, to_status, actor_type, actor_id, reason)
  values (v_row.workspace_id, v_row.id, v_from, p_to, 'professional', auth.uid(), nullif(btrim(p_reason), ''));
  insert into public.domain_events (workspace_id, type, aggregate_type, aggregate_id, payload)
  values (v_row.workspace_id, 'appointment.' || p_to::text, 'appointment', v_row.id,
          jsonb_build_object('from', v_from, 'start_at', v_row.start_at));
  return v_row;
end;
$$;
revoke all on function public.transition_appointment(uuid, public.appointment_status, integer, text) from public, anon;
grant execute on function public.transition_appointment(uuid, public.appointment_status, integer, text) to authenticated;

-- BR-034: reschedule = cancel old + book new in ONE transaction; any failure keeps the original intact.
create or replace function public.reschedule_appointment(
  p_appointment_id uuid,
  p_new_start_at timestamptz,
  p_expected_version integer,
  p_idempotency_key text,
  p_override boolean default false
) returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.appointments;
  v_existing public.appointments;
  v_services uuid[];
  v_addons uuid[];
begin
  select * into v_old from public.appointments where id = p_appointment_id;
  if not found or not public.can_write_workspace(v_old.workspace_id) then
    raise exception 'appointment not found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('booking:' || v_old.workspace_id::text));
  select * into v_existing from public.appointments
   where workspace_id = v_old.workspace_id and idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  select * into v_old from public.appointments where id = p_appointment_id for update;
  if v_old.version <> p_expected_version then
    perform public._fail('VERSION_CONFLICT');
  end if;
  if v_old.status not in ('requested', 'pending_approval', 'confirmed') then
    perform public._fail('INVALID_TRANSITION');
  end if;

  select array_agg(service_id order by position) filter (where item_type = 'service'),
         coalesce(array_agg(addon_id order by position) filter (where item_type = 'addon'), '{}')
    into v_services, v_addons
    from public.appointment_items where appointment_id = v_old.id;

  update public.appointments set status = 'cancelled', cancel_reason = 'rescheduled' where id = v_old.id;
  insert into public.appointment_status_history (workspace_id, appointment_id, from_status, to_status, actor_type, actor_id, reason)
  values (v_old.workspace_id, v_old.id, v_old.status, 'cancelled', 'professional', auth.uid(), 'rescheduled');

  return public._book_appointment(v_old.workspace_id, v_old.client_id, v_services, v_addons, p_new_start_at, v_old.status,
    v_old.source, p_idempotency_key, v_old.notes, p_override, 'professional', auth.uid(), v_old.id);
end;
$$;
revoke all on function public.reschedule_appointment(uuid, timestamptz, integer, text, boolean) from public, anon;
grant execute on function public.reschedule_appointment(uuid, timestamptz, integer, text, boolean) to authenticated;

-- Calendar blocks go through the same per-workspace lock as bookings (no block-vs-booking race).
create or replace function public.create_calendar_block(
  p_workspace_id uuid,
  p_kind public.block_kind,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_reason text default null
) returns public.calendar_blocks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.calendar_blocks;
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_end_at <= p_start_at or p_end_at - p_start_at > interval '62 days' then
    raise exception 'invalid period' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('booking:' || p_workspace_id::text));
  perform public._expire_holds(p_workspace_id, tstzrange(p_start_at, p_end_at, '[)'));
  if exists (
    select 1 from public.appointments a
     where a.workspace_id = p_workspace_id and a.blocks_time and a.slot && tstzrange(p_start_at, p_end_at, '[)')
  ) then
    perform public._fail('APPOINTMENTS_IN_PERIOD');
  end if;

  insert into public.calendar_blocks (workspace_id, kind, period, reason)
  values (p_workspace_id, p_kind, tstzrange(p_start_at, p_end_at, '[)'), nullif(btrim(p_reason), ''))
  returning * into v_row;
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (p_workspace_id, 'user', auth.uid(), 'calendar_block.created', 'calendar_block', v_row.id,
          jsonb_build_object('kind', p_kind));
  return v_row;
end;
$$;
revoke all on function public.create_calendar_block(uuid, public.block_kind, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.create_calendar_block(uuid, public.block_kind, timestamptz, timestamptz, text) to authenticated;

-- Cron entry point (maintenance worker, Phase 5). Service role only.
create or replace function public.expire_stale_holds()
returns integer
language sql
security definer
set search_path = ''
as $$
  select public._expire_holds(null, null);
$$;
revoke all on function public.expire_stale_holds() from public, anon, authenticated;
grant execute on function public.expire_stale_holds() to service_role;

-- Onboarding step 4 (services) becomes available: completing it requires at least one active service.
create or replace function public.complete_onboarding_step(
  p_workspace_id uuid, p_step public.onboarding_step, p_skip boolean default false
) returns public.onboarding_progress
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.onboarding_progress;
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_row from public.onboarding_progress where workspace_id = p_workspace_id for update;
  if not found then
    raise exception 'onboarding not found' using errcode = 'P0002';
  end if;

  if p_skip then
    if p_step in ('personal_info', 'business_info', 'regional_settings', 'activation') then
      raise exception 'step cannot be skipped: %', p_step using errcode = '22023';
    end if;
    if not (p_step = any (v_row.completed_steps)) and not (p_step = any (v_row.skipped_steps)) then
      v_row.skipped_steps := v_row.skipped_steps || p_step;
    end if;
  else
    if p_step = 'working_hours'
       and not exists (select 1 from public.availability_rules where workspace_id = p_workspace_id) then
      raise exception 'working hours required' using errcode = '23514';
    end if;
    if p_step = 'services' and not exists (
      select 1 from public.services where workspace_id = p_workspace_id and is_active and archived_at is null
    ) then
      raise exception 'at least one active service required' using errcode = '23514';
    end if;
    if not (p_step = any (v_row.completed_steps)) then
      v_row.completed_steps := v_row.completed_steps || p_step;
    end if;
    v_row.skipped_steps := array_remove(v_row.skipped_steps, p_step);
  end if;

  v_row.current_step := coalesce(public.next_onboarding_step(v_row.completed_steps, v_row.skipped_steps), 'activation');
  if 'activation' = any (v_row.completed_steps) and v_row.completed_at is null then
    v_row.completed_at := now();
  end if;

  update public.onboarding_progress
     set completed_steps = v_row.completed_steps,
         skipped_steps = v_row.skipped_steps,
         current_step = v_row.current_step,
         completed_at = v_row.completed_at
   where workspace_id = p_workspace_id
  returning * into v_row;

  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (p_workspace_id, 'user', auth.uid(),
          case when p_skip then 'onboarding.step_skipped' else 'onboarding.step_completed' end,
          'workspace', p_workspace_id, jsonb_build_object('step', p_step));
  return v_row;
end;
$$;
