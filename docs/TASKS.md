# Tasks

Statuses: pending · in_progress · blocked · review · completed. A task is completed only with test evidence.

## Phase 0

```yaml
- id: P0-01
  title: Phase 0 documentation, architecture, ERD, risks and Phase 1 plan
  domain: product
  priority: P0
  status: completed
  dependencies: []
  acceptance_criteria: ["Docs listed in Master Prompt §28 exist", "Architecture approved by product owner (D-01)"]
  test_evidence: ["n/a — documentation phase", "Architecture approved by Paloma 2026-12-17 (D-01)"]
```

## Phase 1 — Project foundation

```yaml
- id: P1-01
  title: Repository bootstrap (move Phase 0 docs, tooling files)
  domain: platform
  priority: P0
  status: completed
  dependencies: []
  acceptance_criteria: ['Repo contains docs, CLAUDE.md, .env.example, .gitignore, .nvmrc']
  test_evidence: ["repo initialised; Phase 0 docs committed (4f50fe8)"]
- id: P1-02
  title: Initialize Next.js 16.x (latest patched) with TypeScript strict
  domain: platform
  priority: P0
  status: completed
  dependencies: ['P1-01']
  acceptance_criteria: ['pnpm build passes', 'strict flags enabled']
  test_evidence: ["next@16.5.3, strict TS flags incl. noUncheckedIndexedAccess + exactOptionalPropertyTypes; pnpm build OK"]
- id: P1-03
  title: ESLint, Prettier, module-boundary and no-literal-string rules
  domain: platform
  priority: P0
  status: completed
  dependencies: ['P1-02']
  acceptance_criteria: ['pnpm lint clean', 'cross-module internal import fails lint']
  test_evidence: ["eslint . = 0 problems; module-boundary rule active; prettier --check OK. Literal-string lint rule NOT added (i18n check script instead)"]
- id: P1-04
  title: Tailwind v4 + shadcn/ui + accessible design tokens + fonts
  domain: design-system
  priority: P0
  status: completed
  dependencies: ['P1-02']
  acceptance_criteria: ['tokens match DESIGN_SYSTEM §2', 'axe 0 serious issues on /dev/ui']
  test_evidence: ["tokens from DESIGN_SYSTEM §2 in globals.css; axe 0 serious/critical on 8 pages × 2 viewports"]
- id: P1-05
  title: Base UI components
  domain: design-system
  priority: P0
  status: completed
  dependencies: ['P1-04']
  acceptance_criteria: ['components render in both locales', 'unit tests for variants']
  test_evidence: ["Button, Input, Label, Select, Card, Badge, Skeleton, Alert, Dialog/Sheet, Tabs, EmptyState, ErrorState, ConfirmDialog, FormField; /dev/ui showcase (404 in prod). Toast deferred"]
- id: P1-06
  title: Public, app (sidebar + bottom nav) and admin shells
  domain: design-system
  priority: P0
  status: completed
  dependencies: ['P1-05', 'P1-07']
  acceptance_criteria: ['mobile and desktop Playwright screenshots']
  test_evidence: ["public layout, app shell (sidebar desktop / bottom nav mobile), admin shell; E2E mobile + desktop"]
- id: P1-07
  title: next-intl with [locale] routing, pt-BR/ja-JP, Zod error map, money/date formatters
  domain: i18n
  priority: P0
  status: completed
  dependencies: ['P1-02']
  acceptance_criteria: ['key parity check in CI', 'JPY/BRL/date formatting tests']
  test_evidence: ["next-intl root-params; 94 keys parity; money/time unit tests (JPY/BRL, Tokyo/São Paulo, BR historic DST)"]
- id: P1-08
  title: Validated env config with production guards
  domain: platform
  priority: P0
  status: completed
  dependencies: ['P1-02']
  acceptance_criteria: ['boot fails with invalid env', 'sandbox flags rejected in production']
  test_evidence: ["Zod env with production guards; 4 unit tests"]
- id: P1-09
  title: Supabase local init + extensions + shared trigger functions
  domain: database
  priority: P0
  status: completed
  dependencies: ['P1-01']
  acceptance_criteria: ['supabase db reset OK']
  test_evidence: ["supabase CLI 3.6.0, Postgres 17, extensions + shared trigger fns; db reset OK"]
- id: P1-10
  title: Core identity schema + RLS + pgTAP cross-tenant tests
  domain: database
  priority: P0
  status: completed
  dependencies: ['P1-09']
  acceptance_criteria: ['supabase test db green', "user B cannot read A's rows"]
  test_evidence: ["profiles, workspaces, workspace_members, legal_documents, legal_acceptances, audit_logs + RLS forced; pgTAP 30/30"]
- id: P1-11
  title: Typed Supabase clients with server-only guard
  domain: platform
  priority: P0
  status: completed
  dependencies: ['P1-10']
  acceptance_criteria: ['service client absent from client bundle']
  test_evidence: ["server/browser/service/proxy clients; service client behind server-only + lint rule"]
- id: P1-12
  title: Auth flows: sign-up, verification, login, logout, reset, route protection, terms acceptance
  domain: auth
  priority: P0
  status: completed
  dependencies: ['P1-07', 'P1-11']
  acceptance_criteria: ['E2E green in pt-BR and ja-JP on mobile and desktop']
  test_evidence: ["sign-up (terms acceptance), e-mail verification, login, logout, forgot/reset password; E2E 28/28 (pt-BR + ja-JP, desktop + mobile)"]
- id: P1-13
  title: Test infrastructure (Vitest projects, Playwright, pgTAP, axe, helpers)
  domain: qa
  priority: P0
  status: completed
  dependencies: ['P1-02', 'P1-09']
  acceptance_criteria: ['all suites runnable with one command each']
  test_evidence: ["vitest unit 35/35, integration 4/4, pgTAP 30/30, playwright 28/28 + axe"]
- id: P1-14
  title: GitHub Actions CI pipeline
  domain: devops
  priority: P0
  status: completed
  dependencies: ['P1-13']
  acceptance_criteria: ['required checks green on PR']
  test_evidence: ["CI green on PR #1 (gitleaks false positive and report formatting fixed), merged 2026-12-17"]
- id: P1-15
  title: Logger with redaction, Sentry SDK, /api/health
  domain: observability
  priority: P0
  status: completed
  dependencies: ['P1-02']
  acceptance_criteria: ['redaction unit test passes']
  test_evidence: ["pino logger with redaction (unit-tested), /api/health. Sentry deferred (needs a Sentry account: approval required)"]
- id: P1-16
  title: Update docs and record evidence
  domain: docs
  priority: P0
  status: completed
  dependencies: ['P1-01..P1-15']
  acceptance_criteria: ['PROGRESS/TASKS/CHANGELOG updated with real results']
  test_evidence: ["README, CLAUDE.md commands, PROGRESS, CHANGELOG, ADR-0011 updated"]
```

