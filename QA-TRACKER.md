# Christmas Kingdom: Eternal Winter — QA Tracker

Phase 0 audit output, 2026-12-12. Test matrix for the premium
transformation, current unverified items carried from phase reports, and
per-phase acceptance criteria. A feature is complete only when its success
path is live-verified, not code-inspected.

## 1. Current verification status (honest baseline)

All QA to date is sandbox-database testing by the builder agent with 2–7
accounts per phase. Never production data, never two humans, no external
audit, no load test beyond 3 accounts. Content counts were verified by
importing the catalog, which proves existence, not playability.

### Known unverified / unfinished (from PHASE3–PHASE8 reports)

Gameplay success paths never live-verified:

- [ ] Cooperative boss full kill + exactly-once reward payout (all 4 bosses)
- [ ] Royal Dungeon full clear + party share
- [ ] Ice Kingdom interior play at level (Mines Lv12 / Ice Lv20 at level)
- [ ] Cooperative workshop project completion payout
- [ ] Skill competition completion payout (only early-claim rejection tested)
- [ ] Bench upgrade purchase
- [ ] Arena stale-queue cleanup under real disconnect timing
- [ ] Community goal completion payout/badge (Tree Festival, Gift Factory)
- [ ] Ice Dragon Festival and Snowball Championship tier success claims
- [ ] Guild contribution tier success path
- [ ] Twelve Days full completion (one mission per UTC day)
- [ ] Winter Treasure Expedition success path
- [ ] Level-gated gift/expedition spots (Hidden Glen, Mines, Ice Caves)
- [ ] All 30 zones physically visited
- [ ] Dynamic NPC pricing and arbitrage floor under changed admin settings
- [ ] Two-human, two-device live session

Security/ops unverified:

- [ ] External penetration test / independent audit (none performed)
- [ ] Session-cap eviction (10 live sessions) live test
- [ ] Per-role boundary matrix re-run after Phase 8 changes
- [ ] Browser-level XSS/CSRF execution test
- [ ] Login/recovery rate limits under brute-force attempt
- [ ] Concurrency stress test (duplicate claims under parallel load)
- [ ] Load test beyond 3 accounts; large inventory/memory measurement
- [ ] Manual mobile device test (only artifact phone-width checks done)
- [ ] Production-overwrite restore (isolated restore test only; no
      automated restore action exists)
- [ ] Payment provider anything (none connected; readiness is text only)

Known defects to fix and regression-test (see SECURITY-REVIEW.md):

- [ ] Movement teleport cap (H1)
- [ ] Analytics counting grants/refunds as earnings (H4)
- [ ] Logout token cleared before server call (M1)
- [ ] Repeat-interact dead click when already on approach tile
- [ ] Duplicate-session `force` flag never resets
- [ ] Fresh idempotency key per call defeats double-tap protection
- [ ] Skills panel shows negative XP-to-next at level cap
- [ ] Chat/friend inputs clear before send resolves (message lost on fail)
- [ ] Sponsor impression missed if data arrives after mount
- [ ] Tree contribution two paths pay different rewards
- [ ] Daily streak gold uncapped; contest claim writes 0-gold ledger row
- [ ] Custom cosmetics lose outfit/pet/bundle contents (unequippable)

## 2. Test matrix (every system)

For each row: success path, failure path, abuse path, data-preservation
check. Run in sandbox first; production smoke test only with owner approval
and a verified backup.

