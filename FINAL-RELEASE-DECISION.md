# Final Release Decision — Christmas Kingdom Global Beta 1.0

Date: 2026-12-12 · Version: Beta 0.14.0 (release freeze)

## Decision

### 🔴 BLOCKED — Global Beta 1.0 open registration
Critical evidence is missing. Do not open registration, do not enable
payments, do not announce a launch date.

### 🟡 CONDITIONAL — controlled invite-only beta
Invited testing may continue in small waves while blockers are cleared,
provided Admin → Release Gate shows the integrity criterion passing.
Workarounds: invite-only registration, payments disabled, owner-operated
support, small invite waves with Live Ops monitoring.

### 🟢 READY — not declared
READY requires every gate criterion passing on recorded evidence. It is
computed in-game (Admin → Release Gate), never asserted in a document.

## Blockers (in order)

1. **Verified backup + restore test** — 0 backup records. Owner (Super Admin):
   Admin → Backup → create, verify, restore-test, keep an off-device copy.
2. **10+ real human testers** — none attested, 1 account exists. Run
   REAL-PLAYER-TEST-REPORT.md, collect feedback, attest the true count.
3. **Major evidence** — real-device mobile playtest, off-production
   10/25/50/100 load test, recovery drill, 10+ unique feedback players,
   operating costs recorded from real bills and reviewed.
4. **Known limits to accept or fix** — heartbeat sync (no WebSockets),
   ~188 KB full-catalog state payload, no background scheduler (reports/
   backups run on staff open), shared-HP party/guild dungeons (not instanced
   real-time rooms), single staff account, no external security audit,
   no custom domain / public canonical URL, authenticated flows need owner
   playtest after each release.

## Exit criteria for CONDITIONAL → READY

All Release Gate criteria pass: integrity clean, verified+restore-tested
backup, ≥10 attested human testers with no unresolved critical bugs,
payments still disabled (or fully verified if ever enabled), registration
opened only after the above, mobile + load + recovery evidence attested,
feedback sample ≥10 unique players reviewed, support queues manageable,
operating costs known. Then open registration in waves — not all at once —
and keep the gate tab as the live source of truth.
