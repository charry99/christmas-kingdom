# Creator Platform — Report (Beta 0.16.0, 2026-12-12)

## Reused
Creator applications/review, approved referral codes, referral milestones
+ monthly caps + flagging, creator bonus approval, disclosure rules
(Growth Engine). Referral codes never bypass beta invites.

## What shipped (Ecosystem → Creators + landing portal)
- **Creator profiles**: approved creators only — hero, platform, channel
  link, referral code (labelled "invite still required"), approved
  gameplay videos, live/upcoming campaigns. Shown in-game and on the
  public landing portal.
- **Gameplay video showcases**: approved creators submit YouTube/Twitch/X
  links (https only, host allowlist, tracking query stripped, dedupe,
  max 5 pending). Staff review (`creator_manage`) before anything appears
  publicly; rejection note visible to the creator; creators can delete
  their own videos.
- **Creator campaigns**: approved creators propose dated campaigns
  (max 3 pending); staff approve/reject; approved campaigns appear on the
  public event calendar and creator profile. Campaigns never change
  rewards, rankings or gameplay. Creators can cancel their own.
- **Referral analytics**: referred heroes, reached level 20/35, referral
  SNOW GOLD earned, creator bonus paid, videos/campaigns approved.
- **Transparent reward records**: the creator's own referral/creator-bonus
  claim history (date, kind, detail, SNOW GOLD) — SNOW GOLD only, no cash
  promises, matching the existing disclosure copy.
- **Sponsorship applications** live in Ecosystem → Sponsors (see
  BUSINESS-CENTER-REPORT.md); creators use the same unified account.

## Moderation
Admin → Ecosystem queues for pending videos/campaigns with approve/reject,
gated by `creator_manage`, every decision audit-logged.
