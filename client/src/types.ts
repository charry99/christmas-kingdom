export interface ItemDef { id: string; name: string; icon: string; rarity: string; sell: number; desc: string; slot?: string; power?: number; heal?: number; reqSkill?: string; reqLevel?: number }
export interface WorldDef { id: string; name: string; desc: string; palette: [string, string, string]; minTotalLevel: number; decor: string }
export interface NodeDef { id: string; world: string; kind: string; label: string; x: number; y: number; item: string; bonusItem?: string; bonusChance?: number; skill: string; xp: number; respawnSec: number; minLevel: number; counter: string }
export interface MonsterDef { id: string; world: string; name: string; icon: string; x: number; y: number; hp: number; attack: number; xp: number; gold: [number, number]; loot: string; lootChance: number; counter: string; boss?: boolean }
export interface NpcDef { id: string; world: string; name: string; role: string; icon: string; x: number; y: number; line: string }
export interface Recipe { id: string; name: string; icon: string; skill: string; xp: number; inputs: Record<string, number>; output: string; minLevel: number; counter: string; reqWorkshop?: number }
export interface QuestDef { id: string; name: string; category: string; desc: string; counter: string; target: number; skill: string; xp: number; gold: number; difficulty: string; prereq?: string; region?: string; repeat?: "daily" | "weekly"; custom?: boolean; active?: boolean }
export interface ZoneDef { id: string; world: string; name: string; icon: string; desc: string; x1: number; y1: number; x2: number; y2: number; reqSkill?: string; reqLevel?: number }
export interface CoopBossDef { id: string; world: string; name: string; icon: string; hp: number; breath: number; rewardItem: string; rewardItemDamage: number; announce: string }
export interface WorkshopUpgrade { level: number; name: string; gold: number; inputs: Record<string, number>; perk: string }
export interface EventDef { id: string; name: string; icon: string; desc: string; counter: string; milestones: number[]; rewardGold: number; rewardItem?: string }
export interface Achievement { id: string; name: string; icon: string; counter: string; target: number; rewardGold: number }

