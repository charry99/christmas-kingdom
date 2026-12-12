# Christmas Kingdom — Game Economy Report

Beta 0.11.0 · Live Operations (2026-12-12). SNOW GOLD is in-game coin only;
it is never real money and is never mixed with revenue figures.

## Controls already in place (reused)

- Single ledger gateway: every SNOW GOLD movement writes a ledger row with
  balance-after and refuses negative balances. **Balances are never modified
  without a verified ledger entry and an audit record** — admin grants require
  a recorded reason; large grants require confirmation and (with ≥2 staff)
  two-person approval.
- Economy configuration (Admin → Economy): marketplace fee % (burned),
  season reward %, NPC price % with min/max limits, per-claim reward cap.
  Quest/event authoring rewards are capped so content tools cannot become a
  currency-creation backdoor.
- Reversals: cosmetic purchase and marketplace sale reversal with ledger +
  audit (two-person approved when active).
- Integrity: ledger-vs-balance reconciliation, negative-balance and
  duplicate-claim checks run on every Live Ops load and in Security.

## New in Live Ops

- **Circulation & inflation**: total circulation, average/median balance,
  7d earned/spent, inflation % (net issuance ÷ circulation), and a 14-day
  daily net-issuance chart.
- **Sources and sinks**: ledger rows categorised from their notes (quests,
  events, combat, daily rewards, marketplace, NPC trade, cosmetics, admin
  grants, referrals/creators, workshop/deliveries, arena, tutorial/season
  pass, other) with 7d/30d source, sink, net and transaction counts.
- **Reward distribution**: claims by kind over 30d (claims, unique players,
  SNOW GOLD paid) from once-only claim records.
- **Marketplace price monitoring**: per-item listing count, units, min/
  median/max price vs NPC sell value; price outliers flagged (≥5× median or
  ≥20× NPC value) as evidence alerts, not automatic punishment.
- **Abnormal transactions**: large single credits (≥5,000), 24h inflow
  ≥5,000, claim bursts, farming-rate and wash-trading alerts
  (ANTI-CHEAT-REPORT.md).
- **Balancing workflow**: snapshot config in Live Ops → change one lever in
  Economy → watch sources/sinks and daily net → restore the snapshot if the
  change misbehaves. Every change and restore is audit-logged.

## Current state (honest)

Production has 1 account / 1 hero; economy signals are therefore near-empty
and no inflation conclusion can be drawn yet. Nothing is backfilled or
estimated. Marketplace fee income is burned (a sink), cosmetic sales are
SNOW GOLD sinks, and admin grants are visible as their own source category so
staff issuance can never hide inside gameplay earnings.

## Gated

Dedicated economy tables (typed ledger kinds instead of note categorisation),
sponsor-payment reversal and any real-money economy remain gated on the
verified backup + migration and owner payment approval.
