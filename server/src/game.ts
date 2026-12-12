// Christmas Kingdom game catalog — original content, server-authoritative.
// The client renders this catalog; all rewards are computed in actions.ts.
import {
  emptyOnboarding, emptySeasonPass, ONBOARDING_STEPS, SEASON,
  type MembershipEntitlement, type OnboardingState, type SeasonPassState,
} from "./commercial";
import {
  EXPANSION_ACHIEVEMENTS, EXPANSION_BADGES, EXPANSION_BLOCKED, EXPANSION_COOP_BOSSES,
  EXPANSION_COSMETICS, EXPANSION_EQUIP_REQS, EXPANSION_ITEM_TUPLES, EXPANSION_MONSTERS,
  EXPANSION_NODES, EXPANSION_NPCS, EXPANSION_QUESTS, EXPANSION_RECIPES, EXPANSION_WORLDS,
  EXPANSION_ZONES, emptyExpansion, normalizeExpansion, type HeroExpansion,
} from "./expansion";
export type { HeroExpansion } from "./expansion";

export interface AppearanceSlot { name: string; outfit: string; hair: string; pet: string }
export interface CommercialState {
  onboarding: OnboardingState;
  membership: MembershipEntitlement | null;
  seasonPass: SeasonPassState;
  appearanceSlots: AppearanceSlot[];
}
export function emptyCommercial(): CommercialState {
  return { onboarding: emptyOnboarding(), membership: null, seasonPass: emptySeasonPass(), appearanceSlots: [] };
}

export const SKILLS = [
  "woodcutting", "mining", "fishing", "cooking", "crafting",
  "farming", "combat", "smithing", "exploration",
] as const;
export type Skill = (typeof SKILLS)[number];

export const SKILL_LABEL: Record<string, string> = {
  woodcutting: "Woodcutting", mining: "Mining", fishing: "Fishing",
  cooking: "Cooking", crafting: "Crafting", farming: "Farming",
  combat: "Combat", smithing: "Smithing", exploration: "Exploration",
};

export function levelForXp(xp: number): number {
  return Math.min(50, Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1);
}
export function xpForLevel(level: number): number {
  return 50 * (level - 1) * (level - 1);
}

// ---- Audit Fix Batch 1: movement speed budget (pure, unit-checkable) ----
// Client walk speed is 3.1 tiles/s, run 4.4 tiles/s (WorldCanvas). The server
// budget refills slightly faster than run speed so normal click-to-move at
// the 2s heartbeat never starves, but banked movement is capped at the burst
// size: idling cannot bank a full-map teleport, and sustained movement can
// never exceed the refill rate. Position advances only by the allowed step
// (clamped toward the target), so far clicks still work over successive syncs.
export const MOVE_SPEED_TILES_PER_SEC = 4.8;
export const MOVE_BURST_TILES = 10;
export function movementStep(budget: number, elapsedSec: number, dist: number):
  { step: number; budgetAfter: number; clamped: boolean } {
  const available = Math.min(MOVE_BURST_TILES,
    Math.max(0, Number.isFinite(budget) ? budget : MOVE_BURST_TILES)
    + Math.max(0, elapsedSec) * MOVE_SPEED_TILES_PER_SEC);
  const step = Math.min(Math.max(0, dist), available);
  return { step, budgetAfter: available - step, clamped: step < dist - 1e-9 };
}

// ---- Audit Fix Batch 1: arena/trial/contest farming caps (pure helpers) ----
// Per-hero daily caps (UTC day, matching the daily gift) plus cooldowns
// between rewarded completions. Caps bind gold/medals/XP only; ratings,
// counters and personal bests still count. Stored in CharState.rewardCaps
// (JSON state, backward compatible — no schema migration).
export const REWARD_DAILY_CAPS = { arena_win: 10, arena_played: 10, trial: 5, contest: 3 } as const;
export const REWARD_COOLDOWNS_MS = { arena_win: 45_000, arena_played: 45_000, trial: 5 * 60_000, contest: 15 * 60_000 } as const;
export type RewardKind = keyof typeof REWARD_DAILY_CAPS;
export function utcDayKey(now: number): string { return new Date(now).toISOString().slice(0, 10); }
export function dailyRewardCount(caps: Record<string, number>, kind: RewardKind, now: number): number {
  return caps[`${kind}:${utcDayKey(now)}`] ?? 0;
}
export function rewardCooldownRemainingMs(caps: Record<string, number>, kind: RewardKind, now: number): number {
  const last = caps[`${kind}_last_at`] ?? 0;
  return Math.max(0, last + REWARD_COOLDOWNS_MS[kind] - now);
}
export function rewardCapReached(caps: Record<string, number>, kind: RewardKind, now: number): boolean {
  return dailyRewardCount(caps, kind, now) >= REWARD_DAILY_CAPS[kind];
}
export function recordDailyReward(caps: Record<string, number>, kind: RewardKind, now: number): void {
  const key = `${kind}:${utcDayKey(now)}`;
  caps[key] = (caps[key] ?? 0) + 1;
  caps[`${kind}_last_at`] = now;
}

// ---- Audit Fix Batch 1: reserved / impersonation usernames (pure) ----
const RESERVED_USERNAME_WORDS = new Set([
  "admin", "administrator", "moderator", "mod", "staff", "support", "system",
  "owner", "superadmin", "gameadmin", "gamemaster", "gm", "christmaskingdom",
  "ckofficial", "official", "developer", "devteam", "santa", "santaclaus",
  "frostqueen", "prasad", "prasadreddy", "nimmakayala", "nimmakayalaprasad",
  "root", "security", "helpdesk", "kingdomstaff", "kingdomadmin",
]);
export function reservedUsernameProblem(username: string): string | null {
  const parts = username.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const joined = parts.join("");
  const stripped = joined.replace(/\d+$/, "");
  const hit = RESERVED_USERNAME_WORDS.has(joined) || RESERVED_USERNAME_WORDS.has(stripped)
    || parts.some((part) => RESERVED_USERNAME_WORDS.has(part.replace(/\d+$/, "")))
    || [...RESERVED_USERNAME_WORDS].some((word) =>
      joined.startsWith(word) && /^\d/.test(joined.slice(word.length)));
  return hit ? "That name is reserved for kingdom staff and cannot be registered." : null;
}

export interface ItemDef {
  id: string; name: string; icon: string; rarity: string;
  sell: number; desc: string; slot?: string; power?: number; heal?: number;
  reqSkill?: Skill; reqLevel?: number;
}
// Equipment skill requirements (enforced server-side on equip).
const EQUIP_REQS: Record<string, [Skill, number]> = {
  candy_cane: ["combat", 2], frost_blade: ["combat", 6], aurora_blade: ["combat", 12],
  silver_pick: ["mining", 4], elf_outfit: ["crafting", 3], snow_cape: ["exploration", 3],
  santa_suit: ["exploration", 6], pet_fox: ["exploration", 5], mount_reindeer: ["exploration", 8],
  crystal_pick: ["mining", 8], starforged_pick: ["mining", 12], royal_blade: ["combat", 9],
  frost_armor: ["combat", 10], champion_cape: ["exploration", 7],
  ...(EXPANSION_EQUIP_REQS as Record<string, [Skill, number]>),
};

export const ITEMS: Record<string, ItemDef> = Object.fromEntries(
  ([
    ["pine_wood", "Pine Wood", "🪵", "Common", 4, "Fragrant Christmas pine timber."],
    ["frost_wood", "Frostwood", "🌲", "Uncommon", 12, "Pale wood that never thaws."],
    ["berries", "Winter Berries", "🫐", "Common", 3, "Sweet frost-kissed berries."],
    ["snow_crystal", "Snow Crystal", "❄️", "Uncommon", 15, "A crystal of everlasting snow."],
    ["iron_ore", "Iron Ore", "⛏️", "Common", 8, "Sturdy iron from the Frozen Mines."],
    ["silver_ore", "Silver Ore", "🥈", "Uncommon", 22, "Bright silver ore."],
    ["gold_ore", "Gold Ore", "🥇", "Rare", 55, "Glittering gold ore."],
    ["ice_gem", "Ice Gemstone", "💎", "Epic", 140, "A gem that glows with aurora light."],
    ["fish", "Frost Trout", "🐟", "Common", 6, "Caught through the ice."],
    ["golden_fish", "Golden Koi", "🐠", "Rare", 80, "A lucky golden koi."],
    ["carrot", "Snow Carrot", "🥕", "Common", 3, "Grown in the village farm plots."],
    ["pumpkin", "Winter Pumpkin", "🎃", "Uncommon", 10, "Round and frosty."],
    ["lost_present", "Lost Present", "🎁", "Uncommon", 25, "Santa dropped this. Return it!"],
    ["decoration", "Tree Decoration", "🔮", "Uncommon", 18, "A hand-blown glass bauble."],
    ["toy_train", "Toy Train", "🚂", "Rare", 70, "Handcrafted in Santa's Workshop."],
    ["toy_bear", "Plush Reindeer", "🦌", "Rare", 65, "Soft, cuddly, festive."],
    ["gift_box", "Wrapped Gift", "🎀", "Rare", 60, "Ready for Christmas morning."],
    ["gingerbread", "Gingerbread", "🍪", "Common", 12, "Warm and spiced. Heals 25 HP.", undefined, undefined, 25],
    ["hot_cocoa", "Hot Cocoa", "☕", "Common", 14, "Marshmallow included. Heals 35 HP.", undefined, undefined, 35],
    ["berry_pie", "Berry Pie", "🥧", "Uncommon", 30, "A slice of winter. Heals 60 HP.", undefined, undefined, 60],
    ["furniture_chair", "Pine Chair", "🪑", "Uncommon", 45, "Furniture for your Christmas house."],
    ["candy_cane", "Candy Cane Blade", "🍭", "Uncommon", 40, "Sweet and sharp. +4 attack.", "weapon", 4],
    ["frost_blade", "Frost Blade", "🗡️", "Epic", 320, "Forged from ice gems. +12 attack.", "weapon", 12],
    ["aurora_blade", "Aurora Blade", "⚔️", "Legendary", 900, "It hums with northern lights. +22 attack.", "weapon", 22],
    ["wood_axe", "Pine Axe", "🪓", "Common", 20, "Better gathering. +1 yield chance.", "tool", 1],
    ["silver_pick", "Silver Pickaxe", "⚒️", "Rare", 150, "Fine mining tool. +2 yield chance.", "tool", 2],
    ["santa_suit", "Santa Suit", "🎅", "Epic", 500, "The classic red suit.", "outfit", 6],
    ["elf_outfit", "Elf Outfit", "🧝", "Rare", 220, "Jingle bells included.", "outfit", 3],
    ["snow_cape", "Snowflake Cape", "🧣", "Rare", 180, "Woven from snowflakes.", "outfit", 3],
    ["pet_penguin", "Penguin Pet", "🐧", "Rare", 300, "A loyal little penguin.", "pet", 2],
    ["pet_fox", "Arctic Fox Pet", "🦊", "Epic", 600, "A swift white fox.", "pet", 4],
    ["mount_reindeer", "Reindeer Mount", "🛷", "Legendary", 1500, "It knows the way to every rooftop.", "mount", 5],
    ["dragon_scale", "Ice Dragon Scale", "🐉", "Mythic", 800, "Proof you faced the Ice Dragon."],
    ["snowball_trophy", "Snowball Trophy", "🏆", "Epic", 250, "Champion of the Snowball Arena."],
    ["star_shard", "Star Shard", "⭐", "Legendary", 450, "A fragment of the Christmas star."],
    // Phase 5 expansion items
    ["starwood", "Starwood", "✨", "Rare", 38, "Rare timber from ancient forest trees, flecked with starlight."],
    ["aurora_crystal", "Aurora Crystal", "🌌", "Epic", 260, "Mined only in the deepest level of the Frozen Mines."],
    ["froststeel", "Froststeel Bar", "🧊", "Rare", 125, "Iron and silver quenched in snow-crystal melt."],
    ["royal_ice", "Royal Ice", "👑", "Epic", 210, "Perfect ice from the Ice Kingdom's royal caves."],
    ["snowball", "Perfect Snowball", "⚪", "Common", 2, "Arena-grade. Throw responsibly."],
    ["golden_present", "Golden Present", "🎁", "Legendary", 420, "Hidden treasure from the deep places of the kingdom."],
    ["ancient_coin", "Ancient Snow Coin", "🪙", "Rare", 95, "Minted in the first Christmas Kingdom."],
    ["toy_sleigh", "Toy Sleigh", "🛷", "Rare", 115, "Workshop-crafted, reindeer not included."],
    ["nutcracker", "Nutcracker Soldier", "💂", "Rare", 98, "Stands guard over the toy line."],
    ["royal_gift", "Royal Gift", "🎀", "Epic", 245, "A gift fit for the Frost Queen herself."],
    ["feast_platter", "Festival Feast Platter", "🍽️", "Rare", 70, "A full festival meal. Heals 100 HP.", undefined, undefined, 100],
    ["arena_medal", "Arena Champion Medal", "🏅", "Epic", 150, "Earned in fair snowball competition. No entry fee, ever."],
    ["crystal_pick", "Crystal Pickaxe", "⛏️", "Epic", 420, "Snow-crystal tipped. +3 yield chance.", "tool", 3],
    ["starforged_pick", "Starforged Pickaxe", "🌟", "Legendary", 1100, "Forged with aurora crystal. +4 yield chance.", "tool", 4],
    ["royal_blade", "Royal Ice Blade", "🗡️", "Epic", 560, "Blade of the Frozen Fortress. +16 attack.", "weapon", 16],
    ["frost_armor", "Frostguard Armor", "🛡️", "Epic", 640, "Armor of the Ice Kingdom elite. +8 power.", "outfit", 8],
    ["champion_cape", "Champion's Cape", "🧣", "Rare", 300, "Worn by arena champions. +5 power.", "outfit", 5],
    ...EXPANSION_ITEM_TUPLES,
  ] as [string, string, string, string, number, string, string?, number?, number?][])
    .map(([id, name, icon, rarity, sell, desc, slot, power, heal]) => [
      id, { id, name, icon, rarity, sell, desc, slot, power, heal,
        reqSkill: EQUIP_REQS[id]?.[0], reqLevel: EQUIP_REQS[id]?.[1] },
    ]),
);

export interface NodeDef {
  id: string; world: string; kind: string; label: string;
  x: number; y: number; item: string; bonusItem?: string; bonusChance?: number;
  skill: Skill; xp: number; respawnSec: number; minLevel: number; counter: string;
}
export interface MonsterDef {
  id: string; world: string; name: string; icon: string; x: number; y: number;
  hp: number; attack: number; xp: number; gold: [number, number];
  loot: string; lootChance: number; counter: string; boss?: boolean;
}
export interface NpcDef { id: string; world: string; name: string; role: string; icon: string; x: number; y: number; line: string }
export interface WorldDef {
  id: string; name: string; desc: string; palette: [string, string, string];
  minTotalLevel: number; decor: string;
}

