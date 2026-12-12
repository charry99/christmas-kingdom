# Christmas Kingdom — Commercial Launch Report

Date: 2026-12-12 · Owner: Nimmakayala Prasad · Status: invite-only beta, payments DISABLED, revenue $0

## Hard constraints honored

- All accounts, characters, inventory, XP, SNOW GOLD, quests, achievements,
  guilds, marketplace listings and player records preserved. No player data
  was rewritten; new state normalizes additively inside existing character
  JSON with empty defaults (no entitlement invented for existing heroes).
- **No database schema migration.** The verified admin backup does not exist
  yet (owner Super Admin action: Admin → Backup). Everything below uses
  existing tables and state structures. Features that truly need new tables
  are built as disabled-state architecture and reported as gated.
- **No real payments.** No provider integration, no API keys, no charges, no
  fake payment success, no simulated revenue. Revenue displays $0 until
  verified payments exist.
- Core game free to play. Paid items cosmetic only. No pay-to-win, no paid
  combat strength, no XP or competitive-power sales, no gambling, no random
  paid loot boxes, no earning claims.
- SNOW GOLD is internal game currency only — never crypto, never redeemable
  cash — and is always reported separately from real money.
- No paid APIs, no blockchain deployment, no mandatory wallet, deposits or
  gas for ordinary gameplay. Invite-only beta unchanged; public registration
  was not opened.

## Audit of pre-existing commercial features (before this phase)

| System | Found | Reused / changed |
|---|---|---|
| SNOW GOLD cosmetic store | Working: 6 categories, price 0 = earnable-only (server rejects purchase), `purchases` table, equip states, outfit/pet drawn in world | Expanded to 10 categories + purchase confirmation + visibility honesty |
| Sponsorships | Working: records, verified payments (duplicate-reference rejected), unique daily impressions | Added approved-agreement gate, campaign types, placements, display window |
| Admin analytics | Working: accounts/heroes, DAU/WAU/MAU, 7-day retention, economy, marketplace, cosmetic SNOW GOLD sales, sponsor revenue | Added unified Business dashboard, expenses, net profit, membership/season metrics |
| Payment readiness | Descriptive text only | Built disabled provider abstraction, catalog, order/webhook/refund design |
| Membership / season pass / supporter | Did not exist | Built architecture + staff-grantable entitlements, purchase disabled |
| Onboarding / tutorial | Did not exist (daily gift + quests existed) | Built welcome flow, 6-step guided tutorial, starter-quest guidance, goals |
| Operating expenses / net profit | Did not exist | Added expense entry (settings JSON) + per-currency net profit |

## Per-phase status

### Phase 1 — Customer experience · LIVE
- First-login welcome flow (new heroes only; existing progressed heroes are
  not forced through it — replay available in Kingdom Plus and Settings).
- Beginner tutorial: 6 guided steps (daily gift → first timber → starter
  quest → first craft → explore → contribute), each driven by real server
  counters, each claimable once for SNOW GOLD through the existing
  once-only `reward_claims` gate + ledger.
- Guided starter quests (First Timber, story quest, daily quest) with
  accept/claim from the Kingdom Plus Guide tab, using the existing quest
  system unchanged.
- Progression goals in HUD (next tutorial step, next region unlock, season
  points/next tier, daily gift status), quest journal header, and Guide tab.
  All values from real player data; event countdowns from real event ends.
- Mobile: welcome sheet is bottom-aligned with safe-area padding, HUD goal
  chips collapse on small screens, Kingdom Plus is in the menu + desktop HUD
  + keyboard (V). Touch controls and panel behavior from Premium Phase 2
  unchanged.

### Phase 2 — Premium membership · ARCHITECTURE LIVE, PURCHASE DISABLED
- Monthly and annual plans in the server catalog (`server/src/commercial.ts`)
  with placeholder pricing explicitly marked "Price to be announced by the
  owner — not yet on sale" (`priceMinor: null`).
- Benefits are cosmetic/social only: exclusive outfit, emote, profile theme,
  member badge, 5 appearance slots (free: 1), annual adds a member mount
  appearance, member social lounge is design-only (not built; stated in UI).
- Entitlement model in character JSON: grant (extends from later of now /
  current expiry), cancel (access retained until expiry), revoke, expiry —
  all unit-tested. Staff can grant/revoke/cancel for testing from Admin →
  Business (permission `commercial_manage`); grants are audited as staff
  test grants and never counted as sales or revenue.
- Member badge shows in HUD, character panel, leaderboard, other players.
- Combat strength, XP and rankings are identical for members and free
  players; nothing in the entitlement touches stats.
