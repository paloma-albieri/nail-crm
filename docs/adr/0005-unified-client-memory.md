# ADR-0005: Single `client_memory` table as source of truth for preferences, notes and suggestions

- Status: Proposed (pending D-02)
- Date: 2026-12-17

## Context
The Master Prompt lists client_preferences, client_notes, client_memory and client_memory_suggestions and asks to avoid redundancy.

## Decision
One table `client_memory` with category, visibility, source and approval_status; operational rules in `structured_value`; suggestions are pending rows with evidence.

## Alternatives considered
Separate tables per concept (duplication, sync bugs, harder filtering guarantees).

## Consequences
Simpler context builder and a single place to prove private-memory isolation. Requires good indexes and UI filters.
