# Platform services — GitHub, Supabase, Vercel, Sentry, Resend, Domain

## GitHub (Phase 1)
Private repository `nail-crm`; branch protection on `main` (required CI checks, PR review); GitHub Environments
`staging`/`production` with required reviewers; Dependabot; secret scanning. Must be **attached to this Claude project**
before Phase 1.

## Supabase (Phase 1)
- Local: Supabase CLI + Docker (available in the dev environment).
- Remote: org + `nail-crm-staging` project (region D-03). Production project created only at Phase 10 with approval.
- Enable: Auth email confirmation, custom SMTP (Resend), password strength, rate limits; extensions `btree_gist`,
  `citext`, `pg_cron`, `pg_net`.
- Paid plan considerations: PITR, branching, compute size — cost approval (D-08).

## Vercel (Phase 1)
Team + project linked to GitHub; env vars per environment; function region co-located with DB; Speed Insights on.
Commercial use requires a paid plan (cost approval).

## Sentry (Phase 1–2)
Project with PII scrubbing, no session replay on authenticated pages; DSN env vars.

## Resend (Phase 2)
Verified sending domain (SPF/DKIM/DMARC) on the product domain; used as Supabase Auth SMTP and transactional email.

## Domain (Phase 2)
Required for email sending, webhook URLs in production, OAuth redirect URLs, legal pages.
