# Christmas Kingdom: Eternal Winter — Security Review

Phase 0 audit output, 2026-12-12. Findings are from reading the exported
source; every finding cites code. This is a self-audit by the builder, not
independent certification and not a penetration test. Severity reflects
impact at public-launch scale, not current beta scale (1 production
account at export time).

## 1. What is already done well (verified)

- Passwords and recovery codes: PBKDF2-SHA256, 210,000 iterations, per-user
  salt, constant-time compare (`server/src/actions.ts:75-96`). Dummy-hash
  verification for unknown usernames; generic login errors.
- Sessions: 32-byte random tokens, only SHA-256 hashes stored, 30-day
  expiry, max 10 per account, disabled accounts rejected on resolve
  (`actions.ts:104-138`).
- Server authority: client sends intents only; prices, rewards, and claim
  eligibility are computed server-side. Buy/claim requests carry IDs, not
  amounts (client audit, `App.tsx` call sites).
- SNOW GOLD single gateway, integer, never-negative, ledger row with
  balance-after per movement (`actions.ts:210-220`).
- Claim-once unique keys for achievements, daily, twelve-days, gifts,
  expedition, tiers, custom events (`actions.ts:462-470`); optional
  request idempotency (`actions.ts:1157-1173`).
- Global action serialization (`exclusive()`, `actions.ts:36-44`) as the
  primary race defence; per-account rate limits with security-event
  logging (`actions.ts:47-64, 1141-1149`).
- Ownership checks: listing cancel, ticket close, invite accept, guild and
  party hierarchy rules, marketplace self-buy block, block/mute enforcement
  in private chat and invites.
- Admin: 6-role permission matrix, per-action permission map, denial
  audit/security logging, confirmation for destructive actions, reward
  caps, mandatory reason for currency grants (`actions.ts:266-308,
  4394-4415, 4968-4976`).
- CSV formula-injection neutralization (`actions.ts:1184-1194`). Gift hunt
  coordinates stripped from client payload (`actions.ts:873-874`).
- No XSS sinks in client: no `dangerouslySetInnerHTML`/`innerHTML`; user
  content renders as React text or canvas `fillText`.
- Beta invites hashed at rest with max-uses/expiry/revoke; terms acceptance
  required (`actions.ts:365-373, 1813-1815`).

## 2. Findings

### High

**H1. Movement validation does not bind.** Cap is `dist > 4 + elapsed × 9`
tiles in both `move` and `sync` (`actions.ts:2145-2151, 2903-2915`). At the
2 s heartbeat, allowance (22 tiles) exceeds the map diagonal (~18.4), so a
modified client can teleport anywhere in the current world each sync;
back-to-back `move` calls jump 4 tiles each. Bounds, collision, and zone
gates hold, so rewards cannot be minted directly, but gift hunt, time
trials, and gathering proximity lose meaning.
Fix: server-side speed budget based on actual elapsed time with no idle
banking and no per-call minimum; validate path segments; refresh presence
on move.

**H2. No database transactions.** Atomicity is the in-memory queue plus
sequential awaits. Ledger rows are inserted before character saves;
claim-once rows before payout; marketplace, boss rewards, community
payouts, arena, and dungeon party share save multiple characters
sequentially (`actions.ts:2780-2785, 3447-3466, 571-590`). A crash
mid-sequence splits ledger/claims from balances. `saveChar` ignores the
optimistic-version update result (`actions.ts:149-154`).
Fix: wrap multi-write flows in DB transactions where the runtime allows;
check version-update row counts; add reconciliation checks to the integrity
report.

**H3. First-registrant Super Admin with no ownership proof.** Zero accounts
means setup mode; the first registrant becomes Super Admin and adopts any
legacy hero and listings (`actions.ts:342-347, 1838-1880`). Invite-only
beta mitigates, but the mechanism itself is unchanged since Phase 3, whose
report asked for a claim code before public sharing. Edge cases: sole
Super Admin can delete their own account leaving no admin; if all accounts
are deleted, setup mode re-arms for the next registrant.
Fix: confirm owner registration is secured before any public opening;
guard last-Super-Admin deletion/demotion; consider an owner claim code for
recovery.

