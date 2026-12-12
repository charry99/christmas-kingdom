# Christmas Kingdom — Audit Fix Batch 1 Report

Date: 2026-12-12. Scope: safe-now security and integrity fixes from the
post-transformation production audit (POST-TRANSFORMATION-AUDIT.md,
SECURITY-AUDIT.md, GAMEPLAY-QA-REPORT.md, PERFORMANCE-REPORT.md,
MONETIZATION-READINESS.md, PRODUCTION-READINESS.md).

Hard constraints held: **no database schema migration**, no reward-amount
changes except the listed caps/cooldowns, invite-only beta unchanged,
revenue $0, no payment activation, production data preserved (audit row
counts identical before/after: 1 account, 1 character, 10 ledger rows,
backup_records 0).

New per-hero state (`moveBudget`, `rewardCaps`) lives inside the existing
character JSON blob and is normalized with defaults for legacy heroes —
backward compatible, no migration. This is **not** a production-ready claim;
remaining blockers are listed at the end.

## Fixes

### 1. Movement speed budget (audit H1)
- Files: `server/src/game.ts` (`movementStep`, `MOVE_SPEED_TILES_PER_SEC`
  4.8, `MOVE_BURST_TILES` 10), `server/src/actions.ts` (`move`, `sync`),
  `client/src/types.ts`.
- The old allowance `4 + elapsed × 9` (exceeding the 18.4-tile map diagonal,
  uncapped idle banking) is replaced by a server token bucket: budget
  refills at 4.8 tiles/s (client run speed is 4.4, walk 3.1), banked
  movement caps at 10 tiles, and the hero advances toward the target only
  as far as the budget allows — successive 2s syncs continue the journey,
  so far click-to-move still works and normal play never starves. Bounds,
  collision and zone gates unchanged; clamped destinations are re-checked
  against collision/zone gates. Travel/dungeon placement refills the burst
  (server-placed spawns). Server-placed mechanics unchanged: travel,
  death respawn, join-friend, gather/battle snap within existing range
  checks.
- Verified: unit checks on the pure helper — 1h idle + full diagonal
  clamps to 10 tiles; 2s heartbeat run distance (8.8) fits; instant repeat
  binds to 0.48 tiles; 60s of maximal demand totals ≤ burst + 60 × 4.8.
  In-game movement could not be exercised (invite-only sandbox, see QA).

### 2. Last Super Admin protection (audit H3 partial)
- File: `server/src/actions.ts` (`accountAction` delete_account).
- A Super Admin can never delete their own account (audit + security event
  logged, clear message). With multiple Super Admins, another Super Admin
  must demote first (set_role already blocks demoting the last Super Admin
  and self role-change; suspending a Super Admin was already blocked).
  The kingdom therefore can never reach zero Super Admins, and
  first-registrant setup mode (`betaMode` returns "setup" only at zero
  accounts) can never re-arm while accounts exist. Regular players can
  still delete their own accounts.
- Not exercised live: deleting/testing against the sole production Super
  Admin account was not attempted; verified by code inspection.

### 3. Logout session revocation
- File: `client/src/App.tsx` (4 call sites).
- Both Log out buttons now call server `logout` **before** clearing the
  local token (`.finally(() => setSessionToken(null))`), so the session row
  is actually deleted server-side. The same ordering bug in "Sign out
  everywhere" (`logout_all`) and account deletion is fixed the same way
  (delete clears the token only on success).
- Password recovery already deleted all sessions + presence server-side
  (`recoverAccount`); verified by inspection, unchanged. Change-password
  also already revoked other sessions.
- Sandbox: logout with an invalid token returns cleanly. Revocation of a
  real session could not be exercised (no sandbox credentials; invite-only).

### 4. saveChar integrity + ledger reconciliation
- File: `server/src/actions.ts` (`saveChar`, `integrityReport`).
- Character saves use `.returning()` and throw a clear save-conflict error
  on a 0-row update instead of silently dropping the save. (A throw also
  skips the idempotency record, so a retry with the same key re-executes.)
