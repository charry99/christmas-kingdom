# Christmas Kingdom — Community Operations Guide

Date: 2026-12-12 · Beta 0.9.0 · Growth Engine
For: owner (Nimmakayala Prasad) and staff. Registration is invite-only beta;
nothing in this guide opens public registration or posts externally.

## Player-facing community surfaces (live)

- **Community Hub** (Kingdom Menu → Community Hub, key `N`):
  - *News & Calendar*: live scheduled announcements and the community
    calendar generated from real data — custom events, co-op boss state,
    community goals with real progress, weekly challenge/guild-mission
    reset, daily gift reset. Links into chat, events, bosses, and people.
  - *Guild Board*: recruiting guilds with their pitch; players send join
    requests; leaders/officers set recruitment on/off, edit the pitch, and
    approve/decline requests (approval adds the member, counts toward the
    referral first-guild milestone, and posts a guild-chat welcome).
  - *Profiles*: each player edits an optional bio and social links;
    searchable hero directory showing online status, guild, total level,
    creator badge, bio, and links.
- **Chat**: existing global / local / guild / party / private channels with
  spam checks, mute/block, and report flows. Discussion uses this
  infrastructure — no external forum, no third-party embeds.
- **Announcements**: scheduled announcements appear on the landing page, in
  the Community Hub, and as the HUD banner fallback. The legacy single
  `beta_announcement` and maintenance banner still work.
- **Invite & Rewards** (key `R`): referral code/history, rewards, creator
  application — see GROWTH-ENGINE-REPORT.md.

## Social link rules

Profile and creator links are validated server-side: HTTPS only, host
allowlist (YouTube, Twitch, X, Discord), query/tracking parameters stripped
before storage. Anything else is rejected with an explanation. Links open in
a new tab only when a player taps them; the game loads nothing from those
hosts.

## Staff operations (Admin → Growth)

Permissions are least-privilege and server-enforced (Super Admin implicit):
`growth_view` (Game Admin, Economy Manager, Event Manager),
`growth_manage` (Game Admin, Event Manager), `referral_review` (Game Admin,
Moderator), `creator_manage` (Game Admin, Economy Manager). Every staff
action is audit-logged.

Daily/weekly routine:
1. **Alerts first**: flagged referrals, referral spikes, pending invite
   requests, pending creator applications, failed-login spikes.
2. **Invite requests**: review the queue; create invite codes in
   Beta & Support; send them through your own channel (the game never
   emails); mark requests invited/declined; **delete contacts when done**.
   Contacts are personal data stored in `growth_state_v1` and therefore
   included in admin backup exports — treat backups accordingly. Pending
   requests are kept; non-pending older than 180 days are pruned on save.
3. **Referral review**: read the flag reasons; clear genuine referrals
   (rewards become claimable) or confirm duplicates (never pay). When in
   doubt, leave flagged — rewards stay withheld, nothing is lost.
4. **Creators**: approve/reject/suspend applications; check the channel
   actually discloses the relationship; approve bonus payouts only for
   verified level-20 referrals. Bonuses are SNOW GOLD, never cash.
5. **Announcements**: create with title/body/start/end; scheduling is
   evaluated when players open the game (no background scheduler — do not
   promise push notifications). Delete stale announcements.
6. **Social drafts**: generate from real data, edit outside the game if
   needed, mark approved/discarded. **Approval does not post anything** —
   the owner posts manually. Never post numbers the draft did not derive
   from records.
7. **Ad spend**: record only actual spend (campaign, amount, currency) so
   acquisition cost stays honest; delete mistakes.
8. **Weekly report**: copy from Admin → Growth for your own records.

## Moderation

Existing flows, unchanged: player reports queue, chat mutes, blocks, staff
roles with per-action permissions, reserved usernames, support tickets.
Growth additions respect them: guild join requests can be declined without
explanation; profiles with abusive bios/links are handled through the report
queue and account tools; creator status can be suspended at any time.
Sponsors are displayed only with an approved agreement (Commercial Launch
gate, unchanged).

## Privacy commitments

- Collect only what the game already records, plus: registration source,
  referral linkage, optional profile bio/links, creator application details,
  and invite-request contacts (solely to send invites).
- No advertising trackers, external analytics, third-party cookies, IP or
  device fingerprinting.
- Players see their own referral/profile data; staff see queues under
  least-privilege permissions; staff actions are audit-logged.
- Account deletion removes profile, creator record, referral code/source,
  own referral record, and pending guild join requests.

## What is gated

- External community platforms (Discord server, forums): owner decision;
  profile links already allow players to share theirs. The game itself
  posts nothing externally.
- Email/push notifications: no infrastructure; do not promise them.
- Dedicated community tables (announcements/profiles/recruitment): after
  verified backup + migration; JSON state is bounded and backed up meanwhile.
- Public registration: NO-GO per production audit until blockers clear.

## Verification performed

- Audit pass (desktop + mobile, zero console errors, no overflow); landing,
  registration referral field, and referral checker driven in the probe.
- Sandbox: invite request accepted with honest wording, duplicate rejected;
  unauthenticated staff actions denied.
- Not exercised: authenticated Community Hub / guild board / profile editing
  and Admin → Growth controls in a live staff session (invite-only sandbox,
  no staff credentials held). Not claimed as live-tested.

## Remaining blockers

1. Owner playtest with Super Admin: post a scheduled announcement, process
   one invite request end-to-end, review the growth dashboard.
2. Verified backup (Admin → Backup) before migrations or public launch.
3. Decide community rules enforcement cadence as invite waves grow; keep
   invite issuance slower than moderation capacity.
