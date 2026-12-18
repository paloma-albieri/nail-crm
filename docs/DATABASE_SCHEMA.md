# Database Schema

Status: Proposed (Phase 0). Migrations will be written per phase (see IMPLEMENTATION_PLAN). Relationships are
drawn in [`ERD.md`](ERD.md).

## 1. Conventions

- Postgres (Supabase). Extensions: `pgcrypto` (uuid), `btree_gist` (exclusion constraints), `citext`, `pg_cron`,
  `pg_net`, `pgtap` (tests only). `supabase_vault` evaluated for key storage (ADR-0008).
- PK `id uuid default gen_random_uuid()`. FKs always indexed.
- Every tenant table: `workspace_id uuid not null references workspaces(id) on delete cascade`.
- Composite FKs `(workspace_id, x_id)` → `(workspace_id, id)` on child tables to make **cross-tenant references
  impossible** even for service-role code (e.g. an appointment cannot point to another workspace's client).
  Each parent therefore has `unique (workspace_id, id)`.
- `created_at timestamptz not null default now()`, `updated_at` maintained by trigger `set_updated_at()`.
- Money: `*_minor bigint not null check (>= 0)` + `currency char(3) check (currency in ('JPY','BRL'))`.
- Soft delete (`deleted_at`) only where history must be preserved (clients, services, workspaces); hard delete
  through privacy flows.
- Enums are Postgres `enum` types for closed sets that change rarely; `text + check` where frequent extension is
  expected.
- All tables have RLS **enabled and forced**; no table is exposed without policies.

## 2. Enums

```sql
create type member_role            as enum ('workspace_owner');            -- extend later: 'staff', 'assistant'
create type platform_role          as enum ('platform_admin');
create type workspace_status       as enum ('onboarding','active','suspended','pending_deletion','deleted');
create type channel_type           as enum ('whatsapp','instagram','line','sandbox');
create type connection_status      as enum ('not_connected','pending','connected','degraded','disconnected','revoked');
create type identity_verification  as enum ('unverified','channel_verified','professional_verified');
create type appointment_status     as enum ('requested','pending_approval','confirmed','completed','cancelled','no_show','rejected','expired');
create type attendance_status      as enum ('not_requested','requested','confirmed','declined','no_response');
create type appointment_source     as enum ('professional','ai','client_link','import');
create type item_type              as enum ('service','addon');
create type block_kind             as enum ('holiday','day_off','break','manual');
create type conversation_status    as enum ('open','waiting_for_customer','waiting_for_professional','resolved','archived');
create type control_mode           as enum ('ai','human','paused');
create type message_direction      as enum ('inbound','outbound');
create type message_author         as enum ('client','professional','ai','system');
create type delivery_status        as enum ('queued','sent','delivered','read','failed');
create type memory_category        as enum ('aesthetic_preference','color_preference','shape_preference','service_preference',
  'schedule_preference','communication_preference','product_restriction','operational_instruction',
  'commercial_preference','personal_preference','administrative_note','other');
create type memory_visibility      as enum ('personalization','operational','private','restricted');
create type memory_source          as enum ('professional','client','ai_suggestion','appointment_history');
create type memory_approval_status as enum ('pending','approved','rejected','archived');
create type autonomy_mode          as enum ('disabled','draft_only','supervised','autonomous');
create type ai_action_permission   as enum ('denied','requires_approval','allowed');
create type approval_status        as enum ('pending','approved','rejected','expired','cancelled');
create type job_status             as enum ('scheduled','processing','sent','failed','cancelled','skipped','dead_letter');
create type subscription_status    as enum ('trialing','active','past_due','unpaid','canceled','incomplete','paused');
create type privacy_request_type   as enum ('export','correction','deletion');
create type privacy_request_status as enum ('received','verifying','in_progress','completed','rejected');
```

`ai_action` (text + check) values: `answer_faq, recommend_service, consult_availability, calculate_quote,
create_appointment, reschedule_appointment, cancel_appointment, confirm_attendance, suggest_memory, request_manual_quote`.

## 3. Tables

> **Phase 2 implementation notes (2026-12-17).** `business_settings` has no `business_name` (the workspace `name` is
> used) and adds `version` (optimistic concurrency). `onboarding_progress` adds `skipped_steps` and uses the
> `onboarding_step` enum. `availability_rules` adds generated `minutes`/`validity` ranges for the exclusion constraint.
> `privacy_requests` adds `subject_type` (`account`/`client`), status `cancelled`, `cancelled_at`, `metadata`; the
> `client_id` FK is added in Phase 4. MVP: one workspace per professional (`create_workspace` enforces it).
> Writes to onboarding, working hours and deletion go through SECURITY DEFINER functions that check
> `can_write_workspace()`; `business_settings` and `workspaces` are updated directly under RLS + column grants.

> **Phase 3 implementation notes (2026-12-17).** Migrations `0900`–`1300`.
> - `clients` is created minimal (name, preferred name/locale, E.164 phone unique per workspace, e-mail,
>   `extra_minutes_default`); Phase 4 extends it. No `service_categories`, no `professional_member_id` (solo MVP),
>   no `attendance_status` use yet.
> - `services`/`service_addons` use `archived_at` (not `deleted_at`); currency is forced from the workspace by a trigger and
>   the workspace currency is locked once a catalog exists (hint `CURRENCY_LOCKED`, BR-011).
> - `appointments` stores `blocked_until` (end + largest service buffer) and a generated `slot = [start_at, blocked_until)`
>   because `timestamptz + interval` is not immutable. The exclusion constraint is `(workspace_id, slot) where blocks_time`.
> - FKs from appointments/items to clients and catalog are `deferrable initially deferred`, so deleting a workspace
>   (account deletion purge) cascades in one transaction.
> - Writes to appointments only through `book_appointment`, `transition_appointment`, `reschedule_appointment`
>   (SECURITY DEFINER, `can_write_workspace()` check, P0001 + HINT codes). Overrides of working hours / lead time /
>   inactive service are explicit and audited (`appointment.rules_overridden`); calendar blocks are never overridden.
> - Min lead time applies to AI/client bookings only; professional bookings must not be in the past (BR-036).
> - `domain_events` is an outbox with no user grants; the Phase 5 worker will consume it.

> **Phase 4 implementation notes (2026-12-17).** Migrations `1400`–`1900`.
> - `clients` gains `birth_date`, `first_visit_on`, `next_recommended_visit_on`, `merged_into_client_id` and a trigram
>   index on the name; `client_duplicate_dismissals` (ordered pair) and `client_merge_events` (id snapshot, 30-day
>   revert, once).
> - `client_identities.channel_connection_id` is nullable until Phase 5 adds `channel_connections`.
> - `consent_records` is append-only (trigger); `recorded_at` uses `clock_timestamp()` so decisions in one transaction
>   keep their order. Erasure and merge use transaction-local flags to pass the guard.
> - `client_memory` (D-02): `content` is null exactly when visibility is `restricted`; the text lives in
>   `client_memory_restricted` (no grants). `structured_value` only for `operational_instruction`, validated by
>   `is_valid_operational_rule()`. AI suggestions limited to personalization/operational and need a reviewer to be
>   approved.
> - `_book_appointment` reads `client_operational_rules()` for extra minutes and manual approval.
> - `client_media` is **not** created yet (P4-09).

> **Phase 5 implementation notes (2026-12-17).** Migrations `2000`–`2300`.
> - `connection_status` is `pending | connected | degraded | disconnected | revoked`. `channel_connections` adds
>   `monthly_quota` / `quota_used` (LINE); users get a column grant without `credentials_ciphertext`; writes go through
>   server code with the service role after the workspace write check.
> - `conversations` stores `channel`, `last_message_preview` and has no AI lock columns yet (Phase 6).
>   `messages.content_type` is an enum (`text | image | template | system | unsupported`).
> - `webhook_events` stores the **normalised** event per provider event id (not the whole raw batch); retries use
>   `run_after` + `attempts`; `outbound_message_jobs` has no `payload` (the message row is the payload).

Notation: **bold** = not null. Only non-obvious columns are listed; all tables have `id`, timestamps.

### 3.1 Identity & workspace

| Table | Key columns | Constraints / indexes |
|---|---|---|
| `profiles` | **user_id** PK→auth.users, display_name, **ui_locale**, platform_role null | RLS: self only; admin via function |
| `workspaces` | **name**, **slug**, **country_code**, **locale**, **currency**, **timezone**, **status**, deleted_at | unique(slug); check country in (JP,BR); check timezone valid via `pg_timezone_names` trigger |
| `workspace_members` | **workspace_id**, **user_id**, **role** | PK(workspace_id,user_id); idx(user_id) |
| `business_settings` | **workspace_id** PK, business_name, description, address (jsonb), **min_lead_minutes**, **max_lead_days**, **slot_granularity_minutes**, **cancellation_policy** jsonb, **reschedule_policy** jsonb, **pending_hold_minutes**, **auto_confirm** bool, enabled_payment_methods text[] | check ranges |
| `onboarding_progress` | **workspace_id** PK, **current_step**, completed_steps text[], step_data jsonb, completed_at | |
| `legal_documents` | **kind** (terms/privacy/dpa), **locale**, **version**, **published_at**, content_url | unique(kind,locale,version) |
| `legal_acceptances` | **user_id**, workspace_id, **legal_document_id**, **accepted_at**, ip_hash, user_agent | unique(user_id, legal_document_id) |

### 3.2 Clients & memory

| Table | Key columns | Constraints / indexes |
|---|---|---|
| `clients` | **full_name**, preferred_name, preferred_locale, phone_e164, email citext, birth_date, first_visit_on, next_recommended_visit_on, extra_minutes_default int, merged_into_client_id, deleted_at | unique(workspace_id,id); partial unique(workspace_id, phone_e164) where not deleted; trigram idx on name for duplicate suggestions |
| `client_identities` | **client_id**, **channel_connection_id**, **channel**, **external_user_id**, display_name, **verification_status**, linked_by, linked_at | unique(channel_connection_id, external_user_id); FK (workspace_id,client_id) |
| `client_merge_events` | **source_client_id**, **target_client_id**, **performed_by**, snapshot jsonb, reverted_at | |
| `client_memory` | see [`CUSTOMER_MEMORY_ENGINE.md`](CUSTOMER_MEMORY_ENGINE.md) §3 | check: private/restricted cannot have source `ai_suggestion` with status `approved` unless reviewed_by not null; idx(workspace_id, client_id, approval_status, visibility) |
| `client_media` | **client_id**, appointment_id, **kind** (reference/work_photo/avatar), **storage_path**, **mime_type**, **size_bytes**, sha256, uploaded_by | check mime in allowlist; check size ≤ 10 MB |
| `consent_records` | **subject_type** (user/client), user_id, client_id, **purpose** (`messaging_transactional`, `messaging_marketing`, `ai_processing`, `photo_storage`, `sensitive_data`, `cross_border_transfer`), **granted** bool, **source** (channel/form/professional_attested), evidence jsonb, **recorded_at**, withdrawn_at | append-only (no UPDATE policy); latest-per-purpose view `current_consents` |

### 3.3 Services

| Table | Key columns | Constraints |
|---|---|---|
| `service_categories` | **name** jsonb (per locale), **vertical** default 'nails', position | |
| `services` | category_id, **name** jsonb, description jsonb, **price_minor**, **currency**, **duration_minutes**, **buffer_minutes**, maintenance_interval_days, **requires_manual_quote**, **is_active**, deleted_at | check duration between 5 and 600; check buffer between 0 and 240; check (requires_manual_quote or price_minor is not null); currency must equal workspace currency (trigger) |
| `service_addons` | **name** jsonb, **price_minor**, **currency**, **duration_minutes**, **is_active** | |
| `service_addon_links` | **service_id**, **addon_id** | PK(service_id, addon_id) |

> Localised names: `jsonb` `{ "pt-BR": "...", "ja-JP": "..." }` — the professional may fill one or both; the AI uses
> the client's locale with fallback to the workspace locale.

### 3.4 Scheduling

| Table | Key columns | Constraints |
|---|---|---|
| `availability_rules` | **weekday** 0–6, **start_time**, **end_time** (local time), valid_from, valid_to | check start < end; no overlap per weekday (exclusion on int4range of minutes) |
| `calendar_blocks` | **kind**, **period** tstzrange, reason, recurrence (null in MVP) | gist idx(workspace_id, period) |
| `appointments` | **client_id**, professional_member_id, conversation_id, **source**, **status**, **attendance_status**, **start_at**, **end_at**, **slot** tstzrange generated `[start_at - 0, end_at + buffer)`, **blocks_time** generated, hold_expires_at, **total_price_minor**, **currency**, price_is_estimate bool, **total_duration_minutes**, notes_for_client, cancel_reason, rescheduled_from_id, **idempotency_key**, **version** | see §4 |
| `appointment_items` | **appointment_id**, **item_type**, service_id, addon_id, **name_snapshot**, **price_minor**, **duration_minutes**, extra_minutes_applied, applied_rule_memory_id | check exactly one of service_id/addon_id matches item_type |
| `appointment_status_history` | **appointment_id**, from_status, **to_status**, **actor_type** (professional/ai/system/client), actor_id, reason, **occurred_at** | append-only |

### 3.5 Messaging & inbox

| Table | Key columns | Constraints |
|---|---|---|
| `channel_connections` | **channel**, **status**, external_account_id (WABA phone number id / IG user id / LINE channel id), display_handle, **credentials_ciphertext** bytea, **credentials_key_id**, scopes text[], last_health_check_at, last_error | unique(channel, external_account_id) **globally** (one account → one workspace) |
| `webhook_events` | **provider**, **external_event_id**, channel_connection_id null (resolved later), **payload** jsonb, **signature_valid**, **received_at**, processed_at, processing_status, attempts, last_error | unique(provider, external_event_id); retention 30 days |
| `conversations` | **client_id**, **client_identity_id**, **channel_connection_id**, **status**, **control_mode**, last_message_at, last_inbound_at, **service_window_expires_at**, unread_count, ai_lock_run_id, ai_lock_expires_at, taken_over_by, taken_over_at, **version** | partial unique(channel_connection_id, client_identity_id) where status <> 'archived' |
| `messages` | **conversation_id**, **direction**, **author_type**, author_user_id, ai_run_id, **content_type** (text/image/template/system), body text, media (jsonb), provider_message_id, **delivery_status**, error_code, sent_at, delivered_at, read_at | partial unique(channel_connection_id, provider_message_id) where not null; idx(conversation_id, created_at desc) |
| `message_templates` | **key** (automation key), **channel**, **locale**, **category** (utility/marketing/authentication/none), body, variables jsonb, provider_template_name, provider_status | unique(workspace_id, key, channel, locale) |
| `outbound_message_jobs` | **conversation_id**, message_id, **channel_connection_id**, **payload** jsonb, **idempotency_key**, **status**, **run_after**, attempts, max_attempts, last_error, locked_by, locked_until | unique(workspace_id, idempotency_key); idx(status, run_after) |

### 3.6 AI

| Table | Key columns | Constraints |
|---|---|---|
| `ai_settings` | **workspace_id** PK, **active_version_id**, draft_version_id | |
| `ai_setting_versions` | **version_number**, assistant_name, tone_preset, formality_level, emoji_frequency, greeting_message jsonb, business_description jsonb, response_length, **autonomy_mode**, **permissions** jsonb (action → permission, validated by `is_valid_ai_permissions`), human_handoff_rules jsonb, **created_by**, published_at | unique(workspace_id, version_number); guard trigger: no UPDATE once published. *Phase 6: permissions stored as jsonb on the version instead of a separate `ai_permissions` table (versions are immutable snapshots).* |
| `ai_turn_jobs` | **conversation_id**, **status**, **run_after** (3 s debounce), attempts, locked_by, locked_until, last_error | partial unique(conversation_id) where scheduled; service role only |
| `ai_runs` | conversation_id, **mode** (live/playground), **settings_version_id**, **provider**, **model**, input_tokens, output_tokens, latency_ms, **status** (running/replied/drafted/handed_off/skipped/dropped/failed), error code, draft_reply, handoff_reason, prompt_hash, context_memory_ids | |
| `ai_actions` | **ai_run_id**, **tool_name**, **arguments** jsonb (redacted), **decision** (executed/denied/needs_approval/failed), result jsonb, **idempotency_key** | unique(workspace_id, idempotency_key) |
| `approval_requests` | ai_action_id, conversation_id, **action**, **proposed_payload** jsonb, **status**, decided_by, decided_at, **expires_at** | |
| `knowledge_entries` | **locale**, **question**, **answer**, tags text[], is_active | |

### 3.7 Automations & notifications

| Table | Key columns | Constraints |
|---|---|---|
| `automation_rules` | **key** (enum, 7 keys), **enabled**, **timing** jsonb (validated per key), version | PK(workspace_id, key); seeded on workspace creation |
| `message_templates` | **key**, **locale**, **body**, whatsapp_template_name, whatsapp_language, **provider_status** | unique(workspace_id, key, locale); only documented `{variables}`; status written by service role |
| `notification_jobs` | **rule_key**, appointment_id, client_id, **dedupe_key**, **status**, **run_at**, **not_after**, appointment_version, **appointment_start_at**, attempts, skip_reason, message_id, channel | unique(workspace_id, dedupe_key); idx(run_at) where scheduled/failed |
| `automation_execution_logs` | **notification_job_id**, rule_key, **outcome**, reason code, channel | append-only, codes only, retention 180 days |
| `professional_notifications` | **user_id**, **kind**, payload jsonb, read_at | |

### 3.8 Finance & billing

| Table | Key columns | Constraints |
|---|---|---|
| `payment_records` | appointment_id, client_id, **amount_minor**, **currency**, **method** (text + check per country), **status** (received/pending/refunded), **paid_on**, note | |
| `expenses` | **category**, **amount_minor**, **currency**, **spent_on**, description | |
| `plans` | **code** (essential/intelligence/signature), **name** jsonb, **is_public**, **is_active** | platform table, readable by all authenticated |
| `plan_prices` | **plan_id**, **currency**, **amount_minor**, **interval** (month/year), provider_price_id, **is_active** | unique(plan_id, currency, interval) where active |
| `plan_entitlements` | **plan_id**, **key**, **value** jsonb | PK(plan_id, key) |
| `subscriptions` | **workspace_id** UK, **plan_price_id**, **status**, provider, provider_customer_id, provider_subscription_id UK, trial_end, current_period_end, cancel_at_period_end, grace_until | |
| `billing_events` | **provider**, **external_event_id**, **type**, payload jsonb, processed_at | unique(provider, external_event_id) |
| `usage_events` | **metric**, **quantity**, **occurred_at**, source_ref, **idempotency_key** | unique(workspace_id, idempotency_key); partition by month (when volume requires) |
| `usage_counters` | **workspace_id**, **metric**, **period_start**, **quantity** | PK(workspace_id, metric, period_start) |

### 3.9 Security, privacy, platform

| Table | Key columns | Notes |
|---|---|---|
| `audit_logs` | workspace_id null, **actor_type**, actor_id, **action**, **target_type**, target_id, metadata (redacted), ip_hash, **occurred_at** | append-only; no UPDATE/DELETE policy; retention 2 years |
| `security_events` | workspace_id null, **kind** (login_failed, rls_denied, webhook_signature_invalid, prompt_injection_suspected, rate_limited), detail | |
| `privacy_requests` | **subject_type**, client_id/user_id, **type**, **status**, requested_via, due_at, completed_at, result_path | |
| `support_access_grants` | **workspace_id**, **admin_user_id**, **reason**, **scope** text[], **granted_by** (workspace owner), **expires_at**, revoked_at | |
| `domain_events` | **type**, **aggregate_id**, payload, **occurred_at**, processed_at | outbox |
| `idempotency_keys` | **scope**, **key**, request_hash, response jsonb, **expires_at** | PK(workspace_id, scope, key) |

## 4. Appointment integrity (the critical constraint)

```sql
alter table appointments
  add column blocks_time boolean generated always as
    (status in ('requested','pending_approval','confirmed')) stored,
  add constraint appointments_no_overlap
    exclude using gist (
      workspace_id with =,
      coalesce(professional_member_id, '00000000-0000-0000-0000-000000000000'::uuid) with =,
      slot with &&
    ) where (blocks_time);
```

- `slot` covers `[start_at, end_at + buffer_minutes)`; `end_at` already includes add-ons and operational extra minutes.
- `requested`/`pending_approval` rows **hold** the slot until `hold_expires_at`; a job (every minute) moves expired holds
  to `expired`, which sets `blocks_time = false`. Availability queries also ignore holds whose `hold_expires_at < now()`
  — and the booking RPC first expires stale holds overlapping the requested range **in the same transaction** so a
  stale hold never blocks a real booking.
- `cancelled`, `rejected`, `expired`, `completed`, `no_show` never block.
- `unique (workspace_id, idempotency_key)` makes retries return the original appointment.
- Calendar blocks are checked by the RPC (not by the exclusion constraint, since they live in another table) under a
  `pg_advisory_xact_lock(hashtext(workspace_id::text))` per workspace for bookings — cheap for a solo professional and
  removes the block-vs-booking race.

## 5. Row Level Security model

```sql
create function public.is_workspace_member(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workspace_members m
                 where m.workspace_id = ws and m.user_id = (select auth.uid()));
$$;
```

| Table group | SELECT | INSERT/UPDATE/DELETE |
|---|---|---|
| Tenant tables (default) | `is_workspace_member(workspace_id)` | same, plus `with check` on `workspace_id` |
| `client_memory` visibility `private` | member **and** `created_by = auth.uid()` or role owner (solo: same person) | same |
| `client_memory` visibility `restricted` | owner only; never exposed to service role context builder unless purpose allows | owner only |
| Append-only (`audit_logs`, `appointment_status_history`, `consent_records`, `automation_execution_logs`) | members (audit: owner) | INSERT via SECURITY DEFINER functions only; no UPDATE/DELETE |
| Platform (`plans`, `plan_prices`, `plan_entitlements`, `legal_documents`) | any authenticated | platform_admin only |
| Worker-only (`webhook_events`, `outbound_message_jobs`, `notification_jobs`, `domain_events`, `idempotency_keys`) | owner read (status display) or none | service role only |
| Admin access to tenant data | **none by default**; only through `support_access_grants` checked in a dedicated function and audited | — |

Service-role usage is limited to workers and webhooks; application code paths running "as the user" always use the
user-scoped Supabase client so RLS applies.

## 6. Indexing highlights

- `appointments (workspace_id, start_at)`, gist `(workspace_id, slot)` (from constraint), `(workspace_id, client_id, start_at desc)`.
- `conversations (workspace_id, status, last_message_at desc)`.
- `messages (conversation_id, created_at desc)`.
- `notification_jobs (status, run_at)` partial where status='scheduled'.
- `outbound_message_jobs (status, run_after)` partial where status in ('scheduled','failed').
- `clients` GIN trigram on `full_name`, `preferred_name`; btree on `phone_e164`, `email`.
- `client_memory (workspace_id, client_id) where approval_status='approved'`.

## 7. Retention and deletion

| Data | Retention | Deletion rule |
|---|---|---|
| Workspace (account deleted) | 30-day grace (`pending_deletion`), then hard delete cascade + storage purge | Billing records kept as required by tax law (anonymised) — legal validation |
| Client (deletion request) | Immediate hard delete of client, identities, memory, media; messages body redacted; appointments anonymised (keep aggregate finance) | via `privacy.deleteClient` |
| `webhook_events` | 30 days | cron purge |
| `messages` | Life of client record (configurable later) | |
| `ai_runs` / `ai_actions` | 90 days detail, then aggregates only | cron purge |
| `audit_logs` | 2 years | cron purge |
| `automation_execution_logs` | 180 days | cron purge |
| Expired subscriptions | **No automatic data deletion**; read-only mode after grace period (BUSINESS_RULES §9) | manual |

All retention periods require legal review (see PRIVACY.md).
