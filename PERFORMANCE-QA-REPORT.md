# Christmas Kingdom 2.0 — Performance and QA Report

**Version:** Beta 0.12.0 · Kingdom 2.0 (2026-12-12)

## Performance (Phase 8)

- **Rendering:** existing quality tiers (low/balanced/high) retained; canvas now skips rendering entirely while the document is hidden; particle/floater arrays remain capped; per-world weather bias reduces snow work in caverns/highlands.
- **Network:** no new polling loops. Presence sync and action-driven state refresh are unchanged; Kingdom 2.0 adds one action (`expansionAction`) through the existing guarded, rate-limited, idempotent pipeline with client in-flight dedupe.
- **Payload:** anonymous `getState` measured at ~185 KB after 2.0 (catalog-driven: 14 worlds, 156 quests, classes/dungeons catalog). This is the main growth cost; it is static catalog data served per state load. Splitting the catalog into a cached endpoint is the recommended next optimization once migrations are unlocked.
- **Asset loading:** zero external assets — all art is procedural canvas/SVG, so there is nothing to download, cache-bust or licence-check.
- **Multiplayer sync:** presence, chat, parties, guilds and shared-HP encounters reuse existing sync; group dungeon hits are rate-limited server-side (2 s cooldown).
- **Low-end devices:** no physical device lab is available in this environment — honestly not tested on hardware. Mitigations shipped: quality tiers with DPR caps, hidden-tab pause, capped particles, phone-width audit with zero overflow.

## QA evidence (Phase 10)

Verified in this build:
- TypeScript clean: `tsc --noEmit` for both server and client configs.
- Catalog integrity script: **ALL CHECKS PASS — worlds=14 zones=54 nodes=80 monsters=42 quests=156 items=75**. Covers duplicate IDs, world/zone/node/monster/dungeon/co-op references, item/loot/recipe/reward existence, quest prerequisite existence, quest/achievement counters being bumpable, new-world spawn/decor not on blocked tiles, talent-point/effect math, companion levels, loot shares, weekly dungeon rotation, guild level, legacy-hero normalization (gold preserved, empty expansion), corrupt-state normalization, 6 classes × 3 abilities × 2 specializations.
- Production build passes through artifact tooling (client input-limit validation fixed to schema-driven fields).
- Audit: desktop + phone viewports, zero console errors, zero mobile overflow, landing shows 14 regions / 54 areas / 156 quests and all eight new worlds with live-renderer preview buttons.
- Production data preserved: 1 account, 1 character, no migration, invite-only registration and disabled payments unchanged.

Not verified (needs owner):
- Authenticated flows (class choice, talents, dungeons, trading, guild HQ, competition claims) — the sandbox cannot register under invite-only beta, so these await the owner's playtest. Nothing about them is claimed as tested.
- Physical low-end device performance.
- GitHub sync of this build (parent handles export/sync; `main` untouched until owner approval).

## Remaining blockers (owner gates, unchanged)

1. Verified Super Admin backup — unlocks schema migrations (ledger hardening, orders/refunds, first-class social tables).
2. Authenticated playtest of Kingdom 2.0 panels and new worlds.
3. Official social/Discord accounts + links in Admin → Growth; trailer capture from real gameplay.
4. Payment provider/pricing/legal approval before any real-money sales.

## Defects found and fixed during 2.0

- Client form inputs hand-wrote limits — replaced with schema-driven field spreads (build validation).
- Stale landing copy ("Six regions", "classes coming with Premium Phase 3") contradicted 2.0 — corrected to fourteen worlds and playable classes; Santa's Gift Hunt explicitly scoped to the original six regions (its 12 gifts are unchanged).
- Marketing/growth/commercial draft copy updated to fourteen worlds / 156 quests / playable classes (drafts remain owner-approval only; nothing was published).
