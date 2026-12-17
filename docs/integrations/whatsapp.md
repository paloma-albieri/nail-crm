# WhatsApp Business Platform (Cloud API) — Setup

Validated against Meta docs on 2026-12-17; re-validate at Phase 5.

## Model
Each professional connects **her own** WhatsApp Business phone number to Nail CRM through **Embedded Signup**, with
Nail CRM acting as a Meta **Tech Provider** (ADR-0006). Messages are billed by Meta per template message.

## Requirements
1. Meta Business Portfolio for Nail CRM's company + **Business Verification** (legal entity documents).
2. Meta Developer app (type Business) with WhatsApp product.
3. Become a **Tech Provider** and complete **App Review** for `whatsapp_business_messaging`, `whatsapp_business_management`
   (and `business_management` if required) — needs screencast demo of the app.
4. Embedded Signup configuration id → `WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID`.
5. Webhook URL `https://<domain>/api/webhooks/whatsapp`, verify token, subscribe to `messages` field.
6. Per professional: phone number not in use by the WhatsApp consumer/Business app (or coexistence feature — validate),
   display name approval, payment method on her WABA **or** billed via Nail CRM (credit line) — **decision D-07**.
7. Message templates per locale (utility: confirmation, reminders; marketing: maintenance) submitted for approval.

## Policy notes
- 24 h customer service window; templates outside it; utility templates inside window free.
- AI must be task-specific (appointments/customer service) — general-purpose AI assistants are prohibited.
- Opt-in required for business-initiated messages; honour opt-outs.

## Dev/testing
Meta test phone number + test recipients in a test WABA; sandbox adapter otherwise.