export const WORLDS: WorldDef[] = [
  { id: "village", name: "Christmas Village", desc: "Residential district, Christmas market, bank, equipment shop, quest & guild headquarters and the festival square.", palette: ["#eaf4ff", "#d7e9fb", "#0b2e2a"], minTotalLevel: 0, decor: "house" },
  { id: "forest", name: "Snowflake Forest", desc: "Four forest zones: pinewood edge, frostwood grove, berry hollow and the hidden glen with rare starwood and treasure.", palette: ["#e6f7ee", "#cdeeda", "#0a2e22"], minTotalLevel: 0, decor: "pine" },
  { id: "mines", name: "Frozen Mines", desc: "Five mining levels from the entrance galleries to the Aurora Heart. Unlocks at total level 12.", palette: ["#e8ecf7", "#cfd8ee", "#141c33"], minTotalLevel: 12, decor: "rock" },
  { id: "workshop", name: "Santa's Workshop", desc: "Toy line, gift wrapping, advanced atelier and delivery dock. Upgrade your bench, join cooperative projects.", palette: ["#fff3e0", "#ffe3ba", "#33200e"], minTotalLevel: 0, decor: "workshop" },
  { id: "ice", name: "Ice Kingdom", desc: "Frozen shore, ice caves, the Frozen Fortress and the royal dungeon. Unlocks at total level 20.", palette: ["#e3f2fd", "#bfe0f7", "#0d2438"], minTotalLevel: 20, decor: "castle" },
  { id: "arena", name: "Christmas Arena", desc: "Snowball field, time-trial course, champions' stand and the dragon pit. Free entry, fair matchmaking, no gambling.", palette: ["#f3e8ff", "#e2d0fb", "#241038"], minTotalLevel: 0, decor: "arena" },
  // Kingdom 2.0: eight new worlds (same catalog shape, existing systems).
  ...EXPANSION_WORLDS,
];

// ---- Phase 5 zones: named districts/areas inside each region.
// Discovering a zone grants exploration XP (server-side, once). Some zones
// require a skill level (mine depths, dungeon, atelier...). A hero can
// always walk back to a zone with an equal/lower requirement, so nobody
// can be trapped by a travel spawn point.
export interface ZoneDef {
  id: string; world: string; name: string; icon: string; desc: string;
  x1: number; y1: number; x2: number; y2: number;
  reqSkill?: Skill; reqLevel?: number;
}
export const ZONES: ZoneDef[] = [
  // Christmas Village districts
  { id: "festival_square", world: "village", name: "Festival Square", icon: "🎄", desc: "The community tree, festival stage and spawn plaza.", x1: 6, y1: 6, x2: 8, y2: 8 },
  { id: "residential", world: "village", name: "Residential District", icon: "🏠", desc: "Cottages, the village inn and quiet snowy lanes.", x1: 0, y1: 0, x2: 5, y2: 4 },
  { id: "quest_hq", world: "village", name: "Quest Headquarters", icon: "📜", desc: "Santa and the quest board run the kingdom's hero work.", x1: 6, y1: 0, x2: 9, y2: 4 },
  { id: "guild_hq", world: "village", name: "Guild Headquarters", icon: "🛡️", desc: "Guild banners, recruiters and the guild leaderboard.", x1: 10, y1: 0, x2: 13, y2: 2 },
  { id: "farmstead", world: "village", name: "Village Farmstead", icon: "🥕", desc: "Carrot and pumpkin plots under the snow.", x1: 9, y1: 3, x2: 13, y2: 4 },
  { id: "market", world: "village", name: "Christmas Market", icon: "🛒", desc: "Merry's stalls and the equipment shop.", x1: 0, y1: 5, x2: 5, y2: 8 },
  { id: "bank_quarter", world: "village", name: "Bank Quarter", icon: "🏦", desc: "Pine the Banker and the village vault.", x1: 9, y1: 5, x2: 13, y2: 8 },
  { id: "fishing_dock", world: "village", name: "Fishing Dock", icon: "🎣", desc: "Ice-fishing holes and the harbour bell.", x1: 0, y1: 9, x2: 5, y2: 13 },
  { id: "festival_green", world: "village", name: "Festival Green", icon: "🎪", desc: "Snowmen, stalls and the winter fairground.", x1: 6, y1: 9, x2: 13, y2: 13 },
  // Snowflake Forest zones
  { id: "pinewood_edge", world: "forest", name: "Pinewood Edge", icon: "🌲", desc: "Young Christmas pines and the forest path.", x1: 0, y1: 0, x2: 6, y2: 6 },
  { id: "frostwood_grove", world: "forest", name: "Frostwood Grove", icon: "❄️", desc: "Ancient frostwood and rare starwood trees.", x1: 7, y1: 0, x2: 13, y2: 7 },
  { id: "berry_hollow", world: "forest", name: "Berry Hollow", icon: "🫐", desc: "Berry bushes and frost sprites.", x1: 0, y1: 7, x2: 7, y2: 13 },
  { id: "hidden_glen", world: "forest", name: "Hidden Glen", icon: "🗺️", desc: "Hidden treasure and lost presents. Exploration 3+.", x1: 8, y1: 8, x2: 13, y2: 13, reqSkill: "exploration", reqLevel: 3 },
  // Frozen Mines — five mining levels (depth bands)
  { id: "mine_l1", world: "mines", name: "Mine Level 1 · Entrance Galleries", icon: "⛏️", desc: "Snow crystals and the treasure-room door.", x1: 0, y1: 0, x2: 13, y2: 2 },
  { id: "mine_l2", world: "mines", name: "Mine Level 2 · Crystal Galleries", icon: "❄️", desc: "Silver veins and crystal deposits. Mining 3+.", x1: 0, y1: 3, x2: 13, y2: 5, reqSkill: "mining", reqLevel: 3 },
  { id: "mine_l3", world: "mines", name: "Mine Level 3 · Iron Deep", icon: "⚒️", desc: "Rich iron and cave bats. Mining 5+.", x1: 0, y1: 6, x2: 13, y2: 8, reqSkill: "mining", reqLevel: 5 },
  { id: "mine_l4", world: "mines", name: "Mine Level 4 · Silver Vaults", icon: "🥈", desc: "Gold veins, silver vaults, crystal golems. Mining 7+.", x1: 0, y1: 9, x2: 13, y2: 10, reqSkill: "mining", reqLevel: 7 },
  { id: "mine_l5", world: "mines", name: "Mine Level 5 · Aurora Heart", icon: "🌌", desc: "Ice gems, aurora crystals and the Deep Wraith. Mining 10+.", x1: 0, y1: 11, x2: 13, y2: 13, reqSkill: "mining", reqLevel: 10 },
  // Santa's Workshop floors
  { id: "toy_line", world: "workshop", name: "Toy Manufacturing Line", icon: "🚂", desc: "Trains, plush reindeer and nutcrackers roll off the line.", x1: 0, y1: 0, x2: 6, y2: 6 },
  { id: "gift_wrapping", world: "workshop", name: "Gift Wrapping Hall", icon: "🎀", desc: "Ribbon, paper and the cooperative project board.", x1: 7, y1: 0, x2: 13, y2: 6 },
  { id: "advanced_atelier", world: "workshop", name: "Advanced Atelier", icon: "🔨", desc: "Royal gifts and masterwork gear. Crafting 5+.", x1: 0, y1: 7, x2: 6, y2: 13, reqSkill: "crafting", reqLevel: 5 },
  { id: "delivery_dock", world: "workshop", name: "Delivery Dock", icon: "🛷", desc: "Sleighs load here for Christmas delivery missions.", x1: 7, y1: 7, x2: 13, y2: 13 },
  // Ice Kingdom areas
  { id: "ice_caves", world: "ice", name: "Ice Caves", icon: "🕳️", desc: "Royal ice and cave treasure. Exploration 5+.", x1: 0, y1: 0, x2: 6, y2: 6, reqSkill: "exploration", reqLevel: 5 },
  { id: "frozen_fortress", world: "ice", name: "Frozen Fortress", icon: "🏰", desc: "Ice knights guard the fortress gate. Combat 8+.", x1: 7, y1: 0, x2: 13, y2: 6, reqSkill: "combat", reqLevel: 8 },
  { id: "frozen_shore", world: "ice", name: "Frozen Shore", icon: "🧊", desc: "Ice wolves prowl the shore ice.", x1: 0, y1: 7, x2: 6, y2: 13 },
  { id: "royal_dungeon", world: "ice", name: "Royal Dungeon", icon: "🐉", desc: "Elite guards and the dungeon challenge. Combat 10+.", x1: 7, y1: 7, x2: 13, y2: 13, reqSkill: "combat", reqLevel: 10 },
  // Christmas Arena grounds
  { id: "snowball_field", world: "arena", name: "Snowball Field", icon: "☃️", desc: "Fair snowball battles and skill competitions.", x1: 0, y1: 0, x2: 6, y2: 8 },
  { id: "trial_course", world: "arena", name: "Time-Trial Course", icon: "⏱️", desc: "Four checkpoints, one clock, seasonal rankings.", x1: 7, y1: 0, x2: 13, y2: 6 },
  { id: "champions_stand", world: "arena", name: "Champions' Stand", icon: "🏆", desc: "Seasonal rankings and guild competition boards.", x1: 0, y1: 9, x2: 6, y2: 13 },
  { id: "dragon_pit", world: "arena", name: "Dragon Pit", icon: "🐉", desc: "The cooperative Ice Dragon encounter.", x1: 7, y1: 7, x2: 13, y2: 13 },
  ...(EXPANSION_ZONES as ZoneDef[]),
];
export function zoneAt(world: string, x: number, y: number): ZoneDef | null {
  const rx = Math.round(x), ry = Math.round(y);
  return ZONES.find((z) => z.world === world && rx >= z.x1 && rx <= z.x2 && ry >= z.y1 && ry <= z.y2) ?? null;
}
export function zoneRequirementMet(st: CharState, zone: ZoneDef): boolean {
  if (!zone.reqSkill || !zone.reqLevel) return true;
  return levelForXp(st.skills[zone.reqSkill] ?? 0) >= zone.reqLevel;
}

const N = (n: Partial<NodeDef> & Pick<NodeDef, "id" | "world" | "kind" | "label" | "x" | "y" | "item" | "skill" | "counter">): NodeDef => ({
  xp: 12, respawnSec: 10, minLevel: 1, ...n,
});