**H4. Analytics count admin grants and refunds as earnings.** Ledger `kind`
is only `earn`/`spend` (`actions.ts:215`); all earned metrics sum positive
rows (`actions.ts:1010-1016, 1383, 1410`), including grants
(`actions.ts:4972`), reversal refunds (double-counting original earns),
marketplace proceeds (transfers), and the welcome gift. The `gold_earned`
counter and its 2,000-gold achievement advance on grants and refunds
(`actions.ts:213`, `game.ts:441`).
Fix: meaningful ledger kinds, corrected metric definitions, backfill
classification where notes are unambiguous.

### Medium

**M1. Session token in localStorage; logout revocation likely broken.**
Token is readable by any JS on the origin (`client/src/api.ts:8-18`).
Logout clears the token before calling the server (`App.tsx:3774`, also
logout-all and delete-account), so those requests go out unauthenticated
and server sessions probably survive logout.
Fix: call server first, then clear; consider httpOnly cookie transport if
the runtime supports it; add idle timeout and session rotation on
privilege change (role change and recovery-code regeneration currently do
not kill sessions, `actions.ts:2014-2023`).

**M2. Staff over-exposure.** `players_view`/`player_detail` go to all staff
including support and moderator roles — full inventory, bank, ledger,
claims of any player (`actions.ts:276-278, 1529-1570`). Base admin
overview (economy, analytics, suspicious list, roles matrix) is built for
any staff role; denied sub-actions still return the overview
(`actions.ts:1443-1527, 4986-4996`). Event managers can export the players
report.
Fix: per-section, per-report permission gates; least-privilege defaults.

**M3. Admin grant_item has no reason or confirmation** and is repeatable
(`actions.ts:4977-4983`), unlike grant_gold. Custom cosmetic price is
uncapped (0–1,000,000). Sponsor payments are staff-asserted; a reference
string is the only verification.
Fix: align item grants with currency grants; cap custom prices; keep
sponsor verification evidence requirements explicit.

**M4. Quest duplication path after character reset.** Quest claim-once
result is ignored (`actions.ts:2605`); protection rests on `doneQuests` in
character JSON. Admin `reset_character` deletes character and listings but
retains reward claims (`actions.ts:4909-4914`), so a reset hero can
re-farm quest gold and legacy event milestones. Staff-initiated, but real.
Fix: honor claim-once results for quests and legacy events; define reset
semantics for claims.

**M5. Schema/migration drift.** Unique indexes and composite PKs exist only
in SQL migrations; `schema.ts` declares no indexes, uniques, or references
at all. A future generated migration could silently drop the claim-once
backstop and other constraints.
Fix: declare constraints in `schema.ts` to match migrations; add a drift
check to QA.

**M6. No foreign keys or CHECK constraints anywhere.** Referential
integrity is application code. `delete_account` leaves dangling IDs in
boss damage, contributions, arena matches, purchases, transactions, reports
(`actions.ts:2029-2076`); sponsor delete orphans payments/impressions.
Fix: add FKs in additive migrations where SQLite allows, or documented
cleanup jobs plus integrity-report coverage.

**M7. Full-state payloads leak breadth.** Every player receives economy
aggregates, sponsor brands, verified-revenue totals, all players'
positions/equipment/levels (`actions.ts:918-937, 1046-1076`);
unauthenticated `getState` returns catalog plus online/registered counts
(`actions.ts:879-899`). Not secrets, but unnecessary exposure and cost.
Fix: catalog-once versioned fetch, per-panel field selection, delta sync.

**M8. Rate limits are in-memory and per-instance**, reset on restart, no IP
component (`actions.ts:47-64`). Username-keyed login limits enable targeted
lockout of a victim. No CAPTCHA, email verification, or 2FA exists.
Fix: document honestly; add IP-aware limits if the runtime exposes client
IP; consider email verification before public launch.

### Low

- **L1.** Appearance fields (`outfit/hair/pet`) are free strings without
  allowlist (`actions.ts:2084-2086, 2120`); admin custom quest/event
  `counter`/`skill`/`region` unvalidated (`actions.ts:4613-4620`);
  sponsor dates/currency unvalidated.
