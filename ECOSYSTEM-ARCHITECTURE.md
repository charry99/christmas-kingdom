# Christmas Kingdom Ecosystem 2.0 — Architecture (Beta 0.16.0, 2026-12-12)

## Audit-first summary
The repository was audited before coding. Reused, not duplicated:
- Unified accounts/sessions/roles (`accounts`, `sessions`, six staff roles,
  least-privilege `PERMISSIONS` map) — sponsor dashboards are an
  account→sponsor link, never a second login.
- `guard()` (auth, rate limits, maintenance, idempotency via
  `processed_requests`, API sampling, audit/security events) and
  `exclusive()` serialization for every mutation.
- `gainGold()` ledger gateway — all SNOW GOLD movement, balance-after rows.
- Growth Engine state (referrals, profiles, creators, guild recruitment),
  Commercial catalog/membership/season state, sponsor records + display
  gating + impressions, item marketplace escrow/fees/transactions,
  Admin Business/Live Ops metrics, account security + deletion cleanup.

## New code
- `server/src/ecosystem.ts` — pure logic: profile privacy, guild honours,
  creator video/website validation, cosmetic tradeability + price bounds,
  registration trend, per-currency financial summary, fee split, bounded
  state parse/prune. Logic checks: 35/35.
- `server/src/actions.ts` — `ecosystemPayload()` (privacy-filtered portal +
  signed-in `me`), `ecosystem` player action (15 sub-actions), admin
  sub-actions `ecosystem_*` (video/campaign/sponsor-application review,
  sponsor link, market-report resolve, confirmed listing removal), Owner
  Business Center section in `adminOverview`, account-deletion cleanup.
- Client: Ecosystem panel (key O; Portal/Guilds/Creators/Market/Plus/
  Sponsors/Privacy tabs), landing-page Player Portal section, Admin →
  Ecosystem tab (Business Center + moderation queues).

## Storage decision (no migration)
The verified-backup gate is still pending owner Super Admin action, so —
consistent with every phase since Beta 0.9 — there is **no schema
migration** and no player-data rewrite. New state lives in one bounded,
pruned settings JSON key, `ecosystem_state_v1`: profile privacy/showcase,
guild announcement/rules/events, creator videos/campaigns, sponsor
applications/links, cosmetic escrow listings, marketplace reports.
Pending moderation work is never pruned; history is capped. The key is
included in admin backup exports via the wholesale settings export —
treat backups as private (sponsor application contacts live there).
Dedicated tables remain gated on verified backup + migration if desired.

## Hard rules preserved
- Existing game data preserved; defaults reproduce prior behaviour
  (profiles members-only until the owner opts into public/private).
- No duplicate account system. No invented users or revenue.
- No paid infrastructure or services added; no new polling (payload rides
  the existing state query; anonymous state already cached 5s).
- No gambling, no pay-to-win, no loot boxes. Membership/season/store stay
  cosmetic/social/convenience only.
- Payments disabled, prices unset, nothing on sale; commercial
  integrations require explicit owner approval (legal/tax review, provider,
  prices, refund policy — see FINAL-LAUNCH-READINESS.md).
- Invite-only beta unchanged; referral codes never bypass invites.
- SNOW GOLD is internal in-game currency only — never cash, crypto,
  cash-out or asset transfer. Real-money cash-out/asset transfers require
  separate legal + security approval and do not exist.
- Controlled public launch remains BLOCKED (verified backup/restore +
  10 real human testers); payments BLOCKED (owner approvals above).

## Performance
Payloads are bounded/sliced (profiles 50, guilds 30, creators 30,
listings 50, leaders 10, history 10–30). No new services, no extra
client polling, mobile-first wrapping tabs, no horizontal scroll
(audit: 0px overflow, 0 console errors).
