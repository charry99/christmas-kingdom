# Christmas Kingdom: Eternal Winter — Gameplay Redesign

Phase 0 audit output, 2026-12-12. Current-state facts are verified from
source; everything under "Redesign" is proposal, not implemented.

## 1. Current loop audit (verified)

The intended loop EXPLORE → FIGHT → GATHER → CRAFT → QUESTS → BOSSES →
COSMETICS → GUILDS → NEW REGIONS exists in skeleton form:

- **Explore:** 6 regions, 30 zones, discovery XP, world map with locks and
  live online counts. Maps are 14×14 tiles. Movement is click-to-walk in a
  straight line with no pathfinding; the sprite walks through buildings.
  Server movement validation is effectively open (cap `4 + elapsed × 9`
  tiles, `server/src/actions.ts:2145`), so exploration gating rests on zone
  and level checks, not position.
- **Fight:** turn-based single button. Damage = attack power × U(0.8, 1.3),
  15% crit ×1.8; monster retaliates if it survives. Attack power sums power
  from every equipped item including armor and pet (`server/src/game.ts:556`).
  No abilities, cooldowns, defense, elements, dodge, or positioning. Eat
  and Flee are the only other choices; flee is free and instant. Starting a
  new battle overwrites the old one, resetting monster HP.
- **Gather:** 48 nodes, single click, instant, energy cost, per-player
  respawn timer, tool yield bonus. No cast time or repeat gather.
- **Craft:** 22 recipes, single click, skill/workshop bench gating.
  Bench upgrades exist but the purchase path was never live-verified.
- **Quests:** 132 (100 template-generated in 10 categories × 10 tiers, 32
  hand-written). Counter-based progress with baseline snapshots, max 5
  active, prerequisite chains, daily/weekly repeats. Solid backbone;
  template tiers read as grind rather than story outside the 8-chapter
  storyline.
- **Bosses:** 4 cooperative bosses with shared HP, damage-share rewards,
  once-only payout flags. A full kill and payout has never been
  live-verified; fresh heroes deal 7–16 per hit against 900–2,000 HP.
- **Dungeons:** one 3-stage monster chain in the Ice Kingdom. Not
  instanced, no rooms, keys, or objectives; stage HP resets per continue;
  party share pays members merely present in the region. Clear never
  live-verified.
- **Arena:** snowball duels are rock-paper-scissors with rating matchmaking;
  time trial and gathering contest exist. No entry fees, correctly.
- **Progression:** 9 skills, level = min(50, floor(sqrt(xp/50)) + 1),
  total level gates regions (Mines 12, Ice Kingdom 20). Item rarity is a
  display string with no mechanics. No classes. Energy gates actions
  (1 per 20 s regen).
- **Cosmetics/guilds:** 19 cosmetics in earned SNOW GOLD, but equipped
  cosmetics are not drawn on the character. Guilds, parties, friends, chat
  all function over ~2 s heartbeat polling.

Weakness summary: breadth is real, depth is thin. Combat has no decisions,
classes do not exist, rarity means nothing, dungeons are a button chain,
and several success paths are unverified.

## 2. Redesign principles

- Decisions per fight, not bigger numbers.
- Every class viable solo; parties add synergy, never a hard requirement
  for core progression.
- Server-resolved everything; design around ~2 s heartbeat (ability
  cooldowns in seconds, telegraphs with generous windows, no twitch dodge
  that polling cannot support honestly).
- Preserve all existing progress. Nothing earned is taken away.
- Cosmetics and collection are the long-term chase, never power for sale.

## 3. Classes

Six classes, original to this game:

| Class | Role | Identity | Signature mechanics |
|---|---|---|---|
| Frost Knight | Tank / melee | Ice-armored frontline | Frost shield absorbs, taunt, shatter combos on frozen targets |
| Arcane Mage | Ranged burst | Aurora and starlight magic | Elemental attunement (frost/fire/storm), channelled spells, blink |
| Shadow Ranger | Ranged sustained | Winter forest scout | Marks, traps, pet-free precision shots, stealth opener |
| Winter Paladin | Support / melee | Lantern-bearing guardian | Healing light, party auras, revive-lite (restore a fainted ally once per fight) |
| Beast Tamer | Pet / hybrid | Reindeer and snow-fox companion | Pet commands, shared buffs, tracking (resource sense) |
| Crystal Assassin | Melee burst | Ice-crystal blades | Combo points, stealth, execute windows, evasion |

Each class gets: 6–8 abilities (unlock by combat level), one passive,
class quest chain, distinct silhouette and animation set, class cosmetic
line. Abilities have cooldowns, energy/mana costs, elemental types
(frost, fire, storm, light, shadow, nature) with monster resistances.

### Safe migration for existing characters

