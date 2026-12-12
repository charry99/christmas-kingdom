// Christmas Kingdom — Commercial Launch architecture (2026-12-12).
//
// HARD RULES encoded here, not just documented:
// - Real payments are DISABLED. There is no provider, no API key, no live
//   checkout endpoint, and every order/webhook entry point rejects while
//   PAYMENTS_ENABLED is false. Nothing in this file can charge anyone.
// - Core gameplay is free. Every real-money product below is cosmetic or
//   social only: no combat strength, no XP, no competitive power, no
//   gambling, no random paid loot boxes. Prices are placeholders set by the
//   owner later (priceMinor is null until then) and are marked not-on-sale.
// - SNOW GOLD is internal game currency only. It never appears in the
//   real-money catalog and is never converted to or from real money.
// - Entitlements (membership / season premium) can be granted by staff for
//   testing. A staff grant is not a sale and never counts as revenue.
//
// Storage (no schema migration this phase — verified backup pending):
// entitlements + onboarding + appearance slots live inside the existing
// character JSON state; operating expenses live in the existing settings
// table as JSON; sponsor campaign metadata lives in the existing
// sponsorships.notes column as JSON. Orders, payment transactions, refunds
// and per-account (multi-hero) entitlements need new tables and are gated
// on verified backup + migration — see COMMERCIAL-LAUNCH-REPORT.md.

// ---------------------------------------------------------------- flags
export const PAYMENTS_ENABLED = false as const;
export const PAYMENT_PROVIDER: string | null = null;
export const PAYMENTS_DISABLED_MESSAGE =
  "Payments are not enabled yet. Christmas Kingdom is free to play, and no real-money purchases are on sale. Nothing was charged.";

// ------------------------------------------------------------- products
export type ProductKind = "membership" | "season_pass" | "supporter_pack" | "cosmetic_bundle";
export interface RealMoneyProduct {
  id: string;
  kind: ProductKind;
  name: string;
  desc: string;
  /** Placeholder only. null = owner has not set a price; never chargeable. */
  priceMinor: number | null;
  currency: string;
  priceLabel: string;
  periodDays: number | null;
  cosmeticOnly: true;
  benefits: string[];
  /** Cosmetic ids granted on entitlement (all price-0 / earnable-only). */
  grantsCosmetics: string[];
  grantsBadge: string | null;
}

export const MEMBERSHIP_PLANS: RealMoneyProduct[] = [
  {
    id: "membership_monthly", kind: "membership",
    name: "Kingdom Membership · Monthly",
    desc: "Optional supporter membership. Cosmetic and social benefits only — combat strength, XP and rankings stay identical for everyone.",
    priceMinor: null, currency: "INR",
    priceLabel: "Price to be announced by the owner — not yet on sale",
    periodDays: 30, cosmeticOnly: true,
    benefits: [
      "Exclusive member outfit, emote and profile theme (cosmetic only)",
      "Member profile badge shown next to your hero name",
      "5 character appearance slots (free heroes keep 1)",
      "Member-only social lounge and member emotes (design; opens with payments)",
      "No XP, gold, combat or ranking advantage — ever",
    ],
    grantsCosmetics: ["cos_member_outfit", "cos_emote_member_wave", "cos_theme_member"],
    grantsBadge: "badge_member",
  },
  {
    id: "membership_annual", kind: "membership",
    name: "Kingdom Membership · Annual",
    desc: "The same cosmetic/social membership for a full year. Essential gameplay is never locked behind membership.",
    priceMinor: null, currency: "INR",
    priceLabel: "Price to be announced by the owner — not yet on sale",
    periodDays: 365, cosmeticOnly: true,
    benefits: [
      "Everything in monthly membership for 12 months",
      "Annual member mount appearance (cosmetic only, no speed advantage)",
      "Member profile badge shown next to your hero name",
      "5 character appearance slots (free heroes keep 1)",
      "No XP, gold, combat or ranking advantage — ever",
    ],
    grantsCosmetics: ["cos_member_outfit", "cos_emote_member_wave", "cos_theme_member", "cos_mount_member"],
    grantsBadge: "badge_member",
  },
];