- Admin integrity report gained two read-only checks: ledger-versus-balance
  reconciliation (each hero's ledger sum and last `balanceAfter` must equal
  the stored SNOW GOLD balance; mismatched character ids are named) and
  orphaned sponsor payments. Not run against production (staff session
  required); logic verified by inspection.

### 5. Staff least-privilege
- Files: `server/src/actions.ts`, `client/src/App.tsx`.
- A denied admin action now returns `admin: null` — no command-center
  overview is attached, including on idempotent replay of a denied request
  and for export-permission denials. Unauthenticated admin calls already
  returned `admin: null` (verified in sandbox).
- `player_detail` permission narrowed from all staff to game_admin /
  moderator / support_agent; ledger, claims and purchases inside the detail
  additionally require `economy_view` (with a `ledgerRestricted` flag the
  client renders honestly). Player-list gold balances are likewise
  `economy_view`-only. Every `player_detail` access is audit-logged
  (`admin_player_detail` with target).
- Cross-staff rank checks (super 100, game_admin 80, economy/event 60,
  moderator 50, support 40): lower/equal roles cannot mute, suspend,
  reset, grant to, note, or inspect higher/equal-ranked staff; attempts are
  audit + security logged and return no overview. Super Admin role changes
  on other Super Admins remain possible (last-Super-Admin guard still
  applies).

### 6. grant_item hardening
- Files: `server/src/actions.ts`, `client/src/App.tsx`.
- Reason required (same standard as grant_gold), quantity via `amount`
  capped at 1–25 per grant, confirmation required for large grants
  (qty > 5 or total sell value > 1,000 SNOW GOLD), every grant audit-logged
  with quantity, item, target and reason. Client "Grant gift" now uses the
  reason field and a confirm button.

### 7. getState protection
- File: `server/src/actions.ts` (`getState`).
- Unauthenticated responses are cached in memory for 5s and rate-limited
  (240/min global; beyond that the last status snapshot is served instead
  of recomputing the ~99 KB catalog). Authenticated state is never cached.
  Login does not use this path; maintenance/announcement/online-count
  changes reflect within the 5s TTL.

### 8. Client request safety
- Files: `client/src/api.ts`, `client/src/App.tsx` (`run`).
- In-flight guard: identical action+args calls while one is running return
  the same promise (double-taps cannot double-spend/double-claim);
  heartbeat sync/move/getState/disconnect are exempt so movement never
  coalesces into a stale call. `run()` handles a coalesced promise once
  (no duplicate toasts/state writes).
- Stable idempotency keys per user intent: an intent keeps one `requestId`
  across network retries (server `processed_requests` dedupes) and the key
  retires only after a response arrives, so a deliberate repeat is a fresh
  intent. Previously every call minted a fresh key, so a retry after a
  lost response could double-apply.

### 9. Sponsor payment integrity (code-only parts)
- File: `server/src/actions.ts`.
- Duplicate payment references are rejected globally (case/space-insensitive,
  audit-logged). Deleting a sponsor with recorded payments is blocked
  (message directs staff to mark it ended). Orphaned payments (sponsor row
  gone) are excluded from verified revenue in player state, admin overview,
  analytics and the verified-revenue export, and flagged in the integrity
  report.
- **Gated on backup/migration:** payment status/reversal columns
  (void/reverse a mistaken entry) need a schema change — skipped, per
  constraints. A mistaken sponsor payment still cannot be reversed.

### 10. Arena / trial / contest farming caps
- Files: `server/src/game.ts` (pure cap helpers), `server/src/actions.ts`
  (`arena`), `client/src/App.tsx` (Arena panel fair-play note).
- Per-hero daily caps (UTC day, matching the daily gift) + cooldowns,
  server-enforced: 10 rewarded duel wins/day and 10 rewarded
  draw/loss matches/day (45s between rewarded arena results), 5 rewarded
  trials/day (5-minute cooldown), 3 rewarded contests/day (15-minute
  cooldown; contest start is blocked while capped/cooling). Caps bind
  gold/medal/XP only — ratings, win counters and personal bests always
  count — and every capped outcome explains itself in-game (win, forfeit,
  trial start/complete, contest start/claim). Reward amounts unchanged.
