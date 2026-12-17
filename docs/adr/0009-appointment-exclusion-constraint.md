# ADR-0009: Database-enforced non-overlapping appointments

- Status: Accepted (architecture approved by product owner, 2026-12-17)
- Date: 2026-12-17

## Context
Duplicate bookings must be impossible under concurrency, retries and webhooks.

## Decision
`tstzrange` slot + generated `blocks_time` + `EXCLUDE USING gist` per workspace/professional; per-workspace advisory lock in booking RPC for calendar blocks; unique idempotency key; stale hold expiry inside the transaction.

## Alternatives considered
Application-level checks (race-prone); serializable isolation only (retry storms, still needs checks).

## Consequences
Strong guarantee; requires `btree_gist`; error 23P01 mapped to SLOT_UNAVAILABLE.
