# Christmas Kingdom — Live Operations Report

Beta 0.11.0 · Live Operations (2026-12-12). Built on the existing command
center; no schema migration (verified admin backup still pending the owner's
Super Admin action), invite-only beta unchanged, payments disabled, revenue $0.

## Where it lives

Admin Command Center → **Live Ops** tab (all staff roles, least-privilege
sections inside). New state is one settings key, `liveops_state_v1`
(approvals, alert acknowledgements, ticket triage meta, event meta, config
snapshots, generated reports), parsed/pruned defensively in
`server/src/liveops.ts`. Pure logic lives there and is unit-tested; wiring is
in `server/src/actions.ts`.

## Phase 1 — Live operations dashboard

- Real-time online players (presence heartbeat, 15s TTL), active/total
  sessions, registrations 24h/7d/30d, DAU/WAU/MAU from session/ledger/chat/
  login evidence.
- Server health: server time, beta mode, maintenance state, session counts.
- Database health: row counts for 16 tables plus quick integrity checks on
  every load (negative balances, duplicate claim keys, ledger-vs-balance
  reconciliation, orphan heroes); full integrity report stays in Security.
- API response times: per-action samples measured in the action guard
  (count, avg, p50, p95, max). Process-local and labelled as such — samples
  reset on server restart; there is no external APM (no paid infrastructure).
- Error monitoring: unhandled action errors are caught in the guard, recorded
  durably as `action_error` security events (throttled), shown with 24h/7d
  counts by kind, failed logins, and the latest error messages. A failed
  action now returns a friendly retry message instead of crashing the request,
  and its idempotency key is not stored so retry is safe.
- Economy overview: circulation, 7d earned/spent, inflation %, open alerts,
  open tickets. Revenue/expense overview: Business intelligence section
  (see BUSINESS-INTELLIGENCE-REPORT.md).

## Phase 2 — Event management

Admin → Events now creates six event types: seasonal campaign, boss
competition, guild tournament (guild members only, enforced server-side),
daily challenge and weekly challenge (repeat per period; progress measured
from the counter value at the last claim, stored in the claim record, so a
lifetime counter cannot be farmed), and community event. Reward configuration:
SNOW GOLD (capped 1,000/claim), item, badge and cosmetic. Scheduling with
start/end dates plus Start now / End now / Enable / Disable controls.
Participation analytics per event: claims, unique participants, SNOW GOLD
paid, claims in 7d, top guilds by claims. Existing seasonal/legacy event
toggles and community goals are unchanged.

## Phase 6 — Administration

- Role-based access: six staff roles, least-privilege permission matrix
  (Roles tab), cross-staff rank checks, Super Admin protection (cannot be
  suspended; last Super Admin cannot be demoted; nobody changes their own
  role). New permissions: `liveops_view` (all staff), `alert_ack`,
  `approvals_decide`, `ops_reports`, `config_rollback`.
- Two-person approval (new): when ON (default) **and at least two staff
  accounts exist**, sensitive actions — role changes, suspensions, hero
  resets, grants over 1,000 SNOW GOLD / 5 items, maintenance ON, opening
  public beta, purchase/market reversals, sponsor payments and deletes,
  custom-event deletes — are stored as pending approvals instead of executing.
  A second staff member (never the requester, and holding the underlying
  permission) approves or rejects; the approved request then executes once
  with arguments verified by SHA-256 hash against the stored request.
  Requests expire in 72h. With a sole staff operator the control cannot bite
  (no deadlock) and the bypass is audit-logged. Super Admin can toggle it in
  Live Ops.
- Audit history: append-only in the application (no delete/edit path exists);
  every staff action, approval request/decision/execution, alert
  acknowledgement, snapshot and report is audit-logged. True immutability
  (WORM storage) is not available in this runtime — see unfinished work.
- Emergency maintenance mode: existing, blocks player game actions while
  staff keep operating; now also a two-person-approved action.
- Safe rollback: config snapshots capture economy/world/maintenance settings
  (never player data); restore writes them back with confirmation and audit.
  Player-data rollback remains the supervised backup restore procedure
  (BACKUP-RECOVERY-GUIDE.md).

## Phase 8 — Automated reports

Daily and weekly operations reports (player activity, performance, economy,
support, security, revenue/expenses, event performance, backup status) are
generated from verified records. This runtime has no background scheduler, so
a stale report auto-generates when staff open Live Ops (labelled as such), and
staff can generate/download Markdown any time. History keeps 14 daily /
8 weekly reports. Existing CSV/JSON exports (daily players, weekly activity,
monthly economy, events, marketplace, security, revenue, sponsors, players,
ledger) are unchanged.

## Phase 10 — Testing

- TypeScript clean (client + server), production build passes.
- 49/49 logic checks against `server/src/liveops.ts` (state parse/prune,
  sensitive-action classification, approval arg sanitisation/hash stability,
  ledger categorisation, economy breakdown, reward distribution, market
  outliers, alert detection incl. farming/wash/login-spike/backup, support
  SLA stats, timing percentiles, report sections).
- Sandbox action checks: unauthenticated admin returns no command-center
  data; registration without invite is rejected; account count unchanged.
- Authenticated staff flows (approvals, alert ack, snapshots, report
  generation, event creation, ticket triage) cannot be exercised from the
  sandbox because registration is invite-only and no staff credentials are
  available to the builder. Owner playtest required — see checklist below.

## Unfinished / gated (honest)

- Verified admin backup still does not exist: migrations, sponsor-payment
  reversal, orders/refunds tables and payment activation stay gated.
- No background scheduler: scheduled backups and reports run on staff open,
  not on a clock. External cron/uptime monitoring would need owner-approved
  infrastructure.
- API metrics are process-local; no external APM/error tracker (paid or
  third-party) was added.
- Audit log is append-only in-app, not cryptographically immutable.
- Two-person approval activates only with ≥2 staff accounts; currently the
  kingdom has one account, so it is armed but not biting.

## Owner playtest checklist

1. Log in as Super Admin → Admin → Live Ops: confirm dashboard, alerts
   (expect a "No backup exists" alert), API timings after a few actions.
2. Admin → Backup: create + verify a backup, run restore test, tell Muse
   the checksum (unlocks migrations).
3. Create a daily challenge event and a guild tournament; claim both.
4. File a refund-request ticket as a player; triage it (priority/assign/note).
5. Snapshot config, change the marketplace fee, restore the snapshot.
6. Generate daily + weekly reports and download them.
7. Add a second staff account and test two-person approval end to end.
