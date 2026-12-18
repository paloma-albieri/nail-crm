# Privacy

Status: Proposed (Phase 0). **This is not legal advice and does not claim LGPD or APPI compliance.** Every item marked
⚖ requires review by a qualified privacy lawyer in Brazil and in Japan before commercial launch.

## 1. Roles

| Data | Nail CRM role | Professional role |
|---|---|---|
| Professional's own account data | Controller (BR) / business operator handling personal info (JP) | Data subject |
| Her clients' data (CRM, messages, memory, photos) | **Processor / operator** acting on her instructions ⚖ | **Controller** / business operator |

Consequence: a **Data Processing Agreement (DPA)** in the Terms; the professional is responsible for informing her
clients; Nail CRM provides tools (notices, consent records, export, deletion). ⚖

## 2. Data inventory (MVP)

| Category | Examples | Sensitive? | Minimisation |
|---|---|---|---|
| Identification/contact | name, phone, email, channel ids | No | Only what's needed for booking and contact |
| Birth date | optional | No | Optional field, off by default for AI |
| Preferences | shape, colour, schedule | No | Approved memory only |
| Photos | references, work photos | Biometric? Hands/nails usually not, but faces may appear ⚖ | EXIF stripped; private buckets |
| Health-related | allergies, skin/nail conditions | **Yes** (LGPD "dado sensível"; APPI "special care-required") | Not requested by AI; only professional may record as `restricted`; explicit consent record required ⚖ |
| Conversations | message content | Possibly | Retention policy; redaction on deletion |
| Usage/billing | tokens, plan | No | |

## 3. Third-party processors (subprocessors)

| Vendor | Purpose | Data | Transfer | Status |
|---|---|---|---|---|
| Supabase | DB, auth, storage | All | Region decision D-03 (Tokyo / São Paulo / other) | ⚖ DPA |
| Vercel | Hosting/compute | Transient | Region choice | ⚖ DPA |
| OpenAI | AI responses | Authorised context + conversation snippets | International (US) | **Approved by Paloma 2026-12-17 for synthetic/fictional data only (dev/test)**, enforced by `AI_DATA_SCOPE=synthetic` (only playground runs and sandbox-channel conversations reach an external provider). ⚖ DPA, retention settings and legal review required before real client data |
| Meta (WhatsApp/Instagram) | Messaging | Messages | International | Client already uses the platform; Meta terms |
| LY Corporation (LINE) | Messaging | Messages | JP | LINE terms |
| Stripe | SaaS billing | Professional billing data | International | DPA |
| Resend | Email | Professional email | International | DPA |
| Sentry | Error tracking | Scrubbed metadata | International | DPA, PII scrubbing |

APPI: provision to third parties in foreign countries generally requires consent or equivalent-measures + information
disclosure ⚖. LGPD: international transfer requires a legal mechanism (e.g. standard contractual clauses per ANPD
regulation) ⚖.

## 4. Consent model

`consent_records` (append-only) per subject and purpose:
- `messaging_transactional` — confirmations/reminders (legal basis may be contract performance rather than consent ⚖).
- `messaging_marketing` — maintenance reminders/follow-ups if classified promotional → explicit opt-in.
- `ai_processing` — AI handling of the client's messages ⚖ (disclosure at minimum; consent may be required in JP context).
- `photo_storage`, `sensitive_data`, `cross_border_transfer`.
Opt-out keywords per locale (e.g. "PARAR", "停止") handled by the policy engine.

## 5. Data subject rights workflows

| Right | Flow | SLA (proposed, ⚖) |
|---|---|---|
| Access/export | Professional triggers export for a client → JSON + media zip in private bucket → signed link | 15 days (LGPD) |
| Correction | Edit in CRM; audited | — |
| Deletion | Hard-delete client, identities, memory, media; redact message bodies; anonymise appointments for finance aggregates | 15 days |
| Professional account deletion | 30-day grace → hard delete; billing/tax records retained as required ⚖ | |

## 6. Transparency

- Public Privacy Policy + Terms (pt-BR, ja-JP), versioned in `legal_documents`, acceptance recorded.
- Template client notice for professionals ("this business uses a virtual assistant…").
- AI disclosure in first message of new conversations (configurable wording) ⚖.

## 7. Items requiring legal validation (⚖ list)

> **Phase 4 notes (2026-12-17), for the legal review — not a compliance claim.**
> - Consent is recorded by the professional (`professional_attested`); whether an attested record is enough evidence
>   in BR/JP is ⚖. Channel and form sources arrive in Phase 5.
> - Health/allergy text (D-10) is stored only as `restricted` memory, needs a `sensitive_data` consent record, is
>   never selected for the AI, and every reveal is written to `audit_logs`. Whether to support it at all stays ⚖ 3.
> - Client export is a JSON download of one client (includes restricted text, audited). Erasure deletes memory,
>   consents, identities and duplicate dismissals; when appointments or merge history must be kept, the client row is
>   anonymised instead. Retention of anonymised appointment rows is ⚖ 5.
> - A merge is reversible for 30 days; the snapshot keeps only ids, not personal data.

> **Phase 7 (automations), 2026-12-18 — flagged for legal review (⚖ 2):**
> - Transactional automations (confirmation, reminders, attendance, rescheduled, cancelled) are sent **unless the
>   client withdrew** `messaging_transactional` (assumes contract performance as legal basis ⚖ 2). The follow-up is
>   treated the same way; the maintenance reminder is treated as **marketing** and needs a `messaging_marketing` opt-in.
>   Follow-up and maintenance are **off by default**.
> - Opt-out per channel identity: LINE unfollow, or a whole message "stop/parar/sair/配信停止/停止" (lifted by
>   "start/voltar/配信再開/再開" or a new LINE follow). Keyword list and wording need native/legal review.
> - Execution logs keep codes only (no message text), 180 days; message texts live in `messages` like any other.

1. Controller/processor allocation and DPA text (BR + JP).
2. Legal basis for transactional reminders vs. consent.
3. Handling of health-related information (allergies) and whether to support it at all in MVP.
4. International transfers (OpenAI, Sentry, Stripe, Supabase region).
5. Retention periods (messages, audit logs, billing, AI logs).
6. AI disclosure obligations and wording in both markets.
7. Breach notification procedures/timelines (ANPD, PPC).
8. Minimum age / minors as clients.
9. Photos containing faces.
10. Tax-record retention for SaaS invoices (BR NF-e/NFS-e implications of selling to Brazilian professionals; JP invoice system — qualified invoice issuer).