- Also fixed: `normalizeCharacter` dropped a contest the moment it ended,
  making the prize unclaimable; contests now stay claimable for 2h.
- Verified: unit checks on cap/cooldown helpers (cap binds at 10, resets
  next UTC day, trial cooldown binds, legacy-hero defaults, contest claim
  window). Live arena play could not be exercised (invite-only sandbox).

### 11. Reserved usernames
- Files: `server/src/game.ts` (`reservedUsernameProblem`),
  `server/src/actions.ts` (register + hero/guild `nameProblem`).
- Registration rejects staff/owner/system/project impersonation names
  (admin, super_admin, moderator, support, system, owner, santa_claus,
  christmas_kingdom, prasad, …) including underscore/digit variants
  (`Admin_1`, `mod_99`, `support_team`), with a security event. Hero and
  guild names use the expanded reserved set plus the same check. There is
  no rename feature in the game, so registration/creation are the only
  entry points; existing names are untouched.
- Verified: unit checks (10 reserved variants blocked, near-miss names like
  `modern_hero`/`santana` allowed) and sandbox registration attempt with
  `super_admin` rejected with the reserved-name message, account count
  unchanged.

## QA performed

- TypeScript clean; production build passes (`web_artifacts.build`).
- Audit: pass — zero console errors/warnings, mobile layout clean
  (390px, 0 overflow), invite-only status, 1 registered account, $0
  real-money revenue visible. Probe drove the Register tab on mobile;
  client invite validation fired correctly.
- Sandbox actions (isolated copy; production untouched): wrong-password
  login rejected with the generic message; unauthenticated `admin`
  overview returned `ok:false, admin:null` (no overview); reserved
  username registration rejected; normal registration without invite
  rejected (invite-only preserved); logout with invalid token clean.
  Account count stayed 1 throughout.
- Unit-style checks (bun, importing `server/src/game.ts` pure helpers):
  movement budget binds (idle banking, instant repeat, sustained rate),
  heartbeat run fits; arena/trial caps and cooldowns bind and reset;
  reserved names blocked/allowed correctly; legacy character normalization
  fills new fields and keeps the contest claim window. All passed.
- Production data: audit compared sandbox vs durable rows — identical
  (accounts 1, characters 1, ledger 10, backup_records 0). No migration
  was created; nothing in this batch writes production data.

## What could not be exercised (stated plainly)

Sandbox registration is invite-only and the only account is the owner's,
so authenticated flows were **not** live-tested: in-game movement feel,
logout revoking a real session, Super Admin self-delete block, staff
denial with a real staff session, grant_item, sponsor payment flows,
arena/trial/contest caps in play, and the integrity report. These are
verified by code inspection plus the pure-helper unit checks above — not
claimed as live-tested. The owner's play session remains the real check.

## Skipped / gated on backup + migration

- Sponsor payment reversal/status columns (schema change).
- Everything else in the batch was code-only; no listed fix required a
  migration.

## Remaining blockers (from PRODUCTION-READINESS.md)

Verdict unchanged: **NO-GO for public production launch; GO for invite-only
beta.** This batch closes or narrows blockers 3 (movement), 7 (logout),
12 (staff exposure), parts of 2 (self-delete guard; ownership confirmation
is still the owner's), 5 (arena/trial/contest caps, double-tap guard;
alt-account/Sybil posture still open), 8 (duplicate/orphan/delete guards;
reversal still gated), and 10 (getState cache/rate limit; catalog payload
and queue serialization remain). Still open:

1. **No verified backup** (backup_records = 0) — owner must create, verify
   and download one via Super Admin login; all migration phases stay gated.
2. Super Admin ownership confirmation by the owner.
3. No DB transactions (crash-mid-sequence partial writes) — needs the
   runtime/transaction work, not safe-now code-only.
4. Analytics integrity (grants/refunds counted as gameplay earnings) —
   ledger-kind separation is a migration phase.
5. Unverified success paths (boss payout, dungeon clear, community goal,
   two-human session, load test, external security audit) and owner
   playthrough of Premium Phases 1–2.
6. Performance ceiling (full catalog per response, global queue).
7. No payment system (Premium Phase 6) — revenue correctly $0.