export const SEASON_PASS_PRODUCT: RealMoneyProduct = {
  id: "season_pass_eternal_winter_s1", kind: "season_pass",
  name: "Eternal Winter Season Pass · Premium track",
  desc: "Unlocks the premium cosmetic reward track for Season 1. The free track is open to every hero. Rewards are fixed and listed in advance — no random loot boxes.",
  priceMinor: null, currency: "INR",
  priceLabel: "Price to be announced by the owner — not yet on sale",
  periodDays: null, cosmeticOnly: true,
  benefits: [
    "Premium cosmetic track: outfit, pet, mount appearance, weapon skin, emote, theme",
    "Free track stays free for everyone",
    "No XP, gold-rate or competitive advantage",
  ],
  grantsCosmetics: [],
  grantsBadge: "badge_season_s1",
};

export const SUPPORTER_PACKS: RealMoneyProduct[] = [
  {
    id: "supporter_founder", kind: "supporter_pack",
    name: "Founder Supporter Pack",
    desc: "One-time cosmetic supporter bundle with founder recognition. No financial return or investment benefit is promised or implied.",
    priceMinor: null, currency: "INR",
    priceLabel: "Price to be announced by the owner — not yet on sale",
    periodDays: null, cosmeticOnly: true,
    benefits: ["Founder outfit and profile theme", "Founder badge", "Exclusive emote"],
    grantsCosmetics: ["cos_supporter_outfit", "cos_theme_founder", "cos_emote_snow_angel"],
    grantsBadge: "badge_founder",
  },
];

// Cosmetic collection bundles (Beta 0.15.0). Same hard rules: cosmetic
// only, fixed contents listed in advance, no random loot boxes, price null
// until the owner sets it, not on sale while payments are disabled. Every
// granted cosmetic is also earnable/purchasable with SNOW GOLD in-game, so
// real money is never the only path.
export const COLLECTION_PRODUCTS: RealMoneyProduct[] = [
  {
    id: "bundle_aurora_nights", kind: "cosmetic_bundle",
    name: "Aurora Nights Collection Bundle",
    desc: "Aurora Night outfit, aurora weapon skin and snowflake halo in one fixed bundle.",
    priceMinor: null, currency: "INR",
    priceLabel: "Price to be announced by the owner — not yet on sale",
    periodDays: null, cosmeticOnly: true,
    benefits: [
      "Aurora Night Outfit + Aurora Weapon Skin + Snowflake Halo",
      "Also available individually for SNOW GOLD earned in-game",
      "No stats, XP or competitive advantage",
    ],
    grantsCosmetics: ["cos_outfit_aurora", "cos_weapon_aurora", "cos_char_halo"],
    grantsBadge: null,
  },
  {
    id: "bundle_companions", kind: "cosmetic_bundle",
    name: "Companion Collection Bundle",
    desc: "Arctic fox, hearth cat and festive penguin companions in one fixed bundle.",
    priceMinor: null, currency: "INR",
    priceLabel: "Price to be announced by the owner — not yet on sale",
    periodDays: null, cosmeticOnly: true,
    benefits: [
      "Arctic Fox + Hearth Cat + Festive Penguin companions",
      "Also available individually for SNOW GOLD earned in-game",
      "Companions are appearance only — no stats",
    ],
    grantsCosmetics: ["cos_pet_fox", "cos_pet_cat", "cos_pet_penguin"],
    grantsBadge: null,
  },
  {
    id: "bundle_gilded_celebration", kind: "cosmetic_bundle",
    name: "Gilded Celebration Bundle",
    desc: "Gilded Celebration outfit, crystal sleigh appearance and aurora owl companion.",
    priceMinor: null, currency: "INR",
    priceLabel: "Price to be announced by the owner — not yet on sale",
    periodDays: null, cosmeticOnly: true,
    benefits: [
      "Gilded Celebration Outfit + Crystal Sleigh Appearance + Aurora Owl Companion",
      "Also available individually for SNOW GOLD earned in-game",
      "Mount appearance only — no speed advantage",
    ],
    grantsCosmetics: ["cos_outfit_gilded", "cos_mount_crystal", "cos_pet_aurora_owl"],
    grantsBadge: null,
  },
];