export interface CharState {
  name: string; outfit: string; hair: string; pet: string;
  world: string; x: number; y: number; hp: number; maxHp: number; gold: number;
  skills: Record<string, number>;
  inventory: Record<string, number>;
  bank: Record<string, number>;
  equipment: Record<string, string>;
  counters: Record<string, number>;
  activeQuests: Record<string, number>;
  doneQuests: string[];
  eventClaims: Record<string, number>;
  nodeReadyAt: Record<string, number>;
  battle: { monsterId: string; hp: number; turn?: number; combo?: number; lastKind?: string; shield?: number; cooldowns?: Record<string, number>; scaledAttack?: number } | null;
  lastDaily: string; dailyStreak: number; createdAt: number;
  energy: number; maxEnergy: number; lastEnergyAt: number; lastMoveAt: number;
  moveBudget?: number; rewardCaps?: Record<string, number>;
  claimedAchievements: string[];
  discoveredWorlds: string[]; discoveredZones: string[]; workshopLevel: number;
  delivery: { item: string; qty: number; destWorld: string; reward: number; expiresAt: number } | null;
  deliveryCooldownUntil?: number;
  dungeon: { stage: number; startedAt: number } | null; dungeonCooldownUntil: number;
  trial: { startedAt: number; checkpoint: number } | null; bestTrialMs: number;
  contest: { counter: string; baseline: number; endsAt: number } | null;
  questCooldowns: Record<string, number>; arenaRating: number;
  cosmetics: string[]; equippedCosmetics: Record<string, string>; badges: string[];
  giftsFound: string[]; expeditionDone: string[]; twelveDaysDone: number[];
  expansion?: HeroExpansionState;
  growth?: {
    weeklyWeek: string; weeklyBaselines: Record<string, number>; weeklyClaimed: string[];
    returningEligibleAt: number; streakFreezeWeek: string;
  };
  commercial?: {
    onboarding: { welcomedAt: number | null; dismissedAt: number | null; completedAt: number | null; claimedSteps: string[] };
    membership: { planId: string; source: string; grantedAt: number; expiresAt: number; cancelledAt: number | null; revokedAt: number | null; grantedBy: number | null } | null;
    seasonPass: { seasonId: string; premium: boolean; premiumSource: string | null; premiumGrantedAt: number | null; claimedFree: number[]; claimedPremium: number[] };
    appearanceSlots: { name: string; outfit: string; hair: string; pet: string }[];
  };
}
export interface AccountInfo {
  username: string; role: string; createdAt: string;
  lastLoginAt: string | null; sessionCount: number;
}
export interface OtherPlayer {
  accountId?: number | null;
  name: string; world: string; x: number; y: number;
  outfit: string; hair: string; pet: string; online: boolean;
  anim?: string; equipment?: Record<string, string>;
  totalLevel?: number; combatLevel?: number; guild?: string | null; member?: boolean;
  classId?: string | null; title?: string | null;
  appearance?: { skin: string; hairStyle: string; accessory: string; aura: string; cape: string };
}
export interface PlayerSummary {
  accountId: number; name: string; world: string; x: number; y: number;
  anim: string; outfit: string; hair: string; pet: string;
  equipment: Record<string, string>;
  totalLevel: number; combatLevel: number; hp: number; maxHp: number;
  guild: string | null; online: boolean; isYou: boolean; lastSeenAt: string | null; member?: boolean;
  classId?: string | null; title?: string | null;
  appearance?: { skin: string; hairStyle: string; accessory: string; aura: string; cape: string };
}
export interface MpChatMessage {
  id: number; sender: string; text: string; at: string; channel: string;
  world: string | null; accountId: number | null;
  recipientAccountId: number | null; recipientName: string | null; mine: boolean;
}
export interface MpState {
  serverTime: string; duplicate: boolean; onlineCount: number;
  players: PlayerSummary[]; chat: MpChatMessage[];
  friends: PlayerSummary[];
  friendRequests: { id: number; from: PlayerSummary; at: string }[];
  friendSent: { id: number; to: PlayerSummary }[];
  party: { id: number; leaderId: number; members: (PlayerSummary & { leader: boolean })[] } | null;
  partyInvites: { id: number; partyId: number; from: PlayerSummary; at: string }[];
  guild: {
    id: number; name: string; description: string; leaderId: number; myRole: string;
    totals: { quests: number; bossWins: number; gathered: number; totalXp: number };
    achievements: { id: string; name: string; icon: string; progress: number; target: number }[];
    members: (PlayerSummary & { role: string })[];
  } | null;
  guildInvites: { id: number; guildId: number; guildName: string; from: PlayerSummary; at: string }[];
  guildLeaderboard: { id: number; name: string; description: string; members: number; totalXp: number; bossWins: number; quests: number; mine: boolean }[];
  boss: BossState | null;
  bosses: BossState[];
  notice?: string;
  blocks: { accountId: number; kind: string; name: string }[];
  mutedUntil: string | null;
}
export interface BossState {
    id: number; bossId: string; name: string; icon: string; world: string;
    status: string; hp: number; maxHp: number;
    startedAt: string; endsAt: string; defeatedAt: string | null; cooldownUntil: string | null;
    participants: { accountId: number; name: string; damage: number; hits: number; rewarded: boolean; online: boolean; inMyParty: boolean }[];
    myDamage: number; partyDamage: number;
}
export interface LeaderRow {
  accountId?: number | null;
  name: string; totalXp: number; totalLevel: number; combat: number; mining: number;
  woodcutting: number; fishing: number; crafting: number; quests: number;
  bossWins: number; eventPoints: number; goldEarned: number; isYou: boolean;
  arenaWins: number; arenaRating: number; snowballWins: number; bestTrialMs: number;
  dungeonClears: number; deliveries: number; zonesDiscovered: number; member?: boolean;
  classId?: string | null; title?: string | null; dungeonClearsTotal?: number;
  companionLevel?: number; masteryTier?: number;
}
export interface Phase5State {
  project: {
    id: number; cycle: number; name: string; goal: number; progress: number; status: string;
    contributors: { accountId: number; name: string; amount: number; mine: boolean }[];
    myContribution: number;
  } | null;
  arenaQueue: { accountId: number; name: string; rating: number; mine: boolean }[];
  arenaMatch: {
    id: number; round: number; status: string; aName: string; bName: string;
    aScore: number; bScore: number; iAmA: boolean; myChoice: string | null;
    opponentChoiceLocked: boolean; winnerId: number | null;
  } | null;
  arenaRankings: LeaderRow[]; trialRankings: LeaderRow[];
  guildArena: { id: number; name: string; members: number; arenaWins: number; snowballWins: number; dungeonClears: number }[];
}

