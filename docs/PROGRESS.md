# Progress

## 2026-12-18 — Phase 7 (Automations)

**Status:** implemented and verified locally on branch `phase-7-automations`; awaiting review. Phase 8 **not started**.

### What was implemented
- Database (migrations `20261218000100`–`0300`): `automation_rules` (7 keys, seeded on workspace creation;
  transactional on, follow-up/maintenance/attendance off), `message_templates` (workspace overrides per key and
  locale; WhatsApp template name/status writable by the service role only), `notification_jobs` (dedupe key, run
  window `run_at`..`not_after`), append-only `automation_execution_logs`, opt-out on `client_identities`.
- Scheduling from appointment domain events in the same transaction: confirmed → confirmation + reminders (+ attendance);
  rescheduled → old jobs cancelled, "rescheduled" notice + recalculated reminders; cancelled (from confirmed) → notice;
  completed → follow-up + maintenance (service interval); no-show/rejected/expired → cancel. Reminders are never
  scheduled in the past; changing or disabling a rule re-plans pending jobs.
- Worker (`processNotificationJobs`, joins the messaging worker tick after the AI): DB revalidation (rule, status,
  start time, tolerance, consent, AI already told the client), rendering in the client's locale and workspace timezone,
  channel choice by the Messaging Policy Engine with fallback to another conversation, queue on the outbound pipeline
  (`notif:{jobId}`), retries then dead letter. WhatsApp outside the window only with an approved template (sent as a
  template); Instagram outside the window is skipped. Scheduling actions and approvals kick the worker right away.
- Screens: Settings → Automations (rule on/off and timing), message editor per locale with live preview and reset,
  activity page (upcoming sends, outcomes with translated reasons), setup warning banner, "Automação ·" label in the inbox.

### Test results (real, local, 2026-12-18)
| Suite | Command | Result |
|---|---|---|
| Typecheck / lint / format | `pnpm verify` | pass |
| i18n | `pnpm i18n:check` | 893 keys, parity OK |
| Unit | `pnpm test` | 164/164 (+11: timing rules, templates pt/ja, channel choice, WhatsApp template payload) |
| DB (pgTAP) | `pnpm test:db` | 405/405 (+67 automations) |
| Integration (Supabase) | `pnpm test:integration` | 45/45 (+5: confirmation, custom reminder, cancellation, Instagram skip, WhatsApp template) |
| Build | `pnpm build` | pass |
| E2E + axe (desktop + mobile, pt-BR + ja-JP) | `pnpm test:e2e` | 60/60 (+4 automations flow) |

### Not done / blocked
- **No real provider was called.** WhatsApp templates must be created and approved in each professional's WABA; the
  status sync from Meta is not built (needs the approved Meta app). Until then WhatsApp reminders outside the 24 h
  window are skipped with `template_not_approved` and the professional sees a warning.
- Attendance confirmation asks the client but replies are not parsed yet (the professional or the AI handles them).
- Worker cron still not scheduled (no hosted environment); `purge_automation_history` not scheduled either.
- In-app/email notifications to the professional (`professional_notifications`) not built; skipped sends are shown in
  the activity page and the warning banner instead.

## 2026-12-17 — Phase 6 (AI receptionist)

**Status:** implemented and verified locally on branch `phase-6-ai-receptionist`, **sandbox-provider-first**; awaiting
review. Phase 7 **not started**. OpenAI approved by Paloma as a processor **for synthetic/fictional data only**
(dev/test); real client data only after DPA + legal review (`AI_DATA_SCOPE=synthetic` enforces it).

### What was implemented
- Database (migrations `2400`–`2600`): versioned AI settings (draft editable, published versions immutable, rollback by
  pointer; permissions as validated jsonb), knowledge entries (FAQ, max 200), `ai_runs`, `ai_actions` (unique
  idempotency), `approval_requests`, append-only `usage_events`, `ai_turn_jobs` (3 s debounce, SKIP LOCKED claims,
  retry/dead-letter → handoff), conversation lock, professional reply clears drafts and takes over, `ai_book_appointment`
  / `ai_cancel_appointment` / `ai_request_manual_quote` / `ai_suggest_memory` (pending personalisation only),
  `decide_approval_request`, 30 runs/hour per conversation then handoff.