export const PRODUCT_CATALOG: RealMoneyProduct[] = [
  ...MEMBERSHIP_PLANS, SEASON_PASS_PRODUCT, ...SUPPORTER_PACKS, ...COLLECTION_PRODUCTS,
];
export function productById(id: string): RealMoneyProduct | null {
  return PRODUCT_CATALOG.find((p) => p.id === id) ?? null;
}

// ---------------------------------------------------------- entitlements
export type MembershipSource = "admin_grant" | "purchase";
export interface MembershipEntitlement {
  planId: string;
  source: MembershipSource;
  grantedAt: number;
  expiresAt: number;
  cancelledAt: number | null;
  revokedAt: number | null;
  grantedBy: number | null;
}
export type MembershipStatus = "none" | "active" | "cancelled" | "expired" | "revoked";

export function membershipStatus(ent: MembershipEntitlement | null, now: number): MembershipStatus {
  if (!ent) return "none";
  if (ent.revokedAt !== null) return "revoked";
  if (now >= ent.expiresAt) return "expired";
  if (ent.cancelledAt !== null) return "cancelled"; // access continues to expiry
  return "active";
}
export function isMember(ent: MembershipEntitlement | null, now: number): boolean {
  const s = membershipStatus(ent, now);
  return s === "active" || s === "cancelled";
}
/** Staff test grant. Extends from the later of now / current expiry. */
export function grantMembership(
  current: MembershipEntitlement | null, planId: string, days: number,
  grantedBy: number | null, now: number,
): MembershipEntitlement {
  const base = current && current.revokedAt === null && current.expiresAt > now
    ? current.expiresAt : now;
  return {
    planId, source: "admin_grant", grantedAt: now,
    expiresAt: base + Math.max(1, Math.floor(days)) * 24 * 3600_000,
    cancelledAt: null, revokedAt: null, grantedBy,
  };
}
export function cancelMembership(
  ent: MembershipEntitlement | null, now: number,
): { ent: MembershipEntitlement | null; error: string | null } {
  if (!ent || !isMember(ent, now)) return { ent, error: "No active membership to cancel." };
  if (ent.cancelledAt !== null) return { ent, error: "Membership is already cancelled; access continues until expiry." };
  // Cancellation stops renewal; it never removes already-paid/granted time.
  return { ent: { ...ent, cancelledAt: now }, error: null };
}
export function revokeMembership(
  ent: MembershipEntitlement | null, now: number,
): { ent: MembershipEntitlement | null; error: string | null } {
  if (!ent) return { ent, error: "No membership on this hero." };
  if (ent.revokedAt !== null) return { ent, error: "Membership is already revoked." };
  return { ent: { ...ent, revokedAt: now }, error: null };
}
export const FREE_APPEARANCE_SLOTS = 1;
export const MEMBER_APPEARANCE_SLOTS = 5;
export function appearanceSlotLimit(ent: MembershipEntitlement | null, now: number): number {
  return isMember(ent, now) ? MEMBER_APPEARANCE_SLOTS : FREE_APPEARANCE_SLOTS;
}

