// Christmas Kingdom — Global Launch & Marketing System (pure logic + content).
//
// NO schema migration (verified admin backup still pending owner action).
// Launch state lives in the existing settings table under "launch_state_v1"
// (content approval status, launch-event activation windows, official social
// links, anonymous landing-visitor counters, final-check checklist marks) —
// already included in admin backup exports because settings export wholesale.
// Launch-event SNOW GOLD payouts use the existing once-only reward_claims
// gate + ledger. Nothing here publishes externally: every content item is a
// draft that requires owner approval in Admin → Growth, and the game never
// posts to X/YouTube/Instagram/TikTok/Discord by itself.
//
// Honesty rules: copy describes the game as it is today (invite-only beta,
// six regions, nine skills, classes planned not playable, payments disabled,
// SNOW GOLD is in-game coin only). No fake testimonials, player counts,
// earnings promises, or fabricated gameplay claims. Capture notes always ask
// for real gameplay recordings/screenshots from the live build.

export const BRAND = {
  name: "Christmas Kingdom",
  subtitle: "ETERNAL WINTER",
  tagline: "A living Christmas fantasy MMORPG in your browser.",
  promise: "Gather, craft, quest, battle and celebrate with real heroes — free to play, cosmetic-only store, no pay-to-win, no gambling.",
  palette: {
    night: "#071a24", emerald: "#0e2a26", gold: "#f2b63c", goldBright: "#ffe9a8",
    crimson: "#d63a2f", ice: "#7dd3fc", snow: "#f4fbf7",
  },
  voice: [
    "Warm and festive, never hype-driven: state what is playable today and label what is planned.",
    "Always name the beta status honestly (invite-only until the owner opens registration).",
    "SNOW GOLD is in-game coin only — never cash, crypto, or an investment.",
    "No guaranteed earnings, no fake scarcity, no invented player counts or testimonials.",
  ],
} as const;

// ------------------------------------------------------------ Discord plan
export interface DiscordChannel { name: string; purpose: string; whoPosts: string; rules: string }
export const DISCORD_CHANNELS: DiscordChannel[] = [
  { name: "📣 announcements", purpose: "Official launch news, invite waves, maintenance and event starts.", whoPosts: "Staff only (read-only for members)", rules: "Every post mirrors an in-game announcement; no unapproved dates or rewards." },
  { name: "🛠 game-updates", purpose: "Patch notes and version history, linked to in-game release notes.", whoPosts: "Staff only", rules: "Notes state what changed and what is still planned; known issues listed plainly." },
  { name: "💬 general", purpose: "Everyday kingdom conversation.", whoPosts: "All verified members", rules: "Be kind; no spam, scams, trading for real money, or account selling." },
  { name: "🌱 new-players", purpose: "First steps, tutorial help, invite questions.", whoPosts: "All verified members; helpers pinned FAQ", rules: "Never share passwords or recovery codes; staff never DM asking for them." },
  { name: "🏰 guild-recruitment", purpose: "Guild pitches and looking-for-guild posts (mirrors the in-game board).", whoPosts: "Guild leaders/officers and seekers", rules: "One active post per guild; update instead of reposting; no paid membership." },
  { name: "🐛 bug-reports", purpose: "Reproducible bug reports with region, hero name and steps.", whoPosts: "All verified members", rules: "Use the template; account/economy issues go to in-game support tickets, not public posts." },
  { name: "💡 suggestions", purpose: "Player suggestions with discussion threads.", whoPosts: "All verified members", rules: "One idea per thread; staff tag reviewed/planned/declined honestly." },
  { name: "🎄 events", purpose: "Seasonal events, boss calls, guild competitions, creator showcase.", whoPosts: "Staff posts; members discuss in threads", rules: "Rules and rewards exactly as published in-game; no entry fees, ever." },
  { name: "🎫 support", purpose: "How to get help: in-game tickets first, Discord for guidance.", whoPosts: "Staff guidance; members ask how-to questions", rules: "No account recovery in Discord; recovery codes are never requested or shared." },
];
export const DISCORD_MODERATION = [
  "Verification gate: new members read #rules and react/verify before posting; slowmode on during launch spikes.",
  "Anti-spam: link filter for new accounts, duplicate-message and mention limits, raid protection, invite-link blocking except official channels.",
  "Scam protection: pinned warning that staff never DM first, never ask for passwords/recovery codes, and SNOW GOLD cannot be bought or sold for money.",
  "Escalation: warn → timeout → kick → ban, with a private mod-log; appeals through in-game support tickets.",
  "Creator/sponsor disclosure: sponsored or rewarded content must be labelled; undisclosed promotion is removed.",
  "Privacy: no doxxing, no sharing other players' contacts, screenshots must not expose private chat without consent.",
];

