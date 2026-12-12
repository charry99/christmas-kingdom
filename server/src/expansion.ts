// Christmas Kingdom 2.0 — Premium MMORPG Expansion (Beta 0.12.0).
// Original catalog content + pure logic only. No DB access here: actions.ts
// owns persistence (character JSON `expansion` + settings `expansion_state_v1`,
// no schema migration while the verified admin backup is pending).
// Everything is earned by playing; premium stays cosmetic-only.

// ================= Classes, specializations, abilities, talents =================
export interface AbilityDef {
  id: string; name: string; icon: string; kind: "damage" | "heal" | "shield" | "crit";
  power: number; // damage/crit: multiplier of attack power; heal: % max HP; shield: flat absorb + power*attack
  energy: number; cooldownTurns: number; unlockTotalLevel: number; desc: string;
}
export interface ClassDef {
  id: string; name: string; icon: string; role: string; color: string;
  primarySkills: [string, string]; identity: string;
  specs: { id: string; name: string; desc: string; bonus: string }[];
  abilities: AbilityDef[];
  talentNames: [string, string, string][]; // 3 branches x 3 tiers
}
const AB = (a: AbilityDef): AbilityDef => a;
export const CLASSES: ClassDef[] = [
  { id: "frost_knight", name: "Frost Knight", icon: "🛡️", role: "Tank / Bruiser", color: "#38bdf8",
    primarySkills: ["combat", "smithing"],
    identity: "Armoured guardian of the Frozen Fortress. Shrugs off hits, shatters frozen foes, and holds the line for the party.",
    specs: [
      { id: "bulwark", name: "Bulwark", desc: "Defensive stance: shields are stronger and damage taken is reduced.", bonus: "+6% defence, +40% shield strength" },
      { id: "shatterblade", name: "Shatterblade", desc: "Offensive stance: heavy strikes crack armour and ice alike.", bonus: "+6% damage, +5% crit chance" },
    ],
    abilities: [
      AB({ id: "fk_slam", name: "Glacier Slam", icon: "🧊", kind: "damage", power: 1.7, energy: 4, cooldownTurns: 2, unlockTotalLevel: 0, desc: "A crushing overhead slam for 170% attack damage." }),
      AB({ id: "fk_aegis", name: "Frost Aegis", icon: "🛡️", kind: "shield", power: 1.2, energy: 4, cooldownTurns: 3, unlockTotalLevel: 18, desc: "Raise a shield absorbing the next damage you take." }),
      AB({ id: "fk_verdict", name: "Winter's Verdict", icon: "⚔️", kind: "crit", power: 2.2, energy: 7, cooldownTurns: 4, unlockTotalLevel: 36, desc: "A guaranteed critical strike for 220% attack damage." }),
    ],
    talentNames: [["Iron Stance", "Frozen Plating", "Unbreakable"], ["Heavy Hands", "Shatter Point", "Avalanche"], ["Warm Hearth", "Second Wind", "Guardian's Heart"]] },
  { id: "aurora_ranger", name: "Aurora Ranger", icon: "🏹", role: "Scout / Striker", color: "#34d399",
    primarySkills: ["exploration", "combat"],
    identity: "Pathfinder of the Aurora Highlands. Finds every secret trail, gathers more from every node, strikes from the treeline.",
    specs: [
      { id: "pathfinder", name: "Pathfinder", desc: "Master of trails and hidden places.", bonus: "+8% gathering yield chance, +5% exploration XP" },
      { id: "stormshot", name: "Stormshot", desc: "Arrows that ride the northern lights.", bonus: "+6% damage, +5% crit chance" },
    ],
    abilities: [
      AB({ id: "ar_volley", name: "Aurora Volley", icon: "🌌", kind: "damage", power: 1.6, energy: 4, cooldownTurns: 2, unlockTotalLevel: 0, desc: "A volley of light-arrows for 160% attack damage." }),
      AB({ id: "ar_snare", name: "Frost Snare", icon: "❄️", kind: "shield", power: 0.9, energy: 3, cooldownTurns: 3, unlockTotalLevel: 18, desc: "Snare the foe in ice, absorbing its next hit." }),
      AB({ id: "ar_starfall", name: "Starfall Shot", icon: "⭐", kind: "crit", power: 2.3, energy: 7, cooldownTurns: 4, unlockTotalLevel: 36, desc: "One perfect starlit shot: guaranteed crit, 230% damage." }),
    ],
    talentNames: [["Keen Eye", "Trailblazer", "Secret Keeper"], ["Steady Aim", "Aurora Arrows", "Meteor Shot"], ["Light Step", "Trail Rations", "Wind at Your Back"]] },
  { id: "starlight_mage", name: "Starlight Mage", icon: "🔮", role: "Caster / Controller", color: "#a78bfa",
    primarySkills: ["crafting", "combat"],
    identity: "Weaver of Christmas starlight. Turns baubles and crystals into battlefield magic and mends allies with warm light.",
    specs: [
      { id: "starweaver", name: "Starweaver", desc: "Starlight bent into shields and healing.", bonus: "+25% healing, +6% defence" },
      { id: "frostcaller", name: "Frostcaller", desc: "Calls the deep winter down on enemies.", bonus: "+8% damage" },
    ],
    abilities: [
      AB({ id: "sm_bolt", name: "Star Bolt", icon: "✨", kind: "damage", power: 1.8, energy: 5, cooldownTurns: 2, unlockTotalLevel: 0, desc: "A bolt of condensed starlight: 180% attack damage." }),
      AB({ id: "sm_mend", name: "Hearthlight Mend", icon: "💛", kind: "heal", power: 30, energy: 5, cooldownTurns: 3, unlockTotalLevel: 18, desc: "Restore 30% of your max HP with warm hearthlight." }),
      AB({ id: "sm_nova", name: "Christmas Nova", icon: "🎄", kind: "crit", power: 2.4, energy: 8, cooldownTurns: 4, unlockTotalLevel: 36, desc: "The tree-top star detonates: guaranteed crit, 240% damage." }),
    ],
    talentNames: [["Crystal Focus", "Star Attunement", "Celestial Mind"], ["Bright Bolts", "Frost Shards", "Supernova"], ["Warm Glow", "Mending Light", "Phoenix Hearth"]] },
  { id: "workshop_engineer", name: "Workshop Engineer", icon: "🔧", role: "Crafter / Artificer", color: "#fbbf24",
    primarySkills: ["crafting", "smithing"],
    identity: "Santa's own artificer. Builds toys, tools and battlefield gadgets; nothing in the kingdom is beyond repair.",
    specs: [
      { id: "toywright", name: "Toywright", desc: "Master of the toy line and gift production.", bonus: "+8% crafting & smithing XP" },
      { id: "siege_tinker", name: "Siege Tinker", desc: "Nutcracker artillery and snowball cannons.", bonus: "+6% damage, +20% shield strength" },
    ],
    abilities: [
      AB({ id: "we_cannon", name: "Snowball Cannon", icon: "☃️", kind: "damage", power: 1.6, energy: 4, cooldownTurns: 2, unlockTotalLevel: 0, desc: "A perfectly packed artillery snowball: 160% damage." }),
      AB({ id: "we_plating", name: "Toy Plating", icon: "🧸", kind: "shield", power: 1.1, energy: 4, cooldownTurns: 3, unlockTotalLevel: 18, desc: "Bolt on festive plating that absorbs the next hit." }),
      AB({ id: "we_overdrive", name: "Overdrive Nutcracker", icon: "💂", kind: "crit", power: 2.2, energy: 7, cooldownTurns: 4, unlockTotalLevel: 36, desc: "The nutcracker goes berserk: guaranteed crit, 220% damage." }),
    ],
    talentNames: [["Steady Bench", "Fine Tools", "Master Artificer"], ["Bigger Springs", "Reinforced Toys", "Grand Invention"], ["Spare Parts", "Field Repair", "Workshop Heart"]] },
  { id: "winter_druid", name: "Winter Druid", icon: "🌲", role: "Healer / Gatherer", color: "#4ade80",
    primarySkills: ["farming", "cooking"],
    identity: "Keeper of the Enchanted Christmas Forest. Feeds the kingdom, calms wild things, and calls thorns from frozen earth.",
    specs: [
      { id: "hearthkeeper", name: "Hearthkeeper", desc: "Feasts and healing for every hero.", bonus: "+25% healing, +5% cooking & farming XP" },
      { id: "thornwarden", name: "Thornwarden", desc: "The forest fights back.", bonus: "+6% damage, +6% defence" },
    ],
    abilities: [
      AB({ id: "wd_thorns", name: "Holly Thorns", icon: "🌿", kind: "damage", power: 1.6, energy: 4, cooldownTurns: 2, unlockTotalLevel: 0, desc: "Frozen holly erupts under the foe: 160% damage." }),
      AB({ id: "wd_feast", name: "Festival Feast", icon: "🍽️", kind: "heal", power: 35, energy: 5, cooldownTurns: 3, unlockTotalLevel: 18, desc: "A magical feast restores 35% of your max HP." }),
      AB({ id: "wd_stag", name: "Spirit Stag Charge", icon: "🦌", kind: "crit", power: 2.2, energy: 7, cooldownTurns: 4, unlockTotalLevel: 36, desc: "A spectral reindeer charges: guaranteed crit, 220% damage." }),
    ],
    talentNames: [["Green Thumb", "Frost Harvest", "Elder Grove"], ["Sharp Thorns", "Winter's Bite", "Forest Wrath"], ["Warm Soup", "Healing Herbs", "Hearth Eternal"]] },
  { id: "snowball_duelist", name: "Snowball Duelist", icon: "🏆", role: "Arena Champion", color: "#f472b6",
    primarySkills: ["combat", "exploration"],
    identity: "Legend of the Christmas Arena. Untouchable footwork, impossible trick shots, and a champion's smile.",
    specs: [
      { id: "trickster", name: "Trickster", desc: "Feints, slips and surprise angles.", bonus: "+8% crit chance" },
      { id: "champion", name: "Champion", desc: "The crowd believes, and so do you.", bonus: "+6% damage, +6% defence" },
    ],
    abilities: [
      AB({ id: "sd_trick", name: "Trick Shot", icon: "🎯", kind: "damage", power: 1.7, energy: 4, cooldownTurns: 2, unlockTotalLevel: 0, desc: "A curving snowball from nowhere: 170% damage." }),
      AB({ id: "sd_dodge", name: "Champion's Dodge", icon: "💨", kind: "shield", power: 1.0, energy: 3, cooldownTurns: 3, unlockTotalLevel: 18, desc: "Slip the next hit entirely (absorbed)." }),
      AB({ id: "sd_final", name: "Championship Throw", icon: "🏆", kind: "crit", power: 2.3, energy: 7, cooldownTurns: 4, unlockTotalLevel: 36, desc: "The throw that won the cup: guaranteed crit, 230% damage." }),
    ],
    talentNames: [["Footwork", "Snow Sense", "Untouchable"], ["Strong Arm", "Curveball", "Avalanche Throw"], ["Crowd Favourite", "Second Wind", "Champion's Heart"]] },
];
export const classById = (id: string | null | undefined) => CLASSES.find((c) => c.id === id) ?? null;
export const abilityById = (id: string) => {
  for (const c of CLASSES) { const a = c.abilities.find((x) => x.id === id); if (a) return { cls: c, ability: a }; }
  return null;
};
export const SPEC_UNLOCK_TOTAL_LEVEL = 30;
export const CLASS_CHANGE_COST = 500;
export const SPEC_CHANGE_COST = 300;
export const TALENT_RESPEC_COST = 200;
/** Talent points earned from total level: 1 per 6 levels past the starting 9, cap 12. */
export function talentPointsFor(totalLevel: number): number {
  return Math.max(0, Math.min(12, Math.floor((totalLevel - 9) / 6)));
}
export interface TalentEffects {
  damagePct: number; defencePct: number; critPct: number;
  gatherYieldPct: number; xpPct: number; healPct: number; shieldPct: number;
}
/** Branch effects: branch 0 = resilience, branch 1 = power, branch 2 = heart.
 *  Each node is 1 rank; tier t requires tier t-1 in the same branch. */