export const NODES: NodeDef[] = [
  // Village
  N({ id: "v-fish1", world: "village", kind: "pond", label: "Ice Fishing Pond", x: 2, y: 10, item: "fish", bonusItem: "golden_fish", bonusChance: 0.06, skill: "fishing", xp: 14, counter: "gather_fish" }),
  N({ id: "v-farm1", world: "village", kind: "farm", label: "Carrot Plot", x: 11, y: 3, item: "carrot", skill: "farming", xp: 10, counter: "gather_farm" }),
  N({ id: "v-farm2", world: "village", kind: "farm", label: "Pumpkin Plot", x: 12, y: 4, item: "pumpkin", skill: "farming", xp: 16, minLevel: 3, counter: "gather_farm" }),
  N({ id: "v-tree1", world: "village", kind: "tree", label: "Village Pine", x: 1, y: 2, item: "pine_wood", skill: "woodcutting", xp: 10, counter: "gather_wood" }),
  // Forest
  N({ id: "f-tree1", world: "forest", kind: "tree", label: "Christmas Pine", x: 2, y: 3, item: "pine_wood", bonusItem: "frost_wood", bonusChance: 0.15, skill: "woodcutting", xp: 14, counter: "gather_wood" }),
  N({ id: "f-tree2", world: "forest", kind: "tree", label: "Christmas Pine", x: 5, y: 2, item: "pine_wood", bonusItem: "frost_wood", bonusChance: 0.15, skill: "woodcutting", xp: 14, counter: "gather_wood" }),
  N({ id: "f-tree3", world: "forest", kind: "tree", label: "Ancient Frostwood", x: 10, y: 3, item: "frost_wood", skill: "woodcutting", xp: 30, minLevel: 5, respawnSec: 20, counter: "gather_wood" }),
  N({ id: "f-berry1", world: "forest", kind: "berry", label: "Berry Bush", x: 3, y: 7, item: "berries", skill: "farming", xp: 10, counter: "gather_berries" }),
  N({ id: "f-berry2", world: "forest", kind: "berry", label: "Berry Bush", x: 8, y: 9, item: "berries", skill: "farming", xp: 10, counter: "gather_berries" }),
  N({ id: "f-present1", world: "forest", kind: "present", label: "Lost Present", x: 11, y: 10, item: "lost_present", skill: "exploration", xp: 25, respawnSec: 45, counter: "find_present" }),
  N({ id: "f-present2", world: "forest", kind: "present", label: "Hidden Present", x: 6, y: 11, item: "lost_present", skill: "exploration", xp: 25, respawnSec: 45, counter: "find_present" }),
  N({ id: "f-pond", world: "forest", kind: "pond", label: "Forest Pond", x: 11, y: 6, item: "fish", bonusItem: "golden_fish", bonusChance: 0.08, skill: "fishing", xp: 16, counter: "gather_fish" }),
  // Mines
  N({ id: "m-crystal1", world: "mines", kind: "crystal", label: "Snow Crystal", x: 3, y: 3, item: "snow_crystal", skill: "mining", xp: 18, counter: "gather_crystal" }),
  N({ id: "m-iron1", world: "mines", kind: "iron", label: "Iron Vein", x: 6, y: 2, item: "iron_ore", skill: "mining", xp: 16, counter: "gather_iron" }),
  N({ id: "m-iron2", world: "mines", kind: "iron", label: "Iron Vein", x: 2, y: 8, item: "iron_ore", skill: "mining", xp: 16, counter: "gather_iron" }),
  N({ id: "m-silver1", world: "mines", kind: "silver", label: "Silver Vein", x: 9, y: 5, item: "silver_ore", skill: "mining", xp: 28, minLevel: 4, counter: "gather_silver" }),
  N({ id: "m-gold1", world: "mines", kind: "gold", label: "Gold Vein", x: 11, y: 9, item: "gold_ore", skill: "mining", xp: 45, minLevel: 8, respawnSec: 25, counter: "gather_gold" }),
  N({ id: "m-gem1", world: "mines", kind: "gem", label: "Ice Gem Cluster", x: 7, y: 11, item: "ice_gem", skill: "mining", xp: 80, minLevel: 12, respawnSec: 60, counter: "gather_gem" }),
  N({ id: "m-present", world: "mines", kind: "present", label: "Treasure Room Present", x: 12, y: 2, item: "lost_present", bonusItem: "star_shard", bonusChance: 0.1, skill: "exploration", xp: 40, respawnSec: 90, counter: "find_present" }),
  // Workshop
  N({ id: "w-decor1", world: "workshop", kind: "berry", label: "Decoration Bench", x: 3, y: 4, item: "decoration", skill: "crafting", xp: 15, counter: "gather_decoration" }),
  N({ id: "w-wood", world: "workshop", kind: "tree", label: "Toy Timber Pile", x: 11, y: 4, item: "pine_wood", skill: "woodcutting", xp: 10, counter: "gather_wood" }),
  // Ice Kingdom
  N({ id: "i-crystal", world: "ice", kind: "crystal", label: "Royal Snow Crystal", x: 2, y: 11, item: "snow_crystal", skill: "mining", xp: 24, counter: "gather_crystal" }),
  N({ id: "i-present", world: "ice", kind: "present", label: "Frozen Present", x: 12, y: 11, item: "lost_present", skill: "exploration", xp: 35, respawnSec: 60, counter: "find_present" }),
  // Arena
  N({ id: "a-decor", world: "arena", kind: "berry", label: "Festival Decorations", x: 2, y: 2, item: "decoration", skill: "crafting", xp: 12, counter: "gather_decoration" }),
  // ---- Phase 5 nodes ----
  // Village districts
  N({ id: "v-fish2", world: "village", kind: "pond", label: "Harbour Fishing Hole", x: 4, y: 12, item: "fish", bonusItem: "golden_fish", bonusChance: 0.05, skill: "fishing", xp: 14, counter: "gather_fish" }),
  N({ id: "v-berry", world: "village", kind: "berry", label: "Market Berry Stall", x: 2, y: 7, item: "berries", skill: "farming", xp: 8, counter: "gather_berries" }),
  N({ id: "v-present", world: "village", kind: "present", label: "Festival Present", x: 12, y: 12, item: "lost_present", skill: "exploration", xp: 20, respawnSec: 60, counter: "find_present" }),
  N({ id: "v-tree2", world: "village", kind: "tree", label: "Residential Pine", x: 4, y: 2, item: "pine_wood", skill: "woodcutting", xp: 10, counter: "gather_wood" }),
  // Forest zones: rare trees, fishing, hidden treasure
  N({ id: "f-starwood", world: "forest", kind: "tree", label: "Ancient Starwood", x: 12, y: 2, item: "starwood", skill: "woodcutting", xp: 55, minLevel: 8, respawnSec: 40, counter: "gather_wood" }),
  N({ id: "f-tree4", world: "forest", kind: "tree", label: "Frostwood Pine", x: 8, y: 4, item: "frost_wood", bonusItem: "starwood", bonusChance: 0.08, skill: "woodcutting", xp: 26, minLevel: 4, counter: "gather_wood" }),
  N({ id: "f-pond2", world: "forest", kind: "pond", label: "Glen Fishing Pool", x: 9, y: 12, item: "fish", bonusItem: "golden_fish", bonusChance: 0.12, skill: "fishing", xp: 22, minLevel: 3, counter: "gather_fish" }),
  N({ id: "f-chest", world: "forest", kind: "chest", label: "Hidden Treasure Chest", x: 12, y: 8, item: "golden_present", bonusItem: "ancient_coin", bonusChance: 0.5, skill: "exploration", xp: 70, minLevel: 4, respawnSec: 300, counter: "find_treasure" }),
  N({ id: "f-berry3", world: "forest", kind: "berry", label: "Hollow Berry Thicket", x: 2, y: 11, item: "berries", bonusItem: "decoration", bonusChance: 0.1, skill: "farming", xp: 14, counter: "gather_berries" }),
  // Frozen Mines: five levels of deposits + treasure room
  N({ id: "m-crystal2", world: "mines", kind: "crystal", label: "Crystal Deposit", x: 10, y: 4, item: "snow_crystal", bonusItem: "aurora_crystal", bonusChance: 0.04, skill: "mining", xp: 26, minLevel: 3, counter: "gather_crystal" }),
  N({ id: "m-iron3", world: "mines", kind: "iron", label: "Rich Iron Seam", x: 11, y: 7, item: "iron_ore", bonusItem: "silver_ore", bonusChance: 0.12, skill: "mining", xp: 30, minLevel: 5, counter: "gather_iron" }),
  N({ id: "m-silver2", world: "mines", kind: "silver", label: "Silver Vault Seam", x: 3, y: 10, item: "silver_ore", bonusItem: "gold_ore", bonusChance: 0.1, skill: "mining", xp: 42, minLevel: 7, counter: "gather_silver" }),
  N({ id: "m-aurora", world: "mines", kind: "gem", label: "Aurora Crystal Heart", x: 12, y: 12, item: "aurora_crystal", skill: "mining", xp: 110, minLevel: 10, respawnSec: 90, counter: "gather_gem" }),
  N({ id: "m-chest", world: "mines", kind: "chest", label: "Treasure Room Chest", x: 1, y: 12, item: "ancient_coin", bonusItem: "golden_present", bonusChance: 0.25, skill: "exploration", xp: 80, minLevel: 6, respawnSec: 300, counter: "find_treasure" }),
  N({ id: "m-gold2", world: "mines", kind: "gold", label: "Deep Gold Vein", x: 6, y: 10, item: "gold_ore", skill: "mining", xp: 60, minLevel: 8, respawnSec: 30, counter: "gather_gold" }),
  // Workshop floors
  N({ id: "w-starwood", world: "workshop", kind: "tree", label: "Starwood Timber Rack", x: 2, y: 11, item: "starwood", skill: "woodcutting", xp: 30, minLevel: 6, respawnSec: 45, counter: "gather_wood" }),
  N({ id: "w-decor2", world: "workshop", kind: "berry", label: "Gift Ribbon Bench", x: 11, y: 11, item: "decoration", skill: "crafting", xp: 18, counter: "gather_decoration" }),
  N({ id: "w-crystal", world: "workshop", kind: "crystal", label: "Bauble Crystal Bin", x: 4, y: 8, item: "snow_crystal", skill: "crafting", xp: 16, counter: "gather_crystal" }),
  // Ice Kingdom
  N({ id: "i-royal", world: "ice", kind: "gem", label: "Royal Ice Formation", x: 3, y: 3, item: "royal_ice", skill: "mining", xp: 70, minLevel: 8, respawnSec: 60, counter: "gather_gem" }),
  N({ id: "i-chest", world: "ice", kind: "chest", label: "Frozen Treasure Chest", x: 1, y: 1, item: "golden_present", bonusItem: "royal_ice", bonusChance: 0.4, skill: "exploration", xp: 90, minLevel: 6, respawnSec: 300, counter: "find_treasure" }),
  N({ id: "i-gem", world: "ice", kind: "gem", label: "Fortress Ice Gems", x: 12, y: 2, item: "ice_gem", skill: "mining", xp: 85, minLevel: 10, respawnSec: 75, counter: "gather_gem" }),
  N({ id: "i-fish", world: "ice", kind: "pond", label: "Royal Ice Fishing", x: 2, y: 9, item: "fish", bonusItem: "golden_fish", bonusChance: 0.15, skill: "fishing", xp: 30, minLevel: 5, counter: "gather_fish" }),
  // Arena
  N({ id: "a-snow1", world: "arena", kind: "berry", label: "Snowball Snowbank", x: 3, y: 5, item: "snowball", skill: "exploration", xp: 6, respawnSec: 5, counter: "gather_snowball" }),
  N({ id: "a-snow2", world: "arena", kind: "berry", label: "Trial Course Snowbank", x: 11, y: 3, item: "snowball", skill: "exploration", xp: 6, respawnSec: 5, counter: "gather_snowball" }),
  ...(EXPANSION_NODES as NodeDef[]),
];

export const MONSTERS: MonsterDef[] = [
  { id: "snow_imp", world: "forest", name: "Snow Imp", icon: "👹", x: 9, y: 5, hp: 30, attack: 4, xp: 25, gold: [5, 15], loot: "berries", lootChance: 0.6, counter: "kill_monster" },
  { id: "ice_wolf", world: "ice", name: "Ice Wolf", icon: "🐺", x: 4, y: 5, hp: 70, attack: 8, xp: 60, gold: [15, 40], loot: "snow_crystal", lootChance: 0.5, counter: "kill_monster" },
  { id: "frost_golem", world: "ice", name: "Frost Golem", icon: "🗿", x: 8, y: 8, hp: 140, attack: 13, xp: 130, gold: [40, 90], loot: "ice_gem", lootChance: 0.35, counter: "kill_monster" },
  { id: "ice_warrior", world: "ice", name: "Ice Warrior", icon: "🥶", x: 11, y: 4, hp: 110, attack: 16, xp: 160, gold: [50, 110], loot: "silver_ore", lootChance: 0.6, counter: "kill_monster" },
  { id: "snowball_rival", world: "arena", name: "Snowball Rival", icon: "☃️", x: 7, y: 5, hp: 55, attack: 7, xp: 50, gold: [20, 50], loot: "snowball_trophy", lootChance: 0.15, counter: "snowball_win" },
  { id: "ice_dragon", world: "arena", name: "Ice Dragon", icon: "🐉", x: 10, y: 9, hp: 420, attack: 24, xp: 600, gold: [300, 600], loot: "dragon_scale", lootChance: 1, counter: "boss_win", boss: true },
  // ---- Phase 5 monsters ----
  { id: "grumpy_snowman", world: "village", name: "Grumpy Snowman", icon: "⛄", x: 11, y: 11, hp: 45, attack: 5, xp: 35, gold: [10, 30], loot: "decoration", lootChance: 0.5, counter: "kill_monster" },
  { id: "frost_sprite", world: "forest", name: "Frost Sprite", icon: "🧚", x: 4, y: 10, hp: 40, attack: 6, xp: 40, gold: [8, 25], loot: "snow_crystal", lootChance: 0.45, counter: "kill_monster" },
  { id: "pine_golem", world: "forest", name: "Pine Golem", icon: "🌲", x: 11, y: 5, hp: 95, attack: 10, xp: 85, gold: [25, 60], loot: "starwood", lootChance: 0.4, counter: "kill_elite" },
  { id: "cave_bat", world: "mines", name: "Crystal Cave Bat", icon: "🦇", x: 5, y: 7, hp: 55, attack: 8, xp: 55, gold: [15, 40], loot: "iron_ore", lootChance: 0.6, counter: "kill_monster" },
  { id: "crystal_golem", world: "mines", name: "Crystal Golem", icon: "💎", x: 9, y: 10, hp: 160, attack: 15, xp: 150, gold: [50, 110], loot: "aurora_crystal", lootChance: 0.3, counter: "kill_elite" },
  { id: "deep_wraith", world: "mines", name: "Deep Wraith", icon: "👻", x: 7, y: 12, hp: 260, attack: 20, xp: 320, gold: [150, 300], loot: "ancient_coin", lootChance: 0.8, counter: "boss_win", boss: true },
  { id: "runaway_nutcracker", world: "workshop", name: "Runaway Nutcracker", icon: "💂", x: 5, y: 10, hp: 70, attack: 9, xp: 70, gold: [20, 55], loot: "nutcracker", lootChance: 0.35, counter: "kill_monster" },
  { id: "ice_knight", world: "ice", name: "Ice Knight", icon: "♞", x: 10, y: 3, hp: 190, attack: 19, xp: 220, gold: [80, 160], loot: "froststeel", lootChance: 0.55, counter: "kill_elite" },
  { id: "frost_guard", world: "ice", name: "Frost Queen's Guard", icon: "🛡️", x: 9, y: 8, hp: 240, attack: 22, xp: 300, gold: [110, 220], loot: "royal_ice", lootChance: 0.5, counter: "kill_elite" },
  { id: "dungeon_warden", world: "ice", name: "Dungeon Warden", icon: "🗝️", x: 11, y: 10, hp: 380, attack: 27, xp: 520, gold: [250, 500], loot: "royal_blade", lootChance: 0.25, counter: "boss_win", boss: true },
  { id: "aurora_wyrm", world: "ice", name: "Aurora Wyrm", icon: "🐲", x: 4, y: 4, hp: 340, attack: 25, xp: 480, gold: [220, 450], loot: "aurora_crystal", lootChance: 0.7, counter: "boss_win", boss: true },
  { id: "snowball_champion", world: "arena", name: "Snowball Champion", icon: "🏆", x: 4, y: 4, hp: 110, attack: 12, xp: 110, gold: [45, 95], loot: "arena_medal", lootChance: 0.3, counter: "snowball_win" },
  ...EXPANSION_MONSTERS,
];

export const NPCS: NpcDef[] = [
  { id: "santa", world: "village", name: "Santa Claus", role: "Quest Giver", icon: "🎅", x: 7, y: 4, line: "Ho ho ho! Help me save Christmas — bring me lost presents and finish quests from the board." },
  { id: "merchant", world: "village", name: "Merry the Merchant", role: "Shop", icon: "🧑‍🎄", x: 4, y: 6, line: "Welcome! I buy and sell in SNOW GOLD — our in-game coin, never cash." },
  { id: "banker", world: "village", name: "Pine the Banker", role: "Bank", icon: "🦉", x: 10, y: 6, line: "Your treasures are safe in the village vault." },
  { id: "elf", world: "workshop", name: "Tinker the Elf", role: "Crafting Master", icon: "🧝", x: 7, y: 5, line: "Toys, gifts, decorations — if it jingles, we can craft it here!" },
  { id: "miner", world: "mines", name: "Glimmer the Miner", role: "Guide", icon: "⛏️", x: 7, y: 6, line: "Deeper veins need higher Mining. Ice gems glow at the far end." },
  { id: "queen", world: "ice", name: "Frost Queen", role: "Boss Scout", icon: "👸", x: 7, y: 3, line: "The Ice Dragon nests in the Arena. Gear up before you face it." },
  // ---- Phase 5 NPCs ----
  { id: "innkeeper", world: "village", name: "Holly the Innkeeper", role: "Inn", icon: "🏠", x: 3, y: 3, line: "Residential district, warm beds! Rest at the inn from your Bag panel — 10 SNOW GOLD, full HP and energy." },
  { id: "smith", world: "village", name: "Bram the Equipment Smith", role: "Equipment Shop", icon: "⚒️", x: 2, y: 6, line: "Blades, armor, capes and pickaxes in the Christmas Market. Gear has skill requirements — check before you buy!" },
  { id: "questmaster", world: "village", name: "Questmaster Noelle", role: "Quest Headquarters", icon: "📜", x: 8, y: 2, line: "Main storyline, daily and weekly quests, cooperative and boss quests — all on the board. Rewards are server-verified." },
  { id: "guildmaster", world: "village", name: "Guildmaster Rowan", role: "Guild Headquarters", icon: "🛡️", x: 12, y: 1, line: "Guilds compete in the Arena and on the leaderboard. Open the People panel to found or join one." },
  { id: "festival_host", world: "village", name: "Festival Host Juniper", role: "Festival Square", icon: "🎪", line: "Hang decorations on the community tree from the Events panel!", x: 7, y: 9 },
  { id: "ranger", world: "forest", name: "Ranger Wren", role: "Forest Guide", icon: "🏹", x: 3, y: 5, line: "Four zones here: Pinewood Edge, Frostwood Grove, Berry Hollow and the Hidden Glen (Exploration 3+). Starwood grows in the grove." },
  { id: "foreman", world: "mines", name: "Foreman Flint", role: "Mine Foreman", icon: "🪖", x: 4, y: 1, line: "Five levels down to the Aurora Heart. Each depth needs more Mining: 3, 5, 7, then 10. Better pickaxes help your yield." },
  { id: "delivery_chief", world: "workshop", name: "Delivery Chief Comet", role: "Delivery Missions", icon: "🛷", x: 10, y: 10, line: "Take a delivery mission from the Workshop panel, carry the goods to their region, and get paid in SNOW GOLD." },
  { id: "project_elf", world: "workshop", name: "Project Elf Peppermint", role: "Cooperative Project", icon: "🧝‍♀️", x: 10, y: 3, line: "The whole kingdom builds one big project together. Contribute toys and gifts — everyone who helped shares the reward." },
  { id: "dungeon_keeper", world: "ice", name: "Dungeon Keeper Sleet", role: "Dungeon Challenge", icon: "🗝️", x: 8, y: 11, line: "Three stages: Ice Knight, Frost Queen's Guard, then the Dungeon Warden. Party members nearby share the glory. Combat 10+ for the dungeon." },
  { id: "arena_ref", world: "arena", name: "Referee Snowdrop", role: "Arena Official", icon: "🏁", x: 6, y: 3, line: "Free entry, fair matchmaking by rating, no gambling and no paid entry — ever. Snowball duels, time trials and skill contests in the Arena panel." },
  { id: "trial_keeper", world: "arena", name: "Trial Keeper Brisk", role: "Time Trials", icon: "⏱️", x: 12, y: 5, line: "Start the trial, touch all four checkpoints in order, beat your best time. The clock is the server's, not yours." },
  ...EXPANSION_NPCS,
];

