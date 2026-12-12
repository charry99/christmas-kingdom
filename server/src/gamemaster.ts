// Christmas Kingdom — AI Game Master engine (Beta 0.13.0).
//
// Design contract (see AI-GAME-MASTER-ARCHITECTURE.md):
// - Free / open-source only: this is a deterministic, rule-based reasoning
//   engine that runs inside the game server. No paid AI API, no external
//   model service, no network calls. The same question + same hero state
//   always produces the same answer (deterministic fallback by design).
// - Grounded in actual game data: every fact below is read from the live
//   catalogs (game.ts / expansion.ts), the merged quest/NPC lists passed in
//   by actions.ts, and the asking hero's own saved state. Nothing is
//   invented: unknown entities get an honest "not in the kingdom catalog".
// - Read-only by default: this module never writes. It cannot change
//   balances, grant rewards, complete quests, or touch credentials. Event
//   proposals are inert data until a human administrator approves them in
//   actions.ts, and even then rewards flow through the existing capped,
//   once-only custom-event claim path.
// - Privacy: the engine only ever sees the asking player's own hero state
//   plus public catalogs. Support text is redacted before it is logged or
//   turned into a ticket summary (passwords/codes/tokens are stripped).

import {
  COOP_BOSSES, EVENTS, ITEMS, MONSTERS, NODES, NPCS, QUESTS, RECIPES, SHOP,
  SKILL_LABEL, WORLDS, ZONES, attackPower, levelForXp, totalLevel,
  type CharState, type NpcDef, type QuestDef,
} from "./game";
import {
  CLASSES, DIFFICULTIES, DUNGEONS, SPEC_UNLOCK_TOTAL_LEVEL, TALENT_RESPEC_COST,
  classById, talentPointsFor,
} from "./expansion";

// ------------------------------------------------------------------ types
export type GmIntent =
  | "quest" | "build" | "crafting" | "dungeon" | "boss" | "item"
  | "new_player" | "support" | "economy" | "social" | "event"
  | "world" | "general";

export interface GmAnswer {
  intent: GmIntent;
  title: string;
  body: string[];
  bullets: string[];
  suggestions: string[];
  /** Client panel the player can open to act on this advice, if any. */
  panel: string | null;
  /** True when a human administrator must handle this (account/payment/security). */
  escalate: boolean;
  category: string | null;
  confidence: "high" | "medium" | "low";
  /** Where the facts came from, shown to the player for trust. */
  sources: string[];
}

export const GM_SUGGESTIONS = [
  "What quest should I do next?",
  "Recommend a build for my hero",
  "How do I craft a Wrapped Gift?",
  "Am I ready for the Royal Dungeon?",
  "How do I beat the Ice Dragon?",
  "Where do I find starwood?",
  "I just started — what do I do first?",
  "How do I earn SNOW GOLD?",
];

const worldName = (id: string | undefined) =>
  WORLDS.find((w) => w.id === id)?.name ?? id ?? "the kingdom";
const itemName = (id: string) => ITEMS[id]?.name ?? id;
const skillLabel = (id: string) => SKILL_LABEL[id] ?? id;

// ------------------------------------------------------------- privacy
const SECRET_PATTERNS: [RegExp, string][] = [
  [/\b(password|passwd|pwd|recovery code|session token|api key|secret|otp|pin)\b\s*(is|:|=)?\s*\S+/gi, "$1 [redacted]"],
  [/\b[A-Za-z0-9_-]{32,}\b/g, "[redacted]"], // long token-like strings
  [/\bCK(?:-[A-Z0-9]{4}){3}\b/gi, "[invite code redacted]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email redacted]"],
];
/** Strip credential-shaped text before logging / ticket summaries. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const [re, sub] of SECRET_PATTERNS) out = out.replace(re, sub);
  return out.slice(0, 2000);
}
export function containsSecret(text: string): boolean {
  return redactSecrets(text) !== text.slice(0, 2000);
}

// -------------------------------------------------------- intent routing
const INTENT_KEYWORDS: [GmIntent, [string, number][]][] = [
  ["quest", [["quest", 3], ["mission", 2], ["objective", 2], ["story", 1], ["chapter", 2], ["stuck", 2], ["what next", 2], ["do next", 2]]],
  ["build", [["build", 3], ["class", 3], ["talent", 3], ["spec", 2], ["specialization", 3], ["ability", 2], ["abilities", 2], ["stronger", 2], ["gear", 2], ["equipment", 2], ["weapon", 1], ["level up", 1]]],
  ["crafting", [["craft", 3], ["recipe", 3], ["cook", 2], ["smith", 2], ["make a", 2], ["make an", 2], ["ingredients", 3], ["workshop bench", 2]]],
  ["dungeon", [["dungeon", 3], ["raid", 2], ["spire", 2], ["sanctum", 2], ["siege", 2], ["depths", 1], ["trials", 1], ["hollow", 1]]],
  ["boss", [["boss", 3], ["dragon", 2], ["beat", 2], ["defeat", 2], ["kill", 1], ["fight", 1], ["strategy", 2], ["wraith", 2], ["warden", 2], ["wyrm", 2]]],
  ["item", [["where", 1], ["find", 2], ["get", 1], ["farm", 2], ["gather", 2], ["drop", 2], ["loot", 2], ["source", 2]]],
  ["new_player", [["new", 2], ["started", 3], ["begin", 2], ["tutorial", 3], ["first", 1], ["how to play", 3], ["help me start", 3]]],
  ["economy", [["gold", 2], ["earn", 2], ["money", 2], ["sell", 2], ["buy", 1], ["market", 2], ["price", 2], ["rich", 2], ["bank", 1]]],
  ["social", [["guild", 3], ["party", 3], ["friend", 2], ["trade", 2], ["trading", 2], ["arena", 1], ["duel", 2]]],
  ["event", [["event", 3], ["festival", 2], ["seasonal", 2], ["celebration", 1], ["challenge", 1]]],
  ["world", [["world", 2], ["travel", 2], ["unlock", 2], ["region", 2], ["zone", 2], ["map", 1], ["capital", 1], ["palace", 1]]],
];
export function classifyIntent(question: string): { intent: GmIntent; score: number } {
  const q = ` ${question.toLowerCase()} `;
  let best: GmIntent = "general";
  let bestScore = 0;
  for (const [intent, words] of INTENT_KEYWORDS) {
    let score = 0;
    for (const [word, weight] of words) if (q.includes(word)) score += weight;
    if (score > bestScore) { best = intent; bestScore = score; }
  }
  return { intent: best, score: bestScore };
}

// Support escalation: account / payment / security always go to a human.
const ESCALATION_RULES: [RegExp, string, string][] = [
  [/\b(hacked|stolen|compromised|someone (else|took)|unauthori[sz]ed|scam|phishing)\b/i, "security", "account security"],
  [/\b(password|recovery code|locked out|can'?t log ?in|cannot log ?in|forgot|sign ?in|login)\b/i, "account_recovery", "account access"],
  [/\b(payment|paid|charge|charged|refund|purchase dispute|real money|card|billing|subscription|membership (charge|payment))\b/i, "purchase_dispute", "payments"],
  [/\b(banned|muted|suspended|appeal|moderation|reported me)\b/i, "moderation_appeal", "moderation"],
  [/\b(delete my account|data (deletion|export)|privacy request)\b/i, "account_recovery", "account data"],
];
export function escalationFor(question: string): { category: string; topic: string } | null {
  for (const [re, category, topic] of ESCALATION_RULES) {
    if (re.test(question)) return { category, topic };
  }
  return null;
}

// ------------------------------------------------------------ entity find
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
/** Best catalog entity whose name appears in (or strongly overlaps) the question. */
export function findByName<T extends { name: string }>(list: T[], question: string): T | null {
  const q = ` ${norm(question)} `;
  let best: T | null = null;
  let bestScore = 0;
  for (const entry of list) {
    const name = norm(entry.name);
    if (!name) continue;
    let score = 0;
    if (q.includes(` ${name} `) || q.includes(name)) score = name.length + 10;
    else {
      const words = name.split(" ").filter((w) => w.length > 2);
      const hits = words.filter((w) => q.includes(` ${w}`)).length;
      if (words.length > 0 && hits === words.length) score = name.length;
      else if (hits >= 2) score = hits * 4;
    }
    if (score > bestScore) { best = entry; bestScore = score; }
  }
  return bestScore >= 4 ? best : null;
}

