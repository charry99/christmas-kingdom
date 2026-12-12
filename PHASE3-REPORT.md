# Christmas Kingdom — Phase 3 Delivery Report
Production Hardening and Player Persistence · 2026-12-12

Zero upfront cost preserved. No paid service, no contract, no token.
SNOW GOLD remains an in-game accounting unit, never redeemable cash/crypto.
No fake multiplayer, no fabricated player activity, no simulated backend.

## Database architecture (decision)
Evaluated Supabase Free and Firebase Spark against the existing architecture
(see DATA-PLAN.md). Chosen: keep the artifact's existing server database
(SQLite via Drizzle, typed server actions only). No migration — existing
storage does not fail documented reliability/security requirements for the
current single-instance deployment, per the quality gate.
- Supabase Free: needs owner-created external project + keys; free projects
  pause after inactivity. Re-evaluate (preferred) at public multi-instance
  launch, with owner account + approval.
- Firebase Spark: needs external Google project; server-authoritative
  economy would need Cloud Functions, risking the zero-cost rule.
- Limitation: accounts/players live inside this artifact instance.

Tables: accounts, sessions, processed_requests, characters, ledger,
listings, chat_log, audit_log, settings. Migration
`drizzle/0003_accounts_sessions_economy_hardening.sql`.

## Features completed
- Accounts: register/login/logout, profile, 30-day sessions (SHA-256 token
  hashes only), PBKDF2-SHA256 passwords (210k iterations, per-user salt),
  one-time recovery codes (hashed, shown once, rotated on use/regeneration),
  change password, sign out everywhere, delete account. First account =
  admin and adopts any legacy unowned hero + listings.
- Persistence: characters, skills/XP, inventory, bank, equipment, SNOW GOLD,
  quests, achievements, statistics/counters, event claims, energy, position.
- Server economy: single gold gateway (integer, never-negative, ledger row
  with balance-after for every transaction), ownership checks on
  sell/bank/marketplace/craft/equip, idempotency keys on every mutation
  (replays return original outcome, pruned after 7 days), serialized
  mutations (no read-modify-write races), per-account rate limits.
- Gameplay: equipment with skill requirements, health + energy (regen,
  action costs, food, inn rest), combat drops (+12% hot cocoa), server
  respawn timers, quest prerequisite chains (5 active max), skill unlocks,
  claimable achievements, movement bounds/collision/anti-teleport checks,
  gathering/combat distance checks.
- Admin: role-based access (admin/player), audit log (including denied
  attempts), reward grants, role changes, suspend/reinstate, event
  switches, character reset, backup export. No admin credentials in client.
- Real other-player presence (same-world heroes, online <5 min), live
  cross-account chat, real leaderboards (10 boards, top 25 by total XP),
  marketplace buy-from-others / cancel-own-only.

## Security test evidence (sandbox DB, 2026-12-12, via server actions)
Test accounts qa_admin_1206 (admin) / qa_player_1206 (player) in sandbox
only — not production accounts.
1. Persistence: after logout + recovery-code password reset + login, hero
   intact (gold 256, bank pine_wood 2, equipped Pine Axe, quest q1 done,
   achievement claimed, event milestone 1). Logged-out token rejected:
   "Please log in to play Christmas Kingdom."
2. No duplication: same-requestId gather replay → berries 1, counter 1;
   same-requestId daily replay → gold +50 once; quest claim ×2 (distinct
   IDs) → "Reward already claimed", gold unchanged; achievement claim ×2 →
   "already claimed"; event milestone ×2 → next-milestone progress only.
3. Ownership/transfers: unowned sell/bank-withdraw rejected; marketplace
   list→buy transferred item+gold exactly once, rebuy of sold listing
   rejected; bank deposit verified.
4. Browser-tool tampering: no-token and forged-token mutations rejected;
   unaffordable buy rejected (no negative balance); locked world (Frozen
   Mines Lv12) rejected; quest prereq rejected; respawn re-gather rejected
   ("regrowing — ready in 8s"); blocked-tile move rejected; dragon battle
   requires proximity.
5. Admin: player grant_gold attempt → "Admin access only. This attempt was
   logged.", admin data null.
6. Audit/ledger: admin grant_item, market list/buy, travel recorded in
   audit log; ledger rows carry amount + balanceAfter for every gold move.
7. Simultaneous actions: parallel bank deposit + chat + shop buy all
   applied exactly once (bank 2, chat stored, gold 316→256).
8. Gameplay: all 4 open worlds travelled; gathering, crafting (Hot Cocoa),
   shop buy/sell path, equipment equip, Ice Dragon start/attack/flee,
   quest completion + level-up, event present delivery + milestone,
   achievement claim, chat, leaderboards all verified server-side.

Note: this is server-action + audit testing, not a claim of production
security. No external penetration test has been performed.

## Backup and recovery
- Admin → Backup → "Download backup JSON": accounts (no hashes), heroes,
  full ledger, listings, settings, recent audit. Audit-logged.
- Player recovery: one-time recovery code resets password and rotates code
  (verified end-to-end in sandbox).
- Restore procedure: re-import character/ledger JSON into a fresh instance
  via a one-off admin action (not yet built — see unresolved), players
  re-register or use recovery codes; hashes are never exported by design.
- Durable DB file is managed by the artifact runtime (app.db).

## Client-side-only systems (cannot grant XP/gold/items)
Canvas rendering/animation, falling snow, sound beeps, camera, movement
prediction between server saves (server re-validates bounds/collision/
speed), panel state, bag search text, toasts, snow/sound toggles.

## Unresolved issues (fix critical before multiplayer)
1. No automated restore/import action for backup JSON (export only).
2. Single-instance storage: no horizontal scale; Supabase re-evaluation
   needed before public multi-instance launch.
3. No email verification / password-reset email (recovery code only);
   username squatting possible.
4. Rate limits are in-memory per instance (reset on restart).
5. Chat has no profanity filter or mute/block beyond admin suspend.
6. Frozen Mines (Lv12) / Ice Kingdom (Lv20) not yet play-tested at level.
7. No external security audit; do not market as production-secure.
8. First registered account becomes admin (and adopts any legacy hero)
   without an ownership claim code — acceptable only while the artifact is
   owner-private; owner must register first. Add a claim code before any
   public sharing of the registration screen.

## Deployment status
Built and audited through the web-artifact pipeline; ships as an edit of the
existing christmas-kingdom artifact. No irreversible deployment change, no
paid service. First registered account in production becomes admin (and
adopts the legacy hero if present) — register promptly after release.

## Next phase requirements (Phase 4 multiplayer)
Real-time movement sync, guilds/parties, P2P trading, friends/PMs, arena
matchmaking — only after unresolved critical items above are addressed and
the owner approves the backend account decision if scaling beyond one
instance. No fake players in the interim.
