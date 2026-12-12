# Marketplace Security — Report (Beta 0.16.0, 2026-12-12)

## Existing item marketplace (reused, unchanged rules)
Escrow by removing the item from the seller's inventory on list, 10 active
listings, 7-day expiry sweep, price cap `max(500, merchant sell × qty × 20)`,
fee from `economyConfig` (default 5%, max 25%) burned, `market_transactions`
rows, audit log, idempotency + in-flight double-tap guard.

## New: cosmetic trading (Ecosystem → Market)
Architecture supports secure ownership, so cosmetic trading shipped with:
- **Server-side ownership verification**: the cosmetic must be in the
  seller's collection at list time; it is removed (escrowed) and unequipped
  server-side. Cancel/expiry (7 days, swept on marketplace actions) returns
  it. Buyers cannot buy their own listing or an already-owned cosmetic.
- **Verified provenance**: only cosmetics with a completed store purchase
  of the cosmetic itself or a bundle containing it, or a prior verified
  cosmetic marketplace purchase, can be listed.
- **Untradeable by design**: earnable, membership, season and supporter
  cosmetics (price 0 / earnable flag) and bundles can never trade — bundle
  parts trade individually if they have provenance.
- **Anti-manipulation bounds**: price 50 … `max(1000, store price × 3)`,
  max 5 active cosmetic listings per seller, store price shown beside
  every listing.
- **Transparent fee**: the configured fee % is disclosed before listing and
  buying (fee + seller-receives shown per listing); fee is burned, seller
  paid through the ledger, sale recorded in `market_transactions`.
- **SNOW GOLD only. No real-money cash-out or asset transfer exists**;
  either would require separate legal + security approval.

## Moderation & anti-fraud
- Players report item or cosmetic listings (reason + detail; duplicate open
  reports prevented; own listings cannot be reported). Reports never
  auto-punish.
- Staff (`reports_manage`): resolve/dismiss reports; remove item/cosmetic
  listings as a **confirmed destructive action** that returns the escrowed
  item/cosmetic to the seller and resolves open reports — audit-logged,
  seller security-event recorded for cosmetic removals.
- Existing signals remain: suspicious-activity panel (large credits, claim
  bursts, repeated marketplace pairs/wash-trading), rate limits,
  idempotency keys, two-person approval for sensitive admin actions.
- **Transaction history**: players see their own buys/sales (item +
  cosmetic, fee, counterparty hero, status) and their report outcomes.

## Known limits (honest)
- Expiry sweep runs on marketplace actions, not on read (no background
  scheduler in this runtime) — expired listings stop displaying by expiry
  time and escrow returns on the next marketplace action.
- Cosmetic escrow history is bounded/pruned settings JSON until the
  verified-backup gate allows a migration to dedicated tables.