// ------------------------------------------------------------ launch events
export interface LaunchEventDef {
  id: string; name: string; icon: string; desc: string;
  rules: string[]; rewardLabel: string; claimGold: number; where: string;
}
export const LAUNCH_EVENTS: LaunchEventDef[] = [
  {
    id: "global_launch_celebration", name: "Global Launch Celebration", icon: "tree",
    desc: "The kingdom-wide celebration when the owner opens the gates: every hero who logs in during the window claims a one-time celebration gift.",
    rules: ["Active only while staff switch it on in Admin → Growth (exact start/end shown in-game).",
      "One claim per account, ever, while the event is live — duplicate accounts earn nothing extra.",
      "Free for every hero; no purchase, wallet or entry fee."],
    rewardLabel: "+200 SNOW GOLD, once per account", claimGold: 200, where: "Events panel → Launch events",
  },
  {
    id: "welcome_rewards", name: "Welcome Rewards", icon: "gift",
    desc: "A starter gift for heroes joining during the launch window, on top of the guided tutorial rewards.",
    rules: ["Claimable once per account while staff keep the event live.",
      "Stacks with the referred-player welcome gift (50 SNOW GOLD) and tutorial step rewards.",
      "SNOW GOLD is in-game coin only and cannot be withdrawn or traded for money."],
    rewardLabel: "+100 SNOW GOLD, once per account", claimGold: 100, where: "Events panel → Launch events",
  },
  {
    id: "community_boss_challenge", name: "Community Boss Challenge", icon: "dragon",
    desc: "The whole kingdom rallies against the cooperative bosses — Ice Dragon, Frost Queen's Champion, Aurora Wyrm and Deep Wraith.",
    rules: ["Shared boss HP; every hero's server-validated hits count toward the kill.",
      "Rewards follow the existing co-op boss rules (damage-based, once per encounter, daily caps apply).",
      "No paid entry and no paid damage boosts — cosmetics never add combat power."],
    rewardLabel: "Existing co-op boss rewards (damage-based, capped)", claimGold: 0, where: "Boss Encounters panel + Arena / Ice Kingdom / Frozen Mines",
  },
  {
    id: "guild_competition", name: "Guild Competition", icon: "castle",
    desc: "Weekly guild missions become the launch competition: guilds race the shared goal together, every contributing member claims.",
    rules: ["One shared mission per ISO week (quests, gathering, presents or crafting).",
      "Claiming needs the guild goal met plus your own minimum contribution.",
      "Reward is fixed and equal for every contributing member — no winner-takes-all prize pool."],
    rewardLabel: "+150 SNOW GOLD per contributing member, weekly", claimGold: 0, where: "Invite & Rewards → Rewards (guild mission)",
  },
  {
    id: "seasonal_collection", name: "Seasonal Collection Event", icon: "sparkle",
    desc: "Collect through the season: 12 Days of Christmas missions, Santa's Gift Hunt, the community tree and gift factory.",
    rules: ["Each mission/gift pays once, verified by server counters — progress cannot be faked client-side.",
      "Community goals share the completion reward by contribution.",
      "Seasonal cosmetics are earned with SNOW GOLD or event progress; nothing is sold for real money."],
    rewardLabel: "Per-mission SNOW GOLD + community-goal share", claimGold: 0, where: "Seasonal Events panel",
  },
  {
    id: "creator_showcase", name: "Creator Showcase", icon: "star",
    desc: "Approved creators are featured in the Community Hub directory and launch announcements, with verified referral tracking.",
    rules: ["Creators apply in-game and are approved by staff; sponsorship disclosure is mandatory.",
      "Creator bonus: 100 SNOW GOLD per referred hero verified at total level 20, paid only after staff approval.",
      "No guaranteed earnings are promised to any creator; results depend on genuine players."],
    rewardLabel: "100 SNOW GOLD per verified Lv20 referral (staff-approved)", claimGold: 0, where: "Invite & Rewards → Creator",
  },
];
export function launchEventById(id: string): LaunchEventDef | null {
  return LAUNCH_EVENTS.find((e) => e.id === id) ?? null;
}