// ------------------------------------------------------------ season pass
export interface SeasonMission {
  id: string; name: string; desc: string; counter: string; target: number; points: number;
}
export interface SeasonTierReward {
  tier: number; points: number;
  free: { gold: number; cosmeticId?: string; item?: string; label: string };
  premium: { gold: number; cosmeticId?: string; item?: string; label: string };
}
export const SEASON = {
  id: "eternal_winter_s1",
  name: "Eternal Winter · Season 1",
  desc: "Seasonal missions use the same server counters as quests and events. Points are capped per mission so progress is transparent and cannot be farmed past the listed maximum.",
  missions: [
    { id: "s1_daily", name: "Daily Devotion", desc: "Claim the daily gift", counter: "daily_claim", target: 7, points: 70 },
    { id: "s1_quests", name: "Questing Hero", desc: "Complete quests", counter: "quest_done", target: 15, points: 150 },
    { id: "s1_gather", name: "Kingdom Gatherer", desc: "Gather wood, fish, crops and ore", counter: "gather_total", target: 60, points: 120 },
    { id: "s1_craft", name: "Workshop Hands", desc: "Craft toys and gifts", counter: "craft_toy", target: 12, points: 120 },
    { id: "s1_explore", name: "Winter Explorer", desc: "Discover zones across the fourteen worlds", counter: "explore_zone", target: 18, points: 180 },
    { id: "s1_community", name: "Community Spirit", desc: "Contribute decorations to the community tree", counter: "contribute_decoration", target: 10, points: 100 },
    { id: "s1_arena", name: "Fair Competitor", desc: "Win snowball battles (free entry, capped daily)", counter: "snowball_win", target: 8, points: 80 },
    { id: "s1_boss", name: "Dragon Ally", desc: "Land cooperative boss hits", counter: "coop_boss_hit", target: 20, points: 100 },
  ] as SeasonMission[],
  tiers: [
    { tier: 1, points: 50, free: { gold: 60, label: "60 SNOW GOLD" }, premium: { gold: 0, cosmeticId: "cos_emote_snowball_toss", label: "Snowball Toss emote" } },
    { tier: 2, points: 120, free: { gold: 80, item: "decoration", label: "80 SNOW GOLD + Tree Decoration" }, premium: { gold: 100, label: "100 SNOW GOLD" } },
    { tier: 3, points: 200, free: { gold: 0, cosmeticId: "cos_theme_frost", label: "Frost Profile Theme" }, premium: { gold: 0, cosmeticId: "cos_weapon_frost", label: "Frost Weapon Skin" } },
    { tier: 4, points: 300, free: { gold: 140, label: "140 SNOW GOLD" }, premium: { gold: 0, cosmeticId: "cos_pet_snow_fox", label: "Snow Fox pet appearance" } },
    { tier: 5, points: 420, free: { gold: 0, cosmeticId: "cos_emote_jingle", label: "Jingle Dance emote" }, premium: { gold: 200, item: "gift_box", label: "200 SNOW GOLD + Wrapped Gift" } },
    { tier: 6, points: 550, free: { gold: 200, label: "200 SNOW GOLD" }, premium: { gold: 0, cosmeticId: "cos_outfit_season_s1", label: "Eternal Winter outfit" } },
    { tier: 7, points: 700, free: { gold: 0, cosmeticId: "cos_town_lanterns", label: "Festival Lanterns town decoration" }, premium: { gold: 0, cosmeticId: "cos_theme_aurora", label: "Aurora Profile Theme" } },
    { tier: 8, points: 860, free: { gold: 300, item: "royal_gift", label: "300 SNOW GOLD + Royal Gift" }, premium: { gold: 0, cosmeticId: "cos_mount_season_s1", label: "Eternal Winter sleigh appearance" } },
  ] as SeasonTierReward[],
};
export function seasonMissionProgress(counters: Record<string, number>) {
  return SEASON.missions.map((m) => {
    const raw = Math.max(0, Math.floor(counters[m.counter] ?? 0));
    const progress = Math.min(raw, m.target);
    const earned = Math.floor((progress / m.target) * m.points);
    return { ...m, progress, earned, complete: progress >= m.target };
  });
}
export function seasonPoints(counters: Record<string, number>): number {
  return seasonMissionProgress(counters).reduce((s, m) => s + m.earned, 0);
}
export interface SeasonPassState {
  seasonId: string;
  premium: boolean;
  premiumSource: "admin_grant" | "purchase" | null;
  premiumGrantedAt: number | null;
  claimedFree: number[];
  claimedPremium: number[];
}
export function emptySeasonPass(): SeasonPassState {
  return { seasonId: SEASON.id, premium: false, premiumSource: null, premiumGrantedAt: null, claimedFree: [], claimedPremium: [] };
}
export function seasonClaimError(
  pass: SeasonPassState, track: "free" | "premium", tier: number, points: number,
): string | null {
  const def = SEASON.tiers.find((t) => t.tier === tier);
  if (!def) return "That season tier does not exist.";
  if (pass.seasonId !== SEASON.id) return "That pass belongs to a previous season.";
  if (track === "premium" && !pass.premium) {
    return "The premium track is not unlocked on this hero. It is not on sale yet — staff can grant it for testing.";
  }
  const claimed = track === "free" ? pass.claimedFree : pass.claimedPremium;
  if (claimed.includes(tier)) return `Tier ${tier} ${track} reward is already claimed.`;
  if (points < def.points) return `Tier ${tier} needs ${def.points} season points (you have ${points}).`;
  return null;
}

