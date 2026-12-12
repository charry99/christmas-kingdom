# Christmas Kingdom — Phase 7 Report: Advanced Admin Command Center

Date: 2026-12-12. Deployment cost: **$0** (no paid service, API, or
infrastructure added; existing single-instance server database retained).
Existing accounts, heroes, inventory, XP, SNOW GOLD, quests, achievements,
multiplayer, economy, and events were preserved; all changes are additive
(migration `drizzle/0007_phase7_admin_command_center.sql`).

## Completed modules

1. **Global command center** — registered accounts, active players
   (24h/7d/30d from real logins), online count from live presence sessions,
   world population per region/zone, quest claims/completions, event
   participation by claim kind, SNOW GOLD circulation, marketplace
   volume/fees burned, verified revenue by currency, server health
   (sessions, presence, table counts, maintenance state). Every number is
   derived from real rows; nothing is simulated.
2. **Player management** — search, profile/progression inspection,
   transaction history, claims, purchases, reports made/against, suspicious
   signals, staff notes, mute/unmute, suspend/reinstate, action history.
   Passwords, recovery codes/hashes, and session tokens are never exposed.
3. **World control** — six regions / 30 zones with population and
   discoveries, NPC name/line/enable overrides applied to the live catalog,
   resource spawn % (applied to node respawn), monster difficulty %
   (applied to monster HP/damage), maintenance mode (blocks non-staff game
   actions; staff exempt).
4. **Economy control** — supply/circulation, full ledger, marketplace
   activity and burned fees, suspicious-transaction signals, NPC pricing %
   and min/max limits, marketplace fee %, reward % and reward cap, economy
   reports. Currency grants are restricted to Game Administrator / Economy
   Manager / Super Admin, capped at 10,000, reason required, confirmation
   required above 1,000, and always ledger- + audit-logged.
5. **Quest & reward management** — create/edit custom quests (objective
   counter, target, XP, SNOW GOLD, skill, region), override built-in quest
   and achievement rewards/targets, inspect reward claims; duplicate claims
   prevented by once-only claim keys.
6. **Event management** — create/edit/delete custom seasonal events with
   start/end dates, rules, counter/target/reward; participation and
   completion monitored via claim records; event reports exportable.
7. **Guild & multiplayer management** — guilds, parties, chat moderation
   (message deletion), player reports (resolve/dismiss), boss encounters,
   connection statistics (sessions, presence, chat volume, security events).
8. **Marketplace & cosmetics** — add/edit cosmetics (description, SNOW GOLD
   price, availability), sales and ownership tracking, purchase/market
   reversals with confirmation, abuse signals.
9. **Sponsorship management** — sponsor profiles/campaigns, measurable
   impressions (unique sponsor+player+day), participation, verified payment
   recording (confirmation + reference required), sponsor/revenue exports.
10. **Security center** — failed/suspended logins, admin-access denials,
    role changes, maintenance changes, rate-limit hits, suspicious
    sessions, reward-abuse signals, 8-check database integrity report,
    security event history.
11. **Backup & recovery** — schedule/retention configuration, manual backup
    with SHA-256 checksum, checksum verification, isolated restore test,
    recovery documentation in-panel. Backups exclude password, recovery,
    and session hashes.
12. **Six admin roles, least privilege** — Super Admin, Game Administrator,
    Moderator, Economy Manager, Event Manager, Support Agent. Every
    sub-action maps to a server-enforced permission; only Super Admin
    manages roles. Destructive actions require explicit confirmation
    (character reset, sponsor/event deletion, reversals, sponsor payments,
    suspension, role changes, grants >1,000, enabling maintenance).
13. **Analytics & exports** — daily players, weekly activity, monthly
    economy, events, marketplace, security, verified revenue, sponsors,
    players, ledger — CSV and JSON, each gated by its own permission.

## Bugs found and fixed during Phase 7 QA

- **Report-export permission leak:** any role with generic export could
  export ledger/security/revenue data. Fixed: economy/marketplace/ledger
  require `economy_view`, security requires `security_view`, revenue/
  sponsors require `sponsors_manage`, events require `events_manage`;
  denials are audit- and security-logged. Export buttons in the UI are
  filtered the same way.
- **Stale verified revenue:** analytics hardcoded revenue 0 and the
  player-facing note always claimed $0. Fixed: revenue derives from
  verified sponsor payments by currency everywhere.
- **Custom cosmetic ownership loss:** character normalization filtered owned
  cosmetics to built-ins, so a purchased custom cosmetic vanished on
  reload. Fixed to preserve custom cosmetic IDs; re-purchase, persistence,
  and equip verified.

## Test evidence (sandbox copy only — not production data)

