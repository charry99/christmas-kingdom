# Economy Validation — SNOW GOLD

Date: 2026-12-12 · SNOW GOLD is in-game coin only (no cash/crypto value).

## Controls verified in code

- Single currency gateway (`gainGold`): refuses negative balances, writes a
  ledger row with balance-after for every movement.
- Once-only rewards: unique (account, claim_key) inserted before payout;
  all mutations serialized (`exclusive()`), so concurrent claims cannot
  double-pay; client idempotency keys + server processed-request dedupe.
- Marketplace: server-validated listings/prices, fee burned (default 5%),
  completed/reversed transaction records; staff reversal needs permission
  + confirmation and is audit-logged. Cosmetic purchases recorded and
  reversible the same way. Refunds of real money: none possible — payments
  disabled, nothing sold (see OPERATING-COST-REPORT.md).
- Inflation controls: reward caps/cooldowns, scaled rewards with a hard cap,
  marketplace/trade fees burned, dynamic NPC prices bounded by config.
- Suspicious-activity signals: large credits, high 24h inflow, many claims,
  repeated marketplace pairs, admin-denied attempts (Live Ops risk alerts
  with evidence; no automatic punishment).

## Live checks available

Admin → Release Gate recomputes: circulation, earned/spent totals, 7-day net
and inflation %, ledger rows, duplicate claim keys, marketplace
completed/reversed/volume/fees, cosmetic purchases/reversals — plus the full
integrity report (ledger-vs-balance reconciliation per hero, negative
balances, orphan characters/guild members, invalid listings, sponsor-payment
orphans). Any integrity failure makes the gate BLOCKED.

## Current recorded state (2026-12-12 audit counts)

1 account, 1 hero, 10 ledger rows, 0 marketplace transactions, 0 listings.
Circulation/earned/spent and the integrity verdict must be read live in
Admin → Release Gate (staff login required; not measurable from the build
sandbox without owner credentials, so no numbers are invented here).
With one hero there is no meaningful inflation/market signal yet — economy
validation at scale requires the human-tester cohort trading and claiming,
then re-checking duplicate-claim and reconciliation results.
