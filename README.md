# Christmas Kingdom

A playable browser Christmas-fantasy MMORPG: hero creation, six regions and
30 zones, 132 server-validated quests, 9 skills, gathering, crafting, combat,
cooperative bosses, real multiplayer (presence, chat, friends, parties,
guilds), a SNOW GOLD economy with a full currency ledger, seasonal events, a
cosmetic store, a 13-section admin command center, and an invite-only public
beta.

SNOW GOLD is an in-game accounting unit only — not crypto, not cash, not
redeemable. No token or smart contract is deployed, no payment provider is
connected, and real-money revenue is $0. Core gameplay is free; there is no
gambling, no paid-entry competition, and no pay-to-win.

## Architecture

- **Client** (`client/src/`): React 19 + TypeScript, Tailwind CSS v4. The
  world renders on a canvas (`WorldCanvas.tsx`); `App.tsx` holds the game UI
  panels. The client sends intents only — it cannot grant XP, gold, items, or
  rewards.
- **Server** (`server/src/`): typed, server-authoritative actions
  (`actions.ts`) over a SQLite database via Drizzle ORM (`schema.ts`).
  `game.ts` holds the shared game catalog and rules (regions, zones, quests,
  monsters, NPCs, recipes, achievements). Mutations are serialized,
  rate-limited, and idempotent via request ids (`processed_requests`).
- **Accounts**: PBKDF2-SHA256 password hashing (210k iterations, per-user
  salt), 30-day sessions stored as SHA-256 token hashes, one-time recovery
  codes (hashed, rotated on use). The first registered account becomes Super
  Admin.
- **Multiplayer**: the host runtime exposes request/response actions only —
  no WebSocket channel — so presence, movement, chat, and boss state sync via
  a server-authoritative heartbeat (`sync` every ~2 s, movement interpolated
  client-side). Typical movement visibility is ~2 s, ~4 s worst case.
- **Economy**: every SNOW GOLD movement writes a ledger row with
  balance-after. Marketplace sales burn a configurable fee (default 5%).
  NPC prices react to real demand and marketplace supply. Rewards use
  once-only claim keys, so duplicate claims are rejected.
- **Database**: SQLite, schema in `server/src/schema.ts`, migrations in
  `drizzle/` (0001–0008). Player data lives in the running instance's
  database file, which is **not** part of this repository.

## Running locally

This codebase was built as a Muse TypeScript web artifact ("space") and
depends on the `@hatch/space-sdk` package, which `package.json` references
as a local file dependency (`file:/opt/hatch/skills/spaces/ts-runtime/dist/space-sdk.tgz`).
That SDK provides the action runtime, database access, and client bundling,
and it is not published to npm — so `bun install` will not resolve outside
the Muse environment, and the game cannot be run standalone from this
export alone without replacing that SDK layer (action definition/transport,
`ctx.db`, and the client build in `client/build.mjs`).

Within an environment that provides the SDK, the package scripts are:

```sh
bun install
bun run typecheck   # tsc --noEmit for client and server
bun run build       # bundles server actions and the client
```

No environment variables are required; there is no `.env` file and no
external service, API key, wallet, or paid infrastructure.

## Repository layout

```
client/    React client (src/App.tsx, WorldCanvas.tsx, api.ts, types.ts, theme.css)
server/    Server actions, game catalog/rules, Drizzle schema (src/)
drizzle/   SQLite migrations 0001–0008 + meta/_journal.json
*.md       DATA-PLAN.md and PHASE3-REPORT.md … PHASE8-REPORT.md
space.json Artifact metadata (name, slug, entry point)
icon.webp  Game icon
```

## Phase history

All phases were built additively on the existing game; existing accounts,
heroes, inventory, XP, SNOW GOLD, quests, and achievements were preserved at
every step. Full detail and QA evidence are in the phase reports.

- **Phase 3 — Production hardening and player persistence**
  (`PHASE3-REPORT.md`): real accounts with recovery codes, persistent heroes,
  server-validated economy with ledger and duplicate-claim protection,
  role-based admin with audit logs and backup export. Supabase Free and
  Firebase Spark were evaluated; the existing zero-cost SQLite storage was
  kept (see `DATA-PLAN.md`).
- **Phase 4 — Real-time multiplayer engine** (`PHASE4-REPORT.md`): presence
  with movement/animation sync, global/local/guild/party/private chat with
  mute and block, friends, parties, guilds, and the cooperative Ice Dragon
  with shared health — over ~2 s heartbeat sync, since the runtime has no
  WebSocket channel.
- **Phase 5 — Complete six-world expansion** (`PHASE5-REPORT.md`): Christmas
  Village, Snowflake Forest, Frozen Mines (total level 12), Santa's Workshop,
  Ice Kingdom (total level 20), and Christmas Arena — 30 zones, interactive
  world map, 132 quests, 48 resource nodes, 18 monsters, 18 NPCs, 22
  recipes, 24 achievements, free-entry arena duels and rankings.
- **Phase 6 — Economy, events and rewards engine** (`PHASE6-REPORT.md`):
  SNOW GOLD circulation/inflation analytics, dynamic NPC pricing, configurable
  marketplace fee burned on sale, abuse detection, seven seasonal events
  (12 Days of Christmas, Santa's Gift Hunt, Ice Dragon Festival, Snowball
  Championship, Christmas Tree Festival, Gift Factory Challenge, Winter
  Treasure Expedition), guild contribution tiers, event badges, a 19-item
  cosmetic store priced in earned SNOW GOLD, and sponsorship tracking.
  BNB Chain and Base integration is preparation only — nothing deployed.
- **Phase 7 — Advanced admin command center** (`PHASE7-REPORT.md`): 13 admin
  sections, six least-privilege staff roles enforced server-side,
  confirmation on destructive actions, full audit/security logging,
  real-data-only statistics, CSV/JSON exports, and manual backups with
  SHA-256 verification and a passed isolated restore test.
- **Phase 8 — Final security audit and public beta** (`PHASE8-REPORT.md`):
  invite-only beta registration with hashed invites and terms acceptance,
  public status/announcements/release notes, terms/privacy/community rules,
  bug and support tickets, admin Beta & Support controls, and
  payment-readiness reporting (no payments activated, revenue $0). The
  report is a builder self-audit, not independent certification.

## Known limitations (from the phase reports)

- Sync is ~2 s heartbeat polling, not WebSockets; storage is single-instance
  and does not horizontally scale.
- Not yet claimed as verified: a two-human live session, a full boss-kill
  reward payout, a dungeon clear, Ice Kingdom interior play, and several
  event completion paths.
- Backups are manual (no runtime scheduler); restore is validated in
  isolation only, never as a production overwrite.
- Public registration must not open until the owner's Super Admin account is
  secured — the first production registrant becomes Super Admin.