## External track (start in parallel, owner: product owner)

```yaml
- id: EXT-01
  title: Confirm legal entity that will own the product, contracts and Meta/Stripe accounts
  domain: external
  priority: P0
  status: pending
  dependencies: []
  acceptance_criteria: []
  test_evidence: []
- id: EXT-02
  title: Create Meta Business Portfolio and start Business Verification
  domain: external
  priority: P0
  status: pending
  dependencies: []
  acceptance_criteria: []
  test_evidence: []
- id: EXT-03
  title: Prepare Meta Tech Provider + App Review (WhatsApp, Instagram Advanced Access)
  domain: external
  priority: P0
  status: pending
  dependencies: []
  acceptance_criteria: []
  test_evidence: []
- id: EXT-04
  title: Engage privacy counsel in Brazil and Japan (PRIVACY.md ⚖ list)
  domain: external
  priority: P0
  status: pending
  dependencies: []
  acceptance_criteria: []
  test_evidence: []
- id: EXT-05
  title: Decide Stripe entity/market strategy with accountant (D-04)
  domain: external
  priority: P0
  status: pending
  dependencies: []
  acceptance_criteria: []
  test_evidence: []
- id: EXT-06
  title: Choose product name/domain (D-15)
  domain: external
  priority: P0
  status: pending
  dependencies: []
  acceptance_criteria: []
  test_evidence: []
- id: EXT-07
  title: Create LINE Official Account + Messaging API test channel
  domain: external
  priority: P0
  status: pending
  dependencies: []
  acceptance_criteria: []
  test_evidence: []
- id: EXT-08
  title: Recruit native Japanese reviewer for UI and AI evaluations
  domain: external
  priority: P0
  status: pending
  dependencies: []
  acceptance_criteria: []
  test_evidence: []
```

