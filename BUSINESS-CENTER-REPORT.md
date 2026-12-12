# Owner Business Center + Sponsorship Platform — Report (Beta 0.16.0, 2026-12-12)

## Premium membership (Ecosystem → Kingdom Plus)
Monthly/annual Kingdom Plus plans from the existing commercial catalog —
**price unset, not on sale, payments disabled** until owner legal/tax
review, provider choice, prices, refund policy and explicit sign-off.
Cosmetic collections, profile-frame customization (member frames enforced
server-side), appearance slots and exclusive social features are
cosmetic/social only. Membership management shows status/plan/source/
expiry; cancellation (existing `cancel_membership`, benefits to expiry)
with confirm step; refund support via Settings support tickets — while
payments are disabled there are no charges to refund and staff test grants
are never sales or revenue.

## Sponsorship platform (Ecosystem → Sponsors)
- **Applications**: logged-in, one pending per account, brand/contact
  validated, website https-only. Staff approval (`sponsors_manage`)
  creates a **prospect** sponsor record and links the applicant's account
  to its sponsor dashboard — it does **not** approve an agreement, display
  anything, or charge anyone.
- **Campaign management / brand placements / sponsored events**: existing
  sponsor CRUD + campaign metadata (type, placement, window) in
  Admin → Sponsors; display only with approved agreement + active status +
  inside campaign window; sponsored calendar entries labelled, with the
  standing rule that sponsors never affect gameplay/rewards/rankings.
- **Approved sponsor dashboards**: linked account (same unified login)
  sees only its own status, agreement/display state, campaign window,
  impressions (unique player-days), and staff-recorded verified payments.
  Staff can link/unlink dashboard access in Admin → Ecosystem.

## Owner Business Center (Admin → Ecosystem)
One permission-filtered view (`economy_view`/`growth_view` for business
metrics; queues follow `creator_manage`/`sponsors_manage`/`reports_manage`),
computed from real records only:
- Active players: online, DAU/WAU/MAU, accounts/heroes.
- Registration trend: 14-day real account-creation buckets.
- Retention D1/D7/D30: cohort = accounts old enough; retained = ledger/
  chat/claim/login activity on that exact UTC day; "no cohort yet" instead
  of estimates.
- Creator performance: status, referrals, referral gold, bonus paid,
  videos/campaigns.
- Guild activity: guilds, members, recruiting, upcoming events, RSVPs,
  top guilds.
- Marketplace activity: item/cosmetic listings, sales, volume, fees
  burned, open reports, fee %.
- Membership subscriptions: active members by plan, subscriptions sold 0
  (not on sale; staff grants labelled).
- Sponsor revenue: sponsors, displayable, impressions, pending
  applications, verified income by currency.
- Verified financial reports: gross/refunds/fees/expenses/net **per
  currency** (`financialSummary`); gross = verified sponsorship payments
  only while player payments are disabled; expenses from recorded bills;
  SNOW GOLD never included. With no verified payments/expenses recorded it
  reads $0 across the board — nothing invented.
- Moderation queues: creator videos/campaigns, sponsor applications,
  market reports, active cosmetic listings, sponsor dashboard links.

Existing Admin Business/Growth/Sponsors/Economy tabs remain the places to
record expenses, set fees, and manage sponsor agreements — the Business
Center aggregates, it does not fork those workflows.
