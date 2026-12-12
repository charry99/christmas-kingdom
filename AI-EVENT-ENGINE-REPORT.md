# Christmas Kingdom — AI Event Engine Report (Beta 0.13.0)

## Principle

The engine **proposes**; a human administrator **decides**; the existing
custom-event system **pays**. The assistant can never create a live event,
grant a reward, or modify a player balance.

## Approved templates only

10 templates (`EVENT_TEMPLATES` in `server/src/gamemaster.ts`), each bound to
a real server counter already used by quests/events: Timber Drive
(`gather_wood`), Crystal Rush (`gather_crystal`), Toy Marathon
(`craft_toy`), Present Patrol (`find_present`), Monster Sweep
(`kill_monster`), Feast Week (`cook_food`), Tree Trimming
(`contribute_decoration`), Sleigh Sprint (`delivery_done`), Anglers'
Festival (`gather_fish`), Dungeon Delvers (`dungeon_clear`). The engine
cannot invent objectives, items or reward types. Templates whose counter is
already used by a live custom event are skipped while alternatives exist.

## Difficulty adaptation from real participation

Input is verified data only: event reward claims in the last 14 days from
`reward_claims` (rows + distinct accounts) and registered account count.

| Participation | Target | Reward | Rationale shown to staff |
|---|---|---|---|
| 0 claims in 14 days | ×0.70 | ×1.20 | Restart participation with an easier, sweeter event |
| <25% of accounts | ×0.85 | ×1.10 | Ease difficulty slightly |
| 25–60% | ×1.00 | ×1.00 | Healthy — template difficulty kept |
| >60% | ×1.30 | ×1.00 | Stretch target, reward held (no inflation) |

Hard caps regardless of adaptation: **reward ≤500 SNOW GOLD** (below the
1,000 custom-event system cap), **target ≤100**, duration from the template
(7–10 days). Every proposal stores its rationale and participation basis
("N claim(s) by M distinct account(s) in 14 days; K registered account(s)")
so staff approve with evidence, not vibes.

## Approval workflow

1. Staff with `gamemaster_events` (Game Administrator, Event Manager, Super
   Admin) generate a proposal from the GM Dashboard.
2. Proposal is inert settings-JSON data (`proposed`), logged and audited.
3. Approve (two-tap confirm in UI) creates a normal custom event starting
   immediately for the template duration, with live-ops event-kind meta.
   Players claim once from the Events panel after reaching the target;
   payout goes through the existing once-only claim + ledger path.
4. Reject records the decision; no event is created, no balances change.
5. Decided proposals cannot be re-decided; proposals are capped at 30 stored.

## Economy safety

- No direct balance modification anywhere in the engine or action.
- Reward inflation is bounded twice (500 proposal cap, 1,000 system cap) and
  participation-driven increases only happen when participation is low.
- Event participation and gold paid are visible on the GM Dashboard from
  claim rows, closing the loop for the next proposal.

## Verification

Logic checks: template membership, caps, target adaptation direction,
rationale citing real counts, active-counter avoidance (50/50 suite).
Staff approval flow requires an authenticated staff session — owner
playtest item (sandbox cannot register); code path reuses the proven
custom-event creation shape from the admin command center.
