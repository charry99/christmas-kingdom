// Christmas Kingdom — server-authoritative game actions (Phase 3 hardening).
// Accounts + sessions + roles live in the artifact's own database; every
// reward is computed here. The client only sends intents plus its session
// token and a per-request idempotency key.
import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, isNull, lt, or } from "drizzle-orm";
import * as schema from "./schema";
import {
  ACHIEVEMENTS, CHAIN_PREP, COMMUNITY_GOALS, COOP_BOSSES, COSMETICS, DELIVERY_POOL,
  DRAGON_TIERS, DUNGEON_STAGES, EVENTS, EVENT_BADGES, EXPEDITION, GIFT_SPOTS, GUILD_TIERS,
  ITEMS, MONSTERS, NODES, NPCS, PROJECT_GOAL, PROJECT_NAMES, QUESTS, RECIPES, SEASON_EVENTS,
  SHOP, SNOWBALL_TIERS, TRIAL_CHECKPOINTS, TWELVE_DAYS,
  WORKSHOP_UPGRADES, WORLDS, ZONES,
  MOVE_BURST_TILES, REWARD_DAILY_CAPS, attackPower, isBlocked,
  levelForXp, movementStep, newCharacter, normalizeCharacter, recordDailyReward,
  reservedUsernameProblem, rewardCapReached, rewardCooldownRemainingMs, totalLevel,
  zoneAt, zoneRequirementMet,
  type CharState, type ZoneDef, type QuestDef, type CosmeticDef,
} from "./game";
import {
  COLLECTION_PRODUCTS, MEMBERSHIP_PLANS, ONBOARDING_STEPS, PAYMENTS_DISABLED_MESSAGE, PAYMENTS_ENABLED,
  PRODUCT_CATALOG, REVENUE_DEFINITIONS, SEASON, SEASON_PASS_PRODUCT, SUPPORTER_PACKS,
  appearanceSlotLimit, cancelMembership, createOrderDraft, encodeSponsorMeta,
  grantMembership, handlePaymentWebhook, isMember, membershipStatus, netProfitByCurrency,
  onboardingProgress, parseExpenses, parseSponsorMeta, productById, revokeMembership,
  seasonClaimError, seasonMissionProgress, seasonPoints, sponsorDisplayable,
  type OperatingExpense, type SponsorCampaignType,
} from "./commercial";
import {
  CREATOR_BONUS_GOLD, CREATOR_DISCLOSURE, REFERRAL_MILESTONES, REFERRAL_MONTHLY_CAP_GOLD,
  REFERRAL_RULES, REFERRED_WELCOME_GOLD, RETURNING_ABSENCE_DAYS, RETURNING_REWARD_GOLD,
  SOCIAL_DRAFT_KINDS, activeAnnouncements, cleanBio, dailyStreakOutcome, dayRetention,
  formatReferralCode, guildMissionFor, isPlausibleReferralCode, isoWeekKey, median,
  milestoneById, milestoneMet, monthKey, normalizeReferralCode, parseGrowthState,
  referralAbuseSignals, referralCodeFromBytes, returningEligible, sanitizeSource,
  socialDraftText, validateSocialLink, weekEndsAt, weeklyChallengesFor,
  type GrowthState, type ReferredFacts,
} from "./growth";
import {
  BRAND, CONTENT_LIBRARY, DISCORD_CHANNELS, DISCORD_MODERATION, LAUNCH_CHECKLIST,
  LAUNCH_EVENTS, contentById, launchEventById, launchEventLive, parseLaunchState,
  pruneLaunchState, recordVisit, validateLaunchLink, visitorsInDays,
  type LaunchState,
} from "./marketing";
import {
  EVENT_KINDS, EVENT_KIND_LABELS, SNAPSHOT_SETTING_KEYS, SUPPORT_CATEGORIES,
  approvalSummary, buildOpsReport, defaultTicketPriority, detectRiskAlerts,
  economyBreakdown, isSensitiveAdminAction, marketPriceStats, parseLiveOpsState,
  pruneLiveOpsState, rewardDistribution, stableStringify, storableApprovalArgs,
  supportStats, timingStats,
  type EventKind, type LiveOpsState, type TicketPriority,
} from "./liveops";
import {
  ACCESSORIES, AURAS, CAPE_COLORS, CLASSES, CLASS_CHANGE_COST, COMPANION_FOOD,
  DIFFICULTIES, DUNGEONS, GUILD_HQ_TIERS, HAIR_STYLES, MASTERY_REWARD_GOLD,
  MOUNT_FOOD, PARTY_ACTIVITIES, SEASONAL_CHALLENGES, SKIN_TONES, SPEC_CHANGE_COST,
  SPEC_UNLOCK_TOTAL_LEVEL, TALENT_RESPEC_COST, TITLES, TRADE_TAX_PCT,
  abilityById, classById, companionLevel, companionXpForLevel, competitionForWeek,
  difficultyById, dungeonById, guildLevelFromTotals, guildMissionForWeek,
  lootShares, masteryTier, parseSharedState, pruneSharedState, talentEffects,
  talentPointsFor, talentProblem, titleEarned, weeklyDungeonChallenge,
  type DungeonRun, type ExpansionSharedState, type TradeOffer,
} from "./expansion";
import {
  EVENT_TEMPLATES, GM_SUGGESTIONS, NPC_TOPICS, answerQuestion,
  buildGmDashboard, contextFingerprint, generateEventProposal, npcDialogue,
  parseGmState, pruneGmState, redactSecrets, summarizeSupport,
  type GmAnswer, type GmState, type NpcTopic,
} from "./gamemaster";
import {
  ATTESTATION_IDS, ATTESTATION_LABELS, FEEDBACK_CATEGORIES, FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_DEVICES, FEEDBACK_STATUSES, evaluateGate, parseReleaseGateState,
  pruneReleaseGateState, summarizeFeedback,
  type ReleaseGateState,
} from "./releasegate";
import {
  OWNER_APPROVAL_ITEMS, REVENUE_CATEGORY_LABELS, STORE_COLLECTIONS,
  acquisitionFunnel, evaluateLaunchReadiness, ownerApprovalComplete,
  parseOwnerApproval, parsePaymentLedger, purchaseHistory, revenueBreakdown,
  type OwnerApprovalId,
} from "./launchops";
import {
  COSMETIC_LISTING_DAYS, FREE_PROFILE_FRAMES, MAX_COSMETIC_LISTINGS,
  PROFILE_FRAMES, PROFILE_VISIBILITIES, canViewProfile, cosmeticPriceBounds,
  cosmeticTradeProblem, feeSplit, financialSummary, guildAchievements,
  parseEcosystemState, privacyFor, pruneEcosystemState, registrationTrend,
  validateVideoUrl, validateWebsite, type EcosystemState,
} from "./ecosystem";

const result = z.object({
  ok: z.boolean(),
  message: z.string(),
  state: z.any().nullable(),
  sessionToken: z.string().nullable().optional(),
  recoveryCode: z.string().nullable().optional(),
  mp: z.any().nullable().optional(),
  exportData: z.any().nullable().optional(),
});
const auth = {
  sessionToken: z.string().max(200).optional(),
  requestId: z.string().max(80).optional(),
};
type Db = ReturnType<Ctx["db"]>;
type Account = typeof schema.accounts.$inferSelect;
type Outcome = { ok: boolean; message: string; sessionToken?: string | null; recoveryCode?: string | null; noState?: boolean; mp?: unknown; accountDeleted?: boolean; adminDenied?: boolean; exportData?: unknown };

// ---- serialization: one mutation at a time prevents read-modify-write races
// (simultaneous gather/claim/buy calls cannot duplicate rewards or items).
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.then(() => undefined, () => undefined);
  return run;
}

// ---- rate limiting (in-memory, per account / per auth identity)
const hits = new Map<string, number[]>();
let hitsPrunedAt = 0;
function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  // Phase 8: prune expired keys so attacker-chosen keys (usernames) cannot
  // grow this map without bound (memory exhaustion).
  if (now - hitsPrunedAt > 60_000) {
    hitsPrunedAt = now;
    for (const [k, v] of hits) {
      const fresh = v.filter((t) => now - t < 3600_000);
      if (fresh.length === 0) hits.delete(k); else hits.set(k, fresh);
    }
  }
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length > limit;
}

// ---- crypto helpers (PBKDF2-SHA256 password hashing, hashed session tokens)
const enc = new TextEncoder();
function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomHex(n: number): string {
  return hex(crypto.getRandomValues(new Uint8Array(n)));
}
async function sha256Hex(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))));
}
async function hashSecret(secret: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 210_000 }, key, 256);
  return `pbkdf2$210000$${hex(salt)}$${hex(new Uint8Array(bits))}`;
}
async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4) return false;
  const [, iterStr, saltHex, hashHex] = parts as [string, string, string, string];
  const salt = new Uint8Array((saltHex.match(/../g) ?? []).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: Number(iterStr) || 210_000 }, key, 256);
  const candidate = hex(new Uint8Array(bits));
  let diff = candidate.length ^ hashHex.length;
  for (let i = 0; i < Math.min(candidate.length, hashHex.length); i++) {
    diff |= candidate.charCodeAt(i) ^ hashHex.charCodeAt(i);
  }
  return diff === 0;
}
function newRecoveryCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

async function createSession(db: Db, accountId: number): Promise<string> {
  const token = randomHex(32);
  const now = Date.now();
  // Phase 8: prune expired sessions and cap live sessions per account (10),
  // so a leaked/old token set cannot accumulate forever.
  const mine = await db.select().from(schema.sessions)
    .where(eq(schema.sessions.accountId, accountId)).orderBy(desc(schema.sessions.id));
  for (const [i, sess] of mine.entries()) {
    if (sess.expiresAt.getTime() < now || i >= 9) {
      await db.delete(schema.sessions).where(eq(schema.sessions.id, sess.id));
    }
  }
  await db.insert(schema.sessions).values({
    accountId, tokenHash: await sha256Hex(token),
    expiresAt: new Date(now + 30 * 24 * 3600 * 1000), lastSeenAt: new Date(now),
  });
  return token;
}
async function resolveSession(db: Db, token?: string): Promise<Account | null> {
  if (!token) return null;
  const rows = await db.select().from(schema.sessions)
    .where(eq(schema.sessions.tokenHash, await sha256Hex(token))).limit(1);
  const session = rows[0];
  if (!session || session.expiresAt.getTime() < Date.now()) return null;
  const acctRows = await db.select().from(schema.accounts)
    .where(eq(schema.accounts.id, session.accountId)).limit(1);
  const account = acctRows[0];
  if (!account || account.disabled) return null;
  if (Date.now() - session.lastSeenAt.getTime() > 60_000) {
    await db.update(schema.sessions).set({ lastSeenAt: new Date() })
      .where(eq(schema.sessions.id, session.id));
  }
  return account;
}

// ---- character helpers
async function loadChar(db: Db, accountId: number): Promise<{ id: number; version: number; st: CharState } | null> {
  const rows = await db.select().from(schema.characters)
    .where(eq(schema.characters.accountId, accountId)).limit(1);
  const row = rows[0];
  if (!row) return null;
  const st = normalizeCharacter(JSON.parse(row.state) as CharState);
  applyEnergy(st);
  return { id: row.id, version: row.version, st };
}
async function saveChar(db: Db, char: { id: number; version: number; st: CharState }) {
  // Audit Fix Batch 1: a 0-row update (version conflict / hero deleted or
  // reset mid-action) must fail loudly instead of silently dropping the save
  // while ledger rows from the same action persist.
  const updated = await db.update(schema.characters)
    .set({ state: JSON.stringify(char.st), name: char.st.name, version: char.version + 1, updatedAt: new Date() })
    .where(and(eq(schema.characters.id, char.id), eq(schema.characters.version, char.version)))
    .returning({ id: schema.characters.id });
  if (updated.length !== 1) {
    throw new Error("Your hero changed while saving (save conflict). Please retry — nothing was overwritten.");
  }
  char.version += 1;
}
function applyEnergy(st: CharState) {
  const now = Date.now();
  const gained = Math.floor((now - st.lastEnergyAt) / 20_000); // 1 energy / 20s
  if (gained > 0) {
    st.energy = Math.min(st.maxEnergy, st.energy + gained);
    st.lastEnergyAt = now;
  }
}
function spendEnergy(st: CharState, cost: number): string | null {
  applyEnergy(st);
  if (st.energy < cost) {
    return `You are out of energy (${st.energy}/${st.maxEnergy}). Eat food, rest at the village inn, or wait — energy returns 1 every 20 seconds.`;
  }
  st.energy -= cost;
  return null;
}
async function audit(db: Db, accountId: number | null, action: string, detail: string, targetAccountId?: number | null) {
  await db.insert(schema.auditLog).values({ accountId, action, detail, targetAccountId: targetAccountId ?? null });
}
async function securityEvent(db: Db, accountId: number | null, kind: string, detail: string) {
  await db.insert(schema.securityEvents).values({ accountId, kind, detail: detail.slice(0, 300) }).catch(() => undefined);
}
function bump(st: CharState, counter: string, by = 1) {
  st.counters[counter] = (st.counters[counter] ?? 0) + by;
}
function give(st: CharState, item: string, qty = 1) {
  st.inventory[item] = (st.inventory[item] ?? 0) + qty;
}
function take(st: CharState, item: string, qty = 1): boolean {
  if ((st.inventory[item] ?? 0) < qty) return false;
  st.inventory[item] = (st.inventory[item] ?? 0) - qty;
  if (st.inventory[item] === 0) delete st.inventory[item];
  clearEquipmentIfGone(st, item);
  return true;
}
function clearEquipmentIfGone(st: CharState, item: string) {
  if ((st.inventory[item] ?? 0) < 1) {
    for (const [slot, equipped] of Object.entries(st.equipment)) {
      if (equipped === item) delete st.equipment[slot];
    }
  }
}
function gainXp(st: CharState, skill: string, xp: number): string {
  const before = levelForXp(st.skills[skill] ?? 0);
  st.skills[skill] = (st.skills[skill] ?? 0) + xp;
  const after = levelForXp(st.skills[skill] ?? 0);
  if (after > before) {
    st.maxHp = 100 + (levelForXp(st.skills.combat ?? 0) - 1) * 10;
    st.maxEnergy = 100 + (totalLevel(st) - 9) * 2;
    return ` 🎉 ${skill} level ${after}!`;
  }
  return "";
}
// Single gateway for every SNOW GOLD movement: refuses negative balances and
// writes a ledger row with the resulting balance for every transaction.
async function gainGold(db: Db, accountId: number, charId: number, st: CharState, amount: number, note: string): Promise<boolean> {
  if (!Number.isInteger(amount) || st.gold + amount < 0) return false;
  st.gold += amount;
  if (amount > 0) bump(st, "gold_earned", amount);
  await db.insert(schema.ledger).values({
    accountId, characterId: charId, kind: amount >= 0 ? "earn" : "spend",
    amount, balanceAfter: st.gold, note,
  });
  return true;
}


// ---- Phase 6 economy / events / rewards helpers ----
async function getSetting(db: Db, key: string): Promise<string | null> {
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
  return rows[0]?.value ?? null;
}
async function setSetting(db: Db, key: string, value: string) {
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
  if (rows[0]) await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, key));
  else await db.insert(schema.settings).values({ key, value });
}
interface EconomyConfig { feePct: number; rewardPct: number; npcPct: number; npcMinPct: number; npcMaxPct: number; rewardCapGold: number }
async function economyConfig(db: Db): Promise<EconomyConfig> {
  const feeRaw = await getSetting(db, "marketplace_fee_pct");
  const rewardRaw = await getSetting(db, "season_reward_pct");
  const npcRaw = await getSetting(db, "npc_price_pct");
  const fee = feeRaw === null ? NaN : Number(feeRaw);
  const reward = rewardRaw === null ? NaN : Number(rewardRaw);
  const npc = npcRaw === null ? NaN : Number(npcRaw);
  const npcMinRaw = await getSetting(db, "npc_price_min_pct");
  const npcMaxRaw = await getSetting(db, "npc_price_max_pct");
  const capRaw = await getSetting(db, "reward_cap_gold");
  const npcMin = npcMinRaw === null ? NaN : Number(npcMinRaw);
  const npcMax = npcMaxRaw === null ? NaN : Number(npcMaxRaw);
  const cap = capRaw === null ? NaN : Number(capRaw);
  const npcMinPct = Number.isFinite(npcMin) && npcMin > 0 ? Math.max(25, Math.min(200, Math.floor(npcMin))) : 50;
  const npcMaxPct = Number.isFinite(npcMax) && npcMax > 0 ? Math.max(npcMinPct, Math.min(300, Math.floor(npcMax))) : 200;
  const npcBase = Number.isFinite(npc) && npc > 0 ? Math.floor(npc) : 100;
  return {
    feePct: Number.isFinite(fee) && fee >= 0 ? Math.min(25, Math.floor(fee)) : 5,
    rewardPct: Number.isFinite(reward) && reward > 0 ? Math.max(50, Math.min(200, Math.floor(reward))) : 100,
    npcPct: Math.max(npcMinPct, Math.min(npcMaxPct, npcBase)),
    npcMinPct, npcMaxPct,
    rewardCapGold: Number.isFinite(cap) && cap > 0 ? Math.min(100000, Math.floor(cap)) : 10000,
  };
}
async function seasonEventOn(db: Db, eventId: string): Promise<boolean> {
  return (await getSetting(db, `event_${eventId}`)) !== "off";
}
function scaledGold(base: number, cfg: EconomyConfig): number {
  return Math.min(cfg.rewardCapGold, Math.max(1, Math.round(base * cfg.rewardPct / 100)));
}

// ---- Phase 7 admin roles / least-privilege permissions ----
// Legacy "admin" rows are migrated to super_admin; treat any straggler the same.
export const STAFF_ROLES = ["super_admin", "game_admin", "moderator", "economy_manager", "event_manager", "support_agent"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
function staffRole(account: Account): StaffRole | null {
  if (account.role === "admin") return "super_admin";
  return (STAFF_ROLES as readonly string[]).includes(account.role) ? account.role as StaffRole : null;
}
const ALL_STAFF: StaffRole[] = [...STAFF_ROLES];
// Permission -> roles allowed (super_admin always allowed, added implicitly).
const PERMISSIONS: Record<string, StaffRole[]> = {
  overview: ALL_STAFF,
  players_view: ALL_STAFF,
  // Audit Fix Batch 1: player detail (inventory/claims/history) is limited
  // to moderation/support roles; ledger rows inside it need economy_view.
  player_detail: ["game_admin", "moderator", "support_agent"],
  moderate: ["game_admin", "moderator"],
  suspend: ["game_admin", "moderator"],
  reset_character: ["game_admin"],
  grant: ["game_admin", "economy_manager"],
  world_config: ["game_admin"],
  maintenance: ["game_admin"],
  economy_config: ["game_admin", "economy_manager"],
  economy_view: ["game_admin", "economy_manager"],
  reverse: ["game_admin", "economy_manager"],
  quests_manage: ["game_admin", "event_manager"],
  events_manage: ["game_admin", "event_manager"],
  cosmetics_manage: ["game_admin", "economy_manager", "event_manager"],
  sponsors_manage: ["game_admin", "economy_manager"],
  commercial_manage: ["game_admin", "economy_manager"],
  reports_manage: ["game_admin", "moderator", "support_agent"],
  chat_moderate: ["game_admin", "moderator"],
  security_view: ["game_admin"],
  backup: ["game_admin"],
  roles_manage: [],
  export: ["game_admin", "economy_manager", "event_manager"],
  beta_manage: [],
  tickets_manage: ["game_admin", "moderator", "support_agent"],
  // Growth Engine least-privilege: analytics read, announcements/invite
  // requests/drafts/ad-spend write, referral abuse review, creator review
  // and creator payout approval are separate permissions.
  growth_view: ["game_admin", "economy_manager", "event_manager"],
  growth_manage: ["game_admin", "event_manager"],
  referral_review: ["game_admin", "moderator"],
  creator_manage: ["game_admin", "economy_manager"],
  // Live Operations least-privilege: dashboard read for all staff, alert
  // acknowledgement for moderation/economy roles, two-person approval
  // decisions and config rollback for Game Administrator (Super Admin
  // implicitly), operations reports for economy/event roles.
  liveops_view: ALL_STAFF,
  alert_ack: ["game_admin", "moderator", "economy_manager"],
  approvals_decide: ["game_admin"],
  ops_reports: ["game_admin", "economy_manager", "event_manager"],
  config_rollback: ["game_admin"],
  // AI Game Master least-privilege: dashboard read for all staff; generating
  // or deciding event proposals needs the event-management roles. The
  // assistant itself is read-only for every player.
  gamemaster_view: ALL_STAFF,
  gamemaster_events: ["game_admin", "event_manager"],
  // Global Beta release gate: all staff may read the gate/feedback summary;
  // recording attestations needs Game Administrator (Super Admin implicit);
  // feedback triage follows support/moderation roles.
  release_gate_view: ALL_STAFF,
  release_gate_manage: ["game_admin"],
  feedback_manage: ["game_admin", "moderator", "support_agent"],
  // Public launch owner-approval checklist: Super Admin (owner) only.
  // Recording approval never enables payments by itself.
  launch_approve: [],
};
function can(role: StaffRole | null, permission: string): boolean {
  if (!role) return false;
  if (role === "super_admin") return true;
  return (PERMISSIONS[permission] ?? []).includes(role);
}
function permissionsOf(role: StaffRole | null): string[] {
  return Object.keys(PERMISSIONS).filter((perm) => can(role, perm));
}
// Audit Fix Batch 1: cross-staff rank checks — a lower role can never act on
// (mute/suspend/reset/grant/inspect) a higher-ranked staff account.
const STAFF_RANK: Record<StaffRole, number> = {
  super_admin: 100, game_admin: 80, economy_manager: 60,
  event_manager: 60, moderator: 50, support_agent: 40,
};
function rankOfRole(role: StaffRole | null): number {
  return role ? STAFF_RANK[role] : 0;
}
function outranks(actor: Account, target: Account): boolean {
  return rankOfRole(staffRole(actor)) > rankOfRole(staffRole(target));
}

// ---- Phase 7 world configuration (settings-backed, applied in gameplay) ----
interface WorldConfig { spawnPct: number; difficultyPct: number; maintenance: boolean; maintenanceMessage: string }
async function worldConfig(db: Db): Promise<WorldConfig> {
  const spawnRaw = await getSetting(db, "resource_spawn_pct");
  const diffRaw = await getSetting(db, "monster_difficulty_pct");
  const spawn = spawnRaw === null ? NaN : Number(spawnRaw);
  const diff = diffRaw === null ? NaN : Number(diffRaw);
  return {
    spawnPct: Number.isFinite(spawn) && spawn > 0 ? Math.max(25, Math.min(400, Math.floor(spawn))) : 100,
    difficultyPct: Number.isFinite(diff) && diff > 0 ? Math.max(25, Math.min(300, Math.floor(diff))) : 100,
    maintenance: (await getSetting(db, "maintenance_mode")) === "on",
    maintenanceMessage: (await getSetting(db, "maintenance_message")) ?? "Christmas Kingdom is briefly closed for maintenance. Please come back soon!",
  };
}
// ---- Phase 8 public beta: controlled rollout ----
// Registration modes: "setup" (no accounts yet — first registrant becomes
// Super Admin), "invite" (default once an admin exists: invite code
// required), "open" (public beta), "closed" (no new accounts). The Super
// Admin switches modes in the command center; public registration never
// opens by itself.
export const BETA_VERSION = "Beta 0.16.0 · Ecosystem 2.0";
export const RELEASE_NOTES = [
  { version: "Ecosystem 2.0 · Beta 0.16.0", date: "2026-12-12", notes: [
    "Player Web Portal (Kingdom Menu → Ecosystem, key O; public section on the landing page): character showcases with achievement collections and player statistics, guild directory with headquarters and rankings, leaderboards, public event calendar, and account security settings — all on your existing account, no duplicate login.",
    "Privacy controls: choose public / members-only / private profile visibility and toggle stats, achievements, guild and social links. Logged-out visitors only ever see profiles you marked public. Export your data as JSON from Ecosystem → Privacy; account deletion stays in Settings.",
    "Guild ecosystem: headquarters showcase, recruitment pages, guild achievements, weekly competitions, guild event scheduling with RSVPs, rankings, and leader/officer management tools (announcement, rules, events).",
    "Creator ecosystem: approved creator profiles and referral codes, gameplay video showcases and creator campaigns (staff-reviewed before they appear), referral analytics, and transparent SNOW GOLD reward records. Sponsorship applications are open in Ecosystem → Sponsors.",
    "Player marketplace: cosmetic trading for SNOW GOLD only, escrowed server-side with verified purchase provenance — earned, membership, season and supporter cosmetics can never be traded. Transaction history, listing reports, staff moderation and the disclosed marketplace fee are in Ecosystem → Market. No real-money cash-out or asset transfers, ever.",
    "Kingdom Plus membership (monthly/annual) stays cosmetic/social and not on sale while payments are disabled; profile customization, cancellation and refund support are in Ecosystem → Plus. Sponsor dashboards show approved sponsors their own campaign reporting.",
    "Owner Business Center (Admin → Ecosystem): active players, registration trends, retention, creator performance, guild and marketplace activity, membership subscriptions, sponsor revenue, verified financial reports, expenses and net profit — verified records only, SNOW GOLD always separate, real-money revenue $0.",
    "Registration stays invite-only; payments stay disabled; existing accounts, heroes and SNOW GOLD are untouched. No gambling, no pay-to-win, no paid infrastructure added.",
  ] },
  { version: "Public launch & revenue operations · Beta 0.15.0", date: "2026-12-12", notes: [
    "Store collections: Eternal Winter, Aurora Nights, Companion, Festive Classics and Founder & Member collections, plus a Gilded Celebration outfit, Aurora Owl companion, Crystal Sleigh appearance and two new SNOW GOLD bundles. Cosmetic only — no pay-to-win, no loot boxes.",
    "Kingdom Plus now lists cosmetic collection bundles with clear benefits, your real-money purchase history (empty — nothing is on sale), and how refunds will work once payments exist.",
    "Owner Business dashboard: revenue split by category (cosmetic / membership / season pass / sponsorship), gross, refunds, payment fees, operating expenses and net profit per currency — SNOW GOLD always separate. Verified records only; real-money revenue is $0.",
    "Launch readiness panel: controlled-launch and payments-launch verdicts from real records, the owner-approval checklist (legal, tax, provider, prices, refund policy, sign-off), and the acquisition funnel from visitors to paying customers.",
    "Payment architecture completed and tested (order ledger, signed-webhook validation, idempotency, refunds, purchase history) but NOT activated: no provider is connected, no prices are set, and nothing can be charged until the owner approves legal/tax arrangements and a provider.",
    "Registration stays invite-only until the release gate passes (verified backup + restore test, 10 real human testers). Existing accounts, heroes and SNOW GOLD are untouched.",
  ] },
  { version: "Global Beta validation · Beta 0.14.0", date: "2026-12-12", notes: [
    "Release freeze: no new gameplay systems. This update adds validation, player feedback and an honest release gate.",
    "Player feedback (Settings → Player feedback): rate gameplay satisfaction, visual quality and performance, report bugs, request features, or tell us about a purchase experience. You can delete your own feedback; staff see aggregates and triage entries, never your password or recovery code.",
    "Staff Release Gate (Admin → Release Gate): READY / CONDITIONAL / BLOCKED computed from real records — integrity, verified backup + restore test, attested human testers, payments, registration mode, mobile/load/recovery evidence, feedback sample, support queues and operating costs. Unknown evidence never counts as a pass.",
    "Global Beta 1.0 is BLOCKED until at least 10 real human testers complete the test plan and a verified backup passes its restore test. Controlled invite-only testing continues; automated accounts never count as human testers.",
    "Registration stays invite-only; payments stay disabled; real-money revenue $0. Existing accounts, heroes and SNOW GOLD are untouched.",
  ] },
  { version: "AI Game Master · Beta 0.13.0", date: "2026-12-12", notes: [
    "Game Master assistant (Kingdom Menu → Game Master, key H): quest guidance, build recommendations, crafting instructions, dungeon preparation, boss strategy, item finder and new-player help — answered from the real game catalogs and your hero's own progress.",
    "Smart NPCs: talk to any kingdom character about quests, tips and their role; dialogue adapts to your level, class and progress. Quest requirements and rewards are unchanged.",
    "Player support assistant explains mechanics and prepares ticket summaries; account, payment and security issues always escalate to a human administrator. Never share your password or recovery code — staff will never ask.",
    "Staff Game Master dashboard: activity trends, quest completion problems, popular areas, boss failure rates, economy anomalies, support trends, event participation and recommendations — all from verified records.",
    "Dynamic event proposals are generated from approved templates using real participation data; nothing goes live without administrator approval, rewards stay capped and once-only, and the assistant can never modify player balances.",
    "Free and private by design: a deterministic in-game engine, no paid AI APIs, no external model service, read-only game context, rate-limited, and fully optional. Registration stays invite-only; payments stay disabled; real-money revenue $0.",
  ] },
  { version: "Kingdom 2.0 · Beta 0.12.0", date: "2026-12-12", notes: [
    "Eight new worlds: Frostfall Capital, Enchanted Christmas Forest, Aurora Highlands, Crystal Caverns, Ancient Snow Temple, Winterfall Citadel, Frozen Dragon Sanctuary and Celestial Ice Palace — 24 new areas, enemies, quests, resources and secrets (total level 24–72).",
    "Six classes with specializations, class abilities, combo combat, enemy attack patterns, boss phases and 9-node talent trees — all earned by playing, never sold.",
    "Dungeons: solo, party and guild dungeons on Normal/Heroic/Mythic with fair damage-share loot and a rotating weekly challenge.",
    "Companions and mounts now progress; advanced appearance (skin, hair style, accessory, aura, cape), titles and mastery tiers.",
    "Social: guild progression and headquarters, weekly guild missions, direct player trading with dual confirmation, party finder, friend activity and weekly community competitions.",
    "Endgame: seasonal raid bosses in the new worlds, expanded leaderboards, rare earnable cosmetics and high-level crafting. Existing heroes, progress and SNOW GOLD are untouched; registration stays invite-only and payments stay disabled.",
  ] },
  { version: "Live Operations · Beta 0.11.0", date: "2026-12-12", notes: [
    "Live Operations command tab: real-time online players and sessions, registrations, server/database health, API response times, error monitoring, economy and revenue/expense overview — all from verified records.",
    "Risk alerts with evidence (abnormal transactions, automated farming, duplicate rewards, marketplace manipulation, referral abuse, suspicious movement, backup health) and staff acknowledgement; no automatic punishment.",
    "Two-person approval for sensitive staff actions when at least two staff accounts exist, config snapshots with safe rollback, and daily/weekly operations reports generated from real records.",
    "Event management: seasonal campaigns, boss competitions, guild tournaments and daily/weekly challenges with badge/cosmetic rewards and participation analytics.",
    "Player support: account recovery, purchase dispute, refund request and moderation appeal categories with priority, assignment, internal notes and SLA tracking.",
    "Registration stays invite-only; payments stay disabled; real-money revenue $0.",
  ] },
  { version: "Global Launch & Marketing · Beta 0.10.0", date: "2026-12-12", notes: [
    "Brand identity refresh on the landing page: kingdom crest, live-renderer region preview, launch events with published rules, searchable quest/world guides and the official Discord channel structure.",
    "Launch events (celebration, welcome rewards, community boss challenge, guild competition, seasonal collection, creator showcase) activate only when staff switch them on; celebration/welcome gifts pay SNOW GOLD once per account.",
    "Marketing command center: 60-item content library (30 launch posts, 10 short-video scripts, 10 highlights, 5 announcements, 5 developer updates) with owner approval — nothing is ever posted automatically.",
    "Launch analytics: anonymous landing-visitor counts (no trackers, no third-party analytics), registration conversion, official social links and the final launch checklist.",
    "Registration stays invite-only; payments stay disabled; real-money revenue $0.",
  ] },
  { version: "Growth Engine · Beta 0.9.0", date: "2026-12-12", notes: [
    "Public landing page for visitors with honest invite-only beta status, invite requests and referral-code entry.",
    "Referral program: unique code per player, verified SNOW GOLD milestone rewards, monthly cap, anti-abuse review — a referral code never replaces a beta invite.",
    "Community hub: scheduled announcements, event calendar, guild recruitment board with join requests, player profiles with optional social links.",
    "Retention: fair daily streaks (one freeze per week, capped bonus), weekly challenges, guild missions, returning-player welcome-back reward.",
    "Creator program with application, staff review, verified tracking and sponsorship disclosure; creator bonuses pay only after staff approval.",
    "Registration stays invite-only; payments stay disabled; real-money revenue $0.",
  ] },
  { version: "Commercial Launch · Beta", date: "2026-12-12", notes: [
    "Premium onboarding with guided tutorial steps and starter-quest goals.",
    "Kingdom Membership and Eternal Winter Season Pass architecture — cosmetic/social only, not yet on sale, payments disabled, revenue $0.",
    "Expanded SNOW GOLD cosmetic store: weapon skins, emotes, profile themes and town decorations with purchase confirmation.",
    "Sponsors are shown only with an approved agreement flag; business dashboard reports verified records only.",
  ] },
  { version: "Beta 0.8.0 · Phase 8", date: "2026-12-12", notes: [
    "Controlled public beta: invite-code registration, terms/privacy/community rules, bug reporting and player support tickets.",
    "Public status page with maintenance notices and release notes.",
    "Security audit fixes: merchant price arbitrage closed, session caps, auth rate limiting hardened, reserved hero names, CSV export hardening.",
  ] },
  { version: "Phase 7", date: "2026-12-12", notes: ["Admin command center: 13 sections, six least-privilege staff roles, backups with isolated restore tests, CSV/JSON exports."] },
  { version: "Phase 6", date: "2026-12-12", notes: ["SNOW GOLD economy engine, seven seasonal events, cosmetic store (in-game coin only), sponsorship tracking."] },
  { version: "Phase 5", date: "2026-12-12", notes: ["Six worlds / 30 zones, 132 quests, arena duels and trials, cooperative workshop projects and deliveries."] },
  { version: "Phase 4", date: "2026-12-12", notes: ["Real multiplayer: presence, chat channels, friends, parties, guilds, cooperative bosses."] },
];
type BetaMode = "setup" | "invite" | "open" | "closed";
async function betaMode(db: Db): Promise<BetaMode> {
  const accounts = await db.select().from(schema.accounts).limit(1);
  if (accounts.length === 0) return "setup";
  const raw = await getSetting(db, "beta_mode");
  return raw === "open" || raw === "closed" || raw === "invite" ? raw : "invite";
}
async function betaStatus(db: Db) {
  const wcfg = await worldConfig(db);
  const online = await onlineMap(db);
  const accounts = await db.select().from(schema.accounts);
  return {
    version: BETA_VERSION,
    mode: await betaMode(db),
    maintenance: wcfg.maintenance,
    maintenanceMessage: wcfg.maintenanceMessage,
    announcement: (await getSetting(db, "beta_announcement")) ?? "",
    onlineNow: online.size,
    registeredAccounts: accounts.length,
    serverTime: new Date().toISOString(),
    releaseNotes: RELEASE_NOTES,
    payments: "Payments are not enabled and nothing is on sale for real money. Cosmetics cost SNOW GOLD earned in-game; membership and season pass are architecture only; real-money revenue is $0.",
  };
}
function newInviteCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]);
  return `CK-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}
const normalizeInvite = (code: string) => code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
// Reserved names: NPCs / system senders can never be impersonated by heroes
// or guilds (Phase 8). Existing heroes keep their names.
const RESERVED_NAMES = new Set([
  "santa", "santa claus", "admin", "administrator", "moderator", "system",
  "christmas kingdom", "support", "staff", "frost queen", "merry the merchant",
  // Audit Fix Batch 1: staff / owner / project impersonation names.
  "owner", "super admin", "game admin", "game master", "official",
  "christmas kingdom official", "kingdom staff", "kingdom admin",
  "developer", "dev team", "prasad", "prasad reddy", "nimmakayala prasad",
  "security", "helpdesk", "root",
]);
function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9 '\-]*$/.test(trimmed)) {
    return "Names use letters, numbers, spaces, apostrophes and hyphens only.";
  }
  const lower = trimmed.toLowerCase();
  if (RESERVED_NAMES.has(lower) || NPCS.some((n) => n.name.toLowerCase() === lower)
    || reservedUsernameProblem(lower.replace(/[\s'\-]+/g, "_")) !== null) {
    return "That name is reserved for a kingdom character. Pick another.";
  }
  return null;
}

// Merged catalogs: built-in content + admin overrides (settings JSON) +
// admin-created rows. Overrides: quest_override_<id> / achievement_override_<id>
// {gold?, xp?, target?, active?}; npc_config_<id> {name?, line?, enabled?}.
async function jsonSetting(db: Db, key: string): Promise<Record<string, unknown> | null> {
  const raw = await getSetting(db, key);
  if (!raw) return null;
  try { const v = JSON.parse(raw) as unknown; return v && typeof v === "object" ? v as Record<string, unknown> : null; }
  catch { return null; }
}
async function mergedQuests(db: Db): Promise<(QuestDef & { custom: boolean; active: boolean })[]> {
  const settingRows = await db.select().from(schema.settings);
  const overrides = new Map<string, Record<string, unknown>>();
  for (const r of settingRows) {
    if (!r.key.startsWith("quest_override_")) continue;
    try { overrides.set(r.key.slice(15), JSON.parse(r.value) as Record<string, unknown>); } catch { /* ignore bad row */ }
  }
  const num = (v: unknown, fallback: number) => typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : fallback;
  const builtIn = QUESTS.map((q) => {
    const o = overrides.get(q.id);
    if (!o) return { ...q, custom: false, active: true };
    return { ...q, gold: num(o.gold, q.gold), xp: num(o.xp, q.xp), target: Math.max(1, num(o.target, q.target)),
      custom: false, active: o.active !== false };
  });
  const customRows = await db.select().from(schema.customQuests);
  const custom = customRows.map((c) => ({
    id: c.id, name: c.name, category: c.category, desc: c.description, counter: c.counter,
    target: c.target, skill: c.skill as typeof QUESTS[number]["skill"], xp: c.xp, gold: c.gold,
    difficulty: "Admin", region: c.region, prereq: undefined, repeat: undefined, custom: true, active: c.active === 1,
  }));
  return [...builtIn, ...custom];
}
async function mergedAchievements(db: Db) {
  const settingRows = await db.select().from(schema.settings);
  const overrides = new Map<string, Record<string, unknown>>();
  for (const r of settingRows) {
    if (!r.key.startsWith("achievement_override_")) continue;
    try { overrides.set(r.key.slice(21), JSON.parse(r.value) as Record<string, unknown>); } catch { /* ignore */ }
  }
  return ACHIEVEMENTS.map((a) => {
    const o = overrides.get(a.id);
    if (!o) return { ...a, active: true };
    const num = (v: unknown, fallback: number) => typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : fallback;
    return { ...a, rewardGold: num(o.rewardGold, a.rewardGold), target: Math.max(1, num(o.target, a.target)), active: o.active !== false };
  });
}
async function mergedCosmetics(db: Db): Promise<(CosmeticDef & { custom: boolean; available: boolean })[]> {
  const rows = await db.select().from(schema.customCosmetics);
  const custom = rows.map((c) => ({
    id: c.id, name: c.name, icon: c.icon, category: c.category as typeof COSMETICS[number]["category"],
    price: c.priceGold, desc: c.description, custom: true, available: c.available === 1,
  }));
  return [...COSMETICS.map((c) => ({ ...c, custom: false, available: true })), ...custom];
}
async function mergedNpcs(db: Db) {
  const settingRows = await db.select().from(schema.settings);
  const configs = new Map<string, Record<string, unknown>>();
  for (const r of settingRows) {
    if (!r.key.startsWith("npc_config_")) continue;
    try { configs.set(r.key.slice(11), JSON.parse(r.value) as Record<string, unknown>); } catch { /* ignore */ }
  }
  return NPCS.map((n) => {
    const c = configs.get(n.id);
    if (!c) return { ...n, enabled: true };
    return { ...n,
      name: typeof c.name === "string" && c.name ? c.name : n.name,
      line: typeof c.line === "string" && c.line ? c.line : n.line,
      enabled: c.enabled !== false };
  }).filter((n) => n.enabled);
}
// Once-only reward gate: unique (account, claim_key) row inserted BEFORE the
// payout is applied by the caller; duplicate/concurrent claims lose here.
// All actions are also serialized by exclusive(), so check-then-insert is safe.
async function claimOnce(db: Db, accountId: number, key: string, kind: string, detail: string, gold: number): Promise<boolean> {
  const prior = await db.select().from(schema.rewardClaims)
    .where(and(eq(schema.rewardClaims.accountId, accountId), eq(schema.rewardClaims.claimKey, key))).limit(1);
  if (prior[0]) return false;
  try {
    await db.insert(schema.rewardClaims).values({ accountId, claimKey: key, kind, detail, gold });
  } catch { return false; }
  return true;
}
function awardBadge(st: CharState, badgeId: string): string {
  if (st.badges.includes(badgeId)) return "";
  st.badges.push(badgeId);
  const b = EVENT_BADGES.find((x) => x.id === badgeId);
  return b ? ` 🏅 Badge earned: ${b.icon} ${b.name}!` : "";
}
function grantCosmetic(st: CharState, cosmeticId: string): string {
  if (st.cosmetics.includes(cosmeticId)) return "";
  st.cosmetics.push(cosmeticId);
  const c = COSMETICS.find((x) => x.id === cosmeticId);
  return c ? ` 🎀 Cosmetic unlocked: ${c.icon} ${c.name} (equip it in Shop → Cosmetics)!` : "";
}
// ---- Commercial launch helpers (no migration: settings + character JSON) ----
async function loadExpenses(db: Db): Promise<OperatingExpense[]> {
  return parseExpenses(await getSetting(db, "commercial_expenses"));
}
async function saveExpenses(db: Db, expenses: OperatingExpense[]) {
  await setSetting(db, "commercial_expenses", JSON.stringify(expenses.slice(0, 200)));
}
// ---- Public launch & revenue ops helpers (Beta 0.15.0, settings JSON) ----
async function loadPaymentLedger(db: Db) {
  return parsePaymentLedger(await getSetting(db, "payment_ledger"));
}
async function loadOwnerApproval(db: Db) {
  return parseOwnerApproval(await getSetting(db, "owner_approval"));
}
function grantProductCosmetics(st: CharState, productId: string): string {
  const product = productById(productId);
  if (!product) return "";
  let msg = "";
  for (const id of product.grantsCosmetics) msg += grantCosmetic(st, id);
  if (product.grantsBadge) msg += awardBadge(st, product.grantsBadge);
  return msg;
}

// ---- Growth Engine helpers (no migration: settings JSON + character JSON) ----
// All growth mutations run inside exclusive() (guard/register/login queues),
// so load-modify-save of the single settings row cannot race.
const GROWTH_SETTING_KEY = "growth_state_v1";
async function loadGrowth(db: Db): Promise<GrowthState> {
  return parseGrowthState(await getSetting(db, GROWTH_SETTING_KEY));
}
async function saveGrowth(db: Db, state: GrowthState) {
  // Bounded growth: prune stale invite requests (180d) and old drafts.
  const cutoff = Date.now() - 180 * 24 * 3600_000;
  state.inviteRequests = state.inviteRequests
    .filter((r) => r.at >= cutoff || r.status === "pending").slice(-500);
  state.socialDrafts = state.socialDrafts.slice(-100);
  state.guildJoinRequests = state.guildJoinRequests
    .filter((r) => r.status === "pending" || Date.now() - r.at < 30 * 24 * 3600_000).slice(-300);
  state.announcements = state.announcements.slice(-50);
  await setSetting(db, GROWTH_SETTING_KEY, JSON.stringify(state));
}
function newGrowthId(prefix: string): string {
  return `${prefix}_${randomHex(6)}`;
}

// ---- Global Launch & Marketing helpers (no migration: settings JSON) ----
// Content drafts, launch-event windows, official social links, anonymous
// landing-visitor counters and the final-check checklist live under one
// settings key; payouts reuse reward_claims + ledger. Nothing publishes
// externally — approval here only marks a draft ready for manual posting.
const LAUNCH_SETTING_KEY = "launch_state_v1";
async function loadLaunch(db: Db): Promise<LaunchState> {
  return parseLaunchState(await getSetting(db, LAUNCH_SETTING_KEY));
}
async function saveLaunch(db: Db, state: LaunchState) {
  await setSetting(db, LAUNCH_SETTING_KEY, JSON.stringify(pruneLaunchState(state, Date.now())));
}
/** Public launch surface: brand, events with live status, official links
 *  (only ones staff actually set), Discord channel structure. */
function publicLaunch(state: LaunchState, claimedKeys: Set<string> | null) {
  const now = Date.now();
  return {
    brand: { name: BRAND.name, subtitle: BRAND.subtitle, tagline: BRAND.tagline, promise: BRAND.promise },
    events: LAUNCH_EVENTS.map((def) => {
      const cfg = state.events[def.id];
      return {
        ...def,
        live: launchEventLive(state, def.id, now),
        active: cfg?.active ?? false,
        startsAt: cfg?.startsAt ? new Date(cfg.startsAt).toISOString() : null,
        endsAt: cfg?.endsAt ? new Date(cfg.endsAt).toISOString() : null,
        claimed: claimedKeys ? claimedKeys.has(`launch:${def.id}`) : false,
      };
    }),
    links: state.links,
    discordChannels: DISCORD_CHANNELS,
    discordModeration: DISCORD_MODERATION,
  };
}
// ---- Live Operations helpers (no migration: settings JSON) ----
// Approvals, alert acknowledgements, ticket triage meta, event meta, config
// snapshots and generated operations reports live under one settings key.
// All mutations run inside exclusive(), so load-modify-save cannot race.
const LIVEOPS_SETTING_KEY = "liveops_state_v1";
async function loadLiveOps(db: Db): Promise<LiveOpsState> {
  return parseLiveOpsState(await getSetting(db, LIVEOPS_SETTING_KEY));
}
async function saveLiveOps(db: Db, state: LiveOpsState) {
  await setSetting(db, LIVEOPS_SETTING_KEY,
    JSON.stringify(pruneLiveOpsState(state, Date.now())));
}
// ---- AI Game Master helpers (Beta 0.13.0, no migration: settings JSON) ----
// Proposals, the recommendation log and usage counters live under one
// settings key. The engine (gamemaster.ts) is pure and read-only; this
// layer owns persistence, permission checks and the human-approval gate.
// All mutations run inside exclusive(), so load-modify-save cannot race.
const GM_SETTING_KEY = "gamemaster_state_v1";
async function loadGm(db: Db): Promise<GmState> {
  return parseGmState(await getSetting(db, GM_SETTING_KEY));
}
async function saveGm(db: Db, state: GmState) {
  await setSetting(db, GM_SETTING_KEY, JSON.stringify(pruneGmState(state)));
}
function gmLog(state: GmState, accountId: number, kind: string, intent: string, summary: string) {
  state.log.push({
    at: Date.now(), accountId, kind, intent,
    summary: redactSecrets(summary).slice(0, 240),
  });
}
// ---- Global Beta release gate helpers (Beta 0.14.0, no migration) ----
// Feedback + staff attestations live in one bounded settings JSON key.
// The gate itself is computed from real rows every time it is read; no
// stored "READY" flag exists to go stale or be flipped without evidence.
const RELEASE_GATE_SETTING_KEY = "release_gate_state_v1";
async function loadReleaseGate(db: Db): Promise<ReleaseGateState> {
  return parseReleaseGateState(await getSetting(db, RELEASE_GATE_SETTING_KEY));
}
async function saveReleaseGate(db: Db, state: ReleaseGateState) {
  await setSetting(db, RELEASE_GATE_SETTING_KEY,
    JSON.stringify(pruneReleaseGateState(state)));
}
async function releaseGatePayload(db: Db, role: StaffRole) {
  const now = Date.now();
  const state = await loadReleaseGate(db);
  const integrity = await integrityReport(db);
  const accountRows = await db.select().from(schema.accounts);
  const charRows = await db.select().from(schema.characters);
  const backupRows = await db.select().from(schema.backupRecords)
    .orderBy(desc(schema.backupRecords.id));
  const ticketRows = await db.select().from(schema.supportTickets);
  const reportRows = await db.select().from(schema.playerReports);
  const ledgerRows = await db.select().from(schema.ledger);
  const claimRows = await db.select().from(schema.rewardClaims);
  const marketRows = await db.select().from(schema.marketTransactions);
  const purchaseRows = await db.select().from(schema.purchases);
  const sessionRows = await db.select().from(schema.sessions);
  const securityRows = await db.select().from(schema.securityEvents)
    .orderBy(desc(schema.securityEvents.id)).limit(500);
  const sponsorRows = await db.select().from(schema.sponsorships);
  const paymentRows = (await db.select().from(schema.sponsorPayments))
    .filter((pp) => sponsorRows.some((sp) => sp.id === pp.sponsorId));
  const expenses = await loadExpenses(db);
  const balances = charRows.map((c) =>
    normalizeCharacter(JSON.parse(c.state) as CharState).gold);
  const circulation = balances.reduce((s, v) => s + v, 0);
  const since7 = now - 7 * 24 * 3600_000;
  const earned7 = ledgerRows.filter((l) => l.amount > 0 && l.createdAt.getTime() >= since7)
    .reduce((s, l) => s + l.amount, 0);
  const spent7 = ledgerRows.filter((l) => l.amount < 0 && l.createdAt.getTime() >= since7)
    .reduce((s, l) => s - l.amount, 0);
  const claimKeys = new Map<string, number>();
  for (const cl of claimRows) {
    const k = `${cl.accountId}:${cl.claimKey}`;
    claimKeys.set(k, (claimKeys.get(k) ?? 0) + 1);
  }
  const feedbackSummary = summarizeFeedback(state.feedback);
  const att = state.attestations;
  const gate = evaluateGate({
    integrityHealthy: integrity.healthy,
    integrityDetail: integrity.checks.filter((ch) => !ch.ok)
      .map((ch) => `${ch.check}: ${ch.detail}`).join("; ")
      || `All ${integrity.checks.length} integrity checks pass (ledger reconciles, claims unique, no orphans/negative balances).`,
    betaMode: await betaMode(db),
    paymentsEnabled: PAYMENTS_ENABLED,
    verifiedBackup: backupRows.some((b) => b.verified === 1),
    restoreTested: backupRows.some((b) => b.verified === 1 && b.restoreTestedAt !== null
      && /pass|ok|success/i.test(b.restoreResult)),
    humanTesters: att.human_testers?.done ? att.human_testers.count : null,
    mobilePlaytest: att.mobile_playtest?.done === true,
    loadTest: att.load_test?.done === true,
    recoveryDrill: att.recovery_drill?.done === true,
    operatingCostsReviewed: att.operating_costs_reviewed?.done === true,
    expenseRows: expenses.length,
    feedbackUniquePlayers: feedbackSummary.uniquePlayers,
    openTickets: ticketRows.filter((t) => t.status === "open" || t.status === "in_progress").length,
    openReports: reportRows.filter((r) => r.status === "open").length,
    superAdmins: accountRows.filter((a) => staffRole(a) === "super_admin").length,
    staffAccounts: accountRows.filter((a) => staffRole(a) !== null).length,
    accounts: accountRows.length,
    heroes: charRows.length,
  });
  const revenueByCurrency: Record<string, number> = {};
  for (const pp of paymentRows) {
    revenueByCurrency[pp.currency] = (revenueByCurrency[pp.currency] ?? 0) + pp.amountMinor;
  }
  const expensesByCurrency: Record<string, number> = {};
  const expensesByCategory: Record<string, number> = {};
  for (const e of expenses) {
    expensesByCurrency[e.currency] = (expensesByCurrency[e.currency] ?? 0) + e.amountMinor;
    expensesByCategory[e.category] = (expensesByCategory[e.category] ?? 0) + e.amountMinor;
  }
  const security7d: Record<string, number> = {};
  for (const e of securityRows) {
    if (now - e.createdAt.getTime() < 7 * 24 * 3600_000) {
      security7d[e.kind] = (security7d[e.kind] ?? 0) + 1;
    }
  }
  const canManage = can(role, "release_gate_manage");
  const canFeedback = can(role, "feedback_manage");
  return {
    version: BETA_VERSION,
    gate,
    attestations: ATTESTATION_IDS.map((id) => {
      const a = att[id];
      return {
        id, label: ATTESTATION_LABELS[id],
        done: a?.done === true,
        count: a?.count ?? null,
        note: a?.note ?? "",
        byName: a?.byName ?? "",
        at: a?.at ? new Date(a.at).toISOString() : null,
      };
    }),
    canManage, canFeedback,
    feedback: {
      summary: feedbackSummary,
      categoryLabels: FEEDBACK_CATEGORY_LABELS,
      // Staff triage list (newest first). No credentials, no contact data;
      // hero name only so staff can follow up in-game.
      entries: canFeedback
        ? [...state.feedback].sort((a, b) => b.at - a.at).slice(0, 100)
          .map((e) => ({ ...e, at: new Date(e.at).toISOString(),
            updatedAt: new Date(e.updatedAt).toISOString() }))
        : [],
    },
    economy: {
      circulation, heroes: charRows.length,
      earnedTotal: ledgerRows.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0),
      spentTotal: ledgerRows.filter((l) => l.amount < 0).reduce((s, l) => s - l.amount, 0),
      earned7, spent7, net7: earned7 - spent7,
      inflation7dPct: circulation > 0
        ? Math.round(((earned7 - spent7) / circulation) * 1000) / 10 : 0,
      ledgerRows: ledgerRows.length,
      duplicateClaimKeys: [...claimKeys.values()].filter((n) => n > 1).length,
      claims: claimRows.length,
      marketCompleted: marketRows.filter((t) => t.status === "completed").length,
      marketReversed: marketRows.filter((t) => t.status === "reversed").length,
      marketVolume: marketRows.filter((t) => t.status === "completed")
        .reduce((s, t) => s + t.price, 0),
      marketFeesBurned: marketRows.filter((t) => t.status === "completed")
        .reduce((s, t) => s + t.fee, 0),
      purchasesCompleted: purchaseRows.filter((pp) => pp.status === "completed").length,
      purchasesReversed: purchaseRows.filter((pp) => pp.status === "reversed").length,
      purchaseGold: purchaseRows.filter((pp) => pp.status === "completed")
        .reduce((s, pp) => s + pp.priceGold, 0),
    },
    security: {
      betaMode: await betaMode(db),
      paymentsEnabled: PAYMENTS_ENABLED,
      staffAccounts: accountRows.filter((a) => staffRole(a) !== null).length,
      superAdmins: accountRows.filter((a) => staffRole(a) === "super_admin").length,
      activeSessions: sessionRows.filter((s) => s.expiresAt.getTime() > now).length,
      expiredSessions: sessionRows.filter((s) => s.expiresAt.getTime() <= now).length,
      events7d: security7d,
      backups: backupRows.length,
      verifiedBackups: backupRows.filter((b) => b.verified === 1).length,
      latestBackupAt: backupRows[0]?.createdAt.toISOString() ?? null,
    },
    costs: {
      revenue: Object.entries(revenueByCurrency)
        .map(([currency, minor]) => ({ currency, amount: minor / 100 })),
      expenses: Object.entries(expensesByCurrency)
        .map(([currency, minor]) => ({ currency, amount: minor / 100 })),
      expensesByCategory,
      expenseRows: expenses.length,
      paymentFees: 0,
      note: paymentRows.length === 0 && expenses.length === 0
        ? "Verified revenue $0 and no expenses recorded yet. Recorded $0 expenses do not prove hosting/domain/support are free — record real bills in Admin → Business."
        : "Revenue is verified sponsorship payments only; payment fees are $0 while no provider is connected. Net profit is revenue minus recorded expenses per currency (Admin → Business).",
    },
    integrity,
    api: apiMetrics(),
  };
}
// Common-answer cache (process-local, bounded, 5-minute TTL). The key is a
// context fingerprint, so a cached answer is only reused when the hero
// context it was computed from is unchanged. Deterministic fallback: a
// cache miss simply recomputes the same answer from the catalogs.
const gmCache = new Map<string, { answer: GmAnswer; at: number }>();
function gmCachedAnswer(key: string): GmAnswer | null {
  const hit = gmCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > 5 * 60_000) { gmCache.delete(key); return null; }
  return hit.answer;
}
function gmStoreAnswer(key: string, answer: GmAnswer) {
  if (gmCache.size >= 200) {
    const oldest = gmCache.keys().next().value;
    if (oldest !== undefined) gmCache.delete(oldest);
  }
  gmCache.set(key, { answer, at: Date.now() });
}
/** Staff dashboard payload: verified rows only, no credentials, no chat text. */
async function gmDashboardPayload(db: Db, state: GmState) {
  const accountRows = await db.select().from(schema.accounts);
  const charRows = await db.select().from(schema.characters);
  const presenceRows = await db.select().from(schema.presence);
  const ledgerRows = await db.select().from(schema.ledger);
  const claimRows = await db.select().from(schema.rewardClaims);
  const ticketRows = await db.select().from(schema.supportTickets);
  const bossRows = await db.select().from(schema.bossEncounters);
  const customRows = await db.select().from(schema.customEvents);
  const dashboard = buildGmDashboard({
    now: Date.now(),
    accounts: accountRows.map((a) => ({
      id: a.id, createdAt: a.createdAt.getTime(),
      lastLoginAt: a.lastLoginAt?.getTime() ?? null,
    })),
    heroes: charRows.map((row) => ({
      accountId: row.accountId,
      st: normalizeCharacter(JSON.parse(row.state) as CharState),
    })),
    presence: presenceRows.map((pr) => ({
      accountId: pr.accountId, world: pr.world, updatedAt: pr.updatedAt.getTime(),
    })),
    ledger: ledgerRows.map((l) => ({
      accountId: l.accountId, amount: l.amount, note: l.note, at: l.createdAt.getTime(),
    })),
    claims: claimRows.map((c) => ({
      accountId: c.accountId, claimKey: c.claimKey, kind: c.kind,
      gold: c.gold, at: c.createdAt.getTime(),
    })),
    tickets: ticketRows.map((t) => ({
      category: t.category, status: t.status, at: t.createdAt.getTime(),
    })),
    bossEncounters: bossRows.map((b) => ({
      bossId: b.bossId, status: b.status, startedAt: b.startedAt.getTime(),
    })),
    customEvents: customRows.map((e) => ({ id: e.id, name: e.name, active: e.active === 1 })),
    quests: (await mergedQuests(db)).filter((q) => q.active),
  });
  return {
    dashboard,
    proposals: [...state.proposals].reverse(),
    templates: EVENT_TEMPLATES.map((t) => ({
      id: t.id, name: t.name, icon: t.icon, counter: t.counter,
      baseTarget: t.baseTarget, baseGold: t.baseGold, days: t.days,
    })),
    log: [...state.log].reverse().slice(0, 30)
      .map((e) => ({ ...e, at: new Date(e.at).toISOString() })),
    stats: state.stats,
  };
}
// In-memory API metrics for the Live Ops dashboard: per-action response-time
// samples (bounded) and the latest unhandled errors. Process-local by
// design — they reset on restart and are labelled as such; durable error
// history lives in security_events (kind action_error).
const apiSamples = new Map<string, number[]>();
const apiErrors: { action: string; message: string; at: number }[] = [];
let apiStartedAt = Date.now();
function recordApiSample(action: string, ms: number) {
  const arr = apiSamples.get(action) ?? [];
  arr.push(Math.round(ms));
  if (arr.length > 200) arr.splice(0, arr.length - 200);
  apiSamples.set(action, arr);
}
function recordApiError(action: string, message: string) {
  apiErrors.unshift({ action, message: message.slice(0, 300), at: Date.now() });
  if (apiErrors.length > 50) apiErrors.length = 50;
}
function apiMetrics() {
  const perAction = [...apiSamples.entries()].map(([action, samples]) => ({
    action, ...timingStats(samples),
  })).sort((a, b) => b.count - a.count);
  const all = [...apiSamples.values()].flat();
  return {
    since: new Date(apiStartedAt).toISOString(),
    note: "Measured in this server process since it started (resets on restart). Durable error history is in security events.",
    overall: timingStats(all),
    perAction: perAction.slice(0, 25),
    recentErrors: apiErrors.slice(0, 20).map((e) => ({
      action: e.action, message: e.message, at: new Date(e.at).toISOString(),
    })),
  };
}

/** Ensure the account has a unique referral code (generated once, stored). */
function ensureReferralCode(state: GrowthState, accountId: number): string {
  const existing = state.codes[String(accountId)];
  if (existing) return existing;
  const taken = new Set(Object.values(state.codes));
  let code = referralCodeFromBytes(crypto.getRandomValues(new Uint8Array(8)));
  while (taken.has(code)) code = referralCodeFromBytes(crypto.getRandomValues(new Uint8Array(8)));
  state.codes[String(accountId)] = code;
  return code;
}
function referrerIdForCode(state: GrowthState, code: string): number | null {
  for (const [id, c] of Object.entries(state.codes)) {
    if (c === code) return Number(id);
  }
  return null;
}
/** Server-verified facts about a referred hero for milestone checks. */
async function referredFacts(db: Db, referredAccountId: number): Promise<ReferredFacts> {
  const char = await loadChar(db, referredAccountId);
  if (!char) return { heroExists: false, tutorialComplete: false, totalLevel: 0, guildJoined: false };
  const st = char.st;
  const guild = await guildOf(db, referredAccountId);
  return {
    heroExists: true,
    tutorialComplete: st.commercial.onboarding.completedAt !== null
      || ONBOARDING_STEPS.every((s) => st.commercial.onboarding.claimedSteps.includes(s.id)),
    totalLevel: totalLevel(st),
    guildJoined: guild !== null || (st.counters.guild_joined ?? 0) > 0,
  };
}
/** Start (or roll over) the hero's weekly challenge baselines. The week
 *  starts at first login / first growth action that week; progress counts
 *  from that snapshot and the UI says so plainly. */
function ensureWeeklySnapshot(st: CharState, now: number): boolean {
  const week = isoWeekKey(now);
  if (st.growth.weeklyWeek === week) return false;
  const counters = new Set<string>();
  for (const c of weeklyChallengesFor(week)) counters.add(c.counter);
  counters.add(guildMissionFor(week).counter);
  st.growth.weeklyWeek = week;
  st.growth.weeklyBaselines = Object.fromEntries(
    [...counters].map((c) => [c, st.counters[c] ?? 0]));
  st.growth.weeklyClaimed = [];
  return true;
}
function weeklyProgress(st: CharState, counter: string): number {
  if (st.growth.weeklyWeek !== isoWeekKey(Date.now())) return 0;
  return Math.max(0, (st.counters[counter] ?? 0) - (st.growth.weeklyBaselines[counter] ?? 0));
}
/** Community calendar from real event data only (custom events, season
 *  events, weekly/daily resets, community goals, boss encounters). */
async function communityCalendar(db: Db) {
  const now = Date.now();
  const customRows = await db.select().from(schema.customEvents);
  const bossRows = await db.select().from(schema.bossEncounters)
    .orderBy(desc(schema.bossEncounters.id)).limit(20);
  const goalRows = await db.select().from(schema.communityGoals)
    .orderBy(desc(schema.communityGoals.id)).limit(4);
  const items: { id: string; kind: string; name: string; detail: string; startsAt: string | null; endsAt: string | null; live: boolean }[] = [];
  for (const ev of customRows.filter((e) => e.active === 1 && e.endsAt.getTime() >= now)) {
    items.push({
      id: `custom:${ev.id}`, kind: "custom_event", name: ev.name,
      detail: ev.description || ev.rules,
      startsAt: ev.startsAt.toISOString(), endsAt: ev.endsAt.toISOString(),
      live: now >= ev.startsAt.getTime(),
    });
  }
  for (const def of COOP_BOSSES) {
    const enc = bossRows.find((b) => b.bossId === def.id);
    if (!enc) continue;
    const live = enc.status === "active" && enc.endsAt.getTime() > now;
    items.push({
      id: `boss:${def.id}`, kind: "boss", name: `${def.name} (co-op boss)`,
      detail: live ? `Active now — ${enc.hp.toLocaleString()}/${enc.maxHp.toLocaleString()} HP remaining.`
        : enc.status === "defeated" && enc.defeatedAt
          ? `Defeated ${enc.defeatedAt.toLocaleDateString()}; cooldown applies before the next encounter.`
          : "No active encounter right now.",
      startsAt: enc.startedAt.toISOString(), endsAt: live ? enc.endsAt.toISOString() : null, live,
    });
  }
  for (const g of goalRows.filter((x) => x.status === "active")) {
    items.push({
      id: `goal:${g.id}`, kind: "community_goal", name: g.name,
      detail: `Community progress ${g.progress.toLocaleString()} / ${g.goal.toLocaleString()}.`,
      startsAt: g.startedAt.toISOString(), endsAt: null, live: true,
    });
  }
  items.push({
    id: "weekly_reset", kind: "weekly", name: "Weekly challenges & guild mission reset",
    detail: `This week: ${weeklyChallengesFor(isoWeekKey(now)).map((c) => c.name).join(" · ")}; guild mission: ${guildMissionFor(isoWeekKey(now)).name}.`,
    startsAt: null, endsAt: new Date(weekEndsAt(now)).toISOString(), live: true,
  });
  items.push({
    id: "daily_reset", kind: "daily", name: "Daily gift reset",
    detail: "A new daily gift (SNOW GOLD, Lost Present, full energy) becomes available at UTC midnight. Missing one day no longer wipes your streak — one freeze per week bridges the gap.",
    startsAt: null,
    endsAt: new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1)).toISOString(),
    live: true,
  });
  return items.sort((a, b) => Number(b.live) - Number(a.live));
}

// Dynamic NPC pricing from real supply/demand: merchant buys in the last
// 7 days raise the buy price (cap +30%), marketplace supply lowers it
// (cap -10%); heavy selling to the merchant lowers the sell price (cap -30%).
// Admin npc_price_pct scales buy prices. All inputs are real ledger/listing rows.
async function dynamicPrices(db: Db, cfg: EconomyConfig) {
  const since = Date.now() - 7 * 24 * 3600_000;
  const ledgerRows = await db.select().from(schema.ledger);
  const buys = new Map<string, number>(); const sells = new Map<string, number>();
  for (const l of ledgerRows) {
    if (l.createdAt.getTime() < since) continue;
    if (l.note.startsWith("Bought ")) buys.set(l.note.slice(7), (buys.get(l.note.slice(7)) ?? 0) + 1);
    if (l.note.startsWith("Sold ")) sells.set(l.note.slice(5), (sells.get(l.note.slice(5)) ?? 0) + 1);
  }
  const listingRows = await db.select().from(schema.listings);
  const supply = new Map<string, number>(); const listingPrices = new Map<string, number[]>();
  for (const l of listingRows) {
    supply.set(l.itemId, (supply.get(l.itemId) ?? 0) + l.qty);
    listingPrices.set(l.itemId, [...(listingPrices.get(l.itemId) ?? []), l.price]);
  }
  const shop = SHOP.map((entry) => {
    const def = ITEMS[entry.item];
    const demand = def ? buys.get(def.name) ?? 0 : 0;
    const sup = supply.get(entry.item) ?? 0;
    const factor = (cfg.npcPct / 100) * (1 + Math.min(0.3, demand * 0.02) - Math.min(0.1, sup * 0.01));
    // Phase 8: floor the dynamic buy price above the merchant sell price so
    // admin price settings can never create a buy->sell infinite-gold loop.
    return { item: entry.item, base: entry.price,
      price: Math.max((def?.sell ?? 0) + 1, Math.round(entry.price * factor)), demand, supply: sup };
  });
  const sellPrices: Record<string, number> = {};
  for (const def of Object.values(ITEMS)) {
    const sold = sells.get(def.name) ?? 0;
    sellPrices[def.id] = Math.max(1, Math.floor(def.sell * Math.max(0.7, 1 - Math.min(0.3, sold * 0.02))));
  }
  const market = [...supply.entries()].map(([item, qty]) => {
    const prices = listingPrices.get(item) ?? [];
    return { item, supply: qty, listings: prices.length,
      avgPrice: prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : 0,
      npcSell: sellPrices[item] ?? 0, demand7d: buys.get(ITEMS[item]?.name ?? "") ?? 0 };
  }).sort((a, b) => b.supply - a.supply);
  return { shop, sellPrices, market };
}
// Community goals (Tree Festival + Gift Factory): shared progress, per-hero
// contribution rows, completion payout exactly once per contributor.
async function ensureCommunityGoal(db: Db, kind: "tree" | "factory") {
  const def = COMMUNITY_GOALS[kind];
  const rows = await db.select().from(schema.communityGoals)
    .where(eq(schema.communityGoals.kind, kind)).orderBy(desc(schema.communityGoals.id)).limit(1);
  let goal = rows[0] ?? null;
  if (!goal || goal.status !== "active") {
    const cycle = (goal?.cycle ?? 0) + 1;
    const inserted = await db.insert(schema.communityGoals).values({
      kind, cycle, name: `${def.name} · Cycle ${cycle}`, goal: def.goal, progress: 0, status: "active",
    }).returning();
    goal = inserted[0] ?? null;
  }
  return goal;
}
async function addCommunityProgress(
  db: Db, account: Account, char: { id: number; version: number; st: CharState },
  kind: "tree" | "factory", points: number,
): Promise<string> {
  const def = COMMUNITY_GOALS[kind];
  const goal = await ensureCommunityGoal(db, kind);
  if (!goal) return "";
  const contrib = await db.select().from(schema.communityContributions)
    .where(and(eq(schema.communityContributions.goalId, goal.id),
      eq(schema.communityContributions.accountId, account.id))).limit(1);
  if (contrib[0]) {
    await db.update(schema.communityContributions)
      .set({ amount: contrib[0].amount + points, heroName: char.st.name, updatedAt: new Date() })
      .where(and(eq(schema.communityContributions.goalId, goal.id),
        eq(schema.communityContributions.accountId, account.id)));
  } else {
    await db.insert(schema.communityContributions).values({
      goalId: goal.id, accountId: account.id, heroName: char.st.name, amount: points,
    });
  }
  if (await guildOf(db, account.id)) bump(char.st, "guild_contrib");
  bump(char.st, kind === "tree" ? "tree_contribute" : "factory_contribute");
  const newProgress = goal.progress + points;
  let msg = ` ${def.icon} ${def.name}: ${Math.min(newProgress, goal.goal)}/${goal.goal}.`;
  if (newProgress >= goal.goal) {
    await db.update(schema.communityGoals)
      .set({ progress: newProgress, status: "complete", completedAt: new Date() })
      .where(eq(schema.communityGoals.id, goal.id));
    const all = await db.select().from(schema.communityContributions)
      .where(eq(schema.communityContributions.goalId, goal.id));
    for (const row of all) {
      if (row.rewarded === 1) continue;
      const hero = row.accountId === account.id ? char : await loadChar(db, row.accountId);
      if (!hero) continue;
      const gold = 80 + Math.min(320, row.amount * 10);
      await gainGold(db, row.accountId, hero.id, hero.st, gold, `${def.name} completion reward`);
      const badgeMsg = awardBadge(hero.st, kind === "tree" ? "badge_tree" : "badge_factory");
      if (row.accountId === account.id) msg += badgeMsg;
      if (row.accountId !== account.id) await saveChar(db, hero);
      await db.update(schema.communityContributions).set({ rewarded: 1 })
        .where(and(eq(schema.communityContributions.goalId, goal.id),
          eq(schema.communityContributions.accountId, row.accountId)));
    }
    await db.insert(schema.chatLog).values({
      sender: "Festival Host Juniper 🎪", channel: "global",
      text: `🎉 ${def.name} complete! ${all.length} hero(es) shared the reward. A new cycle has begun.`,
    });
    await audit(db, account.id, `community_${kind}_complete`, goal.name);
    msg += ` 🎉 GOAL COMPLETE! Every contributor was paid by share.`;
  } else {
    await db.update(schema.communityGoals).set({ progress: newProgress })
      .where(eq(schema.communityGoals.id, goal.id));
  }
  return msg;
}

// ---- Phase 5 zone discovery / progression helpers ----
// Entering a new zone grants exploration XP once (server-side). Locked
// zones (mine depths, dungeon, atelier...) reject entry until the skill
// requirement is met, but a hero can always walk back to an equal/shallower
// zone so travel spawn points can never trap anyone.
function discoverZone(st: CharState): string {
  const zone = zoneAt(st.world, st.x, st.y);
  if (!zone || st.discoveredZones.includes(zone.id) || !zoneRequirementMet(st, zone)) return "";
  st.discoveredZones.push(zone.id);
  bump(st, "explore_zone");
  bump(st, `explore_${zone.world}`);
  if (st.discoveredZones.length >= ZONES.length) awardBadge(st, "badge_fourteen_worlds");
  const lvl = gainXp(st, "exploration", 15);
  return ` 🗺️ Discovered ${zone.icon} ${zone.name}! +15 exploration XP.${lvl}`;
}
function zoneEntryError(st: CharState, x: number, y: number): string | null {
  const target = zoneAt(st.world, x, y);
  if (!target || st.discoveredZones.includes(target.id) || zoneRequirementMet(st, target)) return null;
  const current = zoneAt(st.world, st.x, st.y);
  if (current && current.reqSkill === target.reqSkill
    && (current.reqLevel ?? 0) >= (target.reqLevel ?? 0)) return null;
  return `${target.icon} ${target.name} needs ${target.reqSkill} level ${target.reqLevel} (you are ${levelForXp(st.skills[target.reqSkill ?? "exploration"] ?? 0)}).`;
}
function zoneGateFor(st: CharState, world: string, x: number, y: number): string | null {
  const zone: ZoneDef | null = zoneAt(world, x, y);
  if (!zone || zoneRequirementMet(st, zone)) return null;
  return `${zone.icon} ${zone.name} needs ${zone.reqSkill} level ${zone.reqLevel} (you are ${levelForXp(st.skills[zone.reqSkill ?? "exploration"] ?? 0)}).`;
}

// ---- Phase 4 multiplayer helpers ----
// Transport note: this runtime exposes request/response server actions only
// (no WebSocket channel), so clients heartbeat-sync every ~2s against the
// shared server database. All state below is server-authoritative.
export const PRESENCE_TTL_MS = 15_000;
const BOSS_DURATION_MS = 10 * 60_000;
const BOSS_COOLDOWN_MS = 5 * 60_000;
const BOSS_HIT_COOLDOWN_MS = 2_500;
const BOSS_MAX_PARTICIPANTS = 20;

type HeroInfo = { accountId: number; id: number; st: CharState };
async function allHeroes(db: Db): Promise<HeroInfo[]> {
  const rows = await db.select().from(schema.characters);
  return rows.filter((r) => r.accountId !== null)
    .map((r) => ({ accountId: r.accountId as number, id: r.id, st: normalizeCharacter(JSON.parse(r.state) as CharState) }));
}
async function heroByAccount(db: Db, accountId: number): Promise<HeroInfo | null> {
  const char = await loadChar(db, accountId);
  return char ? { accountId, id: char.id, st: char.st } : null;
}
async function findHeroByName(db: Db, name: string): Promise<HeroInfo | null> {
  const heroes = await allHeroes(db);
  return heroes.find((h) => h.st.name.toLowerCase() === name.trim().toLowerCase()) ?? null;
}
async function onlineMap(db: Db): Promise<Map<number, typeof schema.presence.$inferSelect>> {
  const rows = await db.select().from(schema.presence);
  const now = Date.now();
  return new Map(rows.filter((r) => now - r.updatedAt.getTime() < PRESENCE_TTL_MS)
    .map((r) => [r.accountId, r]));
}
async function guildOf(db: Db, accountId: number) {
  const rows = await db.select().from(schema.guildMembers)
    .where(eq(schema.guildMembers.accountId, accountId)).limit(1);
  const member = rows[0];
  if (!member) return null;
  const grows = await db.select().from(schema.guilds).where(eq(schema.guilds.id, member.guildId)).limit(1);
  return grows[0] ? { guild: grows[0], member } : null;
}
async function partyOf(db: Db, accountId: number) {
  const rows = await db.select().from(schema.partyMembers)
    .where(eq(schema.partyMembers.accountId, accountId)).limit(1);
  const member = rows[0];
  if (!member) return null;
  const prows = await db.select().from(schema.parties).where(eq(schema.parties.id, member.partyId)).limit(1);
  return prows[0] ? { party: prows[0], member } : null;
}
async function blockedIds(db: Db, accountId: number): Promise<Set<number>> {
  const rows = await db.select().from(schema.blocks).where(eq(schema.blocks.blockerId, accountId));
  return new Set(rows.map((r) => r.blockedId));
}
async function activeMute(db: Db, accountId: number) {
  const rows = await db.select().from(schema.chatMutes)
    .where(eq(schema.chatMutes.accountId, accountId)).limit(1);
  const mute = rows[0];
  return mute && mute.mutedUntil.getTime() > Date.now() ? mute : null;
}
function heroSummary(h: HeroInfo, online: Map<number, typeof schema.presence.$inferSelect>,
  guildName: string | null, meId: number) {
  const p = online.get(h.accountId);
  return {
    accountId: h.accountId, name: h.st.name,
    world: p?.world ?? h.st.world, x: p?.x ?? h.st.x, y: p?.y ?? h.st.y,
    anim: p?.anim ?? "idle",
    outfit: h.st.outfit, hair: h.st.hair, pet: h.st.pet,
    equipment: h.st.equipment,
    totalLevel: totalLevel(h.st), combatLevel: levelForXp(h.st.skills.combat ?? 0),
    hp: h.st.hp, maxHp: h.st.maxHp,
    guild: guildName, online: !!p, isYou: h.accountId === meId,
    member: isMember(h.st.commercial.membership, Date.now()),
    classId: h.st.expansion.classId,
    title: TITLES.find((t) => t.id === h.st.expansion.titleId)?.name ?? null,
    appearance: h.st.expansion.appearance,
    lastSeenAt: p ? p.updatedAt.toISOString() : null,
  };
}

async function multiplayerState(db: Db, account: Account, duplicate = false) {
  const me = await heroByAccount(db, account.id);
  const heroes = await allHeroes(db);
  const online = await onlineMap(db);
  const guildRows = await db.select().from(schema.guilds);
  const guildMemberRows = await db.select().from(schema.guildMembers);
  const guildNameOf = (accountId: number) => {
    const m = guildMemberRows.find((g) => g.accountId === accountId);
    return m ? guildRows.find((g) => g.id === m.guildId)?.name ?? null : null;
  };
  const byId = new Map(heroes.map((h) => [h.accountId, h]));
  const summary = (accountId: number) => {
    const h = byId.get(accountId);
    return h ? heroSummary(h, online, guildNameOf(accountId), account.id)
      : { accountId, name: "Unknown hero", world: "village", x: 7, y: 7, anim: "idle",
          outfit: "red", hair: "brown", pet: "penguin", equipment: {}, totalLevel: 9,
          combatLevel: 1, hp: 100, maxHp: 100, guild: null, online: online.has(accountId),
          isYou: accountId === account.id, lastSeenAt: null };
  };

  const players = heroes.map((h) => summary(h.accountId))
    .sort((a, b) => Number(b.online) - Number(a.online) || b.totalLevel - a.totalLevel);

  // Chat visible to me, honouring channel scope + my mute/block list.
  const hidden = await blockedIds(db, account.id);
  const myGuild = await guildOf(db, account.id);
  const myParty = await partyOf(db, account.id);
  const chatRows = await db.select().from(schema.chatLog).orderBy(desc(schema.chatLog.id)).limit(300);
  const chat = chatRows.filter((c) => {
    if (c.accountId !== null && c.accountId !== account.id && hidden.has(c.accountId)) return false;
    if (c.channel === "global") return true;
    if (c.channel === "local") return c.accountId === account.id || (me !== null && c.world === me.st.world);
    if (c.channel === "guild") return myGuild !== null && c.guildId === myGuild.guild.id;
    if (c.channel === "party") return myParty !== null && c.partyId === myParty.party.id;
    if (c.channel === "private") return c.accountId === account.id || c.recipientAccountId === account.id;
    return true;
  }).slice(0, 80).reverse().map((c) => ({
    id: c.id, sender: c.sender, text: c.text, at: c.createdAt.toISOString(),
    channel: c.channel, world: c.world, accountId: c.accountId,
    recipientAccountId: c.recipientAccountId,
    recipientName: c.recipientAccountId ? byId.get(c.recipientAccountId)?.st.name ?? null : null,
    mine: c.accountId === account.id,
  }));

  const friendRows = await db.select().from(schema.friendships);
  const mine = friendRows.filter((f) => f.requesterId === account.id || f.addresseeId === account.id);
  const friends = mine.filter((f) => f.status === "accepted")
    .map((f) => summary(f.requesterId === account.id ? f.addresseeId : f.requesterId));
  const friendRequests = mine.filter((f) => f.status === "pending" && f.addresseeId === account.id)
    .map((f) => ({ id: f.id, from: summary(f.requesterId), at: f.createdAt.toISOString() }));
  const friendSent = mine.filter((f) => f.status === "pending" && f.requesterId === account.id)
    .map((f) => ({ id: f.id, to: summary(f.addresseeId) }));

  let party: unknown = null;
  if (myParty) {
    const members = await db.select().from(schema.partyMembers)
      .where(eq(schema.partyMembers.partyId, myParty.party.id));
    party = {
      id: myParty.party.id, leaderId: myParty.party.leaderId,
      members: members.map((m) => ({ ...summary(m.accountId), leader: m.accountId === myParty.party.leaderId })),
    };
  }
  const partyInviteRows = await db.select().from(schema.partyInvites)
    .where(and(eq(schema.partyInvites.toId, account.id), eq(schema.partyInvites.status, "pending")));
  const partyInvites = partyInviteRows
    .filter((i) => Date.now() - i.createdAt.getTime() < 10 * 60_000)
    .map((i) => ({ id: i.id, partyId: i.partyId, from: summary(i.fromId), at: i.createdAt.toISOString() }));

  let guild: unknown = null;
  if (myGuild) {
    const members = guildMemberRows.filter((m) => m.guildId === myGuild.guild.id);
    const memberHeroes = members.map((m) => byId.get(m.accountId)).filter((h): h is HeroInfo => !!h);
    const totals = {
      quests: memberHeroes.reduce((s, h) => s + h.st.doneQuests.length, 0),
      bossWins: memberHeroes.reduce((s, h) => s + (h.st.counters.boss_win ?? 0), 0),
      gathered: memberHeroes.reduce((s, h) => s + (h.st.counters.gather_total ?? 0), 0),
      totalXp: memberHeroes.reduce((s, h) => s + Object.values(h.st.skills).reduce((a, v) => a + v, 0), 0),
    };
    guild = {
      id: myGuild.guild.id, name: myGuild.guild.name, description: myGuild.guild.description,
      leaderId: myGuild.guild.leaderId, myRole: myGuild.member.role, totals,
      achievements: [
        { id: "g_quests25", name: "Questing Guild", icon: "📜", progress: totals.quests, target: 25 },
        { id: "g_boss5", name: "Dragon Hunters", icon: "🐉", progress: totals.bossWins, target: 5 },
        { id: "g_gather500", name: "Harvest Guild", icon: "🌲", progress: totals.gathered, target: 500 },
        { id: "g_members5", name: "Growing Family", icon: "🎄", progress: members.length, target: 5 },
      ],
      members: members.map((m) => ({ ...summary(m.accountId), role: m.role })),
    };
  }
  const guildInviteRows = await db.select().from(schema.guildInvites)
    .where(and(eq(schema.guildInvites.toId, account.id), eq(schema.guildInvites.status, "pending")));
  const guildInvites = guildInviteRows.map((i) => ({
    id: i.id, guildId: i.guildId,
    guildName: guildRows.find((g) => g.id === i.guildId)?.name ?? "Guild",
    from: summary(i.fromId), at: i.createdAt.toISOString(),
  }));
  const guildLeaderboard = guildRows.map((g) => {
    const members = guildMemberRows.filter((m) => m.guildId === g.id);
    const memberHeroes = members.map((m) => byId.get(m.accountId)).filter((h): h is HeroInfo => !!h);
    return {
      id: g.id, name: g.name, description: g.description, members: members.length,
      totalXp: memberHeroes.reduce((s, h) => s + Object.values(h.st.skills).reduce((a, v) => a + v, 0), 0),
      bossWins: memberHeroes.reduce((s, h) => s + (h.st.counters.boss_win ?? 0), 0),
      quests: memberHeroes.reduce((s, h) => s + h.st.doneQuests.length, 0),
      mine: myGuild?.guild.id === g.id,
    };
  }).sort((a, b) => b.totalXp - a.totalXp).slice(0, 20);

  // Cooperative bosses (Phase 5: one per region that has one): expire stale
  // encounters lazily, report the latest encounter per boss.
  const partyMemberIds = myParty
    ? (await db.select().from(schema.partyMembers)
        .where(eq(schema.partyMembers.partyId, myParty.party.id))).map((m) => m.accountId)
    : [];
  const allEncounters = await db.select().from(schema.bossEncounters)
    .orderBy(desc(schema.bossEncounters.id)).limit(40);
  const bosses: unknown[] = [];
  for (const def of COOP_BOSSES) {
    let encounter = allEncounters.find((e) => e.bossId === def.id) ?? null;
    if (encounter && encounter.status === "active" && encounter.endsAt.getTime() < Date.now()) {
      await db.update(schema.bossEncounters).set({ status: "expired" })
        .where(eq(schema.bossEncounters.id, encounter.id));
      encounter = { ...encounter, status: "expired" };
    }
    if (!encounter) continue;
    const damageRows = await db.select().from(schema.bossDamage)
      .where(eq(schema.bossDamage.encounterId, encounter.id));
    bosses.push({
      id: encounter.id, bossId: def.id, name: def.name, icon: def.icon, world: def.world,
      status: encounter.status, hp: Math.max(0, encounter.hp), maxHp: encounter.maxHp,
      startedAt: encounter.startedAt.toISOString(), endsAt: encounter.endsAt.toISOString(),
      defeatedAt: encounter.defeatedAt?.toISOString() ?? null,
      cooldownUntil: encounter.defeatedAt
        ? new Date(encounter.defeatedAt.getTime() + BOSS_COOLDOWN_MS).toISOString() : null,
      participants: damageRows.map((d) => ({
        accountId: d.accountId, name: d.heroName, damage: d.damage, hits: d.hits,
        rewarded: d.rewarded === 1, online: online.has(d.accountId),
        inMyParty: partyMemberIds.includes(d.accountId),
      })).sort((a, b) => b.damage - a.damage),
      myDamage: damageRows.find((d) => d.accountId === account.id)?.damage ?? 0,
      partyDamage: damageRows.filter((d) => partyMemberIds.includes(d.accountId))
        .reduce((s, d) => s + d.damage, 0),
    });
  }
  const boss = (bosses as { bossId: string }[]).find((b) => b.bossId === "ice_dragon_coop")
    ?? bosses[0] ?? null;

  const blockRows = await db.select().from(schema.blocks).where(eq(schema.blocks.blockerId, account.id));
  const mute = await activeMute(db, account.id);
  return {
    serverTime: new Date().toISOString(),
    duplicate,
    onlineCount: players.filter((p) => p.online).length,
    players, chat, friends, friendRequests, friendSent,
    party, partyInvites, guild, guildInvites, guildLeaderboard, boss, bosses,
    blocks: blockRows.map((b) => ({ accountId: b.blockedId, kind: b.kind, name: byId.get(b.blockedId)?.st.name ?? "Unknown hero" })),
    mutedUntil: mute ? mute.mutedUntil.toISOString() : null,
  };
}

// ---- Kingdom 2.0 helpers (no migration: character JSON + settings JSON) ----
const EXPANSION_SETTING_KEY = "expansion_state_v1";
async function loadExpansionShared(db: Db): Promise<ExpansionSharedState> {
  return pruneSharedState(parseSharedState(await getSetting(db, EXPANSION_SETTING_KEY)), Date.now());
}
async function saveExpansionShared(db: Db, state: ExpansionSharedState) {
  await setSetting(db, EXPANSION_SETTING_KEY, JSON.stringify(pruneSharedState(state, Date.now())));
}
function pushActivity(state: ExpansionSharedState, accountId: number, name: string, text: string) {
  state.activity.push({ at: Date.now(), accountId, name, text });
  state.activity = state.activity.slice(-100);
}
function heroFacts(st: CharState) {
  return {
    counters: st.counters, totalLevel: totalLevel(st), zones: st.discoveredZones.length,
    quests: st.doneQuests.length, arenaRating: st.arenaRating,
  };
}
async function ensureCompetition(
  shared: ExpansionSharedState,
  parsed: { accountId: number | null; st: CharState }[],
): Promise<boolean> {
  const week = isoWeekKey(Date.now());
  if (shared.competition?.week === week) return false;
  if (shared.competition && !shared.competition.frozenStandings) {
    const old = shared.competition;
    old.frozenStandings = Object.entries(old.entries).map(([id, e]) => {
      const hero = parsed.find((p) => p.accountId === Number(id));
      return { accountId: Number(id), name: e.name,
        progress: Math.max(0, (hero?.st.counters[old.counter] ?? e.baseline) - e.baseline) };
    }).sort((a, b) => b.progress - a.progress);
    shared.previousCompetition = old;
  }
  const def = competitionForWeek(week);
  shared.competition = { week, counter: def.counter, entries: {}, frozenStandings: null };
  return true;
}
async function expansionPublicState(
  db: Db, account: Account, st: CharState,
  parsed: { accountId: number | null; st: CharState }[],
) {
  const shared = await loadExpansionShared(db);
  let dirty = await ensureCompetition(shared, parsed);
  const now = Date.now();
  const week = isoWeekKey(now);
  const totalLvl = totalLevel(st);
  const facts = heroFacts(st);
  const claimRows = await db.select().from(schema.rewardClaims)
    .where(eq(schema.rewardClaims.accountId, account.id));
  const claimed = new Set(claimRows.map((r) => r.claimKey));
  const weekly = weeklyDungeonChallenge(week);
  const weeklyDungeon = DUNGEONS.find((d) => d.id === weekly.dungeonId);
  // Guild progression / HQ / mission
  const myGuild = await guildOf(db, account.id);
  let guildState: unknown = null;
  if (myGuild) {
    const memberRows = await db.select().from(schema.guildMembers)
      .where(eq(schema.guildMembers.guildId, myGuild.guild.id));
    const heroes = memberRows.map((m) => parsed.find((p) => p.accountId === m.accountId))
      .filter((p): p is NonNullable<typeof p> => !!p);
    const totals = {
      quests: heroes.reduce((sum, h) => sum + h.st.doneQuests.length, 0),
      bossWins: heroes.reduce((sum, h) => sum + (h.st.counters.coop_boss_win ?? 0), 0),
      gathered: heroes.reduce((sum, h) => sum + (h.st.counters.gather_total ?? 0), 0),
      totalXp: heroes.reduce((sum, h) => sum + Object.values(h.st.skills).reduce((a, b) => a + b, 0), 0),
    };
    const hq = shared.guildHq[String(myGuild.guild.id)]
      ?? { level: 0, contributedGold: 0, missionWeek: "", missionBaselines: {}, missionProgressAtStart: 0 };
    const mission = guildMissionForWeek(week);
    if (hq.missionWeek !== week) {
      hq.missionWeek = week;
      hq.missionBaselines = Object.fromEntries(heroes
        .filter((h) => h.accountId !== null)
        .map((h) => [String(h.accountId), h.st.counters[mission.counter] ?? 0]));
      hq.missionProgressAtStart = 0;
      shared.guildHq[String(myGuild.guild.id)] = hq;
      dirty = true;
    }
    const contributions = heroes.map((h) => ({
      accountId: h.accountId, name: h.st.name,
      amount: Math.max(0, (h.st.counters[mission.counter] ?? 0)
        - (hq.missionBaselines[String(h.accountId)] ?? h.st.counters[mission.counter] ?? 0)),
    })).sort((a, b) => b.amount - a.amount);
    const progress = contributions.reduce((sum, c) => sum + c.amount, 0);
    const target = mission.perMember * Math.max(1, memberRows.length);
    const hqBonusPct = hq.level >= 3 ? 50 : hq.level === 2 ? 25 : hq.level === 1 ? 10 : 0;
    guildState = {
      guildId: myGuild.guild.id, name: myGuild.guild.name, members: memberRows.length,
      level: guildLevelFromTotals(totals), totals,
      hqLevel: hq.level, hqContributedGold: hq.contributedGold,
      nextHqTier: GUILD_HQ_TIERS.find((t) => t.level === hq.level + 1) ?? null,
      mission: {
        id: mission.id, name: mission.name, desc: mission.desc, counter: mission.counter,
        week, progress, target, contributions,
        myContribution: contributions.find((c) => c.accountId === account.id)?.amount ?? 0,
        minContribution: Math.ceil(mission.perMember / 2),
        rewardGold: Math.round(mission.rewardGold * (100 + hqBonusPct) / 100),
        hqBonusPct, claimed: claimed.has(`guild_mission:${week}`),
        complete: progress >= target,
      },
    };
  }
  if (dirty) await saveExpansionShared(db, shared);
  const comp = shared.competition;
  const compDef = competitionForWeek(week);
  const standings = comp ? Object.entries(comp.entries).map(([id, e]) => {
    const hero = parsed.find((p) => p.accountId === Number(id));
    return { accountId: Number(id), name: e.name,
      progress: Math.max(0, (hero?.st.counters[comp.counter] ?? e.baseline) - e.baseline),
      isYou: Number(id) === account.id };
  }).sort((a, b) => b.progress - a.progress).slice(0, 20) : [];
  const friendRows = await db.select().from(schema.friendships)
    .where(and(eq(schema.friendships.status, "accepted"),
      or(eq(schema.friendships.requesterId, account.id), eq(schema.friendships.addresseeId, account.id))));
  const friendIds = new Set(friendRows.map((f) => f.requesterId === account.id ? f.addresseeId : f.requesterId));
  const myParty = await partyOf(db, account.id);
  const runs = shared.dungeonRuns.filter((r) => r.status === "active"
    && (r.members.some((m) => m.accountId === account.id)
      || (r.mode === "party" && myParty && r.partyId === myParty.party.id)
      || (r.mode === "guild" && myGuild && r.guildId === myGuild.guild.id)));
  const board = (pick: (h: { st: CharState }) => number) => parsed
    .filter((p) => p.accountId !== null)
    .map((p) => ({ accountId: p.accountId, name: p.st.name, value: pick(p),
      classId: p.st.expansion.classId, isYou: p.accountId === account.id }))
    .sort((a, b) => b.value - a.value).slice(0, 15);
  return {
    me: {
      talentPoints: talentPointsFor(totalLvl),
      talentPointsUsed: st.expansion.talents.length,
      effects: talentEffects(st.expansion, totalLvl),
      companionLevel: companionLevel(st.expansion.companion.xp),
      companionXpNext: companionXpForLevel(Math.min(20, companionLevel(st.expansion.companion.xp) + 1)),
      mountLevel: companionLevel(st.expansion.mount.xp),
      masteryTier: masteryTier(totalLvl, st.counters),
      masteryClaimed: st.expansion.masteryClaimed,
      masteryRewardGold: MASTERY_REWARD_GOLD,
      titlesEarned: TITLES.filter((t) => titleEarned(t, st.expansion, facts)).map((t) => t.id),
      weeklyDungeon: {
        ...weekly, dungeonName: weeklyDungeon?.name ?? weekly.dungeonId,
        claimed: claimed.has(`weekly_dungeon:${week}`),
        cleared: (st.counters[`weekly_dungeon_clear:${week}`] ?? 0) > 0,
      },
    },
    partyListings: shared.partyListings.map((l) => ({ ...l, mine: l.accountId === account.id })),
    trades: shared.trades
      .filter((t) => t.status === "open" && (t.fromId === account.id || t.toId === account.id))
      .map((t) => ({ ...t, mine: t.fromId === account.id })),
    dungeonRuns: runs.map((r) => ({
      ...r,
      dungeonName: DUNGEONS.find((d) => d.id === r.dungeonId)?.name ?? r.dungeonId,
      stageName: MONSTERS.find((m) => m.id === DUNGEONS.find((d) => d.id === r.dungeonId)?.stages[r.stage])?.name ?? "",
      stagesTotal: DUNGEONS.find((d) => d.id === r.dungeonId)?.stages.length ?? 3,
      joined: r.members.some((m) => m.accountId === account.id),
      mine: r.leaderId === account.id,
    })),
    guild: guildState,
    competition: comp ? {
      week, name: compDef.name, desc: compDef.desc, counter: comp.counter,
      standings, joined: !!comp.entries[String(account.id)],
      previous: shared.previousCompetition ? {
        week: shared.previousCompetition.week,
        standings: (shared.previousCompetition.frozenStandings ?? []).slice(0, 10),
        iWon: (shared.previousCompetition.frozenStandings?.[0]?.accountId ?? -1) === account.id
          && (shared.previousCompetition.frozenStandings?.[0]?.progress ?? 0) > 0,
        claimed: claimed.has(`competition:${shared.previousCompetition.week}`),
      } : null,
    } : null,
    activity: shared.activity
      .filter((a) => a.accountId === account.id || friendIds.has(a.accountId))
      .slice(-30).reverse()
      .map((a) => ({ ...a, at: new Date(a.at).toISOString(), mine: a.accountId === account.id })),
    leaderboards: {
      dungeon: board((h) => h.st.counters.dungeon_clear_total ?? h.st.counters.dungeon_clear ?? 0),
      companion: board((h) => companionLevel(h.st.expansion.companion.xp)),
      mastery: board((h) => masteryTier(totalLevel(h.st), h.st.counters)),
    },
  };
}

// ---- Ecosystem 2.0 helpers (Beta 0.16.0, no migration: settings JSON) ----
// One bounded settings key; every mutation runs inside exclusive() via
// guard(), so load-modify-save cannot race. Unified auth: existing
// accounts/sessions/roles only — sponsor dashboards are an account link.
const ECOSYSTEM_SETTING_KEY = "ecosystem_state_v1";
async function loadEcosystem(db: Db): Promise<EcosystemState> {
  return pruneEcosystemState(
    parseEcosystemState(await getSetting(db, ECOSYSTEM_SETTING_KEY)), Date.now());
}
async function saveEcosystem(db: Db, state: EcosystemState) {
  await setSetting(db, ECOSYSTEM_SETTING_KEY,
    JSON.stringify(pruneEcosystemState(state, Date.now())));
}
function newEcosystemId(prefix: string): string {
  return `${prefix}_${randomHex(6)}`;
}
/** Verified provenance for cosmetic trading: completed store purchase of
 *  the cosmetic or a bundle containing it, or a prior verified trade. */
async function cosmeticProvenance(
  db: Db, eco: EcosystemState, accountId: number, cosmeticId: string,
): Promise<boolean> {
  const purchases = await db.select().from(schema.purchases)
    .where(eq(schema.purchases.accountId, accountId));
  for (const pp of purchases) {
    if (pp.status !== "completed") continue;
    if (pp.cosmeticId === cosmeticId) return true;
    const bundle = COSMETICS.find((c) => c.id === pp.cosmeticId);
    if (bundle?.contains?.includes(cosmeticId)) return true;
  }
  return eco.cosmeticListings.some((l) => l.status === "sold"
    && l.buyerId === accountId && l.cosmeticId === cosmeticId);
}
/** Return expired cosmetic escrow to sellers. Called on marketplace
 *  actions (never on read), inside exclusive(). */
async function sweepCosmeticListings(db: Db, eco: EcosystemState): Promise<boolean> {
  let dirty = false;
  for (const listing of eco.cosmeticListings) {
    if (listing.status !== "active" || listing.expiresAt > Date.now()) continue;
    const seller = await loadChar(db, listing.sellerId);
    if (seller && !seller.st.cosmetics.includes(listing.cosmeticId)) {
      seller.st.cosmetics.push(listing.cosmeticId);
      await saveChar(db, seller);
    }
    listing.status = "expired";
    dirty = true;
    await audit(db, listing.sellerId, "cosmetic_listing_expired",
      `${listing.cosmeticId} returned after ${COSMETIC_LISTING_DAYS} days unsold`);
  }
  return dirty;
}

async function ecosystemPayload(db: Db, account: Account | null) {
  const now = Date.now();
  const eco = await loadEcosystem(db);
  const growth = await loadGrowth(db);
  const heroes = await allHeroes(db);
  const heroOf = (id: number) => heroes.find((h) => h.accountId === id) ?? null;
  const guildRows = await db.select().from(schema.guilds);
  const guildMemberRows = await db.select().from(schema.guildMembers);
  const online = account ? await onlineMap(db) : new Map();
  const shared = await loadExpansionShared(db);
  const cosmeticsAll = await mergedCosmetics(db);
  const cosmeticName = (id: string | null) => id
    ? cosmeticsAll.find((c) => c.id === id) ?? null : null;
  const badgeName = (id: string | null) => id
    ? EVENT_BADGES.find((b) => b.id === id) ?? null : null;
  const guildOfHero = (accountId: number) => {
    const m = guildMemberRows.find((g) => g.accountId === accountId);
    return m ? guildRows.find((g) => g.id === m.guildId) ?? null : null;
  };
  // ---- Player Web Portal: privacy-filtered character showcases ----
  const profiles = heroes
    .filter((h) => canViewProfile(privacyFor(eco, h.accountId), account?.id ?? null, h.accountId))
    .map((h) => {
      const privacy = privacyFor(eco, h.accountId);
      const profile = growth.profiles[String(h.accountId)];
      const guild = guildOfHero(h.accountId);
      const showcaseBadge = badgeName(privacy.showcaseBadge);
      const showcaseCosmetic = cosmeticName(privacy.showcaseCosmetic);
      return {
        accountId: h.accountId, heroName: h.st.name,
        outfit: h.st.outfit, hair: h.st.hair, pet: h.st.pet,
        totalLevel: totalLevel(h.st),
        classId: h.st.expansion.classId,
        className: CLASSES.find((c) => c.id === h.st.expansion.classId)?.name ?? null,
        title: TITLES.find((t) => t.id === h.st.expansion.titleId)?.name ?? null,
        guild: privacy.showGuild && guild ? guild.name : null,
        bio: profile?.bio ?? "",
        links: privacy.showLinks ? profile?.links ?? {} : {},
        creator: growth.creators[String(h.accountId)]?.status === "approved",
        member: isMember(h.st.commercial.membership, now),
        online: account ? online.has(h.accountId) : false,
        isYou: account?.id === h.accountId,
        visibility: privacy.visibility, frame: privacy.frame,
        showcaseBadge: showcaseBadge
          ? { id: showcaseBadge.id, name: showcaseBadge.name, icon: showcaseBadge.icon } : null,
        showcaseCosmetic: showcaseCosmetic
          ? { id: showcaseCosmetic.id, name: showcaseCosmetic.name, icon: showcaseCosmetic.icon } : null,
        achievements: privacy.showAchievements ? {
          badges: h.st.badges.map((id) => badgeName(id))
            .filter((b): b is NonNullable<typeof b> => !!b)
            .map((b) => ({ id: b.id, name: b.name, icon: b.icon })),
          claimed: ACHIEVEMENTS.filter((a) => h.st.claimedAchievements.includes(a.id))
            .map((a) => ({ id: a.id, name: a.name, icon: a.icon })),
          cosmeticsOwned: h.st.cosmetics.length,
        } : null,
        stats: privacy.showStats ? {
          quests: h.st.doneQuests.length,
          bossWins: h.st.counters.boss_win ?? 0,
          coopBossHits: h.st.counters.coop_boss_hit ?? 0,
          dungeonClears: h.st.counters.dungeon_clear_total ?? h.st.counters.dungeon_clear ?? 0,
          arenaRating: h.st.arenaRating,
          arenaWins: h.st.counters.arena_win ?? 0,
          zonesDiscovered: h.st.discoveredZones.length,
          companionLevel: companionLevel(h.st.expansion.companion.xp),
          masteryTier: masteryTier(totalLevel(h.st), h.st.counters),
          skills: Object.fromEntries(Object.entries(h.st.skills)
            .map(([k, xp]) => [k, levelForXp(xp)])),
        } : null,
      };
    })
    .sort((a, b) => Number(b.online) - Number(a.online) || b.totalLevel - a.totalLevel)
    .slice(0, 50);
  // ---- Guild directory / headquarters / rankings ----
  const myGuildRow = account
    ? guildMemberRows.find((g) => g.accountId === account.id) ?? null : null;
  const guildDirectory = guildRows.map((g) => {
    const members = guildMemberRows.filter((m) => m.guildId === g.id);
    const memberHeroes = members.map((m) => heroOf(m.accountId))
      .filter((h): h is NonNullable<typeof h> => !!h);
    const totals = {
      quests: memberHeroes.reduce((s, h) => s + h.st.doneQuests.length, 0),
      bossWins: memberHeroes.reduce((s, h) => s + (h.st.counters.boss_win ?? 0), 0),
      gathered: memberHeroes.reduce((s, h) => s + (h.st.counters.gather_total ?? 0), 0),
      totalXp: memberHeroes.reduce((s, h) => s + Object.values(h.st.skills)
        .reduce((a, v) => a + v, 0), 0),
      members: members.length,
    };
    const hq = shared.guildHq[String(g.id)];
    const meta = eco.guildMeta[String(g.id)];
    const leader = heroOf(g.leaderId);
    return {
      id: g.id, name: g.name, description: g.description,
      leaderName: leader?.st.name ?? null,
      members: members.length, totalXp: totals.totalXp,
      quests: totals.quests, bossWins: totals.bossWins,
      level: guildLevelFromTotals(totals),
      hqLevel: hq?.level ?? 0, hqContributedGold: hq?.contributedGold ?? 0,
      hqTierName: GUILD_HQ_TIERS.find((t) => t.level === (hq?.level ?? 0))?.name
        ?? "No headquarters yet",
      recruiting: growth.guildRecruitment[String(g.id)]?.recruiting ?? false,
      pitch: growth.guildRecruitment[String(g.id)]?.pitch ?? "",
      announcement: meta?.announcement ?? "", rules: meta?.rules ?? "",
      achievements: guildAchievements(totals),
      upcomingEvents: eco.guildEvents.filter((e) => e.guildId === g.id
        && e.status === "scheduled" && e.endsAt >= now).length,
      mine: myGuildRow?.guildId === g.id,
      requested: account ? growth.guildJoinRequests.some((r) => r.guildId === g.id
        && r.accountId === account.id && r.status === "pending") : false,
    };
  }).sort((a, b) => b.totalXp - a.totalXp).slice(0, 30)
    .map((g, i) => ({ ...g, rank: i + 1 }));
  // ---- Creator directory (approved only) + showcases/campaigns ----
  const approvedVideos = eco.creatorVideos.filter((v) => v.status === "approved");
  const liveCampaigns = eco.creatorCampaigns.filter((c) => c.status === "approved"
    && c.endsAt >= now);
  const creators = Object.entries(growth.creators)
    .filter(([, c]) => c.status === "approved")
    .map(([id, c]) => {
      const accountId = Number(id);
      const hero = heroOf(accountId);
      return {
        accountId, heroName: hero?.st.name ?? null,
        platform: c.platform, channelUrl: c.channelUrl,
        referralCode: growth.codes[id] ? formatReferralCode(growth.codes[id] as string) : null,
        videos: approvedVideos.filter((v) => v.accountId === accountId)
          .sort((a, b) => b.at - a.at).slice(0, 6)
          .map((v) => ({ id: v.id, title: v.title, url: v.url, platform: v.platform,
            at: new Date(v.at).toISOString() })),
        campaigns: liveCampaigns.filter((x) => x.accountId === accountId)
          .map((x) => ({ id: x.id, title: x.title, desc: x.desc,
            startsAt: new Date(x.startsAt).toISOString(),
            endsAt: new Date(x.endsAt).toISOString(),
            live: x.startsAt <= now })),
      };
    })
    .filter((c) => c.heroName !== null)
    .slice(0, 30);
  // ---- Sponsors (displayable only) + marketplace browse ----
  const sponsorRows = await db.select().from(schema.sponsorships);
  const displayableSponsors = sponsorRows
    .filter((sp) => sponsorDisplayable(sp, now))
    .map((sp) => {
      const meta = parseSponsorMeta(sp.notes);
      return { id: sp.id, brand: sp.brand, campaignType: meta.campaignType,
        placement: meta.placement,
        startsAt: sp.startsAt?.toISOString() ?? null,
        endsAt: sp.endsAt?.toISOString() ?? null };
    });
  const cfg = await economyConfig(db);
  const itemListings = await db.select().from(schema.listings)
    .orderBy(desc(schema.listings.id)).limit(50);
  const cosmeticListings = eco.cosmeticListings
    .filter((l) => l.status === "active" && l.expiresAt > now)
    .sort((a, b) => b.at - a.at).slice(0, 50)
    .map((l) => {
      const def = cosmeticName(l.cosmeticId);
      const split = feeSplit(l.price, cfg.feePct);
      return {
        id: l.id, cosmeticId: l.cosmeticId,
        name: def?.name ?? l.cosmeticId, icon: def?.icon ?? "🎀",
        category: def?.category ?? "", storePrice: def?.price ?? null,
        price: l.price, sellerName: l.sellerName,
        mine: account?.id === l.sellerId,
        fee: split.fee, sellerReceives: split.sellerReceives,
        expiresAt: new Date(l.expiresAt).toISOString(),
      };
    });
  const leaders = [...heroes]
    .map((h) => ({
      accountId: h.accountId, name: h.st.name, totalLevel: totalLevel(h.st),
      totalXp: Object.values(h.st.skills).reduce((s, v) => s + v, 0),
      quests: h.st.doneQuests.length, bossWins: h.st.counters.boss_win ?? 0,
      guild: privacyFor(eco, h.accountId).showGuild
        ? guildOfHero(h.accountId)?.name ?? null : null,
      isYou: account?.id === h.accountId,
    }))
    .filter((l) => canViewProfile(privacyFor(eco, l.accountId), account?.id ?? null, l.accountId))
    .sort((a, b) => b.totalXp - a.totalXp).slice(0, 10);
  const calendar = [
    ...(await communityCalendar(db)),
    ...liveCampaigns.map((c) => ({
      id: `campaign:${c.id}`, kind: "creator_campaign",
      name: c.title,
      detail: `${heroOf(c.accountId)?.st.name ?? "Creator"} · ${c.desc}`,
      startsAt: new Date(c.startsAt).toISOString(),
      endsAt: new Date(c.endsAt).toISOString(), live: c.startsAt <= now,
    })),
    ...displayableSponsors.map((sp) => ({
      id: `sponsor:${sp.id}`, kind: "sponsored",
      name: `${sp.brand} (sponsored)`,
      detail: `Sponsored ${sp.campaignType.replace(/_/g, " ")}${sp.placement ? ` · ${sp.placement}` : ""}. Sponsors never affect gameplay, rewards or rankings.`,
      startsAt: sp.startsAt, endsAt: sp.endsAt, live: true,
    })),
  ];
  const portal = {
    profiles, guilds: guildDirectory, creators, leaders, calendar,
    sponsors: displayableSponsors,
    market: {
      feePct: cfg.feePct,
      feeNote: `Marketplace fee is ${cfg.feePct}% of the sale price, burned (removed from circulation). The seller receives the rest. SNOW GOLD only — no real-money cash-out, ever.`,
      itemListings: itemListings.map((l) => ({
        id: l.id, item: l.itemId, name: ITEMS[l.itemId]?.name ?? l.itemId,
        icon: ITEMS[l.itemId]?.icon ?? "🎁", qty: l.qty, price: l.price,
        seller: l.sellerName ?? "Unknown hero", mine: account?.id === l.accountId,
        expiresAt: new Date(l.createdAt.getTime() + 7 * 24 * 3600_000).toISOString(),
      })),
      cosmeticListings,
    },
  };
  if (!account) return { portal, me: null };
  // ---- Signed-in ecosystem state ----
  const myHero = heroOf(account.id);
  const myClaims = await db.select().from(schema.rewardClaims)
    .where(eq(schema.rewardClaims.accountId, account.id))
    .orderBy(desc(schema.rewardClaims.id));
  const myReferrals = Object.entries(growth.referrals)
    .filter(([, r]) => r.referrerId === account.id);
  const referralFacts = await Promise.all(myReferrals.map(async ([id]) =>
    referredFacts(db, Number(id))));
  const marketTxRows = (await db.select().from(schema.marketTransactions)
    .orderBy(desc(schema.marketTransactions.id)).limit(200))
    .filter((t) => t.sellerId === account.id || t.buyerId === account.id)
    .slice(0, 30);
  const tradeable = myHero ? await Promise.all(myHero.st.cosmetics.map(async (id) => {
    const def = cosmeticName(id);
    const provenance = def ? await cosmeticProvenance(db, eco, account.id, id) : false;
    const problem = cosmeticTradeProblem(
      def ? { id: def.id, category: def.category, price: def.price,
        earnable: def.earnable, contains: def.contains } : null, provenance);
    const bounds = def ? cosmeticPriceBounds(def.price) : { min: 50, max: 1000 };
    return {
      cosmeticId: id, name: def?.name ?? id, icon: def?.icon ?? "🎀",
      category: def?.category ?? "", storePrice: def?.price ?? 0,
      tradeable: problem === null, problem,
      minPrice: bounds.min, maxPrice: bounds.max,
      listed: eco.cosmeticListings.some((l) => l.status === "active"
        && l.sellerId === account.id && l.cosmeticId === id),
    };
  })) : [];
  const linkedSponsorIds = Object.entries(eco.sponsorLinks)
    .filter(([, accountId]) => accountId === account.id)
    .map(([sponsorId]) => Number(sponsorId));
  const impressionRows = linkedSponsorIds.length
    ? await db.select().from(schema.sponsorImpressions) : [];
  const paymentRows = linkedSponsorIds.length
    ? await db.select().from(schema.sponsorPayments) : [];
  const sponsorDashboards = linkedSponsorIds.map((sponsorId) => {
    const sp = sponsorRows.find((x) => x.id === sponsorId);
    if (!sp) return null;
    const meta = parseSponsorMeta(sp.notes);
    const impressions = impressionRows.filter((i) => i.sponsorId === sponsorId);
    return {
      sponsorId, brand: sp.brand, status: sp.status,
      campaignType: meta.campaignType, placement: meta.placement,
      agreementApproved: meta.agreementApproved,
      displayable: sponsorDisplayable(sp, now),
      startsAt: sp.startsAt?.toISOString() ?? null,
      endsAt: sp.endsAt?.toISOString() ?? null,
      impressions: impressions.length,
      impressionDays: new Set(impressions.map((i) => i.day)).size,
      payments: paymentRows.filter((pp) => pp.sponsorId === sponsorId)
        .map((pp) => ({ amount: pp.amountMinor / 100, currency: pp.currency,
          at: pp.createdAt.toISOString() })),
      note: "Impressions count unique player-days your approved sponsor credit was shown. Payments shown are staff-recorded verified payments only.",
    };
  }).filter((d): d is NonNullable<typeof d> => d !== null);
  const myGuild = myGuildRow ? guildRows.find((g) => g.id === myGuildRow.guildId) : null;
  return {
    portal,
    me: {
      privacy: privacyFor(eco, account.id),
      frames: PROFILE_FRAMES, freeFrames: FREE_PROFILE_FRAMES,
      guild: myGuild && myGuildRow ? {
        guildId: myGuild.id, name: myGuild.name, myRole: myGuildRow.role,
        canManage: myGuildRow.role === "leader" || myGuildRow.role === "officer",
        announcement: eco.guildMeta[String(myGuild.id)]?.announcement ?? "",
        rules: eco.guildMeta[String(myGuild.id)]?.rules ?? "",
        events: eco.guildEvents
          .filter((e) => e.guildId === myGuild.id && e.endsAt >= now - 7 * 24 * 3600_000)
          .sort((a, b) => a.startsAt - b.startsAt).slice(0, 20)
          .map((e) => ({
            id: e.id, title: e.title, desc: e.desc, status: e.status,
            startsAt: new Date(e.startsAt).toISOString(),
            endsAt: new Date(e.endsAt).toISOString(),
            rsvpCount: e.rsvps.length, rsvped: e.rsvps.includes(account.id),
            mine: e.createdBy === account.id,
          })),
      } : null,
      creator: {
        status: growth.creators[String(account.id)]?.status ?? null,
        videos: eco.creatorVideos.filter((v) => v.accountId === account.id)
          .sort((a, b) => b.at - a.at).slice(0, 20)
          .map((v) => ({ id: v.id, title: v.title, url: v.url, platform: v.platform,
            status: v.status, reviewNote: v.reviewNote,
            at: new Date(v.at).toISOString() })),
        campaigns: eco.creatorCampaigns.filter((c) => c.accountId === account.id)
          .sort((a, b) => b.at - a.at).slice(0, 20)
          .map((c) => ({ id: c.id, title: c.title, desc: c.desc, status: c.status,
            startsAt: new Date(c.startsAt).toISOString(),
            endsAt: new Date(c.endsAt).toISOString() })),
        analytics: {
          referredHeroes: myReferrals.length,
          referredLevel20: referralFacts.filter((f) => f.totalLevel >= 20).length,
          referredLevel35: referralFacts.filter((f) => f.totalLevel >= 35).length,
          referralGoldEarned: myClaims.filter((c) => c.kind === "referral")
            .reduce((s, c) => s + c.gold, 0),
          creatorBonusPaid: myClaims.filter((c) => c.kind === "creator_bonus")
            .reduce((s, c) => s + c.gold, 0),
          videosApproved: eco.creatorVideos.filter((v) =>
            v.accountId === account.id && v.status === "approved").length,
          campaignsApproved: eco.creatorCampaigns.filter((c) =>
            c.accountId === account.id && c.status === "approved").length,
        },
        rewards: myClaims
          .filter((c) => c.kind === "referral" || c.kind === "creator_bonus")
          .slice(0, 30)
          .map((c) => ({ id: c.id, kind: c.kind, detail: c.detail, gold: c.gold,
            at: c.createdAt.toISOString() })),
      },
      sponsor: {
        applications: eco.sponsorApplications
          .filter((a) => a.accountId === account.id)
          .sort((a, b) => b.at - a.at).slice(0, 10)
          .map((a) => ({ id: a.id, brand: a.brand, campaignType: a.campaignType,
            placement: a.placement, status: a.status,
            at: new Date(a.at).toISOString() })),
        dashboards: sponsorDashboards,
      },
      market: {
        feePct: cfg.feePct,
        tradeable,
        myCosmeticListings: eco.cosmeticListings
          .filter((l) => l.sellerId === account.id)
          .sort((a, b) => b.at - a.at).slice(0, 20)
          .map((l) => ({ id: l.id, cosmeticId: l.cosmeticId,
            name: cosmeticName(l.cosmeticId)?.name ?? l.cosmeticId,
            icon: cosmeticName(l.cosmeticId)?.icon ?? "🎀",
            price: l.price, status: l.status,
            buyerName: l.buyerName, fee: l.fee,
            at: new Date(l.at).toISOString(),
            expiresAt: new Date(l.expiresAt).toISOString() })),
        transactions: marketTxRows.map((t) => ({
          id: t.id,
          item: ITEMS[t.itemId]?.name ?? cosmeticName(t.itemId)?.name ?? t.itemId,
          icon: ITEMS[t.itemId]?.icon ?? cosmeticName(t.itemId)?.icon ?? "🎁",
          qty: t.qty, price: t.price, fee: t.fee, status: t.status,
          direction: t.sellerId === account.id ? "sold" : "bought",
          counterparty: heroOf(t.sellerId === account.id ? t.buyerId : t.sellerId)?.st.name ?? null,
          at: t.createdAt.toISOString(),
        })),
        myReports: eco.marketReports.filter((r) => r.reporterId === account.id)
          .sort((a, b) => b.at - a.at).slice(0, 10)
          .map((r) => ({ id: r.id, kind: r.kind, listingId: r.listingId,
            reason: r.reason, status: r.status, at: new Date(r.at).toISOString() })),
      },
    },
  };
}

async function fullState(ctx: Ctx, account: Account | null) {
  const db = ctx.db<typeof schema>();
  const questsAll = await mergedQuests(db);
  const achievementsAll = await mergedAchievements(db);
  const cosmeticsAll = await mergedCosmetics(db);
  const customEventRows = await db.select().from(schema.customEvents);
  const wcfg = await worldConfig(db);
  const catalog = {
    items: ITEMS, worlds: WORLDS, nodes: NODES, monsters: MONSTERS, npcs: await mergedNpcs(db),
    recipes: RECIPES, shop: SHOP,
    quests: questsAll.filter((q) => q.active),
    events: EVENTS, achievements: achievementsAll.filter((a) => a.active),
    zones: ZONES, coopBosses: COOP_BOSSES, dungeonStages: DUNGEON_STAGES,
    trialCheckpoints: TRIAL_CHECKPOINTS, workshopUpgrades: WORKSHOP_UPGRADES,
    // Phase 6 catalog (gift spot coordinates are never sent to the client)
    seasonEvents: SEASON_EVENTS, twelveDays: TWELVE_DAYS,
    giftSpots: GIFT_SPOTS.map(({ x: _x, y: _y, ...rest }) => rest),
    expedition: EXPEDITION, dragonTiers: DRAGON_TIERS, snowballTiers: SNOWBALL_TIERS,
    guildTiers: GUILD_TIERS, cosmetics: cosmeticsAll.filter((c) => c.available), badges: EVENT_BADGES,
    communityGoals: COMMUNITY_GOALS, chainPrep: CHAIN_PREP,
    expansion: {
      classes: CLASSES, titles: TITLES, dungeons: DUNGEONS, difficulties: DIFFICULTIES,
      skinTones: SKIN_TONES, hairStyles: HAIR_STYLES, accessories: ACCESSORIES,
      auras: AURAS, capeColors: CAPE_COLORS, companionFood: COMPANION_FOOD,
      mountFood: MOUNT_FOOD, partyActivities: PARTY_ACTIVITIES,
      guildHqTiers: GUILD_HQ_TIERS, seasonalChallenges: SEASONAL_CHALLENGES,
      specUnlockTotalLevel: SPEC_UNLOCK_TOTAL_LEVEL,
      costs: { classChange: CLASS_CHANGE_COST, specChange: SPEC_CHANGE_COST, talentRespec: TALENT_RESPEC_COST },
    },
    commercial: {
      paymentsEnabled: PAYMENTS_ENABLED,
      paymentsNote: PAYMENTS_DISABLED_MESSAGE,
      membershipPlans: MEMBERSHIP_PLANS,
      seasonPassProduct: SEASON_PASS_PRODUCT,
      supporterPacks: SUPPORTER_PACKS,
      collectionProducts: COLLECTION_PRODUCTS,
      storeCollections: STORE_COLLECTIONS,
      products: PRODUCT_CATALOG,
      season: SEASON,
      onboardingSteps: ONBOARDING_STEPS,
    },
  };
  if (!account) {
    const legacy = await db.select().from(schema.characters)
      .where(isNull(schema.characters.accountId)).limit(1);
    const acctCount = (await db.select().from(schema.accounts)).length;
    const growthAnon = await loadGrowth(db);
    return {
      character: null, listings: [], chat: [], settings: {}, catalog, expansion: null,
      account: null, others: [], leaderboard: [], phase5: null, phase6: null, commercial: null,
      launch: publicLaunch(await loadLaunch(db), null),
      growth: {
        announcements: activeAnnouncements(growthAnon, Date.now()).map((a) => ({
          id: a.id, title: a.title, body: a.body,
          startsAt: new Date(a.startsAt).toISOString(), endsAt: new Date(a.endsAt).toISOString(),
        })),
        calendar: await communityCalendar(db),
        referralMilestones: REFERRAL_MILESTONES,
        referralRules: REFERRAL_RULES,
        creatorDisclosure: CREATOR_DISCLOSURE,
        me: null,
      },
      phase7: { maintenance: wcfg.maintenance, maintenanceMessage: wcfg.maintenanceMessage, customEvents: [] },
      phase8: { ...(await betaStatus(db)), myTickets: [], myFeedback: [] },
      ecosystem: await ecosystemPayload(db, null),
      legacyAvailable: legacy.length > 0 && acctCount === 0,
      accountCount: acctCount,
    };
  }
  const char = await loadChar(db, account.id);
  const listings = await db.select().from(schema.listings).orderBy(desc(schema.listings.id));
  const chat = await db.select().from(schema.chatLog).orderBy(desc(schema.chatLog.id)).limit(60);
  const settingRows = await db.select().from(schema.settings);
  const settings: Record<string, string> = {};
  for (const r of settingRows) {
    if (r.key.startsWith("event_") || r.key === "maintenance_mode") settings[r.key] = r.value;
  }

  const allChars = await db.select().from(schema.characters);
  const online = await onlineMap(db);
  const guildRows = await db.select().from(schema.guilds);
  const guildMemberRows = await db.select().from(schema.guildMembers);
  const parsed = allChars.map((row) => ({
    accountId: row.accountId, st: normalizeCharacter(JSON.parse(row.state) as CharState),
  }));
  const others = parsed
    .filter((p) => p.accountId !== null && p.accountId !== account.id)
    .map((p) => {
      const pres = p.accountId !== null ? online.get(p.accountId) : undefined;
      const gm = guildMemberRows.find((g) => g.accountId === p.accountId);
      return {
        accountId: p.accountId, name: p.st.name,
        world: pres?.world ?? p.st.world, x: pres?.x ?? p.st.x, y: pres?.y ?? p.st.y,
        anim: pres?.anim ?? "idle",
        outfit: p.st.outfit, hair: p.st.hair, pet: p.st.pet,
        equipment: p.st.equipment,
        totalLevel: totalLevel(p.st), combatLevel: levelForXp(p.st.skills.combat ?? 0),
        guild: gm ? guildRows.find((g) => g.id === gm.guildId)?.name ?? null : null,
        classId: p.st.expansion.classId,
        title: TITLES.find((t) => t.id === p.st.expansion.titleId)?.name ?? null,
        appearance: p.st.expansion.appearance,
        online: !!pres,
      };
    });
  const leaderboard = parsed
    .map((p) => ({
      accountId: p.accountId,
      name: p.st.name,
      totalXp: Object.values(p.st.skills).reduce((s, v) => s + v, 0),
      totalLevel: totalLevel(p.st),
      combat: levelForXp(p.st.skills.combat ?? 0),
      mining: levelForXp(p.st.skills.mining ?? 0),
      woodcutting: levelForXp(p.st.skills.woodcutting ?? 0),
      fishing: levelForXp(p.st.skills.fishing ?? 0),
      crafting: levelForXp(p.st.skills.crafting ?? 0),
      quests: p.st.doneQuests.length,
      bossWins: p.st.counters.boss_win ?? 0,
      eventPoints: (p.st.counters.deliver_present ?? 0) + (p.st.counters.contribute_decoration ?? 0),
      goldEarned: p.st.counters.gold_earned ?? 0,
      arenaWins: p.st.counters.arena_win ?? 0,
      arenaRating: p.st.arenaRating,
      snowballWins: p.st.counters.snowball_win ?? 0,
      bestTrialMs: p.st.bestTrialMs,
      dungeonClears: p.st.counters.dungeon_clear ?? 0,
      deliveries: p.st.counters.delivery_done ?? 0,
      zonesDiscovered: p.st.discoveredZones.length,
      member: isMember(p.st.commercial.membership, Date.now()),
      classId: p.st.expansion.classId,
      title: TITLES.find((t) => t.id === p.st.expansion.titleId)?.name ?? null,
      dungeonClearsTotal: p.st.counters.dungeon_clear_total ?? p.st.counters.dungeon_clear ?? 0,
      companionLevel: companionLevel(p.st.expansion.companion.xp),
      masteryTier: masteryTier(totalLevel(p.st), p.st.counters),
      isYou: p.accountId === account.id,
    }))
    .sort((a, b) => b.totalXp - a.totalXp)
    .slice(0, 25);
  // Phase 5 shared state: cooperative workshop project, arena queue/match,
  // seasonal arena rankings and guild competition standings (real rows only).
  const projectRows = await db.select().from(schema.workshopProjects)
    .orderBy(desc(schema.workshopProjects.id)).limit(1);
  const project = projectRows[0] ?? null;
  const contribRows = project
    ? await db.select().from(schema.workshopContributions)
        .where(eq(schema.workshopContributions.projectId, project.id))
    : [];
  const queueRows = await db.select().from(schema.arenaQueue);
  const matchRows = await db.select().from(schema.arenaMatches)
    .orderBy(desc(schema.arenaMatches.id)).limit(20);
  const myMatch = matchRows.find((m) => m.status === "active"
    && (m.aId === account.id || m.bId === account.id)) ?? null;
  const guildArena = guildRows.map((g) => {
    const members = guildMemberRows.filter((m) => m.guildId === g.id);
    const heroes = members.map((m) => parsed.find((p) => p.accountId === m.accountId))
      .filter((p): p is NonNullable<typeof p> => !!p);
    return {
      id: g.id, name: g.name, members: members.length,
      arenaWins: heroes.reduce((s, h) => s + (h.st.counters.arena_win ?? 0), 0),
      snowballWins: heroes.reduce((s, h) => s + (h.st.counters.snowball_win ?? 0), 0),
      dungeonClears: heroes.reduce((s, h) => s + (h.st.counters.dungeon_clear ?? 0), 0),
    };
  }).sort((a, b) => b.arenaWins - a.arenaWins || b.snowballWins - a.snowballWins).slice(0, 20);
  const phase5 = {
    project: project ? {
      id: project.id, cycle: project.cycle, name: project.name, goal: project.goal,
      progress: project.progress, status: project.status,
      contributors: contribRows.map((c) => ({
        accountId: c.accountId, name: c.heroName, amount: c.amount, mine: c.accountId === account.id,
      })).sort((a, b) => b.amount - a.amount),
      myContribution: contribRows.find((c) => c.accountId === account.id)?.amount ?? 0,
    } : null,
    arenaQueue: queueRows.map((q) => ({
      accountId: q.accountId, name: q.heroName, rating: q.rating, mine: q.accountId === account.id,
    })),
    arenaMatch: myMatch ? {
      id: myMatch.id, round: myMatch.round, status: myMatch.status,
      aName: myMatch.aName, bName: myMatch.bName,
      aScore: myMatch.aScore, bScore: myMatch.bScore,
      iAmA: myMatch.aId === account.id,
      myChoice: myMatch.aId === account.id ? myMatch.aChoice : myMatch.bChoice,
      opponentChoiceLocked: (myMatch.aId === account.id ? myMatch.bChoice : myMatch.aChoice) !== null,
      winnerId: myMatch.winnerId,
    } : null,
    arenaRankings: [...leaderboard]
      .sort((a, b) => b.arenaRating - a.arenaRating || b.arenaWins - a.arenaWins).slice(0, 15),
    trialRankings: leaderboard.filter((l) => l.bestTrialMs > 0)
      .sort((a, b) => a.bestTrialMs - b.bestTrialMs).slice(0, 15),
    guildArena,
  };
  // Phase 6: economy summary (aggregates only), dynamic prices, community
  // goals, my transaction history / claims / purchases. Real rows only.
  const cfg = await economyConfig(db);
  const prices = await dynamicPrices(db, cfg);
  const allLedger = await db.select().from(schema.ledger);
  const nowMs = Date.now();
  const windowStats = (days: number) => {
    const rows = allLedger.filter((l) => l.createdAt.getTime() >= nowMs - days * 24 * 3600_000);
    return {
      earned: rows.filter((l) => l.amount > 0).reduce((sum, l) => sum + l.amount, 0),
      spent: rows.filter((l) => l.amount < 0).reduce((sum, l) => sum - l.amount, 0),
      transactions: rows.length,
    };
  };
  const balances = parsed.map((pp) => pp.st.gold).sort((a, b) => a - b);
  const circulation = balances.reduce((a, b) => a + b, 0);
  const w7 = windowStats(7); const w30 = windowStats(30);
  const marketTx = await db.select().from(schema.marketTransactions);
  const completedTx = marketTx.filter((t) => t.status === "completed");
  const goalState = async (kind: "tree" | "factory") => {
    const goal = await ensureCommunityGoal(db, kind);
    if (!goal) return null;
    const rows = await db.select().from(schema.communityContributions)
      .where(eq(schema.communityContributions.goalId, goal.id));
    return {
      id: goal.id, kind, cycle: goal.cycle, name: goal.name, goal: goal.goal,
      progress: goal.progress, status: goal.status,
      contributors: rows.map((c) => ({ accountId: c.accountId, name: c.heroName, amount: c.amount, mine: c.accountId === account.id }))
        .sort((a, b) => b.amount - a.amount),
      myContribution: rows.find((c) => c.accountId === account.id)?.amount ?? 0,
    };
  };
  const myLedger = allLedger.filter((l) => l.accountId === account.id)
    .sort((a, b) => b.id - a.id).slice(0, 30);
  const myClaims = (await db.select().from(schema.rewardClaims)
    .where(eq(schema.rewardClaims.accountId, account.id)).orderBy(desc(schema.rewardClaims.id)).limit(30));
  const myPurchases = (await db.select().from(schema.purchases)
    .where(eq(schema.purchases.accountId, account.id)).orderBy(desc(schema.purchases.id)).limit(30));
  const paymentLedger = await loadPaymentLedger(db);
  // Commercial launch: a sponsor is shown only with an approved agreement
  // flag, active status, and inside its campaign window. Never otherwise.
  const activeSponsors = (await db.select().from(schema.sponsorships))
    .filter((sp) => sponsorDisplayable(sp, Date.now()))
    .map((sp) => {
      const meta = parseSponsorMeta(sp.notes);
      return { id: sp.id, brand: sp.brand, campaignType: meta.campaignType, placement: meta.placement };
    });
  const phase6 = {
    config: cfg,
    shopPrices: prices.shop, sellPrices: prices.sellPrices, marketSupply: prices.market,
    economy: {
      circulation, heroes: balances.length,
      averageBalance: balances.length ? Math.round(circulation / balances.length) : 0,
      medianBalance: balances.length ? balances[Math.floor(balances.length / 2)] ?? 0 : 0,
      earned7d: w7.earned, spent7d: w7.spent, net7d: w7.earned - w7.spent,
      earned30d: w30.earned, spent30d: w30.spent, net30d: w30.earned - w30.spent,
      inflation7dPct: circulation > 0 ? Math.round(((w7.earned - w7.spent) / circulation) * 1000) / 10 : 0,
      transactions: allLedger.length,
      marketVolume: completedTx.reduce((sum, t) => sum + t.price, 0),
      marketFees: completedTx.reduce((sum, t) => sum + t.fee, 0),
      marketSales: completedTx.length,
    },
    treeGoal: await goalState("tree"),
    factoryGoal: await goalState("factory"),
    myLedger: myLedger.map((l) => ({ id: l.id, kind: l.kind, amount: l.amount, note: l.note, balanceAfter: l.balanceAfter, at: l.createdAt.toISOString() })),
    myClaims: myClaims.map((c) => ({ id: c.id, key: c.claimKey, kind: c.kind, detail: c.detail, gold: c.gold, at: c.createdAt.toISOString() })),
    myPurchases: myPurchases.map((pp) => ({ id: pp.id, cosmeticId: pp.cosmeticId, priceGold: pp.priceGold, status: pp.status, at: pp.createdAt.toISOString() })),
    activeSponsors,
    revenue: await (async () => {
      // Audit Fix Batch 1: orphaned payments (sponsor deleted before this
      // fix) never count toward verified revenue.
      const sponsorIdSet = new Set((await db.select().from(schema.sponsorships)).map((sp) => sp.id));
      const payments = (await db.select().from(schema.sponsorPayments))
        .filter((pp) => sponsorIdSet.has(pp.sponsorId));
      const byCurrency: Record<string, number> = {};
      for (const pp of payments) byCurrency[pp.currency] = (byCurrency[pp.currency] ?? 0) + pp.amountMinor;
      const totals = Object.entries(byCurrency).map(([currency, minor]) => ({ currency, amount: minor / 100 }));
      return { realMoneyReceived: totals, currency: null as string | null,
        note: payments.length === 0
          ? "No payment provider is connected and no verified sponsorship payments are recorded. Cosmetics cost SNOW GOLD earned in-game; real-money revenue is $0."
          : "Verified revenue is staff-recorded sponsorship payments only. No payment provider is connected; cosmetics cost SNOW GOLD earned in-game." };
    })(),
  };
  const mySessions = await db.select().from(schema.sessions)
    .where(eq(schema.sessions.accountId, account.id));
  const myFeedback = (await loadReleaseGate(db)).feedback
    .filter((e) => e.accountId === account.id)
    .sort((a, b) => b.at - a.at).slice(0, 20)
    .map((e) => ({ id: e.id, category: e.category, satisfaction: e.satisfaction,
      visualRating: e.visualRating, performanceRating: e.performanceRating,
      message: e.message, device: e.device, status: e.status,
      createdAt: new Date(e.at).toISOString() }));
  const myTickets = (await db.select().from(schema.supportTickets)
    .where(eq(schema.supportTickets.accountId, account.id))
    .orderBy(desc(schema.supportTickets.id)).limit(20))
    .map((t) => ({ id: t.id, kind: t.kind, category: t.category, title: t.title,
      detail: t.detail, status: t.status, staffReply: t.staffReply,
      createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString() }));

  // ---- Growth Engine state for this player (real records only) ----
  const growthState = await loadGrowth(db);
  const nowG = Date.now();
  const weekG = isoWeekKey(nowG);
  const heroNameOf = (accountId: number) =>
    parsed.find((p) => p.accountId === accountId)?.st.name ?? null;
  const myClaimRows = await db.select().from(schema.rewardClaims)
    .where(eq(schema.rewardClaims.accountId, account.id));
  const claimedKeys = new Set(myClaimRows.map((c) => c.claimKey));
  const referralGoldThisMonth = myClaimRows
    .filter((c) => c.kind === "referral" && monthKey(c.createdAt.getTime()) === monthKey(nowG))
    .reduce((s, c) => s + c.gold, 0);
  const myReferrals = await Promise.all(
    Object.entries(growthState.referrals)
      .filter(([, r]) => r.referrerId === account.id)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 50)
      .map(async ([referredId, r]) => {
        const rid = Number(referredId);
        const facts = await referredFacts(db, rid);
        return {
          referredAccountId: rid,
          heroName: heroNameOf(rid),
          joinedAt: new Date(r.at).toISOString(),
          review: r.review,
          totalLevel: facts.heroExists ? facts.totalLevel : null,
          milestones: REFERRAL_MILESTONES.map((m) => ({
            id: m.id, name: m.name, rewardGold: m.rewardGold,
            met: milestoneMet(m.id, facts),
            claimed: claimedKeys.has(`referral:${rid}:${m.id}`),
          })),
        };
      }));
  const myReferralRecord = growthState.referrals[String(account.id)] ?? null;
  const myGuildRow = guildMemberRows.find((g) => g.accountId === account.id) ?? null;
  const mission = guildMissionFor(weekG);
  let guildMissionState: unknown = null;
  if (myGuildRow && char) {
    const members = guildMemberRows.filter((g) => g.guildId === myGuildRow.guildId);
    let progress = 0, myContribution = 0;
    for (const m of members) {
      const hero = parsed.find((p) => p.accountId === m.accountId);
      if (!hero || hero.st.growth.weeklyWeek !== weekG) continue;
      const delta = Math.max(0, (hero.st.counters[mission.counter] ?? 0)
        - (hero.st.growth.weeklyBaselines[mission.counter] ?? 0));
      progress += delta;
      if (m.accountId === account.id) myContribution = delta;
    }
    guildMissionState = {
      ...mission, week: weekG, progress, myContribution,
      guildName: guildRows.find((g) => g.id === myGuildRow.guildId)?.name ?? "Guild",
      claimed: claimedKeys.has(`guild_mission:${weekG}:${myGuildRow.guildId}`),
      endsAt: new Date(weekEndsAt(nowG)).toISOString(),
    };
  }
  const recruitingGuilds = guildRows
    .filter((g) => growthState.guildRecruitment[String(g.id)]?.recruiting)
    .map((g) => ({
      id: g.id, name: g.name, description: g.description,
      pitch: growthState.guildRecruitment[String(g.id)]?.pitch ?? "",
      members: guildMemberRows.filter((m) => m.guildId === g.id).length,
      totalXp: guildMemberRows.filter((m) => m.guildId === g.id)
        .reduce((s, m) => s + Object.values(
          parsed.find((p) => p.accountId === m.accountId)?.st.skills ?? {})
          .reduce((a, v) => a + v, 0), 0),
      mine: myGuildRow?.guildId === g.id,
      requested: growthState.guildJoinRequests.some((r) =>
        r.guildId === g.id && r.accountId === account.id && r.status === "pending"),
    }))
    .sort((a, b) => b.totalXp - a.totalXp).slice(0, 30);
  const profileDirectory = parsed
    .filter((p) => p.accountId !== null)
    .map((p) => {
      const profile = growthState.profiles[String(p.accountId)];
      const gm = guildMemberRows.find((g) => g.accountId === p.accountId);
      return {
        accountId: p.accountId as number, heroName: p.st.name,
        outfit: p.st.outfit, hair: p.st.hair, pet: p.st.pet,
        totalLevel: totalLevel(p.st),
        guild: gm ? guildRows.find((g) => g.id === gm.guildId)?.name ?? null : null,
        online: p.accountId !== null && online.has(p.accountId),
        bio: profile?.bio ?? "", links: profile?.links ?? {},
        creator: growthState.creators[String(p.accountId)]?.status === "approved",
        isYou: p.accountId === account.id,
      };
    })
    .sort((a, b) => Number(b.online) - Number(a.online) || b.totalLevel - a.totalLevel)
    .slice(0, 50);
  const creatorRecord = growthState.creators[String(account.id)] ?? null;
  const growth = {
    announcements: activeAnnouncements(growthState, nowG).map((a) => ({
      id: a.id, title: a.title, body: a.body,
      startsAt: new Date(a.startsAt).toISOString(), endsAt: new Date(a.endsAt).toISOString(),
    })),
    calendar: await communityCalendar(db),
    referralMilestones: REFERRAL_MILESTONES,
    referralRules: REFERRAL_RULES,
    creatorDisclosure: CREATOR_DISCLOSURE,
    recruitingGuilds,
    profiles: profileDirectory,
    me: {
      referralCode: growthState.codes[String(account.id)]
        ? formatReferralCode(growthState.codes[String(account.id)] as string) : null,
      referrals: myReferrals,
      referralGoldThisMonth,
      referralMonthlyCap: REFERRAL_MONTHLY_CAP_GOLD,
      referredBy: myReferralRecord ? {
        heroName: heroNameOf(myReferralRecord.referrerId),
        welcomeClaimed: claimedKeys.has("referral_welcome"),
        welcomeGold: REFERRED_WELCOME_GOLD,
      } : null,
      source: growthState.sources[String(account.id)]?.source ?? null,
      weekly: char ? {
        week: weekG,
        started: char.st.growth.weeklyWeek === weekG,
        endsAt: new Date(weekEndsAt(nowG)).toISOString(),
        challenges: weeklyChallengesFor(weekG).map((c) => ({
          ...c,
          progress: Math.min(c.target, weeklyProgress(char.st, c.counter)),
          claimed: claimedKeys.has(`weekly:${weekG}:${c.id}`),
        })),
      } : null,
      guildMission: guildMissionState,
      guildRecruitment: myGuildRow ? {
        guildId: myGuildRow.guildId,
        recruiting: growthState.guildRecruitment[String(myGuildRow.guildId)]?.recruiting ?? false,
        pitch: growthState.guildRecruitment[String(myGuildRow.guildId)]?.pitch ?? "",
        canManage: myGuildRow.role === "leader" || myGuildRow.role === "officer",
        joinRequests: (myGuildRow.role === "leader" || myGuildRow.role === "officer")
          ? growthState.guildJoinRequests
              .filter((r) => r.guildId === myGuildRow.guildId && r.status === "pending")
              .map((r) => ({ id: r.id, accountId: r.accountId, heroName: heroNameOf(r.accountId),
                at: new Date(r.at).toISOString() }))
          : [],
      } : null,
      returning: char ? {
        eligible: char.st.growth.returningEligibleAt > 0
          && !claimedKeys.has(`returning:${char.st.growth.returningEligibleAt}`),
        rewardGold: RETURNING_REWARD_GOLD,
        absenceDays: RETURNING_ABSENCE_DAYS,
      } : null,
      profile: growthState.profiles[String(account.id)] ?? { bio: "", links: {}, updatedAt: 0 },
      creator: creatorRecord ? {
        status: creatorRecord.status, platform: creatorRecord.platform,
        channelUrl: creatorRecord.channelUrl,
        appliedAt: new Date(creatorRecord.appliedAt).toISOString(),
        reviewNote: creatorRecord.reviewNote,
        bonusGold: CREATOR_BONUS_GOLD,
        referredHeroes: myReferrals.length,
        referredLevel20: myReferrals.filter((r) => (r.totalLevel ?? 0) >= 20).length,
        bonusPaid: myClaimRows.filter((c) => c.kind === "creator_bonus")
          .reduce((s, c) => s + c.gold, 0),
      } : null,
    },
  };

  return {
    character: char?.st ?? null,
    listings: listings.map((l) => ({
      id: l.id, item: l.itemId, qty: l.qty, price: l.price,
      seller: l.sellerName ?? "Unknown hero", mine: l.accountId === account.id,
    })),
    chat: chat.filter((c) => c.channel === "global").reverse()
      .map((c) => ({ id: c.id, sender: c.sender, text: c.text, at: c.createdAt.toISOString(), channel: c.channel })),
    settings,
    catalog,
    account: {
      username: account.username, role: staffRole(account) ?? account.role,
      createdAt: account.createdAt.toISOString(),
      lastLoginAt: account.lastLoginAt?.toISOString() ?? null,
      sessionCount: mySessions.length,
    },
    others, leaderboard, phase5, phase6,
    commercial: char ? (() => {
      const st = char.st;
      const now = Date.now();
      const points = seasonPoints(st.counters);
      const nextTier = SEASON.tiers.find((t) => points < t.points) ?? null;
      const totalLvl = totalLevel(st);
      return {
        paymentsEnabled: PAYMENTS_ENABLED,
        membership: {
          status: membershipStatus(st.commercial.membership, now),
          active: isMember(st.commercial.membership, now),
          planId: st.commercial.membership?.planId ?? null,
          source: st.commercial.membership?.source ?? null,
          expiresAt: st.commercial.membership ? new Date(st.commercial.membership.expiresAt).toISOString() : null,
          cancelledAt: st.commercial.membership?.cancelledAt ? new Date(st.commercial.membership.cancelledAt).toISOString() : null,
        },
        seasonPass: {
          seasonId: st.commercial.seasonPass.seasonId,
          premium: st.commercial.seasonPass.premium,
          premiumSource: st.commercial.seasonPass.premiumSource,
          points,
          maxPoints: SEASON.missions.reduce((sum, m) => sum + m.points, 0),
          missions: seasonMissionProgress(st.counters),
          claimedFree: st.commercial.seasonPass.claimedFree,
          claimedPremium: st.commercial.seasonPass.claimedPremium,
          nextTier: nextTier ? { tier: nextTier.tier, points: nextTier.points, remaining: nextTier.points - points } : null,
        },
        onboarding: {
          ...onboardingProgress(st.counters, st.commercial.onboarding),
          welcomedAt: st.commercial.onboarding.welcomedAt,
          dismissedAt: st.commercial.onboarding.dismissedAt,
          completedAt: st.commercial.onboarding.completedAt,
        },
        appearanceSlots: st.commercial.appearanceSlots,
        appearanceSlotLimit: appearanceSlotLimit(st.commercial.membership, now),
        purchaseHistory: purchaseHistory(paymentLedger, account.id),
        purchaseHistoryNote: PAYMENTS_ENABLED
          ? "Real-money orders on this account. SNOW GOLD cosmetic purchases are listed separately in the Shop."
          : "No real-money purchases: payments are not enabled and nothing is on sale. SNOW GOLD cosmetic purchases are listed separately in the Shop.",
        goals: {
          totalLevel: totalLvl,
          nextUnlocks: [
            ...(totalLvl < 12 ? [{ label: "Frozen Mines unlock", detail: `Total level ${totalLvl}/12`, remaining: 12 - totalLvl }] : []),
            ...(totalLvl < 20 ? [{ label: "Ice Kingdom unlock", detail: `Total level ${totalLvl}/20`, remaining: 20 - totalLvl }] : []),
            ...(totalLvl >= 20 && totalLvl < 24 ? [{ label: "Frostfall Capital unlock", detail: `Total level ${totalLvl}/24 — Kingdom 2.0 begins`, remaining: 24 - totalLvl }] : []),
            ...(totalLvl >= 24 && totalLvl < 72 ? [{ label: "Celestial Ice Palace unlock", detail: `Total level ${totalLvl}/72 — the endgame palace`, remaining: 72 - totalLvl }] : []),
            ...(totalLvl >= 72 ? [{ label: "All fourteen worlds unlocked", detail: "Guild raid, mastery tiers and Mythic dungeons await", remaining: 0 }] : []),
          ],
          dailyReady: st.lastDaily !== new Date().toISOString().slice(0, 10),
          dailyStreak: st.dailyStreak,
          dailyResetsAt: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1)).toISOString(),
        },
      };
    })() : null,
    phase7: {
      maintenance: wcfg.maintenance, maintenanceMessage: wcfg.maintenanceMessage,
      myRole: staffRole(account),
      customEvents: await (async () => {
        const liveops = await loadLiveOps(db);
        const nowMs = Date.now();
        return customEventRows.filter((e) => e.active === 1).map((e) => {
          const meta = liveops.eventMeta[e.id];
          const kind = meta?.kind ?? "seasonal_campaign";
          const recurring = kind === "daily_challenge" || kind === "weekly_challenge";
          const periodSuffix = kind === "daily_challenge"
            ? `:${new Date(nowMs).toISOString().slice(0, 10)}`
            : kind === "weekly_challenge" ? `:${isoWeekKey(nowMs)}` : "";
          const mine = myClaimRows
            .filter((c) => c.claimKey === `custom_event:${e.id}`
              || c.claimKey.startsWith(`custom_event:${e.id}:`))
            .sort((a, b) => b.id - a.id);
          let baseline = 0;
          if (recurring && mine[0]) {
            const match = /@(\d+)$/.exec(mine[0].detail);
            baseline = match ? Number(match[1]) : 0;
          }
          const counterValue = char?.st.counters[e.counter] ?? 0;
          return {
            id: e.id, name: e.name, icon: e.icon, desc: e.description, rules: e.rules,
            counter: e.counter, target: e.target, gold: e.gold, itemId: e.itemId,
            kind, kindLabel: EVENT_KIND_LABELS[kind],
            rewardBadge: meta?.rewardBadge
              ? EVENT_BADGES.find((b) => b.id === meta.rewardBadge)?.name ?? null : null,
            rewardCosmetic: meta?.rewardCosmetic
              ? COSMETICS.find((c) => c.id === meta.rewardCosmetic)?.name ?? null : null,
            progress: Math.max(0, counterValue - baseline),
            claimed: claimedKeys.has(`custom_event:${e.id}${periodSuffix}`),
            startsAt: e.startsAt.toISOString(), endsAt: e.endsAt.toISOString(),
            live: nowMs >= e.startsAt.getTime() && nowMs <= e.endsAt.getTime(),
          };
        });
      })(),
    },
    phase8: { ...(await betaStatus(db)), myTickets, myFeedback },
    expansion: char ? await expansionPublicState(db, account, char.st, parsed) : null,
    growth,
    launch: publicLaunch(await loadLaunch(db), claimedKeys),
    ecosystem: await ecosystemPayload(db, account),
    legacyAvailable: false,
    accountCount: (await db.select().from(schema.accounts)).length,
  };
}

async function respond(ctx: Ctx, account: Account | null, out: Outcome) {
  ctx.invalidateQueries();
  return {
    ok: out.ok, message: out.message,
    state: out.noState ? null : await fullState(ctx, account),
    sessionToken: out.sessionToken ?? null,
    recoveryCode: out.recoveryCode ?? null,
    mp: out.mp ?? null,
    adminDenied: out.adminDenied ?? false,
    exportData: out.exportData ?? null,
  };
}

// Authenticated, serialized, rate-limited, idempotent action wrapper.
async function guard(
  ctx: Ctx, args: { sessionToken?: string; requestId?: string }, actionName: string,
  fn: (db: Db, account: Account) => Promise<Outcome>,
) {
  return exclusive(async () => {
    const db = ctx.db<typeof schema>();
    const account = await resolveSession(db, args.sessionToken);
    if (!account) {
      return respond(ctx, null, { ok: false, message: "Please log in to play Christmas Kingdom." });
    }
    const group = actionName === "chat" ? "chat" : actionName === "sync" ? "sync" : "game";
    const limit = group === "chat" ? 20 : group === "sync" ? 120 : 240;
    if (rateLimited(`${account.id}:${group}`, limit, 60_000)) {
      if (!rateLimited(`seclog:${account.id}`, 1, 300_000)) {
        await securityEvent(db, account.id, "rate_limit", `${account.username} hit the ${group} rate limit (${actionName})`);
      }
      return respond(ctx, account, { ok: false, message: "Slow down a moment — too many actions at once." });
    }
    if (actionName !== "admin" && actionName !== "sync" && !staffRole(account)) {
      const wcfg = await worldConfig(db);
      if (wcfg.maintenance) {
        return respond(ctx, account, { ok: false, message: `🛠️ ${wcfg.maintenanceMessage}` });
      }
    }
    if (args.requestId && actionName !== "move" && actionName !== "sync") {
      const prior = await db.select().from(schema.processedRequests)
        .where(and(eq(schema.processedRequests.accountId, account.id),
          eq(schema.processedRequests.requestId, args.requestId))).limit(1);
      if (prior[0]) {
        return respond(ctx, account, { ok: prior[0].ok === 1, message: prior[0].message });
      }
    }
    const startedAt = Date.now();
    let out: Outcome;
    try {
      out = await fn(db, account);
    } catch (error) {
      // Error monitoring: record durably (throttled) + in memory, and fail
      // the single action instead of crashing the request. The idempotency
      // key is not stored, so the player can safely retry.
      const message = error instanceof Error ? error.message : String(error);
      recordApiError(actionName, message);
      recordApiSample(actionName, Date.now() - startedAt);
      if (!rateLimited(`action_error:${actionName}`, 5, 3600_000)) {
        await securityEvent(db, account.id, "action_error",
          `${actionName} failed for ${account.username}: ${message.slice(0, 200)}`);
      }
      return respond(ctx, account, {
        ok: false,
        message: "Something went wrong on the kingdom servers. Your progress is safe — please try again.",
      });
    }
    recordApiSample(actionName, Date.now() - startedAt);
    if (args.requestId && actionName !== "move" && actionName !== "sync") {
      await db.insert(schema.processedRequests).values({
        accountId: account.id, requestId: args.requestId, action: actionName,
        ok: out.ok ? 1 : 0, message: out.message.slice(0, 500),
      }).catch(() => undefined);
      await db.delete(schema.processedRequests)
        .where(lt(schema.processedRequests.createdAt, new Date(Date.now() - 7 * 24 * 3600 * 1000)))
        .catch(() => undefined);
    }
    // Account may have been deleted by the action itself (Phase 8 fix: the
    // old check compared against a name that was never passed).
    const stillValid = out.accountDeleted ? null : account;
    return respond(ctx, stillValid, out);
  });
}

const itemArg = z.object({ ...auth, item: z.string().min(1).max(40), qty: z.number().int().min(1).max(999).default(1) });
const usernameArg = z.string().trim().min(3).max(20).regex(/^[A-Za-z0-9_]+$/, "Letters, numbers and underscores only.");
const passwordArg = z.string().min(8).max(72);


// ---- Phase 7 command center data builders (real rows only, permission-filtered) ----
function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0] ?? {});
  const esc = (v: unknown) => {
    let text = v === null || v === undefined ? "" : String(v);
    // Phase 8: neutralise spreadsheet formula injection (=, +, -, @, tab, CR).
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}

async function integrityReport(db: Db) {
  const accountRows = await db.select().from(schema.accounts);
  const charRows = await db.select().from(schema.characters);
  const claimRows = await db.select().from(schema.rewardClaims);
  const listingRows = await db.select().from(schema.listings);
  const sessionRows = await db.select().from(schema.sessions);
  const presenceRows = await db.select().from(schema.presence);
  const guildMemberRows = await db.select().from(schema.guildMembers);
  const accountIds = new Set(accountRows.map((a) => a.id));
  const checks: { check: string; ok: boolean; detail: string }[] = [];
  const orphanChars = charRows.filter((c) => c.accountId !== null && !accountIds.has(c.accountId));
  checks.push({ check: "Characters belong to accounts", ok: orphanChars.length === 0, detail: `${orphanChars.length} orphan character(s)` });
  const negative = charRows.filter((c) => (normalizeCharacter(JSON.parse(c.state) as CharState).gold ?? 0) < 0);
  checks.push({ check: "No negative SNOW GOLD balances", ok: negative.length === 0, detail: `${negative.length} hero(es) below zero` });
  const claimKeys = new Map<string, number>();
  for (const c of claimRows) claimKeys.set(`${c.accountId}:${c.claimKey}`, (claimKeys.get(`${c.accountId}:${c.claimKey}`) ?? 0) + 1);
  const dupClaims = [...claimKeys.values()].filter((n) => n > 1).length;
  checks.push({ check: "Reward claims unique per account+key", ok: dupClaims === 0, detail: `${dupClaims} duplicated claim key(s) of ${claimRows.length} claims` });
  const badListings = listingRows.filter((l) => !ITEMS[l.itemId]);
  checks.push({ check: "Marketplace listings reference real items", ok: badListings.length === 0, detail: `${badListings.length} invalid listing(s) of ${listingRows.length}` });
  const expired = sessionRows.filter((s) => s.expiresAt.getTime() < Date.now());
  checks.push({ check: "Expired sessions", ok: true, detail: `${expired.length} expired of ${sessionRows.length} sessions (rejected at login check)` });
  const stalePresence = presenceRows.filter((pr) => Date.now() - pr.updatedAt.getTime() >= PRESENCE_TTL_MS);
  checks.push({ check: "Presence freshness", ok: true, detail: `${presenceRows.length - stalePresence.length} live, ${stalePresence.length} stale (ignored after 15s)` });
  const orphanMembers = guildMemberRows.filter((m) => !accountIds.has(m.accountId));
  checks.push({ check: "Guild members belong to accounts", ok: orphanMembers.length === 0, detail: `${orphanMembers.length} orphan membership(s)` });
  const supers = accountRows.filter((a) => staffRole(a) === "super_admin");
  checks.push({ check: "At least one Super Admin", ok: supers.length >= 1, detail: `${supers.length} Super Admin account(s)` });
  // Audit Fix Batch 1 (read-only): ledger-versus-balance reconciliation.
  // Every SNOW GOLD movement goes through gainGold(), so each hero's ledger
  // sum (and last balanceAfter) must equal the stored balance. A mismatch
  // means a partial write (e.g. ledger row without the character save).
  const ledgerRows = await db.select().from(schema.ledger);
  const ledgerByChar = new Map<number, { sum: number; lastBalance: number | null; lastId: number }>();
  for (const l of ledgerRows) {
    if (l.characterId === null) continue;
    const entry = ledgerByChar.get(l.characterId) ?? { sum: 0, lastBalance: null, lastId: 0 };
    entry.sum += l.amount;
    if (l.id > entry.lastId) { entry.lastId = l.id; entry.lastBalance = l.balanceAfter; }
    ledgerByChar.set(l.characterId, entry);
  }
  const mismatched = charRows.filter((c) => {
    const gold = normalizeCharacter(JSON.parse(c.state) as CharState).gold;
    const entry = ledgerByChar.get(c.id);
    if (!entry) return gold !== 0;
    return entry.sum !== gold || (entry.lastBalance !== null && entry.lastBalance !== gold);
  });
  checks.push({ check: "Ledger reconciles with SNOW GOLD balances", ok: mismatched.length === 0,
    detail: mismatched.length === 0
      ? `${charRows.length} hero balance(s) match their ledger sum and last balance-after`
      : `${mismatched.length} hero(es) do not reconcile (character ids: ${mismatched.map((c) => c.id).join(", ")}) — investigate before granting or reversing currency` });
  const sponsorRows = await db.select().from(schema.sponsorships);
  const sponsorIds = new Set(sponsorRows.map((sp) => sp.id));
  const paymentRows = await db.select().from(schema.sponsorPayments);
  const orphanPayments = paymentRows.filter((pp) => !sponsorIds.has(pp.sponsorId));
  checks.push({ check: "Sponsor payments belong to sponsors", ok: orphanPayments.length === 0,
    detail: orphanPayments.length === 0
      ? `${paymentRows.length} payment(s), none orphaned`
      : `${orphanPayments.length} orphaned payment(s) excluded from verified revenue totals` });
  return { at: new Date().toISOString(), checks, healthy: checks.every((c) => c.ok) };
}

async function buildReport(db: Db, type: string): Promise<{ slug: string; title: string; note: string; rows: Record<string, unknown>[] }> {
  const accountRows = await db.select().from(schema.accounts);
  const charRows = await db.select().from(schema.characters);
  const ledgerRows = await db.select().from(schema.ledger);
  const sessionRows = await db.select().from(schema.sessions);
  const chatRows = await db.select().from(schema.chatLog);
  const claimRows = await db.select().from(schema.rewardClaims);
  const marketRows = await db.select().from(schema.marketTransactions);
  const purchaseRows = await db.select().from(schema.purchases);
  const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
  const activeOn = (from: number, to: number) => {
    const ids = new Set<number>();
    for (const r of sessionRows) if (r.lastSeenAt.getTime() >= from && r.lastSeenAt.getTime() < to) ids.add(r.accountId);
    for (const r of ledgerRows) if (r.accountId !== null && r.createdAt.getTime() >= from && r.createdAt.getTime() < to) ids.add(r.accountId);
    for (const r of chatRows) if (r.accountId !== null && r.createdAt.getTime() >= from && r.createdAt.getTime() < to) ids.add(r.accountId);
    return ids.size;
  };
  if (type === "daily_players") {
    const rows: Record<string, unknown>[] = [];
    for (let i = 13; i >= 0; i--) {
      const start = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() - i);
      rows.push({ date: dayKey(start),
        registrations: accountRows.filter((a) => a.createdAt.getTime() >= start && a.createdAt.getTime() < start + 86400000).length,
        activePlayers: activeOn(start, start + 86400000),
        chatMessages: chatRows.filter((c) => c.createdAt.getTime() >= start && c.createdAt.getTime() < start + 86400000).length });
    }
    return { slug: "daily-players", title: "Daily player report (14 days)", note: "Active = session, ledger or chat activity that UTC day.", rows };
  }
  if (type === "weekly_activity") {
    const rows: Record<string, unknown>[] = [];
    for (let i = 7; i >= 0; i--) {
      const start = Date.now() - (i + 1) * 7 * 86400000;
      const end = Date.now() - i * 7 * 86400000;
      rows.push({ weekStarting: dayKey(start), activePlayers: activeOn(start, end),
        registrations: accountRows.filter((a) => a.createdAt.getTime() >= start && a.createdAt.getTime() < end).length,
        questClaims: claimRows.filter((c) => c.kind === "quest" && c.createdAt.getTime() >= start && c.createdAt.getTime() < end).length,
        eventClaims: claimRows.filter((c) => c.kind !== "quest" && c.createdAt.getTime() >= start && c.createdAt.getTime() < end).length,
        goldEarned: ledgerRows.filter((l) => l.amount > 0 && l.createdAt.getTime() >= start && l.createdAt.getTime() < end).reduce((s, l) => s + l.amount, 0) });
    }
    return { slug: "weekly-activity", title: "Weekly activity report (8 weeks)", note: "Rolling 7-day windows ending today.", rows };
  }
  if (type === "monthly_economy") {
    const rows: Record<string, unknown>[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i);
      const start = d.getTime();
      const endDate = new Date(start); endDate.setUTCMonth(endDate.getUTCMonth() + 1);
      const end = endDate.getTime();
      const inRange = (t: number) => t >= start && t < end;
      rows.push({ month: dayKey(start).slice(0, 7),
        goldEarned: ledgerRows.filter((l) => l.amount > 0 && inRange(l.createdAt.getTime())).reduce((s, l) => s + l.amount, 0),
        goldSpent: ledgerRows.filter((l) => l.amount < 0 && inRange(l.createdAt.getTime())).reduce((s, l) => s - l.amount, 0),
        transactions: ledgerRows.filter((l) => inRange(l.createdAt.getTime())).length,
        marketVolume: marketRows.filter((t) => t.status === "completed" && inRange(t.createdAt.getTime())).reduce((s, t) => s + t.price, 0),
        feesBurned: marketRows.filter((t) => t.status === "completed" && inRange(t.createdAt.getTime())).reduce((s, t) => s + t.fee, 0),
        cosmeticSalesGold: purchaseRows.filter((pp) => pp.status === "completed" && inRange(pp.createdAt.getTime())).reduce((s, pp) => s + pp.priceGold, 0) });
    }
    return { slug: "monthly-economy", title: "Monthly economy report (6 months)", note: "SNOW GOLD is in-game coin only.", rows };
  }
  if (type === "events") {
    const kinds = new Map<string, { claims: number; gold: number; players: Set<number> }>();
    for (const c of claimRows) {
      const entry = kinds.get(c.kind) ?? { claims: 0, gold: 0, players: new Set<number>() };
      entry.claims += 1; entry.gold += c.gold; entry.players.add(c.accountId);
      kinds.set(c.kind, entry);
    }
    const customRows = await db.select().from(schema.customEvents);
    const rows: Record<string, unknown>[] = [...kinds.entries()].map(([kind, v]) => ({
      event: kind, claims: v.claims, participants: v.players.size, goldPaid: v.gold }));
    for (const ev of customRows) {
      const claims = claimRows.filter((c) => c.claimKey === `custom_event:${ev.id}`);
      rows.push({ event: `custom: ${ev.name}`, claims: claims.length,
        participants: new Set(claims.map((c) => c.accountId)).size,
        goldPaid: claims.reduce((s, c) => s + c.gold, 0),
        window: `${ev.startsAt.toISOString().slice(0, 10)} to ${ev.endsAt.toISOString().slice(0, 10)}`, active: ev.active === 1 });
    }
    return { slug: "events", title: "Event participation report", note: "From once-only reward claim rows.", rows };
  }
  if (type === "marketplace") {
    const nameOf = (id: number) => accountRows.find((a) => a.id === id)?.username ?? `#${id}`;
    return { slug: "marketplace", title: "Marketplace report", note: "Every completed/reversed player sale with burned fee.",
      rows: marketRows.map((t) => ({ id: t.id, seller: nameOf(t.sellerId), buyer: nameOf(t.buyerId),
        item: ITEMS[t.itemId]?.name ?? t.itemId, qty: t.qty, price: t.price, feeBurned: t.fee,
        status: t.status, at: t.createdAt.toISOString() })) };
  }
  if (type === "security") {
    const secRows = await db.select().from(schema.securityEvents).orderBy(desc(schema.securityEvents.id)).limit(500);
    const auditRows = (await db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.id)).limit(500))
      .filter((a) => a.action.startsWith("admin_") || a.action === "staff_note");
    return { slug: "security", title: "Security report", note: "Security events plus staff action audit (no credentials).",
      rows: [
        ...secRows.map((e) => ({ source: "security_event", kind: e.kind, accountId: e.accountId, detail: e.detail, at: e.createdAt.toISOString() })),
        ...auditRows.map((a) => ({ source: "admin_audit", kind: a.action, accountId: a.accountId, detail: a.detail, at: a.createdAt.toISOString() })),
      ].sort((a, b) => String(b.at).localeCompare(String(a.at))) };
  }
  if (type === "sponsors" || type === "revenue") {
    const sponsorRows = await db.select().from(schema.sponsorships);
    const paymentRows = await db.select().from(schema.sponsorPayments);
    const impressionRows = await db.select().from(schema.sponsorImpressions);
    if (type === "sponsors") {
      return { slug: "sponsors", title: "Sponsor report", note: "Impressions = unique player-days the sponsor credit was shown. Only approved-agreement, active, in-window sponsors are ever displayed.",
        rows: sponsorRows.map((sp) => {
          const payments = paymentRows.filter((pp) => pp.sponsorId === sp.id);
          const meta = parseSponsorMeta(sp.notes);
          return { brand: sp.brand, status: sp.status, contact: sp.contact, valueNote: sp.valueNote,
            agreementApproved: meta.agreementApproved, campaignType: meta.campaignType,
            placement: meta.placement, displayable: sponsorDisplayable(sp, Date.now()),
            startsAt: sp.startsAt?.toISOString() ?? "", endsAt: sp.endsAt?.toISOString() ?? "",
            impressions: impressionRows.filter((i) => i.sponsorId === sp.id).length,
            verifiedPayments: payments.length,
            verifiedTotal: payments.map((pp) => `${(pp.amountMinor / 100).toFixed(2)} ${pp.currency}`).join("; ") };
        }) };
    }
    return { slug: "verified-revenue", title: "Verified revenue report",
      note: "Only staff-recorded verified sponsorship payments for existing sponsors (orphaned payments excluded). No payment provider is connected; player purchases are SNOW GOLD only, so other real-money revenue is $0.",
      rows: paymentRows.filter((pp) => sponsorRows.some((sp) => sp.id === pp.sponsorId)).map((pp) => ({
        sponsor: sponsorRows.find((sp) => sp.id === pp.sponsorId)?.brand ?? `#${pp.sponsorId}`,
        amount: (pp.amountMinor / 100).toFixed(2), currency: pp.currency, reference: pp.reference,
        verifiedByAccountId: pp.verifiedBy, at: pp.createdAt.toISOString() })) };
  }
  if (type === "players") {
    return { slug: "players", title: "Player report", note: "No passwords, recovery codes or session data.",
      rows: accountRows.map((a) => {
        const row = charRows.find((c) => c.accountId === a.id);
        const st = row ? normalizeCharacter(JSON.parse(row.state) as CharState) : null;
        return { accountId: a.id, username: a.username, role: staffRole(a) ?? a.role, disabled: a.disabled === 1,
          hero: st?.name ?? "", totalLevel: st ? totalLevel(st) : "", gold: st?.gold ?? "",
          questsDone: st?.doneQuests.length ?? "", createdAt: a.createdAt.toISOString(),
          lastLoginAt: a.lastLoginAt?.toISOString() ?? "" };
      }) };
  }
  const nameOf = (id: number | null) => id === null ? "" : accountRows.find((a) => a.id === id)?.username ?? `#${id}`;
  return { slug: "ledger", title: "SNOW GOLD ledger report", note: "Every currency movement with balance-after.",
    rows: ledgerRows.map((l) => ({ id: l.id, account: nameOf(l.accountId), kind: l.kind, amount: l.amount,
      balanceAfter: l.balanceAfter, note: l.note, at: l.createdAt.toISOString() })) };
}

/** Build a daily/weekly operations report from verified rows. Used by the
 *  Live Ops auto-generation on staff open and the manual generate action. */
async function generateOpsReport(
  db: Db, kind: "daily" | "weekly", generatedBy: string,
  openAlerts: { severity: string; title: string }[] = [],
): Promise<string> {
  const now = Date.now();
  const periodMs = kind === "daily" ? 24 * 3600_000 : 7 * 24 * 3600_000;
  const since = now - periodMs;
  const inPeriod = (at: number) => at >= since;
  const accountRows = await db.select().from(schema.accounts);
  const charRows = await db.select().from(schema.characters);
  const sessionRows = await db.select().from(schema.sessions);
  const ledgerRows = await db.select().from(schema.ledger);
  const claimRows = await db.select().from(schema.rewardClaims);
  const marketRows = await db.select().from(schema.marketTransactions);
  const ticketRows = await db.select().from(schema.supportTickets);
  const securityRows = await db.select().from(schema.securityEvents);
  const backupRows = await db.select().from(schema.backupRecords)
    .orderBy(desc(schema.backupRecords.id)).limit(5);
  const sponsorRows = await db.select().from(schema.sponsorships);
  const paymentRows = (await db.select().from(schema.sponsorPayments))
    .filter((pp) => sponsorRows.some((sp) => sp.id === pp.sponsorId));
  const expenses = await loadExpenses(db);
  const liveops = await loadLiveOps(db);
  const support = supportStats(ticketRows.map((t) => ({
    id: t.id, kind: t.kind, category: t.category, status: t.status,
    createdAt: t.createdAt.getTime(), updatedAt: t.updatedAt.getTime(),
  })), liveops.ticketMeta, now);
  const online = await onlineMap(db);
  const wcfg = await worldConfig(db);
  const circulation = charRows.reduce((sum, c) =>
    sum + (normalizeCharacter(JSON.parse(c.state) as CharState).gold ?? 0), 0);
  const activeSince = (days: number) => {
    const from = now - days * 24 * 3600_000;
    const ids = new Set<number>();
    for (const r of sessionRows) if (r.lastSeenAt.getTime() >= from) ids.add(r.accountId);
    for (const r of ledgerRows) if (r.accountId !== null && r.createdAt.getTime() >= from) ids.add(r.accountId);
    for (const a of accountRows) if (a.lastLoginAt && a.lastLoginAt.getTime() >= from) ids.add(a.id);
    return ids.size;
  };
  const periodClaims = claimRows.filter((c) => inPeriod(c.createdAt.getTime()));
  const topKinds = new Map<string, { claims: number; gold: number }>();
  for (const c of periodClaims) {
    const entry = topKinds.get(c.kind) ?? { claims: 0, gold: 0 };
    entry.claims += 1; entry.gold += c.gold; topKinds.set(c.kind, entry);
  }
  const revenueByCurrency: Record<string, number> = {};
  for (const pp of paymentRows) {
    revenueByCurrency[pp.currency] = (revenueByCurrency[pp.currency] ?? 0) + pp.amountMinor;
  }
  const expensesByCurrency: Record<string, number> = {};
  for (const e of expenses) {
    expensesByCurrency[e.currency] = (expensesByCurrency[e.currency] ?? 0) + e.amountMinor;
  }
  const metrics = apiMetrics();
  const backupSchedule = (await getSetting(db, "backup_schedule")) ?? "off";
  return buildOpsReport({
    kind, now, generatedBy,
    accounts: accountRows.length, heroes: charRows.length,
    online: online.size,
    activeSessions: sessionRows.filter((sRow) => sRow.expiresAt.getTime() > now).length,
    registrations24h: accountRows.filter((a) => now - a.createdAt.getTime() < 24 * 3600_000).length,
    registrations7d: accountRows.filter((a) => now - a.createdAt.getTime() < 7 * 24 * 3600_000).length,
    dau: activeSince(1), wau: activeSince(7), mau: activeSince(30),
    circulation,
    earnedPeriod: ledgerRows.filter((l) => inPeriod(l.createdAt.getTime()) && l.amount > 0)
      .reduce((sum, l) => sum + l.amount, 0),
    spentPeriod: ledgerRows.filter((l) => inPeriod(l.createdAt.getTime()) && l.amount < 0)
      .reduce((sum, l) => sum - l.amount, 0),
    marketVolumePeriod: marketRows
      .filter((t) => t.status === "completed" && inPeriod(t.createdAt.getTime()))
      .reduce((sum, t) => sum + t.price, 0),
    marketSalesPeriod: marketRows
      .filter((t) => t.status === "completed" && inPeriod(t.createdAt.getTime())).length,
    openTickets: support.open,
    ticketsPeriod: ticketRows.filter((t) => inPeriod(t.createdAt.getTime())).length,
    slaBreaches: support.slaBreaches,
    securityEventsPeriod: securityRows.filter((e) => inPeriod(e.createdAt.getTime())).length,
    failedLoginsPeriod: securityRows.filter((e) =>
      e.kind === "login_failed" && inPeriod(e.createdAt.getTime())).length,
    actionErrorsPeriod: securityRows.filter((e) =>
      e.kind === "action_error" && inPeriod(e.createdAt.getTime())).length,
    eventClaimsPeriod: periodClaims.length,
    topEvents: [...topKinds.entries()]
      .map(([kindName, v]) => ({ kind: kindName, claims: v.claims, gold: v.gold }))
      .sort((a, b) => b.claims - a.claims).slice(0, 5),
    alerts: openAlerts,
    revenueNote: paymentRows.length === 0
      ? "Gross real-money revenue $0 — payments disabled, no verified sponsorship payments. Membership, season pass and cosmetic real-money sales are $0 (not on sale); SNOW GOLD sales are internal currency only."
      : `Verified gross revenue is sponsorship payments only: ${Object.entries(revenueByCurrency).map(([c, minor]) => `${(minor / 100).toFixed(2)} ${c}`).join(", ")}. Player payments remain disabled.`,
    expensesNote: expenses.length === 0
      ? "Operating expenses: none recorded. Record actual expenses in the Business tab."
      : `Operating expenses recorded: ${Object.entries(expensesByCurrency).map(([c, minor]) => `${(minor / 100).toFixed(2)} ${c}`).join(", ")} across ${expenses.length} entr${expenses.length === 1 ? "y" : "ies"}. Net by currency is in Live Ops → Business intelligence.`,
    backupNote: backupRows.length === 0
      ? "No backup exists yet — create and verify one in Admin → Backup. Migrations and payment activation stay gated."
      : `Newest backup ${backupRows[0]?.createdAt.toISOString()} (verified: ${backupRows[0]?.verified === 1 ? "yes" : "no"}, schedule: ${backupSchedule}).`,
    maintenance: wcfg.maintenance,
    apiNote: metrics.overall.count === 0
      ? "API response times: no samples yet in this server process."
      : `API response times since ${metrics.since}: ${metrics.overall.count} calls, avg ${metrics.overall.avgMs}ms, p95 ${metrics.overall.p95Ms}ms, max ${metrics.overall.maxMs}ms.`,
  });
}

async function adminOverview(
  db: Db, account: Account, role: StaffRole,
  args: { action: string; search?: string; targetAccountId?: number },
  extra: Record<string, unknown>,
) {
  const now = Date.now();
  const accountRows = await db.select().from(schema.accounts).orderBy(asc(schema.accounts.id));
  const charRows = await db.select().from(schema.characters);
  const ledgerRows = await db.select().from(schema.ledger).orderBy(desc(schema.ledger.id));
  const claimRows = await db.select().from(schema.rewardClaims).orderBy(desc(schema.rewardClaims.id));
  const sessionRows = await db.select().from(schema.sessions);
  const chatRows = await db.select().from(schema.chatLog).orderBy(desc(schema.chatLog.id));
  const presenceRows = await db.select().from(schema.presence);
  const online = new Map(presenceRows.filter((pr) => now - pr.updatedAt.getTime() < PRESENCE_TTL_MS)
    .map((pr) => [pr.accountId, pr]));
  const parsed = charRows.map((row) => ({ row, st: normalizeCharacter(JSON.parse(row.state) as CharState) }));
  const heroOf = (accountId: number) => parsed.find((pp) => pp.row.accountId === accountId) ?? null;
  const nameOf = (id: number | null) => id === null ? "—" : accountRows.find((a) => a.id === id)?.username ?? `#${id}`;
  const cfg = await economyConfig(db);
  const wcfg = await worldConfig(db);
  const balances = parsed.map((pp) => pp.st.gold).sort((a, b) => a - b);
  const circulation = balances.reduce((a, b) => a + b, 0);
  const earned = ledgerRows.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0);
  const spent = ledgerRows.filter((l) => l.amount < 0).reduce((s, l) => s - l.amount, 0);
  const marketRows = await db.select().from(schema.marketTransactions).orderBy(desc(schema.marketTransactions.id));
  const purchaseRows = await db.select().from(schema.purchases).orderBy(desc(schema.purchases.id));
  const completedMarket = marketRows.filter((t) => t.status === "completed");
  const completedPurchases = purchaseRows.filter((pp) => pp.status === "completed");
  const sponsorRows = await db.select().from(schema.sponsorships).orderBy(desc(schema.sponsorships.id));
  const paymentRows = await db.select().from(schema.sponsorPayments).orderBy(desc(schema.sponsorPayments.id));
  const impressionRows = await db.select().from(schema.sponsorImpressions);
  const reportRows = await db.select().from(schema.playerReports).orderBy(desc(schema.playerReports.id));
  const securityRows = await db.select().from(schema.securityEvents).orderBy(desc(schema.securityEvents.id)).limit(200);
  const auditRows = await db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.id)).limit(200);
  const activeSince = (days: number) => {
    const since = now - days * 24 * 3600_000;
    const ids = new Set<number>();
    for (const r of sessionRows) if (r.lastSeenAt.getTime() >= since) ids.add(r.accountId);
    for (const r of ledgerRows) if (r.accountId !== null && r.createdAt.getTime() >= since) ids.add(r.accountId);
    for (const r of chatRows) if (r.accountId !== null && r.createdAt.getTime() >= since) ids.add(r.accountId);
    for (const r of accountRows) if (r.lastLoginAt && r.lastLoginAt.getTime() >= since) ids.add(r.id);
    return ids;
  };
  const dau = activeSince(1); const wau = activeSince(7); const mau = activeSince(30);
  const cohort = accountRows.filter((a) => now - a.createdAt.getTime() >= 7 * 24 * 3600_000);
  const retained = cohort.filter((a) => wau.has(a.id)).length;
  const participation: Record<string, number> = {};
  for (const c of claimRows) participation[c.kind] = (participation[c.kind] ?? 0) + 1;
  const since7 = now - 7 * 24 * 3600_000;
  const earned7 = ledgerRows.filter((l) => l.amount > 0 && l.createdAt.getTime() >= since7).reduce((s, l) => s + l.amount, 0);
  const spent7 = ledgerRows.filter((l) => l.amount < 0 && l.createdAt.getTime() >= since7).reduce((s, l) => s - l.amount, 0);
  // Suspicious signals (real rows only).
  const suspicious: { accountId: number | null; signal: string; detail: string }[] = [];
  const earned24 = new Map<number, number>();
  for (const l of ledgerRows) {
    if (l.accountId !== null && l.amount > 0 && now - l.createdAt.getTime() < 24 * 3600_000) {
      earned24.set(l.accountId, (earned24.get(l.accountId) ?? 0) + l.amount);
    }
    if (l.amount >= 5000 && now - l.createdAt.getTime() < 7 * 24 * 3600_000) {
      suspicious.push({ accountId: l.accountId, signal: "Large single credit (7d)", detail: `${l.amount} SNOW GOLD — ${l.note}` });
    }
  }
  for (const [id, amt] of earned24) if (amt >= 5000) {
    suspicious.push({ accountId: id, signal: "High gold inflow (24h)", detail: `${amt} SNOW GOLD earned in 24h — review ledger.` });
  }
  const claims24 = new Map<number, number>();
  for (const c of claimRows) if (now - c.createdAt.getTime() < 24 * 3600_000) {
    claims24.set(c.accountId, (claims24.get(c.accountId) ?? 0) + 1);
  }
  for (const [id, n] of claims24) if (n >= 20) {
    suspicious.push({ accountId: id, signal: "Many reward claims (24h)", detail: `${n} claims in 24h — review claim keys.` });
  }
  for (const e of securityRows.filter((x) => x.kind === "admin_denied").slice(0, 10)) {
    suspicious.push({ accountId: e.accountId, signal: "Admin access denied", detail: e.detail });
  }
  const pairCounts = new Map<string, number>();
  for (const t of completedMarket) {
    const key = [t.sellerId, t.buyerId].sort((a, b) => a - b).join(":");
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
  }
  for (const [pair, n] of pairCounts) if (n >= 10) {
    suspicious.push({ accountId: null, signal: "Repeated marketplace pair", detail: `Accounts ${pair} traded ${n} times — possible wash trading, review.` });
  }
  const revenueByCurrency: Record<string, number> = {};
  const validPayments = paymentRows.filter((pp) => sponsorRows.some((sp) => sp.id === pp.sponsorId));
  for (const pp of validPayments) revenueByCurrency[pp.currency] = (revenueByCurrency[pp.currency] ?? 0) + pp.amountMinor;
  const worldPopulation = WORLDS.map((w) => ({
    world: w.id, name: w.name, icon: w.id,
    online: [...online.values()].filter((pr) => pr.world === w.id).length,
    heroes: parsed.filter((pp) => pp.st.world === w.id).length,
    zones: ZONES.filter((z) => z.world === w.id).map((z) => ({
      id: z.id, name: z.name, icon: z.icon,
      online: [...online.entries()].filter(([id, pr]) => pr.world === w.id
        && zoneAt(w.id, pr.x, pr.y)?.id === z.id && heroOf(id)).length,
      discoveredBy: parsed.filter((pp) => pp.st.discoveredZones.includes(z.id)).length,
    })),
  }));
  const data: Record<string, unknown> = {
    myRole: role, permissions: permissionsOf(role),
    earned, spent, transactions: ledgerRows.length,
    config: cfg, worldConfig: wcfg,
    command: {
      accounts: accountRows.length, heroes: charRows.length,
      active24h: dau.size, active7d: wau.size, active30d: mau.size,
      online: online.size,
      worldPopulation,
      questCompletions: parsed.reduce((s, pp) => s + pp.st.doneQuests.length, 0),
      questClaims7d: claimRows.filter((c) => c.kind === "quest" && c.createdAt.getTime() >= since7).length,
      activeQuests: parsed.reduce((s, pp) => s + Object.keys(pp.st.activeQuests).length, 0),
      eventParticipation: participation,
      circulation, marketVolume: completedMarket.reduce((s, t) => s + t.price, 0),
      marketFeesBurned: completedMarket.reduce((s, t) => s + t.fee, 0),
      marketSales: completedMarket.length,
      verifiedRevenue: Object.entries(revenueByCurrency).map(([currency, minor]) => ({ currency, amount: minor / 100 })),
      realMoneyNote: validPayments.length === 0
        ? "Real-money revenue $0 — no payment provider connected, no verified sponsorship payments recorded."
        : "Verified revenue = staff-recorded sponsorship payments only. No payment provider is connected.",
      openReports: reportRows.filter((r) => r.status === "open").length,
      securityEvents24h: securityRows.filter((e) => now - e.createdAt.getTime() < 24 * 3600_000).length,
      serverHealth: {
        serverTime: new Date().toISOString(), maintenance: wcfg.maintenance,
        sessions: sessionRows.length,
        activeSessions: sessionRows.filter((sRow) => sRow.expiresAt.getTime() > now).length,
        presenceLive: online.size,
        tables: { accounts: accountRows.length, characters: charRows.length, ledger: ledgerRows.length,
          claims: claimRows.length, chat: chatRows.length, reports: reportRows.length },
      },
    },
    analytics: {
      dau: dau.size, wau: wau.size, mau: mau.size,
      accounts: accountRows.length, heroes: charRows.length,
      retention7dPct: cohort.length ? Math.round((retained / cohort.length) * 100) : null,
      retentionCohort: cohort.length,
      questCompletions: parsed.reduce((s, pp) => s + pp.st.doneQuests.length, 0),
      eventParticipation: participation,
      goldEarned7d: earned7, goldSpent7d: spent7, circulation,
      averageBalance: balances.length ? Math.round(circulation / balances.length) : 0,
      medianBalance: balances.length ? balances[Math.floor(balances.length / 2)] ?? 0 : 0,
      inflation7dPct: circulation > 0 ? Math.round(((earned7 - spent7) / circulation) * 1000) / 10 : 0,
      marketVolume: completedMarket.reduce((s, t) => s + t.price, 0),
      marketFees: completedMarket.reduce((s, t) => s + t.fee, 0),
      marketSales: completedMarket.length,
      cosmeticPurchases: completedPurchases.length,
      cosmeticSalesGold: completedPurchases.reduce((s, pp) => s + pp.priceGold, 0),
      realMoneyRevenue: Object.entries(revenueByCurrency).map(([currency, minor]) => ({ currency, amount: minor / 100 })),
    },
    suspicious,
    ...extra,
  };
  if (can(role, "economy_view") || can(role, "commercial_manage")) {
    // Business dashboard: verified records only. Membership/season counts
    // are staff test grants (sales are 0 while payments are disabled);
    // SNOW GOLD cosmetic sales stay separate from real money.
    const expenses = await loadExpenses(db);
    const memberHeroes = parsed.filter((pp) => isMember(pp.st.commercial.membership, now));
    const premiumHeroes = parsed.filter((pp) => pp.st.commercial.seasonPass.premium);
    const gross = validPayments.map((pp) => ({ currency: pp.currency, amountMinor: pp.amountMinor }));
    const totals = netProfitByCurrency(gross, [], [], expenses);
    data.commercial = {
      paymentsEnabled: PAYMENTS_ENABLED,
      paymentsNote: PAYMENTS_DISABLED_MESSAGE,
      registeredUsers: accountRows.length,
      heroes: charRows.length,
      dau: dau.size, wau: wau.size, mau: mau.size,
      retention7dPct: cohort.length ? Math.round((retained / cohort.length) * 100) : null,
      retentionCohort: cohort.length,
      retentionNote: cohort.length === 0
        ? "No account is 7+ days old yet, so retention is not measurable."
        : "Share of accounts created 7+ days ago that were active in the last 7 days.",
      membership: {
        activeMembers: memberHeroes.length,
        byPlan: Object.fromEntries(MEMBERSHIP_PLANS.map((plan) => [
          plan.id, memberHeroes.filter((pp) => pp.st.commercial.membership?.planId === plan.id).length])),
        adminGrants: parsed.filter((pp) => pp.st.commercial.membership?.source === "admin_grant").length,
        subscriptionsSold: 0,
        note: "Membership is not on sale. Active members above are staff test grants only and are not revenue.",
      },
      seasonPass: {
        premiumHolders: premiumHeroes.length,
        adminGrants: premiumHeroes.filter((pp) => pp.st.commercial.seasonPass.premiumSource === "admin_grant").length,
        passesSold: 0,
        freeClaims: parsed.reduce((sum, pp) => sum + pp.st.commercial.seasonPass.claimedFree.length, 0),
        premiumClaims: parsed.reduce((sum, pp) => sum + pp.st.commercial.seasonPass.claimedPremium.length, 0),
        note: "Premium track is not on sale. Holders above are staff test grants only.",
      },
      onboarding: {
        welcomed: parsed.filter((pp) => pp.st.commercial.onboarding.welcomedAt !== null).length,
        completed: parsed.filter((pp) => pp.st.commercial.onboarding.completedAt !== null).length,
        stepsClaimed: parsed.reduce((sum, pp) => sum + pp.st.commercial.onboarding.claimedSteps.length, 0),
      },
      cosmeticSalesGold: {
        purchases: completedPurchases.length,
        snowGold: completedPurchases.reduce((sum, pp) => sum + pp.priceGold, 0),
        reversed: purchaseRows.filter((pp) => pp.status === "reversed").length,
        note: "SNOW GOLD only — internal currency, never real-money revenue.",
      },
      sponsorship: {
        records: sponsorRows.length,
        displayable: sponsorRows.filter((sp) => sponsorDisplayable(sp, now)).length,
        impressions: impressionRows.length,
        verifiedIncome: Object.entries(revenueByCurrency).map(([currency, minor]) => ({ currency, amount: minor / 100 })),
        note: "Sponsor income is separate from player revenue. Only approved-agreement, active, in-window sponsors are displayed.",
      },
      finances: {
        totals: totals.map((t) => ({
          currency: t.currency,
          gross: t.grossMinor / 100, refunds: t.refundsMinor / 100,
          fees: t.feesMinor / 100, expenses: t.expensesMinor / 100, net: t.netMinor / 100,
        })),
        grossRevenueNote: validPayments.length === 0
          ? "Gross revenue $0 — no payment provider connected and no verified sponsorship payments recorded."
          : "Gross revenue is verified sponsorship payments only; player payments are disabled.",
        refundsNote: "Refunds $0 — payments are disabled. Sponsor payment reversal is gated on verified backup + migration.",
        feesNote: "Payment fees $0 — no payment provider is connected.",
        definitions: REVENUE_DEFINITIONS,
      },
      expenses: expenses.map((e) => ({ ...e, amount: e.amountMinor / 100 })),
      // ---- Public launch & revenue operations (Beta 0.15.0) ----
      revenue: await (async () => {
        const ledger = await loadPaymentLedger(db);
        const breakdown = revenueBreakdown(ledger,
          validPayments.map((pp) => ({ currency: pp.currency, amountMinor: pp.amountMinor })), expenses);
        return {
          categoryLabels: REVENUE_CATEGORY_LABELS,
          breakdown: breakdown.map((r) => ({
            currency: r.currency,
            byCategory: Object.fromEntries(Object.entries(r.byCategory)
              .map(([k, v]) => [k, v / 100])),
            gross: r.grossMinor / 100, refunds: r.refundsMinor / 100,
            fees: r.feesMinor / 100, expenses: r.expensesMinor / 100,
            net: r.netMinor / 100,
            ordersPaid: r.ordersPaid, ordersRefunded: r.ordersRefunded,
          })),
          ledgerOrders: ledger.orders.length,
          ledgerEvents: ledger.events.length,
          note: ledger.orders.length === 0
            ? "No real-money orders exist: payments are disabled, no provider is connected, and nothing is on sale. Cosmetic, membership and season-pass revenue are $0; sponsorship revenue counts only verified recorded payments. SNOW GOLD sales are reported separately above and never added here."
            : "Gross by category from verified paid orders plus verified sponsorship payments; refunds/fees from the payment ledger; net = gross − refunds − fees − expenses per currency.",
        };
      })(),
      launchReadiness: await (async () => {
        const backupRows = await db.select().from(schema.backupRecords);
        const gate = await loadReleaseGate(db);
        const approval = await loadOwnerApproval(db);
        const openTickets = (await db.select().from(schema.supportTickets))
          .filter((t) => t.status === "open" || t.status === "in_progress").length;
        const readiness = evaluateLaunchReadiness({
          betaMode: await betaMode(db),
          maintenanceAvailable: true,
          verifiedBackup: backupRows.some((b) => b.verified === 1),
          restoreTested: backupRows.some((b) => b.verified === 1 && b.restoreTestedAt !== null),
          humanTestersAttested: gate.attestations.human_testers?.done
            ? gate.attestations.human_testers.count ?? 0 : 0,
          paymentsEnabled: PAYMENTS_ENABLED,
          ownerApproval: approval,
          pricesSet: PRODUCT_CATALOG.every((p) => p.priceMinor !== null),
          supportOpen: openTickets,
          registeredAccounts: accountRows.length,
        });
        const launch = await loadLaunch(db);
        const growth = await loadGrowth(db);
        const ledger = await loadPaymentLedger(db);
        const payingCustomers = new Set(ledger.orders
          .filter((o) => o.status === "paid" || o.status === "partially_refunded" || o.status === "refunded")
          .map((o) => o.accountId)).size;
        return {
          ...readiness,
          ownerApproval: {
            items: OWNER_APPROVAL_ITEMS.map((def) => ({
              id: def.id, label: def.label,
              done: approval.items[def.id]?.done === true,
              by: approval.items[def.id]?.by ?? null,
              at: approval.items[def.id]?.at
                ? new Date(approval.items[def.id]?.at as number).toISOString() : null,
              note: approval.items[def.id]?.note ?? "",
            })),
            complete: ownerApprovalComplete(approval),
            canManage: can(role, "launch_approve"),
            note: "Super Admin (owner) only. Recording approval never enables payments by itself — connecting a provider is a separate, explicit step after legal/tax review.",
          },
          funnel: acquisitionFunnel({
            visitors: launch.visitors.total,
            inviteRequests: growth.inviteRequests.length,
            registrations: accountRows.length,
            heroes: charRows.length,
            tutorialCompleted: parsed.filter((pp) => pp.st.commercial.onboarding.completedAt !== null).length,
            payingCustomers,
          }),
          funnelNote: "Real counted records only. Invite-only registration caps conversion by design; paying customers stay 0 while payments are disabled.",
        };
      })(),
    };
  }
  // ---- Ecosystem 2.0 Owner Business Center + moderation queues ----
  // Verified records only; sections are permission-filtered server-side.
  {
    const eco = await loadEcosystem(db);
    const growth = await loadGrowth(db);
    const expenses = await loadExpenses(db);
    const guildRowsEco = await db.select().from(schema.guilds);
    const guildMemberRowsEco = await db.select().from(schema.guildMembers);
    const listingRowsEco = await db.select().from(schema.listings);
    const activityDays = new Map<number, Set<string>>();
    const markDay = (id: number | null, at: number) => {
      if (id === null) return;
      const set = activityDays.get(id) ?? new Set<string>();
      set.add(new Date(at).toISOString().slice(0, 10));
      activityDays.set(id, set);
    };
    for (const l of ledgerRows) markDay(l.accountId, l.createdAt.getTime());
    for (const c of chatRows) markDay(c.accountId, c.createdAt.getTime());
    for (const c of claimRows) markDay(c.accountId, c.createdAt.getTime());
    for (const a of accountRows) if (a.lastLoginAt) markDay(a.id, a.lastLoginAt.getTime());
    const retentionFor = (dayN: number) => dayRetention(
      accountRows.map((a) => ({ id: a.id, createdAt: a.createdAt.getTime() })),
      activityDays, dayN, now);
    const creatorPerf = Object.entries(growth.creators).map(([id, c]) => {
      const accountId = Number(id);
      const referrals = Object.entries(growth.referrals)
        .filter(([, r]) => r.referrerId === accountId);
      return {
        accountId, account: nameOf(accountId),
        hero: heroOf(accountId)?.st.name ?? null, status: c.status,
        platform: c.platform, referredHeroes: referrals.length,
        referralGold: claimRows.filter((x) => x.accountId === accountId && x.kind === "referral")
          .reduce((s, x) => s + x.gold, 0),
        creatorBonusPaid: claimRows.filter((x) => x.accountId === accountId && x.kind === "creator_bonus")
          .reduce((s, x) => s + x.gold, 0),
        videosApproved: eco.creatorVideos.filter((v) => v.accountId === accountId && v.status === "approved").length,
        videosPending: eco.creatorVideos.filter((v) => v.accountId === accountId && v.status === "pending").length,
        campaignsApproved: eco.creatorCampaigns.filter((x) => x.accountId === accountId && x.status === "approved").length,
      };
    }).sort((a, b) => b.referredHeroes - a.referredHeroes);
    const flows = [
      ...validPayments.map((pp) => ({ currency: pp.currency, grossMinor: pp.amountMinor,
        refundsMinor: 0, feesMinor: 0, expensesMinor: 0 })),
      ...expenses.map((e) => ({ currency: e.currency, grossMinor: 0,
        refundsMinor: 0, feesMinor: 0, expensesMinor: e.amountMinor })),
    ];
    const memberHeroesEco = parsed.filter((pp) => isMember(pp.st.commercial.membership, now));
    data.ecosystem = {
      business: (can(role, "economy_view") || can(role, "growth_view")) ? {
        activePlayers: { online: online.size, dau: dau.size, wau: wau.size, mau: mau.size,
          accounts: accountRows.length, heroes: charRows.length },
        registrationTrend14d: registrationTrend(
          accountRows.map((a) => a.createdAt.getTime()), 14, now),
        retention: { day1: retentionFor(1), day7: retentionFor(7), day30: retentionFor(30),
          note: "Cohort = accounts old enough for that day to have passed; retained = ledger/chat/claim/login activity on that exact UTC day. Null % = no cohort yet, never estimated." },
        creatorPerformance: creatorPerf.slice(0, 20),
        guildActivity: {
          guilds: guildRowsEco.length,
          guildMembers: guildMemberRowsEco.length,
          recruiting: Object.values(growth.guildRecruitment).filter((r) => r.recruiting).length,
          upcomingEvents: eco.guildEvents.filter((e) => e.status === "scheduled" && e.endsAt >= now).length,
          eventRsvps: eco.guildEvents.filter((e) => e.status === "scheduled")
            .reduce((s, e) => s + e.rsvps.length, 0),
          topGuilds: guildRowsEco.map((g) => ({
            name: g.name,
            members: guildMemberRowsEco.filter((m) => m.guildId === g.id).length,
          })).sort((a, b) => b.members - a.members).slice(0, 10),
        },
        marketplace: {
          itemListings: listingRowsEco.length,
          cosmeticListings: eco.cosmeticListings.filter((l) => l.status === "active").length,
          cosmeticSales: eco.cosmeticListings.filter((l) => l.status === "sold").length,
          sales: completedMarket.length,
          volumeGold: completedMarket.reduce((s, t) => s + t.price, 0),
          feesBurnedGold: completedMarket.reduce((s, t) => s + t.fee, 0),
          openReports: eco.marketReports.filter((r) => r.status === "open").length,
          feePct: cfg.feePct,
          note: "SNOW GOLD only. Fees are burned; there is no real-money cash-out.",
        },
        membership: {
          activeMembers: memberHeroesEco.length,
          byPlan: Object.fromEntries(MEMBERSHIP_PLANS.map((plan) => [
            plan.id, memberHeroesEco.filter((pp) =>
              pp.st.commercial.membership?.planId === plan.id).length])),
          subscriptionsSold: 0,
          note: "Not on sale while payments are disabled; active members are staff test grants, never revenue.",
        },
        sponsorRevenue: {
          sponsors: sponsorRows.length,
          displayable: sponsorRows.filter((sp) => sponsorDisplayable(sp, now)).length,
          impressions: impressionRows.length,
          applicationsPending: eco.sponsorApplications.filter((a) => a.status === "pending").length,
          verifiedIncome: Object.entries(revenueByCurrency)
            .map(([currency, minor]) => ({ currency, amount: minor / 100 })),
        },
        finances: financialSummary(flows).map((f) => ({
          currency: f.currency, gross: f.grossMinor / 100,
          refunds: f.refundsMinor / 100, fees: f.feesMinor / 100,
          expenses: f.expensesMinor / 100, net: f.netMinor / 100,
        })),
        financesNote: validPayments.length === 0 && expenses.length === 0
          ? "Verified gross $0, refunds $0, fees $0, expenses $0 recorded, net $0. Payments are disabled and no verified sponsorship payments or expenses are recorded — record real bills in Admin → Business."
          : "Gross = verified sponsorship payments only (player payments disabled, so cosmetic/membership/season revenue is $0). Net = gross − refunds − fees − recorded expenses, per currency. SNOW GOLD is never included.",
        expenses: expenses.map((e) => ({ ...e, amount: e.amountMinor / 100 })),
      } : null,
      moderation: {
        videos: can(role, "creator_manage") ? eco.creatorVideos
          .filter((v) => v.status === "pending")
          .map((v) => ({ id: v.id, account: nameOf(v.accountId),
            hero: heroOf(v.accountId)?.st.name ?? null, title: v.title,
            url: v.url, platform: v.platform, at: new Date(v.at).toISOString() })) : [],
        campaigns: can(role, "creator_manage") ? eco.creatorCampaigns
          .filter((c) => c.status === "pending")
          .map((c) => ({ id: c.id, account: nameOf(c.accountId),
            hero: heroOf(c.accountId)?.st.name ?? null, title: c.title, desc: c.desc,
            startsAt: new Date(c.startsAt).toISOString(),
            endsAt: new Date(c.endsAt).toISOString() })) : [],
        sponsorApplications: can(role, "sponsors_manage") ? eco.sponsorApplications
          .filter((a) => a.status === "pending")
          .map((a) => ({ id: a.id, account: nameOf(a.accountId), brand: a.brand,
            contact: a.contact, website: a.website, campaignType: a.campaignType,
            placement: a.placement, budgetNote: a.budgetNote, message: a.message,
            at: new Date(a.at).toISOString() })) : [],
        marketReports: can(role, "reports_manage") ? eco.marketReports
          .filter((r) => r.status === "open")
          .map((r) => ({ id: r.id, reporter: nameOf(r.reporterId), kind: r.kind,
            listingId: r.listingId, reason: r.reason, detail: r.detail,
            at: new Date(r.at).toISOString() })) : [],
        cosmeticListings: can(role, "reports_manage") ? eco.cosmeticListings
          .filter((l) => l.status === "active")
          .map((l) => ({ id: l.id, seller: l.sellerName, cosmeticId: l.cosmeticId,
            price: l.price, expiresAt: new Date(l.expiresAt).toISOString(),
            reports: eco.marketReports.filter((r) => r.kind === "cosmetic"
              && r.listingId === l.id && r.status === "open").length })) : [],
        sponsorLinks: can(role, "sponsors_manage")
          ? Object.entries(eco.sponsorLinks).map(([sponsorId, accountId]) => ({
            sponsorId: Number(sponsorId),
            brand: sponsorRows.find((sp) => sp.id === Number(sponsorId))?.brand ?? `#${sponsorId}`,
            accountId, account: nameOf(accountId),
          })) : [],
      },
    };
  }
  if (can(role, "players_view")) {
    const muteRows = await db.select().from(schema.chatMutes);
    const search = (args.search ?? "").toLowerCase();
    data.players = accountRows
      .map((a) => {
        const hero = heroOf(a.id);
        const mute = muteRows.find((m) => m.accountId === a.id && m.mutedUntil.getTime() > now);
        return {
          accountId: a.id, username: a.username, role: staffRole(a) ?? a.role, disabled: a.disabled === 1,
          hero: hero?.st.name ?? null,
          gold: can(role, "economy_view") ? hero?.st.gold ?? null : null,
          totalLevel: hero ? totalLevel(hero.st) : null, quests: hero?.st.doneQuests.length ?? null,
          world: online.get(a.id)?.world ?? hero?.st.world ?? null, online: online.has(a.id),
          openReports: reportRows.filter((r) => r.reportedId === a.id && r.status === "open").length,
          mutedUntil: mute ? mute.mutedUntil.toISOString() : null,
          createdAt: a.createdAt.toISOString(), lastLoginAt: a.lastLoginAt?.toISOString() ?? null,
        };
      })
      .filter((pl) => !search || pl.username.toLowerCase().includes(search)
        || (pl.hero ?? "").toLowerCase().includes(search));
  } else data.players = [];
  if (args.action === "player_detail" && args.targetAccountId && can(role, "player_detail")) {
    const target = accountRows.find((a) => a.id === args.targetAccountId);
    // Audit Fix Batch 1: lower staff cannot inspect higher-ranked staff.
    if (target && rankOfRole(staffRole(target)) > rankOfRole(role)) {
      data.playerDetail = null;
      data.playerDetailRestricted = "That account outranks your staff role; detail is restricted.";
    } else if (target) {
      const hero = heroOf(target.id);
      const st = hero?.st ?? null;
      const guild = await guildOf(db, target.id);
      const party = await partyOf(db, target.id);
      data.playerDetail = {
        accountId: target.id, username: target.username, role: staffRole(target) ?? target.role,
        disabled: target.disabled === 1, online: online.has(target.id),
        world: online.get(target.id)?.world ?? st?.world ?? null,
        createdAt: target.createdAt.toISOString(), lastLoginAt: target.lastLoginAt?.toISOString() ?? null,
        sessions: sessionRows.filter((sRow) => sRow.accountId === target.id).length,
        guild: guild ? { name: guild.guild.name, role: guild.member.role } : null,
        inParty: !!party,
        hero: st ? {
          name: st.name, gold: st.gold, totalLevel: totalLevel(st),
          skills: Object.fromEntries(Object.entries(st.skills).map(([k, v]) => [k, { xp: v, level: levelForXp(v) }])),
          inventory: Object.entries(st.inventory).map(([id, qty]) => ({ id, name: ITEMS[id]?.name ?? id, qty })),
          bank: Object.entries(st.bank).map(([id, qty]) => ({ id, name: ITEMS[id]?.name ?? id, qty })),
          equipment: st.equipment, cosmetics: st.cosmetics, badges: st.badges,
          doneQuests: st.doneQuests, activeQuests: Object.keys(st.activeQuests),
          claimedAchievements: st.claimedAchievements, counters: st.counters,
          discoveredZones: st.discoveredZones.length, arenaRating: st.arenaRating,
          membership: {
            status: membershipStatus(st.commercial.membership, now),
            planId: st.commercial.membership?.planId ?? null,
            source: st.commercial.membership?.source ?? null,
            expiresAt: st.commercial.membership ? new Date(st.commercial.membership.expiresAt).toISOString() : null,
          },
          seasonPremium: st.commercial.seasonPass.premium,
          seasonPoints: seasonPoints(st.counters),
        } : null,
        // Audit Fix Batch 1: financial history needs economy_view.
        ledgerRestricted: !can(role, "economy_view"),
        ledger: can(role, "economy_view")
          ? ledgerRows.filter((l) => l.accountId === target.id).slice(0, 50)
            .map((l) => ({ id: l.id, kind: l.kind, amount: l.amount, note: l.note, balanceAfter: l.balanceAfter, at: l.createdAt.toISOString() }))
          : [],
        claims: can(role, "economy_view")
          ? claimRows.filter((c) => c.accountId === target.id).slice(0, 50)
            .map((c) => ({ id: c.id, key: c.claimKey, kind: c.kind, detail: c.detail, gold: c.gold, at: c.createdAt.toISOString() }))
          : [],
        purchases: can(role, "economy_view")
          ? purchaseRows.filter((pp) => pp.accountId === target.id).slice(0, 20)
            .map((pp) => ({ id: pp.id, cosmeticId: pp.cosmeticId, priceGold: pp.priceGold, status: pp.status, at: pp.createdAt.toISOString() }))
          : [],
        reportsAgainst: reportRows.filter((r) => r.reportedId === target.id)
          .map((r) => ({ id: r.id, reporter: nameOf(r.reporterId), reason: r.reason, detail: r.detail, status: r.status, at: r.createdAt.toISOString() })),
        reportsMade: reportRows.filter((r) => r.reporterId === target.id).length,
        suspicious: suspicious.filter((sItem) => sItem.accountId === target.id),
        history: auditRows.filter((a) => a.targetAccountId === target.id || a.accountId === target.id).slice(0, 50)
          .map((a) => ({ id: a.id, by: nameOf(a.accountId), action: a.action, detail: a.detail, at: a.createdAt.toISOString() })),
        security: securityRows.filter((e) => e.accountId === target.id).slice(0, 20)
          .map((e) => ({ id: e.id, kind: e.kind, detail: e.detail, at: e.createdAt.toISOString() })),
      };
    }
  }
  if (can(role, "world_config") || can(role, "overview")) {
    const npcRows = await mergedNpcs(db);
    const allNpcConfigs = new Map<string, Record<string, unknown>>();
    for (const r of await db.select().from(schema.settings)) {
      if (r.key.startsWith("npc_config_")) {
        try { allNpcConfigs.set(r.key.slice(11), JSON.parse(r.value) as Record<string, unknown>); } catch { /* ignore */ }
      }
    }
    data.world = {
      population: worldPopulation,
      npcs: NPCS.map((n) => {
        const c = allNpcConfigs.get(n.id);
        return { id: n.id, world: n.world, role: n.role, icon: n.icon,
          name: typeof c?.name === "string" && c.name ? c.name : n.name,
          line: typeof c?.line === "string" && c.line ? c.line : n.line,
          enabled: c?.enabled !== false && npcRows.some((x) => x.id === n.id) };
      }),
      nodes: NODES.length, monsters: MONSTERS.length,
    };
  }
  if (can(role, "economy_view")) {
    const listingRows = await db.select().from(schema.listings);
    data.ledger = ledgerRows.slice(0, 50).map((l) => ({
      id: l.id, account: nameOf(l.accountId), kind: l.kind, amount: l.amount,
      note: l.note, balanceAfter: l.balanceAfter, at: l.createdAt.toISOString() }));
    data.purchases = purchaseRows.slice(0, 30).map((pp) => ({
      id: pp.id, accountId: pp.accountId, account: nameOf(pp.accountId), cosmeticId: pp.cosmeticId,
      priceGold: pp.priceGold, status: pp.status, at: pp.createdAt.toISOString() }));
    data.marketTransactions = marketRows.slice(0, 30).map((t) => ({
      id: t.id, sellerId: t.sellerId, buyerId: t.buyerId, seller: nameOf(t.sellerId), buyer: nameOf(t.buyerId),
      itemId: t.itemId, qty: t.qty, price: t.price, fee: t.fee, status: t.status, at: t.createdAt.toISOString() }));
    data.market = { listings: listingRows.length,
      listingValue: listingRows.reduce((s, l) => s + l.price * l.qty, 0),
      volume: completedMarket.reduce((s, t) => s + t.price, 0),
      feesBurned: completedMarket.reduce((s, t) => s + t.fee, 0) };
  } else { data.ledger = []; data.purchases = []; data.marketTransactions = []; }
  if (can(role, "quests_manage") || can(role, "events_manage")) {
    const questsAll = await mergedQuests(db);
    data.quests = questsAll.map((q) => ({
      id: q.id, name: q.name, category: q.category, counter: q.counter, target: q.target,
      skill: q.skill, xp: q.xp, gold: q.gold, region: q.region ?? null,
      custom: q.custom, active: q.active,
      completions: parsed.filter((pp) => pp.st.doneQuests.includes(q.id)).length,
      inProgress: parsed.filter((pp) => q.id in pp.st.activeQuests).length,
    }));
    data.achievements = (await mergedAchievements(db)).map((a) => ({
      id: a.id, name: a.name, counter: a.counter, target: a.target, rewardGold: a.rewardGold, active: a.active,
      claimed: parsed.filter((pp) => pp.st.claimedAchievements.includes(a.id)).length,
    }));
    data.claims = claimRows.slice(0, 50).map((c) => ({
      id: c.id, account: nameOf(c.accountId), key: c.claimKey, kind: c.kind,
      detail: c.detail, gold: c.gold, at: c.createdAt.toISOString() }));
    const settingRows = await db.select().from(schema.settings);
    const eventOff = (id: string) => settingRows.find((r) => r.key === `event_${id}`)?.value === "off";
    const customEventRows = await db.select().from(schema.customEvents);
    const goalRows = await db.select().from(schema.communityGoals).orderBy(desc(schema.communityGoals.id)).limit(6);
    const liveopsForEvents = await loadLiveOps(db);
    const guildMemberRowsForEvents = await db.select().from(schema.guildMembers);
    const guildNameRows = await db.select().from(schema.guilds);
    data.events = {
      kinds: Object.entries(EVENT_KIND_LABELS).map(([id, label]) => ({ id, label })),
      badgeOptions: EVENT_BADGES.map((b) => ({ id: b.id, name: b.name, icon: b.icon })),
      cosmeticOptions: COSMETICS.map((c) => ({ id: c.id, name: c.name, icon: c.icon })),
      season: SEASON_EVENTS.map((ev) => ({ id: ev.id, name: ev.name, icon: ev.icon, on: !eventOff(ev.id) })),
      legacy: EVENTS.map((ev) => ({ id: ev.id, name: ev.name, icon: ev.icon, on: !eventOff(ev.id),
        participants: parsed.filter((pp) => (pp.st.eventClaims[ev.id] ?? 0) > 0).length })),
      custom: customEventRows.map((ev) => {
        // Recurring daily/weekly challenges claim under suffixed keys.
        const claims = claimRows.filter((c) =>
          c.claimKey === `custom_event:${ev.id}` || c.claimKey.startsWith(`custom_event:${ev.id}:`));
        const meta = liveopsForEvents.eventMeta[ev.id];
        const guildClaims = new Map<number, number>();
        for (const c of claims) {
          const member = guildMemberRowsForEvents.find((m) => m.accountId === c.accountId);
          if (member) guildClaims.set(member.guildId, (guildClaims.get(member.guildId) ?? 0) + 1);
        }
        return { id: ev.id, name: ev.name, icon: ev.icon, description: ev.description, rules: ev.rules,
          counter: ev.counter, target: ev.target, gold: ev.gold, itemId: ev.itemId,
          kind: meta?.kind ?? "seasonal_campaign",
          kindLabel: EVENT_KIND_LABELS[meta?.kind ?? "seasonal_campaign"],
          rewardBadge: meta?.rewardBadge ?? null, rewardCosmetic: meta?.rewardCosmetic ?? null,
          startsAt: ev.startsAt.toISOString(), endsAt: ev.endsAt.toISOString(), active: ev.active === 1,
          live: ev.active === 1 && now >= ev.startsAt.getTime() && now <= ev.endsAt.getTime(),
          claims: claims.length, participants: new Set(claims.map((c) => c.accountId)).size,
          goldPaid: claims.reduce((sum, c) => sum + c.gold, 0),
          claims7d: claims.filter((c) => now - c.createdAt.getTime() < 7 * 24 * 3600_000).length,
          topGuilds: [...guildClaims.entries()]
            .map(([guildId, n]) => ({
              guild: guildNameRows.find((g) => g.id === guildId)?.name ?? `#${guildId}`, claims: n,
            })).sort((a, b) => b.claims - a.claims).slice(0, 5) };
      }),
      communityGoals: goalRows.map((g) => ({ id: g.id, kind: g.kind, name: g.name, goal: g.goal,
        progress: g.progress, status: g.status, cycle: g.cycle })),
      participation,
    };
  }
  if (can(role, "reports_manage") || can(role, "chat_moderate") || can(role, "overview")) {
    const guildRows = await db.select().from(schema.guilds);
    const guildMemberRows = await db.select().from(schema.guildMembers);
    const partyRows = await db.select().from(schema.parties);
    const partyMemberRows = await db.select().from(schema.partyMembers);
    const bossRows = await db.select().from(schema.bossEncounters).orderBy(desc(schema.bossEncounters.id)).limit(20);
    const bossDamageRows = await db.select().from(schema.bossDamage);
    data.multiplayer = {
      guilds: guildRows.map((g) => {
        const members = guildMemberRows.filter((m) => m.guildId === g.id);
        return { id: g.id, name: g.name, description: g.description, leader: nameOf(g.leaderId),
          members: members.length, online: members.filter((m) => online.has(m.accountId)).length,
          createdAt: g.createdAt.toISOString() };
      }),
      parties: partyRows.map((pp) => {
        const members = partyMemberRows.filter((m) => m.partyId === pp.id);
        return { id: pp.id, leader: nameOf(pp.leaderId), members: members.length,
          online: members.filter((m) => online.has(m.accountId)).length };
      }).filter((pp) => pp.members > 0),
      bosses: bossRows.map((b) => ({ id: b.id, bossId: b.bossId, status: b.status, hp: b.hp, maxHp: b.maxHp,
        participants: bossDamageRows.filter((d) => d.encounterId === b.id).length,
        startedAt: b.startedAt.toISOString(), endsAt: b.endsAt.toISOString() })),
      chat: chatRows.slice(0, 50).map((c) => ({ id: c.id, sender: c.sender, accountId: c.accountId,
        channel: c.channel, world: c.world, text: c.text, at: c.createdAt.toISOString() })),
      reports: reportRows.slice(0, 50).map((r) => ({ id: r.id, reporter: nameOf(r.reporterId),
        reported: nameOf(r.reportedId), reportedId: r.reportedId, reason: r.reason, detail: r.detail,
        status: r.status, resolution: r.resolution, at: r.createdAt.toISOString() })),
      connections: { online: online.size, presenceRows: presenceRows.length,
        activeSessions: sessionRows.filter((sRow) => sRow.expiresAt.getTime() > now).length,
        chat24h: chatRows.filter((c) => now - c.createdAt.getTime() < 24 * 3600_000).length,
        securityEvents24h: securityRows.filter((e) => now - e.createdAt.getTime() < 24 * 3600_000).length },
    };
  }
  if (can(role, "cosmetics_manage") || can(role, "economy_view")) {
    const cosmeticsAll = await mergedCosmetics(db);
    data.cosmetics = cosmeticsAll.map((c) => ({
      id: c.id, name: c.name, icon: c.icon, category: c.category, price: c.price,
      desc: c.desc, custom: c.custom, available: c.available,
      ownedBy: parsed.filter((pp) => pp.st.cosmetics.includes(c.id)).length,
      sales: completedPurchases.filter((pp) => pp.cosmeticId === c.id).length,
      salesGold: completedPurchases.filter((pp) => pp.cosmeticId === c.id).reduce((s, pp) => s + pp.priceGold, 0),
    }));
  }
  if (can(role, "sponsors_manage") || can(role, "economy_view")) {
    data.sponsorships = sponsorRows.map((sp) => {
      const payments = paymentRows.filter((pp) => pp.sponsorId === sp.id);
      const meta = parseSponsorMeta(sp.notes);
      return { id: sp.id, brand: sp.brand, contact: sp.contact, status: sp.status,
        valueNote: sp.valueNote, notes: meta.text,
        agreementApproved: meta.agreementApproved, campaignType: meta.campaignType,
        placement: meta.placement, displayable: sponsorDisplayable(sp, now),
        startsAt: sp.startsAt?.toISOString() ?? null, endsAt: sp.endsAt?.toISOString() ?? null,
        createdAt: sp.createdAt.toISOString(),
        impressions: impressionRows.filter((i) => i.sponsorId === sp.id).length,
        participation: sp.startsAt
          ? new Set(claimRows.filter((c) => c.createdAt.getTime() >= (sp.startsAt as Date).getTime()).map((c) => c.accountId)).size
          : 0,
        payments: payments.map((pp) => ({ id: pp.id, amount: pp.amountMinor / 100, currency: pp.currency,
          reference: pp.reference, at: pp.createdAt.toISOString() })),
      };
    });
  } else data.sponsorships = [];
  if (can(role, "security_view")) {
    const sessionCounts = new Map<number, number>();
    for (const sRow of sessionRows) if (sRow.expiresAt.getTime() > now) {
      sessionCounts.set(sRow.accountId, (sessionCounts.get(sRow.accountId) ?? 0) + 1);
    }
    data.security = {
      events: securityRows.slice(0, 100).map((e) => ({ id: e.id, account: nameOf(e.accountId),
        kind: e.kind, detail: e.detail, at: e.createdAt.toISOString() })),
      counts24h: Object.fromEntries([...new Set(securityRows.map((e) => e.kind))].map((kind) =>
        [kind, securityRows.filter((e) => e.kind === kind && now - e.createdAt.getTime() < 24 * 3600_000).length])),
      failedLogins24h: securityRows.filter((e) => e.kind === "login_failed" && now - e.createdAt.getTime() < 24 * 3600_000).length,
      failedLogins7d: securityRows.filter((e) => e.kind === "login_failed" && now - e.createdAt.getTime() < 7 * 24 * 3600_000).length,
      logins7d: auditRows.filter((a) => a.action === "login" && now - a.createdAt.getTime() < 7 * 24 * 3600_000).length,
      registrations7d: accountRows.filter((a) => now - a.createdAt.getTime() < 7 * 24 * 3600_000).length,
      rateLimitHits24h: securityRows.filter((e) => e.kind.includes("rate_limit") && now - e.createdAt.getTime() < 24 * 3600_000).length,
      adminDenied24h: securityRows.filter((e) => e.kind === "admin_denied" && now - e.createdAt.getTime() < 24 * 3600_000).length,
      suspiciousSessions: [...sessionCounts.entries()].filter(([, n]) => n > 3)
        .map(([id, n]) => ({ accountId: id, account: nameOf(id), activeSessions: n })),
      rewardAbuse: suspicious.filter((sItem) => sItem.signal.includes("claim") || sItem.signal.includes("inflow")),
      adminAccess: auditRows.filter((a) => a.action.startsWith("admin_")).slice(0, 50)
        .map((a) => ({ id: a.id, by: nameOf(a.accountId), action: a.action, detail: a.detail, at: a.createdAt.toISOString() })),
    };
    data.audit = auditRows.slice(0, 50).map((a) => ({ id: a.id, by: nameOf(a.accountId),
      action: a.action, detail: a.detail, at: a.createdAt.toISOString() }));
  } else data.audit = [];
  if (can(role, "backup")) {
    const backupRows = await db.select().from(schema.backupRecords).orderBy(desc(schema.backupRecords.id)).limit(30);
    data.backups = {
      schedule: (await getSetting(db, "backup_schedule")) ?? "off",
      retentionDays: Number((await getSetting(db, "backup_retention_days")) ?? 90),
      records: backupRows.map((b) => ({ id: b.id, kind: b.kind, checksum: b.checksum.slice(0, 16),
        sizeBytes: b.sizeBytes, tableCounts: JSON.parse(b.tableCounts) as Record<string, number>,
        verified: b.verified === 1, restoreTestedAt: b.restoreTestedAt?.toISOString() ?? null,
        restoreResult: b.restoreResult, createdBy: nameOf(b.createdBy), createdAt: b.createdAt.toISOString() })),
      recoveryDoc: [
        "1. Create a manual backup here before any risky change; download the JSON and store it outside the game.",
        "2. Verify the checksum, then run the isolated restore test. A passed test means the payload parses and is referentially consistent; it does not overwrite production.",
        "3. To restore for real, a Super Admin reviews the backup JSON and re-imports accounts/heroes/settings through a supervised migration — password and recovery hashes are never in the backup, so players re-register or use recovery codes.",
        "4. Retention keeps at least the 3 newest backups; older ones past the retention window are pruned when a new backup is created.",
        "5. This runtime has no background scheduler: the schedule setting records intended cadence; create backups manually or on an external reminder.",
      ],
    };
  }
  if (can(role, "beta_manage") || can(role, "tickets_manage") || can(role, "overview")) {
    const inviteRows = await db.select().from(schema.betaInvites).orderBy(desc(schema.betaInvites.id)).limit(50);
    const ticketRows = await db.select().from(schema.supportTickets).orderBy(desc(schema.supportTickets.id)).limit(50);
    data.beta = {
      ...(await betaStatus(db)),
      invites: can(role, "beta_manage") ? inviteRows.map((i) => ({
        id: i.id, label: i.label, maxUses: i.maxUses, uses: i.uses,
        revoked: i.revoked === 1, expiresAt: i.expiresAt?.toISOString() ?? null,
        createdBy: nameOf(i.createdBy), createdAt: i.createdAt.toISOString(),
      })) : [],
      openTickets: ticketRows.filter((t) => t.status === "open" || t.status === "in_progress").length,
      tickets: can(role, "tickets_manage") ? await (async () => {
        const liveops = await loadLiveOps(db);
        return ticketRows.map((t) => {
          const meta = liveops.ticketMeta[String(t.id)];
          return {
            id: t.id, account: nameOf(t.accountId), kind: t.kind, category: t.category,
            title: t.title, detail: t.detail, status: t.status, staffReply: t.staffReply,
            priority: meta?.priority ?? defaultTicketPriority(t.category, t.kind),
            prioritySetByStaff: meta?.priority != null,
            assigneeId: meta?.assigneeId ?? null,
            assignee: meta?.assigneeId ? nameOf(meta.assigneeId) : null,
            internalNotes: (meta?.internalNotes ?? []).map((n) => ({
              byName: n.byName, at: new Date(n.at).toISOString(), text: n.text,
            })),
            ageHours: Math.round((now - t.createdAt.getTime()) / 3600_000),
            createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString(),
          };
        });
      })() : [],
      paymentReadiness: {
        provider: "none (not activated)",
        paymentsEnabled: PAYMENTS_ENABLED,
        model: "Cosmetics only, no pay-to-win, no gambling, no paid-entry competitions, no mandatory wallet/crypto. Membership, season pass and supporter packs are catalogued with placeholder pricing and are not on sale.",
        candidates: "Razorpay / Cashfree / PayU (India, UPI + cards) — see COMMERCIAL-LAUNCH-REPORT.md owner activation checklist: provider approval, pricing, KYC, GST/tax, terms, refund policy, webhook secret, and the gated orders/transactions migration.",
        revenue: "Verified real-money revenue stays $0 until a provider transaction is verified. Staff membership/season grants are tests, never sales.",
      },
    };
  }
  if (can(role, "growth_view") || can(role, "growth_manage")
    || can(role, "referral_review") || can(role, "creator_manage")) {
    // Growth dashboard: verified records only. Anything without history is
    // an explicit no-data state; nothing is backfilled or estimated except
    // session duration, which is labelled approximate with its sample size.
    const growth = await loadGrowth(db);
    const referralEntries = Object.entries(growth.referrals);
    const factsCache = new Map<number, ReferredFacts>();
    const factsOf = async (id: number) => {
      const hit = factsCache.get(id);
      if (hit) return hit;
      const facts = await referredFacts(db, id);
      factsCache.set(id, facts);
      return facts;
    };
    let refHero = 0, refTutorial = 0, refLevel20 = 0, refGuild = 0;
    for (const [referredId] of referralEntries) {
      const facts = await factsOf(Number(referredId));
      if (facts.heroExists) refHero++;
      if (facts.tutorialComplete) refTutorial++;
      if (facts.totalLevel >= 20) refLevel20++;
      if (facts.guildJoined) refGuild++;
    }
    const sourceCounts: Record<string, number> = {};
    for (const s of Object.values(growth.sources)) {
      sourceCounts[s.source] = (sourceCounts[s.source] ?? 0) + 1;
    }
    const untracked = accountRows.length - Object.keys(growth.sources).length;
    if (untracked > 0) sourceCounts.untracked_before_growth_engine = untracked;
    const activityDays = new Map<number, Set<string>>();
    const markDay = (id: number | null, at: number) => {
      if (id === null) return;
      const set = activityDays.get(id) ?? new Set<string>();
      set.add(new Date(at).toISOString().slice(0, 10));
      activityDays.set(id, set);
    };
    for (const l of ledgerRows) markDay(l.accountId, l.createdAt.getTime());
    for (const c of chatRows) markDay(c.accountId, c.createdAt.getTime());
    for (const c of claimRows) markDay(c.accountId, c.createdAt.getTime());
    for (const a of auditRows) if (a.action === "login" || a.action === "register") {
      markDay(a.accountId, a.createdAt.getTime());
    }
    const accountAges = accountRows.map((a) => ({ id: a.id, createdAt: a.createdAt.getTime() }));
    const sessionDurations = sessionRows
      .filter((s) => now - s.createdAt.getTime() > 24 * 3600_000)
      .map((s) => (s.lastSeenAt.getTime() - s.createdAt.getTime()) / 60000)
      .filter((m) => m >= 0 && m <= 30 * 24 * 60);
    const newActive7d = [...wau].filter((id) => {
      const a = accountRows.find((x) => x.id === id);
      return a !== undefined && now - a.createdAt.getTime() < 7 * 24 * 3600_000;
    }).length;
    const adSpendByCurrency: Record<string, number> = {};
    for (const spend of growth.adSpend) {
      adSpendByCurrency[spend.currency] = (adSpendByCurrency[spend.currency] ?? 0) + spend.amountMinor;
    }
    const referrals24h = referralEntries.filter(([, r]) => now - r.at < 24 * 3600_000).length;
    const referralsPrior7d = referralEntries.filter(([, r]) =>
      now - r.at >= 24 * 3600_000 && now - r.at < 8 * 24 * 3600_000).length;
    const alerts: { kind: string; detail: string }[] = [];
    const flagged = referralEntries.filter(([, r]) => r.review === "flagged");
    if (flagged.length > 0) {
      alerts.push({ kind: "referral_review", detail: `${flagged.length} flagged referral(s) awaiting review — rewards withheld.` });
    }
    if (referrals24h >= 5 || (referrals24h >= 3 && referrals24h > referralsPrior7d)) {
      alerts.push({ kind: "referral_spike", detail: `${referrals24h} referrals in 24h vs ${referralsPrior7d} in the prior 7 days — check for abuse.` });
    }
    const pendingInvites = growth.inviteRequests.filter((r) => r.status === "pending").length;
    if (pendingInvites > 0) {
      alerts.push({ kind: "invite_requests", detail: `${pendingInvites} beta invite request(s) pending.` });
    }
    const pendingCreators = Object.values(growth.creators).filter((c) => c.status === "pending").length;
    if (pendingCreators > 0) {
      alerts.push({ kind: "creator_applications", detail: `${pendingCreators} creator application(s) awaiting review.` });
    }
    const failedLogins24h = securityRows.filter((e) =>
      e.kind === "login_failed" && now - e.createdAt.getTime() < 24 * 3600_000).length;
    if (failedLogins24h >= 20) {
      alerts.push({ kind: "login_failures", detail: `${failedLogins24h} failed logins in 24h — possible credential stuffing.` });
    }
    const weeklyReport = [
      `Christmas Kingdom weekly growth report — ${new Date(now).toISOString().slice(0, 10)}`,
      `Registered accounts: ${accountRows.length} (new in 7d: ${accountRows.filter((a) => now - a.createdAt.getTime() < 7 * 24 * 3600_000).length})`,
      `Active: DAU ${dau.size} · WAU ${wau.size} · MAU ${mau.size} (session/ledger/chat/login evidence)`,
      `Referrals: ${referralEntries.length} total (${referrals24h} in 24h), ${refHero} heroes created, ${refLevel20} reached total level 20, ${flagged.length} flagged awaiting review`,
      `Referral SNOW GOLD paid: ${claimRows.filter((c) => c.kind === "referral").reduce((s, c) => s + c.gold, 0)} (in-game coin only)`,
      `Community: ${chatRows.filter((c) => now - c.createdAt.getTime() < 7 * 24 * 3600_000).length} chat messages in 7d, ${pendingInvites} invite requests pending, ${pendingCreators} creator applications pending`,
      `Real-money revenue: ${validPayments.length === 0 ? "$0 (payments disabled)" : "verified sponsorship payments only — see Business tab"}`,
      alerts.length ? `Alerts: ${alerts.map((a) => a.detail).join(" ")}` : "Alerts: none.",
    ].join("\n");
    const launch = await loadLaunch(db);
    const launchVisitors7d = visitorsInDays(launch, 7, now);
    const launchVisitors30d = visitorsInDays(launch, 30, now);
    const registrationsSinceTracking = launch.visitors.firstAt === null ? 0
      : accountRows.filter((a) => a.createdAt.getTime() >= (launch.visitors.firstAt as number)).length;
    const contentCounts = { draft: 0, approved: 0, discarded: 0 };
    for (const item of CONTENT_LIBRARY) {
      contentCounts[launch.content[item.id]?.status ?? "draft"] += 1;
    }
    data.growth = {
      registrations: accountRows.length,
      heroes: charRows.length,
      dau: dau.size, wau: wau.size, mau: mau.size,
      newVsReturning7d: { newPlayers: newActive7d, returning: wau.size - newActive7d },
      sources: sourceCounts,
      referral: {
        codesIssued: Object.keys(growth.codes).length,
        referredRegistrations: referralEntries.length,
        conversionPct: accountRows.length
          ? Math.round((referralEntries.length / accountRows.length) * 100) : null,
        heroesCreated: refHero, tutorialComplete: refTutorial,
        totalLevel20: refLevel20, guildJoined: refGuild,
        flagged: flagged.length,
        confirmedAbuse: referralEntries.filter(([, r]) => r.review === "confirmed").length,
        rewardsPaidGold: claimRows.filter((c) => c.kind === "referral")
          .reduce((s, c) => s + c.gold, 0),
        welcomeGiftsPaid: claimRows.filter((c) => c.kind === "referral_welcome").length,
        monthlyCapGold: REFERRAL_MONTHLY_CAP_GOLD,
        records: can(role, "referral_review") ? referralEntries
          .sort((a, b) => b[1].at - a[1].at).slice(0, 50)
          .map(([referredId, r]) => ({
            referredAccountId: Number(referredId),
            referred: nameOf(Number(referredId)),
            referredHero: heroOf(Number(referredId))?.st.name ?? null,
            referrer: nameOf(r.referrerId),
            referrerHero: heroOf(r.referrerId)?.st.name ?? null,
            source: r.source, at: new Date(r.at).toISOString(),
            review: r.review, flagReasons: r.flagReasons,
          })) : [],
      },
      sessionDuration: sessionDurations.length >= 3 ? {
        medianMinutes: Math.round((median(sessionDurations) ?? 0) * 10) / 10,
        sample: sessionDurations.length,
        note: "Approximate: session first-seen to last-seen from stored session rows (no heartbeat duration tracking). Treat as an upper bound.",
      } : {
        medianMinutes: null, sample: sessionDurations.length,
        note: "Not enough completed sessions yet to estimate session duration.",
      },
      retention: {
        day1: dayRetention(accountAges, activityDays, 1, now),
        day7: dayRetention(accountAges, activityDays, 7, now),
        day30: dayRetention(accountAges, activityDays, 30, now),
        note: "Retained = ledger/chat/claim/login evidence on that UTC day after registration. Null % means no account is old enough yet.",
      },
      community: {
        chat7d: chatRows.filter((c) => now - c.createdAt.getTime() < 7 * 24 * 3600_000).length,
        chatByChannel7d: Object.fromEntries(["global", "local", "guild", "party", "private"].map((ch) => [
          ch, chatRows.filter((c) => c.channel === ch && now - c.createdAt.getTime() < 7 * 24 * 3600_000).length])),
        guilds: (await db.select().from(schema.guilds)).length,
        guildMembers: (await db.select().from(schema.guildMembers)).length,
        recruitingGuilds: Object.values(growth.guildRecruitment).filter((r) => r.recruiting).length,
        openReports: reportRows.filter((r) => r.status === "open").length,
        profilesWithBio: Object.values(growth.profiles).filter((p) => p.bio).length,
      },
      paying: {
        payingAccounts: 0,
        conversionPct: accountRows.length ? 0 : null,
        note: "Payments are disabled and nothing is on sale: paying conversion is an honest 0 and real-money revenue is $0.",
      },
      acquisitionCost: growth.adSpend.length === 0 ? {
        note: "No advertising spend recorded, so customer acquisition cost is not measurable. Record actual spend below to compute it.",
        byCurrency: [],
      } : {
        note: "Acquisition cost = recorded ad spend divided by total registrations (all sources).",
        byCurrency: Object.entries(adSpendByCurrency).map(([currency, minor]) => ({
          currency, spend: minor / 100,
          perRegistration: accountRows.length ? Math.round((minor / 100 / accountRows.length) * 100) / 100 : null,
        })),
      },
      announcements: can(role, "growth_manage") ? growth.announcements
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((a) => ({ ...a, startsAt: new Date(a.startsAt).toISOString(),
          endsAt: new Date(a.endsAt).toISOString(), createdAt: new Date(a.createdAt).toISOString(),
          live: a.active && a.startsAt <= now && a.endsAt >= now })) : [],
      inviteRequests: can(role, "growth_manage") ? growth.inviteRequests
        .sort((a, b) => b.at - a.at).slice(0, 100)
        .map((r) => ({ ...r, at: new Date(r.at).toISOString() })) : [],
      creators: can(role, "creator_manage") ? await Promise.all(
        Object.entries(growth.creators).map(async ([id, c]) => {
          const cid = Number(id);
          const mine = referralEntries.filter(([, r]) => r.referrerId === cid);
          let level20 = 0;
          for (const [referredId] of mine) {
            const facts = await factsOf(Number(referredId));
            if (facts.totalLevel >= 20) level20++;
          }
          return {
            accountId: cid, username: nameOf(cid),
            hero: heroOf(cid)?.st.name ?? null,
            status: c.status, platform: c.platform, channelUrl: c.channelUrl,
            audienceNote: c.audienceNote,
            appliedAt: new Date(c.appliedAt).toISOString(),
            reviewNote: c.reviewNote,
            referredRegistrations: mine.length, referredLevel20: level20,
            bonusPaidGold: claimRows.filter((x) => x.accountId === cid && x.kind === "creator_bonus")
              .reduce((s, x) => s + x.gold, 0),
            bonusGold: CREATOR_BONUS_GOLD,
          };
        })) : [],
      socialDrafts: can(role, "growth_manage") ? growth.socialDrafts
        .sort((a, b) => b.createdAt - a.createdAt).slice(0, 30)
        .map((d) => ({ ...d, createdAt: new Date(d.createdAt).toISOString() })) : [],
      adSpend: can(role, "growth_manage") ? growth.adSpend
        .sort((a, b) => b.at - a.at)
        .map((a) => ({ ...a, amount: a.amountMinor / 100, at: new Date(a.at).toISOString() })) : [],
      launch: {
        visitors: {
          total: launch.visitors.total, last7d: launchVisitors7d, last30d: launchVisitors30d,
          bySource: launch.visitors.bySource,
          trackingSince: launch.visitors.firstAt ? new Date(launch.visitors.firstAt).toISOString() : null,
          note: launch.visitors.firstAt === null
            ? "Landing-visitor counting starts with the Global Launch update; no history exists yet and none is backfilled. Counts are anonymous (one per browser session per day, hashed session key, no trackers)."
            : "Anonymous landing visits: one count per browser session per day (hashed session key stored, no IP, no trackers, no third-party analytics).",
        },
        conversion: {
          registrationsSinceTracking,
          pct: launch.visitors.total > 0
            ? Math.round((registrationsSinceTracking / launch.visitors.total) * 1000) / 10 : null,
          note: "Registrations since visitor tracking began, divided by counted landing visits. Invite-only beta caps conversion by design.",
        },
        newPlayers7d: accountRows.filter((a) => now - a.createdAt.getTime() < 7 * 24 * 3600_000).length,
        returning7d: wau.size - newActive7d,
        referralSources: sourceCounts,
        activePlayers: { dau: dau.size, wau: wau.size, mau: mau.size },
        payingCustomers: 0,
        verifiedRevenueNote: "Payments disabled; verified real-money revenue $0 (sponsorship payments, if any, are in the Business tab).",
        content: can(role, "growth_manage") ? {
          counts: contentCounts, total: CONTENT_LIBRARY.length,
          items: CONTENT_LIBRARY.map((item) => ({
            ...item,
            status: launch.content[item.id]?.status ?? "draft",
            reviewedAt: launch.content[item.id]?.at
              ? new Date(launch.content[item.id]?.at as number).toISOString() : null,
          })),
        } : { counts: contentCounts, total: CONTENT_LIBRARY.length, items: [] },
        events: LAUNCH_EVENTS.map((def) => ({
          id: def.id, name: def.name, rewardLabel: def.rewardLabel, claimGold: def.claimGold,
          live: launchEventLive(launch, def.id, now),
          active: launch.events[def.id]?.active ?? false,
          startsAt: launch.events[def.id]?.startsAt
            ? new Date(launch.events[def.id]?.startsAt as number).toISOString() : null,
          endsAt: launch.events[def.id]?.endsAt
            ? new Date(launch.events[def.id]?.endsAt as number).toISOString() : null,
          claims: claimRows.filter((c) => c.claimKey === `launch:${def.id}`).length,
          goldPaid: claimRows.filter((c) => c.claimKey === `launch:${def.id}`)
            .reduce((s, c) => s + c.gold, 0),
        })),
        links: launch.links,
        checklist: LAUNCH_CHECKLIST.map((item) => ({
          ...item,
          done: launch.checklist[item.id]?.done ?? false,
          note: launch.checklist[item.id]?.note ?? "",
          at: launch.checklist[item.id]?.at
            ? new Date(launch.checklist[item.id]?.at as number).toISOString() : null,
        })),
      },
      alerts,
      weeklyReport,
    };
  }
  if (can(role, "liveops_view")) {
    // ---- Live Operations platform (Beta 0.11.0) ----
    // Dashboard, API/error monitoring, database health, economy analytics,
    // risk alerts with evidence, two-person approvals, config snapshots,
    // support statistics, business intelligence and daily/weekly reports.
    // Every number derives from real rows; revenue stays $0 while payments
    // are disabled. Daily/weekly reports auto-generate on staff open when
    // stale (this runtime has no background scheduler — stated in the UI).
    const liveops = await loadLiveOps(db);
    const listingRowsLO = await db.select().from(schema.listings);
    const ticketRowsLO = await db.select().from(schema.supportTickets)
      .orderBy(desc(schema.supportTickets.id)).limit(200);
    const backupRowsLO = await db.select().from(schema.backupRecords)
      .orderBy(desc(schema.backupRecords.id)).limit(30);
    const growthLO = await loadGrowth(db);
    const expensesLO = await loadExpenses(db);
    const baseSell: Record<string, number> = Object.fromEntries(
      Object.entries(ITEMS).map(([id, def]) => [id, def.sell]));
    const ledgerLike = ledgerRows.map((l) => ({
      accountId: l.accountId, amount: l.amount, note: l.note, at: l.createdAt.getTime(),
    }));
    const claimLike = claimRows.map((c) => ({
      accountId: c.accountId, claimKey: c.claimKey, kind: c.kind, gold: c.gold,
      at: c.createdAt.getTime(),
    }));
    const support = supportStats(
      ticketRowsLO.map((t) => ({
        id: t.id, kind: t.kind, category: t.category, status: t.status,
        createdAt: t.createdAt.getTime(), updatedAt: t.updatedAt.getTime(),
      })), liveops.ticketMeta, now);
    // Cheap integrity signals (full check stays in Security → integrity).
    const negativeBalances = parsed.filter((pp) => pp.st.gold < 0).length;
    const claimKeyCounts = new Map<string, number>();
    for (const c of claimRows) {
      const k = `${c.accountId}:${c.claimKey}`;
      claimKeyCounts.set(k, (claimKeyCounts.get(k) ?? 0) + 1);
    }
    const duplicateClaimKeys = [...claimKeyCounts.values()].filter((n) => n > 1).length;
    const ledgerByCharLO = new Map<number, { sum: number; lastBalance: number | null; lastId: number }>();
    for (const l of ledgerRows) {
      if (l.characterId === null) continue;
      const entry = ledgerByCharLO.get(l.characterId) ?? { sum: 0, lastBalance: null, lastId: 0 };
      entry.sum += l.amount;
      if (l.id > entry.lastId) { entry.lastId = l.id; entry.lastBalance = l.balanceAfter; }
      ledgerByCharLO.set(l.characterId, entry);
    }
    const ledgerMismatches = parsed.filter((pp) => {
      const entry = ledgerByCharLO.get(pp.row.id);
      if (!entry) return pp.st.gold !== 0;
      return entry.sum !== pp.st.gold
        || (entry.lastBalance !== null && entry.lastBalance !== pp.st.gold);
    }).length;
    const orphanChars = charRows.filter((c) =>
      c.accountId !== null && !accountRows.some((a) => a.id === c.accountId)).length;
    const backupSchedule = (await getSetting(db, "backup_schedule")) ?? "off";
    const alerts = detectRiskAlerts({
      now, ledger: ledgerLike, claims: claimLike,
      market: marketRows.map((t) => ({
        sellerId: t.sellerId, buyerId: t.buyerId, price: t.price,
        at: t.createdAt.getTime(), status: t.status,
      })),
      listings: listingRowsLO.map((l) => ({
        id: l.id, accountId: l.accountId, itemId: l.itemId, qty: l.qty, price: l.price,
      })),
      baseSell,
      security: securityRows.map((e) => ({
        accountId: e.accountId, kind: e.kind, detail: e.detail, at: e.createdAt.getTime(),
      })),
      referralFlagged: Object.values(growthLO.referrals)
        .filter((r) => r.review === "flagged").length,
      negativeBalances, duplicateClaimKeys, ledgerMismatches,
      backup: {
        count: backupRowsLO.length,
        lastAt: backupRowsLO[0]?.createdAt.getTime() ?? null,
        lastVerified: backupRowsLO[0]?.verified === 1,
        schedule: backupSchedule,
      },
      maintenance: wcfg.maintenance,
      openTickets: support.open, slaBreaches: support.slaBreaches,
      nameOf,
    }).map((a) => {
      const ack = liveops.alertAcks[a.key];
      return {
        ...a, at: new Date(a.at).toISOString(),
        acknowledged: ack !== undefined,
        ack: ack ? { byName: ack.byName, at: new Date(ack.at).toISOString(), note: ack.note } : null,
      };
    });
    const staffCount = accountRows.filter((a) => staffRole(a) !== null).length;
    const expensesByCurrency: Record<string, number> = {};
    for (const e of expensesLO) {
      expensesByCurrency[e.currency] = (expensesByCurrency[e.currency] ?? 0) + e.amountMinor;
    }
    const grossLO = validPayments.map((pp) => ({ currency: pp.currency, amountMinor: pp.amountMinor }));
    const financeTotals = netProfitByCurrency(grossLO, [], [], expensesLO);
    const memberCountLO = parsed.filter((pp) => isMember(pp.st.commercial.membership, now)).length;
    const premiumCountLO = parsed.filter((pp) => pp.st.commercial.seasonPass.premium).length;
    // Auto-generate stale daily/weekly reports on staff open.
    let reportsChanged = false;
    for (const kind of ["daily", "weekly"] as const) {
      const latest = [...liveops.reports].reverse().find((r) => r.kind === kind);
      const staleMs = kind === "daily" ? 24 * 3600_000 : 7 * 24 * 3600_000;
      if (!latest || now - latest.at >= staleMs) {
        liveops.reports.push({
          kind, at: now, generatedBy: "auto (generated on staff open; no background scheduler)",
          text: await generateOpsReport(db, kind,
            "auto (generated on staff open; no background scheduler)",
            alerts.filter((a) => !a.acknowledged)
              .map((a) => ({ severity: a.severity, title: a.title }))),
        });
        reportsChanged = true;
      }
    }
    if (reportsChanged) await saveLiveOps(db, liveops);
    const latestReport = (kind: "daily" | "weekly") =>
      [...liveops.reports].reverse().find((r) => r.kind === kind) ?? null;
    data.liveops = {
      dashboard: {
        online: online.size,
        activeSessions: sessionRows.filter((sRow) => sRow.expiresAt.getTime() > now).length,
        totalSessions: sessionRows.length,
        accounts: accountRows.length, heroes: charRows.length,
        registrations24h: accountRows.filter((a) => now - a.createdAt.getTime() < 24 * 3600_000).length,
        registrations7d: accountRows.filter((a) => now - a.createdAt.getTime() < 7 * 24 * 3600_000).length,
        registrations30d: accountRows.filter((a) => now - a.createdAt.getTime() < 30 * 24 * 3600_000).length,
        dau: dau.size, wau: wau.size, mau: mau.size,
        maintenance: wcfg.maintenance, betaMode: await betaMode(db),
        serverTime: new Date(now).toISOString(),
        circulation, earned7d: earned7, spent7d: spent7,
        inflation7dPct: circulation > 0
          ? Math.round(((earned7 - spent7) / circulation) * 1000) / 10 : 0,
        openTickets: support.open, slaBreaches: support.slaBreaches,
        openAlerts: alerts.filter((a) => !a.acknowledged).length,
        pendingApprovals: liveops.approvals.filter((a) => a.status === "pending").length,
      },
      api: apiMetrics(),
      errors: {
        security24h: securityRows.filter((e) => now - e.createdAt.getTime() < 24 * 3600_000).length,
        security7d: securityRows.filter((e) => now - e.createdAt.getTime() < 7 * 24 * 3600_000).length,
        byKind24h: Object.fromEntries(
          [...new Set(securityRows.map((e) => e.kind))].map((kind) => [
            kind,
            securityRows.filter((e) => e.kind === kind
              && now - e.createdAt.getTime() < 24 * 3600_000).length,
          ]).filter(([, n]) => (n as number) > 0)),
        failedLogins24h: securityRows.filter((e) =>
          e.kind === "login_failed" && now - e.createdAt.getTime() < 24 * 3600_000).length,
        actionErrors24h: securityRows.filter((e) =>
          e.kind === "action_error" && now - e.createdAt.getTime() < 24 * 3600_000).length,
      },
      database: {
        tables: {
          accounts: accountRows.length, characters: charRows.length,
          sessions: sessionRows.length, ledger: ledgerRows.length,
          rewardClaims: claimRows.length, chat: chatRows.length,
          listings: listingRowsLO.length, marketTransactions: marketRows.length,
          purchases: purchaseRows.length, playerReports: reportRows.length,
          supportTickets: ticketRowsLO.length, securityEvents: securityRows.length,
          auditLog: auditRows.length, backups: backupRowsLO.length,
          sponsors: sponsorRows.length, sponsorPayments: paymentRows.length,
        },
        integrity: {
          negativeBalances, duplicateClaimKeys, ledgerMismatches, orphanChars,
          healthy: negativeBalances === 0 && duplicateClaimKeys === 0
            && ledgerMismatches === 0 && orphanChars === 0,
          note: "Quick checks on every Live Ops load; the full integrity report is in Security.",
        },
        backup: {
          count: backupRowsLO.length, schedule: backupSchedule,
          lastAt: backupRowsLO[0]?.createdAt.toISOString() ?? null,
          lastVerified: backupRowsLO[0]?.verified === 1,
          lastRestoreTestedAt: backupRowsLO[0]?.restoreTestedAt?.toISOString() ?? null,
          ageDays: backupRowsLO[0]
            ? Math.floor((now - backupRowsLO[0].createdAt.getTime()) / (24 * 3600_000)) : null,
        },
      },
      economy: can(role, "economy_view") ? {
        ...economyBreakdown(ledgerLike, now),
        rewardDistribution30d: rewardDistribution(claimLike, now),
        marketPrices: marketPriceStats(
          listingRowsLO.map((l) => ({
            id: l.id, accountId: l.accountId, itemId: l.itemId, qty: l.qty, price: l.price,
          })), baseSell),
        config: cfg,
        note: "Sources/sinks are categorised from ledger notes; every SNOW GOLD movement has a ledger row with balance-after. Balances are never changed without a ledger entry and audit record.",
      } : null,
      alerts,
      approvals: {
        twoPersonEnabled: liveops.twoPersonApproval,
        staffCount,
        active: liveops.twoPersonApproval && staffCount >= 2,
        note: liveops.twoPersonApproval
          ? staffCount >= 2
            ? "Sensitive actions (role changes, suspensions, hero resets, large grants, maintenance on, opening public beta, reversals, sponsor payments/deletes, event deletes) need a second staff member to approve before they can execute."
            : "Two-person approval is ON but only one staff account exists, so it cannot bite yet — a sole operator is never deadlocked. It activates automatically when a second staff account is added."
          : "Two-person approval is OFF. The Super Admin can switch it on here; it activates when at least two staff accounts exist.",
        requests: liveops.approvals
          .slice().sort((a, b) => b.at - a.at).slice(0, 30)
          .map((a) => ({
            id: a.id, action: a.action, summary: a.summary, status: a.status,
            requestedBy: a.requestedBy, requestedByName: a.requestedByName,
            at: new Date(a.at).toISOString(),
            expiresAt: new Date(a.expiresAt).toISOString(),
            decidedByName: a.decidedByName,
            decidedAt: a.decidedAt ? new Date(a.decidedAt).toISOString() : null,
            decisionNote: a.decisionNote,
            executedAt: a.executedAt ? new Date(a.executedAt).toISOString() : null,
            // Stored args only for deciders and the requester (execute step).
            args: can(role, "approvals_decide") || a.requestedBy === account.id ? a.args : null,
            mine: a.requestedBy === account.id,
          })),
      },
      configSnapshots: liveops.configSnapshots
        .slice().sort((a, b) => b.at - a.at)
        .map((s) => ({
          id: s.id, label: s.label, at: new Date(s.at).toISOString(), byName: s.byName,
          keys: Object.keys(s.settings).length,
        })),
      support,
      businessIntelligence: (can(role, "economy_view") || can(role, "commercial_manage")) ? {
        lines: financeTotals.map((t) => ({
          currency: t.currency,
          gross: t.grossMinor / 100, refunds: t.refundsMinor / 100,
          fees: t.feesMinor / 100, expenses: t.expensesMinor / 100, net: t.netMinor / 100,
        })),
        membershipRevenue: 0, membershipNote: `Not on sale. ${memberCountLO} active member(s) are staff test grants, never revenue.`,
        seasonPassRevenue: 0, seasonPassNote: `Not on sale. ${premiumCountLO} premium holder(s) are staff test grants.`,
        cosmeticRealMoneyRevenue: 0,
        cosmeticSnowGold: completedPurchases.reduce((sum, pp) => sum + pp.priceGold, 0),
        cosmeticNote: "Cosmetics cost SNOW GOLD earned in-game; internal currency is never real-money revenue.",
        sponsorshipIncome: Object.entries(revenueByCurrency)
          .map(([currency, minor]) => ({ currency, amount: minor / 100 })),
        payingAccounts: 0,
        conversionPct: accountRows.length ? 0 : null,
        conversionNote: "Payments disabled: paying conversion is an honest 0.",
        retention7dPct: cohort.length ? Math.round((retained / cohort.length) * 100) : null,
        retentionCohort: cohort.length,
        expensesRecorded: expensesLO.length,
        note: "Gross = verified sponsorship payments only. Refunds and payment fees are $0 while no provider is connected; sponsor payment reversal stays gated on verified backup + migration.",
      } : null,
      reports: {
        note: "Daily and weekly reports auto-generate when staff open Live Ops and the latest is stale (this runtime has no background scheduler). Generate manually any time; download as Markdown.",
        daily: latestReport("daily") ? {
          at: new Date(latestReport("daily")?.at ?? now).toISOString(),
          generatedBy: latestReport("daily")?.generatedBy ?? "", text: latestReport("daily")?.text ?? "",
        } : null,
        weekly: latestReport("weekly") ? {
          at: new Date(latestReport("weekly")?.at ?? now).toISOString(),
          generatedBy: latestReport("weekly")?.generatedBy ?? "", text: latestReport("weekly")?.text ?? "",
        } : null,
        history: liveops.reports.slice().sort((a, b) => b.at - a.at)
          .map((r) => ({ kind: r.kind, at: new Date(r.at).toISOString(), generatedBy: r.generatedBy })),
      },
    };
  }
  data.roles = {
    staff: accountRows.filter((a) => staffRole(a)).map((a) => ({
      accountId: a.id, username: a.username, role: staffRole(a), disabled: a.disabled === 1,
      lastLoginAt: a.lastLoginAt?.toISOString() ?? null })),
    matrix: Object.entries(PERMISSIONS).map(([permission, roles]) => ({
      permission, roles: ["super_admin", ...roles] })),
  };
  return data;
}

// Audit Fix Batch 1: brief in-memory cache for the unauthenticated getState
// response (login/status screen). Authenticated state is never cached.
// Status changes (maintenance, announcement, online count) reflect within
// the TTL; login itself does not use this path.
let anonStateCache: { at: number; state: unknown } | null = null;
// ---- Kingdom 2.0 combat round resolver (shared by attack + class abilities).
// Enemy patterns: heavy strike every 3rd turn (telegraphed), boss phases
// enrage below 50% HP and turn desperate below 25%. Combo builds by
// alternating basic attacks and abilities; at 3+ combo a basic attack is a
// finisher (+50%) and consumes the combo. Shields absorb incoming damage.
async function resolveCombatRound(
  db: Db, account: Account,
  char: { id: number; version: number; st: CharState },
  abilityId: string | null,
): Promise<Outcome> {
  const st = char.st;
  if (!st.battle) return { ok: false, message: "You are not in battle." };
  const m = MONSTERS.find((x) => x.id === st.battle?.monsterId);
  if (!m) { st.battle = null; await saveChar(db, char); return { ok: false, message: "The monster vanished." }; }
  const battle = st.battle;
  battle.turn = (battle.turn ?? 0) + 1;
  battle.combo = battle.combo ?? 0;
  battle.shield = battle.shield ?? 0;
  battle.cooldowns = battle.cooldowns ?? {};
  const totalLvl = totalLevel(st);
  const fx = talentEffects(st.expansion, totalLvl);
  let ability = null as ReturnType<typeof abilityById>;
  if (abilityId) {
    ability = abilityById(abilityId);
    if (!ability) return { ok: false, message: "That ability does not exist." };
    if (st.expansion.classId !== ability.cls.id) {
      return { ok: false, message: `${ability.ability.name} belongs to the ${ability.cls.name}. Choose that class in the Kingdom 2.0 panel.` };
    }
    if (totalLvl < ability.ability.unlockTotalLevel) {
      return { ok: false, message: `${ability.ability.name} unlocks at total level ${ability.ability.unlockTotalLevel} (you are ${totalLvl}).` };
    }
    if ((battle.cooldowns[abilityId] ?? 0) > battle.turn) {
      return { ok: false, message: `${ability.ability.name} is ready in ${(battle.cooldowns[abilityId] ?? 0) - battle.turn} turn(s).` };
    }
  }
  const energyCost = ability ? ability.ability.energy : 2;
  const tired = spendEnergy(st, energyCost);
  if (tired) return { ok: false, message: tired };
  const kind = ability ? "ability" : "basic";
  const alternating = battle.lastKind && battle.lastKind !== kind;
  battle.combo = alternating ? Math.min(9, battle.combo + 1) : kind === "basic" && battle.combo >= 3 ? battle.combo : 0;
  battle.lastKind = kind;
  let msg = "";
  let dmg = 0;
  const atk = attackPower(st) * (100 + fx.damagePct) / 100;
  if (ability && ability.ability.kind === "heal") {
    const healed = Math.min(st.maxHp - st.hp,
      Math.round(st.maxHp * ability.ability.power / 100 * (100 + fx.healPct) / 100));
    st.hp += healed;
    msg = `${ability.ability.icon} ${ability.ability.name} restores ${healed} HP (HP ${st.hp}/${st.maxHp}).`;
  } else if (ability && ability.ability.kind === "shield") {
    const shield = Math.round((10 + atk * ability.ability.power) * (100 + fx.shieldPct) / 100);
    battle.shield += shield;
    msg = `${ability.ability.icon} ${ability.ability.name} raises a ${shield}-point shield.`;
  } else {
    const finisher = kind === "basic" && battle.combo >= 3;
    const crit = ability?.ability.kind === "crit"
      || Math.random() < 0.15 + fx.critPct / 100;
    const mult = ability ? ability.ability.power : finisher ? 1.5 : 1;
    dmg = Math.max(1, Math.round(atk * mult * (0.8 + Math.random() * 0.5) * (crit ? 1.8 : 1)));
    battle.hp -= dmg;
    msg = ability
      ? `${ability.ability.icon} ${ability.ability.name} hits ${m.name} for ${dmg}${crit ? " CRITICAL!" : ""}.`
      : `You hit ${m.name} for ${dmg}${crit ? " CRITICAL!" : ""}${finisher ? " COMBO FINISHER!" : ""}.`;
    if (finisher) battle.combo = 0;
    if (battle.combo > 0) msg += ` Combo ×${battle.combo}.`;
  }
  if (ability) battle.cooldowns[ability.ability.id] = battle.turn + ability.ability.cooldownTurns;
  if (battle.hp <= 0) {
    const wasDungeonRun = st.expansion.dungeonRun;
    st.battle = null;
    const gold = m.gold[0] + Math.floor(Math.random() * (m.gold[1] - m.gold[0] + 1));
    bump(st, m.counter);
    if (m.counter !== "kill_monster") bump(st, "kill_monster");
    st.expansion.companion.xp += 3;
    msg += ` 🏆 Victory! +${m.xp} combat XP, +${gold} SNOW GOLD.`;
    if (Math.random() < m.lootChance) { give(st, m.loot); msg += ` Loot: ${ITEMS[m.loot]?.icon} ${ITEMS[m.loot]?.name}.`; }
    if (Math.random() < 0.12) { give(st, "hot_cocoa"); msg += " Extra drop: ☕ Hot Cocoa."; }
    msg += gainXp(st, "combat", m.xp);
    await gainGold(db, account.id, char.id, st, gold, `Defeated ${m.name}`);
    await audit(db, account.id, "victory", m.name);
    // Legacy royal dungeon progression (unchanged rewards).
    if (st.dungeon && DUNGEON_STAGES[st.dungeon.stage] === m.id) {
      st.dungeon.stage += 1;
      if (st.dungeon.stage >= DUNGEON_STAGES.length) {
        st.dungeon = null;
        st.dungeonCooldownUntil = Date.now() + 4 * 3600_000;
        bump(st, "dungeon_clear");
        bump(st, "dungeon_clear_total");
        msg += " 🗝️ DUNGEON CLEARED! +300 SNOW GOLD, +250 combat XP. Next run in 4 hours.";
        msg += gainXp(st, "combat", 250);
        await gainGold(db, account.id, char.id, st, 300, "Royal dungeon cleared");
        await audit(db, account.id, "dungeon_clear", st.name);
        const myParty = await partyOf(db, account.id);
        if (myParty) {
          const members = await db.select().from(schema.partyMembers)
            .where(eq(schema.partyMembers.partyId, myParty.party.id));
          for (const member of members) {
            if (member.accountId === account.id) continue;
            const ally = await loadChar(db, member.accountId);
            if (!ally || ally.st.world !== "ice") continue;
            bump(ally.st, "dungeon_party");
            gainXp(ally.st, "combat", 100);
            await gainGold(db, member.accountId, ally.id, ally.st, 100,
              `Party dungeon share (${st.name} cleared)`);
            await saveChar(db, ally);
          }
          msg += " Party members in the Ice Kingdom shared the reward.";
        }
      } else {
        const next = MONSTERS.find((x) => x.id === DUNGEON_STAGES[st.dungeon?.stage ?? 0]);
        msg += ` 🗝️ Dungeon stage ${st.dungeon.stage + 1}/${DUNGEON_STAGES.length} next: ${next?.icon} ${next?.name}. Continue from the World Map panel (Ice Kingdom → Royal Dungeon).`;
      }
    }
    // Kingdom 2.0 solo dungeon progression.
    if (wasDungeonRun) {
      const def = dungeonById(wasDungeonRun.dungeonId);
      const diff = difficultyById(wasDungeonRun.difficulty);
      if (def && def.stages[wasDungeonRun.stage] === m.id) {
        wasDungeonRun.stage += 1;
        if (wasDungeonRun.stage >= def.stages.length) {
          st.expansion.dungeonRun = null;
          st.expansion.dungeonCooldowns[def.id] = Date.now() + diff.cooldownHours * 3600_000;
          const rewardGold = Math.round(def.baseGold * diff.rewardMult);
          const rewardXp = Math.round(def.baseXp * diff.rewardMult);
          bump(st, "dungeon_clear_total");
          bump(st, `dungeon_clear_${def.id}`);
          if (diff.id === "mythic") {
            bump(st, "dungeon_mythic_clear");
            msg += awardBadge(st, "badge_mythic");
            msg += grantCosmetic(st, "cos_outfit_mythic");
          }
          give(st, def.rewardItem);
          msg += ` 🗝️ ${def.name} (${diff.name}) CLEARED! +${rewardGold} SNOW GOLD, +${rewardXp} combat XP, loot ${ITEMS[def.rewardItem]?.icon} ${ITEMS[def.rewardItem]?.name}.`;
          msg += gainXp(st, "combat", rewardXp);
          await gainGold(db, account.id, char.id, st, rewardGold, `${def.name} (${diff.name}) cleared`);
          await audit(db, account.id, "dungeon_clear_2", `${def.id}:${diff.id}`);
          const week = isoWeekKey(Date.now());
          const weekly = weeklyDungeonChallenge(week);
          if (weekly.dungeonId === def.id && weekly.difficulty === diff.id) {
            bump(st, `weekly_dungeon_clear:${week}`);
            if (await claimOnce(db, account.id, `weekly_dungeon:${week}`, "weekly_dungeon",
              `${def.name} ${diff.name}`, weekly.rewardGold)) {
              await gainGold(db, account.id, char.id, st, weekly.rewardGold,
                `Weekly dungeon challenge (${def.name} ${diff.name})`);
              msg += ` ⭐ Weekly dungeon challenge complete: +${weekly.rewardGold} SNOW GOLD!`;
            }
          }
          const shared = await loadExpansionShared(db);
          pushActivity(shared, account.id, st.name, `cleared ${def.name} on ${diff.name}`);
          await saveExpansionShared(db, shared);
        } else {
          const next = MONSTERS.find((x) => x.id === def.stages[wasDungeonRun.stage]);
          msg += ` 🗝️ ${def.name} stage ${wasDungeonRun.stage + 1}/${def.stages.length} next: ${next?.icon} ${next?.name}. Continue from the Kingdom 2.0 panel → Dungeons.`;
        }
      }
    }
  } else {
    const maxHp = Math.max(m.hp, battle.hp);
    const frac = battle.hp / maxHp;
    const phase = m.boss ? (frac < 0.25 ? 1.5 : frac < 0.5 ? 1.25 : 1) : 1;
    const heavy = battle.turn % 3 === 0;
    const baseAttack = battle.scaledAttack ?? m.attack;
    let taken = Math.max(1, Math.round(baseAttack * (await worldConfig(db)).difficultyPct / 100
      * (0.7 + Math.random() * 0.6) * (heavy ? 1.6 : 1) * phase * (100 - fx.defencePct) / 100));
    const absorbed = Math.min(battle.shield, taken);
    battle.shield -= absorbed;
    taken -= absorbed;
    st.hp -= taken;
    msg += ` ${m.name} hits you for ${taken}${heavy ? " (HEAVY STRIKE)" : ""}${phase > 1 ? (phase >= 1.5 ? " — DESPERATE PHASE!" : " — ENRAGED!") : ""}`
      + `${absorbed ? ` (${absorbed} absorbed by shield)` : ""} (your HP ${Math.max(0, st.hp)}/${st.maxHp}, monster HP ${battle.hp}).`;
    if (battle.turn % 3 === 2) msg += ` ⚠️ ${m.name} is winding up a heavy strike next turn!`;
    if (st.hp <= 0) {
      st.battle = null; st.hp = Math.floor(st.maxHp / 2);
      st.energy = Math.floor(st.maxEnergy / 2);
      st.world = "village"; st.x = 7; st.y = 7; st.lastMoveAt = Date.now();
      msg += " 💫 You fainted and woke up in Christmas Village at half health and energy.";
      await audit(db, account.id, "fainted", m.name);
    }
  }
  await saveChar(db, char);
  return { ok: true, message: msg };
}

const ANON_STATE_TTL_MS = 5_000;

export const Actions = {
  getState: defineAction({
    description: "Loads the kingdom; returns your character and account only with a valid session.",
    request: z.object({ ...auth }),
    response: result,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const account = await resolveSession(db, args.sessionToken);
      if (!account) {
        const now = Date.now();
        if (anonStateCache && now - anonStateCache.at < ANON_STATE_TTL_MS) {
          return { ok: true, message: "", state: anonStateCache.state, sessionToken: null, recoveryCode: null };
        }
        if (rateLimited("getState:anon", 240, 60_000) && anonStateCache) {
          // Flood protection: serve the last status snapshot instead of
          // recomputing the full catalog; login/status display keep working.
          return { ok: true, message: "", state: anonStateCache.state, sessionToken: null, recoveryCode: null };
        }
        const state = await fullState(ctx, null);
        anonStateCache = { at: now, state };
        return { ok: true, message: "", state, sessionToken: null, recoveryCode: null };
      }
      return { ok: true, message: "", state: await fullState(ctx, account), sessionToken: null, recoveryCode: null };
    },
  }),

  register: defineAction({
    description: "Creates a player account under the controlled beta rollout (first account becomes Super Admin; afterwards invite-only until the Super Admin opens public beta). Requires accepting the Terms, Privacy Policy and Community Rules. An optional referral code records who invited you — it never replaces a beta invite code.",
    request: z.object({
      username: usernameArg, password: passwordArg,
      inviteCode: z.string().trim().max(40).optional(),
      referralCode: z.string().trim().max(24).optional(),
      source: z.string().trim().max(30).optional(),
      acceptTerms: z.boolean().optional(),
    }),
    response: result,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // Phase 8: PBKDF2 hashing runs OUTSIDE the global action queue so auth
      // floods cannot stall gameplay; global + per-username caps apply.
      if (rateLimited("register:global", 60, 60_000)
        || rateLimited(`register:${args.username.toLowerCase()}`, 10, 3600_000)) {
        return respond(ctx, null, { ok: false, message: "Too many attempts. Try again later." });
      }
      if (args.acceptTerms !== true) {
        return respond(ctx, null, { ok: false, message: "Please read and accept the Terms of Service, Privacy Policy and Community Rules to join the beta." });
      }
      const reserved = reservedUsernameProblem(args.username);
      if (reserved) {
        await securityEvent(db, null, "register_reserved_name", `Reserved username rejected: "${args.username.toLowerCase()}"`);
        return respond(ctx, null, { ok: false, message: reserved });
      }
      const mode = await betaMode(db);
      if (mode === "closed") {
        return respond(ctx, null, { ok: false, message: "Beta registration is currently closed. Existing heroes can still log in." });
      }
      const passwordHash = await hashSecret(args.password);
      const recoveryCode = newRecoveryCode();
      const recoveryHash = await hashSecret(recoveryCode.replace(/-/g, ""));
      return exclusive(async () => {
        const lower = args.username.toLowerCase();
        const existing = await db.select().from(schema.accounts)
          .where(eq(schema.accounts.usernameLower, lower)).limit(1);
        if (existing[0]) return respond(ctx, null, { ok: false, message: "That username is taken. Log in instead." });
        const all = await db.select().from(schema.accounts);
        const isFirst = all.length === 0;
        // Controlled rollout: once a Super Admin exists, registration needs
        // a valid invite unless the Super Admin opened public beta.
        const liveMode = isFirst ? "setup" : await betaMode(db);
        if (liveMode === "closed") {
          return respond(ctx, null, { ok: false, message: "Beta registration is currently closed. Existing heroes can still log in." });
        }
        let inviteRow: typeof schema.betaInvites.$inferSelect | null = null;
        if (liveMode === "invite") {
          const code = normalizeInvite(args.inviteCode ?? "");
          if (code.length < 8) {
            return respond(ctx, null, { ok: false, message: "Christmas Kingdom is in invite-only beta. Enter your beta invite code to register." });
          }
          const rows = await db.select().from(schema.betaInvites)
            .where(eq(schema.betaInvites.codeHash, await sha256Hex(code))).limit(1);
          inviteRow = rows[0] ?? null;
          if (!inviteRow || inviteRow.revoked === 1 || inviteRow.uses >= inviteRow.maxUses
            || (inviteRow.expiresAt !== null && inviteRow.expiresAt.getTime() < Date.now())) {
            await securityEvent(db, null, "beta_invite_rejected", `Invalid/expired invite used for username "${lower}"`);
            return respond(ctx, null, { ok: false, message: "That beta invite code is invalid, expired or fully used." });
          }
        }
        const inserted = await db.insert(schema.accounts).values({
          username: args.username, usernameLower: lower,
          passwordHash, recoveryHash,
          role: isFirst ? "super_admin" : "player",
          lastLoginAt: new Date(), termsAcceptedAt: new Date(),
        }).returning();
        const account = inserted[0];
        if (!account) return respond(ctx, null, { ok: false, message: "Registration failed. Please retry." });
        if (inviteRow) {
          await db.update(schema.betaInvites).set({ uses: inviteRow.uses + 1 })
            .where(eq(schema.betaInvites.id, inviteRow.id));
        }
        let adopted = "";
        if (isFirst) {
          const legacy = await db.select().from(schema.characters)
            .where(isNull(schema.characters.accountId)).limit(1);
          if (legacy[0]) {
            await db.update(schema.characters).set({ accountId: account.id })
              .where(eq(schema.characters.id, legacy[0].id));
            await db.update(schema.listings)
              .set({ accountId: account.id, sellerName: legacy[0].name })
              .where(isNull(schema.listings.accountId));
            adopted = ` Your existing hero ${legacy[0].name} is now linked to this account.`;
          }
        }
        // Growth Engine: registration source + referral attribution.
        // A referral code never bypasses the invite gate above; it only
        // records who invited this player for verified milestone rewards.
        const growth = await loadGrowth(db);
        ensureReferralCode(growth, account.id);
        const refCode = normalizeReferralCode(args.referralCode ?? "");
        let referralNote = "";
        let referrerId: number | null = null;
        if (refCode) {
          referrerId = isPlausibleReferralCode(refCode) ? referrerIdForCode(growth, refCode) : null;
          if (referrerId === account.id) referrerId = null; // self-referral impossible/blocked
          if (referrerId === null) {
            referralNote = " The referral code was not recognized, so no referral was recorded.";
            await securityEvent(db, account.id, "referral_code_rejected",
              `Unrecognized referral code at registration for "${lower}"`);
          }
        }
        const source = sanitizeSource(args.source, referrerId !== null);
        growth.sources[String(account.id)] = {
          source, referralCode: referrerId !== null ? refCode : "",
          inviteId: inviteRow?.id ?? null, at: Date.now(),
        };
        if (referrerId !== null) {
          const referrer = all.find((a) => a.id === referrerId);
          const nowMs = Date.now();
          const reasons = referralAbuseSignals({
            referrerUsername: referrer?.username ?? "",
            newUsername: account.username,
            referrerReferrals24h: Object.values(growth.referrals)
              .filter((r) => r.referrerId === referrerId && nowMs - r.at < 24 * 3600_000).length,
            sameInviteAccounts: inviteRow
              ? Object.entries(growth.sources)
                  .filter(([id, s]) => s.inviteId === inviteRow.id && Number(id) !== account.id).length
              : 0,
            referrerUsedSameInvite: inviteRow !== null
              && growth.sources[String(referrerId)]?.inviteId === inviteRow.id,
          });
          growth.referrals[String(account.id)] = {
            referrerId, code: refCode, source,
            inviteId: inviteRow?.id ?? null, at: nowMs,
            review: reasons.length > 0 ? "flagged" : "clear",
            flagReasons: reasons, reviewedBy: null, reviewedAt: null,
          };
          if (reasons.length > 0) {
            await securityEvent(db, account.id, "referral_flagged",
              `Referral from account #${referrerId} flagged for review: ${reasons.join("; ")}`);
          }
          referralNote = " Your referral was recorded — your friend earns SNOW GOLD as you reach verified milestones, and a welcome gift waits in Invite & Rewards once your hero is created.";
        }
        await saveGrowth(db, growth);
        await audit(db, account.id, "register", `${account.username} (${account.role})${inviteRow ? ` via invite #${inviteRow.id}` : ""}${referrerId !== null ? ` referred by account #${referrerId}` : ""} source=${source}${adopted}`);
        const token = await createSession(db, account.id);
        return respond(ctx, account, {
          ok: true,
          message: `Welcome, ${account.username}!${isFirst ? " You are the kingdom Super Admin. Beta registration is invite-only until you open it in Admin → Beta." : ""}${adopted}${referralNote} Save your recovery code — it is shown only once.`,
          sessionToken: token, recoveryCode,
        });
      });
    },
  }),

  login: defineAction({
    description: "Logs in with username and password and starts a 30-day session.",
    request: z.object({ username: usernameArg, password: z.string().min(1).max(72) }),
    response: result,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const lower = args.username.toLowerCase();
      if (rateLimited("login:global", 120, 60_000)
        || rateLimited(`login:${lower}`, 15, 3600_000)) {
        await securityEvent(db, null, "login_rate_limited", `Login rate limit hit for username "${lower}"`);
        return respond(ctx, null, { ok: false, message: "Too many login attempts. Try again later." });
      }
      const rows = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.usernameLower, lower)).limit(1);
      const account = rows[0];
      // Verify against a dummy hash when unknown, so timing does not reveal
      // usernames. Runs outside the action queue (Phase 8).
      const valid = await verifySecret(args.password, account?.passwordHash
        ?? "pbkdf2$210000$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000");
      if (!account || !valid) {
        await securityEvent(db, account?.id ?? null, "login_failed", `Failed login for username "${lower}"`);
        return respond(ctx, null, { ok: false, message: "Username or password is incorrect." });
      }
      if (account.disabled) {
        await securityEvent(db, account.id, "login_suspended", `Suspended account "${lower}" tried to log in`);
        return respond(ctx, null, { ok: false, message: "This account has been suspended by an admin." });
      }
      return exclusive(async () => {
        // Growth Engine: detect a genuine 14+ day absence BEFORE stamping
        // this login, and start the hero's weekly challenge snapshot.
        const previousLogin = account.lastLoginAt?.getTime() ?? null;
        const char = await loadChar(db, account.id);
        let welcomeBack = "";
        if (char) {
          let dirty = ensureWeeklySnapshot(char.st, Date.now());
          if (returningEligible(previousLogin, Date.now())
            && char.st.growth.returningEligibleAt === 0) {
            char.st.growth.returningEligibleAt = Date.now();
            dirty = true;
            welcomeBack = ` We missed you — a welcome-back gift of ${RETURNING_REWARD_GOLD} SNOW GOLD waits in Invite & Rewards.`;
          }
          if (dirty) await saveChar(db, char).catch(() => undefined);
        }
        await db.update(schema.accounts).set({ lastLoginAt: new Date() })
          .where(eq(schema.accounts.id, account.id));
        await audit(db, account.id, "login", account.username);
        const token = await createSession(db, account.id);
        return respond(ctx, account, { ok: true, message: `Welcome back, ${account.username}!${welcomeBack}`, sessionToken: token });
      });
    },
  }),

  recoverAccount: defineAction({
    description: "Resets a forgotten password with the one-time recovery code and issues a new code.",
    request: z.object({
      username: usernameArg, recoveryCode: z.string().trim().min(8).max(30), newPassword: passwordArg,
    }),
    response: result,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const lower = args.username.toLowerCase();
      if (rateLimited("recover:global", 60, 60_000)
        || rateLimited(`recover:${lower}`, 10, 3600_000)) {
        await securityEvent(db, null, "recover_rate_limited", `Recovery rate limit hit for username "${lower}"`);
        return respond(ctx, null, { ok: false, message: "Too many recovery attempts. Try again later." });
      }
      const rows = await db.select().from(schema.accounts)
        .where(eq(schema.accounts.usernameLower, lower)).limit(1);
      const account = rows[0];
      const code = args.recoveryCode.replace(/[-\s]/g, "").toUpperCase();
      const valid = await verifySecret(code, account?.recoveryHash
        ?? "pbkdf2$210000$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000");
      if (!account || !valid) {
        await securityEvent(db, account?.id ?? null, "recover_failed", `Failed recovery for username "${lower}"`);
        return respond(ctx, null, { ok: false, message: "Username or recovery code is incorrect." });
      }
      if (account.disabled) {
        await securityEvent(db, account.id, "recover_suspended", `Suspended account "${lower}" tried recovery`);
        return respond(ctx, null, { ok: false, message: "This account has been suspended by an admin. Contact support." });
      }
      const freshCode = newRecoveryCode();
      const passwordHash = await hashSecret(args.newPassword);
      const recoveryHash = await hashSecret(freshCode.replace(/-/g, ""));
      return exclusive(async () => {
        await db.update(schema.accounts).set({ passwordHash, recoveryHash })
          .where(eq(schema.accounts.id, account.id));
        await db.delete(schema.sessions).where(eq(schema.sessions.accountId, account.id));
        await db.delete(schema.presence).where(eq(schema.presence.accountId, account.id));
        await audit(db, account.id, "recover_account", account.username);
        return respond(ctx, null, {
          ok: true, message: "Password reset. Log in with your new password and save the new recovery code.",
          recoveryCode: freshCode,
        });
      });
    },
  }),

  logout: defineAction({
    description: "Ends the current session; character progress stays saved on the server.",
    request: z.object({ ...auth }),
    response: result,
    async handler(ctx, args) {
      return exclusive(async () => {
        const db = ctx.db<typeof schema>();
        if (args.sessionToken) {
          const account = await resolveSession(db, args.sessionToken);
          if (account) {
            await db.delete(schema.presence).where(eq(schema.presence.accountId, account.id));
          }
          await db.delete(schema.sessions)
            .where(eq(schema.sessions.tokenHash, await sha256Hex(args.sessionToken)));
        }
        return respond(ctx, null, { ok: true, message: "Logged out. Your hero is saved in the kingdom." });
      });
    },
  }),

  accountAction: defineAction({
    description: "Profile security: change password, regenerate recovery code, sign out everywhere, or delete the account.",
    request: z.object({
      ...auth,
      action: z.enum(["change_password", "regenerate_recovery", "logout_all", "delete_account"]),
      currentPassword: z.string().max(72).optional(),
      newPassword: passwordArg.optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "accountAction", async (db, account) => {
        if (args.action === "logout_all") {
          await db.delete(schema.sessions).where(eq(schema.sessions.accountId, account.id));
          await audit(db, account.id, "logout_all", account.username);
          return { ok: true, message: "Signed out on all devices. Log in again to play." };
        }
        const valid = args.currentPassword
          ? await verifySecret(args.currentPassword, account.passwordHash) : false;
        if (!valid) return { ok: false, message: "Current password is incorrect." };
        if (args.action === "change_password") {
          if (!args.newPassword) return { ok: false, message: "Enter a new password (8+ characters)." };
          await db.update(schema.accounts)
            .set({ passwordHash: await hashSecret(args.newPassword) })
            .where(eq(schema.accounts.id, account.id));
          await db.delete(schema.sessions).where(eq(schema.sessions.accountId, account.id));
          await audit(db, account.id, "change_password", account.username);
          const token = await createSession(db, account.id);
          return { ok: true, message: "Password changed. Other sessions were signed out.", sessionToken: token };
        }
        if (args.action === "regenerate_recovery") {
          const code = newRecoveryCode();
          await db.update(schema.accounts)
            .set({ recoveryHash: await hashSecret(code.replace(/-/g, "")) })
            .where(eq(schema.accounts.id, account.id));
          await audit(db, account.id, "regenerate_recovery", account.username);
          return { ok: true, message: "New recovery code issued — the old one no longer works. Save it now.", recoveryCode: code };
        }
        // Audit Fix Batch 1: a Super Admin can never delete their own
        // account. This guarantees the kingdom can never be left with zero
        // Super Admins and first-registrant setup mode can never re-arm
        // while accounts exist. Another Super Admin must demote first.
        if (staffRole(account) === "super_admin") {
          const supers = (await db.select().from(schema.accounts))
            .filter((a) => staffRole(a) === "super_admin");
          await audit(db, account.id, "delete_account_blocked",
            `${account.username} (Super Admin, ${supers.length} total) tried to delete their own account`);
          await securityEvent(db, account.id, "delete_account_blocked",
            `Super Admin ${account.username} self-deletion blocked`);
          return { ok: false, message: supers.length <= 1
            ? "You are the kingdom's Super Admin — this account cannot be deleted. Deleting it would leave the kingdom with no Super Admin."
            : "Super Admin accounts cannot delete themselves. Ask another Super Admin to demote this account first, then delete it as a player." };
        }
        // delete_account — Phase 8: remove every dependent row and hand over
        // guild/party leadership, so no orphans or leaderless groups remain.
        // Ledger/claims/audit rows are retained for economy integrity with a
        // dangling account id (documented in the Privacy Policy).
        const char = await loadChar(db, account.id);
        if (char) await db.delete(schema.characters).where(eq(schema.characters.id, char.id));
        await db.delete(schema.listings).where(eq(schema.listings.accountId, account.id));
        await db.delete(schema.presence).where(eq(schema.presence.accountId, account.id));
        await db.delete(schema.friendships).where(or(
          eq(schema.friendships.requesterId, account.id),
          eq(schema.friendships.addresseeId, account.id)));
        await db.delete(schema.blocks).where(or(
          eq(schema.blocks.blockerId, account.id), eq(schema.blocks.blockedId, account.id)));
        await db.delete(schema.chatMutes).where(eq(schema.chatMutes.accountId, account.id));
        await db.delete(schema.partyInvites).where(or(
          eq(schema.partyInvites.fromId, account.id), eq(schema.partyInvites.toId, account.id)));
        await db.delete(schema.guildInvites).where(or(
          eq(schema.guildInvites.fromId, account.id), eq(schema.guildInvites.toId, account.id)));
        await db.delete(schema.arenaQueue).where(eq(schema.arenaQueue.accountId, account.id));
        await db.delete(schema.supportTickets).where(eq(schema.supportTickets.accountId, account.id));
        const rgState = await loadReleaseGate(db);
        if (rgState.feedback.some((e) => e.accountId === account.id)) {
          rgState.feedback = rgState.feedback.filter((e) => e.accountId !== account.id);
          await saveReleaseGate(db, rgState);
        }
        await db.delete(schema.processedRequests).where(eq(schema.processedRequests.accountId, account.id));
        const myPartyRow = await partyOf(db, account.id);
        await db.delete(schema.partyMembers).where(eq(schema.partyMembers.accountId, account.id));
        if (myPartyRow) {
          const remaining = await db.select().from(schema.partyMembers)
            .where(eq(schema.partyMembers.partyId, myPartyRow.party.id));
          if (remaining.length === 0) {
            await db.delete(schema.parties).where(eq(schema.parties.id, myPartyRow.party.id));
          } else if (myPartyRow.party.leaderId === account.id && remaining[0]) {
            await db.update(schema.parties).set({ leaderId: remaining[0].accountId })
              .where(eq(schema.parties.id, myPartyRow.party.id));
          }
        }
        const myGuildRow = await guildOf(db, account.id);
        await db.delete(schema.guildMembers).where(eq(schema.guildMembers.accountId, account.id));
        if (myGuildRow) {
          const remaining = await db.select().from(schema.guildMembers)
            .where(eq(schema.guildMembers.guildId, myGuildRow.guild.id));
          if (remaining.length === 0) {
            await db.delete(schema.guilds).where(eq(schema.guilds.id, myGuildRow.guild.id));
          } else if (myGuildRow.guild.leaderId === account.id) {
            const successor = remaining.find((m) => m.role === "officer") ?? remaining[0];
            if (successor) {
              await db.update(schema.guilds).set({ leaderId: successor.accountId })
                .where(eq(schema.guilds.id, myGuildRow.guild.id));
              await db.update(schema.guildMembers).set({ role: "leader" }).where(and(
                eq(schema.guildMembers.guildId, myGuildRow.guild.id),
                eq(schema.guildMembers.accountId, successor.accountId)));
            }
          }
        }
        // Ecosystem 2.0 privacy cleanup: privacy/showcase, creator media,
        // sponsor applications/links, market reports and escrow listings
        // die with the account (the hero is gone, so escrow cannot return).
        // Sold listing history is kept for counterparty provenance.
        const ecoCleanup = await loadEcosystem(db);
        delete ecoCleanup.privacy[String(account.id)];
        ecoCleanup.creatorVideos = ecoCleanup.creatorVideos
          .filter((v) => v.accountId !== account.id);
        ecoCleanup.creatorCampaigns = ecoCleanup.creatorCampaigns
          .filter((c) => c.accountId !== account.id);
        ecoCleanup.sponsorApplications = ecoCleanup.sponsorApplications
          .filter((a) => a.accountId !== account.id);
        for (const [sponsorId, linkedId] of Object.entries(ecoCleanup.sponsorLinks)) {
          if (linkedId === account.id) delete ecoCleanup.sponsorLinks[sponsorId];
        }
        ecoCleanup.cosmeticListings = ecoCleanup.cosmeticListings
          .filter((l) => !(l.sellerId === account.id && l.status === "active"));
        ecoCleanup.marketReports = ecoCleanup.marketReports
          .filter((r) => r.reporterId !== account.id);
        for (const ev of ecoCleanup.guildEvents) {
          ev.rsvps = ev.rsvps.filter((id) => id !== account.id);
        }
        await saveEcosystem(db, ecoCleanup);
        // Growth Engine privacy cleanup: profile, creator record, referral
        // code/source and pending guild requests die with the account.
        // Referral records where this account was the referrer are kept
        // only as review history with rewards impossible (no hero).
        const growthCleanup = await loadGrowth(db);
        delete growthCleanup.profiles[String(account.id)];
        delete growthCleanup.creators[String(account.id)];
        delete growthCleanup.codes[String(account.id)];
        delete growthCleanup.sources[String(account.id)];
        delete growthCleanup.referrals[String(account.id)];
        growthCleanup.guildJoinRequests = growthCleanup.guildJoinRequests
          .filter((r) => r.accountId !== account.id);
        await saveGrowth(db, growthCleanup);
        await db.delete(schema.sessions).where(eq(schema.sessions.accountId, account.id));
        await db.delete(schema.accounts).where(eq(schema.accounts.id, account.id));
        await audit(db, null, "delete_account", account.username);
        return { ok: true, message: "Account and hero deleted.", sessionToken: null, accountDeleted: true };
      });
    },
  }),

  createCharacter: defineAction({
    description: "Creates your hero (unique name) linked to your account.",
    request: z.object({
      ...auth,
      name: z.string().trim().min(2).max(20),
      outfit: z.string().max(20), hair: z.string().max(20), pet: z.string().max(20),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "createCharacter", async (db, account) => {
        if (await loadChar(db, account.id)) return { ok: false, message: "You already have a character in the kingdom." };
        const problem = nameProblem(args.name);
        if (problem) return { ok: false, message: problem };
        const all = await db.select().from(schema.characters);
        if (all.some((c) => c.name.toLowerCase() === args.name.toLowerCase())) {
          return { ok: false, message: "That hero name is already taken in the kingdom." };
        }
        const st = newCharacter(args.name, args.outfit, args.hair, args.pet);
        const inserted = await db.insert(schema.characters)
          .values({ accountId: account.id, name: st.name, state: JSON.stringify(st) }).returning();
        const row = inserted[0];
        if (row) {
          await db.insert(schema.ledger).values({
            accountId: account.id, characterId: row.id, kind: "earn",
            amount: st.gold, balanceAfter: st.gold, note: "Welcome gift",
          });
        }
        await audit(db, account.id, "create_character", st.name);
        await db.insert(schema.chatLog).values({
          sender: "Santa Claus 🎅",
          text: `Ho ho ho! Welcome to Christmas Village, ${st.name}! Chop pine in the forest, check the quest board, and help me save Christmas.`,
        });
        return { ok: true, message: `Welcome to Christmas Kingdom, ${st.name}!` };
      });
    },
  }),

  updateAppearance: defineAction({
    description: "Changes outfit colour, hairstyle or companion pet.",
    request: z.object({ ...auth, outfit: z.string().max(20), hair: z.string().max(20), pet: z.string().max(20) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "updateAppearance", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        char.st.outfit = args.outfit; char.st.hair = args.hair; char.st.pet = args.pet;
        await saveChar(db, char);
        return { ok: true, message: "New look saved!" };
      });
    },
  }),

  move: defineAction({
    description: "Saves position with bounds, collision and speed (anti-teleport) checks.",
    request: z.object({ ...auth, x: z.number().min(0).max(13), y: z.number().min(0).max(13) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "move", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "No character.", noState: true };
        const st = char.st;
        if (isBlocked(st.world, args.x, args.y)) {
          return { ok: false, message: "That spot is blocked.", noState: true };
        }
        const zoneError = zoneEntryError(st, args.x, args.y);
        if (zoneError) return { ok: false, message: zoneError, noState: true };
        // Audit Fix Batch 1: server speed budget (token bucket). The hero
        // advances toward the target only as far as the budget allows;
        // successive syncs continue the journey. Idle time banks at most
        // MOVE_BURST_TILES, so full-map teleport is impossible.
        const now = Date.now();
        const dist = Math.hypot(args.x - st.x, args.y - st.y);
        // Anti-cheat evidence: a single move request far beyond the burst
        // budget is a teleport attempt (the budget below still blocks it).
        // Logged at most once per account per 5 minutes.
        if (dist > MOVE_BURST_TILES + 2
          && !rateLimited(`movement:${account.id}`, 1, 300_000)) {
          await securityEvent(db, account.id, "suspicious_movement",
            `${account.username} requested a ${dist.toFixed(1)}-tile jump in ${st.world} (burst budget ${MOVE_BURST_TILES}); excess blocked by speed budget`);
        }
        const elapsed = (now - st.lastMoveAt) / 1000;
        const step = movementStep(st.moveBudget, elapsed, dist);
        if (dist > 0.01 && step.step <= 0.01) {
          return { ok: true, message: "", noState: true };
        }
        const nx = dist > 0 ? st.x + (args.x - st.x) * (step.step / dist) : st.x;
        const ny = dist > 0 ? st.y + (args.y - st.y) * (step.step / dist) : st.y;
        if (isBlocked(st.world, nx, ny) || zoneEntryError(st, nx, ny)) {
          return { ok: true, message: "", noState: true };
        }
        st.x = nx; st.y = ny; st.lastMoveAt = now; st.moveBudget = step.budgetAfter;
        const discovered = discoverZone(st);
        await saveChar(db, char);
        return { ok: true, message: discovered.trim(), noState: !discovered };
      });
    },
  }),

  travel: defineAction({
    description: "Travels to another of the fourteen worlds if the total-level requirement is met (mounted heroes level 5+ travel free).",
    request: z.object({ ...auth, world: z.string().max(20) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "travel", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const world = WORLDS.find((w) => w.id === args.world);
        if (!world) return { ok: false, message: "That world does not exist." };
        if (totalLevel(char.st) < world.minTotalLevel) {
          return { ok: false, message: `${world.name} needs total level ${world.minTotalLevel} (you are ${totalLevel(char.st)}). Train skills to unlock it.` };
        }
        const mountedFree = char.st.expansion.mount.riding
          && companionLevel(char.st.expansion.mount.xp) >= 5
          && (!!char.st.equipment.mount || char.st.cosmetics.some((c) => c.startsWith("cos_mount")));
        if (!mountedFree) {
          const tired = spendEnergy(char.st, 1);
          if (tired) return { ok: false, message: tired };
        }
        const firstVisit = !char.st.discoveredWorlds.includes(world.id);
        const SPAWN: Record<string, [number, number]> = {
          village: [7, 7], forest: [7, 7], mines: [7, 2],
          workshop: [7, 7], ice: [3, 10], arena: [7, 7],
          // Kingdom 2.0 worlds spawn in their open west zone.
          frostfall_capital: [2, 7], enchanted_forest: [2, 7], aurora_highlands: [2, 7],
          crystal_caverns: [2, 7], ancient_snow_temple: [2, 7], winterfall_citadel: [2, 7],
          frozen_dragon_sanctuary: [2, 7], celestial_ice_palace: [2, 7],
        };
        const spawn = SPAWN[world.id] ?? [7, 7];
        char.st.world = world.id; char.st.x = spawn[0]; char.st.y = spawn[1]; char.st.battle = null;
        char.st.lastMoveAt = Date.now(); char.st.moveBudget = MOVE_BURST_TILES;
        bump(char.st, "travel");
        gainXp(char.st, "exploration", firstVisit ? 30 : 5);
        if (firstVisit) char.st.discoveredWorlds.push(world.id);
        const discovered = discoverZone(char.st);
        await saveChar(db, char);
        await audit(db, account.id, "travel", world.name);
        return { ok: true, message: `${firstVisit ? "🌟 New region discovered! +30 exploration XP. " : ""}Welcome to ${world.name}! ${world.desc}${discovered}` };
      });
    },
  }),

  gather: defineAction({
    description: "Gathers from a node; server checks world, distance, skill, energy and respawn timer.",
    request: z.object({ ...auth, nodeId: z.string().max(40) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "gather", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const node = NODES.find((n) => n.id === args.nodeId);
        if (!node) return { ok: false, message: "That resource does not exist." };
        if (node.world !== st.world) return { ok: false, message: "You are not in that world." };
        const nodeZoneError = zoneGateFor(st, node.world, node.x, node.y);
        if (nodeZoneError) return { ok: false, message: nodeZoneError };
        if (Math.hypot(node.x - st.x, node.y - st.y) > 4.5) {
          return { ok: false, message: `Walk closer to ${node.label} first.` };
        }
        const lvl = levelForXp(st.skills[node.skill] ?? 0);
        if (lvl < node.minLevel) return { ok: false, message: `${node.label} needs ${node.skill} level ${node.minLevel} (you are ${lvl}).` };
        const now = Date.now();
        if ((st.nodeReadyAt[node.id] ?? 0) > now) {
          const secs = Math.ceil(((st.nodeReadyAt[node.id] ?? 0) - now) / 1000);
          return { ok: false, message: `${node.label} is regrowing — ready in ${secs}s.` };
        }
        const tired = spendEnergy(st, 2);
        if (tired) return { ok: false, message: tired };
        st.nodeReadyAt[node.id] = now + Math.round(node.respawnSec * 1000 * 100 / (await worldConfig(db)).spawnPct);
        // Step beside the node only if that tile is not in a locked zone;
        // gathering must never carry a hero past a zone gate.
        if (!zoneEntryError(st, node.x, Math.min(13, node.y + 1))) {
          st.x = node.x; st.y = Math.min(13, node.y + 1);
        }
        st.lastMoveAt = now;
        const toolPower = ITEMS[st.equipment.tool ?? ""]?.power ?? 0;
        const fx = talentEffects(st.expansion, totalLevel(st));
        const qty = 1 + (Math.random() < 0.12 * toolPower + fx.gatherYieldPct / 100 ? 1 : 0);
        st.expansion.companion.xp += 2;
        give(st, node.item, qty);
        bump(st, node.counter, qty);
        bump(st, "gather_total", qty);
        let msg = `+${qty} ${ITEMS[node.item]?.icon ?? ""} ${ITEMS[node.item]?.name ?? node.item} (+${node.xp} ${node.skill} XP)`;
        if (node.bonusItem && Math.random() < (node.bonusChance ?? 0)) {
          give(st, node.bonusItem);
          msg += ` ✨ Bonus: ${ITEMS[node.bonusItem]?.name}!`;
        }
        const primary = classById(st.expansion.classId)?.primarySkills.includes(node.skill);
        msg += gainXp(st, node.skill, primary ? Math.round(node.xp * (100 + fx.xpPct) / 100) : node.xp);
        msg += discoverZone(st);
        await saveChar(db, char);
        return { ok: true, message: msg };
      });
    },
  }),

  startBattle: defineAction({
    description: "Starts a turn-based battle with a monster in the current world.",
    request: z.object({ ...auth, monsterId: z.string().max(40) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "startBattle", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const m = MONSTERS.find((x) => x.id === args.monsterId);
        if (!m) return { ok: false, message: "That monster does not exist." };
        if (m.world !== char.st.world) return { ok: false, message: "That monster is in another world." };
        const monsterZoneError = zoneGateFor(char.st, m.world, m.x, m.y);
        if (monsterZoneError) return { ok: false, message: monsterZoneError };
        if (Math.hypot(m.x - char.st.x, m.y - char.st.y) > 4.5) {
          return { ok: false, message: `Walk closer to ${m.name} first.` };
        }
        if (char.st.hp <= 5) return { ok: false, message: "You are too hurt to fight. Eat food or rest at the village inn." };
        const diffPct = (await worldConfig(db)).difficultyPct;
        char.st.battle = { monsterId: m.id, hp: Math.max(1, Math.round(m.hp * diffPct / 100)), turn: 0, combo: 0, shield: 0, cooldowns: {} };
        if (!zoneEntryError(char.st, m.x, Math.min(13, m.y + 1))) {
          char.st.x = m.x; char.st.y = Math.min(13, m.y + 1);
        }
        char.st.lastMoveAt = Date.now();
        await saveChar(db, char);
        return { ok: true, message: `${m.icon} ${m.name} appears! HP ${char.st.battle.hp}. Attack!` };
      });
    },
  }),

  attack: defineAction({
    description: "One combat round: server rolls damage (talents, combo, enemy patterns, boss phases), grants loot/XP/gold on victory.",
    request: z.object({ ...auth }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "attack", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        return resolveCombatRound(db, account, char, null);
      });
    },
  }),

  flee: defineAction({
    description: "Escapes the current battle.",
    request: z.object({ ...auth }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "flee", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        char.st.battle = null;
        await saveChar(db, char);
        return { ok: true, message: "You escaped safely." };
      });
    },
  }),

  heal: defineAction({
    description: "Rests at the village inn for 10 SNOW GOLD to fully restore HP and energy.",
    request: z.object({ ...auth }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "heal", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        if (st.world !== "village") return { ok: false, message: "The inn is in Christmas Village." };
        if (st.hp >= st.maxHp && st.energy >= st.maxEnergy) return { ok: false, message: "You are already fully rested." };
        if (!(await gainGold(db, account.id, char.id, st, -10, "Village inn rest"))) {
          return { ok: false, message: "Resting costs 10 SNOW GOLD." };
        }
        st.hp = st.maxHp; st.energy = st.maxEnergy; st.lastEnergyAt = Date.now();
        await saveChar(db, char);
        return { ok: true, message: "You rested by the fire. HP and energy fully restored! 🔥" };
      });
    },
  }),

  craft: defineAction({
    description: "Crafts a recipe; server verifies ingredients, skill level and energy.",
    request: z.object({ ...auth, recipeId: z.string().max(40) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "craft", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const r = RECIPES.find((x) => x.id === args.recipeId);
        if (!r) return { ok: false, message: "That recipe does not exist." };
        const lvl = levelForXp(st.skills[r.skill] ?? 0);
        if (lvl < r.minLevel) return { ok: false, message: `${r.name} needs ${r.skill} level ${r.minLevel} (you are ${lvl}).` };
        if (r.reqWorkshop && st.workshopLevel < r.reqWorkshop) {
          return { ok: false, message: `${r.name} needs workshop upgrade level ${r.reqWorkshop} (you have ${st.workshopLevel}). Upgrade your bench in Santa's Workshop.` };
        }
        if (r.reqWorkshop && st.world !== "workshop") {
          return { ok: false, message: `Advanced crafting happens at your bench in Santa's Workshop.` };
        }
        for (const [item, qty] of Object.entries(r.inputs)) {
          if ((st.inventory[item] ?? 0) < qty) {
            return { ok: false, message: `You need ${qty}× ${ITEMS[item]?.name ?? item} (have ${st.inventory[item] ?? 0}).` };
          }
        }
        const tired = spendEnergy(st, 3);
        if (tired) return { ok: false, message: tired };
        for (const [item, qty] of Object.entries(r.inputs)) take(st, item, qty);
        give(st, r.output);
        bump(st, r.counter);
        bump(st, "craft_total");
        const xpBonus = st.world === "workshop" ? [0, 0.1, 0.2, 0.35][st.workshopLevel] ?? 0 : 0;
        const fx = talentEffects(st.expansion, totalLevel(st));
        const primary = classById(st.expansion.classId)?.primarySkills.includes(r.skill);
        const xpGain = Math.round(r.xp * (1 + xpBonus) * (primary ? (100 + fx.xpPct) / 100 : 1));
        let msg = `Crafted ${r.icon} ${r.name}! (+${xpGain} ${r.skill} XP${xpBonus ? ` incl. bench bonus` : ""})`;
        msg += gainXp(st, r.skill, xpGain);
        await saveChar(db, char);
        return { ok: true, message: msg };
      });
    },
  }),

  buy: defineAction({
    description: "Buys from Merry the Merchant (server-checked price and balance).",
    request: itemArg,
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "buy", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const entry = SHOP.find((s) => s.item === args.item);
        if (!entry) return { ok: false, message: "The merchant does not sell that." };
        const priced = (await dynamicPrices(db, await economyConfig(db))).shop
          .find((x) => x.item === args.item);
        const unit = priced?.price ?? entry.price;
        const cost = unit * args.qty;
        if (!(await gainGold(db, account.id, char.id, char.st, -cost, `Bought ${ITEMS[args.item]?.name}`))) {
          return { ok: false, message: `You need ${cost} SNOW GOLD (have ${char.st.gold}).` };
        }
        give(char.st, args.item, args.qty);
        await saveChar(db, char);
        return { ok: true, message: `Bought ${args.qty}× ${ITEMS[args.item]?.icon} ${ITEMS[args.item]?.name} for ${cost} SNOW GOLD${unit !== entry.price ? ` (dynamic price ${unit}, base ${entry.price})` : ""}.` };
      });
    },
  }),

  sell: defineAction({
    description: "Sells an item from your bag to the merchant for SNOW GOLD.",
    request: itemArg,
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "sell", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const def = ITEMS[args.item];
        if (!def) return { ok: false, message: "Unknown item." };
        if (!take(char.st, args.item, args.qty)) return { ok: false, message: "You do not have that many." };
        const unitSell = (await dynamicPrices(db, await economyConfig(db))).sellPrices[args.item] ?? def.sell;
        const total = unitSell * args.qty;
        await gainGold(db, account.id, char.id, char.st, total, `Sold ${def.name}`);
        await saveChar(db, char);
        return { ok: true, message: `Sold ${args.qty}× ${def.icon} ${def.name} for ${total} SNOW GOLD${unitSell !== def.sell ? ` (dynamic sell price ${unitSell}, base ${def.sell})` : ""}.` };
      });
    },
  }),

  useItem: defineAction({
    description: "Eats food (HP + energy) or equips gear if skill requirements are met.",
    request: z.object({ ...auth, item: z.string().max(40) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "useItem", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const def = ITEMS[args.item];
        if (!def || (st.inventory[args.item] ?? 0) < 1) return { ok: false, message: "That item is not in your bag." };
        if (def.heal) {
          take(st, args.item);
          st.hp = Math.min(st.maxHp, st.hp + def.heal);
          st.energy = Math.min(st.maxEnergy, st.energy + 20);
          await saveChar(db, char);
          return { ok: true, message: `${def.icon} ${def.name}: HP ${st.hp}/${st.maxHp}, energy ${st.energy}/${st.maxEnergy}.` };
        }
        if (def.slot) {
          if (def.reqSkill && def.reqLevel && levelForXp(st.skills[def.reqSkill] ?? 0) < def.reqLevel) {
            return { ok: false, message: `${def.name} needs ${def.reqSkill} level ${def.reqLevel} (you are ${levelForXp(st.skills[def.reqSkill] ?? 0)}).` };
          }
          st.equipment[def.slot] = args.item;
          await saveChar(db, char);
          return { ok: true, message: `Equipped ${def.icon} ${def.name} (${def.slot}).` };
        }
        return { ok: false, message: `${def.name} is a crafting material — sell it, bank it, or craft with it.` };
      });
    },
  }),

  unequip: defineAction({
    description: "Removes the item equipped in a slot.",
    request: z.object({ ...auth, slot: z.enum(["weapon", "tool", "outfit", "pet", "mount"]) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "unequip", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const item = char.st.equipment[args.slot];
        if (!item) return { ok: false, message: "Nothing equipped there." };
        delete char.st.equipment[args.slot];
        await saveChar(db, char);
        return { ok: true, message: `Unequipped ${ITEMS[item]?.icon} ${ITEMS[item]?.name}.` };
      });
    },
  }),

  bankTransfer: defineAction({
    description: "Deposits an item into the bank vault or withdraws it (ownership-checked).",
    request: z.object({ ...auth, item: z.string().max(40), qty: z.number().int().min(1).max(999), direction: z.enum(["deposit", "withdraw"]) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "bankTransfer", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const def = ITEMS[args.item];
        if (!def) return { ok: false, message: "Unknown item." };
        if (args.direction === "deposit") {
          if (!take(st, args.item, args.qty)) return { ok: false, message: "You do not have that many in your bag." };
          st.bank[args.item] = (st.bank[args.item] ?? 0) + args.qty;
        } else {
          if ((st.bank[args.item] ?? 0) < args.qty) return { ok: false, message: "That many are not in the vault." };
          st.bank[args.item] = (st.bank[args.item] ?? 0) - args.qty;
          if (st.bank[args.item] === 0) delete st.bank[args.item];
          give(st, args.item, args.qty);
        }
        await saveChar(db, char);
        return { ok: true, message: `${args.direction === "deposit" ? "Deposited" : "Withdrew"} ${args.qty}× ${def.icon} ${def.name}.` };
      });
    },
  }),

  questAction: defineAction({
    description: "Accepts (with prerequisites), abandons or claims a quest; claims verified against server counters, once only.",
    request: z.object({ ...auth, questId: z.string().max(60), action: z.enum(["accept", "abandon", "claim"]) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "questAction", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const allQuests = await mergedQuests(db);
        const q = allQuests.find((x) => x.id === args.questId);
        if (!q) return { ok: false, message: "That quest does not exist." };
        if (!q.active && args.action !== "abandon") return { ok: false, message: "That quest is currently switched off by the admin." };
        if (args.action === "accept") {
          if (st.doneQuests.includes(q.id) && !q.repeat) return { ok: false, message: "Quest already completed." };
          if (q.repeat && (st.questCooldowns[q.id] ?? 0) > Date.now()) {
            const hrs = Math.ceil(((st.questCooldowns[q.id] ?? 0) - Date.now()) / 3600_000);
            return { ok: false, message: `${q.name} resets in about ${hrs} hour${hrs === 1 ? "" : "s"} (${q.repeat} quest).` };
          }
          if (q.id in st.activeQuests) return { ok: false, message: "Quest already active." };
          if (q.prereq && !st.doneQuests.includes(q.prereq)) {
            const pre = allQuests.find((x) => x.id === q.prereq);
            return { ok: false, message: `Finish “${pre?.name ?? q.prereq}” first — quests unlock in order.` };
          }
          if (Object.keys(st.activeQuests).length >= 5) return { ok: false, message: "Quest log full (5). Finish or abandon one first." };
          // Exploration quests count zones already discovered.
          st.activeQuests[q.id] = q.counter.startsWith("explore_") ? 0 : st.counters[q.counter] ?? 0;
          await saveChar(db, char);
          return { ok: true, message: `📜 Quest accepted: ${q.name} — ${q.desc}` };
        }
        if (args.action === "abandon") {
          delete st.activeQuests[q.id];
          await saveChar(db, char);
          return { ok: true, message: `Abandoned quest: ${q.name}.` };
        }
        if (st.doneQuests.includes(q.id) && !q.repeat) return { ok: false, message: "Reward already claimed for this quest." };
        const baseline = st.activeQuests[q.id];
        if (baseline === undefined) return { ok: false, message: "Accept the quest first." };
        const progress = (st.counters[q.counter] ?? 0) - baseline;
        if (progress < q.target) return { ok: false, message: `Not finished yet: ${progress}/${q.target}. ${q.desc}` };
        delete st.activeQuests[q.id];
        if (!st.doneQuests.includes(q.id)) st.doneQuests.push(q.id);
        if (q.repeat) {
          const now = new Date();
          const reset = q.repeat === "daily"
            ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
            : Date.now() + 7 * 24 * 3600_000;
          st.questCooldowns[q.id] = reset;
        }
        bump(st, "quest_done");
        const questGold = Math.min(q.gold, (await economyConfig(db)).rewardCapGold);
        let msg = `🏆 Quest complete: ${q.name}! +${q.xp} ${q.skill} XP, +${questGold} SNOW GOLD.`;
        msg += gainXp(st, q.skill, q.xp);
        await gainGold(db, account.id, char.id, st, questGold, `Quest: ${q.name}`);
        await claimOnce(db, account.id, `quest:${q.id}:${q.repeat ? st.questCooldowns[q.id] ?? 0 : "once"}`, "quest", q.name, questGold);
        await audit(db, account.id, "quest_claim", q.name);
        await saveChar(db, char);
        return { ok: true, message: msg };
      });
    },
  }),

  claimAchievement: defineAction({
    description: "Claims an unlocked achievement's SNOW GOLD reward, once per achievement.",
    request: z.object({ ...auth, achievementId: z.string().max(40) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "claimAchievement", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const a = (await mergedAchievements(db)).find((x) => x.id === args.achievementId);
        if (!a) return { ok: false, message: "Unknown achievement." };
        if (!a.active) return { ok: false, message: "That achievement is currently switched off by the admin." };
        if (st.claimedAchievements.includes(a.id)) return { ok: false, message: "Achievement reward already claimed." };
        const progress = st.counters[a.counter] ?? 0;
        if (progress < a.target) return { ok: false, message: `${a.name}: ${progress}/${a.target} — not unlocked yet.` };
        const achGold = Math.min(a.rewardGold, (await economyConfig(db)).rewardCapGold);
        if (!(await claimOnce(db, account.id, `achievement:${a.id}`, "achievement", a.name, achGold))) {
          return { ok: false, message: "Achievement reward already claimed." };
        }
        st.claimedAchievements.push(a.id);
        await gainGold(db, account.id, char.id, st, achGold, `Achievement: ${a.name}`);
        await audit(db, account.id, "achievement_claim", a.name);
        await saveChar(db, char);
        return { ok: true, message: `${a.icon} Achievement claimed: ${a.name}! +${achGold} SNOW GOLD.` };
      });
    },
  }),

  eventAction: defineAction({
    description: "Delivers presents, contributes decorations, or claims an event milestone (once each).",
    request: z.object({
      ...auth,
      action: z.enum(["deliver_present", "contribute_decoration", "claim_milestone"]),
      eventId: z.string().max(40).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "eventAction", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        if (args.action === "deliver_present") {
          if (st.world !== "village") return { ok: false, message: "Santa is in Christmas Village." };
          if (!take(st, "lost_present")) return { ok: false, message: "You have no lost presents. Search the Snowflake Forest!" };
          bump(st, "deliver_present");
          let msg = "🎅 Santa: \"Ho ho ho, you found one!\" +60 SNOW GOLD, +30 exploration XP.";
          msg += gainXp(st, "exploration", 30);
          await gainGold(db, account.id, char.id, st, 60, "Delivered lost present");
          await saveChar(db, char);
          return { ok: true, message: msg };
        }
        if (args.action === "contribute_decoration") {
          if (!take(st, "decoration")) return { ok: false, message: "You have no decorations. Craft or gather some first." };
          bump(st, "contribute_decoration");
          let msg = "🎄 You hung a decoration on the community tree! +20 SNOW GOLD.";
          msg += gainXp(st, "crafting", 15);
          await gainGold(db, account.id, char.id, st, 20, "Tree festival contribution");
          msg += await addCommunityProgress(db, account, char, "tree", 1);
          await saveChar(db, char);
          return { ok: true, message: msg };
        }
        const ev = EVENTS.find((e) => e.id === args.eventId);
        if (!ev) return { ok: false, message: "Unknown event." };
        const settingRows = await db.select().from(schema.settings).where(eq(schema.settings.key, `event_${ev.id}`));
        if (settingRows[0]?.value === "off") return { ok: false, message: "This event is currently switched off by the admin." };
        const claimed = st.eventClaims[ev.id] ?? 0;
        const next = ev.milestones[claimed];
        if (next === undefined) return { ok: false, message: "All milestones claimed. Amazing!" };
        const progress = st.counters[ev.counter] ?? 0;
        if (progress < next) return { ok: false, message: `${ev.name}: ${progress}/${next} for the next milestone.` };
        st.eventClaims[ev.id] = claimed + 1;
        let msg = `🎉 ${ev.name} milestone ${claimed + 1} claimed! +${ev.rewardGold} SNOW GOLD.`;
        if (ev.rewardItem && claimed === ev.milestones.length - 1) {
          give(st, ev.rewardItem);
          msg += ` Bonus: ${ITEMS[ev.rewardItem]?.icon} ${ITEMS[ev.rewardItem]?.name}!`;
        }
        await gainGold(db, account.id, char.id, st, ev.rewardGold, `Event milestone: ${ev.name}`);
        await audit(db, account.id, "event_claim", ev.name);
        await saveChar(db, char);
        return { ok: true, message: msg };
      });
    },
  }),

  dailyClaim: defineAction({
    description: "Claims the once-per-day gift (server date-checked, duplicate-safe).",
    request: z.object({ ...auth }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "dailyClaim", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const today = new Date().toISOString().slice(0, 10);
        if (st.lastDaily === today) return { ok: false, message: "Today's gift is already claimed. Come back tomorrow!" };
        if (!(await claimOnce(db, account.id, `daily:${today}`, "daily", "Daily gift", 0))) {
          return { ok: false, message: "Today's gift is already claimed. Come back tomorrow!" };
        }
        // Fair streak (Growth Engine): one freeze per ISO week bridges a
        // single missed day; the gold bonus is capped (see growth.ts).
        const outcome = dailyStreakOutcome(st.lastDaily, st.dailyStreak,
          st.growth.streakFreezeWeek, Date.now());
        st.dailyStreak = outcome.streak;
        st.growth.streakFreezeWeek = outcome.freezeUsedWeek;
        st.lastDaily = today;
        bump(st, "daily_claim");
        ensureWeeklySnapshot(st, Date.now());
        st.energy = st.maxEnergy; st.lastEnergyAt = Date.now();
        const gold = outcome.gold;
        give(st, "lost_present");
        await gainGold(db, account.id, char.id, st, gold, "Daily gift");
        await saveChar(db, char);
        return { ok: true, message: `🎁 Day ${st.dailyStreak} gift: +${gold} SNOW GOLD, a Lost Present, and full energy!${outcome.froze ? " Your weekly streak freeze bridged yesterday — streak kept." : ""}` };
      });
    },
  }),

  marketplace: defineAction({
    description: "Lists an item, cancels your own listing, or buys another player's listing (atomic gold/item transfer).",
    request: z.object({
      ...auth,
      action: z.enum(["list", "cancel", "buy"]),
      item: z.string().max(40).optional(),
      qty: z.number().int().min(1).max(999).optional(),
      price: z.number().int().min(1).max(100000).optional(),
      listingId: z.number().int().optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "marketplace", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        // Kingdom 2.0 marketplace controls: listings expire after 7 days and
        // return to the seller; swept on the next marketplace action.
        const allListings = await db.select().from(schema.listings);
        for (const old of allListings) {
          if (Date.now() - old.createdAt.getTime() < 7 * 86400_000) continue;
          if (old.accountId !== null) {
            const seller = await loadChar(db, old.accountId);
            if (seller) { give(seller.st, old.itemId, old.qty); await saveChar(db, seller); }
          }
          await db.delete(schema.listings).where(eq(schema.listings.id, old.id));
        }
        if (args.action === "list") {
          if (!args.item || !ITEMS[args.item]) return { ok: false, message: "Pick an item to list." };
          const qty = args.qty ?? 1;
          const price = args.price ?? 10;
          const myListings = allListings.filter((l) => l.accountId === account.id
            && Date.now() - l.createdAt.getTime() < 7 * 86400_000).length;
          if (myListings >= 10) return { ok: false, message: "You already have 10 active listings (marketplace limit). Cancel or sell one first." };
          const priceCap = Math.max(500, (ITEMS[args.item]?.sell ?? 10) * qty * 20);
          if (price > priceCap) {
            return { ok: false, message: `Price cap: ${qty}× ${ITEMS[args.item]?.name} can list for at most ${priceCap} SNOW GOLD (20× merchant value) — this blocks market manipulation.` };
          }
          if (!take(st, args.item, qty)) return { ok: false, message: "You do not have that many." };
          await db.insert(schema.listings).values({
            accountId: account.id, sellerName: st.name, itemId: args.item, qty, price,
          });
          await saveChar(db, char);
          await audit(db, account.id, "market_list", `${qty}× ${ITEMS[args.item]?.name} @ ${price}`);
          return { ok: true, message: `Listed ${qty}× ${ITEMS[args.item]?.icon} ${ITEMS[args.item]?.name} for ${price} SNOW GOLD.` };
        }
        const rows = await db.select().from(schema.listings).where(eq(schema.listings.id, args.listingId ?? -1));
        const listing = rows[0];
        if (!listing) return { ok: false, message: "Listing not found (it may have just sold)." };
        if (args.action === "cancel") {
          if (listing.accountId !== account.id) return { ok: false, message: "You can only cancel your own listings." };
          give(st, listing.itemId, listing.qty);
          await db.delete(schema.listings).where(eq(schema.listings.id, listing.id));
          await saveChar(db, char);
          return { ok: true, message: `Listing cancelled — ${listing.qty}× ${ITEMS[listing.itemId]?.name} returned to your bag.` };
        }
        // buy another player's listing
        if (listing.accountId === account.id) return { ok: false, message: "That is your own listing — cancel it instead." };
        if (listing.accountId === null) return { ok: false, message: "That listing has no seller account." };
        const seller = await loadChar(db, listing.accountId);
        if (!seller) return { ok: false, message: "The seller's hero no longer exists." };
        if (!(await gainGold(db, account.id, char.id, st, -listing.price,
          `Marketplace: bought ${ITEMS[listing.itemId]?.name} from ${seller.st.name}`))) {
          return { ok: false, message: `You need ${listing.price} SNOW GOLD (have ${st.gold}).` };
        }
        give(st, listing.itemId, listing.qty);
        bump(st, "market_buy");
        const cfg = await economyConfig(db);
        const fee = Math.floor(listing.price * cfg.feePct / 100);
        const sellerReceives = listing.price - fee;
        await gainGold(db, listing.accountId, seller.id, seller.st, sellerReceives,
          `Marketplace: sold ${ITEMS[listing.itemId]?.name} to ${st.name} (fee ${fee})`);
        bump(seller.st, "market_sell");
        await db.insert(schema.marketTransactions).values({
          sellerId: listing.accountId, buyerId: account.id, itemId: listing.itemId,
          qty: listing.qty, price: listing.price, fee, status: "completed",
        });
        await db.delete(schema.listings).where(eq(schema.listings.id, listing.id));
        await saveChar(db, seller);
        await saveChar(db, char);
        await audit(db, account.id, "market_buy",
          `${listing.qty}× ${ITEMS[listing.itemId]?.name} @ ${listing.price} (fee ${fee}) from ${seller.st.name}`);
        return { ok: true, message: `Bought ${listing.qty}× ${ITEMS[listing.itemId]?.icon} ${ITEMS[listing.itemId]?.name} from ${seller.st.name} for ${listing.price} SNOW GOLD! Seller received ${sellerReceives} after the ${cfg.feePct}% marketplace fee (${fee} burned).` };
      });
    },
  }),

  chat: defineAction({
    description: "Sends a chat message to global, local (same world), guild, party or a private recipient; spam- and mute-checked.",
    request: z.object({
      ...auth, text: z.string().trim().min(1).max(300),
      channel: z.enum(["global", "local", "guild", "party", "private"]).default("global"),
      recipientAccountId: z.number().int().optional(),
      recipientName: z.string().trim().max(20).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "chat", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const mute = await activeMute(db, account.id);
        if (mute) {
          return { ok: false, message: `You are muted by a moderator until ${mute.mutedUntil.toLocaleString()}.` };
        }
        // Spam protection: identical repeat within 30s is rejected.
        const recent = await db.select().from(schema.chatLog)
          .where(eq(schema.chatLog.accountId, account.id))
          .orderBy(desc(schema.chatLog.id)).limit(3);
        if (recent.some((r) => r.text === args.text && Date.now() - r.createdAt.getTime() < 30_000)) {
          return { ok: false, message: "That message was just sent — please don't repeat it." };
        }
        let guildId: number | null = null;
        let partyId: number | null = null;
        let recipientId: number | null = null;
        if (args.channel === "guild") {
          const g = await guildOf(db, account.id);
          if (!g) return { ok: false, message: "Join a guild first to use guild chat." };
          guildId = g.guild.id;
        }
        if (args.channel === "party") {
          const p = await partyOf(db, account.id);
          if (!p) return { ok: false, message: "Join a party first to use party chat." };
          partyId = p.party.id;
        }
        if (args.channel === "private") {
          const target = args.recipientAccountId
            ? await heroByAccount(db, args.recipientAccountId)
            : args.recipientName ? await findHeroByName(db, args.recipientName) : null;
          if (!target) return { ok: false, message: "That hero was not found." };
          if (target.accountId === account.id) return { ok: false, message: "You cannot message yourself." };
          const theirBlocks = await blockedIds(db, target.accountId);
          if (theirBlocks.has(account.id)) return { ok: false, message: "That player is not accepting messages from you." };
          recipientId = target.accountId;
        }
        const sender = char.st.name;
        await db.insert(schema.chatLog).values({
          accountId: account.id, sender, text: args.text, channel: args.channel,
          world: char.st.world, recipientAccountId: recipientId, guildId, partyId,
        });
        if (args.channel !== "global") {
          return { ok: true, message: "", mp: await multiplayerState(db, account), noState: true };
        }
        const t = args.text.toLowerCase();
        let npc: string | null = null;
        let answer = "";
        if (t.includes("dragon") || t.includes("boss")) { npc = "Frost Queen 👸"; answer = "The Ice Dragon (420 HP) nests in the Christmas Arena. Bring a Frost Blade, food, and Combat level 8+."; }
        else if (t.includes("present") || t.includes("santa")) { npc = "Santa Claus 🎅"; answer = "Lost presents sparkle in the Snowflake Forest, Frozen Mines and Ice Kingdom. Bring them to me in the Village for 60 SNOW GOLD each!"; }
        else if (t.includes("gold") || t.includes("money") || t.includes("earn")) { npc = "Merry the Merchant 🧑‍🎄"; answer = "SNOW GOLD is our in-game coin — earn it from quests, monsters and selling loot. It is never real cash or crypto."; }
        else if (t.includes("mine") || t.includes("crystal") || t.includes("gem")) { npc = "Glimmer the Miner ⛏️"; answer = "The Frozen Mines unlock at total level 12. Silver needs Mining 4, gold 8, ice gems 12."; }
        else if (t.includes("craft") || t.includes("toy") || t.includes("gift")) { npc = "Tinker the Elf 🧝"; answer = "In the Workshop: 3 pine + 1 iron makes a Toy Train. Add a decoration to wrap a Gift for Santa's deliveries!"; }
        else if (t.includes("quest")) { npc = "Santa Claus 🎅"; answer = "There are 156 quests on the board, including the Kingdom 2.0 storyline across eight new worlds — each chain unlocks in order. You can hold 5 at once."; }
        else if (t.includes("energy") || t.includes("tired")) { npc = "Tinker the Elf 🧝"; answer = "Gathering, crafting and fighting use energy. Eat food, rest at the inn, or wait — it returns 1 every 20 seconds."; }
        if (npc) await db.insert(schema.chatLog).values({ sender: npc, text: answer, channel: "global" });
        return { ok: true, message: "", mp: await multiplayerState(db, account), noState: true };
      });
    },
  }),

  sync: defineAction({
    description: "Multiplayer heartbeat: publishes your validated position/animation and returns live presence, chat, friends, party, guild and boss state.",
    request: z.object({
      ...auth,
      clientId: z.string().min(4).max(64),
      x: z.number().min(0).max(13).optional(),
      y: z.number().min(0).max(13).optional(),
      anim: z.enum(["idle", "walk", "battle", "gather"]).default("idle"),
      force: z.boolean().default(false),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "sync", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first.", noState: true };
        const now = Date.now();
        const existingRows = await db.select().from(schema.presence)
          .where(eq(schema.presence.accountId, account.id)).limit(1);
        const existing = existingRows[0];
        // Duplicate-session prevention: one live game client per account.
        if (existing && existing.clientId !== args.clientId
          && now - existing.updatedAt.getTime() < PRESENCE_TTL_MS && !args.force) {
          return { ok: true, message: "", noState: true, mp: await multiplayerState(db, account, true) };
        }
        // Position intent is re-validated (bounds/collision/speed/zones) like move.
        let px = char.st.x, py = char.st.y;
        let notice = "";
        if (args.x !== undefined && args.y !== undefined
          && !isBlocked(char.st.world, args.x, args.y)
          && !zoneEntryError(char.st, args.x, args.y)) {
          const dist = Math.hypot(args.x - char.st.x, args.y - char.st.y);
          const elapsed = (now - char.st.lastMoveAt) / 1000;
          const step = movementStep(char.st.moveBudget, elapsed, dist);
          if (dist > 0.01 && step.step > 0.01) {
            const nx = char.st.x + (args.x - char.st.x) * (step.step / dist);
            const ny = char.st.y + (args.y - char.st.y) * (step.step / dist);
            if (!isBlocked(char.st.world, nx, ny) && !zoneEntryError(char.st, nx, ny)) {
              px = nx; py = ny;
              char.st.x = px; char.st.y = py; char.st.lastMoveAt = now;
              char.st.moveBudget = step.budgetAfter;
              notice = discoverZone(char.st).trim();
              await saveChar(db, char);
            }
          }
        }
        const values = {
          accountId: account.id, clientId: args.clientId, world: char.st.world,
          x: px, y: py, anim: char.st.battle ? "battle" : args.anim,
          connectedAt: existing && existing.clientId === args.clientId
            ? existing.connectedAt : new Date(now),
          updatedAt: new Date(now),
        };
        if (existing) {
          await db.update(schema.presence).set(values)
            .where(eq(schema.presence.accountId, account.id));
        } else {
          await db.insert(schema.presence).values(values);
        }
        // Prune long-dead presence rows.
        await db.delete(schema.presence)
          .where(lt(schema.presence.updatedAt, new Date(now - 10 * 60_000)))
          .catch(() => undefined);
        const mpState = await multiplayerState(db, account);
        return { ok: true, message: "", noState: true, mp: { ...mpState, notice } };
      });
    },
  }),

  disconnect: defineAction({
    description: "Marks you offline immediately (presence heartbeat stops).",
    request: z.object({ ...auth, clientId: z.string().min(4).max(64) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "disconnect", async (db, account) => {
        const rows = await db.select().from(schema.presence)
          .where(eq(schema.presence.accountId, account.id)).limit(1);
        if (rows[0]?.clientId === args.clientId) {
          await db.delete(schema.presence).where(eq(schema.presence.accountId, account.id));
        }
        return { ok: true, message: "", noState: true };
      });
    },
  }),

  social: defineAction({
    description: "Friends and safety: send/accept/reject/remove friend requests, join a friend's world, mute or block players.",
    request: z.object({
      ...auth,
      action: z.enum(["friend_request", "friend_accept", "friend_reject", "friend_remove",
        "join_friend", "block", "mute", "unblock"]),
      targetAccountId: z.number().int().optional(),
      targetName: z.string().trim().max(20).optional(),
      requestId2: z.number().int().optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "social", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const done = async (ok: boolean, message: string): Promise<Outcome> =>
          ({ ok, message, mp: await multiplayerState(db, account), noState: true });

        if (args.action === "friend_accept" || args.action === "friend_reject") {
          const rows = await db.select().from(schema.friendships)
            .where(eq(schema.friendships.id, args.requestId2 ?? -1)).limit(1);
          const req = rows[0];
          if (!req || req.addresseeId !== account.id || req.status !== "pending") {
            return done(false, "That friend request is no longer available.");
          }
          const from = await heroByAccount(db, req.requesterId);
          if (args.action === "friend_reject") {
            await db.delete(schema.friendships).where(eq(schema.friendships.id, req.id));
            return done(true, `Declined ${from?.st.name ?? "the"} friend request.`);
          }
          await db.update(schema.friendships)
            .set({ status: "accepted", updatedAt: new Date() })
            .where(eq(schema.friendships.id, req.id));
          await audit(db, account.id, "friend_accept", from?.st.name ?? String(req.requesterId));
          return done(true, `🎉 You and ${from?.st.name} are now friends!`);
        }

        const target = args.targetAccountId
          ? await heroByAccount(db, args.targetAccountId)
          : args.targetName ? await findHeroByName(db, args.targetName) : null;
        if (!target) return done(false, "That hero was not found. Check the name and try again.");
        if (target.accountId === account.id) return done(false, "That is you!");

        if (args.action === "friend_request") {
          const theirBlocks = await blockedIds(db, target.accountId);
          if (theirBlocks.has(account.id)) return done(false, "That player is not accepting requests from you.");
          const rows = await db.select().from(schema.friendships);
          const existing = rows.find((f) =>
            (f.requesterId === account.id && f.addresseeId === target.accountId)
            || (f.requesterId === target.accountId && f.addresseeId === account.id));
          if (existing?.status === "accepted") return done(false, `You are already friends with ${target.st.name}.`);
          if (existing) {
            if (existing.requesterId === account.id) return done(false, `Request already sent to ${target.st.name}.`);
            await db.update(schema.friendships)
              .set({ status: "accepted", updatedAt: new Date() })
              .where(eq(schema.friendships.id, existing.id));
            return done(true, `🎉 You and ${target.st.name} are now friends!`);
          }
          await db.insert(schema.friendships)
            .values({ requesterId: account.id, addresseeId: target.accountId, status: "pending" });
          return done(true, `Friend request sent to ${target.st.name}.`);
        }
        if (args.action === "friend_remove") {
          const rows = await db.select().from(schema.friendships);
          const existing = rows.find((f) =>
            (f.requesterId === account.id && f.addresseeId === target.accountId)
            || (f.requesterId === target.accountId && f.addresseeId === account.id));
          if (!existing) return done(false, "You are not friends with that hero.");
          await db.delete(schema.friendships).where(eq(schema.friendships.id, existing.id));
          return done(true, `Removed ${target.st.name} from your friends.`);
        }
        if (args.action === "join_friend") {
          const rows = await db.select().from(schema.friendships);
          const isFriend = rows.some((f) => f.status === "accepted" && (
            (f.requesterId === account.id && f.addresseeId === target.accountId)
            || (f.requesterId === target.accountId && f.addresseeId === account.id)));
          if (!isFriend) return done(false, "You can only join a friend's location.");
          const world = WORLDS.find((w) => w.id === target.st.world);
          if (!world) return done(false, "Your friend is somewhere unreachable.");
          if (totalLevel(char.st) < world.minTotalLevel) {
            return done(false, `${world.name} needs total level ${world.minTotalLevel} (you are ${totalLevel(char.st)}).`);
          }
          const tired = spendEnergy(char.st, 1);
          if (tired) return done(false, tired);
          char.st.world = world.id;
          char.st.x = Math.max(0, Math.min(13, target.st.x + 1));
          char.st.y = Math.max(0, Math.min(13, target.st.y));
          if (isBlocked(world.id, char.st.x, char.st.y)
            || zoneGateFor(char.st, world.id, char.st.x, char.st.y)) {
            const fallback: Record<string, [number, number]> = { mines: [7, 2], ice: [3, 10] };
            const fb = fallback[world.id] ?? [7, 7];
            char.st.x = fb[0]; char.st.y = fb[1];
          }
          if (!char.st.discoveredWorlds.includes(world.id)) char.st.discoveredWorlds.push(world.id);
          discoverZone(char.st);
          char.st.battle = null; char.st.lastMoveAt = Date.now();
          await saveChar(db, char);
          return { ok: true, message: `🧭 Joined ${target.st.name} in ${world.name}!`,
            mp: await multiplayerState(db, account) };
        }
        if (args.action === "block" || args.action === "mute") {
          const kind = args.action === "block" ? "block" : "mute";
          const rows = await db.select().from(schema.blocks)
            .where(and(eq(schema.blocks.blockerId, account.id),
              eq(schema.blocks.blockedId, target.accountId))).limit(1);
          if (rows[0]) {
            await db.update(schema.blocks).set({ kind }).where(eq(schema.blocks.id, rows[0].id));
          } else {
            await db.insert(schema.blocks)
              .values({ blockerId: account.id, blockedId: target.accountId, kind });
          }
          if (kind === "block") {
            const rows2 = await db.select().from(schema.friendships);
            const existing = rows2.find((f) =>
              (f.requesterId === account.id && f.addresseeId === target.accountId)
              || (f.requesterId === target.accountId && f.addresseeId === account.id));
            if (existing) await db.delete(schema.friendships).where(eq(schema.friendships.id, existing.id));
          }
          await audit(db, account.id, kind === "block" ? "player_block" : "player_mute", target.st.name);
          return done(true, kind === "block"
            ? `🚫 Blocked ${target.st.name}. Their messages are hidden and they cannot message you.`
            : `🔇 Muted ${target.st.name}. Their messages are hidden for you.`);
        }
        // unblock
        await db.delete(schema.blocks).where(and(
          eq(schema.blocks.blockerId, account.id), eq(schema.blocks.blockedId, target.accountId)));
        return done(true, `Unblocked ${target.st.name}.`);
      });
    },
  }),

  party: defineAction({
    description: "Party system: create, invite, accept/decline, leave, kick (leader), rally to the Arena boss.",
    request: z.object({
      ...auth,
      action: z.enum(["create", "invite", "accept", "decline", "leave", "kick", "rally"]),
      targetAccountId: z.number().int().optional(),
      targetName: z.string().trim().max(20).optional(),
      inviteId: z.number().int().optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "party", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const done = async (ok: boolean, message: string): Promise<Outcome> =>
          ({ ok, message, mp: await multiplayerState(db, account), noState: true });
        const myParty = await partyOf(db, account.id);

        if (args.action === "create") {
          if (myParty) return done(false, "You are already in a party. Leave it first.");
          const inserted = await db.insert(schema.parties)
            .values({ leaderId: account.id }).returning();
          const party = inserted[0];
          if (!party) return done(false, "Could not create the party. Please retry.");
          await db.insert(schema.partyMembers).values({ partyId: party.id, accountId: account.id });
          return done(true, "🎉 Party created! Invite friends from the People panel.");
        }
        if (args.action === "accept" || args.action === "decline") {
          const rows = await db.select().from(schema.partyInvites)
            .where(eq(schema.partyInvites.id, args.inviteId ?? -1)).limit(1);
          const invite = rows[0];
          if (!invite || invite.toId !== account.id || invite.status !== "pending") {
            return done(false, "That party invitation is no longer available.");
          }
          if (args.action === "decline") {
            await db.update(schema.partyInvites).set({ status: "declined" })
              .where(eq(schema.partyInvites.id, invite.id));
            return done(true, "Party invitation declined.");
          }
          if (myParty) return done(false, "Leave your current party first.");
          const members = await db.select().from(schema.partyMembers)
            .where(eq(schema.partyMembers.partyId, invite.partyId));
          if (members.length >= 5) return done(false, "That party is full (5 heroes).");
          const partyRows = await db.select().from(schema.parties)
            .where(eq(schema.parties.id, invite.partyId)).limit(1);
          if (!partyRows[0]) return done(false, "That party no longer exists.");
          await db.insert(schema.partyMembers)
            .values({ partyId: invite.partyId, accountId: account.id });
          await db.update(schema.partyInvites).set({ status: "accepted" })
            .where(eq(schema.partyInvites.id, invite.id));
          await db.insert(schema.chatLog).values({
            accountId: account.id, sender: char.st.name, channel: "party", partyId: invite.partyId,
            world: char.st.world, text: `👋 ${char.st.name} joined the party!`,
          });
          return done(true, "🎉 You joined the party!");
        }
        if (!myParty) return done(false, "You are not in a party.");
        if (args.action === "leave") {
          await db.delete(schema.partyMembers).where(eq(schema.partyMembers.accountId, account.id));
          const remaining = await db.select().from(schema.partyMembers)
            .where(eq(schema.partyMembers.partyId, myParty.party.id));
          if (remaining.length === 0) {
            await db.delete(schema.parties).where(eq(schema.parties.id, myParty.party.id));
            await db.delete(schema.partyInvites).where(eq(schema.partyInvites.partyId, myParty.party.id));
          } else if (myParty.party.leaderId === account.id) {
            const next = remaining[0];
            if (next) {
              await db.update(schema.parties).set({ leaderId: next.accountId })
                .where(eq(schema.parties.id, myParty.party.id));
            }
          }
          return done(true, "You left the party.");
        }
        if (args.action === "rally") {
          await db.insert(schema.chatLog).values({
            accountId: account.id, sender: char.st.name, channel: "party",
            partyId: myParty.party.id, world: char.st.world,
            text: "🐉 Party rally: meet in the Christmas Arena for the cooperative Ice Dragon boss!",
          });
          return done(true, "📣 Rally call sent to your party.");
        }
        const target = args.targetAccountId
          ? await heroByAccount(db, args.targetAccountId)
          : args.targetName ? await findHeroByName(db, args.targetName) : null;
        if (!target) return done(false, "That hero was not found.");
        if (args.action === "invite") {
          if (target.accountId === account.id) return done(false, "You are already in your party!");
          const members = await db.select().from(schema.partyMembers)
            .where(eq(schema.partyMembers.partyId, myParty.party.id));
          if (members.length >= 5) return done(false, "Your party is full (5 heroes).");
          if (members.some((m) => m.accountId === target.accountId)) {
            return done(false, `${target.st.name} is already in your party.`);
          }
          const theirBlocks = await blockedIds(db, target.accountId);
          if (theirBlocks.has(account.id)) return done(false, "That player is not accepting invitations from you.");
          const pending = await db.select().from(schema.partyInvites).where(and(
            eq(schema.partyInvites.partyId, myParty.party.id),
            eq(schema.partyInvites.toId, target.accountId),
            eq(schema.partyInvites.status, "pending")));
          if (pending.length > 0) return done(false, `Invitation already sent to ${target.st.name}.`);
          await db.insert(schema.partyInvites).values({
            partyId: myParty.party.id, fromId: account.id, toId: target.accountId, status: "pending",
          });
          return done(true, `Party invitation sent to ${target.st.name}.`);
        }
        // kick
        if (myParty.party.leaderId !== account.id) return done(false, "Only the party leader can remove members.");
        if (target.accountId === account.id) return done(false, "Use Leave to exit your own party.");
        await db.delete(schema.partyMembers).where(and(
          eq(schema.partyMembers.partyId, myParty.party.id),
          eq(schema.partyMembers.accountId, target.accountId)));
        return done(true, `Removed ${target.st.name} from the party.`);
      });
    },
  }),

  guild: defineAction({
    description: "Guild system: create, invite, accept/decline, leave, promote/demote officers, kick members.",
    request: z.object({
      ...auth,
      action: z.enum(["create", "invite", "accept", "decline", "leave", "promote", "demote", "kick", "update"]),
      name: z.string().trim().min(3).max(30).optional(),
      description: z.string().trim().max(200).optional(),
      targetAccountId: z.number().int().optional(),
      targetName: z.string().trim().max(20).optional(),
      inviteId: z.number().int().optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "guild", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const done = async (ok: boolean, message: string): Promise<Outcome> =>
          ({ ok, message, mp: await multiplayerState(db, account), noState: true });
        const myGuild = await guildOf(db, account.id);

        if (args.action === "create") {
          if (myGuild) return done(false, "You are already in a guild. Leave it first.");
          const name = (args.name ?? "").trim();
          if (name.length < 3) return done(false, "Guild name needs at least 3 characters.");
          const guildProblem = nameProblem(name);
          if (guildProblem) return done(false, guildProblem);
          const existing = await db.select().from(schema.guilds)
            .where(eq(schema.guilds.nameLower, name.toLowerCase())).limit(1);
          if (existing[0]) return done(false, "That guild name is taken.");
          const inserted = await db.insert(schema.guilds).values({
            name, nameLower: name.toLowerCase(),
            description: args.description ?? "", leaderId: account.id,
          }).returning();
          const guild = inserted[0];
          if (!guild) return done(false, "Could not create the guild. Please retry.");
          await db.insert(schema.guildMembers)
            .values({ guildId: guild.id, accountId: account.id, role: "leader" });
          bump(char.st, "guild_joined");
          await saveChar(db, char);
          await audit(db, account.id, "guild_create", name);
          return done(true, `🏰 Guild founded: ${name}! You are its leader. Invite heroes from the People panel.`);
        }
        if (args.action === "accept" || args.action === "decline") {
          const rows = await db.select().from(schema.guildInvites)
            .where(eq(schema.guildInvites.id, args.inviteId ?? -1)).limit(1);
          const invite = rows[0];
          if (!invite || invite.toId !== account.id || invite.status !== "pending") {
            return done(false, "That guild invitation is no longer available.");
          }
          if (args.action === "decline") {
            await db.update(schema.guildInvites).set({ status: "declined" })
              .where(eq(schema.guildInvites.id, invite.id));
            return done(true, "Guild invitation declined.");
          }
          if (myGuild) return done(false, "Leave your current guild first.");
          const guildRows = await db.select().from(schema.guilds)
            .where(eq(schema.guilds.id, invite.guildId)).limit(1);
          if (!guildRows[0]) return done(false, "That guild no longer exists.");
          await db.insert(schema.guildMembers)
            .values({ guildId: invite.guildId, accountId: account.id, role: "member" });
          bump(char.st, "guild_joined");
          await saveChar(db, char);
          await db.update(schema.guildInvites).set({ status: "accepted" })
            .where(eq(schema.guildInvites.id, invite.id));
          await db.insert(schema.chatLog).values({
            accountId: account.id, sender: char.st.name, channel: "guild", guildId: invite.guildId,
            world: char.st.world, text: `👋 ${char.st.name} joined the guild!`,
          });
          return done(true, `🏰 Welcome to ${guildRows[0].name}!`);
        }
        if (!myGuild) return done(false, "You are not in a guild.");
        if (args.action === "update") {
          if (myGuild.member.role !== "leader") return done(false, "Only the guild leader can edit the guild.");
          await db.update(schema.guilds)
            .set({ description: args.description ?? myGuild.guild.description })
            .where(eq(schema.guilds.id, myGuild.guild.id));
          return done(true, "Guild description updated.");
        }
        if (args.action === "leave") {
          await db.delete(schema.guildMembers).where(eq(schema.guildMembers.accountId, account.id));
          const remaining = await db.select().from(schema.guildMembers)
            .where(eq(schema.guildMembers.guildId, myGuild.guild.id));
          if (remaining.length === 0) {
            await db.delete(schema.guilds).where(eq(schema.guilds.id, myGuild.guild.id));
            await db.delete(schema.guildInvites).where(eq(schema.guildInvites.guildId, myGuild.guild.id));
            return done(true, "You left and the guild was disbanded (no members remained).");
          }
          if (myGuild.guild.leaderId === account.id) {
            const successor = remaining.find((m) => m.role === "officer") ?? remaining[0];
            if (successor) {
              await db.update(schema.guilds).set({ leaderId: successor.accountId })
                .where(eq(schema.guilds.id, myGuild.guild.id));
              await db.update(schema.guildMembers).set({ role: "leader" }).where(and(
                eq(schema.guildMembers.guildId, myGuild.guild.id),
                eq(schema.guildMembers.accountId, successor.accountId)));
            }
          }
          return done(true, `You left ${myGuild.guild.name}.`);
        }
        const target = args.targetAccountId
          ? await heroByAccount(db, args.targetAccountId)
          : args.targetName ? await findHeroByName(db, args.targetName) : null;
        if (!target) return done(false, "That hero was not found.");
        if (args.action === "invite") {
          if (myGuild.member.role === "member") {
            return done(false, "Only the leader and officers can invite to the guild.");
          }
          if (target.accountId === account.id) return done(false, "You are already in the guild!");
          const theirGuild = await guildOf(db, target.accountId);
          if (theirGuild) return done(false, `${target.st.name} is already in a guild.`);
          const theirBlocks = await blockedIds(db, target.accountId);
          if (theirBlocks.has(account.id)) return done(false, "That player is not accepting invitations from you.");
          const pending = await db.select().from(schema.guildInvites).where(and(
            eq(schema.guildInvites.guildId, myGuild.guild.id),
            eq(schema.guildInvites.toId, target.accountId),
            eq(schema.guildInvites.status, "pending")));
          if (pending.length > 0) return done(false, `Invitation already sent to ${target.st.name}.`);
          await db.insert(schema.guildInvites).values({
            guildId: myGuild.guild.id, fromId: account.id, toId: target.accountId, status: "pending",
          });
          return done(true, `Guild invitation sent to ${target.st.name}.`);
        }
        const memberRows = await db.select().from(schema.guildMembers).where(and(
          eq(schema.guildMembers.guildId, myGuild.guild.id),
          eq(schema.guildMembers.accountId, target.accountId))).limit(1);
        const targetMember = memberRows[0];
        if (!targetMember) return done(false, `${target.st.name} is not in your guild.`);
        if (args.action === "promote" || args.action === "demote") {
          if (myGuild.member.role !== "leader") return done(false, "Only the guild leader manages officers.");
          if (targetMember.role === "leader") return done(false, "The leader's role cannot be changed this way.");
          const role = args.action === "promote" ? "officer" : "member";
          await db.update(schema.guildMembers).set({ role }).where(and(
            eq(schema.guildMembers.guildId, myGuild.guild.id),
            eq(schema.guildMembers.accountId, target.accountId)));
          return done(true, `${target.st.name} is now ${role === "officer" ? "an officer ⭐" : "a member"}.`);
        }
        // kick
        if (myGuild.member.role === "member") return done(false, "Only the leader and officers can remove members.");
        if (targetMember.role === "leader") return done(false, "The guild leader cannot be removed.");
        if (myGuild.member.role === "officer" && targetMember.role === "officer") {
          return done(false, "Officers cannot remove other officers.");
        }
        await db.delete(schema.guildMembers).where(and(
          eq(schema.guildMembers.guildId, myGuild.guild.id),
          eq(schema.guildMembers.accountId, target.accountId)));
        await audit(db, account.id, "guild_kick", `${target.st.name} from ${myGuild.guild.name}`);
        return done(true, `Removed ${target.st.name} from the guild.`);
      });
    },
  }),

  coopBoss: defineAction({
    description: "Cooperative boss encounters in the Arena, Ice Kingdom and Frozen Mines: start/join the shared encounter or land a server-validated hit (cooldown, energy, eligibility, once-only rewards).",
    request: z.object({ ...auth, action: z.enum(["start", "attack"]), bossId: z.string().max(40).optional() }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "coopBoss", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const done = async (ok: boolean, message: string): Promise<Outcome> =>
          ({ ok, message, mp: await multiplayerState(db, account) });
        const def = COOP_BOSSES.find((b) => b.id === (args.bossId ?? "ice_dragon_coop"));
        if (!def) return done(false, "That boss does not exist.");
        if (st.world !== def.world) {
          const home = WORLDS.find((w) => w.id === def.world);
          return done(false, `${def.icon} ${def.name} awaits in ${home?.name ?? def.world}. Travel there first.`);
        }
        const rows = await db.select().from(schema.bossEncounters)
          .where(eq(schema.bossEncounters.bossId, def.id))
          .orderBy(desc(schema.bossEncounters.id)).limit(1);
        let encounter = rows[0] ?? null;
        if (encounter && encounter.status === "active" && encounter.endsAt.getTime() < Date.now()) {
          await db.update(schema.bossEncounters).set({ status: "expired" })
            .where(eq(schema.bossEncounters.id, encounter.id));
          encounter = { ...encounter, status: "expired" };
        }

        if (args.action === "start") {
          if (encounter?.status === "active") {
            return done(true, `${def.icon} The ${def.name} encounter is already live — attack to join the fight!`);
          }
          if (encounter?.status === "defeated" && encounter.defeatedAt
            && Date.now() - encounter.defeatedAt.getTime() < BOSS_COOLDOWN_MS) {
            const secs = Math.ceil((BOSS_COOLDOWN_MS - (Date.now() - encounter.defeatedAt.getTime())) / 1000);
            return done(false, `${def.name} is recovering. Next encounter in ${Math.ceil(secs / 60)} min.`);
          }
          const inserted = await db.insert(schema.bossEncounters).values({
            bossId: def.id, status: "active", hp: def.hp, maxHp: def.hp,
            endsAt: new Date(Date.now() + BOSS_DURATION_MS),
          }).returning();
          if (!inserted[0]) return done(false, "Could not start the encounter. Please retry.");
          await db.insert(schema.chatLog).values({
            sender: def.announce, channel: "global",
            text: `${def.icon} The cooperative ${def.name} has awakened in ${WORLDS.find((w) => w.id === def.world)?.name} (${def.hp} HP, 10 minutes)! All heroes welcome — rewards by damage dealt.`,
          });
          await audit(db, account.id, "coop_boss_start", st.name);
          return done(true, `${def.icon} Encounter started! Shared ${def.name} HP ${def.hp}. Invite your party and attack!`);
        }

        // attack
        if (!encounter || encounter.status !== "active") {
          return done(false, "No live encounter. Start one in the Arena first.");
        }
        if (st.hp <= 5) return done(false, "You are too hurt to fight. Eat food or rest at the village inn.");
        const damageRows = await db.select().from(schema.bossDamage)
          .where(eq(schema.bossDamage.encounterId, encounter.id));
        const mine = damageRows.find((d) => d.accountId === account.id);
        if (!mine && damageRows.length >= BOSS_MAX_PARTICIPANTS) {
          return done(false, `The encounter is full (${BOSS_MAX_PARTICIPANTS} heroes).`);
        }
        if (mine && Date.now() - mine.lastHitAt.getTime() < BOSS_HIT_COOLDOWN_MS) {
          const secs = ((BOSS_HIT_COOLDOWN_MS - (Date.now() - mine.lastHitAt.getTime())) / 1000).toFixed(1);
          return done(false, `Recovering — next hit in ${secs}s.`);
        }
        const tired = spendEnergy(st, 2);
        if (tired) return done(false, tired);
        const crit = Math.random() < 0.15;
        const dmg = Math.max(1, Math.round(attackPower(st) * (0.8 + Math.random() * 0.5) * (crit ? 1.8 : 1)));
        const applied = Math.min(dmg, encounter.hp);
        const newHp = encounter.hp - applied;
        if (mine) {
          await db.update(schema.bossDamage).set({
            damage: mine.damage + applied, hits: mine.hits + 1,
            heroName: st.name, lastHitAt: new Date(),
          }).where(and(eq(schema.bossDamage.encounterId, encounter.id),
            eq(schema.bossDamage.accountId, account.id)));
        } else {
          await db.insert(schema.bossDamage).values({
            encounterId: encounter.id, accountId: account.id, heroName: st.name,
            damage: applied, hits: 1, lastHitAt: new Date(),
          });
        }
        bump(st, "coop_boss_hit");
        let msg = `⚔️ You hit ${def.name} for ${applied}${crit ? " CRITICAL!" : ""}. Shared HP ${newHp}/${encounter.maxHp}.`;

        if (newHp > 0) {
          await db.update(schema.bossEncounters).set({ hp: newHp })
            .where(eq(schema.bossEncounters.id, encounter.id));
          // Dragon breathes back at the attacker sometimes.
          if (Math.random() < 0.45) {
            const taken = Math.max(1, Math.round(def.breath * (0.7 + Math.random() * 0.6)));
            st.hp -= taken;
            msg += ` ${def.icon} ${def.name} strikes back for ${taken} (HP ${Math.max(0, st.hp)}/${st.maxHp}).`;
            if (st.hp <= 0) {
              st.hp = Math.floor(st.maxHp / 2);
              st.energy = Math.floor(st.maxEnergy / 2);
              st.world = "village"; st.x = 7; st.y = 7; st.lastMoveAt = Date.now();
              msg += " 💫 You fainted and woke in Christmas Village — your damage still counts.";
              await audit(db, account.id, "coop_boss_fainted", st.name);
            }
          }
          await saveChar(db, char);
          return done(true, msg);
        }

        // Defeat: verify completion once, reward every eligible participant once.
        await db.update(schema.bossEncounters)
          .set({ hp: 0, status: "defeated", defeatedAt: new Date() })
          .where(eq(schema.bossEncounters.id, encounter.id));
        const finalRows = await db.select().from(schema.bossDamage)
          .where(eq(schema.bossDamage.encounterId, encounter.id));
        const eligible = finalRows.filter((d) => d.rewarded === 0 && d.damage >= 30);
        for (const row of eligible) {
          const participant = await loadChar(db, row.accountId);
          if (!participant) continue;
          const share = row.damage / encounter.maxHp;
          const gold = 120 + Math.round(share * 600);
          const xp = 200 + Math.round(share * 600);
          bump(participant.st, "boss_win");
          bump(participant.st, "coop_boss_win");
          if (["frozen_dragon_sanctuary", "celestial_ice_palace"].includes(def.world)) {
            awardBadge(participant.st, "badge_raid_2");
            grantCosmetic(participant.st, "cos_mount_raid");
          }
          gainXp(participant.st, "combat", xp);
          if (row.damage >= def.rewardItemDamage) give(participant.st, def.rewardItem);
          if (Math.random() < 0.25) give(participant.st, "star_shard");
          await gainGold(db, row.accountId, participant.id, participant.st, gold,
            `Co-op ${def.name} reward (${row.damage} damage)`);
          await saveChar(db, participant);
          await db.update(schema.bossDamage).set({ rewarded: 1 }).where(and(
            eq(schema.bossDamage.encounterId, encounter.id),
            eq(schema.bossDamage.accountId, row.accountId)));
        }
        // Refresh my character after possible reward save.
        const refreshed = await loadChar(db, account.id);
        if (refreshed) { char.st = refreshed.st; char.version = refreshed.version; }
        await db.insert(schema.chatLog).values({
          sender: def.announce, channel: "global",
          text: `🏆 ${def.name} has fallen! ${eligible.length} hero(es) rewarded by damage dealt. Top damage: ${[...finalRows].sort((a, b) => b.damage - a.damage)[0]?.heroName ?? "—"}.`,
        });
        await audit(db, account.id, "coop_boss_defeated",
          `${st.name} landed the final blow; ${eligible.length} rewarded`);
        const myRow = finalRows.find((d) => d.accountId === account.id);
        msg += ` 🏆 ${def.name.toUpperCase()} HAS FALLEN! Your damage: ${myRow?.damage ?? applied}.`
          + ((myRow?.damage ?? 0) >= 30
            ? " Reward paid to your hero (SNOW GOLD + combat XP by damage share)."
            : " (30+ damage is needed for a reward.)");
        return done(true, msg);
      });
    },
  }),

  workshop: defineAction({
    description: "Santa's Workshop: upgrade your bench, contribute to the cooperative kingdom project, or take/complete Christmas delivery missions. All rewards server-validated.",
    request: z.object({
      ...auth,
      action: z.enum(["upgrade", "contribute", "accept_delivery", "deliver", "abandon_delivery"]),
      item: z.string().max(40).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "workshop", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        if (args.action === "upgrade") {
          if (st.world !== "workshop") return { ok: false, message: "Your bench is in Santa's Workshop." };
          const next = WORKSHOP_UPGRADES.find((u) => u.level === st.workshopLevel + 1);
          if (!next) return { ok: false, message: "Your bench is already at the highest upgrade (Starforge)." };
          for (const [item, qty] of Object.entries(next.inputs)) {
            if ((st.inventory[item] ?? 0) < qty) {
              return { ok: false, message: `${next.name} needs ${qty}× ${ITEMS[item]?.name} (have ${st.inventory[item] ?? 0}) and ${next.gold} SNOW GOLD.` };
            }
          }
          if (st.gold < next.gold) return { ok: false, message: `${next.name} costs ${next.gold} SNOW GOLD (have ${st.gold}).` };
          for (const [item, qty] of Object.entries(next.inputs)) take(st, item, qty);
          await gainGold(db, account.id, char.id, st, -next.gold, `Workshop upgrade: ${next.name}`);
          st.workshopLevel = next.level;
          await audit(db, account.id, "workshop_upgrade", next.name);
          await saveChar(db, char);
          return { ok: true, message: `🔨 Bench upgraded: ${next.name} (level ${next.level})! ${next.perk}.` };
        }
        if (args.action === "contribute") {
          if (st.world !== "workshop") return { ok: false, message: "The cooperative project board is in Santa's Workshop (Gift Wrapping Hall)." };
          const POINTS: Record<string, number> = {
            decoration: 1, toy_train: 2, toy_bear: 2, toy_sleigh: 3,
            nutcracker: 3, gift_box: 3, royal_gift: 6,
          };
          const item = args.item ?? "";
          const points = POINTS[item];
          if (!points) return { ok: false, message: "Contribute a toy, gift or decoration to the project." };
          if (!take(st, item)) return { ok: false, message: `You have no ${ITEMS[item]?.name ?? item}. Craft one first!` };
          // Ensure an active project exists (created lazily, cycles forever).
          let rows = await db.select().from(schema.workshopProjects)
            .orderBy(desc(schema.workshopProjects.id)).limit(1);
          let project = rows[0] ?? null;
          if (!project || project.status !== "active") {
            const cycle = (project?.cycle ?? 0) + 1;
            const inserted = await db.insert(schema.workshopProjects).values({
              cycle, name: PROJECT_NAMES[(cycle - 1) % PROJECT_NAMES.length] ?? "Kingdom Project",
              goal: PROJECT_GOAL, progress: 0, status: "active",
            }).returning();
            project = inserted[0] ?? null;
            if (!project) return { ok: false, message: "Could not open the project. Please retry." };
          }
          const contrib = await db.select().from(schema.workshopContributions)
            .where(and(eq(schema.workshopContributions.projectId, project.id),
              eq(schema.workshopContributions.accountId, account.id))).limit(1);
          if (contrib[0]) {
            await db.update(schema.workshopContributions)
              .set({ amount: contrib[0].amount + points, heroName: st.name, updatedAt: new Date() })
              .where(and(eq(schema.workshopContributions.projectId, project.id),
                eq(schema.workshopContributions.accountId, account.id)));
          } else {
            await db.insert(schema.workshopContributions).values({
              projectId: project.id, accountId: account.id, heroName: st.name, amount: points,
            });
          }
          const newProgress = project.progress + points;
          bump(st, "workshop_contribute");
          if (await guildOf(db, account.id)) bump(st, "guild_contrib");
          let msg = `🧝 Contributed ${ITEMS[item]?.icon} ${ITEMS[item]?.name} (+${points}) to “${project.name}”: ${Math.min(newProgress, project.goal)}/${project.goal}.`;
          msg += gainXp(st, "crafting", 20);
          if (newProgress >= project.goal) {
            await db.update(schema.workshopProjects)
              .set({ progress: newProgress, status: "complete", completedAt: new Date() })
              .where(eq(schema.workshopProjects.id, project.id));
            const all = await db.select().from(schema.workshopContributions)
              .where(eq(schema.workshopContributions.projectId, project.id));
            for (const row of all) {
              if (row.rewarded === 1) continue;
              const hero = row.accountId === account.id ? char : await loadChar(db, row.accountId);
              if (!hero) continue;
              const gold = 60 + Math.min(240, row.amount * 12);
              gainXp(hero.st, "crafting", 120);
              await gainGold(db, row.accountId, hero.id, hero.st, gold,
                `Cooperative project reward: ${project.name}`);
              if (row.accountId !== account.id) await saveChar(db, hero);
              await db.update(schema.workshopContributions).set({ rewarded: 1 })
                .where(and(eq(schema.workshopContributions.projectId, project.id),
                  eq(schema.workshopContributions.accountId, row.accountId)));
            }
            await db.insert(schema.chatLog).values({
              sender: "Project Elf Peppermint 🧝‍♀️", channel: "global",
              text: `🎉 Cooperative project complete: “${project.name}”! ${all.length} hero(es) shared the reward. A new project is on the board in Santa's Workshop.`,
            });
            await audit(db, account.id, "workshop_project_complete", project.name);
            msg += ` 🎉 PROJECT COMPLETE! Every contributor was rewarded by share.`;
          } else {
            await db.update(schema.workshopProjects).set({ progress: newProgress })
              .where(eq(schema.workshopProjects.id, project.id));
          }
          await saveChar(db, char);
          return { ok: true, message: msg };
        }
        if (args.action === "accept_delivery") {
          if (st.world !== "workshop") return { ok: false, message: "Delivery missions start at the Delivery Dock in Santa's Workshop." };
          if (st.delivery && st.delivery.expiresAt > Date.now()) {
            return { ok: false, message: "You already have a delivery mission. Finish or abandon it first." };
          }
          // Phase 8: abandoning starts a cooldown so missions cannot be
          // re-rolled until a profitable one appears.
          if (Date.now() < st.deliveryCooldownUntil) {
            const mins = Math.ceil((st.deliveryCooldownUntil - Date.now()) / 60_000);
            return { ok: false, message: `The sleigh crew needs a breather after that abandoned delivery — new missions in about ${mins} min.` };
          }
          const pool = DELIVERY_POOL.filter((d) => d.destWorld !== "ice" || totalLevel(st) >= 20);
          const pick = pool[Math.floor(Math.random() * pool.length)] ?? DELIVERY_POOL[0];
          if (!pick) return { ok: false, message: "No deliveries today." };
          st.delivery = { ...pick, expiresAt: Date.now() + 2 * 3600_000 };
          await saveChar(db, char);
          const dest = WORLDS.find((w) => w.id === pick.destWorld);
          return { ok: true, message: `🛷 Delivery mission: carry ${pick.qty}× ${ITEMS[pick.item]?.icon} ${ITEMS[pick.item]?.name} to ${dest?.name} within 2 hours for ${pick.reward} SNOW GOLD.` };
        }
        if (args.action === "abandon_delivery") {
          const hadMission = !!st.delivery;
          st.delivery = null;
          if (hadMission) st.deliveryCooldownUntil = Date.now() + 30 * 60_000;
          await saveChar(db, char);
          return { ok: true, message: hadMission
            ? "Delivery mission abandoned. New missions unlock in 30 minutes."
            : "No delivery mission to abandon." };
        }
        // deliver
        if (!st.delivery) return { ok: false, message: "No active delivery mission. Take one at the Delivery Dock." };
        if (st.delivery.expiresAt < Date.now()) {
          st.delivery = null;
          await saveChar(db, char);
          return { ok: false, message: "That delivery expired. Take a fresh mission at the Delivery Dock." };
        }
        if (st.world !== st.delivery.destWorld) {
          const dest = WORLDS.find((w) => w.id === st.delivery?.destWorld);
          return { ok: false, message: `This delivery goes to ${dest?.name}. Travel there with the goods.` };
        }
        if (!take(st, st.delivery.item, st.delivery.qty)) {
          return { ok: false, message: `You need ${st.delivery.qty}× ${ITEMS[st.delivery.item]?.name} in your bag (have ${st.inventory[st.delivery.item] ?? 0}).` };
        }
        const reward = st.delivery.reward;
        st.delivery = null;
        bump(st, "delivery_done");
        let msg = `🛷 Delivery complete! +${reward} SNOW GOLD, +40 exploration XP.`;
        msg += gainXp(st, "exploration", 40);
        await gainGold(db, account.id, char.id, st, reward, "Christmas delivery mission");
        await audit(db, account.id, "delivery_done", st.name);
        await saveChar(db, char);
        return { ok: true, message: msg };
      });
    },
  }),

  arena: defineAction({
    description: "Christmas Arena: fair rating matchmaking for snowball duels, server-timed trials and skill competitions. Free entry, no gambling, no paid entry.",
    request: z.object({
      ...auth,
      action: z.enum(["queue", "leave_queue", "throw", "claim_forfeit",
        "trial_start", "trial_checkpoint", "trial_abandon", "contest_start", "contest_claim"]),
      choice: z.enum(["high", "low", "curve"]).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "arena", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        if (args.action === "queue" || args.action === "leave_queue"
          || args.action === "throw" || args.action === "claim_forfeit") {
          const matches = await db.select().from(schema.arenaMatches)
            .orderBy(desc(schema.arenaMatches.id)).limit(20);
          const myMatch = matches.find((m) => m.status === "active"
            && (m.aId === account.id || m.bId === account.id)) ?? null;
          if (args.action === "leave_queue") {
            await db.delete(schema.arenaQueue).where(eq(schema.arenaQueue.accountId, account.id));
            return { ok: true, message: "Left the snowball matchmaking queue." };
          }
          if (args.action === "queue") {
            if (st.world !== "arena") return { ok: false, message: "Snowball matchmaking is at the Christmas Arena." };
            if (myMatch) return { ok: false, message: "You already have a live snowball duel — throw!" };
            // Phase 8: stale queue entries (10+ min) expire, so nobody is
            // matched against an absent hero for an easy forfeit.
            await db.delete(schema.arenaQueue)
              .where(lt(schema.arenaQueue.queuedAt, new Date(Date.now() - 10 * 60_000)))
              .catch(() => undefined);
            const queue = await db.select().from(schema.arenaQueue);
            const opponent = queue
              .filter((q) => q.accountId !== account.id)
              .filter((q) => Math.abs(q.rating - st.arenaRating) <= 250
                || Date.now() - q.queuedAt.getTime() > 60_000)
              .sort((a, b) => Math.abs(a.rating - st.arenaRating) - Math.abs(b.rating - st.arenaRating))[0];
            if (opponent) {
              await db.delete(schema.arenaQueue).where(eq(schema.arenaQueue.accountId, opponent.accountId));
              await db.delete(schema.arenaQueue).where(eq(schema.arenaQueue.accountId, account.id));
              await db.insert(schema.arenaMatches).values({
                aId: opponent.accountId, bId: account.id,
                aName: opponent.heroName, bName: st.name,
              });
              await audit(db, account.id, "arena_match_start", `${opponent.heroName} vs ${st.name}`);
              return { ok: true, message: `☃️ Match found! You vs ${opponent.heroName} (rating ${opponent.rating}). Best of 3 rounds — pick your throw: high, low or curve. High beats curve, curve beats low, low beats high.` };
            }
            const existing = queue.find((q) => q.accountId === account.id);
            if (!existing) {
              await db.insert(schema.arenaQueue).values({
                accountId: account.id, heroName: st.name, rating: st.arenaRating,
              });
            }
            return { ok: true, message: `☃️ In the matchmaking queue at rating ${st.arenaRating}. Fair pairing within ±250 rating — another hero joining will be matched with you.` };
          }
          if (!myMatch) return { ok: false, message: "No live snowball duel. Join the queue first." };
          const iAmA = myMatch.aId === account.id;
          if (args.action === "claim_forfeit") {
            const myLockedChoice = iAmA ? myMatch.aChoice : myMatch.bChoice;
            // Phase 8: forfeit needs your throw locked in (opponent idle
            // 5+ min) or a 15+ minute abandoned match.
            if ((!myLockedChoice && Date.now() - myMatch.updatedAt.getTime() < 15 * 60_000)
              || Date.now() - myMatch.updatedAt.getTime() < 5 * 60_000) {
              return { ok: false, message: "Your opponent still has time — forfeit unlocks after 5 minutes of inactivity." };
            }
            await db.update(schema.arenaMatches)
              .set({ status: "forfeit", winnerId: account.id, rewarded: 1, updatedAt: new Date() })
              .where(eq(schema.arenaMatches.id, myMatch.id));
            bump(st, "arena_win"); bump(st, "snowball_win");
            st.arenaRating = Math.min(3000, st.arenaRating + 12);
            // Audit Fix Batch 1: daily arena reward cap + cooldown.
            const nowMs = Date.now();
            const capped = rewardCapReached(st.rewardCaps, "arena_win", nowMs);
            const cooling = rewardCooldownRemainingMs(st.rewardCaps, "arena_win", nowMs);
            if (!capped && cooling === 0) {
              recordDailyReward(st.rewardCaps, "arena_win", nowMs);
              await gainGold(db, account.id, char.id, st, 60, "Snowball duel forfeit win");
            }
            await saveChar(db, char);
            return { ok: true, message: capped
              ? `🏆 Opponent forfeited. Rating +12. Daily arena reward cap reached (${REWARD_DAILY_CAPS.arena_win} rewarded wins/day) — gold rewards resume tomorrow (UTC).`
              : cooling > 0
                ? `🏆 Opponent forfeited. Rating +12. Arena reward cooldown — gold rewards resume in ${Math.ceil(cooling / 1000)}s.`
                : "🏆 Opponent forfeited. +60 SNOW GOLD, rating +12." };
          }
          // throw
          if (!args.choice) return { ok: false, message: "Pick a throw: high, low or curve." };
          const myChoice = iAmA ? myMatch.aChoice : myMatch.bChoice;
          if (myChoice) return { ok: false, message: "Your throw is locked in — waiting for your opponent." };
          const tired = spendEnergy(st, 1);
          if (tired) return { ok: false, message: tired };
          await saveChar(db, char);
          const updated = {
            aChoice: iAmA ? args.choice : myMatch.aChoice,
            bChoice: iAmA ? myMatch.bChoice : args.choice,
            updatedAt: new Date(),
          };
          if (!updated.aChoice || !updated.bChoice) {
            await db.update(schema.arenaMatches).set(updated)
              .where(eq(schema.arenaMatches.id, myMatch.id));
            return { ok: true, message: `⚪ Throw locked in (${args.choice}). Waiting for ${iAmA ? myMatch.bName : myMatch.aName}…` };
          }
          const beats: Record<string, string> = { high: "curve", curve: "low", low: "high" };
          let aScore = myMatch.aScore, bScore = myMatch.bScore;
          let roundMsg: string;
          if (updated.aChoice === updated.bChoice) {
            roundMsg = `Both threw ${updated.aChoice} — tie round!`;
          } else if (beats[updated.aChoice] === updated.bChoice) {
            aScore += 1;
            roundMsg = `${myMatch.aName}'s ${updated.aChoice} beats ${myMatch.bName}'s ${updated.bChoice}!`;
          } else {
            bScore += 1;
            roundMsg = `${myMatch.bName}'s ${updated.bChoice} beats ${myMatch.aName}'s ${updated.aChoice}!`;
          }
          const round = myMatch.round + 1;
          const finished = aScore >= 2 || bScore >= 2 || round > 5;
          if (!finished) {
            await db.update(schema.arenaMatches).set({
              aChoice: null, bChoice: null, aScore, bScore, round, updatedAt: new Date(),
            }).where(eq(schema.arenaMatches.id, myMatch.id));
            return { ok: true, message: `☃️ Round ${myMatch.round}: ${roundMsg} Score ${myMatch.aName} ${aScore} – ${bScore} ${myMatch.bName}. Next throw!` };
          }
          const winnerId = aScore === bScore ? null : aScore > bScore ? myMatch.aId : myMatch.bId;
          await db.update(schema.arenaMatches).set({
            aChoice: null, bChoice: null, aScore, bScore, round,
            status: "complete", winnerId, rewarded: 1, updatedAt: new Date(),
          }).where(eq(schema.arenaMatches.id, myMatch.id));
          // Audit Fix Batch 1: per-hero daily caps + cooldowns on arena
          // gold/medal/XP. Ratings and win counters always count.
          let myRewardNote = "";
          for (const pid of [myMatch.aId, myMatch.bId]) {
            const hero = await loadChar(db, pid);
            if (!hero) continue;
            bump(hero.st, "arena_match");
            const nowMs = Date.now();
            const kind = winnerId === pid ? "arena_win" : "arena_played";
            const capped = rewardCapReached(hero.st.rewardCaps, kind, nowMs);
            const cooling = rewardCooldownRemainingMs(hero.st.rewardCaps, kind, nowMs);
            const rewarded = !capped && cooling === 0;
            if (rewarded) recordDailyReward(hero.st.rewardCaps, kind, nowMs);
            if (pid === account.id && !rewarded) {
              myRewardNote = capped
                ? ` Daily arena reward cap reached (${REWARD_DAILY_CAPS[kind]} rewarded ${kind === "arena_win" ? "wins" : "matches"}/day) — gold/medal/XP resume tomorrow (UTC); rating and record still count.`
                : ` Arena reward cooldown — gold/medal/XP resume in ${Math.ceil(cooling / 1000)}s; rating and record still count.`;
            }
            if (winnerId === pid) {
              bump(hero.st, "arena_win"); bump(hero.st, "snowball_win");
              hero.st.arenaRating = Math.min(3000, hero.st.arenaRating + 16);
              if (rewarded) {
                give(hero.st, "arena_medal");
                gainXp(hero.st, "combat", 90);
                await gainGold(db, pid, hero.id, hero.st, 90, "Snowball duel win");
              }
            } else if (winnerId === null) {
              if (rewarded) {
                gainXp(hero.st, "combat", 40);
                await gainGold(db, pid, hero.id, hero.st, 30, "Snowball duel draw");
              }
            } else {
              hero.st.arenaRating = Math.max(100, hero.st.arenaRating - 12);
              if (rewarded) {
                gainXp(hero.st, "combat", 40);
                await gainGold(db, pid, hero.id, hero.st, 20, "Snowball duel played");
              }
            }
            await saveChar(db, hero);
          }
          await audit(db, account.id, "arena_match_complete",
            `${myMatch.aName} ${aScore}-${bScore} ${myMatch.bName}`);
          const iWon = winnerId === account.id;
          const baseMsg = winnerId === null
            ? (myRewardNote ? "A draw!" : "A draw! +30 SNOW GOLD.")
            : iWon
              ? (myRewardNote ? "🏆 YOU WIN! Rating +16." : "🏆 YOU WIN! +90 SNOW GOLD, Arena Champion Medal, rating +16.")
              : (myRewardNote ? "Defeat — rating −12. Queue again!" : "Defeat — +20 SNOW GOLD for playing, rating −12. Queue again!");
          return { ok: true, message: `☃️ Final: ${myMatch.aName} ${aScore} – ${bScore} ${myMatch.bName}. ${baseMsg}${myRewardNote}` };
        }
        if (args.action === "trial_start") {
          if (st.world !== "arena") return { ok: false, message: "The time-trial course is in the Christmas Arena." };
          st.trial = { startedAt: Date.now(), checkpoint: 0 };
          await saveChar(db, char);
          const [cx, cy] = TRIAL_CHECKPOINTS[0] ?? [12, 1];
          const nowMs = Date.now();
          const capNote = rewardCapReached(st.rewardCaps, "trial", nowMs)
            ? ` Note: daily trial reward cap reached (${REWARD_DAILY_CAPS.trial} rewarded trials/day) — this run counts for your best time only; gold/XP resume tomorrow (UTC).`
            : rewardCooldownRemainingMs(st.rewardCaps, "trial", nowMs) > 0
              ? ` Note: trial reward cooldown (${Math.ceil(rewardCooldownRemainingMs(st.rewardCaps, "trial", nowMs) / 60000)} min left) — this run counts for your best time only.`
              : "";
          return { ok: true, message: `⏱️ Trial started! Run to checkpoint 1 at (${cx}, ${cy}) in the trial course, then tap “Checkpoint” in the Arena panel. 4 checkpoints, server clock.${capNote}` };
        }
        if (args.action === "trial_abandon") {
          st.trial = null;
          await saveChar(db, char);
          return { ok: true, message: "Time trial abandoned." };
        }
        if (args.action === "trial_checkpoint") {
          if (!st.trial) return { ok: false, message: "Start the time trial first (Arena panel)." };
          if (st.world !== "arena") return { ok: false, message: "You left the Arena — trial void." };
          const cp = TRIAL_CHECKPOINTS[st.trial.checkpoint];
          if (!cp) { st.trial = null; await saveChar(db, char); return { ok: false, message: "Trial state reset — start again." }; }
          if (Math.hypot(cp[0] - st.x, cp[1] - st.y) > 2.6) {
            return { ok: false, message: `Checkpoint ${st.trial.checkpoint + 1} is at (${cp[0]}, ${cp[1]}) — run there first (you are at ${Math.round(st.x)}, ${Math.round(st.y)}).` };
          }
          st.trial.checkpoint += 1;
          if (st.trial.checkpoint < TRIAL_CHECKPOINTS.length) {
            const next = TRIAL_CHECKPOINTS[st.trial.checkpoint] ?? [0, 0];
            await saveChar(db, char);
            return { ok: true, message: `✅ Checkpoint ${st.trial.checkpoint}/${TRIAL_CHECKPOINTS.length}! Next at (${next[0]}, ${next[1]}).` };
          }
          const elapsedMs = Date.now() - st.trial.startedAt;
          st.trial = null;
          bump(st, "trial_done");
          const isBest = st.bestTrialMs === 0 || elapsedMs < st.bestTrialMs;
          if (isBest) st.bestTrialMs = elapsedMs;
          const gold = isBest ? 120 : 60;
          // Audit Fix Batch 1: daily trial reward cap + 5-minute cooldown.
          const nowMs = Date.now();
          const capped = rewardCapReached(st.rewardCaps, "trial", nowMs);
          const cooling = rewardCooldownRemainingMs(st.rewardCaps, "trial", nowMs);
          let msg = `⏱️ Trial complete in ${(elapsedMs / 1000).toFixed(1)}s${isBest ? " — NEW PERSONAL BEST!" : ` (best ${(st.bestTrialMs / 1000).toFixed(1)}s)`}`;
          if (!capped && cooling === 0) {
            recordDailyReward(st.rewardCaps, "trial", nowMs);
            msg += ` +${gold} SNOW GOLD, +60 exploration XP.`;
            msg += gainXp(st, "exploration", 60);
            await gainGold(db, account.id, char.id, st, gold, "Arena time trial");
          } else {
            msg += capped
              ? ` Daily trial reward cap reached (${REWARD_DAILY_CAPS.trial} rewarded trials/day) — time recorded, gold/XP resume tomorrow (UTC).`
              : ` Trial reward cooldown — time recorded, gold/XP resume in ${Math.ceil(cooling / 60000)} min.`;
          }
          await audit(db, account.id, "trial_done", `${(elapsedMs / 1000).toFixed(1)}s`);
          await saveChar(db, char);
          return { ok: true, message: msg };
        }
        if (args.action === "contest_start") {
          if (st.world !== "arena") return { ok: false, message: "Skill competitions start at the Christmas Arena." };
          if (st.contest) return { ok: false, message: "A skill competition is already running for you — claim it when it ends." };
          // Audit Fix Batch 1: daily contest cap + cooldown between prizes.
          const nowMs = Date.now();
          if (rewardCapReached(st.rewardCaps, "contest", nowMs)) {
            return { ok: false, message: `Daily skill-competition cap reached (${REWARD_DAILY_CAPS.contest} rewarded contests/day). New contests open tomorrow (UTC).` };
          }
          const cooling = rewardCooldownRemainingMs(st.rewardCaps, "contest", nowMs);
          if (cooling > 0) {
            return { ok: false, message: `Skill-competition cooldown — your next contest opens in ${Math.ceil(cooling / 60000)} min.` };
          }
          st.contest = { counter: "gather_total", baseline: st.counters.gather_total ?? 0, endsAt: Date.now() + 3 * 60_000 };
          await saveChar(db, char);
          return { ok: true, message: "🏅 Skill competition started: gather as much as you can anywhere in 3 minutes, then claim your prize in the Arena panel." };
        }
        // contest_claim
        if (!st.contest) return { ok: false, message: "No skill competition running. Start one in the Arena." };
        if (Date.now() < st.contest.endsAt) {
          const secs = Math.ceil((st.contest.endsAt - Date.now()) / 1000);
          const score = (st.counters[st.contest.counter] ?? 0) - st.contest.baseline;
          return { ok: false, message: `Competition still running: ${score} gathered, ${secs}s left. Keep gathering!` };
        }
        const score = Math.max(0, (st.counters[st.contest.counter] ?? 0) - st.contest.baseline);
        st.contest = null;
        bump(st, "contest_done");
        const gold = Math.min(200, score * 8);
        // Audit Fix Batch 1: daily contest reward cap + cooldown (checked
        // again at claim time so a contest started before the cap cannot
        // pay past it).
        const nowMs = Date.now();
        const capped = rewardCapReached(st.rewardCaps, "contest", nowMs);
        const cooling = rewardCooldownRemainingMs(st.rewardCaps, "contest", nowMs);
        let msg = `🏅 Skill competition finished: ${score} gathered!`;
        if (!capped && cooling === 0) {
          recordDailyReward(st.rewardCaps, "contest", nowMs);
          msg += ` +${gold} SNOW GOLD.`;
          msg += gainXp(st, "exploration", 30 + score * 2);
          await gainGold(db, account.id, char.id, st, gold, "Arena skill competition");
        } else {
          msg += capped
            ? ` Daily skill-competition cap reached (${REWARD_DAILY_CAPS.contest} rewarded contests/day) — gathered items are yours, prize gold/XP resume tomorrow (UTC).`
            : ` Skill-competition reward cooldown — gathered items are yours, prize gold/XP resume in ${Math.ceil(cooling / 60000)} min.`;
        }
        await saveChar(db, char);
        return { ok: true, message: msg };
      });
    },
  }),

  dungeon: defineAction({
    description: "Ice Kingdom royal dungeon challenge: 3 stages of elite monsters, party share for heroes present, 4-hour cooldown. Server-validated.",
    request: z.object({ ...auth, action: z.enum(["start", "continue", "abandon"]) }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "dungeon", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        if (args.action === "abandon") {
          st.dungeon = null; st.battle = null;
          await saveChar(db, char);
          return { ok: true, message: "Dungeon run abandoned. No cooldown — try again when ready." };
        }
        if (st.world !== "ice") return { ok: false, message: "The royal dungeon is in the Ice Kingdom (total level 20)." };
        const gate = zoneGateFor(st, "ice", 11, 10);
        if (gate) return { ok: false, message: gate };
        if (args.action === "start") {
          if (st.dungeon) return { ok: false, message: "A dungeon run is already in progress — continue it." };
          if (Date.now() < st.dungeonCooldownUntil) {
            const hrs = Math.ceil((st.dungeonCooldownUntil - Date.now()) / 3600_000);
            return { ok: false, message: `The dungeon resets in about ${hrs} hour${hrs === 1 ? "" : "s"}.` };
          }
          st.dungeon = { stage: 0, startedAt: Date.now() };
        }
        if (!st.dungeon) return { ok: false, message: "Start the dungeon challenge first." };
        const monsterId = DUNGEON_STAGES[st.dungeon.stage];
        const m = MONSTERS.find((x) => x.id === monsterId);
        if (!m) { st.dungeon = null; await saveChar(db, char); return { ok: false, message: "Dungeon state reset." }; }
        if (st.hp <= 5) return { ok: false, message: "You are too hurt for the dungeon. Eat food or rest at the village inn." };
        st.battle = { monsterId: m.id, hp: m.hp, turn: 0, combo: 0, shield: 0, cooldowns: {} };
        st.x = m.x; st.y = Math.min(13, m.y + 1); st.lastMoveAt = Date.now(); st.moveBudget = MOVE_BURST_TILES;
        const discovered = discoverZone(st);
        await saveChar(db, char);
        await audit(db, account.id, "dungeon_stage", `${st.name} stage ${st.dungeon.stage + 1}: ${m.name}`);
        return { ok: true, message: `🗝️ Dungeon stage ${st.dungeon.stage + 1}/${DUNGEON_STAGES.length}: ${m.icon} ${m.name} (HP ${m.hp}) blocks the way! Party members in the Ice Kingdom share the clear reward.${discovered}` };
      });
    },
  }),

  seasonAction: defineAction({
    description: "Phase 6 seasonal events: 12 Days missions, Santa's Gift Hunt, Winter Treasure Expedition, Dragon/Snowball/Guild tiers, and Tree Festival / Gift Factory community contributions. Every reward is server-verified and claimable once.",
    request: z.object({
      ...auth,
      action: z.enum(["claim_twelve", "claim_gift", "claim_expedition", "claim_tier", "contribute_tree", "contribute_factory", "claim_custom_event"]),
      eventId: z.string().max(40).optional(),
      targetId: z.string().max(40).optional(),
      tier: z.number().int().min(1).max(4).optional(),
      item: z.string().max(40).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "seasonAction", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const cfg = await economyConfig(db);
        const eventFor: Record<string, string> = {
          claim_twelve: "twelve_days_missions", claim_gift: "gift_hunt",
          claim_expedition: "treasure_expedition", contribute_tree: "tree_festival_community",
          contribute_factory: "gift_factory",
        };
        if (args.action === "claim_custom_event") {
          const rows = await db.select().from(schema.customEvents)
            .where(eq(schema.customEvents.id, args.targetId ?? "")).limit(1);
          const ev = rows[0];
          if (!ev || ev.active !== 1) return { ok: false, message: "That event is not available." };
          const now = Date.now();
          if (now < ev.startsAt.getTime()) return { ok: false, message: `${ev.name} starts ${ev.startsAt.toISOString().slice(0, 10)}.` };
          if (now > ev.endsAt.getTime()) return { ok: false, message: `${ev.name} has ended.` };
          // Live Ops event kinds: guild tournaments need a guild; daily /
          // weekly challenges repeat per period with progress measured from
          // the counter value at the last claim (stored in claim detail), so
          // a lifetime counter cannot be farmed for free daily gold.
          const meta = (await loadLiveOps(db)).eventMeta[ev.id];
          const kind = meta?.kind ?? "seasonal_campaign";
          if (kind === "guild_tournament" && !(await guildOf(db, account.id))) {
            return { ok: false, message: `${ev.name} is a guild tournament — join a guild to take part.` };
          }
          const recurring = kind === "daily_challenge" || kind === "weekly_challenge";
          const periodSuffix = kind === "daily_challenge"
            ? `:${new Date(now).toISOString().slice(0, 10)}`
            : kind === "weekly_challenge" ? `:${isoWeekKey(now)}` : "";
          const priorClaims = (await db.select().from(schema.rewardClaims)
            .where(eq(schema.rewardClaims.accountId, account.id)))
            .filter((c) => c.claimKey === `custom_event:${ev.id}`
              || c.claimKey.startsWith(`custom_event:${ev.id}:`))
            .sort((a, b) => b.id - a.id);
          let baseline = 0;
          if (recurring && priorClaims[0]) {
            const match = /@(\d+)$/.exec(priorClaims[0].detail);
            baseline = match ? Number(match[1]) : 0;
          }
          const progress = Math.max(0, (st.counters[ev.counter] ?? 0) - baseline);
          if (progress < ev.target) return { ok: false, message: `${ev.name}: ${progress}/${ev.target}. ${ev.rules || ev.description}` };
          const gold = scaledGold(ev.gold, cfg);
          if (!(await claimOnce(db, account.id, `custom_event:${ev.id}${periodSuffix}`,
            "custom_event", recurring ? `${ev.name} @${st.counters[ev.counter] ?? 0}` : ev.name, gold))) {
            return { ok: false, message: recurring
              ? `That ${kind === "daily_challenge" ? "daily" : "weekly"} challenge reward was already claimed this ${kind === "daily_challenge" ? "day" : "week"}.`
              : "That event reward was already claimed." };
          }
          let msg = `${ev.icon} ${ev.name} complete! +${gold} SNOW GOLD.`;
          if (ev.itemId && ITEMS[ev.itemId]) { give(st, ev.itemId); msg += ` Bonus: ${ITEMS[ev.itemId]?.icon} ${ITEMS[ev.itemId]?.name}!`; }
          if (meta?.rewardBadge) msg += awardBadge(st, meta.rewardBadge);
          if (meta?.rewardCosmetic) msg += grantCosmetic(st, meta.rewardCosmetic);
          await gainGold(db, account.id, char.id, st, gold, `Event: ${ev.name}`);
          await audit(db, account.id, "custom_event_claim", ev.name);
          await saveChar(db, char);
          return { ok: true, message: msg };
        }
        const gateId = args.action === "claim_tier"
          ? (args.eventId === "dragon" ? "dragon_festival" : args.eventId === "snowball" ? "snowball_championship" : null)
          : eventFor[args.action];
        if (gateId && !(await seasonEventOn(db, gateId))) {
          return { ok: false, message: "This seasonal event is currently switched off by the admin." };
        }

        if (args.action === "claim_twelve") {
          const nextDay = TWELVE_DAYS.find((m) => !st.twelveDaysDone.includes(m.day));
          if (!nextDay) return { ok: false, message: "All 12 Days missions are complete. ⭐" };
          const today = new Date().toISOString().slice(0, 10);
          const progress = st.counters[nextDay.counter] ?? 0;
          if (progress < nextDay.target) {
            return { ok: false, message: `Day ${nextDay.day} · ${nextDay.name}: ${progress}/${nextDay.target}. ${nextDay.desc}` };
          }
          if (!(await claimOnce(db, account.id, `twelve_day_date:${today}`, "twelve_days", `Day ${nextDay.day}`, 0))) {
            return { ok: false, message: "You already claimed a 12 Days mission today. The next one unlocks tomorrow (UTC)." };
          }
          const gold = scaledGold(nextDay.gold, cfg);
          if (!(await claimOnce(db, account.id, `twelve_day:${nextDay.day}`, "twelve_days", nextDay.name, gold))) {
            return { ok: false, message: "That mission reward was already claimed." };
          }
          st.twelveDaysDone.push(nextDay.day);
          bump(st, "twelve_days_done");
          let msg = `📅 Day ${nextDay.day} complete: ${nextDay.icon} ${nextDay.name}! +${gold} SNOW GOLD.`;
          if (nextDay.item) { give(st, nextDay.item); msg += ` Bonus: ${ITEMS[nextDay.item]?.icon} ${ITEMS[nextDay.item]?.name}!`; }
          if (nextDay.day === 12) {
            msg += awardBadge(st, "badge_twelve_days");
            msg += grantCosmetic(st, "cos_outfit_starlight");
          }
          await gainGold(db, account.id, char.id, st, gold, `12 Days of Christmas: day ${nextDay.day}`);
          await audit(db, account.id, "season_twelve_claim", `Day ${nextDay.day}`);
          await saveChar(db, char);
          return { ok: true, message: msg };
        }

        if (args.action === "claim_gift") {
          const spot = GIFT_SPOTS.find((g) => g.id === args.targetId);
          if (!spot) return { ok: false, message: "Pick a hidden gift from the Gift Hunt list." };
          if (st.giftsFound.includes(spot.id)) return { ok: false, message: "You already found that gift." };
          const worldName = WORLDS.find((w) => w.id === spot.world)?.name ?? spot.world;
          if (st.world !== spot.world) {
            return { ok: false, message: `That gift is hidden in ${worldName} — ${spot.zone}. Hint: ${spot.hint}` };
          }
          if (Math.hypot(st.x - spot.x, st.y - spot.y) > 2) {
            return { ok: false, message: `Not here… ${spot.hint} Search ${spot.zone} and claim when you are close.` };
          }
          const gold = scaledGold(spot.gold, cfg);
          if (!(await claimOnce(db, account.id, `gift:${spot.id}`, "gift_hunt", spot.zone, gold))) {
            return { ok: false, message: "That gift reward was already claimed." };
          }
          st.giftsFound.push(spot.id);
          bump(st, "gift_found");
          let msg = `🎁 Hidden gift found in ${spot.zone}! +${gold} SNOW GOLD (${st.giftsFound.length}/12).`;
          msg += gainXp(st, "exploration", 40);
          if (spot.item) { give(st, spot.item); msg += ` Inside: ${ITEMS[spot.item]?.icon} ${ITEMS[spot.item]?.name}!`; }
          if (st.giftsFound.length >= GIFT_SPOTS.length) {
            msg += awardBadge(st, "badge_gift_hunt");
            msg += grantCosmetic(st, "cos_pet_reindeer");
          }
          await gainGold(db, account.id, char.id, st, gold, `Santa's Gift Hunt: ${spot.zone}`);
          await audit(db, account.id, "season_gift_claim", spot.id);
          await saveChar(db, char);
          return { ok: true, message: msg };
        }

        if (args.action === "claim_expedition") {
          const cp = EXPEDITION.find((e) => e.id === args.targetId);
          if (!cp) return { ok: false, message: "Pick an expedition checkpoint." };
          if (st.expeditionDone.includes(cp.id)) return { ok: false, message: "Checkpoint reward already claimed." };
          if (!st.discoveredZones.includes(cp.zoneId)) {
            return { ok: false, message: `${cp.icon} ${cp.name}: ${cp.desc} (not discovered yet)` };
          }
          const gold = scaledGold(cp.gold, cfg);
          if (!(await claimOnce(db, account.id, `expedition:${cp.id}`, "expedition", cp.name, gold))) {
            return { ok: false, message: "Checkpoint reward already claimed." };
          }
          st.expeditionDone.push(cp.id);
          bump(st, "expedition_done");
          let msg = `🧭 Expedition checkpoint reached: ${cp.icon} ${cp.name}! +${gold} SNOW GOLD (${st.expeditionDone.length}/6).`;
          msg += gainXp(st, "exploration", 60);
          if (st.expeditionDone.length >= EXPEDITION.length) msg += awardBadge(st, "badge_expedition");
          await gainGold(db, account.id, char.id, st, gold, `Winter Treasure Expedition: ${cp.name}`);
          await audit(db, account.id, "season_expedition_claim", cp.id);
          await saveChar(db, char);
          return { ok: true, message: msg };
        }

        if (args.action === "claim_tier") {
          const tiers = args.eventId === "dragon" ? DRAGON_TIERS
            : args.eventId === "snowball" ? SNOWBALL_TIERS
            : args.eventId === "guild" ? GUILD_TIERS : null;
          if (!tiers) return { ok: false, message: "Unknown tier track." };
          const def = tiers.find((t) => t.tier === args.tier);
          if (!def) return { ok: false, message: "Unknown tier." };
          if (args.eventId === "guild" && !(await guildOf(db, account.id))) {
            return { ok: false, message: "Guild contribution rewards need guild membership. Join or found a guild in People." };
          }
          const progress = st.counters[def.counter] ?? 0;
          if (progress < def.target) {
            return { ok: false, message: `Tier ${def.tier}: ${def.label} — ${progress}/${def.target} so far.` };
          }
          const gold = scaledGold(def.gold, cfg);
          if (!(await claimOnce(db, account.id, `tier:${args.eventId}:${def.tier}`, `${args.eventId}_tier`, def.label, gold))) {
            return { ok: false, message: "That tier reward was already claimed." };
          }
          let msg = `🏆 ${args.eventId === "dragon" ? "🐉 Ice Dragon Festival" : args.eventId === "snowball" ? "☃️ Snowball Championship" : "🛡️ Guild Contribution"} tier ${def.tier} claimed! +${gold} SNOW GOLD.`;
          if (def.item) { give(st, def.item); msg += ` Bonus: ${ITEMS[def.item]?.icon} ${ITEMS[def.item]?.name}!`; }
          if (def.tier === tiers.length) {
            msg += awardBadge(st, args.eventId === "dragon" ? "badge_dragon"
              : args.eventId === "snowball" ? "badge_snowball" : "badge_guild");
          }
          await gainGold(db, account.id, char.id, st, gold, `Season tier: ${args.eventId} ${def.tier}`);
          await audit(db, account.id, "season_tier_claim", `${args.eventId}:${def.tier}`);
          await saveChar(db, char);
          return { ok: true, message: msg };
        }

        // Community contributions
        const kind = args.action === "contribute_tree" ? "tree" as const : "factory" as const;
        const def = COMMUNITY_GOALS[kind];
        const item = args.item ?? (kind === "tree" ? "decoration" : "");
        const points = def.items[item];
        if (!points) {
          return { ok: false, message: kind === "tree"
            ? "Contribute a tree decoration."
            : "Contribute a crafted toy or gift (toy train, plush reindeer, toy sleigh, nutcracker, wrapped gift, royal gift)." };
        }
        if (!take(st, item)) return { ok: false, message: `You have no ${ITEMS[item]?.name ?? item}. Craft or gather one first!` };
        if (kind === "tree") bump(st, "contribute_decoration");
        let msg = `${def.icon} Contributed ${ITEMS[item]?.icon} ${ITEMS[item]?.name} (+${points})!`;
        msg += gainXp(st, "crafting", 15);
        msg += await addCommunityProgress(db, account, char, kind, points);
        await audit(db, account.id, `community_${kind}_contribute`, item);
        await saveChar(db, char);
        return { ok: true, message: msg };
      });
    },
  }),

  cosmeticAction: defineAction({
    description: "Cosmetic store: buy outfits, pets, mount appearances, housing decorations, character cosmetics and bundles with SNOW GOLD earned in-game (no real money, no stats, no pay-to-win), or equip/unequip owned cosmetics.",
    request: z.object({
      ...auth,
      action: z.enum(["buy", "equip", "unequip"]),
      cosmeticId: z.string().max(60),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "cosmeticAction", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const def = (await mergedCosmetics(db)).find((c) => c.id === args.cosmeticId);
        if (!def) return { ok: false, message: "That cosmetic does not exist." };
        if (args.action === "buy") {
          if (!def.available) return { ok: false, message: `${def.name} is not currently available in the store.` };
          if (def.price <= 0) return { ok: false, message: `${def.name} is a seasonal reward — ${def.earnable ?? "earned in events"}, never sold.` };
          const grants = def.contains ?? [def.id];
          if (grants.every((g) => st.cosmetics.includes(g))) {
            return { ok: false, message: "You already own everything in that item." };
          }
          if (!(await gainGold(db, account.id, char.id, st, -def.price, `Cosmetic: ${def.name}`))) {
            return { ok: false, message: `You need ${def.price} SNOW GOLD (have ${st.gold}). Earn it by playing — cosmetics are never sold for real money here.` };
          }
          for (const g of grants) if (!st.cosmetics.includes(g)) st.cosmetics.push(g);
          await db.insert(schema.purchases).values({
            accountId: account.id, cosmeticId: def.id, priceGold: def.price,
            currency: "SNOW_GOLD", status: "completed",
          });
          bump(st, "cosmetic_buy");
          await audit(db, account.id, "cosmetic_buy", `${def.name} @ ${def.price}`);
          await saveChar(db, char);
          return { ok: true, message: `🎀 Bought ${def.icon} ${def.name} for ${def.price} SNOW GOLD. Equip it below — purely cosmetic, no stats.` };
        }
        if (!st.cosmetics.includes(def.id)) return { ok: false, message: "You do not own that cosmetic yet." };
        if (def.category === "bundle") return { ok: false, message: "Bundles unlock their parts — equip each part instead." };
        if (args.action === "equip") {
          st.equippedCosmetics[def.category] = def.id;
          if (def.outfitColor) st.outfit = def.outfitColor;
          if (def.petKind) st.pet = def.petKind;
          await saveChar(db, char);
          return { ok: true, message: `Equipped ${def.icon} ${def.name} (${def.category}).` };
        }
        if (st.equippedCosmetics[def.category] === def.id) delete st.equippedCosmetics[def.category];
        await saveChar(db, char);
        return { ok: true, message: `Unequipped ${def.icon} ${def.name}.` };
      });
    },
  }),


  commercialAction: defineAction({
    description: "Commercial launch player actions: premium onboarding/tutorial step claims, Eternal Winter season pass free/premium track claims, membership cancellation (access continues to expiry), character appearance slots, equipped emotes, and real-money purchase attempts — which are honestly rejected because payments are not enabled and nothing is on sale. SNOW GOLD stays internal currency only.",
    request: z.object({
      ...auth,
      action: z.enum(["welcome_dismiss", "tutorial_claim", "restart_onboarding",
        "season_claim", "purchase", "cancel_membership",
        "save_slot", "load_slot", "delete_slot", "use_emote"]),
      stepId: z.string().max(60).optional(),
      track: z.enum(["free", "premium"]).optional(),
      tier: z.number().int().min(1).max(20).optional(),
      productId: z.string().max(80).optional(),
      slotIndex: z.number().int().min(0).max(4).optional(),
      slotName: z.string().trim().max(24).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "commercialAction", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const now = Date.now();
        if (args.action === "purchase") {
          // Architecture only: order creation is validated server-side and
          // then rejected while payments are disabled. No charge, no
          // entitlement, no simulated success — ever.
          const draft = createOrderDraft(args.productId ?? "", account.id,
            args.requestId ?? `purchase-${account.id}-${now}`, now);
          await audit(db, account.id, "purchase_attempt_disabled",
            `${args.productId ?? "unknown"} rejected: payments not enabled`);
          return { ok: false, message: draft.error ?? PAYMENTS_DISABLED_MESSAGE };
        }
        if (args.action === "welcome_dismiss") {
          if (st.commercial.onboarding.welcomedAt === null) {
            st.commercial.onboarding.welcomedAt = now;
          }
          st.commercial.onboarding.dismissedAt = now;
          await saveChar(db, char);
          return { ok: true, message: "Welcome to Christmas Kingdom! Your guided tutorial is in Kingdom Plus whenever you want it." };
        }
        if (args.action === "restart_onboarding") {
          st.commercial.onboarding.welcomedAt = null;
          st.commercial.onboarding.dismissedAt = null;
          await saveChar(db, char);
          return { ok: true, message: "Tutorial restarted — the welcome guide will show again. Claimed step rewards stay claimed." };
        }
        if (args.action === "tutorial_claim") {
          const step = ONBOARDING_STEPS.find((x) => x.id === args.stepId);
          if (!step) return { ok: false, message: "That tutorial step does not exist." };
          const progress = st.counters[step.counter] ?? 0;
          if (progress < step.target) {
            return { ok: false, message: `${step.title}: ${progress}/${step.target}. ${step.desc}` };
          }
          if (st.commercial.onboarding.claimedSteps.includes(step.id)) {
            return { ok: false, message: "That tutorial reward is already claimed." };
          }
          if (!(await claimOnce(db, account.id, `onboarding:${step.id}`, "onboarding", step.title, step.rewardGold))) {
            return { ok: false, message: "That tutorial reward is already claimed." };
          }
          st.commercial.onboarding.claimedSteps.push(step.id);
          if (st.commercial.onboarding.welcomedAt === null) st.commercial.onboarding.welcomedAt = now;
          const prog = onboardingProgress(st.counters, st.commercial.onboarding);
          let msg = `Tutorial step complete: ${step.title}! +${step.rewardGold} SNOW GOLD. (${prog.doneCount}/${prog.total} steps)`;
          if (prog.complete && st.commercial.onboarding.completedAt === null) {
            st.commercial.onboarding.completedAt = now;
            msg += " 🎓 Tutorial complete — the kingdom is yours. Next goals: Frozen Mines at total Lv 12, Ice Kingdom at total Lv 20.";
          }
          await gainGold(db, account.id, char.id, st, step.rewardGold, `Tutorial: ${step.title}`);
          await audit(db, account.id, "onboarding_claim", step.id);
          await saveChar(db, char);
          return { ok: true, message: msg };
        }
        if (args.action === "season_claim") {
          const track = args.track ?? "free";
          const tier = args.tier ?? 0;
          const points = seasonPoints(st.counters);
          const error = seasonClaimError(st.commercial.seasonPass, track, tier, points);
          if (error) return { ok: false, message: error };
          const def = SEASON.tiers.find((t) => t.tier === tier);
          if (!def) return { ok: false, message: "That season tier does not exist." };
          const reward = track === "free" ? def.free : def.premium;
          if (!(await claimOnce(db, account.id,
            `season:${SEASON.id}:${track}:${tier}`, "season_pass",
            `${SEASON.name} tier ${tier} ${track}`, reward.gold))) {
            return { ok: false, message: "That season reward is already claimed." };
          }
          if (track === "free") st.commercial.seasonPass.claimedFree.push(tier);
          else st.commercial.seasonPass.claimedPremium.push(tier);
          let msg = `❄️ ${SEASON.name} tier ${tier} (${track}) claimed: ${reward.label}.`;
          if (reward.gold > 0) {
            await gainGold(db, account.id, char.id, st, reward.gold, `Season pass tier ${tier} ${track}`);
          }
          if (reward.item && ITEMS[reward.item]) give(st, reward.item);
          if (reward.cosmeticId) msg += grantCosmetic(st, reward.cosmeticId);
          await audit(db, account.id, "season_claim", `${track}:${tier}`);
          await saveChar(db, char);
          return { ok: true, message: msg };
        }
        if (args.action === "cancel_membership") {
          const { ent, error } = cancelMembership(st.commercial.membership, now);
          if (error) return { ok: false, message: error };
          st.commercial.membership = ent;
          await audit(db, account.id, "membership_cancel", ent?.planId ?? "");
          await saveChar(db, char);
          return { ok: true, message: `Membership cancelled. Cosmetic/social benefits continue until ${ent ? new Date(ent.expiresAt).toLocaleDateString() : "expiry"}; nothing renews and nothing was charged.` };
        }
        if (args.action === "save_slot") {
          const limit = appearanceSlotLimit(st.commercial.membership, now);
          const index = args.slotIndex ?? st.commercial.appearanceSlots.length;
          if (index >= limit) {
            return { ok: false, message: `You have ${limit} appearance slot${limit === 1 ? "" : "s"}${limit === 1 ? " — Kingdom Membership (not yet on sale) raises this to 5" : ""}.` };
          }
          const slot = {
            name: (args.slotName || `Look ${index + 1}`).slice(0, 24),
            outfit: st.outfit, hair: st.hair, pet: st.pet,
          };
          st.commercial.appearanceSlots[index] = slot;
          await saveChar(db, char);
          return { ok: true, message: `Appearance slot saved: ${slot.name}.` };
        }
        if (args.action === "load_slot") {
          const slot = st.commercial.appearanceSlots[args.slotIndex ?? -1];
          if (!slot) return { ok: false, message: "That appearance slot is empty." };
          st.outfit = slot.outfit; st.hair = slot.hair; st.pet = slot.pet;
          await saveChar(db, char);
          return { ok: true, message: `Look loaded: ${slot.name}.` };
        }
        if (args.action === "delete_slot") {
          const index = args.slotIndex ?? -1;
          if (!st.commercial.appearanceSlots[index]) return { ok: false, message: "That appearance slot is empty." };
          st.commercial.appearanceSlots.splice(index, 1);
          await saveChar(db, char);
          return { ok: true, message: "Appearance slot deleted." };
        }
        if (args.action === "use_emote") {
          const emoteId = st.equippedCosmetics.emote;
          if (!emoteId) {
            return { ok: false, message: "Equip an emote first in Shop → Cosmetics → Emotes." };
          }
          const def = COSMETICS.find((c) => c.id === emoteId);
          if (!def || !st.cosmetics.includes(emoteId)) {
            return { ok: false, message: "That emote is not in your collection." };
          }
          await db.insert(schema.chatLog).values({
            accountId: account.id, sender: st.name, channel: "local", world: st.world,
            text: `${def.icon} ${st.name} uses ${def.name}.`,
          });
          bump(st, "emote_used");
          await saveChar(db, char);
          return { ok: true, message: `${def.icon} ${def.name} shown to heroes in ${st.world}.` };
        }
        return { ok: false, message: "Unknown commercial action." };
      });
    },
  }),

  paymentWebhook: defineAction({
    description: "Payment provider webhook endpoint (architecture only). While payments are disabled it always rejects and grants nothing; signed-webhook validation activates only with an owner-approved provider.",
    request: z.object({
      payload: z.string().max(20000).optional(),
      signature: z.string().max(200).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (rateLimited("paymentWebhook", 30, 60_000)) {
        return { ok: false, message: "Too many webhook attempts.", state: null, sessionToken: null, recoveryCode: null };
      }
      const out = await handlePaymentWebhook(args.payload ?? "", args.signature ?? "");
      await securityEvent(db, null, "payment_webhook_rejected",
        "Webhook received while payments are disabled; rejected, nothing granted.");
      return { ok: out.ok, message: out.error, state: null, sessionToken: null, recoveryCode: null };
    },
  }),

  reportPlayer: defineAction({
    description: "Reports another player to the moderation team with a reason; staff review it in the command center.",
    request: z.object({
      ...auth, targetAccountId: z.number().int(),
      reason: z.enum(["harassment", "spam", "cheating", "scam", "inappropriate_name", "other"]),
      detail: z.string().trim().max(500).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "reportPlayer", async (db, account) => {
        if (args.targetAccountId === account.id) return { ok: false, message: "You cannot report yourself." };
        const targets = await db.select().from(schema.accounts)
          .where(eq(schema.accounts.id, args.targetAccountId)).limit(1);
        if (!targets[0]) return { ok: false, message: "Player not found." };
        const open = await db.select().from(schema.playerReports).where(and(
          eq(schema.playerReports.reporterId, account.id),
          eq(schema.playerReports.reportedId, args.targetAccountId),
          eq(schema.playerReports.status, "open"))).limit(1);
        if (open[0]) return { ok: false, message: "You already have an open report for this player. Staff will review it." };
        await db.insert(schema.playerReports).values({
          reporterId: account.id, reportedId: args.targetAccountId,
          reason: args.reason, detail: args.detail ?? "",
        });
        await audit(db, account.id, "player_report", `${args.reason} -> ${targets[0].username}`, args.targetAccountId);
        return { ok: true, message: "Report sent to the moderation team. Thank you for keeping the kingdom kind." };
      });
    },
  }),

  sponsorImpression: defineAction({
    description: "Records that an approved-agreement sponsor credit was shown to this player today (once per sponsor per day). Sponsors without an approved agreement are never shown or counted.",
    request: z.object({ ...auth }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "sponsorImpression", async (db, account) => {
        const active = (await db.select().from(schema.sponsorships))
          .filter((sp) => sponsorDisplayable(sp, Date.now()));
        const day = new Date().toISOString().slice(0, 10);
        for (const sp of active) {
          await db.insert(schema.sponsorImpressions)
            .values({ sponsorId: sp.id, accountId: account.id, day }).catch(() => undefined);
        }
        return { ok: true, message: "", noState: true };
      });
    },
  }),

  supportTicket: defineAction({
    description: "Player support: file a bug report or support request (gameplay, account recovery, SNOW GOLD/marketplace, purchase dispute, refund request, moderation appeal, multiplayer, technical), or close your own ticket. Staff triage by priority and reply in the command center; replies appear in your ticket list. Never share your password or recovery code in a ticket.",
    request: z.object({
      ...auth,
      action: z.enum(["create", "close"]),
      kind: z.enum(["bug", "support"]).optional(),
      category: z.enum(SUPPORT_CATEGORIES).optional(),
      title: z.string().trim().min(3).max(120).optional(),
      detail: z.string().trim().max(2000).optional(),
      ticketId: z.number().int().optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "supportTicket", async (db, account) => {
        if (args.action === "close") {
          const rows = await db.select().from(schema.supportTickets)
            .where(eq(schema.supportTickets.id, args.ticketId ?? -1)).limit(1);
          const ticket = rows[0];
          if (!ticket || ticket.accountId !== account.id) return { ok: false, message: "Ticket not found." };
          await db.update(schema.supportTickets)
            .set({ status: "closed", updatedAt: new Date() })
            .where(eq(schema.supportTickets.id, ticket.id));
          return { ok: true, message: `Ticket #${ticket.id} closed. Thank you!` };
        }
        if (!args.title) return { ok: false, message: "Give your report a short title." };
        const open = await db.select().from(schema.supportTickets).where(and(
          eq(schema.supportTickets.accountId, account.id),
          or(eq(schema.supportTickets.status, "open"),
            eq(schema.supportTickets.status, "in_progress"))));
        if (open.length >= 5) {
          return { ok: false, message: "You already have 5 open tickets. Staff will reply to those first — close any you no longer need." };
        }
        const inserted = await db.insert(schema.supportTickets).values({
          accountId: account.id, kind: args.kind ?? "support",
          category: args.category ?? "other", title: args.title, detail: args.detail ?? "",
        }).returning();
        await audit(db, account.id, "support_ticket_create", `#${inserted[0]?.id} ${args.kind ?? "support"}: ${args.title}`);
        return { ok: true, message: `🎫 ${args.kind === "bug" ? "Bug report" : "Support request"} #${inserted[0]?.id} received. Staff replies appear here in the Kingdom Menu.` };
      });
    },
  }),

  playerFeedback: defineAction({
    description: "Player feedback for the Global Beta: rate gameplay satisfaction, visual quality and performance (1-5), and send a bug report, feature request or purchase-experience note. Feedback is private to staff triage (aggregates plus your hero name for follow-up), credentials are redacted before storage, you can delete your own entries, and deleting your account removes them. Never include your password or recovery code.",
    request: z.object({
      ...auth,
      action: z.enum(["submit", "delete"]),
      category: z.enum(FEEDBACK_CATEGORIES).optional(),
      satisfaction: z.number().int().min(1).max(5).optional(),
      visualRating: z.number().int().min(1).max(5).optional(),
      performanceRating: z.number().int().min(1).max(5).optional(),
      message: z.string().trim().max(1000).optional(),
      device: z.enum(FEEDBACK_DEVICES).optional(),
      feedbackId: z.string().max(60).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "playerFeedback", async (db, account) => {
        const state = await loadReleaseGate(db);
        if (args.action === "delete") {
          const before = state.feedback.length;
          state.feedback = state.feedback.filter(
            (e) => !(e.id === args.feedbackId && e.accountId === account.id));
          if (state.feedback.length === before) {
            return { ok: false, message: "Feedback entry not found." };
          }
          await saveReleaseGate(db, state);
          return { ok: true, message: "Your feedback entry was deleted." };
        }
        if (!args.category || !args.satisfaction) {
          return { ok: false, message: "Pick a feedback type and a satisfaction rating (1-5)." };
        }
        const dayAgo = Date.now() - 24 * 3600_000;
        const mineToday = state.feedback.filter(
          (e) => e.accountId === account.id && e.at >= dayAgo).length;
        if (mineToday >= 3) {
          return { ok: false, message: "You have sent 3 feedback entries in the last day — thank you! Staff read every one; please add more tomorrow." };
        }
        const hero = await loadChar(db, account.id);
        const now = Date.now();
        state.feedback.push({
          id: `fb_${randomHex(8)}`,
          accountId: account.id,
          heroName: hero?.st.name ?? account.username,
          category: args.category,
          satisfaction: args.satisfaction,
          visualRating: args.visualRating ?? null,
          performanceRating: args.performanceRating ?? null,
          message: redactSecrets(args.message ?? "").slice(0, 1000),
          device: args.device ?? "unknown",
          status: "new",
          staffNote: "",
          at: now,
          updatedAt: now,
        });
        await saveReleaseGate(db, state);
        await audit(db, account.id, "player_feedback",
          `${args.category} satisfaction ${args.satisfaction}/5`);
        return { ok: true, message: "Thank you! Your feedback was recorded for the beta team. It directly shapes the Global Beta release decision." };
      });
    },
  }),

  growthPublic: defineAction({
    description: "Public growth endpoints for logged-out visitors: check a referral code (shows the inviting hero's public name), request a beta invite, or record one anonymous landing visit for launch analytics (hashed session key, no trackers). Registration itself stays invite-only — requesting an invite never grants instant access.",
    request: z.object({
      action: z.enum(["validate_referral", "request_invite", "landing_visit"]),
      referralCode: z.string().trim().max(24).optional(),
      contact: z.string().trim().max(120).optional(),
      desiredUsername: z.string().trim().max(20).optional(),
      message: z.string().trim().max(300).optional(),
      source: z.string().trim().max(30).optional(),
      visitSession: z.string().trim().max(80).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.action === "landing_visit") {
        // Anonymous launch analytics: one count per browser session per day.
        // Only a SHA-256 hash of the client session id is stored (pruned
        // after 14 days); no IP, user agent, or third-party tracker.
        if (rateLimited("landingVisit:global", 300, 60_000)) {
          return respond(ctx, null, { ok: true, message: "", noState: true });
        }
        const session = (args.visitSession ?? "").trim();
        if (session.length < 8) {
          return respond(ctx, null, { ok: true, message: "", noState: true });
        }
        const sessionKey = (await sha256Hex(session)).slice(0, 24);
        return exclusive(async () => {
          const launch = await loadLaunch(db);
          if (recordVisit(launch, sessionKey, sanitizeSource(args.source, false), Date.now())) {
            await saveLaunch(db, launch);
          }
          return respond(ctx, null, { ok: true, message: "", noState: true });
        });
      }
      if (rateLimited("growthPublic:global", 60, 60_000)) {
        return respond(ctx, null, { ok: false, message: "Too many requests. Try again in a minute.", noState: true });
      }
      if (args.action === "validate_referral") {
        const code = normalizeReferralCode(args.referralCode ?? "");
        if (!isPlausibleReferralCode(code)) {
          return respond(ctx, null, { ok: false, message: "That referral code does not look right — codes look like CK-XXXX-XXXX.", noState: true });
        }
        const growth = await loadGrowth(db);
        const referrerId = referrerIdForCode(growth, code);
        if (referrerId === null) {
          return respond(ctx, null, { ok: false, message: "That referral code was not recognized. You can still register with a beta invite code.", noState: true });
        }
        const hero = await heroByAccount(db, referrerId);
        const isCreator = growth.creators[String(referrerId)]?.status === "approved";
        return respond(ctx, null, {
          ok: true, noState: true,
          message: hero
            ? `Invited by ${hero.st.name}${isCreator ? " (approved creator)" : ""}. Register with your beta invite code and this referral code to credit them.`
            : "Referral code recognized. Register with your beta invite code and this referral code to credit your friend.",
        });
      }
      // request_invite
      const contact = (args.contact ?? "").trim();
      if (contact.length < 3) {
        return respond(ctx, null, { ok: false, message: "Tell us how to reach you (email or handle) so we can send an invite if a spot opens.", noState: true });
      }
      if (rateLimited(`inviteRequest:${contact.toLowerCase()}`, 3, 24 * 3600_000)) {
        return respond(ctx, null, { ok: false, message: "You have already requested an invite recently — one request is enough, we keep them in order.", noState: true });
      }
      const mode = await betaMode(db);
      if (mode === "open") {
        return respond(ctx, null, { ok: false, message: "Public beta registration is open — you can register right away, no invite needed.", noState: true });
      }
      if (mode === "setup") {
        return respond(ctx, null, { ok: false, message: "The kingdom is in first-run setup. Registration opens once the Super Admin account exists.", noState: true });
      }
      return exclusive(async () => {
        const growth = await loadGrowth(db);
        const refCode = normalizeReferralCode(args.referralCode ?? "");
        const validRef = isPlausibleReferralCode(refCode)
          && referrerIdForCode(growth, refCode) !== null ? refCode : "";
        const duplicate = growth.inviteRequests.some((r) =>
          r.status === "pending" && r.contact.toLowerCase() === contact.toLowerCase());
        if (duplicate) {
          return respond(ctx, null, { ok: false, message: "An invite request for that contact is already in the queue.", noState: true });
        }
        growth.inviteRequests.push({
          id: newGrowthId("inv"), contact,
          desiredUsername: (args.desiredUsername ?? "").slice(0, 20),
          message: (args.message ?? "").slice(0, 300),
          referralCode: validRef,
          source: sanitizeSource(args.source, validRef !== ""),
          at: Date.now(), status: "pending", handledBy: null, handledAt: null,
        });
        await saveGrowth(db, growth);
        await audit(db, null, "invite_request", `source=${sanitizeSource(args.source, validRef !== "")}${validRef ? " with referral" : ""}`);
        return respond(ctx, null, {
          ok: true, noState: true,
          message: "Invite request received. Christmas Kingdom is in invite-only beta, so access is not instant — if a spot opens, we will contact you with an invite code. Your contact is stored only to send that invite.",
        });
      });
    },
  }),

  growthAction: defineAction({
    description: "Growth Engine player actions: get your referral code, claim verified referral milestone rewards (once each, monthly-capped, flagged referrals withheld), referred welcome gift, weekly challenges, guild mission, returning-player gift, launch-event gifts (once per account while staff keep the event live), creator application, public profile with validated social links, guild recruitment board and join requests.",
    request: z.object({
      ...auth,
      action: z.enum(["ensure_code", "claim_referral", "claim_welcome", "claim_weekly",
        "claim_guild_mission", "claim_returning", "claim_launch_event", "apply_creator", "update_profile",
        "guild_recruitment_set", "guild_join_request", "guild_join_review"]),
      launchEventId: z.string().max(60).optional(),
      referredAccountId: z.number().int().optional(),
      milestoneId: z.string().max(40).optional(),
      challengeId: z.string().max(40).optional(),
      platform: z.string().trim().max(30).optional(),
      channelUrl: z.string().trim().max(200).optional(),
      audienceNote: z.string().trim().max(300).optional(),
      disclosureAccepted: z.boolean().optional(),
      bio: z.string().trim().max(160).optional(),
      linkKind: z.string().trim().max(20).optional(),
      linkUrl: z.string().trim().max(200).optional(),
      recruiting: z.boolean().optional(),
      pitch: z.string().trim().max(200).optional(),
      guildId: z.number().int().optional(),
      requestId2: z.string().max(40).optional(),
      approve: z.boolean().optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "growthAction", async (db, account) => {
        const growth = await loadGrowth(db);
        if (args.action === "ensure_code") {
          const code = ensureReferralCode(growth, account.id);
          await saveGrowth(db, growth);
          return { ok: true, message: `Your referral code is ${formatReferralCode(code)}. Friends enter it with their beta invite code when registering.` };
        }
        if (args.action === "claim_referral") {
          const char = await loadChar(db, account.id);
          if (!char) return { ok: false, message: "Create a character first." };
          const milestone = milestoneById(args.milestoneId ?? "");
          if (!milestone) return { ok: false, message: "Unknown referral milestone." };
          const record = growth.referrals[String(args.referredAccountId ?? -1)];
          if (!record || record.referrerId !== account.id) {
            return { ok: false, message: "That referral does not belong to you." };
          }
          if (record.review === "flagged") {
            return { ok: false, message: "This referral is under staff review, so its rewards are withheld until the review finishes. Genuine referrals are cleared; duplicate accounts earn nothing." };
          }
          if (record.review === "confirmed") {
            return { ok: false, message: "This referral was reviewed and confirmed as a duplicate/self-referral, so it earns no rewards." };
          }
          const facts = await referredFacts(db, args.referredAccountId as number);
          if (!milestoneMet(milestone.id, facts)) {
            return { ok: false, message: `Milestone not reached yet: ${milestone.desc}` };
          }
          const monthClaims = (await db.select().from(schema.rewardClaims)
            .where(eq(schema.rewardClaims.accountId, account.id)))
            .filter((c) => c.kind === "referral" && monthKey(c.createdAt.getTime()) === monthKey(Date.now()));
          const earnedThisMonth = monthClaims.reduce((s, c) => s + c.gold, 0);
          if (earnedThisMonth + milestone.rewardGold > REFERRAL_MONTHLY_CAP_GOLD) {
            return { ok: false, message: `Monthly referral cap reached (${earnedThisMonth}/${REFERRAL_MONTHLY_CAP_GOLD} SNOW GOLD). This milestone stays claimable next month.` };
          }
          if (!(await claimOnce(db, account.id,
            `referral:${args.referredAccountId}:${milestone.id}`, "referral",
            `Referral milestone ${milestone.id} for account #${args.referredAccountId}`,
            milestone.rewardGold))) {
            return { ok: false, message: "That milestone reward was already claimed." };
          }
          await gainGold(db, account.id, char.id, char.st, milestone.rewardGold,
            `Referral reward: ${milestone.name}`);
          bump(char.st, "referral_reward", milestone.rewardGold);
          await saveChar(db, char);
          await audit(db, account.id, "referral_claim",
            `${milestone.id} for referred account #${args.referredAccountId}: +${milestone.rewardGold}`);
          return { ok: true, message: `🎁 Referral milestone claimed: ${milestone.name} — +${milestone.rewardGold} SNOW GOLD. Thank you for growing the kingdom!` };
        }
        if (args.action === "claim_welcome") {
          const char = await loadChar(db, account.id);
          if (!char) return { ok: false, message: "Create your hero first — the welcome gift is for your hero." };
          if (!growth.referrals[String(account.id)]) {
            return { ok: false, message: "No referral was recorded for your account." };
          }
          if (!(await claimOnce(db, account.id, "referral_welcome", "referral_welcome",
            "Referred player welcome gift", REFERRED_WELCOME_GOLD))) {
            return { ok: false, message: "Welcome gift already claimed." };
          }
          await gainGold(db, account.id, char.id, char.st, REFERRED_WELCOME_GOLD,
            "Welcome gift (referred player)");
          await saveChar(db, char);
          return { ok: true, message: `🎁 Welcome gift claimed: +${REFERRED_WELCOME_GOLD} SNOW GOLD. Enjoy the kingdom!` };
        }
        if (args.action === "claim_weekly") {
          const char = await loadChar(db, account.id);
          if (!char) return { ok: false, message: "Create a character first." };
          const started = ensureWeeklySnapshot(char.st, Date.now());
          const week = isoWeekKey(Date.now());
          const challenge = weeklyChallengesFor(week).find((c) => c.id === args.challengeId);
          if (!challenge) {
            if (started) await saveChar(db, char);
            return { ok: false, message: started
              ? "Your weekly challenges just started — progress counts from now until Monday (UTC)."
              : "That challenge is not part of this week's set." };
          }
          const progress = weeklyProgress(char.st, challenge.counter);
          if (progress < challenge.target) {
            if (started) await saveChar(db, char);
            return { ok: false, message: `${challenge.name}: ${progress}/${challenge.target}. ${challenge.desc}` };
          }
          if (!(await claimOnce(db, account.id, `weekly:${week}:${challenge.id}`,
            "weekly_challenge", challenge.name, challenge.rewardGold))) {
            return { ok: false, message: "Weekly challenge reward already claimed." };
          }
          if (!char.st.growth.weeklyClaimed.includes(challenge.id)) {
            char.st.growth.weeklyClaimed.push(challenge.id);
          }
          await gainGold(db, account.id, char.id, char.st, challenge.rewardGold,
            `Weekly challenge: ${challenge.name}`);
          await saveChar(db, char);
          return { ok: true, message: `🏆 Weekly challenge complete: ${challenge.name} — +${challenge.rewardGold} SNOW GOLD!` };
        }
        if (args.action === "claim_guild_mission") {
          const char = await loadChar(db, account.id);
          if (!char) return { ok: false, message: "Create a character first." };
          const myGuild = await guildOf(db, account.id);
          if (!myGuild) return { ok: false, message: "Join a guild first — guild missions are shared goals." };
          ensureWeeklySnapshot(char.st, Date.now());
          const week = isoWeekKey(Date.now());
          const mission = guildMissionFor(week);
          const members = await db.select().from(schema.guildMembers)
            .where(eq(schema.guildMembers.guildId, myGuild.guild.id));
          let progress = 0, mine = 0;
          for (const m of members) {
            const hero = m.accountId === account.id ? char : await loadChar(db, m.accountId);
            if (!hero || hero.st.growth.weeklyWeek !== week) continue;
            const delta = Math.max(0, (hero.st.counters[mission.counter] ?? 0)
              - (hero.st.growth.weeklyBaselines[mission.counter] ?? 0));
            progress += delta;
            if (m.accountId === account.id) mine = delta;
          }
          if (progress < mission.target) {
            await saveChar(db, char);
            return { ok: false, message: `${mission.name}: guild progress ${progress}/${mission.target} (you contributed ${mine}). ${mission.desc}` };
          }
          if (mine < mission.minContribution) {
            await saveChar(db, char);
            return { ok: false, message: `Your guild reached the goal, but claiming needs your own contribution of at least ${mission.minContribution} (yours: ${mine}).` };
          }
          if (!(await claimOnce(db, account.id, `guild_mission:${week}:${myGuild.guild.id}`,
            "guild_mission", mission.name, mission.rewardGold))) {
            return { ok: false, message: "Guild mission reward already claimed this week." };
          }
          await gainGold(db, account.id, char.id, char.st, mission.rewardGold,
            `Guild mission: ${mission.name}`);
          await saveChar(db, char);
          await audit(db, account.id, "guild_mission_claim",
            `${mission.id} guild #${myGuild.guild.id} progress ${progress}/${mission.target}`);
          return { ok: true, message: `🏰 Guild mission complete: ${mission.name} — +${mission.rewardGold} SNOW GOLD for every contributing member!` };
        }
        if (args.action === "claim_returning") {
          const char = await loadChar(db, account.id);
          if (!char) return { ok: false, message: "Create a character first." };
          const eligibleAt = char.st.growth.returningEligibleAt;
          if (eligibleAt <= 0) {
            return { ok: false, message: `The welcome-back gift is for heroes returning after ${RETURNING_ABSENCE_DAYS}+ days away. Nothing is pending right now.` };
          }
          if (!(await claimOnce(db, account.id, `returning:${eligibleAt}`,
            "returning", "Returning player welcome-back gift", RETURNING_REWARD_GOLD))) {
            char.st.growth.returningEligibleAt = 0;
            await saveChar(db, char);
            return { ok: false, message: "Welcome-back gift already claimed." };
          }
          char.st.growth.returningEligibleAt = 0;
          char.st.energy = char.st.maxEnergy;
          char.st.lastEnergyAt = Date.now();
          await gainGold(db, account.id, char.id, char.st, RETURNING_REWARD_GOLD,
            "Welcome-back gift (returning hero)");
          await saveChar(db, char);
          return { ok: true, message: `🎄 Welcome back! +${RETURNING_REWARD_GOLD} SNOW GOLD and full energy. Check Events and this week's challenges to catch up.` };
        }
        if (args.action === "claim_launch_event") {
          const char = await loadChar(db, account.id);
          if (!char) return { ok: false, message: "Create your hero first — launch gifts are for your hero." };
          const def = launchEventById(args.launchEventId ?? "");
          if (!def) return { ok: false, message: "Unknown launch event." };
          if (def.claimGold <= 0) {
            return { ok: false, message: `${def.name} pays through its own system (${def.where}). Reward: ${def.rewardLabel}.` };
          }
          const launch = await loadLaunch(db);
          if (!launchEventLive(launch, def.id, Date.now())) {
            return { ok: false, message: `${def.name} is not live right now. It opens when staff switch it on — watch announcements for the exact window.` };
          }
          if (!(await claimOnce(db, account.id, `launch:${def.id}`, "launch_event",
            def.name, def.claimGold))) {
            return { ok: false, message: `${def.name} gift already claimed — once per account.` };
          }
          await gainGold(db, account.id, char.id, char.st, def.claimGold,
            `Launch event: ${def.name}`);
          bump(char.st, "launch_event_claim");
          await saveChar(db, char);
          await audit(db, account.id, "launch_event_claim", `${def.id}: +${def.claimGold}`);
          return { ok: true, message: `🎄 ${def.name}: +${def.claimGold} SNOW GOLD claimed. Welcome to the celebration!` };
        }
        if (args.action === "apply_creator") {
          const existing = growth.creators[String(account.id)];
          if (existing?.status === "approved") return { ok: false, message: "You are already an approved creator." };
          if (existing?.status === "pending") return { ok: false, message: "Your creator application is already awaiting staff review." };
          if (args.disclosureAccepted !== true) {
            return { ok: false, message: "Please accept the sponsorship disclosure requirements to apply." };
          }
          const platform = (args.platform ?? "").trim().toLowerCase();
          if (!["youtube", "twitch", "x", "discord", "other"].includes(platform)) {
            return { ok: false, message: "Pick your main platform (YouTube, Twitch, X, Discord or other)." };
          }
          const channelUrl = (args.channelUrl ?? "").trim();
          if (platform !== "other") {
            if (!validateSocialLink(platform, channelUrl)) {
              return { ok: false, message: `Enter a valid https ${platform} channel/profile link.` };
            }
          } else if (channelUrl && !/^https:\/\/[^\s]+\.[^\s]+$/.test(channelUrl)) {
            return { ok: false, message: "Channel link must be a valid https URL." };
          }
          ensureReferralCode(growth, account.id);
          growth.creators[String(account.id)] = {
            status: "pending", platform,
            channelUrl: platform === "other" ? channelUrl.slice(0, 200)
              : validateSocialLink(platform, channelUrl) ?? "",
            audienceNote: (args.audienceNote ?? "").slice(0, 300),
            disclosureAccepted: true,
            appliedAt: Date.now(), reviewedBy: null, reviewedAt: null, reviewNote: "",
          };
          await saveGrowth(db, growth);
          await audit(db, account.id, "creator_apply", `${account.username} (${platform})`);
          return { ok: true, message: "Creator application submitted. Staff review it in the command center — approval is never automatic, and beta registration stays invite-only for your audience too." };
        }
        if (args.action === "update_profile") {
          const profile = growth.profiles[String(account.id)] ?? { bio: "", links: {}, updatedAt: 0 };
          if (args.bio !== undefined) profile.bio = cleanBio(args.bio);
          if (args.linkKind) {
            const kind = args.linkKind.trim().toLowerCase();
            if (!(kind in { youtube: 1, twitch: 1, x: 1, discord: 1 })) {
              return { ok: false, message: "Supported link types: YouTube, Twitch, X, Discord." };
            }
            const raw = (args.linkUrl ?? "").trim();
            if (!raw) delete profile.links[kind];
            else {
              const valid = validateSocialLink(kind, raw);
              if (!valid) return { ok: false, message: `That is not a valid https ${kind} link.` };
              profile.links[kind] = valid;
            }
          }
          profile.updatedAt = Date.now();
          growth.profiles[String(account.id)] = profile;
          await saveGrowth(db, growth);
          return { ok: true, message: "Public profile updated. Other heroes can see your bio and links in the Community hub." };
        }
        if (args.action === "guild_recruitment_set") {
          const myGuild = await guildOf(db, account.id);
          if (!myGuild) return { ok: false, message: "You are not in a guild." };
          if (myGuild.member.role !== "leader" && myGuild.member.role !== "officer") {
            return { ok: false, message: "Only the guild leader or officers can manage recruitment." };
          }
          growth.guildRecruitment[String(myGuild.guild.id)] = {
            recruiting: args.recruiting === true,
            pitch: (args.pitch ?? "").trim().slice(0, 200),
            updatedBy: account.id, updatedAt: Date.now(),
          };
          await saveGrowth(db, growth);
          await audit(db, account.id, "guild_recruitment",
            `${myGuild.guild.name} recruiting=${args.recruiting === true}`);
          return { ok: true, message: args.recruiting
            ? `🏰 ${myGuild.guild.name} is now listed on the recruitment board. Join requests appear in the Community hub.`
            : `${myGuild.guild.name} is no longer listed as recruiting.` };
        }
        if (args.action === "guild_join_request") {
          const char = await loadChar(db, account.id);
          if (!char) return { ok: false, message: "Create a character first." };
          if (await guildOf(db, account.id)) return { ok: false, message: "Leave your current guild first." };
          const guildId = args.guildId ?? -1;
          const guildRows = await db.select().from(schema.guilds)
            .where(eq(schema.guilds.id, guildId)).limit(1);
          if (!guildRows[0]) return { ok: false, message: "That guild no longer exists." };
          if (!growth.guildRecruitment[String(guildId)]?.recruiting) {
            return { ok: false, message: "That guild is not currently recruiting." };
          }
          if (growth.guildJoinRequests.some((r) => r.guildId === guildId
            && r.accountId === account.id && r.status === "pending")) {
            return { ok: false, message: "Your join request is already pending with that guild." };
          }
          if (growth.guildJoinRequests.filter((r) =>
            r.accountId === account.id && r.status === "pending").length >= 3) {
            return { ok: false, message: "You already have 3 pending join requests. Wait for a reply first." };
          }
          growth.guildJoinRequests.push({
            id: newGrowthId("gjr"), guildId, accountId: account.id,
            at: Date.now(), status: "pending",
          });
          await saveGrowth(db, growth);
          return { ok: true, message: `Join request sent to ${guildRows[0].name}. A leader or officer will review it.` };
        }
        // guild_join_review
        const myGuild = await guildOf(db, account.id);
        if (!myGuild) return { ok: false, message: "You are not in a guild." };
        if (myGuild.member.role !== "leader" && myGuild.member.role !== "officer") {
          return { ok: false, message: "Only the guild leader or officers can review join requests." };
        }
        const request = growth.guildJoinRequests.find((r) => r.id === args.requestId2);
        if (!request || request.guildId !== myGuild.guild.id || request.status !== "pending") {
          return { ok: false, message: "That join request is no longer pending." };
        }
        if (!args.approve) {
          request.status = "declined";
          await saveGrowth(db, growth);
          return { ok: true, message: "Join request declined." };
        }
        if (await guildOf(db, request.accountId)) {
          request.status = "declined";
          await saveGrowth(db, growth);
          return { ok: false, message: "That hero already joined another guild." };
        }
        await db.insert(schema.guildMembers)
          .values({ guildId: myGuild.guild.id, accountId: request.accountId, role: "member" });
        request.status = "accepted";
        await saveGrowth(db, growth);
        const joiner = await loadChar(db, request.accountId);
        if (joiner) {
          bump(joiner.st, "guild_joined");
          await saveChar(db, joiner).catch(() => undefined);
          await db.insert(schema.chatLog).values({
            accountId: request.accountId, sender: joiner.st.name, channel: "guild",
            guildId: myGuild.guild.id, world: joiner.st.world,
            text: `👋 ${joiner.st.name} joined the guild!`,
          });
        }
        await audit(db, account.id, "guild_join_approve",
          `${joiner?.st.name ?? `account #${request.accountId}`} -> ${myGuild.guild.name}`);
        return { ok: true, message: `🏰 ${joiner?.st.name ?? "Hero"} joined ${myGuild.guild.name}!` };
      });
    },
  }),

  expansionAction: defineAction({
    description: "Kingdom 2.0: choose class/specialization, learn talents, advanced appearance, companion/mount progression, titles, solo/party/guild dungeons, direct player trading, party finder, guild headquarters and missions, weekly competition and mastery rewards. All server-validated; SNOW GOLD moves only through the ledger.",
    request: z.object({
      ...auth,
      action: z.enum([
        "choose_class", "choose_spec", "learn_talent", "respec_talents", "set_appearance",
        "feed_companion", "rename_companion", "feed_mount", "toggle_mount", "equip_title",
        "claim_mastery", "use_ability",
        "dungeon_start", "dungeon_continue", "dungeon_abandon",
        "run_create", "run_join", "run_attack",
        "trade_create", "trade_confirm", "trade_cancel",
        "party_list", "party_unlist", "party_join",
        "guild_hq_contribute", "guild_mission_claim",
        "competition_join", "competition_claim",
      ]),
      targetId: z.string().max(60).optional(),
      item: z.string().max(40).optional(),
      qty: z.number().int().min(1).max(999).optional(),
      gold: z.number().int().min(0).max(100000).optional(),
      wantItem: z.string().max(40).optional(),
      wantQty: z.number().int().min(0).max(999).optional(),
      wantGold: z.number().int().min(0).max(100000).optional(),
      toName: z.string().trim().max(20).optional(),
      note: z.string().trim().max(120).optional(),
      difficulty: z.string().max(20).optional(),
      skin: z.string().max(20).optional(),
      hairStyle: z.string().max(20).optional(),
      accessory: z.string().max(20).optional(),
      aura: z.string().max(20).optional(),
      cape: z.string().max(20).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "expansionAction", async (db, account) => {
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create a character first." };
        const st = char.st;
        const exp = st.expansion;
        const totalLvl = totalLevel(st);
        const week = isoWeekKey(Date.now());
        const save = async (message: string): Promise<Outcome> => {
          await saveChar(db, char);
          return { ok: true, message };
        };
        switch (args.action) {
          case "use_ability": {
            if (!args.targetId) return { ok: false, message: "Pick an ability." };
            return resolveCombatRound(db, account, char, args.targetId);
          }
          case "choose_class": {
            const cls = classById(args.targetId);
            if (!cls) return { ok: false, message: "That class does not exist." };
            if (exp.classId === cls.id) return { ok: false, message: `You are already a ${cls.name}.` };
            if (exp.classId) {
              if (!(await gainGold(db, account.id, char.id, st, -CLASS_CHANGE_COST, `Class change to ${cls.name}`))) {
                return { ok: false, message: `Changing class costs ${CLASS_CHANGE_COST} SNOW GOLD (have ${st.gold}).` };
              }
              exp.talents = []; exp.specId = null;
            }
            exp.classId = cls.id;
            bump(st, "class_chosen");
            const shared = await loadExpansionShared(db);
            pushActivity(shared, account.id, st.name, `became a ${cls.name}`);
            await saveExpansionShared(db, shared);
            await audit(db, account.id, "class_chosen", cls.id);
            return save(`${cls.icon} You are now a ${cls.name} (${cls.role})! ${cls.identity} Abilities are on your battle bar; spend talent points in Kingdom 2.0 → Class.`);
          }
          case "choose_spec": {
            const cls = classById(exp.classId);
            if (!cls) return { ok: false, message: "Choose a class first." };
            if (totalLvl < SPEC_UNLOCK_TOTAL_LEVEL) {
              return { ok: false, message: `Specializations unlock at total level ${SPEC_UNLOCK_TOTAL_LEVEL} (you are ${totalLvl}).` };
            }
            const spec = cls.specs.find((x) => x.id === args.targetId);
            if (!spec) return { ok: false, message: "That specialization does not belong to your class." };
            if (exp.specId === spec.id) return { ok: false, message: `You already follow the ${spec.name} path.` };
            if (exp.specId && !(await gainGold(db, account.id, char.id, st, -SPEC_CHANGE_COST, `Specialization change to ${spec.name}`))) {
              return { ok: false, message: `Changing specialization costs ${SPEC_CHANGE_COST} SNOW GOLD (have ${st.gold}).` };
            }
            exp.specId = spec.id;
            await audit(db, account.id, "spec_chosen", spec.id);
            return save(`${cls.icon} Specialization chosen: ${spec.name}. ${spec.desc} (${spec.bonus})`);
          }
          case "learn_talent": {
            const node = args.targetId ?? "";
            const problem = talentProblem(exp, node, totalLvl);
            if (problem) return { ok: false, message: problem };
            exp.talents.push(node);
            bump(st, "talent_learned");
            const [b, t] = node.split(":").map(Number);
            const name = classById(exp.classId)?.talentNames[b ?? 0]?.[t ?? 0] ?? node;
            return save(`🌟 Talent learned: ${name} (${exp.talents.length}/${talentPointsFor(totalLvl)} points spent).`);
          }
          case "respec_talents": {
            if (exp.talents.length === 0) return { ok: false, message: "No talents to reset." };
            if (!(await gainGold(db, account.id, char.id, st, -TALENT_RESPEC_COST, "Talent respec"))) {
              return { ok: false, message: `Respeccing talents costs ${TALENT_RESPEC_COST} SNOW GOLD (have ${st.gold}).` };
            }
            exp.talents = [];
            return save(`Talents reset. ${talentPointsFor(totalLvl)} point(s) available to spend again.`);
          }
          case "set_appearance": {
            if (args.skin && SKIN_TONES.includes(args.skin)) exp.appearance.skin = args.skin;
            if (args.hairStyle && (HAIR_STYLES as readonly string[]).includes(args.hairStyle)) exp.appearance.hairStyle = args.hairStyle;
            if (args.accessory && (ACCESSORIES as readonly string[]).includes(args.accessory)) exp.appearance.accessory = args.accessory;
            if (args.aura && (AURAS as readonly string[]).includes(args.aura)) {
              if (args.aura === "celestial" && totalLvl < 72) return { ok: false, message: "The Celestial aura unlocks at total level 72." };
              if (args.aura === "aurora" && totalLvl < 36) return { ok: false, message: "The Aurora aura unlocks at total level 36." };
              exp.appearance.aura = args.aura;
            }
            if (args.cape && (CAPE_COLORS as readonly string[]).includes(args.cape)) exp.appearance.cape = args.cape;
            return save("✨ Appearance updated — skin, hair style, accessory, aura and cape saved.");
          }
          case "feed_companion": {
            const food = args.item ?? "";
            const xp = COMPANION_FOOD[food];
            if (!xp) return { ok: false, message: "Companions eat berries, carrots, fish, gingerbread, cocoa, pumpkin, pie or a feast platter." };
            if (st.pet === "none") return { ok: false, message: "Choose a companion pet first (Character panel)." };
            if (!take(st, food, 1)) return { ok: false, message: `You have no ${ITEMS[food]?.name ?? food}.` };
            const before = companionLevel(exp.companion.xp);
            exp.companion.xp += xp; exp.companion.fed += 1;
            bump(st, "companion_fed");
            const after = companionLevel(exp.companion.xp);
            return save(`🐾 Your ${st.pet} loved the ${ITEMS[food]?.name}! +${xp} companion XP${after > before ? ` — companion level ${after}! Bond bonuses grew.` : ` (level ${after})`}`);
          }
          case "rename_companion": {
            const name = (args.note ?? "").trim().slice(0, 24);
            if (name.length < 2) return { ok: false, message: "Give your companion a name (2–24 characters)." };
            if (nameProblem(name)) return { ok: false, message: nameProblem(name) ?? "That name is not allowed." };
            exp.companion.name = name;
            return save(`🐾 Your companion is now called ${name}.`);
          }
          case "feed_mount": {
            const food = args.item ?? "";
            const xp = MOUNT_FOOD[food];
            if (!xp) return { ok: false, message: "Mounts eat carrots, pumpkin, berries or a feast platter." };
            if (!st.equipment.mount && !st.cosmetics.some((c) => c.startsWith("cos_mount"))) {
              return { ok: false, message: "You need a mount first (Reindeer Mount in the shop, or an earnable mount appearance)." };
            }
            if (!take(st, food, 1)) return { ok: false, message: `You have no ${ITEMS[food]?.name ?? food}.` };
            const before = companionLevel(exp.mount.xp);
            exp.mount.xp += xp; exp.mount.fed += 1;
            const after = companionLevel(exp.mount.xp);
            return save(`🛷 Mount fed +${xp} XP${after > before ? ` — mount level ${after}!${after >= 5 ? " Travel is now free while riding." : ""}` : ` (level ${after})`}`);
          }
          case "toggle_mount": {
            if (!st.equipment.mount && !st.cosmetics.some((c) => c.startsWith("cos_mount"))) {
              return { ok: false, message: "You need a mount first (Reindeer Mount in the shop, or an earnable mount appearance)." };
            }
            exp.mount.riding = !exp.mount.riding;
            return save(exp.mount.riding
              ? `🛷 You mount up${companionLevel(exp.mount.xp) >= 5 ? " — travel costs no energy at mount level 5+" : ""}.`
              : "You dismount.");
          }
          case "equip_title": {
            if (!args.targetId) { exp.titleId = null; return save("Title removed."); }
            const title = TITLES.find((t) => t.id === args.targetId);
            if (!title) return { ok: false, message: "That title does not exist." };
            if (!titleEarned(title, exp, heroFacts(st))) {
              return { ok: false, message: `Title locked: ${title.desc}` };
            }
            exp.titleId = title.id;
            return save(`${title.icon} Title equipped: ${st.name}, ${title.name}. Other heroes see it on your nameplate.`);
          }
          case "claim_mastery": {
            const tier = masteryTier(totalLvl, st.counters);
            if (exp.masteryClaimed >= tier) {
              return { ok: false, message: `No mastery reward ready (tier ${tier}, claimed ${exp.masteryClaimed}). Mastery grows with total level past 60 and dungeon clears.` };
            }
            exp.masteryClaimed += 1;
            const gold = MASTERY_REWARD_GOLD * exp.masteryClaimed;
            await gainGold(db, account.id, char.id, st, gold, `Mastery tier ${exp.masteryClaimed} reward`);
            await audit(db, account.id, "mastery_claim", String(exp.masteryClaimed));
            return save(`👑 Mastery tier ${exp.masteryClaimed} claimed: +${gold} SNOW GOLD. Long-term progression, earned by playing.`);
          }
          case "dungeon_start":
          case "dungeon_continue": {
            const def = dungeonById(args.targetId ?? exp.dungeonRun?.dungeonId ?? "");
            if (!def) return { ok: false, message: "Pick a dungeon." };
            if (def.mode !== "solo") return { ok: false, message: `${def.name} is a ${def.mode} dungeon — create or join a run below.` };
            if (st.world !== def.world) {
              const home = WORLDS.find((w) => w.id === def.world);
              return { ok: false, message: `${def.icon} ${def.name} is in ${home?.name} (total level ${home?.minTotalLevel}). Travel there first.` };
            }
            if (args.action === "dungeon_start") {
              if (exp.dungeonRun) return { ok: false, message: "A dungeon run is already in progress — continue or abandon it." };
              const diff = difficultyById(args.difficulty ?? "normal");
              if (totalLvl < def.minTotalLevel) return { ok: false, message: `${def.name} needs total level ${def.minTotalLevel} (you are ${totalLvl}).` };
              if (totalLvl < diff.minTotalLevel) return { ok: false, message: `${diff.name} difficulty needs total level ${diff.minTotalLevel} (you are ${totalLvl}).` };
              const cd = exp.dungeonCooldowns[def.id] ?? 0;
              if (Date.now() < cd) return { ok: false, message: `${def.name} resets in about ${Math.ceil((cd - Date.now()) / 3600_000)} hour(s).` };
              exp.dungeonRun = { dungeonId: def.id, difficulty: diff.id, stage: 0, startedAt: Date.now() };
            }
            const run = exp.dungeonRun;
            if (!run || run.dungeonId !== def.id) return { ok: false, message: "Start this dungeon first." };
            const diff = difficultyById(run.difficulty);
            const monsterId = def.stages[run.stage];
            const m = MONSTERS.find((x) => x.id === monsterId);
            if (!m) { exp.dungeonRun = null; return save("Dungeon state reset."); }
            if (st.hp <= 5) return { ok: false, message: "You are too hurt for the dungeon. Eat food or rest at the village inn." };
            const hp = Math.round(m.hp * diff.hpMult);
            st.battle = { monsterId: m.id, hp, turn: 0, combo: 0, shield: 0, cooldowns: {},
              scaledAttack: Math.round(m.attack * diff.attackMult) };
            st.x = m.x; st.y = Math.min(13, m.y + 1); st.lastMoveAt = Date.now(); st.moveBudget = MOVE_BURST_TILES;
            const discovered = discoverZone(st);
            await audit(db, account.id, "dungeon_stage_2", `${def.id}:${diff.id} stage ${run.stage + 1}`);
            return save(`🗝️ ${def.name} (${diff.name}) stage ${run.stage + 1}/${def.stages.length}: ${m.icon} ${m.name} (HP ${hp})! ${def.mechanic}${discovered}`);
          }
          case "dungeon_abandon": {
            exp.dungeonRun = null; st.battle = null;
            return save("Dungeon run abandoned. No cooldown — try again when ready.");
          }
          case "run_create": {
            const def = dungeonById(args.targetId ?? "");
            if (!def || def.mode === "solo") return { ok: false, message: "Pick a party or guild dungeon." };
            if (st.world !== def.world) {
              const home = WORLDS.find((w) => w.id === def.world);
              return { ok: false, message: `${def.icon} ${def.name} is in ${home?.name}. Travel there first.` };
            }
            const diff = difficultyById(args.difficulty ?? "normal");
            if (totalLvl < def.minTotalLevel || totalLvl < diff.minTotalLevel) {
              return { ok: false, message: `${def.name} (${diff.name}) needs total level ${Math.max(def.minTotalLevel, diff.minTotalLevel)} (you are ${totalLvl}).` };
            }
            const myParty = def.mode === "party" ? await partyOf(db, account.id) : null;
            const myGuild = def.mode === "guild" ? await guildOf(db, account.id) : null;
            if (def.mode === "party" && !myParty) return { ok: false, message: "Form or join a party first (People panel or party finder)." };
            if (def.mode === "guild" && !myGuild) return { ok: false, message: "Join a guild first (People panel)." };
            const shared = await loadExpansionShared(db);
            const existing = shared.dungeonRuns.find((r) => r.status === "active" && r.dungeonId === def.id
              && ((def.mode === "party" && r.partyId === myParty?.party.id)
                || (def.mode === "guild" && r.guildId === myGuild?.guild.id)));
            if (existing) return { ok: false, message: "A run is already active — join it below." };
            const first = MONSTERS.find((m) => m.id === def.stages[0]);
            if (!first) return { ok: false, message: "Dungeon misconfigured." };
            const hp = Math.round(first.hp * diff.hpMult * 2.2);
            const run: DungeonRun = {
              id: `run_${Date.now()}_${account.id}`, dungeonId: def.id, difficulty: diff.id,
              mode: def.mode, leaderId: account.id,
              partyId: myParty?.party.id ?? null, guildId: myGuild?.guild.id ?? null,
              stage: 0, hp, maxHp: hp,
              members: [{ accountId: account.id, name: st.name, damage: 0, hits: 0, lastHitAt: 0 }],
              status: "active", createdAt: Date.now(), expiresAt: Date.now() + 30 * 60_000,
            };
            shared.dungeonRuns.push(run);
            pushActivity(shared, account.id, st.name, `started ${def.name} (${diff.name})`);
            await saveExpansionShared(db, shared);
            await audit(db, account.id, "dungeon_run_create", `${def.id}:${diff.id}`);
            return { ok: true, message: `🗝️ ${def.name} (${diff.name}) run created! Stage 1: ${first.icon} ${first.name} (shared HP ${hp}). Your ${def.mode} can join and attack from Kingdom 2.0 → Dungeons. 30 minutes on the clock.` };
          }
          case "run_join": {
            const shared = await loadExpansionShared(db);
            const run = shared.dungeonRuns.find((r) => r.id === args.targetId && r.status === "active");
            if (!run) return { ok: false, message: "That run is no longer active." };
            const def = dungeonById(run.dungeonId);
            if (!def) return { ok: false, message: "Dungeon misconfigured." };
            if (st.world !== def.world) return { ok: false, message: `Travel to ${WORLDS.find((w) => w.id === def.world)?.name} to join.` };
            if (run.mode === "party") {
              const myParty = await partyOf(db, account.id);
              if (!myParty || myParty.party.id !== run.partyId) return { ok: false, message: "Only members of the leader's party can join this run." };
            } else {
              const myGuild = await guildOf(db, account.id);
              if (!myGuild || myGuild.guild.id !== run.guildId) return { ok: false, message: "Only guild members can join this run." };
            }
            if (!run.members.some((m) => m.accountId === account.id)) {
              run.members.push({ accountId: account.id, name: st.name, damage: 0, hits: 0, lastHitAt: 0 });
              await saveExpansionShared(db, shared);
            }
            return { ok: true, message: `🗝️ Joined ${def.name} (${run.difficulty}) at stage ${run.stage + 1}. Attack from Kingdom 2.0 → Dungeons.` };
          }
          case "run_attack": {
            const shared = await loadExpansionShared(db);
            const run = shared.dungeonRuns.find((r) => r.id === args.targetId && r.status === "active");
            if (!run) return { ok: false, message: "That run is no longer active." };
            const def = dungeonById(run.dungeonId);
            const diff = difficultyById(run.difficulty);
            if (!def) return { ok: false, message: "Dungeon misconfigured." };
            const me = run.members.find((m) => m.accountId === account.id);
            if (!me) return { ok: false, message: "Join the run first." };
            if (st.world !== def.world) return { ok: false, message: `You must be in ${WORLDS.find((w) => w.id === def.world)?.name} to fight.` };
            if (st.hp <= 5) return { ok: false, message: "You are too hurt to fight. Eat food or rest at the village inn." };
            if (Date.now() - me.lastHitAt < 2000) return { ok: false, message: "Catch your breath — one hit every 2 seconds." };
            const tired = spendEnergy(st, 2);
            if (tired) return { ok: false, message: tired };
            const fx = talentEffects(exp, totalLvl);
            const crit = Math.random() < 0.15 + fx.critPct / 100;
            const dmg = Math.max(1, Math.round(attackPower(st) * (100 + fx.damagePct) / 100
              * (0.8 + Math.random() * 0.5) * (crit ? 1.8 : 1)));
            const applied = Math.min(dmg, run.hp);
            run.hp -= applied;
            me.damage += applied; me.hits += 1; me.lastHitAt = Date.now();
            bump(st, "coop_boss_hit");
            const stageMonster = MONSTERS.find((m) => m.id === def.stages[run.stage]);
            let msg = `⚔️ You hit ${stageMonster?.name ?? "the foe"} for ${applied}${crit ? " CRITICAL!" : ""}. Shared HP ${run.hp}/${run.maxHp}.`;
            if (run.hp > 0) {
              if (Math.random() < 0.45 && stageMonster) {
                const frac = run.hp / run.maxHp;
                const phase = run.stage === def.stages.length - 1 ? (frac < 0.25 ? 1.5 : frac < 0.5 ? 1.25 : 1) : 1;
                const taken = Math.max(1, Math.round(stageMonster.attack * diff.attackMult * phase
                  * (0.7 + Math.random() * 0.6) * (100 - fx.defencePct) / 100));
                st.hp -= taken;
                msg += ` ${stageMonster.icon} It strikes back for ${taken}${phase > 1 ? (phase >= 1.5 ? " — DESPERATE PHASE!" : " — ENRAGED!") : ""} (HP ${Math.max(0, st.hp)}/${st.maxHp}).`;
                if (st.hp <= 0) {
                  st.hp = Math.floor(st.maxHp / 2); st.energy = Math.floor(st.maxEnergy / 2);
                  st.world = "village"; st.x = 7; st.y = 7; st.lastMoveAt = Date.now();
                  msg += " 💫 You fainted and woke in Christmas Village — your damage still counts.";
                }
              }
              await saveExpansionShared(db, shared);
              await saveChar(db, char);
              return { ok: true, message: msg };
            }
            // Stage cleared.
            run.stage += 1;
            if (run.stage < def.stages.length) {
              const next = MONSTERS.find((m) => m.id === def.stages[run.stage]);
              run.maxHp = Math.round((next?.hp ?? 500) * diff.hpMult * 2.2);
              run.hp = run.maxHp;
              run.expiresAt = Date.now() + 30 * 60_000;
              await saveExpansionShared(db, shared);
              await saveChar(db, char);
              return { ok: true, message: `${msg} 🗝️ Stage cleared! Next: ${next?.icon} ${next?.name} (shared HP ${run.hp}).` };
            }
            // Run cleared: fair loot by damage share.
            run.status = "cleared";
            const pool = Math.round(def.baseGold * diff.rewardMult);
            const shares = lootShares(run.members, pool);
            let rewarded = 0;
            for (const share of shares) {
              const participant = await loadChar(db, share.accountId);
              if (!participant) continue;
              bump(participant.st, "dungeon_clear_total");
              bump(participant.st, def.mode === "guild" ? "guild_dungeon_clear" : "party_dungeon_clear");
              if (diff.id === "mythic") {
                bump(participant.st, "dungeon_mythic_clear");
                awardBadge(participant.st, "badge_mythic");
                grantCosmetic(participant.st, "cos_outfit_mythic");
              }
              if (share.qualified) {
                rewarded += 1;
                give(participant.st, def.rewardItem);
                if (def.id === "dragon_sanctum") grantCosmetic(participant.st, "cos_pet_whelp");
                gainXp(participant.st, "combat", Math.round(def.baseXp * diff.rewardMult));
                await gainGold(db, share.accountId, participant.id, participant.st, share.gold,
                  `${def.name} (${diff.name}) loot share`);
              }
              await saveChar(db, participant);
            }
            const weekNow = isoWeekKey(Date.now());
            const weekly = weeklyDungeonChallenge(weekNow);
            if (weekly.dungeonId === def.id && weekly.difficulty === diff.id
              && shares.find((x) => x.accountId === account.id)?.qualified) {
              bump(st, `weekly_dungeon_clear:${weekNow}`);
              if (await claimOnce(db, account.id, `weekly_dungeon:${weekNow}`, "weekly_dungeon",
                `${def.name} ${diff.name}`, weekly.rewardGold)) {
                const refreshed = await loadChar(db, account.id);
                if (refreshed) { char.st = refreshed.st; char.version = refreshed.version; }
                await gainGold(db, account.id, char.id, char.st, weekly.rewardGold,
                  `Weekly dungeon challenge (${def.name} ${diff.name})`);
                await saveChar(db, char);
                msg += ` ⭐ Weekly dungeon challenge complete: +${weekly.rewardGold} SNOW GOLD!`;
              }
            }
            pushActivity(shared, account.id, st.name, `cleared ${def.name} (${diff.name}) with their ${def.mode}`);
            await saveExpansionShared(db, shared);
            await audit(db, account.id, "dungeon_run_clear", `${def.id}:${diff.id} rewarded=${rewarded}`);
            const myShare = shares.find((x) => x.accountId === account.id);
            return { ok: true, message: `${msg} 🏆 ${def.name.toUpperCase()} (${diff.name}) CLEARED! ${rewarded} hero(es) qualified for loot (10%+ damage share). Your share: ${myShare?.gold ?? 0} SNOW GOLD${myShare?.qualified ? ` + ${ITEMS[def.rewardItem]?.name}` : " (deal 10%+ of total damage to qualify)"}.` };
          }
          case "trade_create": {
            const target = await findHeroByName(db, args.toName ?? "");
            if (!target) return { ok: false, message: "No hero with that name." };
            if (target.accountId === account.id) return { ok: false, message: "You cannot trade with yourself." };
            const blocked = await blockedIds(db, account.id);
            const theirBlocked = await blockedIds(db, target.accountId);
            if (blocked.has(target.accountId) || theirBlocked.has(account.id)) {
              return { ok: false, message: "Trading is blocked between you and that hero." };
            }
            const giveItem = args.item && ITEMS[args.item] ? args.item : null;
            const wantItem = args.wantItem && ITEMS[args.wantItem] ? args.wantItem : null;
            const giveQty = giveItem ? Math.max(1, args.qty ?? 1) : 0;
            const wantQty = wantItem ? Math.max(1, args.wantQty ?? 1) : 0;
            const giveGold = args.gold ?? 0;
            const wantGold = args.wantGold ?? 0;
            if (!giveItem && giveGold <= 0) return { ok: false, message: "Offer at least an item or some SNOW GOLD." };
            if (!wantItem && wantGold <= 0) return { ok: false, message: "Ask for at least an item or some SNOW GOLD (gifts go through the marketplace/chat)." };
            if (giveItem && (st.inventory[giveItem] ?? 0) < giveQty) return { ok: false, message: `You do not have ${giveQty}× ${ITEMS[giveItem]?.name}.` };
            if (st.gold < giveGold) return { ok: false, message: `You do not have ${giveGold} SNOW GOLD.` };
            const shared = await loadExpansionShared(db);
            if (shared.trades.filter((t) => t.status === "open" && t.fromId === account.id).length >= 5) {
              return { ok: false, message: "You already have 5 open trade offers." };
            }
            const offer: TradeOffer = {
              id: `trade_${Date.now()}_${account.id}`, fromId: account.id, toId: target.accountId,
              fromName: st.name, toName: target.st.name,
              giveItem, giveQty, giveGold, wantItem, wantQty, wantGold,
              fromConfirmed: true, toConfirmed: false, status: "open",
              createdAt: Date.now(), expiresAt: Date.now() + 3600_000,
            };
            shared.trades.push(offer);
            await saveExpansionShared(db, shared);
            await audit(db, account.id, "trade_create", `${st.name} -> ${target.st.name}`);
            return { ok: true, message: `🤝 Trade offer sent to ${target.st.name}: you give ${giveItem ? `${giveQty}× ${ITEMS[giveItem]?.name}` : ""}${giveItem && giveGold ? " + " : ""}${giveGold ? `${giveGold} SNOW GOLD` : ""} for ${wantItem ? `${wantQty}× ${ITEMS[wantItem]?.name}` : ""}${wantItem && wantGold ? " + " : ""}${wantGold ? `${wantGold} SNOW GOLD` : ""}. It executes only when they confirm; ${TRADE_TAX_PCT}% tax applies to gold exchanged. Expires in 1 hour.` };
          }
          case "trade_cancel": {
            const shared = await loadExpansionShared(db);
            const offer = shared.trades.find((t) => t.id === args.targetId && t.status === "open");
            if (!offer) return { ok: false, message: "That trade is no longer open." };
            if (offer.fromId !== account.id && offer.toId !== account.id) return { ok: false, message: "That is not your trade." };
            offer.status = "cancelled";
            await saveExpansionShared(db, shared);
            return { ok: true, message: "Trade cancelled. Nothing was exchanged." };
          }
          case "trade_confirm": {
            const shared = await loadExpansionShared(db);
            const offer = shared.trades.find((t) => t.id === args.targetId && t.status === "open");
            if (!offer) return { ok: false, message: "That trade is no longer open (expired or cancelled)." };
            if (offer.toId !== account.id) return { ok: false, message: "Only the hero who received the offer can confirm it." };
            const other = await loadChar(db, offer.fromId);
            if (!other) return { ok: false, message: "The other hero no longer exists." };
            // Re-validate both sides at execution (anti-scam: no escrow tricks).
            if (offer.giveItem && (other.st.inventory[offer.giveItem] ?? 0) < offer.giveQty) {
              offer.status = "cancelled"; await saveExpansionShared(db, shared);
              return { ok: false, message: `${offer.fromName} no longer has the offered items — trade cancelled, nothing exchanged.` };
            }
            if (other.st.gold < offer.giveGold) {
              offer.status = "cancelled"; await saveExpansionShared(db, shared);
              return { ok: false, message: `${offer.fromName} no longer has the offered gold — trade cancelled.` };
            }
            if (offer.wantItem && (st.inventory[offer.wantItem] ?? 0) < offer.wantQty) {
              return { ok: false, message: `You do not have ${offer.wantQty}× ${ITEMS[offer.wantItem]?.name}.` };
            }
            if (st.gold < offer.wantGold) return { ok: false, message: `You need ${offer.wantGold} SNOW GOLD.` };
            offer.toConfirmed = true;
            offer.status = "done";
            if (offer.giveItem) { take(other.st, offer.giveItem, offer.giveQty); give(st, offer.giveItem, offer.giveQty); }
            if (offer.wantItem) { take(st, offer.wantItem, offer.wantQty); give(other.st, offer.wantItem, offer.wantQty); }
            const taxFrom = Math.floor(offer.giveGold * TRADE_TAX_PCT / 100);
            const taxTo = Math.floor(offer.wantGold * TRADE_TAX_PCT / 100);
            if (offer.giveGold > 0) {
              await gainGold(db, offer.fromId, other.id, other.st, -offer.giveGold, `Trade with ${st.name}`);
              await gainGold(db, account.id, char.id, st, offer.giveGold - taxFrom, `Trade with ${offer.fromName} (tax ${taxFrom})`);
            }
            if (offer.wantGold > 0) {
              await gainGold(db, account.id, char.id, st, -offer.wantGold, `Trade with ${offer.fromName}`);
              await gainGold(db, offer.fromId, other.id, other.st, offer.wantGold - taxTo, `Trade with ${st.name} (tax ${taxTo})`);
            }
            bump(st, "trade_done"); bump(other.st, "trade_done");
            await saveChar(db, other);
            await saveExpansionShared(db, shared);
            await audit(db, account.id, "trade_done", `${offer.fromName} <-> ${st.name}`);
            return save(`🤝 Trade complete with ${offer.fromName}! Both sides exchanged exactly as offered (${TRADE_TAX_PCT}% gold tax burned).`);
          }
          case "party_list": {
            const activity = PARTY_ACTIVITIES.includes(args.note ?? "") ? (args.note as string) : "Any adventure";
            const shared = await loadExpansionShared(db);
            shared.partyListings = shared.partyListings.filter((l) => l.accountId !== account.id);
            shared.partyListings.push({
              accountId: account.id, name: st.name, classId: exp.classId, activity,
              note: "", totalLevel: totalLvl, expiresAt: Date.now() + 2 * 3600_000,
            });
            await saveExpansionShared(db, shared);
            return { ok: true, message: `🔎 Listed in the party finder for: ${activity}. Heroes can invite you for the next 2 hours.` };
          }
          case "party_unlist": {
            const shared = await loadExpansionShared(db);
            shared.partyListings = shared.partyListings.filter((l) => l.accountId !== account.id);
            await saveExpansionShared(db, shared);
            return { ok: true, message: "Removed from the party finder." };
          }
          case "party_join": {
            const targetId = Number(args.targetId);
            if (!Number.isInteger(targetId) || targetId === account.id) return { ok: false, message: "Pick another hero's listing." };
            const shared = await loadExpansionShared(db);
            const listing = shared.partyListings.find((l) => l.accountId === targetId);
            if (!listing) return { ok: false, message: "That listing has expired." };
            if (await partyOf(db, account.id)) return { ok: false, message: "You are already in a party — leave it first (People panel)." };
            let theirParty = await partyOf(db, targetId);
            if (!theirParty) {
              const inserted = await db.insert(schema.parties).values({ leaderId: targetId }).returning();
              const partyRow = inserted[0];
              if (!partyRow) return { ok: false, message: "Could not form the party. Please retry." };
              await db.insert(schema.partyMembers).values({ partyId: partyRow.id, accountId: targetId });
              theirParty = { party: partyRow, member: { partyId: partyRow.id, accountId: targetId, joinedAt: new Date() } };
            }
            const members = await db.select().from(schema.partyMembers)
              .where(eq(schema.partyMembers.partyId, theirParty.party.id));
            if (members.length >= 5) return { ok: false, message: "That party is full (5 heroes)." };
            await db.insert(schema.partyInvites).values({
              partyId: theirParty.party.id, fromId: targetId, toId: account.id, status: "pending",
            });
            await audit(db, account.id, "party_finder_join", listing.name);
            return { ok: true, message: `👥 Party invite created with ${listing.name} (${listing.activity}). Accept it in the People panel → Friends & Party.` };
          }
          case "guild_hq_contribute": {
            const myGuild = await guildOf(db, account.id);
            if (!myGuild) return { ok: false, message: "Join a guild first." };
            const amount = args.gold ?? 0;
            if (amount < 10) return { ok: false, message: "Contribute at least 10 SNOW GOLD." };
            const shared = await loadExpansionShared(db);
            const hq = shared.guildHq[String(myGuild.guild.id)]
              ?? { level: 0, contributedGold: 0, missionWeek: "", missionBaselines: {}, missionProgressAtStart: 0 };
            const next = GUILD_HQ_TIERS.find((t) => t.level === hq.level + 1);
            if (!next) return { ok: false, message: "Your guild headquarters is already at the highest tier." };
            if (!(await gainGold(db, account.id, char.id, st, -amount, `Guild HQ contribution (${myGuild.guild.name})`))) {
              return { ok: false, message: `You need ${amount} SNOW GOLD (have ${st.gold}).` };
            }
            hq.contributedGold += amount;
            bump(st, "guild_contrib");
            awardBadge(st, "badge_guild_hq");
            let msg = `🏰 Contributed ${amount} SNOW GOLD to ${myGuild.guild.name} HQ (${hq.contributedGold}/${next.cost} for ${next.name}).`;
            if (hq.contributedGold >= next.cost) {
              hq.level = next.level;
              hq.contributedGold -= next.cost;
              msg += ` 🎉 HQ upgraded to level ${next.level}: ${next.name}! ${next.perk}`;
              if (next.level >= 2) msg += grantCosmetic(st, "cos_house_guild_banner");
              pushActivity(shared, account.id, st.name, `upgraded ${myGuild.guild.name} HQ to level ${next.level}`);
            }
            shared.guildHq[String(myGuild.guild.id)] = hq;
            await saveExpansionShared(db, shared);
            await audit(db, account.id, "guild_hq_contribute", `${myGuild.guild.name} +${amount}`);
            return save(msg);
          }
          case "guild_mission_claim": {
            const myGuild = await guildOf(db, account.id);
            if (!myGuild) return { ok: false, message: "Join a guild first." };
            const shared = await loadExpansionShared(db);
            const hq = shared.guildHq[String(myGuild.guild.id)];
            const mission = guildMissionForWeek(week);
            if (!hq || hq.missionWeek !== week) {
              return { ok: false, message: "Open Kingdom 2.0 → Social to start this week's guild mission tracking, then claim when complete." };
            }
            const memberRows = await db.select().from(schema.guildMembers)
              .where(eq(schema.guildMembers.guildId, myGuild.guild.id));
            let progress = 0; let mine = 0;
            for (const m of memberRows) {
              const hero = await loadChar(db, m.accountId);
              if (!hero) continue;
              const amount = Math.max(0, (hero.st.counters[mission.counter] ?? 0)
                - (hq.missionBaselines[String(m.accountId)] ?? hero.st.counters[mission.counter] ?? 0));
              progress += amount;
              if (m.accountId === account.id) mine = amount;
            }
            const target = mission.perMember * Math.max(1, memberRows.length);
            if (progress < target) return { ok: false, message: `Guild mission progress ${progress}/${target} — keep going, together!` };
            if (mine < Math.ceil(mission.perMember / 2)) {
              return { ok: false, message: `Contribute at least ${Math.ceil(mission.perMember / 2)} yourself to claim (you: ${mine}). Fair shares for everyone.` };
            }
            const hqBonusPct = hq.level >= 3 ? 50 : hq.level === 2 ? 25 : hq.level === 1 ? 10 : 0;
            const reward = Math.round(mission.rewardGold * (100 + hqBonusPct) / 100);
            if (!(await claimOnce(db, account.id, `guild_mission:${week}`, "guild_mission", mission.name, reward))) {
              return { ok: false, message: "You already claimed this week's guild mission reward." };
            }
            await gainGold(db, account.id, char.id, st, reward, `Guild mission: ${mission.name}`);
            bump(st, "guild_contrib");
            return save(`🛡️ Guild mission complete: +${reward} SNOW GOLD${hqBonusPct ? ` (includes +${hqBonusPct}% HQ bonus)` : ""}.`);
          }
          case "competition_join": {
            const shared = await loadExpansionShared(db);
            const heroes = await allHeroes(db);
            await ensureCompetition(shared, heroes.map((h) => ({ accountId: h.accountId, st: h.st })));
            const comp = shared.competition;
            if (!comp) return { ok: false, message: "No competition this week." };
            if (comp.entries[String(account.id)]) return { ok: false, message: "You are already entered this week." };
            comp.entries[String(account.id)] = { name: st.name, baseline: st.counters[comp.counter] ?? 0 };
            await saveExpansionShared(db, shared);
            const def = competitionForWeek(week);
            return { ok: true, message: `🥇 Entered this week's ${def.name}: ${def.desc} Progress counts from now; the winner claims next week.` };
          }
          case "competition_claim": {
            const shared = await loadExpansionShared(db);
            const prev = shared.previousCompetition;
            if (!prev?.frozenStandings?.length) return { ok: false, message: "No finished competition to claim yet — enter this week's and win it." };
            const winner = prev.frozenStandings[0];
            if (!winner || winner.accountId !== account.id || winner.progress <= 0) {
              return { ok: false, message: `Last week's winner was ${winner?.name ?? "nobody"}. Enter this week's competition for another shot.` };
            }
            if (!(await claimOnce(db, account.id, `competition:${prev.week}`, "competition", prev.counter, 500))) {
              return { ok: false, message: "You already claimed that competition prize." };
            }
            bump(st, "competition_win");
            await gainGold(db, account.id, char.id, st, 500, `Weekly competition winner (${prev.week})`);
            let msg = `🥇 Weekly Champion! +500 SNOW GOLD.`;
            msg += grantCosmetic(st, "cos_theme_champion");
            pushActivity(shared, account.id, st.name, "won the weekly community competition");
            await saveExpansionShared(db, shared);
            return save(msg);
          }
          default:
            return { ok: false, message: "Unknown Kingdom 2.0 action." };
        }
      });
    },
  }),

  gameMaster: defineAction({
    description: "AI Game Master (Beta 0.13.0): a deterministic in-game assistant — no paid AI APIs and no external model service. Players ask for quest guidance, build recommendations, crafting instructions, dungeon preparation, boss strategy, item locations and new-player help, answered read-only from the real game catalogs and their own hero progress; talk to smart NPCs whose dialogue adapts to progress (quest rules unchanged); and get support answers with ticket summaries, where account, payment and security issues always escalate to a human administrator. Staff get the Game Master dashboard (activity trends, quest problems, popular areas, boss failure rates, economy anomalies, support trends, event participation, recommendations) and review dynamic event proposals generated from approved templates using real participation data — nothing goes live without administrator approval, rewards stay capped and once-only, and the assistant can never modify player balances or see credentials.",
    request: z.object({
      ...auth,
      action: z.enum(["ask", "npc", "support_ask", "support_escalate",
        "dashboard", "generate_proposal", "approve_proposal", "reject_proposal"]),
      question: z.string().trim().max(500).optional(),
      npcId: z.string().max(60).optional(),
      topic: z.enum(NPC_TOPICS).optional(),
      proposalId: z.string().max(80).optional(),
    }),
    response: z.object({
      ok: z.boolean(), message: z.string(), state: z.any().nullable(),
      sessionToken: z.string().nullable().optional(),
      recoveryCode: z.string().nullable().optional(),
      gm: z.any().nullable(),
    }),
    async handler(ctx, args) {
      let extra: Record<string, unknown> = {};
      const out = await guard(ctx, args, "gameMaster", async (db, account) => {
        const role = staffRole(account);
        // ---- staff-only sub-actions (server-side permission checks) ----
        if (args.action === "dashboard" || args.action === "generate_proposal"
          || args.action === "approve_proposal" || args.action === "reject_proposal") {
          const permission = args.action === "dashboard" ? "gamemaster_view" : "gamemaster_events";
          if (!can(role, permission)) {
            await audit(db, account.id, "admin_denied",
              `${account.username} (${role ?? "player"}) tried gameMaster.${args.action} without ${permission}`);
            return { ok: false, message: "The Game Master dashboard is for staff. The assistant itself is open to every hero in the Kingdom Menu.", adminDenied: true };
          }
          const gm = await loadGm(db);
          if (args.action === "dashboard") {
            extra.gm = { kind: "dashboard", ...(await gmDashboardPayload(db, gm)) };
            return { ok: true, message: "Game Master dashboard loaded from verified records.", noState: true };
          }
          if (args.action === "generate_proposal") {
            const claimRows = await db.select().from(schema.rewardClaims);
            const accountRows = await db.select().from(schema.accounts);
            const customRows = await db.select().from(schema.customEvents);
            const since = Date.now() - 14 * 24 * 3600_000;
            const eventClaims = claimRows.filter((c) =>
              c.createdAt.getTime() >= since
              && (c.kind.startsWith("event") || c.claimKey.startsWith("custom_event:")));
            const proposal = generateEventProposal({
              seed: gm.proposals.length + Math.floor(Date.now() / (24 * 3600_000)),
              registeredAccounts: accountRows.length,
              recentEventParticipants: new Set(eventClaims.map((c) => c.accountId)).size,
              recentEventClaims: eventClaims.length,
              activeCustomEventCounters: customRows
                .filter((e) => e.active === 1 && e.endsAt.getTime() > Date.now())
                .map((e) => e.counter),
              now: Date.now(),
            });
            gm.proposals.push(proposal);
            gmLog(gm, account.id, "event_proposal", proposal.templateId,
              `Proposed ${proposal.name}: target ${proposal.target} ${proposal.counter}, reward ${proposal.gold} SNOW GOLD. ${proposal.rationale}`);
            await saveGm(db, gm);
            await audit(db, account.id, "gamemaster_proposal_generate",
              `${proposal.name} target ${proposal.target} reward ${proposal.gold}`);
            extra.gm = { kind: "dashboard", ...(await gmDashboardPayload(db, gm)) };
            return { ok: true, message: `Proposal ready for review: ${proposal.icon} ${proposal.name} — ${proposal.target}× ${proposal.counter} for ${proposal.gold} SNOW GOLD. Nothing is live until an administrator approves it.`, noState: true };
          }
          const proposal = gm.proposals.find((pr) => pr.id === args.proposalId);
          if (!proposal) return { ok: false, message: "Proposal not found." };
          if (proposal.status !== "proposed") {
            return { ok: false, message: `This proposal was already ${proposal.status}.` };
          }
          if (args.action === "reject_proposal") {
            proposal.status = "rejected";
            proposal.decidedBy = account.id;
            proposal.decidedAt = Date.now();
            gmLog(gm, account.id, "event_reject", proposal.templateId,
              `Rejected ${proposal.name} (target ${proposal.target}, reward ${proposal.gold}).`);
            await saveGm(db, gm);
            await audit(db, account.id, "gamemaster_proposal_reject", proposal.name);
            extra.gm = { kind: "dashboard", ...(await gmDashboardPayload(db, gm)) };
            return { ok: true, message: `Proposal rejected: ${proposal.name}. No event was created and no balances changed.`, noState: true };
          }
          // Approve: create the event through the existing custom-event
          // system (capped reward, once-only claim, ledger on payout).
          // The assistant never pays anyone directly.
          const starts = new Date();
          const ends = new Date(Date.now() + proposal.days * 24 * 3600_000);
          const eventId = `ce_gm_${Date.now().toString(36)}`;
          await db.insert(schema.customEvents).values({
            id: eventId, name: proposal.name, icon: proposal.icon,
            description: proposal.description, rules: proposal.rules,
            counter: proposal.counter, target: proposal.target,
            gold: Math.min(1000, proposal.gold),
            itemId: proposal.itemId && ITEMS[proposal.itemId] ? proposal.itemId : null,
            startsAt: starts, endsAt: ends, active: 1, createdBy: account.id,
          });
          const liveops = await loadLiveOps(db);
          liveops.eventMeta[eventId] = {
            kind: (EVENT_KINDS as readonly string[]).includes(proposal.kind)
              ? proposal.kind as EventKind : "seasonal_campaign",
            rewardBadge: null, rewardCosmetic: null,
          };
          await saveLiveOps(db, liveops);
          proposal.status = "approved";
          proposal.decidedBy = account.id;
          proposal.decidedAt = Date.now();
          proposal.customEventId = eventId;
          gmLog(gm, account.id, "event_approve", proposal.templateId,
            `Approved ${proposal.name} as custom event ${eventId}: target ${proposal.target}, reward ${proposal.gold} SNOW GOLD, ${proposal.days} days.`);
          await saveGm(db, gm);
          await audit(db, account.id, "gamemaster_proposal_approve",
            `${proposal.name} (${eventId}) target ${proposal.target} reward ${proposal.gold}`);
          extra.gm = { kind: "dashboard", ...(await gmDashboardPayload(db, gm)) };
          return { ok: true, message: `Event live: ${proposal.icon} ${proposal.name} for ${proposal.days} days. Players claim ${proposal.gold} SNOW GOLD once from the Events panel after reaching ${proposal.target}× ${proposal.counter} — paid through the normal ledger, never by the assistant.` };
        }
        // ---- player sub-actions (read-only, rate-limited) ----
        if (rateLimited(`gamemaster:${account.id}`, 30, 60_000)) {
          return { ok: false, message: "The Game Master is catching its breath — ask again in a moment (30 questions per minute)." };
        }
        const char = await loadChar(db, account.id);
        if (!char) return { ok: false, message: "Create your hero first, then the Game Master can advise you." };
        const hero = char.st;
        const gm = await loadGm(db);
        if (args.action === "npc") {
          const npcs = await mergedNpcs(db);
          const npc = npcs.find((n) => n.id === args.npcId);
          if (!npc) return { ok: false, message: "That character is not in the kingdom right now." };
          const dialogue = npcDialogue(hero, npc, (args.topic ?? "greeting") as NpcTopic,
            (await mergedQuests(db)).filter((q) => q.active));
          gm.stats.npcTalks += 1;
          gmLog(gm, account.id, "npc_dialogue", dialogue.topic,
            `${npc.name} (${npc.role}) spoke with ${hero.name} about ${dialogue.topic}.`);
          await saveGm(db, gm);
          extra.gm = { kind: "npc", dialogue, suggestions: GM_SUGGESTIONS };
          return { ok: true, message: `${npc.icon} ${npc.name}: ${dialogue.lines[0] ?? npc.line}`, noState: true };
        }
        const question = (args.question ?? "").trim();
        if (!question) {
          extra.gm = { kind: "answer", suggestions: GM_SUGGESTIONS, answer: null };
          return { ok: true, message: "Ask the Game Master anything about quests, builds, crafting, dungeons, bosses or items.", noState: true };
        }
        if (args.action === "support_escalate") {
          const summary = summarizeSupport(hero, question);
          const open = await db.select().from(schema.supportTickets).where(and(
            eq(schema.supportTickets.accountId, account.id),
            or(eq(schema.supportTickets.status, "open"),
              eq(schema.supportTickets.status, "in_progress"))));
          if (open.length >= 5) {
            return { ok: false, message: "You already have 5 open tickets. Staff will reply to those first — close any you no longer need in Settings → Support." };
          }
          const category = summary.category === "security" ? "account"
            : summary.category === "bug" ? "technical"
            : (SUPPORT_CATEGORIES as readonly string[]).includes(summary.category)
              ? summary.category : "other";
          const inserted = await db.insert(schema.supportTickets).values({
            accountId: account.id, kind: "support",
            category: category as typeof SUPPORT_CATEGORIES[number],
            title: summary.title.slice(0, 120), detail: summary.summary.slice(0, 2000),
          }).returning();
          const ticketId = inserted[0]?.id;
          if (ticketId !== undefined) {
            const liveops = await loadLiveOps(db);
            liveops.ticketMeta[String(ticketId)] = {
              priority: summary.priority, assigneeId: null,
              internalNotes: [{
                by: account.id, byName: "Game Master assistant", at: Date.now(),
                text: `Auto-summary filed by the assistant (${summary.category}, priority ${summary.priority}). Credentials were redacted before filing.`,
              }],
            };
            await saveLiveOps(db, liveops);
          }
          gm.stats.escalations += 1;
          gmLog(gm, account.id, "support_escalation", summary.category,
            `Escalated to staff as ticket #${ticketId ?? "?"}: ${summary.title}`);
          await saveGm(db, gm);
          await audit(db, account.id, "gamemaster_support_escalate",
            `ticket #${ticketId ?? "?"} ${summary.category}: ${summary.title}`);
          extra.gm = { kind: "escalated", ticketId: ticketId ?? null, summary };
          return { ok: true, message: `🎫 Sent to a human administrator as ticket #${ticketId ?? ""} (${category.replace(/_/g, " ")}, priority ${summary.priority}). Staff replies appear in Settings → Support. Never share your password or recovery code — staff will never ask.` };
        }
        // ask / support_ask: cache by context fingerprint, else compute.
        const quests = (await mergedQuests(db)).filter((q) => q.active);
        const cacheKey = `${account.id}:${args.action}:${contextFingerprint(hero, question)}`;
        let answer = gmCachedAnswer(cacheKey);
        const cacheHit = answer !== null;
        if (!answer) {
          answer = answerQuestion(hero, question, quests);
          gmStoreAnswer(cacheKey, answer);
        }
        gm.stats.asks += 1;
        if (cacheHit) gm.stats.cacheHits += 1; else gm.stats.cacheMisses += 1;
        if (answer.escalate) gm.stats.escalations += 1;
        gmLog(gm, account.id, args.action === "support_ask" ? "support_answer" : "assistant_answer",
          answer.intent, `${answer.title} — ${redactSecrets(question).slice(0, 120)}`);
        await saveGm(db, gm);
        extra.gm = {
          kind: "answer", answer, cacheHit,
          summary: answer.escalate ? summarizeSupport(hero, question) : null,
        };
        return { ok: true, message: answer.title, noState: true };
      });
      return { ...out, gm: extra.gm ?? null };
    },
  }),

  releaseGate: defineAction({
    description: "Staff-only Global Beta 1.0 release gate: READY / CONDITIONAL / BLOCKED computed from real records (integrity, verified backup + restore test, attested human testers, payments, registration mode, mobile/load/recovery evidence, feedback sample, support queues, operating costs), plus economy validation, security summary, cost summary, API timings and player-feedback aggregates/triage. Recording an attestation requires Game Administrator and an evidence note; automated accounts never count as human testers and unknown evidence never counts as a pass.",
    request: z.object({
      ...auth,
      action: z.enum(["view", "attest", "feedback_update"]),
      attestationId: z.enum(ATTESTATION_IDS).optional(),
      done: z.boolean().optional(),
      count: z.number().int().min(0).max(100000).optional(),
      note: z.string().trim().max(500).optional(),
      feedbackId: z.string().max(60).optional(),
      feedbackStatus: z.enum(FEEDBACK_STATUSES).optional(),
      staffNote: z.string().trim().max(500).optional(),
    }),
    response: z.object({
      ok: z.boolean(), message: z.string(), state: z.any().nullable(),
      sessionToken: z.string().nullable().optional(),
      recoveryCode: z.string().nullable().optional(),
      gate: z.any().nullable(),
    }),
    async handler(ctx, args) {
      let extra: Record<string, unknown> = {};
      const out = await guard(ctx, args, "releaseGate", async (db, account) => {
        const role = staffRole(account);
        if (!role || !can(role, "release_gate_view")) {
          await audit(db, account.id, "admin_denied",
            `${account.username} (${role ?? "player"}) tried releaseGate without release_gate_view`);
          await securityEvent(db, account.id, "admin_denied",
            `${account.username} (${role ?? "player"}) tried releaseGate`);
          return { ok: false, adminDenied: true, noState: true,
            message: "The release gate is staff-only. This attempt was logged." };
        }
        if (args.action === "attest") {
          if (!can(role, "release_gate_manage")) {
            return { ok: false, noState: true,
              message: "Recording a release attestation needs Game Administrator or Super Admin." };
          }
          if (!args.attestationId) {
            return { ok: false, noState: true, message: "Choose which attestation to record." };
          }
          const done = args.done === true;
          const note = redactSecrets(args.note ?? "").trim();
          if (done && note.length < 10) {
            return { ok: false, noState: true,
              message: "An attestation needs an evidence note (10+ characters): who tested, when, and where the results are recorded." };
          }
          if (done && args.attestationId === "human_testers"
            && (args.count === undefined || args.count < 0)) {
            return { ok: false, noState: true,
              message: "Enter the true number of real human testers. Automated accounts never count." };
          }
          const state = await loadReleaseGate(db);
          state.attestations[args.attestationId] = {
            done,
            count: args.attestationId === "human_testers" ? (args.count ?? null) : null,
            note, by: account.id, byName: account.username, at: Date.now(),
          };
          await saveReleaseGate(db, state);
          await audit(db, account.id, "release_attestation",
            `${args.attestationId} done=${done} count=${args.count ?? "-"}: ${note.slice(0, 160)}`);
          extra.gate = await releaseGatePayload(db, role);
          return { ok: true, noState: true,
            message: done
              ? `Attestation recorded: ${ATTESTATION_LABELS[args.attestationId]}. The gate has been recomputed from evidence.`
              : `Attestation cleared: ${ATTESTATION_LABELS[args.attestationId]}.` };
        }
        if (args.action === "feedback_update") {
          if (!can(role, "feedback_manage")) {
            return { ok: false, noState: true,
              message: "Feedback triage needs Moderator, Support Agent, Game Administrator or Super Admin." };
          }
          const state = await loadReleaseGate(db);
          const entry = state.feedback.find((e) => e.id === args.feedbackId);
          if (!entry) return { ok: false, noState: true, message: "Feedback entry not found." };
          if (args.feedbackStatus) entry.status = args.feedbackStatus;
          if (args.staffNote !== undefined) {
            entry.staffNote = redactSecrets(args.staffNote).slice(0, 500);
          }
          entry.updatedAt = Date.now();
          await saveReleaseGate(db, state);
          await audit(db, account.id, "feedback_triage",
            `${entry.id} -> ${entry.status}`);
          extra.gate = await releaseGatePayload(db, role);
          return { ok: true, noState: true, message: `Feedback marked ${entry.status}.` };
        }
        extra.gate = await releaseGatePayload(db, role);
        return { ok: true, noState: true, message: "" };
      });
      return { ...out, gate: extra.gate ?? null };
    },
  }),

  ecosystem: defineAction({
    description: "Ecosystem 2.0 player actions on your existing account (no duplicate login): profile privacy/showcase controls and data export, guild announcement/rules and event scheduling with RSVPs (leader/officer managed), creator gameplay video showcases and campaigns (approved creators, staff-reviewed before they appear), sponsorship applications, SNOW GOLD cosmetic marketplace trading with server-side escrow and verified purchase provenance (earned/membership/season cosmetics can never trade; no real-money cash-out ever), and marketplace listing reports for staff moderation.",
    request: z.object({
      ...auth,
      action: z.enum(["set_privacy", "export_data",
        "guild_meta_set", "guild_event_create", "guild_event_cancel", "guild_event_rsvp",
        "creator_video_submit", "creator_video_delete",
        "creator_campaign_propose", "creator_campaign_cancel",
        "sponsor_apply",
        "cosmetic_list", "cosmetic_cancel", "cosmetic_buy",
        "market_report"]),
      visibility: z.enum(["public", "members", "private"]).optional(),
      showStats: z.boolean().optional(),
      showAchievements: z.boolean().optional(),
      showGuild: z.boolean().optional(),
      showLinks: z.boolean().optional(),
      showcaseBadge: z.string().trim().max(60).optional(),
      showcaseCosmetic: z.string().trim().max(60).optional(),
      frame: z.enum(["evergreen", "frost", "aurora", "crimson", "gold"]).optional(),
      announcement: z.string().trim().max(300).optional(),
      rules: z.string().trim().max(500).optional(),
      title: z.string().trim().max(100).optional(),
      description: z.string().trim().max(500).optional(),
      startsAt: z.string().max(40).optional(),
      endsAt: z.string().max(40).optional(),
      eventId: z.string().max(60).optional(),
      videoUrl: z.string().trim().max(300).optional(),
      videoId: z.string().max(60).optional(),
      campaignId: z.string().max(60).optional(),
      brand: z.string().trim().max(80).optional(),
      contact: z.string().trim().max(120).optional(),
      website: z.string().trim().max(200).optional(),
      campaignType: z.enum(["seasonal_event", "brand_placement", "community_competition", "cosmetic_collection", "general"]).optional(),
      placement: z.string().trim().max(80).optional(),
      budgetNote: z.string().trim().max(200).optional(),
      message: z.string().trim().max(500).optional(),
      cosmeticId: z.string().trim().max(60).optional(),
      price: z.number().int().min(1).max(100000).optional(),
      listingId: z.string().trim().max(60).optional(),
      reportKind: z.enum(["item", "cosmetic"]).optional(),
      reason: z.enum(["scam", "price_manipulation", "inappropriate", "duplicate", "other"]).optional(),
      detail: z.string().trim().max(300).optional(),
    }),
    response: result,
    async handler(ctx, args) {
      return guard(ctx, args, "ecosystem", async (db, account) => {
        const eco = await loadEcosystem(db);
        const char = await loadChar(db, account.id);
        if (args.action === "set_privacy") {
          if (!char) return { ok: false, message: "Create a character first." };
          const privacy = privacyFor(eco, account.id);
          if (args.visibility && PROFILE_VISIBILITIES.includes(args.visibility)) {
            privacy.visibility = args.visibility;
          }
          if (args.showStats !== undefined) privacy.showStats = args.showStats;
          if (args.showAchievements !== undefined) privacy.showAchievements = args.showAchievements;
          if (args.showGuild !== undefined) privacy.showGuild = args.showGuild;
          if (args.showLinks !== undefined) privacy.showLinks = args.showLinks;
          if (args.showcaseBadge !== undefined) {
            if (args.showcaseBadge && !char.st.badges.includes(args.showcaseBadge)) {
              return { ok: false, message: "You can only showcase a badge you have earned." };
            }
            privacy.showcaseBadge = args.showcaseBadge || null;
          }
          if (args.showcaseCosmetic !== undefined) {
            if (args.showcaseCosmetic && !char.st.cosmetics.includes(args.showcaseCosmetic)) {
              return { ok: false, message: "You can only showcase a cosmetic you own." };
            }
            privacy.showcaseCosmetic = args.showcaseCosmetic || null;
          }
          if (args.frame) {
            if (!(PROFILE_FRAMES as readonly string[]).includes(args.frame)) {
              return { ok: false, message: "Unknown profile frame." };
            }
            if (!FREE_PROFILE_FRAMES.includes(args.frame)
              && !isMember(char.st.commercial.membership, Date.now())) {
              return { ok: false, message: "That profile frame is a Kingdom Plus cosmetic perk. Membership is not on sale yet — free frames stay available to everyone." };
            }
            privacy.frame = args.frame;
          }
          privacy.updatedAt = Date.now();
          eco.privacy[String(account.id)] = privacy;
          await saveEcosystem(db, eco);
          await audit(db, account.id, "ecosystem_privacy", `visibility=${privacy.visibility}`);
          return { ok: true, message: privacy.visibility === "public"
            ? "Profile is public: logged-out visitors can see your showcase on the landing portal."
            : privacy.visibility === "members"
              ? "Profile is members-only: only logged-in heroes can see your showcase."
              : "Profile is private: only you can see your showcase." };
        }
        if (args.action === "export_data") {
          const growth = await loadGrowth(db);
          const [ledgerRows, claimRows, purchaseRows, ticketRows, marketRows] = await Promise.all([
            db.select().from(schema.ledger).where(eq(schema.ledger.accountId, account.id)),
            db.select().from(schema.rewardClaims).where(eq(schema.rewardClaims.accountId, account.id)),
            db.select().from(schema.purchases).where(eq(schema.purchases.accountId, account.id)),
            db.select().from(schema.supportTickets).where(eq(schema.supportTickets.accountId, account.id)),
            db.select().from(schema.marketTransactions),
          ]);
          await audit(db, account.id, "ecosystem_export", account.username);
          return {
            ok: true, noState: true,
            message: "Your data export is ready — it downloads as JSON. It never contains your password, recovery code or session tokens.",
            exportData: {
              exportedAt: new Date().toISOString(),
              format: "christmas-kingdom-player-export-v1",
              account: {
                username: account.username, role: staffRole(account) ?? account.role,
                createdAt: account.createdAt.toISOString(),
                lastLoginAt: account.lastLoginAt?.toISOString() ?? null,
                termsAcceptedAt: account.termsAcceptedAt?.toISOString() ?? null,
              },
              hero: char?.st ?? null,
              profile: growth.profiles[String(account.id)] ?? null,
              privacy: privacyFor(eco, account.id),
              referralCode: growth.codes[String(account.id)]
                ? formatReferralCode(growth.codes[String(account.id)] as string) : null,
              creator: growth.creators[String(account.id)] ?? null,
              creatorVideos: eco.creatorVideos.filter((v) => v.accountId === account.id),
              creatorCampaigns: eco.creatorCampaigns.filter((c) => c.accountId === account.id),
              sponsorApplications: eco.sponsorApplications
                .filter((a) => a.accountId === account.id),
              cosmeticListings: eco.cosmeticListings.filter((l) => l.sellerId === account.id),
              ledger: ledgerRows.map((l) => ({ kind: l.kind, amount: l.amount,
                balanceAfter: l.balanceAfter, note: l.note, at: l.createdAt.toISOString() })),
              rewardClaims: claimRows.map((c) => ({ key: c.claimKey, kind: c.kind,
                detail: c.detail, gold: c.gold, at: c.createdAt.toISOString() })),
              cosmeticPurchases: purchaseRows.map((pp) => ({ cosmeticId: pp.cosmeticId,
                priceGold: pp.priceGold, status: pp.status, at: pp.createdAt.toISOString() })),
              marketplaceTransactions: marketRows
                .filter((t) => t.sellerId === account.id || t.buyerId === account.id)
                .map((t) => ({ itemId: t.itemId, qty: t.qty, price: t.price, fee: t.fee,
                  status: t.status,
                  direction: t.sellerId === account.id ? "sold" : "bought",
                  at: t.createdAt.toISOString() })),
              supportTickets: ticketRows.map((t) => ({ kind: t.kind, category: t.category,
                title: t.title, detail: t.detail, status: t.status,
                staffReply: t.staffReply, at: t.createdAt.toISOString() })),
            },
          };
        }
        if (args.action.startsWith("guild_")) {
          const myGuild = await guildOf(db, account.id);
          if (!myGuild) return { ok: false, message: "Join a guild first." };
          const canManage = myGuild.member.role === "leader" || myGuild.member.role === "officer";
          if (args.action === "guild_meta_set") {
            if (!canManage) return { ok: false, message: "Only the guild leader or officers can set the announcement and rules." };
            eco.guildMeta[String(myGuild.guild.id)] = {
              announcement: (args.announcement ?? "").slice(0, 300),
              rules: (args.rules ?? "").slice(0, 500),
              updatedBy: account.id, updatedAt: Date.now(),
            };
            await saveEcosystem(db, eco);
            await audit(db, account.id, "guild_meta_set", myGuild.guild.name);
            return { ok: true, message: `🏰 ${myGuild.guild.name} announcement and rules updated on the guild directory.` };
          }
          if (args.action === "guild_event_create") {
            if (!canManage) return { ok: false, message: "Only the guild leader or officers can schedule guild events." };
            const title = (args.title ?? "").trim();
            if (title.length < 3) return { ok: false, message: "Give the guild event a title (3+ characters)." };
            const startsAt = args.startsAt ? Date.parse(args.startsAt) : NaN;
            const endsAt = args.endsAt ? Date.parse(args.endsAt) : NaN;
            if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
              return { ok: false, message: "Guild event end must be after its start." };
            }
            if (endsAt < Date.now()) return { ok: false, message: "That guild event is already over — pick a future time." };
            if (startsAt > Date.now() + 90 * 24 * 3600_000) {
              return { ok: false, message: "Guild events can be scheduled up to 90 days ahead." };
            }
            const upcoming = eco.guildEvents.filter((e) => e.guildId === myGuild.guild.id
              && e.status === "scheduled" && e.endsAt >= Date.now()).length;
            if (upcoming >= 10) return { ok: false, message: "Your guild already has 10 upcoming events scheduled." };
            eco.guildEvents.push({
              id: newEcosystemId("gev"), guildId: myGuild.guild.id, title: title.slice(0, 100),
              desc: (args.description ?? "").slice(0, 500), startsAt, endsAt,
              createdBy: account.id, status: "scheduled", rsvps: [account.id], at: Date.now(),
            });
            await saveEcosystem(db, eco);
            await audit(db, account.id, "guild_event_create", `${myGuild.guild.name}: ${title}`);
            return { ok: true, message: `🏰 Guild event scheduled: ${title} (${new Date(startsAt).toLocaleString()}). Members can RSVP in Ecosystem → Guilds.` };
          }
          const event = eco.guildEvents.find((e) => e.id === args.eventId);
          if (!event || event.guildId !== myGuild.guild.id) {
            return { ok: false, message: "That guild event was not found." };
          }
          if (args.action === "guild_event_cancel") {
            if (!canManage && event.createdBy !== account.id) {
              return { ok: false, message: "Only the event creator, leader or officers can cancel it." };
            }
            event.status = "cancelled";
            await saveEcosystem(db, eco);
            await audit(db, account.id, "guild_event_cancel", event.title);
            return { ok: true, message: `Guild event cancelled: ${event.title}.` };
          }
          // guild_event_rsvp (toggle)
          if (event.status !== "scheduled") return { ok: false, message: "That guild event is cancelled." };
          if (event.rsvps.includes(account.id)) {
            event.rsvps = event.rsvps.filter((id) => id !== account.id);
            await saveEcosystem(db, eco);
            return { ok: true, message: `RSVP removed for ${event.title}.` };
          }
          event.rsvps.push(account.id);
          await saveEcosystem(db, eco);
          return { ok: true, message: `✅ RSVP confirmed for ${event.title} (${event.rsvps.length} hero(es) going).` };
        }
        if (args.action.startsWith("creator_")) {
          const growth = await loadGrowth(db);
          const creator = growth.creators[String(account.id)];
          if (!creator || creator.status !== "approved") {
            return { ok: false, message: "Only approved creators can submit showcases and campaigns. Apply in Invite & Rewards → Creator first." };
          }
          if (args.action === "creator_video_submit") {
            const title = (args.title ?? "").trim();
            if (title.length < 3) return { ok: false, message: "Give your gameplay video a title (3+ characters)." };
            const valid = validateVideoUrl(args.videoUrl ?? "");
            if (!valid) {
              return { ok: false, message: "Enter a valid https YouTube, Twitch or X video link. Tracking parameters are stripped before storage." };
            }
            if (eco.creatorVideos.some((v) => v.accountId === account.id
              && v.url === valid.url && v.status !== "rejected")) {
              return { ok: false, message: "That video is already in your showcase queue." };
            }
            if (eco.creatorVideos.filter((v) => v.accountId === account.id
              && v.status === "pending").length >= 5) {
              return { ok: false, message: "You already have 5 videos awaiting staff review." };
            }
            eco.creatorVideos.push({
              id: newEcosystemId("vid"), accountId: account.id, title: title.slice(0, 100),
              url: valid.url, platform: valid.platform, status: "pending",
              at: Date.now(), reviewedBy: null, reviewNote: "",
            });
            await saveEcosystem(db, eco);
            await audit(db, account.id, "creator_video_submit", title);
            return { ok: true, message: "🎬 Video submitted. It appears on your creator profile after staff review — nothing is published automatically." };
          }
          if (args.action === "creator_video_delete") {
            const before = eco.creatorVideos.length;
            eco.creatorVideos = eco.creatorVideos.filter((v) =>
              !(v.id === args.videoId && v.accountId === account.id));
            if (eco.creatorVideos.length === before) return { ok: false, message: "That video was not found in your showcase." };
            await saveEcosystem(db, eco);
            return { ok: true, message: "Video removed from your showcase." };
          }
          if (args.action === "creator_campaign_propose") {
            const title = (args.title ?? "").trim();
            if (title.length < 3) return { ok: false, message: "Give your creator campaign a title (3+ characters)." };
            const startsAt = args.startsAt ? Date.parse(args.startsAt) : Date.now();
            const endsAt = args.endsAt ? Date.parse(args.endsAt) : NaN;
            if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
              return { ok: false, message: "Campaign end must be after its start." };
            }
            if (endsAt < Date.now() || startsAt > Date.now() + 90 * 24 * 3600_000) {
              return { ok: false, message: "Campaigns run within the next 90 days." };
            }
            if (eco.creatorCampaigns.filter((c) => c.accountId === account.id
              && c.status === "pending").length >= 3) {
              return { ok: false, message: "You already have 3 campaigns awaiting staff review." };
            }
            eco.creatorCampaigns.push({
              id: newEcosystemId("cmp"), accountId: account.id, title: title.slice(0, 100),
              desc: (args.description ?? "").slice(0, 500), startsAt, endsAt,
              status: "pending", at: Date.now(), reviewedBy: null,
            });
            await saveEcosystem(db, eco);
            await audit(db, account.id, "creator_campaign_propose", title);
            return { ok: true, message: "📣 Campaign proposed. Staff review it before it appears on the public calendar; disclose sponsorship in your content as agreed." };
          }
          const campaign = eco.creatorCampaigns.find((c) => c.id === args.campaignId
            && c.accountId === account.id);
          if (!campaign) return { ok: false, message: "That campaign was not found." };
          campaign.status = "cancelled";
          await saveEcosystem(db, eco);
          return { ok: true, message: `Campaign cancelled: ${campaign.title}.` };
        }
        if (args.action === "sponsor_apply") {
          const brand = (args.brand ?? "").trim();
          const contact = (args.contact ?? "").trim();
          if (brand.length < 2) return { ok: false, message: "Tell us your brand or organisation name." };
          if (contact.length < 3) return { ok: false, message: "Tell us how the owner can reach you about sponsorship." };
          const website = validateWebsite(args.website ?? "");
          if (website === null) return { ok: false, message: "Website must be a valid https URL (or leave it blank)." };
          if (eco.sponsorApplications.some((a) => a.accountId === account.id
            && a.status === "pending")) {
            return { ok: false, message: "You already have a sponsorship application awaiting review." };
          }
          eco.sponsorApplications.push({
            id: newEcosystemId("spa"), accountId: account.id, brand: brand.slice(0, 80),
            contact: contact.slice(0, 120), website,
            campaignType: args.campaignType ?? "general",
            placement: (args.placement ?? "").slice(0, 80),
            budgetNote: (args.budgetNote ?? "").slice(0, 200),
            message: (args.message ?? "").slice(0, 500),
            status: "pending", at: Date.now(), reviewedBy: null, sponsorId: null,
          });
          await saveEcosystem(db, eco);
          await audit(db, account.id, "sponsor_apply", brand);
          return { ok: true, message: "🤝 Sponsorship application received. Nothing is displayed or charged until the owner approves a written agreement — sponsors never affect gameplay, rewards or rankings." };
        }
        if (args.action.startsWith("cosmetic_")) {
          if (!char) return { ok: false, message: "Create a character first." };
          const swept = await sweepCosmeticListings(db, eco);
          const cfg = await economyConfig(db);
          if (args.action === "cosmetic_list") {
            const cosmeticId = args.cosmeticId ?? "";
            const def = (await mergedCosmetics(db)).find((c) => c.id === cosmeticId);
            if (!def || !char.st.cosmetics.includes(cosmeticId)) {
              if (swept) await saveEcosystem(db, eco);
              return { ok: false, message: "You do not own that cosmetic, so it cannot be listed. Ownership is verified on the server." };
            }
            const provenance = await cosmeticProvenance(db, eco, account.id, cosmeticId);
            const problem = cosmeticTradeProblem(
              { id: def.id, category: def.category, price: def.price,
                earnable: def.earnable, contains: def.contains }, provenance);
            if (problem) {
              if (swept) await saveEcosystem(db, eco);
              return { ok: false, message: problem };
            }
            const price = args.price ?? 0;
            const bounds = cosmeticPriceBounds(def.price);
            if (price < bounds.min || price > bounds.max) {
              if (swept) await saveEcosystem(db, eco);
              return { ok: false, message: `Price must be between ${bounds.min} and ${bounds.max} SNOW GOLD for ${def.name} (store price ${def.price}) — this blocks market manipulation.` };
            }
            if (eco.cosmeticListings.filter((l) => l.status === "active"
              && l.sellerId === account.id).length >= MAX_COSMETIC_LISTINGS) {
              if (swept) await saveEcosystem(db, eco);
              return { ok: false, message: `You already have ${MAX_COSMETIC_LISTINGS} active cosmetic listings.` };
            }
            // Escrow: the cosmetic leaves the seller's collection until it
            // sells, is cancelled, expires or is removed by moderation.
            char.st.cosmetics = char.st.cosmetics.filter((id) => id !== cosmeticId);
            for (const [slot, equipped] of Object.entries(char.st.equippedCosmetics)) {
              if (equipped === cosmeticId) delete char.st.equippedCosmetics[slot];
            }
            eco.cosmeticListings.push({
              id: newEcosystemId("cos"), sellerId: account.id, sellerName: char.st.name,
              cosmeticId, price, at: Date.now(),
              expiresAt: Date.now() + COSMETIC_LISTING_DAYS * 24 * 3600_000,
              status: "active", buyerId: null, buyerName: null, soldAt: null, fee: null,
            });
            await saveChar(db, char);
            await saveEcosystem(db, eco);
            await audit(db, account.id, "cosmetic_list", `${def.name} @ ${price}`);
            const split = feeSplit(price, cfg.feePct);
            return { ok: true, message: `🎀 Listed ${def.icon} ${def.name} for ${price} SNOW GOLD (escrowed for ${COSMETIC_LISTING_DAYS} days). On sale you receive ${split.sellerReceives} after the ${cfg.feePct}% marketplace fee (${split.fee} burned). SNOW GOLD only — no cash-out.` };
          }
          const listing = eco.cosmeticListings.find((l) => l.id === args.listingId);
          if (!listing || listing.status !== "active") {
            if (swept) await saveEcosystem(db, eco);
            return { ok: false, message: "That cosmetic listing is no longer active." };
          }
          const def = (await mergedCosmetics(db)).find((c) => c.id === listing.cosmeticId);
          if (args.action === "cosmetic_cancel") {
            if (listing.sellerId !== account.id) {
              if (swept) await saveEcosystem(db, eco);
              return { ok: false, message: "You can only cancel your own listings." };
            }
            if (!char.st.cosmetics.includes(listing.cosmeticId)) {
              char.st.cosmetics.push(listing.cosmeticId);
            }
            listing.status = "cancelled";
            await saveChar(db, char);
            await saveEcosystem(db, eco);
            return { ok: true, message: `Listing cancelled — ${def?.name ?? listing.cosmeticId} returned to your collection.` };
          }
          // cosmetic_buy
          if (listing.sellerId === account.id) {
            if (swept) await saveEcosystem(db, eco);
            return { ok: false, message: "That is your own listing — cancel it instead." };
          }
          if (char.st.cosmetics.includes(listing.cosmeticId)) {
            if (swept) await saveEcosystem(db, eco);
            return { ok: false, message: `You already own ${def?.name ?? listing.cosmeticId}; cosmetics are one-per-hero.` };
          }
          const seller = await loadChar(db, listing.sellerId);
          if (!seller) {
            if (swept) await saveEcosystem(db, eco);
            return { ok: false, message: "The seller's hero no longer exists. Report the listing and staff will clear it." };
          }
          if (!(await gainGold(db, account.id, char.id, char.st, -listing.price,
            `Cosmetic marketplace: bought ${def?.name ?? listing.cosmeticId} from ${seller.st.name}`))) {
            if (swept) await saveEcosystem(db, eco);
            return { ok: false, message: `You need ${listing.price} SNOW GOLD (have ${char.st.gold}).` };
          }
          const split = feeSplit(listing.price, cfg.feePct);
          char.st.cosmetics.push(listing.cosmeticId);
          bump(char.st, "cosmetic_trade_buy");
          await gainGold(db, listing.sellerId, seller.id, seller.st, split.sellerReceives,
            `Cosmetic marketplace: sold ${def?.name ?? listing.cosmeticId} to ${char.st.name} (fee ${split.fee})`);
          bump(seller.st, "cosmetic_trade_sell");
          listing.status = "sold";
          listing.buyerId = account.id; listing.buyerName = char.st.name;
          listing.soldAt = Date.now(); listing.fee = split.fee;
          await db.insert(schema.marketTransactions).values({
            sellerId: listing.sellerId, buyerId: account.id, itemId: listing.cosmeticId,
            qty: 1, price: listing.price, fee: split.fee, status: "completed",
          });
          await saveChar(db, seller);
          await saveChar(db, char);
          await saveEcosystem(db, eco);
          await audit(db, account.id, "cosmetic_buy",
            `${def?.name ?? listing.cosmeticId} @ ${listing.price} (fee ${split.fee}) from ${seller.st.name}`);
          return { ok: true, message: `🎀 Bought ${def?.icon ?? ""} ${def?.name ?? listing.cosmeticId} from ${seller.st.name} for ${listing.price} SNOW GOLD! Seller received ${split.sellerReceives} after the ${cfg.feePct}% fee (${split.fee} burned). Equip it in Shop → Cosmetics.` };
        }
        // market_report
        const kind = args.reportKind ?? "item";
        const listingId = (args.listingId ?? "").trim();
        if (!listingId) return { ok: false, message: "Pick a listing to report." };
        if (kind === "item") {
          const rows = await db.select().from(schema.listings)
            .where(eq(schema.listings.id, Number(listingId) || -1)).limit(1);
          if (!rows[0]) return { ok: false, message: "That item listing no longer exists." };
          if (rows[0].accountId === account.id) return { ok: false, message: "You cannot report your own listing — cancel it instead." };
        } else {
          const listing = eco.cosmeticListings.find((l) => l.id === listingId
            && l.status === "active");
          if (!listing) return { ok: false, message: "That cosmetic listing is no longer active." };
          if (listing.sellerId === account.id) return { ok: false, message: "You cannot report your own listing — cancel it instead." };
        }
        if (eco.marketReports.some((r) => r.reporterId === account.id
          && r.kind === kind && r.listingId === listingId && r.status === "open")) {
          return { ok: false, message: "You already reported that listing. Staff will review it." };
        }
        eco.marketReports.push({
          id: newEcosystemId("mrp"), reporterId: account.id, kind, listingId,
          reason: args.reason ?? "other", detail: (args.detail ?? "").slice(0, 300),
          status: "open", at: Date.now(), resolvedBy: null,
        });
        await saveEcosystem(db, eco);
        await audit(db, account.id, "market_report", `${kind} listing ${listingId}: ${args.reason ?? "other"}`);
        return { ok: true, message: "Listing reported to staff moderation. Thank you — reports never punish automatically; staff review the evidence first." };
      });
    },
  }),

  admin: defineAction({
    description: "Staff-only command center and live-operations platform (Super Admin, Game Administrator, Moderator, Economy Manager, Event Manager, Support Agent) with least-privilege permissions enforced server-side: live dashboard (online players, sessions, registrations, server/database health, API response times, error monitoring), economy control with source/sink analytics, event management (seasonal campaigns, boss competitions, guild tournaments, daily/weekly challenges), player support triage, anti-cheat risk alerts with evidence, two-person approval for sensitive actions, config snapshots with safe rollback, business intelligence, daily/weekly operations reports, backups, roles and CSV/JSON exports. Destructive actions require explicit confirmation, balances never change without a ledger entry, and every action is audit-logged. Passwords, recovery codes and session tokens are never exposed.",
    request: z.object({
      ...auth,
      action: z.enum(["overview", "player_detail", "toggle_event", "reset_character", "grant_gold", "grant_item",
        "set_role", "set_disabled", "export_backup", "mute_player", "unmute_player", "delete_message",
        "set_fee", "set_reward_pct", "set_npc_pct", "set_npc_limits", "set_reward_cap",
        "sponsor_add", "sponsor_update", "sponsor_delete", "sponsor_payment_add",
        "reverse_purchase", "reverse_market", "export_financial", "export_report",
        "set_spawn", "set_difficulty", "maintenance_toggle", "npc_config",
        "quest_create", "quest_update", "quest_override", "achievement_override",
        "custom_event_create", "custom_event_update", "custom_event_delete",
        "cosmetic_create", "cosmetic_update",
        "report_resolve", "report_dismiss", "note_add",
        "backup_create", "backup_verify", "backup_restore_test", "backup_config",
        "beta_set_mode", "beta_invite_create", "beta_invite_revoke", "beta_announcement", "ticket_reply",
        "membership_grant", "membership_revoke", "membership_cancel_admin",
        "season_premium_grant", "season_premium_revoke",
        "expense_add", "expense_delete", "launch_approval_update",
        "announcement_create", "announcement_update", "announcement_delete",
        "invite_request_update", "referral_review",
        "creator_review", "creator_payout_approve",
        "ad_spend_add", "ad_spend_delete",
        "social_draft_generate", "social_draft_update",
        "launch_content_update", "launch_event_update", "launch_link_update",
        "launch_checklist_update",
        "alert_ack", "approval_decide", "two_person_toggle",
        "config_snapshot_create", "config_snapshot_restore",
        "ops_report_generate", "ticket_meta_update",
        "integrity_check",
        "ecosystem_video_review", "ecosystem_campaign_review",
        "ecosystem_sponsor_application_review", "ecosystem_sponsor_link",
        "ecosystem_market_report_resolve", "ecosystem_listing_remove"]),
      eventId: z.string().max(60).optional(),
      messageId: z.number().int().optional(),
      minutes: z.number().int().min(1).max(10080).optional(),
      targetAccountId: z.number().int().optional(),
      amount: z.number().int().min(0).max(100000).optional(),
      item: z.string().max(60).optional(),
      role: z.enum(["player", "super_admin", "game_admin", "moderator", "economy_manager", "event_manager", "support_agent"]).optional(),
      disabled: z.boolean().optional(),
      sponsorId: z.number().int().optional(),
      purchaseId: z.number().int().optional(),
      transactionId: z.number().int().optional(),
      brand: z.string().trim().max(80).optional(),
      contact: z.string().trim().max(120).optional(),
      valueNote: z.string().trim().max(200).optional(),
      notes: z.string().trim().max(500).optional(),
      sponsorStatus: z.enum(["prospect", "active", "ended"]).optional(),
      confirm: z.string().max(20).optional(),
      search: z.string().trim().max(60).optional(),
      questId: z.string().max(60).optional(),
      achievementId: z.string().max(60).optional(),
      cosmeticId: z.string().max(60).optional(),
      customEventId: z.string().max(60).optional(),
      name: z.string().trim().max(80).optional(),
      description: z.string().trim().max(500).optional(),
      counter: z.string().trim().max(60).optional(),
      target: z.number().int().min(1).max(100000).optional(),
      xp: z.number().int().min(0).max(100000).optional(),
      skill: z.string().trim().max(30).optional(),
      region: z.string().trim().max(30).optional(),
      category: z.string().trim().max(40).optional(),
      icon: z.string().trim().max(8).optional(),
      rules: z.string().trim().max(500).optional(),
      startsAt: z.string().max(40).optional(),
      endsAt: z.string().max(40).optional(),
      active: z.boolean().optional(),
      priceGold: z.number().int().min(0).max(1000000).optional(),
      reportId: z.number().int().optional(),
      resolution: z.string().trim().max(500).optional(),
      amountMinor: z.number().int().min(1).max(100000000).optional(),
      currency: z.string().trim().max(8).optional(),
      reference: z.string().trim().max(200).optional(),
      backupId: z.number().int().optional(),
      reportType: z.enum(["daily_players", "weekly_activity", "monthly_economy", "events", "marketplace", "security", "revenue", "sponsors", "players", "ledger"]).optional(),
      format: z.enum(["csv", "json"]).optional(),
      npcId: z.string().max(60).optional(),
      line: z.string().trim().max(300).optional(),
      enabled: z.boolean().optional(),
      schedule: z.enum(["off", "daily", "weekly"]).optional(),
      betaMode: z.enum(["invite", "open", "closed"]).optional(),
      inviteId: z.number().int().optional(),
      maxUses: z.number().int().min(1).max(1000).optional(),
      expiresDays: z.number().int().min(1).max(365).optional(),
      ticketId: z.number().int().optional(),
      ticketStatus: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
      reply: z.string().trim().max(2000).optional(),
      retentionDays: z.number().int().min(1).max(3650).optional(),
      planId: z.string().max(60).optional(),
      days: z.number().int().min(1).max(3650).optional(),
      agreementApproved: z.boolean().optional(),
      campaignType: z.enum(["seasonal_event", "brand_placement", "community_competition", "cosmetic_collection", "general"]).optional(),
      placement: z.string().trim().max(80).optional(),
      expenseId: z.string().max(60).optional(),
      approvalItem: z.enum(["legal_review", "tax_review", "business_setup", "provider_selected",
        "prices_set", "refund_policy", "owner_signoff"]).optional(),
      approvalDone: z.boolean().optional(),
      expenseCategory: z.string().trim().max(60).optional(),
      announcementId: z.string().max(60).optional(),
      title: z.string().trim().max(120).optional(),
      body: z.string().trim().max(600).optional(),
      inviteRequestId: z.string().max(60).optional(),
      requestStatus: z.enum(["pending", "invited", "declined", "deleted"]).optional(),
      referredAccountId: z.number().int().optional(),
      decision: z.enum(["clear", "confirm", "approved", "rejected", "suspended"]).optional(),
      draftId: z.string().max(60).optional(),
      draftKind: z.string().trim().max(40).optional(),
      draftStatus: z.enum(["draft", "approved", "discarded"]).optional(),
      campaign: z.string().trim().max(80).optional(),
      contentId: z.string().max(60).optional(),
      launchEventId: z.string().max(60).optional(),
      linkKind: z.string().trim().max(20).optional(),
      linkUrl: z.string().trim().max(300).optional(),
      checklistId: z.string().max(60).optional(),
      alertKey: z.string().max(160).optional(),
      approvalId: z.string().max(60).optional(),
      snapshotId: z.string().max(60).optional(),
      reportKind: z.enum(["daily", "weekly"]).optional(),
      priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
      assigneeId: z.number().int().min(0).optional(),
      eventKind: z.enum(EVENT_KINDS).optional(),
      rewardBadge: z.string().max(60).optional(),
      rewardCosmetic: z.string().max(60).optional(),
      ecosystemId: z.string().max(60).optional(),
      listingKind: z.enum(["item", "cosmetic"]).optional(),
    }),
    response: z.object({
      ok: z.boolean(), message: z.string(), state: z.any().nullable(),
      sessionToken: z.string().nullable().optional(),
      recoveryCode: z.string().nullable().optional(),
      admin: z.any().nullable(),
    }),
    async handler(ctx, args) {
      // Permission required per sub-action (least privilege, server-enforced).
      const ACTION_PERMISSION: Record<string, string> = {
        overview: "overview", player_detail: "player_detail",
        toggle_event: "events_manage", delete_message: "chat_moderate",
        reset_character: "reset_character", grant_gold: "grant", grant_item: "grant",
        set_role: "roles_manage", set_disabled: "suspend",
        mute_player: "moderate", unmute_player: "moderate", note_add: "reports_manage",
        export_backup: "backup", backup_create: "backup", backup_verify: "backup",
        backup_restore_test: "backup", backup_config: "backup",
        export_financial: "export", export_report: "export",
        set_fee: "economy_config", set_reward_pct: "economy_config", set_npc_pct: "economy_config",
        set_npc_limits: "economy_config", set_reward_cap: "economy_config",
        sponsor_add: "sponsors_manage", sponsor_update: "sponsors_manage",
        sponsor_delete: "sponsors_manage", sponsor_payment_add: "sponsors_manage",
        reverse_purchase: "reverse", reverse_market: "reverse",
        set_spawn: "world_config", set_difficulty: "world_config", npc_config: "world_config",
        maintenance_toggle: "maintenance",
        quest_create: "quests_manage", quest_update: "quests_manage",
        quest_override: "quests_manage", achievement_override: "quests_manage",
        custom_event_create: "events_manage", custom_event_update: "events_manage",
        custom_event_delete: "events_manage",
        cosmetic_create: "cosmetics_manage", cosmetic_update: "cosmetics_manage",
        report_resolve: "reports_manage", report_dismiss: "reports_manage",
        integrity_check: "security_view",
        beta_set_mode: "beta_manage", beta_invite_create: "beta_manage",
        beta_invite_revoke: "beta_manage", beta_announcement: "beta_manage",
        ticket_reply: "tickets_manage",
        membership_grant: "commercial_manage", membership_revoke: "commercial_manage",
        membership_cancel_admin: "commercial_manage",
        season_premium_grant: "commercial_manage", season_premium_revoke: "commercial_manage",
        expense_add: "commercial_manage", expense_delete: "commercial_manage",
        launch_approval_update: "launch_approve",
        announcement_create: "growth_manage", announcement_update: "growth_manage",
        announcement_delete: "growth_manage", invite_request_update: "growth_manage",
        referral_review: "referral_review",
        creator_review: "creator_manage", creator_payout_approve: "creator_manage",
        ad_spend_add: "growth_manage", ad_spend_delete: "growth_manage",
        social_draft_generate: "growth_manage", social_draft_update: "growth_manage",
        launch_content_update: "growth_manage", launch_event_update: "growth_manage",
        launch_link_update: "growth_manage", launch_checklist_update: "growth_manage",
        alert_ack: "alert_ack", approval_decide: "approvals_decide",
        two_person_toggle: "roles_manage",
        config_snapshot_create: "config_rollback",
        config_snapshot_restore: "config_rollback",
        ops_report_generate: "ops_reports", ticket_meta_update: "tickets_manage",
        ecosystem_video_review: "creator_manage",
        ecosystem_campaign_review: "creator_manage",
        ecosystem_sponsor_application_review: "sponsors_manage",
        ecosystem_sponsor_link: "sponsors_manage",
        ecosystem_market_report_resolve: "reports_manage",
        ecosystem_listing_remove: "reports_manage",
      };
      const DESTRUCTIVE = new Set(["reset_character", "sponsor_delete", "custom_event_delete",
        "reverse_purchase", "reverse_market", "sponsor_payment_add",
        "config_snapshot_restore", "ecosystem_listing_remove"]);
      let extra: Record<string, unknown> = {};
      const buildBackup = async (db: Db) => {
        const accountRows = await db.select().from(schema.accounts).orderBy(asc(schema.accounts.id));
        const charRows = await db.select().from(schema.characters);
        const allLedger = await db.select().from(schema.ledger);
        const auditRows = await db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.id)).limit(200);
        return {
          exportedAt: new Date().toISOString(),
          format: "christmas-kingdom-backup-v2",
          note: "Christmas Kingdom backup. Password/recovery/session hashes are never exported; players re-register or use recovery codes after a restore.",
          accounts: accountRows.map((a) => ({
            id: a.id, username: a.username, role: staffRole(a) ?? a.role, disabled: a.disabled === 1,
            createdAt: a.createdAt.toISOString(), lastLoginAt: a.lastLoginAt?.toISOString() ?? null,
            termsAcceptedAt: a.termsAcceptedAt?.toISOString() ?? null,
          })),
          characters: charRows.map((c) => ({
            id: c.id, accountId: c.accountId, name: c.name, version: c.version,
            state: JSON.parse(c.state) as unknown,
            createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString(),
          })),
          ledger: allLedger.map((l) => ({
            id: l.id, accountId: l.accountId, characterId: l.characterId, kind: l.kind,
            amount: l.amount, balanceAfter: l.balanceAfter, note: l.note, at: l.createdAt.toISOString(),
          })),
          listings: (await db.select().from(schema.listings)).map((l) => ({
            id: l.id, accountId: l.accountId, sellerName: l.sellerName, itemId: l.itemId,
            qty: l.qty, price: l.price, at: l.createdAt.toISOString(),
          })),
          settings: await db.select().from(schema.settings),
          guilds: await db.select().from(schema.guilds),
          guildMembers: await db.select().from(schema.guildMembers),
          workshopProjects: await db.select().from(schema.workshopProjects),
          workshopContributions: await db.select().from(schema.workshopContributions),
          arenaMatches: await db.select().from(schema.arenaMatches),
          bossEncounters: await db.select().from(schema.bossEncounters),
          rewardClaims: await db.select().from(schema.rewardClaims),
          purchases: await db.select().from(schema.purchases),
          marketTransactions: await db.select().from(schema.marketTransactions),
          communityGoals: await db.select().from(schema.communityGoals),
          communityContributions: await db.select().from(schema.communityContributions),
          sponsorships: await db.select().from(schema.sponsorships),
          sponsorPayments: await db.select().from(schema.sponsorPayments),
          customQuests: await db.select().from(schema.customQuests),
          customEvents: await db.select().from(schema.customEvents),
          customCosmetics: await db.select().from(schema.customCosmetics),
          playerReports: await db.select().from(schema.playerReports),
          // Phase 8 beta/support + social tables. Invite code hashes are
          // credential hashes and are excluded like password hashes; staff
          // re-issue invites after a restore.
          betaInvites: (await db.select().from(schema.betaInvites)).map((i) => ({
            id: i.id, label: i.label, maxUses: i.maxUses, uses: i.uses,
            expiresAt: i.expiresAt?.toISOString() ?? null, revoked: i.revoked === 1,
            createdBy: i.createdBy, createdAt: i.createdAt.toISOString(),
          })),
          supportTickets: await db.select().from(schema.supportTickets),
          friendships: await db.select().from(schema.friendships),
          blocks: await db.select().from(schema.blocks),
          chatMutes: await db.select().from(schema.chatMutes),
          parties: await db.select().from(schema.parties),
          partyMembers: await db.select().from(schema.partyMembers),
          partyInvites: await db.select().from(schema.partyInvites),
          guildInvites: await db.select().from(schema.guildInvites),
          bossDamage: await db.select().from(schema.bossDamage),
          securityEvents: await db.select().from(schema.securityEvents),
          sponsorImpressions: await db.select().from(schema.sponsorImpressions),
          chatLog: await db.select().from(schema.chatLog),
          audit: auditRows.map((a) => ({ id: a.id, accountId: a.accountId, targetAccountId: a.targetAccountId, action: a.action, detail: a.detail, at: a.createdAt.toISOString() })),
        };
      };
      const out = await guard(ctx, args, "admin", async (db, account) => {
        const role = staffRole(account);
        const permission = ACTION_PERMISSION[args.action] ?? "overview";
        if (!can(role, permission)) {
          await audit(db, account.id, "admin_denied", `${account.username} (${role ?? "player"}) tried ${args.action} without ${permission}`);
          await securityEvent(db, account.id, "admin_denied", `${account.username} (${role ?? "player"}) tried ${args.action}`);
          return { ok: false, adminDenied: true, message: `Your role (${role ?? "player"}) cannot do that. This attempt was logged.` };
        }
        const needsConfirm = DESTRUCTIVE.has(args.action)
          || (args.action === "set_disabled" && args.disabled === true)
          || (args.action === "set_role")
          || (args.action === "grant_gold" && (args.amount ?? 0) > 1000)
          || (args.action === "grant_item" && ((args.amount ?? 1) > 5
            || (ITEMS[args.item ?? ""]?.sell ?? 0) * (args.amount ?? 1) > 1000))
          || (args.action === "maintenance_toggle" && args.enabled === true)
          || (args.action === "beta_set_mode" && args.betaMode === "open");
        if (needsConfirm && args.confirm !== "CONFIRM") {
          return { ok: false, message: "Confirmation required: this is a destructive or sensitive action. Confirm it in the panel to proceed." };
        }
        const targetAccount = async () => {
          const rows = await db.select().from(schema.accounts)
            .where(eq(schema.accounts.id, args.targetAccountId ?? -1)).limit(1);
          return rows[0] ?? null;
        };

        // ---- Live Operations: two-person approval for sensitive actions ----
        // When the control is on AND at least two staff accounts exist, a
        // sensitive action is stored as a pending approval instead of
        // executing. A second staff member (never the requester) approves;
        // the approved request then executes once with its approvalId, with
        // the exact stored arguments verified by hash. A sole staff operator
        // is never deadlocked: the action proceeds and the bypass is audited.
        if (isSensitiveAdminAction(args.action, args as Record<string, unknown>)) {
          const liveops = await loadLiveOps(db);
          const staffRows = (await db.select().from(schema.accounts))
            .filter((a) => staffRole(a) !== null);
          if (liveops.twoPersonApproval && staffRows.length >= 2) {
            const storedArgs = storableApprovalArgs(args as Record<string, unknown>);
            const argsHash = await sha256Hex(stableStringify(storedArgs));
            if (args.approvalId) {
              const req = liveops.approvals.find((a) => a.id === args.approvalId);
              if (!req || req.status !== "approved") {
                return { ok: false, message: "That approval is not in an approved state. Check Live Ops → Approvals." };
              }
              if (req.expiresAt < Date.now()) {
                req.status = "expired";
                await saveLiveOps(db, liveops);
                return { ok: false, message: "That approval has expired. Request it again." };
              }
              if (req.argsHash !== argsHash || req.action !== args.action) {
                await audit(db, account.id, "admin_approval_mismatch",
                  `${args.action} arguments differ from approved request ${req.id}`);
                await securityEvent(db, account.id, "admin_denied",
                  `${account.username} tried to execute ${args.action} with arguments differing from approval ${req.id}`);
                return { ok: false, adminDenied: true, message: "The action arguments do not match the approved request. This attempt was logged." };
              }
              req.status = "executed";
              req.executedAt = Date.now();
              req.executedBy = account.id;
              await saveLiveOps(db, liveops);
              await audit(db, account.id, "admin_approval_execute",
                `${req.summary} (requested by ${req.requestedByName}, approved by ${req.decidedByName ?? "?"})`);
              // Fall through and execute the action below.
            } else {
              const existing = liveops.approvals.find((a) =>
                a.status === "pending" && a.argsHash === argsHash
                && a.requestedBy === account.id);
              if (existing) {
                return { ok: true, message: `Already awaiting a second staff member: “${existing.summary}” (approval ${existing.id}). It executes from Live Ops → Approvals once approved.` };
              }
              const target = args.targetAccountId ? await targetAccount() : null;
              const summary = approvalSummary(
                args.action, args as Record<string, unknown>, target?.username ?? null);
              const req = {
                id: `appr_${randomHex(6)}`, action: args.action,
                args: storedArgs, argsHash, summary,
                requestedBy: account.id, requestedByName: account.username,
                at: Date.now(), expiresAt: Date.now() + 72 * 3600_000,
                status: "pending" as const, decidedBy: null, decidedByName: null,
                decidedAt: null, decisionNote: "", executedAt: null, executedBy: null,
              };
              liveops.approvals.push(req);
              await saveLiveOps(db, liveops);
              await audit(db, account.id, "admin_approval_request", summary, args.targetAccountId ?? null);
              return { ok: true, message: `Two-person approval required: “${summary}” is pending. A second staff member approves it in Live Ops → Approvals, then it can execute (expires in 72h). Nothing has changed yet.` };
            }
          } else if (liveops.twoPersonApproval && staffRows.length < 2) {
            await audit(db, account.id, "admin_two_person_bypass",
              `${args.action} executed without second approval: only one staff account exists`);
          }
        }

        // ---- Ecosystem 2.0 staff moderation (all audit-logged) ----
        if (args.action.startsWith("ecosystem_")) {
          const eco = await loadEcosystem(db);
          if (args.action === "ecosystem_video_review") {
            const video = eco.creatorVideos.find((v) => v.id === args.ecosystemId);
            if (!video || video.status !== "pending") {
              return { ok: false, message: "That video is not awaiting review." };
            }
            if (args.decision !== "approved" && args.decision !== "rejected") {
              return { ok: false, message: "Decision must be approved or rejected." };
            }
            video.status = args.decision;
            video.reviewedBy = account.id;
            video.reviewNote = (args.resolution ?? "").slice(0, 300);
            await saveEcosystem(db, eco);
            await audit(db, account.id, "admin_ecosystem_video_review",
              `${video.title} -> ${video.status}`, video.accountId);
            return { ok: true, message: video.status === "approved"
              ? `Video approved and now on the creator profile: ${video.title}.`
              : `Video rejected: ${video.title}. The creator sees your note.` };
          }
          if (args.action === "ecosystem_campaign_review") {
            const campaign = eco.creatorCampaigns.find((c) => c.id === args.ecosystemId);
            if (!campaign || campaign.status !== "pending") {
              return { ok: false, message: "That campaign is not awaiting review." };
            }
            if (args.decision !== "approved" && args.decision !== "rejected") {
              return { ok: false, message: "Decision must be approved or rejected." };
            }
            campaign.status = args.decision;
            campaign.reviewedBy = account.id;
            await saveEcosystem(db, eco);
            await audit(db, account.id, "admin_ecosystem_campaign_review",
              `${campaign.title} -> ${campaign.status}`, campaign.accountId);
            return { ok: true, message: campaign.status === "approved"
              ? `Campaign approved and on the public calendar: ${campaign.title}.`
              : `Campaign rejected: ${campaign.title}.` };
          }
          if (args.action === "ecosystem_sponsor_application_review") {
            const application = eco.sponsorApplications.find((a) => a.id === args.ecosystemId);
            if (!application || application.status !== "pending") {
              return { ok: false, message: "That sponsorship application is not awaiting review." };
            }
            if (args.decision !== "approved" && args.decision !== "rejected") {
              return { ok: false, message: "Decision must be approved or rejected." };
            }
            application.status = args.decision;
            application.reviewedBy = account.id;
            if (args.decision === "approved") {
              // Approval creates a PROSPECT sponsor record only. Display
              // still requires an approved agreement flag, active status
              // and campaign window set in Admin → Sponsors.
              const inserted = await db.insert(schema.sponsorships).values({
                brand: application.brand, contact: application.contact,
                status: "prospect",
                valueNote: application.budgetNote,
                notes: encodeSponsorMeta({
                  agreementApproved: false,
                  campaignType: (["seasonal_event", "brand_placement", "community_competition", "cosmetic_collection", "general"]
                    .includes(application.campaignType)
                    ? application.campaignType : "general") as SponsorCampaignType,
                  placement: application.placement,
                  text: application.message.slice(0, 500),
                }),
              }).returning({ id: schema.sponsorships.id });
              application.sponsorId = inserted[0]?.id ?? null;
              if (application.sponsorId !== null) {
                eco.sponsorLinks[String(application.sponsorId)] = application.accountId;
              }
            }
            await saveEcosystem(db, eco);
            await audit(db, account.id, "admin_ecosystem_sponsor_application",
              `${application.brand} -> ${application.status}`, application.accountId);
            return { ok: true, message: args.decision === "approved"
              ? `Sponsorship application approved: ${application.brand} is now a prospect sponsor and the applicant can see their sponsor dashboard. Nothing displays until you approve the agreement, activate it and set the campaign window in Admin → Sponsors.`
              : `Sponsorship application rejected: ${application.brand}.` };
          }
          if (args.action === "ecosystem_sponsor_link") {
            const sponsorId = args.sponsorId ?? -1;
            const sponsorRows = await db.select().from(schema.sponsorships)
              .where(eq(schema.sponsorships.id, sponsorId)).limit(1);
            if (!sponsorRows[0]) return { ok: false, message: "Sponsor not found." };
            if (args.targetAccountId === 0) {
              delete eco.sponsorLinks[String(sponsorId)];
              await saveEcosystem(db, eco);
              await audit(db, account.id, "admin_ecosystem_sponsor_unlink", sponsorRows[0].brand);
              return { ok: true, message: `Sponsor dashboard access removed for ${sponsorRows[0].brand}.` };
            }
            const target = await targetAccount();
            if (!target) return { ok: false, message: "Pick the account that may view this sponsor dashboard." };
            eco.sponsorLinks[String(sponsorId)] = target.id;
            await saveEcosystem(db, eco);
            await audit(db, account.id, "admin_ecosystem_sponsor_link",
              `${sponsorRows[0].brand} -> ${target.username}`, target.id);
            return { ok: true, message: `${target.username} can now view the ${sponsorRows[0].brand} sponsor dashboard (own campaign reporting only).` };
          }
          if (args.action === "ecosystem_market_report_resolve") {
            const report = eco.marketReports.find((r) => r.id === args.ecosystemId);
            if (!report || report.status !== "open") {
              return { ok: false, message: "That market report is not open." };
            }
            report.status = args.decision === "rejected" ? "dismissed" : "resolved";
            report.resolvedBy = account.id;
            await saveEcosystem(db, eco);
            await audit(db, account.id, "admin_ecosystem_market_report",
              `${report.kind} listing ${report.listingId} -> ${report.status}`, report.reporterId);
            return { ok: true, message: `Market report ${report.status}. Removing a listing is a separate confirmed action.` };
          }
          // ecosystem_listing_remove (confirmed destructive)
          if (args.listingKind === "cosmetic") {
            const listing = eco.cosmeticListings.find((l) => l.id === args.ecosystemId
              && l.status === "active");
            if (!listing) return { ok: false, message: "That cosmetic listing is no longer active." };
            const seller = await loadChar(db, listing.sellerId);
            if (seller && !seller.st.cosmetics.includes(listing.cosmeticId)) {
              seller.st.cosmetics.push(listing.cosmeticId);
              await saveChar(db, seller);
            }
            listing.status = "removed";
            for (const r of eco.marketReports) {
              if (r.kind === "cosmetic" && r.listingId === listing.id && r.status === "open") {
                r.status = "resolved"; r.resolvedBy = account.id;
              }
            }
            await saveEcosystem(db, eco);
            await audit(db, account.id, "admin_ecosystem_listing_remove",
              `cosmetic ${listing.cosmeticId} from ${listing.sellerName} returned to seller`,
              listing.sellerId);
            await securityEvent(db, listing.sellerId, "listing_removed",
              `Cosmetic listing ${listing.cosmeticId} removed by staff and returned`);
            return { ok: true, message: `Cosmetic listing removed and returned to ${listing.sellerName}. Open reports on it are resolved.` };
          }
          const itemListingId = Number(args.ecosystemId) || -1;
          const rows = await db.select().from(schema.listings)
            .where(eq(schema.listings.id, itemListingId)).limit(1);
          const itemListing = rows[0];
          if (!itemListing) return { ok: false, message: "That item listing no longer exists." };
          if (itemListing.accountId !== null) {
            const seller = await loadChar(db, itemListing.accountId);
            if (seller) {
              give(seller.st, itemListing.itemId, itemListing.qty);
              await saveChar(db, seller);
            }
          }
          await db.delete(schema.listings).where(eq(schema.listings.id, itemListing.id));
          for (const r of eco.marketReports) {
            if (r.kind === "item" && r.listingId === String(itemListing.id) && r.status === "open") {
              r.status = "resolved"; r.resolvedBy = account.id;
            }
          }
          await saveEcosystem(db, eco);
          await audit(db, account.id, "admin_ecosystem_listing_remove",
            `item ${itemListing.qty}x ${itemListing.itemId} returned to seller`,
            itemListing.accountId);
          return { ok: true, message: "Item listing removed and returned to the seller. Open reports on it are resolved." };
        }

        // ---- Live Operations staff actions (all audit-logged) ----
        if (args.action === "alert_ack") {
          if (!args.alertKey) return { ok: false, message: "Pick an alert to acknowledge." };
          const liveops = await loadLiveOps(db);
          liveops.alertAcks[args.alertKey] = {
            by: account.id, byName: account.username, at: Date.now(),
            note: (args.notes ?? "").slice(0, 300),
          };
          await saveLiveOps(db, liveops);
          await audit(db, account.id, "admin_alert_ack",
            `${args.alertKey}${args.notes ? `: ${args.notes}` : ""}`);
          return { ok: true, message: "Alert acknowledged. It stays in the evidence history; acknowledging never punishes a player." };
        }
        if (args.action === "approval_decide") {
          const liveops = await loadLiveOps(db);
          const req = liveops.approvals.find((a) => a.id === args.approvalId);
          if (!req) return { ok: false, message: "Approval request not found." };
          if (req.status !== "pending") {
            return { ok: false, message: `That request is already ${req.status}.` };
          }
          if (req.expiresAt < Date.now()) {
            req.status = "expired";
            await saveLiveOps(db, liveops);
            return { ok: false, message: "That approval request has expired." };
          }
          if (req.requestedBy === account.id) {
            return { ok: false, message: "Two-person approval: you cannot approve your own request. Another staff member must decide." };
          }
          if (args.decision !== "approved" && args.decision !== "rejected") {
            return { ok: false, message: "Decision must be approved or rejected." };
          }
          // The decider must also hold the permission for the underlying action.
          const needed = ACTION_PERMISSION[req.action] ?? "overview";
          if (!can(role, needed)) {
            await audit(db, account.id, "admin_denied",
              `${account.username} (${role}) tried to decide ${req.action} approval without ${needed}`);
            return { ok: false, adminDenied: true, message: `Your role cannot decide ${req.action} approvals (needs ${needed}). This attempt was logged.` };
          }
          req.status = args.decision;
          req.decidedBy = account.id;
          req.decidedByName = account.username;
          req.decidedAt = Date.now();
          req.decisionNote = (args.notes ?? "").slice(0, 300);
          await saveLiveOps(db, liveops);
          await audit(db, account.id, `admin_approval_${args.decision}`,
            `${req.summary} (requested by ${req.requestedByName})${args.notes ? `: ${args.notes}` : ""}`);
          await securityEvent(db, account.id, "approval_decision",
            `${account.username} ${args.decision} approval: ${req.summary}`);
          return { ok: true, message: args.decision === "approved"
            ? `Approved: “${req.summary}”. It can now execute once from Live Ops → Approvals.`
            : `Rejected: “${req.summary}”. Nothing was executed.` };
        }
        if (args.action === "two_person_toggle") {
          if (args.enabled === undefined) return { ok: false, message: "Choose on or off." };
          const liveops = await loadLiveOps(db);
          liveops.twoPersonApproval = args.enabled;
          await saveLiveOps(db, liveops);
          await audit(db, account.id, "admin_two_person_toggle", args.enabled ? "ON" : "OFF");
          await securityEvent(db, account.id, "two_person_toggle",
            `Two-person approval switched ${args.enabled ? "ON" : "OFF"} by ${account.username}`);
          return { ok: true, message: args.enabled
            ? "Two-person approval ON. It activates for sensitive actions when at least two staff accounts exist."
            : "Two-person approval OFF. Sensitive actions execute immediately (still confirmed and audit-logged)." };
        }
        if (args.action === "config_snapshot_create") {
          const liveops = await loadLiveOps(db);
          const settings: Record<string, string> = {};
          for (const key of SNAPSHOT_SETTING_KEYS) {
            const value = await getSetting(db, key);
            if (value !== null) settings[key] = value;
          }
          const snapshot = {
            id: `snap_${randomHex(6)}`,
            label: (args.name ?? args.notes ?? "Config snapshot").slice(0, 80),
            at: Date.now(), by: account.id, byName: account.username, settings,
          };
          liveops.configSnapshots.push(snapshot);
          await saveLiveOps(db, liveops);
          await audit(db, account.id, "admin_config_snapshot_create",
            `${snapshot.label} (${Object.keys(settings).length} settings)`);
          return { ok: true, message: `Config snapshot saved: “${snapshot.label}” (${Object.keys(settings).length} settings). Restore it any time from Live Ops — player data is never touched.` };
        }
        if (args.action === "config_snapshot_restore") {
          const liveops = await loadLiveOps(db);
          const snapshot = liveops.configSnapshots.find((s) => s.id === args.snapshotId);
          if (!snapshot) return { ok: false, message: "Config snapshot not found." };
          const restored: string[] = [];
          for (const [key, value] of Object.entries(snapshot.settings)) {
            if (!(SNAPSHOT_SETTING_KEYS as readonly string[]).includes(key)) continue;
            await setSetting(db, key, value);
            restored.push(key);
          }
          await audit(db, account.id, "admin_config_snapshot_restore",
            `${snapshot.label} (${restored.join(", ")})`);
          await securityEvent(db, account.id, "config_rollback",
            `${account.username} restored config snapshot “${snapshot.label}”`);
          return { ok: true, message: `Config rolled back to “${snapshot.label}” (${restored.length} settings restored). Settings not in the snapshot are unchanged; player data was not touched.` };
        }
        if (args.action === "ops_report_generate") {
          const kind = args.reportKind ?? "daily";
          const liveops = await loadLiveOps(db);
          const text = await generateOpsReport(db, kind, account.username);
          liveops.reports.push({ kind, at: Date.now(), generatedBy: account.username, text });
          await saveLiveOps(db, liveops);
          extra = {
            exportPayload: {
              filename: `christmas-kingdom-${kind}-ops-report-${new Date().toISOString().slice(0, 10)}.md`,
              mime: "text/markdown", content: text,
            },
          };
          await audit(db, account.id, "admin_ops_report_generate", kind);
          return { ok: true, message: `${kind === "daily" ? "Daily" : "Weekly"} operations report generated from verified records and downloaded as Markdown.` };
        }
        if (args.action === "ticket_meta_update") {
          const rows = await db.select().from(schema.supportTickets)
            .where(eq(schema.supportTickets.id, args.ticketId ?? -1)).limit(1);
          const ticket = rows[0];
          if (!ticket) return { ok: false, message: "Ticket not found." };
          const liveops = await loadLiveOps(db);
          const meta = liveops.ticketMeta[String(ticket.id)]
            ?? { priority: null, assigneeId: null, internalNotes: [] };
          if (args.priority) meta.priority = args.priority as TicketPriority;
          if (args.assigneeId !== undefined) {
            if (args.assigneeId === 0) meta.assigneeId = null;
            else {
              const assigneeRows = await db.select().from(schema.accounts)
                .where(eq(schema.accounts.id, args.assigneeId)).limit(1);
              if (!assigneeRows[0] || !staffRole(assigneeRows[0])) {
                return { ok: false, message: "Assignee must be a staff account." };
              }
              meta.assigneeId = args.assigneeId;
            }
          }
          let noteAdded = false;
          if (args.notes?.trim()) {
            meta.internalNotes.push({
              by: account.id, byName: account.username, at: Date.now(),
              text: args.notes.trim().slice(0, 500),
            });
            noteAdded = true;
          }
          liveops.ticketMeta[String(ticket.id)] = meta;
          await saveLiveOps(db, liveops);
          await audit(db, account.id, "admin_ticket_meta",
            `#${ticket.id} priority=${meta.priority ?? "default"} assignee=${meta.assigneeId ?? "none"}${noteAdded ? " +internal note" : ""}`,
            ticket.accountId);
          return { ok: true, message: `Ticket #${ticket.id} triage updated. Internal notes are staff-only and never shown to the player.` };
        }

        // ---- Growth Engine staff actions (all audit-logged) ----
        if (args.action.startsWith("announcement_") || args.action === "invite_request_update"
          || args.action === "referral_review" || args.action === "creator_review"
          || args.action === "creator_payout_approve" || args.action.startsWith("ad_spend_")
          || args.action.startsWith("social_draft_") || args.action.startsWith("launch_")) {
          const growth = await loadGrowth(db);
          if (args.action === "announcement_create" || args.action === "announcement_update") {
            const title = (args.title ?? "").trim();
            const body = (args.body ?? "").trim();
            if (!title || !body) return { ok: false, message: "Announcement needs a title and body." };
            const startsAt = args.startsAt ? Date.parse(args.startsAt) : Date.now();
            const endsAt = args.endsAt ? Date.parse(args.endsAt) : Date.now() + 7 * 24 * 3600_000;
            if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
              return { ok: false, message: "Announcement end must be after its start." };
            }
            if (args.action === "announcement_create") {
              growth.announcements.push({
                id: newGrowthId("ann"), title: title.slice(0, 120), body: body.slice(0, 600),
                startsAt, endsAt, active: args.active !== false,
                createdBy: account.id, createdAt: Date.now(),
              });
              await saveGrowth(db, growth);
              await audit(db, account.id, "admin_announcement_create",
                `${title} (${new Date(startsAt).toISOString()} -> ${new Date(endsAt).toISOString()})`);
              return { ok: true, message: startsAt > Date.now()
                ? `Announcement scheduled for ${new Date(startsAt).toLocaleString()}.`
                : "Announcement is live in the kingdom." };
            }
            const ann = growth.announcements.find((a) => a.id === args.announcementId);
            if (!ann) return { ok: false, message: "Announcement not found." };
            ann.title = title.slice(0, 120); ann.body = body.slice(0, 600);
            ann.startsAt = startsAt; ann.endsAt = endsAt;
            if (args.active !== undefined) ann.active = args.active;
            await saveGrowth(db, growth);
            await audit(db, account.id, "admin_announcement_update", title);
            return { ok: true, message: "Announcement updated." };
          }
          if (args.action === "announcement_delete") {
            const before = growth.announcements.length;
            growth.announcements = growth.announcements.filter((a) => a.id !== args.announcementId);
            if (growth.announcements.length === before) return { ok: false, message: "Announcement not found." };
            await saveGrowth(db, growth);
            await audit(db, account.id, "admin_announcement_delete", args.announcementId ?? "");
            return { ok: true, message: "Announcement deleted." };
          }
          if (args.action === "invite_request_update") {
            const req = growth.inviteRequests.find((r) => r.id === args.inviteRequestId);
            if (!req) return { ok: false, message: "Invite request not found." };
            if (args.requestStatus === "deleted") {
              growth.inviteRequests = growth.inviteRequests.filter((r) => r.id !== req.id);
              await saveGrowth(db, growth);
              await audit(db, account.id, "admin_invite_request_delete", `request ${req.id}`);
              return { ok: true, message: "Invite request deleted (contact removed)." };
            }
            req.status = args.requestStatus ?? req.status;
            req.handledBy = account.id; req.handledAt = Date.now();
            await saveGrowth(db, growth);
            await audit(db, account.id, "admin_invite_request_update", `${req.id} -> ${req.status}`);
            return { ok: true, message: `Invite request marked ${req.status}. Send the invite code through your own channel — the game never emails anyone.` };
          }
          if (args.action === "referral_review") {
            const record = growth.referrals[String(args.referredAccountId ?? -1)];
            if (!record) return { ok: false, message: "Referral not found." };
            if (args.decision !== "clear" && args.decision !== "confirm") {
              return { ok: false, message: "Decision must be clear (genuine) or confirm (duplicate/self-referral)." };
            }
            record.review = args.decision === "clear" ? "clear" : "confirmed";
            record.reviewedBy = account.id; record.reviewedAt = Date.now();
            await saveGrowth(db, growth);
            await audit(db, account.id, "admin_referral_review",
              `referred #${args.referredAccountId} referrer #${record.referrerId} -> ${record.review} (flags: ${record.flagReasons.join("; ") || "none"})`,
              args.referredAccountId);
            return { ok: true, message: record.review === "clear"
              ? "Referral cleared — milestone rewards can now be claimed."
              : "Referral confirmed as duplicate/self-referral — it will never pay rewards." };
          }
          if (args.action === "creator_review") {
            const record = growth.creators[String(args.targetAccountId ?? -1)];
            if (!record) return { ok: false, message: "Creator application not found." };
            if (!["approved", "rejected", "suspended"].includes(args.decision ?? "")) {
              return { ok: false, message: "Decision must be approved, rejected or suspended." };
            }
            record.status = args.decision as typeof record.status;
            record.reviewedBy = account.id; record.reviewedAt = Date.now();
            record.reviewNote = (args.resolution ?? "").slice(0, 300);
            if (record.status === "approved") ensureReferralCode(growth, args.targetAccountId as number);
            await saveGrowth(db, growth);
            await audit(db, account.id, "admin_creator_review",
              `account #${args.targetAccountId} -> ${record.status}`, args.targetAccountId);
            return { ok: true, message: `Creator ${record.status}.` };
          }
          if (args.action === "creator_payout_approve") {
            // Creator bonuses are defined but payable ONLY after staff/owner
            // approval here: one bonus per referred hero verified at total
            // level 20, once-only via reward_claims, paid in SNOW GOLD.
            const creatorId = args.targetAccountId ?? -1;
            const record = growth.creators[String(creatorId)];
            if (!record || record.status !== "approved") {
              return { ok: false, message: "That account is not an approved creator." };
            }
            const creatorChar = await loadChar(db, creatorId);
            if (!creatorChar) return { ok: false, message: "The creator has no hero to receive SNOW GOLD." };
            const referred = Object.entries(growth.referrals)
              .filter(([, r]) => r.referrerId === creatorId && r.review === "clear");
            let paid = 0, heroes = 0;
            for (const [referredId] of referred) {
              const facts = await referredFacts(db, Number(referredId));
              if (!facts.heroExists || facts.totalLevel < 20) continue;
              if (await claimOnce(db, creatorId, `creator_bonus:${referredId}`,
                "creator_bonus", `Creator bonus for referred account #${referredId}`,
                CREATOR_BONUS_GOLD)) {
                await gainGold(db, creatorId, creatorChar.id, creatorChar.st,
                  CREATOR_BONUS_GOLD, "Creator bonus (staff-approved)");
                paid += CREATOR_BONUS_GOLD; heroes++;
              }
            }
            if (paid > 0) await saveChar(db, creatorChar);
            await audit(db, account.id, "admin_creator_payout",
              `creator #${creatorId}: +${paid} SNOW GOLD for ${heroes} verified hero(es)`, creatorId);
            return { ok: true, message: paid > 0
              ? `Creator bonus approved and paid: +${paid} SNOW GOLD for ${heroes} verified referred hero(es) at total level 20+.`
              : "No unpaid verified creator bonuses (needs referred heroes at total level 20+ with cleared referrals)." };
          }
          if (args.action === "ad_spend_add") {
            const amountMinor = args.amountMinor ?? 0;
            if (amountMinor <= 0) return { ok: false, message: "Enter the actual ad spend amount." };
            growth.adSpend.push({
              id: newGrowthId("ad"), campaign: (args.campaign ?? "Campaign").slice(0, 80),
              amountMinor, currency: (args.currency ?? "USD").toUpperCase().slice(0, 8),
              at: Date.now(), note: (args.notes ?? "").slice(0, 200), recordedBy: account.id,
            });
            await saveGrowth(db, growth);
            await audit(db, account.id, "admin_ad_spend_add",
              `${args.campaign ?? "Campaign"} ${(amountMinor / 100).toFixed(2)} ${(args.currency ?? "USD").toUpperCase()}`);
            return { ok: true, message: "Ad spend recorded. Acquisition cost now computes from real spend and registrations." };
          }
          if (args.action === "ad_spend_delete") {
            const before = growth.adSpend.length;
            growth.adSpend = growth.adSpend.filter((a) => a.id !== args.expenseId);
            if (growth.adSpend.length === before) return { ok: false, message: "Ad spend record not found." };
            await saveGrowth(db, growth);
            await audit(db, account.id, "admin_ad_spend_delete", args.expenseId ?? "");
            return { ok: true, message: "Ad spend record deleted." };
          }
          if (args.action === "social_draft_generate") {
            const kind = (args.draftKind ?? "weekly_update");
            if (!(SOCIAL_DRAFT_KINDS as readonly string[]).includes(kind)) {
              return { ok: false, message: "Unknown draft kind." };
            }
            const accountRows = await db.select().from(schema.accounts);
            const charRows = await db.select().from(schema.characters);
            const guildRows = await db.select().from(schema.guilds);
            const online = await onlineMap(db);
            const claimRows = await db.select().from(schema.rewardClaims);
            const kindCounts = new Map<string, number>();
            for (const c of claimRows) {
              if (Date.now() - c.createdAt.getTime() < 7 * 24 * 3600_000) {
                kindCounts.set(c.kind, (kindCounts.get(c.kind) ?? 0) + 1);
              }
            }
            const topKind = [...kindCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
            const bossRows = await db.select().from(schema.bossEncounters)
              .orderBy(desc(schema.bossEncounters.id)).limit(10);
            const activeBoss = bossRows.find((b) => b.status === "active" && b.endsAt.getTime() > Date.now());
            const text = socialDraftText(kind, {
              registeredAccounts: accountRows.length,
              heroes: charRows.length,
              onlineNow: online.size,
              active7d: accountRows.filter((a) => a.lastLoginAt
                && Date.now() - a.lastLoginAt.getTime() < 7 * 24 * 3600_000).length,
              newAccounts7d: accountRows.filter((a) =>
                Date.now() - a.createdAt.getTime() < 7 * 24 * 3600_000).length,
              guilds: guildRows.length,
              betaMode: await betaMode(db),
              topEventName: topKind ? `heroes claimed ${kindCounts.get(topKind)} ${topKind.replace(/_/g, " ")} rewards this week` : null,
              bossName: activeBoss
                ? COOP_BOSSES.find((b) => b.id === activeBoss.bossId)?.name ?? null : null,
              weeklyChallengeNames: weeklyChallengesFor(isoWeekKey(Date.now())).map((c) => c.name),
            });
            growth.socialDrafts.push({
              id: newGrowthId("draft"), kind, text,
              createdBy: account.id, createdAt: Date.now(), status: "draft",
            });
            await saveGrowth(db, growth);
            await audit(db, account.id, "admin_social_draft_generate", kind);
            return { ok: true, message: "Social draft generated from real kingdom data. It is NOT posted anywhere — copy it only after owner approval." };
          }
          if (args.action === "social_draft_update") {
            const draft = growth.socialDrafts.find((d) => d.id === args.draftId);
            if (!draft) return { ok: false, message: "Draft not found." };
            draft.status = args.draftStatus ?? draft.status;
            await saveGrowth(db, growth);
            await audit(db, account.id, "admin_social_draft_update", `${draft.id} -> ${draft.status}`);
            return { ok: true, message: draft.status === "approved"
              ? "Draft approved by staff. Post it manually through your own channels — the game never publishes externally."
              : `Draft marked ${draft.status}.` };
          }
          // ---- Global Launch & Marketing staff actions ----
          if (args.action === "launch_content_update") {
            const item = contentById(args.contentId ?? "");
            if (!item) return { ok: false, message: "Unknown content item." };
            const status = args.draftStatus ?? "draft";
            const launch = await loadLaunch(db);
            launch.content[item.id] = { status, by: account.id, at: Date.now() };
            await saveLaunch(db, launch);
            await audit(db, account.id, "admin_launch_content", `${item.id} (${item.kind}/${item.platform}) -> ${status}`);
            return { ok: true, message: status === "approved"
              ? `Approved: "${item.title}". Post it manually on ${item.platform} — the game never publishes externally.`
              : `"${item.title}" marked ${status}.` };
          }
          if (args.action === "launch_event_update") {
            const def = launchEventById(args.launchEventId ?? "");
            if (!def) return { ok: false, message: "Unknown launch event." };
            const launch = await loadLaunch(db);
            const prev = launch.events[def.id];
            const parseDate = (raw: string | undefined, fallback: number | null) => {
              if (raw === undefined) return fallback;
              if (!raw) return null;
              const t = Date.parse(raw);
              return Number.isFinite(t) ? t : fallback;
            };
            const startsAt = parseDate(args.startsAt, prev?.startsAt ?? null);
            const endsAt = parseDate(args.endsAt, prev?.endsAt ?? null);
            if (startsAt !== null && endsAt !== null && endsAt <= startsAt) {
              return { ok: false, message: "Launch event end must be after its start." };
            }
            launch.events[def.id] = {
              active: args.active ?? prev?.active ?? false,
              startsAt, endsAt, by: account.id, at: Date.now(),
            };
            await saveLaunch(db, launch);
            const live = launchEventLive(launch, def.id, Date.now());
            await audit(db, account.id, "admin_launch_event",
              `${def.id} active=${launch.events[def.id]?.active} live=${live}`);
            return { ok: true, message: live
              ? `${def.name} is LIVE. Rules and reward (${def.rewardLabel}) are published on the landing page and Events panel.`
              : `${def.name} saved (${launch.events[def.id]?.active ? "scheduled" : "switched off"}).` };
          }
          if (args.action === "launch_link_update") {
            const kind = (args.linkKind ?? "").trim().toLowerCase();
            if (!["x", "youtube", "instagram", "tiktok", "discord"].includes(kind)) {
              return { ok: false, message: "Link kind must be x, youtube, instagram, tiktok or discord." };
            }
            const launch = await loadLaunch(db);
            const raw = (args.linkUrl ?? "").trim();
            if (!raw) {
              delete launch.links[kind];
              await saveLaunch(db, launch);
              await audit(db, account.id, "admin_launch_link", `${kind} cleared`);
              return { ok: true, message: `Official ${kind} link removed from the landing page.` };
            }
            const valid = validateLaunchLink(kind, raw);
            if (!valid) {
              return { ok: false, message: `That is not a valid https ${kind} link. Only official ${kind} hosts are accepted.` };
            }
            launch.links[kind] = valid;
            await saveLaunch(db, launch);
            await audit(db, account.id, "admin_launch_link", `${kind} set`);
            return { ok: true, message: `Official ${kind} link is now shown on the landing page and Community Hub.` };
          }
          if (args.action === "launch_checklist_update") {
            const item = LAUNCH_CHECKLIST.find((c) => c.id === args.checklistId);
            if (!item) return { ok: false, message: "Unknown checklist item." };
            const launch = await loadLaunch(db);
            launch.checklist[item.id] = {
              done: args.active ?? false, by: account.id, at: Date.now(),
              note: (args.notes ?? "").slice(0, 300),
            };
            await saveLaunch(db, launch);
            await audit(db, account.id, "admin_launch_checklist",
              `${item.id} -> ${launch.checklist[item.id]?.done ? "done" : "open"}`);
            return { ok: true, message: `Checklist: "${item.label}" marked ${launch.checklist[item.id]?.done ? "done" : "open"}.` };
          }
        }

        if (args.action === "overview" || args.action === "player_detail" || args.action === "integrity_check") {
          if (args.action === "player_detail" && args.targetAccountId) {
            const detailTarget = await targetAccount();
            await audit(db, account.id, "admin_player_detail",
              `${account.username} (${role}) inspected ${detailTarget?.username ?? `#${args.targetAccountId}`}`,
              args.targetAccountId);
          }
          if (args.action === "integrity_check") {
            extra = { integrity: await integrityReport(db) };
            await audit(db, account.id, "admin_integrity_check", account.username);
            return { ok: true, message: "Database integrity check complete — see Security tab." };
          }
          // Automated backups where infrastructure supports them: this
          // runtime has no background scheduler, so a due scheduled backup
          // (daily/weekly) is created when staff open the command center.
          if (can(role, "backup")) {
            const schedule = await getSetting(db, "backup_schedule");
            if (schedule === "daily" || schedule === "weekly") {
              const cadenceMs = schedule === "daily" ? 24 * 3600_000 : 7 * 24 * 3600_000;
              const latest = (await db.select().from(schema.backupRecords)
                .orderBy(desc(schema.backupRecords.id)).limit(1))[0];
              if (!latest || Date.now() - latest.createdAt.getTime() >= cadenceMs) {
                const backup = await buildBackup(db);
                const payload = JSON.stringify(backup);
                const checksum = await sha256Hex(payload);
                const tableCounts: Record<string, number> = {};
                for (const [k, v] of Object.entries(backup)) {
                  if (Array.isArray(v)) tableCounts[k] = v.length;
                }
                await db.insert(schema.backupRecords).values({
                  kind: "scheduled", checksum, sizeBytes: payload.length,
                  tableCounts: JSON.stringify(tableCounts), payload, createdBy: account.id,
                });
                await audit(db, account.id, "admin_backup_scheduled",
                  `${schedule} backup created on staff open sha256:${checksum.slice(0, 12)}… ${payload.length} bytes`);
                return { ok: true, message: `Scheduled ${schedule} backup was due and has been created (${payload.length} bytes). Verify it in Admin → Backup.` };
              }
            }
          }
          return { ok: true, message: "" };
        }
        if (args.action === "toggle_event" && args.eventId) {
          // Phase 8: only real event ids may write settings keys.
          const known = [...EVENTS.map((e) => e.id), ...SEASON_EVENTS.map((e) => e.id)];
          if (!known.includes(args.eventId)) return { ok: false, message: "Unknown event." };
          const key = `event_${args.eventId}`;
          const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
          const next = rows[0]?.value === "off" ? "on" : "off";
          await setSetting(db, key, next);
          await audit(db, account.id, "admin_toggle_event", `${args.eventId} -> ${next}`);
          return { ok: true, message: `Event ${args.eventId} switched ${next}.` };
        }
        if (args.action === "delete_message") {
          const rows = await db.select().from(schema.chatLog)
            .where(eq(schema.chatLog.id, args.messageId ?? -1)).limit(1);
          if (!rows[0]) return { ok: false, message: "Message not found." };
          await db.delete(schema.chatLog).where(eq(schema.chatLog.id, rows[0].id));
          await audit(db, account.id, "admin_delete_message",
            `#${rows[0].id} by ${rows[0].sender} (${rows[0].channel})`, rows[0].accountId);
          return { ok: true, message: "Message deleted.", mp: await multiplayerState(db, account), noState: true };
        }
        if (args.action === "export_backup" || args.action === "backup_create") {
          const backup = await buildBackup(db);
          const payload = JSON.stringify(backup);
          const checksum = await sha256Hex(payload);
          const tableCounts: Record<string, number> = {};
          for (const [k, v] of Object.entries(backup)) if (Array.isArray(v)) tableCounts[k] = v.length;
          if (args.action === "backup_create") {
            await db.insert(schema.backupRecords).values({
              kind: "manual", checksum, sizeBytes: payload.length,
              tableCounts: JSON.stringify(tableCounts), payload, createdBy: account.id,
            });
            const retentionRaw = await getSetting(db, "backup_retention_days");
            const retentionDays = retentionRaw ? Number(retentionRaw) : 90;
            const records = await db.select().from(schema.backupRecords).orderBy(desc(schema.backupRecords.id));
            for (const [i, rec] of records.entries()) {
              if (i >= 3 && Date.now() - rec.createdAt.getTime() > retentionDays * 24 * 3600_000) {
                await db.delete(schema.backupRecords).where(eq(schema.backupRecords.id, rec.id));
              }
            }
          }
          extra = { backup, backupChecksum: checksum };
          await audit(db, account.id, "admin_backup", `${args.action} sha256:${checksum.slice(0, 12)}… ${payload.length} bytes`);
          return { ok: true, message: `Backup ${args.action === "backup_create" ? "created and stored" : "exported"} (${payload.length} bytes, SHA-256 ${checksum.slice(0, 12)}…). No password or recovery hashes included.` };
        }
        if (args.action === "backup_verify" || args.action === "backup_restore_test") {
          const rows = await db.select().from(schema.backupRecords)
            .where(eq(schema.backupRecords.id, args.backupId ?? -1)).limit(1);
          const rec = rows[0];
          if (!rec) return { ok: false, message: "Backup record not found. Create a backup first." };
          const checksum = await sha256Hex(rec.payload);
          const checksumOk = checksum === rec.checksum;
          if (args.action === "backup_verify") {
            await db.update(schema.backupRecords).set({ verified: checksumOk ? 1 : 0 })
              .where(eq(schema.backupRecords.id, rec.id));
            await audit(db, account.id, "admin_backup_verify", `#${rec.id} checksum ${checksumOk ? "OK" : "MISMATCH"}`);
            return { ok: checksumOk, message: checksumOk
              ? `Backup #${rec.id} verified: checksum matches, ${rec.sizeBytes} bytes.`
              : `Backup #${rec.id} FAILED verification: checksum mismatch — do not rely on it.` };
          }
          // Isolated restore test: parse + validate into in-memory structures
          // only. Production data is never touched by this test.
          let result = "";
          let okTest = false;
          try {
            const data = JSON.parse(rec.payload) as Record<string, unknown>;
            const counts = JSON.parse(rec.tableCounts) as Record<string, number>;
            const problems: string[] = [];
            if (!checksumOk) problems.push("checksum mismatch");
            for (const [table, n] of Object.entries(counts)) {
              const arr = data[table];
              if (!Array.isArray(arr) || arr.length !== n) problems.push(`${table} count mismatch`);
            }
            const accountIds = new Set((data.accounts as { id: number }[] ?? []).map((a) => a.id));
            const charIds = new Set((data.characters as { id: number }[] ?? []).map((c) => c.id));
            for (const c of (data.characters as { accountId: number | null; state: { gold?: number } }[] ?? [])) {
              if (c.accountId !== null && !accountIds.has(c.accountId)) problems.push("character with missing account");
              if ((c.state?.gold ?? 0) < 0) problems.push("character with negative gold");
            }
            for (const l of (data.ledger as { characterId: number | null }[] ?? [])) {
              if (l.characterId !== null && !charIds.has(l.characterId)) problems.push("ledger row with missing character");
            }
            const uniqueProblems = [...new Set(problems)];
            okTest = uniqueProblems.length === 0;
            result = okTest
              ? `Isolated restore test PASSED: ${accountIds.size} accounts, ${charIds.size} heroes, ${(data.ledger as unknown[] ?? []).length} ledger rows parsed and referentially consistent. Production was not modified.`
              : `Isolated restore test FAILED: ${uniqueProblems.join("; ")}. Production was not modified.`;
          } catch {
            result = "Isolated restore test FAILED: backup payload is not valid JSON. Production was not modified.";
          }
          await db.update(schema.backupRecords)
            .set({ restoreTestedAt: new Date(), restoreResult: result, verified: checksumOk ? 1 : 0 })
            .where(eq(schema.backupRecords.id, rec.id));
          await audit(db, account.id, "admin_backup_restore_test", `#${rec.id} ${okTest ? "passed" : "FAILED"}`);
          return { ok: okTest, message: result };
        }
        if (args.action === "backup_config") {
          if (args.schedule) await setSetting(db, "backup_schedule", args.schedule);
          if (args.retentionDays) await setSetting(db, "backup_retention_days", String(args.retentionDays));
          await audit(db, account.id, "admin_backup_config", `schedule=${args.schedule ?? "unchanged"} retention=${args.retentionDays ?? "unchanged"}d`);
          return { ok: true, message: "Backup configuration saved. This runtime has no background scheduler, so a due daily/weekly backup is created automatically when staff open the command center; create manual backups before risky changes." };
        }
        if (args.action === "export_financial" || args.action === "export_report") {
          const reportType = args.action === "export_financial" ? "revenue" : (args.reportType ?? "daily_players");
          // Least privilege per report: economy reports need economy_view,
          // security needs security_view, sponsor/revenue need sponsors_manage,
          // event reports need events_manage; player/activity need overview.
          const REPORT_PERMISSION: Record<string, string> = {
            monthly_economy: "economy_view", marketplace: "economy_view", ledger: "economy_view",
            security: "security_view", revenue: "sponsors_manage", sponsors: "sponsors_manage",
            events: "events_manage",
          };
          const needed = REPORT_PERMISSION[reportType];
          if (needed && !can(role, needed)) {
            await audit(db, account.id, "admin_denied", `${account.username} (${role}) tried export ${reportType} without ${needed}`);
            await securityEvent(db, account.id, "admin_denied", `${account.username} (${role}) tried export ${reportType}`);
            return { ok: false, adminDenied: true, message: `Your role (${role}) cannot export the ${reportType.replace(/_/g, " ")} report. This attempt was logged.` };
          }
          const report = await buildReport(db, reportType);
          const format = args.format ?? "json";
          const content = format === "csv" ? toCsv(report.rows) : JSON.stringify({ report: report.title, generatedAt: new Date().toISOString(), note: report.note, rows: report.rows }, null, 2);
          extra = { exportPayload: { filename: `${report.slug}-${new Date().toISOString().slice(0, 10)}.${format}`, mime: format === "csv" ? "text/csv" : "application/json", content } };
          await audit(db, account.id, "admin_export_report", `${report.slug} (${format}, ${report.rows.length} rows)`);
          return { ok: true, message: `${report.title} exported as ${format.toUpperCase()} (${report.rows.length} rows, real records only).` };
        }
        if (["set_fee", "set_reward_pct", "set_npc_pct", "set_npc_limits", "set_reward_cap", "set_spawn", "set_difficulty"].includes(args.action)) {
          const value = args.amount ?? -1;
          const ranges: Record<string, [number, number, string, string]> = {
            set_fee: [0, 25, "marketplace_fee_pct", "Marketplace fee"],
            set_reward_pct: [50, 200, "season_reward_pct", "Season reward"],
            set_npc_pct: [25, 300, "npc_price_pct", "NPC price"],
            set_reward_cap: [1, 100000, "reward_cap_gold", "Reward cap (SNOW GOLD per claim)"],
            set_spawn: [25, 400, "resource_spawn_pct", "Resource spawn rate"],
            set_difficulty: [25, 300, "monster_difficulty_pct", "Monster difficulty"],
          };
          if (args.action === "set_npc_limits") {
            const min = args.amount ?? -1; const max = args.target ?? -1;
            if (min < 25 || min > 200 || max < min || max > 300) {
              return { ok: false, message: "NPC price limits must satisfy 25 ≤ min ≤ max ≤ 300 (%)." };
            }
            await setSetting(db, "npc_price_min_pct", String(min));
            await setSetting(db, "npc_price_max_pct", String(max));
            await audit(db, account.id, "admin_set_npc_limits", `${min}%–${max}%`);
            return { ok: true, message: `NPC pricing limits set to ${min}%–${max}%.` };
          }
          const range = ranges[args.action];
          if (!range) return { ok: false, message: "Unknown setting." };
          const [lo, hi, key, label] = range;
          if (value < lo || value > hi) return { ok: false, message: `${label} must be ${lo}–${hi}.` };
          await setSetting(db, key, String(value));
          await audit(db, account.id, `admin_${args.action}`, `${value}`);
          return { ok: true, message: `${label} set to ${value}${args.action === "set_reward_cap" ? "" : "%"}.` };
        }
        if (args.action === "maintenance_toggle") {
          const on = args.enabled === true;
          await setSetting(db, "maintenance_mode", on ? "on" : "off");
          if (args.description) await setSetting(db, "maintenance_message", args.description);
          await audit(db, account.id, "admin_maintenance", on ? "ON" : "OFF");
          await securityEvent(db, account.id, "maintenance", `Maintenance mode ${on ? "enabled" : "disabled"} by ${account.username}`);
          return { ok: true, message: on
            ? "Maintenance mode ON: players are blocked from game actions (staff can still operate). Turn it off when ready."
            : "Maintenance mode OFF: the kingdom is open to players again." };
        }
        if (args.action === "npc_config") {
          const npc = NPCS.find((n) => n.id === args.npcId);
          if (!npc) return { ok: false, message: "Unknown NPC." };
          const current = (await jsonSetting(db, `npc_config_${npc.id}`)) ?? {};
          const next = { ...current,
            ...(args.name ? { name: args.name } : {}),
            ...(args.line ? { line: args.line } : {}),
            ...(args.enabled !== undefined ? { enabled: args.enabled } : {}) };
          await setSetting(db, `npc_config_${npc.id}`, JSON.stringify(next));
          await audit(db, account.id, "admin_npc_config", `${npc.id} ${JSON.stringify(next).slice(0, 120)}`);
          return { ok: true, message: `NPC ${npc.name} configuration updated.` };
        }
        if (args.action === "quest_create" || args.action === "quest_update") {
          if (args.action === "quest_create") {
            if (!args.name || !args.counter) return { ok: false, message: "A quest needs a name and an objective counter." };
            // Phase 8: cap admin-authored rewards so quest/event authoring
            // cannot become a currency-creation backdoor.
            if ((args.amount ?? 50) > 1000 || (args.xp ?? 50) > 1000) {
              return { ok: false, message: "Custom quest rewards are capped at 1,000 SNOW GOLD and 1,000 XP. Larger grants go through Grant with a recorded reason." };
            }
            const id = `cq_${Date.now().toString(36)}`;
            await db.insert(schema.customQuests).values({
              id, name: args.name, category: args.category ?? "Admin",
              description: args.description ?? "", counter: args.counter,
              target: args.target ?? 1, skill: args.skill ?? "exploration",
              xp: args.xp ?? 50, gold: args.amount ?? 50, region: args.region ?? "village",
              active: args.active === false ? 0 : 1, createdBy: account.id,
            });
            await audit(db, account.id, "admin_quest_create", `${args.name} (${args.counter} × ${args.target ?? 1}, ${args.amount ?? 50} gold)`);
            return { ok: true, message: `Quest created: ${args.name}. Players can accept it from the Quest Board.` };
          }
          const rows = await db.select().from(schema.customQuests)
            .where(eq(schema.customQuests.id, args.questId ?? "")).limit(1);
          const quest = rows[0];
          if (!quest) return { ok: false, message: "Custom quest not found (built-in quests use Override)." };
          if ((args.amount ?? quest.gold) > 1000 || (args.xp ?? quest.xp) > 1000) {
            return { ok: false, message: "Custom quest rewards are capped at 1,000 SNOW GOLD and 1,000 XP." };
          }
          await db.update(schema.customQuests).set({
            name: args.name ?? quest.name, category: args.category ?? quest.category,
            description: args.description ?? quest.description, counter: args.counter ?? quest.counter,
            target: args.target ?? quest.target, skill: args.skill ?? quest.skill,
            xp: args.xp ?? quest.xp, gold: args.amount ?? quest.gold, region: args.region ?? quest.region,
            active: args.active === undefined ? quest.active : args.active ? 1 : 0, updatedAt: new Date(),
          }).where(eq(schema.customQuests.id, quest.id));
          await audit(db, account.id, "admin_quest_update", quest.name);
          return { ok: true, message: `Quest updated: ${args.name ?? quest.name}.` };
        }
        if (args.action === "quest_override" || args.action === "achievement_override") {
          const isQuest = args.action === "quest_override";
          const id = isQuest ? args.questId : args.achievementId;
          const exists = isQuest ? QUESTS.some((q) => q.id === id) : ACHIEVEMENTS.some((a) => a.id === id);
          if (!id || !exists) return { ok: false, message: isQuest ? "Unknown built-in quest." : "Unknown achievement." };
          if ((args.amount ?? 0) > 2000 || (args.xp ?? 0) > 2000) {
            return { ok: false, message: "Reward overrides are capped at 2,000 SNOW GOLD / XP." };
          }
          const key = `${isQuest ? "quest" : "achievement"}_override_${id}`;
          const current = (await jsonSetting(db, key)) ?? {};
          const next: Record<string, unknown> = { ...current };
          if (args.amount !== undefined) { if (isQuest) next.gold = args.amount; else next.rewardGold = args.amount; }
          if (args.xp !== undefined && isQuest) next.xp = args.xp;
          if (args.target !== undefined) next.target = args.target;
          if (args.active !== undefined) next.active = args.active;
          await setSetting(db, key, JSON.stringify(next));
          await audit(db, account.id, `admin_${args.action}`, `${id} ${JSON.stringify(next)}`);
          return { ok: true, message: `${isQuest ? "Quest" : "Achievement"} ${id} override saved (applies immediately, server-validated).` };
        }
        if (args.action === "custom_event_create" || args.action === "custom_event_update" || args.action === "custom_event_delete") {
          if (args.action === "custom_event_create") {
            if (!args.name || !args.counter) return { ok: false, message: "An event needs a name and an objective counter." };
            if ((args.amount ?? 50) > 1000) {
              return { ok: false, message: "Custom event rewards are capped at 1,000 SNOW GOLD per claim." };
            }
            const starts = args.startsAt ? new Date(args.startsAt) : new Date();
            const ends = args.endsAt ? new Date(args.endsAt) : new Date(Date.now() + 14 * 24 * 3600_000);
            if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts) {
              return { ok: false, message: "Event end date must be after the start date." };
            }
            const id = `ce_${Date.now().toString(36)}`;
            await db.insert(schema.customEvents).values({
              id, name: args.name, icon: args.icon ?? "🎄", description: args.description ?? "",
              rules: args.rules ?? "", counter: args.counter, target: args.target ?? 1,
              gold: args.amount ?? 50, itemId: args.item && ITEMS[args.item] ? args.item : null,
              startsAt: starts, endsAt: ends, active: args.active === false ? 0 : 1, createdBy: account.id,
            });
            const liveops = await loadLiveOps(db);
            liveops.eventMeta[id] = {
              kind: (args.eventKind ?? "seasonal_campaign") as EventKind,
              rewardBadge: args.rewardBadge && EVENT_BADGES.some((b) => b.id === args.rewardBadge)
                ? args.rewardBadge : null,
              rewardCosmetic: args.rewardCosmetic && COSMETICS.some((c) => c.id === args.rewardCosmetic)
                ? args.rewardCosmetic : null,
            };
            await saveLiveOps(db, liveops);
            await audit(db, account.id, "admin_custom_event_create", `${args.name} (${liveops.eventMeta[id]?.kind}) ${starts.toISOString().slice(0, 10)}→${ends.toISOString().slice(0, 10)}`);
            return { ok: true, message: `${EVENT_KIND_LABELS[liveops.eventMeta[id]?.kind ?? "seasonal_campaign"]} created: ${args.name}. Players claim it from the Events panel during its window${liveops.eventMeta[id]?.kind === "daily_challenge" ? " (once per day, progress resets each claim)" : liveops.eventMeta[id]?.kind === "weekly_challenge" ? " (once per week, progress resets each claim)" : liveops.eventMeta[id]?.kind === "guild_tournament" ? " (guild members only)" : " (once)"}.` };
          }
          const rows = await db.select().from(schema.customEvents)
            .where(eq(schema.customEvents.id, args.customEventId ?? "")).limit(1);
          const ev = rows[0];
          if (!ev) return { ok: false, message: "Custom event not found." };
          if ((args.amount ?? ev.gold) > 1000) {
            return { ok: false, message: "Custom event rewards are capped at 1,000 SNOW GOLD per claim." };
          }
          if (args.action === "custom_event_delete") {
            await db.delete(schema.customEvents).where(eq(schema.customEvents.id, ev.id));
            const liveops = await loadLiveOps(db);
            delete liveops.eventMeta[ev.id];
            await saveLiveOps(db, liveops);
            await audit(db, account.id, "admin_custom_event_delete", ev.name);
            return { ok: true, message: `Event deleted: ${ev.name}. Past claims stay in the ledger.` };
          }
          const starts = args.startsAt ? new Date(args.startsAt) : ev.startsAt;
          const ends = args.endsAt ? new Date(args.endsAt) : ev.endsAt;
          if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts) {
            return { ok: false, message: "Event end date must be after the start date." };
          }
          await db.update(schema.customEvents).set({
            name: args.name ?? ev.name, icon: args.icon ?? ev.icon,
            description: args.description ?? ev.description, rules: args.rules ?? ev.rules,
            counter: args.counter ?? ev.counter, target: args.target ?? ev.target,
            gold: args.amount ?? ev.gold,
            itemId: args.item === undefined ? ev.itemId : args.item && ITEMS[args.item] ? args.item : null,
            startsAt: starts, endsAt: ends,
            active: args.active === undefined ? ev.active : args.active ? 1 : 0, updatedAt: new Date(),
          }).where(eq(schema.customEvents.id, ev.id));
          if (args.eventKind !== undefined || args.rewardBadge !== undefined
            || args.rewardCosmetic !== undefined) {
            const liveops = await loadLiveOps(db);
            const meta = liveops.eventMeta[ev.id]
              ?? { kind: "seasonal_campaign" as EventKind, rewardBadge: null, rewardCosmetic: null };
            if (args.eventKind) meta.kind = args.eventKind as EventKind;
            if (args.rewardBadge !== undefined) {
              meta.rewardBadge = args.rewardBadge
                && EVENT_BADGES.some((b) => b.id === args.rewardBadge) ? args.rewardBadge : null;
            }
            if (args.rewardCosmetic !== undefined) {
              meta.rewardCosmetic = args.rewardCosmetic
                && COSMETICS.some((c) => c.id === args.rewardCosmetic) ? args.rewardCosmetic : null;
            }
            liveops.eventMeta[ev.id] = meta;
            await saveLiveOps(db, liveops);
          }
          await audit(db, account.id, "admin_custom_event_update", ev.name);
          return { ok: true, message: `Event updated: ${args.name ?? ev.name}.` };
        }
        if (args.action === "cosmetic_create" || args.action === "cosmetic_update") {
          const categories = ["outfit", "pet", "mount", "housing", "character", "bundle"];
          if (args.action === "cosmetic_create") {
            if (!args.name) return { ok: false, message: "Enter the cosmetic name." };
            const id = `cc_${Date.now().toString(36)}`;
            await db.insert(schema.customCosmetics).values({
              id, name: args.name, icon: args.icon ?? "🎀",
              category: categories.includes(args.category ?? "") ? args.category as string : "character",
              description: args.description ?? "Purely cosmetic. No stats.",
              priceGold: args.priceGold ?? 500, available: args.active === false ? 0 : 1, createdBy: account.id,
            });
            await audit(db, account.id, "admin_cosmetic_create", `${args.name} @ ${args.priceGold ?? 500} SNOW GOLD`);
            return { ok: true, message: `Cosmetic added to the store: ${args.name} (${args.priceGold ?? 500} SNOW GOLD, cosmetic only).` };
          }
          const rows = await db.select().from(schema.customCosmetics)
            .where(eq(schema.customCosmetics.id, args.cosmeticId ?? "")).limit(1);
          const cos = rows[0];
          if (!cos) return { ok: false, message: "Custom cosmetic not found (built-in cosmetics keep their catalog price)." };
          await db.update(schema.customCosmetics).set({
            name: args.name ?? cos.name, icon: args.icon ?? cos.icon,
            category: categories.includes(args.category ?? "") ? args.category as string : cos.category,
            description: args.description ?? cos.description,
            priceGold: args.priceGold ?? cos.priceGold,
            available: args.active === undefined ? cos.available : args.active ? 1 : 0, updatedAt: new Date(),
          }).where(eq(schema.customCosmetics.id, cos.id));
          await audit(db, account.id, "admin_cosmetic_update", cos.name);
          return { ok: true, message: `Cosmetic updated: ${args.name ?? cos.name}.` };
        }
        if (args.action === "report_resolve" || args.action === "report_dismiss") {
          const rows = await db.select().from(schema.playerReports)
            .where(eq(schema.playerReports.id, args.reportId ?? -1)).limit(1);
          const report = rows[0];
          if (!report) return { ok: false, message: "Report not found." };
          if (report.status !== "open") return { ok: false, message: "That report was already handled." };
          const status = args.action === "report_resolve" ? "resolved" : "dismissed";
          await db.update(schema.playerReports).set({
            status, resolution: args.resolution ?? "", resolvedBy: account.id, resolvedAt: new Date(),
          }).where(eq(schema.playerReports.id, report.id));
          await audit(db, account.id, `admin_report_${status}`, `#${report.id} ${report.reason}${args.resolution ? `: ${args.resolution}` : ""}`, report.reportedId);
          return { ok: true, message: `Report #${report.id} ${status}.` };
        }
        if (args.action === "sponsor_add" || args.action === "sponsor_update" || args.action === "sponsor_delete" || args.action === "sponsor_payment_add") {
          if (args.action === "sponsor_add") {
            if (!args.brand) return { ok: false, message: "Enter the brand / partner name." };
            await db.insert(schema.sponsorships).values({
              brand: args.brand, contact: args.contact ?? "", status: args.sponsorStatus ?? "prospect",
              valueNote: args.valueNote ?? "",
              notes: encodeSponsorMeta({
                agreementApproved: args.agreementApproved === true,
                campaignType: (args.campaignType ?? "general") as SponsorCampaignType,
                placement: args.placement ?? "", text: args.notes ?? "",
              }),
              startsAt: args.startsAt ? new Date(args.startsAt) : args.sponsorStatus === "active" ? new Date() : null,
              endsAt: args.endsAt ? new Date(args.endsAt) : null,
            });
            await audit(db, account.id, "admin_sponsor_add",
              `${args.brand} agreement=${args.agreementApproved === true ? "approved" : "not approved"}`);
            return { ok: true, message: `Sponsorship record added: ${args.brand} (${args.sponsorStatus ?? "prospect"}). ${args.agreementApproved ? "Approved agreement recorded — it can be displayed while active and in window." : "No approved agreement flag — it will not be displayed to players."}` };
          }
          const rows = await db.select().from(schema.sponsorships)
            .where(eq(schema.sponsorships.id, args.sponsorId ?? -1)).limit(1);
          const sponsor = rows[0];
          if (!sponsor) return { ok: false, message: "Sponsorship record not found." };
          if (args.action === "sponsor_delete") {
            const existingPayments = await db.select().from(schema.sponsorPayments)
              .where(eq(schema.sponsorPayments.sponsorId, sponsor.id));
            if (existingPayments.length > 0) {
              return { ok: false, message: `Cannot delete ${sponsor.brand}: ${existingPayments.length} verified payment(s) are recorded against it. Mark the sponsorship ended instead, so revenue history stays intact.` };
            }
            await db.delete(schema.sponsorships).where(eq(schema.sponsorships.id, sponsor.id));
            await audit(db, account.id, "admin_sponsor_delete", sponsor.brand);
            return { ok: true, message: `Sponsorship record deleted: ${sponsor.brand}.` };
          }
          if (args.action === "sponsor_payment_add") {
            if (!args.amountMinor || !args.reference) {
              return { ok: false, message: "Record only verified payments: amount and a payment reference are required." };
            }
            const refNorm = args.reference.trim().toLowerCase();
            const allPayments = await db.select().from(schema.sponsorPayments);
            if (allPayments.some((pp) => pp.reference.trim().toLowerCase() === refNorm)) {
              await audit(db, account.id, "admin_sponsor_payment_duplicate",
                `${sponsor.brand} duplicate reference rejected: ${args.reference}`);
              return { ok: false, message: `A payment with reference "${args.reference}" is already recorded. Duplicate references are rejected so revenue cannot be double-counted.` };
            }
            await db.insert(schema.sponsorPayments).values({
              sponsorId: sponsor.id, amountMinor: args.amountMinor,
              currency: (args.currency ?? "USD").toUpperCase(), reference: args.reference, verifiedBy: account.id,
            });
            await audit(db, account.id, "admin_sponsor_payment", `${sponsor.brand} ${args.amountMinor / 100} ${(args.currency ?? "USD").toUpperCase()} ref ${args.reference}`);
            return { ok: true, message: `Verified sponsorship payment recorded for ${sponsor.brand}: ${(args.amountMinor / 100).toFixed(2)} ${(args.currency ?? "USD").toUpperCase()}.` };
          }
          const status = args.sponsorStatus ?? sponsor.status;
          const priorMeta = parseSponsorMeta(sponsor.notes);
          await db.update(schema.sponsorships).set({
            brand: args.brand ?? sponsor.brand, contact: args.contact ?? sponsor.contact,
            status, valueNote: args.valueNote ?? sponsor.valueNote,
            notes: encodeSponsorMeta({
              agreementApproved: args.agreementApproved ?? priorMeta.agreementApproved,
              campaignType: (args.campaignType ?? priorMeta.campaignType) as SponsorCampaignType,
              placement: args.placement ?? priorMeta.placement,
              text: args.notes ?? priorMeta.text,
            }),
            startsAt: args.startsAt ? new Date(args.startsAt) : status === "active" && !sponsor.startsAt ? new Date() : sponsor.startsAt,
            endsAt: args.endsAt ? new Date(args.endsAt) : status === "ended" ? new Date() : sponsor.endsAt,
            updatedAt: new Date(),
          }).where(eq(schema.sponsorships.id, sponsor.id));
          await audit(db, account.id, "admin_sponsor_update",
            `${sponsor.brand} -> ${status} agreement=${(args.agreementApproved ?? priorMeta.agreementApproved) ? "approved" : "not approved"}`);
          return { ok: true, message: `Sponsorship updated: ${args.brand ?? sponsor.brand} (${status}). Display to players requires approved agreement + active + in campaign window.` };
        }
        if (args.action === "reverse_purchase") {
          const rows = await db.select().from(schema.purchases)
            .where(eq(schema.purchases.id, args.purchaseId ?? -1)).limit(1);
          const purchase = rows[0];
          if (!purchase) return { ok: false, message: "Purchase not found." };
          if (purchase.status === "reversed") return { ok: false, message: "That purchase was already reversed." };
          const def = (await mergedCosmetics(db)).find((c) => c.id === purchase.cosmeticId);
          const hero = await loadChar(db, purchase.accountId);
          if (!hero) return { ok: false, message: "The buyer's hero no longer exists." };
          const grants = (def && "contains" in def ? def.contains : undefined) ?? [purchase.cosmeticId];
          hero.st.cosmetics = hero.st.cosmetics.filter((c) => !grants.includes(c));
          for (const [cat, id] of Object.entries(hero.st.equippedCosmetics)) {
            if (grants.includes(id)) delete hero.st.equippedCosmetics[cat];
          }
          await gainGold(db, purchase.accountId, hero.id, hero.st, purchase.priceGold,
            `Reversal: cosmetic refund ${def?.name ?? purchase.cosmeticId}`);
          await saveChar(db, hero);
          await db.update(schema.purchases)
            .set({ status: "reversed", reversedAt: new Date(), reversedBy: account.id })
            .where(eq(schema.purchases.id, purchase.id));
          await audit(db, account.id, "admin_reverse_purchase",
            `#${purchase.id} ${def?.name ?? purchase.cosmeticId} refund ${purchase.priceGold}`, purchase.accountId);
          return { ok: true, message: `Purchase #${purchase.id} reversed: ${purchase.priceGold} SNOW GOLD refunded, cosmetic removed.` };
        }
        if (args.action === "reverse_market") {
          const rows = await db.select().from(schema.marketTransactions)
            .where(eq(schema.marketTransactions.id, args.transactionId ?? -1)).limit(1);
          const tx = rows[0];
          if (!tx) return { ok: false, message: "Marketplace transaction not found." };
          if (tx.status === "reversed") return { ok: false, message: "That sale was already reversed." };
          const buyer = await loadChar(db, tx.buyerId);
          const seller = await loadChar(db, tx.sellerId);
          if (!buyer || !seller) return { ok: false, message: "Buyer or seller hero no longer exists." };
          if ((buyer.st.inventory[tx.itemId] ?? 0) < tx.qty) {
            return { ok: false, message: "Buyer no longer holds the item, so the sale cannot be cleanly reversed." };
          }
          if (seller.st.gold < tx.price - tx.fee) {
            return { ok: false, message: "Seller no longer holds the proceeds, so the sale cannot be cleanly reversed." };
          }
          take(buyer.st, tx.itemId, tx.qty);
          give(seller.st, tx.itemId, tx.qty);
          await gainGold(db, tx.sellerId, seller.id, seller.st, -(tx.price - tx.fee),
            `Reversal: marketplace sale of ${ITEMS[tx.itemId]?.name}`);
          await gainGold(db, tx.buyerId, buyer.id, buyer.st, tx.price,
            `Reversal: marketplace refund for ${ITEMS[tx.itemId]?.name} (fee returned)`);
          await saveChar(db, seller);
          await saveChar(db, buyer);
          await db.update(schema.marketTransactions)
            .set({ status: "reversed", reversedAt: new Date(), reversedBy: account.id })
            .where(eq(schema.marketTransactions.id, tx.id));
          await audit(db, account.id, "admin_reverse_market",
            `#${tx.id} ${tx.qty}x ${ITEMS[tx.itemId]?.name} @ ${tx.price} fee ${tx.fee}`, tx.buyerId);
          return { ok: true, message: `Marketplace sale #${tx.id} reversed: item returned to seller, ${tx.price} SNOW GOLD refunded to buyer (fee included).` };
        }

        if (["membership_grant", "membership_revoke", "membership_cancel_admin",
          "season_premium_grant", "season_premium_revoke"].includes(args.action)) {
          const target = await targetAccount();
          if (!target) return { ok: false, message: "Target account not found. Pick a player first." };
          if (rankOfRole(staffRole(target)) > rankOfRole(role)) {
            return { ok: false, message: "That account outranks your staff role." };
          }
          const hero = await loadChar(db, target.id);
          if (!hero) return { ok: false, message: "That account has no hero yet." };
          const nowMs = Date.now();
          if (args.action === "membership_grant") {
            const plan = MEMBERSHIP_PLANS.find((pl) => pl.id === args.planId) ?? MEMBERSHIP_PLANS[0];
            if (!plan) return { ok: false, message: "Unknown membership plan." };
            const days = args.days ?? plan.periodDays ?? 30;
            hero.st.commercial.membership = grantMembership(
              hero.st.commercial.membership, plan.id, days, account.id, nowMs);
            const granted = grantProductCosmetics(hero.st, plan.id);
            await audit(db, account.id, "admin_membership_grant",
              `${target.username} ${plan.id} ${days}d (staff test grant, not a sale)`, target.id);
            await saveChar(db, hero);
            return { ok: true, message: `Membership test grant: ${target.username} has ${plan.name} for ${days} day(s), until ${new Date(hero.st.commercial.membership.expiresAt).toLocaleDateString()}. This is a staff grant for testing — not a sale, not revenue.${granted}` };
          }
          if (args.action === "membership_revoke") {
            const { ent, error } = revokeMembership(hero.st.commercial.membership, nowMs);
            if (error) return { ok: false, message: error };
            hero.st.commercial.membership = ent;
            await audit(db, account.id, "admin_membership_revoke", target.username, target.id);
            await saveChar(db, hero);
            return { ok: true, message: `Membership revoked for ${target.username}. Owned cosmetics stay owned; member benefits stop.` };
          }
          if (args.action === "membership_cancel_admin") {
            const { ent, error } = cancelMembership(hero.st.commercial.membership, nowMs);
            if (error) return { ok: false, message: error };
            hero.st.commercial.membership = ent;
            await audit(db, account.id, "admin_membership_cancel", target.username, target.id);
            await saveChar(db, hero);
            return { ok: true, message: `Membership cancelled for ${target.username}; benefits continue until ${ent ? new Date(ent.expiresAt).toLocaleDateString() : "expiry"}.` };
          }
          if (args.action === "season_premium_grant") {
            hero.st.commercial.seasonPass = {
              ...hero.st.commercial.seasonPass, seasonId: SEASON.id,
              premium: true, premiumSource: "admin_grant", premiumGrantedAt: nowMs,
            };
            const granted = grantProductCosmetics(hero.st, SEASON_PASS_PRODUCT.id);
            await audit(db, account.id, "admin_season_premium_grant",
              `${target.username} ${SEASON.id} (staff test grant, not a sale)`, target.id);
            await saveChar(db, hero);
            return { ok: true, message: `Season premium test grant: ${target.username} can claim the ${SEASON.name} premium track. Staff grant for testing — not a sale, not revenue.${granted}` };
          }
          hero.st.commercial.seasonPass = {
            ...hero.st.commercial.seasonPass, premium: false,
            premiumSource: null, premiumGrantedAt: null,
          };
          await audit(db, account.id, "admin_season_premium_revoke", target.username, target.id);
          await saveChar(db, hero);
          return { ok: true, message: `Season premium revoked for ${target.username}. Already-claimed rewards stay claimed.` };
        }
        if (args.action === "expense_add") {
          if (!args.amountMinor || !args.expenseCategory) {
            return { ok: false, message: "Expense needs a category and an amount. Record only real operating expenses." };
          }
          const expenses = await loadExpenses(db);
          const expense: OperatingExpense = {
            id: `exp_${Date.now().toString(36)}_${expenses.length}`,
            category: args.expenseCategory.slice(0, 60),
            note: (args.notes ?? "").slice(0, 300),
            amountMinor: args.amountMinor,
            currency: (args.currency ?? "USD").toUpperCase().slice(0, 8),
            at: new Date().toISOString(), recordedBy: account.id,
          };
          expenses.unshift(expense);
          await saveExpenses(db, expenses);
          await audit(db, account.id, "admin_expense_add",
            `${expense.category} ${(expense.amountMinor / 100).toFixed(2)} ${expense.currency}`);
          return { ok: true, message: `Operating expense recorded: ${expense.category} ${(expense.amountMinor / 100).toFixed(2)} ${expense.currency}. Net profit updates in the Business tab.` };
        }
        if (args.action === "expense_delete") {
          const expenses = await loadExpenses(db);
          const next = expenses.filter((e) => e.id !== args.expenseId);
          if (next.length === expenses.length) return { ok: false, message: "Expense not found." };
          await saveExpenses(db, next);
          await audit(db, account.id, "admin_expense_delete", args.expenseId ?? "");
          return { ok: true, message: "Operating expense deleted. Net profit updates in the Business tab." };
        }
        if (args.action === "launch_approval_update") {
          // Owner-approval checklist (Super Admin only via launch_approve).
          // Recording an item never enables payments: connecting a provider
          // remains a separate explicit step after legal/tax review.
          const itemId = args.approvalItem as OwnerApprovalId | undefined;
          const def = OWNER_APPROVAL_ITEMS.find((d) => d.id === itemId);
          if (!def || !itemId) return { ok: false, message: "Choose an owner-approval checklist item." };
          const approval = await loadOwnerApproval(db);
          const done = args.approvalDone === true;
          approval.items[itemId] = {
            done, by: account.id, at: Date.now(),
            note: (args.notes ?? "").slice(0, 300),
          };
          await setSetting(db, "owner_approval", JSON.stringify(approval));
          await audit(db, account.id, "admin_launch_approval",
            `${itemId} ${done ? "recorded complete" : "reopened"}`);
          await securityEvent(db, account.id, "launch_approval",
            `Owner approval item ${itemId} ${done ? "completed" : "reopened"} by ${account.username}. Payments remain disabled.`);
          const complete = ownerApprovalComplete(approval);
          return { ok: true, message: complete
            ? "Owner-approval checklist complete. Payments are still DISABLED — connecting a provider is a separate explicit step with verified configuration."
            : `Owner approval recorded: ${def.label} ${done ? "complete" : "reopened"}. Payments remain disabled.` };
        }
        if (args.action === "beta_set_mode") {
          if (!args.betaMode) return { ok: false, message: "Choose a beta mode: invite, open or closed." };
          await setSetting(db, "beta_mode", args.betaMode);
          await audit(db, account.id, "admin_beta_mode", args.betaMode);
          await securityEvent(db, account.id, "beta_mode", `Beta registration set to ${args.betaMode} by ${account.username}`);
          return { ok: true, message: args.betaMode === "open"
            ? "🌍 Public beta OPEN: anyone can register (terms acceptance still required)."
            : args.betaMode === "invite"
              ? "✉️ Invite-only beta: new accounts need an invite code."
              : "🔒 Beta registration CLOSED: existing heroes can still log in." };
        }
        if (args.action === "beta_invite_create") {
          const code = newInviteCode();
          const expiresAt = args.expiresDays
            ? new Date(Date.now() + args.expiresDays * 24 * 3600_000) : null;
          const inserted = await db.insert(schema.betaInvites).values({
            codeHash: await sha256Hex(normalizeInvite(code)),
            label: args.name ?? "", maxUses: args.maxUses ?? 1,
            expiresAt, createdBy: account.id,
          }).returning();
          extra = { newInviteCode: code };
          await audit(db, account.id, "admin_beta_invite_create",
            `#${inserted[0]?.id} ${args.name ?? ""} maxUses=${args.maxUses ?? 1}${expiresAt ? ` expires ${expiresAt.toISOString().slice(0, 10)}` : ""}`);
          return { ok: true, message: `Invite created — share this code once (only its hash is stored): ${code}` };
        }
        if (args.action === "beta_invite_revoke") {
          const rows = await db.select().from(schema.betaInvites)
            .where(eq(schema.betaInvites.id, args.inviteId ?? -1)).limit(1);
          if (!rows[0]) return { ok: false, message: "Invite not found." };
          await db.update(schema.betaInvites).set({ revoked: 1 })
            .where(eq(schema.betaInvites.id, rows[0].id));
          await audit(db, account.id, "admin_beta_invite_revoke", `#${rows[0].id} ${rows[0].label}`);
          return { ok: true, message: `Invite #${rows[0].id} revoked.` };
        }
        if (args.action === "beta_announcement") {
          await setSetting(db, "beta_announcement", (args.description ?? "").slice(0, 300));
          await audit(db, account.id, "admin_beta_announcement", (args.description ?? "").slice(0, 120));
          return { ok: true, message: args.description
            ? "Announcement published on the status page and in-game banner."
            : "Announcement cleared." };
        }
        if (args.action === "ticket_reply") {
          const rows = await db.select().from(schema.supportTickets)
            .where(eq(schema.supportTickets.id, args.ticketId ?? -1)).limit(1);
          const ticket = rows[0];
          if (!ticket) return { ok: false, message: "Ticket not found." };
          await db.update(schema.supportTickets).set({
            status: args.ticketStatus ?? ticket.status,
            staffReply: args.reply ?? ticket.staffReply,
            repliedBy: account.id, updatedAt: new Date(),
          }).where(eq(schema.supportTickets.id, ticket.id));
          await audit(db, account.id, "admin_ticket_reply",
            `#${ticket.id} -> ${args.ticketStatus ?? ticket.status}`, ticket.accountId);
          return { ok: true, message: `Ticket #${ticket.id} updated (${args.ticketStatus ?? ticket.status}). The player sees your reply in their Kingdom Menu.` };
        }
        // Player-targeted actions.
        const target = await targetAccount();
        if (!target) return { ok: false, message: "Player account not found." };
        // Audit Fix Batch 1: cross-staff rank check — lower roles cannot
        // mute, suspend, reset, grant to, or note higher-ranked staff.
        if (target.id !== account.id && !outranks(account, target)
          && staffRole(target) !== null
          && !(args.action === "set_role" && role === "super_admin")) {
          await audit(db, account.id, "admin_denied",
            `${account.username} (${role}) tried ${args.action} on higher/equal-rank staff ${target.username} (${staffRole(target)})`, target.id);
          await securityEvent(db, account.id, "admin_denied",
            `${account.username} (${role}) tried ${args.action} on ${target.username} (${staffRole(target)})`);
          return { ok: false, adminDenied: true, message: `${target.username} holds a staff role (${(staffRole(target) ?? "").replace(/_/g, " ")}) that outranks or equals yours. This attempt was logged.` };
        }
        if (args.action === "note_add") {
          if (!args.notes) return { ok: false, message: "Write the staff note first." };
          await audit(db, account.id, "staff_note", args.notes, target.id);
          return { ok: true, message: `Staff note saved on ${target.username}.` };
        }
        if (args.action === "reset_character") {
          const char = await loadChar(db, target.id);
          if (char) await db.delete(schema.characters).where(eq(schema.characters.id, char.id));
          await db.delete(schema.listings).where(eq(schema.listings.accountId, target.id));
          await audit(db, account.id, "admin_reset_character", target.username, target.id);
          return { ok: true, message: `Hero reset for ${target.username}.` };
        }
        if (args.action === "set_role") {
          const newRole = args.role ?? "player";
          if (target.id === account.id) return { ok: false, message: "You cannot change your own role." };
          if (staffRole(target) === "super_admin" && newRole !== "super_admin") {
            const supers = (await db.select().from(schema.accounts)).filter((a) => staffRole(a) === "super_admin");
            if (supers.length <= 1) return { ok: false, message: "Cannot demote the last Super Admin." };
          }
          await db.update(schema.accounts).set({ role: newRole })
            .where(eq(schema.accounts.id, target.id));
          await audit(db, account.id, "admin_set_role", `${target.username} ${staffRole(target) ?? "player"} -> ${newRole}`, target.id);
          await securityEvent(db, target.id, "role_change", `${target.username} role set to ${newRole} by ${account.username}`);
          return { ok: true, message: `${target.username} is now ${newRole.replace(/_/g, " ")}.` };
        }
        if (args.action === "mute_player" || args.action === "unmute_player") {
          if (target.id === account.id) return { ok: false, message: "You cannot mute yourself." };
          if (args.action === "unmute_player") {
            await db.delete(schema.chatMutes).where(eq(schema.chatMutes.accountId, target.id));
            await audit(db, account.id, "admin_unmute", target.username, target.id);
            return { ok: true, message: `${target.username} unmuted.` };
          }
          const minutes = args.minutes ?? 60;
          const until = new Date(Date.now() + minutes * 60_000);
          const existingMute = await db.select().from(schema.chatMutes)
            .where(eq(schema.chatMutes.accountId, target.id)).limit(1);
          if (existingMute[0]) {
            await db.update(schema.chatMutes)
              .set({ mutedUntil: until, mutedBy: account.id, reason: args.notes ?? "Moderator mute" })
              .where(eq(schema.chatMutes.accountId, target.id));
          } else {
            await db.insert(schema.chatMutes).values({
              accountId: target.id, mutedUntil: until, mutedBy: account.id, reason: args.notes ?? "Moderator mute",
            });
          }
          await audit(db, account.id, "admin_mute", `${target.username} for ${minutes} min${args.notes ? `: ${args.notes}` : ""}`, target.id);
          return { ok: true, message: `${target.username} muted for ${minutes} minutes.` };
        }
        if (args.action === "set_disabled") {
          if (target.id === account.id) return { ok: false, message: "You cannot suspend yourself." };
          if (staffRole(target) === "super_admin" && args.disabled) {
            return { ok: false, message: "A Super Admin cannot be suspended. Demote the role first (Super Admin only)." };
          }
          await db.update(schema.accounts).set({ disabled: args.disabled ? 1 : 0 })
            .where(eq(schema.accounts.id, target.id));
          if (args.disabled) {
            await db.delete(schema.sessions).where(eq(schema.sessions.accountId, target.id));
            await db.delete(schema.presence).where(eq(schema.presence.accountId, target.id));
          }
          await audit(db, account.id, "admin_set_disabled", `${target.username} -> ${args.disabled ? "suspended" : "active"}${args.notes ? `: ${args.notes}` : ""}`, target.id);
          return { ok: true, message: `${target.username} ${args.disabled ? "suspended and signed out" : "reinstated"}.` };
        }
        const char = await loadChar(db, target.id);
        if (!char) return { ok: false, message: `${target.username} has no hero yet.` };
        if (args.action === "grant_gold") {
          const amount = args.amount ?? 0;
          if (amount < 1 || amount > 10000) return { ok: false, message: "Grant amount must be 1–10,000 SNOW GOLD." };
          if (!args.notes) return { ok: false, message: "Currency grants require a recorded reason (strict authorization + audit)." };
          await gainGold(db, target.id, char.id, char.st, amount, `Admin grant from ${account.username}: ${args.notes}`);
          await saveChar(db, char);
          await audit(db, account.id, "admin_grant_gold", `${amount} to ${target.username}: ${args.notes}`, target.id);
          return { ok: true, message: `Granted ${amount} SNOW GOLD to ${char.st.name} (reason recorded in ledger + audit).` };
        }
        if (args.action === "grant_item") {
          if (!args.item || !ITEMS[args.item]) return { ok: false, message: "Unknown item." };
          // Audit Fix Batch 1: reason required, per-grant cap, confirmation
          // for large grants (enforced above), full audit trail.
          if (!args.notes?.trim()) {
            return { ok: false, message: "Item grants require a recorded reason (strict authorization + audit)." };
          }
          const qty = args.amount ?? 1;
          if (!Number.isInteger(qty) || qty < 1 || qty > 25) {
            return { ok: false, message: "Grant quantity must be 1–25 items per grant." };
          }
          give(char.st, args.item, qty);
          await saveChar(db, char);
          await audit(db, account.id, "admin_grant_item",
            `${qty}x ${ITEMS[args.item]?.name} to ${target.username}: ${args.notes.trim()}`, target.id);
          return { ok: true, message: `Granted ${qty}× ${ITEMS[args.item]?.icon} ${ITEMS[args.item]?.name} to ${char.st.name} (reason recorded in audit).` };
        }
        return { ok: false, message: "Unknown admin action." };
      });
      // Attach command-center data only for staff, filtered by permission.
      const db = ctx.db<typeof schema>();
      const account = await resolveSession(db, args.sessionToken);
      const role = account ? staffRole(account) : null;
      let adminData: unknown = null;
      // Audit Fix Batch 1: a denied admin action returns NO command-center
      // overview, even for staff whose role lacks that one permission.
      const denied = (out as { adminDenied?: boolean }).adminDenied === true
        // Idempotent replay of a denied request loses the flag; the stored
        // denial message still identifies it.
        || ((out as { ok?: boolean }).ok === false
          && /cannot do that|cannot export|outranks or equals/.test((out as { message?: string }).message ?? ""));
      if (account && role && !denied) {
        adminData = await adminOverview(db, account, role, args, extra);
      }
      return { ...out, admin: adminData };
    },
  }),

} satisfies ActionsModule;
