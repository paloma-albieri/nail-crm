# Architecture

Status: Proposed (Phase 0) · Related ADRs: 0001–0010

## 1. Executive technical overview

Nail CRM is a **modular monolith** built with Next.js (App Router) on Vercel, backed by a single
Supabase project (Postgres + Auth + Storage + Realtime). Tenancy is **shared database, shared schema,
row-level isolation** keyed by `workspace_id` and enforced by Postgres RLS plus server-side authorisation.

Critical invariants are enforced **in the database**: no overlapping appointments (exclusion constraint),
idempotency (unique keys), tenant isolation (RLS), money as integers (check constraints), valid state
transitions (transition function + history table).

Asynchronous work (inbound webhook processing, outbound messages, reminders, AI runs, billing sync) uses
**durable job tables in Postgres** claimed with `FOR UPDATE SKIP LOCKED`, triggered every minute by cron and
on-demand after enqueue. No external queue service in the MVP (ADR-0004).

External providers (WhatsApp, Instagram, LINE, OpenAI, Stripe, Resend) are isolated behind adapter
interfaces. Business rules never depend on provider SDK types.

## 2. System context

```mermaid
flowchart LR
  Pro[Nail designer<br/>web / mobile browser] -->|HTTPS| App
  Admin[Platform admin] -->|HTTPS| App
  Client[End client] --> WA[WhatsApp]
  Client --> IG[Instagram Direct]
  Client --> LN[LINE]
  WA -->|webhooks| App
  IG -->|webhooks| App
  LN -->|webhooks| App
  App -->|Graph API| WA
  App -->|Graph API| IG
  App -->|Messaging API| LN
  subgraph Vercel
    App[Next.js modular monolith<br/>UI + Route Handlers + Server Actions + Worker endpoints]
  end
  subgraph Supabase
    DB[(Postgres + RLS)]
    Auth[Auth]
    Store[Storage<br/>private buckets]
    RT[Realtime]
    Cron[pg_cron + pg_net]
  end
  App <--> DB
  App <--> Auth
  App <--> Store
  RT --> Pro
  Cron -->|signed POST every minute| App
  App -->|LLM API| OAI[OpenAI]
  App -->|Billing API| Stripe
  Stripe -->|webhooks| App
  App -->|transactional email| Resend
  App -->|errors/traces| Sentry
```

## 3. Inbound message pipeline

```mermaid
sequenceDiagram
  participant P as Provider (WA/IG/LINE)
  participant W as /api/webhooks/{provider}
  participant DB as Postgres
  participant J as Worker (process-inbound)
  participant AI as AI Receptionist
  participant O as Worker (send-outbound)
  P->>W: POST event (signed)
  W->>W: verify signature (raw body)
  W->>DB: INSERT webhook_events ON CONFLICT (provider, external_event_id) DO NOTHING
  W-->>P: 200 OK (fast, < 1s)
  W->>J: trigger (fire-and-forget) / cron fallback
  J->>DB: claim job SKIP LOCKED
  J->>J: normalize → resolve identity → route conversation
  J->>DB: INSERT messages (unique provider_message_id)
  alt control_mode = ai and autonomy != disabled
    J->>AI: run (conversation lock acquired)
    AI->>DB: tool calls via application services
    AI->>DB: INSERT outbound_message_jobs (idempotency_key)
  else human / paused
    J->>DB: mark waiting_for_professional + notify
  end
  O->>DB: claim outbound job
  O->>O: Messaging Policy Engine check
  O->>P: send via adapter
  O->>DB: update status / retry with backoff / dead_letter
```

## 4. Domain boundaries