export interface Recipe { id: string; name: string; icon: string; skill: Skill; xp: number; inputs: Record<string, number>; output: string; minLevel: number; counter: string; reqWorkshop?: number }
export const RECIPES: Recipe[] = [
  { id: "r_toy_train", name: "Toy Train", icon: "🚂", skill: "crafting", xp: 45, inputs: { pine_wood: 3, iron_ore: 1 }, output: "toy_train", minLevel: 1, counter: "craft_toy" },
  { id: "r_toy_bear", name: "Plush Reindeer", icon: "🦌", skill: "crafting", xp: 40, inputs: { pine_wood: 2, berries: 2 }, output: "toy_bear", minLevel: 1, counter: "craft_toy" },
  { id: "r_gift", name: "Wrapped Gift", icon: "🎀", skill: "crafting", xp: 55, inputs: { toy_train: 1, decoration: 1 }, output: "gift_box", minLevel: 3, counter: "craft_gift" },
  { id: "r_decor", name: "Tree Decoration", icon: "🔮", skill: "crafting", xp: 25, inputs: { snow_crystal: 1, pine_wood: 1 }, output: "decoration", minLevel: 1, counter: "craft_decoration" },
  { id: "r_chair", name: "Pine Chair (Furniture)", icon: "🪑", skill: "crafting", xp: 35, inputs: { pine_wood: 4 }, output: "furniture_chair", minLevel: 2, counter: "craft_furniture" },
  { id: "r_ginger", name: "Gingerbread", icon: "🍪", skill: "cooking", xp: 20, inputs: { berries: 1, carrot: 1 }, output: "gingerbread", minLevel: 1, counter: "cook_food" },
  { id: "r_cocoa", name: "Hot Cocoa", icon: "☕", skill: "cooking", xp: 22, inputs: { berries: 2 }, output: "hot_cocoa", minLevel: 1, counter: "cook_food" },
  { id: "r_pie", name: "Berry Pie", icon: "🥧", skill: "cooking", xp: 40, inputs: { berries: 3, pumpkin: 1 }, output: "berry_pie", minLevel: 3, counter: "cook_food" },
  { id: "r_candy", name: "Candy Cane Blade", icon: "🍭", skill: "smithing", xp: 50, inputs: { iron_ore: 2, berries: 2 }, output: "candy_cane", minLevel: 2, counter: "smith_item" },
  { id: "r_frost", name: "Frost Blade", icon: "🗡️", skill: "smithing", xp: 150, inputs: { silver_ore: 2, ice_gem: 1 }, output: "frost_blade", minLevel: 6, counter: "smith_item" },
  { id: "r_aurora", name: "Aurora Blade", icon: "⚔️", skill: "smithing", xp: 400, inputs: { gold_ore: 2, ice_gem: 2, star_shard: 1 }, output: "aurora_blade", minLevel: 12, counter: "smith_item" },
  { id: "r_pick", name: "Silver Pickaxe", icon: "⚒️", skill: "smithing", xp: 90, inputs: { silver_ore: 2, pine_wood: 2 }, output: "silver_pick", minLevel: 4, counter: "smith_item" },
  // Phase 5: toy manufacturing, gift production, advanced crafting (workshop-gated)
  { id: "r_sleigh", name: "Toy Sleigh", icon: "🛷", skill: "crafting", xp: 70, inputs: { pine_wood: 3, frost_wood: 1 }, output: "toy_sleigh", minLevel: 3, counter: "craft_toy" },
  { id: "r_nutcracker", name: "Nutcracker Soldier", icon: "💂", skill: "crafting", xp: 65, inputs: { starwood: 1, decoration: 1 }, output: "nutcracker", minLevel: 5, counter: "craft_toy", reqWorkshop: 1 },
  { id: "r_royal_gift", name: "Royal Gift", icon: "🎀", skill: "crafting", xp: 140, inputs: { gift_box: 1, royal_ice: 1, decoration: 1 }, output: "royal_gift", minLevel: 8, counter: "craft_gift", reqWorkshop: 2 },
  { id: "r_froststeel", name: "Froststeel Bar", icon: "🧊", skill: "smithing", xp: 80, inputs: { iron_ore: 2, silver_ore: 1, snow_crystal: 1 }, output: "froststeel", minLevel: 6, counter: "smith_item" },
  { id: "r_crystal_pick", name: "Crystal Pickaxe", icon: "⛏️", skill: "smithing", xp: 180, inputs: { froststeel: 2, snow_crystal: 2 }, output: "crystal_pick", minLevel: 8, counter: "smith_item", reqWorkshop: 1 },
  { id: "r_star_pick", name: "Starforged Pickaxe", icon: "🌟", skill: "smithing", xp: 420, inputs: { froststeel: 2, aurora_crystal: 1, star_shard: 1 }, output: "starforged_pick", minLevel: 12, counter: "smith_item", reqWorkshop: 3 },
  { id: "r_royal_blade", name: "Royal Ice Blade", icon: "🗡️", skill: "smithing", xp: 300, inputs: { froststeel: 2, royal_ice: 1 }, output: "royal_blade", minLevel: 10, counter: "smith_item", reqWorkshop: 2 },
  { id: "r_frost_armor", name: "Frostguard Armor", icon: "🛡️", skill: "smithing", xp: 340, inputs: { froststeel: 3, royal_ice: 1 }, output: "frost_armor", minLevel: 11, counter: "smith_item", reqWorkshop: 2 },
  { id: "r_cape", name: "Champion's Cape", icon: "🧣", skill: "crafting", xp: 120, inputs: { starwood: 2, decoration: 2 }, output: "champion_cape", minLevel: 7, counter: "craft_decoration", reqWorkshop: 1 },
  { id: "r_feast", name: "Festival Feast Platter", icon: "🍽️", skill: "cooking", xp: 90, inputs: { fish: 2, pumpkin: 1, berries: 2 }, output: "feast_platter", minLevel: 5, counter: "cook_food" },
  ...(EXPANSION_RECIPES as unknown as Recipe[]),
];

export const SHOP: { item: string; price: number }[] = [
  { item: "gingerbread", price: 18 }, { item: "hot_cocoa", price: 20 },
  { item: "berry_pie", price: 45 }, { item: "wood_axe", price: 60 },
  { item: "candy_cane", price: 120 }, { item: "elf_outfit", price: 350 },
  { item: "snow_cape", price: 300 }, { item: "santa_suit", price: 800 },
  { item: "pet_penguin", price: 450 }, { item: "pet_fox", price: 900 },
  { item: "mount_reindeer", price: 2200 }, { item: "decoration", price: 30 },
  { item: "pine_wood", price: 18 }, { item: "iron_ore", price: 24 }, // Phase 8: above craft-and-sell arbitrage (toy train / chair)
  // Phase 5 equipment shop stock
  { item: "silver_pick", price: 320 }, { item: "crystal_pick", price: 900 },
  { item: "royal_blade", price: 1200 }, { item: "frost_armor", price: 1350 },
  { item: "champion_cape", price: 650 }, { item: "feast_platter", price: 110 },
  { item: "snowball", price: 5 }, { item: "starwood", price: 125 }, // Phase 8: above champion-cape craft arbitrage
];

// ---- 100 quests from validated templates (10 categories x 10 tiers) ----
export interface QuestDef {
  id: string; name: string; category: string; desc: string; counter: string;
  target: number; skill: Skill; xp: number; gold: number; difficulty: string;
  prereq?: string; region?: string; repeat?: "daily" | "weekly";
}
const QUEST_TEMPLATES: { category: string; counter: string; skill: Skill; names: string[]; verb: string; base: number }[] = [
  { category: "Beginner", counter: "gather_wood", skill: "woodcutting", verb: "Chop Christmas pine wood", base: 3, names: ["First Timber", "Pine for the Plaza", "Firewood for Santa", "The Woodpile Grows", "Timber for Toys", "Forest Helper", "Pine Baron", "Timber Tycoon", "Master of Pines", "Legend of the Grove"] },
  { category: "Gathering", counter: "gather_crystal", skill: "mining", verb: "Mine snow crystals", base: 2, names: ["Crystal Sparkle", "Shards of Winter", "The Crystal Run", "Frost Jewels", "Crystal Collector", "Deep Frost", "Prism Hunter", "Crystal Vault", "Aurora Crystals", "Heart of Winter"] },
  { category: "Gathering", counter: "gather_fish", skill: "fishing", verb: "Catch frost trout", base: 3, names: ["Ice Fishing 101", "Trout for Supper", "The Frozen Catch", "Pond Master", "Golden Dreams", "Fisherman's Luck", "Deep Ice Angler", "Trout Baron", "Master Angler", "Legend of the Pond"] },
  { category: "Combat", counter: "kill_monster", skill: "combat", verb: "Defeat snow monsters", base: 2, names: ["Imp Trouble", "Monster Patrol", "Frost Fighter", "Guardian of the Village", "Monster Hunter", "Icebreaker", "Warrior of Winter", "Champion of Frost", "Slayer of the North", "Legendary Guardian"] },
  { category: "Crafting", counter: "craft_toy", skill: "crafting", verb: "Craft toys in the Workshop", base: 2, names: ["First Toy", "Workshop Apprentice", "Toy Maker", "Santa's Helper", "Master Toymaker", "The Toy Line", "Gift Engineer", "Workshop Foreman", "Chief Elf", "Legend of the Workshop"] },
  { category: "Santa Delivery", counter: "craft_gift", skill: "crafting", verb: "Wrap gifts for delivery", base: 1, names: ["One Special Gift", "Gift Wrapper", "Delivery Day", "Sleigh Loader", "Gift Runner", "Route Master", "Christmas Courier", "Santa's Right Hand", "Chief of Deliveries", "Saviour of Christmas"] },
  { category: "Exploration", counter: "find_present", skill: "exploration", verb: "Find lost presents", base: 1, names: ["A Lost Present", "Present Hunt", "Santa's Trail", "Hidden Gifts", "Treasure Tracker", "Present Detective", "The Great Search", "Gift Guardian", "Master Explorer", "Legend of the Hunt"] },
  { category: "Daily", counter: "cook_food", skill: "cooking", verb: "Cook festive food", base: 2, names: ["Warm Kitchen", "Festive Baking", "Cocoa for All", "Village Baker", "Feast Maker", "Master of Spice", "Christmas Chef", "Banquet Hero", "Royal Baker", "Legend of the Kitchen"] },
  { category: "Weekly", counter: "gather_iron", skill: "mining", verb: "Mine iron ore", base: 4, names: ["Iron for the Forge", "Mine Shift", "Ore Runner", "Deep Veins", "Iron Baron", "Forge Supplier", "Mine Foreman", "Steelheart", "Master Miner", "Legend of the Mines"] },
  { category: "Seasonal Boss", counter: "snowball_win", skill: "combat", verb: "Win snowball battles in the Arena", base: 1, names: ["First Snowball", "Arena Debut", "Snowball Skirmish", "Frosty Rivalry", "Arena Contender", "Snowball Sharpshooter", "Champion's Path", "Arena Star", "Snowball Royalty", "Legend of the Arena"] },
];

const TEMPLATE_REGIONS = ["forest", "mines", "village", "ice", "workshop", "workshop", "forest", "village", "mines", "arena"];
const TEMPLATE_QUESTS: QuestDef[] = QUEST_TEMPLATES.flatMap((t, ti) =>
  t.names.map((name, i) => ({
    id: `q${ti * 10 + i + 1}`,
    name,
    category: t.category,
    desc: `${t.verb} × ${t.base + i * t.base}. Rewards are verified by the server when you claim.`,
    counter: t.counter,
    target: t.base + i * t.base,
    skill: t.skill,
    xp: 40 + i * 45 + ti * 5,
    gold: 25 + i * 35,
    difficulty: i < 3 ? "Easy" : i < 6 ? "Medium" : i < 9 ? "Hard" : "Legendary",
    prereq: i > 0 ? `q${ti * 10 + i}` : undefined,
    region: TEMPLATE_REGIONS[ti],
    repeat: t.category === "Daily" ? "daily" as const : t.category === "Weekly" ? "weekly" as const : undefined,
  })),
);

