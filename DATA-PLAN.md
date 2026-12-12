# Ecosystem 2.0 — multi-product expansion (Beta 0.16.0, 2026-12-12)

- Audit-first reuse: unified accounts/sessions/roles (sponsor dashboards are
  an account->sponsor link, no duplicate login), guard()/exclusive(),
  gainGold() ledger, Growth referrals/profiles/creators/guild recruitment,
  Commercial membership/catalog, sponsor display gating/impressions, item
  marketplace escrow/fees. NO schema migration (verified-backup gate still
  pending), no player-data rewrite/reset, no paid infrastructure/services.
- New state in bounded/pruned settings JSON `ecosystem_state_v1`: profile
  privacy/showcase (default members = prior Community behaviour; public is
  opt-in, private is owner-only), guild announcement/rules/events+RSVPs,
  creator videos/campaigns (staff-reviewed), sponsor applications/links,
  cosmetic escrow listings, marketplace reports. Pending moderation never
  pruned. Included in admin backup exports via settings — treat as private.
- Cosmetic trading: SNOW GOLD only, server escrow, verified provenance
  (completed store/bundle purchase or prior verified trade), earnable/
  membership/season/supporter cosmetics and bundles untradeable, price
  50..max(1000, store x3), max 5 active, 7-day expiry, configured fee burned
  and disclosed. No real-money cash-out/asset transfer (separate legal +
  security approval required; does not exist).
- Membership monthly/annual not on sale (prices unset, payments disabled);
  cosmetic/social only; staff grants never revenue. Sponsor application
  approval = prospect + dashboard only; display still needs approved
  agreement + active + in-window. Referrals never bypass beta invites.
- Owner Business Center (Admin -> Ecosystem): active players, 14-day
  registration trend, D1/D7/D30 retention (exact-day activity, no-cohort
  labelled), creator/guild/marketplace/membership/sponsor metrics, verified
  per-currency gross/refunds/fees/expenses/net; SNOW GOLD separate; $0
  until verified payments/expenses recorded. Nothing invented.
- Data export JSON (never credential hashes/tokens); account deletion also
  removes ecosystem records. Invite-only, launch BLOCKED (verified
  backup/restore + 10 real human testers), payments BLOCKED (owner
  legal/tax/provider/prices/sign-off) — unchanged.
- QA: ecosystem logic 35/35, TS clean server+client, build pass, audit pass
  (0 console errors, 0px mobile overflow), portal probe-driven, unauth
  ecosystem/admin refused, anonymous portal empty by privacy default.
  Authenticated flows await owner playtest (ECOSYSTEM-QA-REPORT.md).
  Reports: ECOSYSTEM-ARCHITECTURE.md, PLAYER-PORTAL-REPORT.md,
  GUILD-ECOSYSTEM-REPORT.md, CREATOR-PLATFORM-REPORT.md,
  MARKETPLACE-SECURITY-REPORT.md, BUSINESS-CENTER-REPORT.md,
  ECOSYSTEM-QA-REPORT.md.

# Global Beta 1.0 validation & release gate (Beta 0.14.0, 2026-12-12)

- Release freeze: no new gameplay, NO schema migration, no player-data rewrite/reset.
  Player feedback + staff attestations live in bounded settings JSON
  `release_gate_state_v1` (newest 500 feedback entries; credentials redacted before
  storage; delete-own; removed on account deletion; included in admin backup exports
  via wholesale settings export — treat backups as private).
- Gate (READY/CONDITIONAL/BLOCKED) computed live from real rows + attestations in
  `server/src/releasegate.ts`; no stored READY flag; unknown evidence never passes;
  automated/simulated users never count as human testers.
- Decision: Global Beta 1.0 BLOCKED (no verified backup/restore test, <10 human
  testers), controlled invite beta CONDITIONAL, payments disabled, revenue $0.
