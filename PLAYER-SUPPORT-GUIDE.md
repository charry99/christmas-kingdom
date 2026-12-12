# Christmas Kingdom — Player Support Guide

Beta 0.11.0 · Live Operations (2026-12-12).

## Player side

Kingdom Menu → Bug reports & player support. Categories: gameplay, account,
**account recovery**, SNOW GOLD/marketplace, **purchase dispute**,
**refund request**, **moderation appeal**, multiplayer/chat, technical, other.
Players see their tickets, status and staff replies, and can close their own
tickets. Limit: 5 open tickets per player.

Honest expectations set in the form itself:

- **Purchase disputes / refunds**: payments are not enabled and nothing is on
  sale for real money, so there is no real-money charge to dispute or refund.
  Missing SNOW GOLD is checked against the player's ledger (every movement
  has a row with balance-after).
- **Account recovery**: staff can never see or reset a password. The recovery
  code flow on the login screen is the only reset path; never ask for a
  password or recovery code in a ticket.
- **Moderation appeals**: reviewed against chat/report/audit records; the
  deciding moderator should not be the one who acted, where staffing allows.

## Staff side (Admin → Beta & Support)

- Triage: priority (low/normal/high/urgent; auto-default by category —
  recovery/refund/purchase start high), assignment to a staff account, and
  internal notes (staff-only, never shown to the player).
- Reply + status: open → in progress → resolved/closed; the player sees the
  reply in their Kingdom Menu.
- SLA targets (open-ticket age): urgent 24h, high 48h, normal 120h, low
  240h. Live Ops shows open count, unassigned, SLA breaches, oldest open age,
  median resolution time and category mix; SLA breaches raise a risk alert.
- Every reply and triage change is audit-logged with the ticket id.

## Escalation

Economy disputes → Economy Manager (ledger inspection needs `economy_view`).
Appeals and abuse → Moderator/Game Administrator. Anything involving staff
misconduct, role changes or currency correction → Super Admin, with
two-person approval where the action is sensitive. Security incidents
(credential stuffing, admin probing) → check Live Ops alerts + Security tab
before replying.
