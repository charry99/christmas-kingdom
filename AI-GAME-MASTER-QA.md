# Christmas Kingdom — AI Game Master QA (Beta 0.13.0)

## Logic test suite — 50/50 passed

Pure-engine checks run with Bun against `server/src/gamemaster.ts` +
real catalogs (`game.ts`) with constructed hero states:

- **Quest guidance:** ready-to-claim quest ranked first; named-quest lookup;
  intent routing; deterministic repeat answers.
- **Build:** class recommendation for a new hero; current-class advice after
  choosing Frost Knight.
- **Crafting:** Wrapped Gift / Frost Blade recipes with owned/missing
  ingredients and real sources.
- **Dungeon:** locked honesty at low level; eligibility + survivability
  verdict at high level.
- **Boss:** exact Ice Dragon numbers (420 HP) from catalog; boss-list
  fallback when unnamed.
- **Items:** starwood sources in Snowflake Forest; unknown item returns
  low-confidence honest fallback, never a guess.
- **New player / economy / world:** intent routing; named-world answer
  (Celestial Ice Palace) beats item-finder "where" ambiguity.
- **NPC dialogue:** all 5 topics; Santa quest hints citing server
  verification; tip dialogue for every catalog NPC.
- **Event recommendations:** approved-template membership; gold/target caps;
  target adapts up with high participation; rationale cites real counts;
  active counters avoided.
- **Support escalation:** password → account_recovery; hacked → security
  (checked before password); refund and ban-appeal escalate; gameplay does
  not. Ticket summary redacts the typed password, priority urgent.
- **Privacy:** email + invite-code redaction; secret detection.
- **Dashboard:** totals from fixture rows, 7-day trend, boss failure %
  (2 expired / 1 defeated = 67%), large-credit anomaly, recommendations,
  popular areas, support trends, custom-event participation.
- **State safety:** corrupt GM settings parse to empty; proposals with
  unapproved templates are dropped on parse; cache fingerprint changes when
  hero context changes.

## Typecheck and build

- `tsc --noEmit` clean for server and client (strict,
  noUncheckedIndexedAccess, verbatimModuleSyntax).
- Production build via the web-artifact pipeline (see build/audit result):
  client bundle + server actions bundle, desktop + phone audit viewports,
  console-error and overflow checks.

## Mobile interface

- Panel follows the existing sheet layout (full-width bottom sheet on
  phones, side panel on larger screens), tab chips wrap, suggestion chips
  wrap, dashboard grids collapse to 2–3 columns, activity bars are
  percentage widths — no horizontal scrolling introduced.
- Every control has an accessible name; inputs have bound labels; the
  assistant toggle exposes `aria-pressed`; tabs expose `aria-selected`.

## What could not be verified in the sandbox

- Authenticated flows (asking as a real hero, NPC tap in-world, support
  escalation filing, staff dashboard + proposal approval) need the owner's
  playtest: the sandbox cannot register accounts (invite-only beta) and
  holds no staff session. Code paths reuse proven patterns: `guard()`
  session/rate-limit/idempotency, `can()` permission matrix, support-ticket
  insert + live-ops meta, custom-event insert shape from the admin center.
- Production data preserved: no migration, no seed rows; GM state starts
  empty and only grows through real use. Registration stays invite-only,
  payments stay disabled, real-money revenue $0.

## Owner playtest checklist

1. Kingdom Menu → Game Master (H): ask each suggestion chip; confirm answers
   match your hero (quest progress, class, gold).
2. Smart NPCs: greet Santa, ask Questmaster Noelle for a quest hint, ask
   Bram for a tip; tap a Kingdom 2.0 NPC in-world and confirm dialogue opens.
3. Support: type a gameplay question (answered), then "I forgot my
   password" (escalation offered, no credential requested); send to staff
   and confirm the ticket + summary in Settings → Support and Admin.
4. Staff: GM Dashboard loads with real counts; generate a proposal, check
   rationale/basis, reject it; generate another, approve it, confirm the
   event appears in Events and claims once with a ledger entry.
5. Toggle the assistant off/on; confirm gameplay is unaffected either way.