// ------------------------------------------------------------ final checklist
export interface ChecklistItem { id: string; label: string; how: string; ownerOnly: boolean }
export const LAUNCH_CHECKLIST: ChecklistItem[] = [
  { id: "registration", label: "Registration tested end-to-end", how: "Register with a beta invite (and, when opening, without one); confirm terms acceptance and referral attribution.", ownerOnly: false },
  { id: "login_recovery", label: "Login + recovery tested", how: "Log in, log out, recover with the one-time recovery code, confirm old sessions are revoked.", ownerOnly: false },
  { id: "gameplay", label: "Core gameplay playtested", how: "Tutorial, gather/craft/quest/combat loop, daily gift, marketplace buy/sell on a real hero.", ownerOnly: true },
  { id: "multiplayer", label: "Multiplayer verified with 2+ heroes", how: "Presence, chat channels, party, guild, co-op boss hit and reward with a second account.", ownerOnly: true },
  { id: "mobile", label: "Mobile layout checked", how: "Phone-width landing, auth, HUD, panels and bottom navigation without horizontal scroll.", ownerOnly: false },
  { id: "security", label: "Security review current", how: "Audit Fix Batch 1 applied; rate limits, idempotency, least-privilege staff roles, audit log reviewed.", ownerOnly: false },
  { id: "payments", label: "Payments state confirmed", how: "Payments disabled and revenue $0, or provider/pricing/legal approved before any activation.", ownerOnly: true },
  { id: "backup", label: "Verified backup created + restore-tested", how: "Admin → Backup: create, verify checksum, run isolated restore test, store a copy outside the game.", ownerOnly: true },
  { id: "support_moderation", label: "Support + moderation ready", how: "Support tickets answered, reports queue clear, chat mutes/blocks tested, Discord mod rules posted.", ownerOnly: false },
  { id: "discord_live", label: "Official Discord created + link set", how: "Create server with the 9-channel structure, then paste the invite link in Admin → Growth → Launch.", ownerOnly: true },
  { id: "social_accounts", label: "Official social accounts created + links set", how: "X, YouTube, Instagram, TikTok handles secured; links pasted in Admin → Growth → Launch.", ownerOnly: true },
  { id: "trailer_captured", label: "Trailer captured from real gameplay", how: "Record the storyboard shots in the live build; no fabricated footage; owner approves the cut.", ownerOnly: true },
  { id: "content_approved", label: "Launch content approved", how: "Review the 60-item content library; approve only what will actually be posted, in order.", ownerOnly: true },
  { id: "registration_open_decision", label: "Registration mode decision made", how: "Stay invite-only or open public beta in Admin → Beta (opening requires confirmation).", ownerOnly: true },
];

// ------------------------------------------------------------ content library
// 60 owner-approval drafts: 30 launch posts, 10 short-video scripts,
// 10 gameplay highlights, 5 community announcements, 5 developer updates.
// `day` is the suggested slot in the 30-day calendar (see
// 30-DAY-CONTENT-CALENDAR.md). Asset notes demand real captures only.
export type ContentKind = "launch_post" | "short_video" | "highlight" | "announcement" | "dev_update";
export type ContentPlatform = "x" | "youtube" | "instagram" | "tiktok" | "discord";
export interface ContentItem {
  id: string; kind: ContentKind; platform: ContentPlatform; day: number;
  title: string; body: string; asset: string;
}
const POST = (
  n: number, platform: ContentPlatform, title: string, body: string, asset: string,
): ContentItem => ({ id: `post_${String(n).padStart(2, "0")}`, kind: "launch_post", platform, day: n, title, body, asset });

