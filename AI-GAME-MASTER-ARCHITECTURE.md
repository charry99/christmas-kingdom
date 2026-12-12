# Christmas Kingdom — AI Game Master Architecture (Beta 0.13.0)

## Objective and honest definition of "AI" here

The Game Master is a **deterministic, rule-based reasoning engine** that runs
inside the game server (`server/src/gamemaster.ts`, pure logic, no I/O).
It uses free/open-source technology only — in fact it uses no external
service at all:

- **No paid AI APIs.** No network calls, no model downloads, no API keys.
- **No external model service.** Player questions and hero data never leave
  the game server.
- **Deterministic by design.** The same question with the same hero state
  always produces the same answer. This is the "deterministic fallback"
  required by the brief, promoted to the primary path: answers are computed
  from the live game catalogs, so they cannot hallucinate items, quests,
  rewards or statistics.
- Trade-off, stated plainly: it does not do free-form language generation.
  It classifies intent (keyword scoring), resolves named entities against
  the real catalogs (quests, recipes, items, dungeons, bosses, worlds,
  NPCs), and composes answers from verified facts plus the asking hero's
  own progress. Unknown entities get an honest "not in the kingdom
  catalog" instead of a guess.

## Audit first (what already existed and was reused)

- Catalogs: 14 worlds, 54 zones, 156 quests, 80 nodes, 42 monsters, NPCs,
  recipes, shop, co-op bosses (`game.ts`); 6 classes/specs/talents,
  7 dungeons × 3 difficulties (`expansion.ts`).
- Merged catalogs: admin quest overrides + custom quests, NPC config
  overrides (`mergedQuests`, `mergedNpcs` in `actions.ts`) — the assistant
  reads these, so admin edits are reflected immediately.
- Custom events with capped rewards (≤1,000 SNOW GOLD), once-only claims
  and ledger payouts; support tickets with live-ops priority/assignment/
  SLA meta; staff roles + least-privilege `PERMISSIONS`; rate limiting,
  idempotency, audit log, security events; settings-JSON state pattern
  (no schema migration while the verified admin backup is pending).

## Components

| Piece | Where | Responsibility |
|---|---|---|
| Engine | `server/src/gamemaster.ts` | Intent classification, entity resolution, quest/build/crafting/dungeon/boss/item/new-player/economy/social/event/world answers, NPC dialogue, event-proposal generation, support summaries + escalation rules, dashboard analytics, privacy redaction. Pure and read-only. |
| Action layer | `gameMaster` in `server/src/actions.ts` | Auth (session), rate limits, permission checks, cache, persistence (settings JSON `gamemaster_state_v1`), ticket creation, event approval → existing custom-event system, audit logging. |
| Client | `GameMasterPanel` in `client/src/App.tsx` | Kingdom Menu → Game Master (key H): Assistant / Smart NPCs / Support tabs for every player; GM Dashboard tab for staff. Optional on/off toggle (device-local). |

## Phase mapping

1. **AI Game Assistant** — `ask`: quest guidance (active progress, ready-to-claim
   first, locked prerequisites and region gates explained), build
   recommendations (class fit from real skill levels, spec/talent state,
   next ability, affordable gear upgrade from the real shop), crafting
   instructions (ingredients owned/missing with real sources, bench and
   skill requirements), dungeon preparation (eligibility, stages, mechanic,
   rewards, survivability estimate from attack power/HP/food), boss strategy
   (exact HP/attack/loot, hits-to-kill, damage-taken estimate, phase tips),
   item finder (gather/drop/craft/shop sources), new-player path, economy,
   social, events and world guidance. Every answer cites its sources and can
   deep-link to the relevant panel.
2. **Smart NPC System** — `npc`: every catalog NPC (including admin-renamed
   ones) with greeting / quest hint / tip / role / farewell topics. Dialogue
   adapts to total level, class, quests done, HP, daily-gift state, current
   world and locally available quests. Tapping an NPC in the world remembers
   them for the panel; NPCs without a dedicated panel open smart dialogue.
   Dialogue never changes quest requirements or rewards.
3. **Dynamic Events** — proposals only from 10 approved templates
   (`EVENT_TEMPLATES`); difficulty/reward adapt to real 14-day participation
   (distinct claimants from `reward_claims`); gold capped at 500 (below the
   1,000 custom-event hard cap), target capped at 100; a human administrator
   with `gamemaster_events` permission approves/rejects; approval creates a
   normal custom event (once-only claim, ledger payout). The assistant
   never modifies balances. See AI-EVENT-ENGINE-REPORT.md.
4. **Player Support AI** — `support_ask` answers mechanics and prepares a
   redacted ticket summary with category/priority; account, payment and
   security topics always escalate. `support_escalate` files a real support
   ticket with the summary and live-ops priority meta for staff triage.
5. **AI Game Master Dashboard** — staff-only `dashboard`: activity trend
   (7 days, distinct active accounts from ledger records), quest completion
   problems (active vs done, stuck ratio), popular areas (live presence +
   hero locations + discovery), boss failure rates (expired vs defeated
   encounters), economy anomalies (large credits, 24h inflow, unused sinks),
   support trends by category, event participation from claim rows, and
   rule-based recommendations over those real metrics. No fabricated
   statistics: empty systems say so.
6. **Security** — see AI-SECURITY-REPORT.md.
7. **Performance** — answers are computed in-process from in-memory catalogs;
   common answers are cached (process-local, 200 entries, 5-minute TTL,
   keyed by a hero-context fingerprint so stale advice is never served);
   gameplay actions are never blocked by the assistant (separate action,
   serialized like all others, 30 questions/minute/account); the assistant
   is optional (device toggle) and needs no external service.
8. **Testing** — see AI-GAME-MASTER-QA.md (50/50 logic checks, typecheck,
   production build, audit).

## Data and state

- No schema migration. State lives in settings JSON `gamemaster_state_v1`:
  event proposals (≤30), recommendation log (≤200, redacted summaries),
  usage counters. Corrupt state parses to empty; gameplay is unaffected.
- The engine receives only the asking hero's own state plus public/merged
  catalogs. Dashboard aggregation reads verified rows (accounts, characters,
  presence, ledger, claims, tickets, boss encounters, custom events) and
  exposes counts/aggregates to staff only — no credentials, no chat text,
  no other player's private data to players.

## Preservation guarantees

Existing gameplay, accounts, characters, progress, quest requirements,
reward rules and the SNOW GOLD ledger are untouched. The only new writes
are: GM settings state, support tickets a player explicitly sends, custom
events a staff member explicitly approves, and audit/log rows.