- Integrations: `AiProvider` with a deterministic **sandbox** provider (pt/ja) and an **OpenAI Responses API** adapter
  (function tools, `store: false`); model id is configuration only.
- AI module: server-side permission resolution (mode ceiling × setting × business gate), strict Zod tool arguments,
  tool executor (validate → permission → DB RPC), output guard (prices, times and confirmations must match tool
  evidence; one regeneration, then handoff), deterministic pre-check handoff (health, human request, complaint) before
  any model call, data-scope gate, authorised memory context only (private/restricted never reach the prompt).
- Screens: assistant overview, settings with versions, knowledge (FAQ), playground (simulated writes), approvals,
  AI panel in the conversation (status, draft to send/edit, take over / hand back), "IA ·" author label.

### Test results (real, local, 2026-12-17)
| Suite | Command | Result |
|---|---|---|
| Typecheck / lint / format | | pass |
| i18n | `pnpm i18n:check` | 787 keys, parity OK |
| Unit | `pnpm test` | 153/153 (permissions, guard, handoff, prompt, tool schemas, sandbox provider, form round trip) |
| DB (pgTAP) | `pnpm test:db` | 338/338 (+ AI 66: immutability, RLS cross-tenant, job claims, locks, approvals) |
| Integration (Supabase) | `pnpm test:integration` | 40/40 (+ AI 10: sandbox inbound → AI reply, booking via tool, approval flow, takeover, data-scope gate) |
| Build | `pnpm build` | pass |
| E2E + axe (desktop + mobile, pt-BR + ja-JP) | `pnpm test:e2e` | 56/56 (52 earlier + new assistant flow; assistant spec also 12/12 with `--repeat-each=3`) |

### Not done / blocked
- **No real OpenAI call was made.** Paloma sets `OPENAI_API_KEY` in the hosting environment later (never in git/chat).
  Model choice and quality (incl. Japanese keigo, native review) are validated then.
- Eval suite of ≥ 60 golden cases (AI_ARCHITECTURE §12) not built yet; reschedule and confirm-attendance tools deferred.
- Worker cron still not scheduled (no hosted environment); AI turns run inline after webhooks/actions.
- D-11 (default autonomy) still open: new workspaces start with AI **off**; the first-setup form suggests "draft only".

## 2026-12-17 — Phase 5 (Omnichannel)

**Status:** implemented and verified locally on branch `phase-5-omnichannel`, **sandbox-first**; awaiting review.
Phase 6 **not started**. D-06 decided by Paloma: each professional connects her own accounts.

