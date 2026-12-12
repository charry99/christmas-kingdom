# Guild Ecosystem — Report (Beta 0.16.0, 2026-12-12)

## Reused
Guild create/invite/accept/leave/promote/demote/kick, recruitment board +
join requests (Growth Engine), headquarters tiers/contributions and guild
missions (Kingdom 2.0 expansion state), guild arena/competition rankings,
weekly guild mission. None of it was duplicated.

## What shipped (Ecosystem → Guilds)
- **Guild directory & rankings**: rank by total member XP, guild level,
  leader, member count, quests, boss wins, HQ tier/level/contributed
  SNOW GOLD, recruiting pitch, announcement, rules, upcoming-event count,
  join-request button (existing `guild_join_request`) with pending state.
- **Guild achievements**: seven honours computed from real member totals
  (quests 25/100, boss wins 5/25, gathered 500, members 5/15) with
  progress chips — earned state is derived, never stored or granted.
- **Management tools**: leader/officer-only guild announcement + rules
  editor (`guild_meta_set`, audit-logged, server permission-checked).
- **Event scheduling**: leader/officer create events (title, description,
  start/end; 90-day horizon, max 10 upcoming), members RSVP/withdraw,
  creator or leader/officer cancels. Events show in the guild tab and
  count in the directory.
- **Headquarters**: directory surfaces HQ tier/level/contributions;
  contribution/missions/members stay in the Guild panel (linked).

## Permissions (server-enforced)
Meta edits and event creation require leader/officer; RSVP requires
membership; cancel requires creator or leader/officer; non-members can
only view the directory and request to join recruiting guilds.
