# Christmas Kingdom — Phase 8 Report: Final Security Audit and Public Beta

Date: 2026-12-12. Version: Beta 0.8.0 · Phase 8.
Scope: verification of the Phase 8 build (controlled beta registration, terms/
privacy/community rules, bug reporting and support tickets, maintenance and
announcement notices, public status, release notes) plus economy, multiplayer,
world, backup/recovery and performance QA. No game systems were rebuilt or
removed; all seven earlier phases and all player data are preserved.

**This report is a self-audit by the builder. It is not independent
certification, and no independent security certification is claimed.**

**Real-money revenue is $0.** No payment provider is connected, no token or
smart contract is deployed, and no verified sponsorship payments are recorded.
SNOW GOLD is an in-game accounting unit only — not crypto, not redeemable cash.

**Public registration must not be opened until Super Admin account ownership
is secured.** The first production registrant becomes Super Admin. Sandbox QA
accounts do not secure production ownership; the owner must register first in
production before sharing the game or opening the beta.

## How testing was done (honesty note)

All live tests ran against the isolated sandbox database with four independent
QA accounts created for this phase (one Super Admin, three players). They are
real authenticated accounts exercising the real server actions, but they were
operated by the builder agent — **this is not a two-human live session**, and
that remains unclaimed. Production player data was not touched. Passwords,
session tokens and recovery codes are not reproduced in this report.

## Audit findings

### Fixed during Phase 8 verification

1. **Backup payload omitted Phase 8 and social tables.** The manual backup did
   not include beta invites, support tickets, friendships, blocks, chat mutes,
   parties/invites, guild invites, boss damage, security events, sponsor
   impressions, chat log, or terms-acceptance timestamps. Fixed: all are now
   included. Invite code hashes remain excluded, like password/recovery/session
   hashes, because they are credential hashes; staff re-issue invites after a
   restore.
2. **Stale NPC help text** said "100 quests"; corrected to 132.

### Remaining vulnerabilities and limitations (not hidden)

- **No critical vulnerability was found in the tested paths**, but this was a
  self-audit of the application layer, not a penetration test of the hosting
  runtime. Transport security, runtime isolation and platform patching are the
  host's responsibility and were not independently verified.
- **Movement speed check has no distance cap.** The anti-teleport rule allows
  `4 + elapsed × 9` tiles since the last move, so after idling, a single large
  jump within the map passes. Bounds, collision and zone gates still apply, and
  gathering/combat re-check server position, so this cannot mint rewards, but a
  modified client can reposition faster than walking after idle periods.
- **Presence updates only on the mover's heartbeat.** A `move` does not refresh
  the presence row, so other players see the new position only after the
  mover's next ~2 s sync plus their own next poll (see latency below).
- **Full-state responses are large** (~99–109 KB per normal action,
  ~161–198 KB for admin actions) because the whole catalog ships every time,
  including to unauthenticated callers. The catalog is public game data, so
  this is a bandwidth/performance issue, not a data leak, but it will hurt on
  slow mobile connections. Catalog-once + delta state remains future work.
- **Analytics definitions inflate "earned" totals.** `gold_earned` and earned
  metrics count admin grants and reversal/refund credits, so they overstate
  gameplay earnings. Balances and circulation stay exact; the labels should
  not be read as pure gameplay income.
- **Daily-claim metadata records `gold: 0`** even though the ledger correctly
  pays +50. Reporting inconsistency only; no balance impact.
- **Session token lives in browser localStorage** (client `api.ts`). Any future
  XSS would therefore be session-stealing; no XSS sink was found (see below),
  but this raises the stakes of keeping it that way. CSRF is largely
  inapplicable because auth is a bearer token in the request body, not a
  cookie — verified by inspection, not by a browser CSRF test.
- **Rate limits are in-memory** and reset on restart; they slow abuse but are
  not a distributed defence. Login/recovery limits were code-inspected, not
  brute-forced live (to avoid locking QA accounts for an hour).
- **Backups are manual.** The schedule setting records intended cadence only;
  this runtime has no reliable background scheduler. **Automated backups are
  not claimed.** Restore is isolated validation plus supervised re-import, not
  a one-click production overwrite.