- QA: TS clean, logic 15/15, simulated-computation benchmark 10/25/50/100 labelled
  as not server load, unauthenticated gate/feedback refused, webhook rejected,
  build+audit pass. Reports: GLOBAL-BETA-REPORT.md, REAL-PLAYER-TEST-REPORT.md,
  LOAD-TEST-REPORT.md, ECONOMY-VALIDATION.md, SECURITY-RELEASE-REPORT.md,
  OPERATING-COST-REPORT.md, FINAL-RELEASE-DECISION.md.

# Christmas Kingdom 2.0 expansion (Beta 0.12.0, 2026-12-12)

- No schema migration and no player-data rewrite: the verified-backup gate is still pending, so 2.0 state lives in character JSON (`expansion`: class, specialization, talents, appearance, companion/mount progress, title, dungeon run/cooldowns/mastery) and bounded, pruned settings JSON (`expansion_state_v1`: trades, party-finder listings, party/guild dungeon runs, guild HQ, weekly competition, friend activity).
- Legacy heroes normalize with empty expansion state; nothing is invented or reset. First class/specialization choices are free.
- All SNOW GOLD movement goes through the existing ledger helper (class/spec/respec, dungeon loot shares, mastery, competition, guild missions/HQ, trades with 2% tax burned).
- Content is original catalog data in `server/src/expansion.ts` merged into existing catalogs: 14 worlds, 54 zones, 80 nodes, 42 monsters, 156 quests, 75 items, 6 classes, 7 dungeons, 6 co-op bosses. Art is original procedural canvas/SVG; no external assets or paid services.
- Invite-only beta, disabled payments and verified $0 real-money revenue are unchanged. Premium/membership/season content stays cosmetic/social/convenience only.
- QA: TypeScript clean (server + client), catalog integrity checks pass, production build passes, audit clean on desktop/phone. Authenticated 2.0 flows await owner playtest. Reports: CHRISTMAS-KINGDOM-2-0-PLAN.md, WORLD-EXPANSION-REPORT.md, CHARACTER-SYSTEM-REPORT.md, COMBAT-AND-DUNGEON-REPORT.md, ENDGAME-REPORT.md, PERFORMANCE-QA-REPORT.md.

# Data Plan — Live Operations & Game Management (2026-12-12)
NO schema migration (verified admin backup still pending owner Super Admin
action), invite-only beta unchanged, payments disabled, revenue $0. New state
in existing structures only: settings key `liveops_state_v1` JSON (two-person
approval requests with hash-verified stored args — session tokens/request ids
never stored, alert acknowledgements, ticket triage meta incl. staff-only
internal notes, custom-event kind/badge/cosmetic meta, config snapshots of
economy/world/maintenance settings, generated daily/weekly ops reports;
bounded/pruned on save) and `security_events` kinds `action_error` /
`suspicious_movement` / approval + rollback events. API response-time samples
are process-local memory only (labelled, reset on restart). Daily/weekly
reports and due scheduled backups generate on staff open (no background
scheduler in this runtime). Two-person approval defaults ON but only bites
with >=2 staff accounts; sole-operator bypass is audit-logged. Daily/weekly
challenge progress baselines are stored in reward_claims detail. Balances
never change without ledger + audit. Full detail + QA evidence:
LIVE-OPERATIONS-REPORT.md, GAME-ECONOMY-REPORT.md, ANTI-CHEAT-REPORT.md,
PLAYER-SUPPORT-GUIDE.md, BUSINESS-INTELLIGENCE-REPORT.md,
BACKUP-RECOVERY-GUIDE.md.

