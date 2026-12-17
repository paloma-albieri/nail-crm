# ADR-0004: Durable job tables in Postgres with pg_cron triggers

- Status: Accepted (architecture approved by product owner, 2026-12-17)
- Date: 2026-12-17

## Context
Need persistent queues for inbound processing, outbound messages, notifications and AI runs with statuses, retries, dead-letter and auditability.

## Decision
Job tables (`webhook_events`, `outbound_message_jobs`, `notification_jobs`, `domain_events`) claimed with `FOR UPDATE SKIP LOCKED` + leases; `pg_cron` + `pg_net` call HMAC-signed worker endpoints every minute; enqueue paths also trigger workers immediately. Supabase Queues (pgmq) remains an option behind the same worker interface.

## Alternatives considered
Managed queues (SQS, Inngest, Trigger.dev, QStash) — extra vendor and data processor; pgmq — good but job status/audit still needs tables.

## Consequences
No extra vendor; transactional enqueue with business writes; easy observability via SQL. Throughput limits are acceptable for MVP; monitored via job lag (R-13).
