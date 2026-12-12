# Commercial Store Report (Beta 0.15.0, 2026-12-12)

## Rules (encoded, not just documented)
- Cosmetic/social only. No combat strength, XP, gold-rate or ranking
  advantage. No gambling, no random paid loot boxes; bundle contents are
  fixed and listed in advance.
- SNOW GOLD is internal currency earned by playing. It is never sold, never
  converted to/from real money, and never counted as revenue.
- Real-money products have `priceMinor: null` and "not yet on sale" labels
  until the owner sets prices. Purchase attempts are honestly rejected
  while payments are disabled; nothing is charged, no entitlement granted.
- Every real-money bundle cosmetic is also obtainable with SNOW GOLD
  in-game, so real money is never the only path.

## SNOW GOLD store (live)
- Outfits incl. premium Gilded Celebration Outfit (2,000), Aurora Night
  (1,400), Frost Royal (900); seasonal Starlight outfit earnable-only.
- Pets: penguin, fox, owl, cat, Aurora Owl (1,100); reindeer/snow-fox
  earnable-only.
- Mount appearances: Golden Sleigh (1,800), Aurora Reindeer (2,400),
  Crystal Sleigh (2,800), member/season sleighs earnable/grant-only.
  Appearance only — no speed advantage; travel rules unchanged.
- Housing, character, weapon skins, emotes, profile themes, town decor.
- Bundles (cheaper than parts): Festive Starter (1,000), Frost Royal
  (2,600), Aurora Nights (3,200 vs 3,900), Companion (1,700 vs 2,100).
  Buying a bundle you partly own grants the rest; owning everything is
  rejected before charging. Staff can reverse a purchase (gold refunded,
  cosmetic removed, audit-logged).

## Seasonal collections (Kingdom Plus → Membership)
Eternal Winter, Aurora Nights, Companion, Festive Classics, and Founder &
Member collections, each listing contents and exactly how they are obtained
(SNOW GOLD store / season track / not on sale).

## Real-money catalog (architecture only, not on sale)
| Product | Kind | Benefits (summary) | Price |
|---|---|---|---|
| Kingdom Membership Monthly (30d) | membership | Member outfit/emote/theme, badge, 5 appearance slots | Owner to set (INR) |
| Kingdom Membership Annual (365d) | membership | Monthly benefits + member sleigh appearance | Owner to set (INR) |
| Eternal Winter Season Pass Premium | season_pass | Premium cosmetic track (8 tiers); free track stays free | Owner to set (INR) |
| Founder Supporter Pack | supporter_pack | Founder outfit/theme/emote + badge; no financial return promised | Owner to set (INR) |
| Aurora Nights Collection Bundle | cosmetic_bundle | Aurora outfit + weapon skin + halo | Owner to set (INR) |
| Companion Collection Bundle | cosmetic_bundle | Fox + cat + penguin companions | Owner to set (INR) |
| Gilded Celebration Bundle | cosmetic_bundle | Gilded outfit + crystal sleigh + aurora owl | Owner to set (INR) |

Clear prices/benefits requirement: benefits and contents are displayed now;
prices display honestly as "to be announced by the owner — not yet on sale"
until the owner sets them. No placeholder price is ever chargeable
(server rejects orders for null-price products).

## Entitlements today
Membership/season premium exist as staff test grants only, labelled as
grants in UI and counted separately in Admin → Business (subscriptions
sold: 0, passes sold: 0). Cancellation keeps benefits to expiry; revocation
is staff-only and audit-logged.

## Purchase history & refunds (player-facing)
Kingdom Plus shows real-money purchase history (currently empty, with the
honest note) and the refund policy summary. SNOW GOLD purchases list in
Shop → Cosmetics and can be reversed by staff via support ticket.
