# Player Web Portal — Report (Beta 0.16.0, 2026-12-12)

## What shipped
- **Landing-page Player Portal** (`#portal`, nav link added): public hero
  showcases, privacy-filtered leaderboard, guild directory, public event
  calendar (community + approved creator campaigns + displayable sponsored
  entries), approved creators with videos/campaigns, displayable sponsors,
  marketplace browse with transparent fee disclosure. Honest empty states
  throughout (verified in audit capture: no public profiles/guilds/
  creators/sponsors/listings yet — nothing invented).
- **In-game Ecosystem → Portal tab**: profile search, character showcase
  detail (class, title, guild, bio, social links, member/creator badges,
  showcase badge/cosmetic, frame), achievement collections (event badges,
  claimed achievements, cosmetics owned), player statistics (quests, boss
  wins, dungeon clears, arena, zones, companion, mastery, per-skill
  levels), leaderboard, event calendar.
- **Privacy controls** (Ecosystem → Privacy & Data): visibility
  public/members/private (default **members**, exactly the pre-Ecosystem
  Community behaviour — logged-out visitors see nothing until the owner
  opts into public; private = owner only), toggles for stats /
  achievements / guild / links, showcase badge + cosmetic (server checks
  ownership), profile frames (Evergreen/Frost free; Aurora/Crimson/Gold
  are a Kingdom Plus cosmetic perk, server-checked).
- **Account security settings**: unified account summary with links to
  existing Settings (change password, regenerate recovery code, sign out
  everywhere, delete account) plus **data export** (JSON download:
  account, hero, profile, privacy, referrals, creator records, sponsor
  applications, listings, ledger, claims, purchases, marketplace trades,
  support tickets — never password/recovery/session hashes or tokens).
  Account deletion now also removes ecosystem records (privacy, videos,
  campaigns, sponsor applications/links, active escrow listings, own
  reports, guild-event RSVPs); completed trade history stays for the
  counterparty.

## Boundaries
- Server-side filtering: `canViewProfile()` gates profiles and leaders;
  stats/achievements/guild/links are omitted server-side when toggled off,
  not merely hidden in the UI.
- Bio/social links still edited in the Community Hub (reused, not forked).
- No public registration, payments or revenue claims anywhere on the
  portal; invite-only + payments-disabled copy is explicit.
