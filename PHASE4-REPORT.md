# Christmas Kingdom — Phase 4 Delivery Report
Real-Time Multiplayer Engine · 2026-12-12

Zero upfront cost preserved. No paid service, no migration, no contract,
no token. SNOW GOLD remains an in-game accounting unit, never cash/crypto.
No fake players, no simulated online counts, no bot heroes. All existing
accounts, characters, inventory, XP, SNOW GOLD, quests and achievements are
preserved — Phase 4 is additive (new tables + new actions + new panels).

## Infrastructure assessment (done first, as requested)
- Existing server: typed request/response server actions over the artifact's
  own SQLite database (Drizzle), serialized mutations, idempotency keys,
  PBKDF2 accounts, hashed sessions (Phase 3).
- WebSocket support: **this runtime exposes no WebSocket channel** — actions
  are request/response only, and there is no persistent socket server to
  attach to inside the artifact. A true WebSocket game server would require
  an external host (below) and the owner's account + approval to migrate.
- Chosen transport (zero cost, no migration): **server-authoritative
  heartbeat sync** — each client calls `sync` every ~2 s, publishing its
  validated position/animation and receiving live presence, chat, friends,
  party, guild and boss state. Movement is interpolated client-side between
  heartbeats. This is genuine multiplayer between real accounts on shared
  server state; it is not simulated. Latency is ~0–2 s instead of the
  ~50–200 ms a WebSocket would give.
- Single-instance storage: safe for concurrent multiplayer at this scale
  because every mutation is serialized in-process and character saves are
  version-checked; presence/social/boss rows are ordinary shared tables.
  It does not horizontally scale — one instance is the ceiling.

### Zero-cost external options evaluated (checked 2026-12-12, not adopted)
- **Supabase Free**: 200 concurrent Realtime connections, 100 msgs/s,
  2M Realtime messages/month, 500 MB Postgres, 50k MAU; free projects pause
  after ~1 week of inactivity; needs owner-created project + keys.
  Source: https://supabase.com/docs/guides/realtime/limits
- **Firebase Spark**: Realtime Database 100 simultaneous connections,
  1 GB stored, 10 GB/month downloads; server-authoritative economy would
  need Cloud Functions (Blaze) for full validation; needs owner Google
  project. Source: https://firebase.google.com/docs/database/usage/limits
- **Cloudflare Workers + Durable Objects (Free)**: SQLite-backed Durable
  Objects with WebSocket hibernation; 100k requests/day (incoming WS
  messages count, 20:1), 13,000 GB-s/day duration, 5 GB storage; over-limit
  operations fail until 00:00 UTC rather than billing. Cloudflare Pages
  alone is static hosting and does **not** provide a persistent game
  server — Durable Objects would be the game server. Needs owner Cloudflare
  account + a separate Worker deployment.
- Recommendation if/when true WebSockets are wanted: Cloudflare Durable
  Objects (one object per world) or Supabase Realtime, **only with owner
  approval** — no migration was performed in Phase 4.

## Architecture
- Presence: `presence` row per account (clientId, world, x, y, anim,
  connected/updated timestamps). Online = heartbeat within 15 s. One live
  client per account: a second tab/device gets `duplicate: true` and a
  "Play here instead" takeover button. `disconnect` on pagehide/logout;
  stale rows pruned. Client auto-reconnects (query retry + refetch) and
  shows a reconnecting banner on failure.
- Position/animation sync: sync carries position intent + anim
  (idle/walk/battle); server re-validates bounds, collision and speed
  (anti-teleport, audit-logged on rejection) exactly like `move`. Other
  heroes render in-world with appearance, pet, equipment, name, level and
  guild tag, interpolated between heartbeats.
- Chat: channels global / local (same world) / guild / party / private,
  timestamps, channel-scoped visibility enforced server-side (private and
  guild/party messages never leak into full state), 20 msgs/min rate limit,
  identical-repeat spam block (30 s), player mute/block (blocked senders
  hidden + cannot PM/invite you), admin mute/unmute + message deletion,
  all moderation audit-logged. NPC helper replies remain global-only.
- Friends: request/accept/reject/remove, online status, join friend's
  location (world level + energy checked), party/guild invite shortcuts.
- Parties: create (max 5), invite/accept/decline (10-min expiry), leave
  (leadership transfers), leader kick, party chat, rally call, member HUD
  with level/world/online, shared boss damage total.
- Guilds: create (unique name, description), leader/officers/members,
  invite/accept/decline (leader+officers invite/kick, leader manages
  officers), leave (leadership succession, disband when empty), guild
  chat, guild achievements (quests/boss/gather/members), guild leaderboard
  by total XP. One guild per hero.
- Cooperative Ice Dragon: shared encounter in the Christmas Arena
  (1,500 HP, 10-min window, 5-min recovery cooldown, max 20 heroes).
  Server-rolled damage from real attack power, 2.5 s hit cooldown,
  2 energy/hit, dragon breath retaliation (fainting keeps your damage),
  individual damage/hits table, party damage total, global start/victory
  announcements. On defeat: completion verified once inside the serialized
  mutation; every participant with 30+ damage is rewarded exactly once
  (`rewarded` flag + ledger row): SNOW GOLD and combat XP by damage share,
  Dragon Scale at 100+ damage, 25% Star Shard. Solo dragon battle from
  earlier phases is unchanged.