export interface GameState {
  character: CharState | null;
  account: AccountInfo | null;
  others: OtherPlayer[];
  leaderboard: LeaderRow[];
  legacyAvailable: boolean;
  accountCount: number;
  listings: { id: number; item: string; qty: number; price: number; seller: string; mine: boolean }[];
  chat: { id: number; sender: string; text: string; at: string; channel?: string }[];
  settings: Record<string, string>;
  phase5: Phase5State | null;
  phase6: Phase6State | null;
  phase7: Phase7State | null;
  phase8?: Phase8State | null;
  catalog: {
    items: Record<string, ItemDef>; worlds: WorldDef[]; nodes: NodeDef[];
    monsters: MonsterDef[]; npcs: NpcDef[]; recipes: Recipe[];
    shop: { item: string; price: number }[]; quests: QuestDef[];
    events: EventDef[]; achievements: Achievement[];
    zones: ZoneDef[]; coopBosses: CoopBossDef[]; dungeonStages: string[];
    trialCheckpoints: [number, number][]; workshopUpgrades: WorkshopUpgrade[];
    seasonEvents: SeasonEventDef[]; twelveDays: TwelveDayMission[];
    giftSpots: GiftSpotHint[]; expedition: ExpeditionCheckpoint[];
    dragonTiers: TierDef[]; snowballTiers: TierDef[]; guildTiers: TierDef[];
    cosmetics: CosmeticDef[]; badges: BadgeDef[];
    communityGoals: Record<string, { kind: string; name: string; icon: string; goal: number; items: Record<string, number>; desc: string }>;
    chainPrep: { id: string; name: string; chainId: number; status: string; note: string }[];
    commercial?: CommercialCatalog;
    expansion?: ExpansionCatalog;
  };
  expansion?: ExpansionState | null;
  commercial?: CommercialState | null;
  growth?: GrowthState | null;
  launch?: LaunchState | null;
  ecosystem?: EcosystemState | null;
}

// ---- Global Launch & Marketing ----
export interface LaunchEventState {
  id: string; name: string; icon: string; desc: string;
  rules: string[]; rewardLabel: string; claimGold: number; where: string;
  live: boolean; active: boolean;
  startsAt: string | null; endsAt: string | null; claimed: boolean;
}
export interface LaunchState {
  brand: { name: string; subtitle: string; tagline: string; promise: string };
  events: LaunchEventState[];
  links: Record<string, string>;
  discordChannels: { name: string; purpose: string; whoPosts: string; rules: string }[];
  discordModeration: string[];
}