// Phase 5 hand-written quests: main storyline chain across all six regions,
// plus daily/weekly repeats, cooperative, boss, dungeon, arena and delivery
// quests. Every objective is a server counter; rewards claim once per cycle.
const Q5 = (q: Partial<QuestDef> & Pick<QuestDef, "id" | "name" | "category" | "desc" | "counter" | "target" | "skill" | "region">): QuestDef => ({
  xp: 80, gold: 60, difficulty: "Medium", ...q,
});
export const PHASE5_QUESTS: QuestDef[] = [
  // Main storyline (chained prerequisites, one chapter per region)
  Q5({ id: "story1", name: "Chapter 1 · The Dimming Star", category: "Main Storyline", region: "village", counter: "deliver_present", target: 1, skill: "exploration", xp: 60, gold: 50, difficulty: "Easy", desc: "The Christmas star is dimming. Deliver a lost present to Santa in Christmas Village." }),
  Q5({ id: "story2", name: "Chapter 2 · Whispers in the Pines", category: "Main Storyline", region: "forest", counter: "find_treasure", target: 1, skill: "exploration", xp: 120, gold: 90, prereq: "story1", desc: "Ranger Wren found a hidden chest in the Snowflake Forest. Open hidden treasure in the Hidden Glen." }),
  Q5({ id: "story3", name: "Chapter 3 · Toys for the Starlight", category: "Main Storyline", region: "workshop", counter: "workshop_contribute", target: 3, skill: "crafting", xp: 150, gold: 110, prereq: "story2", desc: "Contribute 3 toys or gifts to the cooperative workshop project." }),
  Q5({ id: "story4", name: "Chapter 4 · Down to the Aurora Heart", category: "Main Storyline", region: "mines", counter: "gather_gem", target: 1, skill: "mining", xp: 220, gold: 160, difficulty: "Hard", prereq: "story3", desc: "Mine an ice gem or aurora crystal in the deep Frozen Mines (total level 12+)." }),
  Q5({ id: "story5", name: "Chapter 5 · The Frozen Fortress", category: "Main Storyline", region: "ice", counter: "kill_elite", target: 2, skill: "combat", xp: 280, gold: 200, difficulty: "Hard", prereq: "story4", desc: "Defeat 2 elite monsters — pine golems, crystal golems or Ice Kingdom knights." }),
  Q5({ id: "story6", name: "Chapter 6 · Trial of the Champions", category: "Main Storyline", region: "arena", counter: "trial_done", target: 1, skill: "exploration", xp: 200, gold: 150, prereq: "story5", desc: "Complete the Arena time trial: all four checkpoints, against the server clock." }),
  Q5({ id: "story7", name: "Chapter 7 · The Dragon's Bargain", category: "Main Storyline", region: "arena", counter: "coop_boss_win", target: 1, skill: "combat", xp: 450, gold: 350, difficulty: "Legendary", prereq: "story6", desc: "Help defeat a cooperative boss with other heroes (30+ damage to earn the reward)." }),
  Q5({ id: "story8", name: "Chapter 8 · Starlight Restored", category: "Main Storyline", region: "village", counter: "contribute_decoration", target: 5, skill: "crafting", xp: 500, gold: 400, difficulty: "Legendary", prereq: "story7", desc: "Hang 5 decorations on the community tree and relight the Christmas star." }),
  // Daily repeats
  Q5({ id: "daily_wood", name: "Daily · Timber Run", category: "Daily", region: "forest", counter: "gather_wood", target: 6, skill: "woodcutting", xp: 50, gold: 40, difficulty: "Easy", repeat: "daily", desc: "Chop 6 wood today. Resets daily." }),
  Q5({ id: "daily_fish", name: "Daily · Catch of the Day", category: "Daily", region: "village", counter: "gather_fish", target: 4, skill: "fishing", xp: 50, gold: 40, difficulty: "Easy", repeat: "daily", desc: "Catch 4 fish today. Resets daily." }),
  Q5({ id: "daily_delivery", name: "Daily · Sleigh Run", category: "Daily", region: "workshop", counter: "delivery_done", target: 1, skill: "exploration", xp: 70, gold: 60, difficulty: "Easy", repeat: "daily", desc: "Complete a Christmas delivery mission today. Resets daily." }),
  Q5({ id: "daily_arena", name: "Daily · Snowball Practice", category: "Daily", region: "arena", counter: "snowball_win", target: 2, skill: "combat", xp: 70, gold: 60, repeat: "daily", desc: "Win 2 snowball battles today. Resets daily." }),
  // Weekly repeats
  Q5({ id: "weekly_mine", name: "Weekly · Deep Shift", category: "Weekly", region: "mines", counter: "gather_iron", target: 15, skill: "mining", xp: 180, gold: 150, repeat: "weekly", desc: "Mine 15 iron ore this week. Resets weekly." }),
  Q5({ id: "weekly_craft", name: "Weekly · Toy Quota", category: "Weekly", region: "workshop", counter: "craft_toy", target: 8, skill: "crafting", xp: 180, gold: 150, repeat: "weekly", desc: "Craft 8 toys this week. Resets weekly." }),
  Q5({ id: "weekly_explore", name: "Weekly · Kingdom Tour", category: "Weekly", region: "village", counter: "travel", target: 6, skill: "exploration", xp: 150, gold: 120, repeat: "weekly", desc: "Travel between regions 6 times this week. Resets weekly." }),
  // Cooperative + boss + dungeon
  Q5({ id: "coop_hits", name: "Together We Stand", category: "Cooperative", region: "arena", counter: "coop_boss_hit", target: 10, skill: "combat", xp: 160, gold: 120, desc: "Land 10 hits on cooperative bosses alongside other heroes." }),
  Q5({ id: "coop_project", name: "Many Hands", category: "Cooperative", region: "workshop", counter: "workshop_contribute", target: 10, skill: "crafting", xp: 200, gold: 160, desc: "Contribute 10 toys or gifts to cooperative workshop projects." }),
  Q5({ id: "boss_wraith", name: "Silence the Deep Wraith", category: "Boss", region: "mines", counter: "boss_win", target: 2, skill: "combat", xp: 300, gold: 240, difficulty: "Hard", desc: "Defeat 2 bosses — the Deep Wraith, Aurora Wyrm, Dungeon Warden or Ice Dragon." }),
  Q5({ id: "dungeon_clear1", name: "Into the Royal Dungeon", category: "Boss", region: "ice", counter: "dungeon_clear", target: 1, skill: "combat", xp: 350, gold: 280, difficulty: "Hard", desc: "Clear the Ice Kingdom dungeon challenge (3 stages) in the Royal Dungeon. Combat 10+." }),
  Q5({ id: "dungeon_clear3", name: "Warden of the Deep", category: "Boss", region: "ice", counter: "dungeon_clear", target: 3, skill: "combat", xp: 600, gold: 500, difficulty: "Legendary", prereq: "dungeon_clear1", desc: "Clear the royal dungeon 3 times." }),
  // Region quests
  Q5({ id: "village_market", name: "Market Day", category: "Gathering", region: "village", counter: "gather_farm", target: 6, skill: "farming", xp: 60, gold: 45, difficulty: "Easy", desc: "Harvest 6 farm crops at the Village Farmstead." }),
  Q5({ id: "forest_starwood", name: "Starwood Harvest", category: "Gathering", region: "forest", counter: "gather_wood", target: 12, skill: "woodcutting", xp: 140, gold: 100, desc: "Chop 12 wood in Snowflake Forest — starwood trees need Woodcutting 8." }),
  Q5({ id: "forest_zones", name: "Forest Cartographer", category: "Exploration", region: "forest", counter: "explore_forest", target: 4, skill: "exploration", xp: 120, gold: 90, desc: "Discover all 4 Snowflake Forest zones." }),
  Q5({ id: "village_zones", name: "Village Cartographer", category: "Exploration", region: "village", counter: "explore_village", target: 9, skill: "exploration", xp: 150, gold: 110, desc: "Discover all 9 Christmas Village districts." }),
  Q5({ id: "mines_zones", name: "Five Depths", category: "Exploration", region: "mines", counter: "explore_mines", target: 5, skill: "exploration", xp: 260, gold: 200, difficulty: "Hard", desc: "Discover all 5 Frozen Mines levels (Mining 10 for the Aurora Heart)." }),
  Q5({ id: "ice_zones", name: "Kingdom Cartographer", category: "Exploration", region: "ice", counter: "explore_ice", target: 4, skill: "exploration", xp: 300, gold: 230, difficulty: "Hard", desc: "Discover all 4 Ice Kingdom areas." }),
  Q5({ id: "workshop_zones", name: "Workshop Tour", category: "Exploration", region: "workshop", counter: "explore_workshop", target: 4, skill: "exploration", xp: 120, gold: 90, desc: "Discover all 4 workshop floors (Advanced Atelier needs Crafting 5)." }),
  Q5({ id: "arena_zones", name: "Arena Tour", category: "Exploration", region: "arena", counter: "explore_arena", target: 4, skill: "exploration", xp: 100, gold: 80, difficulty: "Easy", desc: "Discover all 4 Christmas Arena grounds." }),
  Q5({ id: "arena_duelist", name: "Fair Duelist", category: "Combat", region: "arena", counter: "arena_win", target: 3, skill: "combat", xp: 180, gold: 140, desc: "Win 3 matchmade snowball duels against real players. Free entry, fair ratings." }),
  Q5({ id: "arena_trial5", name: "Against the Clock", category: "Exploration", region: "arena", counter: "trial_done", target: 5, skill: "exploration", xp: 220, gold: 170, desc: "Complete the Arena time trial 5 times." }),
  Q5({ id: "delivery_pro", name: "Chief of Deliveries", category: "Crafting", region: "workshop", counter: "delivery_done", target: 5, skill: "exploration", xp: 240, gold: 200, desc: "Complete 5 Christmas delivery missions." }),
  Q5({ id: "smith_froststeel", name: "Froststeel Smith", category: "Crafting", region: "workshop", counter: "smith_item", target: 5, skill: "smithing", xp: 200, gold: 150, desc: "Smith 5 items — froststeel, pickaxes, blades and armor." }),
];
export const QUESTS: QuestDef[] = [...TEMPLATE_QUESTS, ...PHASE5_QUESTS, ...(EXPANSION_QUESTS as QuestDef[])];

export interface EventDef { id: string; name: string; icon: string; desc: string; counter: string; milestones: number[]; rewardGold: number; rewardItem?: string }
export const EVENTS: EventDef[] = [
  { id: "save_christmas", name: "Save Christmas", icon: "🎅", desc: "Find lost presents and deliver them to Santa in the Village.", counter: "deliver_present", milestones: [1, 3, 6, 10], rewardGold: 120, rewardItem: "star_shard" },
  { id: "treasure_hunt", name: "Santa's Treasure Hunt", icon: "🗺️", desc: "Find hidden presents across the kingdom.", counter: "find_present", milestones: [2, 5, 10, 20], rewardGold: 100 },
  { id: "ice_dragon", name: "Ice Dragon Boss", icon: "🐉", desc: "Defeat the Ice Dragon in the Christmas Arena.", counter: "boss_win", milestones: [1, 2, 3, 5], rewardGold: 500, rewardItem: "dragon_scale" },
  { id: "factory", name: "Christmas Factory", icon: "🏭", desc: "Manufacture toys and gifts in Santa's Workshop.", counter: "craft_toy", milestones: [3, 8, 15, 30], rewardGold: 150 },
  { id: "snowball", name: "Snowball Championship", icon: "☃️", desc: "Win snowball battles against arena rivals.", counter: "snowball_win", milestones: [1, 3, 6, 12], rewardGold: 180, rewardItem: "snowball_trophy" },
  { id: "tree_festival", name: "Christmas Tree Festival", icon: "🎄", desc: "Contribute decorations to the community tree.", counter: "contribute_decoration", milestones: [2, 5, 10, 20], rewardGold: 130 },
  { id: "twelve_days", name: "12 Days of Christmas", icon: "📅", desc: "Claim your daily gift on 12 different days.", counter: "daily_claim", milestones: [1, 3, 7, 12], rewardGold: 200, rewardItem: "gift_box" },
];

export const ACHIEVEMENTS: { id: string; name: string; icon: string; counter: string; target: number; rewardGold: number }[] = [
  { id: "a_first_wood", name: "First Timber", icon: "🪵", counter: "gather_wood", target: 1, rewardGold: 25 },
  { id: "a_wood50", name: "Timber Baron", icon: "🌲", counter: "gather_wood", target: 50, rewardGold: 100 },
  { id: "a_mine25", name: "Deep Miner", icon: "⛏️", counter: "gather_iron", target: 25, rewardGold: 50 },
  { id: "a_kill10", name: "Monster Hunter", icon: "⚔️", counter: "kill_monster", target: 10, rewardGold: 25 },
  { id: "a_boss1", name: "Dragon Slayer", icon: "🐉", counter: "boss_win", target: 1, rewardGold: 25 },
  { id: "a_quest5", name: "Quest Hero", icon: "📜", counter: "quest_done", target: 5, rewardGold: 25 },
  { id: "a_craft10", name: "Master Crafter", icon: "🔨", counter: "craft_toy", target: 10, rewardGold: 25 },
  { id: "a_present10", name: "Present Guardian", icon: "🎁", counter: "find_present", target: 10, rewardGold: 25 },
  { id: "a_gold1000", name: "Snow Gold Rich", icon: "🪙", counter: "gold_earned", target: 1000, rewardGold: 2000 },
  { id: "a_snow5", name: "Snowball Champion", icon: "☃️", counter: "snowball_win", target: 5, rewardGold: 25 },
  // Phase 5 area + system achievements
  { id: "a_explore_village", name: "Village Explorer", icon: "🏠", counter: "explore_village", target: 9, rewardGold: 80 },
  { id: "a_explore_forest", name: "Forest Explorer", icon: "🌲", counter: "explore_forest", target: 4, rewardGold: 80 },
  { id: "a_explore_mines", name: "Five Depths Explorer", icon: "⛏️", counter: "explore_mines", target: 5, rewardGold: 200 },
  { id: "a_explore_workshop", name: "Workshop Explorer", icon: "🚂", counter: "explore_workshop", target: 4, rewardGold: 80 },
  { id: "a_explore_ice", name: "Ice Kingdom Explorer", icon: "🏰", counter: "explore_ice", target: 4, rewardGold: 250 },
  { id: "a_explore_arena", name: "Arena Explorer", icon: "🏆", counter: "explore_arena", target: 4, rewardGold: 80 },
  { id: "a_explore_all", name: "Kingdom Cartographer", icon: "🗺️", counter: "explore_zone", target: 30, rewardGold: 500 },
  { id: "a_treasure5", name: "Treasure Hunter", icon: "🎁", counter: "find_treasure", target: 5, rewardGold: 150 },
  { id: "a_delivery5", name: "Sleigh Courier", icon: "🛷", counter: "delivery_done", target: 5, rewardGold: 150 },
  { id: "a_project10", name: "Workshop Hero", icon: "🧝", counter: "workshop_contribute", target: 10, rewardGold: 150 },
  { id: "a_dungeon1", name: "Dungeon Clearer", icon: "🗝️", counter: "dungeon_clear", target: 1, rewardGold: 250 },
  { id: "a_arena3", name: "Fair Duelist", icon: "☃️", counter: "arena_win", target: 3, rewardGold: 150 },
  { id: "a_trial1", name: "Against the Clock", icon: "⏱️", counter: "trial_done", target: 1, rewardGold: 100 },
  { id: "a_elite10", name: "Elite Hunter", icon: "♞", counter: "kill_elite", target: 10, rewardGold: 200 },
  ...EXPANSION_ACHIEVEMENTS,
];

// ---- Phase 5 shared systems catalog ----
export interface CoopBossDef {
  id: string; world: string; name: string; icon: string; hp: number;
  breath: number; rewardItem: string; rewardItemDamage: number; announce: string;
}
export const COOP_BOSSES: CoopBossDef[] = [
  { id: "ice_dragon_coop", world: "arena", name: "Ice Dragon", icon: "🐉", hp: 1500, breath: 14, rewardItem: "dragon_scale", rewardItemDamage: 100, announce: "Frost Queen 👸" },
  { id: "frost_queen_coop", world: "ice", name: "Frost Queen's Champion", icon: "👸", hp: 1100, breath: 16, rewardItem: "royal_ice", rewardItemDamage: 80, announce: "Dungeon Keeper Sleet 🗝️" },
  { id: "aurora_wyrm_coop", world: "ice", name: "Aurora Wyrm (Co-op)", icon: "🐲", hp: 2000, breath: 18, rewardItem: "aurora_crystal", rewardItemDamage: 120, announce: "Frost Queen 👸" },
  { id: "deep_wraith_coop", world: "mines", name: "Deep Wraith (Co-op)", icon: "👻", hp: 900, breath: 12, rewardItem: "ancient_coin", rewardItemDamage: 60, announce: "Foreman Flint 🪖" },
  ...EXPANSION_COOP_BOSSES,
];
export const DUNGEON_STAGES = ["ice_knight", "frost_guard", "dungeon_warden"];
export const TRIAL_CHECKPOINTS: [number, number][] = [[12, 1], [12, 5], [8, 5], [8, 1]];
export const WORKSHOP_UPGRADES: { level: number; name: string; gold: number; inputs: Record<string, number>; perk: string }[] = [
  { level: 1, name: "Reinforced Bench", gold: 250, inputs: { pine_wood: 10, iron_ore: 4 }, perk: "+10% crafting XP, unlocks nutcrackers & crystal pickaxes" },
  { level: 2, name: "Masterwork Bench", gold: 700, inputs: { starwood: 4, froststeel: 2 }, perk: "+20% crafting XP, unlocks royal gifts, royal blade & frostguard armor" },
  { level: 3, name: "Starforge Bench", gold: 1600, inputs: { aurora_crystal: 1, royal_ice: 2, starwood: 4 }, perk: "+35% crafting XP, unlocks the starforged pickaxe" },
];
export const DELIVERY_POOL: { item: string; qty: number; destWorld: string; reward: number }[] = [
  { item: "toy_train", qty: 1, destWorld: "village", reward: 130 },
  { item: "toy_bear", qty: 2, destWorld: "forest", reward: 170 },
  { item: "gift_box", qty: 1, destWorld: "arena", reward: 150 },
  { item: "decoration", qty: 3, destWorld: "village", reward: 120 },
  { item: "toy_sleigh", qty: 1, destWorld: "forest", reward: 190 },
  { item: "nutcracker", qty: 1, destWorld: "village", reward: 180 },
  { item: "gingerbread", qty: 4, destWorld: "arena", reward: 110 },
  { item: "royal_gift", qty: 1, destWorld: "ice", reward: 420 },
];
export const PROJECT_NAMES = [
  "The Great Community Sleigh", "Santa's Starlight Tree", "The Toy Mountain",
  "Reindeer Stable Restoration", "The Festival Ice Rink", "Operation Thousand Gifts",
];
export const PROJECT_GOAL = 40;