- **L2.** Reserved-name check is exact-match; variants like "SantaClaus"
  pass. Hero-name uniqueness is a full-table scan with no unique index
  (safe only via the queue). Admin NPC rename accepts any name ≤80 chars.
- **L3.** Location checks are world-level at best: buy/sell/bank/craft/
  quest claim/cosmetic buy have no proximity requirement; co-op boss attack
  needs only the boss's world; join-friend teleports without online check
  (`actions.ts:3018-3046`). May be intended panel design; the fiction is
  not enforced.
- **L4.** Battle state: move during battle allowed; attack has no
  world/distance check; starting a battle overwrites the current one
  (monster HP reset); flee free and instant (`actions.ts:2246-2355`).
- **L5.** Idempotency keys are not bound to action or payload; client
  generates a fresh key per call, so double-taps are not deduplicated.
  `move`/`sync` excluded from idempotency.
- **L6.** Chat: no profanity/link filter (reactive moderation only);
  history capped at latest 80 with no pagination; "local" means whole
  world. Guild has no member cap; listings never expire.
- **L7.** Recovery code entropy ~59 bits with modulo-biased mapping
  (`actions.ts:97-103`); password policy is length-only (8–72).
- **L8.** Sponsor impressions are client-called; server cannot verify the
  credit was shown (`actions.ts:4159-4174`). Participation metric counts
  any claimants since sponsor start — weak attribution.
- **L9.** Backup payload excludes credential hashes by design (restore
  requires re-registration/recovery), audit truncated to 200 rows, stored
  in the same database unless exported. No production restore action;
  manual supervised procedure only. Schedule setting is inert (no runtime
  scheduler) and must never be presented as automated.
- **L10.** Client: recovery codes and invite codes shown in plain DOM/toast;
  admin data not cleared on logout; no CSP meta in `index.html` (hosting
  layer unverified); `user-scalable=no` blocks pinch zoom.

## 3. Performance risks with security impact

- Full-table scans are the norm (212 `db.select()` sites); `fullState`,
  `multiplayerState`, `dynamicPrices`, and `adminOverview` load whole
  tables and aggregate in memory. Every 2 s sync serializes through the
  global queue behind other players' mutations and full-state builds.
- Inference: fine at beta scale; quadratic blow-up well before thousands of
  players. A modest number of active accounts could degrade everyone
  (availability risk), especially admin overview calls.
- No load test beyond 3 accounts and no external concurrency stress test
  exist (PHASE6/PHASE8 reports).

## 4. Fix plan by phase

- **Phase 1–2 (visual/interface):** logout token order, force-flag reset,
  stable idempotency keys per intent, pending states, admin data cleared on
  logout, CSP review with hosting layer.
- **Phase 3 (gameplay):** battle-state rules (no overwrite, distance/world
  checks), proximity policy decided and enforced, quest claim-once honored.
- **Phase 5 (multiplayer):** movement speed budget (H1), delta sync and
  catalog split (M7), chat filtering and pagination, trading escrow checks.
- **Phase 7 (economy):** ledger kinds and analytics definitions (H4),
  grant_item alignment (M3), reset semantics (M4).
- **Phase 8 (command center):** staff least-privilege (M2), per-report
  gates, sponsor evidence rules.
- **Phase 10 (security):** transactions and version checks (H2), last-admin
  guards (H3), session hardening (M1), schema drift repair (M5), FK/
  integrity coverage (M6), rate-limit honesty and IP limits if available
  (M8), backup/export procedure rehearsed with owner-held copies.
- **Before public opening:** Super Admin ownership confirmed, H1–H4 fixed,
  two-human live session, load test at target scale, external review if
  budget ever allows (none claimed until then).

## 5. Not verified

- No penetration test, no browser-level XSS/CSRF execution test, no
  brute-force test of rate limits, no session-cap eviction live test,
  no load/concurrency stress test. Host transport security, runtime
  isolation, and platform patching are outside this codebase and were not
  independently verified.
- Production database contents were not inspected for this review; findings
  are from source and phase reports only.
