# Sentry and Resend setup (approved by the product owner 2026-12-17)

Both are new data processors (docs/PRIVACY.md §3). The product owner creates the accounts: sign-up needs
their password and verification codes, which are never typed by Claude or pasted in chat. Keys go straight into the
hosting provider's environment variables, never into git or chat.

## Sentry (error tracking)
1. Create an account at sentry.io; choose the **data region** (EU recommended) — it cannot be changed later.
2. Create a project of type **Next.js**. Copy the **DSN**.
3. Set `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` (same DSN) in staging and production. Empty = disabled.
4. Optional, for readable stack traces: create an org auth token with `project:releases` scope and set
   `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` as **build-time** secrets only.
5. In Sentry project settings, keep "Data Scrubber" and "Use Default Scrubbers" on, and turn **off**
   "Store native crash reports" and IP address storage.

The app already ships `src/instrumentation.ts`, `src/instrumentation-client.ts` and the privacy filter
`src/lib/observability/scrub.ts` (unit-tested): no cookies, headers, bodies, query strings, e-mails or phone numbers
leave the app; no session replay.

## Resend (transactional e-mail)
Phase 2 only needs Supabase Auth e-mails (confirmation, password reset) on staging. They are sent by Supabase over
SMTP, so no Resend SDK is added yet (app notifications come with Automations, Phase 7, behind `EmailProvider`).

1. Create an account at resend.com.
2. Add a sending domain the product owner controls (e.g. `mail.<domain>`), add the DNS records Resend shows
   (SPF, DKIM, and the recommended DMARC) at the DNS provider, and wait for "Verified".
3. Create an API key with **sending access** restricted to that domain.
4. In the **staging** Supabase project: Authentication → Emails → SMTP settings:
   host `smtp.resend.com`, port `465`, user `resend`, password = the API key, sender `no-reply@mail.<domain>`.
5. Set `EMAIL_FROM` accordingly. Upload the e-mail templates from `supabase/templates/` (pt-BR/ja-JP copy review
   pending).

Local development keeps using Mailpit; nothing changes there.