## Phase 2 — Workspace & onboarding (2026-12-17)

```yaml
- id: P2-01
  title: Workspace write guard (can_write_workspace) and generic update audit trigger
  status: completed
  test_evidence: ["pgTAP 02: read-only while pending_deletion; audit rows list changed columns only"]
- id: P2-02
  title: business_settings (policies, optimistic version) + settings page
  status: completed
  test_evidence: ["pgTAP 02 (checks, version bump, isolation); integration stale-version test; E2E settings/policies"]
- id: P2-03
  title: availability_rules (weekly hours, DB overlap exclusion) + set_availability_rules RPC + editor
  status: completed
  test_evidence: ["pgTAP 02 (23P01 overlap, atomic replace); unit working-hours; E2E overlap error then save"]
- id: P2-04
  title: onboarding_progress framework (12 steps; 1-3, 5-6 functional; others shown as 'coming soon')
  status: completed
  test_evidence: ["unit onboarding-steps; pgTAP 02 (no skipping mandatory steps); E2E resume from dashboard"]
- id: P2-05
  title: create_workspace RPC + active-workspace resolution (cookie validated against membership)
  status: completed
  test_evidence: ["integration create + limit; unit pickActiveWorkspace; E2E forged cookie ignored"]
- id: P2-06
  title: Account deletion request with 30-day grace, cancel, purge function (service role only)
  status: completed
  test_evidence: ["pgTAP 02 (pending_deletion, cancel restores status, purge after due date); E2E request/cancel"]
- id: P2-07
  title: Transactional e-mail via Resend on staging
  status: blocked
  dependencies: ['Approved 2026-12-17; waiting for the product owner to create the Resend account and verify a domain']
- id: P2-09
  title: Sentry SDK (disabled without DSN) with privacy filter; Sentry/Resend setup guide
  status: completed
  test_evidence: ["unit scrub.test.ts; build + E2E 40/40 with Sentry disabled; docs/integrations/sentry-resend-setup.md"]
- id: P2-08
  title: Wire purge_due_account_deletions to the maintenance worker cron
  status: todo
  dependencies: ['Phase 5 workers (ADR-0004)']
```

## Phase 3 — Services & scheduling (2026-12-17)

```yaml
- id: P3-01
  title: Minimal clients table (Phase 4 extends) + clients list/create/edit + quick create in booking
  status: completed
  test_evidence: ["pgTAP 03 (isolation, B cannot edit); unit phone normalisation; E2E client create with JP/BR phone"]
- id: P3-02
  title: Service catalog + add-ons + links, workspace currency trigger and currency lock
  status: completed
  test_evidence: ["pgTAP 03 (currency forced/locked, composite FK across workspaces); integration currency; E2E create service"]
- id: P3-03
  title: calendar_blocks + create_calendar_block (rejects periods with appointments) + blocks page
  status: completed
  test_evidence: ["pgTAP 03 (block created, booking over block rejected, B cannot block A)"]
- id: P3-04
  title: appointments, items (snapshots), status history (append-only), domain_events outbox
  status: completed
  test_evidence: ["pgTAP 03 (items snapshotted, history recorded, no direct writes, outbox invisible)"]
- id: P3-05
  title: book / transition / reschedule RPCs with idempotency, advisory lock, overrides audited, stale holds expired
  status: completed
  test_evidence: ["integration T-SCH-01 (50 parallel -> 1), T-SCH-02 (same key -> same row); pgTAP T-SCH-03/04"]
- id: P3-06
  title: Slot search (pure, DST-safe, injectable clock) + state machine + totals mirroring SQL
  status: completed
  test_evidence: ["unit scheduling.test.ts (Tokyo day borders, Sao Paulo 2018/2019 DST, buffers, lead time)"]
- id: P3-07
  title: UI - services, clients, calendar day/week/list, new appointment, appointment detail actions, dashboard today
  status: completed
  test_evidence: ["E2E scheduling.spec (both locales, desktop + mobile): book, conflict error, cancel frees slot; axe on new pages"]
- id: P3-08
  title: Onboarding step 4 (services) functional; requires one active service
  status: completed
  test_evidence: ["E2E onboarding creates the first service; unit onboarding-steps"]
- id: P3-09
  title: Schedule expire_stale_holds() every minute
  status: todo
  dependencies: ['Phase 5 workers (ADR-0004); bookings already expire overlapping holds inline']
```