// ------------------------------------------------------------ quest help
export const COUNTER_HINTS: Record<string, string> = {
  gather_wood: "Chop pine/frostwood/starwood trees (tap a tree node). Snowflake Forest has the most.",
  gather_crystal: "Mine snow-crystal veins in the Frozen Mines (total level 12+).",
  gather_fish: "Ice-fish at the Village Fishing Dock or forest ponds (tap a fishing hole).",
  gather_iron: "Mine iron veins in the Frozen Mines.",
  gather_gem: "Mine deep veins (Mine Level 4–5) for ice gems / aurora crystals. Mining 7–10 helps.",
  gather_farm: "Harvest carrot/pumpkin plots at the Village Farmstead.",
  gather_total: "Gather anything — wood, crystals, fish, crops all count.",
  kill_monster: "Tap a monster in the world to battle it. Snow imps (Forest) and grumpy snowmen (Village) are gentle starts.",
  kill_elite: "Elites: Pine Golem (Forest), Crystal Golem (Mines), Ice Knight / Frost Guard (Ice Kingdom). Bring food.",
  boss_win: "Bosses: Deep Wraith (Mines L5), Aurora Wyrm + Dungeon Warden (Ice Kingdom), Ice Dragon (Arena).",
  craft_toy: "Craft toys in Crafting (C → Crafting) or Santa's Workshop. Toy Train = 3 pine wood + 1 iron ore.",
  craft_gift: "Wrap gifts: Wrapped Gift = 1 toy train + 1 tree decoration (Crafting 3).",
  craft_decoration: "Tree Decoration = 1 snow crystal + 1 pine wood.",
  cook_food: "Cook in Crafting: Gingerbread (berries + carrot) or Hot Cocoa (2 berries).",
  smith_item: "Smith in Crafting: Candy Cane Blade, pickaxes, froststeel and blades.",
  find_present: "Lost presents glow in the world — tap one to pick it up (Forest and Village have several).",
  deliver_present: "Carry a lost present to Santa in Christmas Village (Quest Headquarters) and tap him.",
  find_treasure: "Hidden treasure chests sit in secret spots — the Hidden Glen (Exploration 3+) is the famous one.",
  contribute_decoration: "Hang tree decorations from the Events panel (community tree).",
  workshop_contribute: "Contribute toys/gifts to the cooperative project in Santa's Workshop panel.",
  delivery_done: "Take a delivery mission in the Workshop panel, travel to the destination, claim there.",
  dungeon_clear: "Clear the Royal Dungeon stages in the Ice Kingdom (Dungeon panel, Combat 10+).",
  trial_done: "Run the Arena time trial: start it, touch all 4 checkpoints in order.",
  snowball_win: "Win snowball battles vs arena rivals (Arena) or matchmade duels.",
  arena_win: "Win matchmade snowball duels in the Arena panel (free entry, fair ratings).",
  coop_boss_hit: "Land hits on a cooperative boss when one is announced (Boss panel).",
  coop_boss_win: "Help defeat a co-op boss with 30+ damage dealt to earn the reward.",
  daily_claim: "Claim the daily gift from the hotbar (key 3) once per day.",
  travel: "Travel between regions from the World Map panel.",
  quest_done: "Complete and claim any quests from the Quest Journal.",
  explore_zone: "Walk into new named zones — discovery is automatic and grants exploration XP.",
  guild_contrib: "Contribute to your guild's mission/HQ from the Guild panel.",
  cosmetic_buy: "Buy a cosmetic with SNOW GOLD in Shop → Cosmetics.",
};
export const counterHint = (counter: string) =>
  COUNTER_HINTS[counter] ?? (counter.startsWith("explore_")
    ? `Discover zones in ${worldName(counter.slice(8))} by walking into each named area.`
    : "Progress is tracked by the server counter for this objective — play the matching activity and watch the journal.");

export interface QuestAdvice {
  quest: QuestDef; progress: number; state: "active" | "ready" | "locked" | "done";
  reason: string;
}
export function questAdvice(hero: CharState, quests: QuestDef[]): QuestAdvice[] {
  const total = totalLevel(hero);
  const done = new Set(hero.doneQuests);
  const advice: QuestAdvice[] = [];
  for (const q of quests) {
    if (done.has(q.id) && !q.repeat) continue;
    const baseline = hero.activeQuests[q.id];
    const progress = baseline !== undefined
      ? Math.max(0, Math.min(q.target, (hero.counters[q.counter] ?? 0) - baseline))
      : 0;
    const regionLocked = q.region
      ? (WORLDS.find((w) => w.id === q.region)?.minTotalLevel ?? 0) > total
      : false;
    const prereqMissing = q.prereq ? !done.has(q.prereq) : false;
    if (baseline !== undefined) {
      advice.push({ quest: q, progress, state: progress >= q.target ? "ready" : "active",
        reason: progress >= q.target ? "Objective complete — claim it in the Quest Journal." : counterHint(q.counter) });
    } else if (!prereqMissing && !regionLocked) {
      advice.push({ quest: q, progress: 0, state: "ready",
        reason: `Available now in ${worldName(q.region)}. ${counterHint(q.counter)}` });
    }
  }
  const rank = (a: QuestAdvice) =>
    (a.state === "ready" && a.progress >= a.quest.target ? 0 : a.state === "active" ? 1 : 2);
  return advice.sort((a, b) =>
    rank(a) - rank(b)
    || (b.progress / Math.max(1, b.quest.target)) - (a.progress / Math.max(1, a.quest.target))
    || a.quest.gold - b.quest.gold);
}

function questAnswer(hero: CharState, quests: QuestDef[], question: string): GmAnswer {
  const named = findByName(quests, question);
  const total = totalLevel(hero);
  if (named) {
    const done = hero.doneQuests.includes(named.id);
    const baseline = hero.activeQuests[named.id];
    const progress = baseline !== undefined
      ? Math.max(0, Math.min(named.target, (hero.counters[named.counter] ?? 0) - baseline)) : 0;
    const prereq = named.prereq ? quests.find((q) => q.id === named.prereq) : null;
    return {
      intent: "quest", title: `Quest: ${named.name}`,
      body: [named.desc,
        done && !named.repeat ? "You have already completed this quest — its reward is claimed and cannot be earned twice."
          : baseline !== undefined ? `Your progress: ${progress}/${named.target}.`
          : prereq && !hero.doneQuests.includes(prereq.id)
            ? `Locked: finish “${prereq.name}” first, then accept this from the Quest Journal.`
            : "You can accept this now from the Quest Journal (Q)."],
      bullets: [
        `Where: ${worldName(named.region)} · Difficulty: ${named.difficulty}${named.repeat ? ` · Repeats ${named.repeat}` : ""}`,
        `How: ${counterHint(named.counter)}`,
        `Reward (server-verified on claim): ${named.gold} SNOW GOLD + ${named.xp} ${skillLabel(named.skill)} XP`,
      ],
      suggestions: ["What quest should I do next?", "Recommend a build for my hero"],
      panel: "quests", escalate: false, category: null, confidence: "high",
      sources: ["Quest catalog", "Your hero's quest progress"],
    };
  }
  const advice = questAdvice(hero, quests);
  const top = advice.slice(0, 3);
  if (top.length === 0) {
    return {
      intent: "quest", title: "Quest guidance",
      body: [`${hero.name}, every quest currently open to a total-level ${total} hero is complete. Raise your total level to unlock new regions (Frozen Mines at 12, Ice Kingdom at 20, Kingdom 2.0 worlds from 24) and fresh quest chains will open.`],
      bullets: ["Daily/weekly quests reset on their cycle — check the journal after reset.",
        "Events, dungeons and guild missions still pay SNOW GOLD between quest chains."],
      suggestions: ["Am I ready for a dungeon?", "How do I earn SNOW GOLD?"],
      panel: "quests", escalate: false, category: null, confidence: "high",
      sources: ["Quest catalog", "Your hero's quest progress"],
    };
  }
  return {
    intent: "quest", title: "Your next quests",
    body: [`Based on your real progress (${hero.doneQuests.length} quests done, total level ${total}), do these next:`],
    bullets: top.map((a) =>
      `${a.quest.name} — ${a.state === "active" || a.progress > 0 ? `${a.progress}/${a.quest.target} · ` : ""}${a.reason} Reward: ${a.quest.gold} SNOW GOLD.`),
    suggestions: ["How do I craft a Wrapped Gift?", "Recommend a build for my hero"],
    panel: "quests", escalate: false, category: null, confidence: "high",
    sources: ["Quest catalog", "Your hero's quest progress"],
  };
}