# Data Plan — Global Launch & Marketing System (2026-12-12)
NO schema migration (verified admin backup still pending owner Super Admin
action), invite-only beta unchanged, payments disabled, revenue $0, nothing
publishes externally (60-item content library is owner-approval drafts in
Admin -> Growth; the game never posts to X/YouTube/Instagram/TikTok/Discord).
New state in existing structures only: settings key `launch_state_v1` JSON
(content approval status, launch-event activation windows, official social
links staff set themselves — none invented, final-check checklist marks, and
anonymous landing-visitor counters: one count per browser session per day,
only a SHA-256 hash of the client session id stored, dedupe keys pruned after
14 days, day buckets after 180 days, no IP/user-agent/trackers; counting
starts with this update, never backfilled) and once-only `reward_claims`
gates + SNOW GOLD ledger for launch-event gifts (celebration 200, welcome
100). Staff launch actions require growth_manage and are audit-logged. SEO:
meta/OG/Twitter/JSON-LD in client/index.html with honest free price and no
fabricated ratings; no canonical/og:url/og:image until the owner hosts on a
public domain with a real gameplay capture. Full detail + QA evidence:
GLOBAL-LAUNCH-PLAN.md, BRAND-GUIDELINES.md, TRAILER-STORYBOARD.md,
30-DAY-CONTENT-CALENDAR.md, CREATOR-PARTNERSHIP-GUIDE.md,
DISCORD-COMMUNITY-GUIDE.md, FINAL-LAUNCH-CHECKLIST.md,
LAUNCH-READINESS-REPORT.md.

# Data Plan — Global Player Growth Engine (2026-12-12)
NO schema migration (verified admin backup still pending owner Super Admin
action), invite-only beta unchanged (a referral code never bypasses a beta
invite), payments disabled, revenue $0, no external analytics/tracking/
third-party cookies, social drafts generated for owner approval and never
posted. New state in existing structures only: settings key
`growth_state_v1` JSON (referral codes/records+review state, registration
sources, scheduled announcements, invite requests, creator records, player
profiles/social links, guild recruitment + join requests, social drafts,
recorded ad spend — bounded/pruned on save; non-pending invite requests
older than 180 days removed) and character JSON `growth` (weekly
baselines/claimed, returning-player eligibility, daily-streak freeze week;
legacy heroes normalize empty, nothing invented). Payouts use the existing
once-only `reward_claims` gate + SNOW GOLD ledger; staff actions audit-logged
under least-privilege permissions (growth_view/growth_manage/
referral_review/creator_manage). Privacy: invite-request contacts are stored
in settings solely so staff can send invites and are therefore included in
admin backup exports (settings export wholesale) — staff delete contacts when
done. Analytics derive only from real records with explicit no-data states
(Day 1/7/30 retention cohorts, approximate session duration labeled with
sample size, CAC only from recorded ad spend, paying conversion honest 0);
pre-Growth-Engine accounts are untracked, never backfilled. No background
scheduler: announcements/calendar/alerts/weekly report evaluate on open or
admin load. Gated on verified backup + migration: dedicated referral/
invite-request/creator/announcement/profile/recruitment tables; gated on
provider+pricing+legal approval: orders/refunds/payment tables and
account-level entitlements. Full detail + QA evidence:
GROWTH-ENGINE-REPORT.md, REFERRAL-SECURITY-REPORT.md,
PLAYER-RETENTION-REPORT.md, COMMUNITY-OPERATIONS-GUIDE.md,
GROWTH-ANALYTICS-REPORT.md.

# Data Plan — Commercial Launch Phase (2026-12-12)
NO schema migration (verified admin backup still pending owner Super Admin
action) and NO real payments: `PAYMENTS_ENABLED = false`, no provider, no
keys, webhook rejects while disabled, revenue $0 until verified payments
exist. Invite-only beta unchanged. New state in existing structures only:
character JSON `commercial` (membership entitlement, season-pass state,
onboarding, appearance slots — legacy heroes normalize empty, no entitlement
invented), `settings` key `commercial_expenses` (operating expenses JSON),
`sponsorships.notes` JSON campaign meta (agreementApproved/campaignType/
placement; legacy plain-text notes = unapproved, never displayed). Tutorial
and season claims use the existing once-only `reward_claims` gate + ledger.
Staff membership/season grants are test entitlements, never sales/revenue.
SNOW GOLD cosmetic sales stay fully separate from real money. Gated on
verified backup + migration + provider approval: orders, payment
transactions, refunds, real-money purchase history, account-level
entitlements, sponsor payment reversal. Full detail + QA evidence:
COMMERCIAL-LAUNCH-REPORT.md.