### What was implemented
- Database (migrations `2000`–`2300`): `channel_connections` (credentials as app-encrypted ciphertext with no user
  grant; one provider account → one workspace; one live connection per channel), `conversations`, `messages`
  (dedupe by provider id, idempotency key), `webhook_events` and `outbound_message_jobs` (service role only, SKIP
  LOCKED claims, backoff 1m/5m/15m/1h/6h, dead-letter), `ingest_inbound_message` (identity resolution, never
  auto-merges; a WhatsApp number equal to a client's phone becomes a duplicate suggestion), `send_manual_message`
  (re-checks connection and 24 h window), delivery status (monotonic), conversations follow identities on merge/undo,
  client export includes messages, erasure removes conversations.
- Adapters (`src/integrations/messaging`): LINE (push with `X-Line-Retry-Key`), WhatsApp Cloud API, Instagram API with
  Instagram Login; signature verification (Meta `X-Hub-Signature-256`, LINE `x-line-signature`); normalisers.
- Messaging module: Messaging Policy Engine (pure), webhook routes (`/api/webhooks/line/{connectionId}`,
  `/api/webhooks/whatsapp`, `/api/webhooks/instagram`), worker endpoint `/api/workers/run` (Bearer secret), credentials
  encryption (AES-256-GCM, key id), LINE connection (token validated against the bot info endpoint).
- Screens: unified inbox (filters, unread, auto refresh), conversation with composer that follows the policy, channel
  settings (LINE form, sandbox, WhatsApp/Instagram shown as "awaiting Meta approval"), client conversations, sandbox
  client simulator.

### Test results (real, local, 2026-12-17)
| Suite | Command | Result |
|---|---|---|
| Typecheck / lint / format | | pass |
| i18n | `pnpm i18n:check` | 610 keys, parity OK |
| Unit | `pnpm test` | 127/127 (policy matrix, signatures, normaliser fixtures, adapters with fake HTTP, crypto) |
| DB (pgTAP) | `pnpm test:db` | 271/271 (+ messaging 54) |
| Integration (Supabase) | `pnpm test:integration` | 30/30 (signed LINE webhook → conversation → reply → push; dead-letter; Meta signature) |
| Build | `pnpm build` | pass |
| E2E + axe (desktop + mobile, pt-BR + ja-JP) | `pnpm test:e2e` | 52/52 (incl. inbox flow) |

### Not done / blocked on external setup
- **No real provider was called.** Live LINE/WhatsApp/Instagram tests need accounts Paloma creates (LINE Official
  Account + Messaging API channel; Meta Business verification, Tech Provider, App Review). Payload shapes for Instagram
  must be confirmed with a real test app.
- WhatsApp Embedded Signup and Instagram Login (OAuth) flows are not built: they need Nail CRM's approved Meta app.
- Worker cron (pg_cron + pg_net or host cron calling `/api/workers/run`) is not scheduled: no hosted environment yet.
  Sends are delivered right after the request (`after()`), the cron is the safety net.
- Realtime: the local stack excludes Supabase Realtime; the inbox refreshes every 10 s while visible.
- Images are stored as "image" placeholders (no media download yet); templates and opt-out keywords come with
  automations (Phase 7).

## 2026-12-17 — Phase 4 (CRM & Customer Memory Engine)

**Status:** implemented and verified locally on branch `phase-4-crm-memory`; merged (PR #9).

### What was implemented
- Database (migrations `1400`–`1900`): clients extended (birth date, first/next visit, `merged_into_client_id`,
  trigram name index); `client_identities` (manual links are `professional_verified`; `channel_verified` reserved to
  the service role); append-only `consent_records` + `current_consents` view + `has_consent()` + `record_consent()`;
  single `client_memory` table (D-02) with categories, visibility, source, approval status, versioning and validated
  operational rules; restricted text kept in `client_memory_restricted` (no grants) and only readable through the
  owner-only, audited `reveal_restricted_memory()` (D-10); duplicates (`find_client_duplicates`, dismissals);
  `merge_clients` / `revert_client_merge` (30 days, once); `export_client_data`; `erase_client` (refuses clients with
  upcoming appointments; anonymises when history must be kept).
- Scheduling integration (T-SCH-05): approved operational rules add minutes and can force manual approval for
  non-professional bookings, inside `_book_appointment`; the slot search uses the same total.
- Memory module: server-side `buildAuthorizedClientContext()` (explicit visibility allowlist in the query, verified
  identity only, consent gate, ranking, 15 items / 800 tokens, typed DTO with memory ids) and
  `renderContextForPrompt()`; memory CRUD, AI-suggestion review, archive, reveal.
- Screens: client page with memory (add/edit, rule builder, pending suggestions, reveal restricted), channels,
  consents, history, merge history with undo, export (JSON download) and erasure; possible duplicates page.

### Test results (real, local, 2026-12-17)
| Suite | Command | Result |
|---|---|---|
| Typecheck | `pnpm typecheck` | pass |
| Lint / format | `pnpm lint`, `pnpm format:check` | pass |
| i18n | `pnpm i18n:check` | 527 keys, parity OK |
| Unit | `pnpm test` | 109/109 (incl. T-MEM-01 property test, 500 seeded runs) |
| DB (pgTAP) | `pnpm test:db` | 217/217 (identity 30 + workspace 59 + scheduling 64 + CRM/memory 64) |
| Integration (Supabase) | `pnpm test:integration` | 25/25 (context builder on the real DB, isolation, merge/revert) |
| Build | `pnpm build` | pass |
| E2E + axe (desktop + mobile, pt-BR + ja-JP) | `pnpm test:e2e` | 48/48 |

### Known limitations / deferred
- **Client photos (`client_media`) deferred**: needs Supabase Storage (not running in the local stack yet), a private
  bucket with signed URLs, EXIF stripping and the `photo_storage` consent. Tracked as P4-09.
- AI-suggested memories can be reviewed in the UI, but nothing creates them until the AI receptionist (Phase 6).
- Identities are linked by hand until channel webhooks exist (Phase 5); `channel_connection_id` FK arrives then.
- Exports are a JSON download of one client; media zip comes with P4-09.
- Health/allergy handling is a legal-review item (PRIVACY.md ⚖ 3); nothing here claims LGPD/APPI compliance.

## 2026-12-17 — Phase 3 (Services & scheduling)

**Status:** implemented and verified locally on branch `phase-3-services-scheduling`; merged (PR #8).

### What was implemented
- Database (migrations `0900`–`1300`): minimal `clients`; `services`, `service_addons`, `service_addon_links`
  (localised names, currency forced from the workspace, currency locked once a catalog exists); `calendar_blocks`;
  `appointments` with an exclusion constraint on `[start_at, blocked_until)` where the status holds time;
  `appointment_items` (snapshots), `appointment_status_history` (append-only), `domain_events` outbox.
- RPCs: `book_appointment` (idempotency key, per-workspace advisory lock, client/service/add-on checks, working hours in
  the workspace timezone, lead time, blocks, inline expiry of stale holds, audited overrides),
  `transition_appointment` (state machine + optimistic version), `reschedule_appointment` (atomic cancel + rebook),
  `create_calendar_block` (refuses periods with appointments), `expire_stale_holds` (service role).
- Scheduling engine in TypeScript: pure slot search (granularity, buffers, busy time, lead time, DST gaps, Tokyo/Sao
  Paulo day borders, injectable clock), state machine and totals that mirror SQL; DB errors mapped to stable codes.
- Screens: services + add-ons, clients (search, create, edit, history), calendar day/week/list, new appointment with
  suggested times or a typed time, appointment detail with actions, calendar blocks, today on the dashboard.
- Onboarding step 4 (services) now works; it needs one active service to complete.
- Fixed while testing: deleting a workspace with appointments failed on catalog FKs (would have broken the account
  deletion purge); FKs are now deferred and a pgTAP test covers it.

### Test results (real, local, 2026-12-17)
| Suite | Command | Result |
|---|---|---|
| Typecheck | `pnpm typecheck` | pass |
| Lint / format | `pnpm lint`, `pnpm format:check` | pass |
| i18n | `pnpm i18n:check` | 404 keys, parity OK |
| Unit | `pnpm test` | 96/96 |
| DB (pgTAP) | `pnpm test:db` | 153/153 (identity 30 + workspace 59 + scheduling 64) |
| Integration (Supabase) | `pnpm test:integration` | 17/17 (incl. 50 concurrent bookings → exactly 1) |
| Build | `pnpm build` | pass |
| E2E + axe (desktop + mobile, pt-BR + ja-JP) | `pnpm test:e2e` | 44/44 |

### Known limitations / deferred
- No messages are sent to clients on booking/cancel (Phase 5 messaging + automations consume `domain_events`).
- `expire_stale_holds()` and `purge_due_account_deletions()` are not scheduled yet (Phase 5 worker); bookings already
  expire overlapping holds inline.
- Calendar is an agenda list (no drag-and-drop time grid). Recurring blocks and validity ranges for working hours are
  not in the UI yet.
- Client records are minimal; identities, duplicates, memory and consent arrive in Phase 4.
- Cancel/reject do not ask for a reason in the UI yet (the RPC accepts one).

### Next recommended step
Review Phase 3 and merge; then Phase 4 (CRM & Customer Memory Engine).

---

## 2026-12-17 — Phase 2 (Workspace & onboarding)

**Status:** completed; CI green and merged to `main` (PR #7).

### What was implemented
- Database (migrations `0300`–`0800`): `can_write_workspace()` guard (owner + workspace not suspended/pending deletion),
  generic update audit (changed column names only), `business_settings` with optimistic `version`,
  `availability_rules` with a DB exclusion constraint against overlapping hours, `onboarding_progress` +
  `complete_onboarding_step()`, `create_workspace()` (one workspace per professional in the MVP), `privacy_requests` +
  `request_account_deletion()` / `cancel_account_deletion()` / `purge_due_account_deletions()` (service role only).
- Active workspace: cookie `nc_active_workspace` is only a preference, validated against the user's memberships on every
  request; otherwise the oldest membership.
- Onboarding (resumable, 12 steps): 1 personal info, 2 business (creates the workspace), 3 country/language/currency/
  timezone, 5 working hours, 6 appointment rules are functional; 5–6 can be done later. Steps 4 and 7–12 show
  "coming soon" and are never presented as configured. Dashboard shows the state of every step.
- Settings: business (profile, address, region), availability, policies, account (name, UI language, deletion).
- Account deletion: e-mail confirmation, 30-day grace with read-only workspace and banner, cancel restores the previous
  status. Hard delete function exists; scheduling it waits for the Phase 5 maintenance worker.

### Test results (real, local, 2026-12-17)
| Suite | Command | Result |
|---|---|---|
| Typecheck | `pnpm typecheck` | pass |
| Lint / format | `pnpm lint`, `pnpm format:check` | pass |
| i18n | `pnpm i18n:check` | 224 keys, parity OK |
| Unit | `pnpm test` | 68/68 |
| DB (pgTAP) | `pnpm test:db` | 89/89 (identity 30 + workspace/onboarding/deletion 59) |
| Integration (Supabase) | `pnpm test:integration` | 11/11 |
| Build | `pnpm build` | pass |
| E2E + axe (desktop + mobile, pt-BR + ja-JP) | `pnpm test:e2e` | 40/40 |

### Known limitations / deferred
- Resend and Sentry approved 2026-12-17. Sentry SDK is wired (off until a DSN exists, privacy filter unit-tested);
  both accounts are created by the product owner (guide: docs/integrations/sentry-resend-setup.md). Local e-mail uses Mailpit.
- `purge_due_account_deletions()` is not scheduled yet (Phase 5 worker/cron).
- Workspace switcher UI not built (MVP allows one workspace per professional; resolution logic supports several).
- Still deferred from Phase 1: nonce CSP, toasts, literal-string lint rule, Lighthouse.
- Japanese copy written by the team; native review pending (Phase 10).
- `<input type="time">` displays in the browser's own 12/24h format.

### Next recommended step
Review Phase 2 and merge; then Phase 3 (services & scheduling).

---

## 2026-12-17 — Phase 1 (Project foundation)

**Status:** completed; CI green on GitHub and merged to `main` (PR #1).

### What was implemented
- Next.js 16.5.3 (App Router, Cache Components, proxy), React 19.3, TypeScript 5.9 strict
  (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- i18n with next-intl (pt-BR, ja-JP) via `[locale]` + `next/root-params`; 94 keys with parity check; money and timezone
  formatters (`src/lib/money.ts`, `src/lib/time.ts`).
- Design tokens (contrast-validated) and base components; public layout, app shell (desktop sidebar + mobile bottom nav),
  admin shell; `/dev/ui` showcase (404 in production).
- Supabase local stack, migrations `20261217000100` (extensions, shared triggers) and `20261217000200` (profiles,
  workspaces, workspace_members, legal_documents, legal_acceptances, audit_logs, RLS forced, helper functions,
  new-user trigger recording terms acceptance). Seed with legal document versions.
- Auth: sign-up with terms acceptance, e-mail verification (token-hash link → `/auth/confirm`), login, logout,
  forgot/reset password, protected `/app` and `/admin` (proxy redirect + server-side `requireUser()`), open-redirect
  protection, no account enumeration.
- Logger with redaction, `/api/health`, security headers, env validation with production guards.
- ESLint (module boundaries, service-client guard), Prettier, GitHub Actions CI, Dependabot.

### Test results (real, local, 2026-12-17)
| Suite | Command | Result |
|---|---|---|
| Typecheck | `pnpm typecheck` | pass |
| Lint | `pnpm lint` | 0 problems |
| Format | `pnpm format:check` | pass |
| i18n | `pnpm i18n:check` | 94 keys, parity OK |
| Unit | `pnpm test` | 35/35 |
| DB (pgTAP, RLS) | `pnpm test:db` | 30/30 |
| Integration (Supabase) | `pnpm test:integration` | 4/4 |
| Build | `pnpm build` | pass |
| E2E + axe (desktop + mobile, pt-BR + ja-JP) | `pnpm test:e2e` | 28/28 |
| Service key absent from client bundle | grep `.next/static` | 0 matches |

### Known limitations / deferred (documented in ADR-0011)
- Sentry, nonce-based CSP and toast component deferred to Phase 2.
- No ESLint rule for hard-coded JSX strings yet (parity script only).
- Lighthouse not run (no Lighthouse CI yet); a11y measured with axe only.
- Legal pages are placeholders pending legal review.
- CI has not run on GitHub yet (workflow added in this phase).
- Sandbox quirks: Supabase images pulled from Docker Hub (`SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io`);
  E2E used system Chrome (`PW_CHANNEL=chrome`). CI uses the defaults.

### Next recommended step
Review Phase 1, merge, confirm CI green on GitHub, then Phase 2 (workspace creation + onboarding).

---

## 2026-12-17 — Phase 0 (Product & architecture foundation)

**Status:** completed. Architecture approved by Paloma on 2026-12-17 (D-01). Phase 1 **not started** — ready to start (repository attached); awaiting go-ahead. Database region (D-03) decided: Tokyo for now.

### Environment inspected
- Working location: `/mnt/project-files/nail-crm/` (shared project folder). Was empty; no existing files overwritten.
- Git repository: `paloma-albieri/nail-crm` (private) created by Paloma on 2026-12-17; Phase 0 pushed as the initial commit.
- Tools available in the dev container: Node 22, npm 10, pnpm, git 2.43, Python 3.13, Docker, psql. Supabase CLI not
  installed (will be added as a dev dependency/via npx in Phase 1).

### What was produced
CLAUDE.md, README.md, .env.example, and docs: PRD, MVP_SCOPE, ARCHITECTURE, TECHNICAL_SPECIFICATION, DATABASE_SCHEMA,
ERD, BUSINESS_RULES, API_CONTRACTS, AI_ARCHITECTURE, CUSTOMER_MEMORY_ENGINE, SCHEDULING_ENGINE, MESSAGING_INTEGRATIONS,
AUTOMATION_ENGINE, SECURITY, PRIVACY, DESIGN_SYSTEM, TESTING_STRATEGY, DEPLOYMENT, ENVIRONMENT_VARIABLES, ROADMAP,
IMPLEMENTATION_PLAN, TASKS, PROGRESS, CHANGELOG, RISK_REGISTER, OPEN_DECISIONS, PHASE0_REVIEW, integrations/*, adr/0001–0010.

### Validation performed
- Official documentation checked (2026-12-17): Next.js 16.5 release notes; WhatsApp pricing (per-message, 24 h window);
  Instagram API with Instagram Login messaging (24 h window, Human Agent 7 d, permissions, Advanced Access);
  LINE Messaging API pricing (reply free, push counted, JP plans); Supabase Queues/Cron; Stripe Pix subscriptions;
  WhatsApp AI-provider policy (vendor summary — re-check Meta's text).
- Design token contrast computed (WCAG): 4 proposed tokens fail AA for text → accessible replacements proposed.

### Tests
None executed — documentation-only phase (no code).

### Known issues / external dependencies
See RISK_REGISTER (R-01 Meta approvals critical path) and OPEN_DECISIONS (D-01…D-16).

### Next recommended step
Start Phase 1 when approved; remote staging project will be created in Tokyo → start Phase 1 per IMPLEMENTATION_PLAN.
Start external track EXT-01…EXT-03 immediately.
