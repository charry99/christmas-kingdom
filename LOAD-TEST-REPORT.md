# Load Test Report — Christmas Kingdom

Date: 2026-12-12 · Status: **off-production server load test NOT yet run.**

Simulated load is reported separately from real players. Production must not
be stress-tested with fake accounts (it would pollute player data, economy
and analytics), and this runtime exposes request/response actions with
heartbeat sync (~2 s), not WebSockets — so a true 100-concurrent-player test
needs a staging copy of the artifact/database.

## What was measured this release (simulated computation only)

Pure release-gate + feedback-aggregation computation, 20 operations per
simulated user, 500 feedback entries, local sandbox CPU. This bounds the new
gate code's cost; it does **not** measure server, database or network load.

| Simulated users | Operations | Wall time | p95 task | Process RSS |
|---|---|---|---|---|
| 10 | 200 | 26.1 ms | 6.28 ms | 39.8 MB |
| 25 | 500 | 51.1 ms | 2.70 ms | 42.0 MB |
| 50 | 1,000 | 55.4 ms | 1.49 ms | 42.7 MB |
| 100 | 2,000 | 111.8 ms | 1.48 ms | 48.3 MB |

Other observations: unauthenticated `getState` response ≈188 KB (full catalog
in every response — the main known scaling cost); audit cold launch ≈2.4 s,
desktop settle ≈11.2 s / phone ≈7.6 s in the audit harness (includes harness
overhead, not a player-device measurement). In-game Admin → Release Gate and
Live Ops show per-action API p50/p95 from the running server process
(process-local, resets on restart).

## Required staging load test (before open registration)

1. Clone artifact + database to staging; seed synthetic accounts there only.
2. Drive 10 / 25 / 50 / 100 concurrent simulated users: login, sync heartbeat,
   movement, chat, gather/claim, marketplace buy, boss hits.
3. Record per-action p50/p95/p99, error rate, DB size/lock waits, memory/CPU,
   synchronization failures (presence/chat/boss HP divergence).
4. Interrupt the server mid-run; restart; verify sessions, heroes, ledger and
   boss state survive; measure recovery time. Attest in Admin → Release Gate
   ("Simulated load test" + "Recovery drill") with the evidence note.
5. Capacity rule until then: invite in small waves and watch Live Ops API
   timings + error events; free infrastructure is not assumed to scale.
