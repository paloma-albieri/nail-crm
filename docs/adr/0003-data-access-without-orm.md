# ADR-0003: Supabase client + SQL RPCs instead of an ORM

- Status: Accepted (architecture approved by product owner, 2026-12-17)
- Date: 2026-12-17

## Context
Critical invariants (booking, merge, reschedule) need transactions, advisory locks and exclusion constraints; RLS must apply to user-scoped queries.

## Decision
Use `@supabase/ssr` user-scoped clients for RLS-protected reads/writes, Postgres functions (RPC) for multi-statement critical operations, generated TypeScript types from the schema, SQL migrations via Supabase CLI.

## Alternatives considered
Prisma/Drizzle with a direct connection (bypasses RLS unless carefully configured, two sources of schema truth).

## Consequences
Business invariants live in SQL where they must; application code stays typed via generated types. Requires SQL skills and pgTAP tests for RPCs.