export function talentEffects(exp: HeroExpansion, totalLevel: number): TalentEffects {
  const fx: TalentEffects = { damagePct: 0, defencePct: 0, critPct: 0, gatherYieldPct: 0, xpPct: 0, healPct: 0, shieldPct: 0 };
  const cls = classById(exp.classId);
  if (!cls) return fx;
  const taken = new Set(exp.talents);
  for (let branch = 0; branch < 3; branch++) {
    for (let tier = 0; tier < 3; tier++) {
      if (!taken.has(`${branch}:${tier}`)) continue;
      if (branch === 0) { fx.defencePct += 3; fx.shieldPct += 10; }
      if (branch === 1) { fx.damagePct += 3; fx.critPct += 1; }
      if (branch === 2) { fx.healPct += 8; fx.gatherYieldPct += 2; fx.xpPct += 2; }
    }
  }
  const spec = cls.specs.find((s) => s.id === exp.specId);
  if (spec && totalLevel >= SPEC_UNLOCK_TOTAL_LEVEL) {
    switch (spec.id) {
      case "bulwark": fx.defencePct += 6; fx.shieldPct += 40; break;
      case "shatterblade": fx.damagePct += 6; fx.critPct += 5; break;
      case "pathfinder": fx.gatherYieldPct += 8; fx.xpPct += 5; break;
      case "stormshot": fx.damagePct += 6; fx.critPct += 5; break;
      case "starweaver": fx.healPct += 25; fx.defencePct += 6; break;
      case "frostcaller": fx.damagePct += 8; break;
      case "toywright": fx.xpPct += 8; break;
      case "siege_tinker": fx.damagePct += 6; fx.shieldPct += 20; break;
      case "hearthkeeper": fx.healPct += 25; fx.xpPct += 5; break;
      case "thornwarden": fx.damagePct += 6; fx.defencePct += 6; break;
      case "trickster": fx.critPct += 8; break;
      case "champion": fx.damagePct += 6; fx.defencePct += 6; break;
    }
  }
  // Companion bond: small, capped, earned by feeding (never bought).
  const bond = companionLevel(exp.companion.xp);
  fx.gatherYieldPct += Math.min(4, bond * 0.2);
  fx.damagePct += Math.min(3, bond * 0.15);
  return fx;
}
export function talentProblem(exp: HeroExpansion, node: string, totalLevel: number): string | null {
  const m = /^([0-2]):([0-2])$/.exec(node);
  if (!m) return "That talent does not exist.";
  if (!exp.classId) return "Choose a class first (Kingdom 2.0 panel).";
  if (exp.talents.includes(node)) return "That talent is already learned.";
  const branch = Number(m[1]); const tier = Number(m[2]);
  if (tier > 0 && !exp.talents.includes(`${branch}:${tier - 1}`)) {
    return "Learn the previous talent in this branch first.";
  }
  if (exp.talents.length >= talentPointsFor(totalLevel)) {
    return `No talent points available (earn 1 per 6 total levels; you have ${talentPointsFor(totalLevel)}).`;
  }
  return null;
}

// ================= Appearance, companions, mounts, titles =================
export const SKIN_TONES = ["#ffe0bd", "#f2c79b", "#e0ac69", "#c68642", "#8d5524", "#5c3a21"];
export const HAIR_STYLES = ["classic", "spiky", "long", "bun"] as const;
export const ACCESSORIES = ["none", "scarf", "earmuffs", "santa_hat", "star_pin"] as const;
export const AURAS = ["none", "gold", "frost", "aurora", "crimson", "celestial"] as const;
export const CAPE_COLORS = ["none", "red", "green", "blue", "purple", "gold"] as const;
export const COMPANION_FOOD: Record<string, number> = {
  berries: 6, carrot: 6, fish: 10, gingerbread: 12, hot_cocoa: 14, pumpkin: 12, berry_pie: 22, feast_platter: 40,
};
export const MOUNT_FOOD: Record<string, number> = { carrot: 10, pumpkin: 14, berries: 6, feast_platter: 30 };
export function companionLevel(xp: number): number {
  return Math.max(1, Math.min(20, 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 40))));
}
export function companionXpForLevel(level: number): number { return 40 * (level - 1) * (level - 1); }