// ------------------------------------------------------------- build help
function buildAnswer(hero: CharState): GmAnswer {
  const total = totalLevel(hero);
  const levels = Object.fromEntries(
    Object.entries(hero.skills).map(([s, xp]) => [s, levelForXp(xp)]));
  const scored = CLASSES.map((c) => ({
    cls: c,
    score: (levels[c.primarySkills[0]] ?? 1) * 2 + (levels[c.primarySkills[1]] ?? 1),
  })).sort((a, b) => b.score - a.score);
  const best = scored[0]?.cls ?? CLASSES[0]!;
  const current = classById(hero.expansion.classId);
  const points = talentPointsFor(total);
  const unspent = Math.max(0, points - hero.expansion.talents.length);
  const bullets: string[] = [];
  if (!current) {
    bullets.push(`Pick a class in Kingdom 2.0 (X): your levels fit ${best.icon} ${best.name} (${best.role}) best — ${best.identity}`);
    bullets.push(`Runner-up: ${scored[1]?.cls.name} (${scored[1]?.cls.role}). Class choice is free the first time; changing later costs SNOW GOLD.`);
  } else {
    bullets.push(`Current class: ${current.icon} ${current.name} (${current.role}). ${current.identity}`);
    if (current.id !== best.id) {
      bullets.push(`Your skill levels now lean ${best.name}; a class change is possible in Kingdom 2.0 but costs SNOW GOLD — only switch if you enjoy that playstyle.`);
    }
    const nextAbility = current.abilities.find((a) => a.unlockTotalLevel > total);
    if (nextAbility) bullets.push(`Next ability: ${nextAbility.icon} ${nextAbility.name} at total level ${nextAbility.unlockTotalLevel} — ${nextAbility.desc}`);
    if (!hero.expansion.specId && total >= SPEC_UNLOCK_TOTAL_LEVEL) {
      bullets.push(`Specialization unlocked (total ${SPEC_UNLOCK_TOTAL_LEVEL}+): choose ${current.specs.map((s) => `${s.name} (${s.bonus})`).join(" or ")} in Kingdom 2.0.`);
    } else if (!hero.expansion.specId) {
      bullets.push(`Specializations unlock at total level ${SPEC_UNLOCK_TOTAL_LEVEL} (you are ${total}).`);
    }
  }
  if (unspent > 0) bullets.push(`You have ${unspent} unspent talent point(s) — spend them in Kingdom 2.0 → Talents (respec costs ${TALENT_RESPEC_COST} SNOW GOLD).`);
  // Gear upgrade from the real shop, respecting requirements + balance.
  const weaponPower = Math.max(0, ...Object.values(hero.equipment).map((i) => ITEMS[i]?.power ?? 0));
  const upgrades = SHOP
    .map((s) => ({ ...s, def: ITEMS[s.item] }))
    .filter((s) => s.def?.slot && (s.def.power ?? 0) > weaponPower
      && (!s.def.reqSkill || (levels[s.def.reqSkill] ?? 1) >= (s.def.reqLevel ?? 1)))
    .sort((a, b) => (a.def?.power ?? 0) - (b.def?.power ?? 0));
  const affordable = upgrades.find((u) => u.price <= hero.gold);
  if (affordable?.def) {
    bullets.push(`Gear: you can afford ${affordable.def.icon} ${affordable.def.name} (+${affordable.def.power} power) for ${affordable.price} SNOW GOLD at the Village shop — you hold ${hero.gold}.`);
  } else if (upgrades[0]?.def) {
    bullets.push(`Gear: next upgrade is ${upgrades[0].def.name} (+${upgrades[0].def.power} power, ${upgrades[0].price} SNOW GOLD); you hold ${hero.gold} — quests and deliveries close the gap fastest.`);
  }
  const weakest = Object.entries(levels).sort((a, b) => a[1] - b[1])[0];
  if (weakest) bullets.push(`Total level is the sum of all skills — your lowest is ${skillLabel(weakest[0])} Lv ${weakest[1]}; a few levels there unlock regions and abilities sooner than grinding your best skill.`);
  return {
    intent: "build", title: `Build advice for ${hero.name} (total Lv ${total})`,
    body: [`Attack power ${attackPower(hero)} · HP ${hero.hp}/${hero.maxHp} · ${hero.gold} SNOW GOLD. Combat strength is earned by playing — nothing here is sold for real money.`],
    bullets, suggestions: ["What quest should I do next?", "Am I ready for a dungeon?"],
    panel: "expansion", escalate: false, category: null, confidence: "high",
    sources: ["Class catalog", "Your hero's skills, talents and balance"],
  };
}

// ---------------------------------------------------------- crafting help
export function itemSources(itemId: string): string[] {
  const out: string[] = [];
  for (const n of NODES.filter((x) => x.item === itemId || x.bonusItem === itemId).slice(0, 3)) {
    out.push(`Gather: ${n.label} in ${worldName(n.world)} (${skillLabel(n.skill)} Lv ${n.minLevel}+)`);
  }
  for (const m of MONSTERS.filter((x) => x.loot === itemId).slice(0, 2)) {
    out.push(`Drop: ${m.name} in ${worldName(m.world)} (${Math.round(m.lootChance * 100)}% chance)`);
  }
  const recipe = RECIPES.find((r) => r.output === itemId);
  if (recipe) out.push(`Craft: ${recipe.name} (${skillLabel(recipe.skill)} Lv ${recipe.minLevel}+)`);
  const shop = SHOP.find((s) => s.item === itemId);
  if (shop) out.push(`Buy: Village shop for ${shop.price} SNOW GOLD`);
  if (out.length === 0) out.push("No gather/drop/craft/shop source in the catalog — try the player Marketplace, events, or quest rewards.");
  return out;
}

function craftingAnswer(hero: CharState, question: string): GmAnswer {
  const recipe = findByName(RECIPES, question)
    ?? RECIPES.find((r) => {
      const item = ITEMS[r.output];
      return item ? findByName([item], question) !== null : false;
    }) ?? null;
  if (!recipe) {
    const craftable = RECIPES.filter((r) =>
      levelForXp(hero.skills[r.skill] ?? 0) >= r.minLevel
      && Object.entries(r.inputs).every(([i, q]) => (hero.inventory[i] ?? 0) >= q));
    return {
      intent: "crafting", title: "Crafting guidance",
      body: [craftable.length > 0
        ? `With what is in your bag right now you can craft: ${craftable.slice(0, 5).map((r) => r.name).join(", ")}. Open Crafting to make them — the server checks ingredients.`
        : "You cannot craft anything with your current bag. Gather pine wood (Forest) and berries first: Toy Train needs 3 pine wood + 1 iron ore; Gingerbread needs berries + carrot."],
      bullets: [
        `Your bench: workshop level ${hero.workshopLevel}/3 (advanced recipes need bench upgrades + crafting inside Santa's Workshop).`,
        "Ask me about a specific recipe, e.g. “How do I craft a Frost Blade?”",
      ],
      suggestions: ["How do I craft a Wrapped Gift?", "Where do I find starwood?"],
      panel: "craft", escalate: false, category: null, confidence: "medium",
      sources: ["Recipe catalog", "Your inventory"],
    };
  }
  const lvl = levelForXp(hero.skills[recipe.skill] ?? 0);
  const missing = Object.entries(recipe.inputs)
    .filter(([i, q]) => (hero.inventory[i] ?? 0) < q)
    .map(([i, q]) => `${itemName(i)}: have ${hero.inventory[i] ?? 0}/${q} — ${itemSources(i)[0]}`);
  return {
    intent: "crafting", title: `Crafting: ${recipe.name}`,
    body: [`${recipe.icon} ${recipe.name} gives +${recipe.xp} ${skillLabel(recipe.skill)} XP and sells for ${ITEMS[recipe.output]?.sell ?? "?"} SNOW GOLD.`],
    bullets: [
      `Needs: ${Object.entries(recipe.inputs).map(([i, q]) => `${q}× ${itemName(i)} (have ${hero.inventory[i] ?? 0})`).join(" + ")}`,
      `Requirement: ${skillLabel(recipe.skill)} Lv ${recipe.minLevel} (you are Lv ${lvl})${recipe.reqWorkshop ? ` · bench Lv ${recipe.reqWorkshop} inside Santa's Workshop (your bench: ${hero.workshopLevel})` : ""}`,
      ...(missing.length > 0 ? missing : ["You have everything — open Crafting and tap Craft."]),
    ],
    suggestions: ["What quest should I do next?", "How do I earn SNOW GOLD?"],
    panel: "craft", escalate: false, category: null, confidence: "high",
    sources: ["Recipe catalog", "Your inventory and skill levels"],
  };
}

// ----------------------------------------------------- dungeon/boss help
function foodInBag(hero: CharState): { count: number; heal: number } {
  let count = 0; let heal = 0;
  for (const [id, qty] of Object.entries(hero.inventory)) {
    const h = ITEMS[id]?.heal ?? 0;
    if (h > 0) { count += qty; heal += h * qty; }
  }
  return { count, heal };
}
function readiness(hero: CharState, bossHp: number, bossAttack: number): string[] {
  const atk = Math.max(1, attackPower(hero));
  const hits = Math.ceil(bossHp / atk);
  const food = foodInBag(hero);
  const incoming = Math.max(0, (hits - 1) * bossAttack);
  const lines = [
    `Your attack power is ${atk}: roughly ${hits} normal hits to fell it (abilities/combos shorten this).`,
    `Expect about ${incoming} damage taken over the fight at its attack ${bossAttack}; you have ${hero.hp}/${hero.maxHp} HP plus ${food.count} food item(s) healing ${food.heal} HP.`,
  ];
  lines.push(hero.hp + food.heal > incoming
    ? "Verdict: survivable on paper — eat before the heavy strikes, shield/heal on telegraphed turns."
    : "Verdict: risky — heal to full at the inn, cook more food, or raise Combat/gear first.");
  return lines;
}

