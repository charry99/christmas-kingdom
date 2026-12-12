# Christmas Kingdom — Security Audit

Date: 2026-12-12. Method: full read of server/src/actions.ts (4,998 lines), game.ts, schema.ts, migrations 0001–0008, client auth/token handling. Severities rated at public-launch scale; at current invite-only beta (1 account) most Highs are latent. This is an internal code audit, not independent certification. No external security audit has been performed.

## Phase 0 findings re-verified

All four Highs are **still present, essentially unchanged**. Two sub-items were fixed since Phase 0: last-Super-Admin demotion/suspend guards (actions.ts:4918-4923, 4953-4956) and per-report export permission gates (actions.ts:4534-4546).

### H1 — Movement cap does not bind (High)
Allowance `4 + elapsed×9` tiles (actions.ts:2145-2151, 2893-2905) exceeds the 14×14 map diagonal (~18.4) after ~1.6s; at the 2s heartbeat it is 22 tiles. The +4 per-call minimum with lastMoveAt reset allows back-to-back 4-tile hops; ~5 calls cross the map. Idle time banks uncapped. Destination-only collision/zone checks allow jumping over locked zones. Move does not refresh presence. Zone/world/skill reward gates still hold, so this is a positioning/anti-cheat failure, not direct reward minting.
**Fix (safe now, code-only):** server speed budget from elapsed time with no idle banking and no per-call minimum; segment/path validation; refresh presence on move.

### H2 — No database transactions (High)
Zero transaction/batch usage. Atomicity is an in-memory exclusive() queue (actions.ts:36-44), which does nothing for crash-mid-sequence. Ledger rows insert before character saves (actions.ts:210-220; 69 saveChar sites, 36 gainGold sites). Claim-once inserts before payout, so a crash burns the reward. Marketplace crash after listing delete destroys the item. Boss/community/workshop mark complete before the payout loop with no resume path (actions.ts:3439-3466, 571-590, 3537-3552). Arena marks rewarded before paying (actions.ts:3762-3783). saveChar ignores 0-row update results (actions.ts:149-154), silently discarding writes made outside the queue.
**Fix:** check saveChar row counts and fail loudly (safe now); add ledger-vs-balance reconciliation to integrityReport (safe now; current checks at actions.ts:1196-1225 omit it); wrap multi-write flows in DB transactions if the runtime exposes them (verify capability first, do not promise).

### H3 — First-registrant Super Admin (High)
betaMode returns "setup" whenever zero accounts exist (actions.ts:342-347); first registrant becomes Super Admin and adopts legacy hero/listings (actions.ts:1838-1880). No ownership proof or claim code. Sole Super Admin can still delete their own account (actions.ts:2022-2077, no role guard): with other accounts present, admin locks permanently (roles_manage/beta_manage are super-only); with zero accounts left, setup re-arms for the next registrant.
**Fix (safe now):** block last-Super-Admin self-delete; add owner claim code for recovery; confirm owner registration secured before any public opening.

### H4 — Analytics inflation (High, integrity of reported numbers)
Ledger kind is only earn/spend from sign (actions.ts:215). Admin grants, reversal refunds, marketplace proceeds, and the welcome gift count as gameplay earnings in every metric (actions.ts:1009-1016, 1383-1384, 1410, 1279, 1290). gold_earned bumps on any positive credit (actions.ts:213) and feeds an achievement paying 2,000 at 1,000 (game.ts:440).
**Fix:** ledger kind taxonomy (mint/transfer/refund/grant/sink) + backfill — **migration, gated on verified backup**. Metric-definition fixes alone are safe now but misclassify historical rows.

### M1 — Logout revocation (Medium)
Server logout is correct when it receives a token (actions.ts:1966-1983). The client clears the token before calling (App.tsx:823, 4931, 4950), so the request goes out unauthenticated and the session survives. Delete-account uses the same pattern and may fail auth. This contradicts the in-game privacy text. Also: regenerate_recovery does not kill sessions (actions.ts:2014-2023); no idle timeout (30-day absolute only); no session rotation on privilege change (role is re-read per request, so demotion still applies immediately).
**Fix (safe now):** client calls server first, clears token in finally; kill sessions on recovery regeneration; consider idle timeout.

## Authentication