# Data Plan — Audit Fix Batch 1 (2026-12-12)
Code-only security/integrity fixes; NO schema migration, no player-data
rewrite, invite-only beta and $0 revenue unchanged. New per-hero state
inside the existing character JSON: `moveBudget` (movement token bucket,
burst 10 tiles, refill 4.8/s) and `rewardCaps` (arena/trial/contest daily
caps + cooldown timestamps, UTC day); legacy heroes normalize with
defaults. Unauthenticated getState cached 5s in memory + rate-limited.
Sponsor payment reversal/status remains gated on verified backup +
migration. Full detail + QA evidence: AUDIT-FIX-BATCH1-REPORT.md.

# Data Plan — Premium Phase 2 interface (2026-12-12)
Client-only: no schema, migration, server-action, settings, or player-data
change, and no economy/reward/quest/combat/admin-permission change. New
interface artwork is procedural inline SVG (`client/src/icons.tsx`); no
external assets or hosts. On-device preferences only: graphics quality
(`ck-graphics-quality`, Phase 1), snowfall (`ck-snow`), sound (`ck-sound`),
pinned quests (`ck-pinned-quests`) in localStorage, and the
character-selection entered flag (`ck-entered-for`) in sessionStorage.
Payload observation: baseline `getState` response ~99 KB on 2026-12-12
(full catalog in every response); Phase 2 added no polling loops and no
catalog growth — structural catalog/state split remains Premium Phase 10.
Verified admin backup still pending the owner's Super Admin login.
Full detail + QA evidence: PREMIUM-PHASE2-REPORT.md.

# Data Plan — Christmas Kingdom Phase 8

## Phase 8 public beta (2026-12-12)
Additive only; existing data preserved. Migration
`drizzle/0008_phase8_beta_invites_support_tickets.sql`:
`accounts.terms_accepted_at`, `beta_invites` (SHA-256 hash of the invite code
only, label/max uses/uses/expiry/revoked/created-by), `support_tickets`
(kind bug/support, category, status, staff reply). Beta rollout state lives in
`settings`: `beta_mode` (setup until the first account exists, then invite by
default; open/closed set by Super Admin, opening requires confirmation) and
`beta_announcement`. Registration requires terms acceptance in every mode.
Manual backup payload now also includes beta invites (code hashes excluded,
like password/recovery/session hashes), support tickets, friendships, blocks,
chat mutes, parties/invites, guild invites, boss damage, security events,
sponsor impressions, chat log and terms-acceptance timestamps. Backups remain
manual — the schedule setting records intended cadence only, no background
scheduler exists. Real-money revenue $0, no payment provider. Full detail +
QA evidence: PHASE8-REPORT.md.

# Data Plan — Christmas Kingdom Phase 7

## Phase 7 admin command center (2026-12-12)
Additive only; existing data preserved. Migration
`drizzle/0007_phase7_admin_command_center.sql`: legacy `admin` role →
`super_admin`, `audit_log.target_account_id`, `player_reports`,
`security_events`, `custom_quests`, `custom_events`, `custom_cosmetics`,
`sponsor_payments`, `sponsor_impressions` (unique sponsor+account+day),
`backup_records` (checksum/size/table counts/payload/verification/
restore-test fields). Six staff roles with a server-enforced permission
map; per-report export permissions; destructive actions require
confirmation. World/economy configuration is settings-backed and applied
in gameplay. Backups exclude password/recovery/session hashes; restore
testing is isolated in-memory validation, never a production overwrite.
Verified revenue derives from staff-recorded sponsor payments only (no
payment provider). Full detail + QA evidence: PHASE7-REPORT.md.

# Data Plan — Christmas Kingdom Phase 6

## Phase 6 economy / events / rewards (2026-12-12)
Additive only; existing accounts/heroes/economy preserved. New tables
(migration `drizzle/0006_phase6_economy_events_rewards.sql`): `reward_claims`
(unique account+claim key, inserted before payout), `purchases` (SNOW GOLD
cosmetic purchases, reversible), `market_transactions` (price/fee, reversible),
`community_goals` + `community_contributions` (Tree Festival / Gift Factory,
once-only completion payout by share), `sponsorships` (brand partnership
tracking, starts empty). Character JSON gained cosmetics/equipped/badges/
gifts/expedition/twelve-days; legacy heroes normalize empty. Economy config in
`settings`: marketplace fee (default 5%), season reward % and NPC price %
(default 100%). Dynamic NPC prices derive from real ledger demand + marketplace
supply. Gift coordinates stay server-side. Blockchain: BNB Chain (56) and
Base (8453) recorded prepared-not-deployed; no token/contract/wallet/gas.
Real-money revenue $0 — no payment provider connected. Full detail + QA
evidence: PHASE6-REPORT.md.

