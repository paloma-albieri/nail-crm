# Automation Engine

Status: Proposed (Phase 0) · Phase: 7 · Module: `src/modules/automations`
Automations work **without the AI**: they use localized templates and deterministic rules.

## 1. MVP automations and default timing

| Key | Trigger | Default timing | Purpose class (policy engine) |
|---|---|---|---|
| appointment_confirmation | `appointment.confirmed` | immediate | transactional |
| appointment_reminder (1st) | appointment start | −24 h | transactional |
| appointment_reminder (2nd) | appointment start | −2 h | transactional |
| attendance_confirmation | appointment start | −24 h (merged with 1st reminder by default, configurable) | transactional |
| appointment_rescheduled | `appointment.rescheduled` | immediate | transactional |
| appointment_cancelled | `appointment.cancelled` | immediate | transactional |
| post_appointment_followup | `appointment.completed` | +24 h | followup (may be marketing per provider classification) |
| maintenance_reminder | `appointment.completed` | + `service.maintenance_interval_days` | **likely marketing** (validate per provider) |

All timings live in `automation_rules.timing` (jsonb) and are editable.

## 2. Job lifecycle

```mermaid
stateDiagram-v2
  [*] --> scheduled
  scheduled --> processing: claimed (SKIP LOCKED) at run_at
  scheduled --> cancelled: appointment cancelled/rescheduled, rule disabled
  processing --> sent: outbound job accepted by provider
  processing --> skipped: revalidation failed (state, consent, policy, past time)
  processing --> failed: transient error
  failed --> scheduled: retry with backoff
  failed --> dead_letter: max attempts
  sent --> [*]
  skipped --> [*]
  cancelled --> [*]
  dead_letter --> [*]
```

## 3. Scheduling and invalidation

- Consumer of `domain_events`:
  - `appointment.confirmed` → create jobs (confirmation, reminders, attendance) with
    `dedupe_key = {ruleKey}:{appointmentId}:{appointmentVersion}`.
  - `appointment.rescheduled` → cancel all `scheduled` jobs of the old appointment; create for the new one; send
    `appointment_rescheduled`.
  - `appointment.cancelled` → cancel all `scheduled` jobs; send `appointment_cancelled` (unless cancelled by client in the
    same conversation and AI already confirmed — avoid duplicate message, rule `suppress_if_ai_replied_within=5m`).
  - `appointment.completed` → schedule follow-up and maintenance reminder.
- Job stores `appointment_version`; at execution, a version mismatch → `skipped` (belt and braces with cancellation).

## 4. Execution-time revalidation (always)

1. Appointment still in expected status and version.
2. `run_at` not after appointment start for reminders (never remind for past appointments); jobs overdue by more than
   their tolerance (e.g. 2 h reminder > 60 min late) → `skipped`.
3. Rule still enabled; workspace active; entitlement includes automations.
4. Consent for the purpose (marketing needs explicit opt-in).
5. Messaging Policy Engine decision (window/template/quota/fallback).
6. Then enqueue `outbound_message_jobs` with idempotency `notif:{jobId}` and mark `sent` on provider acceptance.

## 5. Channel constraints impact (important)

| Channel | Confirmation (right after booking in chat) | 24 h / 2 h reminders | Follow-up / maintenance |
|---|---|---|---|
| WhatsApp | free-form (window open) | **utility template** outside window (charged) | template; maintenance probably **marketing** + opt-in |
| Instagram | free-form (window open) | ✘ unless client wrote in last 24 h → fallback channel or professional notified | ✘ → fallback or skip |
| LINE | reply/push | push (consumes professional's quota) | push (quota) + opt-in for marketing-like content |

Templates are classified honestly: promotional content is never sent as `utility`.

## 6. Templates

`message_templates` per `(workspace, key, channel, locale)`; platform ships defaults in pt-BR and ja-JP. WhatsApp
templates require provider approval: status synced into `provider_status`; unapproved → automation `skipped` with reason
`template_not_approved` and setup warning in UI. Variables: `{client_name}`, `{service_list}`, `{date}`, `{time}`,
`{business_name}`, `{reschedule_hint}` — formatted in the client's locale and workspace timezone.

## 7. Workers and cron

- `pg_cron` every minute → `pg_net` signed POST to `/api/workers/notifications` (and inbound/outbound/maintenance).
- Worker claims batch: `select … where status='scheduled' and run_at <= now() order by run_at limit 50 for update skip locked`.
- Lease (`locked_until`) to recover from crashed workers.
- Execution logs in `automation_execution_logs`.

## 8. Tests

Confirmation creates jobs; cancel cancels them; reschedule recalculates; duplicates impossible (dedupe key); past
appointments never reminded; consent withdrawal → skipped; Instagram outside window → fallback or skipped + notify;
template not approved → skipped; retries + dead letter.

## 9. Phase 7 implementation notes (2026-12-18)

- **Keys**: 7 rules; the two reminders are one rule with `timing.offsets_minutes` (default `[1440,120]`, up to 3).
  Defaults: transactional on; attendance confirmation, follow-up and maintenance off.
- **Scheduling** is a trigger on `domain_events` (same transaction as the change), not an asynchronous consumer.
  A rescheduled appointment arrives as a new appointment with `rescheduled_from_id`.
- **Revalidation** uses status + the stored `appointment_start_at` instead of the appointment version (attendance updates
  bump the version without making a reminder stale). Tolerance: half the offset, max 60 min, never after the start.
- **Sent** means queued on the outbound pipeline (`notif:{jobId}`); delivery is tracked on the message.
- **Templates** are per (workspace, key, locale), not per channel. WhatsApp template parameters follow the order of
  the variables in the workspace text; the WABA template must use the same order.
- **AI duplicate rule**: when the AI made the change, the immediate notice waits 2 min and is skipped
  (`ai_already_replied`) if the AI wrote to the client since.
- Skipped jobs feed the activity page and a 7-day warning banner instead of `professional_notifications` (not built).

