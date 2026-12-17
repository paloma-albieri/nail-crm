# Entity Relationship Diagram

Status: Proposed (Phase 0). Column-level detail, constraints, indexes and RLS are in
[`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md). The diagram is split by bounded context for readability.
Every table except `profiles`, `plans*`, `legal_documents` and platform tables carries `workspace_id`.

## 1. Entity validation (Master Prompt list → decision)

| Proposed entity | Decision | Reason |
|---|---|---|
| profiles, workspaces, workspace_members, business_settings, onboarding_progress | **Keep** | Core identity/tenancy |
| clients, client_identities, client_media | **Keep** | |
| client_preferences, client_notes, client_memory, client_memory_suggestions | **Merge → `client_memory`** | Single source of truth; a preference *is* a memory (`category`), a note *is* a memory (`administrative_note`/`private`), a suggestion *is* a memory with `source=ai_suggestion, approval_status=pending` (ADR-0005) |
| client_consents + consent_records | **Merge → `consent_records`** | One consent ledger with `subject_type` (`user` or `client`) |
| — | **Add `client_merge_events`** | Auditable, reversible merges |
| service_categories, services, service_addons, service_addon_links | **Keep** | |
| availability_rules, calendar_blocks, appointments, appointment_status_history | **Keep** | |
| appointment_services + appointment_addons | **Merge → `appointment_items`** | Same shape (snapshot of name, price, duration); `item_type` distinguishes |
| appointment_attendance | **Fold into `appointments`** (`attendance_status`, `attendance_confirmed_at`, `attendance_channel`) | 1:1 relation; still a separate status field as required |
| channels | **Replace with enum `channel_type`** | Static list of 3 providers; no per-row data |
| channel_connections, conversations, messages, message_templates, webhook_events, outbound_message_jobs | **Keep** | |
| ai_settings, ai_setting_versions, ai_permissions, ai_runs, ai_actions, approval_requests | **Keep** | `ai_permissions` stored per settings version |
| knowledge_base | **Rename → `knowledge_entries`** | Structured FAQ entries (no RAG in MVP) |
| automation_rules, notification_jobs, automation_execution_logs | **Keep** | |
| payment_records, expenses | **Keep** | |
| plans, plan_prices, plan_entitlements, subscriptions, usage_events, billing_events | **Keep** | |
| audit_logs, security_events, privacy_requests | **Keep** | |
| — | **Add `domain_events`** | Transactional outbox |
| — | **Add `idempotency_keys`** | Generic idempotency for commands from API/AI/webhooks |
| — | **Add `legal_documents`, `legal_acceptances`** | Versioned terms/privacy acceptance |
| — | **Add `support_access_grants`** | Time-boxed, justified, audited support access |
| — | **Add `professional_notifications`** | In-app notifications for the professional |
| — | **Add `usage_counters`** | Aggregated monthly counters for fast entitlement checks |

Result: 53 proposed → **47 tables**, fewer duplicated sources of truth.

## 2. Identity, workspace and billing

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1"
  PROFILES ||--o{ WORKSPACE_MEMBERS : "member of"
  WORKSPACES ||--|{ WORKSPACE_MEMBERS : has
  WORKSPACES ||--|| BUSINESS_SETTINGS : "1:1"
  WORKSPACES ||--|| ONBOARDING_PROGRESS : "1:1"
  WORKSPACES ||--o| SUBSCRIPTIONS : "current"
  PLANS ||--|{ PLAN_PRICES : "per currency/interval"
  PLANS ||--|{ PLAN_ENTITLEMENTS : grants
  PLAN_PRICES ||--o{ SUBSCRIPTIONS : "billed as"
  WORKSPACES ||--o{ BILLING_EVENTS : receives
  WORKSPACES ||--o{ USAGE_EVENTS : emits
  WORKSPACES ||--o{ USAGE_COUNTERS : aggregates
  LEGAL_DOCUMENTS ||--o{ LEGAL_ACCEPTANCES : accepted
  PROFILES ||--o{ LEGAL_ACCEPTANCES : accepts

  WORKSPACES {
    uuid id PK
    text name
    text slug UK
    char country_code "JP|BR"
    text locale "pt-BR|ja-JP"
    char currency "JPY|BRL"
    text timezone "IANA"
    workspace_status status
    timestamptz deleted_at
  }
  WORKSPACE_MEMBERS {
    uuid workspace_id PK,FK
    uuid user_id PK,FK
    member_role role "workspace_owner"
  }
  SUBSCRIPTIONS {
    uuid id PK
    uuid workspace_id FK,UK
    uuid plan_price_id FK
    subscription_status status
    text provider_subscription_id UK
    timestamptz current_period_end
    timestamptz trial_end
  }
```

## 3. Clients and memory

```mermaid
erDiagram
  WORKSPACES ||--o{ CLIENTS : owns
  CLIENTS ||--o{ CLIENT_IDENTITIES : "reachable via"
  CHANNEL_CONNECTIONS ||--o{ CLIENT_IDENTITIES : "scoped to"
  CLIENTS ||--o{ CLIENT_MEMORY : remembers
  CLIENTS ||--o{ CLIENT_MEDIA : has
  CLIENTS ||--o{ CONSENT_RECORDS : gives
  CLIENTS ||--o{ CLIENT_MERGE_EVENTS : "merged into"
  CLIENT_MEMORY }o--o| MESSAGES : "evidence (suggestion)"
  CLIENT_MEDIA }o--o| APPOINTMENTS : "work photo of"

  CLIENTS {
    uuid id PK
    uuid workspace_id FK
    text full_name
    text preferred_name
    text preferred_locale
    text phone_e164
    citext email
    date birth_date
    date first_visit_on
    date next_recommended_visit_on
    uuid merged_into_client_id FK
    timestamptz deleted_at
  }
  CLIENT_IDENTITIES {
    uuid id PK
    uuid workspace_id FK
    uuid client_id FK
    uuid channel_connection_id FK
    channel_type channel
    text external_user_id
    identity_verification verification_status
  }
  CLIENT_MEMORY {
    uuid id PK
    uuid workspace_id FK
    uuid client_id FK
    memory_category category
    memory_visibility visibility
    memory_source source
    memory_approval_status approval_status
    text title
    text content
    jsonb structured_value
    numeric confidence
    timestamptz expires_at
  }
```

## 4. Services and scheduling

```mermaid
erDiagram
  WORKSPACES ||--o{ SERVICE_CATEGORIES : has
  SERVICE_CATEGORIES ||--o{ SERVICES : groups
  WORKSPACES ||--o{ SERVICE_ADDONS : has
  SERVICES ||--o{ SERVICE_ADDON_LINKS : allows
  SERVICE_ADDONS ||--o{ SERVICE_ADDON_LINKS : "allowed for"
  WORKSPACES ||--o{ AVAILABILITY_RULES : defines
  WORKSPACES ||--o{ CALENDAR_BLOCKS : blocks
  CLIENTS ||--o{ APPOINTMENTS : books
  APPOINTMENTS ||--|{ APPOINTMENT_ITEMS : contains
  SERVICES ||--o{ APPOINTMENT_ITEMS : "snapshot of"
  SERVICE_ADDONS ||--o{ APPOINTMENT_ITEMS : "snapshot of"
  APPOINTMENTS ||--|{ APPOINTMENT_STATUS_HISTORY : logs
  APPOINTMENTS ||--o| APPOINTMENTS : "rescheduled_from"
  CONVERSATIONS ||--o{ APPOINTMENTS : "originated"
  APPOINTMENTS ||--o{ PAYMENT_RECORDS : "paid by"

  APPOINTMENTS {
    uuid id PK
    uuid workspace_id FK
    uuid client_id FK
    tstzrange slot "start..end incl. buffers"
    timestamptz start_at
    timestamptz end_at
    appointment_status status
    attendance_status attendance_status
    boolean blocks_time "generated"
    timestamptz hold_expires_at
    bigint total_price_minor
    char currency
    text idempotency_key UK
    integer version
  }
  APPOINTMENT_ITEMS {
    uuid id PK
    uuid appointment_id FK
    item_type item_type "service|addon"
    uuid service_id FK
    uuid addon_id FK
    text name_snapshot
    bigint price_minor
    int duration_minutes
  }
```

## 5. Messaging, inbox and AI

```mermaid
erDiagram
  WORKSPACES ||--o{ CHANNEL_CONNECTIONS : connects
  CHANNEL_CONNECTIONS ||--o{ WEBHOOK_EVENTS : receives
  CHANNEL_CONNECTIONS ||--o{ CONVERSATIONS : hosts
  CLIENTS ||--o{ CONVERSATIONS : "talks in"
  CONVERSATIONS ||--o{ MESSAGES : contains
  MESSAGES ||--o| OUTBOUND_MESSAGE_JOBS : "sent by"
  WORKSPACES ||--o{ MESSAGE_TEMPLATES : owns
  WORKSPACES ||--|| AI_SETTINGS : "active pointer"
  AI_SETTINGS ||--|{ AI_SETTING_VERSIONS : versions
  AI_SETTING_VERSIONS ||--|{ AI_PERMISSIONS : "per action"
  CONVERSATIONS ||--o{ AI_RUNS : triggers
  AI_RUNS ||--o{ AI_ACTIONS : "tool calls"
  AI_ACTIONS ||--o| APPROVAL_REQUESTS : "may require"
  WORKSPACES ||--o{ KNOWLEDGE_ENTRIES : "FAQ"

  CONVERSATIONS {
    uuid id PK
    uuid workspace_id FK
    uuid client_id FK
    uuid channel_connection_id FK
    conversation_status status
    control_mode control_mode "ai|human|paused"
    timestamptz service_window_expires_at
    uuid ai_lock_run_id
    timestamptz ai_lock_expires_at
    integer version
  }
  MESSAGES {
    uuid id PK
    uuid conversation_id FK
    message_direction direction
    message_author author_type "client|professional|ai|system"
    text provider_message_id UK
    delivery_status delivery_status
  }
```

## 6. Automations, finance, privacy, platform

```mermaid
erDiagram
  WORKSPACES ||--o{ AUTOMATION_RULES : configures
  AUTOMATION_RULES ||--o{ NOTIFICATION_JOBS : schedules
  APPOINTMENTS ||--o{ NOTIFICATION_JOBS : "about"
  NOTIFICATION_JOBS ||--o{ AUTOMATION_EXECUTION_LOGS : logs
  NOTIFICATION_JOBS ||--o| OUTBOUND_MESSAGE_JOBS : "produces"
  WORKSPACES ||--o{ PAYMENT_RECORDS : records
  WORKSPACES ||--o{ EXPENSES : records
  WORKSPACES ||--o{ PRIVACY_REQUESTS : handles
  WORKSPACES ||--o{ AUDIT_LOGS : "audited"
  WORKSPACES ||--o{ SECURITY_EVENTS : "monitored"
  WORKSPACES ||--o{ SUPPORT_ACCESS_GRANTS : "grants"
  WORKSPACES ||--o{ DOMAIN_EVENTS : outbox
  WORKSPACES ||--o{ IDEMPOTENCY_KEYS : dedups
  WORKSPACES ||--o{ PROFESSIONAL_NOTIFICATIONS : notifies
```

## 7. Cardinality notes

- `workspaces 1—1 business_settings`, `1—1 onboarding_progress`, `1—1 ai_settings`, `1—0..1 active subscription`.
- `clients 1—N client_identities`; unique `(channel_connection_id, external_user_id)` → one external identity maps to
  exactly one client per connection.
- `appointments 1—N appointment_items` (≥ 1 service item enforced by RPC, not by constraint).
- `appointments 0..1—1 appointments` via `rescheduled_from_id` (reschedule creates a new row; old row → `cancelled`
  with reason `rescheduled` in the same transaction).
- `conversations` unique per `(channel_connection_id, client_identity_id)` while not `archived`.
- `ai_settings` points to the active `ai_setting_versions` row; versions are immutable.