- Shared village/world: all connected players see the same presence, chat,
  party/guild state, boss HP and event switches from the same server rows;
  NPCs are shared catalog content with global helper chat.

## Database changes
Migration `drizzle/0004_phase4_multiplayer.sql` (additive only):
chat_log gains channel/world/recipient/guild/party columns (legacy rows
default to global); new tables presence, friendships, blocks, chat_mutes,
parties, party_members, party_invites, guilds, guild_members,
guild_invites, boss_encounters, boss_damage, with unique indexes
(friend pair, block pair, one party/guild per account, guild name).

## Multiplayer test results (sandbox, 2026-12-12)
Two independently authenticated **sandbox QA accounts**
(qa_mp_alpha_1212 / QaAlpha, qa_mp_beta_1212 / QaBeta) driven through the
published server actions. These exist only in the sandbox database copy —
no test/fake accounts were created in production, and no production data
was seeded. A two-human, two-device live test still needs the owner plus a
second real player after release; that has **not** been done yet.
1. Same world + presence: both synced in Christmas Village,
   onlineCount = 2, each saw the other online with appearance/level.
2. Movement sync: Alpha moved to (5,5) anim=walk; Beta's next sync showed
   Alpha at (5,5) walking. Beta at (9,8) likewise visible to Alpha.
3. Duplicate session: Alpha syncing from a second clientId returned
   duplicate=true and did not move the hero.
4. Chat: Alpha global message and private message both arrived in Beta's
   sync; identical repeat within 30 s rejected as spam.
5. Friends: request → accept → both friend lists show each other;
   Beta used Join Friend to travel to Alpha's Arena location.
6. Party: create → invite → accept; party chat join message stored;
   member list shows leader + member.
7. Guild: create "QA Snow Knights" → invite → accept; guild chat join
   message stored; leaderboard + achievements returned.
8. Co-op boss: encounter started at shared 1500 HP; Alpha hit for 6
   (1494), Beta crit for 16 (1478); both saw both participants,
   partyDamage = 22; immediate re-attack rejected by 2.5 s cooldown.
9. Disconnect/reconnect: Beta disconnect → Alpha saw Beta offline;
   Alpha re-sync → online again. Presence expiry (15 s) also observed.
10. Unauthorized: sync with no session token rejected
    ("Please log in to play Christmas Kingdom.").
11. Moderation: admin muted Beta 5 min (audit-logged admin_mute).

Not live-verified: full boss defeat + reward payout (1,500 HP is not
killable by two level-1 QA heroes inside the test window; the defeat path
— eligibility, once-only `rewarded` flag, ledger — is code-reviewed and
uses the same serialized/idempotent machinery as Phase 3 rewards), and
the two-human device test above. Do not claim either as done.

## Security test results
- All multiplayer actions go through the Phase 3 guard: session required,
  serialized mutations, per-account rate limits (sync 120/min, chat
  20/min, game 240/min), idempotency keys on non-sync mutations.
- Position manipulation: sync/move share bounds+collision+speed checks;
  rejections audit-logged (sync_move_rejected / move_rejected).
- Channel privacy: private/guild/party/local visibility filtered
  server-side per viewer; blocked/muted senders hidden; PMs and invites
  from blocked players rejected.
- Role checks: guild officer/leader powers, party leader kick, admin
  mute/delete-message all enforced server-side; admin attempts by players
  remain denied + logged (Phase 3).
- Duplicate rewards: boss rewards gated by encounter status transition +
  per-participant rewarded flag inside the serialized queue; economy
  ledger unchanged.
- Item transfers: no new transfer path added; marketplace rules unchanged
  (own-listing/cancel-own/ownership checks from Phase 3).
- Security events recorded: duplicate-session handling, move rejections,
  block/mute, guild create/kick, boss start/defeat/faint, admin
  mute/unmute/delete-message — all in audit_log.

## Known limitations
- ~2 s sync latency (heartbeat polling, not WebSocket). Fast PvP would
  need the external WebSocket host evaluated above + owner approval.
- Single-instance storage; presence/rate-limit state is per-instance.
- Boss defeat payout not yet live-verified (see tests); balance (1,500 HP)
  assumes geared heroes/parties — solo low-level heroes will not finish
  in 10 minutes, by design for a co-op encounter.
- No profanity filter (mute/block + admin moderation instead), no email
  verification, first-registrant-admin caveat from Phase 3 still applies:
  **the owner must register the first production account before sharing.**
- Chat history returns the latest 80 visible messages; no pagination.
- Guild/party invites have no push notification — they appear on sync
  (badge on the People tab).

## Hosting costs
$0. Runs entirely on the existing artifact instance and database.
External options above are also $0 at free tier but were not adopted.

## Remaining bugs / next steps
1. Owner + second human: register, log in on two devices, verify movement
   smoothness and boss defeat payout live; tune boss HP if needed.
2. Decide on WebSocket migration (Cloudflare Durable Objects recommended)
   if sub-second sync is required — owner approval + account needed.
3. Phase 3 unresolved items still open: backup restore/import, claim code
   for first-admin, external security audit before public launch.