export const CONTENT_LIBRARY: ContentItem[] = [
  POST(1, "x", "The gates are warming up",
    "Christmas Kingdom: Eternal Winter is a living Christmas fantasy MMORPG in your browser — fourteen worlds, nine skills, six classes, guilds and co-op bosses. We're in invite-only beta while we harden the game. Request an invite and come see the snow. 🎄",
    "Real screenshot: Christmas Village festival square with the hero + pet visible."),
  POST(2, "instagram", "Welcome to Christmas Village",
    "Market stalls, the festival square, guild headquarters and falling snow — this is where every hero starts. Christmas Kingdom is free to play in your browser, currently invite-only beta. Link in bio to request an invite.",
    "Real capture: village market area, portrait crop, no filters that change colours."),
  POST(3, "x", "Nine skills, one hero",
    "Woodcutting, mining, fishing, cooking, crafting, farming, combat, smithing, exploration. Your hero grows through all nine — no class lock-in. Which skill would you master first?",
    "Real screenshot: Skills panel with genuine progress (owner hero)."),
  POST(4, "discord", "Beta heroes, sound off",
    "Heroes of the beta: tell us your hero name, your guild (or looking-for-guild), and the region you call home. New here? #new-players has the starter guide and invite FAQ.",
    "No asset needed; pin the starter guide message."),
  POST(5, "x", "No pay-to-win. Ever.",
    "Our store is cosmetics only — outfits, pets, mounts, emotes — bought with SNOW GOLD earned in-game. Nothing is on sale for real money during beta, and combat power is never for sale.",
    "Real screenshot: Cosmetic Collection panel."),
  POST(6, "instagram", "Snowflake Forest",
    "Pinewood edge to the hidden glen: starwood, berries and quiet snow. Gathering in Christmas Kingdom feeds crafting, cooking and the player marketplace.",
    "Real capture: Snowflake Forest gathering node with hero chopping."),
  POST(7, "x", "Guilds make the kingdom",
    "Found a guild, post on the recruitment board, and chase the weekly guild mission together — 150 SNOW GOLD for every contributing member when the goal lands.",
    "Real screenshot: Guild panel / recruitment board (real guilds only)."),
  POST(8, "youtube", "60 seconds in the kingdom (teaser post)",
    "Our launch trailer is being captured from real gameplay — no fabricated footage. Six regions, co-op bosses, guilds and seasonal events in one browser tab. Subscribe for the premiere; beta invites via the link in the description.",
    "Thumbnail from a real boss-encounter capture; do not use stock art."),
  POST(9, "x", "Meet the Ice Dragon",
    "1,500 shared HP. Every hero's hits count. The cooperative Ice Dragon waits in the Christmas Arena — bring your party, rewards are damage-based and capped fairly.",
    "Real screenshot: active co-op boss encounter with HP bar."),
  POST(10, "instagram", "Santa's Workshop",
    "Toy lines, gift wrapping and cooperative workshop projects. Craft toys, upgrade your bench, deliver presents across the kingdom.",
    "Real capture: Workshop interior with crafting panel open."),
  POST(11, "x", "Daily gifts, fair streaks",
    "A daily gift with a streak that forgives: one freeze per week bridges a missed day, and the bonus is capped. No manipulative timers, no paid streak-savers.",
    "Real screenshot: daily gift claim toast."),
  POST(12, "discord", "Weekly challenges are live",
    "This week's challenges are up in Invite & Rewards → Rewards. Progress counts from when you start the week, rewards pay once, and the guild mission is shared. Post your completions in #events.",
    "Screenshot of the real weekly challenge list for the current week."),
  POST(13, "x", "156 quests and counting",
    "Quest lines across fourteen worlds and nine skills, with a guided tutorial from your first login. Starter goals first, Frozen Mines at total level 12, Ice Kingdom at 20.",
    "Real screenshot: Quest Journal with tracked quests."),
  POST(14, "instagram", "Frozen Mines",
    "Five mining levels down to the Aurora Heart. Ore, crystals and the Deep Wraith co-op boss in the dark. Unlocks at total level 12 — bring a pickaxe and friends.",
    "Real capture: Frozen Mines zone with crystal nodes."),
  POST(15, "x", "A real player economy",
    "Player marketplace with transparent fees, merchant prices that move with real supply and demand, and a SNOW GOLD ledger you can inspect line by line.",
    "Real screenshot: Marketplace panel with genuine listings (or honest empty state)."),
  POST(16, "tiktok", "POV: your first day in the kingdom",
    "Create a hero, meet your pet, chop your first pine, deliver your first present. Christmas Kingdom runs in a browser tab — invite-only beta, link in bio to request access.",
    "Real screen recording following the short-video script #1."),
  POST(17, "x", "Referrals that reward real play",
    "Invite a friend: they register with a beta invite + your referral code, you earn SNOW GOLD as they genuinely hit milestones — hero created, tutorial done, total level 20 and 35, first guild. Monthly cap, duplicate accounts earn nothing.",
    "Real screenshot: Invite & Rewards milestones list."),
  POST(18, "instagram", "Ice Kingdom",
    "Frozen shore, ice caves, the Frozen Fortress and the royal dungeon. The Ice Kingdom opens at total level 20 — the aurora is worth the climb.",
    "Real capture: Ice Kingdom with aurora/sky visible in renderer."),
  POST(19, "x", "Snowball duels, zero gambling",
    "Arena snowball duels and time trials: free entry, fair matchmaking, daily reward caps. No entry fees, no betting, no loot boxes — just snowballs.",
    "Real screenshot: Christmas Arena snowball field."),
  POST(20, "discord", "Creator showcase applications",
    "Creators: apply in-game (Invite & Rewards → Creator). Approved creators get verified referral tracking and a Community Hub listing. Disclosure is mandatory; bonuses pay in SNOW GOLD only after staff approval. No earnings are guaranteed.",
    "No asset; link the creator guide summary in the post."),
  POST(21, "x", "12 Days of Christmas",
    "One verified mission a day for twelve days, plus Santa's Gift Hunt — twelve hidden gifts, two per region, hints in-game. Seasonal events pay SNOW GOLD for real progress.",
    "Real screenshot: Seasonal Events panel, 12 Days progress."),
  POST(22, "instagram", "Companions of the kingdom",
    "Penguin, fox, reindeer, owl or cat — your companion follows you through every region. Cosmetics change how you look, never how hard you hit.",
    "Real captures: hero with two different pets side by side (same location)."),
  POST(23, "x", "Classes are coming — honestly",
    "Six classes are playable today: Frost Knight, Aurora Ranger, Starlight Mage, Workshop Engineer, Winter Druid, Snowball Duelist — specializations, abilities and talent trees included. First choice is free.",
    "No class art that implies playability; use the skills panel instead."),
  POST(24, "youtube", "Dev diary: building a fair MMORPG",
    "How we keep Christmas Kingdom fair: server-validated rewards, once-only claims, monthly referral caps, cosmetic-only store, and analytics from verified records only. Full dev update in the description.",
    "Real capture: admin growth dashboard with real (small) numbers visible or blurred contacts."),
  POST(25, "x", "The community tree",
    "The whole kingdom decorates one tree. Every decoration counts, and when the goal lands, contributors share the reward by contribution. That's the game we want to run.",
    "Real screenshot: Christmas Tree Festival community goal progress."),
  POST(26, "instagram", "Christmas Arena nights",
    "Dragon pit, champions' stand, time-trial course. The arena is where the kingdom tests itself — free entry, always.",
    "Real capture: Arena at the dragon pit."),
  POST(27, "x", "Your data stays yours",
    "No advertising trackers, no third-party analytics, no selling player data. Invite-request contacts are stored only to send invites. Passwords are hashed; recovery codes are shown once.",
    "No asset needed; link the in-game privacy section summary."),
  POST(28, "discord", "Guild competition week",
    "Guilds: this week's mission is the launch competition. Hit the shared goal with real contributions and every contributing member claims 150 SNOW GOLD. Recruitment posts go in #guild-recruitment.",
    "Screenshot of the current guild mission from a real guild."),
  POST(29, "x", "Returning heroes welcome",
    "Away for 14+ days? Your welcome-back gift (150 SNOW GOLD + full energy) waits on login, once per genuine absence. The kingdom kept your hero exactly as you left them.",
    "Real screenshot: welcome-back claim in Invite & Rewards."),
  POST(30, "x", "Launch month, thank you",
    "Thirty days of kingdom: fourteen worlds, nine skills, six classes, guilds, bosses and a community that shows up. Beta stays invite-only until we're ready — request an invite, bring a friend with your referral code, and we'll see you in the snow. 🎄",
    "Real montage of captures used earlier in the month (all genuine gameplay)."),
];