export interface CharState {
  name: string; outfit: string; hair: string; pet: string;
  world: string; x: number; y: number; hp: number; maxHp: number; gold: number;
  skills: Record<string, number>;
  inventory: Record<string, number>;
  bank: Record<string, number>;
  equipment: Record<string, string>;
  counters: Record<string, number>;
  activeQuests: Record<string, number>; // questId -> counter baseline
  doneQuests: string[];
  eventClaims: Record<string, number>; // eventId -> milestones claimed
  nodeReadyAt: Record<string, number>;
  battle: {
    monsterId: string; hp: number;
    // Kingdom 2.0 combat state (optional for legacy heroes):
    turn?: number; combo?: number; lastKind?: string; shield?: number;
    cooldowns?: Record<string, number>; scaledAttack?: number; dungeonRunId?: string;
  } | null;
  lastDaily: string; dailyStreak: number;
  createdAt: number;
  energy: number; maxEnergy: number; lastEnergyAt: number; lastMoveAt: number;
  moveBudget: number; // Audit Fix Batch 1: server movement token bucket (tiles)
  rewardCaps: Record<string, number>; // Audit Fix Batch 1: arena/trial/contest daily caps + cooldowns
  claimedAchievements: string[];
  // Phase 5 world expansion state
  discoveredWorlds: string[];
  discoveredZones: string[];
  workshopLevel: number;
  delivery: { item: string; qty: number; destWorld: string; reward: number; expiresAt: number } | null;
  deliveryCooldownUntil: number;
  dungeon: { stage: number; startedAt: number } | null;
  dungeonCooldownUntil: number;
  trial: { startedAt: number; checkpoint: number } | null;
  bestTrialMs: number;
  contest: { counter: string; baseline: number; endsAt: number } | null;
  questCooldowns: Record<string, number>;
  arenaRating: number;
  // Phase 6 economy / events / rewards state
  cosmetics: string[]; // owned cosmetic ids (store purchases + seasonal earnables)
  equippedCosmetics: Record<string, string>; // category -> cosmetic id
  badges: string[]; // event badge ids earned
  giftsFound: string[]; // Santa's Gift Hunt spot ids
  expeditionDone: string[]; // Winter Treasure Expedition checkpoint ids
  twelveDaysDone: number[]; // 12 Days mission numbers claimed (1-12)
  // Commercial launch state (character JSON; no schema migration). One hero
  // per account today, so entitlements live here until the gated migration
  // moves them to account-level tables.
  commercial: CommercialState;
  // Growth Engine state (character JSON; no schema migration): weekly
  // challenge baselines, returning-player eligibility, daily-streak freeze.
  growth: HeroGrowthState;
  // Kingdom 2.0 state (character JSON; legacy heroes normalize empty).
  expansion: HeroExpansion;
}

export interface HeroGrowthState {
  /** ISO week the baselines below were snapshotted ("" = not started). */
  weeklyWeek: string;
  /** Counter values at week start; weekly progress = counter - baseline. */
  weeklyBaselines: Record<string, number>;
  /** Weekly challenge ids claimed this week (also gated by reward_claims). */
  weeklyClaimed: string[];
  /** Timestamp when a genuine 14+ day absence was detected at login;
   *  0 = no welcome-back reward pending. */
  returningEligibleAt: number;
  /** ISO week in which the one-per-week streak freeze was used. */
  streakFreezeWeek: string;
}
export function emptyHeroGrowth(): HeroGrowthState {
  return { weeklyWeek: "", weeklyBaselines: {}, weeklyClaimed: [], returningEligibleAt: 0, streakFreezeWeek: "" };
}

export function newCharacter(name: string, outfit: string, hair: string, pet: string): CharState {
  const skills: Record<string, number> = {};
  for (const s of SKILLS) skills[s] = 0;
  return {
    name, outfit, hair, pet,
    world: "village", x: 7, y: 7, hp: 100, maxHp: 100, gold: 50,
    skills,
    inventory: { gingerbread: 2, pine_wood: 2 },
    bank: {}, equipment: {}, counters: {}, activeQuests: {}, doneQuests: [],
    eventClaims: {}, nodeReadyAt: {}, battle: null,
    lastDaily: "", dailyStreak: 0, createdAt: Date.now(),
    energy: 100, maxEnergy: 100, lastEnergyAt: Date.now(), lastMoveAt: Date.now(),
    moveBudget: MOVE_BURST_TILES, rewardCaps: {},
    claimedAchievements: [],
    discoveredWorlds: ["village"], discoveredZones: ["festival_square"],
    workshopLevel: 0, delivery: null, deliveryCooldownUntil: 0, dungeon: null, dungeonCooldownUntil: 0,
    trial: null, bestTrialMs: 0, contest: null, questCooldowns: {}, arenaRating: 1000,
    cosmetics: [], equippedCosmetics: {}, badges: [], giftsFound: [],
    expeditionDone: [], twelveDaysDone: [],
    commercial: emptyCommercial(),
    growth: emptyHeroGrowth(),
    expansion: emptyExpansion(),
  };
}

export function totalLevel(st: CharState): number {
  return SKILLS.reduce((sum, s) => sum + levelForXp(st.skills[s] ?? 0), 0);
}
export function attackPower(st: CharState): number {
  let atk = 6 + levelForXp(st.skills.combat ?? 0);
  for (const itemId of Object.values(st.equipment)) atk += ITEMS[itemId]?.power ?? 0;
  return atk;
}


// Decor tiles that block movement (collision), shared by client + server.
export const BLOCKED: Record<string, [number, number][]> = {
  village: [[2,2],[11,2],[2,11],[11,11],[7,1]],
  forest: [[1,1],[12,1],[1,12],[12,12],[7,6]],
  mines: [[1,1],[12,12],[7,1]],
  workshop: [[7,1],[2,2],[11,11]],
  ice: [[7,1]],
  arena: [[1,1],[12,1],[1,12],[12,12],[7,1]],
  ...EXPANSION_BLOCKED,
};
export function isBlocked(world: string, x: number, y: number): boolean {
  return (BLOCKED[world] ?? []).some(([bx, by]) => bx === Math.round(x) && by === Math.round(y));
}

// Repairs/normalizes a stored character: fills Phase-3 fields for legacy
// heroes, clamps currency/HP, drops invalid or unowned entries. Never
// invents progress — only removes impossible values.
export function normalizeCharacter(raw: Partial<CharState> & { name: string }): CharState {
  const base = newCharacter(raw.name, raw.outfit ?? "red", raw.hair ?? "brown", raw.pet ?? "penguin");
  const st: CharState = { ...base, ...raw } as CharState;
  st.gold = Math.max(0, Math.floor(st.gold || 0));
  st.maxHp = Math.max(100, Math.floor(st.maxHp || 100));
  st.hp = Math.min(st.maxHp, Math.max(1, Math.floor(st.hp || st.maxHp)));
  st.maxEnergy = Math.max(50, Math.floor(st.maxEnergy || 100));
  st.energy = Math.min(st.maxEnergy, Math.max(0, Math.floor(st.energy ?? st.maxEnergy)));
  st.lastEnergyAt = st.lastEnergyAt || Date.now();
  st.lastMoveAt = st.lastMoveAt || Date.now();
  st.moveBudget = Number.isFinite(st.moveBudget)
    ? Math.max(0, Math.min(MOVE_BURST_TILES, st.moveBudget)) : MOVE_BURST_TILES;
  st.rewardCaps = st.rewardCaps && typeof st.rewardCaps === "object"
    ? Object.fromEntries(Object.entries(st.rewardCaps).filter(([k, v]) => {
        if (!Number.isFinite(v) || v < 0) return false;
        const dated = /:(\d{4}-\d{2}-\d{2})$/.exec(k);
        // Prune dated cap counters older than yesterday (UTC).
        return !dated || (dated[1] ?? "") >= utcDayKey(Date.now() - 86400000);
      })) : {};
  st.claimedAchievements = Array.isArray(st.claimedAchievements) ? st.claimedAchievements : [];
  st.doneQuests = Array.isArray(st.doneQuests) ? [...new Set(st.doneQuests)] : [];
  for (const bag of [st.inventory, st.bank]) {
    for (const [k, v] of Object.entries(bag ?? {})) {
      if (!ITEMS[k] || !Number.isFinite(v) || v <= 0) delete bag[k];
      else bag[k] = Math.floor(v);
    }
  }
  for (const [slot, item] of Object.entries(st.equipment ?? {})) {
    if (!ITEMS[item] || ITEMS[item]?.slot !== slot || (st.inventory[item] ?? 0) < 1) delete st.equipment[slot];
  }
  for (const s of SKILLS) st.skills[s] = Math.max(0, Math.floor(st.skills[s] ?? 0));
  if (!WORLDS.some((w) => w.id === st.world)) st.world = "village";
  st.x = Math.max(0, Math.min(13, st.x || 7));
  st.y = Math.max(0, Math.min(13, st.y || 7));
  // Phase 5 fields: legacy heroes keep everything; discoveries seed from
  // where they already are (no XP granted for the seed).
  st.discoveredWorlds = Array.isArray(st.discoveredWorlds)
    ? [...new Set(st.discoveredWorlds.filter((w) => WORLDS.some((x) => x.id === w)))] : [];
  if (!st.discoveredWorlds.includes("village")) st.discoveredWorlds.push("village");
  if (!st.discoveredWorlds.includes(st.world)) st.discoveredWorlds.push(st.world);
  st.discoveredZones = Array.isArray(st.discoveredZones)
    ? [...new Set(st.discoveredZones.filter((z) => ZONES.some((x) => x.id === z)))] : [];
  const here = zoneAt(st.world, st.x, st.y);
  if (here && !st.discoveredZones.includes(here.id)) st.discoveredZones.push(here.id);
  st.counters = st.counters ?? {};
  for (const w of WORLDS) {
    const count = st.discoveredZones.filter((z) => ZONES.find((x) => x.id === z)?.world === w.id).length;
    st.counters[`explore_${w.id}`] = Math.max(st.counters[`explore_${w.id}`] ?? 0, count);
  }
  st.counters.explore_zone = Math.max(st.counters.explore_zone ?? 0, st.discoveredZones.length);
  st.workshopLevel = Math.max(0, Math.min(3, Math.floor(st.workshopLevel || 0)));
  st.delivery = st.delivery && ITEMS[st.delivery.item] ? st.delivery : null;
  st.deliveryCooldownUntil = Math.max(0, Math.floor(st.deliveryCooldownUntil || 0));
  st.dungeon = st.dungeon && st.dungeon.stage >= 0 && st.dungeon.stage < DUNGEON_STAGES.length ? st.dungeon : null;
  st.dungeonCooldownUntil = st.dungeonCooldownUntil || 0;
  st.trial = st.trial && st.trial.checkpoint >= 0 && st.trial.checkpoint < TRIAL_CHECKPOINTS.length ? st.trial : null;
  st.bestTrialMs = Math.max(0, Math.floor(st.bestTrialMs || 0));
  // Contest stays claimable for 2h after it ends (previously normalize
  // dropped it at endsAt, making the prize unclaimable).
  st.contest = st.contest && st.contest.endsAt > Date.now() - 2 * 3600_000 ? st.contest : null;
  st.questCooldowns = st.questCooldowns ?? {};
  st.arenaRating = Math.max(100, Math.min(3000, Math.floor(st.arenaRating || 1000)));
  // Phase 6 fields: legacy heroes start with no cosmetics/badges (nothing invented).
  st.cosmetics = Array.isArray(st.cosmetics)
    ? [...new Set(st.cosmetics.filter((c) => typeof c === "string"
      && (COSMETICS.some((x) => x.id === c) || /^cc_[a-z0-9]+$/.test(c))))] : [];
  st.equippedCosmetics = st.equippedCosmetics && typeof st.equippedCosmetics === "object"
    ? Object.fromEntries(Object.entries(st.equippedCosmetics)
        .filter(([, v]) => st.cosmetics.includes(v))) : {};
  st.badges = Array.isArray(st.badges)
    ? [...new Set(st.badges.filter((b) => EVENT_BADGES.some((x) => x.id === b)))] : [];
  st.giftsFound = Array.isArray(st.giftsFound)
    ? [...new Set(st.giftsFound.filter((g) => GIFT_SPOTS.some((x) => x.id === g)))] : [];
  st.expeditionDone = Array.isArray(st.expeditionDone)
    ? [...new Set(st.expeditionDone.filter((g) => EXPEDITION.some((x) => x.id === g)))] : [];
  st.twelveDaysDone = Array.isArray(st.twelveDaysDone)
    ? [...new Set(st.twelveDaysDone.filter((d) => Number.isInteger(d) && d >= 1 && d <= 12))] : [];
  // Commercial launch state: legacy heroes normalize with empty entitlements
  // (nothing invented, no membership/season premium granted by migration).
  // A hero with real progress is not forced through the welcome flow; the
  // tutorial stays replayable from Kingdom Plus / Settings.
  const rawCommercial = (raw as { commercial?: Partial<CommercialState> }).commercial;
  const commercial = emptyCommercial();
  if (rawCommercial && typeof rawCommercial === "object") {
    const ob = rawCommercial.onboarding;
    if (ob && typeof ob === "object") {
      const ts = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : null;
      commercial.onboarding = {
        welcomedAt: ts(ob.welcomedAt), dismissedAt: ts(ob.dismissedAt), completedAt: ts(ob.completedAt),
        claimedSteps: Array.isArray(ob.claimedSteps)
          ? [...new Set(ob.claimedSteps.filter((x) => ONBOARDING_STEPS.some((step) => step.id === x)))] : [],
      };
    }
    const mem = rawCommercial.membership;
    if (mem && typeof mem === "object" && typeof mem.planId === "string"
      && Number.isFinite(mem.expiresAt) && Number.isFinite(mem.grantedAt)) {
      commercial.membership = {
        planId: mem.planId.slice(0, 60),
        source: mem.source === "purchase" ? "purchase" : "admin_grant",
        grantedAt: Math.floor(mem.grantedAt), expiresAt: Math.floor(mem.expiresAt),
        cancelledAt: typeof mem.cancelledAt === "number" && Number.isFinite(mem.cancelledAt) ? Math.floor(mem.cancelledAt) : null,
        revokedAt: typeof mem.revokedAt === "number" && Number.isFinite(mem.revokedAt) ? Math.floor(mem.revokedAt) : null,
        grantedBy: typeof mem.grantedBy === "number" ? Math.floor(mem.grantedBy) : null,
      };
    }
    const pass = rawCommercial.seasonPass;
    if (pass && typeof pass === "object") {
      const tiers = (v: unknown) => Array.isArray(v)
        ? [...new Set(v.filter((t) => Number.isInteger(t) && SEASON.tiers.some((x) => x.tier === t)))] : [];
      commercial.seasonPass = {
        seasonId: typeof pass.seasonId === "string" ? pass.seasonId.slice(0, 60) : SEASON.id,
        premium: pass.premium === true,
        premiumSource: pass.premiumSource === "purchase" ? "purchase"
          : pass.premiumSource === "admin_grant" ? "admin_grant" : null,
        premiumGrantedAt: typeof pass.premiumGrantedAt === "number" && Number.isFinite(pass.premiumGrantedAt)
          ? Math.floor(pass.premiumGrantedAt) : null,
        claimedFree: tiers(pass.claimedFree), claimedPremium: tiers(pass.claimedPremium),
      };
      if (!commercial.seasonPass.premium) {
        commercial.seasonPass.premiumSource = null;
        commercial.seasonPass.premiumGrantedAt = null;
      }
    }
    if (Array.isArray(rawCommercial.appearanceSlots)) {
      commercial.appearanceSlots = rawCommercial.appearanceSlots
        .filter((slot): slot is AppearanceSlot => !!slot && typeof slot === "object"
          && typeof slot.name === "string" && typeof slot.outfit === "string"
          && typeof slot.hair === "string" && typeof slot.pet === "string")
        .slice(0, 5)
        .map((slot) => ({ name: slot.name.slice(0, 24), outfit: slot.outfit.slice(0, 20),
          hair: slot.hair.slice(0, 20), pet: slot.pet.slice(0, 20) }));
    }
  } else if (st.doneQuests.length > 0 || (st.counters.daily_claim ?? 0) > 0) {
    commercial.onboarding.welcomedAt = st.createdAt || Date.now();
    commercial.onboarding.dismissedAt = commercial.onboarding.welcomedAt;
  }
  st.commercial = commercial;
  // Growth Engine state: legacy heroes normalize empty (no weekly progress,
  // no returning reward, no freeze invented).
  const rawGrowth = (raw as { growth?: Partial<HeroGrowthState> }).growth;
  const growth = emptyHeroGrowth();
  if (rawGrowth && typeof rawGrowth === "object") {
    if (typeof rawGrowth.weeklyWeek === "string" && /^\d{4}-W\d{2}$/.test(rawGrowth.weeklyWeek)) {
      growth.weeklyWeek = rawGrowth.weeklyWeek;
    }
    if (rawGrowth.weeklyBaselines && typeof rawGrowth.weeklyBaselines === "object") {
      growth.weeklyBaselines = Object.fromEntries(
        Object.entries(rawGrowth.weeklyBaselines)
          .filter(([, v]) => Number.isFinite(v) && v >= 0)
          .slice(0, 40)
          .map(([k, v]) => [k.slice(0, 60), Math.floor(v)]));
    }
    if (Array.isArray(rawGrowth.weeklyClaimed)) {
      growth.weeklyClaimed = [...new Set(rawGrowth.weeklyClaimed
        .filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 40)))].slice(0, 10);
    }
    if (typeof rawGrowth.returningEligibleAt === "number" && Number.isFinite(rawGrowth.returningEligibleAt)
      && rawGrowth.returningEligibleAt > 0) {
      growth.returningEligibleAt = Math.floor(rawGrowth.returningEligibleAt);
    }
    if (typeof rawGrowth.streakFreezeWeek === "string" && /^\d{4}-W\d{2}$/.test(rawGrowth.streakFreezeWeek)) {
      growth.streakFreezeWeek = rawGrowth.streakFreezeWeek;
    }
  }
  st.growth = growth;
  // Kingdom 2.0: legacy heroes normalize empty (no class/talents invented).
  st.expansion = normalizeExpansion((raw as { expansion?: unknown }).expansion);
  if (st.battle) {
    const b = st.battle;
    if (!MONSTERS.some((m) => m.id === b.monsterId) || !Number.isFinite(b.hp) || b.hp <= 0) st.battle = null;
    else {
      b.turn = Math.max(0, Math.floor(b.turn ?? 0));
      b.combo = Math.max(0, Math.min(9, Math.floor(b.combo ?? 0)));
      b.shield = Math.max(0, Math.floor(b.shield ?? 0));
      b.cooldowns = b.cooldowns && typeof b.cooldowns === "object"
        ? Object.fromEntries(Object.entries(b.cooldowns).filter(([, v]) => Number.isFinite(v) && v > 0).slice(0, 6)) : {};
    }
  }
  return st;
}