// ---- Growth Engine ----
export interface GrowthAnnouncement { id: string; title: string; body: string; startsAt: string; endsAt: string }
export interface CalendarItem { id: string; kind: string; name: string; detail: string; startsAt: string | null; endsAt: string | null; live: boolean }
export interface ReferralMilestoneDef { id: string; name: string; desc: string; rewardGold: number }
export interface MyReferral {
  referredAccountId: number; heroName: string | null; joinedAt: string;
  review: string; totalLevel: number | null;
  milestones: { id: string; name: string; rewardGold: number; met: boolean; claimed: boolean }[];
}
export interface GrowthState {
  announcements: GrowthAnnouncement[];
  calendar: CalendarItem[];
  referralMilestones: ReferralMilestoneDef[];
  referralRules: string;
  creatorDisclosure: string;
  recruitingGuilds?: {
    id: number; name: string; description: string; pitch: string;
    members: number; totalXp: number; mine: boolean; requested: boolean;
  }[];
  profiles?: {
    accountId: number; heroName: string; outfit: string; hair: string; pet: string;
    totalLevel: number; guild: string | null; online: boolean;
    bio: string; links: Record<string, string>; creator: boolean; isYou: boolean;
  }[];
  me: {
    referralCode: string | null;
    referrals: MyReferral[];
    referralGoldThisMonth: number;
    referralMonthlyCap: number;
    referredBy: { heroName: string | null; welcomeClaimed: boolean; welcomeGold: number } | null;
    source: string | null;
    weekly: {
      week: string; started: boolean; endsAt: string;
      challenges: { id: string; name: string; desc: string; counter: string; target: number; rewardGold: number; progress: number; claimed: boolean }[];
    } | null;
    guildMission: {
      id: string; name: string; desc: string; counter: string; target: number;
      minContribution: number; rewardGold: number; week: string; progress: number;
      myContribution: number; guildName: string; claimed: boolean; endsAt: string;
    } | null;
    guildRecruitment: {
      guildId: number; recruiting: boolean; pitch: string; canManage: boolean;
      joinRequests: { id: string; accountId: number; heroName: string | null; at: string }[];
    } | null;
    returning: { eligible: boolean; rewardGold: number; absenceDays: number } | null;
    profile: { bio: string; links: Record<string, string>; updatedAt: number };
    creator: {
      status: string; platform: string; channelUrl: string; appliedAt: string;
      reviewNote: string; bonusGold: number; referredHeroes: number;
      referredLevel20: number; bonusPaid: number;
    } | null;
  } | null;
}
export interface RealMoneyProduct {
  id: string; kind: string; name: string; desc: string;
  priceMinor: number | null; currency: string; priceLabel: string;
  periodDays: number | null; cosmeticOnly: boolean; benefits: string[];
  grantsCosmetics: string[]; grantsBadge: string | null;
}
export interface SeasonMissionState {
  id: string; name: string; desc: string; counter: string; target: number;
  points: number; progress: number; earned: number; complete: boolean;
}
export interface CommercialCatalog {
  paymentsEnabled: boolean; paymentsNote: string;
  membershipPlans: RealMoneyProduct[]; seasonPassProduct: RealMoneyProduct;
  supporterPacks: RealMoneyProduct[]; collectionProducts?: RealMoneyProduct[];
  storeCollections?: { id: string; name: string; icon: string; desc: string; cosmeticIds: string[]; availability: string }[];
  products: RealMoneyProduct[];
  season: {
    id: string; name: string; desc: string;
    missions: { id: string; name: string; desc: string; counter: string; target: number; points: number }[];
    tiers: { tier: number; points: number;
      free: { gold: number; cosmeticId?: string; item?: string; label: string };
      premium: { gold: number; cosmeticId?: string; item?: string; label: string } }[];
  };
  onboardingSteps: { id: string; title: string; desc: string; counter: string; target: number; rewardGold: number; panel: string; actionLabel: string }[];
}
export interface CommercialState {
  paymentsEnabled: boolean;
  membership: { status: string; active: boolean; planId: string | null; source: string | null; expiresAt: string | null; cancelledAt: string | null };
  seasonPass: {
    seasonId: string; premium: boolean; premiumSource: string | null;
    points: number; maxPoints: number; missions: SeasonMissionState[];
    claimedFree: number[]; claimedPremium: number[];
    nextTier: { tier: number; points: number; remaining: number } | null;
  };
  onboarding: {
    steps: { id: string; title: string; desc: string; counter: string; target: number; rewardGold: number; panel: string; actionLabel: string; progress: number; done: boolean; claimed: boolean }[];
    doneCount: number; total: number; complete: boolean;
    next: { id: string; title: string; desc: string; panel: string; actionLabel: string } | null;
    welcomedAt: number | null; dismissedAt: number | null; completedAt: number | null;
  };
  appearanceSlots: { name: string; outfit: string; hair: string; pet: string }[];
  appearanceSlotLimit: number;
  purchaseHistory?: { id: string; productId: string; productName: string; category: string; amountMinor: number; currency: string; refundedMinor: number; status: string; at: string; paidAt: string | null }[];
  purchaseHistoryNote?: string;
  goals: {
    totalLevel: number;
    nextUnlocks: { label: string; detail: string; remaining: number }[];
    dailyReady: boolean; dailyStreak: number; dailyResetsAt: string;
  };
}