Seven sandbox accounts (one per role plus a player) were used; all figures
below are sandbox QA records, clearly not production statistics or revenue.

- **Roles/unauthorized access:** role assignment without confirmation
  rejected; with confirmation all five staff roles assigned and
  audit-logged. Denied and logged: player→overview, Support→gold grant,
  Moderator→fee change, Economy→quest create, Event→ledger export,
  Game Admin→role change (6 `admin_denied` security events).
- **Currency:** 2,000 SNOW GOLD grant blocked without confirmation;
  with confirmation + reason, balance 50→2,050 with ledger note.
- **Custom quest/event/cosmetic:** created by staff, claimed/bought by the
  player through normal flows (+33 quest, +77 event, duplicate event claim
  rejected, cosmetic equip verified after the ownership fix).
- **Moderation:** report filed and resolved by Support; player muted and
  unmuted by Moderator; chat message deleted by Moderator; suspension
  signed the player out (sessions 11→9) and login was rejected;
  reinstatement restored access. Wrong-password login rejected and logged
  (`login_failed`, `login_suspended` security events present).
- **World/economy config:** spawn 150%, difficulty 120%, NPC override
  visible in catalog, fee 7%, NPC limits 60–180%, quest/achievement/event/
  cosmetic updates applied. Maintenance ON blocked the player's game action
  while staff kept operating; OFF restored play.
- **Marketplace:** sale at 40 SNOW GOLD with 7% fee → seller 38, 2 burned;
  reversal refunded 40 (fee included) and returned the item. Purchase
  reversal refunded exactly 300.
- **Sponsorship:** active sponsor created, impression recorded once per
  player-day, sandbox payment of 25.00 USD recorded with confirmation and
  reference `QA-SANDBOX-NOT-REAL`; revenue views/exports then showed it.
  This is a sandbox test record, **not real revenue**. Production verified
  revenue remains whatever staff record from real sponsor payments; no
  payment provider is connected.
- **Exports:** revenue CSV (1 row, exact fields) and ledger JSON (7 rows,
  balances reconcile 50→2,050→2,083→1,783→1,860→1,560→1,860) verified.
- **Integrity:** 8/8 checks healthy (orphans, negative balances, duplicate
  claim keys, invalid listings, expired sessions, presence freshness,
  guild orphans, Super Admin exists).
- **Audit log:** every action above appears with actor, action, detail,
  and timestamp (60+ entries during QA).

## Backup and restore results

- Backup #1 created: 14,885 bytes, SHA-256 `3a427b36011e…`, covering
  accounts (7), characters (1), ledger (7), settings, guilds, claims,
  purchases, market transactions, sponsorships/payments, custom
  quests/events/cosmetics, reports, and audit. Payload inspected: no
  password/recovery/session hashes or credentials present.
- Verification: checksum matches.
- **Isolated restore test PASSED:** payload parsed in memory; 7 accounts,
  1 hero, 7 ledger rows referentially consistent; production not modified.
- Schedule (weekly) and retention (30 days, keep ≥3 newest) configured.

## Security findings / decisions

- All admin APIs are server-side permission-checked; the client only hides
  controls. Denied attempts are logged in both audit and security events.
- All staff roles can view the command overview and player detail
  (including ledger/claims/history) — accepted as an operations-visibility
  decision; write permissions remain least-privilege. Tighten if staff
  grows beyond trusted operators.
- Item grants require the `grant` permission and are audit-logged, but have
  no reason/confirmation requirement (unlike currency). Documented;
  consider aligning with currency grants.
- First production registrant becomes Super Admin and adopts any legacy
  hero: **the owner must register first, before sharing the game.**

## Unresolved issues / limitations (not claimed)

- No background scheduler in this runtime: the backup schedule records
  intended cadence only; backups are created manually (or via external
  reminder). Retention pruning runs when a new backup is created.
- Restore test is isolated validation, not a production overwrite. A real
  restore is a supervised re-import; because credential hashes are never
  exported, players would re-register or use recovery codes.
- No payment provider; verified revenue = staff-recorded sponsorship
  payments only. Sponsor participation is claim activity after sponsor
  start; impressions are unique player-days the credit was shown — do not
  overstate attribution.
- Multiplayer sync remains ~2-second heartbeat polling (no WebSocket
  channel in this runtime), as in Phase 4.
- Mobile dashboard layout is covered by the artifact audit's phone-width
  checks; no separate manual device test was performed.
- Earlier unclaimed items stand: two-human live session, full boss-kill
  payout, dungeon clear, some community/project/contest completion
  payouts, Ice Kingdom interior play.
- Not claimed production-ready beyond the tests above.

## Deployment costs

$0 upfront and $0 recurring for this phase: no new services, APIs, tokens,
contracts, wallets, or gas. Revisit only with owner approval.
