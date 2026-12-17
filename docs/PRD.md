# PRD — Nail CRM

Status: Draft v0.1 (Phase 0) · Owner: Product (Paloma) · Last updated: 2026-12-17

## 1. Summary

Nail CRM is a public multi-tenant SaaS that works as an intelligent virtual receptionist and CRM for
**solo nail designers**. It answers clients on WhatsApp, Instagram Direct and LINE, checks real
availability, books, reschedules and cancels appointments, sends reminders, and personalises every
interaction using a structured, professional-approved **client memory**.

**Value proposition:** while the professional takes care of nails, Nail CRM takes care of her clients.

## 2. Problem

Solo nail designers spend hours per week answering repetitive messages across three apps while their hands
are busy. Consequences: slow replies, lost bookings, double bookings from manual calendars, no-shows,
forgotten client preferences and no visibility of revenue.

## 3. Target users and personas

| Persona | Context | Primary needs |
|---|---|---|
| **Ana (BR, São Paulo)** | Home studio, ~60 clients/month, WhatsApp + Instagram | Stop losing bookings while working, PIX revenue tracking |
| **Yui (JP, Osaka)** | Private salon, LINE-first clientele, Hot Pepper refugee | Polite Japanese replies (keigo), LINE reminders, JPY |
| **Camila (BR living in JP)** | Brazilian working in Japan, mixed clientele | UI in pt-BR, prices in JPY, clients answered in Japanese |
| **Client (end customer)** | Messages from her preferred app | Fast answer, real slots, reminders, being remembered |
| **Platform admin** | Nail CRM operator | Plans, usage, health, support without reading client data |

Secondary future audience (P2): multi-professional salons and other beauty verticals.

## 4. Goals and success metrics (MVP)

| Goal | Metric | Initial target (to be validated in beta) |
|---|---|---|
| Save professional time | % of inbound conversations resolved without manual reply | ≥ 50% in autonomous/supervised workspaces |
| Increase bookings | Bookings created via AI / month | Tracked baseline in beta |
| Reduce no-shows | No-show rate before/after reminders | −30% vs. self-reported baseline |
| Trust | Private-memory leaks / cross-tenant access / double bookings | **0 / 0 / 0** |
| Retention | Workspace monthly retention after trial | Baseline in beta |
| Performance | AI response p95 | ≤ 15 s |

## 5. Scope

See [`MVP_SCOPE.md`](MVP_SCOPE.md) for P0/P1/P2. Functional domains:
Identity & Auth · Workspaces · Onboarding · Clients · Customer Memory · Service Catalog · Scheduling ·
Omnichannel Gateway · Unified Inbox · AI Receptionist · Automations · Notifications · Finance ·
Subscription & Billing · Usage Metering · Analytics (basic) · Privacy & Security · Platform Admin.

## 6. Key user journeys (MVP)

1. **Sign up → guided onboarding (12 resumable steps) → activation.** Channels optional.
2. **Client asks for a slot on LINE at 23:00** → AI reads services, authorised preferences and real availability
   → proposes slots → client chooses → backend books atomically → AI confirms only after success →
   confirmation + reminders scheduled.
3. **Professional takes over a conversation** → AI stops in that conversation → professional replies and books
   from the inbox → hands back to AI.
4. **Professional records "needs 20 extra minutes for maintenance"** → becomes structured operational rule →
   scheduling engine extends future bookings automatically.
5. **AI suggests "prefers almond shape"** from a conversation → appears as pending suggestion →
   professional approves → used in future personalisation.
6. **Cancellation** → slot freed instantly → pending reminders invalidated → professional notified.
7. **Monthly view** → revenue by day/week/month, top services, average ticket, pending payments.
8. **Subscription** → trial → plan selection → entitlements applied → payment failure handled gracefully.

## 7. Functional requirements (high level)

Detailed rules live in [`BUSINESS_RULES.md`](BUSINESS_RULES.md) and the engine specs. Summary:

- **FR-AUTH**: sign-up, login, logout, password reset, email verification, sessions, route protection,
  terms acceptance (versioned), account deletion.
- **FR-ONB**: 12 steps, resumable, per-feature configuration state; channels not mandatory.
- **FR-SVC**: services, categories, add-ons; integer money; manual-quote services never priced by AI.
- **FR-SCH**: availability calculation, booking lifecycle, DB-enforced no double booking, idempotency,
  pending holds with expiry, workspace timezone.
- **FR-CRM**: client profiles, identities per channel, manual merge with audit, history, media, consents.
- **FR-MEM**: structured memory (12 categories, 4 visibilities, 4 sources, 4 approval states), operational rules,
  AI suggestions with approval, authorised context builder.
- **FR-MSG**: WhatsApp, Instagram, LINE adapters, webhook verification, dedup, queues, policy engine, sandbox.
- **FR-INBOX**: unified list, conversation view, takeover/hand-back, manual reply with images, actions.
- **FR-AI**: pt-BR/ja-JP, tools over real data, 4 autonomy modes + per-action matrix, approvals, handoff,
  playground, versioned settings.
- **FR-AUTO**: 7 automations, configurable timing, templates, consent/channel validation, invalidation on change.
- **FR-FIN**: manual payment records, expenses, revenue reports, regional payment methods.
- **FR-BILL**: DB-driven plans/prices/entitlements, subscription lifecycle, webhooks, usage metering.
- **FR-PRIV**: export, correction, deletion flows; retention; consent records.
- **FR-ADMIN**: workspace/subscription/usage/integration health, audit logs, minimised audited support access.

## 8. Non-functional requirements

Availability 99.9% · LCP p75 ≤ 2.5 s · AI p95 ≤ 15 s · WCAG 2.2 AA · 0 cross-tenant access ·
0 private-memory leakage · 0 duplicate appointments · daily backups with tested restore · pt-BR + ja-JP.
All targets must be **measured** (see [`TESTING_STRATEGY.md`](TESTING_STRATEGY.md)).

## 9. Out of scope for MVP

Client payment processing, waiting list, Google Calendar sync, audio transcription, advanced image
interpretation, loyalty, staff management, native apps, marketplace, inventory, voice receptionist.

## 10. Assumptions to validate

- Professionals are willing to connect their own WhatsApp Business number / Instagram professional account /
  LINE Official Account to the platform (see ADR-0006 and `OPEN_DECISIONS.md`).
- Proposed plan prices (JPY 2,980/5,980/9,980; BRL 79/149/249) are commercially viable after channel costs.
- Clients in Japan accept AI-assisted replies when disclosed appropriately.