| Domain (module) | Owns (tables) | Exposes (application services) | Depends on |
|---|---|---|---|
| `auth` | Supabase `auth.users`, `profiles` | `getSession`, `requireUser` | — |
| `workspaces` | `workspaces`, `workspace_members`, `business_settings` | `requireWorkspaceAccess`, `getBusinessSettings` | auth |
| `onboarding` | `onboarding_progress` | `getOnboardingState`, `completeStep` | workspaces + modules it configures |
| `services` | `service_categories`, `services`, `service_addons`, `service_addon_links` | `listBookableServices`, `getServiceDetails` | workspaces |
| `scheduling` | `availability_rules`, `calendar_blocks`, `appointments`, `appointment_items`, `appointment_status_history` | `getAvailableSlots`, `createAppointment`, `rescheduleAppointment`, `cancelAppointment`, `confirmAttendance`, `completeAppointment`, `markNoShow` | services, clients (read), memory (operational rules) |
| `clients` | `clients`, `client_identities`, `client_merge_events`, `client_media` | `findOrCreateClientByIdentity`, `mergeClients`, `suggestDuplicates` | workspaces |
| `memory` | `client_memory` | `buildAuthorizedClientContext`, `getOperationalRules`, `suggestMemory`, `reviewSuggestion` | clients, privacy (consents) |
| `messaging` (gateway) | `channel_connections`, `webhook_events`, `outbound_message_jobs`, `message_templates` | `ingestWebhook`, `enqueueOutbound`, `evaluateMessagingPolicy` | clients, integrations/* |
| `inbox` | `conversations`, `messages` | `listConversations`, `takeOver`, `handBack`, `sendManualMessage` | messaging, clients |
| `ai` | `ai_settings`, `ai_setting_versions`, `ai_permissions`, `ai_runs`, `ai_actions`, `approval_requests`, `knowledge_entries` | `runReceptionistTurn`, `resolveAiPermission`, `playgroundRun` | memory, scheduling, services, inbox, messaging, billing (entitlements/usage) |
| `automations` | `automation_rules`, `notification_jobs`, `automation_execution_logs` | `scheduleForAppointment`, `invalidateForAppointment`, `runDueJobs` | scheduling (events), messaging |
| `notifications` | `professional_notifications` | `notifyProfessional` | email integration, realtime |
| `finance` | `payment_records`, `expenses` | `recordPayment`, `revenueReport` | scheduling (read) |
| `billing` | `plans`, `plan_prices`, `plan_entitlements`, `subscriptions`, `billing_events`, `usage_events` | `getEntitlements`, `assertEntitled`, `recordUsage`, `syncSubscription` | integrations/billing |
| `privacy` | `consent_records`, `privacy_requests`, `legal_documents`, `legal_acceptances` | `hasConsent`, `exportClientData`, `deleteClient` | clients, memory, media |
| `admin` | `audit_logs`, `security_events`, `support_access_grants` | `audit`, `grantSupportAccess` | all (read-only, minimised) |

**Rule:** modules talk to each other only through `application/` exports (public API in `index.ts`).
Importing another module's `infrastructure/` or `domain/` internals is a lint error (eslint boundaries rule).

## 5. Layers inside a module

```
src/modules/scheduling/
├── domain/          # pure TS: entities, value objects, rules, state machine (no I/O, 100% unit-tested)
├── application/     # use cases: orchestrate domain + repositories, authorisation, idempotency, transactions
├── infrastructure/  # repositories (Supabase/SQL), mappers, RPC calls
├── presentation/    # React components, server actions (thin), route-handler adapters
├── schemas.ts       # Zod input/output schemas (shared contract)
└── index.ts         # public API of the module
```

- **Server Actions / Route Handlers**: parse with Zod → resolve actor + workspace → call one use case → map result.
- **Authorisation** is done in the application layer (`requireWorkspaceAccess(actor, workspaceId, permission)`) **and**
  enforced again by RLS (defence in depth).
- **Critical multi-statement writes** (book, reschedule, merge clients) run as **Postgres functions (RPC)** with
  `SECURITY INVOKER` where possible, so that atomicity and constraints are guaranteed inside one transaction.

## 6. Repository layout (refined)

```
nail-crm/
├── src/
│   ├── app/
│   │   ├── [locale]/(public)/…          # /, /features, /pricing, /login, /register, …
│   │   ├── [locale]/app/…               # professional application (protected)
│   │   ├── [locale]/admin/…             # platform admin (protected, platform_admin only)
│   │   └── api/
│   │       ├── webhooks/{whatsapp,instagram,line,stripe}/route.ts
│   │       ├── workers/{inbound,outbound,notifications,ai,maintenance}/route.ts
│   │       └── health/route.ts
│   ├── components/{ui,layouts,shared}/
│   ├── modules/{auth,workspaces,onboarding,clients,memory,services,scheduling,messaging,inbox,ai,
│   │            automations,notifications,finance,billing,privacy,admin}/
│   ├── integrations/{whatsapp,instagram,line,ai,billing,email,sandbox}/
│   ├── lib/{supabase,logger,errors,idempotency,crypto,money,time,result}/
│   ├── hooks/ · types/ · config/ · i18n/
├── supabase/{migrations,functions,tests,seed.sql,config.toml}
├── workers/            # shared worker runtime (claim/ack/backoff) used by /api/workers/*
├── messages/{pt-BR.json,ja-JP.json}
├── tests/{unit,integration,security,e2e,contracts}/
├── docs/ · public/ · .github/workflows/
└── CLAUDE.md · README.md · .env.example · package.json
```

Differences vs. the Master Prompt suggestion: added `privacy` module, `integrations/sandbox`, `tests/contracts`,
`[locale]` segment (next-intl routing), and worker endpoints under `api/workers` (ADR-0004).

## 7. Module dependency graph

```mermaid
flowchart TD
  auth --> workspaces
  workspaces --> onboarding
  workspaces --> services
  workspaces --> clients
  clients --> memory
  services --> scheduling
  memory -->|operational rules| scheduling
  clients --> scheduling
  clients --> messaging
  messaging --> inbox
  privacy --> memory
  privacy --> messaging
  scheduling --> automations
  messaging --> automations
  memory --> ai
  scheduling --> ai
  services --> ai
  inbox --> ai
  billing --> ai
  billing --> messaging
  scheduling --> finance
  ai --> admin
  billing --> admin
```

Arrows mean "is used by". No cycles allowed. Events flowing "backwards" (e.g. scheduling → automations) use a
**domain event outbox** (`domain_events` table written in the same transaction) rather than direct calls.

## 8. Domain events (outbox)

Written transactionally to `domain_events` and consumed by workers:
`appointment.created`, `appointment.confirmed`, `appointment.rescheduled`, `appointment.cancelled`,
`appointment.completed`, `appointment.no_show`, `appointment.expired`, `conversation.taken_over`,
`conversation.handed_back`, `memory.suggested`, `approval.requested`, `approval.resolved`,
`subscription.changed`, `channel.status_changed`.

## 9. Realtime

Supabase Realtime (Postgres changes) on `conversations`, `messages`, `approval_requests`, `appointments` filtered by
`workspace_id`. Realtime respects RLS; clients subscribe only after the session is established.

## 10. Rendering strategy

- Public pages: static/ISR, localised.
- App pages: dynamic Server Components with streaming + Suspense skeletons; mutations via Server Actions.
- TanStack Query only where client-side polling/optimistic UI is needed (inbox, calendar drag).

## 11. Failure handling

| Failure | Behaviour |
|---|---|
| OpenAI unavailable | AI turn fails → conversation flagged `waiting_for_professional`, professional notified; automations unaffected (template-based) |
| Provider send fails | Exponential backoff (1m, 5m, 15m, 1h, 6h) → `dead_letter` → professional notified in inbox |
| Webhook burst | Accept fast, persist, process asynchronously; dedup by external id |
| Cron missed | Jobs are due-time based; next run picks overdue jobs; reminders past `appointment.start_at` are `skipped` |
| Stripe webhook out of order | Re-fetch subscription from Stripe API before applying (source of truth = Stripe object) |
| DB conflict on booking | Return `SLOT_UNAVAILABLE` with alternative slots; AI must not confirm |
