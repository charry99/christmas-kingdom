# Christmas Kingdom: Eternal Winter — Monetization Plan

Phase 0 audit output, 2026-12-12. Current-state facts are verified from
source; the rest is design proposal. **No payments are activated by this
plan.** Real-money revenue today is $0, no payment provider is connected,
and none will be until the owner configures one and approves integration.

## 1. Current state (verified)

- Cosmetic store: 19 items (outfits, pets, mount appearances, housing,
  character cosmetics, bundles), priced in SNOW GOLD earned in-game,
  2 earnable-only and never sold (`server/src/game.ts:777-808`,
  `actions.ts:4079-4128`). No stats, no pay-to-win. Equipped cosmetics are
  not yet drawn on the character — fix before selling anything.
- `purchases.currency` is always `"SNOW_GOLD"`. There is no provider SDK,
  checkout, order, webhook, or entitlement code anywhere in the server.
- Sponsorship tracking exists (CRUD, impressions, staff-recorded verified
  payments with reference) and starts empty. Sandbox test payments in
  reports are explicitly not revenue.
- Payment readiness today is a text block naming candidate providers
  (Razorpay/Cashfree/PayU) with KYC/GST caveats (`actions.ts:1762-1768`).
- SNOW GOLD is an internal game currency only: not cryptocurrency, not
  redeemable cash, not an investment asset. This never changes.

## 2. Business principles (binding)

1. Core game free forever: all regions, quests, classes, dungeons, guilds,
   events, and competitive play accessible without paying.
2. Paid items are cosmetic only. No combat power, XP advantage, currency,
   loot boxes, gacha, or paid-entry competitions. No gambling mechanics.
3. No fake revenue, simulated sales, or misleading scarcity. Prices,
   renewal terms, and cancellation are shown plainly.
4. No crypto deposits, gas fees, or wallet connections for gameplay or
   purchases.
5. Virtual currency and business revenue are separate ledgers, always.
6. Refunds and chargebacks handled through the provider, recorded in the
   owner dashboard, never hidden.

## 3. Revenue streams (design)

### A. Premium cosmetic store

- Character outfits and legendary costumes, pet skins, mount skins, weapon
  appearances, character effects (trails, auras), emotes, housing
  decorations, cosmetic bundles.
- Two price lanes, clearly labelled: SNOW GOLD (earned) and real-money
  premium cosmetics. Earnable-only items stay earnable-only.
- Direct purchase of a named item at a shown price. No random boxes.
- Rotating seasonal collections with honest availability windows; items
  return in later seasons (no permanent artificial scarcity pressure).

### B. Premium membership (optional)

- Monthly and yearly plans, shown price, renewal terms, one-tap cancel,
  benefits end at period end, no dark patterns.
- Benefits: exclusive cosmetic collection access, extra appearance slots,
  premium profile decorations, extra cosmetic storage, member visual
  themes, special social features (custom chat color, guild banner styles).
- Never: gameplay locks, XP/power boosts, queue priority that harms free
  players, or essential storage.

### C. Season pass (optional)

- Free track and premium cosmetic track side by side; premium track is
  cosmetics, emotes, profile items only.
- Daily and weekly missions, seasonal achievements, exclusive seasonal
  appearances. Progress from normal play; no paid tier skips that sell
  power (cosmetic catch-up, if offered, is labelled and optional).
- Season length and end date shown upfront; unclaimed premium rewards are
  delivered automatically at season end to purchasers.

### D. Sponsorships

- Gaming brands, Web3 gaming communities, hardware companies, creators,
  seasonal event sponsors.
- Sponsor banners and sponsored cosmetic events, clearly labelled as
  sponsored wherever shown. Existing sponsorship CRUD, impressions
  (unique sponsor+player+day), and verified-payment recording are the base.
- Attribution honesty: impressions are unique player-days, participation is
  claim activity after sponsor start. Reports must not overstate either.
- No sponsor influence on gameplay balance or rewards.

### E. Supporter packs

- One-time bundles: exclusive cosmetics, profile frames, emotes, founder
  recognition, supporter badges.
- Sold as support for the game, with exact contents listed. No promised
  financial return or investment benefit, ever.

## 4. Payment architecture (build, do not activate)

Abstraction layer so the owner can choose a provider later without a
rewrite. Candidate providers for an India-based owner were noted in code
(Razorpay, Cashfree, PayU); final choice, KYC, GST/tax handling, and terms
are the owner's decision with professional advice where needed.

Components:

- **Provider configuration:** keys via environment/secret storage only,
  never hardcoded, never in this repository. Test mode separate from live.
- **Product catalog:** server-side products (SKU, name, type: cosmetic /
  membership / season pass / supporter pack, price, currency, active
  window). Client displays; server prices.
- **Order creation:** server creates order with server-verified price;
  client cannot set amount. Order states: created, pending, paid, failed,
  refunded, chargeback.
- **Verified webhooks:** signature verification per provider, idempotent
  processing (duplicate webhook = no duplicate entitlement), replay
  protection, raw event log retained.
- **Entitlements:** grant only on verified paid state; entitlement table
  separate from SNOW GOLD purchases; revocation on refund/chargeback per
  published policy.
- **Refund management:** owner-initiated and provider-initiated refunds
  recorded with reason; dashboard shows gross, refunds, fees, net.
- **Purchase history:** player-visible receipts; owner-visible audit log of
  every transaction state change.
- **Revenue analytics:** verified payments only. $0 displayed until real
  payments exist. Sandbox/test transactions flagged and excluded.
- **Fraud controls:** velocity limits, entitlement checks server-side,
  no client-trusted price or product data, admin grants of premium items
  require reason and are audit-logged separately from sales.

Data model (additive migration, proposal): `products`, `orders`,
`payment_events`, `entitlements`, `memberships`, `season_passes`,
`season_progress`, `expenses`. Existing `purchases` (SNOW GOLD) and
`sponsor_payments` stay as they are.

Activation gate: owner configures provider + approves + compliance review
(terms, refund policy, tax) + sandbox end-to-end test (purchase, webhook,
duplicate webhook, refund) before live mode. Until then the store sells
SNOW GOLD cosmetics only and every revenue surface shows $0.

## 5. Financial separation

Six categories, never combined:

1. SNOW GOLD circulation (virtual, internal).
2. Cosmetic purchases using SNOW GOLD (virtual).
3. Real-money purchases (gross revenue).
4. Refunds and chargebacks.
5. Payment provider fees.
6. Sponsorship revenue (verified payments only).
7. Net business revenue = gross − refunds − provider fees − recorded
   operating expenses. Profit = net − additional business expenses.

## 6. Pricing posture (proposal, owner decides)

- Price for the audience: small, honest cosmetic prices; membership priced
  as support, not rent on the game.
- Regional pricing only if the provider supports it cleanly.
- No countdown pressure, no fake discounts (a strikethrough price must be a
  real previous price).
- Free players must be able to look good: a strong earnable cosmetic line
  is part of the model, not a funnel trick.

## 7. What is not in this plan

- No token, NFT sale, crypto payment rail, or wallet requirement.
- No advertising network integration (sponsorships are direct and labelled).
- No sale of player data.
- No revenue projections. Income depends on players; this plan builds the
  honest machinery, not a forecast.
