# Christmas Kingdom — Player Retention Report

Date: 2026-12-12 · Beta 0.9.0 · Growth Engine

Design rule throughout: rewards are fair, fixed, and disclosed in advance.
No manipulative mechanics — no deceptive scarcity, fake timers, streak
punishment, or paid shortcuts. Everything pays SNOW GOLD (internal currency
only) or cosmetics, never competitive power.

## What is live

### Daily login reward — fair streak handling
The existing daily gift (SNOW GOLD, Lost Present, full energy) keeps its
once-per-UTC-day server check, with two fairness fixes:
- **One streak freeze per ISO week** automatically bridges a single missed
  day, so one busy day no longer wipes a streak. The claim message says when
  a freeze was used.
- **Streak bonus capped**: daily gold is `40 + min(streak, 7) × 10`, maximum
  110 — the previous uncapped formula rewarded streak length without bound.
Missing two or more days, or a second single day in the same week, restarts
the streak at day 1 (50 gold). Nothing is ever taken away.

### Weekly challenges
Four rotating challenge sets (ISO-week rotation), three challenges per set,
progress measured from server counters against a baseline snapshot taken at
the player's first login/growth action that week. Rewards are fixed SNOW
GOLD, claimed once per challenge per week through `reward_claims`. The panel
discloses the snapshot semantics honestly: counter gains before the week's
first snapshot do not count. (No background scheduler exists to snapshot
everyone at week start; this is the no-migration design, stated in the UI.)

### Guild missions
Four rotating weekly guild missions. Progress aggregates guild members'
weekly counter gains (members who have started that week's snapshot); a
minimum personal contribution is required so nobody free-rides, and the
reward is claimable once per member per guild per week. Players without a
guild are routed to the recruitment board instead.

### Monthly seasonal events
Existing systems, unchanged and integrated into the Community Hub calendar:
12 Days of Christmas, Santa's Gift Hunt, Ice Dragon Festival, Snowball
Championship, Tree Festival / Gift Factory community goals, workshop
projects, and the Eternal Winter season pass free track (premium track
remains architecture only; nothing is on sale).

### Cooperative boss competitions
Existing co-op bosses with Audit Fix Batch 1 caps and cooldowns untouched.
Boss state appears in the community calendar from real encounter records.

### Achievement milestones
Existing achievement system; Invite & Rewards → Rewards surfaces the closest
unlocked/near-complete achievements and links to the full gallery, events,
and guide so goals stay visible without nagging.

### Returning-player reward
A genuine absence of **14+ days** (detected at login against the previous
`lastLoginAt`, before it updates) makes the hero eligible for a one-time
150 SNOW GOLD welcome-back gift plus full energy, claimable in Invite &
Rewards. Eligibility is set once per absence and cleared on claim; a
continuously logged-in session does not trigger it until the next login.
Boundary verified by unit test (13 days: no; 14 days: yes).

### New-player progression guidance
Commercial Launch onboarding continues: welcome flow, 6-step guided tutorial
with once-only rewards, starter-quest guidance, pinned quest tracker, and
progression goals in the HUD/journal. The landing page sets honest
expectations before registration (invite-only, classes not yet playable,
cosmetics never power), which is itself a retention feature: no bait.

## What is gated / not built

- **Push/email re-engagement**: no scheduler and no mail infrastructure;
  the game never emails players. Returning-player handling is in-game only.
- **Week-start snapshots for all players**: needs a scheduler or migration;
  current first-login snapshot is disclosed in the UI.
- **Classes/combat depth (Premium Phase 3)**: the largest retention lever
  remaining, gated on the verified admin backup + migration.
- **Membership/season-pass sales**: architecture only, payments disabled,
  revenue $0; membership must never lock essential gameplay or power.

## Verification performed

- Unit checks (part of the 53/53 growth suite): ISO week boundaries, weekly
  challenge and guild mission rotation, returning-player 13/14-day boundary,
  daily streak continue / freeze bridge / freeze-once-per-week / two-day
  reset / gold cap / day-1 gold.
- TypeScript clean (client + server), production build passes, audit pass
  with zero console errors and mobile layout pass.
- Not exercised: authenticated claim flows (daily/weekly/guild/returning) in
  a live session — sandbox registration is invite-only and the builder holds
  no player credentials. Not claimed as live-tested; owner playtest is the
  real check.

## Remaining blockers

1. Owner playtest of daily claim (including a freeze week), weekly
   challenges, guild mission, and the returning gift after a real absence.
2. Verified backup → Premium Phase 3 classes/combat and dedicated tables.
3. Retention measurement needs real history: Day 1/7/30 figures appear in
   Admin → Growth only when cohorts are old enough (see
   GROWTH-ANALYTICS-REPORT.md). No numbers are backfilled.
