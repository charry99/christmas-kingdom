# Christmas Kingdom: Eternal Winter — Premium Transformation Plan

Phase 0 audit output, 2026-12-12. This plan is based on a full read of the
exported source (client, server, migrations 0001–0008, phase reports 3–8).
Verified facts and proposals are separated throughout. Nothing in this
document is implemented yet; implementation starts only on owner approval,
phase by phase.

## 1. Audit headline: what the game actually is today

Verified from source:

- A feature-complete browser MMORPG in a Muse fullstack artifact
  (React 19 + TypeScript client, typed server actions, Drizzle ORM over
  SQLite, bun). 42 server actions, 41 database tables, 6 regions, 30 zones,
  132 quests, 48 resource nodes, 18 monsters, 18 NPCs, 22 recipes, 52 items,
  24 achievements, 19 cosmetics, 7 seasonal events, 4 cooperative bosses,
  6 staff roles, 13-section admin command center.
- Server-authoritative: the client sends intents only. SNOW GOLD moves
  through one gateway (`server/src/actions.ts:210`) with a ledger row per
  transaction. Claim-once keys, idempotency keys, per-account rate limits,
  PBKDF2 password hashing, hashed session tokens, audit logging.
- Real-money revenue is $0. No payment provider, no checkout, no webhook
  code exists. Cosmetics cost SNOW GOLD earned in-game only.
- Production data lives in the artifact database, not in this repository.
  At export time it held 1 account and 1 character.

### Top weaknesses found

1. **Presentation is placeholder-grade.** All art is procedural Canvas 2D
   shapes plus emoji. Every catalog entity's visual is one emoji string
   (`client/src/types.ts:1-12`). ~329 emoji in `App.tsx`. No sprites, no
   icon set, no web font, no design tokens in use (`theme.css` variables are
   defined but never referenced). Permanent night in every world, no
   day/night, no aurora, no attack/hit animation, no damage numbers,
   characters always face the viewer, equipped cosmetics are never drawn.
2. **Monolith files.** `client/src/App.tsx` is 3,816 lines (~35 components,
   admin panel alone ~1,108 lines). `server/src/actions.ts` is 4,998 lines
   (42 actions, admin router ~52 sub-actions). No code splitting, no
   memoization (zero `React.memo`), full-tree re-render on every poll.
3. **Full-state payloads.** Every action response carries the entire static
   catalog plus player state (`actions.ts:858-881, 1117-1126`). Catalog JSON
   alone is ~89 KB uncompressed. `getState` polls every 12 s, `sync`
   heartbeat every 2 s returns all heroes, chat, friends, guild, bosses with
   no delta or cursor. Admin responses add the full overview on every call.
4. **Movement validation is effectively open.** The anti-teleport cap is
   `dist > 4 + elapsed × 9` tiles (`actions.ts:2145-2151`, same in `sync`
   at `2903-2915`). At the 2 s heartbeat cadence the allowance is 22 tiles,
   more than the 14×14 map diagonal. Back-to-back `move` calls each jump
   4 tiles. Bounds, collision, and zone gates still hold, so rewards cannot
   be minted, but position is not meaningfully constrained.
5. **Analytics labels overstate gameplay earnings.** Ledger `kind` is only
   `earn`/`spend` (`actions.ts:215`). Every "earned" metric sums all
   positive rows, so admin grants, reversal refunds, marketplace sale
   proceeds, and the welcome gift all count as earned
   (`actions.ts:1010-1016, 1383, 1410`). The `gold_earned` counter and its
   achievement advance on grants and refunds too (`actions.ts:213`).
6. **No classes, shallow combat.** No class field exists. Combat is one
   button: damage = attack power × random, 15% crit, monster retaliates.
   No abilities, cooldowns, defense stat, elemental damage, dodge, or
   positioning (`actions.ts:2275-2355`, `game.ts:556-560`). Arena duels are
   rock-paper-scissors. The one dungeon is a 3-monster chain, not instanced.
7. **No DB transactions, no foreign keys.** Atomicity is a global in-memory
   queue plus sequential awaits. A crash mid-sequence can split ledger rows
   from balances. Unique indexes exist only in SQL migrations, not in
   `schema.ts`, so a future generated migration could silently drop them.
   Character state is one JSON blob; nothing per-item is queryable.