export interface TitleDef {
  id: string; name: string; icon: string; desc: string;
  check: { kind: "counter" | "totalLevel" | "zones" | "quests" | "companion" | "arenaRating" | "class"; key?: string; target: number };
}
export const TITLES: TitleDef[] = [
  { id: "title_newcomer", name: "Newcomer of the Kingdom", icon: "🌱", desc: "Choose a class in Kingdom 2.0.", check: { kind: "class", target: 1 } },
  { id: "title_explorer", name: "Kingdom Explorer", icon: "🧭", desc: "Discover 20 areas.", check: { kind: "zones", target: 20 } },
  { id: "title_cartographer", name: "Grand Cartographer", icon: "🗺️", desc: "Discover 40 areas.", check: { kind: "zones", target: 40 } },
  { id: "title_fourteen", name: "Walker of Fourteen Worlds", icon: "🌍", desc: "Discover all 54 areas.", check: { kind: "zones", target: 54 } },
  { id: "title_questhero", name: "Quest Hero", icon: "📜", desc: "Complete 25 quests.", check: { kind: "quests", target: 25 } },
  { id: "title_saviour", name: "Saviour of Christmas", icon: "🎅", desc: "Complete 60 quests.", check: { kind: "quests", target: 60 } },
  { id: "title_dragonslayer", name: "Dragon Slayer", icon: "🐉", desc: "Defeat 5 bosses.", check: { kind: "counter", key: "boss_win", target: 5 } },
  { id: "title_dungeoneer", name: "Dungeoneer", icon: "🗝️", desc: "Clear 5 dungeons (any difficulty).", check: { kind: "counter", key: "dungeon_clear_total", target: 5 } },
  { id: "title_mythic", name: "Mythic Champion", icon: "💎", desc: "Clear a dungeon on Mythic difficulty.", check: { kind: "counter", key: "dungeon_mythic_clear", target: 1 } },
  { id: "title_raider", name: "Raid Hero", icon: "⚔️", desc: "Help defeat 3 co-op raid bosses.", check: { kind: "counter", key: "coop_boss_win", target: 3 } },
  { id: "title_beastfriend", name: "Beast Friend", icon: "🐾", desc: "Raise a companion to level 10.", check: { kind: "companion", target: 10 } },
  { id: "title_arena", name: "Arena Legend", icon: "🏆", desc: "Reach 1300 arena rating.", check: { kind: "arenaRating", target: 1300 } },
  { id: "title_master", name: "Master of the Kingdom", icon: "👑", desc: "Reach total level 72 (Celestial Ice Palace).", check: { kind: "totalLevel", target: 72 } },
  { id: "title_guildheart", name: "Guildheart", icon: "🛡️", desc: "Make 25 community contributions as a guild member.", check: { kind: "counter", key: "guild_contrib", target: 25 } },
  { id: "title_trader", name: "Fair Trader", icon: "🤝", desc: "Complete 5 direct player trades.", check: { kind: "counter", key: "trade_done", target: 5 } },
  { id: "title_competitor", name: "Weekly Champion", icon: "🥇", desc: "Win a weekly community competition.", check: { kind: "counter", key: "competition_win", target: 1 } },
];
export interface HeroFacts {
  counters: Record<string, number>; totalLevel: number; zones: number;
  quests: number; arenaRating: number;
}
export function titleEarned(t: TitleDef, exp: HeroExpansion, facts: HeroFacts): boolean {
  switch (t.check.kind) {
    case "class": return !!exp.classId;
    case "counter": return (facts.counters[t.check.key ?? ""] ?? 0) >= t.check.target;
    case "totalLevel": return facts.totalLevel >= t.check.target;
    case "zones": return facts.zones >= t.check.target;
    case "quests": return facts.quests >= t.check.target;
    case "companion": return companionLevel(exp.companion.xp) >= t.check.target;
    case "arenaRating": return facts.arenaRating >= t.check.target;
  }
}

// ================= Hero expansion state (character JSON) =================
export interface HeroExpansion {
  classId: string | null;
  specId: string | null;
  talents: string[]; // "branch:tier"
  appearance: { skin: string; hairStyle: string; accessory: string; aura: string; cape: string };
  companion: { name: string; xp: number; fed: number };
  mount: { riding: boolean; xp: number; fed: number };
  titleId: string | null;
  dungeonRun: { dungeonId: string; difficulty: string; stage: number; startedAt: number } | null;
  dungeonCooldowns: Record<string, number>;
  masteryClaimed: number; // mastery tiers claimed (long-term progression)
}
export function emptyExpansion(): HeroExpansion {
  return {
    classId: null, specId: null, talents: [],
    appearance: { skin: SKIN_TONES[1] ?? "#f2c79b", hairStyle: "classic", accessory: "none", aura: "none", cape: "none" },
    companion: { name: "", xp: 0, fed: 0 },
    mount: { riding: false, xp: 0, fed: 0 },
    titleId: null, dungeonRun: null, dungeonCooldowns: {}, masteryClaimed: 0,
  };
}
export function normalizeExpansion(raw: unknown): HeroExpansion {
  const base = emptyExpansion();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<HeroExpansion>;
  const cls = classById(typeof r.classId === "string" ? r.classId : null);
  base.classId = cls?.id ?? null;
  base.specId = cls && cls.specs.some((s) => s.id === r.specId) ? (r.specId as string) : null;
  base.talents = Array.isArray(r.talents)
    ? [...new Set(r.talents.filter((t): t is string => typeof t === "string" && /^[0-2]:[0-2]$/.test(t)))].slice(0, 9)
    : [];
  // Drop talents whose prerequisite is missing (corrupt/hand-edited state).
  base.talents = base.talents.filter((t) => {
    const [b, tier] = t.split(":").map(Number);
    return tier === 0 || base.talents.includes(`${b}:${(tier ?? 1) - 1}`);
  });
  const ap = (r.appearance ?? {}) as Partial<HeroExpansion["appearance"]>;
  base.appearance = {
    skin: SKIN_TONES.includes(ap.skin ?? "") ? (ap.skin as string) : base.appearance.skin,
    hairStyle: (HAIR_STYLES as readonly string[]).includes(ap.hairStyle ?? "") ? (ap.hairStyle as string) : "classic",
    accessory: (ACCESSORIES as readonly string[]).includes(ap.accessory ?? "") ? (ap.accessory as string) : "none",
    aura: (AURAS as readonly string[]).includes(ap.aura ?? "") ? (ap.aura as string) : "none",
    cape: (CAPE_COLORS as readonly string[]).includes(ap.cape ?? "") ? (ap.cape as string) : "none",
  };
  const num = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : 0;
  const comp = (r.companion ?? {}) as Partial<HeroExpansion["companion"]>;
  base.companion = {
    name: typeof comp.name === "string" ? comp.name.slice(0, 24) : "",
    xp: num(comp.xp, 100000), fed: num(comp.fed, 100000),
  };
  const mount = (r.mount ?? {}) as Partial<HeroExpansion["mount"]>;
  base.mount = { riding: mount.riding === true, xp: num(mount.xp, 100000), fed: num(mount.fed, 100000) };
  base.titleId = typeof r.titleId === "string" && TITLES.some((t) => t.id === r.titleId) ? r.titleId : null;
  const run = r.dungeonRun;
  base.dungeonRun = run && typeof run === "object" && DUNGEONS.some((d) => d.id === run.dungeonId)
    && DIFFICULTIES.some((d) => d.id === run.difficulty)
    && Number.isInteger(run.stage) && run.stage >= 0 && run.stage < 10
    ? { dungeonId: run.dungeonId, difficulty: run.difficulty, stage: run.stage,
        startedAt: typeof run.startedAt === "number" ? run.startedAt : Date.now() }
    : null;
  base.dungeonCooldowns = r.dungeonCooldowns && typeof r.dungeonCooldowns === "object"
    ? Object.fromEntries(Object.entries(r.dungeonCooldowns)
        .filter(([, v]) => typeof v === "number" && Number.isFinite(v) && v > Date.now())
        .slice(0, 20)) : {};
  base.masteryClaimed = num(r.masteryClaimed, 20);
  return base;
}
/** Long-term mastery: tiers past the Celestial gate, from total level + clears. */
export function masteryTier(totalLevel: number, counters: Record<string, number>): number {
  const fromLevel = Math.max(0, Math.floor((totalLevel - 60) / 12));
  const fromClears = Math.floor((counters.dungeon_clear_total ?? 0) / 5);
  return Math.min(10, fromLevel + fromClears);
}
export const MASTERY_REWARD_GOLD = 400;

