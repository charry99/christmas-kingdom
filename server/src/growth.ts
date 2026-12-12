// Christmas Kingdom — Global Player Growth Engine (pure logic, unit-checkable).
//
// NO schema migration (verified admin backup still pending owner action).
// Growth state lives in existing structures only:
//   - settings key "growth_state_v1" (JSON: referral codes/records, sources,
//     announcements, invite requests, creators, profiles, guild recruitment,
//     guild join requests, social drafts, ad spend) — already included in
//     admin backup exports because settings are exported wholesale.
//   - character JSON `growth` (weekly baselines, returning-player flag,
//     daily-streak freeze) — normalized in game.ts, legacy heroes default.
//   - reward_claims once-only gates + SNOW GOLD ledger for every payout.
//
// Honesty rules enforced here and in actions.ts: registration stays
// invite-only (a referral code never bypasses a beta invite), rewards are
// modest SNOW GOLD for verified milestones only, flagged referrals pay
// nothing until staff clear them, social drafts are never posted, and
// analytics derive only from real records (no-data states, never backfill).

// ---------------------------------------------------------------- codes
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
export const REFERRAL_CODE_LENGTH = 8;

export function normalizeReferralCode(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 16);
  // Display form CK-XXXX-XXXX normalizes to CK + 8 chars; strip the prefix.
  return cleaned.length === REFERRAL_CODE_LENGTH + 2 && cleaned.startsWith("CK")
    ? cleaned.slice(2) : cleaned;
}
export function isPlausibleReferralCode(code: string): boolean {
  return code.length === REFERRAL_CODE_LENGTH
    && [...code].every((c) => CODE_ALPHABET.includes(c));
}
/** Random code from injected bytes (crypto in actions.ts, fixed in tests). */
export function referralCodeFromBytes(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i++) {
    out += CODE_ALPHABET[(bytes[i] ?? 0) % CODE_ALPHABET.length];
  }
  return out;
}
/** Display form CK-XXXX-XXXX; storage/comparison use the bare 8 chars. */
export function formatReferralCode(code: string): string {
  const c = normalizeReferralCode(code);
  return c.length === 8 ? `CK-${c.slice(0, 4)}-${c.slice(4)}` : c;
}

// ---------------------------------------------------------------- sources
export const REGISTRATION_SOURCES = [
  "direct", "landing", "referral", "creator", "invite_request", "community", "other",
] as const;
export type RegistrationSource = (typeof REGISTRATION_SOURCES)[number];
export function sanitizeSource(raw: string | undefined, hasReferral: boolean): RegistrationSource {
  const s = (raw ?? "").trim().toLowerCase();
  if ((REGISTRATION_SOURCES as readonly string[]).includes(s)) return s as RegistrationSource;
  return hasReferral ? "referral" : "direct";
}

// ---------------------------------------------------------------- referrals
export interface ReferralMilestone {
  id: string; name: string; desc: string; rewardGold: number;
}
export const REFERRAL_MILESTONES: ReferralMilestone[] = [
  { id: "hero_created", name: "Hero created", desc: "Your friend created their hero in the kingdom.", rewardGold: 50 },
  { id: "tutorial_complete", name: "Tutorial complete", desc: "Your friend finished all guided tutorial steps.", rewardGold: 75 },
  { id: "total_level_20", name: "Total level 20", desc: "Your friend reached total level 20 across the nine skills.", rewardGold: 100 },
  { id: "first_guild", name: "First guild joined", desc: "Your friend joined (or founded) their first guild.", rewardGold: 75 },
  { id: "total_level_35", name: "Total level 35", desc: "Your friend reached total level 35 — a seasoned hero.", rewardGold: 150 },
];
export const REFERRAL_TOTAL_PER_FRIEND = REFERRAL_MILESTONES.reduce((s, m) => s + m.rewardGold, 0); // 450
/** Hard cap on referral SNOW GOLD one referrer can earn per UTC month. */
export const REFERRAL_MONTHLY_CAP_GOLD = 1500;
/** One-time welcome gift for the referred player once their hero exists. */
export const REFERRED_WELCOME_GOLD = 50;
/** Creator bonus per verified referred hero reaching total level 20.
 *  Payable only after owner/staff approval in the command center. */
