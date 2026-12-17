# Progress

## 2026-12-17 — Phase 3 (Services & scheduling)

**Status:** implemented and verified locally on branch `phase-3-services-scheduling`; awaiting review. Phase 4 **not started**.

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
