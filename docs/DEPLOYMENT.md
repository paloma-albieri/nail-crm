# Deployment

Status: Proposed (Phase 0). Nothing is deployed in Phase 0. Production deploys require explicit approval.

## 1. Environments

| Env | App | DB | Messaging | Billing | AI |
|---|---|---|---|---|---|
| local | `pnpm dev` | Supabase CLI (Docker) | sandbox | Stripe test mode / mocked | sandbox provider (OpenAI optional with dev key) |
| preview | Vercel preview per PR | Supabase **branch** or shared staging DB (decision at Phase 1, cost) | sandbox only | test mode | sandbox |
| staging | Vercel (staging branch) | Supabase staging project | Meta/LINE **test** apps & numbers | test mode | real model, synthetic data |
| production | Vercel production | Supabase production project (PITR) | live, after App Review | live | real model |

## 2. Regions (decision D-03 — Tokyo chosen for now, 2026-12-17)

Decision: Supabase and Vercel functions in **Tokyo (ap-northeast-1)** for now; revisit before the Brazil launch.


Single primary region for MVP. Options: Tokyo (ap-northeast-1) — lowest latency for JP; São Paulo (sa-east-1) — lowest
for BR. Vercel functions co-located with DB. Cross-region latency (~250 ms RTT JP↔BR) is acceptable for messaging; UI
latency for the other market will be higher. Data-residency/legal input needed.

## 3. Pipeline

1. PR → CI (see TESTING_STRATEGY §4) → Vercel preview.
2. Merge to `main` → staging deploy → migrations applied to staging via `supabase db push` in a GitHub Action using a
   scoped access token → smoke E2E.
3. Production: manual approval (GitHub Environment protection) → migrations first (backwards-compatible,
   expand/contract pattern) → app deploy → smoke tests → monitor.

## 4. Migrations policy

Expand → migrate data → contract, across separate releases. Destructive steps need approval. Every migration tested by
`supabase db reset` + pgTAP in CI.

## 5. Cron / workers

`pg_cron` jobs (per environment) call worker endpoints with HMAC; schedules defined in a migration
(`supabase/migrations/*_cron_jobs.sql`) so they are versioned. Vercel Cron is the fallback if pg_net is unsuitable.

## 6. Backups & restore

Daily backups (Supabase); PITR for production (cost approval). Restore drill quarterly into a scratch project;
record RTO/RPO in PROGRESS.md.

## 7. Release checklist (Phase 10)

All acceptance criteria evidenced · pen-test/security review · legal docs published · Meta/LINE approvals live ·
Stripe live configured and pricing approved · monitoring & alerts · backup restore tested · runbooks · status page.