- **Single-instance storage.** Accounts and players live inside this artifact
  instance. A public multi-instance launch is the point to re-evaluate
  Supabase with owner approval; no migration was done.

## Security test evidence

Live-tested in sandbox:

- Registration without terms acceptance: rejected.
- First sandbox account became Super Admin; afterwards registration without an
  invite code: rejected ("invite-only beta"). Wrong invite code: rejected and
  a `beta_invite_rejected` security event recorded. Valid invite: accepted.
- Reserved hero name "Santa": rejected.
- Forged all-zero session token on `sync`: rejected ("Please log in").
- Wrong password: generic "Username or password is incorrect."
- Player attempting admin `grant_gold`: denied and logged (`admin_denied`
  audit + security event).
- Grant without a recorded reason: denied. Grant over 1,000 without
  confirmation: denied.
- Marketplace IDOR: cancelling another player's listing denied; buying your
  own listing denied.
- Support-ticket IDOR: closing another player's ticket returns "Ticket not
  found."
- Chat spam: identical repeat within 30 s rejected.
- Duplicate game client for one account: second `clientId` flagged
  `duplicate: true` while the first heartbeat is fresh.
- Region gates: Frozen Mines denied at total level 9 (needs 12); Ice Kingdom
  denied at 9 (needs 20).

Code-inspected (not all live-exercised):

- Passwords/recovery codes: PBKDF2-SHA256, 210,000 iterations, random salts.
  Session tokens: random 32-byte values, only SHA-256 hashes stored, 30-day
  expiry, expired-session pruning, max 10 live sessions per account.
- Dummy-hash verification for unknown usernames (timing-disclosure reduction).
- Rate limits: register 60/min global + 10/hr per username; login 120/min +
  15/hr; recovery 60/min + 10/hr; chat 20/min/account; sync 120/min/account;
  other game actions 240/min/account.
- Authenticated actions serialized through a global queue; `requestId`
  idempotency recorded for most actions (not `move`/`sync`).
- Database access via Drizzle query builders/parameterized predicates; no raw
  SQL injection path identified in inspected code. Client/server grep found no
  `dangerouslySetInnerHTML`, `innerHTML`, `eval(` or `document.write`.
- CSV export neutralizes spreadsheet formula injection (`= + - @` tab CR).
- Six staff roles with server-enforced least-privilege permission map;
  `beta_manage` and `roles_manage` are effectively Super Admin only.
  Destructive actions require `confirm: "CONFIRM"`, including opening public
  beta, role changes, suspending accounts, and grants over 1,000.

Not tested live: password-recovery success path (would rotate QA credentials),
session-cap eviction, per-role boundary matrix for all six staff roles (Phase 7
tested these; Phase 8 re-verified player denial and Super Admin flows),
browser-level XSS/CSRF execution.

## Economy test results

All amounts SNOW GOLD, sandbox:

- Welcome grants: 3 heroes × 50 = 150 circulation, each with a ledger row.
- Admin grants with reason + confirmation: +1,000 and +2,000 recorded in
  ledger and audit.
- Marketplace: 1 Tree Decoration listed at 200; sold for 200, seller received
  190, fee 10 (exactly 5%) burned; circulation 3,150 → 3,140.
- Marketplace reversal: item returned, buyer refunded the full 200 including
  fee, circulation restored to exactly 3,150; second reversal denied.
- Cosmetic purchase 600 (Crimson Santa Outfit), duplicate purchase denied,
  earnable-only Starlight Outfit purchase denied; reversal refunded 600,
  removed the cosmetic, circulation restored exactly.
- Negative balance prevented: buying a 2,400 cosmetic with 1,050 denied;
  selling an unowned item denied.
- Concurrent daily claims (two parallel requests, different request IDs):
  exactly one paid +50, the other rejected; one claim row.
- Idempotent replay of the same `requestId`: original message returned, no
  balance/ledger/claim change.
- Concurrent marketplace buys of one listing by two accounts: exactly one
  succeeded, the other got "Listing not found"; fee burned once.
- Gift Hunt claim paid +80 once; duplicate claim denied; wrong-world claim
  denied with hint. Dragon Festival tier claim at 1/5 hits denied with
  progress. Twelve Days claim at 0/3 denied with progress.