8. **Client bugs.** Logout clears the token before the logout call, so
   server session revocation likely never happens (`App.tsx:3774`).
   Repeat-clicking an interactable while standing on its tile silently does
   nothing. `force` duplicate-session flag never resets. Fresh requestId per
   call means double-taps are not deduplicated by idempotency.
9. **Unverified success paths.** Boss kill payout, dungeon clear, Ice
   Kingdom interior play, community-goal completion, several event tier
   claims, and any two-human session have never been live-verified
   (PHASE4–PHASE8 reports). All QA so far is sandbox accounts operated by
   the builder agent. No external security audit or load test exists.

## 2. Honest runtime constraints

These bound every phase below. They are facts about the current platform,
not choices:

- **No WebSocket channel.** The Muse runtime is request/response.
  Multiplayer sync is ~2 s heartbeat polling (~2 s typical, ~4 s worst-case
  movement visibility). The plan optimizes polling (deltas, cursors,
  compression of shape, split catalog) and never calls it real-time
  networking. True real-time would need an external host and owner approval.
- **Single-instance SQLite.** Accounts and players live inside one artifact
  instance. No horizontal scale. Migration to an external database
  (Supabase/Firebase/Cloudflare were evaluated in Phase 3/4 and rejected)
  is a separate owner decision, not assumed here.
- **`@hatch/space-sdk` is a local file dependency**, not on npm
  (`package.json`). This repository preserves and documents the source; it
  does not run standalone outside the Muse runtime without replacing the
  action transport, `ctx.db`, and client build. The live game is upgraded
  through the artifact; the repo is synced from it.
- **No background scheduler.** Backups, arena reaping, and retention pruning
  cannot run on a timer. Anything scheduled is manual or piggybacks on
  player actions, and the UI must say so.
- **No payment provider.** Real payments stay off until the owner configures
  a provider and approves. The monetization phase builds architecture and
  catalog only, with $0 displayed until verified payments exist.
- **$0 infrastructure.** No paid APIs, graphics services, or hosting without
  owner approval. Art is original procedural/SVG/canvas work.

## 3. Data preservation rules (all phases)

- Preserve existing accounts, characters, inventory, XP, SNOW GOLD balances,
  quests, achievements, guilds, listings, and player records. No production
  data deletion, ever.
- Additive migrations only: new tables, new columns with defaults, new
  indexes. No column drops or renames. Character JSON fields default empty;
  normalization fills defaults without inventing progress.
- Verified backup before any migration phase: create backup, verify
  checksum, run isolated restore test, export a copy for the owner.
- `main` branch stays untouched until the upgrade passes testing and the
  owner approves. Work happens on branch `premium-relaunch`. The live
  artifact is edited in place only with owner-approved phase scope; each
  phase ends with a completion report (changed files, tests, known issues).
- Registration stays invite-only until production Super Admin ownership is
  confirmed secured. First registrant becomes Super Admin; that mechanism
  is unchanged until the owner decides otherwise.

## 4. Phase plan mapped to the codebase

### Phase 1 — Visual transformation

Files: `client/src/WorldCanvas.tsx` (rewrite renderer), `client/src/theme.css`
(real design tokens, font slot), `client/src/App.tsx` (icon component
replacing emoji glyphs), `server/src/game.ts` (catalog gains `art` keys
alongside existing `icon` emoji, additive), `client/src/types.ts`.

- Original procedural/SVG art direction: gold, emerald, crimson, icy blue;
  aurora sky, snowfall, day/night atmosphere per world, glowing decorations,
  ice architecture, layered terrain with texture variation instead of flat
  checkerboard.
- Character renderer: facing direction, walk/run/idle/attack/hit animations,
  class silhouettes (Phase 3), equipped outfit/weapon/pet/mount actually
  drawn, including equipped cosmetics.
- Camera smoothing, delta-time movement (fix frame-rate-dependent speed),
  damage numbers, skill effects, boss attack telegraphs.
- Icon set: one consistent original SVG icon family replacing emoji in HUD,
  nav, panels; catalog entities get drawn icons keyed by `art` id with emoji
  fallback during transition.
