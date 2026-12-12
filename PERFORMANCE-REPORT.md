# Christmas Kingdom — Performance Report

Date: 2026-12-12. Method: source measurement where possible, call-site tracing for estimates. Estimates are labelled. No load test was run; no runtime profiling was available in this audit. Transport compression behaviour is unknown.

## Measured

| Metric | Value | Method |
|---|---|---|
| Static catalog JSON in fullState | **96,440 bytes** | Imported game.ts, reconstructed catalog as actions.ts:865-878 builds it. Quests 40,106 B (132), nodes 9,787 B, items 8,159 B. Excludes character, others, leaderboard, listings, phase aggregates, custom content — real payload is larger. |
| Client source | App.tsx ~322 KB / 4,975 lines; WorldCanvas.tsx ~119 KB / 2,292 lines | Pre-bundle, pre-minify |
| db.select() call sites | 212 | grep; ~131 without .where within 3 lines (full-table-scan proxy, estimate) |
| saveChar / gainGold sites | 69 / 36 | grep |
| Polling | sync heartbeat 2,000 ms; getState 12,000 ms; move save debounce 600 ms | App.tsx:66, 137-142, 218 |
| Memoization | React.memo 0; useMemo 3; useCallback ~12 | grep |
| Code splitting | 0 lazy imports | grep |

## Server payload and query patterns (estimated from tracing)

- **fullState ≈ 50 select queries** per build: 23 sites in body plus economyConfig (6 sequential setting reads), worldConfig (4), three merged* full settings scans, dynamicPrices (full ledger + listings), betaStatus (full accounts + presence), community goal ensures. Shipped on **every** non-noState action response (actions.ts:1117-1127) and every getState, authenticated or not.
- **multiplayerState ≈ 22 queries** per 2s sync per player, including all characters parsed, all friendships, chat 300, boss damage per boss.
- **adminOverview 30+ sites** including entire chat_log with no limit (actions.ts:1372), entire ledger/claims/sessions/market/purchases/impressions/reports, then O(players×reports), O(quests×heroes), O(cosmetics×heroes) in-memory filters. Returned on every admin call, including denied ones.
- **buildReport loads 8 full tables** regardless of report type (actions.ts:1227-1235).
- Character state is a JSON blob parsed for every hero in fullState, multiplayerState, and adminOverview. Cost scales linearly with registered heroes per call, quadratically in admin filters.
- Unbounded growth: chat_log, ledger, audit_log, security_events never pruned; listings never expire and ship whole; others/leaderboard ship all heroes (leaderboard sliced to 25 after full parse/sort). Missing indexes: ledger (account/created), chat_log (account), listings, processed_requests created_at. Existing indexes are only the 15 in migrations.

## Synchronization model

- Heartbeat polling, not WebSocket: 2s sync, ~2s typical / ~4s worst-case movement visibility. Honestly documented in reports; do not market as real-time.
- **Global queue serialization is the first scaling wall.** guard wraps the action and fullState construction inside exclusive() (actions.ts:1129-1177). Every player's sync queues behind every other player's mutations and full-state builds. Sync latency becomes queue latency.
- getState and adminOverview run **outside** the queue: inconsistent snapshots possible; authenticated getState can write outside the queue (community goal creation, actions.ts:1022, 527-540) racing queued mutations.
- Unauthenticated getState is unrate-limited: ~96 KB catalog construction + ~15 queries per hit is the cheapest DoS surface in the app. **Medium severity.**
- Client publishes target position, not interpolated position (App.tsx:149-153), so remote players see teleport-starts despite client interpolation.

## Client rendering

- 2s heartbeat setMp re-renders the entire App tree: HUD, minimap (5 catalog filters per render), open panel. Zero memoization in a 4,975-line component file. Controlled inputs (chat, marketplace) re-render while typing.
- WorldCanvas redraws everything every frame: 196 terrain tiles each calling zoneOf() → zones.find(), 3–4 mix() string builds per tile, gradients and measureText per entity label per frame, 4 catalog filters per frame, depth-sort closures, ghost state spreads, per-frame layout reads (clientWidth/clientHeight).
- Quality tiers (High/Balanced/Low) cut snow/ambient/aurora/glow/DPR but not the dominant tile/label/filter costs. No FPS-based auto-downgrade, no static-layer caching.
- Bundle: single chunk, no code splitting. The ~1,100-line AdminPanel ships to every player including unauthenticated visitors. Login pays for the full game.
- Strengths: frame-rate-independent camera, particle caps, no shadowBlur, DPR caps, persisted quality setting with sensible auto-detection.

## Optimization plan

**Safe now (client/code-only, no migration/backup):**
1. Rate-limit and cache unauthenticated getState; move its writes inside the queue.
2. Catalog-once versioned fetch + delta player state; per-panel field selection; shrink noState coverage; move fullState construction out of the queue where safe.
3. Client memoization: Minimap/panels, split multiplayer state, skip setMp on unchanged payload, getState staleTime.
4. Renderer: offscreen terrain/decor cache keyed by world/quality/daylight bucket; pre-filter catalog by world once per state change; cache label widths; ResizeObserver; FPS-adaptive quality.
5. Lazy-load AdminPanel and heavy panels.
6. Declare constraints in schema.ts and add a drift check (declaration only).

**Gated on verified backup + migration:** adding indexes/FKs; ledger kind column; chat/ledger pruning jobs (needs runtime scheduler, currently absent — manual only, do not claim automation).

**Scale honesty:** fine at invite-only beta scale (1 account). Quadratic admin filters, per-call full-catalog construction, and global queue serialization will bind well before thousands of players. Load test beyond sandbox accounts is unverified and required before public launch.