- Tree Festival contribution: 1 decoration → goal 1/60, guild contribution
  counter incremented.
- Ledger consistency: per-account ledger sums matched balances exactly
  (1,050 / 900 / 2,290 = 4,240 circulation at that checkpoint). Admin
  integrity check: 8/8 healthy (no orphans, no negative balances, claims
  unique, listings valid, sessions/presence sane, ≥1 Super Admin).
- Merchant buy/sell arbitrage floor and dynamic NPC pricing: code-inspected;
  not live-tested under changed admin price settings.

## Multiplayer test evidence

Two independent player accounts (plus the Super Admin account), sandbox:

- Simultaneous presence: each saw the other online with name, appearance
  (hair/outfit/pet), total level, world, position and animation. Online count
  reflected fresh presence rows only (2 while both heartbeating, dropping to
  1/0 as heartbeats went stale past the 15 s TTL — no simulated counts).
- Movement: QaAlpha moved (7,7) → (6,6). QaBeta's immediate sync still showed
  (7,7) because presence refreshes on the mover's heartbeat; after QaAlpha's
  next sync, QaBeta saw (6,6). Animation state (`walk`/`idle`) propagated.
- Chat: global, local, guild, party and private messages all delivered to the
  intended recipients; private message visible only to sender/recipient in the
  returned chat; repeat-spam rejected.
- Friends: request → accept → friend listed online with location.
- Party: create → invite → accept; party membership and join message visible
  to both; party chat delivered.
- Guild: create "QA Snowguard" → invite → accept; leader/member roles,
  guild achievements and leaderboard present; guild chat delivered.
- Shared boss: both travelled to the Arena, Ice Dragon encounter started at
  1,500 HP; QaAlpha hit for 7 (HP 1,493), QaBeta crit for 16 (HP 1,477);
  participant damage rows (7 and 16, 1 hit each, party damage 23) consistent
  across accounts. **Boss kill and reward payout were not verified** — fresh
  heroes dealing 7–16/hit against 1,477 remaining HP while taking 17–18
  breath damage per hit cannot legitimately finish it in a QA session.
- Disconnect/reconnect: explicit disconnect removed presence immediately
  (online count 2 → 1); reconnect restored presence with position/state
  intact.
- Duplicate session: second client for the same account flagged duplicate.
- Concurrent reward claims: daily-claim race paid exactly once (above).

### Synchronization latency (measured model, honest limits)

There is no WebSocket channel in this runtime; the client heartbeats every
2,000 ms (`refetchInterval: 2000` in `App.tsx`). Server processing observed in
sync responses was roughly 45–180 ms (presence `lastSeenAt` to `serverTime`).
Visibility delay for another player's movement is therefore dominated by
polling: up to ~2 s waiting for the mover's next heartbeat plus up to ~2 s
waiting for the viewer's next poll — **worst case ~4 s, typical ~2 s** — plus
request time. Movement will look stepped compared with a true socket. Chat,
boss HP and party/guild state ride the same heartbeat. This is acceptable for
a controlled beta and is the main known multiplayer limitation.

## World completion status

Verified by importing the game catalog and by live travel/claims:

- 6 regions, 30 zones (Village 9, Forest 4, Mines 5, Workshop 4, Ice Kingdom
  4, Arena 4), 132 quests, 48 resource nodes, 18 monsters, 18 NPCs, 22
  recipes, 24 achievements, 52 items, 19 cosmetics, 4 co-op bosses,
  12 gift spots (2 per region), 6 expedition checkpoints, 12 Twelve Days
  missions, 8 event badges. No duplicate quest or zone IDs.
- Live travel: Village and Arena entered and discovered with exploration XP;
  Mines (total level 12) and Ice Kingdom (20) correctly denied at level 9.
  Forest and Workshop are ungated in the catalog; not every one of the 30
  zones was physically visited in this session, and that is not claimed.
- Ice Kingdom interior: Ice Caves, Frozen Fortress and Royal Dungeon exist as
  gated zones on the Ice Kingdom map (Exploration 5 / Combat 8 / Combat 10),
  not as separate interior scenes. Interior play was **not** verified live
  (requires total level 20 progression).
