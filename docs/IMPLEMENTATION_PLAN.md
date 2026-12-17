# Implementation Plan

Each phase has entry criteria, exit criteria, dependencies and mandatory tests. A phase starts only after the previous
phase's exit criteria are evidenced in PROGRESS.md and the product owner approves.

## Phase 0 — Product & architecture foundation ✅ (awaiting approval)
- Exit: docs set, ERD, risks, open decisions, Phase 1 plan; architecture approved (D-01).

## Phase 1 — Project foundation (detailed) — implemented 2026-12-17, see PROGRESS.md

**Entry criteria**
- D-01 approved (architecture). D-13 interim tokens approved (or defaults accepted).
- GitHub repository created and attached to the project.
- Supabase **local** stack is enough to start; remote staging project + Vercel project optional (needed for TASK-P1-14).

**Scope (in order)**

| Task | Deliverable | Verification |
|---|---|---|
| P1-01 Repo bootstrap | Move Phase 0 docs into repo; `.gitignore`, `.editorconfig`, `.nvmrc` (Node 22 LTS), pnpm, license decision | repo builds docs only |
| P1-02 Next.js app | `create-next-app` latest patched 16.x, App Router, `src/`, TypeScript strict flags, path aliases | `pnpm build` passes |
| P1-03 Lint/format | ESLint (next + typescript-eslint strict + import boundaries for modules + no hard-coded JSX strings rule), Prettier, lint-staged + husky | `pnpm lint` clean |
| P1-04 Tailwind + shadcn | Tailwind v4, shadcn init, design tokens from DESIGN_SYSTEM §2, fonts (Latin + JP) via next/font | visual token page renders; axe passes |
| P1-05 Base components | Button, Input, Select, Dialog, Drawer, Tabs, Card, Badge, Skeleton, EmptyState, ErrorState, Toast, ConfirmDialog | Storybook-less showcase route `/dev/ui` (dev only) + unit tests for variants |
| P1-06 Layouts | Public layout; app shell (desktop sidebar + mobile bottom nav) with placeholder pages; admin shell | Playwright screenshots mobile/desktop |
| P1-07 i18n | next-intl with `[locale]` routing, pt-BR/ja-JP message files, Zod error map, money/date formatters (`lib/money`, `lib/time`) + missing-key CI script | unit tests for JPY/BRL/date formatting; key-parity check |
| P1-08 Env config | `src/config/env.ts` Zod validation; production guards (sandbox flags) | unit tests |
| P1-09 Supabase local | `supabase init`, config, extensions migration (`btree_gist`, `citext`, `pg_cron`, `pg_net`), `set_updated_at()` trigger fn | `supabase db reset` OK |
| P1-10 Core identity schema | `profiles`, `workspaces`, `workspace_members`, `legal_documents`, `legal_acceptances`, `audit_logs` + `is_workspace_member()` + RLS + pgTAP tests (cross-tenant) | `supabase test db` green |
| P1-11 Supabase clients | `lib/supabase/{server,browser,service}.ts` with `server-only` guard; typed with generated `database.ts` | build-time check that service client is not in client bundle |
| P1-12 Auth flows | Sign-up, email verification, login, logout, forgot/reset password, session refresh in `proxy.ts`, protected `/app` & `/admin` route groups, terms acceptance at sign-up | Playwright E2E with local Supabase Inbucket/Mailpit |
| P1-13 Testing infra | Vitest (unit + integration projects), Playwright (mobile+desktop, both locales), pgTAP, test helpers (create user/workspace), axe | all suites run locally |
| P1-14 CI | GitHub Actions: install, typecheck, lint, i18n check, unit, supabase start + db tests + integration, build, e2e smoke, gitleaks | green pipeline on PR |
| P1-15 Observability base | pino logger with redaction, request id, Sentry SDK (disabled without DSN), `/api/health` | unit test for redaction |
| P1-16 Docs update | README setup, CLAUDE.md commands confirmed, PROGRESS/TASKS/CHANGELOG, ADRs if changed | review |