// ================= Dungeons (solo / party / guild, difficulties) =================
export interface DifficultyDef {
  id: string; name: string; hpMult: number; attackMult: number; rewardMult: number;
  minTotalLevel: number; cooldownHours: number; desc: string;
}
export const DIFFICULTIES: DifficultyDef[] = [
  { id: "normal", name: "Normal", hpMult: 1, attackMult: 1, rewardMult: 1, minTotalLevel: 0, cooldownHours: 2, desc: "The standard challenge." },
  { id: "heroic", name: "Heroic", hpMult: 1.6, attackMult: 1.35, rewardMult: 1.8, minTotalLevel: 36, cooldownHours: 4, desc: "Tougher foes, richer loot. Total level 36+." },
  { id: "mythic", name: "Mythic", hpMult: 2.4, attackMult: 1.7, rewardMult: 3, minTotalLevel: 56, cooldownHours: 8, desc: "Boss phases enrage harder. Rare cosmetic for first clear. Total level 56+." },
];
export const difficultyById = (id: string) => DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[0]!;
export interface DungeonDef {
  id: string; name: string; icon: string; world: string; mode: "solo" | "party" | "guild";
  stages: string[]; // monster ids, final stage is the boss
  minTotalLevel: number; baseGold: number; baseXp: number; rewardItem: string;
  mechanic: string; desc: string;
}
export const DUNGEONS: DungeonDef[] = [
  { id: "royal_dungeon_2", name: "Royal Dungeon (2.0)", icon: "🗝️", world: "ice", mode: "solo",
    stages: ["ice_knight", "frost_guard", "dungeon_warden"], minTotalLevel: 20,
    baseGold: 300, baseXp: 250, rewardItem: "royal_ice",
    mechanic: "The Warden enrages below 50% HP and turns desperate below 25%.",
    desc: "The classic Ice Kingdom dungeon, now with difficulties and boss phases. The original challenge remains available too." },
  { id: "enchanted_hollow", name: "The Enchanted Hollow", icon: "🍄", world: "enchanted_forest", mode: "solo",
    stages: ["thorn_sprite", "elder_treant", "hollow_queen"], minTotalLevel: 30,
    baseGold: 420, baseXp: 340, rewardItem: "enchanted_acorn",
    mechanic: "Every 3rd turn the Hollow Queen strikes heavily — shield or heal through it.",
    desc: "Beneath the Enchanted Christmas Forest, the Hollow Queen hoards the forest's starlight." },
  { id: "crystal_depths", name: "Crystal Depths", icon: "💎", world: "crystal_caverns", mode: "solo",
    stages: ["crystal_sentinel", "prism_golem", "heart_of_crystal"], minTotalLevel: 42,
    baseGold: 600, baseXp: 480, rewardItem: "prism_shard",
    mechanic: "Crystal foes refract: heavy strike every 3rd turn, enrage phases on the Heart.",
    desc: "Descend past the singing crystals to the Heart that lights the caverns." },
  { id: "temple_trials", name: "Trials of the Snow Temple", icon: "🏛️", world: "ancient_snow_temple", mode: "solo",
    stages: ["temple_acolyte", "rune_keeper", "ancient_guardian"], minTotalLevel: 48,
    baseGold: 750, baseXp: 600, rewardItem: "temple_relic_shard",
    mechanic: "The Guardian tests endurance: enrage phases reward combo finishers.",
    desc: "Three trials guard the relic vault of the first Christmas Kingdom." },
  { id: "citadel_siege", name: "Siege of Winterfall Citadel", icon: "🏰", world: "winterfall_citadel", mode: "party",
    stages: ["citadel_captain", "siege_golem", "winterfall_warlord"], minTotalLevel: 56,
    baseGold: 1400, baseXp: 900, rewardItem: "citadel_steel",
    mechanic: "Shared-HP stages: your whole party damages the same foe. Loot splits fairly by damage share.",
    desc: "Break the siege with your party. Every hero who deals at least 10% of a stage shares the clear loot." },
  { id: "dragon_sanctum", name: "Frozen Dragon Sanctum", icon: "🐉", world: "frozen_dragon_sanctuary", mode: "party",
    stages: ["sanctum_whelp", "frost_drake", "ancient_frost_dragon"], minTotalLevel: 64,
    baseGold: 2000, baseXp: 1300, rewardItem: "dragonheart_crystal",
    mechanic: "Dragon phases: enrage at 50%, desperate breath at 25% (heavier party-wide retaliation).",
    desc: "The ancient frost dragon does not share its hoard. Bring friends." },
  { id: "celestial_spire", name: "Celestial Spire", icon: "🌠", world: "celestial_ice_palace", mode: "guild",
    stages: ["spire_sentinel", "aurora_archon", "celestial_warden"], minTotalLevel: 72,
    baseGold: 3200, baseXp: 2000, rewardItem: "celestial_essence",
    mechanic: "Guild shared-HP raid stages. Fair loot: gold pool splits by damage, qualifiers earn essence.",
    desc: "The guild endgame: climb the Celestial Ice Palace spire together." },
];
export const dungeonById = (id: string) => DUNGEONS.find((d) => d.id === id) ?? null;

/** Weekly challenge rotation (ISO week number picks dungeon + difficulty). */
export function weeklyDungeonChallenge(weekKey: string): { dungeonId: string; difficulty: string; rewardGold: number } {
  const n = Number(weekKey.slice(-2)) || 1;
  const dungeon = DUNGEONS[n % DUNGEONS.length]!;
  const difficulty = n % 3 === 0 ? "mythic" : n % 3 === 1 ? "heroic" : "normal";
  return { dungeonId: dungeon.id, difficulty, rewardGold: 600 };
}
/** Fair loot split: gold pool by damage share, minimum share for qualifiers. */
export function lootShares(
  members: { accountId: number; damage: number }[], pool: number,
): { accountId: number; gold: number; qualified: boolean }[] {
  const total = members.reduce((s, m) => s + Math.max(0, m.damage), 0);
  return members.map((m) => {
    const share = total > 0 ? Math.max(0, m.damage) / total : 0;
    const qualified = share >= 0.1;
    return { accountId: m.accountId, qualified, gold: qualified ? Math.max(25, Math.floor(pool * share)) : 0 };
  });
}

