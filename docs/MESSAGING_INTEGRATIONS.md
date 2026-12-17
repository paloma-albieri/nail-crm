# Messaging Integrations — Omnichannel Gateway

Status: Proposed (Phase 0) · Phase: 5 · Modules: `src/modules/messaging`, `src/modules/inbox`, `src/integrations/{whatsapp,instagram,line,sandbox}`

> Facts about providers below were checked against official documentation on 2026-12-17 and **must be re-validated
> at the start of Phase 5** (APIs, versions, prices and policies change often). Never invent endpoints or permissions.

## 1. Adapter contract

```ts
interface MessagingProvider {
  readonly channel: ChannelType;
  verifyWebhook(req: RawWebhookRequest): Promise<boolean>;                 // signature on raw body
  handleVerificationChallenge?(req: RawWebhookRequest): Response | null;    // Meta GET hub.challenge
  normalizeIncomingEvent(payload: unknown): Promise<NormalizedMessageEvent[]>; // one webhook may contain many events
  sendMessage(req: OutboundMessageRequest): Promise<OutboundMessageResult>;
  getMessagingCapabilities(ctx: MessagingContext): Promise<MessagingCapabilities>;
  checkConnectionHealth(conn: ChannelConnection): Promise<ConnectionHealth>;
}

type NormalizedMessageEvent =
  | { kind: 'message'; externalEventId; externalMessageId; externalUserId; accountId; sentAt; content: NormalizedContent; profileName? }
  | { kind: 'status'; externalMessageId; status: 'sent'|'delivered'|'read'|'failed'; errorCode? }
  | { kind: 'follow' | 'unfollow' | 'opt_out' | 'opt_in'; externalUserId; accountId }
  | { kind: 'unsupported'; raw: unknown };

type MessagingCapabilities = {
  canSendFreeForm: boolean; freeFormWindowEndsAt: Date | null;
  canSendTemplate: boolean; templateCategoriesAllowed: ('utility'|'marketing'|'authentication')[];
  proactiveAllowed: boolean; remainingQuota: number | null; supportsImages: boolean; maxTextLength: number;
};
```

## 2. Provider facts (validated 2026-12-17)

> Phase 5 re-check (2026-12-17): LINE signature (`x-line-signature`, HMAC-SHA256 base64 of the raw UTF-8 body with the
> channel secret) and Meta signature (`X-Hub-Signature-256: sha256=<hex>`, app secret) confirmed; Instagram send
> endpoint `POST graph.instagram.com/v26.0/<IG_ID>/messages` with `instagram_business_basic` +
> `instagram_business_manage_messages`, 24 h window, text ≤ 1000 bytes. Instagram webhook payload shape and the
> WhatsApp Graph version must still be confirmed with a real test app (P5-08).

### WhatsApp Business Platform (Cloud API)
- Pricing is **per message** (since 2025-07-01); only **template** messages are charged, by category
  (marketing / utility / authentication) and recipient country. Non-template messages are free but only inside the
  **24 h customer service window** opened by a client message. **Utility templates inside an open window are free.**
- Brazil billing currency migration to BRL effective 2026-07-01.
- Outside the window only pre-approved **templates** can be sent → reminders = utility templates; maintenance reminders
  and re-engagement may be classified **marketing** by Meta (cost + opt-in implications).
- Policy: since 2026-01-15, **general-purpose AI chatbots are prohibited**; task-oriented business assistants
  (appointments, customer service) are allowed → AI scope restricted to the business; handoff to human available.
- Onboarding of each professional's number: **Embedded Signup** as a Meta **Tech Provider** (requires Meta Business
  Verification, App Review for `whatsapp_business_messaging` and `whatsapp_business_management`). To validate in Phase 5.
- Webhook signature: `X-Hub-Signature-256` (HMAC-SHA256 of raw body with app secret).

### Instagram (Instagram API with Instagram Login)
- Requires Instagram **professional** account; permissions `instagram_business_basic`,
  `instagram_business_manage_messages`. **Advanced Access** (App Review) needed for accounts the app does not own →
  mandatory for a public SaaS.
- The business can only message a user **after the user messaged first**. Standard window **24 h**; **Human Agent tag**
  allows replies up to **7 days** only for human-written replies (not AI, not automation).
- → **No proactive reminders on Instagram** outside the window. Automations must fall back to another verified channel
  or notify the professional (see AUTOMATION_ENGINE §5).
