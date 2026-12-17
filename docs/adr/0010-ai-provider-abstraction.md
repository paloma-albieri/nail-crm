# ADR-0010: AI provider abstraction with server-side permissions and output guard

- Status: Accepted (architecture approved by product owner, 2026-12-17)
- Date: 2026-12-17

## Context
OpenAI is the initial provider; business rules must not depend on it; the model must not control permissions or invent facts.

## Decision
`AiProvider` interface (OpenAI + sandbox), tools executed by the backend with Zod validation and permission resolution, structured outputs with declared claims verified against tool results, playground on immutable versioned settings.

## Alternatives considered
Direct SDK usage in use cases; agent frameworks with implicit tool execution.

## Consequences
Provider swap possible; deterministic tests with sandbox provider; slightly more code upfront.
