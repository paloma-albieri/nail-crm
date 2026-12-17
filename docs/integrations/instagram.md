# Instagram Direct (Instagram API with Instagram Login) — Setup

Validated against Meta docs on 2026-12-17; re-validate at Phase 5.

## Requirements
1. Same Meta app as WhatsApp (or a dedicated one) with Instagram product, Instagram Login configured.
2. Permissions: `instagram_business_basic`, `instagram_business_manage_messages`.
3. **Advanced Access via App Review** (mandatory to serve professionals' accounts that the app doesn't own) + Business Verification.
4. Webhook `https://<domain>/api/webhooks/instagram`, subscribe to `messages` (and `messaging_seen`, as needed).
5. Per professional: Instagram **professional** (Business or Creator) account; she logs in via OAuth; must allow
   "connected tools" message access in Instagram settings (validate current setting name).

## Limitations that shape the product
- The business can reply only after the client messaged first; 24 h window; Human Agent tag extends to 7 days only for
  human replies.
- **No proactive reminders on Instagram** → automations fall back to verified WhatsApp/LINE identities or notify the
  professional.
- Text ≤ 1000 bytes; images ≤ 8 MB.

## Dev/testing
Test users with roles on the app and the professional account (Standard Access).