# Data Plan — Christmas Kingdom Phase 5

## Phase 5 world expansion (2026-12-12)
Additive only; existing accounts/heroes/economy preserved. New tables
(migration `drizzle/0005_phase5_world_expansion.sql`): `workshop_projects`,
`workshop_contributions` (unique project+account, once-only `rewarded`
payout), `arena_queue`, `arena_matches`. Character JSON gained discovery
sets, workshop bench level, delivery/dungeon/trial/contest state, quest
cooldowns and arena rating; legacy heroes normalize with defaults and
seeded discoveries (no seed XP). All Phase 5 rewards (exploration XP,
project/delivery payouts, duel/trial/contest prizes, dungeon and co-op
boss rewards) are computed and validated server-side with ledger entries
where SNOW GOLD moves. Full detail + QA evidence: PHASE5-REPORT.md.
Known payload cost: full-state responses include the whole catalog
(~80 KB); catalog-once + delta state is a future optimization.

# Data Plan — Christmas Kingdom Phase 4

## Phase 4 multiplayer transport decision (2026-12-12)
This runtime exposes request/response server actions only — no WebSocket
channel — so multiplayer runs on server-authoritative heartbeat sync
(~2 s `sync` action) over the existing shared database. No migration, $0.
External zero-cost WebSocket options evaluated for a future migration
(owner approval + account required, none adopted):
- Supabase Free: 200 concurrent Realtime connections, 100 msgs/s, 2M
  messages/month, 500 MB DB; pauses after ~1 week inactive.
  https://supabase.com/docs/guides/realtime/limits
- Firebase Spark: Realtime Database 100 simultaneous connections, 1 GB,
  10 GB/month downloads; authoritative logic needs Cloud Functions.
  https://firebase.google.com/docs/database/usage/limits
- Cloudflare Workers + Durable Objects Free: WebSocket hibernation,
  100k requests/day, 13,000 GB-s/day, 5 GB SQLite; Pages alone is static
  hosting, not a game server.
Full assessment, test evidence and limitations: PHASE4-REPORT.md.
Phase 4 persisted additions: presence (heartbeat, 15 s TTL, one live
client per account), channel-scoped chat (global/local/guild/party/
private), friendships, blocks, chat mutes, parties + invites, guilds +
members/invites, cooperative boss encounters + per-hero damage/rewarded
flags. Migration drizzle/0004_phase4_multiplayer.sql (additive only).

## Database decision (Supabase Free vs Firebase Spark vs existing storage)
Evaluated 2026-12-12. Chosen: the artifact's existing server database
(SQLite via Drizzle, accessed only through typed server actions).

- Supabase Free: real Postgres + auth + realtime, but requires the owner to
  create an external account/project and supply keys; free projects pause
  after inactivity. Not provisionable by the builder, and unnecessary while
  the game runs as a single artifact instance.
- Firebase Spark: auth + Firestore, also requires an external Google project
  and config keys; document model fits the current JSON character state, but
  server-authoritative economy logic would need Cloud Functions (Blaze plan
  for outbound/advanced use), risking the zero-cost rule.
- Existing storage: zero cost, no external account, already server-
  authoritative (client sends intents only), transactional tables for
  accounts/sessions/ledger/audit. Per the quality gate, no migration unless
  this storage fails documented reliability/security requirements — it does
  not for the current single-instance deployment.
- Limitation: accounts/players live inside this artifact instance. A public
  multi-instance launch (own domain, many concurrent players) is the point
  to re-evaluate Supabase (preferred: Postgres + RLS + realtime) with the
  owner's account and approval.