const VIDEO = (n: number, platform: ContentPlatform, day: number, title: string, body: string): ContentItem => ({
  id: `video_${String(n).padStart(2, "0")}`, kind: "short_video", platform, day, title, body,
  asset: "Real screen recording from the live build (phone or desktop capture); captions burned in; no stock footage.",
});
CONTENT_LIBRARY.push(
  VIDEO(1, "tiktok", 2, "First day in the kingdom (30s)",
    "HOOK (0-3s): 'This whole MMORPG runs in a browser tab.' SHOTS: hero creation → pet pick → first pine chopped → present delivered → village pan. VO: 'Create a hero, pick a companion, gather, craft, quest — Christmas Kingdom, invite-only beta.' CTA: 'Link in bio to request an invite.'"),
  VIDEO(2, "youtube", 5, "Six regions in 45 seconds",
    "HOOK: 'Six regions, one hero.' SHOTS: 6s per region in order (Village, Forest, Mines, Workshop, Ice Kingdom, Arena) with region name captions and unlock levels. VO names each region honestly. CTA: 'Which region first? Comment.'"),
  VIDEO(3, "tiktok", 8, "Ice Dragon co-op (40s)",
    "HOOK: '1,500 HP. Everyone's hits count.' SHOTS: travel to Arena → boss card → hits landing → shared HP dropping → reward claim. VO explains damage-based capped rewards, no paid boosts. CTA: 'Bring your party.'"),
  VIDEO(4, "instagram", 11, "Nine skills speedrun (35s)",
    "HOOK: 'One hero, nine skills.' SHOTS: quick cuts of woodcutting, mining, fishing, cooking, crafting, farming, combat, smithing, exploration discovery toast. VO: 'No class lock-in — grow every skill.' CTA: 'Save this for your first week.'"),
  VIDEO(5, "tiktok", 14, "No pay-to-win, explained (30s)",
    "HOOK: 'Everything in this store is cosmetic.' SHOTS: cosmetic store scroll → outfit change → same combat stats. VO: 'SNOW GOLD is earned in-game. Nothing on sale for real money in beta. Power is never for sale.' CTA: 'Fair games exist.'"),
  VIDEO(6, "youtube", 17, "Guild mission Monday (45s)",
    "HOOK: 'Our guild has one shared goal this week.' SHOTS: mission card → members gathering/questing → progress bar → claim 150 SNOW GOLD. VO explains minimum contribution rule. CTA: 'Guild recruitment is open in-game.'"),
  VIDEO(7, "tiktok", 20, "Gift Hunt hint (25s)",
    "HOOK: 'Twelve gifts are hidden in this kingdom.' SHOTS: hint text → travel to hinted area → searching tiles → claim toast (one real gift). VO: 'Two per region. Hints name the area; the tile is yours to find.' CTA: 'Found any yet?'"),
  VIDEO(8, "instagram", 23, "Workshop to marketplace (40s)",
    "HOOK: 'Chop wood. Craft a toy. Sell it to a real player.' SHOTS: forest gather → workshop craft → marketplace listing → sale/ledger entry. VO explains transparent fees and real supply/demand pricing. CTA: 'Your economy, your prices.'"),
  VIDEO(9, "tiktok", 26, "Snowball duel (30s)",
    "HOOK: 'Free entry. Fair matchmaking. Snowballs.' SHOTS: arena queue → duel rounds → result → daily cap note. VO: 'No entry fees, no gambling — just duels and time trials.' CTA: 'See you in the arena.'"),
  VIDEO(10, "youtube", 29, "Beta honesty check (50s)",
    "HOOK: 'What is NOT in our game yet.' SHOTS: Kingdom 2.0 class panel → store (payments disabled) → invite screen. VO: 'Six classes, fourteen worlds, dungeons and raids are playable today. Payments are off. Beta is invite-only.' CTA: 'Request an invite.'"),
);