export const CREATOR_BONUS_GOLD = 100;

export interface ReferralRecord {
  referrerId: number;
  code: string;
  source: string;
  inviteId: number | null;
  at: number; // registration timestamp (ms)
  /** Abuse review state. "flagged" withholds all rewards until staff clear
   *  it; "confirmed" permanently blocks rewards for this referral. */
  review: "clear" | "flagged" | "confirmed";
  flagReasons: string[];
  reviewedBy: number | null;
  reviewedAt: number | null;
}

/** Facts about the referred hero, gathered server-side at claim time. */
export interface ReferredFacts {
  heroExists: boolean;
  tutorialComplete: boolean;
  totalLevel: number;
  guildJoined: boolean;
}
export function milestoneMet(milestoneId: string, facts: ReferredFacts): boolean {
  switch (milestoneId) {
    case "hero_created": return facts.heroExists;
    case "tutorial_complete": return facts.heroExists && facts.tutorialComplete;
    case "total_level_20": return facts.heroExists && facts.totalLevel >= 20;
    case "first_guild": return facts.heroExists && facts.guildJoined;
    case "total_level_35": return facts.heroExists && facts.totalLevel >= 35;
    default: return false;
  }
}
export function milestoneById(id: string): ReferralMilestone | null {
  return REFERRAL_MILESTONES.find((m) => m.id === id) ?? null;
}