**Out of scope for Phase 1**: workspace creation UI/onboarding (Phase 2), any business module, real external integrations.

**Exit criteria**
- `pnpm typecheck && pnpm lint && pnpm test && pnpm test:db && pnpm test:integration && pnpm build && pnpm test:e2e` green
  locally and in CI (results recorded).
- A user can sign up, verify email (local mail catcher), log in/out, reset password, in pt-BR and ja-JP, on mobile and
  desktop viewports.
- RLS tests prove user B cannot read user A's profile/workspace rows (seeded directly).
- No secret in repo (gitleaks), service-role key absent from client bundle.
- Lighthouse a11y ≥ 95 on public pages; axe 0 serious violations.

**Dependencies**: GitHub repo (blocking), Docker for local Supabase (available), optional Supabase/Vercel accounts.
**Estimated effort**: ~1.5–2 weeks of focused work for one engineer (estimate, not commitment).

## Phase 2 — Workspace & onboarding — implemented 2026-12-17, see PROGRESS.md
Entry: Phase 1 exit. Scope: workspace creation, membership, active-workspace resolution, `business_settings`,
`onboarding_progress` framework (steps 1–3, 5–6 functional; others placeholder with state), settings pages, account
deletion request (grace), audit logging, Resend/SMTP on staging. Tests: T-TEN-01/02 for new tables, onboarding resume,
deletion flow. Exit: two workspaces fully isolated end-to-end.

## Phase 3 — Services & scheduling — implemented 2026-12-17, see PROGRESS.md
Entry: Phase 2. Scope: catalog + add-ons, availability rules, blocks, `book_appointment` & lifecycle RPCs, calendar UI
(day/week/list), appointment detail, domain events outbox. Tests: T-SCH-01..04, state machine, DST/timezone, RLS.
Exit: concurrency test green in CI; manual booking flow in both locales.

## Phase 4 — CRM & Customer Memory Engine — implemented 2026-12-17 (media deferred, P4-09), see PROGRESS.md
Entry: Phase 3. Scope: clients, identities (manual), duplicates + merge/revert, memory CRUD + visibility + operational
rules (+ scheduling integration), media (private bucket), consent records, client export/deletion. Tests: T-SCH-05,
T-MEM-01/02 (context builder implemented here with sandbox consumer), T-PRIV-01.

## Phase 5 — Omnichannel — implemented sandbox-first 2026-12-17 (live providers blocked on accounts), see PROGRESS.md
Entry: Phase 4 + Meta/LINE test apps available (else sandbox-only with real adapters behind contract tests).
Scope: webhook ingestion, workers/job tables, adapters (LINE → WhatsApp → Instagram), identity resolution,
conversations/messages, unified inbox (realtime), manual messaging, takeover, policy engine, connection management,
sandbox. Tests: T-MSG-*, T-INB-01, contract tests.

## Phase 6 — AI receptionist
Entry: Phase 5 + OpenAI DPA approved for staging synthetic data. Scope: provider abstraction, orchestrator, tools,
permissions, approvals, handoff, output guard, settings + versions, playground, knowledge entries, usage events,
eval suite. Tests: T-AI-*, T-MEM-03, injection corpus.

## Phase 7 — Automations
Scope: rules, templates, notification jobs, invalidation, revalidation, delivery logs. Tests: T-AUT-01, policy matrix.

## Phase 8 — Finance & SaaS billing
Entry: D-04, D-12 decided (test mode allowed before). Scope: payments/expenses/reports; plans/prices/entitlements;
Stripe adapter; webhooks; subscription lifecycle; restricted mode; usage counters & alerts. Tests: T-BIL-*.

## Phase 9 — Platform administration
Scope: admin metadata views, usage, integration health, system health, audit logs, support grants. Tests: admin cannot
read tenant content without grant.

## Phase 10 — Hardening & release
Security review/pen-test, full E2E, a11y, performance, native localisation review, integration certification (real
channels), backup/restore drill, release checklist, private beta.
