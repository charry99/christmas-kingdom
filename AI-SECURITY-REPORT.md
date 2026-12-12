# Christmas Kingdom — AI Game Master Security Report (Beta 0.13.0)

## Threat model in one line

An assistant that reads game data must never become a way to read other
players' data, mint rewards, move balances, or bypass staff authority.

## Controls

- **No private credentials, ever.** The engine receives no passwords,
  recovery codes, session tokens, invite codes or emails. Player text is
  passed through `redactSecrets` before logging or ticket summaries:
  password/code/token phrases, long token-like strings, invite-code shapes
  and email addresses are stripped. UI copy tells players never to share
  credentials and that staff will never ask.
- **No unrestricted database access.** `gamemaster.ts` has no DB imports at
  all — it is pure functions over catalogs + the asking hero's state +
  aggregates the action layer computes. The action layer queries only the
  tables the dashboard needs and returns aggregates to staff; players
  receive only answers about their own hero and public catalogs.
- **Read-only by default.** Ask/NPC/support-ask write nothing except the
  bounded GM log/counters in settings JSON. The only consequential writes
  are explicit human actions: a player sending a support ticket, and staff
  approving/rejecting an event proposal (which reuses the capped,
  once-only custom-event claim path — the assistant never pays anyone).
- **Server-side permission checks.** Dashboard requires `gamemaster_view`
  (all staff roles); generate/approve/reject require `gamemaster_events`
  (Game Administrator / Event Manager / Super Admin). Denials are
  audit-logged (`admin_denied`) and return no dashboard data. Player
  sub-actions require a valid session and an existing hero, like gameplay.
- **Human approval for sensitive actions.** Event launch needs staff
  approval with two-tap confirm; account/payment/security support always
  escalates to a human administrator — the assistant refuses to attempt a
  fix and says why. Two-person approval for sensitive admin actions
  (Live Ops) is unchanged.
- **Rate limits and abuse protection.** 30 Game Master requests/minute/
  account on top of the global action guard (auth, maintenance mode,
  idempotency keys, serialized mutations). Questions are capped at 500
  chars by schema. Cache is bounded (200 entries, TTL) and keyed per
  account + context fingerprint, so one player's cached answer can never
  be served to another.
- **Logging.** Every answer, NPC talk, escalation, proposal generation and
  decision is written to the GM recommendation log (redacted, ≤200 entries)
  and consequential actions also hit the immutable audit log
  (`gamemaster_proposal_generate/approve/reject`,
  `gamemaster_support_escalate`).
- **No unauthorized rewards.** Proposal rewards are capped at 500 SNOW GOLD
  (system cap 1,000), targets capped at 100, templates fixed, claims
  once-only with ledger entries. Quest guidance cannot complete or claim
  quests; NPC dialogue cannot change requirements or rewards.
- **No fabricated data.** Dashboard metrics derive from verified rows;
  empty systems report empty. Recommendations are deterministic rules over
  those metrics with evidence in the text.
- **No paid/external AI.** No network calls, no API keys, no third-party
  data sharing. Player questions never leave the game server.

## Residual risks / honest limits

- Keyword intent classification can misroute unusual phrasing; the fallback
  is a helpful general answer with suggestions, never a guessed fact.
- Escalation detection is pattern-based; a player can always use
  "Send to staff with summary" manually, and normal support tickets remain
  available in Settings.
- GM state is settings JSON (no migration while the verified admin backup
  is pending), bounded and pruned; corrupt state degrades to empty without
  affecting gameplay.
- Authenticated staff/player flows need owner playtest (sandbox cannot
  register accounts); permission logic reuses the proven `can()` matrix.