## Backlog by phase (epics, prioritised)

| Epic | Phase | Priority | Depends on |
|---|---|---|---|
| E2-1 Workspace creation & active workspace resolution | 2 | P0 | P1 |
| E2-2 Business settings & policies | 2 | P0 | E2-1 |
| E2-3 Onboarding framework (resumable) | 2 | P0 | E2-1 |
| E2-4 Account deletion with grace period | 2 | P0 | E2-1 |
| E3-1 Service catalog + add-ons | 3 | P0 | E2-1 |
| E3-2 Availability rules & calendar blocks | 3 | P0 | E2-2 |
| E3-3 Booking RPC + exclusion constraint + lifecycle | 3 | P0 | E3-1, E3-2 |
| E3-4 Calendar UI (day/week/list) | 3 | P0 | E3-3 |
| E3-5 Domain events outbox | 3 | P0 | E3-3 |
| E4-1 Clients & identities | 4 | P0 | E2-1 |
| E4-2 Duplicate suggestions & merge | 4 | P0 | E4-1 |
| E4-3 Client memory + operational rules | 4 | P0 | E4-1, E3-3 |
| E4-4 Context builder + leakage tests | 4 | P0 | E4-3 |
| E4-5 Media + consents + export/deletion | 4 | P0 | E4-1 |
| E5-1 Job tables + workers + cron | 5 | P0 | E3-5 |
| E5-2 Webhook ingestion + sandbox adapter | 5 | P0 | E5-1 |
| E5-3 LINE adapter | 5 | P0 | E5-2 |
| E5-4 WhatsApp adapter + embedded signup | 5 | P0 | E5-2, EXT-03 |
| E5-5 Instagram adapter | 5 | P0 | E5-2, EXT-03 |
| E5-6 Unified inbox + takeover | 5 | P0 | E5-2 |
| E5-7 Messaging Policy Engine | 5 | P0 | E5-2 |
| E6-1 AI provider abstraction + eval harness | 6 | P0 | — (can start early) |
| E6-2 Orchestrator + tools + permissions | 6 | P0 | E4-4, E5-6 |
| E6-3 Approvals + handoff + output guard | 6 | P0 | E6-2 |
| E6-4 Settings versions + playground | 6 | P0 | E6-2 |
| E7-1 Automation rules + notification jobs | 7 | P0 | E5-7, E3-5 |
| E8-1 Finance records & reports | 8 | P0 | E3-3 |
| E8-2 Plans/entitlements/usage | 8 | P0 | E2-1 |
| E8-3 Stripe adapter + lifecycle | 8 | P0 | E8-2, EXT-05 |
| E9-1 Admin views + support grants | 9 | P0 | E8-2 |
| E10-1 Hardening & beta | 10 | P0 | all |

## Phase 4 — CRM & Customer Memory Engine (2026-12-17)

