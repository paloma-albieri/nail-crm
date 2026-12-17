# API Contracts

Status: Proposed (Phase 0). Contracts are defined as **Zod schemas** in `src/modules/<m>/schemas.ts`; this document
is the human-readable index. Types are generated from Zod (`z.infer`) and shared by UI, server and tests.

## 1. Conventions

- Internal mutations from the UI: **Server Actions** returning `ActionResult<T>`.
- Machine endpoints (webhooks, workers, health, future public API): **Route Handlers** under `/api`.
- Result envelope:
  ```ts
  type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string; fieldErrors?: Record<string,string[]>; retryable: boolean } };
  ```
- Error codes (stable, translated in UI): `UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, VALIDATION_FAILED, CONFLICT,
  VERSION_CONFLICT, SLOT_UNAVAILABLE, INVALID_TRANSITION, ENTITLEMENT_REQUIRED, QUOTA_EXCEEDED, RATE_LIMITED,
  PROVIDER_UNAVAILABLE, POLICY_BLOCKED, INTERNAL`.
- Mutations that may be retried accept `idempotencyKey: string (uuid)`. Optimistic concurrency via `expectedVersion`.
- Dates: ISO-8601 UTC strings on the wire; local dates as `YYYY-MM-DD` + workspace timezone.
- Money: `{ amountMinor: number (int), currency: 'JPY'|'BRL' }`.
- Workspace is **never** a parameter of user-facing actions; it is resolved from the session's active workspace
  (cookie with workspace id validated against membership on every request).

## 2. Route Handlers

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | none | liveness (no secrets) |
| GET | `/api/health/ready` | `CRON_SECRET` | DB + provider config readiness |
| GET/POST | `/api/webhooks/whatsapp` | Meta verify token / `X-Hub-Signature-256` | challenge + events |
| GET/POST | `/api/webhooks/instagram` | Meta verify token / signature | challenge + events |
| POST | `/api/webhooks/line/[connectionId]` | `x-line-signature` with that connection's secret | events |
| POST | `/api/webhooks/stripe` | `Stripe-Signature` | billing events |
| POST | `/api/workers/inbound` | HMAC `WORKER_SHARED_SECRET` | process webhook_events |
| POST | `/api/workers/outbound` | HMAC | send outbound jobs |
| POST | `/api/workers/notifications` | HMAC | run due notification jobs |
| POST | `/api/workers/ai` | HMAC | run queued AI turns |
| POST | `/api/workers/maintenance` | HMAC | expire holds, purge retention, health checks |
| GET | `/api/oauth/meta/callback` | state + PKCE | embedded signup / IG login callback |
| GET | `/api/privacy/exports/[id]` | session + owner | signed URL redirect to export |

Webhook handlers: read raw body, verify, persist, 200 within < 1 s, never run business logic inline.

## 3. Server Actions (by module)

### workspaces / onboarding
- `createWorkspace({ name, countryCode, locale, currency, timezone, acceptedLegalDocIds[] }) → Workspace`
- `updateBusinessSettings(Partial<BusinessSettingsInput> & { expectedVersion })`
- `completeOnboardingStep({ step: OnboardingStep, data })` / `getOnboardingState()`

### services
- `upsertServiceCategory`, `upsertService({ id?, categoryId, name: LocalizedText, description?, price?: Money, durationMinutes, bufferMinutes, maintenanceIntervalDays?, requiresManualQuote, isActive })`
- `upsertAddon`, `setServiceAddons({ serviceId, addonIds[] })`, `archiveService({ id })`

### scheduling
- `getAvailableSlots({ clientId?, serviceIds[], addonIds[], from: LocalDate, to: LocalDate, limit? }) → Slot[]`
- `quoteAppointment({ clientId?, serviceIds[], addonIds[] }) → { durationBreakdown, price: Money | null, isEstimate, requiresManualQuote }`
- `createAppointment({ clientId, serviceIds[], addonIds[], startAt, status?: 'confirmed'|'pending_approval', notes?, idempotencyKey })`
- `rescheduleAppointment({ appointmentId, newStartAt, expectedVersion, idempotencyKey })`
- `cancelAppointment({ appointmentId, reason, expectedVersion, idempotencyKey })`
- `approveAppointment / rejectAppointment({ appointmentId, expectedVersion })`
- `completeAppointment / markNoShow({ appointmentId, expectedVersion })`
- `upsertAvailabilityRules({ rules[] })`, `createCalendarBlock({ kind, start, end, reason? })`, `deleteCalendarBlock({ id })`

