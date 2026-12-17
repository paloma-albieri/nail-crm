# Phase 0 — Critical Review

Date: 2026-12-17. Reviewer stance: independent principal engineer.

## 1. Contradictions and tensions in the requirements

| # | Tension | Resolution proposed |
|---|---|---|
| C-01 | "Reminders on the three channels" vs. **Instagram forbids proactive messages** outside 24 h (7 d human tag only for humans) | Policy engine + fallback to verified channel; otherwise notify professional. Product copy must not promise IG reminders. |
| C-02 | "Configurable autonomy up to autonomous" vs. **WhatsApp AI providers policy** (no general-purpose AI) | Allowed because the assistant is task-specific; enforce scope and handoff. |
| C-03 | `client_preferences`, `client_notes`, `client_memory`, `client_memory_suggestions` vs. "single source of truth" | Merge into `client_memory` (ADR-0005). |
| C-04 | `client_consents` and `consent_records` both listed | Single `consent_records`. |
| C-05 | Autonomy modes vs. per-action matrix can conflict (e.g. `supervised` + `create_appointment=allowed`) | Mode defines a **ceiling**; effective = min(ceiling, setting, business gate). |
| C-06 | "Pending reservations block slots" vs. "cancelled/expired must not block" with a DB constraint that can't use `now()` | Generated `blocks_time` column + expiry worker + RPC expiring stale holds in-transaction. |
| C-07 | Maintenance reminders as automation vs. "don't classify promotional as utility" | Treat maintenance reminder as potentially **marketing** → opt-in + marketing template; validate per provider. |
| C-08 | "Admin cannot access client data indiscriminately" vs. admin `/workspaces`, `/support` | Metadata-only admin + owner-granted, audited support access. |
| C-09 | "Subscription selection" as onboarding step 10 before "test conversation"/activation, while billing is Phase 8 | Onboarding step 10 shows trial status until Phase 8; steps unlocked progressively. |
| C-10 | Stripe "first option" vs. two markets/currencies | Depends on legal entity (D-04); multi-account capable billing abstraction. |
| C-11 | Phase 2 ("Workspace and onboarding") includes 12 onboarding steps but services/AI/channels come later | Onboarding framework + steps 1–3, 5–6 in Phase 2; other steps attach when their module lands. |
| C-12 | "AI must not see health data" vs. operational restrictions (e.g. allergy needs product change) | Restricted memory → boolean `requiresProfessionalHandling` only. |
| C-13 | LINE push messages cost the professional's own quota; the free tier is 200/month | Surface quota; reminders consolidated; plan guidance in onboarding. |

## 2. Technical risks (top)
See RISK_REGISTER (R-08 hallucination, R-09 leakage, R-10 concurrency, R-13 jobs at scale, R-17 provider drift).

## 3. Security concerns spotted early
- Service-role key leakage risk in a Next.js monolith → `server-only` guard, lint rule, bundle check in CI.
- Workers reachable publicly → HMAC + timestamp + replay window.
- LINE per-connection webhook path exposes connection id → id is a random UUID; signature is the real control.
- Client media may contain EXIF GPS → re-encode/strip on upload.
- Admin panel is a high-value target → MFA + separate route group + no tenant data.

## 4. Unnecessary complexity (cut or deferred)
- Separate `channels` table → enum.
- Separate preference/note/suggestion tables → one table.
- Dedicated queue service, Edge Functions for workers → not needed in MVP.
- Knowledge base with document upload/RAG → FAQ entries only.
- Recurring calendar blocks → P1 (holidays entered as single blocks).
- Advanced analytics module → dashboard KPIs only.
- Supabase Edge Functions: only if a provider requires something Vercel can't do (none identified).

## 5. Features that can be built independently (parallelisable)
- Design system + i18n framework (Phase 1) ‖ DB foundations.
- Service catalog ‖ Client CRM (both only need workspaces).
- Messaging adapters (contract tests with fixtures) ‖ Scheduling engine.
- Finance module (depends only on appointments read model).
- Admin metadata views.
- AI provider abstraction + eval harness with sandbox provider before real tools exist.

## 6. Critical path to launch

```mermaid
flowchart LR
  A[Meta Business Verification<br/>+ Tech Provider + App Review] -->|external, weeks| E
  L[Legal entity + legal review] --> A
  L --> S[Stripe account]
  P1[Phase 1 foundation] --> P2[Phase 2 tenancy/onboarding] --> P3[Phase 3 scheduling] --> P4[Phase 4 CRM+memory]
  P4 --> P5[Phase 5 omnichannel] --> E[Real channel certification]
  P5 --> P6[Phase 6 AI] --> P7[Phase 7 automations]
  S --> P8[Phase 8 billing]
  P7 --> P10[Phase 10 hardening + beta]
  P8 --> P10
  E --> P10
```

**The external path (legal entity → Meta verification/App Review → template approvals) is likely longer than the code
path. It should start immediately, in parallel with Phase 1.**

## 7. What Phase 0 did *not* do
- No application code, no package installation, no repo, no external accounts, no prices published.
- Provider facts must be re-checked at each phase start.