- Additive migration: `class_id` nullable column (or JSON field with
  default null), `class_chosen_at`, respec token count.
- Existing heroes keep level, XP, skills, inventory, gold, quests,
  achievements, guild, cosmetics. On next login they may pick any class
  free, or stay classless (current generic combat) indefinitely.
- One free respecialization token for every existing hero; further respecs
  cost SNOW GOLD earned in-game, with a cooldown. Never real money.
- New heroes choose class in the creation studio with preview and a short
  class intro quest.
- Equipment skill requirements stay; class weapon types are additive
  (a Frost Knight can still equip existing gear; class weapons are new
  items, not replacements).

## 4. Combat redesign

- **Ability bar:** 6 slots, hotkeys 1–6, cooldown sweeps, resource costs.
  Server validates cooldown, resource, range band (melee/ranged), target
  state, and class ownership of the ability.
- **Stats:** attack, defense (new), crit chance/damage, elemental
  affinities, evasion. Armor contributes defense, weapons attack; pet and
  mount power no longer adds to attack.
- **Monster patterns:** each monster family gets 2–3 behaviors (charge-up
  heavy hit with telegraph, summon, enrage at low HP, elemental shield).
  Elites and bosses add phases at HP thresholds.
- **Boss phases:** e.g. Ice Dragon: ground phase, flight phase (ranged/
  ability windows), enrage. Party synergy: frozen targets take bonus
  shatter damage, marks amplify party damage, auras stack once.
- **Loot:** per-monster loot tables with rarity-weighted drops, rare
  cosmetic drops, crafting materials by region. Rarity gains mechanics:
  stat ranges, set bonuses (cosmetic sets stay stat-free), salvage value.
- **Feedback:** damage numbers, hit flash, attack/hit animations, combat
  log, end-of-fight statistics (damage dealt/taken, crits, time).
- **Death/faint:** keep faint-to-village at half HP/energy; add repair-free
  design (no punishment economy), optional party revive by Paladin.
- **Arena:** replace rock-paper-scissors with class ability duels under
  heartbeat-friendly rules (simultaneous ability picks per round, resolved
  server-side), rating retained, still free entry, no wagering.

## 5. Progression redesign

- XP curve: keep per-skill levels to 50; smooth early levels, add catch-up
  rested bonus (fair, capped, no paid boosters).
- Equipment: rarity tiers with stat ranges and upgrade path via smithing;
  set bonuses for crafted sets; appearance collection separate from stats.
- Crafting: recipe mastery, quality outcomes, workshop bench synergy,
  class-flavored crafts (Tamer pet gear, Mage foci).
- Specialization: at combat level milestones pick one of two class
  specializations (respec with the token system above).
- Exploration: hidden areas, vista discoveries, lore collectibles,
  region completion rewards, rare gathering resources by zone.
- Achievements: keep counter backbone, add class, dungeon, and collection
  tracks; rewards cosmetic or SNOW GOLD, never power.

## 6. Dungeons

- Instanced encounters (server-side instance state; party or solo queue).
- Objectives beyond kill-chain: defend the gift vault, light the lanterns
  in order, escort, timed crystal collection.
- Multiple boss stages with phase mechanics; weekly challenge rotation
  (modifier: frostbite, double elites, no-food) with cosmetic rewards.
- Solo mode scaled; party mode 2–5 with role synergy; unique cosmetic
  drops per dungeon; completion verified end-to-end before release
  (current dungeon clear is unverified and must be proven first).
- Planned dungeons tie to world expansion: Royal Dungeon rework, Crystal
  Caverns, Frozen Dragon Sanctuary, Ancient Snow Temple, Celestial Ice
  Palace.

## 7. Finish-first list (before new content)

Verified-unfinished systems to complete and live-verify before expanding:

1. Cooperative boss kill + exactly-once payout.
2. Royal Dungeon clear + party share rules.
3. Ice Kingdom interior play at level.
4. Community goal completion payout and badge.
5. Dragon/Snowball/guild tier success claims.
6. Twelve Days full completion, expedition success, level-gated gift spots.
7. Bench upgrade purchase, workshop project payout, skill contest payout.
8. Arena stale-queue cleanup under real disconnects.
9. Movement cap fix and pathfinding (exploration integrity).
10. Equipped cosmetics visible on the character.

## 8. Balance and fairness rules

- No paid combat advantage, XP booster, or loot box, ever.
- Reward caps and issuance controls stay; corrected analytics (see
  PREMIUM-TRANSFORMATION-PLAN Phase 7) drive tuning.
- Anti-cheat surfaces that matter (trial times, gift hunt, arena rating)
  get server timing and position checks that actually bind.
- Every new system ships with QA-TRACKER acceptance criteria and a
  live-verified success path, not code inspection alone.