function dungeonAnswer(hero: CharState, question: string): GmAnswer {
  const total = totalLevel(hero);
  const named = findByName(DUNGEONS, question);
  const next = DUNGEONS.filter((d) => total >= d.minTotalLevel)
    .sort((a, b) => b.minTotalLevel - a.minTotalLevel)[0];
  const locked = DUNGEONS.filter((d) => total < d.minTotalLevel)
    .sort((a, b) => a.minTotalLevel - b.minTotalLevel)[0];
  const d = named ?? next ?? DUNGEONS[0]!;
  const boss = MONSTERS.find((m) => m.id === d.stages[d.stages.length - 1]);
  const eligible = total >= d.minTotalLevel;
  return {
    intent: "dungeon", title: `Dungeon prep: ${d.name}`,
    body: [d.desc,
      eligible
        ? `You meet the total level ${d.minTotalLevel} requirement (you are ${total}). Mode: ${d.mode}.`
        : `Locked for you: needs total level ${d.minTotalLevel}, you are ${total}. ${locked && locked.id !== d.id ? "" : "Raise your lowest skills — total level counts every skill."}`],
    bullets: [
      `Stages: ${d.stages.map((s) => MONSTERS.find((m) => m.id === s)?.name ?? s).join(" → ")}`,
      `Mechanic: ${d.mechanic}`,
      `Rewards (server-verified): ~${d.baseGold} SNOW GOLD + ${d.baseXp} XP + ${itemName(d.rewardItem)} on Normal; Heroic/Mythic multiply rewards and danger (${DIFFICULTIES.map((x) => `${x.name} Lv ${x.minTotalLevel}+`).join(", ")}).`,
      ...(boss && eligible ? readiness(hero, boss.hp, boss.attack) : []),
      ...(d.mode !== "solo" ? [`This is a ${d.mode} dungeon: shared-HP stages, loot splits fairly by damage share (10%+ qualifies). Use the party finder / guild panel.`] : []),
      ...(locked && eligible ? [`Next unlock: ${locked.name} at total level ${locked.minTotalLevel}.`] : []),
    ],
    suggestions: ["Recommend a build for my hero", "How do I beat the Ice Dragon?"],
    panel: "dungeon", escalate: false, category: null, confidence: "high",
    sources: ["Dungeon catalog", "Your total level, HP and food"],
  };
}

function bossAnswer(hero: CharState, question: string): GmAnswer {
  const coop = findByName(COOP_BOSSES, question);
  const monster = findByName(MONSTERS.filter((m) => m.boss), question)
    ?? findByName(MONSTERS, question);
  if (coop && (!monster || norm(question).includes("co-op") || norm(question).includes("coop") || norm(question).includes("together"))) {
    return {
      intent: "boss", title: `Co-op boss: ${coop.name}`,
      body: [`${coop.icon} ${coop.name} appears in ${worldName(coop.world)} with ${coop.hp} shared HP. Every hero's hits count; deal ${coop.rewardItemDamage}+ damage to earn ${itemName(coop.rewardItem)}.`],
      bullets: [
        `Its breath retaliation hits for about ${coop.breath} — bring food and heal between hits.`,
        "Watch the Boss panel for the live encounter; rewards are once-only per encounter and server-verified.",
        ...readiness(hero, coop.hp, coop.breath).slice(1),
      ],
      suggestions: ["Am I ready for a dungeon?", "Recommend a build for my hero"],
      panel: "boss", escalate: false, category: null, confidence: "high",
      sources: ["Co-op boss catalog", "Your HP and food"],
    };
  }
  if (!monster) {
    const bosses = MONSTERS.filter((m) => m.boss);
    return {
      intent: "boss", title: "Boss strategy",
      body: ["Name a boss and I will give exact numbers from the catalog. Current solo bosses:"],
      bullets: bosses.map((b) => `${b.icon} ${b.name} — ${worldName(b.world)}, ${b.hp} HP, attack ${b.attack}, drops ${itemName(b.loot)} (${Math.round(b.lootChance * 100)}%).`),
      suggestions: ["How do I beat the Ice Dragon?", "Am I ready for a dungeon?"],
      panel: "boss", escalate: false, category: null, confidence: "medium",
      sources: ["Monster catalog"],
    };
  }
  return {
    intent: "boss", title: `Boss strategy: ${monster.name}`,
    body: [`${monster.icon} ${monster.name} waits in ${worldName(monster.world)}: ${monster.hp} HP, attack ${monster.attack}, rewards ${monster.xp} Combat XP, ${monster.gold[0]}–${monster.gold[1]} SNOW GOLD and ${itemName(monster.loot)} (${Math.round(monster.lootChance * 100)}%).`],
    bullets: [
      ...readiness(hero, monster.hp, monster.attack),
      "Every 3rd turn bosses strike heavily — shield or heal through it; below 50% HP they enrage, below 25% they turn desperate. Save your crit ability for the enrage.",
      "Combo finishers (same-kind ability chains) and class abilities shorten the fight more than raw attack.",
    ],
    suggestions: ["Recommend a build for my hero", "What quest should I do next?"],
    panel: "boss", escalate: false, category: null, confidence: "high",
    sources: ["Monster catalog", "Your attack power, HP and food"],
  };
}

// --------------------------------------------------------------- item help
function itemAnswer(hero: CharState, question: string): GmAnswer {
  const item = findByName(Object.values(ITEMS), question);
  if (!item) {
    return {
      intent: "item", title: "Item finder",
      body: ["I could not match that to an item in the kingdom catalog, so I will not guess. Try the exact item name, e.g. “Where do I find starwood?” or “How do I get an ice gem?”"],
      bullets: ["Sources I check: gather nodes, monster drops, recipes, the Village shop, and the player Marketplace."],
      suggestions: GM_SUGGESTIONS.slice(0, 3),
      panel: "bag", escalate: false, category: null, confidence: "low",
      sources: ["Item catalog"],
    };
  }
  const have = hero.inventory[item.id] ?? 0;
  const banked = hero.bank[item.id] ?? 0;
  return {
    intent: "item", title: `${item.icon} ${item.name}`,
    body: [`${item.desc} Rarity: ${item.rarity}. Sells for ${item.sell} SNOW GOLD. You hold ${have} in your bag${banked ? ` and ${banked} in the bank` : ""}.`],
    bullets: itemSources(item.id),
    suggestions: ["How do I craft a Wrapped Gift?", "What quest should I do next?"],
    panel: "bag", escalate: false, category: null, confidence: "high",
    sources: ["Item, node, monster, recipe and shop catalogs", "Your inventory"],
  };
}

// ---------------------------------------------------------- other intents
function newPlayerAnswer(hero: CharState, quests: QuestDef[]): GmAnswer {
  const total = totalLevel(hero);
  const steps: string[] = [];
  if ((hero.counters.gather_wood ?? 0) === 0) steps.push("Tap a pine tree in Snowflake Forest (World Map → Forest) to chop your first wood.");
  if (hero.doneQuests.length === 0) steps.push("Accept “First Timber” or Chapter 1 in the Quest Journal (Q), then claim the reward there when the objective fills.");
  if (!hero.expansion.classId) steps.push("Pick a class in Kingdom 2.0 (X) — ask me “Recommend a build” and I will match one to your skills.");
  if (hero.lastDaily !== new Date().toISOString().slice(0, 10)) steps.push("Claim today's daily gift from the hotbar (key 3) — free SNOW GOLD, once per day.");
  steps.push("Cook Gingerbread (berries + carrot) so you can heal in fights; rest at the Village inn for 10 SNOW GOLD when HP/energy run low.");
  steps.push(`Grow total level (sum of all skills, you are ${total}): Frozen Mines unlock at 12, Ice Kingdom at 20, Kingdom 2.0 worlds from 24.`);
  const top = questAdvice(hero, quests)[0];
  if (top) steps.push(`Right now your best quest is “${top.quest.name}”: ${top.reason}`);
  return {
    intent: "new_player", title: `Welcome, ${hero.name}`,
    body: ["Christmas Kingdom is a fair MMORPG: SNOW GOLD is earned by playing, never bought with real money, and combat power is never sold. Here is your path:"],
    bullets: steps.slice(0, 6),
    suggestions: ["What quest should I do next?", "Recommend a build for my hero"],
    panel: "quests", escalate: false, category: null, confidence: "high",
    sources: ["Your hero's progress", "Quest and world catalogs"],
  };
}