```yaml
- id: P4-01
  title: Clients extended (birth date, visits, merged_into) + duplicates detection and dismissals
  status: completed
  test_evidence: ["pgTAP 04 (phone/email/name duplicates, dismissal hides pair, B gets none)"]
- id: P4-02
  title: client_identities with manual links; channel_verified reserved to the service role
  status: completed
  test_evidence: ["pgTAP 04; integration (user cannot set channel_verified, unverified link refused by context builder)"]
- id: P4-03
  title: consent_records (append-only), current_consents, record_consent; consent UI
  status: completed
  test_evidence: ["pgTAP 04 (latest decision wins, no update/delete); E2E grant sensitive_data"]
- id: P4-04
  title: client_memory (D-02) + restricted text (D-10) + save/review/archive/reveal RPCs + memory UI
  status: completed
  test_evidence: ["pgTAP 04 (restricted needs consent, reveal audited, AI checks); E2E add memory, restricted reveal"]
- id: P4-05
  title: Operational rules in booking and slot search (T-SCH-05)
  status: completed
  test_evidence: ["pgTAP 04 (+20 min only for listed services, manual approval for AI); unit rule helpers"]
- id: P4-06
  title: buildAuthorizedClientContext + renderContextForPrompt (T-MEM-01/02)
  status: completed
  test_evidence: ["unit property test (500 seeded runs); integration on the real DB (no private/restricted text, consent gate, isolation)"]
- id: P4-07
  title: merge_clients / revert_client_merge (30 days) + duplicates page + merge history with undo
  status: completed
  test_evidence: ["pgTAP 04; integration merge/revert/once; E2E merge and undo in both locales"]
- id: P4-08
  title: export_client_data + erase_client (T-PRIV-01)
  status: completed
  test_evidence: ["pgTAP 04 (export includes restricted, erase deletes memory/consents/identities, anonymises with history, refuses upcoming)"]
- id: P4-09
  title: Client photos (client_media) in a private bucket with signed URLs, EXIF stripping, photo_storage consent
  status: todo
  dependencies: ["Supabase Storage in the local stack and CI", "legal review of photos with faces (PRIVACY ⚖ 9)"]
```

## Phase 5 — Omnichannel (2026-12-17)

```yaml
- id: P5-01
  title: channel_connections with encrypted credentials (ADR-0008), one account per workspace, disconnect RPC
  status: completed
  test_evidence: ["pgTAP 05 (credentials column not readable, uniqueness, B cannot disconnect A); unit crypto tamper tests"]
- id: P5-02
  title: conversations + messages + ingest_inbound_message (identity resolution, dedupe, window)
  status: completed
  test_evidence: ["pgTAP 05 (dedupe, never auto-merge, WA phone duplicate suggestion, LINE no window)"]
- id: P5-03
  title: webhook_events + outbound_message_jobs, SKIP LOCKED claims, backoff and dead-letter
  status: completed
  test_evidence: ["pgTAP 05 (claim once, retry, complete, monotonic receipts); integration dead-letter"]
- id: P5-04
  title: Adapters LINE / WhatsApp / Instagram + signature verification + normalisers (contract fixtures)
  status: completed
  test_evidence: ["unit messaging.test.ts (signatures, multi-entry webhooks, echoes, 429/5xx retryable, LINE retry key)"]
- id: P5-05
  title: Messaging Policy Engine (reply now; proactive purposes ready for Phase 7)
  status: completed
  test_evidence: ["unit policy matrix; DB re-check WINDOW_CLOSED"]
- id: P5-06
  title: Webhook routes + worker endpoint + credentials encryption + LINE connect
  status: completed
  test_evidence: ["integration signed LINE webhook end-to-end with fake push; Meta signature 200/401"]
- id: P5-07
  title: Unified inbox, conversation view, channel settings, sandbox simulator (pt-BR + ja-JP)
  status: completed
  test_evidence: ["E2E inbox.spec (both locales, desktop + mobile, axe)"]
- id: P5-08
  title: Live provider validation (LINE test channel, Meta test app) and contract fixtures from real payloads
  status: blocked
  dependencies: ["Paloma creates LINE Official Account + Messaging API channel", "Meta Business verification + test app"]
- id: P5-09
  title: WhatsApp Embedded Signup + Instagram Login connect flows
  status: blocked
  dependencies: ["Meta Tech Provider + App Review (D-06)"]
- id: P5-10
  title: Schedule /api/workers/run every minute (pg_cron + pg_net or host cron) and purge webhook events
  status: todo
  dependencies: ["staging environment"]
- id: P5-11
  title: Supabase Realtime for the inbox (replace polling), media download for images
  status: todo
```