/** Normalized username similarity for duplicate-account signals. */
export function usernameBase(username: string): string {
  return username.toLowerCase().replace(/[^a-z]/g, "").replace(/(.)\1+/g, "$1");
}
export function levenshtein(a: string, b: string): number {
  const rows = a.length + 1, cols = b.length + 1;
  const dp: number[] = Array.from({ length: cols }, (_, j) => j);
  for (let i = 1; i < rows; i++) {
    let prev = dp[0] ?? 0;
    dp[0] = i;
    for (let j = 1; j < cols; j++) {
      const tmp = dp[j] ?? 0;
      dp[j] = Math.min(
        (dp[j] ?? 0) + 1,
        (dp[j - 1] ?? 0) + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = tmp;
    }
  }
  return dp[cols - 1] ?? 0;
}
export function usernamesLookAlike(a: string, b: string): boolean {
  const ba = usernameBase(a), bb = usernameBase(b);
  if (ba.length < 4 || bb.length < 4) return ba === bb && ba.length > 0;
  if (ba === bb) return true;
  if (ba.startsWith(bb) || bb.startsWith(ba)) return true;
  return levenshtein(ba, bb) <= 2;
}

export interface AbuseSignalsInput {
  referrerUsername: string;
  newUsername: string;
  /** Referrals this referrer already received in the last 24h (before this one). */
  referrerReferrals24h: number;
  /** Accounts (including possibly the referrer) already registered with the
   *  same beta invite id, before this one. */
  sameInviteAccounts: number;
  referrerUsedSameInvite: boolean;
}
/**
 * Duplicate / fake-account signals available without new data collection
 * (no IP/device fingerprinting exists in this runtime, and none is added).
 * Any signal flags the referral: rewards are withheld for staff review,
 * never auto-paid and never auto-punished.
 */
export function referralAbuseSignals(input: AbuseSignalsInput): string[] {
  const reasons: string[] = [];
  if (usernamesLookAlike(input.referrerUsername, input.newUsername)) {
    reasons.push("Username closely resembles the referrer's username");
  }
  if (input.referrerReferrals24h >= 5) {
    reasons.push(`Referral burst: ${input.referrerReferrals24h + 1} referrals for one referrer in 24 hours`);
  }
  if (input.referrerUsedSameInvite) {
    reasons.push("Registered with the same beta invite the referrer used");
  } else if (input.sameInviteAccounts >= 3) {
    reasons.push(`Beta invite already used by ${input.sameInviteAccounts} accounts`);
  }
  return reasons;
}

// ---------------------------------------------------------------- retention
/** ISO week key (UTC, Monday start): "2026-W50". */
export function isoWeekKey(now: number): string {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7; // Mon=0
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.floor((thursday.getTime() - yearStart) / (7 * 86400000)) + 1;
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
export function weekEndsAt(now: number): number {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 7);
}
export function monthKey(now: number): string {
  return new Date(now).toISOString().slice(0, 7);
}

export interface WeeklyChallenge {
  id: string; name: string; desc: string; counter: string; target: number; rewardGold: number;
}
/** Rotating weekly challenge sets (counter-based, server-verified). */
export const WEEKLY_CHALLENGE_SETS: WeeklyChallenge[][] = [
  [
    { id: "w_quests", name: "Quest Week", desc: "Complete 5 quests this week.", counter: "quest_done", target: 5, rewardGold: 120 },
    { id: "w_gather", name: "Timber & Crystal", desc: "Gather 40 wood, ore, fish or crystals this week.", counter: "gather_total", target: 40, rewardGold: 100 },
    { id: "w_presents", name: "Present Patrol", desc: "Deliver 4 lost presents to Santa this week.", counter: "deliver_present", target: 4, rewardGold: 100 },
  ],
  [
    { id: "w_craft", name: "Workshop Week", desc: "Craft 8 toys or gifts this week.", counter: "craft_toy", target: 8, rewardGold: 120 },
    { id: "w_daily", name: "Every Day Counts", desc: "Claim your daily gift on 4 days this week.", counter: "daily_claim", target: 4, rewardGold: 80 },
    { id: "w_monsters", name: "Monster Watch", desc: "Defeat 12 monsters this week.", counter: "kill_monster", target: 12, rewardGold: 100 },
  ],
  [
    { id: "w_decorate", name: "Tree Dressers", desc: "Contribute 5 decorations to the community tree this week.", counter: "contribute_decoration", target: 5, rewardGold: 100 },
    { id: "w_explore", name: "Kingdom Cartographer", desc: "Discover 3 new areas this week.", counter: "explore_zone", target: 3, rewardGold: 120 },
    { id: "w_delivery", name: "Sleigh Couriers", desc: "Complete 3 Christmas deliveries this week.", counter: "delivery_done", target: 3, rewardGold: 120 },
  ],
  [
    { id: "w_snowball", name: "Snowball League", desc: "Win 4 snowball battles this week.", counter: "snowball_win", target: 4, rewardGold: 100 },
    { id: "w_workshop", name: "Factory Hands", desc: "Contribute 6 times to cooperative workshop projects this week.", counter: "workshop_contribute", target: 6, rewardGold: 120 },
    { id: "w_quests2", name: "Hero's Rounds", desc: "Complete 6 quests this week.", counter: "quest_done", target: 6, rewardGold: 140 },
  ],
];
export function weeklyChallengesFor(weekKey: string): WeeklyChallenge[] {
  const n = Number(weekKey.slice(6)) || 1;
  return WEEKLY_CHALLENGE_SETS[(n - 1) % WEEKLY_CHALLENGE_SETS.length] ?? WEEKLY_CHALLENGE_SETS[0] ?? [];
}

/** Guild mission: one shared weekly goal; every contributing member may claim. */
export interface GuildMission { id: string; name: string; desc: string; counter: string; target: number; minContribution: number; rewardGold: number }
export const GUILD_MISSIONS: GuildMission[] = [
  { id: "gm_quests", name: "Guild Quest Drive", desc: "Together complete 15 quests this week.", counter: "quest_done", target: 15, minContribution: 2, rewardGold: 150 },
  { id: "gm_gather", name: "Guild Harvest", desc: "Together gather 150 resources this week.", counter: "gather_total", target: 150, minContribution: 15, rewardGold: 150 },
  { id: "gm_presents", name: "Guild Present Patrol", desc: "Together deliver 12 lost presents this week.", counter: "deliver_present", target: 12, minContribution: 2, rewardGold: 150 },
  { id: "gm_craft", name: "Guild Toy Factory", desc: "Together craft 25 toys or gifts this week.", counter: "craft_toy", target: 25, minContribution: 3, rewardGold: 150 },
];
export function guildMissionFor(weekKey: string): GuildMission {
  const n = Number(weekKey.slice(6)) || 1;
  return GUILD_MISSIONS[(n - 1) % GUILD_MISSIONS.length] ?? GUILD_MISSIONS[0] as GuildMission;
}

/** Returning-player welcome-back: genuine absence only, once per absence. */
export const RETURNING_ABSENCE_DAYS = 14;
export const RETURNING_REWARD_GOLD = 150;
export function returningEligible(lastLoginAt: number | null, now: number): boolean {
  return lastLoginAt !== null && now - lastLoginAt >= RETURNING_ABSENCE_DAYS * 86400000;
}

/**
 * Fair daily streak: missing a single day no longer wipes the streak —
 * one "streak freeze" per ISO week bridges a one-day gap automatically.
 * The gold bonus is capped so streaks stay a thank-you, not an income.
 */
export const DAILY_STREAK_BONUS_CAP = 70;
export function dailyStreakOutcome(
  lastDaily: string, streak: number, freezeUsedWeek: string, now: number,
): { streak: number; freezeUsedWeek: string; froze: boolean; gold: number } {
  const today = new Date(now).toISOString().slice(0, 10);
  const yesterday = new Date(now - 86400000).toISOString().slice(0, 10);
  const twoDaysAgo = new Date(now - 2 * 86400000).toISOString().slice(0, 10);
  const week = isoWeekKey(now);
  let next = 1, froze = false, freeze = freezeUsedWeek;
  if (lastDaily === yesterday) next = streak + 1;
  else if (lastDaily === twoDaysAgo && streak > 0 && freezeUsedWeek !== week) {
    next = streak + 1; froze = true; freeze = week;
  } else if (lastDaily === today) next = Math.max(1, streak);
  return { streak: next, freezeUsedWeek: freeze, froze, gold: 40 + Math.min(DAILY_STREAK_BONUS_CAP, next * 10) };
}

// ---------------------------------------------------------------- profiles
export const SOCIAL_LINK_HOSTS: Record<string, string[]> = {
  youtube: ["youtube.com", "www.youtube.com", "youtu.be"],
  twitch: ["twitch.tv", "www.twitch.tv"],
  x: ["x.com", "www.x.com", "twitter.com", "www.twitter.com"],
  discord: ["discord.gg", "discord.com", "www.discord.com"],
};
/** Optional profile social links: https only, known hosts only, no tracking
 *  parameters kept (query string stripped). Returns null when invalid. */
export function validateSocialLink(kind: string, raw: string): string | null {
  const hosts = SOCIAL_LINK_HOSTS[kind];
  if (!hosts) return null;
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return null; }
  if (url.protocol !== "https:") return null;
  if (!hosts.includes(url.hostname.toLowerCase())) return null;
  if (url.pathname.length < 2) return null;
  return `https://${url.hostname.toLowerCase()}${url.pathname}`.slice(0, 200);
}
export function cleanBio(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, 160);
}