export const SKILLS = ["woodcutting", "mining", "fishing", "cooking", "crafting", "farming", "combat", "smithing", "exploration"];
export function levelForXp(xp: number) { return Math.min(50, Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1); }
export function xpForLevel(l: number) { return 50 * (l - 1) * (l - 1); }
export const RARITY_COLOR: Record<string, string> = {
  Common: "#9fb3c8", Uncommon: "#3ecf6e", Rare: "#3aa0ff", Epic: "#b45cff", Legendary: "#ffb020", Mythic: "#ff4d6d",
};
export const OUTFITS: Record<string, string> = {
  red: "#d63a2f", green: "#1e8a4c", blue: "#2563eb", purple: "#7c3aed", gold: "#d99a16", pink: "#ec4899",
};
export const HAIRS: Record<string, string> = {
  brown: "#6b4226", black: "#222222", blonde: "#e8c766", red: "#b84a1e", silver: "#d7dde6", teal: "#14b8a6",
};
// Companion choices; artwork is procedural SVG (client/src/icons.tsx PetIcon).
export const PETS: Record<string, string> = { penguin: "Penguin", fox: "Fox", reindeer: "Reindeer", owl: "Owl", cat: "Cat", none: "None" };

export const BLOCKED: Record<string, [number, number][]> = {
  village: [[2,2],[11,2],[2,11],[11,11],[7,1]],
  forest: [[1,1],[12,1],[1,12],[12,12],[7,6]],
  mines: [[1,1],[12,12],[7,1]],
  workshop: [[7,1],[2,2],[11,11]],
  ice: [[7,1]],
  arena: [[1,1],[12,1],[1,12],[12,12],[7,1]],
  frostfall_capital: [[1,1],[12,1],[1,12],[12,12],[7,1]],
  enchanted_forest: [[1,1],[12,1],[1,12],[12,12],[7,1]],
  aurora_highlands: [[1,1],[12,1],[1,12],[12,12],[7,1]],
  crystal_caverns: [[1,1],[12,1],[1,12],[12,12],[7,1]],
  ancient_snow_temple: [[1,1],[12,1],[1,12],[12,12],[7,1]],
  winterfall_citadel: [[1,1],[12,1],[1,12],[12,12],[7,1]],
  frozen_dragon_sanctuary: [[1,1],[12,1],[1,12],[12,12],[7,1]],
  celestial_ice_palace: [[1,1],[12,1],[1,12],[12,12],[7,1]],
};
export function isBlocked(world: string, x: number, y: number): boolean {
  return (BLOCKED[world] ?? []).some(([bx, by]) => bx === Math.round(x) && by === Math.round(y));
}
export function zoneAt(zones: ZoneDef[], world: string, x: number, y: number): ZoneDef | null {
  const rx = Math.round(x), ry = Math.round(y);
  return zones.find((z) => z.world === world && rx >= z.x1 && rx <= z.x2 && ry >= z.y1 && ry <= z.y2) ?? null;
}

