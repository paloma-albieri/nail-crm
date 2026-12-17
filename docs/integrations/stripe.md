# Stripe Billing — Setup (Phase 8)

## Open question (D-04): which legal entity sells the SaaS?
Stripe accounts belong to a legal entity in one country. Selling to professionals in **Japan (JPY)** and **Brazil (BRL)**:
- A Japanese entity can charge JPY cards and may present prices in BRL (multi-currency) — Brazilian cards abroad incur
  IOF/cross-border friction; Pix recurring via Stripe has country restrictions.
- A Brazilian entity can use local methods (cards, Pix — Stripe added Pix recurring support in 2026) but tax/invoicing
  (NFS-e) obligations apply.
- Two entities/accounts (one per market) is the cleanest commercially but the heaviest operationally.
→ Requires business + tax advice. Billing module is designed provider-agnostic (`BillingProvider` interface) and
supports **multiple provider accounts** keyed by market.

## Setup steps (once D-04 is decided)
1. Stripe account(s), KYC, tax settings (Stripe Tax evaluation).
2. Products/prices created from the DB plan catalogue by a sync script (DB is source of truth for what we sell;
   Stripe ids stored in `plan_prices.provider_price_id`).
3. Customer portal configuration; webhook endpoint `/api/webhooks/stripe` with events: `checkout.session.completed`,
   `customer.subscription.created|updated|deleted`, `invoice.paid`, `invoice.payment_failed`.
4. Test mode only until pricing is commercially approved.