## Phase 6 — AI receptionist (2026-12-17)

```yaml
- id: P6-01
  title: Versioned AI settings (draft/publish/rollback), permissions jsonb, knowledge entries
  status: completed
  test_evidence: ["pgTAP 06 (published versions immutable, validators, RLS cross-tenant, max 200 FAQs)"]
- id: P6-02
  title: AI runtime tables (runs, actions, approvals, usage_events, ai_turn_jobs) + worker functions
  status: completed
  test_evidence: ["pgTAP 06 (claims, debounce, lock, rate limit, idempotent reply/usage, dead-letter → handoff)"]
- id: P6-03
  title: AiProvider abstraction, sandbox provider, OpenAI Responses adapter (no real call yet)
  status: completed
  test_evidence: ["unit ai.test.ts (sandbox determinism; OpenAI adapter with fake fetch)"]
- id: P6-04
  title: Permissions, tool executor, output guard, pre-check handoff, data-scope gate
  status: completed
  test_evidence: ["unit permission matrix + guard cases; integration booking/approval/takeover/data scope"]
- id: P6-05
  title: Screens (overview, settings, knowledge, playground, approvals, conversation AI panel) pt-BR + ja-JP
  status: completed
  test_evidence: ["E2E assistant.spec (both locales, desktop + mobile, axe)"]
- id: P6-06
  title: Eval suite ≥ 60 golden cases (pt-BR + ja-JP, injection corpus) in CI with sandbox, nightly with real model
  status: todo
- id: P6-07
  title: Tools reschedule_appointment and confirm_attendance
  status: todo
- id: P6-08
  title: Real OpenAI validation (model choice, latency, keigo native review)
  status: blocked
  dependencies: ["Paloma sets OPENAI_API_KEY in the hosting environment", "staging environment"]
- id: P6-09
  title: Real client data through OpenAI
  status: blocked
  dependencies: ["OpenAI DPA + legal review (PRIVACY ⚖)", "Paloma's approval"]
```

## Phase 7 — Automations (2026-12-18)

```yaml
- id: P7-01
  title: automation_rules (seeded, validated timing) + message_templates (overrides, WhatsApp status service-only)
  status: completed
  test_evidence: ["pgTAP 07 (seed, timing checks, version conflict, unknown variables refused, RLS cross-tenant)"]
- id: P7-02
  title: notification_jobs + execution logs; scheduling from appointment events; invalidation on cancel/reschedule
  status: completed
  test_evidence: ["pgTAP 07 (confirm, approve, reschedule, cancel, complete, dedupe, never in the past, rule changes)"]
- id: P7-03
  title: Worker with execution-time revalidation, policy engine channel choice, retries and dead letter
  status: completed
  test_evidence: ["pgTAP 07 (consent, too late, retry/dead letter, opt-out)", "integration automations.test.ts"]
- id: P7-04
  title: Templates pt-BR/ja-JP, rendering in client locale + workspace timezone, WhatsApp template sends
  status: completed
  test_evidence: ["unit automations.test.ts", "integration WhatsApp template"]
- id: P7-05
  title: Settings → Automations, message editor with preview, activity page (pt-BR + ja-JP)
  status: completed
  test_evidence: ["E2E automations.spec (both locales, desktop + mobile, axe)"]
- id: P7-06
  title: Opt-out (LINE unfollow, stop/start keywords)
  status: completed
  test_evidence: ["pgTAP 07 (PARAR → opted out, enqueue refused)"]
- id: P7-07
  title: Sync WhatsApp template status from Meta; template submission helper
  status: blocked
  dependencies: ["approved Meta app (D-06)"]
- id: P7-08
  title: Parse attendance replies (yes/no) into attendance_status
  status: todo
- id: P7-09
  title: Professional notifications (in-app/email) for skipped automations
  status: todo
- id: P7-10
  title: Schedule worker cron and purge_automation_history
  status: todo
  dependencies: ["staging environment"]
```

