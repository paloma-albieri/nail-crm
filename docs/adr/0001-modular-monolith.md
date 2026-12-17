# ADR-0001: Modular monolith on Next.js + Supabase

- Status: Accepted (architecture approved by product owner, 2026-12-17)
- Date: 2026-12-17

## Context
The product needs many domains but has one small team and early-stage traffic. The Master Prompt forbids premature microservices.

## Decision
Build a single Next.js (App Router) application organised into domain modules with enforced boundaries (`src/modules/*`, public `index.ts`, eslint boundary rules), deployed on Vercel, backed by one Supabase project. Async work runs through worker endpoints in the same codebase.

## Alternatives considered
Microservices (operational overhead, distributed transactions); separate backend service (NestJS/Fastify) + SPA (duplicated auth, two deploys).

## Consequences
Simple deploys and refactors; shared types. Risk of coupling mitigated by lint-enforced boundaries. Extraction of a module later remains possible via its application interface.
