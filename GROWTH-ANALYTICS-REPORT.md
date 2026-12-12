# Christmas Kingdom — Growth Analytics Report

Date: 2026-12-12 · Beta 0.9.0 · Growth Engine

Principle: every figure derives from verified records in the game's own
database. No external analytics service, tracking pixel, or third-party
cookie. Where history does not exist yet, the dashboard shows an explicit
no-data state — numbers are never backfilled or estimated into existence.
Access is Admin → Growth under `growth_view` (Game Admin, Economy Manager,
Event Manager; Super Admin implicit), server-enforced and audit-logged.

## Metrics live in the dashboard

- **Total registrations** and heroes created (real account/character counts).
- **DAU / WAU / MAU** from recorded activity.
- **New vs returning (7d)**: accounts created in the last 7 days vs older
  accounts active in the last 7 days.
- **Registration sources**: direct / landing / referral / creator /
  invite_request / community / other, recorded at registration from this
  release onward. Earlier accounts appear as untracked; they are not
  reclassified.
- **Referral funnel**: codes issued, referred registrations and conversion %
  of registrations, referred heroes created / tutorial complete / total
  level 20 / guild joined, flagged and confirmed-abuse counts, SNOW GOLD
  rewards paid, welcome gifts, and the monthly cap. Referral records with
  flag reasons are visible to `referral_review` staff.
- **Session duration (approximate)**: median minutes from session
  first-seen/last-seen timestamps, always labeled approximate with its
  sample size, or "No data yet" when no sessions qualify. Heartbeat-based
  presence means this is an estimate of span, not focused playtime — it is
  presented that way.
- **Day 1 / Day 7 / Day 30 retention**: for each horizon, the cohort is
  accounts old enough to have reached it; retained means recorded activity
  on that day. Shown as retained/cohort and %. When no account is old
  enough, the cell reads "No data yet" with the reason — never 0% invented
  from an empty cohort.
- **Community engagement**: chat messages in the last 7 days by channel,
  guild count/members/recruiting guilds, open player reports, profiles with
  a bio.
- **Paying conversion**: honest 0 / no-data while payments are disabled,
  with the note that real-money revenue is $0. SNOW GOLD cosmetic sales are
  tracked separately in the Business dashboard and are never presented as
  revenue.
- **Customer acquisition cost**: computed only from ad spend staff actually
  record in Admin → Growth (campaign, amount, currency), per currency, as
  spend per registration. With no recorded spend it states plainly that CAC
  is not measurable — it does not assume $0 marketing equals $0 CAC claims
  in any external sense.
- **Alerts**: flagged referrals awaiting review, referral spike, pending
  invite requests, pending creator applications, failed-login spike.
- **Weekly growth report**: generated text from the same real records,
  copyable for the owner's records. It is generated on admin load (no
  scheduler) and never sent anywhere automatically.

## Definitions and caveats

- Activity/retention derive from what the game already records (logins,
  sessions, ledger/chat/gameplay timestamps). Pre-Growth-Engine history is
  whatever those records contain — nothing was synthesized to fill gaps.
- At current scale (invite-only beta, a handful of accounts) most rates are
  statistically meaningless; the dashboard shows counts alongside percentages
  so nobody mistakes 1/1 for a trend.
- Weekly challenge/guild progress uses first-login-of-week baselines (see
  PLAYER-RETENTION-REPORT.md); analytics do not treat pre-snapshot activity
  as challenge progress.
- Creator tracking counts only verified records: referred registrations and
  referred heroes reaching total level 20. Views/clicks on external channels
  are not collected and not claimed.

## What is gated / not built

- **Funnel/cohort visualizations and exports beyond the weekly report text**:
  possible after dedicated growth tables (verified backup + migration);
  current JSON state favors correctness over query power.
- **Real-time dashboards**: figures compute on admin load; there is no
  streaming pipeline and none is claimed.
- **Revenue analytics**: unchanged from Commercial Launch — verified sponsor
  payments and recorded expenses only, net profit $0 until real payments
  exist and are owner-approved.
- **External benchmarks**: none imported; no third-party data.

## Verification performed

- Unit checks (part of the 53/53 growth suite): Day 1 retention arithmetic
  on a known cohort, Day 30 no-cohort null, median including empty input,
  source sanitization, referral funnel milestone logic.
- Sandbox anonymous state shows real counts only (1 registered account,
  0 heroes online); audit confirms no external requests from the page.
- Not exercised: the authenticated Admin → Growth dashboard against live
  staff session (invite-only sandbox, no staff credentials held). Figures
  are computed server-side from the same records the Business dashboard
  already exposes, but the new tab itself is not claimed as live-tested.

## Remaining blockers

1. Owner review of Admin → Growth with the Super Admin account; sanity-check
   figures against known activity (your own account/hero).
2. Time: Day 7/Day 30 retention and meaningful conversion rates require
   real cohorts aging — invite waves, not code, unblock this.
3. Verified backup + migration before dedicated analytics tables or any
   public-registration scale-up.