- Performance: offscreen caching of static terrain/decor, dirty-region
  redraw, pause rendering when panel covers world or tab hidden,
  `prefers-reduced-motion` support, low-end fallback quality toggle.
- Acceptance: side-by-side screenshots per region, 60 fps target on a
  mid-range phone profile, no gameplay behavior change.

### Phase 2 — Premium interface

Files: split `App.tsx` into modules (`client/src/panels/*`, `hud/*`,
`auth/*`), lazy-load admin panel, `theme.css` tokens, `types.ts`.

- HUD: top (level, XP bar, SNOW GOLD, HP/mana, event banner), left (quest
  tracker with multiple tracked quests, party frames), right (minimap,
  world info, notifications), bottom (skill hotbar once Phase 3 lands,
  inventory/equipment/character/map/social shortcuts).
- Screens: premium login/registration, character selection, character
  creation studio (class pick in Phase 3), profile, inventory, equipment,
  skill tree, quest journal, world map, dungeon selection, boss encounter,
  guild, friends, marketplace, cosmetic collection, events, leaderboards,
  achievements, settings.
- Responsive desktop/tablet/mobile layouts (today only one `sm:` breakpoint
  exists). Dialog semantics: focus trap, Escape to close, focus return.
  Persisted settings (snow, sound, quality).
- Every control wired to real data; no decorative buttons. Fix known client
  bugs here: logout token order, repeat-interact dead click, force flag,
  pending/disabled states, stable idempotency keys per user intent.
- Acceptance: every panel reachable and functional on phone and desktop
  widths; keyboard-only navigation of core flows.

### Phase 3 — Gameplay redesign

Files: `server/src/game.ts` (classes, abilities, monsters, dungeons),
`server/src/actions.ts` (combat engine, class migration), `schema.ts` +
additive migration (class columns/tables), client combat UI + hotbar.
Detail in GAMEPLAY-REDESIGN.md.

- Six classes with safe migration: existing heroes keep everything, choose
  a class free on next login or stay classless with a respec token; new
  heroes pick at creation.
- Combat: abilities with cooldowns, elemental damage, crit, dodge/defense,
  monster attack patterns, boss phases, party synergy, loot tables, combat
  log and statistics. Server-resolved, cooldowns enforced server-side;
  heartbeat cadence respected (no twitch mechanics polling cannot support).
- Progression: XP curve review, equipment rarity with real mechanics,
  crafting progression, specialization, exploration rewards, rare cosmetic
  drops.
- Dungeons: solo and party modes, objectives, multi-stage bosses,
  time challenges, weekly rotation, cosmetic rewards. Finish and verify
  existing unfinished systems first (boss payout, dungeon clear, event
  tiers) before expanding the catalog.

### Phase 4 — World expansion

Files: `game.ts` catalog (regions/zones/NPCs/quests), `WorldCanvas.tsx`
(per-region art), additive migration only if new state tables are needed.

- Preserve 6 regions / 30 zones; give each a stronger visual identity.
- New locations, added only where systems support them: Frostfall Capital,
  Northern Aurora Highlands, Crystal Caverns, Frozen Dragon Sanctuary,
  Winterfall Citadel, Enchanted Christmas Forest, Ancient Snow Temple,
  Celestial Ice Palace. Each with NPC stories, quest chains, hidden areas,
  rare resources, elite enemies, dungeon or world boss, secret achievements.
- Larger maps than 14×14 where the renderer and movement validation support
  it; pathfinding so characters stop walking through buildings.

### Phase 5 — Multiplayer and social

Files: `actions.ts` (sync deltas, chat cursors, trading), `schema.ts`
(trade tables), client social panels.

- Optimize heartbeat: delta presence (only changed players), chat cursor
  (only new messages), split static catalog out of `getState` (fetch once,
  version-keyed), field selection per panel. Target: order-of-magnitude
  smaller poll payloads; measure before/after.
- Player trading with escrow-style two-phase confirm, server-validated.
- Guild recruitment board, ranks, guild missions; player profiles; report/
  block/mute already exist, add profanity/link filtering.
- Fix movement cap properly (server-tracked speed budget, no idle banking)
  and presence refresh on move.
