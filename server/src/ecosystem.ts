// Christmas Kingdom — Ecosystem 2.0 (Beta 0.16.0, pure logic).
//
// Multi-product expansion WITHOUT duplicate systems and WITHOUT a schema
// migration (the verified-backup gate is still pending owner action):
//   - Unified authentication: the existing accounts/sessions/roles only.
//     Sponsor dashboards are an account->sponsor link, not a new login.
//   - New state lives in one bounded, pruned settings JSON key
//     ("ecosystem_state_v1"): profile privacy/showcase, guild announcement/
//     rules/events, creator videos/campaigns, sponsor applications/links,
//     cosmetic marketplace escrow listings, marketplace reports.
//   - SNOW GOLD still moves only through the ledger helper in actions.ts.
//     Cosmetic trading is SNOW GOLD only, escrowed server-side, and only
//     for cosmetics with verified store/trade provenance. Earnable,
//     membership, season and supporter cosmetics can never be traded.
//     There is no real-money cash-out or asset transfer of any kind.
//   - Payments stay disabled; membership is cosmetic/social architecture
//     only. Nothing here invents users, revenue or statistics.

export type ProfileVisibility = "public" | "members" | "private";
export const PROFILE_VISIBILITIES: ProfileVisibility[] = ["public", "members", "private"];
export const PROFILE_FRAMES = ["evergreen", "frost", "aurora", "crimson", "gold"] as const;
export type ProfileFrame = (typeof PROFILE_FRAMES)[number];
/** Frames any hero may use; the rest are a Kingdom Plus cosmetic perk. */
export const FREE_PROFILE_FRAMES: ProfileFrame[] = ["evergreen", "frost"];

export interface ProfilePrivacy {
  visibility: ProfileVisibility;
  showStats: boolean;
  showAchievements: boolean;
  showGuild: boolean;
  showLinks: boolean;
  showcaseBadge: string | null;
  showcaseCosmetic: string | null;
  frame: ProfileFrame;
  updatedAt: number;
}
export function defaultPrivacy(): ProfilePrivacy {
  // Preserves the pre-Ecosystem behaviour: profiles were visible to
  // logged-in heroes in the Community hub, never to logged-out visitors.
  return {
    visibility: "members", showStats: true, showAchievements: true,
    showGuild: true, showLinks: true, showcaseBadge: null,
    showcaseCosmetic: null, frame: "evergreen", updatedAt: 0,
  };
}
/** Who may see a profile. The owner always sees their own. */
export function canViewProfile(
  privacy: ProfilePrivacy, viewerAccountId: number | null, ownerAccountId: number,
): boolean {
  if (viewerAccountId !== null && viewerAccountId === ownerAccountId) return true;
  if (privacy.visibility === "public") return true;
  if (privacy.visibility === "members") return viewerAccountId !== null;
  return false;
}

export interface GuildMeta {
  announcement: string; rules: string; updatedBy: number; updatedAt: number;
}
export interface GuildEvent {
  id: string; guildId: number; title: string; desc: string;
  startsAt: number; endsAt: number; createdBy: number;
  status: "scheduled" | "cancelled"; rsvps: number[]; at: number;
}
export type ReviewStatus = "pending" | "approved" | "rejected";
export interface CreatorVideo {
  id: string; accountId: number; title: string; url: string; platform: string;
  status: ReviewStatus; at: number; reviewedBy: number | null; reviewNote: string;
}
export interface CreatorCampaign {
  id: string; accountId: number; title: string; desc: string;
  startsAt: number; endsAt: number;
  status: ReviewStatus | "cancelled"; at: number; reviewedBy: number | null;
}
export interface SponsorApplication {
  id: string; accountId: number; brand: string; contact: string; website: string;
  campaignType: string; placement: string; budgetNote: string; message: string;
  status: ReviewStatus; at: number; reviewedBy: number | null; sponsorId: number | null;
}
export interface CosmeticListing {
  id: string; sellerId: number; sellerName: string; cosmeticId: string;
  price: number; at: number; expiresAt: number;
  status: "active" | "sold" | "cancelled" | "removed" | "expired";
  buyerId: number | null; buyerName: string | null; soldAt: number | null; fee: number | null;
}
export interface MarketReport {
  id: string; reporterId: number; kind: "item" | "cosmetic"; listingId: string;
  reason: string; detail: string;
  status: "open" | "resolved" | "dismissed"; at: number; resolvedBy: number | null;
}

