# ADR-0007: next-intl for internationalisation

- Status: Accepted (architecture approved by product owner, 2026-12-17)
- Date: 2026-12-17

## Context
pt-BR and ja-JP from the first commit; Server Components; independent UI, workspace and client locales.

## Decision
Use next-intl with `[locale]` routing, ICU messages in `messages/*.json`, formatters with explicit timeZone/currency, CI key-parity check.

## Alternatives considered
react-i18next (more client-oriented), Lingui (extra compile step).

## Consequences
Well-supported App Router integration. UI locale is per user; client communication locale is per client.
