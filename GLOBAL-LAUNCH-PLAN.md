# Christmas Kingdom — Global Launch Plan

Beta 0.10.0 · Global Launch & Marketing System (2026-12-12). Built on the
existing game: Premium Phases 1–2, Audit Fix Batch 1, Commercial Launch,
Global Player Growth Engine. **No schema migration** (verified admin backup
still pending owner action), invite-only beta unchanged, payments disabled,
revenue $0, player data preserved.

## Phase 1 — Brand identity ✅ implemented

Premium fantasy identity: kingdom crest (procedural SVG), gold serif wordmark,
emerald/gold/crimson/ice palette, system font stacks. Professional landing
page with sticky section nav, live-renderer hero + region preview gallery
(real renderer, labelled — no fake screenshots), feature sections, launch
events, searchable guides, community/Discord structure, referral check,
invite request, FAQ, status/legal. Mobile-responsive, clear Play Now /
Request invite / Log in CTAs that match the real registration mode.
See `BRAND-GUIDELINES.md`.

## Phase 2 — Game trailer ✅ storyboard ready, capture is owner's

60-second storyboard (`TRAILER-STORYBOARD.md`): opening cinematic, world
exploration, hero/skills (classes honestly labelled as future), combat and
boss battles, guilds/multiplayer, seasonal events, Play Now CTA. Every shot
is a real-gameplay capture instruction; nothing is fabricated. Owner records
and approves the cut, then ticks the checklist in Admin → Growth.

## Phase 3 — Social media ✅ 60 drafts in-game + calendar

Content library in Admin → Growth → Global launch & marketing: **30 launch
posts, 10 short-video scripts, 10 gameplay highlights, 5 community
announcements, 5 developer updates** across X, YouTube, Instagram, TikTok,
Discord (`server/src/marketing.ts`, `30-DAY-CONTENT-CALENDAR.md`). Each item
has a suggested day, asset note demanding real captures, copy-to-clipboard,
and draft/approved/discarded status. **Owner approval required; the game
never posts externally.** Generated weekly drafts from real data (Growth
Engine) remain available alongside.

## Phase 4 — Discord community ✅ structure published, server is owner's

Nine channels (announcements, game-updates, general, new-players,
guild-recruitment, bug-reports, suggestions, events, support) with purposes,
posting rights, moderation and anti-spam rules — published on the landing
page and Community Hub (`DISCORD-COMMUNITY-GUIDE.md`). Owner creates the
server and pastes the invite link in Admin → Growth; only then does it appear
publicly. No fake links.

## Phase 5 — Launch events ✅ implemented, staff-activated

Six events with published rules/rewards on the landing page and Events panel:
Global Launch Celebration (+200 SNOW GOLD once), Welcome Rewards (+100 once),
Community Boss Challenge (existing co-op boss rewards), Guild Competition
(weekly guild mission, +150 per contributing member), Seasonal Collection
(12 Days / Gift Hunt / community goals), Creator Showcase (100 SNOW GOLD per
verified Lv20 referral, staff-approved). Staff switch events on/off with
optional start/end windows in Admin → Growth; claims are once-per-account via
the reward gate + ledger; claim counts and gold paid are tracked per event.

## Phase 6 — Creator partnerships ✅ implemented (Growth Engine + guide)

Application, staff review, verified referral/registration/engagement tracking,
disclosure requirement, owner-approved SNOW GOLD bonuses. Proposal template
and rules in `CREATOR-PARTNERSHIP-GUIDE.md`. No guaranteed earnings, no
fabricated campaign results.

## Phase 7 — SEO & discovery ✅ implemented within platform limits

Title, description, keywords, Open Graph + Twitter cards, robots, theme
colour, and JSON-LD structured data (VideoGame + FAQPage, honest free price,
no fabricated ratings) in `client/index.html`. Public searchable guides on the
landing page (quests/areas/skills from the live catalog). Social sharing
previews use the meta tags above. **Limits:** no canonical URL, og:url or
og:image until the owner hosts on a public domain with a real gameplay
capture; loading stays lean (no external fonts/assets/trackers; catalog
payload split remains a future optimization).

## Phase 8 — Launch analytics ✅ implemented, verified records only

Admin → Growth → Global launch & marketing: anonymous landing visitors
(total/7d/30d/by source; one count per browser session per day, hashed
session key, no IP/trackers, counting starts with this update — no backfill),
registration conversion since tracking began, new vs returning players,
referral sources, DAU/WAU/MAU, Day 1/7/30 retention, paying customers (honest
0) and verified revenue ($0, payments disabled). Content approval counts,
launch-event claims and the final checklist live in the same section.

## Phase 9 — Final launch check ✅ checklist in-game

Fourteen checks in Admin → Growth (`FINAL-LAUNCH-CHECKLIST.md`): registration,
login/recovery, gameplay, multiplayer, mobile, security, payments state,
verified backup + restore test, support/moderation, Discord live, social
accounts, trailer capture, content approval, registration-mode decision.
Owner-only items are badged; staff mark completion with audit logging.

## Launch sequence (owner-driven)

1. Create + verify the admin backup; store a copy outside the game.
2. Playtest authenticated flows; run the final checklist.
3. Create official social accounts + Discord; paste links in Admin → Growth.
4. Capture the trailer from real gameplay; approve content-library items.
5. Switch on launch events; post Day 1 content manually.
6. Send invite waves (or open public beta in Admin → Beta) at the owner's
   pace; watch visitors/conversion/retention in Admin → Growth.
7. Approve creator applications and bonuses as genuine referrals verify.

## Strict rules honoured

Real gameplay and real analytics only · no fake followers/players · no
fabricated testimonials · no paid APIs · no unauthorized publishing · player
data preserved (settings-JSON only, no migration) · TypeScript + production
build verified · blockers reported in `LAUNCH-READINESS-REPORT.md`.