// ---------------------------------------------------------------- state shape
export interface Announcement {
  id: string; title: string; body: string;
  startsAt: number; endsAt: number; active: boolean;
  createdBy: number; createdAt: number;
}
export interface InviteRequest {
  id: string; contact: string; desiredUsername: string; message: string;
  referralCode: string; source: string; at: number;
  status: "pending" | "invited" | "declined";
  handledBy: number | null; handledAt: number | null;
}
export interface CreatorRecord {
  status: "pending" | "approved" | "rejected" | "suspended";
  platform: string; channelUrl: string; audienceNote: string;
  disclosureAccepted: boolean;
  appliedAt: number; reviewedBy: number | null; reviewedAt: number | null; reviewNote: string;
}
export interface PlayerProfile {
  bio: string; links: Record<string, string>; updatedAt: number;
}
export interface GuildRecruitment { recruiting: boolean; pitch: string; updatedBy: number; updatedAt: number }
export interface GuildJoinRequest {
  id: string; guildId: number; accountId: number; at: number;
  status: "pending" | "accepted" | "declined";
}
export interface SocialDraft {
  id: string; kind: string; text: string; createdBy: number; createdAt: number;
  status: "draft" | "approved" | "discarded";
}
export interface AdSpend {
  id: string; campaign: string; amountMinor: number; currency: string;
  at: number; note: string; recordedBy: number;
}
export interface GrowthState {
  version: 1;
  codes: Record<string, string>;              // accountId -> referral code
  referrals: Record<string, ReferralRecord>;  // referredAccountId -> record
  sources: Record<string, { source: string; referralCode: string; inviteId: number | null; at: number }>;
  announcements: Announcement[];
  inviteRequests: InviteRequest[];
  creators: Record<string, CreatorRecord>;    // accountId -> record
  profiles: Record<string, PlayerProfile>;    // accountId -> profile
  guildRecruitment: Record<string, GuildRecruitment>; // guildId -> record
  guildJoinRequests: GuildJoinRequest[];
  socialDrafts: SocialDraft[];
  adSpend: AdSpend[];
}
export function emptyGrowthState(): GrowthState {
  return {
    version: 1, codes: {}, referrals: {}, sources: {}, announcements: [],
    inviteRequests: [], creators: {}, profiles: {}, guildRecruitment: {},
    guildJoinRequests: [], socialDrafts: [], adSpend: [],
  };
}
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
/** Tolerant parse: a corrupt/legacy settings value degrades to empty state,
 *  never throws, never invents records. */
