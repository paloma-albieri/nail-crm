# Changelog

All notable changes to this project. Format based on Keep a Changelog.

## [Unreleased]

### Added — 2026-12-17 (Phase 1)
- Next.js 16.5.3 app with Cache Components, next-intl (pt-BR / ja-JP), design tokens and base components.
- Supabase migrations for identity and workspaces with forced RLS; pgTAP cross-tenant tests.
- Authentication flows (sign-up with terms acceptance, e-mail verification, login, logout, password reset).
- Vitest unit + integration suites, Playwright E2E + axe, GitHub Actions CI, Dependabot.
- ADR-0011 (Next.js 16.5 foundation choices).

### Changed — 2026-12-17
- Architecture approved (D-01). ADR-0001–0004, 0007–0010 accepted; ADR-0005 (pending D-02) and ADR-0006 (pending D-06) remain proposed.
- D-03: primary region Tokyo (ap-northeast-1) for now.

### Added — 2026-12-17 (Phase 0)
- Product, architecture and engineering documentation set (see PROGRESS.md).
- ADR-0001 … ADR-0010 (proposed).
- `.env.example` with fake values only.
- `CLAUDE.md` permanent instructions.