## Persisted (server database)
Accounts (PBKDF2 password + recovery hashes, role, disabled flag), sessions
(SHA-256 token hashes, 30-day expiry), characters (skills/XP, inventory,
bank, equipment, SNOW GOLD, quest progress, achievements, event claims,
energy, position, counters/statistics), currency ledger (every transaction
with balance-after), marketplace listings, chat, audit log, event settings,
processed request ids (idempotency, pruned after 7 days).

## Client-side-only systems (no server trust)
Canvas rendering/animation, falling snow, sound beeps, camera, movement
prediction between server saves, panel open/close, bag search text, toast
display, snow/sound toggles. None of these can grant XP, gold, items or
rewards; movement targets are re-validated server-side (bounds, collision,
speed) and gathering/combat check server position.

## Backup and recovery
Admin backup export (Admin panel → Download backup JSON) exports accounts
(no password/recovery/session hashes), characters, full currency ledger,
listings, settings and recent audit entries; the export itself is
audit-logged. Player account recovery uses one-time recovery codes
(PBKDF2-hashed, rotated on use). Automated restore/import is not yet built;
see PHASE3-REPORT.md unresolved issues. Full Phase 3 delivery report,
security test evidence and unresolved-issues list: PHASE3-REPORT.md.

# Data Plan — Premium Phase 1 visual transformation (2026-12-12)
Client-only: no schema, migration, server-action or settings change, and no
player-data write. Renderer (WorldCanvas), interface presentation (App) and
theme tokens only; all artwork procedural Canvas/CSS with local system font
stacks — no external assets or hosts. Graphics quality preference is stored
on-device in localStorage (`ck-graphics-quality`), never on the server.
Admin backup could not be created by the builder (staff session required;
owner holds the Super Admin credentials) — owner to create/verify and record
the checksum. Full detail: PREMIUM-PHASE1-REPORT.md.

# Data Plan — AI Game Master System (2026-12-12, Beta 0.13.0)
Deterministic in-server engine (`server/src/gamemaster.ts`, pure logic):
no paid AI APIs, no external model service, no network calls, no new
external data sources. Answers derive from existing catalogs (game.ts,
expansion.ts), merged quest/NPC catalogs, and the asking hero's own state.
New persisted state: settings JSON `gamemaster_state_v1` (event proposals
≤30, redacted recommendation log ≤200, usage counters) — no schema
migration while the verified admin backup is pending. Consequential writes
only via explicit human action: player-sent support tickets (existing
support_tickets + live-ops meta) and staff-approved event proposals
(existing custom_events, capped once-only claims). Dashboard aggregates
verified rows for staff only. Docs: AI-GAME-MASTER-ARCHITECTURE.md,
AI-NPC-SYSTEM-REPORT.md, AI-EVENT-ENGINE-REPORT.md, AI-SECURITY-REPORT.md,
AI-GAME-MASTER-QA.md.

# Data Plan — Public Launch & Revenue Operations (2026-12-12, Beta 0.15.0)
No new external data sources and no network calls. New pure module
`server/src/launchops.ts`: store collections, payment ledger (orders +
webhook events), revenue breakdown by category/currency, owner-approval
checklist, launch-readiness evaluation, acquisition funnel. Persisted state:
bounded settings JSON `payment_ledger` and `owner_approval` — no schema
migration while the verified admin backup is pending. Payments remain
disabled (`PAYMENTS_ENABLED=false`, no provider, no keys, prices null);
ledger entry points reject in production and are unit-tested in isolation
only. Revenue figures derive from verified records (ledger orders, sponsor
payments, recorded expenses); SNOW GOLD excluded. Payment-provider research
is indicative published-terms comparison, not live quotes — owner must
confirm fees in writing. Docs: PUBLIC-LAUNCH-PLAN.md,
PAYMENT-PROVIDER-RESEARCH.md, COMMERCIAL-STORE-REPORT.md,
REVENUE-OPERATIONS-GUIDE.md, INDIA-COMPLIANCE-CHECKLIST.md,
PRODUCTION-SECURITY-REPORT.md, FINAL-LAUNCH-READINESS.md.
