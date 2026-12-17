# ADR-0002: Shared-schema multi-tenancy with Postgres RLS and composite foreign keys

- Status: Accepted (architecture approved by product owner, 2026-12-17)
- Date: 2026-12-17

## Context
Many solo professionals, strict isolation required, 0 cross-tenant access target.

## Decision
Every tenant table has `workspace_id`; RLS enabled and forced, policies via `is_workspace_member()`; composite FKs `(workspace_id, id)` prevent cross-tenant references; server resolves workspace from session; pgTAP cross-tenant tests mandatory per table.

## Alternatives considered
Schema-per-tenant (migration overhead, Supabase tooling friction); database-per-tenant (cost).

## Consequences
Isolation enforced in two layers. Every new table requires policies + tests. Service-role code paths must be minimised and reviewed.
