# Christmas Kingdom 2.0 — Character System Report

**Version:** Beta 0.12.0 · Kingdom 2.0 (2026-12-12)
**Data safety:** legacy heroes normalize with an empty `expansion` object — no class, talents, titles or progress are invented or reset. First class/specialization choices are free so existing heroes are never taxed for the expansion.

## Classes (6) and specializations (12)

| Class | Identity | Primary skills | Specializations (total level 30+) |
|---|---|---|---|
| Frost Knight | Tank / Bruiser | combat, smithing | Bastion (+defence/shield), Avalanche (+damage) |
| Aurora Ranger | Scout / Striker | exploration, combat | Pathfinder (+gather), Deadeye (+crit) |
| Starlight Mage | Caster / Controller | crafting, combat | Archmage (+damage), Frostweaver (+defence/shield) |
| Workshop Engineer | Crafter / Artificer | crafting, smithing | Master Tinker (+skill XP), Siege Engineer (+damage) |
| Winter Druid | Healer / Gatherer | farming, cooking | Grovekeeper (+gather/heal), Frostbloom (+healing) |
| Snowball Duelist | Arena Champion | combat, exploration | Champion (+crit), Trickster (+defence) |

- Each class has 3 abilities (damage / heal / shield / guaranteed-crit mix) with energy costs and turn cooldowns, usable in the battle panel.
- Class change 500 SNOW GOLD, specialization change 300, talent respec 200 — ledger-recorded sinks, no real money.

## Talent trees

- 9 talents per class (3 branches × 3 tiers): branch 0 defence/shield, branch 1 damage/crit, branch 2 healing/gather-yield/primary-skill XP. Tier requires the previous node in the branch.
- Talent points: `clamp(floor((totalLevel − 9) / 6), 0, 12)` — earned by total level across the nine existing skills.
- Effects combine talents + specialization + capped companion bond; shown live in Kingdom 2.0 → Class & Talents.

## Advanced customization & collections

- Skin tone (6), hair style (classic/spiky/long/bun), accessory (scarf/earmuffs/santa hat/star pin), aura (gold/frost/aurora/crimson/celestial; aurora at total 36, celestial at 72), cape colour — all rendered on the hero in the world canvas.
- Equipment appearances: existing outfit/weapon/tool/pet/mount appearance slots unchanged; 5 new earnable cosmetics (Mythic dungeon, raid mount, guild HQ banner, dragon whelp, celestial aura trail) join the collection.
- Class and equipped title appear in hero summaries, other-player presence and leaderboards.

## Pets, mounts, companions

- Companion progression: feed foods (berries → feast platter) for XP, level `1 + floor(sqrt(xp/40))` capped at 20, rename, bond bonuses (small damage/gather, capped), +2 XP per gather and XP on battle victories.
- Mount progression: feed, level, ride toggle; a level 5+ ridden mount makes world travel energy-free.
- Frost Dragon Whelp pet from the Frozen Dragon Sanctum / crafting line.

## Titles & achievements

- 16 earnable titles (class identity, zone discovery, quest counts, companion level, arena rating, total level, guild contribution, trades, competition wins) — equip/remove in Kingdom 2.0 → Titles & Look.
- 10 new achievements (dungeon clears, Mythic clear, companion/mount levels, class/spec, trades, competition, mastery) and 4 new badges (Fourteen Worlds, Mythic Delver, Raid Hero, Guild Architect).
- Mastery tiers (long-term progression): from total level past 60 and every 5 dungeon clears, cap 10, claimable SNOW GOLD per tier.

## Honest limits

- Class identity is expressed through abilities/talents/appearance; there is no separate class-level track (the nine skills remain the progression spine, by design).
- Authenticated class/talent/companion flows need owner playtest; pure-logic checks (talent points/effects, companion levels, normalization) are verified.