- Dungeon completion: 3 stages defined (Ice Knight, Frost Guard, Dungeon
  Warden); a full clear was **not** verified.
- Boss reward payout: **not** verified (see multiplayer). Reward formula and
  eligibility (≥30 damage, once-only) are code-inspected.
- Level-gated gifts: Hidden Glen (Exploration 3), Mines Level 3 (Mining 5)
  and Ice Caves (Exploration 5) spots exist with server-side coordinates;
  their success paths were **not** reached. Village gift success + duplicate
  + wrong-world denial verified live.
- Seven seasonal events: Gift Hunt success path verified; Tree Festival
  contribution verified (completion payout at 60 not reached); Dragon
  Festival and Twelve Days eligibility denials verified (tier/mission success
  not reached — Twelve Days is one mission per UTC day by design, so full
  completion cannot be shown in one session); Snowball Championship, Gift
  Factory completion and Winter Treasure Expedition success paths were **not**
  completed in this session and are not claimed.

## Support tickets and beta transitions

- Player filed bug ticket #1; staff replied and set `in_progress`; the player
  saw the staff reply in their ticket list; player closed the ticket.
  Another player closing it was denied as not found.
- Beta mode transitions (sandbox only): invite → closed (registration denied
  even with a valid invite) → open attempted without confirmation (denied) →
  open with confirmation (registration without invite succeeded) → back to
  invite. Mode changes audit-logged and recorded as security events.
  Production registration was not opened.

## Backup and recovery results

- Manual backup #1: 13,810 bytes, SHA-256 recorded; payload inspected —
  accounts with roles (Super Admin preserved), 3 heroes with balances, 16
  ledger rows summing to exactly the 4,240 circulation, settings
  (`beta_mode: invite`), guild/members, boss encounter; no password, recovery
  or session hashes anywhere in the payload.
- After the Phase 8 table fix, backup #2: 18,954 bytes including beta invites
  (hashes excluded), support tickets, friendships, parties, chat log and the
  rest. Checksum verification: OK. Isolated restore test: **PASSED** — 4
  accounts, 3 heroes, 16 ledger rows parsed and referentially consistent;
  production/sandbox live data not modified.
- Recovery procedure (in the admin Backup tab): create manual backup before
  risky changes, download JSON off-game, verify checksum, run isolated
  restore test; real restore is a supervised re-import by a Super Admin —
  players re-register or use recovery codes because credential hashes are
  never exported. Retention keeps at least the 3 newest backups (90-day
  default window).
- **Automated/scheduled backups are not claimed** — no reliable background
  scheduler exists in this runtime.

## Performance measurements

- Client bundle: 711,683 bytes single-file HTML (2026-12-12 build).
- Action payloads: ~99–109 KB normal full-state responses; ~161–198 KB admin
  responses (catalog shipped every time — main optimization target).
- Sync server processing: ~45–180 ms observed; movement visibility ~2 s
  typical, ~4 s worst case due to 2 s heartbeat polling (above).
- Concurrency exercised: up to 3 accounts, parallel claim/buy races resolved
  correctly by the serialized action queue. No load test beyond that; large
  inventories and memory consumption were not measured and are not claimed.
- Disconnect recovery verified live; no timeouts observed during QA.

## Deployment costs

$0 upfront under the current architecture: existing artifact runtime and
database, no external services, no payment provider, no wallet/gas, no paid
APIs. BNB Chain (56) and Base (8453) remain prepared-not-deployed. Payment
readiness is architectural only (cosmetic-only, no pay-to-win/gambling/paid
entry); activating any provider needs owner approval and compliance review.

## Public beta readiness

Ready for a **controlled, invite-only beta** once the owner secures the
production Super Admin account by registering first. Before opening public
registration: confirm Super Admin ownership, create invite codes, publish an
announcement, and take a manual backup. Known limits to accept or fix first:
~2 s heartbeat sync feel, large full-state payloads, manual backups,
single-instance storage, and the unverified success paths listed above (boss
kill payout, dungeon clear, Ice Kingdom interior play, community-goal
completion payouts, Snowball/Expedition/Gift Factory completion, two-human
session). None of these block an invite-only beta; they should block any
claim that the game is fully verified or production-hardened.