Strengths: PBKDF2-SHA256 210k iterations, per-user salt, dummy-hash timing defence, generic errors (actions.ts:75-96, 1903-1949); session tokens 32-byte random, SHA-256 hash stored, 30-day expiry, max 10 sessions, disabled accounts rejected (actions.ts:104-138); invite codes hashed with max-uses/expiry/revoke; terms acceptance server-enforced.

Findings:
- **Medium:** rate limits in-memory, username-keyed, no IP component, reset on restart (actions.ts:45-64). Global login cap 120/min enables lockout DoS against all users; per-username cap enables victim lockout. No CAPTCHA, email verification, or 2FA. getState has no rate limit at all.
- **Low:** recovery/invite code entropy ~59 bits with modulo bias (actions.ts:97-103); invite codes stored as fast SHA-256 vs PBKDF2 for recovery.
- **Low:** password policy length-only 8–72; no reserved-name check on usernames (admin/santa/support registerable; reserved check covers hero/guild names only, actions.ts:374-391).
- **Low:** session token in localStorage (api.ts:8-17), XSS-exfiltratable; httpOnly cookie is the real fix but is a server/runtime change (gated).

## Authorization

IDOR posture is good: marketplace cancel own-only, self-buy blocked; ticket close own-only; invite accept requires recipient + pending; guild hierarchy enforced; chat visibility scoped; inventory/bank/equipment caller-only.

Findings:
- **Medium:** staff over-exposure. players_view/player_detail granted to all staff incl. support_agent/moderator (actions.ts:276-278); full detail incl. ledger/claims/purchases for any player (actions.ts:1529-1570). Denied admin actions still return the full overview (actions.ts:4986-4996). Player-detail viewing is not audit-logged.
- **Medium:** cross-staff rank gaps. Moderator can suspend game_admin, mute Super Admin; reset_character can reset Super Admin hero; grants can target self (actions.ts:4909-4985).
- **Low:** event_manager can export full player report (actions.ts:1350-1360, 4534-4546). Exports and backup export need no confirmation; any game_admin can exfiltrate the entire dataset in one backup call (audit-logged, unconfirmed).
- **Low:** appearance fields are free strings echoed to all players; admin NPC rename can impersonate system figures; reserved-name check is exact-match only.

## Economy / anti-cheat

- **High (open beta):** alt-account farming and arena collusion (see GAMEPLAY-QA-REPORT). Invite-only beta is the only current barrier.
- **Medium:** idempotency optional and unbound; processed-request row inserted after execution; client fresh key per tap defeats dedupe (actions.ts:1157-1173; api.ts:28-29).
- **Medium:** grant_item unreasoned/uncapped, sellable items = gold creation (actions.ts:4977-4985).
- **Medium:** sponsor payments duplicable (no duplicate-reference check), orphaned on sponsor delete, still counted (actions.ts:4765-4780).
- **Medium:** quest/legacy re-farm after reset (actions.ts:2596-2606, 2683-2693).
- Negative balances prevented by gainGold guard; normalizeCharacter clamping hides corruption instead of surfacing it (game.ts:580).

## Data layer

- schema.ts declares no indexes, uniques, FKs, or CHECKs; composite PKs and uniques exist only in SQL migrations. A generated migration from schema.ts would silently drop claim-once backstops. Zero FK/CHECK in all 8 migrations.
- delete_account and sponsor_delete leave dangling references by design; integrity report does not check boss/contributions/purchases/reports orphans.
- Backup payload correctly excludes password/recovery/session/invite hashes; checksum + isolated restore test exist; no production restore action; schedule setting is inert and labelled as such. Production backup_records = 0.

## Fix plan

**Safe now (no migration, no backup needed):** H1 movement budget; H3 self-delete guard; M1 logout ordering + recovery session kill; saveChar row-count check; integrity reconciliation; staff least-privilege + audit player_detail + no overview on denial; cross-staff rank checks; grant_item reason/confirmation/cap; getState rate limit; client in-flight guards; sponsor payment status/reversal + delete guard; reserved usernames.

**Gated on verified backup + migration:** H4 ledger kinds/backfill; schema.ts constraint declaration then indexes/FKs; httpOnly cookie sessions (runtime change); DB transactions (runtime capability check first).

**Before public registration:** confirm Super Admin ownership; create verified backup; close H1–H4; decide Sybil posture; external security audit recommended.
