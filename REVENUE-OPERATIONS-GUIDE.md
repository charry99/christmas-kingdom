# Revenue Operations Guide (Beta 0.15.0, 2026-12-12)

## Current verified position
- Real-money revenue: **$0**. No provider connected, nothing on sale,
  no orders exist. Membership/season holders are staff test grants (0 sold).
- Sponsorship revenue: only staff-recorded, verified sponsor payments count;
  sponsors display only with an approved agreement, active status, in-window.
- SNOW GOLD cosmetic sales are reported separately and never added to
  real-money revenue. No guaranteed profit is claimed anywhere.

## Where to look (Admin → Business, economy/commercial roles)
- **Revenue by category** per currency: cosmetic sales, membership,
  season pass, sponsorship; gross, refunds, payment fees, operating
  expenses, net profit; paid/refunded order counts; ledger size.
- **Real-money finances**: same totals with definitions and honest notes.
- **Public launch readiness**: controlled/payments verdicts, owner-approval
  checklist (Super Admin records), acquisition funnel.
- Operating expenses: record real bills only (category, amount, currency,
  note/invoice). $0 recorded does not prove hosting/domain/support are free.

## Definitions (server/src/launchops.ts `revenueBreakdown`)
- Gross = verified paid orders (by category) + verified sponsorship
  payments, per currency. Failed/cancelled/created orders never count.
- Refunds = refunded amounts recorded from verified refund webhooks
  (full or partial). Fees = provider fees recorded on paid orders.
- Net profit = gross − refunds − fees − operating expenses, per currency.
  Currencies are never mixed or converted without a recorded rate.
- SNOW GOLD: internal only; excluded from every figure above.

## Order lifecycle (when payments are eventually enabled)
created → paid (verified webhook, amount/currency match) → refunded /
partially_refunded (verified refund webhook); created → failed/cancelled.
Idempotency: order idempotency keys prevent duplicate orders; webhook event
ids prevent double-applying redeliveries. Amount mismatches never mark paid.

## Daily/weekly operations (post-activation)
1. Reconcile provider settlement report vs Admin → Business (gross, fees,
   refunds, net) per currency; investigate any difference before payout.
2. Review refund/chargeback queue and support tickets (purchase dispute /
   refund request categories); respond within published SLA.
3. Record operating expenses as bills arrive; review net by currency weekly.
4. Watch Live Ops risk alerts (abnormal transactions, duplicate rewards,
   marketplace outliers, referral abuse); no automatic punishment.
5. Backups: scheduled/manual verified backups; restore-test regularly.

## Refund operations
Player requests via support ticket → staff verify order in purchase history
→ provider refund API → webhook records refund → entitlement handling per
published policy (membership time already used, cosmetic removal rules must
be in the policy before activation) → player sees refund on their order.
SNOW GOLD purchases: staff reversal refunds gold and removes the cosmetic.

## Storage note
Payment ledger + owner approval live in bounded settings JSON this phase
(no migration while verified backup is pending). Dedicated tables
(orders/transactions/refunds) are gated on verified backup + migration;
the pure ledger logic and tests carry over unchanged.
