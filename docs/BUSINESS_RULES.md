# Business Rules

Status: Proposed (Phase 0). Rule ids are referenced by tests (`BR-xxx`). Engine-specific rules are detailed in the
engine docs; this file is the index of record.

## 1. Tenancy & access
- **BR-001** Every business record belongs to exactly one workspace. Cross-workspace references are impossible (composite FKs).
- **BR-002** A user may act on a workspace only if listed in `workspace_members`. `workspace_id` from the client is never trusted.
- **BR-003** Platform admins have no default access to tenant client data; support access requires a time-boxed grant by the owner, with reason, and is audited.
- **BR-004** MVP roles: `platform_admin`, `workspace_owner`. One owner per workspace in MVP.

## 2. Workspace settings
- **BR-010** Country, UI locale, currency and timezone are independent settings (e.g. BR professional in JP: pt-BR UI, JPY, Asia/Tokyo).
- **BR-011** Workspace currency is fixed after the first service is created (changing requires a migration flow — P1).
- **BR-012** The client's language is independent from the professional's (`clients.preferred_locale`, detected from messages, editable).

## 3. Services & money
- **BR-020** Money stored as integer minor units; JPY 0 decimals, BRL 2 decimals (cents).
- **BR-021** Service and add-on currency = workspace currency.
- **BR-022** `requires_manual_quote` services: AI never states a final price or definitive duration; it requests a manual quote.
- **BR-023** Appointment items snapshot name, price and duration at booking time; later catalog edits don't change past appointments.
- **BR-024** Inactive services cannot be booked by the AI; the professional may still book them manually (with warning).

## 4. Scheduling (see SCHEDULING_ENGINE.md)
- **BR-030** No two time-blocking appointments overlap for the same professional (DB-enforced).
- **BR-031** Blocking statuses: `requested`, `pending_approval` (until hold expiry), `confirmed`.
- **BR-032** Times stored in UTC, shown in workspace timezone; client-facing times in workspace timezone with explicit zone label when client locale/zone differ.
- **BR-033** Duration = Σ services + Σ add-ons + client extra minutes (approved operational rules); buffer = max item buffer.
- **BR-034** Reschedule is atomic and preserves the original on failure.
- **BR-035** Booking commands are idempotent by key.
- **BR-036** Min/max lead time enforced for AI and client-initiated bookings; the professional can override (audited).
- **BR-037** Holds expire after `pending_hold_minutes`; expired holds never block.
- **BR-038** The AI never tells a client a booking is confirmed unless the backend returned `confirmed`.
- **BR-039** Attendance status is independent from appointment status.

## 5. Clients & memory (see CUSTOMER_MEMORY_ENGINE.md)
- **BR-050** Clients are never auto-merged; similar names/phones generate suggestions only.
- **BR-051** Merge preserves all history, is audited and reversible within 30 days.
- **BR-052** Private memory never leaves the professional UI. Restricted memory is reduced to a boolean flag for automation/AI.
- **BR-053** AI-sourced memories start `pending`; only the professional approves.
- **BR-054** Approved operational rules affect scheduling without AI involvement.
- **BR-055** Sensitive data (health, allergies, etc.) is not requested by the AI and not inferred; if the client volunteers it, the AI hands off and doesn't store it automatically.

## 6. Messaging & inbox
- **BR-060** Only official provider APIs.
- **BR-061** Every outbound passes the Messaging Policy Engine.
- **BR-062** When the professional takes over (`control_mode = human`), the AI stops for that conversation immediately; in-flight AI replies are dropped.
- **BR-063** The AI resumes only by explicit hand-back or a configured rule (e.g. "return to AI after 12 h of professional inactivity" — default **off**).
- **BR-064** Failed sends are visible in the inbox and notify the professional.
- **BR-065** Fallback channel only with verified identity + policy eligibility + no opt-out.

## 7. AI
- **BR-070** Effective permission = min(mode ceiling, workspace setting, business-rule gate).
- **BR-071** The AI cannot change its own settings or permissions; client messages cannot either.
- **BR-072** No discounts unless a configured discount rule exists (none in MVP → always denied).
- **BR-073** Out-of-scope or uncertain → handoff.
- **BR-074** AI settings are versioned; publishing creates an immutable version.
- **BR-075** Playground never writes to CRM/calendar/messaging.
- **BR-076** Disclosure: the assistant identifies itself as a virtual assistant of the business when asked and in the first message of a new conversation (configurable wording; legal review).

## 8. Automations
- **BR-080** Cancel/reschedule invalidates pending notifications of the old appointment.
- **BR-081** No duplicate notifications (dedupe key per rule/appointment/version).
- **BR-082** Revalidate state, consent and channel eligibility right before sending.
- **BR-083** Never send reminders for appointments already started/past.
- **BR-084** Promotional content is never classified as utility.

## 9. Billing & entitlements
- **BR-090** Plans, prices, limits and features live in the database, not in code.
- **BR-091** Proposed prices are not published or charged without commercial approval.
- **BR-092** Subscription state is synchronised from the billing provider via idempotent webhook processing.
- **BR-093** Expired/unpaid subscription: `past_due` → full access for grace period (default 7 days) with banners → then
  **restricted mode**: data fully readable/exportable, manual operations (calendar, manual replies) remain available,
  AI and automations paused **with explicit visible notice and professional notification**, no data deleted.
  Data deletion only through explicit account deletion.
- **BR-094** Usage limits: warn at 80% and 100%; on exceeding AI quota → AI switches to `draft_only`/handoff, never silent failure.
- **BR-095** Client-facing finance (payment records) is separate from SaaS billing.

## 10. Finance
- **BR-100** Payment methods per country: JP {cash, credit_card, paypay, bank_transfer, other}; BR {cash, credit_card, debit_card, pix, bank_transfer, other}.
- **BR-101** Revenue reports use `paid_on` in workspace timezone; pending = completed appointments without full payment.
- **BR-102** No client payment processing in MVP.

## 11. Privacy
- **BR-110** Export, correction and deletion requests have a tracked workflow with due dates.
- **BR-111** Account deletion: 30-day grace, then hard delete (except data that law requires to retain — legal review).
- **BR-112** No real client data in demo/dev environments.
