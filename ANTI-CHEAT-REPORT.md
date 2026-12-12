# Christmas Kingdom — Anti-Cheat & Fraud Report

Beta 0.11.0 · Live Operations (2026-12-12). Principle: **evidence before
administrator action**. Detection produces risk alerts with the underlying
records quoted; nothing auto-bans, auto-suspends or auto-reverses. Staff
acknowledge alerts in Live Ops; enforcement uses the existing moderation
tools (mute, suspend, reversal, grant correction) under RBAC, confirmation
and two-person approval.

## Server-authoritative foundations (existing)

- All rewards computed server-side; once-only claim records per
  (account, claim key); idempotency keys per request; serialized mutations;
  rate limits per account/action group; movement speed budget (token bucket,
  burst 10 tiles) making teleport impossible; energy/cooldown/daily caps;
  marketplace atomic transfers with burned fee; referral self/duplicate
  detection with rewards withheld pending review.

## Detection added in Live Ops

| Signal | Threshold | Evidence shown |
| --- | --- | --- |
| Negative balance | any | count; gateway should prevent it |
| Ledger mismatch | any | balances vs ledger sum/balance-after |
| Duplicate reward keys | any | duplicated (account, key) pairs |
| Large single credit | ≥5,000 SNOW GOLD in 7d | amount, ledger note, timestamp, account |
| High gold inflow | ≥5,000 in 24h | total + account; inspect ledger first |
| Automated farming | ≥40 gold credits in 1h | credit count + account |
| Claim burst | ≥20 claims in 24h | claim count + account |
| Wash trading | ≥10 trades same pair | pair, trade count, volume |
| Price outlier listing | ≥5× median or ≥20× NPC sell | listing, price, median, NPC value |
| Suspicious movement | move request > burst+2 tiles | logged at move time (throttled), excess blocked |
| Failed-login spike | ≥20 in 24h | count; check targeted accounts |
| Admin access denied | any in 24h | latest denial detail |
| Action errors | ≥5 in 24h | count + latest messages |
| Referral abuse | flagged referrals > 0 | count; rewards withheld |
| Backup health | none / stale >7d / unverified | age, schedule, verification state |
| Support SLA | tickets past priority SLA | breach + open counts |
| Maintenance | mode ON | reminder to switch off |

Alerts are severity-ranked (critical → low), deduplicated by stable keys,
acknowledgeable with a note (30-day ack retention), and included in daily/
weekly operations reports while unacknowledged.

## What is NOT claimed

- No client-side anti-cheat, device fingerprinting or behavioural ML — the
  server-authoritative design is the defence; thresholds are heuristics for
  human review and will false-positive on legitimate power players.
- Movement history is not stored; only teleport attempts are logged.
- Multi-account detection beyond referral flags (shared devices/IPs) is not
  implemented — no IP tracking exists by privacy design.
- Thresholds are tuned for a small beta; revisit after real player volume.