| System | Key tests |
|---|---|
| Registration | invite valid/expired/revoked/max-uses, terms required, username taken, reserved names, rate limits, first-account Super Admin (sandbox only) |
| Login/recovery | wrong password, unknown user timing, recovery rotation, old code rejected, sessions killed on recovery/password change, session cap eviction, disabled account |
| Character creation | name rules, appearance allowlist, class selection (Phase 3), legacy hero adoption, existing-hero class migration keeps all progress |
| Movement | bounds, collision, zone gates, speed budget (no teleport), pathfinding around buildings, presence refresh, duplicate session |
| Combat | ability cooldowns server-enforced, elemental resistances, crit/dodge, monster patterns, boss phases, faint/respawn, battle overwrite blocked, flee rules |
| Skills/XP | curve boundaries, level cap display, total-level gates, rested bonus cap |
| Gathering | node distance, skill gate, respawn timer, energy, tool bonus, repeat gather |
| Crafting | ingredients, bench level, workshop location, mastery/quality, bench upgrade purchase |
| Quests | accept cap, prereq chains, baseline progress, claim once, daily/weekly reset, custom quest validation, reset-character semantics |
| Inventory/equipment | equip requirements, rarity mechanics, salvage, bank deposit/withdraw, negative-balance refusal |
| Marketplace | list/cancel/buy ownership, fee burn exact, self-buy blocked, reversal exact, concurrent buy single winner |
| Trading (new) | two-phase confirm, item/gold escrow, cancel/timeout, duplication attempts |
| Multiplayer | presence TTL, delta sync correctness, chat channels visibility, mute/block, profanity filter, friends, party invite/kick/rally, guild ranks/succession, join-friend rules |
| Bosses | shared HP, hit cooldown, eligibility, kill payout exactly once, defeat cooldown, party synergy |
| Dungeons | solo clear, party clear, objectives, weekly modifier, cooldown, cosmetic drop |
| Arena | matchmaking band widening, duel resolution, forfeit, stale queue, rating math, no entry fee |
| Events | daily claim once, twelve days date logic, gift hunt proximity, expedition checkpoints, community goal completion, tier claims, event on/off |
| Cosmetics | buy/equip/unequip, earnable-only rejection, bundle contents, custom cosmetic equip, equipped rendering visible |
| Economy | ledger kinds, analytics definitions exclude grants/refunds, dynamic pricing bounds, arbitrage floor, inflation math, abuse signals |
| Admin | role boundaries per section/report, denial logging, confirmations, grant reason/caps, suspend/reinstate, custom content validation, exports permission-gated, CSV injection |
| Beta/support | invite lifecycle, beta mode transitions, opening confirmation, ticket ownership/IDOR, staff reply |
| Backup/restore | create, checksum verify, isolated restore, export download, retention, restore rehearsal procedure |
| Payments (when owner configures) | sandbox purchase, webhook signature, duplicate webhook idempotency, refund, chargeback revocation, price tampering rejected, $0 display before activation |
| Membership/season pass | entitlement grant/expiry, cancel flow, season end auto-delivery, free track unaffected |
| Sponsorship | CRUD, impression uniqueness, verified payment recording, labelled placement |
| Performance | poll payload sizes before/after, sync latency, canvas fps phone profile, bundle size, admin overview cost |
| Accessibility | keyboard navigation, focus trap/Escape, reduced motion, contrast, pinch zoom allowed |
| Mobile | phone/tablet/desktop layouts, touch movement, panel sheets, safe areas |

## 3. Per-phase acceptance criteria

- **Phase 1 Visual:** screenshots per region approved by owner; equipped
  cosmetics visible; attack/hit/damage feedback present; delta-time
  movement; reduced-motion respected; no gameplay behavior change
  (regression: movement, gather, battle, sync still pass).
- **Phase 2 Interface:** every panel functional on phone and desktop;
  dialog semantics; settings persist; known client bugs fixed with
  regression tests; admin lazy-loaded (bundle split measured).
- **Phase 3 Gameplay:** six classes playable; existing hero migration
  verified with a copied production-like character (progress intact);
  ability cooldowns enforced server-side under modified-client attempts;
  dungeon solo + party clear live-verified; boss kill payout live-verified.
- **Phase 4 World:** each new location has quests, NPCs, resources,
  enemies, and a purpose; all zones visited in QA; pathfinding verified.
- **Phase 5 Multiplayer:** poll payload reduction measured and reported;
  movement teleport blocked in test; trading duplication attempts fail;
  chat filter and pagination work; two-human session passed.
- **Phase 6 Monetization:** architecture complete with payments OFF;
  sandbox provider test only after owner configuration; duplicate webhook
  grants once; refund revokes; revenue displays $0 until verified payment.
- **Phase 7 Economy:** ledger kinds live; analytics exclude grants/refunds/
  transfers (test with seeded grant + reversal); circulation reconciles to
  balances; integrity checks pass.
- **Phase 8 Command center:** per-section actions (no full overview per
  call); staff least-privilege verified per role; financial formulas
  reconcile against seeded verified records; $0 state correct.
- **Phase 9 Retention:** daily/weekly/seasonal loops verified across date
  boundaries (UTC rules explicit); no manipulative timers in UI copy.
- **Phase 10 Security:** H1–H4 closed; transactions/version checks in
  multi-write flows; last-admin guards; schema drift check passes; backup
  export rehearsed with owner-held copy.
- **Phase 11 Testing/deployment:** full matrix green; TypeScript checks and
  production build pass; critical/high defects zero; completion report with
  changed files, tests, known issues; merge to `main` only on owner
  approval.

## 4. Standing QA rules

- Backup (create + checksum + isolated restore) before every migration.
- Sandbox first; production changes only with owner-approved scope.
- Success paths live-verified; code inspection is supporting evidence,
  never the claim.
- Numbers in reports come from real rows; sandbox test data labelled as
  such and never quoted as revenue or players.
- Each phase ends with a completion report: changed files, tests passed,
  known issues, remaining tasks. Unverified items carry forward explicitly
  in this tracker until closed.
