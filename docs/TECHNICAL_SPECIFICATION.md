# Technical Specification

Status: Proposed (Phase 0). Cross-cutting technical decisions not covered by the engine documents.

## 1. Stack validation (2026-12-17)

| Area | Choice | Validation | Status |
|---|---|---|---|
| Framework | Next.js 16.x App Router | 16.5 released 2026-12-02; a Next.js security release was announced for Dec 2026 → pin the latest patched 16.x at Phase 1 | ✔ |
| UI runtime | React 19 (bundled with Next 16) | | ✔ |
| Language | TypeScript strict (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | | ✔ |
| Styling | Tailwind CSS v4 + shadcn/ui + Lucide | shadcn supports Tailwind v4 / React 19 — verify at install | ✔ |
| Forms / validation | React Hook Form + Zod (`@hookform/resolvers`) | verify Zod major compatible with resolvers at install | ✔ |
| Server state on client | TanStack Query (inbox, calendar only) | | ✔ |
| i18n | **next-intl** | App Router + Server Components support; ICU messages; locale routing | ✔ (ADR-0007) |
| Dates/timezones | **date-fns v4 + @date-fns/tz** | IANA zones, DST-safe; Temporal not yet universal in browsers | ✔ |
| Calendar UI | **Custom views** on shadcn primitives (day/week/list) | avoids heavy/commercially-licensed calendar libs; mobile-first control | Proposed |
| DB / Auth / Storage / Realtime | Supabase | | ✔ |
| Jobs | Postgres job tables + pg_cron + pg_net → worker route handlers | Supabase Cron & Queues are available; we use plain tables for status/audit needs (ADR-0004) | ✔ |
| AI | OpenAI via `AiProvider` | Model ids validated in Phase 6 | ✔ |
| Messaging | WhatsApp Cloud API, Instagram API with Instagram Login, LINE Messaging API | see MESSAGING_INTEGRATIONS §2 | ✔ with **external approvals** |
| Billing | Stripe Billing | Needs validation of the **contracting entity country** and BRL/JPY support for that account (OPEN_DECISIONS D-04) | ⚠ pending |
| Email | Resend (auth emails via Supabase custom SMTP + transactional) | DPA + region check | ✔ |
| Tests | Vitest, Playwright, pgTAP (`supabase test db`) | | ✔ |
| Observability | Sentry (errors + performance), structured JSON logs (pino), Vercel logs | Sentry is a new data processor → scrub PII | ✔ |
| Hosting | Vercel | Region choice tied to DB region (D-03) | ✔ |
| Package manager | pnpm | available in environment | ✔ |

Rejected / deferred: microservices; external queue (SQS/Inngest/Trigger.dev) — reconsider if job volume or
long-running work outgrows Postgres (ADR-0004); Prisma/Drizzle ORM — use Supabase client + typed SQL RPCs (ADR-0003).

## 2. Routes (with locale prefix)

Locale strategy: `/{locale}/...` with `locale ∈ {pt-BR, ja-JP}`; default from `Accept-Language` → stored preference.
Professional UI locale is per user (`profiles.ui_locale`), independent from workspace/client locales.

- Public: `/`, `/features`, `/pricing`, `/login`, `/register`, `/forgot-password`, `/help`, `/terms`, `/privacy`
- App (`/app`, requires session + membership + onboarding gate): `dashboard, onboarding, calendar, appointments,
  appointments/[id], clients, clients/[id], inbox, inbox/[conversationId], services, automations, assistant,
  assistant/{personality,knowledge,permissions,playground}, finance, integrations, billing, settings,
  settings/{business,availability,policies,privacy}`
- Admin (`/admin`, requires `platform_admin` + MFA): `overview, workspaces, subscriptions, plans, usage, integrations,
  system-health, audit-logs, support`

Route protection: `proxy.ts` (Next 16 middleware successor) only refreshes the session and redirects unauthenticated
users; **authorisation is always re-checked in the server layer** (proxy is not a security boundary).

## 3. Conversation state machine

Two orthogonal fields: `status` (workflow) and `control_mode` (who answers).

```mermaid
stateDiagram-v2
  [*] --> open: first inbound message
  open --> waiting_for_customer: reply sent (AI or professional)
  waiting_for_customer --> open: new inbound
  open --> waiting_for_professional: handoff / approval needed / AI failure
  waiting_for_professional --> waiting_for_customer: professional replies
  open --> resolved: professional resolves / auto after N days idle
  waiting_for_customer --> resolved: auto after N days idle
  resolved --> open: new inbound
  resolved --> archived: manual archive / retention
  archived --> [*]
```

```mermaid
stateDiagram-v2
  [*] --> ai: autonomy != disabled
  [*] --> human: autonomy = disabled
  ai --> human: professional takes over / manual message sent
  ai --> paused: handoff_to_human, policy trigger
  paused --> human: professional opens and replies
  paused --> ai: professional hands back
  human --> ai: professional hands back / configured rule
```

Concurrency: `conversations.version` (optimistic) + AI lease (`ai_lock_run_id`, `ai_lock_expires_at`). Manual send sets
`control_mode = human` in the same transaction that inserts the message; the AI outbound enqueue does
`update … where control_mode='ai' and version = :v` and aborts if 0 rows.

## 4. Internationalization

- Messages: `messages/pt-BR.json`, `messages/ja-JP.json`, namespaced per module; CI check for missing keys and unused keys.
- Validation messages: Zod error map translated via next-intl.
- Formatting: `Intl.NumberFormat` (currency from workspace, locale from viewer), `Intl.DateTimeFormat` with workspace timeZone.
- Japanese: font stack with Noto Sans JP; no text truncation that breaks multi-byte; line-breaking `word-break: auto-phrase` where supported.
- Client-facing templates localised per client locale; AI responds in the client's detected/preferred locale.
- Pseudo-locale for testing string expansion (dev only).

## 5. Security-relevant implementation details

See SECURITY.md. Highlights: `server-only` guard on service-role client; CSP with nonces; signed URLs ≤ 5 min; Zod on
every boundary; HTML never rendered from messages (React escaping; images through signed URLs with MIME sniffing).

## 6. Logging & observability

- `logger` (pino) JSON with `requestId`, `workspaceId`, `actorType`, `module`, `event`; redaction list
  (`*token*`, `*secret*`, `authorization`, `body`, `content`, `phone`, `email`).
- Sentry with `beforeSend` scrubbing + no session replay on app pages with client data.
- Health: `/api/health`, worker heartbeat table, job lag metric (oldest scheduled overdue), dead-letter count,
  webhook signature failure rate, AI p95 latency, booking conflict rate.

## 7. Performance

- RSC streaming, minimal client JS on dashboard; images via Next Image (safe mode where available) for public assets only;
  client media via signed URLs with resized variants (Supabase image transformations — validate plan availability).
- DB: indexes per DATABASE_SCHEMA §6; pagination by keyset.
- AI p95 ≤ 15 s: streaming not needed for messaging; budget = context build < 300 ms, model < 10 s, tools < 2 s.
