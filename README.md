# Nail CRM

AI Beauty CRM & Intelligent Appointment Management SaaS for solo nail designers in Japan and Brazil.

> "While the professional takes care of nails, Nail CRM takes care of her clients."

## Status

**Phase 1 — Project foundation.** Authentication, i18n (pt-BR / ja-JP), design system base, identity schema with RLS,
tests and CI. See [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Start here

1. [`CLAUDE.md`](CLAUDE.md) — permanent engineering rules and commands.
2. [`docs/PRD.md`](docs/PRD.md) — product requirements.
3. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — system architecture.
4. [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) — phased plan.
5. [`docs/OPEN_DECISIONS.md`](docs/OPEN_DECISIONS.md) — decisions awaiting approval.

## Local development

Requirements: Node 22, pnpm 10, Docker.

```bash
pnpm install
pnpm db:start                      # starts local Supabase and prints keys
cp .env.example .env.local         # then paste NEXT_PUBLIC_SUPABASE_URL, PUBLISHABLE_KEY and SECRET_KEY
pnpm dev                           # http://localhost:3000
```

Sign-up e-mails are caught by Mailpit at http://127.0.0.1:54324.

Run all checks with `pnpm verify`, and E2E with `pnpm build && pnpm test:e2e`.

## Stack

Next.js 16.5 (App Router, Cache Components) · TypeScript strict · Tailwind CSS v4 · Radix primitives (shadcn-style
components) · next-intl · Supabase (Postgres, Auth) · Zod · React Hook Form · Vitest · Playwright · pgTAP · GitHub Actions.