// ---- Phase 6 ----
export interface SeasonEventDef { id: string; name: string; icon: string; desc: string; how: string }
export interface TwelveDayMission { day: number; name: string; icon: string; counter: string; target: number; gold: number; item?: string; desc: string }
export interface GiftSpotHint { id: string; world: string; zone: string; hint: string; gold: number; item?: string }
export interface ExpeditionCheckpoint { id: string; world: string; zoneId: string; name: string; icon: string; gold: number; desc: string }
export interface TierDef { tier: number; counter: string; target: number; gold: number; item?: string; label: string }
export interface CosmeticDef {
  id: string; name: string; icon: string; category: string; price: number;
  desc: string; outfitColor?: string; petKind?: string; contains?: string[]; earnable?: string;
  custom?: boolean; available?: boolean;
}
export interface CustomEventDef {
  id: string; name: string; icon: string; desc: string; rules: string;
  counter: string; target: number; gold: number; itemId: string | null;
  startsAt: string; endsAt: string; live: boolean;
  kind?: string; kindLabel?: string;
  rewardBadge?: string | null; rewardCosmetic?: string | null;
  progress?: number; claimed?: boolean;
}
export interface Phase7State {
  maintenance: boolean; maintenanceMessage: string;
  myRole?: string | null; customEvents: CustomEventDef[];
}
export interface BadgeDef { id: string; name: string; icon: string; desc: string }
export interface CommunityGoalState {
  id: number; kind: string; cycle: number; name: string; goal: number; progress: number;
  status: string; contributors: { accountId: number; name: string; amount: number; mine: boolean }[];
  myContribution: number;
}
export interface Phase6State {
  config: { feePct: number; rewardPct: number; npcPct: number };
  shopPrices: { item: string; base: number; price: number; demand: number; supply: number }[];
  sellPrices: Record<string, number>;
  marketSupply: { item: string; supply: number; listings: number; avgPrice: number; npcSell: number; demand7d: number }[];
  economy: {
    circulation: number; heroes: number; averageBalance: number; medianBalance: number;
    earned7d: number; spent7d: number; net7d: number; earned30d: number; spent30d: number; net30d: number;
    inflation7dPct: number; transactions: number; marketVolume: number; marketFees: number; marketSales: number;
  };
  treeGoal: CommunityGoalState | null;
  factoryGoal: CommunityGoalState | null;
  myLedger: { id: number; kind: string; amount: number; note: string; balanceAfter: number | null; at: string }[];
  myClaims: { id: number; key: string; kind: string; detail: string; gold: number; at: string }[];
  myPurchases: { id: number; cosmeticId: string; priceGold: number; status: string; at: string }[];
  activeSponsors: { id: number; brand: string; campaignType?: string; placement?: string }[];
  revenue: { realMoneyReceived: { currency: string; amount: number }[]; currency: string | null; note: string };
}

// ---- Phase 8 public beta ----
export interface SupportTicket {
  id: number; kind: string; category: string; title: string; detail: string;
  status: string; staffReply: string; createdAt: string; updatedAt: string;
}
export interface Phase8State {
  version: string;
  mode: "setup" | "invite" | "open" | "closed";
  maintenance: boolean; maintenanceMessage: string;
  announcement: string; onlineNow: number; registeredAccounts: number;
  serverTime: string;
  releaseNotes: { version: string; date: string; notes: string[] }[];
  payments: string;
  myTickets: SupportTicket[];
  myFeedback: {
    id: string; category: string; satisfaction: number;
    visualRating: number | null; performanceRating: number | null;
    message: string; device: string; status: string; createdAt: string;
  }[];
}

