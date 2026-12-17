# ADR-0006: Professionals connect their own WhatsApp, Instagram and LINE accounts

- Status: Proposed (pending D-06)
- Date: 2026-12-17

## Context
A public SaaS must route messages for many independent businesses; providers impose per-business policies and costs.

## Decision
Each workspace connects its own WhatsApp Business number (Embedded Signup, Nail CRM as Meta Tech Provider), its own Instagram professional account (Instagram Login, Advanced Access) and its own LINE Official Account (Messaging API channel credentials). One external account maps to one workspace.

## Alternatives considered
Shared platform number/account (brand confusion, policy risk, all clients mixed).

## Consequences
Requires Meta Business Verification, Tech Provider status and App Review (long lead time, R-01). Costs (templates, LINE pushes) are attributable per professional.
