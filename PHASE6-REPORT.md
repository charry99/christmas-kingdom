# Christmas Kingdom — Phase 6 Report
## Christmas Economy, Events and Rewards Engine

Date: 2026-12-12. Built incrementally on the existing game; nothing rebuilt,
no existing functionality removed, all prior accounts/heroes/economy preserved.
Zero upfront cost maintained. No gambling, no paid-entry competitions, no
pay-to-win, no misleading earning claims. Core gameplay remains free.

## Audit first
Existing foundations reused: server-authoritative actions with serialized
mutations (`exclusive()`), rate limiting, session auth, request-id idempotency
(`processed_requests`), SNOW GOLD ledger (`gainGold`), daily gift, legacy
event milestones, achievements, quest rewards, marketplace list/cancel/buy,
cooperative workshop project, arena, co-op bosses, admin overview/event
switches/grants/roles/moderation/backup export. Phase 6 added the missing
economy/event/reward/monetization layer on top.

## 1. Economy engine
- **Ledger:** every SNOW GOLD movement writes a ledger row with balance-after;
  players see their last 30 entries (Economy tab), admins see the global ledger.
- **Circulation analytics:** total circulation, hero count, average/median
  balance, earned/spent/net for 7 and 30 days, transaction count.
- **Inflation monitoring:** 7-day net issuance as % of circulation.
- **NPC pricing (dynamic):** merchant buy prices react to real last-7-day
  demand (up to +30%) and marketplace supply (down to −10%), scaled by an
  admin NPC-price multiplier (50–200%, default 100%). Merchant sell (buy-back)
  prices fall up to −30% under heavy selling. Prices shown with base/demand/
  supply in the Shop tab; charged price explained in the result message.
- **Marketplace:** player-set prices; configurable fee (default 5%, admin
  range 0–25%) is burned on sale, seller receives price − fee. Every sale is
  recorded in `market_transactions`. Supply/demand summary (listings, average
  price, NPC sell price, 7-day demand) shown in the Economy tab.
- **Anti-duplication:** serialized mutations + request idempotency + unique
  `(account_id, claim_key)` reward claims inserted before payout.
- **Abuse detection (admin):** ≥5,000 SNOW GOLD earned/24h, ≥20 reward
  claims/24h, denied admin attempts, same marketplace pair trading ≥10 times.

## 2. Christmas event engine (7 events, admin-switchable)
- **12 Days of Christmas:** 12 ordered daily missions on lifetime server
  counters, one claim per UTC day (date + mission claim keys), gold/item
  rewards; day 12 grants the 12 Days Star badge + Starlight Outfit.
- **Santa's Gift Hunt:** 12 hidden gifts, two per region across all six
  regions. Coordinates stay server-side; client gets hints only. Claim needs
  correct region + ≤2 tiles distance, once per hero. All 12 → Gift Hunter
  badge + Gift Hunt Reindeer cosmetic.
- **Ice Dragon Festival:** 4 tiers on co-op boss hits/wins; final tier badge.
- **Snowball Championship:** 4 tiers on snowball/arena wins (free entry);
  final tier badge.
- **Christmas Tree Festival:** community goal (60 decorations), shared
  progress + per-hero contributions; completion pays every contributor by
  share (`80 + min(320, amount × 10)`) once, awards badge, announces in chat.
- **Gift Factory Challenge:** community goal (80 points; toys/gifts worth
  2–6 points), same completion payout/badge model.
- **Winter Treasure Expedition:** 6 checkpoints, one per region, gated on
  discovered zones; all six → badge.
- **Guild contribution rewards:** 3 tiers on a new `guild_contrib` counter
  (community/workshop contributions while in a guild); membership required.

## 3. Reward engine
Daily rewards, quest rewards, achievement rewards (existing, preserved) plus
seasonal cosmetics, guild tiers, 8 event badges, and rare item drops in tier/
mission rewards. Every Phase 6 reward is server-verified, ledger-recorded
where gold moves, and protected by once-only claim keys. Season reward
multiplier is admin-configurable (50–200%, default 100%).

## 4. Monetization (cosmetics only, SNOW GOLD)
19 cosmetics: 5 outfits, 5 pets, 2 mount appearances, 3 housing decorations,
2 character cosmetics, 2 bundles. Purchasable items cost SNOW GOLD earned
in-game; 2 earnable-only items (Starlight Outfit, Gift Hunt Reindeer) can
never be bought. No stats or advantages. Buy/equip/unequip with purchase
history; admin can reverse a purchase (refund + cosmetic removal).
**Sponsorship management:** admin CRUD for brand partnerships (prospect/
active/ended, contact, value note, dates, notes); active sponsor names are
credited in the Events panel. No sponsor exists yet — records start empty.