function economyAnswer(hero: CharState): GmAnswer {
  return {
    intent: "economy", title: "Earning SNOW GOLD",
    body: [`You hold ${hero.gold} SNOW GOLD. It is an in-game coin only — earned by playing, never cash, crypto or pay-to-win.`],
    bullets: [
      "Quests: the journal pays 25–500+ per claim, server-verified, once per quest/cycle.",
      "Deliveries: Workshop delivery missions pay 110–420 per run (royal gift to the Ice Kingdom pays most).",
      "Craft & sell: toys, gifts and decorations sell well; check a recipe's sell price before crafting (ask me “How do I craft…?”).",
      "Events & daily gift: seasonal milestones and the daily claim are steady, fair income.",
      "Marketplace: list gathered/crafted goods for other players (a small fee is burned, keeping the economy honest).",
      "Bank: store valuables with Pine the Banker so your bag stays free for gathering.",
    ],
    suggestions: ["What quest should I do next?", "How do I craft a Wrapped Gift?"],
    panel: "market", escalate: false, category: null, confidence: "high",
    sources: ["Quest, delivery, recipe and shop catalogs", "Your balance"],
  };
}

function socialAnswer(hero: CharState): GmAnswer {
  return {
    intent: "social", title: "Guilds, parties & trading",
    body: ["Multiplayer is live: real heroes share your world, with global/local/guild/party/private chat."],
    bullets: [
      "Friends & Party (F): add friends, form a party for party dungeons and co-op bosses; the party finder lists open groups by activity.",
      "Guild (G): found or join a guild for weekly guild missions, guild HQ upgrades, the guild dungeon (Celestial Spire) and competitions.",
      "Trading: direct player trades need both sides to confirm; a 2% tax is burned. Never trade outside the trade window.",
      "Arena: free snowball duels with fair rating matchmaking — no entry fee, no gambling, ever.",
      `Your arena rating is ${hero.arenaRating}.`,
    ],
    suggestions: ["Am I ready for a dungeon?", "What quest should I do next?"],
    panel: "people", escalate: false, category: null, confidence: "high",
    sources: ["Social systems", "Your arena rating"],
  };
}

function eventAnswer(hero: CharState): GmAnswer {
  const lines = EVENTS.map((e) => {
    const claimed = hero.eventClaims[e.id] ?? 0;
    const progress = hero.counters[e.counter] ?? 0;
    const nextMilestone = e.milestones[claimed];
    return `${e.icon} ${e.name}: ${e.desc} ${nextMilestone !== undefined
      ? `Next milestone ${progress}/${nextMilestone} for ${e.rewardGold} SNOW GOLD${e.rewardItem ? ` + ${itemName(e.rewardItem)}` : ""}.`
      : "All milestones claimed — well done!"}`;
  });
  return {
    intent: "event", title: "Seasonal events",
    body: ["Live seasonal events and your real progress in each:"],
    bullets: lines,
    suggestions: ["What quest should I do next?", "How do I earn SNOW GOLD?"],
    panel: "events", escalate: false, category: null, confidence: "high",
    sources: ["Event catalog", "Your event progress"],
  };
}

function worldAnswer(hero: CharState, question: string): GmAnswer {
  const total = totalLevel(hero);
  const named = findByName(WORLDS, question);
  if (named) {
    const zones = ZONES.filter((z) => z.world === named.id);
    const npcs = NPCS.filter((n) => n.world === named.id);
    return {
      intent: "world", title: named.name,
      body: [named.desc,
        total >= named.minTotalLevel
          ? `Unlocked for you (total level ${total} ≥ ${named.minTotalLevel}). Travel from the World Map (M).`
          : `Locked: needs total level ${named.minTotalLevel}; you are ${total}. Raise your lowest skills to get there fastest.`],
      bullets: [
        `Areas: ${zones.map((z) => z.name).join(", ") || "—"}`,
        ...(npcs.length ? [`People: ${npcs.map((n) => `${n.name} (${n.role})`).join(", ")}`] : []),
        `You have discovered ${hero.discoveredWorlds.length}/${WORLDS.length} worlds and ${hero.discoveredZones.length}/${ZONES.length} zones.`,
      ],
      suggestions: ["What quest should I do next?", "Recommend a build for my hero"],
      panel: "map", escalate: false, category: null, confidence: "high",
      sources: ["World and zone catalogs", "Your total level and discoveries"],
    };
  }
  return {
    intent: "world", title: "The fourteen worlds",
    body: [`You are total level ${total} in ${worldName(hero.world)}. Worlds unlock by total level:`],
    bullets: WORLDS.map((w) =>
      `${total >= w.minTotalLevel ? "✓" : "🔒"} ${w.name} — total Lv ${w.minTotalLevel}+`),
    suggestions: ["What quest should I do next?", "I just started — what do I do first?"],
    panel: "map", escalate: false, category: null, confidence: "high",
    sources: ["World catalog", "Your total level"],
  };
}

function supportAnswer(hero: CharState, question: string): GmAnswer {
  const esc = escalationFor(question);
  if (esc) {
    return {
      intent: "support", title: "This needs a human administrator",
      body: [
        `Questions about ${esc.topic} are handled by staff, never by the assistant — for your protection.`,
        "Never share your password, recovery code or session token with anyone, including staff: real staff will never ask for them.",
        "Use “Send to staff” below and I will file a support ticket with a summary (credentials are stripped automatically). Staff replies appear in Settings → Support.",
      ],
      bullets: [`Ticket category: ${esc.category.replace(/_/g, " ")}`, `Hero: ${hero.name} · total Lv ${totalLevel(hero)} · ${worldName(hero.world)}`],
      suggestions: [], panel: "settings", escalate: true, category: esc.category,
      confidence: "high", sources: ["Support policy"],
    };
  }
  const { intent } = classifyIntent(question);
  if (intent !== "general" && intent !== "support") {
    const routed = answerQuestion(hero, question, QUESTS);
    return { ...routed, intent: "support" };
  }
  return {
    intent: "support", title: "Player support",
    body: [
      "I can explain mechanics, find quests/items, and prepare a ticket summary. Account, payment and security issues always escalate to a human administrator.",
      "Describe the problem in your own words. If it is a bug, include what you tapped, where you were, and what you expected to happen.",
    ],
    bullets: [
      "Stuck on a quest? Ask “What quest should I do next?”",
      "Lost an item? Tell me its name and I will check every real source.",
      "Account/payment/security? Say so and I will escalate to staff immediately.",
    ],
    suggestions: GM_SUGGESTIONS.slice(0, 3), panel: "settings",
    escalate: false, category: null, confidence: "medium", sources: ["Support policy"],
  };
}

function generalAnswer(hero: CharState): GmAnswer {
  return {
    intent: "general", title: "Game Master assistant",
    body: [
      `Hello ${hero.name} (total Lv ${totalLevel(hero)}, ${worldName(hero.world)}). I answer from the kingdom's real catalogs and your own progress — quest guidance, builds, crafting, dungeons, bosses, items and support.`,
      "I am a deterministic in-game assistant: no external AI service sees your data, and I can never change your balance, grant rewards or complete quests for you.",
    ],
    bullets: GM_SUGGESTIONS.map((s) => `Try: “${s}”`),
    suggestions: GM_SUGGESTIONS.slice(0, 4), panel: null,
    escalate: false, category: null, confidence: "low", sources: ["Game catalogs"],
  };
}

/** Main entry: context-aware, deterministic answer from real game data. */
export function answerQuestion(
  hero: CharState, rawQuestion: string, quests: QuestDef[] = QUESTS,
): GmAnswer {
  const question = rawQuestion.trim().slice(0, 500);
  if (!question) return generalAnswer(hero);
  if (escalationFor(question)) return supportAnswer(hero, question);
  // A named world with a where/unlock/travel question is a world question,
  // even though "where" also hints at the item finder.
  if (findByName(WORLDS, question) && /\b(where|unlock|travel|world|region|get to)\b/i.test(question)) {
    return worldAnswer(hero, question);
  }
  const { intent } = classifyIntent(question);
  switch (intent) {
    case "quest": return questAnswer(hero, quests, question);
    case "build": return buildAnswer(hero);
    case "crafting": return craftingAnswer(hero, question);
    case "dungeon": return dungeonAnswer(hero, question);
    case "boss": return bossAnswer(hero, question);
    case "item": return itemAnswer(hero, question);
    case "new_player": return newPlayerAnswer(hero, quests);
    case "economy": return economyAnswer(hero);
    case "social": return socialAnswer(hero);
    case "event": return eventAnswer(hero);
    case "world": return worldAnswer(hero, question);
    default: {
      // Entity-first fallback: a named item/recipe/quest/boss still answers.
      if (findByName(RECIPES, question)) return craftingAnswer(hero, question);
      if (findByName(Object.values(ITEMS), question)) return itemAnswer(hero, question);
      if (findByName(quests, question)) return questAnswer(hero, quests, question);
      if (findByName(DUNGEONS, question)) return dungeonAnswer(hero, question);
      return generalAnswer(hero);
    }
  }
}

/** Cache fingerprint: answers only repeat when the context they used repeats. */
export function contextFingerprint(hero: CharState, question: string): string {
  return [
    norm(question), hero.world, totalLevel(hero), hero.doneQuests.length,
    Object.keys(hero.activeQuests).sort().join(","),
    hero.expansion.classId ?? "-", hero.expansion.specId ?? "-",
    hero.expansion.talents.length, Math.floor(hero.gold / 100),
    hero.hp, Object.keys(hero.inventory).sort().join(","),
    new Date().toISOString().slice(0, 10),
  ].join("|");
}

