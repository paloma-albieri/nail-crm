# Open Decisions (require product-owner approval)

| ID | Decision | Options | Recommendation | Needed by |
|---|---|---|---|---|
| D-01 | Approve the architecture (modular monolith, Supabase, Postgres job tables, consolidated schema) | approve / change | **APPROVED by Paloma on 2026-12-17** | — |
| D-02 | Approve entity consolidation (preferences/notes/suggestions → `client_memory`; consents unified; appointment items unified) | approve / keep separate tables | **APPROVED by Paloma on 2026-12-17** (single `client_memory`) | Phase 4 (but affects ERD now) |
| D-03 | Primary data region | Tokyo / São Paulo / US | **DECIDED by Paloma 2026-12-17: Tokyo (ap-northeast-1) "for now"** — revisit before BR launch; legal input on data residency still needed | — |
| D-04 | Legal entity(ies) selling the SaaS & Stripe account country | JP entity / BR entity / both | Accountant + lawyer decision; architecture supports both | Phase 8 (start conversations now) |
| D-05 | Launch market order | JP first / BR first / simultaneous | Private beta in **one** market first (reduces legal, provider and localisation load) | Phase 5 |
| D-06 | Channel onboarding model | Each professional connects own accounts (Tech Provider) / shared platform number | **APPROVED by Paloma on 2026-12-17**: own accounts (ADR-0006) | Start Meta process now |
| D-07 | Who pays WhatsApp template fees | Professional's own WABA payment method / Nail CRM pays and meters (bundled allowance) | Professional pays Meta directly in MVP (simpler, no credit risk); revisit | Phase 5 |
| D-08 | Paid infra plans (Supabase Pro + PITR, Vercel Pro, Sentry) | | Approve staging on paid tiers when Phase 1 starts; production later | Phase 1 |
| D-09 | If Instagram App Review lags, launch beta without Instagram? | wait / launch with WA + LINE | Launch beta with available channels; Instagram flagged "coming soon" | Phase 5 |
| D-10 | Support for health/allergy information (restricted memory) in MVP | support with consent / exclude | **APPROVED by Paloma on 2026-12-17**: restricted, professional-only, needs `sensitive_data` consent, AI never sees it; legal review pending (PRIVACY ⚖ 3) | Phase 4 (legal) |
| D-11 | Default AI autonomy for new workspaces | supervised / draft_only | **supervised** (safe default, still useful). Phase 6 build: AI starts **off** until the professional publishes; the first-setup form suggests `draft_only`. Still open | Phase 6 |
| D-12 | Plan prices and entitlements | proposed values | Build unit-economics model first; keep proposed values as unpublished seeds | Phase 8 |
| D-13 | Visual identity (fonts, adjusted tokens) | proposed tokens / brand work | Approve adjusted accessible tokens as interim | Phase 1 |
| D-14 | Calendar UI: custom vs. library | custom / FullCalendar / other | Custom (mobile-first, no license risk) | Phase 3 |
| D-15 | Product name "Nail CRM" (provisional) and domain | | Choose before domain purchase (Phase 2) | Phase 2 |
| D-16 | Expired-subscription behaviour (BUSINESS_RULES BR-093) | as proposed / stricter | As proposed (no deletion, manual ops kept, AI/automations paused with notice) | Phase 8 |
