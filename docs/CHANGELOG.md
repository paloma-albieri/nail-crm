# Changelog

All notable changes to this project. Format based on Keep a Changelog.

## [Unreleased]

### Added — 2026-12-18 (Phase 7)
- Migrations 20261218000100–0300: automation rules, message templates, client opt-out, notification jobs, execution
  logs, scheduling from appointment events, revalidation and worker functions, settings RPCs.
- Automations module (rules, templates, rendering, channel choice, worker); WhatsApp template sends; LINE
  follow/unfollow and stop/start keywords as opt-out.
- Screens: Settings → Automations, message editor with preview, activity page.
- Tests: pgTAP 07 (67), integration automations suite (5), unit automations suite (11), E2E automations flow.

### Changed — 2026-12-18 (Phase 7)
- Booking, status changes, rescheduling and AI approvals run the worker tick right after the response.
- Inbox shows automation messages with an "Automação" label.

### Added — 2026-12-17 (Phase 6)
- Migrations 2400–2600: versioned AI settings and knowledge entries; AI runs, actions, approvals, usage events and
  debounced AI turn jobs; worker functions for replies, drafts, handoff, booking, cancellation, quotes and memory
  suggestions; approval decisions.
- `AiProvider` with sandbox and OpenAI (Responses API) adapters; AI module (permissions, tools, output guard, handoff,
  orchestrator, runner); job runner registry shared with the messaging worker tick.
- Screens: assistant overview, settings, knowledge, playground, approvals; AI panel in conversations.
- Tests: pgTAP 06 (66), integration AI suite (10), unit AI suite, E2E assistant flow in both locales.

### Changed — 2026-12-17 (Phase 6)
- Slot search, business settings and availability queries accept a server-side client (used by AI workers).
- Inbound sandbox messages and webhooks kick the worker tick (AI turn, then outbound sends).
- New env vars: `AI_DATA_SCOPE` (default `synthetic`), `OPENAI_MODEL_RECEPTIONIST`, `AI_MONTHLY_TOKEN_LIMIT`.

### Added — 2026-12-17 (Phase 5)
- Migrations 2000–2300: channel connections (encrypted credentials), conversations, messages, webhook inbox, outbound
  jobs with retries and dead-letter, ingestion/sending/status functions.
- LINE, WhatsApp and Instagram adapters with signature verification; webhook routes; worker endpoint.
- Messaging Policy Engine; unified inbox, conversation view and channel settings; sandbox simulator.
- Tests: pgTAP 05 (54), integration messaging pipeline, unit contract tests, E2E inbox in both locales.

### Changed — 2026-12-17 (Phase 5)
- Duplicate detection also matches a WhatsApp number against client phones; client export includes messages.
- `CREDENTIALS_ENCRYPTION_KEY` is required in production; `META_GRAPH_API_VERSION` defaults to `v26.0`.

### Added — 2026-12-17 (Phase 4)
- Migrations 1400–1900: clients CRM fields and duplicates, client identities, append-only consent records, single
  `client_memory` with restricted text and operational rules, merge/revert, client export and erasure, memory rules in
  booking.
- Memory module with the server-side authorised context builder for the AI; clients CRM operations.
- Screens: client memory, channels, consents, merge history with undo, export and erasure; possible duplicates page.
- Tests: pgTAP 04 (64), integration memory suite, unit T-MEM-01 property test, E2E CRM flows in both locales.

### Changed — 2026-12-17 (Phase 4)
- Slot search adds minutes from approved memory rules, matching the database booking total.
- Client form gains an optional birth date.

### Added — 2026-12-17 (Phase 3)
- Migrations 0900–1300: minimal clients, service catalog + add-ons, calendar blocks, appointments (DB-enforced no double
  booking), items with snapshots, status history, domain events outbox, booking/transition/reschedule/block RPCs.
- Services, clients and scheduling modules; pure slot search with DST-safe timezone handling.
- Screens: services and add-ons, clients, calendar (day/week/list), new appointment with suggested times, appointment
  detail (confirm, complete, no-show, cancel, reschedule), calendar blocks, today's agenda on the dashboard.
- Onboarding step 4 (services) is functional.
- Tests: pgTAP 03 (64), integration scheduling (T-SCH-01 50 concurrent bookings -> 1), unit scheduling/catalog, E2E
  scheduling in both locales.

### Changed — 2026-12-17 (Phase 3)
- Min lead time applies only to AI/client bookings; the professional can book any future time (BR-036).
- Workspace currency is locked once services exist (BR-011).
- Supabase server client marks requests as dynamic (`io()`), removing Cache Components prerender warnings.

### Added — 2026-12-17 (Phase 2)
- Migrations 0300–0800: write guard + update audit, business_settings, availability_rules (DB-enforced no overlap),
  onboarding_progress + `complete_onboarding_step`, `create_workspace`, privacy_requests + account deletion RPCs.
- Workspaces, onboarding and privacy modules; onboarding wizard (12 steps, 1–3 and 5–6 functional); settings pages
  (business, availability, policies, account); account deletion with 30-day grace period; deletion banner.
- Active workspace from a cookie validated against membership on every request.
- pgTAP 02 (59 tests), integration workspaces suite, E2E onboarding/deletion/isolation/axe on app pages.

### Changed — 2026-12-17 (Phase 2)
- Workspace country and currency are editable by the owner (currency lock arrives with services, BR-011).
- After sign-up/login, users without a workspace land on onboarding step 1 instead of the dashboard.

### Added — 2026-12-17 (Phase 1)
- Next.js 16.5.3 app with Cache Components, next-intl (pt-BR / ja-JP), design tokens and base components.
- Supabase migrations for identity and workspaces with forced RLS; pgTAP cross-tenant tests.
- Authentication flows (sign-up with terms acceptance, e-mail verification, login, logout, password reset).
- Vitest unit + integration suites, Playwright E2E + axe, GitHub Actions CI, Dependabot.
- ADR-0011 (Next.js 16.5 foundation choices).

### Changed — 2026-12-17
- Architecture approved (D-01). ADR-0001–0004, 0007–0010 accepted; ADR-0005 (pending D-02) and ADR-0006 (pending D-06) remain proposed.
- D-03: primary region Tokyo (ap-northeast-1) for now.

### Added — 2026-12-17 (Phase 0)
- Product, architecture and engineering documentation set (see PROGRESS.md).
- ADR-0001 … ADR-0010 (proposed).
- `.env.example` with fake values only.
- `CLAUDE.md` permanent instructions.