- Purchase flow present but disabled with honest messaging; attempting it
  validates the order design, audits the attempt, and rejects — no charge,
  no entitlement, no simulated success.

### Phase 3 — Season pass · FREE TRACK LIVE, PREMIUM PURCHASE DISABLED
- Eternal Winter Season 1: 8 seasonal missions on existing counters
  (daily claims, quests, gathering, crafting, exploration, decoration
  contributions, snowball wins, co-op boss hits), points proportional and
  capped per mission, 8 tiers (50–860 points).
- Free track claimable now (SNOW GOLD, items, emote, theme, town
  decoration). Premium track rewards defined (emote, weapon skin, snow fox
  pet, exclusive outfit, aurora theme, sleigh mount) and claimable only with
  a premium entitlement, which today only staff can grant for testing.
- Claims are once-only via `reward_claims`; requirements and progress are
  fully transparent in the Season Pass tab. Fixed rewards listed in
  advance — no random paid loot boxes.

### Phase 4 — Cosmetic store · LIVE (SNOW GOLD)
- Categories: outfits, weapon skins, pets, mounts, emotes, profile themes,
  town decorations, housing, character cosmetics, bundles (40 items).
- Clear SNOW GOLD prices, inline purchase confirmation (price, balance
  after), owned/equipped states, earnable-only items (season/membership/
  supporter) stay earnable-only — the server rejects buying them.
- Visibility honesty, stated per category in the store: outfits and pets are
  drawn on the hero in the world; emotes appear in local chat when used;
  weapon skins, mounts, themes, town/housing decorations and character
  cosmetics show on the hero card/profile and are **not yet redrawn/placed
  in the shared world**. Equipped cosmetics are listed on the character
  panel. No cosmetic changes any stat.

### Phase 5 — Business revenue architecture · DISABLED BY DEFAULT
In `server/src/commercial.ts`, behind `PAYMENTS_ENABLED = false` with
`PAYMENT_PROVIDER = null`:
- Provider configuration interface; the only implementation is
  `DisabledPaymentProvider` — there is no live-provider branch to flip by
  accident, no keys anywhere, no live money endpoint.
- Product catalog (membership monthly/annual, season pass, supporter pack),
  all cosmetic-only, placeholder pricing.
- Order creation design with required idempotency key; server-side price
  verification against the catalog (client-sent prices are never trusted);
  order status transition rules (e.g. refunded can never return to paid).
- Signed webhook design: HMAC-SHA256 verification with constant-time
  comparison. The live `paymentWebhook` action rejects every call while
  payments are disabled, grants nothing, and logs a security event
  (verified in sandbox QA).
- Refund handling, purchase history and payment-failure handling are
  designed (status model + revenue definitions) but **gated**: real orders,
  payment transactions, refunds and purchase-history tables require the
  verified backup + migration + provider approval. They are not faked.
- Revenue definitions: gross = confirmed successful customer payments;
  refunds/fees from provider records only; net profit = gross − refunds −
  fees − operating expenses, per currency, never mixed or converted;
  SNOW GOLD never enters any real-money figure.

### Phase 6 — Sponsorships · LIVE WITH AGREEMENT GATE
- Campaign types: sponsored seasonal event, brand placement, community
  competition, sponsored cosmetic collection, general; placement label per
  sponsor; player-facing credit names the campaign type.
- **A sponsor is never displayed without an approved agreement flag.**
  Display requires agreement approved + status active + inside the
  start/end window; impressions count only for displayable sponsors.
  Legacy sponsors (plain-text notes) parse as unapproved and stop displaying
  until staff explicitly approve the agreement — intentional.
- Campaign metadata lives in the existing `sponsorships.notes` column as
  JSON (no migration); admin UI shows agreement/campaign/placement and a
  DISPLAYED / NOT DISPLAYED badge, with approve/revoke controls.
- Sponsor revenue stays separate from player revenue and is $0 until a
  verified payment is recorded. Sponsor payment reversal remains gated on
  verified backup + migration (from Audit Fix Batch 1).

### Phase 7 — Business dashboard · LIVE (Admin → Business)
From verified records only, restricted to `economy_view` /
`commercial_manage` (Super Admin implicit):
- Registered users, heroes, DAU/WAU/MAU, 7-day retention with cohort size
  and an honest "not measurable yet" state.
- Membership: active members by plan, staff grants, subscriptions sold = 0.
- Season pass: premium holders, staff grants, passes sold = 0, free/premium
  claim counts. Onboarding welcomed/completed/steps claimed.
- Cosmetic sales in SNOW GOLD (purchases, gold, reversals) — explicitly
  separated from real money.
