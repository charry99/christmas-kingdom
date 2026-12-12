# Christmas Kingdom — Gameplay QA Report

Date: 2026-12-12. Method: code audit of client and server plus phase-report QA records. **No live playtest was performed in this audit** — registration is invite-only and the sandbox holds the owner's account, so in-game flows could not be driven. Statuses below separate verified, code-reviewed, and unverified honestly. Nothing is claimed working without evidence.

## Status legend

- **Verified**: exercised in sandbox QA per phase reports, or measured in this audit.
- **Code-reviewed**: logic read and sound on inspection; not exercised end-to-end.
- **Unverified**: success path never exercised; carried from phase reports.

## System-by-system status

| System | Status | Evidence / notes |
|---|---|---|
| Registration, invite, terms | Verified (sandbox) | Invite/terms gates, wrong invite/password/forged token rejection (PHASE8-REPORT). Server: hashed invites, terms timestamp (actions.ts:1813-1880). |
| Login, recovery | Verified (sandbox) | PBKDF2, dummy-hash, recovery codes (actions.ts:75-96, 1903-1949). Client logout revocation broken — see SECURITY-AUDIT B1. |
| Character creation / selection | Code-reviewed | Creation studio with live preview (App.tsx); single hero per account honestly presented. Not driven in sandbox. |
| Movement | Code-reviewed, exploit open | Click-to-move, keyboard iso steps. Server cap does not bind: teleport-anywhere per sync (actions.ts:2145-2151). Presence not refreshed by move. |
| Combat | Code-reviewed, exploits open | One-button combat, server-rolled damage, 15% crit ×1.8 (actions.ts:2292-2294). startBattle resets monster HP free; attack has no distance/world check; flee free (actions.ts:2246-2371). No classes/abilities yet (Premium Phase 3). |
| Skills (9) | Code-reviewed | Real levels/XP in panel; no class skill tree (honestly labelled). Custom quest skill strings unvalidated (actions.ts:4603-4638). |
| Quests (132) | Code-reviewed | Prereq chain, 5-active cap, baseline snapshots (actions.ts:2551-2595). Claim pays before claimOnce, result ignored (2596-2606); re-farm after reset. |
| Inventory / equipment | Code-reviewed | Ownership-scoped, no target parameter. attackPower sums all slots incl. outfit/pet/mount (game.ts:556-560). |
| Crafting (22 recipes) | Code-reviewed | Ingredient/skill/energy checks; workshop location only for reqWorkshop recipes (actions.ts:2393-2432). |
| Gathering (48 nodes) | Code-reviewed | World/zone/distance 4.5/skill/energy checks (actions.ts:2196-2246). Respawn per-hero, nodes never contested. |
| Regions / zones (6 / 30) | Code-reviewed | Level gates on travel/join-friend; zone skill gates (actions.ts:611-628, 2162-2195). Discovered zones bypass gate forever; current zone auto-seeded as discovered (game.ts:604-606). Ice Kingdom interior play **unverified**. |
| Bosses (4 co-op) | Partially verified | Shared HP verified in sandbox (1500→1477, PHASE8-REPORT). **Boss kill + exactly-once payout unverified.** No zone/distance/level gate; killing-blow energy/counter lost (actions.ts:3447-3469). |
| Dungeon (Royal) | Unverified | **Clear never exercised.** Continue resets stage monster to full HP; party share pays all members in Ice world with no participation check (actions.ts:2326-2343, 3857-3896). |
| Guilds | Code-reviewed | Ranks, kick/promote hierarchy, succession (actions.ts:3195-3341). No member cap. Guild tier success claim unverified. |
| Parties | Code-reviewed | Cap 5, leader-only kick; any member can invite (actions.ts:3135-3185). |
| Multiplayer presence/chat | Verified (sandbox) | Presence, movement sync, all chat channels, mute/block, friends, party, guild (PHASE4/8 reports). ~2s heartbeat polling, not WebSocket; remote movement steppy. **Two-human live session unverified.** |
| Marketplace | Verified (sandbox) | 5% fee burn exact, reversal exact, concurrent buy single winner (PHASE8-REPORT). Listings never expire, no per-player cap. |
| Cosmetics store | Verified (sandbox) | Buy/duplicate/earnable-only rejection, bundle, reversal (PHASE6/8 reports). Halo/crown/mount/housing not drawn in world. |
| Events (7) | Partially verified | Gift claim + duplicate rejection, 12 Days Day 1, tree/factory contributions verified. **Community-goal completion, Dragon/Snowball/guild tier success, Twelve Days full completion, expedition success, level-gated gift spots unverified.** |
| Arena | Code-reviewed, exploit open | Rock-paper-scissors duels; collusion farming uncapped (actions.ts:3770-3782). |
| Workshop / delivery | Partially verified | Delivery re-roll cooldown fixed (actions.ts:3599-3622). **Bench upgrade purchase, workshop project payout unverified.** |
| Trials / contests | Code-reviewed, exploit open | No-cooldown repeatable rewards (actions.ts:3790-3855). Skill contest payout unverified. |
| Admin dashboard | Verified (sandbox) | Role boundaries denied+logged, grants, mute, suspend, maintenance, exports reconciled, integrity 8/8 (PHASE7/8 reports). Read-access over-exposure remains. |
| Backup / restore | Verified (isolated) | Checksum + isolated restore passed in sandbox. **Production backup does not exist** (backup_records 0). No production restore action; manual supervised re-import only. |
| Mobile layout | Verified (audit render) | 390px overflow 0, zero console errors (PREMIUM-PHASE2-REPORT). Touch targets/text sizes below minimums in code. |
| Load / concurrency | Unverified | No load test beyond sandbox accounts. Global queue serialization is the predicted first wall. |

## Blockers and exploits (gameplay)

1. Movement teleport (A1) undermines gathering distance, gift-hunt proximity, trial checkpoints. Gift-hunt brute-force oracle: claim errors distinguish wrong world / not here / success, radius-2 acceptance (actions.ts:3975-4004) — ~15–25 probes per gift with teleport.
2. Combat remote-attack and free HP reset (B8).
3. Arena collusion, trial/contest loops, alt-account farming (A5, A6, B7) — live on open registration.
4. Quest/legacy re-farm after character reset (B6) — reset is a routine support action.
5. Dungeon party-share alt extraction; boss tagging without gates.
6. Double-tap duplication: client sends fresh idempotency key per tap, no in-flight guard (B2).

## Balancing notes

- Daily streak gold uncapped: `40 + streak×10` forever (actions.ts:2712-2718).
- `gold_earned` achievement: 1,000 target pays 2,000 and counts grants (game.ts:440).
- Reward cap applies only to season-scaled event rewards, not quests/combat/daily (actions.ts:261-263).
- Item rarity is a display string; no stat differentiation by rarity yet.
- Dynamic NPC pricing is real with anti-arbitrage floor (actions.ts:487-528); demand parsed from ledger note strings, fragile.

## QA gaps to close before public launch

Owner playthrough of Premium Phases 1–2; two-human session; boss kill payout; dungeon clear; community-goal completion; event tier claims; bench upgrade; workshop project payout; level-gated gift spots; load test; external security audit. All QA to date is builder-operated sandbox accounts.