- Message types: text (≤ 1000 bytes), images (≤ 8 MB), links, etc.

### LINE Messaging API
- **Reply messages** (using the webhook reply token) do **not** count toward quota; **push** messages do.
- Japan plans (excl. tax): Communication free 200 msgs/month; Light ¥5,000 / 5,000; Standard ¥15,000 / 30,000 (+ up to ¥3
  per extra). Over-limit push → error, not sent. Counted per recipient.
- Each professional owns a LINE Official Account + Messaging API channel (in LINE Developers). We store channel secret
  and channel access token **encrypted** per `channel_connection`. Webhook signature: `x-line-signature`
  (HMAC-SHA256 base64 with channel secret).
- Reminders are push messages → consume the **professional's** LINE quota (show remaining quota in the UI).

## 3. Messaging Policy Engine

`evaluateMessagingPolicy({ conversation | clientId, purpose, contentKind, channel? }) → Decision`

Purposes: `reply` (answer to client), `transactional_proactive` (confirmation, reminder, attendance),
`followup` (post-appointment), `marketing` (maintenance reminder may be classified here per provider).

| Check | WhatsApp | Instagram | LINE |
|---|---|---|---|
| Connection connected & healthy | required | required | required |
| Free-form allowed | inside 24 h window | inside 24 h window (7 d human agent tag for human replies only) | always (reply token or push) |
| Outside window | approved template of right category | **not allowed** | push allowed (quota) |
| Consent | transactional: implied by booking (validate legally); marketing: explicit opt-in | — (no proactive) | follow status; marketing: opt-in |
| Quota / cost | template cost estimate → usage_events | n/a | remaining push quota |
| Client opted out | block | block | unfollowed → block |
| Plan entitlement | channel included in plan | same | same |

Decision: `{ allowed: true, mode: 'free_form' | 'template' | 'push', templateKey? } | { allowed: false, reason, fallback? }`.

**Fallback channel**: only if (a) another `client_identity` for the same client is **verified**, (b) that channel's
policy allows, (c) the client has not opted out there. Otherwise `skipped` + professional notified ("send manually").

## 4. Pipeline guarantees

| Requirement | Implementation |
|---|---|
| Signature verification | Raw body read before JSON parse; constant-time compare; invalid → 401 + `security_events` |
| Persistence | `webhook_events` insert before 200 |
| Deduplication | unique `(provider, external_event_id)`; messages unique `(channel_connection_id, provider_message_id)` |
| Idempotency | outbound jobs unique `(workspace_id, idempotency_key)`; AI replies keyed by `ai_run_id` |
| Retries | exponential backoff with jitter: 1m, 5m, 15m, 1h, 6h; max 5 attempts; then `dead_letter` |
| Rate limiting | per channel connection token bucket in Postgres; respect provider 429 + `Retry-After` |
| Dead-letter | status `dead_letter` + inbox failure badge + professional notification + admin metric |
| Async processing | webhook returns fast; workers process |
| Credential encryption | AES-256-GCM envelope encryption, key from env (`CREDENTIALS_ENCRYPTION_KEY`) with key id for rotation (ADR-0008) |
| Integration status | `connection_status` + periodic health check + `channel.status_changed` events |
| Reconciliation | WhatsApp/IG status webhooks update delivery; LINE has no delivery receipts → `sent` final |

## 5. Identity resolution (inbound)

1. Find `client_identities` by `(channel_connection_id, external_user_id)`.
2. If missing → create **new client** (name from provider profile if available) + identity `channel_verified`.
3. Never auto-merge by name. If phone (WhatsApp) matches an existing client's `phone_e164` → create a
   **duplicate suggestion** for the professional, do not merge.
4. Cross-channel history is available to the AI only after the professional confirms the link
   (`professional_verified`).

## 6. Sandbox

`channel = 'sandbox'` adapter, enabled only when `MESSAGING_SANDBOX_ENABLED=true` (forced `false` in production by
config validation). UI shows a persistent "Sandbox" badge. Lets developers and the playground simulate inbound/outbound
messages end-to-end without any provider.

## 7. Contract tests

Recorded, anonymised fixture payloads per provider (from official docs examples) → tests for signature verification,
normalisation (text, image, status, follow/unfollow, unsupported), batching (multiple entries per webhook), and error
mapping. No real tokens in fixtures.

## 8. External setup

See `docs/integrations/whatsapp.md`, `instagram.md`, `line.md`.