const HIGHLIGHT = (n: number, day: number, title: string, body: string, asset: string): ContentItem => ({
  id: `highlight_${String(n).padStart(2, "0")}`, kind: "highlight", platform: n % 2 ? "youtube" : "instagram", day, title, body, asset,
});
CONTENT_LIBRARY.push(
  HIGHLIGHT(1, 3, "Tutorial to first quest", "Guided onboarding: welcome, first gather, first craft, first quest turn-in — each step verified and rewarded in SNOW GOLD.", "Real recording of the tutorial steps on a fresh hero."),
  HIGHLIGHT(2, 6, "Aurora Heart descent", "Frozen Mines level by level to the Aurora Heart, with crystal nodes and the Deep Wraith co-op boss.", "Real capture in the mines (hero must genuinely reach the zones)."),
  HIGHLIGHT(3, 9, "Frost Queen's Champion", "The Ice Kingdom co-op boss: shared HP, breath attacks, damage-based rewards.", "Real boss encounter recording; show the reward claim."),
  HIGHLIGHT(4, 12, "Royal Dungeon run", "Three stages — Ice Knight, Frost Guard, Dungeon Warden — in the Ice Kingdom.", "Real dungeon run recording, unedited outcome (win or lose)."),
  HIGHLIGHT(5, 15, "Community tree completion", "The kingdom fills the tree goal together; contributors share the completion reward.", "Real capture of goal progress + claim; only post completion when it truly completes."),
  HIGHLIGHT(6, 18, "Time-trial course", "Arena time trial checkpoints against the clock, best time saved server-side.", "Real trial run with the timer visible."),
  HIGHLIGHT(7, 21, "Workshop project delivery", "Cooperative workshop project: contribute materials, complete the cycle, claim by share.", "Real workshop project panel + contribution."),
  HIGHLIGHT(8, 24, "12 Days mission streak", "Twelve verified daily missions in order, one per UTC day.", "Real Seasonal Events panel showing genuine progress."),
  HIGHLIGHT(9, 27, "Marketplace flip, honestly", "Buy low from a real listing, sell into real demand; fees and ledger shown.", "Real listings only; never stage fake trades between own accounts."),
  HIGHLIGHT(10, 30, "Launch month montage", "Best genuine moments from the month: regions, bosses, guild claims, events.", "Only clips captured during the month; label beta status in caption."),
);

