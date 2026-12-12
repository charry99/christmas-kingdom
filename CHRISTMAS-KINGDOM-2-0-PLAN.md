# Christmas Kingdom 2.0 — Premium MMORPG Expansion Plan

Date: 2026-12-12 · Baseline: Beta 0.11.0 (Live Operations) · Target: Beta 0.12.0 · Kingdom 2.0

## 1. Repository audit (what already exists and is reused)

| System | Existing implementation | 2.0 decision |
|---|---|---|
| Worlds/zones | 6 worlds, 30 zones, catalog-driven (`server/src/game.ts` WORLDS/ZONES/NODES/MONSTERS/NPCS), zone skill gates, discovery XP, `explore_<world>` counters | Add 8 worlds in the same catalog shape; no new travel code paths |
| Skills/progression | 9 skills, level = f(XP) cap 50, total level gates travel | Classes/talents/mastery derive from total level; no skill reset |
| Character | outfit/hair/pet, equipment slots, cosmetics + appearance slots, badges | Extend appearance (skin, hair style, accessory, aura, cape) in character JSON |
| Combat | Turn-based `battle {monsterId,hp}`, server damage roll, crit, loot/XP/gold, faint-to-village | Add abilities/combo/shield/enemy patterns/boss phases inside the same round resolver |
| Dungeon | One 3-stage royal dungeon, party share, 4 h cooldown | Keep it; add a dungeon catalog (solo/party/guild, 3 difficulties, weekly challenge) |
| Co-op bosses | Shared-HP encounters table, damage-share rewards, 4 bosses | Add 2 raid bosses in new worlds; same table/mechanics |
| Social | Friends, parties, guilds (+achievements/leaderboard), chat channels, blocks/mutes, guild recruitment, Community Hub | Add guild progression/HQ/missions, direct trading, party finder, friend activity, weekly competition |
| Economy | SNOW GOLD ledger, marketplace + fee, dynamic shop prices, rarity tiers Common→Mythic, cosmetic-only premium, payments disabled | New materials/gear/recipes, marketplace price caps + listing expiry/cap, gold sinks; ledger untouched |
| Rendering | Procedural isometric Canvas 2.5D, per-world themes/decor, weather/day-night, quality tiers, SVG icons | 8 new themes/decor sets, per-world weather bias, travel fade, hidden-tab pause |
| Persistence | Character JSON + settings JSON pattern (commercial/growth/launch/liveops); **no migration while the verified admin backup is pending** | Same pattern: character `expansion` + settings `expansion_state_v1`; zero schema change, zero player-data rewrite |

## 2. Hard constraints honoured

- Preserve accounts/characters/progress: legacy heroes normalize with empty
  expansion state (no class, no talents, no titles invented).
- No paid services, no external assets: all art procedural (canvas/SVG), all
  content original catalog data.
- Premium stays cosmetic/convenience; talents/abilities are earned by playing
  and identical for everyone. No pay-to-win, no loot boxes.
- SNOW GOLD changes only through the existing ledger helper (`gainGold`).
- Invite-only beta, payments disabled, revenue $0 — unchanged.

## 3. Implementation stages (each independently testable)

1. **Catalog + pure logic** (`server/src/expansion.ts`): classes, specs,
   abilities, talents, titles, companions, dungeons, difficulties, weekly
   rotations, guild HQ, competition, trade validation, 8 worlds' content.
   Pure functions unit-checked by a throwaway script (not shipped).
2. **World merge** (`game.ts`): worlds/zones/nodes/monsters/NPCs/items/
   recipes/quests/achievements/cosmetics/badges/co-op bosses/blocked tiles;
   `CharState.expansion` + normalize; battle state extension.
3. **Server integration** (`actions.ts`): one `expansionAction` (class/spec/
   talents/appearance/companion/title/dungeon/trade/party-finder/guild-HQ/
   competition claims), combat round resolver shared by basic attack and
   abilities, gather/craft/travel talent hooks, marketplace controls,
   `fullState` catalog + expansion state, version bump.
4. **Client** (`types.ts`, `App.tsx`): Kingdom 2.0 panel (Class, Companions,
   Titles, Dungeons, Social, Endgame tabs), battle ability buttons + combo/
   shield display, map positions/icons for 14 worlds, menu entry, hotkeys.
5. **Canvas** (`WorldCanvas.tsx`): 8 themes/decor/lamp/path sets, monster
   art variants for new enemies, hero skin/hair/accessory/aura, weather bias,
   travel transition fade, pause when tab hidden.
6. **QA + docs**: typecheck, production build, pure-logic checks, catalog
   integrity checks (every quest counter bumpable, every item referenced
   exists, no craft arbitrage), audit screenshots desktop+phone, reports.

## 4. Content targets

- 8 new worlds (total 14), 24 new zones (54), 32 nodes, 24 monsters,
  8 NPCs, 24 quests (8-chapter 2.0 storyline + 16 region quests),
  16 materials + 7 gear items, 6 high-level recipes, 10 achievements,
  4 earnable cosmetics, 4 badges, 2 raid co-op bosses.
- 6 classes × 2 specializations × 3 abilities; 9-node talent tree per class.
- 7 dungeons (4 solo incl. legacy royal, 2 party, 1 guild) × 3 difficulties.
- Weekly rotation: dungeon challenge, community competition, guild mission.

## 5. Known limits (honest, carried into reports)

- No schema migration until the owner creates the verified backup; social
  state therefore lives in one bounded settings JSON (pruned on save).
- No background scheduler: weekly rotations evaluate on open/claim; expired
  listings/trades/listings sweep on the next relevant action.
- Party/guild dungeon runs are shared-HP stage encounters (same proven model
  as co-op bosses), not instanced real-time rooms; the runtime has no
  websocket room layer.
- Low-end device testing = quality tiers + audit phone viewport; no physical
  device lab is available in this environment.