// ------------------------------------------------------------ NPC system
export const NPC_TOPICS = ["greeting", "quest", "tip", "role", "farewell"] as const;
export type NpcTopic = (typeof NPC_TOPICS)[number];

const ROLE_TIPS: [RegExp, string][] = [
  [/shop|merchant|smith/i, "Compare sell prices before you craft: some goods earn more as ingredients than as finished items. The Marketplace fee is burned, so price with that in mind."],
  [/bank/i, "Keep rare materials in the vault and carry only what the day's quests need — a light bag gathers faster."],
  [/craft|elf|workshop|project|delivery/i, "Bench upgrades unlock the best recipes. Contribute to the cooperative project when you have spare toys — everyone who helped shares the reward."],
  [/quest|santa/i, "Claim finished quests promptly: repeat quests only reset their cycle after you claim. The journal always shows your true server progress."],
  [/guild/i, "Guild missions pay best when the whole guild contributes a little each day. Check the weekly mission before you start gathering."],
  [/arena|trial|referee/i, "Fair duels are rating-matched and free. In trials, the server clock is law — run the checkpoints in order, no shortcuts."],
  [/dungeon|keeper|queen|boss|scout/i, "Bosses strike heavily every 3rd turn and enrage under half health. Shield the heavy turn, save your crit for the enrage."],
  [/mine|foreman|miner/i, "Each mine depth needs more Mining: 3, 5, 7, then 10 for the Aurora Heart. A better pickaxe raises your yield chance."],
  [/inn/i, "Rest here for 10 SNOW GOLD to refill HP and energy. Energy also returns on its own, 1 every 20 seconds."],
  [/festival|host/i, "Hang decorations on the community tree from the Events panel — milestones pay SNOW GOLD and badges."],
  [/ranger|guide|forest/i, "The Hidden Glen needs Exploration 3+. Starwood in the Frostwood Grove is worth the walk — Woodcutting 8 to fell it."],
];
function roleTip(npc: NpcDef): string {
  for (const [re, tip] of ROLE_TIPS) if (re.test(`${npc.role} ${npc.name}`)) return tip;
  return `Around ${worldName(npc.world)}, follow the quest journal: objectives here pay server-verified SNOW GOLD, and zone discovery grants exploration XP.`;
}

export interface NpcDialogue {
  npcId: string; npcName: string; role: string; world: string;
  topic: NpcTopic; lines: string[]; questHint: string | null;
  panel: string | null;
}
const NPC_PANEL: Record<string, string> = {
  merchant: "shop", banker: "shop", smith: "shop", santa: "quests",
  questmaster: "quests", elf: "craft", delivery_chief: "workshop",
  project_elf: "workshop", arena_ref: "arena", trial_keeper: "arena",
  guildmaster: "guild", festival_host: "events", innkeeper: "bag",
  dungeon_keeper: "dungeon", queen: "boss", ranger: "boss",
  foreman: "boss", miner: "boss",
};

/**
 * Dynamic NPC dialogue from real hero progress. Dialogue never changes
 * quest requirements or rewards — it only talks about them.
 */
export function npcDialogue(
  hero: CharState, npc: NpcDef, topic: NpcTopic, quests: QuestDef[] = QUESTS,
): NpcDialogue {
  const total = totalLevel(hero);
  const cls = classById(hero.expansion.classId);
  const here = hero.world === npc.world;
  const localAdvice = questAdvice(hero, quests)
    .filter((a) => a.quest.region === npc.world);
  const hint = localAdvice[0]
    ? `“${localAdvice[0].quest.name}” (${localAdvice[0].progress}/${localAdvice[0].quest.target}) — ${localAdvice[0].reason}`
    : null;
  const daySeed = [...`${npc.id}:${new Date().toISOString().slice(0, 10)}:${topic}`]
    .reduce((s, c) => s + c.charCodeAt(0), 0);
  const pick = <T,>(arr: T[]): T => arr[daySeed % arr.length] ?? arr[0]!;
  const lines: string[] = [];
  if (topic === "greeting") {
    lines.push(pick([
      `${hero.name}! ${here ? `Good to see you in ${worldName(npc.world)}.` : `Word travels — you are in ${worldName(hero.world)} just now.`}`,
      `Ah, ${hero.name}${cls ? ` the ${cls.name}` : ""}. Total level ${total} and ${hero.doneQuests.length} quests done — the kingdom notices.`,
      `Well met, ${hero.name}. ${npc.line}`,
    ]));
    if (hero.hp <= hero.maxHp * 0.35) lines.push("You look battered, friend. Eat something, or rest at Holly's inn in the Village before your next fight.");
    else if (hero.lastDaily !== new Date().toISOString().slice(0, 10)) lines.push("Have you claimed today's daily gift yet? The hotbar gift (key 3) — free SNOW GOLD, once a day.");
    else if (hint) lines.push(`While you are here: ${hint}`);
  } else if (topic === "quest") {
    if (hint) {
      lines.push(`Here is work worth your time near ${worldName(npc.world)}:`);
      for (const a of localAdvice.slice(0, 3)) {
        lines.push(`• ${a.quest.name} (${a.progress}/${a.quest.target}) — ${a.reason} Reward ${a.quest.gold} SNOW GOLD, claimed in the journal.`);
      }
      lines.push("Requirements and rewards are set by the kingdom and verified by the server — I can only point the way.");
    } else {
      const any = questAdvice(hero, quests)[0];
      lines.push(any
        ? `No open work for you around ${worldName(npc.world)} right now. Elsewhere, “${any.quest.name}” in ${worldName(any.quest.region)} is your best next step: ${any.reason}`
        : "You have cleared everything open to you here. Raise your total level and new chains will open — the journal never lies.");
    }
  } else if (topic === "tip") {
    lines.push(roleTip(npc));
    if (total < 12) lines.push("The Frozen Mines open at total level 12 — your lowest skills raise the total fastest.");
    else if (total < 20) lines.push("The Ice Kingdom opens at total level 20. Bring food; the fortress guards hit hard.");
    else if (!hero.expansion.specId && total >= SPEC_UNLOCK_TOTAL_LEVEL) lines.push("You can choose a class specialization now in Kingdom 2.0 — it shapes your whole build.");
  } else if (topic === "role") {
    lines.push(`I am ${npc.name}, ${npc.role} of ${worldName(npc.world)}. ${npc.line}`);
    lines.push(roleTip(npc));
  } else {
    lines.push(pick([
      `Safe travels, ${hero.name}. May your pockets jingle and your cocoa stay warm.`,
      `Until next time, ${hero.name}. The star shines brighter for heroes like you.`,
      `Go well. And remember — rewards here are earned, never bought.`,
    ]));
  }
  return {
    npcId: npc.id, npcName: npc.name, role: npc.role, world: npc.world,
    topic, lines, questHint: hint, panel: NPC_PANEL[npc.id] ?? null,
  };
}

// --------------------------------------------------------- dynamic events
export interface EventTemplate {
  id: string; name: string; icon: string; counter: string;
  baseTarget: number; baseGold: number; days: number;
  kind: string; description: string; rules: string; itemId: string | null;
}
/** Approved templates only — the engine can never invent a new objective. */
export const EVENT_TEMPLATES: EventTemplate[] = [
  { id: "timber_drive", name: "Timber Drive", icon: "🪵", counter: "gather_wood", baseTarget: 15, baseGold: 150, days: 7, kind: "seasonal_campaign", description: "The kingdom needs timber for festival stalls. Chop wood anywhere and claim your reward.", rules: "Chop the target amount of wood during the event window, then claim once from the Events panel. Progress is server-counted.", itemId: null },
  { id: "crystal_rush", name: "Crystal Rush", icon: "❄️", counter: "gather_crystal", baseTarget: 8, baseGold: 200, days: 7, kind: "seasonal_campaign", description: "Snow crystals for the starlight lanterns. Mine crystals in the Frozen Mines.", rules: "Mine the target amount of snow crystals during the window, then claim once. Frozen Mines need total level 12+.", itemId: null },
  { id: "toy_marathon", name: "Toy Marathon", icon: "🚂", counter: "craft_toy", baseTarget: 6, baseGold: 180, days: 7, kind: "weekly_challenge", description: "Santa's line is behind schedule. Craft toys to catch up.", rules: "Craft the target number of toys during the window, then claim once from the Events panel.", itemId: null },
  { id: "present_patrol", name: "Present Patrol", icon: "🎁", counter: "find_present", baseTarget: 5, baseGold: 160, days: 7, kind: "seasonal_campaign", description: "Lost presents are scattered across the kingdom again. Find them before the snow buries them.", rules: "Find the target number of lost presents during the window, then claim once.", itemId: null },
  { id: "monster_sweep", name: "Monster Sweep", icon: "⚔️", counter: "kill_monster", baseTarget: 12, baseGold: 200, days: 7, kind: "boss_competition", description: "Snow monsters are troubling the roads. Clear them out.", rules: "Defeat the target number of monsters during the window, then claim once. Bosses count through their own counters.", itemId: null },
  { id: "feast_week", name: "Feast Week", icon: "🍽️", counter: "cook_food", baseTarget: 8, baseGold: 140, days: 7, kind: "weekly_challenge", description: "The festival kitchens need hands. Cook festive food for the kingdom.", rules: "Cook the target number of dishes during the window, then claim once.", itemId: null },
  { id: "tree_trimming", name: "Tree Trimming", icon: "🎄", counter: "contribute_decoration", baseTarget: 6, baseGold: 170, days: 10, kind: "seasonal_campaign", description: "The community tree needs its sparkle. Hang decorations together.", rules: "Contribute the target number of decorations during the window, then claim once.", itemId: null },
  { id: "sleigh_sprint", name: "Sleigh Sprint", icon: "🛷", counter: "delivery_done", baseTarget: 4, baseGold: 220, days: 7, kind: "weekly_challenge", description: "Delivery routes are piling up. Run sleigh deliveries across the kingdom.", rules: "Complete the target number of delivery missions during the window, then claim once.", itemId: null },
  { id: "anglers_festival", name: "Anglers' Festival", icon: "🎣", counter: "gather_fish", baseTarget: 10, baseGold: 150, days: 7, kind: "seasonal_campaign", description: "The ice-fishing festival is on. Catch frost trout for the feast.", rules: "Catch the target number of fish during the window, then claim once.", itemId: null },
  { id: "dungeon_delvers", name: "Dungeon Delvers", icon: "🗝️", counter: "dungeon_clear", baseTarget: 2, baseGold: 350, days: 10, kind: "boss_competition", description: "The royal dungeon stirs. Clear it and claim the delver's purse.", rules: "Clear the target number of dungeon runs during the window, then claim once.", itemId: null },
];
export const GM_EVENT_GOLD_CAP = 500; // below the 1,000 custom-event hard cap
export const GM_EVENT_TARGET_CAP = 100;

