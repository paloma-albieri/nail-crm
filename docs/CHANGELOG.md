# Changelog

All notable changes to this project. Format based on Keep a Changelog.

## [Unreleased]

### Added — 2026-12-17 (Phase 2)
- Migrations 0300–0800: write guard + update audit, business_settings, availability_rules (DB-enforced no overlap),
  onboarding_progress + `complete_onboarding_step`, `create_workspace`, privacy_requests + account deletion RPCs.
- Workspaces, onboarding and privacy modules; onboarding wizard (12 steps, 1–3 and 5–6 functional); settings pages
  (business, availability, policies, account); account deletion with 30-day grace period; deletion banner.
- Active workspace from a cookie validated against membership on every request.
- pgTAP 02 (59 tests), integration workspaces suite, E2E onboarding/deletion/isolation/axe on app pages.

### Changed — 2026-12-17 (Phase 2)
- Workspace country and currency are editable by the owner (currency lock arrives with services, BR-011).
- After sign-up/login, users without a workspace land on onboarding step 1 instead of the dashboard.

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