- Sponsorship: records, displayable count, impressions, verified income.
- Finances per currency: gross, refunds, fees, operating expenses, net
  profit; $0/no-data states shown honestly. Operating-expense entry and
  deletion (stored as JSON in the existing `settings` table, audited).
- Membership/season staff test-grant controls with clear "not sales, never
  revenue" copy.

### Phase 8 — Launch readiness · THIS REPORT
Tested (see QA evidence). Payment workflow, refund, subscription
cancellation-at-provider and mobile checkout tests are **blocked until
provider activation** and are not simulated as passed.

## Storage design (no migration)

- Membership entitlement, season-pass state, onboarding state and appearance
  slots: character JSON (`commercial`), normalized defensively; included in
  the existing manual backup payload.
- Operating expenses: `settings` key `commercial_expenses` (JSON); settings
  are in the backup payload.
- Sponsor campaign metadata: `sponsorships.notes` JSON; sponsorships are in
  the backup payload.
- Tutorial/season claims: existing `reward_claims` once-only gate + ledger.
- Gated on verified backup + migration: orders, payment transactions,
  refunds, real-money purchase history, account-level entitlements across
  multiple heroes, expense/sponsor-meta tables, sponsor payment reversal.

## QA evidence (2026-12-12)

- TypeScript clean; production build passes.
- Unit checks on the commercial module + normalization: **52/52 passed** —
  payments disabled, placeholder pricing, order/price/webhook rejection,
  HMAC rejection, order transitions, membership grant/extend/cancel-keeps-
  access/expire/revoke, slot limits (1 free / 5 member), season points caps
  and claim errors (insufficient points, premium locked, double claim),
  onboarding progress, sponsor display gate (unapproved/prospect/future/
  ended all hidden), net profit per currency without mixing, legacy hero
  normalization preserves gold and invents no entitlement, new hero welcome
  pending, invalid commercial JSON sanitized, cosmetic categories and
  earnable-only pricing.
- Sandbox action QA (sandbox copy of production data): anonymous `getState`
  shows accountCount 1, commercial catalog with `paymentsEnabled: false`,
  placeholder pricing, season + onboarding definitions, `commercial: null`;
  `paymentWebhook` with a forged payload/signature rejected with the
  payments-disabled message and granted nothing; unauthenticated
  `commercialAction` purchase and admin overview denied ("Please log in").
- Audit (desktop + mobile): see build audit result; zero console errors and
  no phone-width overflow required to ship.
- **Could not be exercised:** authenticated in-game flows (welcome overlay,
  tutorial claims, store purchase confirmation, Kingdom Plus tabs, admin
  Business tab, staff grants) — sandbox registration is invite-only and the
  sandbox holds the owner's account without credentials available to the
  builder. These paths are covered by unit checks + typecheck + build, but
  they are **not claimed as live-tested**. The owner's playthrough is the
  real check.
- Production data untouched by this phase: no migration, no seed, no
  post-submit action; account count unchanged (1 in sandbox copy), revenue
  $0, invite-only beta retained.

## Owner activation checklist (in order)

1. Create and verify the admin backup (Admin → Backup); record the checksum.
   This unlocks migrations (orders/transactions/refunds/purchase history,
   account entitlements, sponsor reversal) and Premium Phase 3.
2. Approve the payment provider choice (e.g. an India-supporting provider)
   and complete business KYC.
3. Set final prices and currency, tax-inclusive pricing, GST/tax
   registration and invoicing process.
4. Publish terms of service, privacy policy, refund/cancellation policy and
   auto-renewal disclosures; legal review for India consumer and
   digital-goods rules.
5. Configure the provider account; store keys/webhook secret outside code
   and database (never in the repo).
6. Run the gated migration, implement the live provider behind the existing
   abstraction, and test in the provider sandbox: checkout, webhook
   signature + idempotent replay, refund, membership cancellation/expiry,
   mobile checkout, failure handling.
7. Only then flip payments on, announce pricing, and decide separately
   whether to open public registration (not automatic).

## Known limitations

- Entitlements live in character JSON (one hero per account today); account-
  level entitlements need the gated migration.
- Weapon skins, themes, town/housing decorations, mounts and character
  cosmetics are profile/hero-card visible, not world-drawn/placed yet.
- Member social lounge is design-only; badge, slots, emotes and cosmetics
  function via staff grant today.
- Full-state payload grew with the commercial catalog (catalog/state split
  remains Premium Phase 10).
- No production-ready claim: verified backup, migration, provider/legal/
  pricing setup and authenticated QA remain open.