// ---- Kingdom 2.0 expansion ----
export interface HeroExpansionState {
  classId: string | null; specId: string | null; talents: string[];
  appearance: { skin: string; hairStyle: string; accessory: string; aura: string; cape: string };
  companion: { name: string; xp: number; fed: number };
  mount: { riding: boolean; xp: number; fed: number };
  titleId: string | null;
  dungeonRun: { dungeonId: string; difficulty: string; stage: number; startedAt: number } | null;
  dungeonCooldowns: Record<string, number>;
  masteryClaimed: number;
}
export interface AbilityDef { id: string; name: string; icon: string; kind: string; power: number; energy: number; cooldownTurns: number; unlockTotalLevel: number; desc: string }
export interface ClassDef {
  id: string; name: string; icon: string; role: string; color: string;
  primarySkills: [string, string]; identity: string;
  specs: { id: string; name: string; desc: string; bonus: string }[];
  abilities: AbilityDef[]; talentNames: [string, string, string][];
}
export interface DungeonDef { id: string; name: string; icon: string; world: string; mode: string; stages: string[]; minTotalLevel: number; baseGold: number; baseXp: number; rewardItem: string; mechanic: string; desc: string }
export interface ExpansionCatalog {
  classes: ClassDef[];
  titles: { id: string; name: string; icon: string; desc: string }[];
  dungeons: DungeonDef[];
  difficulties: { id: string; name: string; hpMult: number; attackMult: number; rewardMult: number; minTotalLevel: number; cooldownHours: number; desc: string }[];
  skinTones: string[]; hairStyles: string[]; accessories: string[]; auras: string[]; capeColors: string[];
  companionFood: Record<string, number>; mountFood: Record<string, number>;
  partyActivities: string[];
  guildHqTiers: { level: number; name: string; cost: number; perk: string }[];
  seasonalChallenges: { id: string; name: string; desc: string; reward: string }[];
  specUnlockTotalLevel: number;
  costs: { classChange: number; specChange: number; talentRespec: number };
}
export interface ExpansionState {
  me: {
    talentPoints: number; talentPointsUsed: number;
    effects: { damagePct: number; defencePct: number; critPct: number; gatherYieldPct: number; xpPct: number; healPct: number; shieldPct: number };
    companionLevel: number; companionXpNext: number; mountLevel: number;
    masteryTier: number; masteryClaimed: number; masteryRewardGold: number;
    titlesEarned: string[];
    weeklyDungeon: { dungeonId: string; difficulty: string; rewardGold: number; dungeonName: string; claimed: boolean; cleared: boolean };
  };
  partyListings: { accountId: number; name: string; classId: string | null; activity: string; totalLevel: number; expiresAt: number; mine: boolean }[];
  trades: {
    id: string; fromName: string; toName: string; giveItem: string | null; giveQty: number; giveGold: number;
    wantItem: string | null; wantQty: number; wantGold: number; expiresAt: number; mine: boolean;
  }[];
  dungeonRuns: {
    id: string; dungeonId: string; difficulty: string; mode: string; stage: number; hp: number; maxHp: number;
    members: { accountId: number; name: string; damage: number; hits: number }[];
    dungeonName: string; stageName: string; stagesTotal: number; joined: boolean; mine: boolean; expiresAt: number;
  }[];
  guild: {
    guildId: number; name: string; members: number; level: number;
    hqLevel: number; hqContributedGold: number;
    nextHqTier: { level: number; name: string; cost: number; perk: string } | null;
    mission: {
      id: string; name: string; desc: string; progress: number; target: number;
      contributions: { accountId: number | null; name: string; amount: number }[];
      myContribution: number; minContribution: number; rewardGold: number;
      hqBonusPct: number; claimed: boolean; complete: boolean;
    };
  } | null;
  competition: {
    week: string; name: string; desc: string;
    standings: { accountId: number; name: string; progress: number; isYou: boolean }[];
    joined: boolean;
    previous: { week: string; standings: { accountId: number; name: string; progress: number }[]; iWon: boolean; claimed: boolean } | null;
  } | null;
  activity: { at: string; name: string; text: string; mine: boolean }[];
  leaderboards: {
    dungeon: { accountId: number | null; name: string; value: number; classId: string | null; isYou: boolean }[];
    companion: { accountId: number | null; name: string; value: number; classId: string | null; isYou: boolean }[];
    mastery: { accountId: number | null; name: string; value: number; classId: string | null; isYou: boolean }[];
  };
}

