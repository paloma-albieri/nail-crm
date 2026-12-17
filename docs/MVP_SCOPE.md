# MVP Scope

Rule: no P1/P2 feature is built before P0 is stable, unless an architectural dependency needs minimal preparation
(noted as "prep" below).

## P0 — Mandatory for commercial release

| # | Capability | Domain | Phase | Notes |
|---|---|---|---|---|
| 1 | Authentication (sign-up, login, logout, reset, email verification, deletion) | Identity | 1–2 | Supabase Auth |
| 2 | Workspace management + RBAC (`platform_admin`, `workspace_owner`) | Workspaces | 2 | `workspace_members.role` ready for more roles (prep) |
| 3 | Guided, resumable onboarding (12 steps) | Onboarding | 2 (+ later steps as modules land) | Steps 7–11 enabled progressively |
| 4 | Subscription infrastructure | Billing | 8 | Plans in DB; trial; entitlements |
| 5 | Responsive dashboard | Presentation | 2→9 | Grows with modules |
| 6 | Service catalog + add-ons | Services | 3 | |
| 7 | Appointment calendar | Scheduling | 3 | Day/week/list views |
| 8 | Scheduling engine | Scheduling | 3 | DB exclusion constraint |
| 9 | Client CRM | Clients | 4 | |
| 10 | Customer Memory Engine | Memory | 4 | Core asset |
| 11 | Custom client notes | Memory | 4 | Unified into `client_memory` (ADR-0005) |
| 12 | Private notes protection | Memory/AI | 4, 6 | Tested at context builder |
| 13 | Client identity linking | Clients | 4–5 | Manual merge only |
| 14 | WhatsApp integration | Messaging | 5 | Depends on Meta Tech Provider / App Review |
| 15 | Instagram integration | Messaging | 5 | Depends on Meta App Review (Advanced Access) |
| 16 | LINE integration | Messaging | 5 | Per-workspace channel credentials |
| 17 | Unified inbox | Inbox | 5 | Realtime |
| 18 | Manual messaging | Inbox | 5 | |
| 19 | AI receptionist | AI | 6 | Core asset |
| 20 | Configurable AI autonomy | AI | 6 | 4 modes + per-action matrix |
| 21 | Human handoff | Inbox/AI | 5–6 | Control mode + lock |
| 22 | Approval requests | AI | 6 | |
| 23 | Appointment reminders | Automation | 7 | |
| 24 | Post-appointment automation | Automation | 7 | |
| 25 | Maintenance reminders | Automation | 7 | Proactive → template/quota rules |
| 26 | Simplified financial management | Finance | 8 | Manual records only |
| 27 | Portuguese localization | i18n | 1→10 | From first commit |
| 28 | Japanese localization | i18n | 1→10 | Native review before release |
| 29 | Privacy management | Privacy | 4, 10 | Export/correct/delete flows |
| 30 | Usage metering | Billing | 6–8 | Events from Phase 5/6 (prep) |
| 31 | Platform administration | Admin | 9 | |
| 32 | Security testing | QA | every phase + 10 | |
| 33 | Integration testing | QA | every phase + 10 | |

### MVP simplifications (proposed — see OPEN_DECISIONS)

- **Calendar UI**: custom day/week/list views on shadcn primitives instead of a heavy calendar library.
- **Analytics**: only dashboard KPIs + finance reports; no analytics module beyond that.
- **Knowledge base**: structured FAQ entries (question/answer pairs per locale), no document upload / RAG in MVP.
- **Media**: images only (JPEG/PNG/WebP/HEIC→converted), no video.
- **Notifications to the professional**: in-app + email. Push notifications (web push) are P1.

## P1 — Post-MVP

Automated waiting list · Google Calendar sync · audio transcription · advanced image interpretation ·
loyalty · birthday messages · client reactivation · advanced analytics · advanced segmentation ·
web push notifications · knowledge base document upload (RAG).

## P2 — Future expansion

Native apps · multi-professional salons · staff management · marketplace · client payment processing ·
inventory · voice receptionist · franchise management · other beauty verticals · AI-generated nail designs.

### Minimal preparation allowed now

- `workspace_members` with `role` enum (enables staff later without schema rewrite).
- `appointments.professional_member_id` nullable (enables multi-professional later).
- `service_categories.vertical` defaulting to `nails`.
