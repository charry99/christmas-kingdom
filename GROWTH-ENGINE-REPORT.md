# Christmas Kingdom — Global Player Growth Engine Report

Date: 2026-12-12 · Version: Beta 0.9.0 · Growth Engine
Owner: Nimmakayala Prasad

## Hard constraints honored

- **No database schema migration.** The verified admin backup still does not
  exist (it requires the owner's Super Admin login: Admin → Backup). All
  growth state lives in existing structures: the `settings` key
  `growth_state_v1` (JSON), character JSON `growth`, the existing
  `reward_claims` once-only gates, the SNOW GOLD ledger, audit/security logs,
  and the existing guild/chat/report/support tables. The drizzle folder still
  ends at `0008` — no migration was added.
- **Registration stays invite-only beta.** The production audit verdict
  (NO-GO public launch, GO invite-only beta) is unchanged. A referral code
  never replaces or bypasses a beta invite code.
- **No fabricated anything.** No fake players, referrals, engagement,
  screenshots, trailers, online counts, or revenue. Landing visuals are the
  real game renderer; every count shown comes from real records.
- **Payments remain disabled; real-money revenue is $0.** SNOW GOLD is
  internal currency only — not crypto, redeemable cash, or an investment.
  Rewards are SNOW GOLD only, modest and capped. No pay-to-win, gambling,
  random paid loot boxes, deceptive scarcity, or fake timers.
- **No external posts are ever published by the game.** Social drafts are
  generated for owner approval and manual posting only.
- **No paid APIs, external analytics/tracking, or third-party cookies.**

## Audit of existing systems (reused, not rebuilt)

Announcements were a single `beta_announcement` setting (now joined by
scheduled announcements); events/season/community goals/co-op bosses feed the
new community calendar; the daily gift existed but reset the streak harshly
after one missed day with uncapped streak gold (both fixed); guilds had
create/invite/chat but no recruitment board or join requests (added); chat
channels, mute/block/report already existed; admin analytics had DAU/WAU/MAU
and basic retention (extended); beta invites were hashed and invite-only
(unchanged); onboarding/tutorial and Kingdom Plus architecture from the
Commercial Launch Phase are reused for new-player guidance.

## What is live

### Phase 1 — Player acquisition
- Logged-out visitors get a full landing page inside the app: hero rendered
  by the real `WorldCanvas` renderer (labeled as such), honest beta status,
  Request invite / I have an invite code / Log in calls to action, real
  catalog counts (6 regions, 30 areas, 132 quests, 9 skills, 4 co-op
  bosses) and the real online count, active announcements, the six regions
  with zone counts and unlock levels, gameplay feature sections, a classes
  preview honestly labeled "coming with Premium Phase 3 — not playable yet"
  (Frost Knight, Arcane Mage, Shadow Ranger, Winter Paladin, Beast Tamer,
  Crystal Assassin), events/seasons, the community calendar, a referral-code
  checker, the referral milestone table, an invite-request form, FAQ, kingdom
  status, release notes, Terms/Privacy/Rules, and a footer stating payments
  are disabled and revenue is $0.
- SEO/social metadata in `client/index.html`: meta description, keywords,
  theme color, Open Graph and Twitter card title/description/type. No
  canonical/OG URL or image was invented — the Muse shell owns sharing and
  no public canonical URL is known inside the artifact.
- Referral capture: `?ref=` / `?src=` query parameters are read when the
  deployment preserves them, stored in session storage, shown to the visitor,
  and applied at registration. Because query survival through the shell is
  not guaranteed, manual code entry (landing checker + registration field)
  is the reliable path and is presented as such. Sharing copies the code /
  invite message and uses the device share sheet when available; no tracking
  links are constructed.
- Registration source tracking: source (direct/landing/referral/creator/
  invite_request/community/other), referral code, and beta invite id are
  recorded per account in `growth_state_v1`. Pre-Growth-Engine accounts show
  as untracked — never backfilled.

### Phase 2 — Referral program
See REFERRAL-SECURITY-REPORT.md. Summary: unique `CK-XXXX-XXXX` code per
player (issued at registration, or on first open of Invite & Rewards for
existing heroes), share/copy panel, referral history with per-milestone
met/claimed/review state, five server-verified milestones (hero created 50,
tutorial complete 75, total level 20 → 100, first guild 75, total level 35 →
150; 450 SNOW GOLD per friend maximum), 1,500 SNOW GOLD monthly cap per
referrer, 50 SNOW GOLD welcome gift for the referred player, once-only claims
through `reward_claims`, every payout in the ledger.

### Phase 3 — Community system
See COMMUNITY-OPERATIONS-GUIDE.md. Scheduled announcements, Community Hub
(News & Calendar / Guild Board / Profiles), guild recruitment board with
join requests and leader/officer review, player profiles with validated
social links, existing chat/moderation/report flows surfaced, community
calendar from real event/boss/goal/reset data.

### Phase 4 — Retention engine
See PLAYER-RETENTION-REPORT.md. Fair daily streak (one freeze per ISO week,
bonus capped), rotating weekly challenges, weekly guild missions, monthly
seasonal events (existing), co-op boss competitions with Audit Fix Batch 1
caps untouched, achievement milestones surfaced, returning-player gift after
a genuine 14+ day absence, onboarding/tutorial guidance continued.

### Phase 5 — Creator program
Application in Invite & Rewards → Creator (platform, channel URL validated
against YouTube/Twitch/X/Discord HTTPS allowlists, audience note, mandatory
sponsorship-disclosure acceptance). Applications are never auto-approved;
staff review in Admin → Growth. Approved creators get creator attribution on
their referral code (the landing checker shows creator status), verified
tracking (referred registrations, heroes reaching total level 20), and a
defined bonus of 100 SNOW GOLD per verified referred hero reaching total
level 20 — payable only when staff/owner explicitly approves the payout,
once per referred hero, through the ledger. Disclosure requirements are
shown in the application, the creator panel, and to visitors checking a
creator's code.

### Phase 6 — Analytics
See GROWTH-ANALYTICS-REPORT.md. Admin → Growth dashboard from verified
records only, with explicit no-data states.

### Phase 7 — Automation
Scheduled announcements (evaluated on open — there is no background
scheduler in this runtime, and none is claimed), community calendar and
event summaries generated from real data, social draft generator (weekly
update / event spotlight / boss call / invite wave / milestone) built only
from real account/hero/guild/activity/event/boss records, admin alerts
(flagged referrals, referral spike, pending invite requests, pending creator
applications, failed-login spike), referral abuse detection rules, and a
weekly growth report generated from real records. Drafts require staff
generation and owner approval; approval still means a human posts manually.

### Phase 8 — Security
See REFERRAL-SECURITY-REPORT.md. Least-privilege permissions
(`growth_view`, `growth_manage`, `referral_review`, `creator_manage`;
Super Admin implicit), server-side validation of every milestone and claim,
rate-limited public endpoints, audit logging of staff actions, privacy
limits documented in the community guide.

## What is gated / not built, and why

- **Dedicated tables** for referrals, invite requests, creators,
  announcements, profiles, and guild recruitment: designed to move out of
  `growth_state_v1` JSON after the verified backup + migration. Until then
  the JSON state is bounded (pruned on save; non-pending invite requests
  older than 180 days are removed) and included in admin backup exports
  because settings are exported wholesale.
- **Public registration / public launch**: gated on the production audit
  blockers (verified backup, database transactions, Premium Phase 3, owner
  approval). The landing page respects invite gating in every beta mode.
- **Real payments, membership/season-pass sales, orders/refunds tables**:
  unchanged from Commercial Launch — disabled, gated on provider + pricing +
  legal/KYC/tax approval and migration.
- **Background scheduling** (timed announcement pushes, automated weekly
  report delivery, email): no scheduler exists in this runtime; everything
  evaluates on open/admin load. Invite codes are sent by staff through their
  own channel — the game never emails anyone.
- **Trailers/screenshots**: none fabricated. The hero is the live renderer.
  A trailer needs the owner's own recording.
- **IP/device fingerprinting** for duplicate detection: deliberately not
  added (privacy); detection uses account/invite/username/burst signals and
  flags for human review.

## Verification performed

- TypeScript clean: `bun x tsc --noEmit` for both client and server.
- Unit verification of the pure growth logic (`server/src/growth.ts`):
  **53 passed, 0 failed** — code normalization/validation/formatting/
  generation (including the display-form round-trip), source sanitization,
  all milestone met/unmet cases, username similarity and every abuse signal
  (lookalike, burst, same invite as referrer, invite reuse, clean referral),
  ISO week boundaries, weekly/guild rotation, returning-player boundary
  (13 vs 14 days), daily streak (continue, freeze bridge, freeze-once,
  two-day reset, gold cap), social-link validation (allowlisted hosts, HTTP
  and wrong-host rejection, tracking-query stripping), state parser
  corruption tolerance, announcement window filtering, Day 1/7/30 retention
  including no-cohort null, median, and social-draft honesty wording.
  One real bug was found and fixed by this process: display-form codes
  (`CK-XXXX-XXXX`) initially failed validation because normalization did not
  strip the `CK` prefix.
- Production build passes (`web_artifacts.build`).
- Audit: verdict pass, zero console errors/warnings, mobile layout pass
  (0 px overflow), no broken images, no external requests. One P2 note
  (hero title overlapping in-world NPC labels) was fixed with a stronger
  backdrop and re-verified visually.
- Sandbox action checks (sandbox database only; production untouched):
  - `register` without an invite code is rejected with the invite-only
    message even when a referral code is supplied — referral never bypasses
    gating.
  - `growthPublic validate_referral`: malformed code rejected with format
    guidance; well-formed unknown code honestly "not recognized".
  - `growthPublic request_invite`: accepted with explicit non-instant-access
    wording; duplicate pending contact rejected.
  - Unauthenticated `growthAction` and `admin` growth actions are denied
    (login required).
  - Anonymous state returns growth announcements/calendar/milestones and the
    invite-only beta status with real counts (1 registered account, 0 online).
- Probe-driven UI: landing renders on mobile with real counts; "I have an
  invite code" opens registration showing beta invite + optional referral
  fields; referral checker accepts input and renders the honest
  not-recognized result; captured-code banner appears.

## What could not be exercised

Authenticated in-game flows (referral claims, weekly/guild claims, creator
application, profile editing, guild board actions, Admin → Growth controls)
could not be driven in the sandbox: registration is invite-only and the
builder does not hold the owner's Super Admin credentials. Those paths are
type-checked, unit-verified at the logic layer, and server-validated, but
they are **not claimed as live-tested**. The owner's own play session is the
real check. Production data was not modified by this edit (sandbox writes
never ship; durable row counts unchanged by the audit comparison) and
real-money revenue remains $0.

## Remaining blockers (owner actions)

1. Create and verify the admin backup (Admin → Backup) and record the
   checksum — gates migrations, Premium Phase 3 classes/combat, and moving
   growth state into dedicated tables.
2. Playtest Invite & Rewards, Community Hub, and Admin → Growth with the
   Super Admin account; issue yourself a referral code and confirm the
   landing checker recognizes it.
3. Send beta invites through your own channel as invite requests arrive
   (Admin → Growth queue; delete contacts when done).
4. Approve/reject creator applications and any creator bonus payouts.
5. Review and manually post any social drafts you approve — the game never
   posts externally.
6. Payment provider, pricing, and legal/KYC/tax approval before any real
   money feature is enabled.