export function parseGrowthState(raw: string | null): GrowthState {
  if (!raw) return emptyGrowthState();
  try {
    const v = JSON.parse(raw) as unknown;
    if (!isObj(v)) return emptyGrowthState();
    const rec = <T,>(x: unknown): Record<string, T> => (isObj(x) ? x as Record<string, T> : {});
    const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? x as T[] : []);
    return {
      version: 1,
      codes: rec<string>(v.codes),
      referrals: rec<ReferralRecord>(v.referrals),
      sources: rec<GrowthState["sources"][string]>(v.sources),
      announcements: arr<Announcement>(v.announcements),
      inviteRequests: arr<InviteRequest>(v.inviteRequests),
      creators: rec<CreatorRecord>(v.creators),
      profiles: rec<PlayerProfile>(v.profiles),
      guildRecruitment: rec<GuildRecruitment>(v.guildRecruitment),
      guildJoinRequests: arr<GuildJoinRequest>(v.guildJoinRequests),
      socialDrafts: arr<SocialDraft>(v.socialDrafts),
      adSpend: arr<AdSpend>(v.adSpend),
    };
  } catch { return emptyGrowthState(); }
}
export function activeAnnouncements(state: GrowthState, now: number): Announcement[] {
  return state.announcements
    .filter((a) => a.active && a.startsAt <= now && a.endsAt >= now)
    .sort((a, b) => b.startsAt - a.startsAt)
    .slice(0, 5);
}

// ---------------------------------------------------------------- analytics (pure)
/** Day-N retention from real activity dates. activityDays: accountId ->
 *  set of UTC day keys (YYYY-MM-DD) with ledger/chat/claim/login evidence.
 *  Cohort = accounts old enough that day N has fully passed. Null = no data. */
