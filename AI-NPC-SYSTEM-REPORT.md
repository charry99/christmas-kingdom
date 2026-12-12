# Christmas Kingdom — Smart NPC System Report (Beta 0.13.0)

## What shipped

Every kingdom character is now conversational through the Game Master panel
(Kingdom Menu → Game Master → Smart NPCs, key H), and tapping a character in
the world remembers them as the selected NPC. Characters without a dedicated
panel (including Kingdom 2.0 world NPCs) open smart dialogue directly;
characters with a panel (shop, quests, craft, workshop, arena, guild,
events, dungeon, boss) keep their existing panel behaviour.

## Dialogue model

- **Topics:** Greet, Quest hint, Ask for a tip, Who are you?, Farewell.
- **Character-specific:** each NPC keeps their catalog name, role, home
  world and signature line; admin NPC overrides (`npc_config_<id>` name/line,
  enable/disable) are honoured via `mergedNpcs`, so staff edits and disabled
  NPCs behave exactly as in the world. Role-based tips cover shop/bank,
  crafting/workshop, quest givers, guild, arena, dungeon/boss scouts, mine
  guides, inn, festival and forest ranger, with a grounded fallback.
- **Progress-aware:** greetings and tips adapt to the hero's name, class,
  total level, quests completed, current world vs the NPC's world, low HP
  (suggests food/inn), unclaimed daily gift, locked region gates (Mines 12,
  Ice Kingdom 20), and unlocked-but-unchosen specialization (total 30+).
- **Quest hints:** local quests (region = NPC's world) are ranked by the same
  quest-advice engine as the assistant — ready-to-claim and in-progress
  first — with real progress (`3/6`), the objective hint, and the exact
  reward. If no local work is open, the NPC points to the best quest
  elsewhere or honestly says everything open is cleared.
- **Deterministic variety:** greeting/farewell variants rotate by
  NPC + day + topic hash, so dialogue feels alive without randomness that
  could contradict game facts.

## Rules preserved

- Dialogue is read-only: it cannot accept, complete or claim quests, grant
  items/gold, or alter requirements and rewards. It repeatedly directs
  players to the Quest Journal, where rewards are server-verified.
- No NPC impersonation risk added: hero/guild reserved-name rules already
  cover NPC names; dialogue is clearly labelled with the NPC's name/role.
- Rate-limited with the rest of the Game Master (30 requests/minute/account)
  and logged in the recommendation log (NPC, topic, hero name — no chat text).

## Verification

Logic checks cover all five topics, Santa quest hints, and tip dialogue for
every catalog NPC (50/50 suite, AI-GAME-MASTER-QA.md). Authenticated
in-world tapping needs the owner's playtest (sandbox cannot register);
the panel flow itself is exercised by the audit where possible.

## Limits

- Dialogue is templated from real data, not free-form generation — by design
  (no paid APIs, no hallucinated facts).
- NPCs can be spoken to from the panel even when the hero is in another
  world (framed as word travelling); in-world proximity is not required
  because dialogue grants nothing.