// ------------------------------------------------------------- onboarding
export interface OnboardingStep {
  id: string; title: string; desc: string; counter: string; target: number;
  rewardGold: number; panel: string; actionLabel: string;
}
export const ONBOARDING_STEPS: OnboardingStep[] = [
  { id: "welcome_gift", title: "Claim your daily gift", desc: "Every day starts with a free gift of SNOW GOLD, a Lost Present and full energy.", counter: "daily_claim", target: 1, rewardGold: 25, panel: "events", actionLabel: "Open events" },
  { id: "first_timber", title: "Chop your first pine", desc: "Travel to Snowflake Forest and tap a Christmas pine to gather wood.", counter: "gather_wood", target: 3, rewardGold: 25, panel: "map", actionLabel: "Open world map" },
  { id: "starter_quest", title: "Complete a starter quest", desc: "Accept “First Timber” or Chapter 1 from the Quest Journal, finish it, then claim the reward.", counter: "quest_done", target: 1, rewardGold: 40, panel: "quests", actionLabel: "Open quest journal" },
  { id: "first_craft", title: "Craft in the Workshop", desc: "Turn pine and iron into a toy in Santa's Workshop. Crafting feeds deliveries and community goals.", counter: "craft_toy", target: 1, rewardGold: 40, panel: "craft", actionLabel: "Open crafting" },
  { id: "explore_kingdom", title: "Discover 4 areas", desc: "Walk into new districts and zones. Exploration pays XP and unlocks the Mines (total Lv 12) and Ice Kingdom (total Lv 20).", counter: "explore_zone", target: 4, rewardGold: 50, panel: "map", actionLabel: "Open world map" },
  { id: "meet_kingdom", title: "Join the community", desc: "Hang a decoration on the community tree, or contribute to a shared goal in Events.", counter: "contribute_decoration", target: 1, rewardGold: 50, panel: "events", actionLabel: "Open events" },
];
export interface OnboardingState {
  welcomedAt: number | null;
  dismissedAt: number | null;
  completedAt: number | null;
  claimedSteps: string[];
}
export function emptyOnboarding(): OnboardingState {
  return { welcomedAt: null, dismissedAt: null, completedAt: null, claimedSteps: [] };
}
export function onboardingProgress(counters: Record<string, number>, state: OnboardingState) {
  const steps = ONBOARDING_STEPS.map((s) => {
    const progress = Math.min(Math.max(0, Math.floor(counters[s.counter] ?? 0)), s.target);
    return { ...s, progress, done: progress >= s.target, claimed: state.claimedSteps.includes(s.id) };
  });
  const doneCount = steps.filter((s) => s.done).length;
  return {
    steps, doneCount, total: steps.length,
    complete: doneCount === steps.length,
    next: steps.find((s) => !s.done) ?? null,
  };
}