- Every multiplayer action server-validated; duplicate-session handling kept.

### Phase 6 — Monetization architecture

Detail in MONETIZATION-PLAN.md. Files: new server modules
(`server/src/payments.ts` abstraction), additive migration (products,
orders, entitlements, memberships, season pass), admin sections, client
store UI. Payments NOT activated: no provider keys, no checkout, $0 revenue
displayed until verified payments exist. Cosmetics only, no pay-to-win, no
gambling, core game free.

### Phase 7 — SNOW GOLD economy

Files: `actions.ts` ledger kinds, analytics queries, admin economy section.

- Ledger `kind` becomes meaningful: gameplay_earn, gameplay_spend,
  marketplace_sale, marketplace_purchase, admin_grant, reversal, welcome,
  event_reward, cosmetic_purchase. Backfill classification from notes where
  unambiguous; mark the rest legacy.
- Analytics definitions fixed: gameplay-earned excludes grants, reversals,
  transfers. Separate circulation, SNOW GOLD cosmetic sales, real-money
  purchases, refunds, provider fees, sponsorship, net revenue. Never mix
  virtual currency with business revenue.
- Issuance controls, reward caps, NPC pricing, marketplace fee, scarcity,
  inflation monitoring, fraud detection already exist; tune with corrected
  metrics.

### Phase 8 — Owner command center

Files: admin panel modules, `actions.ts` admin overview split into
per-section actions (stop returning everything on every call).

- Sections: overview, players, active/new/retention/session analytics,
  quest/dungeon/boss/guild/marketplace analytics, cosmetic/membership/
  season-pass sales, sponsorships, gross revenue, refunds, fees, net
  revenue, expenses, profit and loss, fraud, moderation, support, config,
  events, database health, security logs, backups.
- Formulas: gross = confirmed successful payments; net = gross − refunds −
  provider fees − recorded operating expenses; profit = net − additional
  expenses. Verified records only; $0 when none.
- Tighten staff visibility: player detail and ledger access per role, not
  all staff. Item grants get reason + confirmation like currency grants.

### Phase 9 — Retention and live operations

Daily login rewards, weekly challenges, monthly seasonal events, guild
competitions, world boss schedules (announced windows, since no scheduler),
community objectives, seasonal collections, leaderboard seasons, onboarding,
returning-player rewards. Fair rewards; no manipulative timers, deceptive
scarcity, or gambling mechanics.

### Phase 10 — Security and production readiness

Detail in SECURITY-REVIEW.md. Movement cap fix, payload split, analytics
definitions, session hardening (idle timeout, rotation on privilege change),
schema/migration drift repair (declare indexes/PKs in `schema.ts`), foreign
keys or documented application-level integrity, backup procedure within
runtime limits (manual, exported offsite by owner; never claim automation),
rate-limit honesty (in-memory, per-instance).

### Phase 11 — Testing and deployment

Detail in QA-TRACKER.md. Full matrix: auth, migration of existing accounts,
movement, combat, skills, gathering, crafting, quests, XP, inventory,
equipment, marketplace, trading, multiplayer, guilds, parties, bosses,
dungeons, cosmetics, payment webhook verification (sandbox provider only,
once owner configures), refunds, admin authorization, backup/restore,
mobile responsiveness. TypeScript checks and production build each phase.
Two-human live session required before public opening. Critical/high issues
fixed before a feature is called complete.

## 5. Branch and release workflow

1. Create branch `premium-relaunch` from `main`. All plan documents and
   phase work land there first.
2. Live game changes go through the artifact with owner-approved scope per
   phase; source is re-exported and synced to the branch after each phase.
3. Each phase: backup → implement → test (QA-TRACKER criteria) → completion
   report → owner review.
4. Merge to `main` only after the upgrade passes testing and the owner
   approves. No destructive deployment without approval.

## 6. What this plan does not promise

- No revenue guarantee. Monetization is architecture plus cosmetics;
  income depends on players existing.
- No real-time networking on the current runtime.
- No standalone runnability of this repo without replacing the Muse SDK
  layer.
- No automated backups without a scheduler.
- No public launch until Super Admin ownership is secured, critical
  security items are fixed, and a two-human session passes.
