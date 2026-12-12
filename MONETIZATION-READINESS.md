# Christmas Kingdom — Monetization Readiness

Date: 2026-12-12. Method: code and grep verification across server/src, client/src, schema, and monetization documents. **Real-money revenue is $0. No simulated transaction is reported as revenue anywhere in this document.**

## What exists in code (verified)

### SNOW GOLD cosmetic store — real
- 19 built-in cosmetics (game.ts:777-805): outfits, pets, mount appearances, housing, character items, bundles. Prices 450–2,600 SNOW GOLD. Comment at game.ts:774: "SNOW GOLD; 0 = earnable only, never sold."
- 2 earnable-only items (Starlight Outfit, Gift Hunt Reindeer); buy path rejects price ≤ 0 (actions.ts:4097).
- Buy/equip/unequip server-validated: server-side price, duplicate-ownership rejection, bundle grants, purchase rows with currency hardcoded SNOW_GOLD (actions.ts:4079-4132, schema.ts:250), audit-logged, admin reversal exists.
- Staff custom cosmetics (actions.ts:4708-4722), SNOW GOLD only. Equipped items grant no stats — cosmetic only, no pay-to-win.
- Gap: outfit color and pet kind render in world (WorldCanvas.tsx:701-702); halo/crown/mount/housing equipped cosmetics are **not drawn**. Fix before selling those categories for real money.

### Marketplace fee — real
Default 5%, admin range 0–25% (actions.ts:249). Fee burned on sale, seller receives price − fee (actions.ts:2773-2785). Reversal refunds buyer in full and re-mints the burned fee, correctly restoring circulation (actions.ts:4833-4844).

### Sponsorship tracking — real, with a High-severity flaw
CRUD, impressions (unique sponsor+player+day), verified payment recording with amount + reference + confirmation (actions.ts:4749-4791, 4159-4172). **Flaw:** payments are irreversible. No status/test flag (schema.ts:366-374), no delete/edit/reverse action, no duplicate-reference check. Deleting a sponsor orphans its payments, which still sum into verified revenue (actions.ts:1444-1445, 4765-4768). One mistaken or test entry in production permanently inflates reported revenue. Production is currently clean ($0, no payments recorded); QA payments were sandbox-only per reports. Fix before recording any real sponsor: status column (verified/reversed/test), confirm-gated reversal, duplicate-reference check, sponsor-delete guard. Safe now (additive).

### Payment-readiness reporting — text only
Static admin block: provider "none (not activated)", candidates Razorpay/Cashfree/PayU, activation needs owner approval, business KYC, GST and compliance review, revenue "$0 until a provider transaction is verified" (actions.ts:1762-1767). No config, keys, or SDK. Exactly as documented.

## What does not exist (grep-verified absent)

No payment provider, checkout, webhook, chargeback handling, entitlement system, membership, season pass, supporter pack, real-money refund path, product catalog, orders, expenses, or P&L. Grep over server/src + client/src: stripe 1 hit ("striped awning" comment), paypal/webhook/checkout/chargeback/entitlement/season pass/supporter pack 0 hits, membership 3 hits (guild only), refund 6 hits (SNOW GOLD reversals + terms text). Schema has 41 tables; none is products/orders/payment_events/entitlements/memberships/season_passes/expenses. All of it is design-only in MONETIZATION-PLAN.md §4 (Premium Phase 6, not built).

## Revenue computation

Revenue sums all sponsor_payments by currency in three places (actions.ts:1064-1072, 1444-1476, 1337-1344, 1504). With zero production payments, every surface correctly shows $0 or the verified-only note. Two defects: public status hardcodes "$0" even if a payment existed (actions.ts:362), and the irreversible-payment flaw above. Gross/refunds/provider-fees/net/expenses/profit do not exist in code (grep: zero hits) — correct for $0 reality, all Phase 6/8 build.

## SNOW GOLD separation

SNOW GOLD is internal only: not crypto, not redeemable cash, not an investment. Single gainGold gateway with never-negative guard and balance-after ledger (actions.ts:210-219). Issuance and sinks are real (quests, combat, events, daily, boss, dungeon, arena, NPC sell-back; sinks: cosmetics, NPC buys, inn, workshop, fee burn). Weaknesses: ledger kinds only earn/spend, so grants/refunds/transfers pollute earned metrics (Premium Phase 7 fix, backup-gated); dynamic pricing parses demand from ledger note strings (fragile); abuse detection is report-only with no automatic action; reward cap covers only season-scaled event rewards.

## Readiness checklist

| Item | State |
|---|---|
| Cosmetic-only, no pay-to-win/gambling/loot boxes | Done, enforced in code |
| Earnable-only items protected from sale | Done (actions.ts:4097) |
| SNOW GOLD store, purchase history, admin reversal | Done |
| Marketplace fee, burn, reversal | Done |
| Sponsorship CRUD/impressions/payment recording | Done, but irreversible — fix first |
| Revenue surfaces show $0 / verified-only | Done except public-status hardcode |
| Equipped cosmetics visible in world | Partial: outfit/pet yes; halo/crown/mount/housing no |
| Provider chosen, KYC, GST, terms, refund policy | Not started — owner decision |
| Real-money product catalog, orders, checkout | Design only |
| Verified webhooks, idempotent entitlements | Design only |
| Memberships / season pass / supporter packs | Design only |
| Refund/chargeback recording, fees, expenses, P&L | Not built |
| Sandbox end-to-end payment test | Impossible until provider configured |
| Verified production backup before migration phases | Missing — owner action, gates Phase 6 tables |
| Core game free, no essential gameplay behind payment | Held by design; must hold in Phase 6 |

## Verdict

Monetization today is an honest SNOW GOLD cosmetic store plus sponsor bookkeeping, with $0 real revenue and no payment rails — exactly as documented, no simulated revenue. Before any real money: fix sponsor-payment reversibility, render all equipped cosmetic categories, create the verified backup, then owner decisions on provider/KYC/GST/terms. Do not activate payments without owner-configured provider and explicit approval. No hardcoded keys, no fake confirmations, no automatic charges.
