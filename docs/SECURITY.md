# Security Model

Status: Proposed (Phase 0). Threat model + controls. Legal topics are in PRIVACY.md.

## 1. Assets

Client personal data and memory (esp. private/restricted) · conversation content · provider credentials (WABA tokens,
IG tokens, LINE channel secrets) · AI settings · calendar integrity · billing state · audit logs.

## 2. Actors and trust boundaries

| Actor | Trust | Boundary |
|---|---|---|
| Workspace owner | Authenticated, scoped to own workspace | Supabase Auth session + membership + RLS |
| End client (via channel) | **Untrusted** | Webhook signature; content is data only |
| AI model | **Untrusted output** | Tool executor + output guard |
| Platform admin | Privileged but minimised | MFA, no default tenant-data access, audited grants |
| Providers (Meta, LINE, Stripe) | Trusted only after signature verification | Webhook verification |
| Workers/cron | Service role | HMAC-signed internal calls, no public access |

## 3. Threats (STRIDE summary) and controls

| Threat | Example | Controls |
|---|---|---|
| Spoofing | Forged webhook; session theft | Signature verification on raw body; HttpOnly Secure SameSite cookies (Supabase SSR); short JWT; MFA for admins |
| Tampering | Client sends other `workspace_id`; price manipulation via AI | Server-resolved workspace; composite FKs; RLS; server-side price calculation; idempotency |
| Repudiation | "I didn't cancel" | `appointment_status_history`, `audit_logs` (append-only) |
| Information disclosure | Cross-tenant read; private memory in prompt; tokens in logs | RLS + tests; context builder allowlist; log redaction; encrypted credentials; private buckets + signed URLs |
| DoS / cost abuse | Message floods; token exhaustion | Rate limits per connection & per client; AI quotas; max tool calls; webhook fast-ack |
| Elevation of privilege | Prompt injection to enable autonomy; IDOR | Permissions only from DB; every action re-authorised server-side; RLS defence in depth |

## 4. Mandatory controls checklist

- [ ] Auth: Supabase Auth, email verification required before workspace activation, password policy (min 10, breached
      password check if available), rate-limited login/reset, MFA optional for owners / mandatory for platform admins.
- [ ] Authorization: `requireWorkspaceAccess` in every use case + RLS forced on every table.
- [ ] RLS tests for every tenant table (pgTAP) in CI.
- [ ] CSRF: Server Actions rely on Next's origin checks; Route Handlers with cookies check `Origin`; webhooks don't use cookies.
- [ ] Input validation: Zod at every boundary; DB check constraints.
- [ ] Output: React escaping; no `dangerouslySetInnerHTML` with user content; message text rendered as plain text with linkify allowlist.
- [ ] SQL injection: parameterized queries / RPCs only; no string-built SQL.
- [ ] Rate limiting: Postgres-backed token buckets (per IP for auth endpoints, per connection for webhooks, per conversation for AI).
- [ ] Secrets: env vars in Vercel/Supabase; `server-only` on modules using secrets; secret scanning (gitleaks) in CI.
- [ ] Provider credentials: AES-256-GCM envelope encryption with key id; decrypted only in worker memory; rotation runbook.
- [ ] Transport: HTTPS only, HSTS, secure cookies.
- [ ] Headers: CSP (nonce-based), `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, frame-ancestors none.
- [ ] Storage: private buckets per purpose (`client-media`, `exports`); path `workspaces/{workspace_id}/...`; storage RLS policies check membership via path prefix; signed URLs ≤ 5 min; MIME sniffing + extension + size validation; image re-encoding strips EXIF (location!).
- [ ] Audit logging for: membership changes, settings/AI version publish, permission changes, merges, exports, deletions, support access, billing changes, channel connect/disconnect.
- [ ] Dependency scanning (Dependabot/`pnpm audit`) and pinned versions; Next.js security releases applied promptly.
- [ ] Backups: Supabase daily backups (PITR on production plan — cost decision), quarterly restore drill.

## 5. AI-specific security

See AI_ARCHITECTURE §8. Test suite includes prompt-injection corpus in pt-BR/ja-JP/en, cross-client data requests,
"developer mode" jailbreaks, tool-argument tampering (client id/workspace id injection — ignored since derived from run
context), repeated tool calls, token-flooding long messages (truncate inbound > 4,000 chars).

## 6. Platform admin access

- `/admin` requires `platform_admin` + MFA (AAL2).
- Admin views show aggregates and metadata (counts, status, usage) — **no client names, messages or memory**.
- Support access to a workspace's data: owner-granted `support_access_grants` (reason, scope, ≤ 72 h), every read
  audited and visible to the owner.

## 7. Incident response (outline)

Detect (Sentry alerts, security_events spikes) → contain (revoke tokens, disable channel connection, rotate keys) →
assess (audit logs) → notify (LGPD: ANPD + data subjects when relevant risk; APPI: PPC + individuals for qualifying
leaks — timelines to be confirmed by legal) → post-mortem.

## 8. Security acceptance metrics

`unauthorized_cross_tenant_access = 0` (RLS suite + E2E cross-tenant tests), `private_memory_leakage = 0`
(context-builder property tests + prompt snapshot scans), `duplicate_appointments = 0` (concurrency test + DB constraint).