export interface EventProposal {
  id: string; templateId: string; name: string; icon: string;
  counter: string; target: number; gold: number; itemId: string | null;
  kind: string; description: string; rules: string; days: number;
  rationale: string; participationBasis: string;
  status: "proposed" | "approved" | "rejected";
  createdAt: number; decidedBy: number | null; decidedAt: number | null;
  customEventId: string | null;
}

/**
 * Generate a proposal from an approved template, adapting difficulty and
 * reward to REAL participation data supplied by the caller (claim counts
 * from reward_claims). Low participation → easier target, slightly richer
 * reward to draw players; high participation → stretch target, reward
 * held. Everything is capped; a human must still approve.
 */
export function generateEventProposal(input: {
  seed: number;
  registeredAccounts: number;
  recentEventParticipants: number; // distinct accounts claiming event rewards (14d)
  recentEventClaims: number;
  activeCustomEventCounters: string[];
  now: number;
}): EventProposal {
  const available = EVENT_TEMPLATES.filter(
    (t) => !input.activeCustomEventCounters.includes(t.counter));
  const pool = available.length > 0 ? available : EVENT_TEMPLATES;
  const template = pool[Math.abs(input.seed) % pool.length] ?? EVENT_TEMPLATES[0]!;
  const accounts = Math.max(1, input.registeredAccounts);
  const rate = input.recentEventParticipants / accounts;
  let targetMult = 1; let goldMult = 1; let why: string;
  if (input.recentEventClaims === 0) {
    targetMult = 0.7; goldMult = 1.2;
    why = "No event rewards were claimed in the last 14 days, so the target is eased and the reward sweetened to restart participation.";
  } else if (rate < 0.25) {
    targetMult = 0.85; goldMult = 1.1;
    why = `Only ${input.recentEventParticipants} of ${accounts} accounts claimed event rewards recently (${Math.round(rate * 100)}%), so difficulty is eased slightly.`;
  } else if (rate > 0.6) {
    targetMult = 1.3; goldMult = 1;
    why = `Participation is strong (${input.recentEventParticipants} of ${accounts} accounts, ${Math.round(rate * 100)}%), so the target stretches while the reward holds steady.`;
  } else {
    why = `Participation is healthy (${input.recentEventParticipants} of ${accounts} accounts, ${Math.round(rate * 100)}%), so template difficulty is kept.`;
  }
  const target = Math.max(1, Math.min(GM_EVENT_TARGET_CAP, Math.round(template.baseTarget * targetMult)));
  const gold = Math.max(10, Math.min(GM_EVENT_GOLD_CAP, Math.round(template.baseGold * goldMult / 5) * 5));
  return {
    id: `gmp_${input.now.toString(36)}_${Math.abs(input.seed) % 997}`,
    templateId: template.id, name: template.name, icon: template.icon,
    counter: template.counter, target, gold, itemId: template.itemId,
    kind: template.kind, description: template.description, rules: template.rules,
    days: template.days, rationale: why,
    participationBasis: `${input.recentEventClaims} event reward claim(s) by ${input.recentEventParticipants} distinct account(s) in 14 days; ${accounts} registered account(s).`,
    status: "proposed", createdAt: input.now,
    decidedBy: null, decidedAt: null, customEventId: null,
  };
}

// ------------------------------------------------------- support summary
export interface TicketSummary {
  title: string; category: string; priority: "low" | "normal" | "high" | "urgent";
  summary: string; escalate: boolean;
}
export function summarizeSupport(hero: CharState, rawText: string): TicketSummary {
  const text = redactSecrets(rawText.trim()).slice(0, 1200);
  const esc = escalationFor(rawText);
  const category = esc?.category
    ?? (/\b(bug|broken|glitch|error|crash|stuck|not working|disappeared)\b/i.test(rawText) ? "bug"
      : /\b(gold|market|listing|trade|item missing|inventory)\b/i.test(rawText) ? "economy"
      : "gameplay");
  const priority = esc?.category === "security" ? "urgent"
    : esc ? "high" : category === "bug" ? "normal" : "low";
  const firstSentence = text.split(/[.!?\n]/)[0]?.trim() ?? "";
  return {
    title: (firstSentence.length >= 8 ? firstSentence : "Support request").slice(0, 100),
    category, priority,
    summary: [
      `Player report (credentials auto-redacted): ${text}`,
      `Context: hero ${hero.name}, total Lv ${totalLevel(hero)}, in ${worldName(hero.world)}, ${hero.doneQuests.length} quests done.`,
      esc ? `Assistant assessment: ${esc.topic} — escalated to a human administrator without attempting a fix.` : "Assistant assessment: gameplay/support question; summary prepared for staff review.",
    ].join("\n"),
    escalate: esc !== null,
  };
}

// ------------------------------------------------------------- GM state
export interface GmLogEntry {
  at: number; accountId: number; kind: string; intent: string; summary: string;
}
export interface GmState {
  proposals: EventProposal[];
  log: GmLogEntry[];
  stats: { asks: number; npcTalks: number; escalations: number; cacheHits: number; cacheMisses: number };
}
export function emptyGmState(): GmState {
  return { proposals: [], log: [], stats: { asks: 0, npcTalks: 0, escalations: 0, cacheHits: 0, cacheMisses: 0 } };
}
export function parseGmState(raw: string | null): GmState {
  const base = emptyGmState();
  if (!raw) return base;
  try {
    const v = JSON.parse(raw) as Partial<GmState>;
    if (Array.isArray(v.proposals)) {
      base.proposals = v.proposals.filter((p) =>
        p && typeof p.id === "string" && EVENT_TEMPLATES.some((t) => t.id === p.templateId))
        .slice(-30);
    }
    if (Array.isArray(v.log)) base.log = v.log.slice(-200);
    if (v.stats && typeof v.stats === "object") {
      for (const k of Object.keys(base.stats) as (keyof GmState["stats"])[]) {
        const n = v.stats[k];
        if (typeof n === "number" && Number.isFinite(n) && n >= 0) base.stats[k] = Math.floor(n);
      }
    }
  } catch { /* corrupt setting → empty state, gameplay unaffected */ }
  return base;
}
export function pruneGmState(state: GmState): GmState {
  state.proposals = state.proposals.slice(-30);
  state.log = state.log.slice(-200);
  return state;
}