// ================= Phase 6: economy, events, rewards, cosmetics =================
// All prices are SNOW GOLD (earned in-game). There is no real-money payment
// provider connected, no loot boxes, no pay-to-win: cosmetics never change
// stats. Earnable seasonal cosmetics have price 0 and cannot be bought.

export interface SeasonEventDef {
  id: string; name: string; icon: string; desc: string; how: string;
}
export const SEASON_EVENTS: SeasonEventDef[] = [
  { id: "twelve_days_missions", name: "12 Days of Christmas", icon: "📅",
    desc: "One verified mission per day for twelve days. Each mission checks a real server counter.",
    how: "Complete the day's objective anywhere in the kingdom, then claim here — one mission per UTC day, in order." },
  { id: "gift_hunt", name: "Santa's Gift Hunt", icon: "🎁",
    desc: "Twelve hidden gifts, two in each of the original six regions. Hints name the area; the exact tile is yours to find.",
    how: "Travel to the hinted area, stand near the hidden gift, and tap Claim gift. Each gift pays once." },
  { id: "dragon_festival", name: "Ice Dragon Festival", icon: "🐉",
    desc: "Cooperative boss competition: festival tiers for hits and victories across all co-op bosses.",
    how: "Fight co-op bosses (Arena, Ice Kingdom, Frozen Mines), then claim festival tiers here." },
  { id: "snowball_championship", name: "Snowball Championship", icon: "☃️",
    desc: "Free-entry multiplayer championship tiers for snowball victories. No entry fee, no gambling.",
    how: "Win snowball duels and battles in the Christmas Arena, then claim championship tiers here." },
  { id: "tree_festival_community", name: "Christmas Tree Festival", icon: "🎄",
    desc: "The whole kingdom decorates one community tree. Every contributor shares the completion reward.",
    how: "Contribute decorations here (or hang them from the Events panel). Goal cycles repeat." },
  { id: "gift_factory", name: "Gift Factory Challenge", icon: "🏭",
    desc: "Players collaborate to manufacture gifts for Christmas morning. Contributors share the reward.",
    how: "Contribute crafted toys and gifts here. Bigger gifts count more. Goal cycles repeat." },
  { id: "treasure_expedition", name: "Winter Treasure Expedition", icon: "🧭",
    desc: "An exploration expedition with one checkpoint in each of the six regions.",
    how: "Discover each checkpoint area, then claim its expedition reward here." },
];

export interface TwelveDayMission {
  day: number; name: string; icon: string; counter: string; target: number;
  gold: number; item?: string; desc: string;
}
export const TWELVE_DAYS: TwelveDayMission[] = [
  { day: 1, name: "A Pine in the Square", icon: "🌲", counter: "gather_wood", target: 3, gold: 60, desc: "Chop 3 wood (lifetime total)." },
  { day: 2, name: "Two Trout for Supper", icon: "🐟", counter: "gather_fish", target: 4, gold: 70, desc: "Catch 4 fish (lifetime total)." },
  { day: 3, name: "Three Warm Cookies", icon: "🍪", counter: "cook_food", target: 3, gold: 80, item: "hot_cocoa", desc: "Cook 3 festive foods (lifetime total)." },
  { day: 4, name: "Four Toys on the Line", icon: "🚂", counter: "craft_toy", target: 4, gold: 100, desc: "Craft 4 toys (lifetime total)." },
  { day: 5, name: "Five Golden Rings… of Iron", icon: "⛏️", counter: "gather_iron", target: 8, gold: 120, desc: "Mine 8 iron ore (lifetime total)." },
  { day: 6, name: "Six Presents Found", icon: "🎁", counter: "find_present", target: 6, gold: 140, item: "decoration", desc: "Find 6 lost presents (lifetime total)." },
  { day: 7, name: "Seven Decorations Hung", icon: "🎄", counter: "contribute_decoration", target: 5, gold: 160, desc: "Hang 5 decorations on the community tree (lifetime total)." },
  { day: 8, name: "Eight Gifts Wrapped", icon: "🎀", counter: "craft_gift", target: 3, gold: 190, desc: "Wrap 3 gifts (lifetime total)." },
  { day: 9, name: "Nine Quests Done", icon: "📜", counter: "quest_done", target: 9, gold: 220, item: "gift_box", desc: "Complete 9 quests (lifetime total)." },
  { day: 10, name: "Ten Areas Explored", icon: "🗺️", counter: "explore_zone", target: 12, gold: 260, desc: "Discover 12 areas across the kingdom." },
  { day: 11, name: "Eleven Monsters Bested", icon: "⚔️", counter: "kill_monster", target: 15, gold: 320, item: "berry_pie", desc: "Defeat 15 monsters (lifetime total)." },
  { day: 12, name: "Twelve Days of Christmas", icon: "⭐", counter: "daily_claim", target: 5, gold: 500, item: "golden_present", desc: "Claim the daily gift on 5 different days, then take the Starlight outfit." },
];

export interface GiftSpot {
  id: string; world: string; zone: string; hint: string; x: number; y: number; gold: number; item?: string;
}
// Exact tiles stay server-side in spirit: the client receives hints only
// (see fullState, which strips x/y). Claim requires standing within 2 tiles.
export const GIFT_SPOTS: GiftSpot[] = [
  { id: "gift_village_1", world: "village", zone: "Festival Square", hint: "Near the great tree in Festival Square.", x: 6, y: 6, gold: 80 },
  { id: "gift_village_2", world: "village", zone: "Fishing Dock", hint: "By the harbour bell on the Fishing Dock.", x: 1, y: 12, gold: 90, item: "hot_cocoa" },
  { id: "gift_forest_1", world: "forest", zone: "Pinewood Edge", hint: "Under the young pines of Pinewood Edge.", x: 3, y: 4, gold: 100 },
  { id: "gift_forest_2", world: "forest", zone: "Hidden Glen", hint: "Deep in the Hidden Glen (Exploration 3+).", x: 12, y: 12, gold: 160, item: "starwood" },
  { id: "gift_mines_1", world: "mines", zone: "Mine Level 1", hint: "In the Entrance Galleries of the Frozen Mines.", x: 12, y: 1, gold: 140 },
  { id: "gift_mines_2", world: "mines", zone: "Mine Level 3", hint: "In the Iron Deep, level 3 (Mining 5+).", x: 12, y: 8, gold: 220, item: "silver_ore" },
  { id: "gift_workshop_1", world: "workshop", zone: "Toy Manufacturing Line", hint: "Beside the toy line in Santa's Workshop.", x: 1, y: 5, gold: 110 },
  { id: "gift_workshop_2", world: "workshop", zone: "Delivery Dock", hint: "Among the sleighs at the Delivery Dock.", x: 12, y: 12, gold: 150, item: "decoration" },
  { id: "gift_ice_1", world: "ice", zone: "Frozen Shore", hint: "On the Frozen Shore of the Ice Kingdom.", x: 1, y: 12, gold: 200 },
  { id: "gift_ice_2", world: "ice", zone: "Ice Caves", hint: "Inside the Ice Caves (Exploration 5+).", x: 5, y: 1, gold: 280, item: "royal_ice" },
  { id: "gift_arena_1", world: "arena", zone: "Snowball Field", hint: "Behind a snowbank on the Snowball Field.", x: 1, y: 7, gold: 100 },
  { id: "gift_arena_2", world: "arena", zone: "Champions' Stand", hint: "Under the Champions' Stand in the Arena.", x: 5, y: 12, gold: 170, item: "snowball" },
];

export interface ExpeditionCheckpoint {
  id: string; world: string; zoneId: string; name: string; icon: string; gold: number; desc: string;
}
export const EXPEDITION: ExpeditionCheckpoint[] = [
  { id: "exp_village", world: "village", zoneId: "bank_quarter", name: "Bank Quarter Bell", icon: "🏦", gold: 80, desc: "Discover the Bank Quarter in Christmas Village." },
  { id: "exp_forest", world: "forest", zoneId: "berry_hollow", name: "Berry Hollow Marker", icon: "🫐", gold: 100, desc: "Discover Berry Hollow in Snowflake Forest." },
  { id: "exp_workshop", world: "workshop", zoneId: "gift_wrapping", name: "Wrapping Hall Ribbon", icon: "🎀", gold: 110, desc: "Discover the Gift Wrapping Hall in Santa's Workshop." },
  { id: "exp_arena", world: "arena", zoneId: "trial_course", name: "Trial Course Flag", icon: "⏱️", gold: 120, desc: "Discover the Time-Trial Course in the Christmas Arena." },
  { id: "exp_mines", world: "mines", zoneId: "mine_l2", name: "Crystal Galleries Lantern", icon: "❄️", gold: 180, desc: "Discover Mine Level 2 in the Frozen Mines (total Lv 12, Mining 3)." },
  { id: "exp_ice", world: "ice", zoneId: "frozen_shore", name: "Frozen Shore Beacon", icon: "🧊", gold: 240, desc: "Discover the Frozen Shore in the Ice Kingdom (total Lv 20)." },
];

export interface TierDef { tier: number; counter: string; target: number; gold: number; item?: string; label: string }
export const DRAGON_TIERS: TierDef[] = [
  { tier: 1, counter: "coop_boss_hit", target: 5, gold: 120, label: "Land 5 co-op boss hits" },
  { tier: 2, counter: "coop_boss_hit", target: 25, gold: 300, label: "Land 25 co-op boss hits" },
  { tier: 3, counter: "coop_boss_win", target: 1, gold: 500, item: "dragon_scale", label: "Help defeat 1 co-op boss" },
  { tier: 4, counter: "coop_boss_win", target: 3, gold: 1000, item: "star_shard", label: "Help defeat 3 co-op bosses" },
];
export const SNOWBALL_TIERS: TierDef[] = [
  { tier: 1, counter: "snowball_win", target: 3, gold: 120, label: "Win 3 snowball battles" },
  { tier: 2, counter: "arena_win", target: 3, gold: 300, label: "Win 3 matchmade arena duels" },
  { tier: 3, counter: "snowball_win", target: 12, gold: 600, item: "snowball_trophy", label: "Win 12 snowball battles" },
  { tier: 4, counter: "arena_win", target: 10, gold: 1000, item: "arena_medal", label: "Win 10 matchmade arena duels" },
];
export const GUILD_TIERS: TierDef[] = [
  { tier: 1, counter: "guild_contrib", target: 5, gold: 150, label: "Make 5 community contributions as a guild member" },
  { tier: 2, counter: "guild_contrib", target: 20, gold: 400, label: "Make 20 community contributions as a guild member" },
  { tier: 3, counter: "guild_contrib", target: 50, gold: 900, item: "royal_gift", label: "Make 50 community contributions as a guild member" },
];