const ANNOUNCE = (n: number, day: number, title: string, body: string): ContentItem => ({
  id: `announce_${String(n).padStart(2, "0")}`, kind: "announcement", platform: "discord", day, title, body,
  asset: "Mirror the in-game announcement text; staff post only after owner approval.",
});
CONTENT_LIBRARY.push(
  ANNOUNCE(1, 1, "Welcome to the kingdom (Discord opening)",
    "Welcome, heroes! Christmas Kingdom: Eternal Winter is in invite-only beta. Start in #new-players for the starter guide, read #rules, and request a beta invite from the landing page if you don't have a code yet. Staff will never DM you asking for your password or recovery code."),
  ANNOUNCE(2, 7, "Invite wave + referral reminder",
    "A new invite wave is being prepared. Beta heroes: your referral code (Invite & Rewards) credits you SNOW GOLD as friends reach verified milestones — they still need a beta invite code to register. Duplicate accounts earn nothing and flagged referrals are reviewed."),
  ANNOUNCE(3, 14, "Community Boss Challenge",
    "The Community Boss Challenge is on: rally against the co-op bosses (Ice Dragon, Frost Queen's Champion, Aurora Wyrm, Deep Wraith). Rewards are damage-based with daily caps, entry is free, and cosmetics never add combat power. Boss calls go in #events."),
  ANNOUNCE(4, 21, "Guild Competition week",
    "Guilds: this week's shared mission is the competition. Meet the guild goal with real contributions and every contributing member claims 150 SNOW GOLD. Looking for a guild? #guild-recruitment and the in-game board are open."),
  ANNOUNCE(5, 28, "Creator Showcase + safety reminder",
    "Approved creators are now featured in the Community Hub. Creators must disclose sponsorships; bonuses pay in SNOW GOLD after staff approval and no earnings are guaranteed. Reminder: SNOW GOLD cannot be bought, sold or withdrawn — anyone offering to trade it for money is scamming."),
);

const DEV = (n: number, day: number, title: string, body: string): ContentItem => ({
  id: `dev_${String(n).padStart(2, "0")}`, kind: "dev_update", platform: "x", day, title, body,
  asset: "Link the full note (in-game release notes / repo report); screenshot must be from the current build.",
});
CONTENT_LIBRARY.push(
  DEV(1, 4, "Dev update: growth engine shipped",
    "Shipped: public landing with honest invite-only status, referral program with server-verified milestones and anti-abuse review, Community Hub, fair retention (streak freeze, weekly challenges, guild missions) and creator applications. Analytics come from verified records only."),
  DEV(2, 10, "Dev update: commercial architecture, payments off",
    "Kingdom Plus membership and the Eternal Winter season pass exist as architecture — cosmetic/social only, placeholder pricing, not on sale. Payments stay disabled until provider, pricing and legal are approved. Revenue: $0, stated plainly."),
  DEV(3, 16, "Dev update: security hardening",
    "Audit fixes live: movement budgets, idempotent reward claims, least-privilege staff roles, logout revocation, ledger reconciliation and rate limits. Registration stays invite-only while we harden for public launch."),
  DEV(4, 22, "Dev update: launch system",
    "Launch & marketing system live in the command center: 60-item content library with owner approval, launch events with published rules, landing-visitor analytics, Discord structure and a final launch checklist. Nothing posts externally without owner approval."),
  DEV(5, 29, "Dev update: what is next, honestly",
    "Next gates, in order: verified backup (unlocks migrations), Premium Phase 3 classes and combat redesign, then payment activation only after owner approval. Existing heroes keep everything through every phase."),
);

export function contentById(id: string): ContentItem | null {
  return CONTENT_LIBRARY.find((c) => c.id === id) ?? null;
}