### clients / memory
- `createClient`, `updateClient`, `searchClients({ q, limit, cursor })`
- `listDuplicateSuggestions()`, `mergeClients({ sourceId, targetId, expectedVersions })`, `revertMerge({ mergeEventId })`
- `linkIdentity({ clientId, identityId })` (sets `professional_verified`)
- `createMemory({ clientId, category, visibility, title, content, structuredValue? })`, `updateMemory`, `archiveMemory`
- `reviewMemorySuggestion({ memoryId, decision: 'approve'|'reject', edits? })`
- `uploadClientMedia` → signed upload URL; `getMediaUrl({ mediaId })` → short-lived signed URL

### inbox
- `listConversations({ status?, channel?, cursor })`, `getConversation({ id, cursor })`
- `sendManualMessage({ conversationId, text?, mediaId?, idempotencyKey })`
- `takeOverConversation({ conversationId, expectedVersion })`, `handBackToAi({ conversationId, expectedVersion })`, `pauseConversation`
- `markRead({ conversationId })`, `resolveConversation`, `archiveConversation`
- `sendAiDraft({ draftId, editedText? })`

### ai
- `getAiSettings()`, `saveAiDraftVersion(AiSettingsInput)`, `publishAiVersion({ versionId })`, `rollbackAiVersion({ versionId })`
- `setAiPermissions({ versionId, permissions: Record<AiAction, AiActionPermission> })`
- `resolveApprovalRequest({ id, decision, edits? })`
- `playgroundSend({ sessionId, message, personaId })`
- `upsertKnowledgeEntry`, `archiveKnowledgeEntry`

### automations
- `listAutomationRules()`, `updateAutomationRule({ key, enabled, timing, conditions })`, `upsertMessageTemplate(...)`

### finance
- `recordPayment({ appointmentId?, clientId?, amount: Money, method, paidOn, status })`, `recordExpense(...)`
- `getRevenueReport({ period: 'day'|'week'|'month', from, to })`

### billing
- `getEntitlements()`, `createCheckoutSession({ planPriceId })`, `createBillingPortalSession()`

### privacy
- `requestClientExport({ clientId })`, `requestClientDeletion({ clientId, confirmText })`, `recordConsent(...)`
- `requestAccountDeletion({ confirmText })`, `cancelAccountDeletion()`

### admin (platform_admin only)
- `adminListWorkspaces`, `adminGetUsage`, `adminSetPlanEntitlement`, `adminListAuditLogs`, `adminSystemHealth`
- `requestSupportAccess({ workspaceId, reason, scope })` (owner must grant)

## 4. Internal module interfaces (key)

```ts
// memory
buildAuthorizedClientContext(input: { workspaceId: string; clientId: string; conversationId: string; purpose: ContextPurpose }): Promise<AuthorizedClientContext>;
getOperationalRules(workspaceId: string, clientId: string): Promise<OperationalRule[]>;

// ai
resolveAiPermission(input: { workspaceId: string; action: AiAction; context: PermissionContext }): Promise<AiActionPermission>;

// messaging
evaluateMessagingPolicy(input: PolicyInput): Promise<PolicyDecision>;
enqueueOutbound(input: { workspaceId; conversationId; content; purpose; idempotencyKey }): Promise<OutboundJobRef>;

// billing
assertEntitled(workspaceId: string, key: EntitlementKey): Promise<void>;   // throws ENTITLEMENT_REQUIRED
recordUsage(e: { workspaceId; metric: UsageMetric; quantity: number; idempotencyKey: string }): Promise<void>;
```

## 5. Versioning

Internal contracts evolve with the code (single deploy). Webhook payload parsers are versioned per provider API version
(`META_GRAPH_API_VERSION`). A public API is out of MVP scope.
