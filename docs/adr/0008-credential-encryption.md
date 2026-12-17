# ADR-0008: Application-level envelope encryption for provider credentials

- Status: Accepted (architecture approved by product owner, 2026-12-17)
- Date: 2026-12-17

## Context
Workspaces store third-party tokens/secrets (WABA tokens, IG tokens, LINE channel secrets).

## Decision
AES-256-GCM in the application with a key from environment and a key id stored per row; decrypt only in workers; rotation job. Evaluate Supabase Vault at Phase 5 as an alternative/additional layer.

## Alternatives considered
Plain storage protected only by RLS (insufficient); external KMS (extra vendor in MVP).

## Consequences
DB dump alone does not reveal credentials. Key management responsibility on env secrets; rotation runbook required.