// ================= Social / endgame shared state (settings JSON) =================
export interface TradeOffer {
  id: string; fromId: number; toId: number; fromName: string; toName: string;
  giveItem: string | null; giveQty: number; giveGold: number;
  wantItem: string | null; wantQty: number; wantGold: number;
  fromConfirmed: boolean; toConfirmed: boolean;
  status: "open" | "done" | "cancelled" | "expired";
  createdAt: number; expiresAt: number;
}
export interface PartyListing {
  accountId: number; name: string; classId: string | null; activity: string;
  note: string; totalLevel: number; expiresAt: number;
}
export interface DungeonRun {
  id: string; dungeonId: string; difficulty: string; mode: "party" | "guild";
  leaderId: number; partyId: number | null; guildId: number | null;
  stage: number; hp: number; maxHp: number;
  members: { accountId: number; name: string; damage: number; hits: number; lastHitAt: number }[];
  status: "active" | "cleared" | "expired";
  createdAt: number; expiresAt: number;
}
export interface GuildHqState {
  level: number; contributedGold: number;
  missionWeek: string; missionBaselines: Record<string, number>; // accountId -> counter baseline
  missionProgressAtStart: number;
}
export interface CompetitionState {
  week: string; counter: string;
  entries: Record<string, { name: string; baseline: number }>; // accountId
  frozenStandings: { accountId: number; name: string; progress: number }[] | null;
}
export interface ActivityEvent { at: number; accountId: number; name: string; text: string }
export interface ExpansionSharedState {
  trades: TradeOffer[];
  partyListings: PartyListing[];
  dungeonRuns: DungeonRun[];
  guildHq: Record<string, GuildHqState>;
  competition: CompetitionState | null;
  previousCompetition: CompetitionState | null;
  activity: ActivityEvent[];
}
export function emptySharedState(): ExpansionSharedState {
  return { trades: [], partyListings: [], dungeonRuns: [], guildHq: {}, competition: null, previousCompetition: null, activity: [] };
}
export function parseSharedState(raw: string | null): ExpansionSharedState {
  if (!raw) return emptySharedState();
  try {
    const parsed = JSON.parse(raw) as Partial<ExpansionSharedState>;
    const base = emptySharedState();
    if (Array.isArray(parsed.trades)) base.trades = parsed.trades.slice(-60);
    if (Array.isArray(parsed.partyListings)) base.partyListings = parsed.partyListings.slice(-40);
    if (Array.isArray(parsed.dungeonRuns)) base.dungeonRuns = parsed.dungeonRuns.slice(-20);
    if (parsed.guildHq && typeof parsed.guildHq === "object") base.guildHq = parsed.guildHq;
    if (parsed.competition && typeof parsed.competition === "object") base.competition = parsed.competition;
    if (parsed.previousCompetition && typeof parsed.previousCompetition === "object") base.previousCompetition = parsed.previousCompetition;
    if (Array.isArray(parsed.activity)) base.activity = parsed.activity.slice(-100);
    return base;
  } catch { return emptySharedState(); }
}
export function pruneSharedState(state: ExpansionSharedState, now: number): ExpansionSharedState {
  state.trades = state.trades.filter((t) => t.status === "open" ? t.expiresAt > now : now - t.createdAt < 7 * 86400_000).slice(-60);
  for (const t of state.trades) if (t.status === "open" && t.expiresAt <= now) t.status = "expired";
  state.partyListings = state.partyListings.filter((l) => l.expiresAt > now).slice(-40);
  state.dungeonRuns = state.dungeonRuns.filter((r) => r.status === "active" ? r.expiresAt > now : now - r.createdAt < 86400_000).slice(-20);
  for (const r of state.dungeonRuns) if (r.status === "active" && r.expiresAt <= now) r.status = "expired";
  state.activity = state.activity.filter((a) => now - a.at < 14 * 86400_000).slice(-100);
  return state;
}
export const TRADE_TAX_PCT = 2;
export const PARTY_ACTIVITIES = ["Any adventure", "Party dungeon", "Co-op boss raid", "Questing", "Arena duels", "Gathering & crafting", "Guild mission"];
export const GUILD_HQ_TIERS = [
  { level: 1, name: "Guild Hall Banner", cost: 2000, perk: "Guild banner on member profiles + guild mission rewards +10%." },
  { level: 2, name: "Guild Trophy Room", cost: 6000, perk: "Trophy room: guild mission rewards +25%, HQ housing decoration for members." },
  { level: 3, name: "Guild Starforge Hall", cost: 15000, perk: "Starforge hall: guild mission rewards +50%, celestial banner cosmetic for members." },
];
export function guildLevelFromTotals(t: { quests: number; bossWins: number; gathered: number; totalXp: number }): number {
  const score = t.quests * 10 + t.bossWins * 25 + Math.floor(t.gathered / 5) + Math.floor(t.totalXp / 500);
  return Math.max(1, Math.min(20, 1 + Math.floor(Math.sqrt(score / 10))));
}
export const GUILD_MISSIONS = [
  { id: "gm_gather", name: "Stock the Guild Stores", counter: "gather_total", perMember: 40, rewardGold: 250, desc: "Gather resources anywhere in the kingdom." },
  { id: "gm_craft", name: "Guild Workshop Week", counter: "craft_total", perMember: 12, rewardGold: 300, desc: "Craft toys, gifts, food and gear." },
  { id: "gm_hunt", name: "Monster Patrol", counter: "kill_monster", perMember: 15, rewardGold: 300, desc: "Defeat monsters across the fourteen worlds." },
  { id: "gm_quests", name: "Quest Board Sweep", counter: "quest_done", perMember: 4, rewardGold: 350, desc: "Complete quests from the board." },
];
export function guildMissionForWeek(weekKey: string) {
  const n = Number(weekKey.slice(-2)) || 1;
  return GUILD_MISSIONS[n % GUILD_MISSIONS.length]!;
}
export const COMPETITIONS = [
  { counter: "gather_total", name: "Great Gathering", desc: "Gather the most resources this week." },
  { counter: "kill_monster", name: "Monster Hunt", desc: "Defeat the most monsters this week." },
  { counter: "craft_total", name: "Master Makers", desc: "Craft the most items this week." },
  { counter: "find_present", name: "Present Hunt", desc: "Find the most lost presents this week." },
];
export function competitionForWeek(weekKey: string) {
  const n = Number(weekKey.slice(-2)) || 1;
  return COMPETITIONS[n % COMPETITIONS.length]!;
}
export const SEASONAL_CHALLENGES = [
  { id: "sc_dungeon", name: "Dungeon Delver Week", desc: "Clear the weekly dungeon challenge.", reward: "600 SNOW GOLD" },
  { id: "sc_competition", name: "Community Competition", desc: "Top the weekly community competition.", reward: "Weekly Champion title + 500 SNOW GOLD" },
  { id: "sc_guild", name: "Guild Mission Week", desc: "Complete your guild's weekly mission.", reward: "Guild mission gold (HQ-boosted)" },
  { id: "sc_raid", name: "Seasonal Boss Raid", desc: "Help defeat a co-op raid boss in the new worlds.", reward: "Damage-share loot + raid item" },
];