export interface EcosystemState {
  version: 1;
  privacy: Record<string, ProfilePrivacy>;
  guildMeta: Record<string, GuildMeta>;
  guildEvents: GuildEvent[];
  creatorVideos: CreatorVideo[];
  creatorCampaigns: CreatorCampaign[];
  sponsorApplications: SponsorApplication[];
  /** sponsorId -> accountId allowed to view that sponsor's dashboard. */
  sponsorLinks: Record<string, number>;
  cosmeticListings: CosmeticListing[];
  marketReports: MarketReport[];
}
export function emptyEcosystemState(): EcosystemState {
  return {
    version: 1, privacy: {}, guildMeta: {}, guildEvents: [], creatorVideos: [],
    creatorCampaigns: [], sponsorApplications: [], sponsorLinks: {},
    cosmeticListings: [], marketReports: [],
  };
}
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
/** Tolerant parse: corrupt/legacy settings degrade to empty, never throw. */
export function parseEcosystemState(raw: string | null): EcosystemState {
  if (!raw) return emptyEcosystemState();
  try {
    const v = JSON.parse(raw) as unknown;
    if (!isObj(v)) return emptyEcosystemState();
    const rec = <T,>(x: unknown): Record<string, T> => (isObj(x) ? x as Record<string, T> : {});
    const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? x as T[] : []);
    const privacy: Record<string, ProfilePrivacy> = {};
    for (const [id, p] of Object.entries(rec<Partial<ProfilePrivacy>>(v.privacy))) {
      const d = defaultPrivacy();
      privacy[id] = {
        visibility: PROFILE_VISIBILITIES.includes(p.visibility as ProfileVisibility)
          ? p.visibility as ProfileVisibility : d.visibility,
        showStats: p.showStats !== false, showAchievements: p.showAchievements !== false,
        showGuild: p.showGuild !== false, showLinks: p.showLinks !== false,
        showcaseBadge: typeof p.showcaseBadge === "string" ? p.showcaseBadge : null,
        showcaseCosmetic: typeof p.showcaseCosmetic === "string" ? p.showcaseCosmetic : null,
        frame: (PROFILE_FRAMES as readonly string[]).includes(p.frame ?? "")
          ? p.frame as ProfileFrame : d.frame,
        updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : 0,
      };
    }
    return {
      version: 1, privacy,
      guildMeta: rec<GuildMeta>(v.guildMeta),
      guildEvents: arr<GuildEvent>(v.guildEvents),
      creatorVideos: arr<CreatorVideo>(v.creatorVideos),
      creatorCampaigns: arr<CreatorCampaign>(v.creatorCampaigns),
      sponsorApplications: arr<SponsorApplication>(v.sponsorApplications),
      sponsorLinks: rec<number>(v.sponsorLinks),
      cosmeticListings: arr<CosmeticListing>(v.cosmeticListings),
      marketReports: arr<MarketReport>(v.marketReports),
    };
  } catch { return emptyEcosystemState(); }
}
/** Bounded growth: pending work is never pruned; history is capped. */
export function pruneEcosystemState(state: EcosystemState, now: number): EcosystemState {
  const day = 24 * 3600_000;
  state.guildEvents = state.guildEvents
    .filter((e) => e.endsAt >= now - 90 * day).slice(-300);
  state.creatorVideos = [
    ...state.creatorVideos.filter((v) => v.status === "pending"),
    ...state.creatorVideos.filter((v) => v.status !== "pending").slice(-200),
  ].slice(-300);
  state.creatorCampaigns = state.creatorCampaigns
    .filter((c) => c.status === "pending" || c.endsAt >= now - 90 * day).slice(-200);
  state.sponsorApplications = [
    ...state.sponsorApplications.filter((a) => a.status === "pending"),
    ...state.sponsorApplications.filter((a) => a.status !== "pending").slice(-100),
  ].slice(-300);
  state.cosmeticListings = [
    ...state.cosmeticListings.filter((l) => l.status === "active"),
    ...state.cosmeticListings.filter((l) => l.status !== "active").slice(-300),
  ];
  state.marketReports = [
    ...state.marketReports.filter((r) => r.status === "open"),
    ...state.marketReports.filter((r) => r.status !== "open" && now - r.at < 90 * day).slice(-200),
  ];
  return state;
}
export function privacyFor(state: EcosystemState, accountId: number): ProfilePrivacy {
  return state.privacy[String(accountId)] ?? defaultPrivacy();
}

// ------------------------------------------------------------ creator media
export const VIDEO_HOSTS: Record<string, string[]> = {
  youtube: ["youtube.com", "www.youtube.com", "youtu.be", "m.youtube.com"],
  twitch: ["twitch.tv", "www.twitch.tv", "clips.twitch.tv"],
  x: ["x.com", "www.x.com", "twitter.com", "www.twitter.com"],
};
/** Gameplay showcase links: https only, known video hosts, query stripped
 *  (tracking parameters never stored). Returns null when invalid. */
export function validateVideoUrl(raw: string): { url: string; platform: string } | null {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return null; }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  for (const [platform, hosts] of Object.entries(VIDEO_HOSTS)) {
    if (hosts.includes(host) && url.pathname.length >= 2) {
      return { url: `https://${host}${url.pathname}`.slice(0, 300), platform };
    }
  }
  return null;
}
export function validateWebsite(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  let url: URL;
  try { url = new URL(trimmed); } catch { return null; }
  if (url.protocol !== "https:" || !url.hostname.includes(".")) return null;
  return `https://${url.hostname.toLowerCase()}${url.pathname}`.slice(0, 200);
}

