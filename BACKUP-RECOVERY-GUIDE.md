# Christmas Kingdom — Backup & Recovery Guide

Beta 0.11.0 · Live Operations (2026-12-12).

## Current state — read first

**No verified backup exists yet.** Creating one is the owner's Super Admin
action (Admin → Backup → Create → Verify → Restore test → download the JSON
and store it outside the game). Until then, database migrations, sponsor
payment reversal, orders/refunds tables and payment activation stay gated,
and Live Ops raises a high-severity "No backup exists" alert.

## What a backup contains

Accounts (no password/recovery/session hashes — ever), characters, ledger,
listings, settings (including growth/launch/live-ops state; note invite
request contacts live in settings), guilds, workshop, arena, bosses, reward
claims, purchases, market transactions, community goals, sponsorships and
payments, custom quests/events/cosmetics, reports, beta invites (hashes
excluded), support tickets, friendships/blocks/mutes, parties, guild invites,
boss damage, security events, sponsor impressions, chat log and the latest
200 audit rows. Each stored backup has a SHA-256 checksum, byte size and
per-table counts.

## Automation where infrastructure supports it

This runtime has no background scheduler. With schedule set to daily/weekly
(Admin → Backup), a due backup is created automatically when staff open the
command center and is audit-logged as `admin_backup_scheduled`. Live Ops
alerts when the newest backup is missing, stale (>7 days) or unverified.
Retention keeps at least the 3 newest; older backups past the retention
window are pruned on manual creation.

## Verification & restoration testing

- **Verify**: recomputes the SHA-256 checksum against the stored payload.
- **Restore test**: isolated — parses the payload in memory, checks table
  counts, character→account and ledger→character references and negative
  balances. Production is never touched by the test.
- A backup is only trustworthy after verify + restore test pass **and** the
  JSON is downloaded outside the game.

## Recovery procedure (real restore)

1. Switch maintenance mode ON (Admin → World) and announce it.
2. Snapshot current config (Live Ops) and export a fresh backup of the
   damaged state for forensics.
3. Super Admin reviews the chosen backup JSON (checksum, date, counts).
4. Re-import accounts/heroes/settings through a supervised migration —
   password and recovery hashes are not in the backup, so players
   re-register or use recovery codes; invite codes must be re-issued.
5. Run the integrity check (Security) and ledger reconciliation; confirm
   circulation and a sample of hero balances against the backup.
6. Maintenance OFF, announce, and audit-log the whole incident.

## Migration safety

No migration ships without: verified backup + passed restore test +
downloaded copy, additive-only schema change, and a rollback note. The
Live Operations release itself used **no migration** (settings JSON only)
precisely because the verified backup is still pending.

## Administrator alerts

Backup missing/stale/unverified, integrity failures, login spikes and
action-error bursts surface as Live Ops risk alerts and in daily/weekly
operations reports. There is no email/push alerting (no external service
approved); staff must open Live Ops — daily during launch.