// ---------------------------------------------------- dashboard analytics
export interface GmDashboardInput {
  now: number;
  accounts: { id: number; createdAt: number; lastLoginAt: number | null }[];
  heroes: { accountId: number | null; st: CharState }[];
  presence: { accountId: number; world: string; updatedAt: number }[];
  ledger: { accountId: number | null; amount: number; note: string; at: number }[];
  claims: { accountId: number; claimKey: string; kind: string; gold: number; at: number }[];
  tickets: { category: string; status: string; at: number }[];
  bossEncounters: { bossId: string; status: string; startedAt: number }[];
  customEvents: { id: string; name: string; active: boolean }[];
  quests: QuestDef[];
}
const DAY = 24 * 3600_000;
export function buildGmDashboard(input: GmDashboardInput) {
  const { now } = input;
  // Activity trend: distinct active accounts per day (ledger activity is the
  // durable record; logins/presence are point-in-time).
  const trend: { day: string; activeAccounts: number; goldEarned: number; goldSpent: number; claims: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const start = now - (i + 1) * DAY; const end = now - i * DAY;
    const inDay = (t: number) => t > start && t <= end;
    const active = new Set<number>();
    for (const l of input.ledger) if (l.accountId !== null && inDay(l.at)) active.add(l.accountId);
    trend.push({
      day: new Date(end).toISOString().slice(0, 10),
      activeAccounts: active.size,
      goldEarned: input.ledger.filter((l) => l.amount > 0 && inDay(l.at)).reduce((s, l) => s + l.amount, 0),
      goldSpent: input.ledger.filter((l) => l.amount < 0 && inDay(l.at)).reduce((s, l) => s - l.amount, 0),
      claims: input.claims.filter((c) => inDay(c.at)).length,
    });
  }
  // Quest completion problems: many active, few done = possible blocker.
  const questStats = input.quests.map((q) => {
    const active = input.heroes.filter((h) => h.st.activeQuests[q.id] !== undefined).length;
    const done = input.heroes.filter((h) => h.st.doneQuests.includes(q.id)).length;
    return { id: q.id, name: q.name, category: q.category, active, done,
      stuckRatio: active + done > 0 ? Math.round((active / (active + done)) * 100) : 0 };
  }).filter((q) => q.active > 0 || q.done > 0)
    .sort((a, b) => b.active - a.active || b.stuckRatio - a.stuckRatio);
  // Popular areas: live presence + where heroes currently stand.
  const livePresence = input.presence.filter((p) => now - p.updatedAt < 60_000);
  const popularAreas = WORLDS.map((w) => ({
    world: w.id, name: w.name,
    online: livePresence.filter((p) => p.world === w.id).length,
    heroes: input.heroes.filter((h) => h.st.world === w.id).length,
    discoveredBy: input.heroes.filter((h) => h.st.discoveredWorlds.includes(w.id)).length,
  })).sort((a, b) => b.online - a.online || b.heroes - a.heroes);
  // Boss failure: encounters that expired without a defeat.
  const bossById = new Map<string, { total: number; defeated: number; expired: number; active: number }>();
  for (const e of input.bossEncounters) {
    const row = bossById.get(e.bossId) ?? { total: 0, defeated: 0, expired: 0, active: 0 };
    row.total += 1;
    if (e.status === "defeated") row.defeated += 1;
    else if (e.status === "expired") row.expired += 1;
    else row.active += 1;
    bossById.set(e.bossId, row);
  }
  const bossFailure = [...bossById.entries()].map(([bossId, r]) => ({
    bossId, name: COOP_BOSSES.find((b) => b.id === bossId)?.name ?? bossId,
    ...r, failurePct: r.defeated + r.expired > 0
      ? Math.round((r.expired / (r.defeated + r.expired)) * 100) : null,
  })).sort((a, b) => b.total - a.total);
  // Economy anomalies (evidence only; staff decide).
  const anomalies: { signal: string; detail: string }[] = [];
  const earned24 = new Map<number, number>();
  for (const l of input.ledger) {
    if (l.accountId !== null && l.amount > 0 && now - l.at < DAY) {
      earned24.set(l.accountId, (earned24.get(l.accountId) ?? 0) + l.amount);
    }
    if (l.amount >= 5000 && now - l.at < 7 * DAY) {
      anomalies.push({ signal: "Large single credit (7d)", detail: `${l.amount} SNOW GOLD — ${l.note}` });
    }
  }
  for (const [id, amt] of earned24) {
    if (amt >= 5000) anomalies.push({ signal: "High gold inflow (24h)", detail: `Account #${id} earned ${amt} SNOW GOLD in 24h — review ledger.` });
  }
  const circulation = input.heroes.reduce((s, h) => s + h.st.gold, 0);
  const earned7 = trend.reduce((s, t) => s + t.goldEarned, 0);
  const spent7 = trend.reduce((s, t) => s + t.goldSpent, 0);
  if (earned7 > 0 && spent7 === 0) {
    anomalies.push({ signal: "No gold sinks used (7d)", detail: `${earned7} SNOW GOLD earned, 0 spent in 7 days — consider an event or cosmetic spotlight.` });
  }
  // Support trends.
  const supportByCategory = new Map<string, { total: number; open: number; last7d: number }>();
  for (const t of input.tickets) {
    const row = supportByCategory.get(t.category) ?? { total: 0, open: 0, last7d: 0 };
    row.total += 1;
    if (t.status === "open" || t.status === "in_progress") row.open += 1;
    if (now - t.at < 7 * DAY) row.last7d += 1;
    supportByCategory.set(t.category, row);
  }
  // Event participation from once-only claim rows.
  const eventParticipation = [...new Map(
    input.claims.filter((c) => c.kind.startsWith("event") || c.kind === "custom_event" || c.claimKey.startsWith("custom_event:"))
      .map((c) => [c.kind, c] as const),
  ).keys()].map((kind) => {
    const rows = input.claims.filter((c) => c.kind === kind);
    return { kind, claims: rows.length,
      participants: new Set(rows.map((r) => r.accountId)).size,
      goldPaid: rows.reduce((s, r) => s + r.gold, 0) };
  }).sort((a, b) => b.claims - a.claims);
  const customParticipation = input.customEvents.map((ev) => {
    const rows = input.claims.filter((c) => c.claimKey === `custom_event:${ev.id}`);
    return { id: ev.id, name: ev.name, active: ev.active, claims: rows.length,
      participants: new Set(rows.map((r) => r.accountId)).size };
  });
  // Recommendations: deterministic rules over the real metrics above.
  const recommendations: { title: string; detail: string; severity: "info" | "watch" | "act" }[] = [];
  const stuck = questStats.find((q) => q.active >= 2 && q.stuckRatio >= 70);
  if (stuck) recommendations.push({ title: `Quest may be blocking players: ${stuck.name}`,
    detail: `${stuck.active} hero(es) have it active vs ${stuck.done} done (${stuck.stuckRatio}% unfinished). Check its objective hint and region gate.`, severity: "watch" });
  const failingBoss = bossFailure.find((b) => (b.failurePct ?? 0) >= 60 && b.total >= 2);
  if (failingBoss) recommendations.push({ title: `Boss often expires undefeated: ${failingBoss.name}`,
    detail: `${failingBoss.expired} expired vs ${failingBoss.defeated} defeated (${failingBoss.failurePct}% failure). Consider announcing it at peak hours or easing via world difficulty config.`, severity: "watch" });
  const quietWorld = popularAreas.find((w) => w.discoveredBy === 0 && input.heroes.length > 0);
  if (quietWorld) recommendations.push({ title: `Undiscovered world: ${quietWorld.name}`,
    detail: "No hero has discovered it yet. A quest hint, announcement or event there could open it up.", severity: "info" });
  const openTickets = input.tickets.filter((t) => t.status === "open" || t.status === "in_progress").length;
  if (openTickets >= 5) recommendations.push({ title: "Support queue growing",
    detail: `${openTickets} open ticket(s). Triage by priority in Admin → Beta & Support.`, severity: "act" });
  if (anomalies.length > 0) recommendations.push({ title: "Economy anomalies need review",
    detail: `${anomalies.length} signal(s) listed below with evidence. No balances were changed automatically.`, severity: "watch" });
  const recentParticipants = new Set(input.claims
    .filter((c) => now - c.at < 14 * DAY && (c.kind.startsWith("event") || c.claimKey.startsWith("custom_event:")))
    .map((c) => c.accountId)).size;
  if (input.accounts.length > 0 && recentParticipants === 0) {
    recommendations.push({ title: "No event participation in 14 days",
      detail: "Generate an event proposal below — difficulty auto-eases when participation is zero, and a human approves before anything goes live.", severity: "info" });
  }
  if (recommendations.length === 0) {
    recommendations.push({ title: "Kingdom looks healthy",
      detail: "No stuck quests, failing bosses, support backlog or economy anomalies in the current records.", severity: "info" });
  }
  return {
    generatedAt: new Date(now).toISOString(),
    totals: {
      accounts: input.accounts.length, heroes: input.heroes.length,
      onlineNow: livePresence.length, circulation,
      questsDone: input.heroes.reduce((s, h) => s + h.st.doneQuests.length, 0),
      openTickets,
    },
    activityTrend: trend,
    questProblems: questStats.slice(0, 8),
    popularAreas,
    bossFailure,
    economy: { circulation, earned7d: earned7, spent7d: spent7, anomalies: anomalies.slice(0, 10) },
    supportTrends: [...supportByCategory.entries()]
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.open - a.open || b.total - a.total),
    eventParticipation, customParticipation,
    recommendations,
  };
}
export type GmDashboard = ReturnType<typeof buildGmDashboard>;