// ---- Ecosystem 2.0 (Beta 0.16.0) ----
export interface EcoProfile {
  accountId: number; heroName: string; outfit: string; hair: string; pet: string | null;
  totalLevel: number; classId: string | null; className: string | null; title: string | null;
  guild: string | null; bio: string; links: Record<string, string>;
  creator: boolean; member: boolean; online: boolean; isYou: boolean;
  visibility: string; frame: string;
  showcaseBadge: { id: string; name: string; icon: string } | null;
  showcaseCosmetic: { id: string; name: string; icon: string } | null;
  achievements: {
    badges: { id: string; name: string; icon: string }[];
    claimed: { id: string; name: string; icon: string }[];
    cosmeticsOwned: number;
  } | null;
  stats: {
    quests: number; bossWins: number; coopBossHits: number; dungeonClears: number;
    arenaRating: number; arenaWins: number; zonesDiscovered: number;
    companionLevel: number; masteryTier: number; skills: Record<string, number>;
  } | null;
}
export interface EcoGuild {
  id: number; name: string; description: string; leaderName: string | null;
  members: number; totalXp: number; quests: number; bossWins: number; level: number;
  hqLevel: number; hqContributedGold: number; hqTierName: string;
  recruiting: boolean; pitch: string; announcement: string; rules: string;
  achievements: { id: string; name: string; icon: string; progress: number; target: number; earned: boolean }[];
  upcomingEvents: number; mine: boolean; requested: boolean; rank: number;
}
export interface EcoCreator {
  accountId: number; heroName: string | null; platform: string; channelUrl: string;
  referralCode: string | null;
  videos: { id: string; title: string; url: string; platform: string; at: string }[];
  campaigns: { id: string; title: string; desc: string; startsAt: string; endsAt: string; live: boolean }[];
}
export interface EcoCosmeticListing {
  id: string; cosmeticId: string; name: string; icon: string; category: string;
  storePrice: number | null; price: number; sellerName: string; mine: boolean;
  fee: number; sellerReceives: number; expiresAt: string;
}
export interface EcoItemListing {
  id: number; item: string; name: string; icon: string; qty: number; price: number;
  seller: string; mine: boolean; expiresAt: string;
}
export interface EcosystemState {
  portal: {
    profiles: EcoProfile[]; guilds: EcoGuild[]; creators: EcoCreator[];
    leaders: { accountId: number; name: string; totalLevel: number; totalXp: number;
      quests: number; bossWins: number; guild: string | null; isYou: boolean }[];
    calendar: CalendarItem[];
    sponsors: { id: number; brand: string; campaignType: string; placement: string;
      startsAt: string | null; endsAt: string | null }[];
    market: { feePct: number; feeNote: string;
      itemListings: EcoItemListing[]; cosmeticListings: EcoCosmeticListing[] };
  };
  me: {
    privacy: { visibility: string; showStats: boolean; showAchievements: boolean;
      showGuild: boolean; showLinks: boolean; showcaseBadge: string | null;
      showcaseCosmetic: string | null; frame: string; updatedAt: number };
    frames: string[]; freeFrames: string[];
    guild: { guildId: number; name: string; myRole: string; canManage: boolean;
      announcement: string; rules: string;
      events: { id: string; title: string; desc: string; status: string;
        startsAt: string; endsAt: string; rsvpCount: number; rsvped: boolean; mine: boolean }[];
    } | null;
    creator: {
      status: string | null;
      videos: { id: string; title: string; url: string; platform: string;
        status: string; reviewNote: string; at: string }[];
      campaigns: { id: string; title: string; desc: string; status: string;
        startsAt: string; endsAt: string }[];
      analytics: { referredHeroes: number; referredLevel20: number; referredLevel35: number;
        referralGoldEarned: number; creatorBonusPaid: number;
        videosApproved: number; campaignsApproved: number };
      rewards: { id: number; kind: string; detail: string; gold: number; at: string }[];
    };
    sponsor: {
      applications: { id: string; brand: string; campaignType: string; placement: string;
        status: string; at: string }[];
      dashboards: { sponsorId: number; brand: string; status: string; campaignType: string;
        placement: string; agreementApproved: boolean; displayable: boolean;
        startsAt: string | null; endsAt: string | null; impressions: number;
        impressionDays: number;
        payments: { amount: number; currency: string; at: string }[]; note: string }[];
    };
    market: {
      feePct: number;
      tradeable: { cosmeticId: string; name: string; icon: string; category: string;
        storePrice: number; tradeable: boolean; problem: string | null;
        minPrice: number; maxPrice: number; listed: boolean }[];
      myCosmeticListings: { id: string; cosmeticId: string; name: string; icon: string;
        price: number; status: string; buyerName: string | null; fee: number | null;
        at: string; expiresAt: string }[];
      transactions: { id: number; item: string; icon: string; qty: number; price: number;
        fee: number; status: string; direction: string; counterparty: string | null; at: string }[];
      myReports: { id: string; kind: string; listingId: string; reason: string;
        status: string; at: string }[];
    };
  } | null;
}
