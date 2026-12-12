# Christmas Kingdom — Global Beta Report (Beta 0.14.0)

Date: 2026-12-12 · Release freeze in effect · Repository: https://github.com/charry99/christmas-kingdom

## Decision (summary)

- **Global Beta 1.0 (open registration): BLOCKED.**
- **Controlled invite-only beta: CONDITIONAL** — testing may continue with invited
  players while blockers are cleared, provided the in-game gate's integrity
  criterion passes (Admin → Release Gate recomputes it from real records).
- **Payments: BLOCKED / disabled.** Nothing is on sale for real money; revenue $0.
- READY is never declared without evidence. The in-game gate has no stored
  READY flag; it recomputes from records + staff attestations on every load.

## What changed in Beta 0.14.0 (release freeze — no new gameplay)

1. **Player feedback system** (Settings → Player feedback): gameplay satisfaction,
   visual quality and performance ratings (1–5), bug reports, feature requests,
   purchase-experience notes, device type. Privacy: credentials redacted before
   storage, 3 entries/day cap, players can delete their own entries, account
   deletion removes them, staff see aggregates + hero name for triage only.
2. **Staff Release Gate** (Admin → Release Gate): READY / CONDITIONAL / BLOCKED
   computed from integrity, verified backup + restore test, attested human
   testers, payments, registration mode, staff coverage, mobile/load/recovery
   evidence, feedback sample, support queues and operating costs. Unknown
   evidence never counts as a pass.
3. **Evidence attestations**: Game Administrator/Super Admin records real work
   (human testers with true count, mobile playtest, load test, recovery drill,
   cost review) with a mandatory evidence note; every attestation is audit-logged.
4. Economy/security/cost/API summaries from real records in the same tab.
5. Fixed a pre-existing client type error (error-boundary `override` modifiers).

No schema migration, no player-data rewrite, no reset. Existing accounts/heroes
preserved (audit row counts: 1 account, 1 character, 10 ledger rows,
0 backup records, 0 marketplace transactions, 0 listings — durable = sandbox).

## Feature audit (existing systems, freeze scope)

Present and server-authoritative: accounts/sessions/recovery, character creation,
14 worlds / 54 zones / 156 quests, gathering/crafting/combat, classes/talents,
dungeons, co-op bosses, multiplayer presence/chat/friends/parties/guilds,
marketplace + SNOW GOLD ledger, cosmetics, events, referrals/creators,
Game Master assistant + smart NPCs, Live Ops, admin command center with
least-privilege roles, backups with isolated restore tests, support tickets,
invite-only beta controls. Payments/membership/season pass are architecture
only (disabled, not on sale). Known structural limits are listed in
FINAL-RELEASE-DECISION.md (heartbeat sync not WebSockets, full-catalog state
payload ~188 KB unauthenticated, no background scheduler, party/guild dungeons
are shared-HP stage encounters, no physical low-end device test yet).

## Verification performed this release

- TypeScript clean (client + server); production build passes.
- Release-gate/feedback logic checks 15/15 (BLOCKED/CONDITIONAL/READY paths,
  9-vs-10 human testers, integrity failure, open-registration failure,
  payments-unknown failure, feedback parse/sanitize/summary/prune).
- Simulated concurrency benchmark 10/25/50/100 (pure computation only — see
  LOAD-TEST-REPORT.md; **not** server load and **not** human testers).
- Sandbox actions: unauthenticated `releaseGate` and `playerFeedback` refused;
  payment webhook rejected while payments disabled; `getState` OK,
  invite-only, payments disabled, 1 account.
- Audit: desktop + phone pass, 0 console errors, 0 mobile overflow.
  Probe: mobile landing → invite-code registration form renders correctly.
- Not verified: authenticated feedback/gate UI visually (no owner credentials
  in the build sandbox) — owner playtest checklist in REAL-PLAYER-TEST-REPORT.md.

## Blockers to Global Beta 1.0

1. No verified backup + restore test (0 backup records). **Critical.**
2. Fewer than 10 real human testers attested (none attested; 1 account exists). **Critical.**
3. No real-device mobile playtest, off-production load test, recovery drill,
   feedback sample, or reviewed operating costs attested. **Major.**