// ================= World expansion content (8 new worlds) =================
// Same catalog shapes as game.ts so travel/gather/battle/quest systems reuse
// them unchanged. Item tuples: [id,name,icon,rarity,sell,desc,slot?,power?]
export const EXPANSION_ITEM_TUPLES: [string, string, string, string, number, string, string?, number?][] = [
  ["capital_seal", "Frostfall Capital Seal", "🏛️", "Rare", 120, "Stamped by the Frostfall council. Proof of service to the capital."],
  ["frostfall_steel", "Frostfall Steel", "⚔️", "Epic", 240, "Capital-forged steel that rings like a bell."],
  ["enchanted_acorn", "Enchanted Acorn", "🌰", "Rare", 110, "It hums with forest magic and smells of Christmas."],
  ["starlight_pollen", "Starlight Pollen", "✨", "Epic", 230, "Golden pollen from the enchanted glades."],
  ["aurora_shard", "Aurora Shard", "🌌", "Epic", 260, "A frozen ribbon of northern light."],
  ["highland_herb", "Highland Herb", "🌿", "Rare", 90, "Hardy herb from the Aurora Highlands."],
  ["prism_shard", "Prism Shard", "🔷", "Epic", 280, "Splits light into a tiny rainbow."],
  ["singing_crystal", "Singing Crystal", "🎵", "Legendary", 520, "It chimes a carol when the cavern wind passes."],
  ["temple_relic_shard", "Temple Relic Shard", "🏺", "Epic", 300, "A fragment of the first Christmas Kingdom's relics."],
  ["ancient_rune", "Ancient Snow Rune", "ᚱ", "Legendary", 560, "Carved before the kingdom had a name."],
  ["citadel_steel", "Citadel Steel", "🛡️", "Epic", 320, "Winterfall war-steel, quenched in fortress snow."],
  ["war_banner_cloth", "War Banner Cloth", "🚩", "Rare", 140, "Heavy crimson cloth from the citadel looms."],
  ["dragonheart_crystal", "Dragonheart Crystal", "🐉", "Legendary", 700, "Warm to the touch. The sanctuary dragons shed these rarely."],
  ["celestial_essence", "Celestial Essence", "🌠", "Mythic", 900, "Bottled starlight from the Celestial Ice Palace."],
  ["starlight_silk", "Starlight Silk", "🧵", "Legendary", 480, "Woven from aurora light and palace frost."],
  ["aurora_longbow", "Aurora Longbow", "🏹", "Legendary", 1600, "Arrows leave ribbons of light. +26 attack.", "weapon", 26],
  ["celestial_blade", "Celestial Blade", "🌟", "Mythic", 2400, "Forged from celestial essence. +30 attack.", "weapon", 30],
  ["dragonheart_armor", "Dragonheart Armor", "🐲", "Mythic", 2000, "Scale and crystal. +14 power.", "outfit", 14],
  ["temple_guardian_robe", "Temple Guardian Robe", "🏛️", "Legendary", 1300, "Robes of the snow temple guardians. +11 power.", "outfit", 11],
  ["citadel_war_cape", "Citadel War Cape", "🚩", "Epic", 800, "Worn by Winterfall captains. +9 power.", "outfit", 9],
  ["prism_pick", "Prism Pickaxe", "⛏️", "Legendary", 1500, "Prism-tipped. +5 yield chance.", "tool", 5],
  ["celestial_sleigh", "Celestial Sleigh", "🛷", "Mythic", 3000, "It glides on starlight. +8 power.", "mount", 8],
  ["pet_dragon_whelp", "Frost Dragon Whelp", "🐉", "Mythic", 1800, "A baby frost dragon. It sneezes snowflakes. +6 power.", "pet", 6],
];
export const EXPANSION_EQUIP_REQS: Record<string, [string, number]> = {
  aurora_longbow: ["combat", 15], celestial_blade: ["combat", 18],
  dragonheart_armor: ["combat", 16], temple_guardian_robe: ["exploration", 12],
  citadel_war_cape: ["exploration", 10], prism_pick: ["mining", 15],
  celestial_sleigh: ["exploration", 16], pet_dragon_whelp: ["exploration", 14],
};
export const EXPANSION_WORLDS = [
  { id: "frostfall_capital", name: "Frostfall Capital", minTotalLevel: 24, decor: "castle",
    palette: ["#fdf6e3", "#f3e2b3", "#2a2118"] as [string, string, string],
    desc: "The kingdom's capital: grand plaza, royal market and Frostfall Keep. Unlocks at total level 24." },
  { id: "enchanted_forest", name: "Enchanted Christmas Forest", minTotalLevel: 30, decor: "pine",
    palette: ["#eafff2", "#c9f5d8", "#0a2e1c"] as [string, string, string],
    desc: "Ancient enchanted pines, glowing glades and the Hollow Queen's domain. Unlocks at total level 30." },
  { id: "aurora_highlands", name: "Aurora Highlands", minTotalLevel: 36, decor: "rock",
    palette: ["#eef2ff", "#d3dcff", "#141c3d"] as [string, string, string],
    desc: "High snowy plateaus under the brightest aurora in the kingdom. Unlocks at total level 36." },
  { id: "crystal_caverns", name: "Crystal Caverns", minTotalLevel: 42, decor: "crystal",
    palette: ["#f3e8ff", "#e3ccff", "#241038"] as [string, string, string],
    desc: "Singing crystal caverns deeper and stranger than the Frozen Mines. Unlocks at total level 42." },
  { id: "ancient_snow_temple", name: "Ancient Snow Temple", minTotalLevel: 48, decor: "castle",
    palette: ["#fff7e6", "#ffe9c4", "#33240e"] as [string, string, string],
    desc: "Ruins and relic vaults of the first Christmas Kingdom. Unlocks at total level 48." },
  { id: "winterfall_citadel", name: "Winterfall Citadel", minTotalLevel: 56, decor: "castle",
    palette: ["#ffe9e9", "#ffc9c9", "#33100f"] as [string, string, string],
    desc: "A fortress under siege. Party dungeon: break the Winterfall warlord. Unlocks at total level 56." },
  { id: "frozen_dragon_sanctuary", name: "Frozen Dragon Sanctuary", minTotalLevel: 64, decor: "spire",
    palette: ["#e3f7ff", "#b8e6ff", "#0a2438"] as [string, string, string],
    desc: "Where the frost dragons nest. Seasonal raid and party sanctum. Unlocks at total level 64." },
  { id: "celestial_ice_palace", name: "Celestial Ice Palace", minTotalLevel: 72, decor: "castle",
    palette: ["#f0f7ff", "#d6e9ff", "#101d3d"] as [string, string, string],
    desc: "The endgame palace above the clouds. Guild raid: the Celestial Spire. Unlocks at total level 72." },
];
interface ZoneSpec { name: string; icon: string; desc: string; reqSkill?: string; reqLevel?: number }
const ZONE_SPECS: Record<string, [ZoneSpec, ZoneSpec, ZoneSpec]> = {
  frostfall_capital: [
    { name: "Grand Plaza", icon: "🏛️", desc: "Fountains, banners and the capital Christmas tree." },
    { name: "Royal Market", icon: "🛒", desc: "The finest stalls in the kingdom. Exploration 4+.", reqSkill: "exploration", reqLevel: 4 },
    { name: "Frostfall Keep", icon: "🏰", desc: "The council guard trains here. Combat 7+.", reqSkill: "combat", reqLevel: 7 },
  ],
  enchanted_forest: [
    { name: "Lantern Path", icon: "🏮", desc: "Paper lanterns light the way between ancient pines." },
    { name: "Starlight Glade", icon: "✨", desc: "Pollen drifts like slow snow. Farming 6+.", reqSkill: "farming", reqLevel: 6 },
    { name: "Hollow Deep", icon: "🍄", desc: "The Hollow Queen's court. Combat 9+.", reqSkill: "combat", reqLevel: 9 },
  ],
  aurora_highlands: [
    { name: "Highland Trail", icon: "🥾", desc: "A wind-scoured trail above the clouds." },
    { name: "Aurora Plateau", icon: "🌌", desc: "The sky burns green and violet. Exploration 8+.", reqSkill: "exploration", reqLevel: 8 },
    { name: "Storm Peak", icon: "⛈️", desc: "Lightning sprites nest in the crags. Combat 11+.", reqSkill: "combat", reqLevel: 11 },
  ],
  crystal_caverns: [
    { name: "Singing Entrance", icon: "🎵", desc: "Crystals chime as you pass." },
    { name: "Prism Galleries", icon: "🔷", desc: "Rainbows in the dark. Mining 11+.", reqSkill: "mining", reqLevel: 11 },
    { name: "Crystal Heart", icon: "💎", desc: "The caverns' glowing heart. Mining 13+.", reqSkill: "mining", reqLevel: 13 },
  ],
  ancient_snow_temple: [
    { name: "Temple Steps", icon: "🪜", desc: "Worn steps, older than the kingdom." },
    { name: "Rune Halls", icon: "ᚱ", desc: "Runes that remember the first Christmas. Exploration 10+.", reqSkill: "exploration", reqLevel: 10 },
    { name: "Relic Vault", icon: "🏺", desc: "Guarded by the Ancient Guardian. Combat 13+.", reqSkill: "combat", reqLevel: 13 },
  ],
  winterfall_citadel: [
    { name: "Siege Lines", icon: "🚩", desc: "Banners, barricades and brave defenders." },
    { name: "Citadel Walls", icon: "🧱", desc: "The warlord's captains hold the walls. Combat 14+.", reqSkill: "combat", reqLevel: 14 },
    { name: "Warlord's Keep", icon: "🏰", desc: "Party dungeon entrance. Combat 15+.", reqSkill: "combat", reqLevel: 15 },
  ],
  frozen_dragon_sanctuary: [
    { name: "Sanctuary Shore", icon: "🧊", desc: "Dragon tracks in ancient ice." },
    { name: "Whelping Grounds", icon: "🐉", desc: "Young dragons play-fight here. Exploration 12+.", reqSkill: "exploration", reqLevel: 12 },
    { name: "Ancient Nest", icon: "🥚", desc: "The ancient frost dragon's hoard. Combat 16+.", reqSkill: "combat", reqLevel: 16 },
  ],
  celestial_ice_palace: [
    { name: "Palace Terrace", icon: "🌠", desc: "A terrace above the aurora itself." },
    { name: "Hall of Stars", icon: "⭐", desc: "Starlight silk looms and essence fonts. Exploration 14+.", reqSkill: "exploration", reqLevel: 14 },
    { name: "Celestial Spire", icon: "🗼", desc: "Guild raid entrance. Combat 17+.", reqSkill: "combat", reqLevel: 17 },
  ],
};
// Zone bands: west open / centre gated / east deep — spawn (2,7) is always open.
export const EXPANSION_ZONES = EXPANSION_WORLDS.flatMap((w) => {
  const specs = ZONE_SPECS[w.id]!;
  const bands: [number, number][] = [[0, 4], [5, 9], [10, 13]];
  return specs.map((s, i) => ({
    id: `${w.id}_z${i + 1}`, world: w.id, name: s.name, icon: s.icon, desc: s.desc,
    x1: bands[i]![0], y1: 0, x2: bands[i]![1], y2: 13,
    reqSkill: s.reqSkill, reqLevel: s.reqLevel,
  }));
});
export const EXPANSION_BLOCKED: Record<string, [number, number][]> = Object.fromEntries(
  EXPANSION_WORLDS.map((w) => [w.id, [[1, 1], [12, 1], [1, 12], [12, 12], [7, 1]] as [number, number][]]),
);
interface WorldContent {
  mat1: string; mat2: string; skill: string; nodeKind: string; nodeLabel: string; rareLabel: string;
  minLevel: number; xp: number;
  monsters: [string, string, string][]; // id, name, icon (normal, elite, boss)
  hp: [number, number, number]; attack: [number, number, number];
  npc: [string, string, string, string]; // id, name, role, line
}
const WORLD_CONTENT: Record<string, WorldContent> = {
  frostfall_capital: { mat1: "capital_seal", mat2: "frostfall_steel", skill: "exploration", nodeKind: "chest", nodeLabel: "Council Notice Board", rareLabel: "Capital Armoury Rack", minLevel: 4, xp: 40,
    monsters: [["capital_footpad", "Capital Footpad", "🦹"], ["keep_guard_captain", "Keep Guard Captain", "💂"], ["frostfall_champion", "Frostfall Champion", "🏆"]],
    hp: [120, 210, 380], attack: [14, 19, 25],
    npc: ["capital_herald", "Herald Brightbell", "Capital Herald", "Welcome to Frostfall Capital! Choose your class in the Kingdom 2.0 panel — the council recognises six callings."] },
  enchanted_forest: { mat1: "enchanted_acorn", mat2: "starlight_pollen", skill: "farming", nodeKind: "berry", nodeLabel: "Enchanted Acorn Tree", rareLabel: "Starlight Flower", minLevel: 6, xp: 50,
    monsters: [["thorn_sprite", "Thorn Sprite", "🧚"], ["elder_treant", "Elder Treant", "🌳"], ["hollow_queen", "Hollow Queen", "👑"]],
    hp: [150, 260, 460], attack: [16, 21, 27],
    npc: ["forest_keeper", "Keeper Lumen", "Forest Keeper", "The Hollow Queen hoards our starlight. The Enchanted Hollow dungeon waits in the deep forest, hero."] },
  aurora_highlands: { mat1: "highland_herb", mat2: "aurora_shard", skill: "exploration", nodeKind: "berry", nodeLabel: "Highland Herb Patch", rareLabel: "Aurora Shard Fall", minLevel: 8, xp: 60,
    monsters: [["highland_yeti", "Highland Yeti", "🦍"], ["storm_sprite", "Storm Sprite", "⛈️"], ["aurora_stag", "Aurora Stag", "🦌"]],
    hp: [190, 320, 560], attack: [18, 24, 30],
    npc: ["highland_scout", "Scout Vesper", "Highland Scout", "Mind the Storm Peak sprites — every third strike lands heavy. Shield through it, or heal."] },
  crystal_caverns: { mat1: "prism_shard", mat2: "singing_crystal", skill: "mining", nodeKind: "crystal", nodeLabel: "Prism Crystal", rareLabel: "Singing Crystal Cluster", minLevel: 11, xp: 80,
    monsters: [["crystal_sentinel", "Crystal Sentinel", "🔷"], ["prism_golem", "Prism Golem", "💎"], ["heart_of_crystal", "Heart of Crystal", "💖"]],
    hp: [240, 400, 700], attack: [21, 27, 34],
    npc: ["cavern_singer", "Singer Chime", "Cavern Guide", "The crystals sing the way down. The Crystal Depths dungeon guards the Heart itself."] },
  ancient_snow_temple: { mat1: "temple_relic_shard", mat2: "ancient_rune", skill: "exploration", nodeKind: "chest", nodeLabel: "Relic Rubble", rareLabel: "Ancient Rune Stone", minLevel: 10, xp: 90,
    monsters: [["temple_acolyte", "Temple Acolyte", "🕯️"], ["rune_keeper", "Rune Keeper", "ᚱ"], ["ancient_guardian", "Ancient Guardian", "🗿"]],
    hp: [290, 480, 840], attack: [24, 30, 37],
    npc: ["temple_scholar", "Scholar Yule", "Temple Scholar", "These runes predate the kingdom. Pass the Trials of the Snow Temple and the vault is yours."] },
  winterfall_citadel: { mat1: "war_banner_cloth", mat2: "citadel_steel", skill: "crafting", nodeKind: "berry", nodeLabel: "Banner Loom", rareLabel: "Citadel Armoury", minLevel: 10, xp: 100,
    monsters: [["citadel_captain", "Citadel Captain", "🚩"], ["siege_golem", "Siege Golem", "🏰"], ["winterfall_warlord", "Winterfall Warlord", "⚔️"]],
    hp: [350, 580, 1000], attack: [27, 34, 41],
    npc: ["citadel_commander", "Commander Holly", "Siege Commander", "We hold the lines, but the keep needs a party. Form one in the Kingdom 2.0 party finder and break the siege!"] },
  frozen_dragon_sanctuary: { mat1: "dragonheart_crystal", mat2: "royal_ice", skill: "mining", nodeKind: "gem", nodeLabel: "Dragonheart Crystal Vein", rareLabel: "Ancient Ice Formation", minLevel: 13, xp: 120,
    monsters: [["sanctum_whelp", "Sanctum Whelp", "🐉"], ["frost_drake", "Frost Drake", "🐲"], ["ancient_frost_dragon", "Ancient Frost Dragon", "🐉"]],
    hp: [430, 720, 1250], attack: [31, 38, 46],
    npc: ["dragon_keeper", "Keeper Ember", "Dragon Keeper", "The ancient one raids the shore when provoked — that is your seasonal boss raid. Bring the whole kingdom."] },
  celestial_ice_palace: { mat1: "starlight_silk", mat2: "celestial_essence", skill: "crafting", nodeKind: "berry", nodeLabel: "Starlight Loom", rareLabel: "Celestial Essence Font", minLevel: 14, xp: 140,
    monsters: [["spire_sentinel", "Spire Sentinel", "🌠"], ["aurora_archon", "Aurora Archon", "👼"], ["celestial_warden", "Celestial Warden", "🌟"]],
    hp: [520, 860, 1500], attack: [35, 43, 52],
    npc: ["palace_steward", "Steward Astra", "Palace Steward", "Only a guild may climb the Celestial Spire. Raise your guild hall, then ascend together."] },
};
export const EXPANSION_NODES = EXPANSION_WORLDS.flatMap((w) => {
  const c = WORLD_CONTENT[w.id]!;
  const short = w.id;
  return [
    { id: `${short}-n1`, world: w.id, kind: c.nodeKind, label: c.nodeLabel, x: 2, y: 4, item: c.mat1,
      skill: c.skill, xp: c.xp, respawnSec: 25, minLevel: Math.max(1, c.minLevel - 2), counter: `gather_${c.mat1}` },
    { id: `${short}-n2`, world: w.id, kind: c.nodeKind, label: c.nodeLabel, x: 7, y: 9, item: c.mat1, bonusItem: c.mat2, bonusChance: 0.12,
      skill: c.skill, xp: c.xp + 15, respawnSec: 35, minLevel: c.minLevel, counter: `gather_${c.mat1}` },
    { id: `${short}-n3`, world: w.id, kind: "gem", label: c.rareLabel, x: 11, y: 4, item: c.mat2,
      skill: c.skill, xp: c.xp + 40, respawnSec: 75, minLevel: c.minLevel + 2, counter: `gather_${c.mat2}` },
    { id: `${short}-secret`, world: w.id, kind: "chest", label: `Hidden Cache of ${w.name}`, x: 12, y: 11, item: "golden_present", bonusItem: c.mat2, bonusChance: 0.5,
      skill: "exploration", xp: c.xp + 60, respawnSec: 300, minLevel: c.minLevel, counter: "find_treasure" },
  ];
});
export const EXPANSION_MONSTERS = EXPANSION_WORLDS.flatMap((w) => {
  const c = WORLD_CONTENT[w.id]!;
  const spots: [number, number][] = [[3, 10], [7, 5], [11, 9]];
  const counters = ["kill_monster", "kill_elite", "boss_win"];
  const loot = [c.mat1, c.mat2, c.mat2];
  const chances = [0.5, 0.45, 0.85];
  return c.monsters.map(([id, name, icon], i) => ({
    id, world: w.id, name, icon, x: spots[i]![0], y: spots[i]![1],
    hp: c.hp[i]!, attack: c.attack[i]!,
    xp: Math.round(c.hp[i]! * 0.9), gold: [Math.round(c.hp[i]! * 0.35), Math.round(c.hp[i]! * 0.7)] as [number, number],
    loot: loot[i]!, lootChance: chances[i]!, counter: counters[i]!, boss: i === 2,
  }));
});
export const EXPANSION_NPCS = EXPANSION_WORLDS.map((w) => {
  const [id, name, role, line] = WORLD_CONTENT[w.id]!.npc;
  return { id, world: w.id, name, role, icon: "🧑", x: 2, y: 7, line };
});
export const EXPANSION_RECIPES = [
  { id: "r_aurora_bow", name: "Aurora Longbow", icon: "🏹", skill: "crafting", xp: 500, inputs: { starwood: 2, aurora_shard: 2 }, output: "aurora_longbow", minLevel: 14, counter: "smith_item", reqWorkshop: 2 },
  { id: "r_prism_pick", name: "Prism Pickaxe", icon: "⛏️", skill: "smithing", xp: 520, inputs: { prism_shard: 2, froststeel: 2 }, output: "prism_pick", minLevel: 14, counter: "smith_item", reqWorkshop: 2 },
  { id: "r_temple_robe", name: "Temple Guardian Robe", icon: "🏛️", skill: "crafting", xp: 480, inputs: { starlight_silk: 2, temple_relic_shard: 1 }, output: "temple_guardian_robe", minLevel: 13, counter: "craft_decoration", reqWorkshop: 2 },
  { id: "r_dragonheart_armor", name: "Dragonheart Armor", icon: "🐲", skill: "smithing", xp: 700, inputs: { dragonheart_crystal: 1, citadel_steel: 2, froststeel: 2 }, output: "dragonheart_armor", minLevel: 15, counter: "smith_item", reqWorkshop: 2 },
  { id: "r_celestial_blade", name: "Celestial Blade", icon: "🌟", skill: "smithing", xp: 900, inputs: { celestial_essence: 2, citadel_steel: 2, star_shard: 1 }, output: "celestial_blade", minLevel: 16, counter: "smith_item", reqWorkshop: 3 },
  { id: "r_celestial_sleigh", name: "Celestial Sleigh", icon: "🛷", skill: "crafting", xp: 850, inputs: { starlight_silk: 2, celestial_essence: 1, toy_sleigh: 1 }, output: "celestial_sleigh", minLevel: 16, counter: "craft_toy", reqWorkshop: 3 },
];
export const EXPANSION_QUESTS = [
  // 2.0 storyline: one chapter per new world, chained.
  ...EXPANSION_WORLDS.map((w, i) => {
    const c = WORLD_CONTENT[w.id]!;
    return {
      id: `x2_story${i + 1}`, name: `2.0 Chapter ${i + 1} · ${w.name}`, category: "Kingdom 2.0 Storyline",
      region: w.id, counter: `gather_${c.mat1}`, target: 2, skill: c.skill,
      xp: 200 + i * 90, gold: 180 + i * 80, difficulty: i < 3 ? "Medium" : i < 6 ? "Hard" : "Legendary",
      prereq: i > 0 ? `x2_story${i}` : "story8",
      desc: `Journey to ${w.name} (total level ${w.minTotalLevel}+) and gather 2 of its signature material.`,
    };
  }),
  // Region quests: exploration + elite hunt per world.
  ...EXPANSION_WORLDS.flatMap((w, i) => [
    { id: `x2_explore_${w.id}`, name: `${w.name} Cartographer`, category: "Exploration", region: w.id,
      counter: `explore_${w.id}`, target: 3, skill: "exploration", xp: 220 + i * 60, gold: 200 + i * 60,
      difficulty: "Hard", desc: `Discover all 3 areas of ${w.name}.` },
    { id: `x2_elite_${w.id}`, name: `${w.name} Elite Hunt`, category: "Combat", region: w.id,
      counter: "kill_elite", target: 3 + i, skill: "combat", xp: 260 + i * 70, gold: 240 + i * 70,
      difficulty: "Hard", desc: `Defeat ${3 + i} elite monsters (lifetime total) — ${w.name} has plenty.` },
  ]),
];
export const EXPANSION_ACHIEVEMENTS = [
  { id: "a_x2_capital", name: "Citizen of Frostfall", icon: "🏛️", counter: "explore_frostfall_capital", target: 3, rewardGold: 300 },
  { id: "a_x2_fourteen", name: "Walker of Fourteen Worlds", icon: "🌍", counter: "explore_zone", target: 54, rewardGold: 2000 },
  { id: "a_x2_class", name: "A Calling Chosen", icon: "⚔️", counter: "class_chosen", target: 1, rewardGold: 100 },
  { id: "a_x2_talents", name: "Talent Master", icon: "🌟", counter: "talent_learned", target: 6, rewardGold: 400 },
  { id: "a_x2_dungeon5", name: "Dungeon Delver", icon: "🗝️", counter: "dungeon_clear_total", target: 5, rewardGold: 500 },
  { id: "a_x2_mythic", name: "Mythic Clear", icon: "💎", counter: "dungeon_mythic_clear", target: 1, rewardGold: 1000 },
  { id: "a_x2_party_dungeon", name: "Party Dungeon Hero", icon: "👥", counter: "party_dungeon_clear", target: 1, rewardGold: 600 },
  { id: "a_x2_guild_dungeon", name: "Guild Raid Hero", icon: "🛡️", counter: "guild_dungeon_clear", target: 1, rewardGold: 1000 },
  { id: "a_x2_trade5", name: "Fair Trader", icon: "🤝", counter: "trade_done", target: 5, rewardGold: 300 },
  { id: "a_x2_companion10", name: "Beast Friend", icon: "🐾", counter: "companion_fed", target: 40, rewardGold: 300 },
];
export const EXPANSION_BADGES = [
  { id: "badge_mythic", name: "Mythic Champion", icon: "💎", desc: "Cleared a dungeon on Mythic difficulty." },
  { id: "badge_raid_2", name: "Sanctuary Raider", icon: "🐉", desc: "Helped defeat a seasonal raid boss in the new worlds." },
  { id: "badge_fourteen_worlds", name: "Fourteen Worlds", icon: "🌍", desc: "Discovered every area in all fourteen worlds." },
  { id: "badge_guild_hq", name: "Guild Hall Founder", icon: "🏰", desc: "Contributed to building a guild headquarters." },
];
export const EXPANSION_COSMETICS = [
  { id: "cos_outfit_mythic", name: "Mythic Champion Outfit", icon: "💎", category: "outfit", price: 0, outfitColor: "purple",
    earnable: "Clear any dungeon on Mythic difficulty", desc: "Endgame reward outfit. Earned, never sold." },
  { id: "cos_mount_raid", name: "Sanctuary Dragon Mount Appearance", icon: "🐉", category: "mount", price: 0,
    earnable: "Help defeat a seasonal raid boss (Dragon Sanctuary / Celestial Palace)", desc: "Raid reward mount appearance. No speed advantage." },
  { id: "cos_theme_champion", name: "Weekly Champion Theme", icon: "🥇", category: "theme", price: 0,
    earnable: "Win a weekly community competition", desc: "Competition reward profile theme. Earned, never sold." },
  { id: "cos_house_guild_banner", name: "Guild Hall Banner", icon: "🚩", category: "housing", price: 0,
    earnable: "Contribute to a level 2 guild headquarters", desc: "Guild pride for your cottage. Purely decorative." },
  { id: "cos_pet_whelp", name: "Frost Whelp Companion", icon: "🐉", category: "pet", price: 0, petKind: "reindeer",
    earnable: "Clear the Frozen Dragon Sanctum party dungeon", desc: "Dungeon reward companion appearance. Purely cosmetic." },
];
export const EXPANSION_COOP_BOSSES = [
  { id: "ancient_frost_dragon_coop", world: "frozen_dragon_sanctuary", name: "Ancient Frost Dragon (Raid)", icon: "🐉",
    hp: 3200, breath: 22, rewardItem: "dragonheart_crystal", rewardItemDamage: 200, announce: "Keeper Ember 🐉" },
  { id: "celestial_warden_coop", world: "celestial_ice_palace", name: "Celestial Warden (Raid)", icon: "🌟",
    hp: 4200, breath: 26, rewardItem: "celestial_essence", rewardItemDamage: 250, announce: "Steward Astra 🌠" },
];
