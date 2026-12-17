# Customer Memory Engine

Status: Proposed (Phase 0) · Phase: 4 (+ AI integration in 6) · Module: `src/modules/memory`
Core competitive asset. Not a free-text notes field.

## 1. Goals

1. Remember what matters about each client in a **structured, reviewable** way.
2. Feed **only authorised** memory to the AI, filtered in the backend before prompt construction.
3. Turn operational instructions into **machine rules** that the scheduling engine applies without the AI.
4. Let the AI **suggest**, never silently decide, new memories.

## 2. Single source of truth (ADR-0005)

`client_preferences`, `client_notes` and `client_memory_suggestions` from the original list are **not** separate tables.
All of them are rows in `client_memory`:

| Original concept | Representation in `client_memory` |
|---|---|
| Preference | `category ∈ *_preference`, `visibility = personalization`, `approval_status = approved` |
| Note by the professional | `source = professional`, `category = administrative_note` (or any), visibility chosen by her |
| Private observation | `visibility = private` |
| AI suggestion | `source = ai_suggestion`, `approval_status = pending`, `evidence_message_id` set |
| Operational instruction | `category = operational_instruction`, `visibility = operational`, `structured_value` = rule |

## 3. Table `client_memory`

| Column | Type | Notes |
|---|---|---|
| id, workspace_id, client_id | uuid | composite FK (workspace_id, client_id) |
| category | memory_category | 12 values |
| visibility | memory_visibility | personalization / operational / private / restricted |
| source | memory_source | professional / client / ai_suggestion / appointment_history |
| approval_status | memory_approval_status | pending / approved / rejected / archived |
| title | text (≤ 120) | |
| content | text (≤ 2,000) | |
| structured_value | jsonb null | validated by Zod schema per `type` |
| confidence | numeric(3,2) null | only for AI suggestions |
| locale | text null | language the memory was written in |
| evidence_message_id | uuid null | message that originated a suggestion |
| supersedes_id | uuid null | newer memory replacing an older one |
| created_by, reviewed_by | uuid null | |
| reviewed_at, last_confirmed_at, expires_at | timestamptz null | |
| created_at, updated_at | timestamptz | |

Check constraints:
- `source = 'ai_suggestion'` ⇒ `visibility in ('personalization','operational')` (AI never creates private/restricted).
- `approval_status = 'approved' and source = 'ai_suggestion'` ⇒ `reviewed_by is not null`.
- `category = 'operational_instruction'` and approved ⇒ `structured_value is not null`.

## 4. Visibility rules

| Visibility | Professional UI | AI context | Client-facing replies | Logs / external tools |
|---|---|---|---|---|
| personalization | ✔ | ✔ when relevant and consented | indirectly (personalised tone/suggestions) | ids only |
| operational | ✔ | only the **effect** (e.g. "needs professional review"), never raw text unless marked `ai_visible` | ✘ | ids only |
| private | ✔ (owner) | **✘ never** | ✘ | ✘ |
| restricted | ✔ owner, extra confirmation to view, access audited | ✘ by default; minimal flag only ("requires professional handling") | ✘ | ✘ |

## 5. Operational rules (`structured_value`)

Zod discriminated union, versioned (`schemaVersion: 1`):

```json
{ "type": "additional_appointment_duration", "minutes": 20, "appliesTo": { "serviceCodes": ["gel_maintenance"] } }
{ "type": "requires_addon", "addonCode": "gel_removal", "appliesTo": { "serviceCodes": ["gel_maintenance"] } }
{ "type": "requires_manual_approval", "reason": "complex_nail_art", "appliesTo": { "serviceCodes": ["nail_art"] } }
{ "type": "preferred_daypart", "dayparts": ["afternoon"] }
{ "type": "do_not_contact_proactively" }
```

`getOperationalRules(workspaceId, clientId)` returns approved, non-expired rules. The scheduling engine consumes them
in `calculateAppointmentDuration` and `createAppointment` (forcing `pending_approval` when a
`requires_manual_approval` rule matches). **No AI involved.**

Free-text operational instructions entered by the professional are parsed (optionally with AI help) into a proposed
`structured_value` that **she must confirm** before it becomes active.

## 6. Context builder

```ts
buildAuthorizedClientContext({ workspaceId, clientId, conversationId, purpose }): Promise<AuthorizedClientContext>
// purpose: 'reply_generation' | 'booking' | 'memory_suggestion' | 'playground'
```

Steps (all server-side, in order):
1. Validate the workspace and that `conversationId` belongs to it.
2. Validate the client identity: the conversation's `client_identity_id` must belong to `clientId` and be
   `channel_verified` or `professional_verified`. Cross-channel history only via a **verified** link.
3. Query with an explicit allowlist: `visibility in ('personalization','operational')`, `approval_status = 'approved'`,
   `expires_at is null or > now()`. Private and restricted rows are **never selected** (not filtered after fetching).
4. Restricted → replaced by a boolean `requiresProfessionalHandling` if any restricted row exists.
5. Consent: drop personalisation if client has withdrawn `ai_processing` consent; then AI is disabled for the client.
6. Relevance: rank by category vs. purpose and recency; cap at N items and M tokens (default 15 items / 800 tokens).
7. Map to a **typed DTO** (no raw rows) with stable ids for traceability.
8. Record which memory ids were included in `ai_runs.context_memory_ids` (audit).

Output (example):
```json
{ "client": { "displayName": "Mika", "preferredLocale": "ja-JP", "isReturning": true, "lastVisitOn": "2026-11-20" },
  "preferences": [{ "id": "…", "category": "shape_preference", "text": "Prefers almond shape" }],
  "operationalFlags": { "extraMinutes": 20, "requiresManualApproval": false, "requiresProfessionalHandling": false },
  "recentServices": [{ "service": "Gel maintenance", "on": "2026-11-20" }] }
```

## 7. AI-assisted learning

- Tool `suggest_client_memory` creates `pending` rows only, gated by `suggest_memory` permission.
- Prompt rules: one-off requests ("this time I want red") are **not** preferences; never infer health, religion,
  ethnicity, sexual life, political opinion or similar sensitive categories; include evidence message id + confidence.
- A server-side classifier rejects suggestions in `product_restriction` that mention health terms → routes to the
  professional as a notification instead (she decides if a restricted memory is warranted).
- Professional inbox of suggestions: approve / edit & approve / reject. Approving a contradicting preference
  archives the old one (`supersedes_id`).
- Stale preferences (> 12 months without `last_confirmed_at`) are surfaced for review, not auto-deleted.

## 8. Tests (mandatory)

- Private memory never present in the context DTO, the final prompt string, `ai_runs` stored input, or logs
  (property-based test with random memories + snapshot of serialized prompt).
- Restricted memory → only the boolean flag.
- Unverified cross-channel identity → no history from the other channel.
- Operational rule of +20 min changes `calculateAppointmentDuration` and the booked slot length.
- AI suggestion cannot be created as private/restricted or approved (DB check + RLS).
- Withdrawn consent → empty personalisation.
