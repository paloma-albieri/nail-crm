# Progress

## 2026-12-17 — Phase 1 (Project foundation)

**Status:** implemented and verified locally; awaiting review and first CI run on GitHub. Phase 2 **not started**.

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
