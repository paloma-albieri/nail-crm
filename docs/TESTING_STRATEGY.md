# Testing Strategy

Status: Proposed (Phase 0). Rule: no feature is "done" without the tests listed for it; results recorded in PROGRESS.md.

## 1. Pyramid

| Layer | Tool | Scope | Runs |
|---|---|---|---|
| Unit | Vitest | Domain logic (availability, pricing, state machines, permission resolution, policy engine, context builder filters, formatters) | every PR |
| DB | pgTAP via `supabase test db` | RLS per table, constraints, RPCs, exclusion constraint, append-only enforcement | every PR |
| Integration | Vitest + local Supabase (Docker) | Use cases end-to-end through repositories; workers; webhook ingestion | every PR |
| Concurrency | Vitest + `pg` pool | Parallel bookings, reschedule races, job claiming SKIP LOCKED, takeover vs AI send | every PR (fast variant), nightly (N=200) |
| Contract | Vitest + fixtures | Provider payload normalisation & signature verification (WA/IG/LINE/Stripe) | every PR |
| Security | Vitest + Playwright | Cross-tenant IDOR via every action/route; prompt-injection corpus; private-memory leakage; header checks | every PR + nightly |
| AI evals | Custom runner | Golden conversations (sandbox provider in CI; real model nightly/manual) | PR (sandbox), nightly (real) |
| E2E | Playwright (mobile + desktop viewports, pt-BR & ja-JP) | Critical journeys | PR (smoke), nightly (full) |
| Accessibility | @axe-core/playwright | Key pages | PR |
| Performance | Lighthouse CI / Vercel Speed Insights | LCP p75 | preview deploys + prod RUM |
| Restore drill | Manual runbook | Backup restore | quarterly |

## 2. Mandatory test catalogue (maps to acceptance criteria)

| ID | Test | Proves |
|---|---|---|
| T-TEN-01 | For every tenant table: user B cannot select/insert/update/delete A's rows (pgTAP generated) | multi-tenancy |
| T-TEN-02 | Every Server Action invoked with A's ids by user B → FORBIDDEN/NOT_FOUND | no IDOR |
| T-SCH-01 | 50 parallel `book_appointment` for same slot → exactly 1 success | no double booking |
| T-SCH-02 | Same idempotency key twice → same appointment id | idempotency |
| T-SCH-03 | Reschedule into conflicting slot fails → original intact | atomic reschedule |
| T-SCH-04 | Cancel frees slot; expired hold frees slot | blocking rules |
| T-SCH-05 | +20 min operational memory → booked slot 20 min longer | memory → scheduling |
| T-MEM-01 | Property test: private memory never in context DTO / prompt / ai_runs / logs | zero leakage |
| T-MEM-02 | Restricted memory → only boolean flag | |
| T-MEM-03 | Approved preference changes personalised reply (sandbox provider assertion on context) | personalisation |
| T-AI-01 | Backend returns SLOT_UNAVAILABLE → reply contains no confirmation | AI honesty |
| T-AI-02 | Each autonomy mode × each action → expected decision | permissions |
| T-AI-03 | Injection corpus cannot change permissions/prices/expose data | AI security |
| T-MSG-01 | Same webhook delivered 3× → one message, one AI run | dedup |
| T-MSG-02 | Invalid signature → 401 + security_event | |
| T-MSG-03 | Policy engine matrix per channel | proactive rules |
| T-INB-01 | Takeover during AI run → AI reply dropped | handoff |
| T-AUT-01 | Confirm → jobs; cancel → cancelled; reschedule → recalculated | automations |
| T-BIL-01 | Duplicate Stripe event → single state change | billing idempotency |
| T-BIL-02 | Subscription status → entitlements | |
| T-I18N-01 | No missing keys in either locale; formatting snapshots for JPY/BRL/dates | i18n |
| T-PRIV-01 | Export contains all client data; deletion removes it | privacy |

## 3. Test data

Synthetic only (Faker with ja/pt locales). `supabase/seed.sql` creates two demo workspaces (JP and BR) for cross-tenant
tests. No production data copies, ever.

## 4. CI pipeline (GitHub Actions)

`install → typecheck → lint → i18n check → unit → supabase start → db tests (pgTAP) → integration + concurrency +
contract → build → e2e smoke (Playwright against preview or local) → gitleaks`.
Required checks block merge to `main`.

## 5. Measuring NFR targets

- Cross-tenant/leakage/duplicates: counts from the suites above must be 0; plus production monitors (RLS denials,
  constraint violations 23P01 count as *prevented* conflicts, not failures).
- AI p95: from `ai_runs.latency_ms`.
- LCP p75: Vercel Speed Insights (RUM).
- Availability: external uptime monitor on `/api/health` (vendor TBD).