## 5. Blockchain preparation (design only)
BNB Chain (chainId 56) and Base (chainId 8453) recorded as
`prepared-not-deployed` for optional future cosmetic-badge collectibles.
**No token or smart contract deployed. No wallet, gas, or paid API required.**

## 6. Admin dashboard
Role-checked and audit-logged: event switches, reward/NPC/fee configuration,
economy analytics, currency monitoring, sponsorship management, purchase
analytics + reversals, marketplace transactions + reversals, suspicious
activity list, exportable financial report (JSON) and backup export
(now including Phase 6 tables).

## 7. Analytics (real rows only)
DAU/WAU/MAU from sessions/ledger/chat/last-login, accounts/heroes, 7-day
retention, quest completions, event participation by claim kind, SNOW GOLD
earned/spent, marketplace volume/fees/sales, cosmetic purchases and SNOW GOLD
sales, real-money revenue. Nothing fabricated; empty states stay empty.

## Database changes
Migration `drizzle/0006_phase6_economy_events_rewards.sql` (additive):
`reward_claims` (unique account+claim key), `purchases`,
`market_transactions`, `community_goals`, `community_contributions`,
`sponsorships`. Character JSON gained cosmetics/equipped/badges/gifts/
expedition/twelve-days fields; legacy heroes normalize empty (no invented
progress).

## Test evidence (sandbox database, two QA accounts — not production data)
- Gift Hunt: claim +80 gold with claim row + ledger; duplicate rejected for
  both heroes; event switched off → claim blocked, switched on → restored.
- Expedition: claim before discovery rejected; after discovering Bank Quarter
  claim succeeded (+80).
- 12 Days: insufficient progress rejected (0/3); after chopping 3 pine, Day 1
  claimed +60 with date + mission claim rows; immediate re-claim paid nothing
  (advanced to Day 2 progress check).
- Guild tier: claim without guild membership rejected.
- Tree Festival: decoration contributed, shared progress 1/60, contributor row.
- Gift Factory: toy train contributed +2, progress 2/80.
- Cosmetics: bundle bought for 1,000 SNOW GOLD (both items granted, purchase
  row); earnable-only Starlight Outfit purchase rejected; outfit bought (600)
  and equipped.
- Marketplace fee: 200-gold sale at 5% → seller received 190, 10 burned,
  transaction recorded; fee config changed to 10% and reflected in state.
- Reversals: purchase reversed (1,000 refunded, cosmetics removed, status
  reversed); marketplace sale reversed (item returned, buyer refunded full
  200 including fee, seller debited 190, status reversed).
- Admin permissions: non-admin `set_fee` rejected and logged; analytics,
  sponsorship add (QA-labelled sandbox record), and financial export verified.
- Bug found + fixed during QA: unset marketplace fee read as 0%
  (`Number(null) === 0`); defaults now fee 5%, rewards 100%, NPC 100%.

## Known limitations (not claimed)
- Community-goal completion payout/badge, Dragon/Snowball tier claims, and
  guild-tier success path were not end-to-end tested (need real gameplay
  counters / full goal completion); contribution and rejection paths were.
- Gift/expedition spots in level-gated regions (Frozen Mines Lv 12, Ice
  Kingdom Lv 20) were not claimed in QA; village/forest paths were.
- Duplicate-claim protection verified with sequential duplicate requests,
  not an external concurrency stress test (mutations are serialized
  server-side and claim keys are unique-indexed).
- Same-day 12 Days block: re-claim was stopped by the next mission's
  progress check before the date key was isolated; no double payout occurred.
- Full-state responses still include the whole catalog (~100 KB); catalog-once
  + delta state remains a future optimization.
- First production registrant becomes admin — the owner must register first,
  before sharing the game.

## Actual revenue status
**Real-money revenue: $0.** No payment provider is connected. All cosmetic
purchases tested were sandbox SNOW GOLD purchases, not paid purchases. No
revenue or paid purchase is claimed.

## Deployment costs
**$0.** Existing zero-cost server database and artifact hosting only. No new
services, no paid APIs, no token/contract deployment, no gas.
