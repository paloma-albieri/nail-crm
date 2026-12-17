# LINE Messaging API — Setup

Validated against LINE Developers docs on 2026-12-17 (re-checked at Phase 5 start).

**Implemented (Phase 5):** the professional pastes the **Channel secret** and a **long-lived channel access token**;
Nail CRM checks the token with `GET /v2/bot/info` (its `userId` is the webhook `destination`), stores both encrypted
and shows the webhook URL. Pushes use `X-Line-Retry-Key` (idempotent retries). Stateless tokens remain a later option.

## Model (MVP)
Each professional owns a **LINE Official Account** and enables the **Messaging API** channel in LINE Developers.
In Nail CRM she pastes **Channel ID, Channel secret and a long-lived channel access token** (or we issue stateless /
v2.1 tokens from a channel assertion key — choose at Phase 5 after checking current recommendation). We store them
encrypted and show her the webhook URL `https://<domain>/api/webhooks/line/{connectionId}` to paste in the console,
with "Use webhook" on and auto-reply messages off.

Alternative to evaluate (P1): LINE partner/technology programmes that allow provisioning on behalf of shops.

## Pricing impact (Japan, excl. tax)
- Reply messages: free (do not count).
- Push messages (reminders): count toward the OA plan — Communication 200/month free; Light ¥5,000 = 5,000;
  Standard ¥15,000 = 30,000 (+ up to ¥3 each extra). Over limit → send error.
- Nail CRM shows remaining quota and warns the professional; reminders that fail for quota → `failed` + notification.

## Notes
- Signature header `x-line-signature` (HMAC-SHA256, base64, channel secret).
- Reply tokens are short-lived and single-use → the AI should reply quickly; if expired, fall back to push (quota).
- `follow`/`unfollow` events update consent/opt-out.
- LINE availability outside Japan (e.g. Brazil) is limited; LINE is primarily for JP workspaces.
