# Scheduling Engine

Status: Proposed (Phase 0) · Phase: 3 · Module: `src/modules/scheduling`

## 1. Responsibilities

Compute availability, price and duration; own the appointment lifecycle; guarantee **zero double bookings** at the
database level; emit domain events consumed by automations, finance and the inbox.

## 2. Inputs to availability

| Input | Source |
|---|---|
| Working hours per weekday | `availability_rules` (local time, workspace timezone) |
| Holidays, days off, breaks, manual blocks | `calendar_blocks` |
| Existing appointments that block time | `appointments where blocks_time and (hold_expires_at is null or hold_expires_at > now())` |
| Service + add-on durations | `services`, `service_addons` |
| Buffer between appointments | `services.buffer_minutes` (largest buffer among items) |
| Client-specific extra time | approved `client_memory` with `structured_value.type = additional_appointment_duration` + `clients.extra_minutes_default` |
| Min / max lead time | `business_settings.min_lead_minutes`, `max_lead_days` |
| Slot granularity | `business_settings.slot_granularity_minutes` (default 15) |
| Timezone | `workspaces.timezone` (IANA) |

## 3. Functions (application layer)

```ts
calculateAppointmentDuration(input: { workspaceId; clientId?; serviceIds; addonIds }): {
  serviceMinutes; addonMinutes; clientExtraMinutes; bufferMinutes; totalBlockedMinutes; appliedRules[] }

calculateAppointmentPrice(input: { workspaceId; serviceIds; addonIds }): {
  totalMinor; currency; isEstimate; requiresManualQuote; lines[] }   // never invents prices

getAvailableSlots(input: { workspaceId; clientId?; serviceIds; addonIds; from: LocalDate; to: LocalDate;
  limit?: number; preferredDayparts?: ('morning'|'afternoon'|'evening')[] }): Slot[]   // Slot = { startAt: UTC ISO; endAt; localLabel }

createAppointment(cmd: { workspaceId; actor; clientId; serviceIds; addonIds; startAt; source;
  initialStatus?: 'confirmed'|'pending_approval'|'requested'; idempotencyKey; conversationId? }): Result<Appointment, BookingError>

rescheduleAppointment(cmd: { workspaceId; actor; appointmentId; newStartAt; expectedVersion; idempotencyKey })
cancelAppointment(cmd: { workspaceId; actor; appointmentId; reason; expectedVersion; idempotencyKey })
confirmAttendance(cmd: { workspaceId; actor; appointmentId; response: 'confirmed'|'declined'; channel })
completeAppointment(cmd: { workspaceId; actor; appointmentId })
markNoShow(cmd: { workspaceId; actor; appointmentId })
```

`BookingError` = `SLOT_UNAVAILABLE | OUTSIDE_WORKING_HOURS | BLOCKED | LEAD_TIME_VIOLATION | SERVICE_INACTIVE |
MANUAL_QUOTE_REQUIRED | CLIENT_NOT_FOUND | VERSION_CONFLICT | INVALID_TRANSITION | POLICY_VIOLATION`.

## 4. Availability algorithm (pure domain function, unit-tested)

1. Convert `[from, to]` local dates to UTC instants using workspace timezone (handles DST — relevant for BR history
   and future-proofing; JP has no DST).
2. For each local day: build working windows from `availability_rules`, subtract `calendar_blocks`, subtract blocking
   appointments expanded by their buffers.
3. Required length = `totalBlockedMinutes` (service + add-ons + client extra + buffer).
4. Walk each free window at `slot_granularity` steps; emit candidates where `[start, start+length)` fits.
5. Drop candidates violating `min_lead_minutes` / `max_lead_days`.
6. Rank (preferred dayparts from authorised memory first), return up to `limit`.

Availability is **advisory**. Only the booking RPC is authoritative.

## 5. Booking RPC (`book_appointment`) — atomic

```
BEGIN
  pg_advisory_xact_lock(hashtext('booking:' || workspace_id))
  if exists appointment with (workspace_id, idempotency_key) → return it (idempotent replay)
  expire stale holds overlapping requested range
  validate: services active, same workspace, lead times, working hours, no calendar_block overlap
  compute duration/price server-side (never trust client/AI values)
  INSERT appointments (...)            -- exclusion constraint is the final guard
  INSERT appointment_items (...)
  INSERT appointment_status_history
  INSERT domain_events('appointment.created' | 'appointment.confirmed')
COMMIT
on exclusion_violation (23P01) → SLOT_UNAVAILABLE (+ 3 alternative slots computed after rollback)
```

## 6. Reschedule semantics

Reschedule = one transaction: create the **new** appointment (with `rescheduled_from_id`), then set the old one to
`cancelled` with `cancel_reason = 'rescheduled'`. The new row is inserted while the old row still blocks its own slot,
so moving to an overlapping time is handled by temporarily excluding the old row: the RPC first updates the old row to
`cancelled` and inserts the new one **in the same transaction**; any failure rolls back both, **preserving the
original booking**. `expectedVersion` prevents lost updates.

## 7. Appointment state machine

```mermaid
stateDiagram-v2
  [*] --> requested: AI/client asks, needs info or confirmation
  [*] --> pending_approval: booking requires professional approval
  [*] --> confirmed: professional books / AI autonomous allowed
  requested --> pending_approval: details complete, approval required
  requested --> confirmed: auto-confirm allowed
  requested --> expired: hold_expires_at passed
  requested --> cancelled: client/professional cancels
  pending_approval --> confirmed: professional approves
  pending_approval --> rejected: professional rejects
  pending_approval --> expired: hold_expires_at passed
  pending_approval --> cancelled
  confirmed --> completed: professional marks done (after start)
  confirmed --> no_show: professional marks (after start + grace)
  confirmed --> cancelled: within policy or by professional
  completed --> [*]
  no_show --> [*]
  cancelled --> [*]
  rejected --> [*]
  expired --> [*]
```

Allowed transitions are encoded once in `domain/appointment-state-machine.ts` **and** in the DB function
`transition_appointment()` (single SQL source used by RPCs). Any other transition → `INVALID_TRANSITION`.

### Attendance (separate field)

`not_requested → requested` (attendance confirmation sent) → `confirmed | declined | no_response`.
`declined` does **not** cancel automatically; it creates a professional notification and, if the AI has
`cancel_appointment` permission and the client explicitly asks to cancel, the AI follows the normal cancel flow.

## 8. Holds and expiry

- `requested` / `pending_approval` created with `hold_expires_at = now() + business_settings.pending_hold_minutes`
  (default 30 min for `requested`, 12 h for `pending_approval`; configurable).
- Cron worker `expire_holds` every minute → `expired` + event → AI/automation informs client if appropriate.

## 9. Policies

- `cancellation_policy`: `{ minHoursBefore: 24, lateCancellationAction: 'allow_and_flag' | 'require_professional' }`.
- `reschedule_policy`: `{ minHoursBefore: 24, maxReschedules: 2 }`.
- Policy violations by the AI → handoff; by the professional → warning only (professional can override, audited).

## 10. Tests (mandatory, Phase 3)

- Unit: availability across DST boundary (America/Sao_Paulo historic), day borders in Asia/Tokyo, buffers, add-ons,
  client extra minutes, lead times, granularity.
- Integration (real Postgres): exclusion constraint; **concurrency test** firing N=50 parallel bookings for the same
  slot → exactly 1 succeeds; idempotent replay returns same id; reschedule failure keeps original; cancelled frees slot;
  expired hold frees slot; block-vs-booking race.
- RLS: workspace B cannot read/insert/update appointments of workspace A, nor reference A's clients (composite FK).