export const COMMUNITY_GOALS = {
  tree: { kind: "tree", name: "The Community Christmas Tree", icon: "🎄", goal: 60,
    items: { decoration: 1 } as Record<string, number>,
    desc: "Hang decorations together. Completion pays every contributor by share." },
  factory: { kind: "factory", name: "Gift Factory Order", icon: "🏭", goal: 80,
    items: { toy_train: 2, toy_bear: 2, toy_sleigh: 3, nutcracker: 3, gift_box: 3, royal_gift: 6 } as Record<string, number>,
    desc: "Manufacture toys and gifts together. Completion pays every contributor by share." },
} as const;
export type CommunityKind = keyof typeof COMMUNITY_GOALS;

export const EVENT_BADGES: { id: string; name: string; icon: string; desc: string }[] = [
  { id: "badge_twelve_days", name: "12 Days Star", icon: "📅", desc: "Completed all 12 Days of Christmas missions." },
  { id: "badge_gift_hunt", name: "Gift Hunter", icon: "🎁", desc: "Found all 12 hidden gifts across the original six regions." },
  { id: "badge_dragon", name: "Dragon Festival Hero", icon: "🐉", desc: "Claimed every Ice Dragon Festival tier." },
  { id: "badge_snowball", name: "Snowball Champion", icon: "☃️", desc: "Claimed every Snowball Championship tier." },
  { id: "badge_tree", name: "Tree Festival Friend", icon: "🎄", desc: "Contributed to a completed Community Tree goal." },
  { id: "badge_factory", name: "Gift Factory Maker", icon: "🏭", desc: "Contributed to a completed Gift Factory order." },
  { id: "badge_expedition", name: "Winter Explorer", icon: "🧭", desc: "Reached all six Winter Treasure Expedition checkpoints." },
  { id: "badge_guild", name: "Guild Contributor", icon: "🛡️", desc: "Claimed every guild contribution tier." },
  // Commercial launch badges (cosmetic/social recognition only)
  { id: "badge_member", name: "Kingdom Member", icon: "👑", desc: "Kingdom Membership holder (cosmetic/social only, no gameplay advantage)." },
  { id: "badge_season_s1", name: "Eternal Winter Season 1", icon: "❄️", desc: "Eternal Winter Season 1 premium track holder." },
  { id: "badge_founder", name: "Founder Supporter", icon: "⭐", desc: "Founder Supporter Pack holder. Recognition only — no financial benefit." },
  ...EXPANSION_BADGES,
];

export type CosmeticCategory = "outfit" | "pet" | "mount" | "housing" | "character" | "bundle"
  | "weapon_skin" | "emote" | "theme" | "town";
export interface CosmeticDef {
  id: string; name: string; icon: string; category: CosmeticCategory;
  price: number; // SNOW GOLD; 0 = earnable only, never sold
  desc: string; outfitColor?: string; petKind?: string; contains?: string[]; earnable?: string;
}
export const COSMETICS: CosmeticDef[] = [
  // Christmas outfits (change outfit colour; no stats)
  { id: "cos_outfit_crimson", name: "Crimson Santa Outfit", icon: "🎅", category: "outfit", price: 600, outfitColor: "red", desc: "Classic crimson with gold trim. Purely cosmetic." },
  { id: "cos_outfit_evergreen", name: "Evergreen Elf Outfit", icon: "🧝", category: "outfit", price: 600, outfitColor: "green", desc: "Workshop green with jingle cuffs. Purely cosmetic." },
  { id: "cos_outfit_frost", name: "Frost Royal Outfit", icon: "❄️", category: "outfit", price: 900, outfitColor: "blue", desc: "Ice Kingdom blue and silver. Purely cosmetic." },
  { id: "cos_outfit_aurora", name: "Aurora Night Outfit", icon: "🌌", category: "outfit", price: 1400, outfitColor: "purple", desc: "Northern-lights violet. Purely cosmetic." },
  { id: "cos_outfit_starlight", name: "Starlight Outfit", icon: "⭐", category: "outfit", price: 0, outfitColor: "gold", earnable: "Complete the 12 Days of Christmas", desc: "Seasonal reward outfit. Earned, never sold." },
  // Pets (change companion look; no stats)
  { id: "cos_pet_penguin", name: "Festive Penguin", icon: "🐧", category: "pet", price: 500, petKind: "penguin", desc: "A penguin in a tiny scarf. Purely cosmetic." },
  { id: "cos_pet_fox", name: "Arctic Fox Companion", icon: "🦊", category: "pet", price: 900, petKind: "fox", desc: "A swift white fox. Purely cosmetic." },
  { id: "cos_pet_owl", name: "Snowy Owl Companion", icon: "🦉", category: "pet", price: 900, petKind: "owl", desc: "A wise snowy owl. Purely cosmetic." },
  { id: "cos_pet_cat", name: "Hearth Cat Companion", icon: "🐱", category: "pet", price: 700, petKind: "cat", desc: "A cat that loves the fireplace. Purely cosmetic." },
  { id: "cos_pet_reindeer", name: "Gift Hunt Reindeer", icon: "🦌", category: "pet", price: 0, petKind: "reindeer", earnable: "Find all 12 hidden gifts", desc: "Seasonal reward companion. Earned, never sold." },
  // Mount appearances (display only; travel is unchanged and free)
  { id: "cos_mount_sleigh", name: "Golden Sleigh Appearance", icon: "🛷", category: "mount", price: 1800, desc: "A golden sleigh look for your hero card. No speed advantage." },
  { id: "cos_mount_aurora", name: "Aurora Reindeer Appearance", icon: "🌠", category: "mount", price: 2400, desc: "Aurora-lit harness look. No speed advantage." },
  // Housing decorations (shown on your hero card / profile)
  { id: "cos_house_tree", name: "Grand Christmas Tree", icon: "🎄", category: "housing", price: 800, desc: "A grand tree for your cottage. Purely decorative." },
  { id: "cos_house_wreath", name: "Holly Wreath & Lanterns", icon: "🏮", category: "housing", price: 450, desc: "Warm lanterns for snowy evenings. Purely decorative." },
  { id: "cos_house_rink", name: "Garden Ice Rink", icon: "⛸️", category: "housing", price: 1200, desc: "A little rink behind the cottage. Purely decorative." },
  // Character cosmetics
  { id: "cos_char_halo", name: "Snowflake Halo", icon: "✨", category: "character", price: 1000, desc: "A gentle ring of snowflakes. Purely cosmetic." },
  { id: "cos_char_crown", name: "Frost Crown", icon: "👑", category: "character", price: 1600, desc: "A crown of royal ice. Purely cosmetic." },
  // Bundles (cheaper than buying parts; still SNOW GOLD only)
  { id: "cos_bundle_starter", name: "Festive Starter Bundle", icon: "🎀", category: "bundle", price: 1000,
    contains: ["cos_outfit_evergreen", "cos_house_wreath"], desc: "Evergreen Elf Outfit + Holly Wreath & Lanterns." },
  { id: "cos_bundle_royal", name: "Frost Royal Bundle", icon: "💎", category: "bundle", price: 2600,
    contains: ["cos_outfit_frost", "cos_pet_owl", "cos_char_crown"], desc: "Frost Royal Outfit + Snowy Owl + Frost Crown." },
  // ---- Commercial launch expansion (SNOW GOLD store + earnable tracks) ----
  // Weapon skins (appearance only; attack power never changes)
  { id: "cos_weapon_candy", name: "Candy Cane Weapon Skin", icon: "🍭", category: "weapon_skin", price: 700, desc: "Peppermint stripes for your weapon. Appearance only — damage unchanged. Shown on your hero card; world weapon art is not redrawn yet." },
  { id: "cos_weapon_aurora", name: "Aurora Weapon Skin", icon: "🌌", category: "weapon_skin", price: 1500, desc: "Northern-lights shimmer. Appearance only — damage unchanged. Shown on your hero card; world weapon art is not redrawn yet." },
  { id: "cos_weapon_frost", name: "Frost Weapon Skin", icon: "❄️", category: "weapon_skin", price: 0, earnable: "Eternal Winter Season 1 premium track, tier 3", desc: "Season reward weapon appearance. Earned, never sold for SNOW GOLD." },
  // Emotes (usable in the world via the Kingdom Plus panel; chat-visible)
  { id: "cos_emote_wave", name: "Friendly Wave Emote", icon: "👋", category: "emote", price: 300, desc: "Wave to nearby heroes. Purely social." },
  { id: "cos_emote_snowball_toss", name: "Snowball Toss Emote", icon: "☃️", category: "emote", price: 0, earnable: "Eternal Winter Season 1 premium track, tier 1", desc: "Season reward emote. Earned, never sold for SNOW GOLD." },
  { id: "cos_emote_jingle", name: "Jingle Dance Emote", icon: "🔔", category: "emote", price: 0, earnable: "Eternal Winter Season 1 free track, tier 5", desc: "Free-track season reward emote. Earned by playing." },
  { id: "cos_emote_member_wave", name: "Member Royal Wave", icon: "👑", category: "emote", price: 0, earnable: "Kingdom Membership (not yet on sale; staff test grants only)", desc: "Membership emote. Cosmetic/social only." },
  { id: "cos_emote_snow_angel", name: "Snow Angel Emote", icon: "😇", category: "emote", price: 0, earnable: "Founder Supporter Pack (not yet on sale)", desc: "Supporter emote. Recognition only." },
  // Profile themes (hero card / profile presentation)
  { id: "cos_theme_evergreen", name: "Evergreen Profile Theme", icon: "🌲", category: "theme", price: 500, desc: "Deep evergreen and gold profile frame. Purely decorative." },
  { id: "cos_theme_frost", name: "Frost Profile Theme", icon: "🧊", category: "theme", price: 0, earnable: "Eternal Winter Season 1 free track, tier 3", desc: "Free-track season reward theme. Earned by playing." },
  { id: "cos_theme_aurora", name: "Aurora Profile Theme", icon: "🌠", category: "theme", price: 0, earnable: "Eternal Winter Season 1 premium track, tier 7", desc: "Season reward theme. Earned, never sold for SNOW GOLD." },
  { id: "cos_theme_member", name: "Member Profile Theme", icon: "👑", category: "theme", price: 0, earnable: "Kingdom Membership (not yet on sale; staff test grants only)", desc: "Membership profile theme. Cosmetic only." },
  { id: "cos_theme_founder", name: "Founder Profile Theme", icon: "⭐", category: "theme", price: 0, earnable: "Founder Supporter Pack (not yet on sale)", desc: "Supporter profile theme. Recognition only." },
  // Town decorations (shown on hero card / profile; not placed in the shared world yet)
  { id: "cos_town_garland", name: "Festival Garland", icon: "🎄", category: "town", price: 650, desc: "Garlands for your cottage front. Shown on your hero card; shared-world placement is not built yet." },
  { id: "cos_town_lanterns", name: "Festival Lanterns", icon: "🏮", category: "town", price: 0, earnable: "Eternal Winter Season 1 free track, tier 7", desc: "Free-track season reward decoration. Earned by playing." },
  // Membership / season / supporter exclusives (never sold for SNOW GOLD)
  { id: "cos_member_outfit", name: "Member Royal Outfit", icon: "👑", category: "outfit", price: 0, outfitColor: "gold", earnable: "Kingdom Membership (not yet on sale; staff test grants only)", desc: "Membership outfit. Purely cosmetic." },
  { id: "cos_mount_member", name: "Member Golden Sleigh", icon: "🛷", category: "mount", price: 0, earnable: "Annual Kingdom Membership (not yet on sale; staff test grants only)", desc: "Membership mount appearance. No speed advantage." },
  { id: "cos_outfit_season_s1", name: "Eternal Winter Outfit", icon: "❄️", category: "outfit", price: 0, outfitColor: "blue", earnable: "Eternal Winter Season 1 premium track, tier 6", desc: "Season reward outfit. Earned, never sold for SNOW GOLD." },
  { id: "cos_pet_snow_fox", name: "Snow Fox Companion", icon: "🦊", category: "pet", price: 0, petKind: "fox", earnable: "Eternal Winter Season 1 premium track, tier 4", desc: "Season reward companion appearance. Purely cosmetic." },
  { id: "cos_mount_season_s1", name: "Eternal Winter Sleigh", icon: "🌠", category: "mount", price: 0, earnable: "Eternal Winter Season 1 premium track, tier 8", desc: "Season reward mount appearance. No speed advantage." },
  { id: "cos_supporter_outfit", name: "Founder Supporter Outfit", icon: "⭐", category: "outfit", price: 0, outfitColor: "purple", earnable: "Founder Supporter Pack (not yet on sale)", desc: "Supporter outfit. Recognition only, no stats." },
  // ---- Public launch store expansion (Beta 0.15.0, SNOW GOLD only) ----
  { id: "cos_outfit_gilded", name: "Gilded Celebration Outfit", icon: "✨", category: "outfit", price: 2000, outfitColor: "gold", desc: "Premium gold celebration outfit with crimson sash. Purely cosmetic." },
  { id: "cos_pet_aurora_owl", name: "Aurora Owl Companion", icon: "🦉", category: "pet", price: 1100, petKind: "owl", desc: "A snowy owl with aurora-tipped feathers. Purely cosmetic." },
  { id: "cos_mount_crystal", name: "Crystal Sleigh Appearance", icon: "💎", category: "mount", price: 2800, desc: "A crystal-and-silver sleigh look for your hero card. No speed advantage." },
  { id: "cos_bundle_aurora", name: "Aurora Nights Bundle", icon: "🌌", category: "bundle", price: 3200,
    contains: ["cos_outfit_aurora", "cos_weapon_aurora", "cos_char_halo"], desc: "Aurora Night Outfit + Aurora Weapon Skin + Snowflake Halo (3,900 SNOW GOLD separately)." },
  { id: "cos_bundle_companions", name: "Companion Bundle", icon: "🦊", category: "bundle", price: 1700,
    contains: ["cos_pet_fox", "cos_pet_cat", "cos_pet_penguin"], desc: "Arctic Fox + Hearth Cat + Festive Penguin (2,100 SNOW GOLD separately)." },
  ...(EXPANSION_COSMETICS as CosmeticDef[]),
];

// Blockchain preparation (Phase 6: design only — nothing deployed, no wallet
// required, no gas, no paid APIs). Feature flags stay off until the owner
// approves a future phase with real contracts and audits.
export const CHAIN_PREP = [
  { id: "bnb", name: "BNB Chain", chainId: 56, status: "prepared-not-deployed",
    note: "Optional future collectibles (cosmetic badges). No token, no contract, no wallet needed to play." },
  { id: "base", name: "Base", chainId: 8453, status: "prepared-not-deployed",
    note: "Optional future collectibles (cosmetic badges). No token, no contract, no wallet needed to play." },
] as const;