// ------------------------------------------------------------ launch state
export type ContentStatus = "draft" | "approved" | "discarded";
export interface LaunchState {
  content: Record<string, { status: ContentStatus; by: number | null; at: number }>;
  events: Record<string, { active: boolean; startsAt: number | null; endsAt: number | null; by: number | null; at: number }>;
  links: Record<string, string>; // x | youtube | instagram | tiktok | discord
  visitors: {
    total: number; firstAt: number | null; lastAt: number | null;
    byDay: Record<string, number>; bySource: Record<string, number>;
    seen: string[]; // "YYYY-MM-DD:<session-hash>" dedupe keys, pruned
  };
  checklist: Record<string, { done: boolean; by: number | null; at: number; note: string }>;
}
export function emptyLaunchState(): LaunchState {
  return {
    content: {}, events: {}, links: {},
    visitors: { total: 0, firstAt: null, lastAt: null, byDay: {}, bySource: {}, seen: [] },
    checklist: {},
  };
}
export function parseLaunchState(raw: string | null): LaunchState {
  const base = emptyLaunchState();
  if (!raw) return base;
  try {
    const v = JSON.parse(raw) as Partial<LaunchState>;
    const rec = <T,>(x: unknown): Record<string, T> =>
      x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, T> : {};
    const vis = (v.visitors ?? {}) as Partial<LaunchState["visitors"]>;
    return {
      content: rec(v.content), events: rec(v.events), links: rec(v.links),
      checklist: rec(v.checklist),
      visitors: {
        total: typeof vis.total === "number" ? vis.total : 0,
        firstAt: typeof vis.firstAt === "number" ? vis.firstAt : null,
        lastAt: typeof vis.lastAt === "number" ? vis.lastAt : null,
        byDay: rec(vis.byDay), bySource: rec(vis.bySource),
        seen: Array.isArray(vis.seen) ? vis.seen.filter((s) => typeof s === "string").slice(-10000) : [],
      },
    };
  } catch { return base; }
}
/** Bounded storage: visitor day buckets 180d, dedupe keys capped. */
export function pruneLaunchState(state: LaunchState, now: number): LaunchState {
  const cutoff = new Date(now - 180 * 86400000).toISOString().slice(0, 10);
  for (const day of Object.keys(state.visitors.byDay)) {
    if (day < cutoff) delete state.visitors.byDay[day];
  }
  const seenCutoff = new Date(now - 14 * 86400000).toISOString().slice(0, 10);
  state.visitors.seen = state.visitors.seen.filter((k) => k.slice(0, 10) >= seenCutoff).slice(-10000);
  return state;
}
export function launchEventLive(state: LaunchState, eventId: string, now: number): boolean {
  const e = state.events[eventId];
  if (!e || !e.active) return false;
  if (e.startsAt !== null && now < e.startsAt) return false;
  if (e.endsAt !== null && now > e.endsAt) return false;
  return true;
}
/** Record one anonymous landing visit; returns true when it counted. */
export function recordVisit(state: LaunchState, sessionKey: string, source: string, now: number): boolean {
  const day = new Date(now).toISOString().slice(0, 10);
  const key = `${day}:${sessionKey}`;
  if (state.visitors.seen.includes(key)) return false;
  state.visitors.seen.push(key);
  state.visitors.total += 1;
  state.visitors.byDay[day] = (state.visitors.byDay[day] ?? 0) + 1;
  const src = /^[a-z0-9_-]{1,30}$/.test(source) ? source : "landing";
  state.visitors.bySource[src] = (state.visitors.bySource[src] ?? 0) + 1;
  if (state.visitors.firstAt === null) state.visitors.firstAt = now;
  state.visitors.lastAt = now;
  return true;
}
export function visitorsInDays(state: LaunchState, days: number, now: number): number {
  let total = 0;
  for (let i = 0; i < days; i++) {
    const day = new Date(now - i * 86400000).toISOString().slice(0, 10);
    total += state.visitors.byDay[day] ?? 0;
  }
  return total;
}

export const SOCIAL_LINK_HOSTS_LAUNCH: Record<string, string[]> = {
  x: ["x.com", "twitter.com"],
  youtube: ["youtube.com", "www.youtube.com", "youtu.be"],
  instagram: ["instagram.com", "www.instagram.com"],
  tiktok: ["tiktok.com", "www.tiktok.com"],
  discord: ["discord.gg", "discord.com", "www.discord.com"],
};
export function validateLaunchLink(kind: string, raw: string): string | null {
  const hosts = SOCIAL_LINK_HOSTS_LAUNCH[kind];
  if (!hosts) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return null;
    if (!hosts.includes(url.hostname.toLowerCase())) return null;
    return url.toString().slice(0, 300);
  } catch { return null; }
}
