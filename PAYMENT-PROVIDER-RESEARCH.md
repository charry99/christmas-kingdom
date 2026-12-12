# Payment Provider Research — India (2026-12-12)

**Status: research only. No provider is connected, no keys exist, live
payments are disabled, and nothing can be charged.** Owner approval is
required before connecting any provider.

**Honesty note:** this comparison was compiled from generally published
provider terms, not live quotes. Fees, settlement cycles and onboarding
requirements change and are often negotiated. Every figure below is
**indicative** and must be confirmed in writing from the provider before
signing. Do not budget on these numbers alone.

## What Christmas Kingdom needs
- INR pricing for Indian players first; UPI is essential, plus cards,
  netbanking and wallets. International cards are a later question.
- Hosted checkout / payment links so card details never touch the game
  (PCI burden stays with the provider; we store no card data, ever).
- Server-side order creation, signed webhooks, idempotency keys, refunds
  API, settlement reports that reconcile with our payment ledger
  (`server/src/launchops.ts`).
- Subscriptions/recurring mandates only if membership auto-renews; a
  one-time period purchase (30/365 days, no auto-renew) is simpler and is
  the current design.
- GST-compliant invoicing support and settlement to an Indian bank account
  in the business/owner name (KYC required).

## Shortlist (indicative standard terms — verify in writing)
| Provider | Typical domestic fee* | Settlement* | Strengths for this game | Watch-outs |
|---|---|---|---|---|
| Razorpay | ~2% + GST on fee (UPI often lower/negotiated) | T+2/T+3 business days | Mature UPI/cards/netbanking, subscriptions, payment links, good docs/webhooks, widely used by Indian indie devs | Standard pricing; gaming category review; chargeback fees |
| Cashfree Payments | ~1.75–1.95% + GST on fee (plan-dependent) | T+1/T+2 options | Competitive pricing, fast settlement options, UPI focus, payouts | Confirm gaming/digital-goods acceptance and refund timelines |
| PayU India | ~2% + GST on fee | T+2/T+3 | Long-standing, broad payment methods, EMI options | Older integration surface; confirm webhook/idempotency behaviour |
| Stripe (India) | ~2% + fixed fee international-style pricing | Varies | Excellent developer experience, webhooks, billing | India availability/onboarding has historically been invite/limited for some business types; INR/UPI coverage must be confirmed |
| PhonePe / Paytm gateways | Negotiated | Varies | Strong UPI/wallet reach | Confirm digital-goods/gaming acceptance, API quality, refund SLA |

\* Indicative only. Actual fees depend on volume, payment mix (UPI vs cards),
business category and negotiation. GST (18%) applies on the provider fee.

## Recommendation
Shortlist **Razorpay and Cashfree**; request written quotes from both for:
domestic UPI/cards/netbanking fees, international card fees, settlement
cycle, refund fees/timelines, chargeback fees, subscription/mandate support,
gaming/digital-goods category acceptance, and KYC documents for the owner's
business structure. Pick on total cost + settlement + support, not headline
rate. Keep the provider behind the existing abstraction
(`PaymentProvider` in `server/src/commercial.ts`) so switching stays cheap.

## Integration contract (already implemented, awaiting provider)
1. Server creates order from catalog price only (`createLedgerOrder`);
   client never sets amounts. Idempotency key per purchase intent.
2. Player pays on provider-hosted checkout. No card data in the game.
3. Provider webhook → verify HMAC signature (`verifyWebhookSignature`),
   verify amount/currency against the order, apply idempotently by event id
   (`applyPaymentEvent`). Mismatches never mark an order paid.
4. Entitlement granted only after verified `payment_succeeded`.
5. Refunds via provider API; webhook records full/partial refunds;
   purchase history shows status and refunded amount.
6. Daily reconciliation: provider settlement report vs ledger gross/fees/
   refunds per currency in Admin → Business.

## Activation gate (all required, in order)
Owner-approval checklist complete (Admin → Business) → provider KYC →
test-mode end-to-end (success, failure, refund, webhook redelivery,
amount-mismatch) → owner-set prices → legal pages live (terms, privacy,
refund/cancellation) → explicit owner sign-off → code change enabling
payments. Recording checklist items alone never enables payments.