// ------------------------------------------------------- cosmetic trading
export interface CosmeticLike {
  id: string; category: string; price: number;
  earnable?: string; contains?: string[];
}
/** A cosmetic may be traded only when ALL of these hold:
 *  - it is a real catalog cosmetic with a SNOW GOLD store price (> 0);
 *  - it is not earnable/membership/season/supporter (price 0 / earnable);
 *  - it is not a bundle (bundles unlock parts; parts trade individually);
 *  - the seller has verified provenance: a completed store purchase of the
 *    cosmetic itself or of a bundle containing it, or a prior verified
 *    marketplace purchase. Ownership itself is checked in actions.ts. */
export function cosmeticTradeProblem(
  def: CosmeticLike | null, hasProvenance: boolean,
): string | null {
  if (!def) return "That cosmetic does not exist.";
  if (def.category === "bundle" || def.contains) {
    return "Bundles cannot be traded — list each part individually instead.";
  }
  if (def.price <= 0 || def.earnable) {
    return "Earned, membership, season and supporter cosmetics can never be traded. Only SNOW GOLD store cosmetics are tradeable.";
  }
  if (!hasProvenance) {
    return "No verified purchase record for this cosmetic, so it cannot be listed. Only cosmetics bought from the SNOW GOLD store (or a verified marketplace trade) can be traded.";
  }
  return null;
}
/** Anti-manipulation price bounds for cosmetic listings. */
export function cosmeticPriceBounds(storePrice: number): { min: number; max: number } {
  return { min: 50, max: Math.max(1000, storePrice * 3) };
}
export const COSMETIC_LISTING_DAYS = 7;
export const MAX_COSMETIC_LISTINGS = 5;

// ------------------------------------------------------------ guild honours
export interface GuildTotals { quests: number; bossWins: number; gathered: number; totalXp: number; members: number }
export function guildAchievements(t: GuildTotals) {
  return [
    { id: "g_quests25", name: "Questing Guild", icon: "📜", progress: t.quests, target: 25 },
    { id: "g_quests100", name: "Legendary Questers", icon: "🏆", progress: t.quests, target: 100 },
    { id: "g_boss5", name: "Dragon Hunters", icon: "🐉", progress: t.bossWins, target: 5 },
    { id: "g_boss25", name: "Dragonbane Guild", icon: "⚔️", progress: t.bossWins, target: 25 },
    { id: "g_gather500", name: "Harvest Guild", icon: "🌲", progress: t.gathered, target: 500 },
    { id: "g_members5", name: "Growing Family", icon: "🎄", progress: t.members, target: 5 },
    { id: "g_members15", name: "Kingdom Institution", icon: "🏰", progress: t.members, target: 15 },
  ].map((a) => ({ ...a, earned: a.progress >= a.target }));
}

// --------------------------------------------------------- business centre
/** Registration trend: real account creation dates bucketed by UTC day. */
export function registrationTrend(createdAts: number[], days: number, now: number) {
  const rows: { date: string; registrations: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const start = Date.UTC(
      new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() - i);
    rows.push({
      date: new Date(start).toISOString().slice(0, 10),
      registrations: createdAts.filter((t) => t >= start && t < start + 86400000).length,
    });
  }
  return rows;
}
export interface CurrencyFlow { currency: string; grossMinor: number; refundsMinor: number; feesMinor: number; expensesMinor: number }
/** Verified financial summary. Net is computed per currency and never
 *  mixes currencies or SNOW GOLD. Inputs are verified records only. */
export function financialSummary(flows: CurrencyFlow[]) {
  const byCurrency = new Map<string, CurrencyFlow>();
  for (const f of flows) {
    const cur = byCurrency.get(f.currency)
      ?? { currency: f.currency, grossMinor: 0, refundsMinor: 0, feesMinor: 0, expensesMinor: 0 };
    cur.grossMinor += f.grossMinor; cur.refundsMinor += f.refundsMinor;
    cur.feesMinor += f.feesMinor; cur.expensesMinor += f.expensesMinor;
    byCurrency.set(f.currency, cur);
  }
  return [...byCurrency.values()].map((f) => ({
    ...f,
    netMinor: f.grossMinor - f.refundsMinor - f.feesMinor - f.expensesMinor,
  })).sort((a, b) => a.currency.localeCompare(b.currency));
}
/** Marketplace fee split, disclosed to both sides before any trade. */
export function feeSplit(price: number, feePct: number): { fee: number; sellerReceives: number } {
  const fee = Math.floor(price * Math.max(0, Math.min(25, feePct)) / 100);
  return { fee, sellerReceives: price - fee };
}