// ------------------------------------------- payment provider abstraction
// Design only. A real provider (Razorpay/Cashfree/PayU/Stripe) implements
// this interface after owner approval + KYC + legal setup. Until then the
// only implementation is DisabledPaymentProvider and every entry rejects.
export interface PaymentProviderConfig {
  provider: string;
  keyId: string; // public key id only; secrets never live in game code/DB
  currency: string;
  webhookSecretConfigured: boolean;
}
export interface OrderDraft {
  productId: string;
  accountId: number;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  status: "created" | "paid" | "failed" | "refunded" | "cancelled";
  createdAt: number;
}
export interface PaymentProvider {
  readonly name: string;
  createOrder(draft: OrderDraft): Promise<{ ok: boolean; providerOrderId?: string; error?: string }>;
  verifyPayment(providerOrderId: string, providerPaymentId: string, signature: string): Promise<boolean>;
  refund(providerPaymentId: string, amountMinor: number): Promise<{ ok: boolean; error?: string }>;
}
export class DisabledPaymentProvider implements PaymentProvider {
  readonly name = "none (not activated)";
  async createOrder(): Promise<{ ok: boolean; error: string }> {
    return { ok: false, error: PAYMENTS_DISABLED_MESSAGE };
  }
  async verifyPayment(): Promise<boolean> { return false; }
  async refund(): Promise<{ ok: boolean; error: string }> {
    return { ok: false, error: PAYMENTS_DISABLED_MESSAGE };
  }
}
export function paymentProvider(): PaymentProvider {
  // Deliberately no branch that can return a live provider in this phase.
  return new DisabledPaymentProvider();
}
/** Server-side price verification: the client never sets the amount. */
export function verifyOrderPrice(productId: string, amountMinor: number, currency: string): string | null {
  const product = productById(productId);
  if (!product) return "Unknown product.";
  if (!PAYMENTS_ENABLED || product.priceMinor === null) return PAYMENTS_DISABLED_MESSAGE;
  if (amountMinor !== product.priceMinor) return "Amount does not match the server catalog price.";
  if (currency.toUpperCase() !== product.currency) return "Currency does not match the server catalog.";
  return null;
}
export function createOrderDraft(
  productId: string, accountId: number, idempotencyKey: string, now: number,
): { ok: boolean; order?: OrderDraft; error?: string } {
  const product = productById(productId);
  if (!product) return { ok: false, error: "Unknown product." };
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 80) {
    return { ok: false, error: "A valid idempotency key is required so retries cannot double-charge." };
  }
  if (!PAYMENTS_ENABLED || product.priceMinor === null) {
    return { ok: false, error: PAYMENTS_DISABLED_MESSAGE };
  }
  return {
    ok: true,
    order: {
      productId, accountId, amountMinor: product.priceMinor, currency: product.currency,
      idempotencyKey, status: "created", createdAt: now,
    },
  };
}
const ORDER_TRANSITIONS: Record<OrderDraft["status"], OrderDraft["status"][]> = {
  created: ["paid", "failed", "cancelled"],
  paid: ["refunded"],
  failed: [],
  refunded: [],
  cancelled: [],
};
export function orderTransitionError(from: OrderDraft["status"], to: OrderDraft["status"]): string | null {
  return ORDER_TRANSITIONS[from].includes(to)
    ? null : `Order cannot move from ${from} to ${to}.`;
}
/**
 * Signed webhook validation design (HMAC-SHA256 over the raw payload,
 * constant-time compare). While payments are disabled the handler rejects
 * before any signature work, so no webhook can grant anything.
 */
export async function verifyWebhookSignature(
  payload: string, signatureHex: string, secret: string,
): Promise<boolean> {
  if (!secret || !/^[0-9a-fA-F]{64}$/.test(signatureHex)) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
  const expected = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = signatureHex.toLowerCase();
  let diff = expected.length ^ given.length;
  for (let i = 0; i < Math.min(expected.length, given.length); i++) {
    diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  }
  return diff === 0;
}
export async function handlePaymentWebhook(
  payload: string, signature: string,
): Promise<{ ok: boolean; error: string }> {
  void payload; void signature;
  if (!PAYMENTS_ENABLED) return { ok: false, error: PAYMENTS_DISABLED_MESSAGE };
  return { ok: false, error: "No payment provider is configured." };
}
/** Revenue definitions. SNOW GOLD is never part of any figure here. */
export const REVENUE_DEFINITIONS = {
  grossRevenue: "Sum of verified successful customer payments + verified sponsorship payments, per currency. $0 while no provider is connected and no sponsorship payment is recorded.",
  refunds: "Verified refunds returned to customers. $0 while payments are disabled; sponsor payment reversal is gated on backup + migration.",
  paymentFees: "Provider fees on verified payments. $0 while payments are disabled.",
  operatingExpenses: "Staff-recorded operating expenses (hosting, tools, marketing), per currency, entered in the Business dashboard.",
  netProfit: "Gross revenue − refunds − payment fees − operating expenses, computed per currency. Currencies are never mixed or converted without a recorded rate.",
  snowGold: "Internal game currency. Cosmetic sales in SNOW GOLD are reported separately and never added to real-money revenue.",
} as const;

