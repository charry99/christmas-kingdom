# Christmas Kingdom 2.0 — Combat and Dungeon Report

**Version:** Beta 0.12.0 · Kingdom 2.0 (2026-12-12)

## Combat evolution (Phase 4)

One shared server-authoritative resolver now powers basic attacks and class abilities (`resolveCombatRound`), so the legacy battle and Royal Dungeon behaviour is preserved, not replaced.

- **Class abilities:** 3 per class — damage multipliers, heals, shields, guaranteed crits; energy costs and turn cooldowns enforced server-side; buttons show lock/cooldown/energy state.
- **Skill combinations:** alternating basic attacks and abilities builds combo; at combo 3+ the next basic attack is a 150% finisher that consumes the combo.
- **Enemy attack patterns:** heavy strike every 3rd enemy turn, telegraphed the turn before ("gathers strength…").
- **Boss phases:** enrage below 50% HP (+damage), desperate phase below 25% HP; enraged indicator in the battle panel.
- **Indicators & effects:** combo/shield/enrage chips, existing damage floaters, slash arcs, hit shake/lunge, particles and rings retained; ability results report damage/heal/shield/crit in the combat message.
- **Responsive controls:** battle panel buttons sized for touch; keyboard shortcut `x` opens Kingdom 2.0; existing hotkeys unchanged.

## Dungeon system (Phase 3)

7 dungeons, 3 difficulties, weekly rotation, fair loot:

| Dungeon | Mode | World | Stages |
|---|---|---|---|
| Royal Dungeon (2.0) | Solo | Ice Kingdom | 3 |
| The Enchanted Hollow | Solo | Enchanted Christmas Forest | 3 |
| Crystal Depths | Solo | Crystal Caverns | 3 |
| Trials of the Snow Temple | Solo | Ancient Snow Temple | 3 |
| Siege of Winterfall Citadel | Party | Winterfall Citadel | 3 |
| Frozen Dragon Sanctum | Party | Frozen Dragon Sanctuary | 3 |
| Celestial Spire | Guild | Celestial Ice Palace | 3 |

- **Difficulties:** Normal (×1 HP/attack/rewards, 2 h cooldown), Heroic (×1.6/×1.35/×1.8, total 36+, 4 h), Mythic (×2.4/×1.7/×3, total 56+, 8 h). Mythic clears award the Mythic Delver badge + cosmetic.
- **Solo runs** use the turn-based battle resolver stage by stage; abandon/continue supported; reward item per dungeon.
- **Party/guild runs** reuse the proven shared-HP co-op model: create/join a run, 2 s hit cooldown, retaliation and boss phases per stage, guild runs restricted to guild members.
- **Fair loot:** gold split by damage share; qualification at ≥10% of total damage; qualified minimum 25 gold; every payout ledger-recorded.
- **Weekly challenge:** one dungeon rotates by ISO week; first clear that week pays a bonus (solo and group runs).
- **Achievements:** dungeon clear counts feed achievements, mastery tiers and the dungeon leaderboard.

## Honest limits

- Party/guild dungeons are shared-HP stage encounters, not instanced real-time rooms — the runtime has no websocket room layer, and the co-op boss model is the verified multiplayer pattern. This is stated in-game as shared encounters.
- Authenticated dungeon/boss flows need owner playtest (invite-only sandbox). Loot-share, difficulty and weekly-rotation logic are unit-checked; catalog stage/world references are integrity-checked.