export function dayRetention(
  accounts: { id: number; createdAt: number }[],
  activityDays: Map<number, Set<string>>,
  dayN: number, now: number,
): { cohort: number; retained: number; pct: number | null } {
  const cohort = accounts.filter((a) => now - a.createdAt >= (dayN + 1) * 86400000);
  let retained = 0;
  for (const a of cohort) {
    const target = new Date(a.createdAt + dayN * 86400000).toISOString().slice(0, 10);
    if (activityDays.get(a.id)?.has(target)) retained++;
  }
  return { cohort: cohort.length, retained, pct: cohort.length ? Math.round((retained / cohort.length) * 100) : null };
}
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? null) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

// ---------------------------------------------------------------- drafts (pure, real data only)
export interface DraftFacts {
  registeredAccounts: number; heroes: number; onlineNow: number;
  active7d: number; newAccounts7d: number; guilds: number;
  betaMode: string; topEventName: string | null; bossName: string | null;
  weeklyChallengeNames: string[];
}
export function socialDraftText(kind: string, f: DraftFacts): string {
  const invite = f.betaMode === "invite"
    ? "Christmas Kingdom is in invite-only beta — request an invite in-game to join the next wave."
    : f.betaMode === "open"
      ? "Christmas Kingdom public beta is open — create your hero and join us."
      : "Christmas Kingdom beta registration is currently closed; existing heroes can still play.";
  switch (kind) {
    case "weekly_update":
      return `🎄 Christmas Kingdom weekly update: ${f.newAccounts7d} new hero${f.newAccounts7d === 1 ? "" : "es"} joined this week, ${f.active7d} heroes were active, and ${f.guilds} guild${f.guilds === 1 ? "" : "s"} are flying their banners. This week's challenges: ${f.weeklyChallengeNames.join(" · ")}. ${invite} Free to play, cosmetic-only store, no pay-to-win.`;
    case "event_spotlight":
      return `✨ Event spotlight in Christmas Kingdom: ${f.topEventName ?? "seasonal events are live across all fourteen worlds"}. Gather, craft, quest and celebrate with real heroes — daily gifts, weekly challenges and guild missions included. ${invite}`;
    case "boss_call":
      return `🐉 ${f.bossName ?? "A cooperative boss"} awaits in Christmas Kingdom. Party up, bring your best gear, and earn SNOW GOLD together — fair caps, no gambling, no pay-to-win. ${invite}`;
    case "invite_wave":
      return `🎁 Invite wave: Christmas Kingdom (a free Christmas fantasy MMORPG in your browser) is welcoming new heroes. Six regions, 30 areas, guilds, co-op bosses and a cosmetic-only store. ${invite}`;
    default:
      return `🎄 Christmas Kingdom: ${f.registeredAccounts} registered account${f.registeredAccounts === 1 ? "" : "s"}, ${f.heroes} hero${f.heroes === 1 ? "" : "es"} created. ${invite}`;
  }
}
export const SOCIAL_DRAFT_KINDS = ["weekly_update", "event_spotlight", "boss_call", "invite_wave", "milestone"] as const;

export const CREATOR_DISCLOSURE =
  "Creators must clearly disclose their relationship with Christmas Kingdom in every post, stream and video that mentions the game (for example: \"I am an approved Christmas Kingdom creator and may earn in-game SNOW GOLD when players I invite reach milestones\"). No guaranteed-earnings claims, no fake gameplay, no impersonation, and no promises of beta access — registration stays invite-only and every player still needs a beta invite code.";
export const REFERRAL_RULES =
  "Rewards are SNOW GOLD (in-game coin only, no cash value) for verified milestones your friend genuinely reaches. A referral code never replaces a beta invite code. Self-referrals and duplicate accounts earn nothing: suspicious referrals are flagged, rewards are withheld, and staff review them. Referral rewards are capped per month and each milestone pays once.";