// ------------------------------------------------------- sponsor metadata
export type SponsorCampaignType = "seasonal_event" | "brand_placement" | "community_competition" | "cosmetic_collection" | "general";
export interface SponsorMeta {
  agreementApproved: boolean;
  campaignType: SponsorCampaignType;
  placement: string;
  text: string;
}
const CAMPAIGN_TYPES: SponsorCampaignType[] = [
  "seasonal_event", "brand_placement", "community_competition", "cosmetic_collection", "general",
];
/** notes column holds JSON meta; legacy plain text = unapproved agreement. */
export function parseSponsorMeta(notes: string): SponsorMeta {
  try {
    const v = JSON.parse(notes) as Partial<SponsorMeta>;
    if (v && typeof v === "object" && "agreementApproved" in v) {
      return {
        agreementApproved: v.agreementApproved === true,
        campaignType: CAMPAIGN_TYPES.includes(v.campaignType as SponsorCampaignType)
          ? v.campaignType as SponsorCampaignType : "general",
        placement: typeof v.placement === "string" ? v.placement.slice(0, 80) : "",
        text: typeof v.text === "string" ? v.text.slice(0, 500) : "",
      };
    }
  } catch { /* legacy plain-text notes */ }
  return { agreementApproved: false, campaignType: "general", placement: "", text: notes.slice(0, 500) };
}
export function encodeSponsorMeta(meta: SponsorMeta): string {
  return JSON.stringify({
    agreementApproved: meta.agreementApproved === true,
    campaignType: CAMPAIGN_TYPES.includes(meta.campaignType) ? meta.campaignType : "general",
    placement: meta.placement.slice(0, 80),
    text: meta.text.slice(0, 500),
  });
}
/** A sponsor is displayable only with an approved agreement, active status,
 *  and inside its start/end window. Anything else is never shown. */
export function sponsorDisplayable(
  sp: { status: string; notes: string; startsAt: Date | null; endsAt: Date | null },
  now: number,
): boolean {
  if (sp.status !== "active") return false;
  if (!parseSponsorMeta(sp.notes).agreementApproved) return false;
  if (sp.startsAt && sp.startsAt.getTime() > now) return false;
  if (sp.endsAt && sp.endsAt.getTime() < now) return false;
  return true;
}

// ------------------------------------------------------------ expenses
export interface OperatingExpense {
  id: string;
  category: string;
  note: string;
  amountMinor: number;
  currency: string;
  at: string; // ISO date
  recordedBy: number | null;
}
export function parseExpenses(raw: string | null): OperatingExpense[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((e): e is OperatingExpense =>
      !!e && typeof e === "object"
      && typeof (e as OperatingExpense).id === "string"
      && Number.isInteger((e as OperatingExpense).amountMinor)
      && (e as OperatingExpense).amountMinor > 0
      && typeof (e as OperatingExpense).currency === "string").slice(0, 200);
  } catch { return []; }
}
export interface CurrencyTotals {
  currency: string; grossMinor: number; refundsMinor: number;
  feesMinor: number; expensesMinor: number; netMinor: number;
}
export function netProfitByCurrency(
  gross: { currency: string; amountMinor: number }[],
  refunds: { currency: string; amountMinor: number }[],
  fees: { currency: string; amountMinor: number }[],
  expenses: OperatingExpense[],
): CurrencyTotals[] {
  const map = new Map<string, CurrencyTotals>();
  const row = (currency: string) => {
    const key = currency.toUpperCase();
    let r = map.get(key);
    if (!r) {
      r = { currency: key, grossMinor: 0, refundsMinor: 0, feesMinor: 0, expensesMinor: 0, netMinor: 0 };
      map.set(key, r);
    }
    return r;
  };
  for (const g of gross) row(g.currency).grossMinor += g.amountMinor;
  for (const r of refunds) row(r.currency).refundsMinor += r.amountMinor;
  for (const f of fees) row(f.currency).feesMinor += f.amountMinor;
  for (const e of expenses) row(e.currency).expensesMinor += e.amountMinor;
  for (const r of map.values()) {
    r.netMinor = r.grossMinor - r.refundsMinor - r.feesMinor - r.expensesMinor;
  }
  return [...map.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}
