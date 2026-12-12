# Christmas Kingdom 2.0 — Endgame and Social Report

**Version:** Beta 0.12.0 · Kingdom 2.0 (2026-12-12)
**Boundaries unchanged:** invite-only beta, payments disabled, verified real-money revenue $0, premium/membership/season content cosmetic/social/convenience only — no pay-to-win, gambling or paid loot boxes.

## Social (Phase 5)

- **Guild progression:** guild level derived from real records (quests, co-op boss wins, gathered total, total XP) — no fabricated numbers.
- **Guild headquarters:** 3 HQ tiers funded by member SNOW GOLD contributions (2,000 / 6,000 / 15,000) granting +10% / +25% / +50% guild-mission rewards; tier 2 grants contributors a banner cosmetic. Contributions are ledger-recorded sinks.
- **Guild missions:** 4 rotating weekly missions (quests/gathering/presents/crafting) with per-member baselines, minimum contribution and equal claim per contributor, boosted by HQ tier.
- **Player trading:** direct hero-to-hero offers (item + gold both ways), dual confirmation (create = confirm, recipient confirms to execute), both sides revalidated at execution, blocked heroes cannot trade, max 5 open offers, 1 h expiry, 2% gold tax burned, all gold movement ledger-recorded.
- **Party finder:** list yourself for an activity (party dungeon, raid, questing…), others join via a real party invite accepted in the People panel; party cap 5 enforced.
- **Friend activities:** activity feed (dungeon clears, competition wins, trades, HQ tiers) for you and your friends.
- **Community competitions:** 4 rotating weekly competitions (gathering, quests, dungeon damage, crafting) scored from server counters; standings frozen at rollover; winner claims a fixed prize + title progress.

## Endgame (Phase 6)

- **Seasonal boss raids:** Ancient Frost Dragon (3,200 HP, Frozen Dragon Sanctuary) and Celestial Warden (4,200 HP, Celestial Ice Palace) join the co-op boss rotation (6 total); rewarded participants earn the Raid Hero badge and raid mount cosmetic.
- **Competitive leaderboards:** existing boards now carry class/title; new dungeon-clears, companion-level and mastery boards in Kingdom 2.0 → Endgame.
- **Rare cosmetic collections:** Mythic dungeon cosmetic, raid mount, guild HQ banner, dragon whelp, celestial aura trail — all earnable in-game, none sold for real money.
- **Guild achievements:** existing guild achievements/leaderboard retained; HQ tiers and guild dungeon (Celestial Spire) add long-term guild goals.
- **High-level crafting:** 6 recipes from new-world materials — Aurora Longbow, Prism Pickaxe, Temple Guardian Robe, Dragonheart Armor, Celestial Blade, Celestial Sleigh — with equipment requirements.
- **Long-term progression:** mastery tiers (cap 10), talent points to total level 81+, companion/mount level 20, title collection, Fourteen Worlds discovery.
- **Rotating seasonal challenges:** weekly dungeon, weekly competition, weekly guild mission and the existing weekly challenges/events rotate by ISO week; expiries evaluate on open/claim (no background scheduler in this runtime).

## Economy (Phase 9)

- 23 new items across existing rarity tiers (Common → Mythic); signature materials feed recipes, marketplace and trading.
- **Marketplace controls:** listings expire after 7 days (items returned to seller), max 10 active listings per player, price cap `max(500, merchant sell value × qty × 20)`.
- **Ledger integrity:** every SNOW GOLD movement in 2.0 (class/spec/respec, dungeon loot, mastery, competition, guild mission/HQ, trades + tax) goes through the existing ledger helper; trade tax and HQ contributions are sinks.
- Premium remains cosmetic/convenience architecture only; nothing is on sale.

## Honest limits

- Shared social state (trades, party finder, group runs, guild HQ, competition, activity) is bounded, pruned settings JSON until the owner's verified backup unlocks a schema migration.
- Weekly rollovers evaluate lazily on state load/claim, not by a background job.
- Authenticated social/endgame flows need owner playtest; pure logic (loot shares, guild level, rotations, pruning, normalization) is checked.
