import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, getSessionToken, setSessionToken } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { WorldCanvas, type GraphicsQuality } from "./WorldCanvas";
import { CatalogIcon, Coin, Icon, PetIcon, SkillIcon, type IconName } from "./icons";
import {
HAIRS, OUTFITS, PETS, RARITY_COLOR, SKILLS, isBlocked, zoneAt,
levelForXp, xpForLevel, type CharState, type CommunityGoalState, type CoopBossDef, type GameState, type MpState, type PlayerSummary, type TierDef,
} from "./types";

const FIELDS = actionFields<typeof Actions>();
const STAFF_ROLES = ["super_admin", "game_admin", "moderator", "economy_manager", "event_manager", "support_agent", "admin"];
const isStaff = (role: string | undefined | null) => !!role && STAFF_ROLES.includes(role);

export type Panel = "bag" | "quests" | "skills" | "craft" | "shop" | "events" | "map" | "chat" | "people" | "leaders" | "admin" | "more" | "workshop" | "arena"
  | "character" | "equipment" | "dungeon" | "boss" | "guild" | "friends" | "market" | "cosmetics" | "achievements" | "settings" | "plus"
  | "growth" | "community" | "expansion" | "gamemaster" | "ecosystem" | null;
export interface AdminData {
  earned: number; spent: number; transactions: number; backup?: unknown; financial?: unknown;
  // Phase 7 command-center sections (permission-filtered on the server)
  [key: string]: unknown;
  config?: { feePct: number; rewardPct: number; npcPct: number };
  analytics?: {
    dau: number; wau: number; mau: number; accounts: number; heroes: number;
    retention7dPct: number | null; retentionCohort: number; questCompletions: number;
    eventParticipation: Record<string, number>; goldEarned7d: number; goldSpent7d: number;
    circulation: number; averageBalance: number; medianBalance: number; inflation7dPct: number;
    marketVolume: number; marketFees: number; marketSales: number;
    cosmeticPurchases: number; cosmeticSalesGold: number; realMoneyRevenue: number;
  };
  suspicious?: { accountId: number | null; signal: string; detail: string }[];
  sponsorships?: { id: number; brand: string; contact: string; status: string; valueNote: string; notes: string; startsAt: string | null; endsAt: string | null; createdAt: string }[];
  purchases?: { id: number; accountId: number; cosmeticId: string; priceGold: number; status: string; at: string }[];
  marketTransactions?: { id: number; sellerId: number; buyerId: number; itemId: string; qty: number; price: number; fee: number; status: string; at: string }[];
  ledger: { id: number; kind: string; amount: number; note: string; balanceAfter: number | null; at: string }[];
  audit: { id: number; action: string; detail: string; at: string }[];
  players: { accountId: number; username: string; role: string; disabled: boolean; hero: string | null; gold: number | null; totalLevel: number | null; quests: number | null; createdAt: string; lastLoginAt: string | null }[];
}
export interface RunResult { ok: boolean; message: string; state: unknown; sessionToken?: string | null; recoveryCode?: string | null; mp?: unknown; gm?: unknown }
export type RunFn = (p: Promise<RunResult>) => Promise<RunResult | null>;

interface Toast { id: number; text: string; ok: boolean }
let toastId = 0;

const PANEL_TITLES: Record<string, string> = {
  bag: "Backpack", quests: "Quest Journal", skills: "Skills", character: "Character",
  equipment: "Equipment", dungeon: "Royal Dungeon", boss: "Boss Encounters",
  guild: "Guild", friends: "Friends & Party", market: "Marketplace",
  cosmetics: "Cosmetic Collection", achievements: "Achievements", settings: "Settings",
  workshop: "Santa's Workshop", arena: "Christmas Arena",
  craft: "Crafting & Cooking", shop: "Shop · Bank · Market", events: "Seasonal Events",
  map: "World Map — Fourteen Worlds", chat: "Kingdom Chat", people: "People & Social",
  leaders: "Leaderboards", admin: "Admin Command Center", more: "Kingdom Menu",
  plus: "Kingdom Plus · Guide, Membership & Season Pass",
  growth: "Invite & Rewards", community: "Community Hub",
  expansion: "Kingdom 2.0 — Classes, Dungeons & Endgame",
  gamemaster: "Game Master — Assistant, NPCs & Support",
  ecosystem: "Ecosystem — Portal, Guilds, Creators, Market & Sponsors",
};
const PANEL_ICONS: Record<string, IconName> = {
  bag: "bag", quests: "scroll", skills: "chart", character: "user", equipment: "shield",
  dungeon: "key", boss: "dragon", guild: "castle", friends: "people", market: "scale",
  cosmetics: "bow", achievements: "medal", settings: "gear", workshop: "hammer",
  arena: "snowball", craft: "hammer", shop: "shop", events: "tree", map: "map",
  chat: "chat", people: "people", leaders: "trophy", admin: "wrench", more: "menu",
  growth: "gift", community: "globe", plus: "crown", expansion: "sparkle",
  gamemaster: "sparkle", ecosystem: "globe",
};

export function App() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}), refetchInterval: 12000 });
  const [panel, setPanel] = useState<Panel>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [target, setTarget] = useState<{ x: number; y: number } | null>(null);
  const [snowOn, setSnowOnState] = useState(() => { try { return localStorage.getItem("ck-snow") !== "off"; } catch { return true; } });
  const [soundOn, setSoundOnState] = useState(() => { try { return localStorage.getItem("ck-sound") !== "off"; } catch { return true; } });
  const setSnowOn = useCallback((b: boolean) => { setSnowOnState(b); try { localStorage.setItem("ck-snow", b ? "on" : "off"); } catch { /* session only */ } }, []);
  const setSoundOn = useCallback((b: boolean) => { setSoundOnState(b); try { localStorage.setItem("ck-sound", b ? "on" : "off"); } catch { /* session only */ } }, []);
  const [enteredFor, setEnteredFor] = useState<string | null>(() => {
    try { return sessionStorage.getItem("ck-entered-for"); } catch { return null; }
  });
  const [pinnedQuests, setPinnedQuests] = useState<string[]>(() => {
    try { const v = JSON.parse(localStorage.getItem("ck-pinned-quests") ?? "[]") as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
  });
  const togglePin = useCallback((questId: string) => {
    setPinnedQuests((prev) => {
      const next = prev.includes(questId) ? prev.filter((q) => q !== questId) : [...prev, questId];
      try { localStorage.setItem("ck-pinned-quests", JSON.stringify(next)); } catch { /* session only */ }
      return next;
    });
  }, []);
  const [trackerOpen, setTrackerOpen] = useState(true);
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [quality, setQualityState] = useState<GraphicsQuality>(() => {
    try {
      const saved = localStorage.getItem("ck-graphics-quality");
      if (saved === "high" || saved === "balanced" || saved === "low") return saved;
    } catch { /* storage unavailable */ }
    const nav = navigator as Navigator & { deviceMemory?: number };
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "low";
    if ((nav.deviceMemory ?? 8) <= 2 || (navigator.hardwareConcurrency ?? 8) <= 2) return "low";
    if ((nav.deviceMemory ?? 8) <= 4 || window.innerWidth < 480) return "balanced";
    return "high";
  });
  const setQuality = useCallback((q: GraphicsQuality) => {
    setQualityState(q);
    try { localStorage.setItem("ck-graphics-quality", q); } catch { /* session only */ }
  }, []);
  const [admin, setAdmin] = useState<AdminData | null>(null);
  const pendingRef = useRef<(() => void) | null>(null);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  const state = (query.data?.state ?? null) as GameState | null;
  const ch = state?.character ?? null;
  const entered = !!state?.account && enteredFor === state.account.username;
  useEffect(() => {
    if (state && !state.account && enteredFor) {
      setEnteredFor(null);
      try { sessionStorage.removeItem("ck-entered-for"); } catch { /* ignore */ }
    }
    // A saved session the server no longer accepts (expired/revoked) is
    // dead weight: clear it so opening the game goes straight to the
    // landing/login screen instead of resending a stale token forever.
    if (state && !state.account && getSessionToken()) setSessionToken(null);
  }, [state, enteredFor]);
  const enterKingdom = useCallback((username: string) => {
    setEnteredFor(username);
    try { sessionStorage.setItem("ck-entered-for", username); } catch { /* session only */ }
  }, []);
  const backToCharacterSelect = useCallback(() => {
    setEnteredFor(null); setPanel(null);
    try { sessionStorage.removeItem("ck-entered-for"); } catch { /* ignore */ }
  }, []);
  const [mp, setMp] = useState<MpState | null>(null);
  const [pmTarget, setPmTarget] = useState<PlayerSummary | null>(null);
  const clientIdRef = useRef(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID() : `client-${Date.now()}-${Math.random()}`);
  const forceRef = useRef(false);
  const targetRef = useRef<{ x: number; y: number } | null>(null);
  targetRef.current = target;
  const chRef = useRef(ch);
  chRef.current = ch;

  // Multiplayer heartbeat sync (~2s): publishes position/animation, pulls
  // live presence/chat/social/boss state. Auto-reconnects via refetch retry.
  const mpQuery = useQuery({
    queryKey: ["mp"],
    enabled: !!ch && entered,
    refetchInterval: 2000,
    retry: 3,
    queryFn: async () => {
      const cur = chRef.current;
      const tgt = targetRef.current;
      const moving = !!(cur && tgt && Math.hypot(tgt.x - cur.x, tgt.y - cur.y) > 0.05);
      const r = await api.sync({
        clientId: clientIdRef.current,
        x: tgt?.x ?? cur?.x, y: tgt?.y ?? cur?.y,
        anim: cur?.battle ? "battle" : moving ? "walk" : "idle",
        force: forceRef.current,
      });
      const data = (r.mp ?? null) as MpState | null;
      if (data) setMp(data);
      return data;
    },
  });
  useEffect(() => {
    const onUnload = () => {
      void api.disconnect({ clientId: clientIdRef.current }).catch(() => {});
    };
    window.addEventListener("pagehide", onUnload);
    return () => window.removeEventListener("pagehide", onUnload);
  }, []);

  const toast = useCallback((text: string, ok = true) => {
    if (!text) return;
    const id = ++toastId;
    setToasts((t) => [...t.slice(-2), { id, text, ok }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
    if (soundRef.current) beep(ok);
  }, []);

  const runInFlight = useRef(new WeakMap<Promise<RunResult>, Promise<RunResult | null>>());
  const run: RunFn = useCallback((p) => {
    // Audit Fix Batch 1: double-taps coalesce in api.ts to one promise;
    // handle that promise once so toasts/state updates never duplicate.
    const existing = runInFlight.current.get(p);
    if (existing) return existing;
    const handled = (async (): Promise<RunResult | null> => {
    try {
      const r = await p;
      if (r.sessionToken) setSessionToken(r.sessionToken);
      if (r.state) queryClient.setQueryData(["state"], { ok: true, message: "", state: r.state });
      if (r.mp) setMp(r.mp as MpState);
      void queryClient.invalidateQueries({ queryKey: ["mp"] });
      toast(r.message, r.ok);
      return r;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong.", false);
      return null;
    }
    })();
    runInFlight.current.set(p, handled);
    return handled;
  }, [queryClient, toast]);

  const lastNotice = useRef<string>("");
  useEffect(() => {
    if (mp?.notice && mp.notice !== lastNotice.current) {
      lastNotice.current = mp.notice;
      toast(mp.notice);
      void queryClient.invalidateQueries({ queryKey: ["state"] });
    }
  }, [mp?.notice, toast, queryClient]);

  const lastWorld = useRef<string>("");
  useEffect(() => {
    if (ch && lastWorld.current !== ch.world) {
      lastWorld.current = ch.world;
      setTarget({ x: ch.x, y: ch.y });
    }
  }, [ch]);

  const moveSave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const goTo = useCallback((x: number, y: number, pending?: () => void) => {
    let tx = x, ty = y;
    const worldId = (queryClient.getQueryData(["state"]) as { state?: GameState } | undefined)?.state?.character?.world;
    if (worldId && isBlocked(worldId, tx, ty)) {
      ty = Math.min(13, ty + 1);
      if (isBlocked(worldId, tx, ty)) tx = Math.max(0, tx - 1);
    }
    setTarget({ x: tx, y: ty });
    pendingRef.current = pending ?? null;
    if (moveSave.current) clearTimeout(moveSave.current);
    moveSave.current = setTimeout(() => {
      void api.move({ x: tx, y: ty }).then((r) => {
        if (r.state) queryClient.setQueryData(["state"], { ok: true, message: "", state: r.state });
        if (r.message) toast(r.message, r.ok);
        if (!r.ok) void queryClient.invalidateQueries({ queryKey: ["state"] });
      }).catch(() => {});
    }, 600);
  }, [queryClient, toast]);

  const onArrive = useCallback(() => {
    const fn = pendingRef.current;
    pendingRef.current = null;
    if (fn) fn();
  }, []);

  const onTileClick = useCallback((x: number, y: number) => {
    if (!state || !ch) return;
    const cat = state.catalog;
    const near = <T extends { x: number; y: number }>(list: T[]) =>
      list.filter((o) => Math.abs(o.x - x) <= 1 && Math.abs(o.y - y) <= 1)
        .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    const node = near(cat.nodes.filter((n) => n.world === ch.world));
    const monster = near(cat.monsters.filter((m) => m.world === ch.world));
    const npc = near(cat.npcs.filter((n) => n.world === ch.world));
    if (monster && (!node || Math.hypot(monster.x - x, monster.y - y) <= Math.hypot(node.x - x, node.y - y))) {
      goTo(monster.x, Math.min(13, monster.y + 1), () => void run(api.startBattle({ monsterId: monster.id })));
    } else if (node) {
      goTo(node.x, Math.min(13, node.y + 1), () => void run(api.gather({ nodeId: node.id })));
    } else if (npc) {
      goTo(npc.x, Math.min(13, npc.y + 1), () => {
        toast(`${npc.name}: ${npc.line}`);
        try { localStorage.setItem("ck-gm-npc", npc.id); } catch { /* session only */ }
        if (["merchant", "banker", "smith"].includes(npc.id)) setPanel("shop");
        else if (["santa", "questmaster"].includes(npc.id)) setPanel("quests");
        else if (npc.id === "elf") setPanel("craft");
        else if (["delivery_chief", "project_elf"].includes(npc.id)) setPanel("workshop");
        else if (["arena_ref", "trial_keeper"].includes(npc.id)) setPanel("arena");
        else if (npc.id === "guildmaster") setPanel("guild");
        else if (npc.id === "festival_host") setPanel("events");
        else if (npc.id === "innkeeper") setPanel("bag");
        else if (npc.id === "dungeon_keeper") setPanel("dungeon");
        else if (["queen", "ranger", "foreman", "miner"].includes(npc.id)) setPanel("boss");
        else setPanel("gamemaster");
      });
    } else {
      goTo(x, y);
    }
  }, [state, ch, goTo, run, toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!ch || !entered) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === "escape") { setPanel(null); return; }
      const shortcuts: Record<string, Panel> = {
        b: "bag", i: "bag", c: "character", e: "equipment", k: "skills", q: "quests",
        m: "map", g: "guild", f: "friends", p: "people", t: "chat", l: "leaders",
        j: "achievements", u: "dungeon", y: "boss", v: "plus",
        r: "growth", n: "community", x: "expansion", h: "gamemaster", o: "ecosystem",
      };
      if (shortcuts[k]) { e.preventDefault(); setPanel(panel === shortcuts[k] ? null : shortcuts[k]); return; }
      if (k === "1" || k === "2" || k === "3" || k === "4") {
        e.preventDefault();
        if (k === "1" && ch.battle) void run(api.attack({}));
        else if (k === "2") {
          const food = Object.keys(ch.inventory)
            .filter((i) => state?.catalog.items[i]?.heal)
            .sort((a, b) => (state?.catalog.items[b]?.heal ?? 0) - (state?.catalog.items[a]?.heal ?? 0))[0];
          if (food) void run(api.useItem({ item: food }));
          else toast("No food in your bag — cook or buy some first.", false);
        } else if (k === "3" && ch.lastDaily !== new Date().toISOString().slice(0, 10)) void run(api.dailyClaim({}));
        else if (k === "4" && ch.world === "village") void run(api.heal({}));
        return;
      }
      if (panel) return;
      const cur = target ?? { x: ch.x, y: ch.y };
      const d: Record<string, [number, number]> = {
        w: [-1, -1], arrowup: [-1, -1], s: [1, 1], arrowdown: [1, 1],
        a: [-1, 1], arrowleft: [-1, 1], d: [1, -1], arrowright: [1, -1],
      };
      const step = d[k];
      if (step) {
        e.preventDefault();
        goTo(Math.max(0, Math.min(13, cur.x + step[0])), Math.max(0, Math.min(13, cur.y + step[1])));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ch, entered, panel, target, goTo, run, state, toast]);

  if (query.isPending) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-[#071a24] text-white">
        <span className="ck-loading-star text-amber-300" aria-hidden><Icon name="star" size={52} /></span>
        <p className="ck-gold-text font-serif text-2xl font-black">Christmas Kingdom</p>
        <p className="text-sm font-semibold tracking-[0.3em] text-emerald-100/80">ETERNAL WINTER</p>
        <p className="text-sm text-white/70">Raising the aurora… first load can take a few seconds on slower connections.</p>
      </div>
    );
  }
  if (query.error || !state) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-[#071a24] p-6 text-center text-white">
        <p className="ck-gold-text font-serif text-2xl font-black">Christmas Kingdom</p>
        <p className="max-w-sm text-sm text-white/80">
          Could not load the kingdom{query.error instanceof Error ? `: ${query.error.message}` : ""}.
          Your hero is saved on the server — retrying loses nothing.
        </p>
        <button className="ck-btn-primary rounded-full px-6 py-2.5 font-semibold" onClick={() => void query.refetch()}>Retry</button>
        <button
          className="rounded-full border border-amber-300/50 px-5 py-2 text-sm font-semibold text-amber-100"
          onClick={() => {
            setSessionToken(null);
            try { sessionStorage.removeItem("ck-entered-for"); } catch { /* ignore */ }
            void query.refetch();
          }}
        >
          Clear saved session &amp; retry
        </button>
      </div>
    );
  }
  if (!state.account) return <LoggedOutScreen state={state} />;
  if (!ch) return <CreateCharacter state={state} run={run} />;
  if (!entered) return (
    <CharacterSelect state={state} ch={ch} run={run} snowOn={snowOn} quality={quality}
      onEnter={() => enterKingdom(state.account?.username ?? "")} />
  );

  const cat = state.catalog;
  const world = cat.worlds.find((w) => w.id === ch.world);
  const totalXp = SKILLS.reduce((s, k) => s + (ch.skills[k] ?? 0), 0);
  const totalLevel = SKILLS.reduce((s, k) => s + levelForXp(ch.skills[k] ?? 0), 0);
  const today = new Date().toISOString().slice(0, 10);
  const dailyReady = ch.lastDaily !== today;
  const battleMonster = ch.battle ? cat.monsters.find((m) => m.id === ch.battle?.monsterId) : undefined;
  const displayState: GameState = mp ? {
    ...state,
    others: mp.players.filter((p) => !p.isYou).map((p) => ({
      accountId: p.accountId, name: p.name, world: p.world, x: p.x, y: p.y, anim: p.anim,
      outfit: p.outfit, hair: p.hair, pet: p.pet, equipment: p.equipment,
      totalLevel: p.totalLevel, combatLevel: p.combatLevel, guild: p.guild, online: p.online,
    })),
  } : state;
  const pendingSocial = (mp?.friendRequests.length ?? 0) + (mp?.partyInvites.length ?? 0)
    + (mp?.guildInvites.length ?? 0);
  const heroZone = zoneAt(cat.zones, ch.world, target?.x ?? ch.x, target?.y ?? ch.y);
  const onlineHere = (mp?.players ?? []).filter((pl) => pl.online && pl.world === ch.world).length;
  const trackedQuests = Object.entries(ch.activeQuests)
    .map(([id, base]) => ({ def: cat.quests.find((q) => q.id === id), base }))
    .filter((t): t is { def: NonNullable<typeof t.def>; base: number } => !!t.def)
    .sort((a, b) => Number(pinnedQuests.includes(b.def.id)) - Number(pinnedQuests.includes(a.def.id)))
    .slice(0, 3);
  const closestSkill = SKILLS.map((sk) => {
    const xp = ch.skills[sk] ?? 0; const lvl = levelForXp(xp);
    const cur = xpForLevel(lvl); const next = xpForLevel(lvl + 1);
    return { skill: sk, lvl, xp, frac: lvl >= 50 ? 1 : (xp - cur) / Math.max(1, next - cur), toNext: Math.max(0, next - xp) };
  }).sort((a, b) => b.frac - a.frac)[0];
  const bestFood = Object.keys(ch.inventory)
    .filter((i) => cat.items[i]?.heal)
    .sort((a, b) => (cat.items[b]?.heal ?? 0) - (cat.items[a]?.heal ?? 0))[0];
  const activeBossHere = (mp?.bosses ?? []).find((b) => b.world === ch.world && b.status === "active")
    ?? (mp?.boss?.world === ch.world && mp.boss.status === "active" ? mp.boss : null);
  const guildName = mp?.guild?.name ?? null;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#071a24] text-white">
      {/* ===== Top bar: portrait frame, bars, XP, gold, announcements ===== */}
      <header className="z-20 px-2.5 pb-1 pt-safe sm:px-4">
        <div className="flex items-start gap-2.5 pt-2 sm:gap-4">
          <button aria-label={`Open character profile for ${ch.name}`} onClick={() => setPanel("character")}
            className="ck-portrait relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white sm:h-16 sm:w-16"
            style={{ background: `linear-gradient(160deg, ${OUTFITS[ch.outfit] ?? "#d63a2f"}, #0b2e2a 130%)` }}>
            <PetIcon pet={ch.pet} size={34} />
            <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-amber-100/80 bg-gradient-to-b from-[#ffe9a8] to-[#d99a16] px-1.5 py-px text-[10px] font-black text-[#3a2403] shadow">
              Lv {totalLevel}
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="ck-gold-text truncate font-serif text-lg font-black leading-tight sm:text-xl">{ch.name}</span>
              {state.commercial?.membership.active && (
                <button aria-label="Kingdom Member — open Kingdom Plus" onClick={() => setPanel("plus")}
                  className="flex shrink-0 items-center gap-1 rounded-full border border-amber-300/60 bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-200">
                  <Icon name="crown" size={11} /> MEMBER
                </button>
              )}
              {guildName && <span className="hidden items-center gap-1 text-xs font-bold text-sky-200 sm:flex"><Icon name="castle" size={13} /> {guildName}</span>}
              <span className="hidden text-xs text-emerald-100/80 md:inline">
                Combat Lv {levelForXp(ch.skills.combat ?? 0)} · {totalXp.toLocaleString()} total XP
              </span>
            </div>
            <div className="mt-1 flex max-w-xl items-center gap-1.5">
              <Icon name="heart" size={14} className="shrink-0 text-rose-300" />
              <div className="ck-hud-bar relative h-3.5 min-w-20 flex-1 overflow-hidden rounded-full bg-black/60" role="progressbar" aria-label="Health" aria-valuenow={ch.hp} aria-valuemax={ch.maxHp}>
                <div className="h-full rounded-full bg-gradient-to-r from-red-600 via-rose-500 to-rose-300 transition-all" style={{ width: `${Math.max(0, Math.min(100, (ch.hp / ch.maxHp) * 100))}%` }} />
                <span className="absolute inset-0 flex items-center justify-center text-[10px] font-black drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{ch.hp} / {ch.maxHp}</span>
              </div>
              <Icon name="bolt" size={14} className="shrink-0 text-amber-300" />
              <div className="ck-hud-bar relative h-3.5 w-20 overflow-hidden rounded-full bg-black/60 sm:w-28" role="progressbar" aria-label="Energy" aria-valuenow={ch.energy} aria-valuemax={ch.maxEnergy}>
                <div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all" style={{ width: `${Math.max(0, Math.min(100, (ch.energy / ch.maxEnergy) * 100))}%` }} />
                <span className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-amber-950">{ch.energy}</span>
              </div>
              <span className="hidden text-[11px] font-semibold text-amber-100/80 lg:inline">Energy</span>
            </div>
            {closestSkill && (
              <div className="mt-1 flex max-w-xl items-center gap-1.5" title={`${closestSkill.skill} level ${closestSkill.lvl}: ${closestSkill.toNext} XP to level ${closestSkill.lvl + 1}`}>
                <Icon name="star" size={13} className="shrink-0 text-amber-300" />
                <div className="ck-hud-bar h-2 min-w-20 flex-1 overflow-hidden rounded-full bg-black/60" role="progressbar"
                  aria-label={`${closestSkill.skill} XP progress to level ${closestSkill.lvl + 1}`}
                  aria-valuenow={Math.round(closestSkill.frac * 100)} aria-valuemax={100}>
                  <div className="ck-xp-shimmer h-full rounded-full bg-gradient-to-r from-[#d99a16] via-[#f2b63c] to-[#ffe9a8] transition-all" style={{ width: `${Math.round(closestSkill.frac * 100)}%` }} />
                </div>
                <span className="hidden text-[11px] font-semibold capitalize text-amber-100/85 sm:inline">
                  {closestSkill.skill} Lv {closestSkill.lvl} · {closestSkill.toNext} XP to Lv {closestSkill.lvl + 1}
                </span>
              </div>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <button aria-label={`SNOW GOLD balance ${ch.gold}. Open marketplace`} onClick={() => setPanel("market")}
              className="ck-chip flex items-center gap-1.5 rounded-full py-1 pl-1.5 pr-3 text-sm font-black text-amber-300">
              <Coin size={18} /> {ch.gold.toLocaleString()}
              <span className="hidden text-[10px] font-bold tracking-wide text-amber-100/80 sm:inline">SNOW GOLD</span>
            </button>
            <button aria-label="Open people panel — online players, friends, party and guild"
              onClick={() => setPanel("people")}
              className="ck-chip flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold text-emerald-200">
              <span className="ck-pulse-dot h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
              {mp ? `${mp.onlineCount} online` : "connecting…"}
              {pendingSocial > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-black text-black">{pendingSocial} invite{pendingSocial > 1 ? "s" : ""}</span>}
            </button>
            <span className="hidden items-center gap-1 text-xs text-emerald-100/90 sm:flex">
              <Icon name="pin" size={13} className="text-amber-300" /> {world?.name}{heroZone ? ` · ${heroZone.name}` : ""}
            </span>
          </div>
        </div>
        {(state.phase8?.announcement || state.growth?.announcements[0] || state.phase7?.maintenance || mp?.duplicate || (mpQuery.isError && !mp?.duplicate)) && (
          <div className="ck-announce mx-auto mt-1.5 flex max-w-3xl flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border border-amber-300/40 bg-[#0b2e2a]/90 px-4 py-1.5 text-center text-[13px] font-bold text-emerald-50 shadow-lg" role="status">
            {mp?.duplicate ? (
              <>
                <span className="flex items-center gap-1.5"><Icon name="warn" size={15} className="text-amber-300" /> This account is already playing in another tab or device.</span>
                <button className="rounded-full bg-amber-400 px-3 py-0.5 text-xs font-black text-amber-950"
                  onClick={() => { forceRef.current = true; void mpQuery.refetch(); }}>Play here instead</button>
              </>
            ) : mpQuery.isError ? (
              <span className="flex items-center gap-1.5"><Icon name="warn" size={15} className="text-red-300" /> Connection lost — reconnecting automatically. Your hero is saved on the server.</span>
            ) : (
              <span className="flex items-center gap-1.5">
                <Icon name="bell" size={15} className="shrink-0 text-amber-300" />
                {state.phase7?.maintenance ? state.phase7.maintenanceMessage
                  : state.phase8?.announcement
                  || (state.growth?.announcements[0]
                    ? `${state.growth.announcements[0].title} — ${state.growth.announcements[0].body}` : "")}
              </span>
            )}
          </div>
        )}
      </header>

      <main className="relative min-h-0 flex-1">
        <WorldCanvas state={displayState} character={ch} target={target ?? { x: ch.x, y: ch.y }}
          snowOn={snowOn} quality={quality}
          bossFx={activeBossHere ? { world: activeBossHere.world, hp: activeBossHere.hp, maxHp: activeBossHere.maxHp, name: activeBossHere.name } : null}
          onTileClick={onTileClick} onArrive={onArrive} />

        {/* ===== Left: quest tracker, objectives, party frames ===== */}
        <div className="pointer-events-none absolute left-2.5 top-2 flex w-[min(270px,62vw)] flex-col gap-2 sm:left-3">
          <div className="ck-chip pointer-events-auto rounded-2xl p-2.5">
            <div className="flex items-center justify-between gap-2">
              <button className="flex items-center gap-1.5 text-xs font-black tracking-wide text-amber-300"
                onClick={() => setPanel("quests")} aria-label="Open quest journal">
                <Icon name="scroll" size={15} /> QUEST TRACKER
              </button>
              <button aria-label={trackerOpen ? "Collapse quest tracker" : "Expand quest tracker"} aria-expanded={trackerOpen}
                onClick={() => setTrackerOpen(!trackerOpen)} className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-black">
                {trackerOpen ? "–" : "+"}
              </button>
            </div>
            {trackerOpen && (trackedQuests.length > 0 ? trackedQuests.map(({ def, base }) => {
              const progress = Math.max(0, Math.min(def.target, (ch.counters[def.counter] ?? 0) - base));
              return (
                <button key={def.id} className="mt-2 block w-full rounded-xl bg-black/25 px-2.5 py-2 text-left"
                  onClick={() => setPanel("quests")} aria-label={`Tracked quest: ${def.name}, ${progress} of ${def.target}`}>
                  <span className="flex items-center justify-between gap-2 text-xs font-bold text-white">
                    <span className="truncate">{pinnedQuests.includes(def.id) ? "Pinned · " : ""}{def.name}</span>
                    <span className="shrink-0 text-amber-200">{progress}/{def.target}</span>
                  </span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-black/60">
                    <span className="block h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-300" style={{ width: `${Math.round((progress / Math.max(1, def.target)) * 100)}%` }} />
                  </span>
                  <span className="mt-1 line-clamp-2 block text-[11px] leading-snug text-white/75">{def.desc}</span>
                </button>
              );
            }) : (
              <button className="mt-2 block w-full rounded-xl bg-black/25 px-2.5 py-2 text-left text-xs text-white/80"
                onClick={() => setPanel("quests")}>
                No active quests. Open the journal to accept one from Santa or the quest board.
              </button>
            ))}
          </div>

          {dailyReady && (
            <button className="ck-btn-primary pointer-events-auto flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-black"
              onClick={() => void run(api.dailyClaim({}))}>
              <Icon name="gift" size={17} /> Claim daily gift{ch.dailyStreak > 0 ? ` · streak ${ch.dailyStreak}` : ""}
            </button>
          )}
          {state.commercial && !state.commercial.onboarding.complete && state.commercial.onboarding.next && (
            <button className="ck-chip pointer-events-auto rounded-2xl px-3 py-2 text-left text-xs"
              onClick={() => setPanel("plus")}
              aria-label={`Tutorial next step: ${state.commercial.onboarding.next.title}. Open Kingdom Plus guide`}>
              <span className="flex items-center gap-1.5 font-black text-amber-300">
                <Icon name="target" size={15} /> NEXT GOAL · {state.commercial.onboarding.doneCount}/{state.commercial.onboarding.total}
              </span>
              <span className="mt-0.5 block font-bold text-white">{state.commercial.onboarding.next.title}</span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-black/60">
                <span className="block h-full bg-gradient-to-r from-amber-500 to-amber-300"
                  style={{ width: `${Math.round((state.commercial.onboarding.doneCount / Math.max(1, state.commercial.onboarding.total)) * 100)}%` }} />
              </span>
            </button>
          )}
          {state.commercial?.onboarding.complete && state.commercial.goals.nextUnlocks[0] && (
            <button className="ck-chip pointer-events-auto hidden rounded-2xl px-3 py-2 text-left text-xs sm:block"
              onClick={() => setPanel("quests")}
              aria-label={`Next unlock: ${state.commercial.goals.nextUnlocks[0].label}, ${state.commercial.goals.nextUnlocks[0].detail}`}>
              <span className="flex items-center gap-1.5 font-black text-sky-200"><Icon name="compass" size={15} /> NEXT UNLOCK</span>
              <span className="mt-0.5 block text-white/85">{state.commercial.goals.nextUnlocks[0].label} · {state.commercial.goals.nextUnlocks[0].detail}</span>
            </button>
          )}
          {(ch.inventory.lost_present ?? 0) > 0 && ch.world === "village" && (
            <button className="pointer-events-auto flex items-center justify-center gap-2 rounded-full border border-emerald-200/50 bg-gradient-to-b from-[#22a35a] to-[#14532d] px-4 py-2 text-sm font-black shadow-lg"
              onClick={() => void run(api.eventAction({ action: "deliver_present" }))}>
              <Icon name="gift" size={17} /> Deliver present to Santa ({ch.inventory.lost_present})
            </button>
          )}
          {ch.delivery && (
            <button className="ck-chip pointer-events-auto rounded-2xl px-3 py-2 text-left text-xs"
              onClick={() => setPanel("workshop")} aria-label="Open delivery mission">
              <span className="flex items-center gap-1.5 font-black text-amber-300"><Icon name="sleigh" size={15} /> DELIVERY</span>
              <span className="mt-0.5 block text-white/85">
                {ch.delivery.qty}× {cat.items[ch.delivery.item]?.name} to {cat.worlds.find((w) => w.id === ch.delivery?.destWorld)?.name} · {ch.delivery.reward} SNOW GOLD
              </span>
            </button>
          )}
          {ch.dungeon && (
            <button className="ck-chip pointer-events-auto rounded-2xl px-3 py-2 text-left text-xs"
              onClick={() => setPanel("dungeon")} aria-label="Open dungeon panel">
              <span className="flex items-center gap-1.5 font-black text-sky-200"><Icon name="key" size={15} /> DUNGEON IN PROGRESS</span>
              <span className="mt-0.5 block text-white/85">Stage {ch.dungeon.stage + 1} of {cat.dungeonStages.length} — continue in the Ice Kingdom.</span>
            </button>
          )}

          {mp?.party && (
            <div className="ck-chip pointer-events-auto rounded-2xl p-2.5" aria-label="Party members">
              <p className="flex items-center gap-1.5 text-xs font-black tracking-wide text-emerald-200">
                <Icon name="tree" size={15} /> PARTY
              </p>
              <div className="mt-1.5 flex flex-col gap-1.5">
                {mp.party.members.map((m) => (
                  <div key={m.accountId} className="rounded-xl bg-black/25 px-2.5 py-1.5">
                    <p className="flex items-center justify-between gap-2 text-[11px] font-bold">
                      <span className="flex min-w-0 items-center gap-1 truncate">
                        {m.leader && <Icon name="crown" size={12} className="shrink-0 text-amber-300" />}
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${m.online ? "bg-emerald-400" : "bg-white/35"}`} aria-hidden />
                        <span className="truncate">{m.name}</span>
                      </span>
                      <span className="shrink-0 text-white/70">Lv {m.totalLevel}</span>
                    </p>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/60" role="progressbar" aria-label={`${m.name} health`} aria-valuenow={m.hp} aria-valuemax={m.maxHp}>
                      <div className="h-full bg-gradient-to-r from-red-500 to-rose-300" style={{ width: `${Math.max(0, Math.min(100, (m.hp / Math.max(1, m.maxHp)) * 100))}%` }} />
                    </div>
                    <p className="mt-0.5 text-[10px] text-white/60">{m.hp}/{m.maxHp} HP · {cat.worlds.find((w) => w.id === m.world)?.name ?? m.world}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ===== Right: minimap, world info, event notifications ===== */}
        <div className="absolute right-2.5 top-2 flex w-[118px] flex-col items-stretch gap-2 sm:right-3 sm:w-[168px]">
          <div className="ck-minimap overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between px-2.5 py-1.5">
              <span className="truncate text-[11px] font-black tracking-wide text-amber-200">{world?.name}</span>
              <button aria-label={minimapOpen ? "Collapse minimap" : "Expand minimap"} aria-expanded={minimapOpen}
                onClick={() => setMinimapOpen(!minimapOpen)} className="rounded-full bg-white/10 px-1.5 text-xs font-black leading-5">
                {minimapOpen ? "–" : "+"}
              </button>
            </div>
            {minimapOpen && (
              <button className="block w-full" onClick={() => setPanel("map")} aria-label={`Minimap of ${world?.name}. Open world map`}>
                <Minimap state={displayState} ch={ch} target={target ?? { x: ch.x, y: ch.y }} />
              </button>
            )}
            <p className="px-2.5 pb-2 pt-1 text-[10px] leading-snug text-emerald-100/85">
              {heroZone ? `${heroZone.name} · ` : ""}{onlineHere} hero{onlineHere === 1 ? "" : "es"} here
              <span className="hidden sm:inline"> · tap map for travel</span>
            </p>
          </div>
          {activeBossHere && (
            <button className="ck-chip rounded-2xl border !border-sky-300/60 px-3 py-2 text-left text-xs"
              onClick={() => setPanel("boss")} aria-label={`Boss encounter active: ${activeBossHere.name}`}>
              <span className="flex items-center gap-1.5 font-black text-sky-200"><Icon name="dragon" size={15} /> BOSS ACTIVE</span>
              <span className="mt-0.5 block font-bold text-white">{activeBossHere.name}</span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-black/60">
                <span className="block h-full bg-gradient-to-r from-sky-400 to-rose-500" style={{ width: `${Math.max(0, Math.round((activeBossHere.hp / Math.max(1, activeBossHere.maxHp)) * 100))}%` }} />
              </span>
              <span className="mt-0.5 block text-white/75">{activeBossHere.hp}/{activeBossHere.maxHp} shared HP · {activeBossHere.participants.length} fighting</span>
            </button>
          )}
          {pendingSocial > 0 && (
            <button className="ck-chip rounded-2xl px-3 py-2 text-left text-xs font-bold text-amber-200"
              onClick={() => setPanel("people")} aria-label={`${pendingSocial} social invites waiting`}>
              <span className="flex items-center gap-1.5"><Icon name="mail" size={15} /> {pendingSocial} invite{pendingSocial > 1 ? "s" : ""} waiting</span>
            </button>
          )}
          {state.commercial && (
            <button className="ck-chip rounded-2xl px-3 py-2 text-left text-xs"
              onClick={() => setPanel("plus")}
              aria-label={`Season pass ${state.commercial.seasonPass.points} points. Open Kingdom Plus`}>
              <span className="flex items-center gap-1.5 font-black text-amber-200"><Icon name="snow" size={15} /> SEASON</span>
              <span className="mt-0.5 block font-bold text-white">{state.commercial.seasonPass.points} pts{state.commercial.seasonPass.premium ? " · Premium" : " · Free track"}</span>
              <span className="block text-white/70">{state.commercial.seasonPass.nextTier
                ? `${state.commercial.seasonPass.nextTier.remaining} pts to tier ${state.commercial.seasonPass.nextTier.tier}`
                : "All tiers reached"}</span>
            </button>
          )}
          <div className="hidden flex-col gap-2 sm:flex">
            <HudButton label="Skills (K)" icon="chart" onClick={() => setPanel("skills")} />
            <HudButton label="Kingdom Plus (V)" icon="crown" onClick={() => setPanel("plus")} />
            <HudButton label="Leaderboards (L)" icon="trophy" onClick={() => setPanel("leaders")} />
            <HudButton label="Seasonal events" icon="tree" onClick={() => setPanel("events")} />
          </div>
        </div>

        {!ch.battle && !panel && cat.coopBosses.filter((b) => b.world === ch.world).slice(0, 1).map((def) => (
          <BossCard key={def.id} mp={mp} run={run} compact bossId={def.id} def={def} />
        ))}

        {ch.battle && battleMonster && (
          <div className="ck-panel absolute inset-x-3 bottom-3 z-20 rounded-3xl !border-red-400/60 p-4 sm:left-auto sm:right-3 sm:w-96" role="group" aria-label={`Battle with ${battleMonster.name}`}>
            <div className="flex items-center gap-3">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-red-300/40 bg-red-500/15 text-red-200" aria-hidden><CatalogIcon id={battleMonster.id} name={battleMonster.name} size={34} /></span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-serif text-lg font-black text-red-100">
                  {battleMonster.name}
                  {battleMonster.boss && <span className="flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-black"><Icon name="crown" size={11} /> BOSS</span>}
                </p>
                <div className="mt-1 h-3 overflow-hidden rounded-full bg-black/60" role="progressbar" aria-label={`${battleMonster.name} health`} aria-valuenow={Math.max(0, ch.battle.hp)} aria-valuemax={battleMonster.hp}>
                  <div className="h-full bg-gradient-to-r from-red-600 to-orange-400 transition-all" style={{ width: `${Math.max(0, (ch.battle.hp / battleMonster.hp) * 100)}%` }} />
                </div>
                <p className="mt-1 text-xs text-white/80">
                  Monster HP {Math.max(0, ch.battle.hp)} · Your HP {ch.hp}/{ch.maxHp} · Attack {attackPowerOf(state, ch)}
                  {(ch.battle.combo ?? 0) > 0 ? ` · Combo ×${ch.battle.combo}${(ch.battle.combo ?? 0) >= 3 ? " (next basic = finisher!)" : ""}` : ""}
                  {(ch.battle.shield ?? 0) > 0 ? ` · Shield ${ch.battle.shield}` : ""}
                  {battleMonster.boss && ch.battle.hp < battleMonster.hp / 2 ? " · Boss enraged" : ""}
                </p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <button className="ck-btn-primary flex flex-1 items-center justify-center gap-2 rounded-full py-3 font-black" onClick={() => void run(api.attack({}))}>
                <Icon name="sword" size={18} /> Attack <span className="ck-kbd hidden sm:inline-flex">1</span>
              </button>
              <button className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-3 font-semibold" onClick={() => {
                if (bestFood) void run(api.useItem({ item: bestFood }));
                else toast("No food in your bag — cook or buy some!", false);
              }}>
                <Icon name="food" size={17} /> Eat{bestFood ? ` (${ch.inventory[bestFood]})` : ""}
              </button>
              <button className="rounded-full bg-white/15 px-4 py-3 font-semibold" onClick={() => void run(api.flee({}))}>Flee</button>
            </div>
            {(() => {
              const myClass = cat.expansion?.classes.find((c) => c.id === ch.expansion?.classId);
              if (!myClass) return (
                <button className="mt-2 w-full rounded-full bg-white/10 py-2 text-xs font-bold text-amber-200"
                  onClick={() => setPanel("expansion")}>
                  Choose a class in Kingdom 2.0 to unlock battle abilities
                </button>
              );
              const totalLvl = SKILLS.reduce((sum, k) => sum + levelForXp(ch.skills[k] ?? 0), 0);
              return (
                <div className="mt-2 flex gap-2">
                  {myClass.abilities.map((a) => {
                    const cd = Math.max(0, (ch.battle?.cooldowns?.[a.id] ?? 0) - (ch.battle?.turn ?? 0));
                    const locked = totalLvl < a.unlockTotalLevel;
                    return (
                      <button key={a.id} disabled={locked || cd > 0}
                        aria-label={`Use ability ${a.name}`}
                        title={`${a.desc} ${a.energy} energy.`}
                        onClick={() => void run(api.expansionAction({ action: "use_ability", targetId: a.id }))}
                        className="flex-1 rounded-2xl bg-[#14532d]/80 px-2 py-2.5 text-xs font-black text-emerald-50 ring-1 ring-amber-300/40 disabled:opacity-40">
                        {a.icon} {a.name}
                        <span className="block font-semibold opacity-75">
                          {locked ? `Lv ${a.unlockTotalLevel}` : cd > 0 ? `ready in ${cd}` : `${a.energy} energy`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-3 bottom-24 z-30 flex flex-col items-center gap-2 sm:bottom-6" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`ck-toast flex max-w-md items-start gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold ${t.ok ? "bg-[#123f2e]/95 text-emerald-50" : "bg-[#5b1a1a]/95 text-red-50"}`}>
              <Icon name={t.ok ? "check" : "warn"} size={16} className="mt-0.5 shrink-0" />
              <span>{t.text}</span>
            </div>
          ))}
        </div>

        {state.commercial && state.commercial.onboarding.welcomedAt === null && !panel && !ch.battle && (
          <div className="absolute inset-0 z-40 flex items-end justify-center bg-black/55 p-3 pb-24 backdrop-blur-[2px] sm:items-center sm:pb-3"
            role="dialog" aria-modal="true" aria-label="Welcome to Christmas Kingdom">
            <div className="ck-panel max-h-full w-full max-w-lg overflow-y-auto rounded-3xl p-5">
              <p className="flex items-center gap-2 text-xs font-black tracking-[0.25em] text-amber-300">
                <Icon name="star" size={15} /> CHRISTMAS KINGDOM · ETERNAL WINTER
              </p>
              <h2 className="ck-gold-text mt-1 font-serif text-3xl font-black">Welcome, {ch.name}!</h2>
              <p className="mt-2 text-sm leading-relaxed text-white/85">
                The Christmas star is dimming, and Santa needs heroes. Explore fourteen worlds, choose a class, gather, craft,
                quest, fight bosses with other heroes, and decorate the kingdom — the whole game is free to play.
              </p>
              <div className="mt-3 flex flex-col gap-1.5">
                {state.commercial.onboarding.steps.slice(0, 3).map((step, i) => (
                  <p key={step.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-sm">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 font-black text-black">{i + 1}</span>
                    <span><b>{step.title}</b> <span className="text-white/65">· +{step.rewardGold} SNOW GOLD</span></span>
                  </p>
                ))}
              </div>
              <p className="mt-3 text-xs leading-relaxed text-white/65">
                SNOW GOLD is earned by playing and is never cash or crypto. Optional cosmetics are cosmetic only —
                no pay-to-win, no gambling, no loot boxes. Membership and the season pass are not on sale yet.
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button className="ck-btn-primary flex flex-1 items-center justify-center gap-2 rounded-full py-3 font-black"
                  onClick={() => { void run(api.commercialAction({ action: "welcome_dismiss" })); setPanel("plus"); }}>
                  <Icon name="compass" size={18} /> Start guided tutorial
                </button>
                <button className="rounded-full bg-white/12 px-5 py-3 font-bold"
                  onClick={() => void run(api.commercialAction({ action: "welcome_dismiss" }))}>
                  Explore on my own
                </button>
              </div>
              <p className="mt-2 text-center text-[11px] text-white/55">
                Daily gift {dailyReady ? "is ready to claim" : `claimed · streak ${ch.dailyStreak}`} · tutorial stays in Kingdom Plus (V)
              </p>
            </div>
          </div>
        )}

        {panel && (
          <section aria-label={`${PANEL_TITLES[panel] ?? panel} panel`}
            className="ck-panel absolute inset-x-0 bottom-0 top-8 z-40 flex flex-col rounded-t-3xl sm:bottom-3 sm:left-auto sm:right-3 sm:top-3 sm:w-[470px] sm:rounded-3xl lg:w-[540px]">
            <div className="flex items-center gap-3 px-4 pb-2 pt-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-300/40 bg-black/30 text-amber-300" aria-hidden>
                <Icon name={PANEL_ICONS[panel] ?? "sparkle"} size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="ck-gold-text truncate font-serif text-xl font-black leading-tight">{PANEL_TITLES[panel]}</h2>
                <p className="flex items-center gap-1 truncate text-[11px] font-semibold text-emerald-100/75">
                  {ch.name} · Lv {totalLevel} · <Coin size={12} /> {ch.gold.toLocaleString()} SNOW GOLD · {world?.name}
                </p>
              </div>
              <button aria-label="Close panel" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 font-bold" onClick={() => setPanel(null)}>
                <Icon name="x" size={17} />
              </button>
            </div>
            <hr className="ck-ornament mx-4" />
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-3">
              <Panels panel={panel} state={displayState} ch={ch} run={run} toast={toast}
                setPanel={setPanel} snowOn={snowOn} setSnowOn={setSnowOn}
                soundOn={soundOn} setSoundOn={setSoundOn} quality={quality} setQuality={setQuality} admin={admin} setAdmin={setAdmin}
                mp={mp} pmTarget={pmTarget} setPmTarget={setPmTarget}
                pinnedQuests={pinnedQuests} togglePin={togglePin} onCharacterSelect={backToCharacterSelect} />
            </div>
          </section>
        )}
      </main>

      {/* ===== Bottom command bar: action hotbar + panel shortcuts ===== */}
      <nav aria-label="Game command bar" className="ck-nav z-20 px-1.5 pb-safe pt-1.5 sm:px-3">
        <div className="mx-auto grid max-w-3xl grid-cols-10 gap-1 sm:gap-1.5">
          <HotbarSlot label="Attack" hotkey="1" icon="sword" disabled={!ch.battle}
            title={ch.battle ? "Attack the monster you are fighting" : "Tap a monster in the world to start a battle"}
            onClick={() => void run(api.attack({}))} />
          <HotbarSlot label="Eat" hotkey="2" icon="food" badge={bestFood ? ch.inventory[bestFood] : undefined}
            title={bestFood ? `Eat ${cat.items[bestFood]?.name} (+${cat.items[bestFood]?.heal} HP)` : "No food in your bag"}
            onClick={() => { if (bestFood) void run(api.useItem({ item: bestFood })); else toast("No food in your bag — cook or buy some first.", false); }} />
          <HotbarSlot label="Gift" hotkey="3" icon="gift" disabled={!dailyReady}
            title={dailyReady ? "Claim today's daily gift" : "Daily gift already claimed today"}
            onClick={() => void run(api.dailyClaim({}))} />
          <HotbarSlot label="Rest" hotkey="4" icon="home" disabled={ch.world !== "village"}
            title={ch.world === "village" ? "Rest at the inn (10 SNOW GOLD, full HP + energy)" : "Inn rest is available in Christmas Village"}
            onClick={() => void run(api.heal({}))} />
          {([
            ["bag", "bag", "Bag", "B"], ["character", "user", "Hero", "C"],
            ["quests", "scroll", "Quests", "Q"], ["map", "map", "Map", "M"],
            ["people", "people", "Social", "P"], ["more", "menu", "Menu", ""],
          ] as [Panel, IconName, string, string][]).map(([p, icon, label, hotkey]) => (
            <HotbarSlot key={label} label={label} hotkey={hotkey} icon={icon} active={panel === p}
              badge={p === "people" && pendingSocial > 0 ? pendingSocial : undefined}
              title={`Open ${label}${hotkey ? ` (${hotkey})` : ""}`}
              onClick={() => setPanel(panel === p ? null : p)} />
          ))}
        </div>
      </nav>
    </div>
  );
}
function HudButton({ label, icon, onClick }: { label: string; icon: IconName; onClick: () => void }) {
  return (
    <button aria-label={label} title={label} onClick={onClick}
      className="ck-chip flex items-center justify-center rounded-2xl px-3 py-2 text-amber-200">
      <Icon name={icon} size={20} />
    </button>
  );
}

function HotbarSlot({ label, icon, hotkey, badge, active = false, disabled = false, title, onClick }: {
  label: string; icon: IconName; hotkey?: string; badge?: number;
  active?: boolean; disabled?: boolean; title: string; onClick: () => void;
}) {
  return (
    <button aria-label={`${label}${hotkey ? ` (key ${hotkey})` : ""}`} aria-pressed={active || undefined}
      title={title} disabled={disabled} onClick={onClick}
      className={`ck-slot relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 py-1.5 text-[10px] font-bold leading-none sm:min-h-14 sm:text-[11px] ${active ? "ck-slot-active text-white" : "text-emerald-50/90"}`}>
      <Icon name={icon} size={21} className={active ? "text-white" : "text-amber-200"} />
      <span>{label}</span>
      {hotkey && <span className="ck-kbd absolute left-1 top-1 hidden lg:inline-flex">{hotkey}</span>}
      {badge !== undefined && badge > 0 && (
        <span className="absolute right-1 top-1 rounded-full bg-amber-400 px-1 text-[9px] font-black leading-4 text-black">{badge}</span>
      )}
    </button>
  );
}

/** Live minimap of the current region from real catalog + presence data. */
function Minimap({ state, ch, target }: { state: GameState; ch: CharState; target: { x: number; y: number } }) {
  const cat = state.catalog;
  const zones = cat.zones.filter((z) => z.world === ch.world);
  const nodes = cat.nodes.filter((n) => n.world === ch.world);
  const monsters = cat.monsters.filter((m) => m.world === ch.world);
  const npcs = cat.npcs.filter((n) => n.world === ch.world);
  const others = state.others.filter((o) => o.online && o.world === ch.world);
  const px = (v: number) => ((v + 0.5) / 14) * 100;
  return (
    <svg viewBox="0 0 100 100" className="block aspect-square w-full" role="img"
      aria-label={`Minimap: you are at tile ${Math.round(target.x)}, ${Math.round(target.y)} in ${cat.worlds.find((w) => w.id === ch.world)?.name ?? ch.world}`}>
      <rect x="0" y="0" width="100" height="100" fill="#0d2f3a" />
      {zones.map((z, i) => (
        <rect key={z.id} x={(z.x1 / 14) * 100} y={(z.y1 / 14) * 100}
          width={((z.x2 - z.x1 + 1) / 14) * 100} height={((z.y2 - z.y1 + 1) / 14) * 100}
          fill={ch.discoveredZones.includes(z.id) ? (i % 2 ? "rgba(125,211,252,0.16)" : "rgba(52,211,153,0.16)") : "rgba(255,255,255,0.05)"}
          stroke="rgba(242,182,60,0.25)" strokeWidth="0.6" />
      ))}
      {nodes.map((n) => <circle key={n.id} cx={px(n.x)} cy={px(n.y)} r="1.7" fill="#6ee7b7" opacity="0.9" />)}
      {monsters.map((m) => <circle key={m.id} cx={px(m.x)} cy={px(m.y)} r={m.boss ? 3 : 2} fill="#f87171" stroke={m.boss ? "#f2b63c" : "none"} strokeWidth="0.8" />)}
      {npcs.map((n) => <rect key={n.id} x={px(n.x) - 1.6} y={px(n.y) - 1.6} width="3.2" height="3.2" rx="0.8" fill="#f2b63c" />)}
      {others.map((o, i) => <circle key={`${o.name}-${i}`} cx={px(o.x)} cy={px(o.y)} r="2.1" fill="#7dd3fc" stroke="#e0f2fe" strokeWidth="0.7" />)}
      <circle cx={px(target.x)} cy={px(target.y)} r="4.6" fill="none" stroke="#ffe9a8" strokeWidth="1.1" opacity="0.85" />
      <circle cx={px(target.x)} cy={px(target.y)} r="2.6" fill="#ffffff" stroke="#d63a2f" strokeWidth="1.4" />
    </svg>
  );
}

export function attackPowerOf(state: GameState, ch: CharState): number {
  return 6 + levelForXp(ch.skills.combat ?? 0)
    + Object.values(ch.equipment).reduce((sum, id) => sum + (state.catalog.items[id]?.power ?? 0), 0);
}

/** Character selection: this kingdom keeps one hero per account, shown with
 *  its real saved progress. Entering starts presence sync. */
function CharacterSelect({ state, ch, run, snowOn, quality, onEnter }: {
  state: GameState; ch: CharState; run: RunFn; snowOn: boolean; quality: GraphicsQuality; onEnter: () => void;
}) {
  const cat = state.catalog;
  const totalLevel = SKILLS.reduce((sum, k) => sum + levelForXp(ch.skills[k] ?? 0), 0);
  const totalXp = SKILLS.reduce((sum, k) => sum + (ch.skills[k] ?? 0), 0);
  const worldName = cat.worlds.find((w) => w.id === ch.world)?.name ?? ch.world;
  const bestSkill = [...SKILLS].sort((a, b) => (ch.skills[b] ?? 0) - (ch.skills[a] ?? 0))[0] ?? "combat";
  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#071a24] text-white">
      <div className="relative min-h-0 flex-1">
        <WorldCanvas state={state} character={ch} target={{ x: ch.x, y: ch.y }} snowOn={snowOn} quality={quality} onTileClick={() => {}} onArrive={() => {}} />
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-emerald-950/85 via-emerald-950/50 to-transparent px-4 pb-10 pt-safe text-center">
          <p className="pt-4 text-[11px] font-black tracking-[0.42em] text-emerald-100/85" aria-hidden>✦ ✦ ✦</p>
          <h1 className="ck-gold-text font-serif text-4xl font-black sm:text-5xl">Choose Your Hero</h1>
          <p className="mt-1 text-xs font-black tracking-[0.38em] text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">CHRISTMAS KINGDOM · ETERNAL WINTER</p>
        </div>
      </div>
      <div className="ck-sheet z-10 max-h-[72%] overflow-y-auto rounded-t-3xl px-5 pb-safe pt-4 sm:mx-auto sm:mb-5 sm:w-[560px] sm:rounded-3xl sm:border sm:border-amber-300/30">
        <div className="pb-5">
          <div className="ck-card flex items-center gap-4 rounded-3xl p-4">
            <span className="ck-portrait flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl text-white"
              style={{ background: `linear-gradient(160deg, ${OUTFITS[ch.outfit] ?? "#d63a2f"}, #0b2e2a 130%)` }} aria-hidden>
              <PetIcon pet={ch.pet} size={46} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="ck-gold-text truncate font-serif text-2xl font-black">{ch.name}</p>
              <p className="text-sm text-emerald-100/85">
                Total level {totalLevel} · {totalXp.toLocaleString()} XP · strongest: <span className="capitalize">{bestSkill}</span> Lv {levelForXp(ch.skills[bestSkill] ?? 0)}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-white/75">
                <span className="flex items-center gap-1"><Icon name="pin" size={14} className="text-amber-300" /> {worldName}</span>
                <span className="flex items-center gap-1"><Coin size={14} /> {ch.gold.toLocaleString()} SNOW GOLD</span>
                <span className="flex items-center gap-1"><Icon name="heart" size={14} className="text-rose-300" /> {ch.hp}/{ch.maxHp}</span>
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[
              [`${ch.doneQuests.length}/${cat.quests.length}`, "Quests done"],
              [`${ch.claimedAchievements.length}/${cat.achievements.length}`, "Achievements"],
              [`${ch.discoveredZones.length}/${cat.zones.length}`, "Areas found"],
              [`${Object.keys(ch.activeQuests).length}`, "Active quests"],
              [`${ch.cosmetics.length}`, "Cosmetics owned"],
              [`${ch.arenaRating}`, "Arena rating"],
            ].map(([value, label]) => (
              <div key={label} className="ck-card rounded-2xl px-2 py-2.5">
                <p className="font-serif text-lg font-black text-amber-300">{value}</p>
                <p className="text-[11px] font-semibold text-white/65">{label}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-xs text-white/60">
            Signed in as @{state.account?.username} · one hero per account · progress is saved on the server
            {state.phase8 ? ` · ${state.phase8.onlineNow} hero${state.phase8.onlineNow === 1 ? "" : "es"} online now` : ""}
          </p>
          <button className="ck-btn-primary mt-4 flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-lg font-black" onClick={onEnter}>
            <Icon name="tree" size={20} /> Enter {worldName}
          </button>
          <button className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-full bg-white/10 py-2.5 font-bold"
            onClick={() => { void run(api.logout({})).finally(() => setSessionToken(null)); }}>
            <Icon name="logout" size={17} /> Log out
          </button>
        </div>
      </div>
    </div>
  );
}

function beep(ok: boolean) {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = ok ? 880 : 220;
    osc.type = "sine";
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.25);
    setTimeout(() => void ctx.close(), 400);
  } catch { /* sound is optional */ }
}


// ---- Phase 8: beta legal + status content (plain language, in-game) ----
export function LegalSections() {
  const [open, setOpen] = useState<string | null>(null);
  const sections: [string, string, string[]][] = [
    ["terms", "Terms of Service", [
      "Christmas Kingdom is a free browser game in public beta. SNOW GOLD is an in-game coin only: it has no cash value, is not crypto, and cannot be withdrawn, traded for money, or redeemed.",
      "You need one account per person. Keep your password and recovery code private — anyone with them can access your hero. You are responsible for activity on your account.",
      "No cheating, exploiting bugs for gain, automation/bots, impersonating staff or other players, or attempting to access accounts or data that are not yours. Staff may suspend accounts that break these rules; rewards gained by exploits may be reversed.",
      "Cosmetics are purely visual. There is no pay-to-win, no gambling, no loot boxes and no paid-entry competition. No payment provider is connected during beta; if optional cosmetic purchases are ever added, prices and refund terms will be shown before any payment.",
      "Beta software may change or reset features. We try to preserve hero progress, but do not guarantee uninterrupted service. The game is provided as-is without warranties.",
      "You can delete your account and hero at any time in the Kingdom Menu. Deleting is permanent.",
    ]],
    ["privacy", "Privacy Policy", [
      "We store only what the game needs: username, a salted password hash and recovery-code hash (never the plain text), hero progress, inventory, SNOW GOLD ledger, chat messages, friends/party/guild membership, support tickets, and security/audit logs of important actions.",
      "We do not ask for your real name, email, phone, location, or payment details during beta, and we do not sell personal data or run advertising trackers.",
      "Other players can see your hero name, appearance, level, guild, online status and messages you send in shared channels. Private messages are visible to you, the recipient, and staff moderating reports.",
      "Session tokens are stored in your browser so you stay logged in; logging out or using “sign out everywhere” revokes them. Password changes and recovery revoke all sessions.",
      "When you delete your account, your hero, listings, social links and tickets are deleted. Economy ledger and audit rows are retained without your account link so kingdom totals stay consistent and abuse can be investigated.",
      "Backups made by staff never include password or recovery hashes. Contact support in-game for data questions.",
    ]],
    ["rules", "Community Rules", [
      "Be kind. No harassment, hate speech, threats, sexual content involving minors, or sharing anyone's personal information.",
      "No spam, scams, fake giveaways, or advertising. Never ask another player for their password or recovery code — staff will never ask either.",
      "Use names that do not impersonate staff, NPCs or other players. Report problems with the in-game report and bug-report tools instead of retaliating.",
      "Marketplace and chat abuse (scamming, price manipulation with alternate accounts, evading mutes/blocks) can lead to mutes, suspensions and reward reversal.",
      "Moderators may mute, suspend or delete messages that break these rules. Every staff action is audit-logged.",
    ]],
  ];
  return (
    <div className="flex flex-col gap-1.5">
      {sections.map(([id, label, paras]) => (
        <div key={id} className="ck-card rounded-2xl">
          <button aria-label={`Read ${label}`} aria-expanded={open === id}
            onClick={() => setOpen(open === id ? null : id)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm font-bold">
            <span className="flex items-center gap-2"><Icon name={id === "terms" ? "scroll" : id === "privacy" ? "lock" : "people"} size={16} className="text-amber-300" /> {label}</span><span aria-hidden>{open === id ? "▾" : "▸"}</span>
          </button>
          {open === id && (
            <div className="px-3.5 pb-3 text-sm leading-relaxed text-white/85">
              {paras.map((t, i) => <p key={i} className={i ? "mt-2" : ""}>{t}</p>)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function StatusCard({ state }: { state: GameState }) {
  const b = state.phase8;
  if (!b) return null;
  const modeLabel = b.mode === "setup" ? "First-run setup — first account becomes Super Admin"
    : b.mode === "invite" ? "Invite-only beta" : b.mode === "open" ? "Public beta — registration open" : "Registration closed";
  return (
    <div className="ck-card rounded-2xl p-3.5 text-sm">
      <p className="flex items-center gap-2 font-serif font-bold"><Icon name="globe" size={17} className="text-amber-300" /> Kingdom status · {b.version}</p>
      <p className="mt-1 text-white/85">
        {b.maintenance ? `Maintenance: ${b.maintenanceMessage}` : "Servers online"} ·
        {" "}{b.onlineNow} hero{b.onlineNow === 1 ? "" : "es"} online now · {b.registeredAccounts} registered account{b.registeredAccounts === 1 ? "" : "s"}
      </p>
      <p className="flex items-center gap-1.5 text-white/85"><Icon name="ticket" size={15} className="text-amber-300" /> {modeLabel}</p>
      {b.announcement && <p className="mt-1.5 flex items-start gap-2 rounded-xl bg-amber-400/15 px-3 py-2 font-semibold text-amber-100"><Icon name="bell" size={16} className="mt-0.5 shrink-0" /> <span>{b.announcement}</span></p>}
      <p className="mt-1.5 text-xs text-white/60">{b.payments}</p>
      <details className="mt-2">
        <summary className="cursor-pointer font-bold" aria-label="Read release notes">Release notes</summary>
        {b.releaseNotes.map((r) => (
          <div key={r.version} className="mt-2">
            <p className="font-bold text-amber-200">{r.version} <span className="text-xs text-white/55">{r.date}</span></p>
            <ul className="list-disc pl-5 text-white/85">
              {r.notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          </div>
        ))}
      </details>
    </div>
  );
}

function AuthScreen({ state, initialMode, initialReferral, source, onBack }: {
  state: GameState;
  initialMode?: "login" | "register" | "recover";
  initialReferral?: string;
  source?: string;
  onBack?: () => void;
}) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"login" | "register" | "recover">(
    initialMode ?? (state.legacyAvailable || state.accountCount === 0 ? "register" : "login"));
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [referralCode, setReferralCode] = useState(initialReferral ?? "");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const beta = state.phase8;
  const [pendingState, setPendingState] = useState<unknown>(null);
  const preview: CharState = useMemo(() => ({
    name: "Hero", outfit: "red", hair: "brown", pet: "penguin", world: "village", x: 7, y: 7,
    hp: 100, maxHp: 100, gold: 50, skills: {}, inventory: {}, bank: {}, equipment: {},
    counters: {}, activeQuests: {}, doneQuests: [], eventClaims: {}, nodeReadyAt: {},
    battle: null, lastDaily: "", dailyStreak: 0, createdAt: Date.now(),
    energy: 100, maxEnergy: 100, lastEnergyAt: Date.now(), lastMoveAt: Date.now(),
    claimedAchievements: [],
    discoveredWorlds: ["village"], discoveredZones: ["festival_square"], workshopLevel: 0,
    delivery: null, dungeon: null, dungeonCooldownUntil: 0, trial: null, bestTrialMs: 0,
    contest: null, questCooldowns: {}, arenaRating: 1000, cosmetics: [], equippedCosmetics: {}, badges: [], giftsFound: [], expeditionDone: [], twelveDaysDone: [],
  }), []);

  const applyState = (st: unknown) => {
    queryClient.setQueryData(["state"], { ok: true, message: "", state: st });
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setNotice("");
    if (username.trim().length < 3) { setError("Username needs at least 3 characters (letters, numbers, underscore)."); return; }
    if (mode !== "login" && password.length < 8) { setError("Password needs at least 8 characters."); return; }
    if (mode === "login" && !password) { setError("Enter your password."); return; }
    if (mode === "recover" && recoveryCode.trim().length < 8) { setError("Enter your recovery code."); return; }
    if (mode === "register" && beta?.mode === "invite" && inviteCode.trim().length < 8) {
      setError("Christmas Kingdom is in invite-only beta — enter your invite code."); return;
    }
    if (mode === "register" && !acceptTerms) {
      setError("Please accept the Terms of Service, Privacy Policy and Community Rules below."); return;
    }
    setBusy(true);
    try {
      if (mode === "register") {
        const r = await api.register({
          username: username.trim(), password,
          inviteCode: inviteCode.trim() || undefined,
          referralCode: referralCode.trim() || undefined,
          source: source ?? (referralCode.trim() ? "referral" : "landing"),
          acceptTerms,
        });
        if (!r.ok) { setError(r.message); return; }
        if (r.sessionToken) setSessionToken(r.sessionToken);
        setPendingState(r.state);
        setIssuedCode(r.recoveryCode ?? null);
        setNotice(r.message);
        if (!r.recoveryCode) applyState(r.state);
      } else if (mode === "login") {
        const r = await api.login({ username: username.trim(), password });
        if (!r.ok) { setError(r.message); return; }
        if (r.sessionToken) setSessionToken(r.sessionToken);
        applyState(r.state);
      } else {
        const r = await api.recoverAccount({ username: username.trim(), recoveryCode: recoveryCode.trim(), newPassword: password });
        if (!r.ok) { setError(r.message); return; }
        setIssuedCode(r.recoveryCode ?? null);
        setNotice(r.message);
        setMode("login");
        setPassword("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please retry.");
    } finally { setBusy(false); }
  };

  const inputCls = "ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-3 text-white placeholder:text-white/40";
  const cat = state.catalog;
  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#071a24] text-white lg:flex-row">
      <div className="relative min-h-0 flex-1">
        <WorldCanvas state={state} character={preview} target={{ x: 7, y: 7 }} snowOn quality="balanced" onTileClick={() => {}} onArrive={() => {}} />
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-emerald-950/85 via-emerald-950/50 to-transparent px-4 pb-10 pt-safe text-center">
          <p className="pt-4 text-[11px] font-black tracking-[0.42em] text-emerald-100/85" aria-hidden>✦ ✦ ✦</p>
          <h1 className="ck-gold-text font-serif text-4xl font-black sm:text-5xl">Christmas Kingdom</h1>
          <p className="mt-0.5 text-xs font-black tracking-[0.38em] text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">ETERNAL WINTER</p>
          <p className="mx-auto mt-1.5 max-w-md text-sm font-medium text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
            A living Christmas MMORPG — gather, craft, quest, battle and celebrate with real heroes. Your progress is saved on the server.
          </p>
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-3 hidden justify-center gap-2 md:flex" aria-label="Kingdom contents">
          {[
            [`${cat.worlds.length} worlds`, "map"], [`${cat.zones.length} areas`, "compass"],
            [`${cat.quests.length} quests`, "scroll"], [`${SKILLS.length} skills`, "chart"],
            [`${cat.coopBosses.length} co-op bosses`, "dragon"],
            [beta ? `${beta.onlineNow} online now` : "Live multiplayer", "people"],
          ].map(([label, icon]) => (
            <span key={label} className="ck-chip flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-emerald-50">
              <Icon name={icon as IconName} size={14} className="text-amber-300" /> {label}
            </span>
          ))}
        </div>
      </div>
      <div className="ck-sheet z-10 max-h-[70%] overflow-y-auto rounded-t-3xl px-5 pb-safe pt-4 sm:px-7 lg:max-h-none lg:w-[470px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-amber-300/25 lg:pt-8">
        {issuedCode ? (
          <div className="pb-5">
            <h2 className="ck-gold-text flex items-center gap-2 font-serif text-2xl font-black"><Icon name="key" size={26} className="text-amber-300" /> Save your recovery code</h2>
            {notice && <p className="mt-1.5 text-sm text-emerald-100/90">{notice}</p>}
            <p className="mt-4 rounded-2xl border border-amber-300/40 bg-black/40 px-4 py-4 text-center font-mono text-2xl font-black tracking-widest text-amber-300">{issuedCode}</p>
            <p className="mt-2.5 text-sm text-white/70">This code resets your password if you forget it. It is shown only once — store it somewhere safe, and never share it. Staff will never ask for it.</p>
            <button className="ck-btn-primary mt-5 flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-lg font-black"
              onClick={() => { setIssuedCode(null); if (pendingState) { applyState(pendingState); setPendingState(null); } }}>
              <Icon name="tree" size={20} /> I saved it — enter the kingdom
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="pb-5">
            {onBack && (
              <button type="button" onClick={onBack}
                className="mb-3 flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-bold">
                ← Back to the kingdom tour
              </button>
            )}
            <h2 className="ck-gold-text font-serif text-2xl font-black">
              {mode === "login" ? "Welcome back, hero" : mode === "register" ? "Join the kingdom" : "Recover your account"}
            </h2>
            <p className="mt-1 text-sm text-white/70">
              {mode === "login" ? "Log in to return to your saved hero."
                : mode === "register" ? "Create your account, then design your hero in the creation studio."
                : "Use your one-time recovery code to set a new password."}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-1.5" role="group" aria-label="Account options">
              {([["login", "user", "Log in"], ["register", "sparkle", "Register"], ["recover", "key", "Recover"]] as const).map(([m, icon, label]) => (
                <button key={m} type="button" aria-pressed={mode === m}
                  onClick={() => { setMode(m); setError(""); }}
                  className={`ck-tab flex items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold ${mode === m ? "ck-tab-active" : "bg-white/10"}`}>
                  <Icon name={icon} size={15} /> {label}
                </button>
              ))}
            </div>
            {mode === "register" && beta?.mode === "invite" && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl bg-amber-400/15 px-3.5 py-2.5 text-sm text-amber-100">
                <Icon name="ticket" size={17} className="mt-0.5 shrink-0" />
                <span>Christmas Kingdom is in <b>invite-only public beta</b>. Enter the invite code you received to create your account. Existing heroes can log in as usual.</span>
              </p>
            )}
            {mode === "register" && beta?.mode === "closed" && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl bg-red-400/15 px-3.5 py-2.5 text-sm text-red-100">
                <Icon name="lock" size={17} className="mt-0.5 shrink-0" />
                <span>Beta registration is currently closed. Existing heroes can still log in.</span>
              </p>
            )}
            {mode === "register" && beta?.mode === "open" && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl bg-emerald-400/15 px-3.5 py-2.5 text-sm text-emerald-100">
                <Icon name="globe" size={17} className="mt-0.5 shrink-0" />
                <span>Public beta is open — welcome to Christmas Kingdom!</span>
              </p>
            )}
            {beta?.maintenance && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl bg-amber-500/20 px-3.5 py-2.5 text-sm font-semibold text-amber-100" role="status">
                <Icon name="wrench" size={17} className="mt-0.5 shrink-0" /> <span>{beta.maintenanceMessage}</span>
              </p>
            )}
            {state.legacyAvailable && mode === "register" && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl bg-amber-400/15 px-3.5 py-2.5 text-sm text-amber-100">
                <Icon name="gift" size={17} className="mt-0.5 shrink-0" />
                <span>An existing hero was found in this kingdom. The first account created adopts that hero (with all progress) and becomes the admin.</span>
              </p>
            )}
            <label className="mt-4 block text-sm font-semibold" htmlFor="auth-username">Username</label>
            <input id="auth-username" {...FIELDS.register.username} value={username} autoComplete="username"
              onChange={(e) => setUsername(e.target.value)} placeholder="e.g. SnowyPrasad" className={inputCls} />
            {mode === "recover" && (
              <>
                <label className="mt-3 block text-sm font-semibold" htmlFor="auth-code">Recovery code</label>
                <input id="auth-code" {...FIELDS.recoverAccount.recoveryCode} value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)}
                  placeholder="XXXX-XXXX-XXXX" className={inputCls} />
              </>
            )}
            {mode === "register" && beta?.mode === "invite" && (
              <>
                <label className="mt-3 block text-sm font-semibold" htmlFor="auth-invite">Beta invite code</label>
                <input id="auth-invite" {...FIELDS.register.inviteCode} value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="CK-XXXX-XXXX-XXXX" className={inputCls} />
              </>
            )}
            {mode === "register" && (
              <>
                <label className="mt-3 block text-sm font-semibold" htmlFor="auth-referral">
                  Referral code <span className="font-normal text-white/55">(optional — who invited you?)</span>
                </label>
                <input id="auth-referral" {...FIELDS.register.referralCode} value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value)}
                  placeholder="CK-XXXX-XXXX" className={inputCls} />
                <p className="mt-1 text-xs text-white/55">
                  A referral code credits your friend with SNOW GOLD as you reach milestones.
                  It never replaces your beta invite code.
                </p>
              </>
            )}
            <label className="mt-3 block text-sm font-semibold" htmlFor="auth-password">
              {mode === "recover" ? "New password" : "Password"}
            </label>
            <div className="relative">
              <input id="auth-password" {...FIELDS.register.password} type={showPassword ? "text" : "password"} value={password}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "login" ? "Your password" : "At least 8 characters"} className={`${inputCls} pr-12`} />
              <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/3 items-center justify-center rounded-full bg-white/10 text-amber-200">
                <Icon name="eye" size={17} />
              </button>
            </div>
            {mode === "register" && (
              <label className="mt-4 flex items-start gap-2.5 text-sm text-white/85" htmlFor="auth-terms">
                <input id="auth-terms" type="checkbox" aria-label="Accept the Terms of Service, Privacy Policy and Community Rules" checked={acceptTerms}
                  onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
                <span>I accept the Terms of Service, Privacy Policy and Community Rules (read them below).</span>
              </label>
            )}
            {error && <p className="mt-2.5 flex items-start gap-1.5 text-sm font-semibold text-red-300" role="alert"><Icon name="warn" size={16} className="mt-0.5 shrink-0" /> {error}</p>}
            {notice && <p className="mt-2.5 text-sm text-emerald-200">{notice}</p>}
            <button type="submit" disabled={busy} className="ck-btn-primary mt-5 flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-lg font-black">
              <Icon name={mode === "login" ? "tree" : mode === "register" ? "sparkle" : "key"} size={20} />
              {busy ? "Please wait…" : mode === "login" ? "Log in & play" : mode === "register" ? "Create account" : "Reset password"}
            </button>
            <p className="mt-2.5 text-center text-xs text-white/60">
              Free to play · progress persists after logout · SNOW GOLD is in-game coin only, never cash or crypto
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <StatusCard state={state} />
              <LegalSections />
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ---- Growth Engine: public landing page for logged-out visitors ----
// Honest invite-only beta: request an invite or enter an invite code.
// No fake screenshots (the hero is the real game renderer), no fake online
// counts (the status card shows real presence), no instant-access promise.
function capturedReferral(): { code: string; source: string } {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get("ref") ?? "").trim().slice(0, 24);
    const src = (params.get("src") ?? "").trim().slice(0, 30);
    if (code) {
      try { sessionStorage.setItem("ck-referral", code); } catch { /* session only */ }
      return { code, source: src || "referral" };
    }
    const saved = sessionStorage.getItem("ck-referral") ?? "";
    return { code: saved, source: src || (saved ? "referral" : "landing") };
  } catch { return { code: "", source: "landing" }; }
}

// Brand crest (procedural SVG, no external assets): gold-rimmed emerald
// shield, crimson banner, pine + star. Used on the landing page only.
function KingdomCrest({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img"
      aria-label="Christmas Kingdom crest" className="mx-auto drop-shadow-[0_6px_16px_rgba(0,0,0,0.6)]">
      <path d="M32 3 L55 10 V30 C55 45 45 55 32 61 C19 55 9 45 9 30 V10 Z"
        fill="#0e2a26" stroke="#f2b63c" strokeWidth="2.5" />
      <path d="M32 8 L50 13.5 V30 C50 42 42.5 50.5 32 55.5 C21.5 50.5 14 42 14 30 V13.5 Z"
        fill="none" stroke="rgba(255,233,168,0.5)" strokeWidth="1" />
      <path d="M32 14 L38 26 H35.5 L41 35 H23 L28.5 26 H26 Z" fill="#1e8a4c" />
      <rect x="30.4" y="35" width="3.2" height="5" rx="1" fill="#8a5a2b" />
      <path d="M32 9.5 l1.7 3.4 3.8.5 -2.7 2.6.6 3.7 -3.4-1.8 -3.4 1.8.6-3.7 -2.7-2.6 3.8-.5 Z" fill="#ffe9a8" />
      <circle cx="27" cy="29" r="1.6" fill="#d63a2f" />
      <circle cx="36.5" cy="31.5" r="1.6" fill="#f2b63c" />
      <circle cx="31" cy="33.5" r="1.4" fill="#7dd3fc" />
      <path d="M18 45 Q32 40 46 45 L46 49 Q32 44 18 49 Z" fill="#b91c1c" />
      <circle cx="21" cy="20" r="1.1" fill="#f4fbf7" opacity="0.85" />
      <circle cx="44" cy="22" r="1.1" fill="#f4fbf7" opacity="0.85" />
      <circle cx="24" cy="38" r="1" fill="#f4fbf7" opacity="0.7" />
      <circle cx="42" cy="39" r="1" fill="#f4fbf7" opacity="0.7" />
    </svg>
  );
}

function LoggedOutScreen({ state }: { state: GameState }) {
  const captured = useMemo(capturedReferral, []);
  const [view, setView] = useState<"landing" | "auth">(
    state.legacyAvailable || state.accountCount === 0 ? "auth" : "landing");
  const [authMode, setAuthMode] = useState<"login" | "register" | "recover">("login");
  const [referral, setReferral] = useState(captured.code);
  if (view === "auth") {
    return <AuthScreen state={state} initialMode={authMode} initialReferral={referral}
      source={captured.source} onBack={() => setView("landing")} />;
  }
  return <LandingPage state={state} referral={referral} setReferral={setReferral}
    source={captured.source}
    onAuth={(mode) => { setAuthMode(mode); setView("auth"); }} />;
}

function LandingPage({ state, referral, setReferral, source, onAuth }: {
  state: GameState; referral: string; setReferral: (v: string) => void;
  source: string; onAuth: (mode: "login" | "register" | "recover") => void;
}) {
  const cat = state.catalog;
  const beta = state.phase8;
  const [contact, setContact] = useState("");
  const [desiredUsername, setDesiredUsername] = useState("");
  const [message, setMessage] = useState("");
  const [inviteResult, setInviteResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [referralCheck, setReferralCheck] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [faqOpen, setFaqOpen] = useState<string | null>(null);
  const [previewWorld, setPreviewWorld] = useState("village");
  const [guideQuery, setGuideQuery] = useState("");
  const [guideKind, setGuideKind] = useState<"quests" | "areas" | "skills">("quests");
  // Anonymous launch analytics: one count per browser session per day.
  // The server stores only a hash of this session id — no trackers.
  useEffect(() => {
    try {
      let sid = sessionStorage.getItem("ck-visit-session");
      if (!sid) {
        sid = typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
        sessionStorage.setItem("ck-visit-session", sid);
      }
      if (sessionStorage.getItem("ck-visit-counted") === sid) return;
      sessionStorage.setItem("ck-visit-counted", sid);
      void api.growthPublic({ action: "landing_visit", visitSession: sid, source })
        .catch(() => undefined);
    } catch { /* analytics never blocks the landing page */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const preview: CharState = useMemo(() => ({
    name: "Hero", outfit: "red", hair: "brown", pet: "penguin", world: "village", x: 7, y: 7,
    hp: 100, maxHp: 100, gold: 50, skills: {}, inventory: {}, bank: {}, equipment: {},
    counters: {}, activeQuests: {}, doneQuests: [], eventClaims: {}, nodeReadyAt: {},
    battle: null, lastDaily: "", dailyStreak: 0, createdAt: Date.now(),
    energy: 100, maxEnergy: 100, lastEnergyAt: Date.now(), lastMoveAt: Date.now(),
    claimedAchievements: [],
    discoveredWorlds: ["village"], discoveredZones: ["festival_square"], workshopLevel: 0,
    delivery: null, dungeon: null, dungeonCooldownUntil: 0, trial: null, bestTrialMs: 0,
    contest: null, questCooldowns: {}, arenaRating: 1000, cosmetics: [], equippedCosmetics: {},
    badges: [], giftsFound: [], expeditionDone: [], twelveDaysDone: [],
  }), []);
  const inputCls = "ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-3 text-white placeholder:text-white/40";
  const requestInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contact.trim().length < 3) {
      setInviteResult({ ok: false, text: "Tell us how to reach you (email or handle) so we can send an invite if a spot opens." });
      return;
    }
    setBusy(true); setInviteResult(null);
    try {
      const r = await api.growthPublic({
        action: "request_invite", contact: contact.trim(),
        desiredUsername: desiredUsername.trim() || undefined,
        message: message.trim() || undefined,
        referralCode: referral.trim() || undefined, source,
      });
      setInviteResult({ ok: r.ok, text: r.message });
      if (r.ok) { setContact(""); setDesiredUsername(""); setMessage(""); }
    } catch (err) {
      setInviteResult({ ok: false, text: err instanceof Error ? err.message : "Something went wrong. Please retry." });
    } finally { setBusy(false); }
  };
  const checkReferral = async () => {
    if (!referral.trim()) { setReferralCheck({ ok: false, text: "Enter a referral code first (it looks like CK-XXXX-XXXX)." }); return; }
    setBusy(true); setReferralCheck(null);
    try {
      const r = await api.growthPublic({ action: "validate_referral", referralCode: referral.trim() });
      setReferralCheck({ ok: r.ok, text: r.message });
    } catch (err) {
      setReferralCheck({ ok: false, text: err instanceof Error ? err.message : "Something went wrong. Please retry." });
    } finally { setBusy(false); }
  };
  const faqs: [string, string][] = [
    ["Is Christmas Kingdom free to play?",
      "Yes. The core game is free, the cosmetic store uses SNOW GOLD earned in-game, and nothing is on sale for real money during beta. There is no pay-to-win, no gambling and no loot boxes."],
    ["How do I get access?",
      beta?.mode === "open"
        ? "Public beta registration is currently open — create your account and hero right away."
        : "The game is in invite-only beta. If you have an invite code, register with it. If not, request an invite below and we will contact you if a spot opens. Access is not instant and we never promise a date."],
    ["What is SNOW GOLD?",
      "SNOW GOLD is the in-game coin you earn from quests, monsters, crafting and events. It has no cash value, is not crypto, and cannot be withdrawn or traded for money. Playing never requires a wallet."],
    ["How do referrals work?",
      "Every player gets a unique referral code. When a friend registers with a beta invite code plus your referral code, you earn SNOW GOLD as they genuinely reach milestones (hero created, tutorial complete, total level 20 and 35, first guild). Rewards are capped monthly, each milestone pays once, and duplicate accounts earn nothing. A referral code never replaces a beta invite code."],
    ["What can I do in the game?",
      `${cat.worlds.length} regions and ${cat.zones.length} areas, ${cat.quests.length} quests, nine skills, gathering, crafting, a player marketplace, guilds, parties, ${cat.coopBosses.length} cooperative bosses, arena duels, seasonal events, daily gifts and weekly challenges — with real multiplayer presence and chat.`],
    ["Are character classes playable?",
      "Yes — Kingdom 2.0 added six playable classes: Frost Knight, Aurora Ranger, Starlight Mage, Workshop Engineer, Winter Druid and Snowball Duelist, each with two specializations, three abilities and a talent tree. Your first class choice is free and existing heroes keep everything."],
    ["What data do you collect?",
      "Only what the game needs: username, hashed password, hero progress, chat, and security logs. No advertising trackers and no third-party analytics — the landing page counts anonymous visits (one per browser session per day, hashed session key, no IP stored) so we can measure launch interest honestly. An invite request stores your contact only so we can send an invite."],
  ];
  return (
    <div className="h-dvh overflow-y-auto bg-[#071a24] text-white">
      <header className="relative">
        <div className="relative h-[62dvh] min-h-[420px]">
          <WorldCanvas state={state} character={preview} target={{ x: 7, y: 7 }}
            snowOn quality="balanced" onTileClick={() => {}} onArrive={() => {}} />
          <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-[#04120f]/95 via-[#04120f]/78 to-transparent px-4 pb-16 pt-safe text-center [text-shadow:0_2px_10px_rgba(0,0,0,0.9)]">
            <div className="pt-4"><KingdomCrest size={54} /></div>
            <h1 className="ck-gold-text mt-1 font-serif text-4xl font-black sm:text-6xl">Christmas Kingdom</h1>
            <p className="mt-0.5 text-xs font-black tracking-[0.38em] text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">ETERNAL WINTER</p>
            <p className="mx-auto mt-2 max-w-xl text-sm font-medium text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)] sm:text-base">
              A living Christmas fantasy MMORPG in your browser — gather, craft, quest,
              battle and celebrate with real heroes. The scene behind this text is the real game renderer.
            </p>
          </div>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#071a24] via-[#071a24]/70 to-transparent px-4 pb-5 pt-14">
            <div className="mx-auto flex max-w-2xl flex-col items-center gap-2.5">
              <p className="ck-chip flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-black text-amber-200" role="status">
                <Icon name="ticket" size={14} />
                {beta?.mode === "open" ? "Public beta — registration open"
                  : beta?.mode === "closed" ? "Beta registration currently closed"
                  : beta?.mode === "setup" ? "First-run setup"
                  : "Invite-only beta — request an invite or enter your code"}
              </p>
              {referral.trim() && (
                <p className="ck-chip rounded-full px-3.5 py-1.5 text-xs font-bold text-emerald-100" role="status">
                  Referral code <span className="font-mono font-black text-amber-300">{referral.trim().toUpperCase()}</span> captured — it will be applied when you register.
                </p>
              )}
              <div className="flex flex-wrap justify-center gap-2">
                {beta?.mode === "open" ? (
                  <button className="ck-btn-primary flex items-center gap-2 rounded-full px-6 py-3 text-base font-black"
                    onClick={() => onAuth("register")}>
                    <Icon name="tree" size={18} /> Play now — create your hero
                  </button>
                ) : (
                  <>
                    <a href="#request-invite" className="ck-btn-primary flex items-center gap-2 rounded-full px-6 py-3 text-base font-black">
                      <Icon name="mail" size={18} /> Request a beta invite
                    </a>
                    <button className="ck-chip flex items-center gap-2 rounded-full px-6 py-3 text-base font-black text-emerald-50"
                      onClick={() => onAuth("register")}>
                      <Icon name="ticket" size={18} className="text-amber-300" /> I have an invite code
                    </button>
                  </>
                )}
                <button className="ck-chip flex items-center gap-2 rounded-full px-6 py-3 text-base font-black text-emerald-50"
                  onClick={() => onAuth("login")}>
                  <Icon name="user" size={18} className="text-amber-300" /> Log in
                </button>
              </div>
              <p className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs font-bold text-emerald-100/85" aria-label="Kingdom contents">
                <span>{cat.worlds.length} regions</span><span aria-hidden>·</span>
                <span>{cat.zones.length} areas</span><span aria-hidden>·</span>
                <span>{cat.quests.length} quests</span><span aria-hidden>·</span>
                <span>{SKILLS.length} skills</span><span aria-hidden>·</span>
                <span>{cat.coopBosses.length} co-op bosses</span><span aria-hidden>·</span>
                <span>{beta ? `${beta.onlineNow} hero${beta.onlineNow === 1 ? "" : "es"} online now (real)` : "Live multiplayer"}</span>
              </p>
            </div>
          </div>
        </div>
      </header>

      <nav aria-label="Landing page sections"
        className="sticky top-0 z-20 border-b border-amber-300/20 bg-[#071a24]/92 px-3 py-2 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-1.5">
          {([["#regions", "Regions"], ["#gameplay", "Gameplay"], ["#launch-events", "Launch events"],
            ["#guides", "Guides"], ["#portal", "Portal"], ["#community", "Community"], ["#request-invite", "Play now"]] as const).map(([href, label]) => (
            <a key={href} href={href}
              className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${href === "#request-invite"
                ? "ck-btn-primary text-white" : "bg-white/10 text-emerald-50 hover:bg-white/20"}`}>
              {label}
            </a>
          ))}
          <button className="rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-bold text-emerald-50 hover:bg-white/20"
            onClick={() => onAuth("login")}>Log in</button>
        </div>
      </nav>

      <main className="mx-auto flex max-w-5xl flex-col gap-10 px-4 pb-16 pt-8 sm:px-6">
        {(state.growth?.announcements.length ?? 0) > 0 && (
          <section aria-label="Kingdom announcements" className="flex flex-col gap-2">
            {state.growth?.announcements.map((a) => (
              <article key={a.id} className="ck-card rounded-3xl p-4">
                <h2 className="flex items-center gap-2 font-serif text-lg font-black text-amber-200">
                  <Icon name="bell" size={18} /> {a.title}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-white/85">{a.body}</p>
              </article>
            ))}
          </section>
        )}

        <section id="regions" aria-labelledby="landing-regions" className="scroll-mt-16">
          <h2 id="landing-regions" className="ck-gold-text font-serif text-3xl font-black">Fourteen worlds to explore</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/75">
            Every region is playable today with its own zones, gathering nodes, monsters and NPCs.
            Deeper regions unlock as your total level grows.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cat.worlds.map((w) => (
              <article key={w.id} className="ck-card rounded-3xl p-4">
                <h3 className="font-serif text-lg font-black" style={{ color: w.palette[0] }}>{w.name}</h3>
                <p className="mt-1 text-sm leading-relaxed text-white/80">{w.desc}</p>
                <p className="mt-2 text-xs font-bold text-amber-200">
                  {cat.zones.filter((z) => z.world === w.id).length} areas
                  {w.minTotalLevel > 0 ? ` · unlocks at total level ${w.minTotalLevel}` : " · open from the start"}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="landing-preview">
          <h2 id="landing-preview" className="ck-gold-text font-serif text-3xl font-black">Inside the kingdom</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/75">
            This is the real game renderer running live in your browser — not a screenshot and
            not concept art. Switch regions to preview each one exactly as heroes see it.
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Preview region">
            {cat.worlds.map((w) => (
              <button key={w.id} type="button" aria-pressed={previewWorld === w.id}
                onClick={() => setPreviewWorld(w.id)}
                className={`ck-tab rounded-full px-3.5 py-2 text-sm font-bold ${previewWorld === w.id ? "ck-tab-active" : "bg-white/10"}`}>
                {w.name}
              </button>
            ))}
          </div>
          <div className="relative mt-3 h-[320px] overflow-hidden rounded-3xl border border-amber-300/30 sm:h-[400px]">
            <WorldCanvas state={state} character={{ ...preview, world: previewWorld }}
              target={{ x: 7, y: 7 }} snowOn quality="low"
              onTileClick={() => {}} onArrive={() => {}} />
            <p className="ck-chip pointer-events-none absolute bottom-3 left-3 rounded-full px-3 py-1.5 text-xs font-black text-amber-200">
              Live renderer preview · {cat.worlds.find((w) => w.id === previewWorld)?.name}
              {(cat.worlds.find((w) => w.id === previewWorld)?.minTotalLevel ?? 0) > 0
                ? ` · unlocks at total level ${cat.worlds.find((w) => w.id === previewWorld)?.minTotalLevel}` : ""}
            </p>
          </div>
        </section>

        <section id="gameplay" aria-labelledby="landing-play" className="scroll-mt-16">
          <h2 id="landing-play" className="ck-gold-text font-serif text-3xl font-black">How the kingdom plays</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["scroll", "Quest & progress", `${cat.quests.length} quests across nine skills — woodcutting, mining, fishing, cooking, crafting, farming, combat, smithing and exploration. Guided tutorial and starter goals from your first login.`],
              ["dragon", "Cooperative bosses", `${cat.coopBosses.length} shared boss encounters, a royal dungeon, arena snowball duels and time trials — with fair daily reward caps, no gambling and no paid entry.`],
              ["castle", "Guilds & community", "Found or join a guild from the recruitment board, chat in global/local/guild/party/private channels, party up, and complete shared guild missions every week."],
              ["gift", "Daily & weekly rewards", "A daily gift with a fair streak (one freeze per week bridges a missed day), rotating weekly challenges, seasonal events and returning-player welcome-back gifts."],
              ["bow", "Cosmetics, never power", `${cat.cosmetics.length} cosmetic outfits, pets, mounts, emotes and decorations bought with SNOW GOLD earned in-game. Membership and season pass are architecture only — nothing is on sale for real money.`],
              ["scale", "A real player economy", "Player marketplace with transparent fees, dynamic merchant prices from real supply and demand, and a full SNOW GOLD ledger you can inspect."],
            ].map(([icon, title, body]) => (
              <article key={title} className="ck-card rounded-3xl p-4">
                <h3 className="flex items-center gap-2 font-serif text-lg font-black text-amber-100">
                  <Icon name={icon as IconName} size={20} className="text-amber-300" /> {title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-white/80">{body}</p>
              </article>
            ))}
          </div>
          <div className="ck-card mt-3 rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif text-lg font-black text-amber-100">
              <Icon name="shield" size={20} className="text-amber-300" /> Six character classes — playable now in Kingdom 2.0
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-white/80">
              Frost Knight, Aurora Ranger, Starlight Mage, Workshop Engineer, Winter Druid and Snowball
              Duelist are <b>playable today</b> — each with two specializations, three class abilities and a
              talent tree, on top of the nine skills. First class choice is free; existing heroes keep
              everything they have earned.
            </p>
          </div>
        </section>

        <section aria-labelledby="landing-events">
          <h2 id="landing-events" className="ck-gold-text font-serif text-3xl font-black">Events & seasons</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {cat.seasonEvents.slice(0, 4).map((ev) => (
              <article key={ev.id} className="ck-card rounded-3xl p-4">
                <h3 className="font-serif text-lg font-black text-amber-100">{ev.name}</h3>
                <p className="mt-1 text-sm leading-relaxed text-white/80">{ev.desc}</p>
                <p className="mt-1.5 text-xs font-semibold text-emerald-100/80">{ev.how}</p>
              </article>
            ))}
          </div>
          {(state.growth?.calendar.length ?? 0) > 0 && (
            <div className="ck-card mt-3 rounded-3xl p-4">
              <h3 className="flex items-center gap-2 font-serif text-lg font-black text-amber-100">
                <Icon name="calendar" size={19} className="text-amber-300" /> Community calendar
              </h3>
              <ul className="mt-2 flex flex-col gap-2">
                {state.growth?.calendar.slice(0, 6).map((item) => (
                  <li key={item.id} className="rounded-2xl bg-black/25 px-3.5 py-2.5 text-sm">
                    <span className="font-bold">{item.name}</span>
                    {item.live && <span className="ml-2 rounded-full bg-emerald-400/25 px-2 py-0.5 text-[11px] font-black text-emerald-200">LIVE</span>}
                    <span className="mt-0.5 block text-white/75">{item.detail}</span>
                    {item.endsAt && <span className="text-xs text-amber-200/80">Ends {new Date(item.endsAt).toLocaleString()}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section id="launch-events" aria-labelledby="landing-launch" className="scroll-mt-16">
          <h2 id="landing-launch" className="ck-gold-text font-serif text-3xl font-black">Launch events</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/75">
            The launch celebration programme, with rules and rewards published exactly as they
            run in-game. Events marked LIVE are running now; the rest open when staff switch
            them on — no dates are promised before then.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(state.launch?.events ?? []).map((ev) => (
              <article key={ev.id} className="ck-card rounded-3xl p-4">
                <h3 className="flex flex-wrap items-center gap-2 font-serif text-lg font-black text-amber-100">
                  <Icon name={ev.icon as IconName} size={20} className="text-amber-300" /> {ev.name}
                  {ev.live
                    ? <span className="rounded-full bg-emerald-400/25 px-2 py-0.5 text-[11px] font-black text-emerald-200">LIVE</span>
                    : <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-black text-white/60">NOT YET LIVE</span>}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-white/80">{ev.desc}</p>
                <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed text-white/70">
                  {ev.rules.map((r) => <li key={r}>{r}</li>)}
                </ul>
                <p className="mt-2.5 flex items-center gap-1.5 text-sm font-black text-amber-300">
                  <Coin size={15} /> {ev.rewardLabel}
                </p>
                <p className="mt-0.5 text-xs text-white/55">
                  Where: {ev.where}
                  {ev.live && ev.endsAt ? ` · ends ${new Date(ev.endsAt).toLocaleString()}` : ""}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section id="guides" aria-labelledby="landing-guides" className="scroll-mt-16">
          <h2 id="landing-guides" className="ck-gold-text font-serif text-3xl font-black">Kingdom guides</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/75">
            Search the real quest book, areas and skills — straight from the live game catalog.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-52 flex-1">
              <label className="text-sm font-semibold" htmlFor="guide-search">Search guides</label>
              <input id="guide-search" value={guideQuery} maxLength={60}
                onChange={(e) => setGuideQuery(e.target.value)}
                placeholder="e.g. dragon, mining, forest…" className={inputCls} />
            </div>
            <div className="flex gap-1.5" role="group" aria-label="Guide type">
              {([["quests", "Quests"], ["areas", "Areas"], ["skills", "Skills"]] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={guideKind === k} onClick={() => setGuideKind(k)}
                  className={`ck-tab rounded-full px-3.5 py-2.5 text-sm font-bold ${guideKind === k ? "ck-tab-active" : "bg-white/10"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {(() => {
            const q = guideQuery.trim().toLowerCase();
            const match = (text: string) => !q || text.toLowerCase().includes(q);
            if (guideKind === "quests") {
              const rows = cat.quests.filter((x) => match(`${x.name} ${x.desc} ${x.category} ${x.skill}`)).slice(0, 12);
              return rows.length === 0
                ? <p className="mt-3 text-sm text-white/65">No quests match “{guideQuery}”. Try a skill or region name.</p>
                : <ul className="mt-3 grid gap-2 sm:grid-cols-2">{rows.map((x) => (
                  <li key={x.id} className="ck-card rounded-2xl p-3.5">
                    <p className="font-serif font-black text-amber-100">{x.name}</p>
                    <p className="mt-0.5 text-sm text-white/78">{x.desc}</p>
                    <p className="mt-1 text-xs font-bold text-emerald-100/80">
                      {x.category} · {x.skill} · +{x.xp} XP · +{x.gold} SNOW GOLD{x.region ? ` · ${x.region}` : ""}
                    </p>
                  </li>))}</ul>;
            }
            if (guideKind === "areas") {
              const rows = cat.zones.filter((x) => match(`${x.name} ${x.desc} ${x.world}`)).slice(0, 12);
              return rows.length === 0
                ? <p className="mt-3 text-sm text-white/65">No areas match “{guideQuery}”.</p>
                : <ul className="mt-3 grid gap-2 sm:grid-cols-2">{rows.map((x) => (
                  <li key={x.id} className="ck-card rounded-2xl p-3.5">
                    <p className="font-serif font-black text-amber-100">{x.name}</p>
                    <p className="mt-0.5 text-sm text-white/78">{x.desc}</p>
                    <p className="mt-1 text-xs font-bold text-emerald-100/80">
                      {cat.worlds.find((w) => w.id === x.world)?.name ?? x.world}
                      {x.reqSkill ? ` · needs ${x.reqSkill} Lv ${x.reqLevel}` : ""}
                    </p>
                  </li>))}</ul>;
            }
            const rows = SKILLS.filter((s) => match(s));
            return rows.length === 0
              ? <p className="mt-3 text-sm text-white/65">No skills match “{guideQuery}”.</p>
              : <ul className="mt-3 grid gap-2 sm:grid-cols-3">{rows.map((s) => (
                <li key={s} className="ck-card rounded-2xl p-3.5">
                  <p className="flex items-center gap-2 font-serif font-black capitalize text-amber-100">
                    <SkillIcon skill={s} size={18} className="text-amber-300" /> {s}
                  </p>
                  <p className="mt-0.5 text-xs text-white/70">
                    {cat.quests.filter((x) => x.skill === s).length} quests · levels 1–50
                  </p>
                </li>))}</ul>;
          })()}
        </section>

        <section id="portal" aria-labelledby="landing-portal" className="scroll-mt-16">
          <h2 id="landing-portal" className="ck-gold-text font-serif text-3xl font-black">Player portal</h2>
          <p className="mt-1 max-w-3xl text-sm text-white/75">
            Live from the kingdom — only heroes who chose a <b>public</b> profile appear here.
            Members-only and private profiles are never shown to logged-out visitors.
            Registration stays invite-only and payments are disabled; SNOW GOLD is in-game coin
            with no cash-out.
          </p>
          {(() => {
            const portal = state.ecosystem?.portal;
            if (!portal) return <p className="mt-3 text-sm text-white/70">Portal is loading…</p>;
            const fmt = (iso: string | null) => iso
              ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—";
            return (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <div className="ck-card rounded-3xl p-4">
                  <h3 className="font-serif text-lg font-black text-amber-100">Public hero showcases</h3>
                  {portal.profiles.length === 0
                    ? <p className="mt-1 text-sm text-white/70">
                        No hero has made their profile public yet. Players choose this themselves
                        in Ecosystem → Privacy &amp; Data.
                      </p>
                    : <ul className="mt-2 flex flex-col gap-2 text-sm">
                      {portal.profiles.slice(0, 8).map((p) => (
                        <li key={p.accountId}>
                          <b>{p.heroName}</b>{p.member ? " 👑" : ""}{p.creator ? " 🎥" : ""}
                          <span className="block text-xs text-white/65">
                            Total level {p.totalLevel}
                            {p.className ? ` · ${p.className}` : ""}
                            {p.title ? ` · ${p.title}` : ""}
                            {p.guild ? ` · ${p.guild}` : ""}
                            {p.achievements ? ` · ${p.achievements.cosmeticsOwned} cosmetics` : ""}
                          </span>
                          {p.bio && <span className="block text-xs text-white/75">{p.bio}</span>}
                        </li>
                      ))}
                    </ul>}
                  <h3 className="mt-4 font-serif text-lg font-black text-amber-100">Leaderboard</h3>
                  {portal.leaders.length === 0
                    ? <p className="mt-1 text-sm text-white/70">No public heroes on the board yet.</p>
                    : <ol className="mt-1 flex flex-col gap-1 text-sm">
                      {portal.leaders.slice(0, 5).map((l, i) => (
                        <li key={l.accountId}>{i + 1}. {l.name}
                          <span className="text-white/60"> · Lv {l.totalLevel} · {l.quests} quests · {l.bossWins} boss wins</span>
                        </li>
                      ))}
                    </ol>}
                </div>
                <div className="ck-card rounded-3xl p-4">
                  <h3 className="font-serif text-lg font-black text-amber-100">Guild directory</h3>
                  {portal.guilds.length === 0
                    ? <p className="mt-1 text-sm text-white/70">No guilds founded yet.</p>
                    : <ul className="mt-2 flex flex-col gap-2 text-sm">
                      {portal.guilds.slice(0, 6).map((g) => (
                        <li key={g.id}>
                          <b>#{g.rank} {g.name}</b>{g.recruiting ? " · recruiting" : ""}
                          <span className="block text-xs text-white/65">
                            Guild level {g.level} · {g.members} members · HQ {g.hqTierName} ·
                            {" "}{g.quests} quests · {g.bossWins} boss wins
                          </span>
                          {g.pitch && <span className="block text-xs text-white/75">{g.pitch}</span>}
                        </li>
                      ))}
                    </ul>}
                  <h3 className="mt-4 font-serif text-lg font-black text-amber-100">Event calendar</h3>
                  {portal.calendar.length === 0
                    ? <p className="mt-1 text-sm text-white/70">Nothing scheduled right now.</p>
                    : <ul className="mt-1 flex flex-col gap-1.5 text-sm">
                      {portal.calendar.slice(0, 6).map((c) => (
                        <li key={c.id}><b>{c.name}</b>{c.live ? " · live" : ""}
                          <span className="block text-xs text-white/60">
                            {fmt(c.startsAt)} → {fmt(c.endsAt)}
                          </span>
                        </li>
                      ))}
                    </ul>}
                </div>
                <div className="ck-card rounded-3xl p-4">
                  <h3 className="font-serif text-lg font-black text-amber-100">Approved creators</h3>
                  {portal.creators.length === 0
                    ? <p className="mt-1 text-sm text-white/70">No approved creators yet.</p>
                    : <ul className="mt-2 flex flex-col gap-2 text-sm">
                      {portal.creators.slice(0, 6).map((c) => (
                        <li key={c.accountId}>
                          <b>🎥 {c.heroName}</b>
                          <span className="text-white/60"> · {c.platform}</span>
                          {c.videos.slice(0, 3).map((v) => (
                            <span key={v.id} className="block text-xs">
                              ▶️ <a href={v.url} target="_blank" rel="noreferrer"
                                className="font-bold text-sky-200 underline">{v.title}</a>
                            </span>
                          ))}
                          {c.campaigns.map((x) => (
                            <span key={x.id} className="block text-xs text-white/70">
                              📣 {x.title}{x.live ? " · live" : ""} · {fmt(x.startsAt)} → {fmt(x.endsAt)}
                            </span>
                          ))}
                        </li>
                      ))}
                    </ul>}
                  <h3 className="mt-4 font-serif text-lg font-black text-amber-100">Sponsors</h3>
                  {portal.sponsors.length === 0
                    ? <p className="mt-1 text-sm text-white/70">
                        No sponsor is displayed right now. Sponsors appear only with an approved
                        agreement, active status and inside their campaign window — and never
                        affect gameplay, rewards or rankings.
                      </p>
                    : <ul className="mt-1 flex flex-col gap-1.5 text-sm">
                      {portal.sponsors.map((s) => (
                        <li key={s.id}><b>{s.brand}</b>
                          <span className="text-white/60"> · {s.campaignType.replace(/_/g, " ")}
                            {s.placement ? ` · ${s.placement}` : ""}</span>
                        </li>
                      ))}
                    </ul>}
                </div>
                <div className="ck-card rounded-3xl p-4">
                  <h3 className="font-serif text-lg font-black text-amber-100">Player marketplace</h3>
                  <p className="mt-1 text-xs text-white/65">{portal.market.feeNote}</p>
                  {portal.market.cosmeticListings.length === 0
                    && portal.market.itemListings.length === 0
                    ? <p className="mt-2 text-sm text-white/70">No listings right now.</p>
                    : <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                      {portal.market.cosmeticListings.slice(0, 5).map((l) => (
                        <li key={l.id}>{l.icon} <b>{l.name}</b>
                          <span className="text-white/60"> · {l.price.toLocaleString()} SNOW GOLD · {l.sellerName}</span>
                        </li>
                      ))}
                      {portal.market.itemListings.slice(0, 5).map((l) => (
                        <li key={l.id}>{l.icon} <b>{l.name} × {l.qty}</b>
                          <span className="text-white/60"> · {l.price.toLocaleString()} SNOW GOLD · {l.seller}</span>
                        </li>
                      ))}
                    </ul>}
                  <p className="mt-2 text-xs text-white/60">
                    Cosmetic trading is escrowed server-side with verified purchase provenance.
                    Earned, membership and season cosmetics can never be traded.
                  </p>
                </div>
              </div>
            );
          })()}
        </section>

        <section id="community" aria-labelledby="landing-community" className="scroll-mt-16">
          <h2 id="landing-community" className="ck-gold-text font-serif text-3xl font-black">Community & Discord</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/75">
            The in-game Community Hub runs announcements, guild recruitment, player profiles and
            the event calendar today. The official Discord mirrors it with the channel structure
            below.
            {state.launch?.links.discord
              ? " Join us there:"
              : " The Discord invite link appears here as soon as the owner opens the server — we won't link a fake one."}
          </p>
          {Object.keys(state.launch?.links ?? {}).length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(state.launch?.links ?? {}).map(([kind, url]) => (
                <a key={kind} href={url} target="_blank" rel="noreferrer"
                  className="ck-chip flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-black capitalize text-emerald-50">
                  <Icon name="globe" size={15} className="text-amber-300" />
                  {kind === "x" ? "X" : kind} ↗
                </a>
              ))}
            </div>
          )}
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {(state.launch?.discordChannels ?? []).map((c) => (
              <article key={c.name} className="ck-card rounded-2xl p-3.5">
                <h3 className="font-serif font-black text-amber-100">{c.name}</h3>
                <p className="mt-0.5 text-sm text-white/78">{c.purpose}</p>
                <p className="mt-1 text-xs text-white/55">{c.whoPosts} · {c.rules}</p>
              </article>
            ))}
          </div>
          <details className="ck-card mt-3 rounded-2xl p-4">
            <summary className="cursor-pointer font-serif font-black text-amber-100">
              Moderation & anti-spam rules
            </summary>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-white/80">
              {(state.launch?.discordModeration ?? []).map((r) => <li key={r}>{r}</li>)}
            </ul>
          </details>
        </section>

        <section aria-labelledby="landing-referral" className="ck-card rounded-3xl p-5">
          <h2 id="landing-referral" className="flex items-center gap-2 font-serif text-2xl font-black text-amber-100">
            <Icon name="gift" size={24} className="text-amber-300" /> Invited by a friend?
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-white/80">
            Enter their referral code to check it, then register with your beta invite code —
            your friend earns SNOW GOLD as you reach verified milestones, and you get a welcome gift.
            A referral code never replaces a beta invite code.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <div className="flex-1">
              <label className="text-sm font-semibold" htmlFor="landing-referral">Referral code</label>
              <input id="landing-referral" {...FIELDS.growthPublic.referralCode} value={referral}
                onChange={(e) => setReferral(e.target.value)} placeholder="CK-XXXX-XXXX" className={inputCls} />
            </div>
            <button type="button" disabled={busy} onClick={() => void checkReferral()}
              className="self-end rounded-full bg-white/15 px-5 py-3 font-black disabled:opacity-50">
              Check code
            </button>
          </div>
          {referralCheck && (
            <p className={`mt-2.5 text-sm font-semibold ${referralCheck.ok ? "text-emerald-200" : "text-red-300"}`} role="status">
              {referralCheck.text}
            </p>
          )}
          <ul className="mt-3 grid gap-1.5 text-sm text-white/80 sm:grid-cols-2">
            {(state.growth?.referralMilestones ?? []).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-xl bg-black/25 px-3 py-2">
                <span>{m.name}</span>
                <span className="flex items-center gap-1 font-black text-amber-300"><Coin size={14} /> {m.rewardGold}</span>
              </li>
            ))}
          </ul>
        </section>

        <section id="request-invite" aria-labelledby="landing-invite" className="ck-card scroll-mt-4 rounded-3xl p-5">
          <h2 id="landing-invite" className="flex items-center gap-2 font-serif text-2xl font-black text-amber-100">
            <Icon name="mail" size={24} className="text-amber-300" />
            {beta?.mode === "open" ? "Registration is open" : "Request a beta invite"}
          </h2>
          {beta?.mode === "open" ? (
            <>
              <p className="mt-1.5 text-sm leading-relaxed text-white/80">
                Public beta registration is open — no invite needed.
              </p>
              <button className="ck-btn-primary mt-3 rounded-full px-6 py-3 font-black" onClick={() => onAuth("register")}>
                Create your account
              </button>
            </>
          ) : (
            <>
              <p className="mt-1.5 text-sm leading-relaxed text-white/80">
                Christmas Kingdom is in <b>invite-only beta</b> while we harden the game for public launch.
                Leave a contact and we will send an invite code if a spot opens — access is not instant,
                and your contact is stored only to send that invite.
              </p>
              <form onSubmit={(e) => void requestInvite(e)} className="mt-3">
                <label className="text-sm font-semibold" htmlFor="invite-contact">Email or handle we can reach you at</label>
                <input id="invite-contact" {...FIELDS.growthPublic.contact} value={contact}
                  onChange={(e) => setContact(e.target.value)} placeholder="you@example.com or @handle" className={inputCls} />
                <label className="mt-3 block text-sm font-semibold" htmlFor="invite-username">
                  Desired username <span className="font-normal text-white/55">(optional)</span>
                </label>
                <input id="invite-username" {...FIELDS.growthPublic.desiredUsername} value={desiredUsername}
                  onChange={(e) => setDesiredUsername(e.target.value)} placeholder="e.g. SnowyHero" className={inputCls} />
                <label className="mt-3 block text-sm font-semibold" htmlFor="invite-message">
                  Anything we should know? <span className="font-normal text-white/55">(optional)</span>
                </label>
                <textarea id="invite-message" {...FIELDS.growthPublic.message} value={message} rows={3}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Creator, guild leader, returning tester…" className={inputCls} />
                {inviteResult && (
                  <p className={`mt-2.5 text-sm font-semibold ${inviteResult.ok ? "text-emerald-200" : "text-red-300"}`} role="status">
                    {inviteResult.text}
                  </p>
                )}
                <button type="submit" disabled={busy}
                  className="ck-btn-primary mt-4 flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-lg font-black disabled:opacity-50">
                  <Icon name="mail" size={19} /> {busy ? "Sending…" : "Request invite"}
                </button>
                <p className="mt-2 text-center text-xs text-white/55">
                  Already have a code?{" "}
                  <button type="button" className="font-black text-amber-300 underline" onClick={() => onAuth("register")}>
                    Register with your invite code
                  </button>
                </p>
              </form>
            </>
          )}
        </section>

        <section aria-labelledby="landing-faq">
          <h2 id="landing-faq" className="ck-gold-text font-serif text-3xl font-black">Questions</h2>
          <div className="mt-4 flex flex-col gap-1.5">
            {faqs.map(([q, a]) => (
              <div key={q} className="ck-card rounded-2xl">
                <button aria-label={`Answer: ${q}`} aria-expanded={faqOpen === q}
                  onClick={() => setFaqOpen(faqOpen === q ? null : q)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left font-bold">
                  <span>{q}</span><span aria-hidden>{faqOpen === q ? "▾" : "▸"}</span>
                </button>
                {faqOpen === q && <p className="px-4 pb-3.5 text-sm leading-relaxed text-white/85">{a}</p>}
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-2">
            <StatusCard state={state} />
            <LegalSections />
          </div>
        </section>

        <footer className="border-t border-amber-300/20 pt-5 text-center text-xs leading-relaxed text-white/55">
          <p>Christmas Kingdom: Eternal Winter · {beta?.version ?? "Beta"} · Free to play · Cosmetic-only store · No pay-to-win, no gambling, no loot boxes</p>
          <p>SNOW GOLD is in-game coin only — never cash, crypto or an investment. Payments are not enabled; real-money revenue is $0.</p>
        </footer>
      </main>
    </div>
  );
}

function CreateCharacter({ state, run }: { state: GameState; run: RunFn }) {
  const [name, setName] = useState("");
  const [outfit, setOutfit] = useState("red");
  const [hair, setHair] = useState("brown");
  const [pet, setPet] = useState("penguin");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const preview: CharState = useMemo(() => ({
    name: name || "Hero", outfit, hair, pet, world: "village", x: 7, y: 7,
    hp: 100, maxHp: 100, gold: 50, skills: {}, inventory: {}, bank: {}, equipment: {},
    counters: {}, activeQuests: {}, doneQuests: [], eventClaims: {}, nodeReadyAt: {},
    battle: null, lastDaily: "", dailyStreak: 0, createdAt: Date.now(),
    energy: 100, maxEnergy: 100, lastEnergyAt: Date.now(), lastMoveAt: Date.now(),
    claimedAchievements: [],
    discoveredWorlds: ["village"], discoveredZones: ["festival_square"], workshopLevel: 0,
    delivery: null, dungeon: null, dungeonCooldownUntil: 0, trial: null, bestTrialMs: 0,
    contest: null, questCooldowns: {}, arenaRating: 1000, cosmetics: [], equippedCosmetics: {}, badges: [], giftsFound: [], expeditionDone: [], twelveDaysDone: [],
  }), [name, outfit, hair, pet]);
  const randomName = () => {
    const first = ["Snowy", "Frost", "Aurora", "Jingle", "Winter", "Crystal", "Merry", "Starlight", "Peppermint", "North"];
    const second = ["Prasad", "Fox", "Pine", "Bell", "Star", "Reindeer", "Elf", "Knight", "Warden", "Song"];
    setName(`${first[Math.floor(Math.random() * first.length)]}${second[Math.floor(Math.random() * second.length)]}`);
    setError("");
  };
  const randomLook = () => {
    const pick = (obj: Record<string, string>) => Object.keys(obj)[Math.floor(Math.random() * Object.keys(obj).length)] ?? "red";
    setOutfit(pick(OUTFITS)); setHair(pick(HAIRS)); setPet(pick(PETS));
  };

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#071a24] text-white lg:flex-row">
      <div className="relative min-h-0 flex-1">
        <WorldCanvas state={state} character={preview} target={{ x: 7, y: 7 }} snowOn quality="balanced" onTileClick={() => {}} onArrive={() => {}} />
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-emerald-950/85 via-emerald-950/50 to-transparent px-4 pb-10 pt-safe text-center">
          <p className="pt-4 text-[11px] font-black tracking-[0.42em] text-emerald-100/85" aria-hidden>✦ ✦ ✦</p>
          <h1 className="ck-gold-text font-serif text-4xl font-black sm:text-5xl">Creation Studio</h1>
          <p className="mt-0.5 text-xs font-black tracking-[0.38em] text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">CHRISTMAS KINGDOM · ETERNAL WINTER</p>
          <p className="mx-auto mt-1.5 max-w-md text-sm font-medium text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
            Your hero previews live in Christmas Village — outfit, hair and companion update as you choose.
          </p>
        </div>
        <div className="pointer-events-none absolute bottom-3 left-1/2 hidden -translate-x-1/2 items-center gap-3 rounded-full border border-amber-300/40 bg-[#0b2e2a]/90 px-5 py-2.5 shadow-xl md:flex" aria-label="Hero preview summary">
          <span className="ck-portrait flex h-11 w-11 items-center justify-center rounded-2xl text-white"
            style={{ background: `linear-gradient(160deg, ${OUTFITS[outfit] ?? "#d63a2f"}, #0b2e2a 130%)` }} aria-hidden>
            <PetIcon pet={pet} size={26} />
          </span>
          <span className="text-left">
            <span className="ck-gold-text block font-serif text-lg font-black leading-tight">{name.trim() || "Your hero"}</span>
            <span className="block text-xs capitalize text-emerald-100/85">{outfit} outfit · {hair} hair · {pet === "none" ? "no companion" : `${pet} companion`}</span>
          </span>
        </div>
      </div>
      <form className="ck-sheet z-10 max-h-[68%] overflow-y-auto rounded-t-3xl px-5 pb-safe pt-4 sm:px-7 lg:max-h-none lg:w-[470px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-amber-300/25 lg:pt-8"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length < 2) { setError("Give your hero a name (at least 2 characters)."); return; }
          setBusy(true);
          void run(api.createCharacter({ name: name.trim(), outfit, hair, pet }))
            .finally(() => setBusy(false));
        }}>
        <div className="pb-5">
          <h2 className="ck-gold-text flex items-center gap-2 font-serif text-2xl font-black">
            <Icon name="sparkle" size={24} className="text-amber-300" /> Design your hero
          </h2>
          <p className="mt-1 text-sm text-white/70">Signed in as @{state.account?.username}. One hero per account — you can change outfit, hair and pet later in Settings.</p>
          <label className="mt-4 block text-sm font-semibold" htmlFor="hero-name">Character name</label>
          <div className="flex gap-2">
            <input id="hero-name" {...FIELDS.createCharacter.name} value={name} placeholder="e.g. SnowyPrasad"
              onChange={(e) => { setName(e.target.value); setError(""); }}
              className="ck-input min-w-0 flex-1 rounded-2xl border border-white/20 bg-black/35 px-4 py-3 text-white placeholder:text-white/40" />
            <button type="button" onClick={randomName} aria-label="Generate a random hero name"
              className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-white/10 px-3.5 font-bold">
              <Icon name="dice" size={17} className="text-amber-300" /> Random
            </button>
          </div>
          {error && <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-red-300" role="alert"><Icon name="warn" size={15} /> {error}</p>}
          <p className="mt-4 text-sm font-semibold">Outfit colour <span className="capitalize text-white/55">· {outfit}</span></p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {Object.entries(OUTFITS).map(([k, color]) => (
              <button key={k} type="button" aria-label={`Outfit ${k}`} aria-pressed={outfit === k} onClick={() => setOutfit(k)} title={k}
                className={`h-11 w-11 rounded-full border-4 ${outfit === k ? "border-amber-300" : "border-white/20"}`} style={{ background: color }} />
            ))}
          </div>
          <p className="mt-4 text-sm font-semibold">Hair colour <span className="capitalize text-white/55">· {hair}</span></p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {Object.entries(HAIRS).map(([k, color]) => (
              <button key={k} type="button" aria-label={`Hair ${k}`} aria-pressed={hair === k} onClick={() => setHair(k)} title={k}
                className={`h-11 w-11 rounded-full border-4 ${hair === k ? "border-amber-300" : "border-white/20"}`} style={{ background: color }} />
            ))}
          </div>
          <p className="mt-4 text-sm font-semibold">Companion pet <span className="capitalize text-white/55">· {pet}</span></p>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {Object.keys(PETS).map((k) => (
              <button key={k} type="button" aria-label={`Pet ${k}`} aria-pressed={pet === k} onClick={() => setPet(k)}
                className={`flex flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-xs font-bold capitalize ${pet === k ? "bg-amber-400/30 ring-2 ring-amber-300" : "bg-white/10"}`}>
                <PetIcon pet={k} size={28} /> {k}
              </button>
            ))}
          </div>
          <button type="button" onClick={randomLook}
            className="mt-3 flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm font-bold">
            <Icon name="dice" size={16} className="text-amber-300" /> Randomize look
          </button>
          <div className="ck-card mt-4 rounded-2xl p-3.5 text-sm">
            <p className="flex items-center gap-2 font-serif font-bold text-amber-200"><Icon name="gift" size={17} /> Starting kit</p>
            <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-white/80">
              <span className="flex items-center gap-1"><Coin size={14} /> 50 SNOW GOLD</span>
              <span className="flex items-center gap-1"><Icon name="heart" size={14} className="text-rose-300" /> 100 HP</span>
              <span className="flex items-center gap-1"><Icon name="bolt" size={14} className="text-amber-300" /> 100 energy</span>
              <span>2× Gingerbread · 2× Pine Wood</span>
              <span className="flex items-center gap-1"><Icon name="pin" size={14} className="text-amber-300" /> Christmas Village</span>
            </p>
          </div>
          <button type="submit" disabled={busy} className="ck-btn-primary mt-5 flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-lg font-black">
            <Icon name="tree" size={20} /> {busy ? "Creating your hero…" : "Enter Christmas Village"}
          </button>
          <p className="mt-2.5 text-center text-xs text-white/60">Free to play · SNOW GOLD is in-game coin only, never cash or crypto</p>
        </div>
      </form>
    </div>
  );
}

export interface PanelProps {
  panel: Panel; state: GameState; ch: CharState; run: RunFn;
  toast: (t: string, ok?: boolean) => void;
  setPanel: (p: Panel) => void;
  snowOn: boolean; setSnowOn: (b: boolean) => void;
  soundOn: boolean; setSoundOn: (b: boolean) => void;
  quality?: GraphicsQuality; setQuality?: (q: GraphicsQuality) => void;
  admin: AdminData | null; setAdmin: (a: AdminData | null) => void;
  mp: MpState | null;
  pmTarget: PlayerSummary | null; setPmTarget: (p: PlayerSummary | null) => void;
  pinnedQuests?: string[]; togglePin?: (questId: string) => void;
  onCharacterSelect?: () => void;
}

function Panels(props: PanelProps) {
  const { panel, state, ch } = props;
  const cat = state.catalog;
  switch (panel) {
    case "bag": return <BagPanel {...props} />;
    case "character": return <CharacterPanel {...props} />;
    case "equipment": return <EquipmentPanel {...props} />;
    case "quests": return <QuestsPanel {...props} />;
    case "skills": return <SkillsPanel {...props} />;
    case "craft": return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-white/75">Craft anywhere — advanced recipes need a workshop bench upgrade and must be crafted in Santa's Workshop (your bench: level {ch.workshopLevel}/3). Ingredients are checked by the server.</p>
        {cat.recipes.map((r) => {
          const lvl = levelForXp(ch.skills[r.skill] ?? 0);
          const can = lvl >= r.minLevel && (!r.reqWorkshop || (ch.workshopLevel >= r.reqWorkshop && ch.world === "workshop"))
            && Object.entries(r.inputs).every(([i, q]) => (ch.inventory[i] ?? 0) >= q);
          return (
            <div key={r.id} className="flex items-center gap-3 ck-card rounded-2xl p-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-black/30 text-amber-200" aria-hidden><CatalogIcon id={r.output} name={r.name} size={26} /></span>
              <div className="min-w-[150px] flex-1">
                <p className="font-semibold">{r.name}</p>
                <p className="text-xs text-white/70">
                  {Object.entries(r.inputs).map(([i, q]) => `${q}× ${cat.items[i]?.name} (have ${ch.inventory[i] ?? 0})`).join(" + ")}
                </p>
                <p className="text-xs text-amber-200">{r.skill} Lv {r.minLevel}+ · +{r.xp} XP · sells for {cat.items[r.output]?.sell} SNOW GOLD{r.reqWorkshop ? ` ·  bench Lv ${r.reqWorkshop} in Workshop` : ""}</p>
              </div>
              <button aria-label={`Craft ${r.name}`} disabled={!can}
                onClick={() => void props.run(api.craft({ recipeId: r.id }))}
                className="shrink-0 rounded-full bg-[#1e8a4c] px-4 py-2 font-bold disabled:opacity-35">Craft</button>
            </div>
          );
        })}
      </div>
    );
    case "shop": return <ShopPanel key="shop" {...props} />;
    case "market": return <ShopPanel key="market" {...props} />;
    case "cosmetics": return <ShopPanel key="cosmetics" {...props} />;
    case "events": return <EventsPanel {...props} />;
    case "map": return <MapPanel {...props} />;
    case "dungeon": return <DungeonPanel {...props} />;
    case "boss": return <BossPanel {...props} />;
    case "workshop": return <WorkshopPanel {...props} />;
    case "arena": return <ArenaPanel {...props} />;
    case "chat": return <ChatPanel {...props} />;
    case "people": return <PeoplePanel key="people" {...props} />;
    case "friends": return <PeoplePanel key="friends" {...props} />;
    case "guild": return <PeoplePanel key="guild" {...props} />;
    case "leaders": return <LeadersPanel {...props} />;
    case "achievements": return <AchievementsPanel {...props} />;
    case "admin": return <AdminPanel {...props} />;
    case "settings": return <SettingsPanel {...props} />;
    case "plus": return <KingdomPlusPanel {...props} />;
    case "growth": return <GrowthPanel {...props} />;
    case "community": return <CommunityPanel {...props} />;
    case "expansion": return <ExpansionPanel {...props} />;
    case "gamemaster": return <GameMasterPanel {...props} />;
    case "ecosystem": return <EcosystemPanel {...props} />;
    case "more": return <MorePanel {...props} />;
    default: return null;
  }
}

export function ItemRow({ glyphId, glyphKind, name, rarity, qty, sub, children }: {
  glyphId: string; glyphKind?: string; name: string; rarity: string; qty?: number; sub?: string; children?: React.ReactNode;
}) {
  const rarityColor = RARITY_COLOR[rarity] ?? "#ffffff";
  return (
    <div className="ck-card flex flex-wrap items-center gap-3 rounded-2xl p-3" style={{ borderColor: `${rarityColor}55` }}>
      <span className="ck-inv-slot flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border"
        style={{ borderColor: `${rarityColor}88`, color: rarityColor, boxShadow: `inset 0 0 18px ${rarityColor}33` }} aria-hidden>
        <CatalogIcon id={glyphId} name={name} kind={glyphKind ?? ""} size={26} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{name}{qty !== undefined ? ` × ${qty}` : ""}</p>
        <p className="text-xs font-semibold" style={{ color: RARITY_COLOR[rarity] ?? "#fff" }}>{rarity}</p>
        {sub && <p className="text-xs text-white/65">{sub}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-1.5">{children}</div>
    </div>
  );
}
export const smallBtn = "rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold";

const EQUIP_SLOTS = ["weapon", "tool", "outfit", "pet", "mount"] as const;
const SLOT_LABEL: Record<string, string> = { weapon: "Weapon", tool: "Tool", outfit: "Outfit", pet: "Pet", mount: "Mount" };
const SLOT_ICON: Record<string, IconName> = { weapon: "sword", tool: "wrench", outfit: "shirt", pet: "paw", mount: "reindeer" };

function CharacterPanel({ state, ch, setPanel, mp }: PanelProps) {
  const cat = state.catalog;
  const totalLevel = SKILLS.reduce((sum, k) => sum + levelForXp(ch.skills[k] ?? 0), 0);
  const totalXp = SKILLS.reduce((sum, k) => sum + (ch.skills[k] ?? 0), 0);
  const worldName = cat.worlds.find((w) => w.id === ch.world)?.name ?? ch.world;
  const zone = zoneAt(cat.zones, ch.world, ch.x, ch.y);
  const stats: [string, string][] = [
    ["Total level", String(totalLevel)],
    ["Total XP", totalXp.toLocaleString()],
    ["Attack power", String(attackPowerOf(state, ch))],
    ["Combat level", String(levelForXp(ch.skills.combat ?? 0))],
    ["Health", `${ch.hp} / ${ch.maxHp}`],
    ["Energy", `${ch.energy} / ${ch.maxEnergy}`],
    ["SNOW GOLD", ch.gold.toLocaleString()],
    ["Arena rating", String(ch.arenaRating)],
    ["Quests completed", `${ch.doneQuests.length} / ${cat.quests.length}`],
    ["Monsters defeated", String(ch.counters.kill_monster ?? 0)],
    ["Boss victories", String(ch.counters.boss_win ?? 0)],
    ["Dungeon clears", String(ch.counters.dungeon_clear ?? 0)],
    ["Areas discovered", `${ch.discoveredZones.length} / ${cat.zones.length}`],
    ["Daily streak", `${ch.dailyStreak} day${ch.dailyStreak === 1 ? "" : "s"}`],
    ["Workshop bench", `Level ${ch.workshopLevel} / 3`],
    ["Hero since", new Date(ch.createdAt).toLocaleDateString()],
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card flex items-center gap-4 rounded-3xl p-4">
        <span className="ck-portrait flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl text-white"
          style={{ background: `linear-gradient(160deg, ${OUTFITS[ch.outfit] ?? "#d63a2f"}, #0b2e2a 130%)` }} aria-hidden>
          <PetIcon pet={ch.pet} size={46} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="ck-gold-text truncate font-serif text-2xl font-black">{ch.name}</p>
          <p className="text-sm text-emerald-100/85">
            @{state.account?.username} · {state.account?.role.replace(/_/g, " ")}
            {mp?.guild ? ` · ${mp.guild.name} (${mp.guild.myRole})` : " · no guild yet"}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-white/75">
            <Icon name="pin" size={14} className="text-amber-300" /> {worldName}{zone ? ` · ${zone.name}` : ""} · tile {Math.round(ch.x)}, {Math.round(ch.y)}
          </p>
          <p className="text-xs capitalize text-white/60">{ch.outfit} outfit · {ch.hair} hair · {ch.pet === "none" ? "no companion" : `${ch.pet} companion`}</p>
          {state.commercial?.membership.active && (
            <button className="mt-1 flex items-center gap-1 rounded-full border border-amber-300/60 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-black text-amber-200"
              aria-label="Kingdom Member — open Kingdom Plus" onClick={() => setPanel("plus")}>
              <Icon name="crown" size={12} /> KINGDOM MEMBER
              {state.commercial.membership.expiresAt ? ` · until ${new Date(state.commercial.membership.expiresAt).toLocaleDateString()}` : ""}
            </button>
          )}
        </div>
      </div>

      <div>
        <h3 className="flex items-center gap-2 font-serif font-bold text-amber-200"><Icon name="chart" size={17} /> Hero statistics</h3>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {stats.map(([label, value]) => (
            <div key={label} className="ck-card rounded-2xl px-3 py-2.5 text-center">
              <p className="truncate font-serif text-base font-black text-amber-300">{value}</p>
              <p className="text-[11px] font-semibold text-white/65">{label}</p>
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-white/55">Attack power = 6 + combat level + equipped item power, exactly as the server computes battle damage.</p>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-serif font-bold text-amber-200"><Icon name="shield" size={17} /> Equipment</h3>
          <button className={smallBtn} onClick={() => setPanel("equipment")}>Manage equipment</button>
        </div>
        <div className="mt-2 grid grid-cols-5 gap-1.5">
          {EQUIP_SLOTS.map((slot) => {
            const id = ch.equipment[slot];
            const def = id ? cat.items[id] : undefined;
            const color = def ? (RARITY_COLOR[def.rarity] ?? "#fff") : "rgba(255,255,255,0.35)";
            return (
              <button key={slot} onClick={() => setPanel("equipment")}
                aria-label={def ? `${SLOT_LABEL[slot]}: ${def.name}, ${def.rarity}. Manage equipment` : `${SLOT_LABEL[slot]} slot empty. Manage equipment`}
                className="ck-inv-slot flex flex-col items-center gap-1 rounded-2xl border px-1 py-2.5 text-center"
                style={{ borderColor: `${color}77`, color }}>
                {def ? <CatalogIcon id={def.id} name={def.name} size={24} /> : <Icon name={SLOT_ICON[slot] ?? "sparkle"} size={24} className="opacity-50" />}
                <span className="w-full truncate text-[10px] font-bold leading-tight text-white/85">{def?.name ?? SLOT_LABEL[slot]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="ck-card rounded-2xl p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-serif font-bold text-amber-200"><Icon name="bow" size={17} /> Equipped cosmetics</h3>
          <button className={smallBtn} onClick={() => setPanel("cosmetics")}>Collection</button>
        </div>
        {Object.keys(ch.equippedCosmetics).length === 0
          ? <p className="mt-1.5 text-sm text-white/70">Nothing equipped yet. Outfits and pets are drawn in the world; weapon skins, themes, town decorations and character cosmetics show here on your hero card.</p>
          : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Object.entries(ch.equippedCosmetics).map(([category, id]) => (
                <span key={category} className="rounded-full border border-sky-300/40 bg-sky-400/15 px-2.5 py-1 text-xs font-bold text-sky-100">
                  {category.replace(/_/g, " ")}: {cat.cosmetics.find((c) => c.id === id)?.name ?? id}
                </span>
              ))}
            </div>
          )}
        <button className={`${smallBtn} mt-2.5`} onClick={() => setPanel("plus")}>Kingdom Plus · membership & season pass</button>
      </div>

      <div className="ck-card rounded-2xl p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-serif font-bold text-amber-200"><Icon name="medal" size={17} /> Achievements & badges</h3>
          <button className={smallBtn} onClick={() => setPanel("achievements")}>Open gallery</button>
        </div>
        <p className="mt-1.5 text-sm text-white/80">
          {ch.claimedAchievements.length}/{cat.achievements.length} achievements claimed · {ch.badges.length}/{cat.badges.length} event badges
          {ch.cosmetics.length > 0 ? ` · ${ch.cosmetics.length} cosmetics owned` : ""}
        </p>
        {ch.badges.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ch.badges.map((b) => (
              <span key={b} className="flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-200">
                <Icon name="medal" size={13} /> {cat.badges.find((x) => x.id === b)?.name ?? b}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button className="ck-card ck-card-hover flex items-center justify-center gap-2 rounded-2xl py-3 font-bold" onClick={() => setPanel("skills")}>
          <Icon name="chart" size={18} className="text-amber-300" /> Skills
        </button>
        <button className="ck-card ck-card-hover flex items-center justify-center gap-2 rounded-2xl py-3 font-bold" onClick={() => setPanel("settings")}>
          <Icon name="gear" size={18} className="text-amber-300" /> Appearance & settings
        </button>
      </div>
    </div>
  );
}

function EquipmentPanel({ state, ch, run, setPanel }: PanelProps) {
  const cat = state.catalog;
  const equippables = Object.entries(ch.inventory)
    .filter(([id]) => cat.items[id]?.slot)
    .sort((a, b) => (cat.items[b[0]]?.power ?? 0) - (cat.items[a[0]]?.power ?? 0));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-white/75">
        Attack power <b className="text-amber-300">{attackPowerOf(state, ch)}</b> — weapon, tool, outfit, pet and mount power all count in battle.
        Equip and unequip are validated by the server, including skill requirements.
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {EQUIP_SLOTS.map((slot) => {
          const id = ch.equipment[slot];
          const def = id ? cat.items[id] : undefined;
          const color = def ? (RARITY_COLOR[def.rarity] ?? "#fff") : "rgba(255,255,255,0.4)";
          return (
            <div key={slot} className="ck-card rounded-2xl p-3 text-center" style={{ borderColor: `${color}55` }}>
              <p className="flex items-center justify-center gap-1.5 text-[11px] font-black tracking-wide text-white/60">
                <Icon name={SLOT_ICON[slot] ?? "sparkle"} size={14} /> {(SLOT_LABEL[slot] ?? slot).toUpperCase()}
              </p>
              <span className="ck-inv-slot mx-auto mt-2 flex h-14 w-14 items-center justify-center rounded-2xl border"
                style={{ borderColor: `${color}88`, color }} aria-hidden>
                {def ? <CatalogIcon id={def.id} name={def.name} size={30} /> : <Icon name={SLOT_ICON[slot] ?? "sparkle"} size={28} className="opacity-40" />}
              </span>
              <p className="mt-2 truncate text-sm font-bold">{def?.name ?? "Empty slot"}</p>
              <p className="text-xs" style={{ color }}>{def ? `${def.rarity} · +${def.power ?? 0} power` : "Nothing equipped"}</p>
              {def && (
                <button aria-label={`Unequip ${def.name}`} className={`${smallBtn} mt-2`}
                  onClick={() => void run(api.unequip({ slot }))}>Unequip</button>
              )}
            </div>
          );
        })}
        <button className="ck-card ck-card-hover flex flex-col items-center justify-center gap-1.5 rounded-2xl p-3 font-bold" onClick={() => setPanel("bag")}>
          <Icon name="bag" size={26} className="text-amber-300" /> Open backpack
          <span className="text-xs font-semibold text-white/60">{Object.keys(ch.inventory).length} item stacks</span>
        </button>
      </div>
      <h3 className="font-serif font-bold text-amber-200">Equippable in your bag</h3>
      {equippables.length === 0 && (
        <p className="text-sm text-white/65">No weapons, tools, outfits, pets or mounts in your bag yet — craft them, buy them from Merry, or win them from monsters and events.</p>
      )}
      <div className="flex flex-col gap-2">
        {equippables.map(([id, qty]) => {
          const def = cat.items[id];
          if (!def) return null;
          const equipped = def.slot ? ch.equipment[def.slot] === id : false;
          const reqMet = !def.reqSkill || !def.reqLevel || levelForXp(ch.skills[def.reqSkill] ?? 0) >= def.reqLevel;
          return (
            <ItemRow key={id} glyphId={def.id} name={def.name} rarity={def.rarity} qty={qty}
              sub={`${SLOT_LABEL[def.slot ?? ""] ?? def.slot} · +${def.power ?? 0} power${def.reqSkill ? ` · needs ${def.reqSkill} Lv ${def.reqLevel}${reqMet ? " (met)" : " (not met)"}` : ""}. ${def.desc}`}>
              {equipped
                ? <span className="rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-bold">Equipped</span>
                : (
                  <button aria-label={`Equip ${def.name}`} disabled={!reqMet}
                    className="rounded-full bg-[#1e8a4c] px-3.5 py-1.5 text-xs font-bold disabled:opacity-35"
                    onClick={() => void run(api.useItem({ item: id }))}>Equip</button>
                )}
            </ItemRow>
          );
        })}
      </div>
    </div>
  );
}

function SkillsPanel({ state, ch }: PanelProps) {
  const cat = state.catalog;
  const totalLevel = SKILLS.reduce((sum, k) => sum + levelForXp(ch.skills[k] ?? 0), 0);
  const totalXp = SKILLS.reduce((sum, k) => sum + (ch.skills[k] ?? 0), 0);
  const nextUnlock = (skill: string, lvl: number): string => {
    const node = cat.nodes.filter((n) => n.skill === skill && n.minLevel > lvl).sort((a, b) => a.minLevel - b.minLevel)[0];
    const recipe = cat.recipes.filter((r) => r.skill === skill && r.minLevel > lvl).sort((a, b) => a.minLevel - b.minLevel)[0];
    const gear = Object.values(cat.items).filter((i) => i.reqSkill === skill && (i.reqLevel ?? 0) > lvl).sort((a, b) => (a.reqLevel ?? 0) - (b.reqLevel ?? 0))[0];
    const options = [
      node ? { lvl: node.minLevel, text: `${node.label} at Lv ${node.minLevel}` } : null,
      recipe ? { lvl: recipe.minLevel, text: `recipe ${recipe.name} at Lv ${recipe.minLevel}` } : null,
      gear ? { lvl: gear.reqLevel ?? 0, text: `equip ${gear.name} at Lv ${gear.reqLevel}` } : null,
    ].filter((o): o is { lvl: number; text: string } => !!o).sort((a, b) => a.lvl - b.lvl);
    return options[0] ? `Next unlock: ${options[0].text}` : "All catalog unlocks for this skill reached";
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="ck-card flex items-center justify-between rounded-2xl px-4 py-3">
        <span className="flex items-center gap-2 font-serif font-bold"><Icon name="star" size={18} className="text-amber-300" /> Total level {totalLevel}</span>
        <span className="text-sm font-bold text-amber-200">{totalXp.toLocaleString()} XP across 9 skills</span>
      </div>
      <p className="text-xs text-white/60">Your nine real skills with server-tracked XP. Class skill trees arrive with the Premium Phase 3 combat redesign — nothing here is decorative.</p>
      {SKILLS.map((s) => {
        const xp = ch.skills[s] ?? 0;
        const lvl = levelForXp(xp);
        const cur = xpForLevel(lvl), next = xpForLevel(lvl + 1);
        const frac = lvl >= 50 ? 1 : (xp - cur) / Math.max(1, next - cur);
        return (
          <div key={s} className="ck-card rounded-2xl p-3">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300/35 bg-black/30 text-amber-300" aria-hidden>
                  <SkillIcon skill={s} size={21} />
                </span>
                <span className="capitalize">{s}</span>
              </span>
              <span className="text-right">Level {lvl}<span className="block text-xs font-semibold text-white/60">{xp.toLocaleString()} XP</span></span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/50" role="progressbar"
              aria-label={`${s} progress to level ${lvl + 1}`} aria-valuenow={Math.round(frac * 100)} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 transition-all" style={{ width: `${Math.round(frac * 100)}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-white/65">
              {lvl >= 50 ? "Maximum level reached. " : `${next - xp} XP to level ${lvl + 1}. `}{nextUnlock(s, lvl)}.
            </p>
          </div>
        );
      })}
    </div>
  );
}

function DungeonPanel(props: PanelProps) {
  const { state, ch, run, setPanel } = props;
  const cat = state.catalog;
  const combatLvl = levelForXp(ch.skills.combat ?? 0);
  const cooldownMs = Math.max(0, ch.dungeonCooldownUntil - Date.now());
  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card rounded-3xl p-4">
        <p className="flex items-center gap-2 font-serif text-xl font-black text-sky-100">
          <Icon name="key" size={24} className="text-amber-300" /> Royal Dungeon Challenge
        </p>
        <p className="mt-1 text-sm text-white/78">
          Three stages beneath the Ice Kingdom fortress. Clear reward <b className="text-amber-300">300 SNOW GOLD + 250 combat XP</b>;
          party members present in the Ice Kingdom share 100 SNOW GOLD. One dungeon exists today — party and timed variants are future phases, not faked here.
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-black/25 px-2 py-2.5">
            <p className={`font-serif text-base font-black ${combatLvl >= 10 ? "text-emerald-300" : "text-red-300"}`}>Combat {combatLvl}/10</p>
            <p className="text-[11px] text-white/60">Requirement</p>
          </div>
          <div className="rounded-2xl bg-black/25 px-2 py-2.5">
            <p className="font-serif text-base font-black text-amber-300">{ch.counters.dungeon_clear ?? 0}</p>
            <p className="text-[11px] text-white/60">Your clears</p>
          </div>
          <div className="rounded-2xl bg-black/25 px-2 py-2.5">
            <p className="font-serif text-base font-black text-sky-200">{cooldownMs > 0 ? `~${Math.ceil(cooldownMs / 3600_000)}h` : "Ready"}</p>
            <p className="text-[11px] text-white/60">4-hour cooldown</p>
          </div>
        </div>
        {ch.world !== "ice" && (
          <button className="ck-btn-primary mt-3 flex w-full items-center justify-center gap-2 rounded-full py-2.5 font-black"
            onClick={() => { void run(api.travel({ world: "ice" })); }}>
            <Icon name="castle" size={17} /> Travel to the Ice Kingdom (1 energy)
          </button>
        )}
      </div>
      <h3 className="font-serif font-bold text-amber-200">Stages</h3>
      <div className="flex flex-col gap-2">
        {cat.dungeonStages.map((id, i) => {
          const m = cat.monsters.find((x) => x.id === id);
          const current = ch.dungeon?.stage === i;
          const cleared = !!ch.dungeon && ch.dungeon.stage > i;
          return (
            <div key={id} className={`ck-card flex items-center gap-3 rounded-2xl p-3 ${current ? "!border-amber-300/70" : ""}`}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-sky-300/35 bg-sky-500/10 text-sky-200" aria-hidden>
                <CatalogIcon id={id} name={m?.name ?? id} size={26} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">Stage {i + 1} · {m?.name ?? id}{m?.boss ? " — final boss" : ""}</p>
                <p className="text-xs text-white/65">
                  {m ? `${m.hp} HP · ${m.attack} attack · ${m.xp} combat XP · ${m.gold[0]}–${m.gold[1]} SNOW GOLD · loot: ${cat.items[m.loot]?.name ?? m.loot}` : ""}
                </p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black ${cleared ? "bg-emerald-500/25 text-emerald-200" : current ? "bg-amber-400 text-black" : "bg-white/10 text-white/60"}`}>
                {cleared ? "Cleared" : current ? "Current" : "Locked"}
              </span>
            </div>
          );
        })}
      </div>
      <DungeonCard {...props} />
      <button className="ck-card ck-card-hover flex items-center justify-center gap-2 rounded-2xl py-3 font-bold" onClick={() => setPanel("boss")}>
        <Icon name="dragon" size={18} className="text-sky-300" /> Cooperative boss encounters
      </button>
    </div>
  );
}

function BossPanel({ state, ch, run, mp, setPanel }: PanelProps) {
  const cat = state.catalog;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-white/75">
        Shared-HP cooperative bosses, one per region. Damage is server-validated with a 2.5-second hit cooldown and 2 energy per hit;
        rewards pay once by damage dealt (30+ to qualify). Travel to a boss region to join its encounter.
      </p>
      {cat.coopBosses.map((def) => {
        const boss = (mp?.bosses ?? []).find((b) => b.bossId === def.id) ?? null;
        const here = ch.world === def.world;
        return (
          <div key={def.id} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="flex items-center gap-1.5 text-xs font-black tracking-wide text-sky-200">
                <Icon name="pin" size={14} /> {cat.worlds.find((w) => w.id === def.world)?.name}
                {boss?.status === "active" ? " · ENCOUNTER ACTIVE" : boss?.status === "defeated" ? " · DEFEATED" : ""}
              </span>
              {!here && (
                <button className={smallBtn} aria-label={`Travel to ${cat.worlds.find((w) => w.id === def.world)?.name} for ${def.name}`}
                  onClick={() => { void run(api.travel({ world: def.world })); setPanel(null); }}>
                  Travel (1 energy)
                </button>
              )}
            </div>
            <BossCard mp={mp} run={run} bossId={def.id} def={def} />
          </div>
        );
      })}
    </div>
  );
}

function AchievementsPanel({ state, ch, run, setPanel }: PanelProps) {
  const cat = state.catalog;
  const claimable = cat.achievements.filter((a) => (ch.counters[a.counter] ?? 0) >= a.target && !ch.claimedAchievements.includes(a.id));
  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card flex items-center justify-between rounded-2xl px-4 py-3">
        <span className="flex items-center gap-2 font-serif font-bold"><Icon name="medal" size={18} className="text-amber-300" /> {ch.claimedAchievements.length}/{cat.achievements.length} claimed</span>
        <span className="text-sm font-bold text-amber-200">{claimable.length} ready to claim</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {cat.achievements.map((a) => {
          const progress = ch.counters[a.counter] ?? 0;
          const done = progress >= a.target;
          const claimed = ch.claimedAchievements.includes(a.id);
          const frac = Math.min(1, progress / Math.max(1, a.target));
          return (
            <div key={a.id} className={`ck-card rounded-2xl p-3 text-center ${done && !claimed ? "!border-amber-300/80" : claimed ? "" : "opacity-75"}`}>
              <p className="flex justify-center" aria-hidden>
                {done
                  ? <CatalogIcon id={a.id} name={a.name} size={34} className="text-amber-300" />
                  : <Icon name="lock" size={30} className="text-white/45" />}
              </p>
              <p className="mt-1.5 text-sm font-bold leading-tight">{a.name}</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/50" role="progressbar"
                aria-label={`${a.name} progress`} aria-valuenow={Math.min(progress, a.target)} aria-valuemax={a.target}>
                <div className="h-full bg-gradient-to-r from-amber-500 to-amber-300" style={{ width: `${Math.round(frac * 100)}%` }} />
              </div>
              <p className="mt-1 text-xs text-white/65">{Math.min(progress, a.target)}/{a.target} · reward {a.rewardGold} SNOW GOLD</p>
              {claimed
                ? <p className="mt-2 flex items-center justify-center gap-1 text-xs font-black text-emerald-300"><Icon name="check" size={14} /> Claimed</p>
                : done && (
                  <button aria-label={`Claim achievement ${a.name}`}
                    className="mt-2 rounded-full bg-[#1e8a4c] px-3.5 py-1.5 text-xs font-bold"
                    onClick={() => void run(api.claimAchievement({ achievementId: a.id }))}>
                    Claim {a.rewardGold} SNOW GOLD
                  </button>
                )}
            </div>
          );
        })}
      </div>
      <div className="ck-card rounded-2xl p-3">
        <h3 className="flex items-center gap-2 font-serif font-bold text-amber-200"><Icon name="medal" size={17} /> Event badges ({ch.badges.length}/{cat.badges.length})</h3>
        <div className="mt-2 flex flex-col gap-1.5">
          {cat.badges.map((b) => {
            const owned = ch.badges.includes(b.id);
            return (
              <p key={b.id} className={`flex items-start gap-2 text-sm ${owned ? "text-amber-200" : "text-white/45"}`}>
                <Icon name={owned ? "medal" : "lock"} size={16} className="mt-0.5 shrink-0" />
                <span><b>{b.name}</b> — {b.desc}{owned ? " ✓" : ""}</span>
              </p>
            );
          })}
        </div>
        <button className={`${smallBtn} mt-3`} onClick={() => setPanel("events")}>Open seasonal events</button>
      </div>
    </div>
  );
}

function BagPanel({ state, ch, run, setPanel }: PanelProps) {
  const cat = state.catalog;
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "equipment" | "food" | "materials">("all");
  const [sort, setSort] = useState<"value" | "name" | "rarity">("value");
  const [selected, setSelected] = useState<string | null>(null);
  const rarityRank: Record<string, number> = { Common: 0, Uncommon: 1, Rare: 2, Epic: 3, Legendary: 4, Mythic: 5 };
  const entries = Object.entries(ch.inventory)
    .filter(([id]) => (cat.items[id]?.name ?? id).toLowerCase().includes(search.toLowerCase()))
    .filter(([id]) => {
      const def = cat.items[id];
      if (!def || filter === "all") return true;
      if (filter === "equipment") return !!def.slot;
      if (filter === "food") return !!def.heal;
      return !def.slot && !def.heal;
    })
    .sort((a, b) => sort === "name"
      ? (cat.items[a[0]]?.name ?? a[0]).localeCompare(cat.items[b[0]]?.name ?? b[0])
      : sort === "rarity"
        ? (rarityRank[cat.items[b[0]]?.rarity ?? ""] ?? 0) - (rarityRank[cat.items[a[0]]?.rarity ?? ""] ?? 0)
        : (cat.items[b[0]]?.sell ?? 0) - (cat.items[a[0]]?.sell ?? 0));
  const totalItems = Object.values(ch.inventory).reduce((sum, q) => sum + q, 0);
  const selDef = selected ? cat.items[selected] : undefined;
  const selQty = selected ? (ch.inventory[selected] ?? 0) : 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-sm">
        <span className="flex items-center gap-1.5 font-bold"><Icon name="bag" size={17} className="text-amber-300" /> {totalItems} items · {Object.keys(ch.inventory).length} stacks</span>
        <span className="flex items-center gap-1.5"><Coin size={15} /> {ch.gold.toLocaleString()} SNOW GOLD</span>
        <span className="flex items-center gap-1.5"><Icon name="bolt" size={15} className="text-amber-300" /> Energy {ch.energy}/{ch.maxEnergy}</span>
        <button className={`${smallBtn} ml-auto`} onClick={() => setPanel("equipment")}>Equipment</button>
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
          <label className="sr-only" htmlFor="bag-search">Search bag</label>
          <input id="bag-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your bag…"
            className="ck-input w-full rounded-2xl border border-white/15 bg-black/30 py-2.5 pl-9 pr-3 placeholder:text-white/40" />
        </div>
        <label className="sr-only" htmlFor="bag-sort">Sort bag</label>
        <select id="bag-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}
          className="rounded-2xl border border-white/15 bg-black/40 px-2.5 text-sm font-semibold">
          <option value="value">By value</option>
          <option value="rarity">By rarity</option>
          <option value="name">By name</option>
        </select>
      </div>
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Inventory filter">
        {([["all", "All"], ["equipment", "Equipment"], ["food", "Food"], ["materials", "Materials"]] as const).map(([f, label]) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}
            className={`ck-tab rounded-full py-2 text-xs font-bold sm:text-sm ${filter === f ? "ck-tab-active" : "bg-white/10"}`}>{label}</button>
        ))}
      </div>

      {entries.length === 0 && (
        <p className="py-8 text-center text-white/60">
          {totalItems === 0 ? "Your bag is empty. Tap trees, ponds and veins in the world to gather!" : "Nothing matches this search or filter."}
        </p>
      )}
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-5" role="list" aria-label="Inventory items">
        {entries.map(([id, qty]) => {
          const def = cat.items[id];
          if (!def) return null;
          const color = RARITY_COLOR[def.rarity] ?? "#ffffff";
          const isSel = selected === id;
          const equipped = def.slot ? ch.equipment[def.slot] === id : false;
          return (
            <button key={id} role="listitem" onClick={() => setSelected(isSel ? null : id)}
              aria-pressed={isSel}
              aria-label={`${def.name}, ${def.rarity}, quantity ${qty}${equipped ? ", equipped" : ""}. Show actions`}
              title={`${def.name} · ${def.rarity}`}
              className="ck-inv-slot relative flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl border p-1.5"
              style={{ borderColor: isSel ? "#ffe9a8" : `${color}77`, color, boxShadow: isSel ? `0 0 0 2px rgba(255,233,168,0.7), inset 0 0 22px ${color}44` : `inset 0 0 18px ${color}2e` }}>
              <CatalogIcon id={def.id} name={def.name} size={30} />
              <span className="line-clamp-2 w-full text-center text-[10px] font-bold leading-tight text-white/90">{def.name}</span>
              <span className="absolute right-1 top-1 rounded-full bg-black/65 px-1.5 text-[10px] font-black leading-4 text-white">×{qty}</span>
              {equipped && <span className="absolute left-1 top-1 rounded-full bg-emerald-500 px-1 text-[9px] font-black leading-4 text-white">ON</span>}
            </button>
          );
        })}
      </div>

      {selDef && selected && selQty > 0 && (
        <div className="ck-card rounded-3xl p-4" style={{ borderColor: `${RARITY_COLOR[selDef.rarity] ?? "#fff"}66` }}>
          <div className="flex items-start gap-3">
            <span className="ck-inv-slot flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border"
              style={{ borderColor: `${RARITY_COLOR[selDef.rarity] ?? "#fff"}88`, color: RARITY_COLOR[selDef.rarity] ?? "#fff" }} aria-hidden>
              <CatalogIcon id={selDef.id} name={selDef.name} size={36} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-serif text-lg font-black leading-tight">{selDef.name} <span className="text-sm text-white/60">× {selQty}</span></p>
              <p className="text-xs font-black tracking-wide" style={{ color: RARITY_COLOR[selDef.rarity] ?? "#fff" }}>
                {selDef.rarity.toUpperCase()}{selDef.slot ? ` · ${SLOT_LABEL[selDef.slot] ?? selDef.slot}` : selDef.heal ? " · FOOD" : " · MATERIAL"}
              </p>
              <p className="mt-1 text-sm text-white/78">{selDef.desc}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-amber-200">
                <span>Sells for {state.phase6?.sellPrices[selected] ?? selDef.sell} SNOW GOLD</span>
                {selDef.power ? <span>+{selDef.power} power</span> : null}
                {selDef.heal ? <span>Heals {selDef.heal} HP</span> : null}
                {selDef.reqSkill ? <span>Equip needs {selDef.reqSkill} Lv {selDef.reqLevel}</span> : null}
              </p>
            </div>
            <button aria-label="Close item details" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10" onClick={() => setSelected(null)}>
              <Icon name="x" size={15} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(selDef.heal || selDef.slot) && (
              <button aria-label={`${selDef.heal ? "Eat" : "Equip"} ${selDef.name}`}
                className="ck-btn-primary rounded-full px-5 py-2.5 font-black"
                onClick={() => void run(api.useItem({ item: selected }))}>
                {selDef.heal ? `Eat (+${selDef.heal} HP)` : "Equip"}
              </button>
            )}
            <button aria-label={`Sell one ${selDef.name}`} className="rounded-full bg-white/15 px-4 py-2.5 font-bold"
              onClick={() => void run(api.sell({ item: selected, qty: 1 }))}>
              Sell 1 · {state.phase6?.sellPrices[selected] ?? selDef.sell} SNOW GOLD
            </button>
            {selQty > 1 && (
              <button aria-label={`Sell all ${selDef.name}`} className="rounded-full bg-white/15 px-4 py-2.5 font-bold"
                onClick={() => void run(api.sell({ item: selected, qty: selQty }))}>
                Sell all {selQty}
              </button>
            )}
            <button className="rounded-full bg-white/15 px-4 py-2.5 font-bold" onClick={() => setPanel("market")}>
              List on marketplace
            </button>
          </div>
        </div>
      )}

      <div className="ck-card rounded-2xl p-3">
        <p className="flex items-center gap-2 text-sm font-bold"><Icon name="shield" size={16} className="text-amber-300" /> Equipped</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {EQUIP_SLOTS.map((slot) => {
            const id = ch.equipment[slot];
            return id ? (
              <button key={slot} aria-label={`Unequip ${cat.items[id]?.name}`} className={smallBtn}
                onClick={() => void run(api.unequip({ slot }))}>
                {SLOT_LABEL[slot]}: {cat.items[id]?.name} ✕
              </button>
            ) : <span key={slot} className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-white/50">{SLOT_LABEL[slot]}: empty</span>;
          })}
        </div>
        <p className="mt-2 text-xs text-white/65">Gathering, crafting and fighting use energy; food and inn rest restore it.</p>
        {ch.world === "village" && (
          <button className="mt-2 flex items-center gap-2 rounded-full bg-[#1e8a4c] px-4 py-2 text-sm font-bold" onClick={() => void run(api.heal({}))}>
            <Icon name="flame" size={16} /> Rest at inn (10 SNOW GOLD, full HP + energy)
          </button>
        )}
      </div>
    </div>
  );
}

function QuestsPanel({ state, ch, run, pinnedQuests, togglePin }: PanelProps) {
  const cat = state.catalog;
  const cats = ["All", ...Array.from(new Set(cat.quests.map((q) => q.category)))];
  const [filter, setFilter] = useState("All");
  const [tab, setTab] = useState<"active" | "available" | "completed">("active");
  const pinned = pinnedQuests ?? [];
  const active = cat.quests.filter((q) => q.id in ch.activeQuests)
    .sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)));
  const available = cat.quests.filter((q) => !(q.id in ch.activeQuests)
    && (!ch.doneQuests.includes(q.id) || (q.repeat && (ch.questCooldowns[q.id] ?? 0) <= Date.now()))
    && (filter === "All" || q.category === filter));
  const completed = cat.quests.filter((q) => ch.doneQuests.includes(q.id)
    && (filter === "All" || q.category === filter));
  const meta = (q: (typeof cat.quests)[number]) => (
    <span className="text-xs text-white/60">
      · {q.category} · {q.difficulty}
      {q.region ? ` · ${cat.worlds.find((w) => w.id === q.region)?.name}` : ""}
      {q.repeat ? ` · repeats ${q.repeat}` : ""}
    </span>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="ck-card flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-sm">
        <span className="flex items-center gap-1.5 font-bold"><Icon name="scroll" size={17} className="text-amber-300" /> {ch.doneQuests.length}/{cat.quests.length} completed</span>
        <span>Active {active.length}/5</span>
        <span className="text-white/65">Pin a quest to keep it at the top of your HUD tracker.</span>
      </div>
      {state.commercial && (
        <div className="ck-card rounded-2xl px-4 py-3 text-sm">
          <p className="flex items-center gap-1.5 font-bold text-amber-200"><Icon name="target" size={16} /> Progression goals</p>
          <p className="mt-1 text-white/75">
            {state.commercial.onboarding.next
              ? <>Tutorial next: <b>{state.commercial.onboarding.next.title}</b> ({state.commercial.onboarding.doneCount}/{state.commercial.onboarding.total}) · </>
              : <>Tutorial complete · </>}
            {state.commercial.goals.nextUnlocks.map((u) => `${u.label}: ${u.detail}`).join(" · ")}
            {" "}· Season {state.commercial.seasonPass.points} pts
            {state.commercial.seasonPass.nextTier ? ` (${state.commercial.seasonPass.nextTier.remaining} to tier ${state.commercial.seasonPass.nextTier.tier})` : ""}
            {" "}· Daily gift {state.commercial.goals.dailyReady ? "ready" : `claimed, streak ${state.commercial.goals.dailyStreak}`}
          </p>
        </div>
      )}
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Quest journal sections">
        {([["active", `Active (${active.length})`], ["available", `Available (${available.length})`], ["completed", `Completed (${completed.length})`]] as const).map(([t, label]) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}
            className={`ck-tab rounded-full py-2 text-xs font-bold sm:text-sm ${tab === t ? "ck-tab-active" : "bg-white/10"}`}>{label}</button>
        ))}
      </div>

      {tab === "active" && active.length === 0 && (
        <p className="py-6 text-center text-white/65">No active quests. Open Available, or talk to Santa and the quest board in Christmas Village.</p>
      )}
      {tab === "active" && active.map((q) => {
        const progress = Math.max(0, Math.min(q.target, (ch.counters[q.counter] ?? 0) - (ch.activeQuests[q.id] ?? 0)));
        const done = progress >= q.target;
        const isPinned = pinned.includes(q.id);
        return (
          <div key={q.id} className={`ck-card rounded-2xl p-3.5 ${done ? "!border-emerald-300/70" : isPinned ? "!border-amber-300/70" : ""}`}>
            <div className="flex items-start justify-between gap-2">
              <p className="font-serif font-bold">{q.name} {meta(q)}</p>
              <button aria-label={isPinned ? `Unpin quest ${q.name} from tracker` : `Pin quest ${q.name} to tracker`}
                aria-pressed={isPinned} onClick={() => togglePin?.(q.id)}
                className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black ${isPinned ? "bg-amber-400 text-black" : "bg-white/12 text-white/75"}`}>
                <Icon name="pin" size={12} /> {isPinned ? "Pinned" : "Pin"}
              </button>
            </div>
            <p className="mt-0.5 text-sm text-white/80">{q.desc}</p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/50" role="progressbar"
              aria-label={`${q.name} progress`} aria-valuenow={progress} aria-valuemax={q.target}>
              <div className={`h-full rounded-full transition-all ${done ? "bg-gradient-to-r from-emerald-400 to-emerald-300" : "bg-gradient-to-r from-amber-500 to-amber-300"}`}
                style={{ width: `${Math.round((progress / Math.max(1, q.target)) * 100)}%` }} />
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-white/72">
              <span className="font-bold text-white">{progress}/{q.target}</span>
              <span className="flex items-center gap-1"><SkillIcon skill={q.skill} size={13} className="text-amber-300" /> {q.xp} {q.skill} XP</span>
              <span className="flex items-center gap-1"><Coin size={13} /> {q.gold} SNOW GOLD</span>
              {done && <span className="font-black text-emerald-300">Ready to claim</span>}
            </p>
            <div className="mt-2.5 flex gap-2">
              <button aria-label={`Claim quest ${q.name}`} disabled={!done}
                onClick={() => void run(api.questAction({ questId: q.id, action: "claim" }))}
                className="flex items-center gap-1.5 rounded-full bg-[#1e8a4c] px-4 py-2 font-bold disabled:opacity-35">
                <Icon name="trophy" size={15} /> Claim reward
              </button>
              <button aria-label={`Abandon quest ${q.name}`} className={smallBtn}
                onClick={() => void run(api.questAction({ questId: q.id, action: "abandon" }))}>Abandon</button>
            </div>
          </div>
        );
      })}

      {tab !== "active" && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quest category filter">
          {cats.map((c) => (
            <button key={c} aria-pressed={filter === c} onClick={() => setFilter(c)}
              className={`ck-tab rounded-full px-3 py-1.5 text-xs font-bold ${filter === c ? "ck-tab-active" : "bg-white/10"}`}>{c}</button>
          ))}
        </div>
      )}
      {tab === "available" && available.slice(0, 40).map((q) => (
        <div key={q.id} className="ck-card flex items-center gap-3 rounded-2xl p-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-300/30 bg-black/25 text-amber-300" aria-hidden>
            <SkillIcon skill={q.skill} size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-tight">{q.name} {meta(q)}</p>
            <p className="text-sm text-white/75">{q.desc}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-amber-200">
              <span>{q.xp} {q.skill} XP</span>
              <span className="flex items-center gap-1"><Coin size={12} /> {q.gold} SNOW GOLD</span>
              <span className="text-white/60">Target {q.target}</span>
            </p>
          </div>
          {q.prereq && !ch.doneQuests.includes(q.prereq) ? (
            <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-xs font-bold text-white/60">
              <Icon name="lock" size={13} /> Finish “{cat.quests.find((x) => x.id === q.prereq)?.name}” first
            </span>
          ) : (
            <button aria-label={`Accept quest ${q.name}`} disabled={active.length >= 5}
              className="ck-btn-primary shrink-0 rounded-full px-4 py-2 font-bold disabled:opacity-40"
              onClick={() => void run(api.questAction({ questId: q.id, action: "accept" }))}>
              {active.length >= 5 ? "Journal full" : "Accept"}
            </button>
          )}
        </div>
      ))}
      {tab === "available" && available.length > 40 && (
        <p className="text-center text-xs text-white/55">Showing 40 of {available.length} — use the category filter to browse all {cat.quests.length} quests.</p>
      )}
      {tab === "available" && available.length === 0 && (
        <p className="py-6 text-center text-white/65">No available quests in this category right now. Repeatable quests return after their cooldown.</p>
      )}

      {tab === "completed" && completed.length === 0 && (
        <p className="py-6 text-center text-white/65">No completed quests in this category yet — your first chapter starts with Santa in the Village.</p>
      )}
      {tab === "completed" && completed.map((q) => (
        <div key={q.id} className="ck-card flex items-center gap-3 rounded-2xl p-3 opacity-85">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300" aria-hidden>
            <Icon name="check" size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-tight">{q.name} {meta(q)}</p>
            <p className="text-xs text-white/65">Reward claimed: {q.xp} {q.skill} XP + {q.gold} SNOW GOLD{q.repeat ? ` · repeatable ${q.repeat}` : ""}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function CosmeticsTab({ state, ch, run }: PanelProps) {
  const cat = state.catalog;
  const [confirmBuy, setConfirmBuy] = useState<string | null>(null);
  const cats = ["outfit", "weapon_skin", "pet", "mount", "emote", "theme", "town", "housing", "character", "bundle"] as const;
  const labels: Record<string, string> = {
    outfit: "Character outfits", weapon_skin: "Weapon skins", pet: "Pets", mount: "Mount appearances",
    emote: "Emotes", theme: "Profile themes", town: "Town decorations",
    housing: "Housing decorations", character: "Character cosmetics", bundle: "Cosmetic bundles",
  };
  const catIcons: Record<string, IconName> = {
    outfit: "shirt", weapon_skin: "sword", pet: "paw", mount: "reindeer", emote: "sparkle",
    theme: "star", town: "tree", housing: "home", character: "sparkle", bundle: "gift",
  };
  const visibility: Record<string, string> = {
    outfit: "Drawn on your hero in the world.",
    pet: "Drawn beside your hero in the world.",
    emote: "Shown in local chat when used from Kingdom Plus.",
    weapon_skin: "Shown on your hero card; world weapon art is not redrawn yet. Damage never changes.",
    mount: "Shown on your hero card; no speed advantage.",
    theme: "Shown on your profile and hero card.",
    town: "Shown on your hero card; shared-world placement is not built yet.",
    housing: "Shown on your hero card; shared-world placement is not built yet.",
    character: "Shown on your hero card; world halo/crown art is not drawn yet.",
    bundle: "Unlocks each part to equip separately.",
  };
  const ownedCount = cat.cosmetics.filter((c) => c.contains ? c.contains.every((g) => ch.cosmetics.includes(g)) : ch.cosmetics.includes(c.id)).length;
  return (
    <>
      <div className="ck-card flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-sm">
        <span className="flex items-center gap-1.5 font-bold"><Icon name="bow" size={17} className="text-amber-300" /> {ownedCount}/{cat.cosmetics.length} collected</span>
        <span>{Object.keys(ch.equippedCosmetics).length} equipped</span>
        <span className="flex items-center gap-1.5"><Coin size={15} /> {ch.gold.toLocaleString()} SNOW GOLD</span>
      </div>
      <p className="text-sm text-white/75">
        Optional cosmetics for SNOW GOLD earned by playing. No real-money purchases exist in this game,
        cosmetics give no stats or advantages, and core gameplay is fully free. Earnable-only items
        (season, membership, supporter) are never sold for SNOW GOLD. Every purchase asks for confirmation first.
      </p>
      {cats.map((category) => (
        <div key={category} className="flex flex-col gap-2">
          <h3 className="mt-1 flex items-center gap-2 font-serif font-bold text-amber-200"><Icon name={catIcons[category] ?? "sparkle"} size={17} /> {labels[category]}</h3>
          <p className="text-xs text-white/55">{visibility[category]}</p>
          {cat.cosmetics.filter((c) => c.category === category).map((c) => {
            const owned = c.contains ? c.contains.every((g) => ch.cosmetics.includes(g)) : ch.cosmetics.includes(c.id);
            const equipped = ch.equippedCosmetics[c.category] === c.id;
            return (
              <ItemRow key={c.id} glyphId={c.id} glyphKind={c.category} name={c.name} rarity={c.price === 0 ? "Legendary" : "Rare"}
                sub={`${c.desc}${c.contains ? ` Contains: ${c.contains.map((g) => cat.cosmetics.find((x) => x.id === g)?.name).join(", ")}.` : ""}${c.earnable ? ` Earn: ${c.earnable}.` : ""}${equipped ? " Equipped." : owned ? " Owned." : ""}`}>
                {owned && c.category !== "bundle" ? (
                  <button aria-label={`${equipped ? "Unequip" : "Equip"} ${c.name}`} className={smallBtn}
                    onClick={() => void run(api.cosmeticAction({ action: equipped ? "unequip" : "equip", cosmeticId: c.id }))}>
                    {equipped ? "Unequip" : "Equip"}
                  </button>
                ) : owned ? <span className="rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-bold">✓ Owned</span>
                : c.price === 0 ? <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white/70">Earnable in game</span>
                : confirmBuy === c.id ? (
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[11px] font-bold text-amber-200">Pay {c.price.toLocaleString()} SNOW GOLD?<br />Balance after: {(ch.gold - c.price).toLocaleString()}</span>
                    <span className="flex gap-1">
                      <button aria-label={`Confirm buy ${c.name} for ${c.price} SNOW GOLD`}
                        onClick={() => { setConfirmBuy(null); void run(api.cosmeticAction({ action: "buy", cosmeticId: c.id })); }}
                        className="rounded-full bg-[#1e8a4c] px-3 py-1.5 text-xs font-black">Confirm</button>
                      <button aria-label={`Cancel buying ${c.name}`} className={smallBtn}
                        onClick={() => setConfirmBuy(null)}>Cancel</button>
                    </span>
                  </span>
                ) : (
                  <button aria-label={`Buy ${c.name} for ${c.price} SNOW GOLD`} disabled={ch.gold < c.price}
                    onClick={() => setConfirmBuy(c.id)}
                    className="flex items-center gap-1.5 rounded-full bg-[#1e8a4c] px-3.5 py-2 text-sm font-bold disabled:opacity-35"><Coin size={15} /> {c.price.toLocaleString()}</button>
                )}
              </ItemRow>
            );
          })}
        </div>
      ))}
      {(state.phase6?.myPurchases.length ?? 0) > 0 && (
        <>
          <h3 className="mt-1 font-serif font-bold">Your purchases</h3>
          {state.phase6?.myPurchases.map((pp) => (
            <p key={pp.id} className="flex justify-between border-b border-white/10 py-1.5 text-sm text-white/80">
              <span>{cat.cosmetics.find((c) => c.id === pp.cosmeticId)?.name ?? pp.cosmeticId}
                <span className="text-white/50"> · {new Date(pp.at).toLocaleDateString()}</span></span>
              <span>{pp.status === "reversed" ? "↩ reversed" : `${pp.priceGold}`}</span>
            </p>
          ))}
        </>
      )}
    </>
  );
}

function EconomyTab({ state, ch }: PanelProps) {
  const p6 = state.phase6;
  if (!p6) return <p className="text-sm text-white/70">Economy data loads with your hero.</p>;
  const e = p6.economy;
  const stat = (label: string, value: string) => (
    <div className="ck-card rounded-2xl p-3 text-center">
      <p className="font-serif text-lg font-black text-amber-300">{value}</p>
      <p className="text-xs text-white/65">{label}</p>
    </div>
  );
  return (
    <>
      <p className="text-sm text-white/75">
        The SNOW GOLD economy, from the real server ledger. Marketplace fee {p6.config.feePct}% (burned),
        season rewards ×{p6.config.rewardPct}%, merchant prices move with real supply and demand.
      </p>
      <div className="grid grid-cols-3 gap-2">
        {stat("Gold in circulation", `${e.circulation.toLocaleString()}`)}
        {stat("Heroes", String(e.heroes))}
        {stat("Transactions", String(e.transactions))}
        {stat("Avg balance", `${e.averageBalance}`)}
        {stat("Median balance", `${e.medianBalance}`)}
        {stat("Net issuance 7d", `${e.net7d >= 0 ? "+" : ""}${e.net7d} (${e.inflation7dPct}%)`)}
        {stat("Earned 7d", `${e.earned7d}`)}
        {stat("Spent 7d", `${e.spent7d}`)}
        {stat("Net 30d", `${e.net30d >= 0 ? "+" : ""}${e.net30d}`)}
        {stat("Market volume", `${e.marketVolume}`)}
        {stat("Fees burned", `${e.marketFees}`)}
        {stat("Market sales", String(e.marketSales))}
      </div>
      <h3 className="mt-1 font-serif font-bold">Supply &amp; demand (marketplace)</h3>
      {p6.marketSupply.length === 0 && <p className="text-sm text-white/60">No marketplace listings right now — supply is empty.</p>}
      {p6.marketSupply.slice(0, 10).map((m) => (
        <p key={m.item} className="flex flex-wrap justify-between gap-1 border-b border-white/10 py-1.5 text-sm text-white/80">
          <span>{state.catalog.items[m.item]?.name}</span>
          <span className="text-white/60">supply {m.supply} · {m.listings} listing(s) · avg {m.avgPrice} SNOW GOLD · merchant buys for {m.npcSell} SNOW GOLD · demand 7d {m.demand7d}</span>
        </p>
      ))}
      <h3 className="mt-1 font-serif font-bold">Your transaction history</h3>
      {p6.myLedger.length === 0 && <p className="text-sm text-white/60">No transactions yet.</p>}
      {p6.myLedger.map((l) => (
        <p key={l.id} className="flex justify-between gap-2 border-b border-white/10 py-1.5 text-sm text-white/80">
          <span>{l.note} <span className="text-white/45">{new Date(l.at).toLocaleString()}</span></span>
          <span className={l.amount >= 0 ? "shrink-0 text-emerald-300" : "shrink-0 text-rose-300"}>
            {l.amount >= 0 ? "+" : ""}{l.amount} SNOW GOLD{l.balanceAfter !== null ? ` → ${l.balanceAfter}` : ""}
          </span>
        </p>
      ))}
      <h3 className="mt-1 font-serif font-bold">Your reward claims</h3>
      {p6.myClaims.length === 0 && <p className="text-sm text-white/60">No seasonal rewards claimed yet — open  Events.</p>}
      {p6.myClaims.map((c) => (
        <p key={c.id} className="flex justify-between gap-2 border-b border-white/10 py-1.5 text-sm text-white/80">
          <span>{c.detail} <span className="text-white/45">{new Date(c.at).toLocaleDateString()}</span></span>
          <span className="shrink-0 text-emerald-300">+{c.gold} SNOW GOLD</span>
        </p>
      ))}
      <p className="rounded-2xl bg-black/25 p-3 text-xs leading-relaxed text-white/70">
        {p6.revenue.note} Optional BNB Chain / Base collectibles are prepared for a future phase only —
        nothing is deployed, and playing never requires a wallet, gas or paid APIs. Your balance: {ch.gold.toLocaleString()} SNOW GOLD.
      </p>
    </>
  );
}

function ShopPanel({ state, ch, run, panel }: PanelProps) {
  const cat = state.catalog;
  const [tab, setTab] = useState<"shop" | "bank" | "market" | "cosmetics" | "economy">(panel === "market" ? "market" : panel === "cosmetics" ? "cosmetics" : "shop");
  const [listItem, setListItem] = useState("");
  const [listPrice, setListPrice] = useState(50);
  const bagItems = Object.keys(ch.inventory);
  return (
    <div className="flex flex-col gap-2">
      <div className="ck-card flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-sm">
        <span className="flex items-center gap-1.5 font-bold"><Coin size={16} /> {ch.gold.toLocaleString()} SNOW GOLD</span>
        <span className="text-white/70">{state.listings.length} marketplace listing{state.listings.length === 1 ? "" : "s"} · fee {state.phase6?.config.feePct ?? 5}% burned</span>
      </div>
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Shop sections">
        {([["shop", "shop", "Shop"], ["bank", "bank", "Bank"], ["market", "scale", "Market"], ["cosmetics", "bow", "Cosmetics"], ["economy", "coin", "Economy"]] as [typeof tab, IconName, string][]).map(([t, icon, label]) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} aria-label={`Open ${label} section`}
            className={`ck-tab flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-bold sm:text-xs ${tab === t ? "ck-tab-active" : "bg-white/10"}`}>
            <Icon name={icon} size={18} /> {label}
          </button>
        ))}
      </div>
      {tab === "shop" && (
        <>
          <p className="text-sm text-white/75">Merry the Merchant · You have {ch.gold.toLocaleString()} SNOW GOLD. SNOW GOLD is in-game coin only — never cash, never crypto, no loot boxes, no pay-to-win.</p>
          {cat.shop.map(({ item, price: basePrice }) => {
            const def = cat.items[item];
            if (!def) return null;
            const priced = state.phase6?.shopPrices.find((x) => x.item === item);
            const price = priced?.price ?? basePrice;
            return (
              <ItemRow key={item} glyphId={def.id} name={def.name} rarity={def.rarity}
                sub={`${def.desc} Owned: ${ch.inventory[item] ?? 0}${price !== basePrice ? ` · dynamic price (base ${basePrice}, demand ${priced?.demand ?? 0}, market supply ${priced?.supply ?? 0})` : ""} · merchant buys back for ${state.phase6?.sellPrices[item] ?? def.sell} SNOW GOLD`}>
                <button aria-label={`Buy ${def.name} for ${price} SNOW GOLD`} disabled={ch.gold < price}
                  onClick={() => void run(api.buy({ item, qty: 1 }))}
                  className="flex items-center gap-1.5 rounded-full bg-[#1e8a4c] px-3.5 py-2 text-sm font-bold disabled:opacity-35"><Coin size={15} /> {price}</button>
              </ItemRow>
            );
          })}
        </>
      )}
      {tab === "bank" && (
        <>
          <p className="flex items-center gap-2 text-sm text-white/75"><Icon name="owl" size={18} className="text-amber-300" /> Pine the Banker keeps your vault safe. Deposit from your bag, withdraw any time.</p>
          <h3 className="font-serif font-bold">In your bag</h3>
          {bagItems.length === 0 && <p className="text-sm text-white/60">Bag is empty.</p>}
          {bagItems.map((id) => {
            const def = cat.items[id]; if (!def) return null;
            return (
              <ItemRow key={id} glyphId={def.id} name={def.name} rarity={def.rarity} qty={ch.inventory[id]}>
                <button aria-label={`Deposit one ${def.name}`} className={smallBtn} onClick={() => void run(api.bankTransfer({ item: id, qty: 1, direction: "deposit" }))}>Deposit 1</button>
                <button aria-label={`Deposit all ${def.name}`} className={smallBtn} onClick={() => void run(api.bankTransfer({ item: id, qty: ch.inventory[id] ?? 1, direction: "deposit" }))}>All</button>
              </ItemRow>
            );
          })}
          <h3 className="mt-2 font-serif font-bold">In the vault</h3>
          {Object.keys(ch.bank).length === 0 && <p className="text-sm text-white/60">Vault is empty.</p>}
          {Object.entries(ch.bank).map(([id, qty]) => {
            const def = cat.items[id]; if (!def) return null;
            return (
              <ItemRow key={id} glyphId={def.id} name={def.name} rarity={def.rarity} qty={qty}>
                <button aria-label={`Withdraw one ${def.name}`} className={smallBtn} onClick={() => void run(api.bankTransfer({ item: id, qty: 1, direction: "withdraw" }))}>Withdraw 1</button>
                <button aria-label={`Withdraw all ${def.name}`} className={smallBtn} onClick={() => void run(api.bankTransfer({ item: id, qty, direction: "withdraw" }))}>All</button>
              </ItemRow>
            );
          })}
        </>
      )}
      {tab === "market" && (
        <>
          <p className="text-sm text-white/75">List items for other players, or buy theirs — SNOW GOLD and items transfer instantly and are recorded in the economy ledger. Marketplace fee: {state.phase6?.config.feePct ?? 5}% of the sale price, burned (seller receives the rest).</p>
          <label className="text-sm font-semibold" htmlFor="list-item">Item to list</label>
          <select id="list-item" value={listItem} onChange={(e) => setListItem(e.target.value)}
            className="rounded-2xl border border-white/15 bg-[#123832] px-4 py-2.5">
            <option value="">Choose from your bag…</option>
            {bagItems.map((id) => <option key={id} value={id}>{cat.items[id]?.name} × {ch.inventory[id]}</option>)}
          </select>
          <label className="text-sm font-semibold" htmlFor="list-price">Price (SNOW GOLD)</label>
          <input id="list-price" {...FIELDS.marketplace.price} value={listPrice}
            onChange={(e) => setListPrice(Math.max(1, Number(e.target.value) || 1))}
            className="rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5" />
          {listItem && (
            <p className="text-xs text-white/65">
              Fee preview: {state.phase6?.config.feePct ?? 5}% of {listPrice} SNOW GOLD is burned on sale — you would receive {listPrice - Math.floor(listPrice * (state.phase6?.config.feePct ?? 5) / 100)} SNOW GOLD.
            </p>
          )}
          <button className="ck-btn-primary flex items-center justify-center gap-2 rounded-full py-2.5 font-black disabled:opacity-35" disabled={!listItem}
            onClick={() => void run(api.marketplace({ action: "list", item: listItem, qty: 1, price: listPrice }))}>
            <Icon name="scale" size={17} /> List on marketplace
          </button>
          <h3 className="mt-2 flex items-center gap-2 font-serif font-bold text-amber-200"><Icon name="scale" size={17} /> Marketplace listings ({state.listings.length})</h3>
          {state.listings.length === 0 && <p className="text-sm text-white/60">No listings yet.</p>}
          {state.listings.map((l) => {
            const def = cat.items[l.item]; if (!def) return null;
            return (
              <ItemRow key={l.id} glyphId={def.id} name={def.name} rarity={def.rarity} qty={l.qty}
                sub={`Seller: ${l.seller}${l.mine ? " (you)" : ""} · ${l.price} SNOW GOLD · seller receives ${l.price - Math.floor(l.price * (state.phase6?.config.feePct ?? 5) / 100)} after fee`}>
                {l.mine ? (
                  <button aria-label={`Cancel listing of ${def.name}`} className={smallBtn}
                    onClick={() => void run(api.marketplace({ action: "cancel", listingId: l.id }))}>Cancel</button>
                ) : (
                  <button aria-label={`Buy ${def.name} from ${l.seller} for ${l.price} SNOW GOLD`}
                    disabled={ch.gold < l.price}
                    className="rounded-full bg-[#1e8a4c] px-3.5 py-2 text-sm font-bold disabled:opacity-35"
                    onClick={() => void run(api.marketplace({ action: "buy", listingId: l.id }))}>Buy · {l.price} SNOW GOLD</button>
                )}
              </ItemRow>
            );
          })}
        </>
      )}
      {tab === "cosmetics" && <CosmeticsTab state={state} ch={ch} run={run} panel="shop" toast={() => {}} setPanel={() => {}}
        snowOn soundOn setSnowOn={() => {}} setSoundOn={() => {}} admin={null} setAdmin={() => {}}
        mp={null} pmTarget={null} setPmTarget={() => {}} />}
      {tab === "economy" && <EconomyTab state={state} ch={ch} run={run} panel="shop" toast={() => {}} setPanel={() => {}}
        snowOn soundOn setSnowOn={() => {}} setSoundOn={() => {}} admin={null} setAdmin={() => {}}
        mp={null} pmTarget={null} setPmTarget={() => {}} />}
    </div>
  );
}

function EventsPanel({ state, ch, run, mp, setPanel }: PanelProps) {
  const cat = state.catalog;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button className="rounded-full bg-[#d63a2f] px-4 py-2 font-bold disabled:opacity-40" disabled={ch.lastDaily === today}
          onClick={() => void run(api.dailyClaim({}))}>
           {ch.lastDaily === today ? "Daily gift claimed" : "Claim daily gift"}
        </button>
        <button className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold" onClick={() => void run(api.eventAction({ action: "deliver_present" }))}>
           Deliver present ({ch.inventory.lost_present ?? 0})
        </button>
        <button className="rounded-full bg-[#7c3aed] px-4 py-2 font-bold" onClick={() => void run(api.eventAction({ action: "contribute_decoration" }))}>
           Hang decoration ({ch.inventory.decoration ?? 0})
        </button>
      </div>
      <p className="text-sm text-white/70">Daily streak: {ch.dailyStreak} day(s). Event milestones pay SNOW GOLD; final milestones add a bonus item.</p>
      {(state.launch?.events ?? []).length > 0 && (
        <div className="ck-card rounded-2xl p-3">
          <p className="flex items-center gap-2 font-serif text-lg font-bold">
            <Icon name="tree" size={20} className="text-amber-300" /> Launch events
          </p>
          <div className="mt-2 flex flex-col gap-2">
            {(state.launch?.events ?? []).map((ev) => (
              <div key={ev.id} className="rounded-2xl bg-black/25 px-3.5 py-3">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                  <Icon name={ev.icon as IconName} size={17} className="text-amber-300" /> {ev.name}
                  {ev.live
                    ? <span className="rounded-full bg-emerald-400/25 px-2 py-0.5 text-[11px] font-black text-emerald-200">LIVE</span>
                    : <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-black text-white/55">NOT YET LIVE</span>}
                </p>
                <p className="mt-0.5 text-sm text-white/75">{ev.desc}</p>
                <p className="mt-1 text-xs font-bold text-amber-200">{ev.rewardLabel} · {ev.where}
                  {ev.live && ev.endsAt ? ` · ends ${new Date(ev.endsAt).toLocaleString()}` : ""}</p>
                {ev.claimGold > 0 && (
                  ev.claimed
                    ? <span className="mt-2 inline-block rounded-full bg-emerald-500 px-3.5 py-1.5 text-xs font-black">✓ Claimed</span>
                    : <button aria-label={`Claim ${ev.name} gift`} disabled={!ev.live}
                        onClick={() => void run(api.growthAction({ action: "claim_launch_event", launchEventId: ev.id }))}
                        className="ck-btn-primary mt-2 rounded-full px-4 py-2 text-sm font-black disabled:opacity-40">
                        Claim +{ev.claimGold} SNOW GOLD
                      </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {ch.world === "arena" && cat.coopBosses[0]
        ? <BossCard mp={mp} run={run} bossId={cat.coopBosses[0].id} def={cat.coopBosses[0]} />
        : (
          <div className="rounded-2xl border border-sky-300/50 bg-sky-500/10 p-4">
            <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="dragon" size={22} className="text-sky-300" /> Cooperative Ice Dragon</p>
            <p className="text-sm text-white/75">
              {mp?.boss?.status === "active"
                ? `LIVE NOW in the Christmas Arena — shared HP ${mp.boss.hp}/${mp.boss.maxHp}, ${mp.boss.participants.length} hero(es) fighting!`
                : "A shared 1,500 HP boss in the Christmas Arena. Bring your party — rewards by damage dealt."}
            </p>
            <button className="mt-2 rounded-full bg-[#d63a2f] px-4 py-2 font-bold"
              onClick={() => void run(api.travel({ world: "arena" }))}>Travel to Arena</button>
          </div>
        )}
      {cat.events.map((ev) => {
        const progress = ch.counters[ev.counter] ?? 0;
        const claimed = ch.eventClaims[ev.id] ?? 0;
        const next = ev.milestones[claimed];
        const off = state.settings[`event_${ev.id}`] === "off";
        return (
          <div key={ev.id} className="ck-card rounded-2xl p-3">
            <p className="flex items-center gap-2 font-serif text-lg font-bold"><CatalogIcon id={ev.id} name={ev.name} size={22} className="text-amber-300" /> {ev.name}{off ? " (switched off)" : ""}</p>
            <p className="text-sm text-white/75">{ev.desc}</p>
            <div className="mt-2 flex gap-1.5">
              {ev.milestones.map((m, i) => (
                <span key={m} className={`flex-1 rounded-full py-1 text-center text-xs font-bold ${i < claimed ? "bg-emerald-500" : progress >= m ? "bg-amber-400 text-black" : "bg-white/10"}`}>
                  {i < claimed ? " " : ""}{m}
                </span>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-white/70">Progress {progress}{next !== undefined ? ` · next milestone at ${next} (+${ev.rewardGold} SNOW GOLD)` : " · all milestones claimed ✓"}</p>
            {next !== undefined && (
              <button aria-label={`Claim ${ev.name} milestone`} disabled={progress < next || off}
                onClick={() => void run(api.eventAction({ action: "claim_milestone", eventId: ev.id }))}
                className="mt-2 rounded-full bg-[#1e8a4c] px-4 py-2 font-bold disabled:opacity-35">Claim milestone</button>
            )}
          </div>
        );
      })}
      {(state.phase7?.customEvents ?? []).map((ev) => {
        const progress = ev.progress ?? ch.counters[ev.counter] ?? 0;
        return (
          <div key={ev.id} className="rounded-2xl border border-amber-300/40 bg-amber-400/10 p-3">
            <p className="flex items-center gap-2 font-serif text-lg font-bold"><CatalogIcon id={ev.id} name={ev.name} size={22} className="text-amber-300" /> {ev.name}{ev.live ? " · LIVE" : ""}</p>
            <p className="text-xs font-bold text-amber-200">{ev.kindLabel ?? "Seasonal campaign"}{ev.kind === "guild_tournament" ? " · guild members only" : ev.kind === "daily_challenge" ? " · resets daily" : ev.kind === "weekly_challenge" ? " · resets weekly" : ""}</p>
            <p className="text-sm text-white/75">{ev.desc}</p>
            {ev.rules && <p className="text-xs text-amber-200">{ev.rules}</p>}
            <p className="mt-1 text-xs text-white/70">
              Progress {Math.min(progress, ev.target)}/{ev.target} · reward +{ev.gold} SNOW GOLD
              {ev.rewardBadge ? ` · badge: ${ev.rewardBadge}` : ""}{ev.rewardCosmetic ? ` · cosmetic: ${ev.rewardCosmetic}` : ""} ·
              {new Date(ev.startsAt).toLocaleDateString()} → {new Date(ev.endsAt).toLocaleDateString()}
            </p>
            <button aria-label={`Claim event ${ev.name}`} disabled={!ev.live || progress < ev.target || ev.claimed}
              onClick={() => void run(api.seasonAction({ action: "claim_custom_event", targetId: ev.id }))}
              className="mt-2 rounded-full bg-[#1e8a4c] px-4 py-2 font-bold disabled:opacity-35">{ev.claimed ? "Claimed ✓" : "Claim reward"}</button>
          </div>
        );
      })}
      <SeasonEvents state={state} ch={ch} run={run} panel="events" toast={() => {}} setPanel={setPanel}
        snowOn soundOn setSnowOn={() => {}} setSoundOn={() => {}} admin={null} setAdmin={() => {}}
        mp={mp} pmTarget={null} setPmTarget={() => {}} />
    </div>
  );
}
function ProgressBar({ value, max, color = "bg-amber-400" }: { value: number; max: number; color?: string }) {
  return (
    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-black/40" role="progressbar"
      aria-valuenow={Math.min(value, max)} aria-valuemax={max}>
      <div className={`h-full ${color}`} style={{ width: `${Math.min(100, max > 0 ? (value / max) * 100 : 0)}%` }} />
    </div>
  );
}

function TierTrack({ title, icon, tiers, track, state, ch, run }: {
  title: string; icon: string; tiers: TierDef[]; track: string;
} & PanelProps) {
  const claimed = new Set((state.phase6?.myClaims ?? []).map((c) => c.key));
  return (
    <div className="ck-card rounded-2xl p-3">
      <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name={icon} size={22} className="text-amber-300" /> {title}</p>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {tiers.map((t) => {
          const progress = ch.counters[t.counter] ?? 0;
          const done = claimed.has(`tier:${track}:${t.tier}`);
          return (
            <div key={t.tier} className="flex flex-wrap items-center gap-2 rounded-2xl bg-black/25 px-3 py-2">
              <div className="min-w-[160px] flex-1">
                <p className="text-sm font-semibold">Tier {t.tier} · {t.label}</p>
                <p className="text-xs text-white/65">{Math.min(progress, t.target)}/{t.target} · +{t.gold} SNOW GOLD{t.item ? ` + ${state.catalog.items[t.item]?.name}` : ""}</p>
              </div>
              {done
                ? <span className="rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-bold">✓ Claimed</span>
                : <button aria-label={`Claim ${title} tier ${t.tier}`} disabled={progress < t.target}
                    onClick={() => void run(api.seasonAction({ action: "claim_tier", eventId: track, tier: t.tier }))}
                    className="rounded-full bg-[#1e8a4c] px-3.5 py-1.5 text-xs font-bold disabled:opacity-35">Claim</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CommunityGoalCard({ goal, kind, state, ch, run }: {
  goal: CommunityGoalState | null; kind: "tree" | "factory";
} & PanelProps) {
  const def = state.catalog.communityGoals[kind];
  if (!def) return null;
  const off = state.settings[`event_${kind === "tree" ? "tree_festival_community" : "gift_factory"}`] === "off";
  return (
    <div className="rounded-2xl border border-emerald-300/40 bg-emerald-500/10 p-3">
      <p className="flex items-center gap-2 font-serif text-lg font-bold"><CatalogIcon id={def.kind} name={def.name} size={22} className="text-amber-300" /> {goal?.name ?? def.name}{off ? " (switched off)" : ""}</p>
      <p className="text-sm text-white/75">{def.desc}</p>
      <ProgressBar value={goal?.progress ?? 0} max={goal?.goal ?? def.goal} color="bg-emerald-400" />
      <p className="mt-1 text-xs text-white/70">
        {goal?.progress ?? 0}/{goal?.goal ?? def.goal} · your contribution {goal?.myContribution ?? 0}
        {goal && goal.contributors.length > 0 ? ` · top: ${goal.contributors.slice(0, 3).map((c) => `${c.name} (${c.amount})`).join(", ")}` : " · no contributors yet this cycle"}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {Object.entries(def.items).map(([item, points]) => (
          <button key={item} aria-label={`Contribute ${state.catalog.items[item]?.name} to ${def.name}`}
            disabled={off || (ch.inventory[item] ?? 0) < 1}
            onClick={() => void run(api.seasonAction({
              action: kind === "tree" ? "contribute_tree" : "contribute_factory", item,
            }))}
            className="rounded-full bg-[#1e8a4c] px-3 py-1.5 text-xs font-bold disabled:opacity-35">
            {state.catalog.items[item]?.name} +{points} (have {ch.inventory[item] ?? 0})
          </button>
        ))}
      </div>
    </div>
  );
}

function SeasonEvents({ state, ch, run, setPanel }: PanelProps) {
  const cat = state.catalog;
  const p6 = state.phase6;
  useEffect(() => {
    if ((p6?.activeSponsors.length ?? 0) > 0) void api.sponsorImpression({}).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [open, setOpen] = useState<string>("twelve_days_missions");
  const nextDay = cat.twelveDays.find((m) => !ch.twelveDaysDone.includes(m.day));
  const section = (id: string, body: React.ReactNode) => {
    const ev = cat.seasonEvents.find((e) => e.id === id);
    if (!ev) return null;
    const off = state.settings[`event_${id}`] === "off";
    const isOpen = open === id;
    return (
      <div key={id} className="ck-card rounded-2xl p-3">
        <button aria-expanded={isOpen} aria-label={`${isOpen ? "Collapse" : "Expand"} ${ev.name}`}
          onClick={() => setOpen(isOpen ? "" : id)} className="flex w-full items-center justify-between text-left">
          <span className="flex items-center gap-2 font-serif text-lg font-bold"><CatalogIcon id={ev.id} name={ev.name} size={22} className="text-amber-300" /> {ev.name}{off ? " (off)" : ""}</span>
          <span aria-hidden>{isOpen ? "▾" : "▸"}</span>
        </button>
        <p className="text-sm text-white/75">{ev.desc}</p>
        {isOpen && <div className="mt-2 flex flex-col gap-2"><p className="text-xs text-amber-200">{ev.how}</p>{body}</div>}
      </div>
    );
  };
  return (
    <>
      <div className="rounded-2xl border border-amber-300/40 bg-amber-400/10 p-3">
        <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="tree" size={22} className="text-emerald-300" /> Season of Christmas — rewards engine</p>
        <p className="text-sm text-white/80">
          Seven seasonal events, every reward server-verified and claimable once, paid in SNOW GOLD and recorded
          in your transaction history (Shop → Economy). Badges: {ch.badges.length}/{cat.badges.length}
          {ch.badges.length > 0 ? ` · badges: ${ch.badges.map((b) => cat.badges.find((x) => x.id === b)?.name ?? b).join(", ")}` : ""}.
          {p6 && p6.activeSponsors.length > 0 ? ` Presented with ${p6.activeSponsors.map((s) => `${s.brand} (sponsor${s.campaignType ? ` · ${s.campaignType.replace(/_/g, " ")}` : ""})`).join(", ")}.` : ""}
        </p>
      </div>
      {section("twelve_days_missions", (
        <>
          <ProgressBar value={ch.twelveDaysDone.length} max={12} />
          <p className="text-xs text-white/70">{ch.twelveDaysDone.length}/12 missions claimed · one per UTC day, in order · season rewards ×{p6?.config.rewardPct ?? 100}%</p>
          {cat.twelveDays.map((m) => {
            const done = ch.twelveDaysDone.includes(m.day);
            const progress = ch.counters[m.counter] ?? 0;
            const isNext = nextDay?.day === m.day;
            return (
              <div key={m.day} className={`flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2 ${isNext ? "border border-amber-300/50 bg-amber-400/10" : "bg-black/25"}`}>
                <div className="min-w-[170px] flex-1">
                  <p className="text-sm font-semibold">{done ? "✓ " : ""}Day {m.day} · {m.name}</p>
                  <p className="text-xs text-white/65">{m.desc} {Math.min(progress, m.target)}/{m.target} · +{m.gold} SNOW GOLD{m.item ? ` + ${cat.items[m.item]?.name}` : ""}{m.day === 12 ? " +  Starlight Outfit" : ""}</p>
                </div>
                {isNext && (
                  <button aria-label={`Claim 12 Days mission day ${m.day}`} disabled={progress < m.target}
                    onClick={() => void run(api.seasonAction({ action: "claim_twelve" }))}
                    className="rounded-full bg-[#1e8a4c] px-3.5 py-1.5 text-xs font-bold disabled:opacity-35">Claim day {m.day}</button>
                )}
              </div>
            );
          })}
        </>
      ))}
      {section("gift_hunt", (
        <>
          <ProgressBar value={ch.giftsFound.length} max={12} color="bg-rose-400" />
          <p className="text-xs text-white/70">{ch.giftsFound.length}/12 hidden gifts found · two per region · find all 12 for the  Gift Hunt Reindeer companion</p>
          {cat.giftSpots.map((g) => {
            const found = ch.giftsFound.includes(g.id);
            const here = ch.world === g.world;
            return (
              <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-black/25 px-3 py-2">
                <div className="min-w-[170px] flex-1">
                  <p className="text-sm font-semibold">{found ? "✓ " : ""}{cat.worlds.find((w) => w.id === g.world)?.name} · {g.zone}</p>
                  <p className="text-xs text-white/65">{g.hint} Reward +{g.gold} SNOW GOLD{g.item ? ` + ${cat.items[g.item]?.name}` : ""}</p>
                </div>
                {!found && (here
                  ? <button aria-label={`Claim hidden gift in ${g.zone}`}
                      onClick={() => void run(api.seasonAction({ action: "claim_gift", targetId: g.id }))}
                      className="rounded-full bg-[#d63a2f] px-3.5 py-1.5 text-xs font-bold">Search here</button>
                  : <button aria-label={`Travel to ${cat.worlds.find((w) => w.id === g.world)?.name} for gift hunt`}
                      onClick={() => { void run(api.travel({ world: g.world })); setPanel(null); }}
                      className="rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold">Travel</button>)}
              </div>
            );
          })}
        </>
      ))}
      {section("dragon_festival",
        <TierTrack title="Ice Dragon Festival tiers" icon="dragon" tiers={cat.dragonTiers} track="dragon"
          state={state} ch={ch} run={run} panel="events" toast={() => {}} setPanel={setPanel}
          snowOn soundOn setSnowOn={() => {}} setSoundOn={() => {}} admin={null} setAdmin={() => {}}
          mp={null} pmTarget={null} setPmTarget={() => {}} />)}
      {section("snowball_championship",
        <TierTrack title="Snowball Championship tiers" icon="snowball" tiers={cat.snowballTiers} track="snowball"
          state={state} ch={ch} run={run} panel="events" toast={() => {}} setPanel={setPanel}
          snowOn soundOn setSnowOn={() => {}} setSoundOn={() => {}} admin={null} setAdmin={() => {}}
          mp={null} pmTarget={null} setPmTarget={() => {}} />)}
      {section("tree_festival_community",
        <CommunityGoalCard goal={p6?.treeGoal ?? null} kind="tree"
          state={state} ch={ch} run={run} panel="events" toast={() => {}} setPanel={setPanel}
          snowOn soundOn setSnowOn={() => {}} setSoundOn={() => {}} admin={null} setAdmin={() => {}}
          mp={null} pmTarget={null} setPmTarget={() => {}} />)}
      {section("gift_factory",
        <CommunityGoalCard goal={p6?.factoryGoal ?? null} kind="factory"
          state={state} ch={ch} run={run} panel="events" toast={() => {}} setPanel={setPanel}
          snowOn soundOn setSnowOn={() => {}} setSoundOn={() => {}} admin={null} setAdmin={() => {}}
          mp={null} pmTarget={null} setPmTarget={() => {}} />)}
      {section("treasure_expedition", (
        <>
          <ProgressBar value={ch.expeditionDone.length} max={6} color="bg-sky-400" />
          <p className="text-xs text-white/70">{ch.expeditionDone.length}/6 checkpoints · one per region</p>
          {cat.expedition.map((cp) => {
            const done = ch.expeditionDone.includes(cp.id);
            const discovered = ch.discoveredZones.includes(cp.zoneId);
            return (
              <div key={cp.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-black/25 px-3 py-2">
                <div className="min-w-[170px] flex-1">
                  <p className="text-sm font-semibold">{done ? "✓ " : ""}{cp.name} · {cat.worlds.find((w) => w.id === cp.world)?.name}</p>
                  <p className="text-xs text-white/65">{cp.desc} Reward +{cp.gold} SNOW GOLD{discovered && !done ? " · area discovered!" : ""}</p>
                </div>
                {!done && <button aria-label={`Claim expedition checkpoint ${cp.name}`} disabled={!discovered}
                  onClick={() => void run(api.seasonAction({ action: "claim_expedition", targetId: cp.id }))}
                  className="rounded-full bg-[#1e8a4c] px-3.5 py-1.5 text-xs font-bold disabled:opacity-35">Claim</button>}
              </div>
            );
          })}
        </>
      ))}
      <TierTrack title="Guild contribution rewards" icon="shield" tiers={cat.guildTiers} track="guild"
        state={state} ch={ch} run={run} panel="events" toast={() => {}} setPanel={setPanel}
        snowOn soundOn setSnowOn={() => {}} setSoundOn={() => {}} admin={null} setAdmin={() => {}}
        mp={null} pmTarget={null} setPmTarget={() => {}} />
      <p className="text-xs text-white/60">
        Guild tiers count community contributions (tree, factory, workshop project) made while in a guild.
        Rare drops still come from monsters, treasure chests and gathering bonus items — no loot boxes, ever.
      </p>
    </>
  );
}

const CHANNELS = [
  ["global", "globe", "Global"], ["local", "pin", "Local"], ["guild", "castle", "Guild"],
  ["party", "tree", "Party"], ["private", "mail", "Private"],
] as const;
type ChatChannel = (typeof CHANNELS)[number][0];

function ChatPanel({ state, ch, run, mp, pmTarget, setPmTarget }: PanelProps) {
  const [text, setText] = useState("");
  const [chatError, setChatError] = useState("");
  const [channel, setChannel] = useState<ChatChannel>(pmTarget ? "private" : "global");
  const endRef = useRef<HTMLDivElement>(null);
  const messages = (mp?.chat ?? state.chat.map((m) => ({
    id: m.id, sender: m.sender, text: m.text, at: m.at, channel: m.channel ?? "global",
    world: null, accountId: null, recipientAccountId: null, recipientName: null,
    mine: m.sender === ch.name,
  }))).filter((m) => channel === "private"
    ? m.channel === "private" && (!pmTarget
      || m.accountId === pmTarget.accountId || m.recipientAccountId === pmTarget.accountId)
    : m.channel === channel);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length, channel]);
  const worldName = state.catalog.worlds.find((w) => w.id === ch.world)?.name;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chat channel">
        {CHANNELS.map(([c, icon, label]) => (
          <button key={c} aria-pressed={channel === c} onClick={() => setChannel(c)}
            className={`ck-tab flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${channel === c ? "ck-tab-active" : "bg-white/10"}`}>
            <Icon name={icon} size={14} /> {label}{c === "local" ? ` (${worldName})` : ""}
          </button>
        ))}
      </div>
      {channel === "private" && (
        <div>
          <label className="text-sm font-semibold" htmlFor="pm-target">Message to</label>
          <select id="pm-target" value={pmTarget?.accountId ?? ""}
            onChange={(e) => {
              const p = mp?.players.find((x) => x.accountId === Number(e.target.value));
              setPmTarget(p ?? null);
            }}
            className="mt-1 w-full rounded-2xl border border-white/15 bg-[#123832] px-4 py-2.5">
            <option value="">Choose a hero…</option>
            {(mp?.players ?? []).filter((p) => !p.isYou).map((p) => (
              <option key={p.accountId} value={p.accountId}>
                {p.name} · Lv {p.totalLevel}{p.online ? " · online" : " · offline"}
              </option>
            ))}
          </select>
        </div>
      )}
      {channel === "guild" && !mp?.guild && (
        <p className="ck-card rounded-2xl p-3 text-sm">You are not in a guild yet — create or join one in the Guild panel.</p>
      )}
      {channel === "party" && !mp?.party && (
        <p className="ck-card rounded-2xl p-3 text-sm">You are not in a party yet — create one in the Friends & Party panel.</p>
      )}
      {mp?.mutedUntil && (
        <p className="rounded-2xl bg-red-500/20 p-3 text-sm font-semibold text-red-100">
           You are muted by a moderator until {new Date(mp.mutedUntil).toLocaleString()}.
        </p>
      )}
      <div className="flex flex-col gap-2">
        {messages.length === 0 && <p className="py-4 text-center text-sm text-white/55">No messages here yet. Say hello! </p>}
        {messages.map((m) => (
          <div key={m.id} className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${m.mine ? "self-end bg-[#d63a2f]" : "self-start bg-white/10"}`}>
            <p className="text-xs font-bold text-amber-200">
              {m.sender}
              {m.channel === "private" && m.recipientName ? ` → ${m.recipientName}` : ""}
              <span className="ml-2 font-normal text-white/55">
                {new Date(m.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
              {isStaff(state.account?.role) && m.accountId !== null && (
                <button aria-label={`Delete message ${m.id} (admin)`}
                  className="ml-2 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-bold text-red-200"
                  onClick={() => void run(api.admin({ action: "delete_message", messageId: m.id }))}>
                   delete
                </button>
              )}
            </p>
            <p className="text-sm">{m.text}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form className="sticky bottom-0 flex gap-2 bg-[#0e2a26] py-2" onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) { setChatError("Write a message first."); return; }
        if (channel === "private" && !pmTarget) { setChatError("Choose who to message first."); return; }
        const t = text; setText(""); setChatError("");
        void run(api.chat({
          text: t, channel,
          recipientAccountId: channel === "private" ? pmTarget?.accountId : undefined,
        }));
      }}>
        <label className="sr-only" htmlFor="chat-input">Chat message</label>
        <input id="chat-input" {...FIELDS.chat.text} value={text} onChange={(e) => { setText(e.target.value); setChatError(""); }}
          placeholder={channel === "private" && pmTarget ? `Message ${pmTarget.name}…` : `Message ${channel}…`}
          className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40" />
        <button type="submit" className="ck-btn-primary flex shrink-0 items-center gap-1.5 rounded-full px-5 font-black"><Icon name="mail" size={16} /> Send</button>
      </form>
      {chatError && <p className="text-sm text-red-300">{chatError}</p>}
      <p className="text-xs text-white/50">Ask Santa and friends in Global — try “dragon”, “presents”, “crafting”, “energy” or “gold”. Spam repeats are blocked; mute/block anyone in People.</p>
    </div>
  );
}

function PlayerRow({ p, state, children, badge }: {
  p: PlayerSummary; state: GameState; children?: React.ReactNode; badge?: string;
}) {
  const world = state.catalog.worlds.find((w) => w.id === p.world)?.name ?? p.world;
  return (
    <div className="flex flex-wrap items-center gap-3 ck-card rounded-2xl p-3">
      <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-300/35 text-white"
        style={{ background: `linear-gradient(160deg, ${OUTFITS[p.outfit] ?? "#d63a2f"}, #0b2e2a 130%)` }} aria-hidden>
        <PetIcon pet={p.pet} size={26} />
        <span className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-[#0e2a26] ${p.online ? "bg-emerald-400" : "bg-white/35"}`} />
      </span>
      <div className="min-w-[150px] flex-1">
        <p className="truncate font-semibold">
          {p.name}{p.isYou ? " (you)" : ""}{badge ? ` · ${badge}` : ""}
          <span className={`ml-2 text-[11px] font-bold ${p.online ? "text-emerald-300" : "text-white/45"}`}>{p.online ? "Online" : "Offline"}</span>
        </p>
        <p className="text-xs text-white/65">
          Lv {p.totalLevel} · Combat {p.combatLevel} · {world}
          {p.guild ? ` · ${p.guild}` : ""} · HP {p.hp}/{p.maxHp}
        </p>
        <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-black/50" role="progressbar" aria-label={`${p.name} health`} aria-valuenow={p.hp} aria-valuemax={p.maxHp}>
          <div className="h-full bg-gradient-to-r from-red-500 to-rose-300" style={{ width: `${Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100))}%` }} />
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-1.5">{children}</div>
    </div>
  );
}

function PeoplePanel(props: PanelProps) {
  const { state, run, mp, setPanel, setPmTarget } = props;
  const [tab, setTab] = useState<"online" | "friends" | "party" | "guild">(
    props.panel === "guild" ? "guild" : props.panel === "friends" ? "friends" : "online");
  const [friendName, setFriendName] = useState("");
  const [guildName, setGuildName] = useState("");
  const [guildDesc, setGuildDesc] = useState("");
  const [error, setError] = useState("");
  if (!mp) {
    return <p className="flex items-center justify-center gap-2 py-6 text-center text-white/70"><Icon name="globe" size={18} className="text-amber-300" /> Connecting to the kingdom… online players will appear here.</p>;
  }
  const friendIds = new Set(mp.friends.map((f) => f.accountId));
  const blockedIds = new Set(mp.blocks.map((b) => b.accountId));
  const pending = mp.friendRequests.length + mp.partyInvites.length + mp.guildInvites.length;
  const pm = (p: PlayerSummary) => { setPmTarget(p); setPanel("chat"); };
  const interact = (p: PlayerSummary, opts: { friend?: boolean } = {}) => (
    <>
      <button aria-label={`Message ${p.name}`} className={smallBtn} onClick={() => pm(p)}><Icon name="mail" size={13} className="mr-1 inline" />PM</button>
      {!friendIds.has(p.accountId) && (
        <button aria-label={`Send friend request to ${p.name}`} className={smallBtn}
          onClick={() => void run(api.social({ action: "friend_request", targetAccountId: p.accountId }))}><Icon name="plus" size={13} className="mr-1 inline" />Friend</button>
      )}
      {opts.friend && (
        <button aria-label={`Join ${p.name}'s location`} className={smallBtn}
          onClick={() => void run(api.social({ action: "join_friend", targetAccountId: p.accountId }))}><Icon name="compass" size={13} className="mr-1 inline" />Join</button>
      )}
      {mp.party && !mp.party.members.some((m) => m.accountId === p.accountId) && (
        <button aria-label={`Invite ${p.name} to party`} className={smallBtn}
          onClick={() => void run(api.party({ action: "invite", targetAccountId: p.accountId }))}><Icon name="tree" size={13} className="mr-1 inline" />Party</button>
      )}
      {mp.guild && (mp.guild.myRole === "leader" || mp.guild.myRole === "officer")
        && !mp.guild.members.some((m) => m.accountId === p.accountId) && (
        <button aria-label={`Invite ${p.name} to guild`} className={smallBtn}
          onClick={() => void run(api.guild({ action: "invite", targetAccountId: p.accountId }))}><Icon name="castle" size={13} className="mr-1 inline" />Guild</button>
      )}
      <button aria-label={`Report ${p.name} to moderators`} className={smallBtn}
        onClick={() => void run(api.reportPlayer({ targetAccountId: p.accountId, reason: "other", detail: "Reported from People panel" }))}><Icon name="flag" size={13} className="mr-1 inline" />Report</button>
      {!blockedIds.has(p.accountId) ? (
        <>
          <button aria-label={`Mute ${p.name}`} title={`Mute ${p.name}`} className={smallBtn}
            onClick={() => void run(api.social({ action: "mute", targetAccountId: p.accountId }))}><Icon name="mute" size={14} /></button>
          <button aria-label={`Block ${p.name}`} title={`Block ${p.name}`} className={smallBtn}
            onClick={() => void run(api.social({ action: "block", targetAccountId: p.accountId }))}><Icon name="block" size={14} /></button>
        </>
      ) : (
        <button aria-label={`Unblock ${p.name}`} className={smallBtn}
          onClick={() => void run(api.social({ action: "unblock", targetAccountId: p.accountId }))}>Unblock</button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="ck-card flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-sm">
        <span className="flex items-center gap-1.5 font-bold">
          <span className="ck-pulse-dot h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
          {mp.onlineCount} hero{mp.onlineCount === 1 ? "" : "es"} online now
        </span>
        <span className="text-white/65">Real players only, never fake counts.</span>
        {pending > 0 && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-black text-black">{pending} pending invite{pending > 1 ? "s" : ""}</span>}
      </div>
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="People sections">
        {([["online", "globe", "Online", 0], ["friends", "people", "Friends", mp.friendRequests.length],
          ["party", "tree", "Party", mp.partyInvites.length],
          ["guild", "castle", "Guild", mp.guildInvites.length]] as const).map(([t, icon, label, badgeCount]) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} aria-label={`Open ${label} section${badgeCount ? `, ${badgeCount} waiting` : ""}`}
            className={`ck-tab relative flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-bold sm:text-xs ${tab === t ? "ck-tab-active" : "bg-white/10"}`}>
            <Icon name={icon} size={18} /> {label}
            {badgeCount > 0 && <span className="absolute right-1.5 top-1.5 rounded-full bg-amber-400 px-1 text-[9px] font-black leading-4 text-black">{badgeCount}</span>}
          </button>
        ))}
      </div>

      {tab === "online" && (
        <>
          {mp.players.filter((p) => p.online).map((p) => (
            <PlayerRow key={p.accountId} p={p} state={state}>
              {!p.isYou && interact(p, { friend: friendIds.has(p.accountId) })}
            </PlayerRow>
          ))}
          {mp.players.filter((p) => p.online).length <= 1 && (
            <p className="ck-card rounded-2xl p-3 text-sm text-white/75">
              You are the only hero online right now. Share the kingdom with a friend — when they register and log in,
              you will see each other move in the same world, chat, party up and fight the dragon together.
            </p>
          )}
          <h3 className="mt-2 font-serif font-bold">All heroes in this kingdom</h3>
          {mp.players.filter((p) => !p.online).map((p) => (
            <PlayerRow key={p.accountId} p={p} state={state}>
              {!p.isYou && interact(p, { friend: friendIds.has(p.accountId) })}
            </PlayerRow>
          ))}
          {mp.blocks.length > 0 && (
            <>
              <h3 className="mt-2 font-serif font-bold">Muted / blocked</h3>
              {mp.blocks.map((b) => (
                <div key={b.accountId} className="flex items-center justify-between rounded-2xl bg-white/10 px-3.5 py-2.5">
                  <span className="flex items-center gap-1.5 text-sm"><Icon name={b.kind === "block" ? "block" : "mute"} size={15} /> {b.name} ({b.kind === "block" ? "blocked" : "muted"})</span>
                  <button aria-label={`Unblock ${b.name}`} className={smallBtn}
                    onClick={() => void run(api.social({ action: "unblock", targetAccountId: b.accountId }))}>Unblock</button>
                </div>
              ))}
            </>
          )}
        </>
      )}

      {tab === "friends" && (
        <>
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            if (friendName.trim().length < 2) { setError("Enter a hero name (at least 2 characters)."); return; }
            setError("");
            void run(api.social({ action: "friend_request", targetName: friendName.trim() }));
            setFriendName("");
          }}>
            <label className="sr-only" htmlFor="friend-name">Hero name to add as friend</label>
            <input id="friend-name" {...FIELDS.social.targetName} value={friendName} onChange={(e) => setFriendName(e.target.value)}
              placeholder="Hero name…"
              className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40" />
            <button type="submit" className="shrink-0 rounded-full bg-[#1e8a4c] px-4 font-bold"> Add</button>
          </form>
          {error && <p className="text-sm text-red-300">{error}</p>}
          {mp.friendRequests.map((r) => (
            <PlayerRow key={r.id} p={r.from} state={state} badge="wants to be friends">
              <button aria-label={`Accept friend request from ${r.from.name}`}
                className="rounded-full bg-[#1e8a4c] px-3 py-1.5 text-xs font-bold"
                onClick={() => void run(api.social({ action: "friend_accept", requestId2: r.id }))}>Accept</button>
              <button aria-label={`Reject friend request from ${r.from.name}`} className={smallBtn}
                onClick={() => void run(api.social({ action: "friend_reject", requestId2: r.id }))}>Reject</button>
            </PlayerRow>
          ))}
          {mp.friendSent.map((r) => (
            <p key={r.id} className="rounded-2xl bg-white/10 px-3.5 py-2.5 text-sm text-white/75">
              Request sent to {r.to.name} — waiting for them to accept.
            </p>
          ))}
          {mp.friends.length === 0 && mp.friendRequests.length === 0 && (
            <p className="py-3 text-center text-sm text-white/60">No friends yet. Add a hero by name or from the Online tab.</p>
          )}
          {mp.friends.map((p) => (
            <PlayerRow key={p.accountId} p={p} state={state}>
              {interact(p, { friend: true })}
              <button aria-label={`Remove friend ${p.name}`} className={smallBtn}
                onClick={() => void run(api.social({ action: "friend_remove", targetAccountId: p.accountId }))}>Remove</button>
            </PlayerRow>
          ))}
        </>
      )}

      {tab === "party" && (
        <>
          {mp.partyInvites.map((i) => (
            <PlayerRow key={i.id} p={i.from} state={state} badge="invited you to a party">
              <button aria-label={`Accept party invitation from ${i.from.name}`}
                className="rounded-full bg-[#1e8a4c] px-3 py-1.5 text-xs font-bold"
                onClick={() => void run(api.party({ action: "accept", inviteId: i.id }))}>Join party</button>
              <button aria-label={`Decline party invitation from ${i.from.name}`} className={smallBtn}
                onClick={() => void run(api.party({ action: "decline", inviteId: i.id }))}>Decline</button>
            </PlayerRow>
          ))}
          {!mp.party ? (
            <div className="ck-card rounded-2xl p-4 text-center">
              <p className="text-sm text-white/80">Parties hold up to 5 heroes: party chat, rally calls and shared Ice Dragon damage tracking.</p>
              <button className="mt-3 rounded-full bg-[#d63a2f] px-5 py-2.5 font-bold"
                onClick={() => void run(api.party({ action: "create" }))}> Create party</button>
            </div>
          ) : (
            <>
              <p className="text-sm text-white/75">Party of {mp.party.members.length}/5 — invite more heroes from Online or Friends.</p>
              {mp.party.members.map((m) => (
                <PlayerRow key={m.accountId} p={m} state={state} badge={m.leader ? " leader" : ""}>
                  {!m.isYou && interact(m, { friend: friendIds.has(m.accountId) })}
                  {!m.isYou && mp.party && mp.party.leaderId === mp.players.find((p) => p.isYou)?.accountId && (
                    <button aria-label={`Remove ${m.name} from party`} className={smallBtn}
                      onClick={() => void run(api.party({ action: "kick", targetAccountId: m.accountId }))}>Kick</button>
                  )}
                </PlayerRow>
              ))}
              <div className="flex flex-wrap gap-2">
                <button className="rounded-full bg-[#7c3aed] px-4 py-2 font-bold"
                  onClick={() => void run(api.party({ action: "rally" }))}> Rally to Arena boss</button>
                <button className="rounded-full bg-white/15 px-4 py-2 font-bold"
                  onClick={() => setPanel("chat")}> Party chat</button>
                <button className="rounded-full bg-red-600 px-4 py-2 font-bold"
                  onClick={() => void run(api.party({ action: "leave" }))}>Leave party</button>
              </div>
            </>
          )}
        </>
      )}

      {tab === "guild" && (
        <>
          {mp.guildInvites.map((i) => (
            <div key={i.id} className="rounded-2xl border border-amber-300/40 bg-amber-400/10 p-3">
              <p className="font-semibold"> {i.from.name} invited you to <strong>{i.guildName}</strong></p>
              <div className="mt-2 flex gap-2">
                <button aria-label={`Accept invitation to guild ${i.guildName}`}
                  className="rounded-full bg-[#1e8a4c] px-4 py-2 text-sm font-bold"
                  onClick={() => void run(api.guild({ action: "accept", inviteId: i.id }))}>Join guild</button>
                <button aria-label={`Decline invitation to guild ${i.guildName}`} className={smallBtn}
                  onClick={() => void run(api.guild({ action: "decline", inviteId: i.id }))}>Decline</button>
              </div>
            </div>
          ))}
          {!mp.guild ? (
            <form className="flex flex-col gap-2 ck-card rounded-2xl p-4" onSubmit={(e) => {
              e.preventDefault();
              if (guildName.trim().length < 3) { setError("Guild name needs at least 3 characters."); return; }
              setError("");
              void run(api.guild({ action: "create", name: guildName.trim(), description: guildDesc.trim() }));
            }}>
              <h3 className="font-serif font-bold">Found a guild — free</h3>
              <label className="text-sm font-semibold" htmlFor="guild-name">Guild name</label>
              <input id="guild-name" {...FIELDS.guild.name} value={guildName} onChange={(e) => setGuildName(e.target.value)}
                placeholder="e.g. Snowflake Knights"
                className="rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40" />
              <label className="text-sm font-semibold" htmlFor="guild-desc">Description</label>
              <input id="guild-desc" {...FIELDS.guild.description} value={guildDesc} onChange={(e) => setGuildDesc(e.target.value)}
                placeholder="What is your guild about?"
                className="rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40" />
              {error && <p className="text-sm text-red-300">{error}</p>}
              <button type="submit" className="rounded-full bg-[#d63a2f] py-2.5 font-bold"> Create guild</button>
              <p className="text-xs text-white/55">Or accept an invitation above. Guilds get guild chat, officers, achievements and a leaderboard.</p>
            </form>
          ) : (
            <>
              <div className="ck-card rounded-2xl p-4">
                <p className="font-serif text-xl font-bold"> {mp.guild.name}</p>
                {mp.guild.description && <p className="text-sm text-white/75">{mp.guild.description}</p>}
                <p className="mt-1 text-xs text-white/65">
                  You are {mp.guild.myRole} · {mp.guild.members.length} member(s) ·  {mp.guild.totals.totalXp.toLocaleString()} XP
                  ·  {mp.guild.totals.quests} quests ·  {mp.guild.totals.bossWins} boss wins
                </p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {mp.guild.achievements.map((a) => (
                    <span key={a.id} className={`rounded-full px-2.5 py-1 text-center text-[11px] font-bold ${a.progress >= a.target ? "bg-amber-400 text-black" : "bg-white/10"}`}>
                      {a.name} {Math.min(a.progress, a.target)}/{a.target}
                    </span>
                  ))}
                </div>
              </div>
              {mp.guild.members.map((m) => (
                <PlayerRow key={m.accountId} p={m} state={state}
                  badge={m.role === "leader" ? " leader" : m.role === "officer" ? " officer" : ""}>
                  {!m.isYou && interact(m, { friend: friendIds.has(m.accountId) })}
                  {!m.isYou && mp.guild?.myRole === "leader" && m.role !== "leader" && (
                    m.role === "officer" ? (
                      <button aria-label={`Demote ${m.name} to member`} className={smallBtn}
                        onClick={() => void run(api.guild({ action: "demote", targetAccountId: m.accountId }))}>Demote</button>
                    ) : (
                      <button aria-label={`Promote ${m.name} to officer`} className={smallBtn}
                        onClick={() => void run(api.guild({ action: "promote", targetAccountId: m.accountId }))}> Officer</button>
                    )
                  )}
                  {!m.isYou && m.role !== "leader"
                    && (mp.guild?.myRole === "leader" || (mp.guild?.myRole === "officer" && m.role === "member")) && (
                    <button aria-label={`Remove ${m.name} from guild`} className={smallBtn}
                      onClick={() => void run(api.guild({ action: "kick", targetAccountId: m.accountId }))}>Kick</button>
                  )}
                </PlayerRow>
              ))}
              <div className="flex flex-wrap gap-2">
                <button className="rounded-full bg-white/15 px-4 py-2 font-bold" onClick={() => setPanel("chat")}> Guild chat</button>
                <button className="rounded-full bg-red-600 px-4 py-2 font-bold"
                  onClick={() => void run(api.guild({ action: "leave" }))}>Leave guild</button>
              </div>
            </>
          )}
          <h3 className="mt-2 font-serif font-bold"> Guild leaderboard</h3>
          {mp.guildLeaderboard.length === 0 && <p className="text-sm text-white/60">No guilds yet — found the first one!</p>}
          {mp.guildLeaderboard.map((g, i) => (
            <div key={g.id} className={`flex items-center justify-between rounded-2xl px-4 py-3 ${g.mine ? "bg-amber-400/20 ring-1 ring-amber-300" : "bg-white/10"}`}>
              <span className="font-semibold">{i + 1}.  {g.name}{g.mine ? " (yours)" : ""}
                <span className="block text-xs font-normal text-white/60">{g.members} member(s) ·  {g.quests} ·  {g.bossWins}</span>
              </span>
              <span className="font-serif text-lg font-black text-amber-300">{g.totalXp.toLocaleString()} XP</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function BossCard({ mp, run, compact = false, bossId, def }: { mp: MpState | null; run: RunFn; compact?: boolean; bossId: string; def: CoopBossDef }) {
  const boss = (mp?.bosses ?? []).find((b) => b.bossId === bossId) ?? null;
  const active = boss?.status === "active";
  const cooldown = boss?.status === "defeated" && boss.cooldownUntil
    && new Date(boss.cooldownUntil).getTime() > Date.now();
  return (
    <div className={compact
      ? "absolute inset-x-3 bottom-3 z-20 rounded-3xl border-2 border-sky-300/60 bg-[#0a1a2e]/95 p-4 shadow-2xl backdrop-blur sm:left-auto sm:w-96"
      : "rounded-2xl border border-sky-300/50 bg-sky-500/10 p-4"}>
      <div className="flex items-center gap-3">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-sky-300/40 bg-sky-500/15 text-sky-200" aria-hidden><CatalogIcon id={def.id} name={def.name} size={34} /></span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-serif text-lg font-bold"><CatalogIcon id={def.id} name={def.name} size={22} className="text-sky-300" /> Cooperative {def.name}</p>
          <p className="text-xs text-white/75">
            {active
              ? `Shared HP ${boss.hp}/${boss.maxHp} · ${boss.participants.length} hero(es) fighting · ends ${new Date(boss.endsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
              : cooldown
                ? `Defeated! Next encounter after ${new Date(boss.cooldownUntil ?? "").toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
                : boss?.status === "expired"
                  ? "The last encounter expired. Start a new one with your party!"
                  : `Shared ${def.hp.toLocaleString()} HP boss for every hero here. Rewards by damage (30+ to qualify), paid once.`}
          </p>
        </div>
      </div>
      {active && boss && (
        <>
          <div className="mt-2 h-3.5 overflow-hidden rounded-full bg-black/60" role="progressbar"
            aria-label={`${def.name} shared health`} aria-valuenow={boss.hp} aria-valuemax={boss.maxHp}>
            <div className="h-full bg-gradient-to-r from-sky-400 to-rose-500 transition-all"
              style={{ width: `${(boss.hp / boss.maxHp) * 100}%` }} />
          </div>
          <div className="mt-2 flex flex-col gap-1">
            {[...boss.participants].sort((a, b) => b.damage - a.damage).slice(0, 6).map((p, i) => (
              <p key={p.accountId} className="flex items-center justify-between gap-2 text-xs text-white/85">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="w-4 shrink-0 font-black text-amber-300">{i + 1}.</span>
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${p.online ? "bg-emerald-400" : "bg-white/35"}`} aria-hidden />
                  <span className="truncate">{p.name}{p.inMyParty ? " (party)" : ""}</span>
                </span>
                <span className="shrink-0 font-bold">{p.damage} dmg · {p.hits} hits</span>
              </p>
            ))}
            <p className="text-xs text-amber-200">Your damage: {boss.myDamage}{boss.partyDamage > 0 ? ` · Party damage: ${boss.partyDamage}` : ""}</p>
          </div>
        </>
      )}
      {boss?.status === "defeated" && boss.participants.length > 0 && (
        <div className="mt-2 flex flex-col gap-1">
          {[...boss.participants].sort((a, b) => b.damage - a.damage).slice(0, 6).map((p, i) => (
            <p key={p.accountId} className="flex items-center justify-between gap-2 text-xs text-white/85">
              <span className="flex items-center gap-1.5"><Icon name="trophy" size={13} className="text-amber-300" /> {i + 1}. {p.name}</span>
              <span className="font-bold">{p.damage} dmg{p.rewarded ? " · rewarded ✓" : ""}</span>
            </p>
          ))}
        </div>
      )}
      <div className="mt-3 flex gap-2">
        {active ? (
          <button className="ck-btn-primary flex flex-1 items-center justify-center gap-2 rounded-full py-3 font-black"
            onClick={() => void run(api.coopBoss({ action: "attack", bossId }))}><Icon name="sword" size={18} /> Attack {def.name}</button>
        ) : (
          <button className="ck-btn-primary flex flex-1 items-center justify-center gap-2 rounded-full py-3 font-black disabled:opacity-40" disabled={!!cooldown}
            onClick={() => void run(api.coopBoss({ action: "start", bossId }))}>
            {cooldown ? `Boss recovering…` : `Start co-op encounter`}
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[11px] text-white/55">Server-validated damage · 2.5s hit cooldown · 2 energy/hit · max 20 heroes · breath {def.breath} · {def.rewardItemDamage}+ damage earns the bonus item · the boss strikes back and can faint you (damage still counts).</p>
    </div>
  );
}

const WORLD_ICON: Record<string, IconName> = {
  village: "home", forest: "tree", mines: "pick", workshop: "hammer", ice: "castle", arena: "snowball",
  frostfall_capital: "bank", enchanted_forest: "leaf", aurora_highlands: "sparkle",
  crystal_caverns: "gem", ancient_snow_temple: "book", winterfall_citadel: "flag",
  frozen_dragon_sanctuary: "flame", celestial_ice_palace: "star",
};
const WORLD_POS: Record<string, [number, number]> = {
  celestial_ice_palace: [50, 7], frozen_dragon_sanctuary: [78, 12], winterfall_citadel: [22, 12],
  ice: [50, 22], ancient_snow_temple: [84, 30], crystal_caverns: [14, 32],
  aurora_highlands: [68, 38], mines: [30, 44], enchanted_forest: [12, 58],
  village: [46, 56], workshop: [82, 52], frostfall_capital: [62, 66],
  forest: [24, 78], arena: [78, 84],
};

function MapPanel(props: PanelProps) {
  const { state, ch, run, mp, setPanel } = props;
  const cat = state.catalog;
  const [selected, setSelected] = useState(ch.world);
  const totalLevel = SKILLS.reduce((s, k) => s + levelForXp(ch.skills[k] ?? 0), 0);
  const activeByRegion = new Map<string, number>();
  for (const qid of Object.keys(ch.activeQuests)) {
    const q = cat.quests.find((x) => x.id === qid);
    if (q?.region) activeByRegion.set(q.region, (activeByRegion.get(q.region) ?? 0) + 1);
  }
  const onlineIn = (world: string) =>
    (mp?.players ?? []).filter((p) => p.online && p.world === world).length;
  const sel = cat.worlds.find((w) => w.id === selected) ?? cat.worlds[0];
  const selLocked = sel ? totalLevel < sel.minTotalLevel : false;
  const myZone = zoneAt(cat.zones, ch.world, ch.x, ch.y);
  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-sm">
        <span className="flex items-center gap-1.5 font-bold"><Icon name="pin" size={16} className="text-amber-300" /> {cat.worlds.find((w) => w.id === ch.world)?.name}{myZone ? ` · ${myZone.name}` : ""}</span>
        <span>Areas discovered {ch.discoveredZones.length}/{cat.zones.length}</span>
        <span>Total level {totalLevel}</span>
        <span className="flex items-center gap-1.5"><span className="ck-pulse-dot h-2 w-2 rounded-full bg-emerald-400" aria-hidden /> {(mp?.players ?? []).filter((pl) => pl.online).length} online in the kingdom</span>
      </div>
      <div className="relative h-72 overflow-hidden rounded-3xl bg-gradient-to-b from-[#123a5e] via-[#0e2a4a] to-[#0b2e2a]"
        role="group" aria-label="Interactive world map of the fourteen regions">
        <span className="absolute left-3 top-2 text-xs font-bold text-sky-200/70" aria-hidden>Aurora North</span>
        <span className="absolute bottom-2 right-3 text-xs font-bold text-emerald-200/60" aria-hidden>Festival South</span>
        {cat.worlds.map((w) => {
          const pos = WORLD_POS[w.id] ?? [50, 50];
          const locked = totalLevel < w.minTotalLevel;
          const here = ch.world === w.id;
          const discovered = ch.discoveredWorlds.includes(w.id);
          const questsHere = activeByRegion.get(w.id) ?? 0;
          return (
            <button key={w.id}
              aria-label={`${w.name}${here ? ", you are here" : ""}${locked ? `, locked, needs total level ${w.minTotalLevel}` : ""}${discovered ? ", discovered" : ", not yet discovered"}${questsHere ? `, ${questsHere} active quest(s)` : ""}. Show details.`}
              aria-pressed={selected === w.id}
              onClick={() => setSelected(w.id)}
              className={`absolute flex w-24 -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-2xl px-1.5 py-2 text-center shadow-lg backdrop-blur transition ${
                here ? "bg-[#d63a2f] text-white ring-2 ring-amber-300"
                : selected === w.id ? "bg-amber-400 text-black"
                : locked ? "bg-black/55 text-white/60" : "bg-white/15 text-white"}`}
              style={{ left: `${pos[0]}%`, top: `${pos[1]}%` }}>
              <span aria-hidden><Icon name={locked ? "lock" : (WORLD_ICON[w.id] ?? "map")} size={24} /></span>
              <span className="text-[11px] font-black leading-tight">{w.name.replace("Christmas ", "").replace("Santa's ", "")}</span>
              <span className="text-[10px] font-semibold leading-tight">
                {here ? "You are here" : locked ? `Locked · Lv ${w.minTotalLevel}` : discovered ? "✓ Discovered" : "Undiscovered"}
                {onlineIn(w.id) > 0 ? ` · ${onlineIn(w.id)} online` : ""}
                {questsHere > 0 ? ` · ${questsHere} quest${questsHere > 1 ? "s" : ""}` : ""}
              </span>
            </button>
          );
        })}
      </div>
      {sel && (
        <div className="ck-card rounded-2xl p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name={WORLD_ICON[sel.id] ?? "map"} size={22} className="text-amber-300" /> {sel.name}</p>
            <button aria-label={`Travel to ${sel.name}`} disabled={selLocked || ch.world === sel.id}
              onClick={() => { void run(api.travel({ world: sel.id })); setPanel(null); }}
              className="shrink-0 rounded-full bg-[#d63a2f] px-4 py-2 font-bold disabled:opacity-35">
              {ch.world === sel.id ? "You are here" : selLocked ? `Locked · Lv ${sel.minTotalLevel}` : "Travel (1 energy)"}
            </button>
          </div>
          <p className="text-sm text-white/75">{sel.desc}</p>
          <p className="mt-1 text-xs text-white/60">
            {onlineIn(sel.id)} hero{onlineIn(sel.id) === 1 ? "" : "es"} here now
            {(activeByRegion.get(sel.id) ?? 0) > 0 ? ` · ${activeByRegion.get(sel.id)} active quest(s) in this region` : ""}
            {sel.minTotalLevel > 0 ? ` · Unlocks at total level ${sel.minTotalLevel} (you: ${totalLevel})` : " · Open to all heroes"}
          </p>
          <h3 className="mt-3 flex items-center gap-2 font-serif font-bold text-amber-300"><Icon name="compass" size={16} /> Areas ({cat.zones.filter((z) => z.world === sel.id && ch.discoveredZones.includes(z.id)).length}/{cat.zones.filter((z) => z.world === sel.id).length} discovered)</h3>
          <div className="mt-1.5 flex flex-col gap-1.5">
            {cat.zones.filter((z) => z.world === sel.id).map((z) => {
              const found = ch.discoveredZones.includes(z.id);
              const reqMet = !z.reqSkill || !z.reqLevel
                || levelForXp(ch.skills[z.reqSkill] ?? 0) >= z.reqLevel;
              return (
                <div key={z.id} className={`rounded-xl px-3 py-2 text-sm ${found ? "bg-white/10" : "bg-black/25 text-white/60"}`}>
                  <span className="font-bold">{found ? z.name : "Undiscovered area"}</span>
                  {z.reqSkill && z.reqLevel ? (
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${reqMet ? "bg-emerald-500/30 text-emerald-200" : "bg-red-500/30 text-red-200"}`}>
                      {reqMet ? "" : ""} {z.reqSkill} Lv {z.reqLevel}
                    </span>
                  ) : null}
                  <span className="block text-xs text-white/65">{found ? z.desc : "Walk into this area to discover it (+15 exploration XP)."}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-white/60">
            <b className="text-white/80">Gather:</b> {cat.nodes.filter((n) => n.world === sel.id).map((n) => n.label).join(" · ") || "—"}<br />
            <b className="text-white/80">Monsters:</b> {cat.monsters.filter((m) => m.world === sel.id).map((m) => `${m.name}`).join(" · ") || "—"}<br />
            <b className="text-white/80">People:</b> {cat.npcs.filter((n) => n.world === sel.id).map((n) => `${n.name} (${n.role})`).join(" · ") || "—"}
          </p>
          {sel.id === "workshop" && (
            <button className="mt-3 w-full rounded-full bg-[#1e8a4c] py-2.5 font-bold" onClick={() => setPanel("workshop")}>
               Open Workshop board (upgrades · project · deliveries)
            </button>
          )}
          {sel.id === "arena" && (
            <button className="mt-3 w-full rounded-full bg-[#7c3aed] py-2.5 font-bold" onClick={() => setPanel("arena")}>
               Open Arena board (duels · trials · contests)
            </button>
          )}
          {sel.id === "ice" && <DungeonCard {...props} />}
          {cat.coopBosses.filter((b) => b.world === sel.id).map((def) => (
            <div key={def.id} className="mt-3">
              <BossCard mp={mp} run={run} bossId={def.id} def={def} />
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-white/55">
        Travel costs 1 energy. First visit to a region grants +30 exploration XP; each new area +15.
        Frozen Mines unlock at total level 12, Ice Kingdom at 20, then Kingdom 2.0 worlds from Frostfall Capital (24) to the Celestial Ice Palace (72).
        Your position is saved on the server and restored after disconnects.
      </p>
    </div>
  );
}

function DungeonCard({ state, ch, run }: PanelProps) {
  const cat = state.catalog;
  const stage = ch.dungeon?.stage ?? 0;
  const cooldown = Date.now() < ch.dungeonCooldownUntil;
  return (
    <div className="mt-3 rounded-2xl border border-indigo-300/50 bg-indigo-500/10 p-4">
      <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="key" size={20} className="text-amber-300" /> Royal Dungeon Challenge</p>
      <p className="text-sm text-white/75">
        Three stages: {cat.dungeonStages.map((id) => {
          const m = cat.monsters.find((x) => x.id === id);
          return m ? `${m.name}` : id;
        }).join(" → ")}. Clear reward 300 SNOW GOLD + 250 combat XP; party members present in the
        Ice Kingdom share 100 SNOW GOLD. Combat 10+ · 4-hour cooldown · clears so far: {ch.counters.dungeon_clear ?? 0}.
      </p>
      {ch.dungeon ? (
        <div className="mt-2 flex gap-2">
          <button className="flex-1 rounded-full bg-[#d63a2f] py-2.5 font-bold"
            onClick={() => void run(api.dungeon({ action: "continue" }))}>
             Continue stage {stage + 1}/{cat.dungeonStages.length}
          </button>
          <button className={smallBtn} onClick={() => void run(api.dungeon({ action: "abandon" }))}>Abandon</button>
        </div>
      ) : (
        <button className="mt-2 w-full rounded-full bg-[#d63a2f] py-2.5 font-bold disabled:opacity-40"
          disabled={cooldown || ch.world !== "ice"}
          onClick={() => void run(api.dungeon({ action: "start" }))}>
          {ch.world !== "ice" ? "Travel to the Ice Kingdom to enter"
            : cooldown ? ` Dungeon resets in ~${Math.ceil((ch.dungeonCooldownUntil - Date.now()) / 3600_000)}h`
            : " Enter the dungeon"}
        </button>
      )}
    </div>
  );
}

function WorkshopPanel(props: PanelProps) {
  const { state, ch, run, setPanel } = props;
  const cat = state.catalog;
  const project = state.phase5?.project ?? null;
  const nextUpgrade = cat.workshopUpgrades.find((u) => u.level === ch.workshopLevel + 1);
  const contributeItems = ["decoration", "toy_train", "toy_bear", "toy_sleigh", "nutcracker", "gift_box", "royal_gift"];
  const delivery = ch.delivery;
  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card rounded-2xl p-3">
        <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="hammer" size={20} className="text-amber-300" /> Your bench — level {ch.workshopLevel}/3</p>
        <p className="text-sm text-white/75">
          {ch.workshopLevel === 0
            ? "A basic bench. Upgrades unlock advanced crafting and bonus crafting XP in the Workshop."
            : cat.workshopUpgrades.find((u) => u.level === ch.workshopLevel)?.perk}
        </p>
        {nextUpgrade ? (
          <>
            <p className="mt-1.5 text-sm text-amber-200">
              Next: <b>{nextUpgrade.name}</b> — {nextUpgrade.gold} SNOW GOLD +{" "}
              {Object.entries(nextUpgrade.inputs).map(([i, q]) => `${q}× ${cat.items[i]?.name} (have ${ch.inventory[i] ?? 0})`).join(" + ")}
              <span className="block text-xs text-white/65">{nextUpgrade.perk}</span>
            </p>
            <button className="mt-2 w-full rounded-full bg-[#1e8a4c] py-2.5 font-bold"
              onClick={() => void run(api.workshop({ action: "upgrade" }))}>
              Upgrade bench {ch.world !== "workshop" ? "(in Santa's Workshop)" : ""}
            </button>
          </>
        ) : <p className="mt-1 text-sm font-bold text-amber-300"> Starforge bench — fully upgraded!</p>}
        <button className="mt-2 w-full rounded-full bg-white/15 py-2.5 font-bold" onClick={() => setPanel("craft")}>
           Craft toys, gifts &amp; gear
        </button>
      </div>

      <div className="rounded-2xl border border-emerald-300/40 bg-emerald-500/10 p-3">
        <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="people" size={20} className="text-emerald-300" /> Cooperative Kingdom Project</p>
        {project ? (
          <>
            <p className="text-sm text-white/80">
              <b>{project.name}</b> (cycle {project.cycle}) — every hero contributes toys and gifts;
              when the goal is reached, all contributors share the reward by share. Your contribution: {project.myContribution}.
            </p>
            <div className="mt-2 h-3.5 overflow-hidden rounded-full bg-black/50" role="progressbar"
              aria-label="Cooperative project progress" aria-valuenow={project.progress} aria-valuemax={project.goal}>
              <div className="h-full bg-gradient-to-r from-emerald-400 to-amber-300 transition-all"
                style={{ width: `${Math.min(100, (project.progress / project.goal) * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-white/70">{project.progress}/{project.goal} points · {project.contributors.length} contributor(s)</p>
            {project.contributors.slice(0, 6).map((c) => (
              <p key={c.accountId} className="flex justify-between text-xs text-white/85">
                <span>{c.name}{c.mine ? " (you)" : ""}</span><span className="font-bold">{c.amount} pts</span>
              </p>
            ))}
          </>
        ) : (
          <p className="text-sm text-white/75">No project on the board yet — your first contribution opens one for the whole kingdom.</p>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {contributeItems.map((item) => (
            <button key={item} aria-label={`Contribute one ${cat.items[item]?.name} to the cooperative project`}
              disabled={(ch.inventory[item] ?? 0) < 1}
              className="rounded-full bg-[#1e8a4c] px-3 py-1.5 text-xs font-bold disabled:opacity-35"
              onClick={() => void run(api.workshop({ action: "contribute", item }))}>
              {cat.items[item]?.name} ×{ch.inventory[item] ?? 0}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-white/55">Contribute in Santa's Workshop. Decorations 1pt · toys 2–3pts · gifts 3pts · royal gifts 6pts.</p>
      </div>

      <div className="ck-card rounded-2xl p-3">
        <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="sleigh" size={20} className="text-amber-300" /> Christmas Delivery Missions</p>
        {delivery ? (
          <>
            <p className="text-sm text-white/80">
              Carry <b>{delivery.qty}× {cat.items[delivery.item]?.name}</b> (have {ch.inventory[delivery.item] ?? 0})
              to <b>{cat.worlds.find((w) => w.id === delivery.destWorld)?.name}</b> for {delivery.reward} SNOW GOLD.
              Expires {new Date(delivery.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
              {ch.world === delivery.destWorld ? " You are at the destination!" : ""}
            </p>
            <div className="mt-2 flex gap-2">
              <button className="flex-1 rounded-full bg-[#d63a2f] py-2.5 font-bold"
                onClick={() => void run(api.workshop({ action: "deliver" }))}> Deliver goods</button>
              <button className={smallBtn} onClick={() => void run(api.workshop({ action: "abandon_delivery" }))}>Abandon</button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-white/75">Take a mission at the Delivery Dock, craft or gather the goods, carry them to their region. Deliveries completed: {ch.counters.delivery_done ?? 0}.</p>
            <button className="mt-2 w-full rounded-full bg-[#d63a2f] py-2.5 font-bold"
              onClick={() => void run(api.workshop({ action: "accept_delivery" }))}>
               Take a delivery mission {ch.world !== "workshop" ? "(at the Workshop dock)" : ""}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function ArenaPanel(props: PanelProps) {
  const { state, ch, run, mp } = props;
  const cat = state.catalog;
  const p5 = state.phase5;
  const match = p5?.arenaMatch ?? null;
  const inQueue = (p5?.arenaQueue ?? []).some((q) => q.mine);
  const dragon = cat.coopBosses.find((b) => b.id === "ice_dragon_coop");
  return (
    <div className="flex flex-col gap-3">
      <p className="ck-card rounded-2xl p-3 text-sm text-white/80">
         Free entry · fair matchmaking by rating · <b>no gambling, no paid entry, ever.</b>
        Your rating: <b className="text-amber-300">{ch.arenaRating}</b> · Duel wins {ch.counters.arena_win ?? 0} ·
        <span className="block text-xs text-white/60">Fair-play caps: 10 rewarded duel wins, 5 rewarded trials and 3 rewarded contests per day (UTC), with short reward cooldowns. Ratings, records and best times always count.</span>
        Snowball wins {ch.counters.snowball_win ?? 0}
        {ch.bestTrialMs > 0 ? ` · Best trial ${(ch.bestTrialMs / 1000).toFixed(1)}s` : ""}
      </p>

      <div className="rounded-2xl border border-violet-300/40 bg-violet-500/10 p-3">
        <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="snowball" size={20} className="text-sky-300" /> Snowball Duel — matchmaking</p>
        {match ? (
          <>
            <p className="text-sm text-white/85">
              Round {match.round} · <b>{match.aName} {match.aScore} – {match.bScore} {match.bName}</b> (first to 2)
              {match.myChoice ? ` · Your throw: ${match.myChoice} ` : " · Pick your throw!"}
              {match.opponentChoiceLocked && !match.myChoice ? " · Opponent has thrown…" : ""}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {([["high", " High", "beats curve"], ["low", " Low", "beats high"], ["curve", " Curve", "beats low"]] as const).map(([choice, label, sub]) => (
                <button key={choice} aria-label={`Throw ${choice} (${sub})`} disabled={!!match.myChoice}
                  className="rounded-2xl bg-[#7c3aed] py-2.5 font-bold disabled:opacity-35"
                  onClick={() => void run(api.arena({ action: "throw", choice }))}>
                  {label}<span className="block text-[11px] font-semibold text-white/75">{sub}</span>
                </button>
              ))}
            </div>
            <button className={`${smallBtn} mt-2`} onClick={() => void run(api.arena({ action: "claim_forfeit" }))}>
              Claim forfeit (opponent idle 5+ min)
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-white/75">
              {inQueue
                ? `You are in the queue at rating ${ch.arenaRating}. ${(p5?.arenaQueue.length ?? 1) - 1} other hero(es) waiting. A fair opponent (±250 rating) will be matched automatically.`
                : `Queue for a best-of-3 snowball duel against a real player near your rating. Winner: 90 SNOW GOLD + medal + rating. Queue now: ${p5?.arenaQueue.length ?? 0} hero(es).`}
            </p>
            {inQueue ? (
              <button className="mt-2 w-full rounded-full bg-white/15 py-2.5 font-bold"
                onClick={() => void run(api.arena({ action: "leave_queue" }))}>Leave queue</button>
            ) : (
              <button className="mt-2 w-full rounded-full bg-[#7c3aed] py-2.5 font-bold"
                onClick={() => void run(api.arena({ action: "queue" }))}>
                 Join matchmaking {ch.world !== "arena" ? "(at the Arena)" : ""}
              </button>
            )}
          </>
        )}
      </div>

      <div className="ck-card rounded-2xl p-3">
        <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="clock" size={20} className="text-amber-300" /> Time Trial</p>
        <p className="text-sm text-white/75">
          Four checkpoints in the trial course: {cat.trialCheckpoints.map(([x, y], i) => `${i + 1} (${x},${y})`).join(" → ")}.
          Server clock, personal best and seasonal rankings.
          {ch.trial ? ` Trial running — next checkpoint ${ch.trial.checkpoint + 1}/4.` : ""}
        </p>
        <div className="mt-2 flex gap-2">
          {ch.trial ? (
            <>
              <button className="flex-1 rounded-full bg-[#d63a2f] py-2.5 font-bold"
                onClick={() => void run(api.arena({ action: "trial_checkpoint" }))}>
                 Checkpoint {ch.trial.checkpoint + 1}
              </button>
              <button className={smallBtn} onClick={() => void run(api.arena({ action: "trial_abandon" }))}>Abandon</button>
            </>
          ) : (
            <button className="flex-1 rounded-full bg-[#d63a2f] py-2.5 font-bold"
              onClick={() => void run(api.arena({ action: "trial_start" }))}>
              Start time trial {ch.world !== "arena" ? "(at the Arena)" : ""}
            </button>
          )}
        </div>
      </div>

      <div className="ck-card rounded-2xl p-3">
        <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="target" size={20} className="text-emerald-300" /> Skill Competition</p>
        <p className="text-sm text-white/75">
          {ch.contest
            ? `Running: ${(ch.counters.gather_total ?? 0) - ch.contest.baseline} gathered so far. Ends ${new Date(ch.contest.endsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Gather anywhere, then claim.`
            : "Gather as much as you can in 3 minutes (any region). Prize scales with your haul, up to 200 SNOW GOLD."}
        </p>
        <button className="mt-2 w-full rounded-full bg-[#1e8a4c] py-2.5 font-bold"
          onClick={() => void run(api.arena({ action: ch.contest ? "contest_claim" : "contest_start" }))}>
          {ch.contest ? " Claim competition prize" : ` Start skill competition ${ch.world !== "arena" ? "(at the Arena)" : ""}`}
        </button>
      </div>

      {dragon && <BossCard mp={mp} run={run} bossId={dragon.id} def={dragon} />}

      <div className="ck-card rounded-2xl p-3">
        <p className="flex items-center gap-2 font-serif text-lg font-bold"><Icon name="trophy" size={20} className="text-amber-300" /> Seasonal Rankings</p>
        <p className="mt-1 text-xs font-bold text-amber-300">Snowball duel rating</p>
        {(p5?.arenaRankings ?? []).slice(0, 8).map((r, i) => (
          <p key={r.name} className="flex justify-between text-sm text-white/85">
            <span>{i + 1}. {r.name}{r.isYou ? " (you)" : ""}</span>
            <span className="font-bold">{r.arenaRating} · {r.arenaWins} wins</span>
          </p>
        ))}
        <p className="mt-2 text-xs font-bold text-amber-300">Time-trial bests</p>
        {(p5?.trialRankings ?? []).length === 0 && <p className="text-sm text-white/60">No trial times yet — set the first one!</p>}
        {(p5?.trialRankings ?? []).slice(0, 8).map((r, i) => (
          <p key={r.name} className="flex justify-between text-sm text-white/85">
            <span>{i + 1}. {r.name}{r.isYou ? " (you)" : ""}</span>
            <span className="font-bold">{(r.bestTrialMs / 1000).toFixed(1)}s</span>
          </p>
        ))}
        <p className="mt-2 text-xs font-bold text-amber-300">Guild competition</p>
        {(p5?.guildArena ?? []).length === 0 && <p className="text-sm text-white/60">No guilds yet — found one in the People panel.</p>}
        {(p5?.guildArena ?? []).slice(0, 8).map((g, i) => (
          <p key={g.id} className="flex justify-between text-sm text-white/85">
            <span>{i + 1}.  {g.name} ({g.members})</span>
            <span className="font-bold">{g.arenaWins} duel wins · {g.dungeonClears} dungeon clears</span>
          </p>
        ))}
      </div>
    </div>
  );
}

function LeadersPanel({ state, ch, setPanel }: PanelProps) {
  const boards: [string, IconName, (r: (typeof state.leaderboard)[number]) => number][] = [
    ["Total XP", "star", (r) => r.totalXp],
    ["Combat level", "sword", (r) => r.combat],
    ["Mining level", "pick", (r) => r.mining],
    ["Woodcutting level", "axe", (r) => r.woodcutting],
    ["Fishing level", "fish", (r) => r.fishing],
    ["Crafting level", "hammer", (r) => r.crafting],
    ["Quests completed", "scroll", (r) => r.quests],
    ["Boss victories", "dragon", (r) => r.bossWins],
    ["Event contributions", "tree", (r) => r.eventPoints],
    ["SNOW GOLD earned", "coin", (r) => r.goldEarned],
    ["Arena rating", "snowball", (r) => r.arenaRating],
    ["Duel wins", "target", (r) => r.arenaWins],
    ["Dungeon clears", "key", (r) => r.dungeonClears],
    ["Deliveries", "sleigh", (r) => r.deliveries],
    ["Zones discovered", "compass", (r) => r.zonesDiscovered],
  ];
  const [board, setBoard] = useState(0);
  const metric = boards[board]?.[2] ?? boards[0]![2];
  const rows = [...state.leaderboard].sort((a, b) => metric(b) - metric(a));
  const online = state.others.filter((o) => o.online);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-white/75">
        Real heroes in this kingdom, ranked by the server — no fake players.
        {online.length > 0 ? ` Online now: ${online.map((o) => o.name).join(", ")}.` : " You are the only hero online right now."}
      </p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Leaderboard category">
        {boards.map(([label, icon], i) => (
          <button key={label} aria-pressed={board === i} onClick={() => setBoard(i)}
            className={`ck-tab flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${board === i ? "ck-tab-active" : "bg-white/10"}`}>
            <Icon name={icon} size={14} /> {label}
          </button>
        ))}
      </div>
      {rows.map((r, i) => (
        <div key={r.name} className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${r.isYou ? "border border-amber-300/70 bg-amber-400/20" : "ck-card"}`}>
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-serif text-base font-black ${
            i === 0 ? "bg-gradient-to-b from-[#ffe9a8] to-[#d99a16] text-[#3a2403]"
            : i === 1 ? "bg-gradient-to-b from-slate-100 to-slate-400 text-slate-800"
            : i === 2 ? "bg-gradient-to-b from-amber-200 to-amber-700 text-amber-950"
            : "bg-white/10 text-white/75"}`} aria-label={`Rank ${i + 1}`}>{i + 1}</span>
          <span className="min-w-0 flex-1 truncate font-semibold">{r.name}{r.isYou ? " (you)" : ""} <span className="text-xs text-white/55">· total Lv {r.totalLevel}</span></span>
          <span className="font-serif text-xl font-black text-amber-300">{metric(r).toLocaleString()}</span>
        </div>
      ))}
      {rows.length === 0 && <p className="text-sm text-white/60">No heroes yet.</p>}
      <button className="ck-card ck-card-hover mt-1 flex items-center justify-center gap-2 rounded-2xl py-3 font-bold" onClick={() => setPanel("achievements")}>
        <Icon name="medal" size={18} className="text-amber-300" />
        Achievement gallery · {ch.claimedAchievements.length}/{state.catalog.achievements.length} claimed
      </button>
    </div>
  );
}

// ---- Phase 7 Admin Command Center ----
type AnyRec = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ROLE_LABELS: Record<string, string> = {
  player: "Player", super_admin: " Super Admin", game_admin: " Game Administrator",
  moderator: " Moderator", economy_manager: "Economy Manager",
  event_manager: " Event Manager", support_agent: " Support Agent",
};
const STAFF_ROLE_OPTIONS = ["player", "support_agent", "moderator", "event_manager", "economy_manager", "game_admin", "super_admin"] as const;
const COUNTER_OPTIONS = ["gather_wood", "gather_crystal", "gather_fish", "gather_iron", "gather_total",
  "kill_monster", "kill_elite", "craft_toy", "craft_gift", "find_present", "deliver_present",
  "contribute_decoration", "cook_food", "snowball_win", "arena_win", "boss_win", "quest_done",
  "daily_claim", "delivery_done", "dungeon_clear", "explore_zone", "guild_contrib", "cosmetic_buy"];

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="ck-card rounded-2xl p-3 text-center">
      <p className="font-serif text-xl font-black text-amber-200">{value}</p>
      <p className="text-xs text-white/65">{label}</p>
      {sub && <p className="text-[11px] text-white/50">{sub}</p>}
    </div>
  );
}
function ConfirmBtn({ label, ariaLabel, onConfirm, className }: {
  label: string; ariaLabel: string; onConfirm: () => void; className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 6000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button aria-label={armed ? `Confirm: ${ariaLabel}` : ariaLabel}
      className={className ?? (armed ? "rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold" : smallBtn)}
      onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>
      {armed ? " Tap again to confirm" : label}
    </button>
  );
}
const inputCls = "w-full rounded-xl bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/40";
const labelCls = "text-xs font-bold text-white/70";

function AdminPanel({ state, run, admin, setAdmin, toast }: PanelProps) {
  const a = (admin ?? {}) as AnyRec;
  const perms: string[] = a.permissions ?? [];
  const can = (perm: string) => perms.includes(perm);
  const [tab, setTab] = useState("overview");
  const [search, setSearch] = useState("");
  const [detailId, setDetailId] = useState<number | null>(null);
  const [grantAmount, setGrantAmount] = useState("100");
  const [grantReason, setGrantReason] = useState("");
  const [noteText, setNoteText] = useState("");
  const [cfgInputs, setCfgInputs] = useState<Record<string, string>>({});
  const [questForm, setQuestForm] = useState({ name: "", description: "", counter: "gather_wood", target: "5", xp: "80", gold: "60", skill: "exploration", region: "village", category: "Admin" });
  const [eventForm, setEventForm] = useState({ name: "", description: "", rules: "", counter: "deliver_present", target: "3", gold: "150", startsAt: "", endsAt: "", kind: "seasonal_campaign", rewardBadge: "", rewardCosmetic: "" });
  const [snapshotLabel, setSnapshotLabel] = useState("");
  const [ticketNotes, setTicketNotes] = useState<Record<number, string>>({});
  const [cosForm, setCosForm] = useState({ name: "", description: "", category: "character", priceGold: "500", icon: "✦" });
  const [sponsorForm, setSponsorForm] = useState({ brand: "", contact: "", valueNote: "" });
  const [paymentForm, setPaymentForm] = useState<Record<number, { amount: string; currency: string; reference: string }>>({});
  const [npcEdits, setNpcEdits] = useState<Record<string, { name: string; line: string }>>({});
  const [questSearch, setQuestSearch] = useState("");
  const [reportFormat, setReportFormat] = useState<"csv" | "json">("csv");
  const [inviteForm, setInviteForm] = useState({ label: "", maxUses: "1", expiresDays: "30" });
  const [announcement, setAnnouncement] = useState("");
  const [ticketReplies, setTicketReplies] = useState<Record<number, string>>({});
  const [expenseForm, setExpenseForm] = useState({ category: "", amount: "", currency: "USD", note: "" });
  const [grantTarget, setGrantTarget] = useState("");
  const [sponsorMetaForm, setSponsorMetaForm] = useState({ agreementApproved: false, campaignType: "general", placement: "" });
  const [annForm, setAnnForm] = useState({ title: "", body: "", startsAt: "", endsAt: "" });
  const [draftKind, setDraftKind] = useState("weekly_update");
  const [adForm, setAdForm] = useState({ campaign: "", amount: "", currency: "USD", notes: "" });
  const [contentKind, setContentKind] = useState("all");
  const [contentStatus, setContentStatus] = useState("all");
  const [contentSearch, setContentSearch] = useState("");
  const [linkForm, setLinkForm] = useState<Record<string, string>>({});
  const [launchDates, setLaunchDates] = useState<Record<string, { startsAt: string; endsAt: string }>>({});
  const [gateData, setGateData] = useState<AnyRec | null>(null);
  const [attNotes, setAttNotes] = useState<Record<string, string>>({});
  const [attCount, setAttCount] = useState("");
  const [ecoConfirm, setEcoConfirm] = useState<string | null>(null);
  const [ecoLink, setEcoLink] = useState({ sponsorId: "", accountId: "" });

  const load = useCallback(async (extraArgs: AnyRec = {}) => {
    try {
      const r = await api.admin({ action: "overview", ...extraArgs });
      setAdmin((r.admin ?? null) as AdminData | null);
    } catch { toast("Could not load command center data.", false); }
  }, [setAdmin, toast]);
  useEffect(() => { void load(); }, [load]);

  const act = async (args: AnyRec) => {
    const r = await run(api.admin(args as never));
    const data = (r as AnyRec | null)?.admin as AdminData | undefined;
    if (data) setAdmin(data);
    return r as AnyRec | null;
  };
  const loadGate = useCallback(async () => {
    try {
      const r = await api.releaseGate({ action: "view" });
      setGateData((r.gate ?? null) as AnyRec | null);
      if (!r.ok && r.message) toast(r.message, false);
    } catch { toast("Could not load the release gate.", false); }
  }, [toast]);
  const gateAct = async (args: AnyRec) => {
    const r = await run(api.releaseGate(args as never) as never);
    const data = (r as AnyRec | null)?.gate as AnyRec | undefined;
    if (data) setGateData(data);
    return r;
  };
  const download = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = filename; link.click();
    URL.revokeObjectURL(url);
  };
  const exportReport = async (reportType: string) => {
    const r = await act({ action: "export_report", reportType, format: reportFormat });
    const payload = r?.admin?.exportPayload;
    if (payload) download(payload.filename, payload.content, payload.mime);
  };
  const backupDownload = async (action: string) => {
    const r = await act({ action });
    if (r?.admin?.backup) {
      download(`christmas-kingdom-backup-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(r.admin.backup, null, 2), "application/json");
    }
  };

  const tabs: [string, string, boolean][] = [
    ["overview", " Command", true],
    ["liveops", " Live Ops", can("liveops_view")],
    ["players", " Players", can("players_view")],
    ["world", " World", can("world_config") || can("maintenance")],
    ["economy", "Economy", can("economy_view") || can("economy_config")],
    ["quests", " Quests", can("quests_manage")],
    ["events", " Events", can("events_manage")],
    ["community", " Guilds & Reports", can("reports_manage") || can("chat_moderate")],
    ["market", " Market & Cosmetics", can("cosmetics_manage") || can("economy_view")],
    ["sponsors", " Sponsors", can("sponsors_manage") || can("economy_view")],
    ["business", " Business", can("economy_view") || can("commercial_manage")],
    ["ecosystem", " Ecosystem", can("economy_view") || can("growth_view") || can("creator_manage") || can("sponsors_manage") || can("reports_manage")],
    ["growth", " Growth", can("growth_view") || can("growth_manage") || can("referral_review") || can("creator_manage")],
    ["security", " Security", can("security_view")],
    ["backup", " Backup", can("backup")],
    ["roles", " Roles", true],
    ["exports", " Exports", can("export")],
    ["beta", " Beta & Support", can("beta_manage") || can("tickets_manage") || can("overview")],
    ["release", " Release Gate", can("release_gate_view")],
  ];
  const cmd = a.command ?? {};
  const detail = a.playerDetail as AnyRec | undefined;
  const cfgVal = (key: string, fallback: number) => cfgInputs[key] ?? String(fallback);
  const numField = (key: string, label: string, fallback: number, action: string, extra: AnyRec = {}) => (
    <div className="flex items-end gap-1.5">
      <div className="flex-1">
        <label className={labelCls} htmlFor={`cfg-${key}`}>{label}</label>
        <input id={`cfg-${key}`} {...FIELDS.admin.amount} inputMode="numeric" className={inputCls}
          value={cfgVal(key, fallback)}
          onChange={(e) => setCfgInputs((s) => ({ ...s, [key]: e.target.value }))} />
      </div>
      <button aria-label={`Set ${label}`} className={smallBtn}
        onClick={() => void act({ action, amount: Number(cfgVal(key, fallback)), ...extra })}>Set</button>
    </div>
  );

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="rounded-2xl bg-gradient-to-br from-[#7c1d12] to-[#14532d] p-3">
        <p className="font-serif text-lg font-black"> Admin Command Center</p>
        <p className="text-white/80">
          Signed in as {ROLE_LABELS[a.myRole ?? state.account?.role ?? ""] ?? a.myRole ?? "staff"} ·
          least-privilege permissions enforced on the server · every action audit-logged.
          Passwords, recovery codes and session tokens are never shown here.
        </p>
        {cmd.serverHealth?.maintenance && (
          <p className="mt-1 font-bold text-amber-300"> Maintenance mode is ON — players are blocked from game actions.</p>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Command center sections">
        {tabs.filter(([, , visible]) => visible).map(([id, label]) => (
          <button key={id} aria-label={`Open ${label} section`} aria-pressed={tab === id}
            onClick={() => { setTab(id); if (id === "release") void loadGate(); }}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${tab === id ? "bg-amber-400 text-black" : "bg-white/15"}`}>
            {label}{id === "community" && cmd.openReports > 0 ? ` (${cmd.openReports})` : ""}{id === "beta" && (a.beta?.openTickets ?? 0) > 0 ? ` (${a.beta.openTickets})` : ""}{id === "liveops" && (a.liveops?.dashboard?.openAlerts ?? 0) > 0 ? ` (${a.liveops.dashboard.openAlerts})` : ""}
          </button>
        ))}
        <button aria-label="Refresh command center data" className={smallBtn} onClick={() => void load()}>↻ Refresh</button>
      </div>

      {tab === "overview" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Registered accounts" value={cmd.accounts ?? "…"} />
            <Stat label="Online now (real sessions)" value={cmd.online ?? "…"} />
            <Stat label="Active 24h / 7d / 30d" value={`${cmd.active24h ?? "…"} / ${cmd.active7d ?? "…"} / ${cmd.active30d ?? "…"}`} />
            <Stat label="SNOW GOLD circulation" value={(cmd.circulation ?? 0).toLocaleString()} />
            <Stat label="Marketplace volume" value={(cmd.marketVolume ?? 0).toLocaleString()} sub={`${cmd.marketSales ?? 0} sales · ${(cmd.marketFeesBurned ?? 0).toLocaleString()} fees burned`} />
            <Stat label="Quest completions" value={cmd.questCompletions ?? "…"} sub={`${cmd.questClaims7d ?? 0} claims in 7d · ${cmd.activeQuests ?? 0} in progress`} />
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Verified revenue</p>
            {(cmd.verifiedRevenue ?? []).length === 0
              ? <p className="text-white/75">{cmd.realMoneyNote ?? "Real-money revenue $0."}</p>
              : (cmd.verifiedRevenue as AnyRec[]).map((r) => (
                <p key={r.currency} className="text-emerald-300 font-bold">{r.amount.toFixed(2)} {r.currency} <span className="text-xs text-white/60">(verified sponsorship payments)</span></p>
              ))}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">World population (live presence)</p>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {(cmd.worldPopulation ?? []).map((w: AnyRec) => (
                <p key={w.world} className="rounded-xl bg-black/25 px-2.5 py-1.5 text-xs">
                  <b>{w.name}</b><br />{w.online} online · {w.heroes} heroes here
                </p>
              ))}
            </div>
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Event participation (reward claims)</p>
            {Object.keys(cmd.eventParticipation ?? {}).length === 0
              ? <p className="text-white/60">No event claims yet.</p>
              : Object.entries(cmd.eventParticipation ?? {}).map(([kind, n]) => (
                <p key={kind} className="text-xs text-white/80">{kind}: {String(n)} claims</p>
              ))}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Server health</p>
            <p className="text-xs text-white/75">
              Server time {cmd.serverHealth?.serverTime ? new Date(cmd.serverHealth.serverTime).toLocaleString() : "…"} ·
              active sessions {cmd.serverHealth?.activeSessions ?? "…"} · live presence {cmd.serverHealth?.presenceLive ?? "…"} ·
              open reports {cmd.openReports ?? 0} · security events (24h) {cmd.securityEvents24h ?? 0}
            </p>
            <p className="text-xs text-white/60">
              Rows: {Object.entries(cmd.serverHealth?.tables ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(" · ")}
            </p>
          </div>
          {(a.suspicious ?? []).length > 0 && (
            <div className="rounded-2xl bg-rose-500/15 p-3">
              <p className="font-bold text-rose-200"> Suspicious activity signals</p>
              {(a.suspicious as AnyRec[]).slice(0, 10).map((sItem, i) => (
                <p key={i} className="text-xs text-white/85"><b>{sItem.signal}</b> — {sItem.detail}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "liveops" && (() => {
        const lo = a.liveops ?? {};
        const dash = lo.dashboard ?? {};
        const sevColor = (sev: string) => sev === "critical" ? "bg-rose-600"
          : sev === "high" ? "bg-rose-500/70" : sev === "medium" ? "bg-amber-500/80" : "bg-white/25";
        const maxDailyNet = Math.max(1, ...(lo.economy?.dailyNet ?? []).map((d: AnyRec) => Math.abs(d.net)));
        return (
          <div className="flex flex-col gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-[#0e3a5c] to-[#14532d] p-3">
              <p className="font-serif text-lg font-black">Live Operations</p>
              <p className="text-xs text-white/80">
                Real records only. Revenue stays $0 while payments are disabled; SNOW GOLD is internal
                currency. Alerts carry evidence and never punish automatically — review before acting.
                {dash.maintenance ? " Maintenance mode is ON." : ""}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Online now" value={dash.online ?? "…"} sub={`${dash.activeSessions ?? 0} active sessions`} />
              <Stat label="Registrations 24h / 7d / 30d" value={`${dash.registrations24h ?? 0} / ${dash.registrations7d ?? 0} / ${dash.registrations30d ?? 0}`} sub={`${dash.accounts ?? 0} accounts · ${dash.heroes ?? 0} heroes`} />
              <Stat label="DAU / WAU / MAU" value={`${dash.dau ?? 0} / ${dash.wau ?? 0} / ${dash.mau ?? 0}`} />
              <Stat label="SNOW GOLD circulation" value={(dash.circulation ?? 0).toLocaleString()} sub={`inflation 7d ${dash.inflation7dPct ?? 0}%`} />
              <Stat label="Open alerts" value={dash.openAlerts ?? 0} sub={`${dash.pendingApprovals ?? 0} pending approvals`} />
              <Stat label="Open tickets" value={dash.openTickets ?? 0} sub={`${dash.slaBreaches ?? 0} past SLA`} />
            </div>

            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Risk alerts — evidence before action</p>
              {(lo.alerts ?? []).length === 0 && <p className="text-xs text-white/60">No risk alerts. Integrity, economy, marketplace, referral, movement, backup and support checks are clean.</p>}
              {(lo.alerts ?? []).map((al: AnyRec) => (
                <div key={al.key} className={`mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs ${al.acknowledged ? "opacity-60" : ""}`}>
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 font-black uppercase ${sevColor(al.severity)}`}>{al.severity}</span>
                    <b>{al.title}</b>
                    <span className="text-white/50">{String(al.kind).replace(/_/g, " ")} · {new Date(al.at).toLocaleString()}</span>
                  </p>
                  <p className="mt-0.5 text-white/85">{al.evidence}</p>
                  {al.acknowledged
                    ? <p className="mt-0.5 text-emerald-300">Acknowledged by {al.ack?.byName} {al.ack?.at ? new Date(al.ack.at).toLocaleString() : ""}{al.ack?.note ? `: ${al.ack.note}` : ""}</p>
                    : can("alert_ack") && (
                      <button aria-label={`Acknowledge alert ${al.title}`} className={smallBtn + " mt-1"}
                        onClick={() => void act({ action: "alert_ack", alertKey: al.key })}>
                        Acknowledge</button>
                    )}
                </div>
              ))}
            </div>

            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Two-person approval</p>
              <p className="text-xs text-white/70">{lo.approvals?.note}</p>
              <p className="text-xs text-white/60">
                Status: {lo.approvals?.twoPersonEnabled ? "ON" : "OFF"}
                {lo.approvals?.active ? " (active)" : ""} · {lo.approvals?.staffCount ?? 0} staff account(s)
              </p>
              {can("roles_manage") && (lo.approvals?.twoPersonEnabled
                ? <ConfirmBtn label="Switch two-person approval OFF" ariaLabel="Switch two-person approval off"
                    onConfirm={() => void act({ action: "two_person_toggle", enabled: false })} />
                : <button aria-label="Switch two-person approval on" className={smallBtn}
                    onClick={() => void act({ action: "two_person_toggle", enabled: true })}>
                    Switch ON</button>)}
              {(lo.approvals?.requests ?? []).map((req: AnyRec) => (
                <div key={req.id} className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                  <p><b>{req.summary}</b> <span className="text-amber-200">{req.status}</span></p>
                  <p className="text-white/60">
                    Requested by {req.requestedByName} · {new Date(req.at).toLocaleString()} ·
                    expires {new Date(req.expiresAt).toLocaleString()}
                    {req.decidedByName ? ` · decided by ${req.decidedByName}` : ""}
                    {req.decisionNote ? ` · “${req.decisionNote}”` : ""}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {req.status === "pending" && can("approvals_decide") && !req.mine && (
                      <>
                        <button aria-label={`Approve ${req.summary}`} className={smallBtn}
                          onClick={() => void act({ action: "approval_decide", approvalId: req.id, decision: "approved" })}>
                          Approve</button>
                        <button aria-label={`Reject ${req.summary}`} className={smallBtn}
                          onClick={() => void act({ action: "approval_decide", approvalId: req.id, decision: "rejected" })}>
                          Reject</button>
                      </>
                    )}
                    {req.status === "pending" && req.mine && (
                      <span className="text-white/55">Waiting for a second staff member (you cannot approve your own request).</span>
                    )}
                    {req.status === "approved" && req.args && (
                      <ConfirmBtn label="Execute approved action" ariaLabel={`Execute approved action ${req.summary}`}
                        onConfirm={() => void act({ ...req.args, approvalId: req.id })} />
                    )}
                  </div>
                </div>
              ))}
              {(lo.approvals?.requests ?? []).length === 0 && (
                <p className="mt-1 text-xs text-white/55">No approval requests yet.</p>)}
            </div>

            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">API response times & error monitoring</p>
              <p className="text-xs text-white/65">{lo.api?.note} Since {lo.api?.since ? new Date(lo.api.since).toLocaleString() : "—"}.</p>
              <p className="text-xs text-white/80">
                Overall: {lo.api?.overall?.count ?? 0} calls · avg {lo.api?.overall?.avgMs ?? "—"}ms ·
                p50 {lo.api?.overall?.p50Ms ?? "—"}ms · p95 {lo.api?.overall?.p95Ms ?? "—"}ms · max {lo.api?.overall?.maxMs ?? "—"}ms
              </p>
              {(lo.api?.perAction ?? []).slice(0, 12).map((row: AnyRec) => (
                <p key={row.action} className="text-xs text-white/70">
                  {row.action}: {row.count} calls · avg {row.avgMs}ms · p95 {row.p95Ms}ms · max {row.maxMs}ms
                </p>
              ))}
              <p className="mt-1.5 text-xs text-white/80">
                Security events 24h: {lo.errors?.security24h ?? 0} · 7d: {lo.errors?.security7d ?? 0} ·
                failed logins 24h: {lo.errors?.failedLogins24h ?? 0} ·
                action errors 24h: {lo.errors?.actionErrors24h ?? 0}
                {Object.keys(lo.errors?.byKind24h ?? {}).length > 0
                  ? ` · by kind: ${Object.entries(lo.errors.byKind24h).map(([k, v]) => `${k} ${String(v)}`).join(" · ")}` : ""}
              </p>
              {(lo.api?.recentErrors ?? []).map((e: AnyRec, i: number) => (
                <p key={i} className="text-xs text-rose-200">{e.action}: {e.message} <span className="text-white/45">({new Date(e.at).toLocaleString()})</span></p>
              ))}
            </div>

            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Server & database health</p>
              <p className="text-xs text-white/75">
                Server time {dash.serverTime ? new Date(dash.serverTime).toLocaleString() : "…"} ·
                beta mode {dash.betaMode ?? "…"} · maintenance {dash.maintenance ? "ON" : "off"} ·
                sessions {dash.activeSessions ?? 0} active / {dash.totalSessions ?? 0} total
              </p>
              <p className="text-xs text-white/65">
                Rows: {Object.entries(lo.database?.tables ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(" · ")}
              </p>
              <p className={`text-xs font-bold ${lo.database?.integrity?.healthy ? "text-emerald-300" : "text-rose-300"}`}>
                Integrity: {lo.database?.integrity?.healthy ? "healthy" : "PROBLEMS FOUND"} —
                negative balances {lo.database?.integrity?.negativeBalances ?? 0} ·
                duplicate claim keys {lo.database?.integrity?.duplicateClaimKeys ?? 0} ·
                ledger mismatches {lo.database?.integrity?.ledgerMismatches ?? 0} ·
                orphan heroes {lo.database?.integrity?.orphanChars ?? 0}
              </p>
              <p className="text-xs text-white/65">{lo.database?.integrity?.note}</p>
              <p className="text-xs text-white/75">
                Backup: {lo.database?.backup?.count ?? 0} record(s) · schedule {lo.database?.backup?.schedule ?? "off"} ·
                newest {lo.database?.backup?.lastAt ? `${new Date(lo.database.backup.lastAt).toLocaleString()} (${lo.database.backup.ageDays}d old, verified: ${lo.database.backup.lastVerified ? "yes" : "no"})` : "none yet — create one in Backup tab"}
              </p>
            </div>

            {lo.economy ? (
              <div className="ck-card rounded-2xl p-3">
                <p className="font-bold">Economy control — SNOW GOLD sources & sinks</p>
                <p className="text-xs text-white/60">{lo.economy.note}</p>
                {(lo.economy.categories ?? []).map((c: AnyRec) => (
                  <p key={c.category} className="text-xs text-white/80">
                    <b>{String(c.category).replace(/_/g, " ")}</b>: +{c.source7.toLocaleString()} / −{c.sink7.toLocaleString()} (7d, net {c.net7 >= 0 ? "+" : ""}{c.net7.toLocaleString()}) ·
                    30d net {c.net30 >= 0 ? "+" : ""}{c.net30.toLocaleString()} · {c.tx30} tx
                  </p>
                ))}
                {(lo.economy.categories ?? []).length === 0 && <p className="text-xs text-white/55">No ledger activity in 30 days.</p>}
                <p className="mt-2 text-xs font-bold text-white/80">Daily net issuance (14d, inflation trend)</p>
                <div className="mt-1 flex items-end gap-1" aria-label="Daily net SNOW GOLD issuance chart">
                  {(lo.economy.dailyNet ?? []).map((d: AnyRec) => (
                    <div key={d.day} className="flex flex-1 flex-col items-center gap-0.5">
                      <div className={`w-full rounded-t ${d.net >= 0 ? "bg-emerald-400/80" : "bg-rose-400/80"}`}
                        style={{ height: `${Math.max(3, Math.round((Math.abs(d.net) / maxDailyNet) * 44))}px` }}
                        title={`${d.day}: earned ${d.earned}, spent ${d.spent}, net ${d.net}`} />
                      <span className="text-[9px] text-white/45">{String(d.day).slice(8)}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs font-bold text-white/80">Reward distribution (30d)</p>
                {(lo.economy.rewardDistribution30d ?? []).map((r: AnyRec) => (
                  <p key={r.kind} className="text-xs text-white/75">
                    {r.kind}: {r.claims} claim(s) by {r.players} player(s) · {r.gold.toLocaleString()} SNOW GOLD
                  </p>
                ))}
                {(lo.economy.rewardDistribution30d ?? []).length === 0 && <p className="text-xs text-white/55">No reward claims in 30 days.</p>}
                <p className="mt-2 text-xs font-bold text-white/80">Marketplace prices</p>
                {(lo.economy.marketPrices?.items ?? []).slice(0, 10).map((m: AnyRec) => (
                  <p key={m.itemId} className="text-xs text-white/75">
                    {m.itemId}: {m.listings} listing(s), {m.units} units · min {m.min} · median {m.median} · max {m.max}
                    {m.npcSell !== null ? ` · NPC sell ${m.npcSell}` : ""}
                  </p>
                ))}
                {(lo.economy.marketPrices?.items ?? []).length === 0 && <p className="text-xs text-white/55">No active listings.</p>}
                {(lo.economy.marketPrices?.outliers ?? []).map((o: AnyRec) => (
                  <p key={o.listingId} className="text-xs text-amber-200">
                    Outlier listing #{o.listingId} ({o.itemId}): {o.reason}
                  </p>
                ))}
                <p className="mt-1 text-xs text-white/60">
                  Balancing tools are in the Economy tab (fee, reward %, NPC prices, reward cap).
                  Snapshot the config below before changing them.
                </p>
              </div>
            ) : (
              <div className="ck-card rounded-2xl p-3 text-xs text-white/65">
                Economy analytics need the Economy Manager, Game Administrator or Super Admin role.
              </div>
            )}

            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Config snapshots — safe rollback</p>
              <p className="text-xs text-white/65">
                Snapshots capture economy/world/maintenance settings only, never player data.
                Restore writes those settings back; anything not in the snapshot is unchanged.
              </p>
              {can("config_rollback") && (
                <div className="mt-1.5 flex gap-1.5">
                  <input aria-label="Config snapshot label" {...FIELDS.admin.name} className={inputCls}
                    placeholder="Label (e.g. before fee change)" value={snapshotLabel}
                    onChange={(e) => setSnapshotLabel(e.target.value)} />
                  <button aria-label="Create config snapshot" className={smallBtn}
                    onClick={() => { void act({ action: "config_snapshot_create", name: snapshotLabel.trim() || undefined }); setSnapshotLabel(""); }}>
                    Snapshot now</button>
                </div>
              )}
              {(lo.configSnapshots ?? []).map((snap: AnyRec) => (
                <div key={snap.id} className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="flex-1"><b>{snap.label}</b> · {snap.keys} settings · by {snap.byName} · {new Date(snap.at).toLocaleString()}</span>
                  {can("config_rollback") && (
                    <ConfirmBtn label="Restore" ariaLabel={`Restore config snapshot ${snap.label}`}
                      onConfirm={() => void act({ action: "config_snapshot_restore", snapshotId: snap.id, confirm: "CONFIRM" })} />
                  )}
                </div>
              ))}
              {(lo.configSnapshots ?? []).length === 0 && <p className="mt-1 text-xs text-white/55">No snapshots yet.</p>}
            </div>

            {lo.businessIntelligence ? (
              <div className="ck-card rounded-2xl p-3">
                <p className="font-bold">Business intelligence — verified only</p>
                {(lo.businessIntelligence.lines ?? []).map((line: AnyRec) => (
                  <p key={line.currency} className="text-xs text-white/85">
                    {line.currency}: gross {line.gross.toFixed(2)} · refunds {line.refunds.toFixed(2)} ·
                    fees {line.fees.toFixed(2)} · expenses {line.expenses.toFixed(2)} ·
                    <b> net {line.net.toFixed(2)}</b>
                  </p>
                ))}
                {(lo.businessIntelligence.lines ?? []).length === 0 && (
                  <p className="text-xs text-white/80">Gross revenue $0 · refunds $0 · fees $0 · expenses $0 recorded · net $0.</p>)}
                <p className="text-xs text-white/70">
                  Membership revenue $0 — {lo.businessIntelligence.membershipNote}<br />
                  Season pass revenue $0 — {lo.businessIntelligence.seasonPassNote}<br />
                  Cosmetic real-money revenue $0 — {lo.businessIntelligence.cosmeticNote}
                  ({(lo.businessIntelligence.cosmeticSnowGold ?? 0).toLocaleString()} SNOW GOLD of cosmetic sales).<br />
                  Sponsorship income: {(lo.businessIntelligence.sponsorshipIncome ?? []).length === 0
                    ? "$0 verified" : (lo.businessIntelligence.sponsorshipIncome as AnyRec[])
                      .map((x) => `${x.amount.toFixed(2)} ${x.currency}`).join(", ")}.<br />
                  Paying conversion: {lo.businessIntelligence.conversionPct ?? "—"}% — {lo.businessIntelligence.conversionNote}<br />
                  Retention (7d): {lo.businessIntelligence.retention7dPct === null ? "not measurable yet" : `${lo.businessIntelligence.retention7dPct}%`}
                  {" "}(cohort {lo.businessIntelligence.retentionCohort ?? 0}).
                </p>
                <p className="text-xs text-white/55">{lo.businessIntelligence.note}</p>
              </div>
            ) : (
              <div className="ck-card rounded-2xl p-3 text-xs text-white/65">
                Business intelligence needs the Economy Manager, Game Administrator or Super Admin role.
              </div>
            )}

            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Daily & weekly operations reports</p>
              <p className="text-xs text-white/65">{lo.reports?.note}</p>
              {can("ops_reports") && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(["daily", "weekly"] as const).map((kind) => (
                    <button key={kind} aria-label={`Generate ${kind} operations report`} className={smallBtn}
                      onClick={async () => {
                        const r = await act({ action: "ops_report_generate", reportKind: kind });
                        const payload = r?.admin?.exportPayload;
                        if (payload) download(payload.filename, payload.content, payload.mime);
                      }}>
                      Generate {kind} report</button>
                  ))}
                </div>
              )}
              {(["daily", "weekly"] as const).map((kind) => lo.reports?.[kind] && (
                <details key={kind} className="mt-2 rounded-xl bg-black/25 px-3 py-2">
                  <summary className="cursor-pointer text-xs font-bold">
                    Latest {kind} report · {new Date(lo.reports[kind].at).toLocaleString()} · {lo.reports[kind].generatedBy}
                  </summary>
                  <pre className="mt-1.5 whitespace-pre-wrap text-[11px] leading-relaxed text-white/80">{lo.reports[kind].text}</pre>
                </details>
              ))}
              <p className="mt-1.5 text-xs text-white/55">
                History: {(lo.reports?.history ?? []).slice(0, 8)
                  .map((h: AnyRec) => `${h.kind} ${new Date(h.at).toLocaleDateString()}`).join(" · ") || "none yet"}
              </p>
            </div>
          </div>
        );
      })()}

      {tab === "players" && (
        <div className="flex flex-col gap-2">
          <div className="flex gap-1.5">
            <input aria-label="Search accounts by username or hero" {...FIELDS.admin.search} className={inputCls}
              placeholder="Search username or hero…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <button aria-label="Search players" className={smallBtn}
              onClick={() => void act({ action: "overview", search })}>Search</button>
          </div>
          {(a.players ?? []).map((pl: AnyRec) => (
            <div key={pl.accountId} className="ck-card rounded-2xl p-3">
              <p className="font-semibold">
                {pl.online ? " " : " "}{pl.hero ?? "No hero yet"}{" "}
                <span className="text-xs text-white/60">@{pl.username} · {ROLE_LABELS[pl.role] ?? pl.role}{pl.disabled ? " · SUSPENDED" : ""}{pl.mutedUntil ? " · MUTED" : ""}{pl.openReports > 0 ? ` ·  ${pl.openReports} open report(s)` : ""}</span>
              </p>
              <p className="text-xs text-white/65">
                {pl.totalLevel !== null ? `Total Lv ${pl.totalLevel} · ${pl.gold !== null && pl.gold !== undefined ? `SNOW GOLD ${pl.gold} · ` : ""}quests ${pl.quests} · ${pl.world ?? ""} · ` : ""}
                joined {new Date(pl.createdAt).toLocaleDateString()}
                {pl.lastLoginAt ? ` · last login ${new Date(pl.lastLoginAt).toLocaleString()}` : ""}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button aria-label={`Inspect ${pl.username}`} className={smallBtn}
                  onClick={() => { setDetailId(pl.accountId); void act({ action: "player_detail", targetAccountId: pl.accountId }); }}>
                  Inspect</button>
                {can("moderate") && (pl.mutedUntil
                  ? <button aria-label={`Unmute ${pl.username}`} className={smallBtn}
                      onClick={() => void act({ action: "unmute_player", targetAccountId: pl.accountId })}>Unmute</button>
                  : <button aria-label={`Mute ${pl.username} for 60 minutes`} className={smallBtn}
                      onClick={() => void act({ action: "mute_player", targetAccountId: pl.accountId, minutes: 60 })}>Mute 60m</button>)}
                {can("suspend") && (pl.disabled
                  ? <button aria-label={`Reinstate ${pl.username}`} className={smallBtn}
                      onClick={() => void act({ action: "set_disabled", targetAccountId: pl.accountId, disabled: false })}>Reinstate</button>
                  : <ConfirmBtn label="Suspend" ariaLabel={`Suspend ${pl.username}`}
                      onConfirm={() => void act({ action: "set_disabled", targetAccountId: pl.accountId, disabled: true, confirm: "CONFIRM" })} />)}
                {can("reset_character") && (
                  <ConfirmBtn label="Reset hero" ariaLabel={`Reset hero of ${pl.username}`}
                    onConfirm={() => void act({ action: "reset_character", targetAccountId: pl.accountId, confirm: "CONFIRM" })} />
                )}
              </div>
              {detailId === pl.accountId && detail && detail.accountId === pl.accountId && (
                <div className="mt-2 rounded-xl bg-black/30 p-3 text-xs">
                  <p><b>Account</b> #{detail.accountId} · {ROLE_LABELS[detail.role] ?? detail.role} · {detail.sessions} session(s)
                    {detail.guild ? ` · guild ${detail.guild.name} (${detail.guild.role})` : ""}{detail.inParty ? " · in a party" : ""}</p>
                  {detail.hero ? (
                    <>
                      <p className="mt-1"><b>{detail.hero.name}</b> · total Lv {detail.hero.totalLevel} · {detail.hero.gold} SNOW GOLD ·
                        quests {detail.hero.doneQuests.length} done / {detail.hero.activeQuests.length} active ·
                        achievements {detail.hero.claimedAchievements.length} · badges {detail.hero.badges.length} ·
                        zones discovered {detail.hero.discoveredZones} · arena rating {detail.hero.arenaRating}</p>
                      <p className="text-white/70">Skills: {Object.entries(detail.hero.skills as Record<string, AnyRec>).map(([k, v]) => `${k} Lv ${v.level}`).join(" · ")}</p>
                      <p className="text-white/70">Bag: {detail.hero.inventory.map((i: AnyRec) => `${i.qty}× ${i.name}`).join(", ") || "empty"}</p>
                      <p className="text-white/70">Cosmetics: {detail.hero.cosmetics.join(", ") || "none"}</p>
                    </>
                  ) : <p className="mt-1">No hero created yet.</p>}
                  {(detail.suspicious ?? []).map((sItem: AnyRec, i: number) => (
                    <p key={i} className="text-rose-200"> {sItem.signal} — {sItem.detail}</p>
                  ))}
                  <p className="mt-2 font-bold">Recent transactions</p>
                  {detail.ledgerRestricted && <p className="text-white/55">Financial history is restricted to Economy Manager / Game Administrator / Super Admin roles.</p>}
                  {(detail.ledger ?? []).slice(0, 8).map((l: AnyRec) => (
                    <p key={l.id} className="text-white/75">{l.amount >= 0 ? "+" : ""}{l.amount} SNOW GOLD {l.note} <span className="text-white/45">({new Date(l.at).toLocaleString()})</span></p>
                  ))}
                  {!detail.ledgerRestricted && (detail.ledger ?? []).length === 0 && <p className="text-white/55">No transactions yet.</p>}
                  <p className="mt-2 font-bold">Reward claims</p>
                  {(detail.claims ?? []).slice(0, 8).map((c: AnyRec) => (
                    <p key={c.id} className="text-white/75">{c.kind}: {c.detail} (+{c.gold} SNOW GOLD)</p>
                  ))}
                  {(detail.claims ?? []).length === 0 && <p className="text-white/55">No claims yet.</p>}
                  <p className="mt-2 font-bold">Reports against ({(detail.reportsAgainst ?? []).length}) · made {detail.reportsMade}</p>
                  {(detail.reportsAgainst ?? []).slice(0, 5).map((r: AnyRec) => (
                    <p key={r.id} className="text-white/75">#{r.id} {r.reason} by {r.reporter} — {r.status}{r.detail ? `: ${r.detail}` : ""}</p>
                  ))}
                  <p className="mt-2 font-bold">Action history</p>
                  {(detail.history ?? []).slice(0, 10).map((h: AnyRec) => (
                    <p key={h.id} className="text-white/75">{h.action} by {h.by}: {h.detail} <span className="text-white/45">({new Date(h.at).toLocaleString()})</span></p>
                  ))}
                  {(detail.history ?? []).length === 0 && <p className="text-white/55">No recorded actions.</p>}
                  {can("grant") && (
                    <div className="mt-3 flex flex-col gap-1.5">
                      <p className="font-bold">Grant (reason required, audit-logged)</p>
                      <div className="flex gap-1.5">
                        <input aria-label="Grant SNOW GOLD amount" {...FIELDS.admin.amount} inputMode="numeric"
                          className={inputCls} value={grantAmount} onChange={(e) => setGrantAmount(e.target.value)} />
                        <input aria-label="Grant reason" {...FIELDS.admin.notes} className={inputCls}
                          placeholder="Reason (required)" value={grantReason} onChange={(e) => setGrantReason(e.target.value)} />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <ConfirmBtn label={`Grant ${grantAmount || 0} SNOW GOLD`} ariaLabel={`Grant SNOW GOLD to ${pl.username}`}
                          onConfirm={() => void act({ action: "grant_gold", targetAccountId: pl.accountId, amount: Number(grantAmount), notes: grantReason.trim(), confirm: "CONFIRM" })} />
                        <ConfirmBtn label="Grant gift" ariaLabel={`Grant gift box to ${pl.username}`}
                          onConfirm={() => void act({ action: "grant_item", targetAccountId: pl.accountId, item: "gift_box", amount: 1, notes: grantReason.trim(), confirm: "CONFIRM" })} />
                      </div>
                    </div>
                  )}
                  {can("reports_manage") && (
                    <div className="mt-3 flex gap-1.5">
                      <input aria-label="Staff note" {...FIELDS.admin.notes} className={inputCls}
                        placeholder="Staff note…" value={noteText} onChange={(e) => setNoteText(e.target.value)} />
                      <button aria-label={`Save staff note on ${pl.username}`} className={smallBtn}
                        onClick={() => { void act({ action: "note_add", targetAccountId: pl.accountId, notes: noteText.trim() }); setNoteText(""); }}>
                        Save note</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
          {(a.players ?? []).length === 0 && <p className="text-white/60">No accounts match.</p>}
        </div>
      )}

      {tab === "world" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Regions & zones</p>
            {(a.world?.population ?? []).map((w: AnyRec) => (
              <div key={w.world} className="mt-1.5">
                <p className="text-xs font-bold">{w.name} — {w.online} online · {w.heroes} heroes</p>
                <p className="text-xs text-white/65">
                  {w.zones.map((z: AnyRec) => `${z.name} (${z.online} online, discovered by ${z.discoveredBy})`).join(" · ")}
                </p>
              </div>
            ))}
            <p className="mt-1 text-xs text-white/60">{a.world?.nodes ?? 0} resource nodes · {a.world?.monsters ?? 0} monsters across fourteen worlds.</p>
          </div>
          <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
            <p className="font-bold">World configuration</p>
            {numField("spawn", "Resource spawn rate % (25–400, higher = faster respawn)", a.worldConfig?.spawnPct ?? 100, "set_spawn")}
            {numField("difficulty", "Monster difficulty % (25–300, HP + damage)", a.worldConfig?.difficultyPct ?? 100, "set_difficulty")}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Maintenance mode</p>
            <p className="text-xs text-white/70">Currently {a.worldConfig?.maintenance ? "ON" : "OFF"}. Players are blocked from game actions while on; staff keep access.</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {a.worldConfig?.maintenance
                ? <button aria-label="Turn maintenance mode off" className={smallBtn}
                    onClick={() => void act({ action: "maintenance_toggle", enabled: false })}>Turn maintenance OFF</button>
                : <ConfirmBtn label="Turn maintenance ON" ariaLabel="Turn maintenance mode on"
                    onConfirm={() => void act({ action: "maintenance_toggle", enabled: true, confirm: "CONFIRM" })} />}
            </div>
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">NPC configuration</p>
            <div className="mt-1.5 flex flex-col gap-2">
              {(a.world?.npcs ?? []).map((npc: AnyRec) => {
                const edit = npcEdits[npc.id] ?? { name: npc.name, line: npc.line };
                return (
                  <div key={npc.id} className="rounded-xl bg-black/25 p-2.5">
                    <p className="text-xs font-bold">{npc.name} · {npc.role} · {npc.world}{npc.enabled ? "" : " · DISABLED"}</p>
                    <div className="mt-1.5 flex flex-col gap-1.5">
                      <input aria-label={`NPC name for ${npc.id}`} {...FIELDS.admin.name} className={inputCls} value={edit.name}
                        onChange={(e) => setNpcEdits((s) => ({ ...s, [npc.id]: { ...edit, name: e.target.value } }))} />
                      <input aria-label={`NPC line for ${npc.id}`} {...FIELDS.admin.line} className={inputCls} value={edit.line}
                        onChange={(e) => setNpcEdits((s) => ({ ...s, [npc.id]: { ...edit, line: e.target.value } }))} />
                      <div className="flex flex-wrap gap-1.5">
                        <button aria-label={`Save NPC ${npc.id}`} className={smallBtn}
                          onClick={() => void act({ action: "npc_config", npcId: npc.id, name: edit.name, line: edit.line })}>Save NPC</button>
                        <button aria-label={`${npc.enabled ? "Disable" : "Enable"} NPC ${npc.id}`} className={smallBtn}
                          onClick={() => void act({ action: "npc_config", npcId: npc.id, enabled: !npc.enabled })}>
                          {npc.enabled ? "Disable" : "Enable"}</button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === "economy" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Circulation" value={(a.analytics?.circulation ?? 0).toLocaleString()} />
            <Stat label="Earned / spent (7d)" value={`${(a.analytics?.goldEarned7d ?? 0).toLocaleString()} / ${(a.analytics?.goldSpent7d ?? 0).toLocaleString()}`} />
            <Stat label="Inflation (7d net)" value={`${a.analytics?.inflation7dPct ?? 0}%`} />
            <Stat label="Avg / median balance" value={`${a.analytics?.averageBalance ?? 0} / ${a.analytics?.medianBalance ?? 0}`} />
            <Stat label="Market volume" value={(a.market?.volume ?? 0).toLocaleString()} sub={`${a.market?.listings ?? 0} listings · ${(a.market?.listingValue ?? 0).toLocaleString()} listed value`} />
            <Stat label="Fees burned" value={(a.market?.feesBurned ?? 0).toLocaleString()} />
          </div>
          {can("economy_config") && (
            <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
              <p className="font-bold">Economy configuration</p>
              <p className="text-xs text-white/65">
                Current: marketplace fee {a.config?.feePct ?? "…"}% · season rewards ×{a.config?.rewardPct ?? "…"}% ·
                NPC prices ×{a.config?.npcPct ?? "…"}% (limits {a.config?.npcMinPct ?? "…"}–{a.config?.npcMaxPct ?? "…"}%) ·
                reward cap {a.config?.rewardCapGold ?? "…"} SNOW GOLD per claim. Currency is never created without a recorded grant reason.
              </p>
              {numField("fee", "Marketplace fee % (0–25, burned)", a.config?.feePct ?? 5, "set_fee")}
              {numField("reward", "Season reward % (50–200)", a.config?.rewardPct ?? 100, "set_reward_pct")}
              {numField("npc", "NPC price % (within limits)", a.config?.npcPct ?? 100, "set_npc_pct")}
              <div className="flex items-end gap-1.5">
                <div className="flex-1">
                  <label className={labelCls} htmlFor="cfg-npcmin">NPC price min %</label>
                  <input id="cfg-npcmin" {...FIELDS.admin.amount} inputMode="numeric" className={inputCls}
                    value={cfgVal("npcmin", a.config?.npcMinPct ?? 50)}
                    onChange={(e) => setCfgInputs((s) => ({ ...s, npcmin: e.target.value }))} />
                </div>
                <div className="flex-1">
                  <label className={labelCls} htmlFor="cfg-npcmax">NPC price max %</label>
                  <input id="cfg-npcmax" {...FIELDS.admin.target} inputMode="numeric" className={inputCls}
                    value={cfgVal("npcmax", a.config?.npcMaxPct ?? 200)}
                    onChange={(e) => setCfgInputs((s) => ({ ...s, npcmax: e.target.value }))} />
                </div>
                <button aria-label="Set NPC price limits" className={smallBtn}
                  onClick={() => void act({ action: "set_npc_limits", amount: Number(cfgVal("npcmin", 50)), target: Number(cfgVal("npcmax", 200)) })}>Set limits</button>
              </div>
              {numField("cap", "Reward cap SNOW GOLD per claim", a.config?.rewardCapGold ?? 10000, "set_reward_cap")}
            </div>
          )}
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Currency ledger (latest 50)</p>
            {(a.ledger ?? []).map((l: AnyRec) => (
              <p key={l.id} className="text-xs text-white/80">
                {l.amount >= 0 ? "+" : ""}{l.amount} SNOW GOLD @{l.account} — {l.note}
                <span className="text-white/45"> · balance {l.balanceAfter ?? "—"} · {new Date(l.at).toLocaleString()}</span>
              </p>
            ))}
            {(a.ledger ?? []).length === 0 && <p className="text-white/60">No transactions yet.</p>}
          </div>
          {(a.suspicious ?? []).length > 0 && (
            <div className="rounded-2xl bg-rose-500/15 p-3">
              <p className="font-bold text-rose-200">Suspicious transactions & abuse signals</p>
              {(a.suspicious as AnyRec[]).map((sItem, i) => (
                <p key={i} className="text-xs text-white/85"><b>{sItem.signal}</b> — {sItem.detail}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "quests" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
            <p className="font-bold">Create quest (server-validated objective)</p>
            <input aria-label="New quest name" {...FIELDS.admin.name} className={inputCls} placeholder="Quest name"
              value={questForm.name} onChange={(e) => setQuestForm({ ...questForm, name: e.target.value })} />
            <input aria-label="New quest description" {...FIELDS.admin.description} className={inputCls} placeholder="Description shown to players"
              value={questForm.description} onChange={(e) => setQuestForm({ ...questForm, description: e.target.value })} />
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className={labelCls} htmlFor="quest-counter">Objective counter</label>
                <select id="quest-counter" className={inputCls} value={questForm.counter}
                  onChange={(e) => setQuestForm({ ...questForm, counter: e.target.value })}>
                  {COUNTER_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="quest-target">Target</label>
                <input id="quest-target" {...FIELDS.admin.target} inputMode="numeric" className={inputCls}
                  value={questForm.target} onChange={(e) => setQuestForm({ ...questForm, target: e.target.value })} />
              </div>
              <div>
                <label className={labelCls} htmlFor="quest-xp">XP reward</label>
                <input id="quest-xp" {...FIELDS.admin.xp} inputMode="numeric" className={inputCls}
                  value={questForm.xp} onChange={(e) => setQuestForm({ ...questForm, xp: e.target.value })} />
              </div>
              <div>
                <label className={labelCls} htmlFor="quest-gold">SNOW GOLD reward</label>
                <input id="quest-gold" {...FIELDS.admin.amount} inputMode="numeric" className={inputCls}
                  value={questForm.gold} onChange={(e) => setQuestForm({ ...questForm, gold: e.target.value })} />
              </div>
              <div>
                <label className={labelCls} htmlFor="quest-skill">XP skill</label>
                <select id="quest-skill" className={inputCls} value={questForm.skill}
                  onChange={(e) => setQuestForm({ ...questForm, skill: e.target.value })}>
                  {["exploration", "woodcutting", "mining", "fishing", "cooking", "crafting", "farming", "combat", "smithing"].map((sk) => <option key={sk} value={sk}>{sk}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="quest-region">Region</label>
                <select id="quest-region" className={inputCls} value={questForm.region}
                  onChange={(e) => setQuestForm({ ...questForm, region: e.target.value })}>
                  {state.catalog.worlds.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
            </div>
            <button aria-label="Create quest" className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold"
              onClick={() => void act({ action: "quest_create", name: questForm.name.trim(), description: questForm.description.trim(),
                counter: questForm.counter, target: Number(questForm.target), xp: Number(questForm.xp),
                amount: Number(questForm.gold), skill: questForm.skill, region: questForm.region, category: questForm.category })}>
              Create quest</button>
            <p className="text-xs text-white/60">Reward cap: {a.config?.rewardCapGold ?? "…"} SNOW GOLD per claim (Economy tab). Duplicate claims are blocked server-side.</p>
          </div>
          <input aria-label="Filter quests" className={inputCls} placeholder="Filter quests by name…"
            value={questSearch} onChange={(e) => setQuestSearch(e.target.value)} />
          <div className="flex flex-col gap-1.5">
            {(a.quests ?? []).filter((q: AnyRec) => q.name.toLowerCase().includes(questSearch.toLowerCase()))
              .slice(0, 60).map((q: AnyRec) => (
              <div key={q.id} className="ck-card rounded-2xl p-3">
                <p className="font-semibold text-xs">{q.name} <span className="text-white/55">· {q.category}{q.custom ? " · custom" : ""}{q.active ? "" : " · OFF"}</span></p>
                <p className="text-xs text-white/65">{q.counter} × {q.target} · +{q.xp} {q.skill} XP · +{q.gold} SNOW GOLD · {q.completions} completed · {q.inProgress} in progress</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button aria-label={`${q.active ? "Disable" : "Enable"} quest ${q.name}`} className={smallBtn}
                    onClick={() => void act(q.custom
                      ? { action: "quest_update", questId: q.id, active: !q.active }
                      : { action: "quest_override", questId: q.id, active: !q.active })}>
                    {q.active ? "Disable" : "Enable"}</button>
                  <button aria-label={`Raise gold reward for ${q.name} by 25`} className={smallBtn}
                    onClick={() => void act(q.custom
                      ? { action: "quest_update", questId: q.id, amount: q.gold + 25 }
                      : { action: "quest_override", questId: q.id, amount: q.gold + 25 })}>+25 SNOW GOLD reward</button>
                  <button aria-label={`Lower gold reward for ${q.name} by 25`} className={smallBtn}
                    onClick={() => void act(q.custom
                      ? { action: "quest_update", questId: q.id, amount: Math.max(0, q.gold - 25) }
                      : { action: "quest_override", questId: q.id, amount: Math.max(0, q.gold - 25) })}>−25 SNOW GOLD reward</button>
                </div>
              </div>
            ))}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Achievements</p>
            {(a.achievements ?? []).map((ach: AnyRec) => (
              <div key={ach.id} className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="flex-1">{ach.name} — {ach.counter} × {ach.target} · +{ach.rewardGold} SNOW GOLD · claimed by {ach.claimed}{ach.active ? "" : " · OFF"}</span>
                <button aria-label={`${ach.active ? "Disable" : "Enable"} achievement ${ach.name}`} className={smallBtn}
                  onClick={() => void act({ action: "achievement_override", achievementId: ach.id, active: !ach.active })}>
                  {ach.active ? "Disable" : "Enable"}</button>
              </div>
            ))}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Reward claims (latest 50, duplicate-proof)</p>
            {(a.claims ?? []).map((c: AnyRec) => (
              <p key={c.id} className="text-xs text-white/80">@{c.account} · {c.kind}: {c.detail} (+{c.gold} SNOW GOLD) <span className="text-white/45">{new Date(c.at).toLocaleString()}</span></p>
            ))}
            {(a.claims ?? []).length === 0 && <p className="text-white/60">No claims yet.</p>}
          </div>
        </div>
      )}

      {tab === "events" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Seasonal & legacy events</p>
            <div className="mt-1.5 flex flex-col gap-1.5">
              {[...(a.events?.season ?? []), ...(a.events?.legacy ?? [])].map((ev: AnyRec) => (
                <div key={ev.id} className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="flex-1">{ev.name}{ev.participants !== undefined ? ` · ${ev.participants} participants` : ""} · {ev.on ? "ON" : "OFF"}</span>
                  <button aria-label={`Toggle event ${ev.name}`} className={smallBtn}
                    onClick={() => void act({ action: "toggle_event", eventId: ev.id })}>{ev.on ? "Switch off" : "Switch on"}</button>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-white/65">Participation by claim kind: {Object.entries(a.events?.participation ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(" · ") || "none yet"}</p>
            <p className="text-xs text-white/65">Community goals: {(a.events?.communityGoals ?? []).map((g: AnyRec) => `${g.name} ${g.progress}/${g.goal} (${g.status})`).join(" · ") || "none"}</p>
          </div>
          <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
            <p className="font-bold">Create event (campaign, boss competition, guild tournament, daily/weekly challenge)</p>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className={labelCls} htmlFor="event-kind">Event type</label>
                <select id="event-kind" className={inputCls} value={eventForm.kind}
                  onChange={(e) => setEventForm({ ...eventForm, kind: e.target.value })}>
                  {(a.events?.kinds ?? [
                    { id: "seasonal_campaign", label: "Seasonal campaign" },
                    { id: "boss_competition", label: "Boss competition" },
                    { id: "guild_tournament", label: "Guild tournament" },
                    { id: "daily_challenge", label: "Daily challenge" },
                    { id: "weekly_challenge", label: "Weekly challenge" },
                    { id: "community_event", label: "Community event" },
                  ]).map((k: AnyRec) => <option key={k.id} value={k.id}>{k.label}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="event-badge">Badge reward (optional)</label>
                <select id="event-badge" className={inputCls} value={eventForm.rewardBadge}
                  onChange={(e) => setEventForm({ ...eventForm, rewardBadge: e.target.value })}>
                  <option value="">No badge</option>
                  {(a.events?.badgeOptions ?? []).map((b: AnyRec) => (
                    <option key={b.id} value={b.id}>{b.name}</option>))}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="event-cosmetic">Cosmetic reward (optional)</label>
                <select id="event-cosmetic" className={inputCls} value={eventForm.rewardCosmetic}
                  onChange={(e) => setEventForm({ ...eventForm, rewardCosmetic: e.target.value })}>
                  <option value="">No cosmetic</option>
                  {(a.events?.cosmeticOptions ?? []).map((c: AnyRec) => (
                    <option key={c.id} value={c.id}>{c.name}</option>))}
                </select>
              </div>
            </div>
            <p className="text-xs text-white/60">
              Daily/weekly challenges repeat each period with progress measured from the last claim.
              Guild tournaments are claimable by guild members only. Boss competitions usually use the
              boss_win or coop_boss_win counter. Rewards are capped at 1,000 SNOW GOLD per claim.
            </p>
            <input aria-label="New event name" {...FIELDS.admin.name} className={inputCls} placeholder="Event name"
              value={eventForm.name} onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })} />
            <input aria-label="New event description" {...FIELDS.admin.description} className={inputCls} placeholder="Description"
              value={eventForm.description} onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })} />
            <input aria-label="New event participation rules" {...FIELDS.admin.rules} className={inputCls} placeholder="Participation rules"
              value={eventForm.rules} onChange={(e) => setEventForm({ ...eventForm, rules: e.target.value })} />
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className={labelCls} htmlFor="event-counter">Objective counter</label>
                <select id="event-counter" className={inputCls} value={eventForm.counter}
                  onChange={(e) => setEventForm({ ...eventForm, counter: e.target.value })}>
                  {COUNTER_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="event-target">Target</label>
                <input id="event-target" {...FIELDS.admin.target} inputMode="numeric" className={inputCls}
                  value={eventForm.target} onChange={(e) => setEventForm({ ...eventForm, target: e.target.value })} />
              </div>
              <div>
                <label className={labelCls} htmlFor="event-gold">SNOW GOLD reward</label>
                <input id="event-gold" {...FIELDS.admin.amount} inputMode="numeric" className={inputCls}
                  value={eventForm.gold} onChange={(e) => setEventForm({ ...eventForm, gold: e.target.value })} />
              </div>
              <div>
                <label className={labelCls} htmlFor="event-starts">Starts</label>
                <input id="event-starts" type="date" className={inputCls} value={eventForm.startsAt}
                  onChange={(e) => setEventForm({ ...eventForm, startsAt: e.target.value })} />
              </div>
              <div>
                <label className={labelCls} htmlFor="event-ends">Ends</label>
                <input id="event-ends" type="date" className={inputCls} value={eventForm.endsAt}
                  onChange={(e) => setEventForm({ ...eventForm, endsAt: e.target.value })} />
              </div>
            </div>
            <button aria-label="Create seasonal event" className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold"
              onClick={() => void act({ action: "custom_event_create", name: eventForm.name.trim(),
                description: eventForm.description.trim(), rules: eventForm.rules.trim(),
                counter: eventForm.counter, target: Number(eventForm.target), amount: Number(eventForm.gold),
                eventKind: eventForm.kind,
                rewardBadge: eventForm.rewardBadge || undefined,
                rewardCosmetic: eventForm.rewardCosmetic || undefined,
                startsAt: eventForm.startsAt ? new Date(eventForm.startsAt).toISOString() : undefined,
                endsAt: eventForm.endsAt ? new Date(eventForm.endsAt).toISOString() : undefined })}>
              Create event</button>
          </div>
          <div className="flex flex-col gap-1.5">
            {(a.events?.custom ?? []).map((ev: AnyRec) => (
              <div key={ev.id} className="ck-card rounded-2xl p-3">
                <p className="font-semibold text-xs">{ev.name} · {ev.kindLabel ?? "Seasonal campaign"} {ev.live ? "· LIVE" : ev.active ? "· scheduled/ended" : "· OFF"}</p>
                <p className="text-xs text-white/65">
                  {ev.counter} × {ev.target} · +{ev.gold} SNOW GOLD
                  {ev.rewardBadge ? ` · badge ${ev.rewardBadge}` : ""}{ev.rewardCosmetic ? ` · cosmetic ${ev.rewardCosmetic}` : ""} ·
                  {new Date(ev.startsAt).toLocaleDateString()} → {new Date(ev.endsAt).toLocaleDateString()} ·
                  {ev.claims} claims by {ev.participants} player(s) · {(ev.goldPaid ?? 0).toLocaleString()} SNOW GOLD paid · {ev.claims7d ?? 0} claims in 7d
                  {(ev.topGuilds ?? []).length > 0 ? ` · top guilds: ${(ev.topGuilds as AnyRec[]).map((g) => `${g.guild} (${g.claims})`).join(", ")}` : ""}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button aria-label={`Start event ${ev.name} now`} className={smallBtn}
                    onClick={() => void act({ action: "custom_event_update", customEventId: ev.id, active: true, startsAt: new Date().toISOString() })}>
                    Start now</button>
                  <button aria-label={`End event ${ev.name} now`} className={smallBtn}
                    onClick={() => void act({ action: "custom_event_update", customEventId: ev.id, endsAt: new Date().toISOString() })}>
                    End now</button>
                  <button aria-label={`${ev.active ? "Disable" : "Enable"} event ${ev.name}`} className={smallBtn}
                    onClick={() => void act({ action: "custom_event_update", customEventId: ev.id, active: !ev.active })}>
                    {ev.active ? "Disable" : "Enable"}</button>
                  <ConfirmBtn label="Delete" ariaLabel={`Delete event ${ev.name}`}
                    onConfirm={() => void act({ action: "custom_event_delete", customEventId: ev.id, confirm: "CONFIRM" })} />
                </div>
              </div>
            ))}
            {(a.events?.custom ?? []).length === 0 && <p className="text-white/60">No custom events yet.</p>}
          </div>
        </div>
      )}

      {tab === "community" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Player reports ({(a.multiplayer?.reports ?? []).filter((r: AnyRec) => r.status === "open").length} open)</p>
            {(a.multiplayer?.reports ?? []).map((r: AnyRec) => (
              <div key={r.id} className="mt-1.5 rounded-xl bg-black/25 p-2.5 text-xs">
                <p><b>#{r.id} {r.reason}</b> — @{r.reporter} reported @{r.reported} · {r.status} · {new Date(r.at).toLocaleString()}</p>
                {r.detail && <p className="text-white/70">{r.detail}</p>}
                {r.resolution && <p className="text-white/60">Resolution: {r.resolution}</p>}
                {r.status === "open" && can("reports_manage") && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button aria-label={`Resolve report ${r.id}`} className={smallBtn}
                      onClick={() => void act({ action: "report_resolve", reportId: r.id, resolution: "Reviewed by staff" })}>Resolve</button>
                    <button aria-label={`Dismiss report ${r.id}`} className={smallBtn}
                      onClick={() => void act({ action: "report_dismiss", reportId: r.id, resolution: "No action needed" })}>Dismiss</button>
                    {can("moderate") && (
                      <button aria-label={`Mute reported player from report ${r.id}`} className={smallBtn}
                        onClick={() => void act({ action: "mute_player", targetAccountId: r.reportedId, minutes: 60, notes: `Report #${r.id} ${r.reason}` })}>Mute 60m</button>
                    )}
                  </div>
                )}
              </div>
            ))}
            {(a.multiplayer?.reports ?? []).length === 0 && <p className="text-white/60">No reports yet. Players report from the People panel.</p>}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Guilds ({(a.multiplayer?.guilds ?? []).length}) · Parties ({(a.multiplayer?.parties ?? []).length})</p>
            {(a.multiplayer?.guilds ?? []).map((g: AnyRec) => (
              <p key={g.id} className="text-xs text-white/80"> {g.name} — leader @{g.leader} · {g.members} members ({g.online} online){g.description ? ` · ${g.description}` : ""}</p>
            ))}
            {(a.multiplayer?.parties ?? []).map((pp: AnyRec) => (
              <p key={pp.id} className="text-xs text-white/80"> Party #{pp.id} — leader @{pp.leader} · {pp.members} members ({pp.online} online)</p>
            ))}
            <p className="mt-2 font-bold">Boss encounters</p>
            {(a.multiplayer?.bosses ?? []).slice(0, 10).map((b: AnyRec) => (
              <p key={b.id} className="text-xs text-white/80"> {b.bossId} #{b.id} — {b.status} · HP {b.hp}/{b.maxHp} · {b.participants} participant(s) · {new Date(b.startedAt).toLocaleString()}</p>
            ))}
            {(a.multiplayer?.bosses ?? []).length === 0 && <p className="text-xs text-white/60">No boss encounters yet.</p>}
            <p className="mt-2 text-xs text-white/65">
              Connections: {a.multiplayer?.connections?.online ?? 0} online · {a.multiplayer?.connections?.activeSessions ?? 0} active sessions ·
              {a.multiplayer?.connections?.chat24h ?? 0} chat messages (24h) ·
              {a.multiplayer?.connections?.securityEvents24h ?? 0} security events (24h, includes multiplayer errors/rate limits)
            </p>
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Recent chat (moderation)</p>
            {(a.multiplayer?.chat ?? []).slice(0, 30).map((m: AnyRec) => (
              <div key={m.id} className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="flex-1 text-white/85">[{m.channel}] <b>{m.sender}</b>: {m.text} <span className="text-white/45">{new Date(m.at).toLocaleString()}</span></span>
                {can("chat_moderate") && (
                  <ConfirmBtn label="Delete" ariaLabel={`Delete chat message ${m.id}`}
                    onConfirm={() => void act({ action: "delete_message", messageId: m.id })} />
                )}
              </div>
            ))}
            {(a.multiplayer?.chat ?? []).length === 0 && <p className="text-white/60">No chat yet.</p>}
          </div>
        </div>
      )}

      {tab === "market" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Market volume" value={(a.market?.volume ?? 0).toLocaleString()} />
            <Stat label="Fees burned" value={(a.market?.feesBurned ?? 0).toLocaleString()} />
            <Stat label="Active listings" value={a.market?.listings ?? 0} sub={`${(a.market?.listingValue ?? 0).toLocaleString()} listed value`} />
          </div>
          {can("cosmetics_manage") && (
            <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
              <p className="font-bold">Add cosmetic (SNOW GOLD only, no stats)</p>
              <div className="flex gap-1.5">
                <input aria-label="New cosmetic icon" {...FIELDS.admin.icon} className={`${inputCls} max-w-[70px]`} value={cosForm.icon}
                  onChange={(e) => setCosForm({ ...cosForm, icon: e.target.value })} />
                <input aria-label="New cosmetic name" {...FIELDS.admin.name} className={inputCls} placeholder="Cosmetic name"
                  value={cosForm.name} onChange={(e) => setCosForm({ ...cosForm, name: e.target.value })} />
              </div>
              <input aria-label="New cosmetic description" {...FIELDS.admin.description} className={inputCls} placeholder="Description"
                value={cosForm.description} onChange={(e) => setCosForm({ ...cosForm, description: e.target.value })} />
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className={labelCls} htmlFor="cos-category">Category</label>
                  <select id="cos-category" className={inputCls} value={cosForm.category}
                    onChange={(e) => setCosForm({ ...cosForm, category: e.target.value })}>
                    {["outfit", "pet", "mount", "housing", "character", "bundle"].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="cos-price">Price SNOW GOLD</label>
                  <input id="cos-price" {...FIELDS.admin.priceGold} inputMode="numeric" className={inputCls}
                    value={cosForm.priceGold} onChange={(e) => setCosForm({ ...cosForm, priceGold: e.target.value })} />
                </div>
              </div>
              <button aria-label="Add cosmetic to store" className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold"
                onClick={() => void act({ action: "cosmetic_create", name: cosForm.name.trim(), icon: cosForm.icon,
                  description: cosForm.description.trim(), category: cosForm.category, priceGold: Number(cosForm.priceGold) })}>
                Add cosmetic</button>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            {(a.cosmetics ?? []).map((c: AnyRec) => (
              <div key={c.id} className="ck-card rounded-2xl p-3">
                <p className="font-semibold text-xs">{c.name} <span className="text-white/55">· {c.category}{c.custom ? " · custom" : ""}{c.available ? "" : " · UNAVAILABLE"}</span></p>
                <p className="text-xs text-white/65">{c.desc} · {c.price > 0 ? `${c.price} SNOW GOLD` : "earnable only"} · owned by {c.ownedBy} · {c.sales} sale(s) · {c.salesGold} SNOW GOLD</p>
                {c.custom && can("cosmetics_manage") && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button aria-label={`${c.available ? "Hide" : "Show"} cosmetic ${c.name}`} className={smallBtn}
                      onClick={() => void act({ action: "cosmetic_update", cosmeticId: c.id, active: !c.available })}>
                      {c.available ? "Make unavailable" : "Make available"}</button>
                    <button aria-label={`Raise price of ${c.name} by 100`} className={smallBtn}
                      onClick={() => void act({ action: "cosmetic_update", cosmeticId: c.id, priceGold: c.price + 100 })}>+100 SNOW GOLD</button>
                    <button aria-label={`Lower price of ${c.name} by 100`} className={smallBtn}
                      onClick={() => void act({ action: "cosmetic_update", cosmeticId: c.id, priceGold: Math.max(0, c.price - 100) })}>−100 SNOW GOLD</button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Cosmetic sales</p>
            {(a.purchases ?? []).map((pp: AnyRec) => (
              <div key={pp.id} className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="flex-1">#{pp.id} @{pp.account} bought {pp.cosmeticId} for {pp.priceGold} SNOW GOLD · {pp.status} · {new Date(pp.at).toLocaleString()}</span>
                {pp.status === "completed" && can("reverse") && (
                  <ConfirmBtn label="Reverse" ariaLabel={`Reverse purchase ${pp.id}`}
                    onConfirm={() => void act({ action: "reverse_purchase", purchaseId: pp.id, confirm: "CONFIRM" })} />
                )}
              </div>
            ))}
            {(a.purchases ?? []).length === 0 && <p className="text-white/60">No cosmetic purchases yet.</p>}
            <p className="mt-2 font-bold">Marketplace sales</p>
            {(a.marketTransactions ?? []).map((t: AnyRec) => (
              <div key={t.id} className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="flex-1">#{t.id} @{t.seller} → @{t.buyer}: {t.qty}× {state.catalog.items[t.itemId]?.name ?? t.itemId} @ {t.price} SNOW GOLD (fee {t.fee} burned) · {t.status}</span>
                {t.status === "completed" && can("reverse") && (
                  <ConfirmBtn label="Reverse" ariaLabel={`Reverse marketplace sale ${t.id}`}
                    onConfirm={() => void act({ action: "reverse_market", transactionId: t.id, confirm: "CONFIRM" })} />
                )}
              </div>
            ))}
            {(a.marketTransactions ?? []).length === 0 && <p className="text-white/60">No marketplace sales yet.</p>}
          </div>
        </div>
      )}

      {tab === "sponsors" && (
        <div className="flex flex-col gap-3">
          {can("sponsors_manage") && (
            <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
              <p className="font-bold">Add sponsor / brand partner</p>
              <input aria-label="Sponsor brand" {...FIELDS.admin.brand} className={inputCls} placeholder="Brand / partner name"
                value={sponsorForm.brand} onChange={(e) => setSponsorForm({ ...sponsorForm, brand: e.target.value })} />
              <input aria-label="Sponsor contact" {...FIELDS.admin.contact} className={inputCls} placeholder="Contact name / email"
                value={sponsorForm.contact} onChange={(e) => setSponsorForm({ ...sponsorForm, contact: e.target.value })} />
              <input aria-label="Sponsor value note" {...FIELDS.admin.valueNote} className={inputCls} placeholder="Only what was actually agreed"
                value={sponsorForm.valueNote} onChange={(e) => setSponsorForm({ ...sponsorForm, valueNote: e.target.value })} />
              <label className="flex items-center gap-2 text-xs font-bold text-white/80">
                <input type="checkbox" aria-label="Approved sponsor agreement"
                  checked={sponsorMetaForm.agreementApproved}
                  onChange={(e) => setSponsorMetaForm({ ...sponsorMetaForm, agreementApproved: e.target.checked })} />
                Approved agreement signed (required before any player-facing display)
              </label>
              <div className="flex gap-1.5">
                <select aria-label="Sponsor campaign type" className={inputCls} value={sponsorMetaForm.campaignType}
                  onChange={(e) => setSponsorMetaForm({ ...sponsorMetaForm, campaignType: e.target.value })}>
                  <option value="general">General sponsorship</option>
                  <option value="seasonal_event">Sponsored seasonal event</option>
                  <option value="brand_placement">Brand placement</option>
                  <option value="community_competition">Community competition</option>
                  <option value="cosmetic_collection">Sponsored cosmetic collection</option>
                </select>
                <input aria-label="Sponsor placement" {...FIELDS.admin.placement} className={inputCls}
                  placeholder="Placement e.g. Events panel" value={sponsorMetaForm.placement}
                  onChange={(e) => setSponsorMetaForm({ ...sponsorMetaForm, placement: e.target.value })} />
              </div>
              <button aria-label="Add sponsorship record" className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold"
                onClick={() => void act({ action: "sponsor_add", brand: sponsorForm.brand.trim(),
                  contact: sponsorForm.contact, valueNote: sponsorForm.valueNote,
                  agreementApproved: sponsorMetaForm.agreementApproved,
                  campaignType: sponsorMetaForm.campaignType, placement: sponsorMetaForm.placement })}>
                Add sponsor (prospect)</button>
            </div>
          )}
          {(a.sponsorships ?? []).map((sp: AnyRec) => {
            const pay = paymentForm[sp.id] ?? { amount: "", currency: "USD", reference: "" };
            return (
              <div key={sp.id} className="ck-card rounded-2xl p-3">
                <p className="font-semibold">{sp.brand} <span className="text-xs text-white/60">· {sp.status}</span>
                  <span className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-black ${sp.displayable ? "bg-emerald-500 text-white" : "bg-white/12 text-white/70"}`}>
                    {sp.displayable ? "DISPLAYED TO PLAYERS" : "NOT DISPLAYED"}
                  </span>
                </p>
                <p className="text-xs text-white/65">
                  Agreement: {sp.agreementApproved ? "approved ✓" : "not approved — never displayed"} ·
                  campaign: {String(sp.campaignType ?? "general").replace(/_/g, " ")}
                  {sp.placement ? ` · placement: ${sp.placement}` : ""}
                </p>
                <p className="text-xs text-white/65">
                  {sp.contact ? `${sp.contact} · ` : ""}{sp.valueNote || "no value note"} ·
                  impressions {sp.impressions} (unique player-days in Events) ·
                  event participants since start {sp.participation}
                  {sp.startsAt ? ` · from ${new Date(sp.startsAt).toLocaleDateString()}` : ""}
                  {sp.endsAt ? ` to ${new Date(sp.endsAt).toLocaleDateString()}` : ""}
                </p>
                {(sp.payments ?? []).map((pp: AnyRec) => (
                  <p key={pp.id} className="text-xs text-emerald-300"> Verified payment {pp.amount.toFixed(2)} {pp.currency} · ref {pp.reference} · {new Date(pp.at).toLocaleString()}</p>
                ))}
                {can("sponsors_manage") && (
                  <>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(["prospect", "active", "ended"] as const).map((st) => (
                        <button key={st} aria-label={`Set ${sp.brand} to ${st}`} className={smallBtn}
                          onClick={() => void act({ action: "sponsor_update", sponsorId: sp.id, sponsorStatus: st })}>{st}</button>
                      ))}
                      <button aria-label={`${sp.agreementApproved ? "Revoke" : "Approve"} sponsor agreement for ${sp.brand}`}
                        className={smallBtn}
                        onClick={() => void act({ action: "sponsor_update", sponsorId: sp.id, agreementApproved: !sp.agreementApproved })}>
                        {sp.agreementApproved ? "Revoke agreement" : "Approve agreement"}
                      </button>
                      <select aria-label={`Campaign type for ${sp.brand}`} className="rounded-full bg-black/40 px-2 py-1 text-xs"
                        value={sp.campaignType ?? "general"}
                        onChange={(e) => void act({ action: "sponsor_update", sponsorId: sp.id, campaignType: e.target.value })}>
                        <option value="general">General</option>
                        <option value="seasonal_event">Seasonal event</option>
                        <option value="brand_placement">Brand placement</option>
                        <option value="community_competition">Community competition</option>
                        <option value="cosmetic_collection">Cosmetic collection</option>
                      </select>
                      <ConfirmBtn label="Delete" ariaLabel={`Delete sponsor ${sp.brand}`}
                        onConfirm={() => void act({ action: "sponsor_delete", sponsorId: sp.id, confirm: "CONFIRM" })} />
                    </div>
                    <div className="mt-2 flex flex-col gap-1.5">
                      <p className="text-xs font-bold">Record verified payment (only money actually received)</p>
                      <div className="flex gap-1.5">
                        <input aria-label={`Payment amount for ${sp.brand}`} inputMode="decimal" className={inputCls}
                          placeholder="Amount e.g. 250.00" value={pay.amount}
                          onChange={(e) => setPaymentForm((s) => ({ ...s, [sp.id]: { ...pay, amount: e.target.value } }))} />
                        <input aria-label={`Payment currency for ${sp.brand}`} {...FIELDS.admin.currency} className={`${inputCls} max-w-[90px]`}
                          value={pay.currency}
                          onChange={(e) => setPaymentForm((s) => ({ ...s, [sp.id]: { ...pay, currency: e.target.value } }))} />
                      </div>
                      <input aria-label={`Payment reference for ${sp.brand}`} {...FIELDS.admin.reference} className={inputCls}
                        placeholder="Payment reference (invoice / transaction id)" value={pay.reference}
                        onChange={(e) => setPaymentForm((s) => ({ ...s, [sp.id]: { ...pay, reference: e.target.value } }))} />
                      <ConfirmBtn label="Record verified payment" ariaLabel={`Record verified payment for ${sp.brand}`}
                        onConfirm={() => void act({ action: "sponsor_payment_add", sponsorId: sp.id,
                          amountMinor: Math.round(Number(pay.amount) * 100), currency: pay.currency,
                          reference: pay.reference.trim(), confirm: "CONFIRM" })} />
                    </div>
                  </>
                )}
              </div>
            );
          })}
          {(a.sponsorships ?? []).length === 0 && <p className="text-white/60">No sponsorship records yet.</p>}
          {can("export") && (
            <button aria-label="Export sponsor report" className={smallBtn} onClick={() => void exportReport("sponsors")}>
              Export sponsor report ({reportFormat.toUpperCase()})</button>
          )}
        </div>
      )}

      {tab === "security" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Failed logins 24h / 7d" value={`${a.security?.failedLogins24h ?? 0} / ${a.security?.failedLogins7d ?? 0}`} />
            <Stat label="Logins (7d)" value={a.security?.logins7d ?? 0} sub={`${a.security?.registrations7d ?? 0} registrations`} />
            <Stat label="Rate-limit hits (24h)" value={a.security?.rateLimitHits24h ?? 0} />
            <Stat label="Admin denied (24h)" value={a.security?.adminDenied24h ?? 0} />
            <Stat label="Suspicious sessions" value={(a.security?.suspiciousSessions ?? []).length} sub="accounts with >3 active sessions" />
            <Stat label="Reward-abuse signals" value={(a.security?.rewardAbuse ?? []).length} />
          </div>
          {(a.security?.suspiciousSessions ?? []).map((sItem: AnyRec) => (
            <p key={sItem.accountId} className="text-xs text-rose-200"> @{sItem.account} has {sItem.activeSessions} active sessions — review.</p>
          ))}
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Database integrity</p>
            <button aria-label="Run database integrity check" className={`${smallBtn} mt-1.5`}
              onClick={() => void act({ action: "integrity_check" })}>Run integrity check</button>
            {a.integrity && (
              <div className="mt-2">
                <p className={a.integrity.healthy ? "text-emerald-300 font-bold" : "text-rose-300 font-bold"}>
                  {a.integrity.healthy ? " Healthy" : " Issues found"} · {new Date(a.integrity.at).toLocaleString()}
                </p>
                {(a.integrity.checks ?? []).map((c: AnyRec) => (
                  <p key={c.check} className="text-xs text-white/80">{c.ok ? "" : ""} {c.check} — {c.detail}</p>
                ))}
              </div>
            )}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Security event history</p>
            {(a.security?.events ?? []).slice(0, 50).map((e: AnyRec) => (
              <p key={e.id} className="text-xs text-white/80"><b>{e.kind}</b> @{e.account} — {e.detail} <span className="text-white/45">{new Date(e.at).toLocaleString()}</span></p>
            ))}
            {(a.security?.events ?? []).length === 0 && <p className="text-white/60">No security events recorded yet.</p>}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Admin access monitoring</p>
            {(a.security?.adminAccess ?? []).slice(0, 30).map((e: AnyRec) => (
              <p key={e.id} className="text-xs text-white/80">{e.action} by @{e.by}: {e.detail} <span className="text-white/45">{new Date(e.at).toLocaleString()}</span></p>
            ))}
            {(a.security?.adminAccess ?? []).length === 0 && <p className="text-white/60">No admin actions yet.</p>}
          </div>
        </div>
      )}

      {tab === "backup" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Manual backup</p>
            <p className="text-xs text-white/70">
              Exports accounts (no password/recovery/session hashes), heroes, ledger, listings, settings,
              guilds, claims, purchases, sponsorships, custom content and reports as JSON with a SHA-256 checksum.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button aria-label="Create and download backup" className="rounded-full bg-[#1e8a4c] px-4 py-2 text-xs font-bold"
                onClick={() => void backupDownload("backup_create")}>Create backup + download</button>
              <button aria-label="Export backup JSON only" className={smallBtn}
                onClick={() => void backupDownload("export_backup")}>Export JSON only</button>
            </div>
          </div>
          <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
            <p className="font-bold">Schedule & retention</p>
            <p className="text-xs text-white/70">
              Intended cadence: {a.backups?.schedule ?? "off"} · retention {a.backups?.retentionDays ?? 90} days
              (newest 3 always kept). This runtime has no background scheduler, so backups are created manually
              or on an external reminder — the setting records the intended cadence honestly.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(["off", "daily", "weekly"] as const).map((sch) => (
                <button key={sch} aria-label={`Set backup schedule ${sch}`} className={smallBtn}
                  onClick={() => void act({ action: "backup_config", schedule: sch })}>{sch}</button>
              ))}
              {[30, 90, 365].map((days) => (
                <button key={days} aria-label={`Set backup retention ${days} days`} className={smallBtn}
                  onClick={() => void act({ action: "backup_config", retentionDays: days })}>Keep {days}d</button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            {(a.backups?.records ?? []).map((b: AnyRec) => (
              <div key={b.id} className="ck-card rounded-2xl p-3">
                <p className="font-semibold text-xs">Backup #{b.id} · {b.kind} · {new Date(b.createdAt).toLocaleString()} · by @{b.createdBy}</p>
                <p className="text-xs text-white/65">
                  {b.sizeBytes.toLocaleString()} bytes · SHA-256 {b.checksum}… · {b.verified ? " verified" : "not verified"} ·
                  tables: {Object.entries(b.tableCounts ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(", ")}
                </p>
                {b.restoreResult && <p className="text-xs text-white/75">{b.restoreResult}</p>}
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button aria-label={`Verify backup ${b.id}`} className={smallBtn}
                    onClick={() => void act({ action: "backup_verify", backupId: b.id })}>Verify checksum</button>
                  <button aria-label={`Run isolated restore test for backup ${b.id}`} className={smallBtn}
                    onClick={() => void act({ action: "backup_restore_test", backupId: b.id })}>Isolated restore test</button>
                </div>
              </div>
            ))}
            {(a.backups?.records ?? []).length === 0 && <p className="text-white/60">No stored backups yet.</p>}
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Recovery documentation</p>
            {(a.backups?.recoveryDoc ?? []).map((line: string, i: number) => (
              <p key={i} className="text-xs text-white/75">{line}</p>
            ))}
          </div>
        </div>
      )}

      {tab === "roles" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Staff accounts</p>
            {(a.roles?.staff ?? []).map((sItem: AnyRec) => (
              <p key={sItem.accountId} className="text-xs text-white/85">
                @{sItem.username} — {ROLE_LABELS[sItem.role] ?? sItem.role}{sItem.disabled ? " · SUSPENDED" : ""}
                {sItem.lastLoginAt ? ` · last login ${new Date(sItem.lastLoginAt).toLocaleString()}` : ""}
              </p>
            ))}
            {(a.roles?.staff ?? []).length === 0 && <p className="text-white/60">No staff accounts.</p>}
            {!can("roles_manage") && <p className="mt-1 text-xs text-white/60">Only the Super Admin can change roles (least privilege).</p>}
          </div>
          {can("roles_manage") && (
            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Assign roles</p>
              {(a.players ?? []).map((pl: AnyRec) => (
                <div key={pl.accountId} className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="flex-1">@{pl.username} ({pl.hero ?? "no hero"}) — {ROLE_LABELS[pl.role] ?? pl.role}</span>
                  <select aria-label={`Role for ${pl.username}`} className="rounded-xl bg-black/40 px-2 py-1.5 text-xs"
                    defaultValue={pl.role} id={`role-${pl.accountId}`}>
                    {STAFF_ROLE_OPTIONS.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                  </select>
                  <ConfirmBtn label="Apply role" ariaLabel={`Apply role change for ${pl.username}`}
                    onConfirm={() => {
                      const sel = document.getElementById(`role-${pl.accountId}`) as HTMLSelectElement | null;
                      void act({ action: "set_role", targetAccountId: pl.accountId, role: sel?.value ?? "player", confirm: "CONFIRM" });
                    }} />
                </div>
              ))}
            </div>
          )}
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Permission matrix (least privilege)</p>
            {(a.roles?.matrix ?? []).map((row: AnyRec) => (
              <p key={row.permission} className="text-xs text-white/80">
                <b>{row.permission}</b>: {(row.roles as string[]).map((r) => ROLE_LABELS[r] ?? r).join(", ")}
              </p>
            ))}
            <p className="mt-1 text-xs text-white/60">
              Destructive actions (hero reset, suspensions, reversals, deletions, role changes, large grants,
              maintenance on, verified payments) require an explicit second-tap confirmation and are audit-logged.
            </p>
          </div>
          {(a.audit ?? []).length > 0 && (
            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Recent audit log</p>
              {(a.audit as AnyRec[]).slice(0, 20).map((e) => (
                <p key={e.id} className="text-xs text-white/80">{e.action} by @{e.by}: {e.detail} <span className="text-white/45">{new Date(e.at).toLocaleString()}</span></p>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "release" && (() => {
        const g = gateData ?? {};
        const gate = g.gate ?? {};
        const statusColor = gate.status === "READY" ? "bg-emerald-600"
          : gate.status === "CONDITIONAL" ? "bg-amber-500 text-black" : "bg-rose-600";
        const critColor = (st: string) => st === "pass" ? "bg-emerald-600"
          : st === "fail" ? "bg-rose-600" : "bg-amber-500 text-black";
        const fb = g.feedback ?? {};
        const sum = fb.summary ?? {};
        const eco = g.economy ?? {};
        const sec = g.security ?? {};
        const costs = g.costs ?? {};
        return (
          <div className="flex flex-col gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-[#7c1d12] to-[#0d2f3a] p-3">
              <p className="font-serif text-lg font-black">Global Beta 1.0 — Release Gate</p>
              <p className="text-xs text-white/80">
                Computed from real records every time this tab loads. Unknown evidence never
                counts as a pass, automated accounts never count as human testers, and there
                is no stored READY flag to flip. {g.version ?? ""}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-3 py-1 text-sm font-black ${statusColor}`}>
                  Global Beta 1.0: {gate.status ?? "…"}
                </span>
                <span className="rounded-full bg-white/15 px-3 py-1 text-sm font-black">
                  Controlled invite beta: {gate.controlledInviteStatus ?? "…"}
                </span>
                <button aria-label="Refresh release gate" className={smallBtn}
                  onClick={() => void loadGate()}>↻ Recompute gate</button>
              </div>
              {gate.summary && <p className="mt-2 text-sm font-bold text-amber-100">{gate.summary}</p>}
            </div>

            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Release criteria</p>
              {(gate.criteria ?? []).map((cr: AnyRec) => (
                <div key={cr.id} className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 font-black uppercase ${critColor(cr.status)}`}>{cr.status}</span>
                    <span className="rounded-full bg-white/15 px-2 py-0.5 font-bold uppercase">{cr.severity}</span>
                    <b className="text-sm">{cr.label}</b>
                  </p>
                  <p className="mt-1 text-white/80">{cr.evidence}</p>
                  {cr.status !== "pass" && <p className="mt-0.5 text-amber-200">Next: {cr.workaround}</p>}
                </div>
              ))}
              {!gate.criteria && <p className="text-xs text-white/60">Loading gate evidence…</p>}
            </div>

            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Evidence attestations</p>
              <p className="text-xs text-white/65">
                Record only work that really happened, with who/when/where results live.
                {g.canManage ? "" : " Recording needs Game Administrator or Super Admin."}
              </p>
              {(g.attestations ?? []).map((at: AnyRec) => (
                <div key={at.id} className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                  <p className="font-bold text-sm">{at.done ? "✅" : "⬜"} {at.label}
                    {at.count !== null && at.count !== undefined ? ` — ${at.count}` : ""}</p>
                  {at.done
                    ? <p className="text-white/75">{at.note} <span className="text-white/50">— {at.byName}, {at.at ? new Date(at.at).toLocaleString() : ""}</span></p>
                    : <p className="text-white/55">Not attested yet.</p>}
                  {g.canManage && (
                    <div className="mt-1.5 flex flex-col gap-1.5">
                      {at.id === "human_testers" && (
                        <div>
                          <label className={labelCls} htmlFor="att-human-count">Real human testers (automated accounts never count)</label>
                          <input id="att-human-count" {...FIELDS.releaseGate.count} inputMode="numeric"
                            className={inputCls} value={attCount}
                            onChange={(e) => setAttCount(e.target.value)} placeholder="e.g. 10" />
                        </div>
                      )}
                      <label className={labelCls} htmlFor={`att-note-${at.id}`}>Evidence note for {at.label}</label>
                      <input id={`att-note-${at.id}`} {...FIELDS.releaseGate.note} className={inputCls}
                        value={attNotes[at.id] ?? ""}
                        onChange={(e) => setAttNotes((s) => ({ ...s, [at.id]: e.target.value }))}
                        placeholder="Who tested, when, where results are recorded" />
                      <div className="flex gap-1.5">
                        <button aria-label={`Attest ${at.label}`} className={smallBtn}
                          onClick={() => void gateAct({
                            action: "attest", attestationId: at.id, done: true,
                            note: (attNotes[at.id] ?? "").trim(),
                            ...(at.id === "human_testers" ? { count: Number(attCount || 0) } : {}),
                          })}>Record attestation</button>
                        {at.done && (
                          <button aria-label={`Clear attestation ${at.label}`} className={smallBtn}
                            onClick={() => void gateAct({ action: "attest", attestationId: at.id, done: false, note: "" })}>
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Stat label="Feedback entries" value={sum.total ?? "…"} sub={`${sum.uniquePlayers ?? 0} unique players · ${sum.newCount ?? 0} new`} />
              <Stat label="Avg satisfaction" value={sum.avgSatisfaction ?? "No data"} sub={`visuals ${sum.avgVisual ?? "—"} · performance ${sum.avgPerformance ?? "—"}`} />
              <Stat label="Low satisfaction (≤2)" value={sum.lowSatisfaction ?? "…"} />
              <Stat label="SNOW GOLD circulation" value={(eco.circulation ?? 0).toLocaleString()} sub={`net 7d ${(eco.net7 ?? 0).toLocaleString()} · inflation 7d ${eco.inflation7dPct ?? 0}%`} />
              <Stat label="Duplicate claim keys" value={eco.duplicateClaimKeys ?? "…"} sub={`${eco.claims ?? 0} claims · ${eco.ledgerRows ?? 0} ledger rows`} />
              <Stat label="Market / purchases" value={`${eco.marketCompleted ?? 0} / ${eco.purchasesCompleted ?? 0}`} sub={`reversed ${eco.marketReversed ?? 0} / ${eco.purchasesReversed ?? 0} · fees burned ${(eco.marketFeesBurned ?? 0).toLocaleString()}`} />
            </div>

            <div className="ck-card rounded-2xl p-3 text-xs leading-relaxed text-white/80">
              <p className="text-sm font-bold text-white">Economy, security & costs (real records)</p>
              <p>Economy: earned total {(eco.earnedTotal ?? 0).toLocaleString()} · spent {(eco.spentTotal ?? 0).toLocaleString()} ·
                market volume {(eco.marketVolume ?? 0).toLocaleString()} · cosmetic purchases {(eco.purchaseGold ?? 0).toLocaleString()} SNOW GOLD.
                Integrity: {g.integrity?.healthy ? "all checks pass" : "FAILED — see criteria above"}.</p>
              <p>Security: registration {sec.betaMode ?? "…"} · payments {sec.paymentsEnabled ? "ENABLED" : "disabled"} ·
                {sec.superAdmins ?? 0} Super Admin(s), {sec.staffAccounts ?? 0} staff · {sec.activeSessions ?? 0} active / {sec.expiredSessions ?? 0} expired sessions ·
                backups {sec.verifiedBackups ?? 0} verified of {sec.backups ?? 0}
                {sec.latestBackupAt ? ` (latest ${new Date(sec.latestBackupAt).toLocaleString()})` : ""}.</p>
              <p>Security events (7d): {Object.entries(sec.events7d ?? {}).length === 0 ? "none recorded"
                : Object.entries(sec.events7d ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(" · ")}</p>
              <p>Costs: verified revenue {(costs.revenue ?? []).length === 0 ? "$0"
                : (costs.revenue as AnyRec[]).map((r) => `${r.amount.toFixed(2)} ${r.currency}`).join(", ")} ·
                recorded expenses {(costs.expenses ?? []).length === 0 ? "none recorded"
                  : (costs.expenses as AnyRec[]).map((r) => `${r.amount.toFixed(2)} ${r.currency}`).join(", ")} ·
                payment fees $0 (no provider). {costs.note ?? ""}</p>
              <p>API timings (this server process, resets on restart): {(g.api?.perAction ?? []).slice(0, 6)
                .map((x: AnyRec) => `${x.action} p95 ${x.p95Ms ?? "—"}ms n=${x.count}`).join(" · ") || "no samples yet"}</p>
            </div>

            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Player feedback triage</p>
              <p className="text-xs text-white/65">
                By type: {Object.entries(sum.byCategory ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(" · ") || "none yet"} ·
                by device: {Object.entries(sum.byDevice ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(" · ") || "none yet"}
                {g.canFeedback ? "" : " Entry text needs Moderator/Support/Game Admin."}
              </p>
              {(fb.entries ?? []).map((e: AnyRec) => (
                <div key={e.id} className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                  <p className="font-bold text-sm">{e.heroName} · {e.category} · satisfaction {e.satisfaction}/5
                    {e.visualRating ? ` · visuals ${e.visualRating}/5` : ""}
                    {e.performanceRating ? ` · performance ${e.performanceRating}/5` : ""}</p>
                  {e.message && <p className="text-white/80">{e.message}</p>}
                  <p className="text-white/50">{new Date(e.at).toLocaleString()} · {e.device} · {e.status}
                    {e.staffNote ? ` · staff: ${e.staffNote}` : ""}</p>
                  {g.canFeedback && (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {(["reviewed", "actioned", "closed"] as const).map((st) => (
                        <button key={st} aria-label={`Mark feedback ${e.id} ${st}`} className={smallBtn}
                          onClick={() => void gateAct({ action: "feedback_update", feedbackId: e.id, feedbackStatus: st })}>
                          Mark {st}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {(fb.entries ?? []).length === 0 && (
                <p className="mt-1 text-xs text-white/60">No feedback entries yet. Ask testers to use Settings → Player feedback.</p>
              )}
            </div>
          </div>
        );
      })()}

      {tab === "ecosystem" && (() => {
        const ecoAdmin = a.ecosystem ?? {};
        const biz = ecoAdmin.business as AnyRec | null;
        const mod = ecoAdmin.moderation ?? {};
        const ret = (r: AnyRec | undefined) => !r || r.cohort === 0
          ? "no cohort yet" : `${r.retained}/${r.cohort} (${r.pct ?? "—"}%)`;
        return (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-white/75">
              Owner Business Center + Ecosystem moderation. Verified records only — no invented users
              or revenue. Payments disabled, invite-only, SNOW GOLD separate from real money.
              Sponsor agreements, fees and expenses are managed in Sponsors / Economy / Business tabs.
            </p>
            {biz ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Online now" value={biz.activePlayers.online} />
                  <Stat label="Active 24h / 7d / 30d"
                    value={`${biz.activePlayers.dau} / ${biz.activePlayers.wau} / ${biz.activePlayers.mau}`} />
                  <Stat label="Accounts / heroes"
                    value={`${biz.activePlayers.accounts} / ${biz.activePlayers.heroes}`} />
                  <Stat label="Retention D1" value={ret(biz.retention.day1)} />
                  <Stat label="Retention D7" value={ret(biz.retention.day7)} />
                  <Stat label="Retention D30" value={ret(biz.retention.day30)} />
                </div>
                <p className="text-xs text-white/60">{biz.retention.note}</p>
                <div className="ck-card rounded-2xl p-3 text-sm">
                  <p className="font-serif font-bold text-amber-200">Registration trend (14 days, real accounts)</p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/75">
                    {(biz.registrationTrend14d ?? []).map((d: AnyRec) => (
                      <span key={d.date}>{d.date.slice(5)}: <b className="text-amber-200">{d.registrations}</b></span>
                    ))}
                  </p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="ck-card rounded-2xl p-3 text-sm">
                    <p className="font-serif font-bold text-amber-200">Creator performance</p>
                    {(biz.creatorPerformance ?? []).length === 0
                      ? <p className="mt-1 text-white/70">No creator applications yet.</p>
                      : <ul className="mt-1 flex flex-col gap-1.5 text-xs text-white/80">
                        {biz.creatorPerformance.map((c: AnyRec) => (
                          <li key={c.accountId}>
                            <b>{c.hero ?? c.account}</b> · {c.status} · {c.platform} ·
                            {" "}{c.referredHeroes} referred · referral {c.referralGold.toLocaleString()} ·
                            {" "}bonus {c.creatorBonusPaid.toLocaleString()} SNOW GOLD ·
                            {" "}videos {c.videosApproved} approved/{c.videosPending} pending ·
                            {" "}campaigns {c.campaignsApproved}
                          </li>
                        ))}
                      </ul>}
                  </div>
                  <div className="ck-card rounded-2xl p-3 text-sm">
                    <p className="font-serif font-bold text-amber-200">Guild activity</p>
                    <p className="mt-1 text-white/80">
                      {biz.guildActivity.guilds} guilds · {biz.guildActivity.guildMembers} members ·
                      {" "}{biz.guildActivity.recruiting} recruiting ·
                      {" "}{biz.guildActivity.upcomingEvents} upcoming events ·
                      {" "}{biz.guildActivity.eventRsvps} RSVPs
                    </p>
                    <ul className="mt-1 text-xs text-white/70">
                      {(biz.guildActivity.topGuilds ?? []).map((g: AnyRec) => (
                        <li key={g.name}>{g.name} · {g.members} members</li>
                      ))}
                    </ul>
                  </div>
                  <div className="ck-card rounded-2xl p-3 text-sm">
                    <p className="font-serif font-bold text-amber-200">Marketplace activity</p>
                    <p className="mt-1 text-white/80">
                      {biz.marketplace.itemListings} item listings ·
                      {" "}{biz.marketplace.cosmeticListings} cosmetic listings ·
                      {" "}{biz.marketplace.cosmeticSales} cosmetic sales ·
                      {" "}{biz.marketplace.sales} total sales ·
                      {" "}volume {biz.marketplace.volumeGold.toLocaleString()} SNOW GOLD ·
                      {" "}fees burned {biz.marketplace.feesBurnedGold.toLocaleString()} ·
                      {" "}fee {biz.marketplace.feePct}% · {biz.marketplace.openReports} open reports
                    </p>
                    <p className="mt-1 text-xs text-white/60">{biz.marketplace.note}</p>
                  </div>
                  <div className="ck-card rounded-2xl p-3 text-sm">
                    <p className="font-serif font-bold text-amber-200">Membership &amp; sponsors</p>
                    <p className="mt-1 text-white/80">
                      Active members {biz.membership.activeMembers} ·
                      {" "}by plan {Object.entries(biz.membership.byPlan ?? {})
                        .map(([k, v]) => `${k}: ${v}`).join(", ") || "none"} ·
                      {" "}subscriptions sold {biz.membership.subscriptionsSold}
                    </p>
                    <p className="text-xs text-white/60">{biz.membership.note}</p>
                    <p className="mt-2 text-white/80">
                      Sponsors {biz.sponsorRevenue.sponsors} ·
                      {" "}displayable {biz.sponsorRevenue.displayable} ·
                      {" "}impressions {biz.sponsorRevenue.impressions} ·
                      {" "}applications pending {biz.sponsorRevenue.applicationsPending} ·
                      {" "}verified income {(biz.sponsorRevenue.verifiedIncome ?? []).length === 0
                        ? "$0" : biz.sponsorRevenue.verifiedIncome
                          .map((v: AnyRec) => `${v.amount} ${v.currency}`).join(", ")}
                    </p>
                  </div>
                </div>
                <div className="ck-card rounded-2xl p-3 text-sm">
                  <p className="font-serif font-bold text-amber-200">Verified finances (per currency)</p>
                  {(biz.finances ?? []).length === 0
                    ? <p className="mt-1 text-white/80">Gross $0 · refunds $0 · fees $0 · expenses $0 recorded · net $0.</p>
                    : <ul className="mt-1 flex flex-col gap-1 text-white/85">
                      {biz.finances.map((f: AnyRec) => (
                        <li key={f.currency}>
                          {f.currency}: gross {f.gross} · refunds {f.refunds} · fees {f.fees} ·
                          {" "}expenses {f.expenses} · <b className="text-amber-200">net {f.net}</b>
                        </li>
                      ))}
                    </ul>}
                  <p className="mt-1 text-xs text-white/60">{biz.financesNote}</p>
                  {(biz.expenses ?? []).length > 0 && (
                    <ul className="mt-1 text-xs text-white/70">
                      {biz.expenses.map((e: AnyRec) => (
                        <li key={e.id}>{e.category} · {e.amount} {e.currency}{e.note ? ` · ${e.note}` : ""}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            ) : (
              <p className="ck-card rounded-2xl p-3 text-sm text-white/75">
                Business metrics need the economy or growth view permission. Moderation queues below
                follow your role permissions.
              </p>
            )}

            <p className="font-serif font-bold text-amber-200">Moderation queues</p>
            {can("creator_manage") && (
              <div className="ck-card rounded-2xl p-3 text-sm">
                <p className="font-bold">Creator videos awaiting review ({(mod.videos ?? []).length})</p>
                {(mod.videos ?? []).length === 0
                  ? <p className="mt-1 text-white/70">Queue clear.</p>
                  : <ul className="mt-1 flex flex-col gap-2">
                    {mod.videos.map((v: AnyRec) => (
                      <li key={v.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <a href={v.url} target="_blank" rel="noreferrer"
                            className="font-bold text-sky-200 underline">{v.title}</a>
                          <span className="text-xs text-white/60"> · {v.hero ?? v.account} · {v.platform}</span>
                        </span>
                        <span className="flex gap-1.5">
                          <button className={smallBtn} aria-label={`Approve video ${v.title}`}
                            onClick={() => void act({ action: "ecosystem_video_review",
                              ecosystemId: v.id, decision: "approved" })}>Approve</button>
                          <button className={smallBtn} aria-label={`Reject video ${v.title}`}
                            onClick={() => void act({ action: "ecosystem_video_review",
                              ecosystemId: v.id, decision: "rejected" })}>Reject</button>
                        </span>
                      </li>
                    ))}
                  </ul>}
                <p className="mt-3 font-bold">Creator campaigns awaiting review ({(mod.campaigns ?? []).length})</p>
                {(mod.campaigns ?? []).length === 0
                  ? <p className="mt-1 text-white/70">Queue clear.</p>
                  : <ul className="mt-1 flex flex-col gap-2">
                    {mod.campaigns.map((c: AnyRec) => (
                      <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span><b>{c.title}</b>
                          <span className="block text-xs text-white/60">
                            {c.hero ?? c.account} · {c.desc} · {c.startsAt} → {c.endsAt}
                          </span>
                        </span>
                        <span className="flex gap-1.5">
                          <button className={smallBtn} aria-label={`Approve campaign ${c.title}`}
                            onClick={() => void act({ action: "ecosystem_campaign_review",
                              ecosystemId: c.id, decision: "approved" })}>Approve</button>
                          <button className={smallBtn} aria-label={`Reject campaign ${c.title}`}
                            onClick={() => void act({ action: "ecosystem_campaign_review",
                              ecosystemId: c.id, decision: "rejected" })}>Reject</button>
                        </span>
                      </li>
                    ))}
                  </ul>}
              </div>
            )}
            {can("sponsors_manage") && (
              <div className="ck-card rounded-2xl p-3 text-sm">
                <p className="font-bold">Sponsorship applications ({(mod.sponsorApplications ?? []).length})</p>
                <p className="mt-1 text-xs text-white/60">
                  Approving creates a prospect sponsor + applicant dashboard only. Display still needs
                  agreement approval, active status and campaign window in the Sponsors tab.
                </p>
                {(mod.sponsorApplications ?? []).length === 0
                  ? <p className="mt-1 text-white/70">Queue clear.</p>
                  : <ul className="mt-2 flex flex-col gap-2">
                    {mod.sponsorApplications.map((s: AnyRec) => (
                      <li key={s.id} className="rounded-xl bg-black/30 p-2.5">
                        <p><b>{s.brand}</b> · {s.campaignType.replace(/_/g, " ")}
                          {s.placement ? ` · ${s.placement}` : ""}</p>
                        <p className="text-xs text-white/65">
                          Applicant {s.account} · contact {s.contact}
                          {s.website ? ` · ${s.website}` : ""}
                          {s.budgetNote ? ` · budget: ${s.budgetNote}` : ""}
                        </p>
                        {s.message && <p className="text-xs text-white/75">{s.message}</p>}
                        <span className="mt-1.5 flex gap-1.5">
                          <button className={smallBtn} aria-label={`Approve sponsorship application from ${s.brand}`}
                            onClick={() => void act({ action: "ecosystem_sponsor_application_review",
                              ecosystemId: s.id, decision: "approved" })}>Approve as prospect</button>
                          <button className={smallBtn} aria-label={`Reject sponsorship application from ${s.brand}`}
                            onClick={() => void act({ action: "ecosystem_sponsor_application_review",
                              ecosystemId: s.id, decision: "rejected" })}>Reject</button>
                        </span>
                      </li>
                    ))}
                  </ul>}
                <p className="mt-3 font-bold">Sponsor dashboard access</p>
                {(mod.sponsorLinks ?? []).length === 0
                  ? <p className="mt-1 text-white/70">No sponsor dashboards linked.</p>
                  : <ul className="mt-1 flex flex-col gap-1.5 text-xs text-white/80">
                    {mod.sponsorLinks.map((l: AnyRec) => (
                      <li key={l.sponsorId} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{l.brand} → {l.account} (account {l.accountId})</span>
                        <button className={smallBtn}
                          aria-label={`Remove sponsor dashboard access for ${l.brand}`}
                          onClick={() => void act({ action: "ecosystem_sponsor_link",
                            sponsorId: l.sponsorId, targetAccountId: 0 })}>
                          Remove access
                        </button>
                      </li>
                    ))}
                  </ul>}
                <div className="mt-2 flex flex-wrap items-end gap-1.5">
                  <div>
                    <label className={labelCls} htmlFor="eco-link-sponsor">Sponsor ID</label>
                    <input id="eco-link-sponsor" inputMode="numeric" className={inputCls}
                      value={ecoLink.sponsorId}
                      onChange={(e) => setEcoLink((s) => ({ ...s, sponsorId: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="eco-link-account">Account ID</label>
                    <input id="eco-link-account" inputMode="numeric" className={inputCls}
                      value={ecoLink.accountId}
                      onChange={(e) => setEcoLink((s) => ({ ...s, accountId: e.target.value }))} />
                  </div>
                  <button className={smallBtn} aria-label="Link sponsor dashboard account"
                    onClick={() => {
                      if (!Number(ecoLink.sponsorId) || !Number(ecoLink.accountId)) {
                        toast("Enter a sponsor ID and an account ID.", false); return;
                      }
                      void act({ action: "ecosystem_sponsor_link",
                        sponsorId: Number(ecoLink.sponsorId),
                        targetAccountId: Number(ecoLink.accountId) });
                    }}>
                    Link dashboard
                  </button>
                </div>
                <p className="mt-1 text-xs text-white/60">
                  Sponsor IDs are in the Sponsors tab; account IDs in Players. The linked account sees
                  only its own campaign reporting — same login, no duplicate account system.
                </p>
              </div>
            )}
            {can("reports_manage") && (
              <div className="ck-card rounded-2xl p-3 text-sm">
                <p className="font-bold">Marketplace reports ({(mod.marketReports ?? []).length} open)</p>
                {(mod.marketReports ?? []).length === 0
                  ? <p className="mt-1 text-white/70">Queue clear.</p>
                  : <ul className="mt-1 flex flex-col gap-2">
                    {mod.marketReports.map((r: AnyRec) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <b>{r.kind}</b> listing {r.listingId} · {r.reason.replace(/_/g, " ")} ·
                          {" "}reported by {r.reporter}
                          {r.detail ? <span className="block text-xs text-white/60">{r.detail}</span> : null}
                        </span>
                        <span className="flex flex-wrap gap-1.5">
                          <button className={smallBtn} aria-label={`Resolve market report ${r.id}`}
                            onClick={() => void act({ action: "ecosystem_market_report_resolve",
                              ecosystemId: r.id, decision: "approved" })}>Resolve</button>
                          <button className={smallBtn} aria-label={`Dismiss market report ${r.id}`}
                            onClick={() => void act({ action: "ecosystem_market_report_resolve",
                              ecosystemId: r.id, decision: "rejected" })}>Dismiss</button>
                          {ecoConfirm === `report:${r.id}` ? (
                            <button className="rounded-full bg-red-700 px-3 py-1.5 text-xs font-bold text-white"
                              aria-label={`Confirm removal of reported ${r.kind} listing ${r.listingId}`}
                              onClick={() => { setEcoConfirm(null);
                                void act({ action: "ecosystem_listing_remove",
                                  ecosystemId: r.listingId, listingKind: r.kind, confirm: "CONFIRM" }); }}>
                              Confirm remove listing (returns to seller)
                            </button>
                          ) : (
                            <button className={smallBtn}
                              aria-label={`Remove reported ${r.kind} listing ${r.listingId}`}
                              onClick={() => setEcoConfirm(`report:${r.id}`)}>
                              Remove listing…
                            </button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>}
                <p className="mt-3 font-bold">Active cosmetic listings ({(mod.cosmeticListings ?? []).length})</p>
                {(mod.cosmeticListings ?? []).length === 0
                  ? <p className="mt-1 text-white/70">None active.</p>
                  : <ul className="mt-1 flex flex-col gap-1.5 text-xs text-white/80">
                    {mod.cosmeticListings.map((l: AnyRec) => (
                      <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{l.cosmeticId} · {l.price.toLocaleString()} SNOW GOLD · {l.seller} ·
                          {" "}expires {l.expiresAt}{l.reports ? ` · ${l.reports} open reports` : ""}</span>
                        {ecoConfirm === `cosmetic:${l.id}` ? (
                          <button className="rounded-full bg-red-700 px-3 py-1.5 text-xs font-bold text-white"
                            aria-label={`Confirm removal of cosmetic listing ${l.cosmeticId}`}
                            onClick={() => { setEcoConfirm(null);
                              void act({ action: "ecosystem_listing_remove",
                                ecosystemId: l.id, listingKind: "cosmetic", confirm: "CONFIRM" }); }}>
                            Confirm remove (returns to seller)
                          </button>
                        ) : (
                          <button className={smallBtn}
                            aria-label={`Remove cosmetic listing ${l.cosmeticId}`}
                            onClick={() => setEcoConfirm(`cosmetic:${l.id}`)}>
                            Remove…
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>}
              </div>
            )}
            {!can("creator_manage") && !can("sponsors_manage") && !can("reports_manage") && (
              <p className="ck-card rounded-2xl p-3 text-sm text-white/75">
                Your role has no ecosystem moderation queues.
              </p>
            )}
          </div>
        );
      })()}

      {tab === "beta" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold"> Controlled beta rollout</p>
            <p className="text-xs text-white/75">
              Current mode: <b>{a.beta?.mode ?? "…"}</b> · {a.beta?.version ?? ""} ·
              {" "}{a.beta?.onlineNow ?? 0} online · {a.beta?.registeredAccounts ?? 0} accounts.
              Public registration opens only when the Super Admin switches it here.
            </p>
            {can("beta_manage") ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button aria-label="Set beta registration to invite only" className={smallBtn}
                  onClick={() => void act({ action: "beta_set_mode", betaMode: "invite" })}> Invite-only</button>
                <ConfirmBtn label=" Open public beta" ariaLabel="Open public beta registration"
                  onConfirm={() => void act({ action: "beta_set_mode", betaMode: "open", confirm: "CONFIRM" })} />
                <button aria-label="Close beta registration" className={smallBtn}
                  onClick={() => void act({ action: "beta_set_mode", betaMode: "closed" })}> Close registration</button>
              </div>
            ) : <p className="mt-1 text-xs text-white/55">Only the Super Admin changes the beta mode or invites.</p>}
          </div>
          {can("beta_manage") && (
            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Beta invite codes</p>
              <p className="text-xs text-white/65">Codes are shown once at creation; only a hash is stored.</p>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <input aria-label="Invite label" {...FIELDS.admin.name} className={inputCls} placeholder="Label (e.g. Discord wave 1)"
                  value={inviteForm.label} onChange={(e) => setInviteForm({ ...inviteForm, label: e.target.value })} />
                <input aria-label="Invite max uses" {...FIELDS.admin.maxUses} inputMode="numeric" className={inputCls} placeholder="Max uses"
                  value={inviteForm.maxUses} onChange={(e) => setInviteForm({ ...inviteForm, maxUses: e.target.value })} />
                <input aria-label="Invite expiry in days" {...FIELDS.admin.expiresDays} inputMode="numeric" className={inputCls} placeholder="Expires (days)"
                  value={inviteForm.expiresDays} onChange={(e) => setInviteForm({ ...inviteForm, expiresDays: e.target.value })} />
              </div>
              <button aria-label="Create beta invite code" className="mt-2 rounded-full bg-[#1e8a4c] px-4 py-2 font-bold"
                onClick={async () => {
                  const r = await act({ action: "beta_invite_create", name: inviteForm.label.trim(),
                    maxUses: Number(inviteForm.maxUses) || 1,
                    expiresDays: Number(inviteForm.expiresDays) || undefined });
                  if (r?.admin?.newInviteCode) toast(`Invite code (save it now): ${r.admin.newInviteCode}`);
                }}>Create invite code</button>
              {(a.beta?.invites ?? []).map((inv: AnyRec) => (
                <div key={inv.id} className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                  <span className="flex-1">
                    <b>#{inv.id}</b> {inv.label || "(no label)"} · {inv.uses}/{inv.maxUses} used
                    {inv.expiresAt ? ` · expires ${new Date(inv.expiresAt).toLocaleDateString()}` : " · no expiry"}
                    {inv.revoked ? " · REVOKED" : ""} · by {inv.createdBy}
                  </span>
                  {!inv.revoked && (
                    <button aria-label={`Revoke invite ${inv.id}`} className={smallBtn}
                      onClick={() => void act({ action: "beta_invite_revoke", inviteId: inv.id })}>Revoke</button>
                  )}
                </div>
              ))}
              {(a.beta?.invites ?? []).length === 0 && <p className="mt-2 text-xs text-white/55">No invites yet.</p>}
            </div>
          )}
          {can("beta_manage") && (
            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold"> Maintenance / beta announcement</p>
              <p className="text-xs text-white/65">Shown on the public status page and as an in-game banner. Empty clears it.
                Current: {a.beta?.announcement ? `“${a.beta.announcement}”` : "(none)"}</p>
              <div className="mt-2 flex gap-1.5">
                <input aria-label="Beta announcement text" {...FIELDS.admin.description} className={inputCls}
                  placeholder="e.g. Beta wave 2 invites go out Friday!" value={announcement}
                  onChange={(e) => setAnnouncement(e.target.value)} />
                <button aria-label="Publish announcement" className={smallBtn}
                  onClick={() => void act({ action: "beta_announcement", description: announcement.trim() })}>Publish</button>
              </div>
            </div>
          )}
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold"> Support & bug tickets ({a.beta?.openTickets ?? 0} open)</p>
            {a.liveops?.support && (
              <p className="text-xs text-white/65">
                {a.liveops.support.total} total · {a.liveops.support.resolved} resolved/closed ·
                {a.liveops.support.unassigned} open unassigned ·
                {a.liveops.support.slaBreaches} past SLA ·
                oldest open {a.liveops.support.oldestOpenHours ?? "—"}h ·
                median resolution {a.liveops.support.medianResolutionHours ?? "—"}h.
                Categories: {Object.entries(a.liveops.support.byCategory ?? {}).map(([k, v]) => `${k.replace(/_/g, " ")} ${String(v)}`).join(" · ") || "none yet"}.
              </p>
            )}
            {!can("tickets_manage") && <p className="text-xs text-white/55">Your role cannot reply to tickets.</p>}
            {(a.beta?.tickets ?? []).map((t: AnyRec) => (
              <div key={t.id} className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                <p className="text-sm font-semibold">
                  {t.kind === "bug" ? "" : ""} #{t.id} {t.title}{" "}
                  <span className="text-amber-200">{t.status.replace(/_/g, " ")}</span>
                </p>
                <p className="text-white/65">by {t.account} · {String(t.category).replace(/_/g, " ")} · {new Date(t.createdAt).toLocaleString()} · {t.ageHours ?? 0}h old</p>
                <p className="text-white/65">
                  Priority: <b className={t.priority === "urgent" || t.priority === "high" ? "text-rose-300" : "text-amber-200"}>{t.priority ?? "normal"}</b>
                  {t.prioritySetByStaff ? "" : " (auto by category)"} · Assignee: {t.assignee ?? "unassigned"}
                </p>
                {t.detail && <p className="mt-0.5 text-white/85">{t.detail}</p>}
                {t.staffReply && <p className="mt-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-emerald-100"> {t.staffReply}</p>}
                {(t.internalNotes ?? []).map((n: AnyRec, ni: number) => (
                  <p key={ni} className="mt-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-white/70">
                    Internal note by {n.byName} ({new Date(n.at).toLocaleString()}): {n.text}
                  </p>
                ))}
                {can("tickets_manage") && (
                  <div className="mt-1.5 flex flex-wrap items-end gap-1.5">
                    <div>
                      <label className={labelCls} htmlFor={`ticket-priority-${t.id}`}>Priority</label>
                      <select id={`ticket-priority-${t.id}`} className={inputCls} value={t.priority ?? "normal"}
                        onChange={(e) => void act({ action: "ticket_meta_update", ticketId: t.id, priority: e.target.value })}>
                        {["low", "normal", "high", "urgent"].map((pr) => (
                          <option key={pr} value={pr}>{pr}</option>))}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls} htmlFor={`ticket-assignee-${t.id}`}>Assign to</label>
                      <select id={`ticket-assignee-${t.id}`} className={inputCls} value={String(t.assigneeId ?? 0)}
                        onChange={(e) => void act({ action: "ticket_meta_update", ticketId: t.id, assigneeId: Number(e.target.value) })}>
                        <option value="0">Unassigned</option>
                        {(a.roles?.staff ?? []).map((st: AnyRec) => (
                          <option key={st.accountId} value={String(st.accountId)}>{st.username} ({String(st.role).replace(/_/g, " ")})</option>))}
                      </select>
                    </div>
                    <input aria-label={`Internal note for ticket ${t.id}`} {...FIELDS.admin.notes}
                      className={inputCls + " min-w-[160px] flex-1"} placeholder="Internal note (staff only)…"
                      value={ticketNotes[t.id] ?? ""}
                      onChange={(e) => setTicketNotes((s2) => ({ ...s2, [t.id]: e.target.value }))} />
                    <button aria-label={`Save internal note on ticket ${t.id}`} className={smallBtn}
                      onClick={() => {
                        void act({ action: "ticket_meta_update", ticketId: t.id, notes: (ticketNotes[t.id] ?? "").trim() });
                        setTicketNotes((s2) => ({ ...s2, [t.id]: "" }));
                      }}>Add note</button>
                  </div>
                )}
                {can("tickets_manage") && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <input aria-label={`Reply to ticket ${t.id}`} {...FIELDS.admin.reply} className={inputCls + " min-w-[180px] flex-1"}
                      placeholder="Reply to player…" value={ticketReplies[t.id] ?? ""}
                      onChange={(e) => setTicketReplies((s2) => ({ ...s2, [t.id]: e.target.value }))} />
                    {(["in_progress", "resolved", "closed"] as const).map((st) => (
                      <button key={st} aria-label={`Mark ticket ${t.id} ${st.replace(/_/g, " ")}`} className={smallBtn}
                        onClick={() => void act({ action: "ticket_reply", ticketId: t.id, ticketStatus: st, reply: (ticketReplies[t.id] ?? "").trim() || undefined })}>
                        {st.replace(/_/g, " ")}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {(a.beta?.tickets ?? []).length === 0 && <p className="mt-1 text-xs text-white/55">No tickets yet.</p>}
          </div>
          <div className="ck-card rounded-2xl p-3 text-xs leading-relaxed text-white/80">
            <p className="text-sm font-bold text-white"> Payment readiness (not activated)</p>
            <p>Provider: {a.beta?.paymentReadiness?.provider ?? "none"}</p>
            <p>{a.beta?.paymentReadiness?.model}</p>
            <p>{a.beta?.paymentReadiness?.candidates}</p>
            <p>{a.beta?.paymentReadiness?.revenue}</p>
          </div>
        </div>
      )}

      {tab === "business" && (
        <div className="flex flex-col gap-3">
          {(() => {
            const biz = a.commercial ?? {};
            const money = (v: number | undefined, currency = "USD") =>
              `${(v ?? 0).toFixed(2)} ${currency}`;
            return (
              <>
                <div className="rounded-2xl border border-amber-300/40 bg-amber-400/10 p-3">
                  <p className="font-bold">Business dashboard — verified records only</p>
                  <p className="text-xs text-white/75">
                    Payments are {biz.paymentsEnabled ? "enabled" : "DISABLED"}; membership and season pass are not on sale.
                    Staff test grants are counted separately and are never revenue. SNOW GOLD is internal currency and is never mixed with real money.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Registered users" value={biz.registeredUsers ?? "…"} sub={`${biz.heroes ?? 0} heroes`} />
                  <Stat label="DAU / WAU / MAU" value={`${biz.dau ?? 0} / ${biz.wau ?? 0} / ${biz.mau ?? 0}`} />
                  <Stat label="Retention (7d)" value={biz.retention7dPct === null || biz.retention7dPct === undefined ? "—" : `${biz.retention7dPct}%`}
                    sub={`cohort ${biz.retentionCohort ?? 0}`} />
                  <Stat label="Active members" value={biz.membership?.activeMembers ?? 0}
                    sub={`${biz.membership?.adminGrants ?? 0} staff grants · ${biz.membership?.subscriptionsSold ?? 0} sold`} />
                  <Stat label="Season premium holders" value={biz.seasonPass?.premiumHolders ?? 0}
                    sub={`${biz.seasonPass?.adminGrants ?? 0} staff grants · ${biz.seasonPass?.passesSold ?? 0} sold`} />
                  <Stat label="Tutorial completed" value={biz.onboarding?.completed ?? 0}
                    sub={`${biz.onboarding?.welcomed ?? 0} welcomed · ${biz.onboarding?.stepsClaimed ?? 0} steps claimed`} />
                  <Stat label="Cosmetic sales (SNOW GOLD)" value={(biz.cosmeticSalesGold?.snowGold ?? 0).toLocaleString()}
                    sub={`${biz.cosmeticSalesGold?.purchases ?? 0} purchases · ${biz.cosmeticSalesGold?.reversed ?? 0} reversed`} />
                  <Stat label="Sponsors displayable" value={`${biz.sponsorship?.displayable ?? 0} / ${biz.sponsorship?.records ?? 0}`}
                    sub={`${biz.sponsorship?.impressions ?? 0} impressions`} />
                  <Stat label="Season claims" value={`${biz.seasonPass?.freeClaims ?? 0} free / ${biz.seasonPass?.premiumClaims ?? 0} premium`} />
                </div>
                <p className="text-xs text-white/60">{biz.retentionNote}</p>
                <p className="text-xs text-white/60">{biz.membership?.note} {biz.seasonPass?.note}</p>

                <div className="ck-card rounded-2xl p-3">
                  <p className="font-bold">Real-money finances (per currency, never mixed)</p>
                  {(biz.finances?.totals ?? []).length === 0 ? (
                    <p className="mt-1 text-sm text-white/80">
                      Gross revenue <b>$0</b> · Refunds <b>$0</b> · Payment fees <b>$0</b> · Operating expenses <b>$0</b> · Net profit <b>$0</b>
                    </p>
                  ) : (biz.finances.totals as AnyRec[]).map((t) => (
                    <p key={t.currency} className="mt-1 text-sm text-white/85">
                      <b>{t.currency}</b> · Gross {money(t.gross, t.currency)} · Refunds {money(t.refunds, t.currency)} ·
                      Fees {money(t.fees, t.currency)} · Expenses {money(t.expenses, t.currency)} ·
                      <b className={t.net >= 0 ? "text-emerald-300" : "text-rose-300"}> Net {money(t.net, t.currency)}</b>
                    </p>
                  ))}
                  <p className="mt-1 text-xs text-white/60">{biz.finances?.grossRevenueNote}</p>
                  <p className="text-xs text-white/60">{biz.finances?.refundsNote} {biz.finances?.feesNote}</p>
                  <p className="mt-1 text-xs text-white/60">
                    Net profit = gross revenue − refunds − payment fees − operating expenses, per currency.
                    Sponsor income: {(biz.sponsorship?.verifiedIncome ?? []).length === 0
                      ? "$0 verified"
                      : (biz.sponsorship.verifiedIncome as AnyRec[]).map((r) => money(r.amount, r.currency)).join(", ")}
                    {" "}(separate from player revenue).
                  </p>
                </div>

                <div className="ck-card rounded-2xl p-3">
                  <p className="font-bold">Revenue by category (real money, per currency)</p>
                  {(biz.revenue?.breakdown ?? []).length === 0 ? (
                    <p className="mt-1 text-sm text-white/80">
                      Cosmetic sales <b>$0</b> · Membership <b>$0</b> · Season pass <b>$0</b> · Sponsorship <b>$0</b> ·
                      Gross <b>$0</b> · Refunds <b>$0</b> · Fees <b>$0</b> · Net <b>$0</b>
                    </p>
                  ) : (biz.revenue.breakdown as AnyRec[]).map((r) => (
                    <div key={r.currency} className="mt-1 text-sm text-white/85">
                      <p><b>{r.currency}</b> · {Object.entries(r.byCategory as AnyRec)
                        .map(([k, v]) => `${biz.revenue.categoryLabels?.[k] ?? k} ${money(Number(v), r.currency)}`).join(" · ")}</p>
                      <p className="text-xs text-white/70">
                        Gross {money(r.gross, r.currency)} · Refunds {money(r.refunds, r.currency)} ·
                        Fees {money(r.fees, r.currency)} · Expenses {money(r.expenses, r.currency)} ·
                        <b className={r.net >= 0 ? "text-emerald-300" : "text-rose-300"}> Net {money(r.net, r.currency)}</b>
                        {" "}· {r.ordersPaid} paid order(s), {r.ordersRefunded} with refunds
                      </p>
                    </div>
                  ))}
                  <p className="mt-1 text-xs text-white/60">{biz.revenue?.note}</p>
                  <p className="text-xs text-white/60">
                    Payment ledger: {biz.revenue?.ledgerOrders ?? 0} order(s), {biz.revenue?.ledgerEvents ?? 0} verified webhook event(s).
                    SNOW GOLD cosmetic sales stay separate and are never added to real-money revenue.
                  </p>
                </div>

                {biz.launchReadiness && (
                  <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
                    <p className="font-bold">Public launch readiness</p>
                    <p className="text-sm text-white/85">{biz.launchReadiness.summary}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${biz.launchReadiness.controlledLaunch === "READY" ? "bg-emerald-500 text-white" : biz.launchReadiness.controlledLaunch === "CONDITIONAL" ? "bg-amber-400 text-black" : "bg-red-600 text-white"}`}>
                        CONTROLLED LAUNCH: {biz.launchReadiness.controlledLaunch}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${biz.launchReadiness.paymentsLaunch === "READY" ? "bg-emerald-500 text-white" : "bg-red-600 text-white"}`}>
                        PAYMENTS LAUNCH: {biz.launchReadiness.paymentsLaunch}
                      </span>
                    </div>
                    {(biz.launchReadiness.items as AnyRec[]).map((item) => (
                      <p key={item.id} className="border-b border-white/10 py-1 text-xs text-white/80">
                        <b className={item.status === "ready" ? "text-emerald-300" : item.status === "blocked" ? "text-rose-300" : "text-amber-200"}>
                          {item.status.replace(/_/g, " ").toUpperCase()}
                        </b>{" "}<b>{item.label}</b> — {item.evidence}
                      </p>
                    ))}

                    <p className="mt-1 font-bold">Owner approval checklist (payments gate)</p>
                    <p className="text-xs text-white/60">{biz.launchReadiness.ownerApproval?.note}</p>
                    {(biz.launchReadiness.ownerApproval?.items ?? []).map((item: AnyRec) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 py-1 text-xs text-white/85">
                        <span className="min-w-0 flex-1">
                          {item.done ? "✅" : "⬜"} {item.label}
                          {item.done && item.at ? <span className="text-white/55"> · {new Date(item.at).toLocaleDateString()}{item.note ? ` · ${item.note}` : ""}</span> : null}
                        </span>
                        {biz.launchReadiness.ownerApproval?.canManage && (
                          <button aria-label={`${item.done ? "Reopen" : "Record complete"}: ${item.label}`} className={smallBtn}
                            onClick={() => void act({ action: "launch_approval_update", approvalItem: item.id, approvalDone: !item.done })}>
                            {item.done ? "Reopen" : "Record complete"}
                          </button>
                        )}
                      </div>
                    ))}

                    <p className="mt-1 font-bold">Acquisition funnel (real counted records)</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(biz.launchReadiness.funnel as AnyRec[]).map((step) => (
                        <Stat key={step.id} label={step.label} value={step.count}
                          sub={step.conversionPct === null || step.conversionPct === undefined ? "—" : `${step.conversionPct}% of previous step`} />
                      ))}
                    </div>
                    <p className="text-xs text-white/60">{biz.launchReadiness.funnelNote}</p>
                  </div>
                )}

                {can("commercial_manage") && (
                  <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
                    <p className="font-bold">Record operating expense</p>
                    <div className="flex gap-1.5">
                      <input aria-label="Expense category" {...FIELDS.admin.expenseCategory} className={inputCls}
                        placeholder="Category e.g. Hosting" value={expenseForm.category}
                        onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })} />
                      <input aria-label="Expense amount" inputMode="decimal" className={inputCls}
                        placeholder="Amount e.g. 25.00" value={expenseForm.amount}
                        onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} />
                      <input aria-label="Expense currency" {...FIELDS.admin.currency} className={`${inputCls} max-w-[90px]`}
                        value={expenseForm.currency}
                        onChange={(e) => setExpenseForm({ ...expenseForm, currency: e.target.value })} />
                    </div>
                    <input aria-label="Expense note" {...FIELDS.admin.notes} className={inputCls}
                      placeholder="Note (invoice / what it paid for)" value={expenseForm.note}
                      onChange={(e) => setExpenseForm({ ...expenseForm, note: e.target.value })} />
                    <button aria-label="Record operating expense" className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold"
                      onClick={() => void act({ action: "expense_add", expenseCategory: expenseForm.category.trim(),
                        amountMinor: Math.round(Number(expenseForm.amount) * 100),
                        currency: expenseForm.currency, notes: expenseForm.note })}>
                      Record expense
                    </button>
                    {(biz.expenses ?? []).map((e: AnyRec) => (
                      <p key={e.id} className="flex items-center justify-between gap-2 border-b border-white/10 py-1 text-xs text-white/80">
                        <span>{e.category} · {money(e.amount, e.currency)} · {new Date(e.at).toLocaleDateString()}{e.note ? ` · ${e.note}` : ""}</span>
                        <button aria-label={`Delete expense ${e.category}`} className={smallBtn}
                          onClick={() => void act({ action: "expense_delete", expenseId: e.id })}>Delete</button>
                      </p>
                    ))}
                    {(biz.expenses ?? []).length === 0 && <p className="text-xs text-white/60">No operating expenses recorded.</p>}
                  </div>
                )}

                {can("commercial_manage") && (
                  <div className="ck-card rounded-2xl p-3 flex flex-col gap-2">
                    <p className="font-bold">Membership & season test grants</p>
                    <p className="text-xs text-white/65">
                      Grants are for testing only — not sales, never revenue. Pick a player account, then grant or revoke.
                    </p>
                    <label className={labelCls} htmlFor="grant-target">Player account</label>
                    <select id="grant-target" aria-label="Player account for membership or season grant"
                      className={inputCls} value={grantTarget}
                      onChange={(e) => setGrantTarget(e.target.value)}>
                      <option value="">Choose a player…</option>
                      {(a.players ?? []).map((pl: AnyRec) => (
                        <option key={pl.accountId} value={pl.accountId}>
                          @{pl.username}{pl.hero ? ` · ${pl.hero}` : " · no hero"}
                        </option>
                      ))}
                    </select>
                    <div className="flex flex-wrap gap-1.5">
                      <button aria-label="Grant monthly membership test" className={smallBtn} disabled={!grantTarget}
                        onClick={() => void act({ action: "membership_grant", targetAccountId: Number(grantTarget), planId: "membership_monthly", days: 30 })}>
                        Grant monthly membership (30d test)
                      </button>
                      <button aria-label="Grant annual membership test" className={smallBtn} disabled={!grantTarget}
                        onClick={() => void act({ action: "membership_grant", targetAccountId: Number(grantTarget), planId: "membership_annual", days: 365 })}>
                        Grant annual membership (365d test)
                      </button>
                      <button aria-label="Cancel membership for selected player" className={smallBtn} disabled={!grantTarget}
                        onClick={() => void act({ action: "membership_cancel_admin", targetAccountId: Number(grantTarget) })}>
                        Cancel membership
                      </button>
                      <button aria-label="Revoke membership for selected player" className={smallBtn} disabled={!grantTarget}
                        onClick={() => void act({ action: "membership_revoke", targetAccountId: Number(grantTarget) })}>
                        Revoke membership
                      </button>
                      <button aria-label="Grant season premium test" className={smallBtn} disabled={!grantTarget}
                        onClick={() => void act({ action: "season_premium_grant", targetAccountId: Number(grantTarget) })}>
                        Grant season premium (test)
                      </button>
                      <button aria-label="Revoke season premium for selected player" className={smallBtn} disabled={!grantTarget}
                        onClick={() => void act({ action: "season_premium_revoke", targetAccountId: Number(grantTarget) })}>
                        Revoke season premium
                      </button>
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {tab === "growth" && (() => {
        const g = a.growth ?? {};
        const ret = g.retention ?? {};
        const retCell = (label: string, r: AnyRec) => (
          <Stat label={label}
            value={r?.pct === null || r?.pct === undefined ? "No data yet" : `${r.pct}%`}
            sub={r?.cohort ? `${r.retained}/${r.cohort} accounts` : "no account old enough"} />
        );
        return (
          <div className="flex flex-col gap-3">
            <p className="text-white/75">
              Growth analytics from verified records only. No-data states mean the history does not
              exist yet — nothing is backfilled. Social drafts are never posted by the game.
            </p>
            {(g.alerts ?? []).length > 0 && (
              <div className="rounded-2xl bg-amber-400/15 p-3">
                <p className="font-bold text-amber-200">Growth alerts</p>
                {(g.alerts as AnyRec[]).map((al, i) => (
                  <p key={i} className="text-xs text-white/85"><b>{al.kind}</b> — {al.detail}</p>
                ))}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Total registrations" value={g.registrations ?? "…"} sub={`${g.heroes ?? 0} heroes created`} />
              <Stat label="DAU / WAU / MAU" value={`${g.dau ?? "…"} / ${g.wau ?? "…"} / ${g.mau ?? "…"}`} />
              <Stat label="New vs returning (7d)" value={`${g.newVsReturning7d?.newPlayers ?? "…"} / ${g.newVsReturning7d?.returning ?? "…"}`} />
              {retCell("Day 1 retention", ret.day1)}
              {retCell("Day 7 retention", ret.day7)}
              {retCell("Day 30 retention", ret.day30)}
              <Stat label="Median session (approx.)"
                value={g.sessionDuration?.medianMinutes === null || g.sessionDuration?.medianMinutes === undefined
                  ? "No data yet" : `${g.sessionDuration.medianMinutes} min`}
                sub={`sample ${g.sessionDuration?.sample ?? 0} sessions`} />
              <Stat label="Paying conversion" value={g.paying?.conversionPct === null ? "No data" : `${g.paying?.conversionPct ?? 0}%`}
                sub="payments disabled · revenue $0" />
              <Stat label="Chat messages (7d)" value={g.community?.chat7d ?? "…"}
                sub={Object.entries(g.community?.chatByChannel7d ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(" · ")} />
            </div>
            <p className="text-xs text-white/60">{ret.note} {g.sessionDuration?.note} {g.paying?.note}</p>
            {g.launch && (
              <div className="ck-card rounded-2xl p-3">
                <p className="font-serif text-lg font-black text-amber-100">Global launch & marketing</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <Stat label="Landing visitors (total)" value={g.launch.visitors?.total ?? 0}
                    sub={g.launch.visitors?.trackingSince ? `since ${new Date(g.launch.visitors.trackingSince).toLocaleDateString()}` : "counting starts now"} />
                  <Stat label="Visitors 7d / 30d" value={`${g.launch.visitors?.last7d ?? 0} / ${g.launch.visitors?.last30d ?? 0}`} />
                  <Stat label="Registration conversion"
                    value={g.launch.conversion?.pct === null || g.launch.conversion?.pct === undefined ? "No data yet" : `${g.launch.conversion.pct}%`}
                    sub={`${g.launch.conversion?.registrationsSinceTracking ?? 0} registrations since tracking`} />
                  <Stat label="New players (7d)" value={g.launch.newPlayers7d ?? 0} />
                  <Stat label="Returning (7d)" value={g.launch.returning7d ?? 0} />
                  <Stat label="Paying customers" value={g.launch.payingCustomers ?? 0} sub="payments disabled · revenue $0" />
                </div>
                <p className="mt-1.5 text-xs text-white/60">{g.launch.visitors?.note} {g.launch.conversion?.note}</p>
                <p className="mt-1 text-xs text-white/75">
                  Visitor sources: {Object.entries(g.launch.visitors?.bySource ?? {}).length === 0
                    ? "none counted yet"
                    : Object.entries(g.launch.visitors?.bySource ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(" · ")}
                </p>

                <p className="mt-4 font-bold">Launch events (staff switch — rules publish automatically)</p>
                {(g.launch.events ?? []).map((ev: AnyRec) => (
                  <div key={ev.id} className="mt-1.5 rounded-xl bg-black/25 px-3 py-2.5 text-xs">
                    <p className="flex flex-wrap items-center gap-2">
                      <b className="text-sm">{ev.name}</b>
                      {ev.live
                        ? <span className="rounded-full bg-emerald-400/25 px-2 py-0.5 font-black text-emerald-200">LIVE</span>
                        : <span className="rounded-full bg-white/10 px-2 py-0.5 font-black text-white/55">{ev.active ? "SCHEDULED" : "OFF"}</span>}
                      <span className="text-white/65">{ev.rewardLabel} · claims {ev.claims} · paid {ev.goldPaid} SNOW GOLD</span>
                    </p>
                    {can("growth_manage") && (
                      <span className="mt-2 flex flex-wrap items-end gap-2">
                        <span>
                          <label className={labelCls} htmlFor={`launch-start-${ev.id}`}>Starts (empty = now)</label>
                          <input id={`launch-start-${ev.id}`} type="datetime-local" className={inputCls}
                            value={launchDates[ev.id]?.startsAt ?? ""}
                            onChange={(e) => setLaunchDates({ ...launchDates, [ev.id]: { startsAt: e.target.value, endsAt: launchDates[ev.id]?.endsAt ?? "" } })} />
                        </span>
                        <span>
                          <label className={labelCls} htmlFor={`launch-end-${ev.id}`}>Ends (empty = open)</label>
                          <input id={`launch-end-${ev.id}`} type="datetime-local" className={inputCls}
                            value={launchDates[ev.id]?.endsAt ?? ""}
                            onChange={(e) => setLaunchDates({ ...launchDates, [ev.id]: { startsAt: launchDates[ev.id]?.startsAt ?? "", endsAt: e.target.value } })} />
                        </span>
                        <button aria-label={`Activate launch event ${ev.name}`} className="ck-btn-primary rounded-full px-4 py-2 font-black"
                          onClick={() => void act({
                            action: "launch_event_update", launchEventId: ev.id, active: true,
                            startsAt: launchDates[ev.id]?.startsAt ? new Date(launchDates[ev.id]?.startsAt as string).toISOString() : "",
                            endsAt: launchDates[ev.id]?.endsAt ? new Date(launchDates[ev.id]?.endsAt as string).toISOString() : "",
                          })}>Switch on</button>
                        <button aria-label={`Deactivate launch event ${ev.name}`} className={smallBtn}
                          onClick={() => void act({ action: "launch_event_update", launchEventId: ev.id, active: false })}>
                          Switch off
                        </button>
                      </span>
                    )}
                  </div>
                ))}

                {can("growth_manage") && (
                  <>
                    <p className="mt-4 font-bold">Official social links (shown on landing + Community Hub)</p>
                    <p className="text-xs text-white/60">
                      Paste only real official accounts you control. Empty = hidden; the game never
                      invents a handle. Discord uses the invite link from your server.
                    </p>
                    {(["x", "youtube", "instagram", "tiktok", "discord"] as const).map((kind) => (
                      <div key={kind} className="mt-2 flex flex-wrap items-end gap-2">
                        <div className="min-w-52 flex-1">
                          <label className={labelCls} htmlFor={`launch-link-${kind}`}>
                            {kind === "x" ? "X" : kind} link{g.launch.links?.[kind] ? ` · current: ${g.launch.links[kind]}` : " · not set"}
                          </label>
                          <input id={`launch-link-${kind}`} {...FIELDS.admin.linkUrl} className={inputCls}
                            placeholder={`https://${kind === "discord" ? "discord.gg/…" : `${kind}.com/…`}`}
                            value={linkForm[kind] ?? ""}
                            onChange={(e) => setLinkForm({ ...linkForm, [kind]: e.target.value })} />
                        </div>
                        <button aria-label={`Save official ${kind} link`} className={smallBtn}
                          onClick={() => void act({ action: "launch_link_update", linkKind: kind, linkUrl: (linkForm[kind] ?? "").trim() })
                            .then((r) => { if (r?.ok) setLinkForm({ ...linkForm, [kind]: "" }); })}>
                          Save link
                        </button>
                        {g.launch.links?.[kind] && (
                          <button aria-label={`Remove official ${kind} link`} className={smallBtn}
                            onClick={() => void act({ action: "launch_link_update", linkKind: kind, linkUrl: "" })}>
                            Remove
                          </button>
                        )}
                      </div>
                    ))}

                    <p className="mt-4 font-bold">
                      Content library — owner approval ({g.launch.content?.counts?.approved ?? 0} approved ·{" "}
                      {g.launch.content?.counts?.draft ?? 0} draft · {g.launch.content?.counts?.discarded ?? 0} discarded
                      of {g.launch.content?.total ?? 0})
                    </p>
                    <p className="text-xs text-white/60">
                      30 launch posts, 10 short-video scripts, 10 highlights, 5 announcements, 5 developer
                      updates. Approval only marks a draft ready — post manually, never auto-published.
                    </p>
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      <div>
                        <label className={labelCls} htmlFor="content-kind">Kind</label>
                        <select id="content-kind" value={contentKind} onChange={(e) => setContentKind(e.target.value)} className={inputCls}>
                          <option value="all">All kinds</option>
                          <option value="launch_post">Launch posts (30)</option>
                          <option value="short_video">Short-video scripts (10)</option>
                          <option value="highlight">Gameplay highlights (10)</option>
                          <option value="announcement">Announcements (5)</option>
                          <option value="dev_update">Developer updates (5)</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelCls} htmlFor="content-status">Status</label>
                        <select id="content-status" value={contentStatus} onChange={(e) => setContentStatus(e.target.value)} className={inputCls}>
                          <option value="all">All statuses</option>
                          <option value="draft">Draft</option>
                          <option value="approved">Approved</option>
                          <option value="discarded">Discarded</option>
                        </select>
                      </div>
                      <div className="min-w-44 flex-1">
                        <label className={labelCls} htmlFor="content-search">Search content</label>
                        <input id="content-search" value={contentSearch} maxLength={60} className={inputCls}
                          placeholder="boss, guild, tiktok…" onChange={(e) => setContentSearch(e.target.value)} />
                      </div>
                    </div>
                    {((g.launch.content?.items ?? []) as AnyRec[])
                      .filter((item) => (contentKind === "all" || item.kind === contentKind)
                        && (contentStatus === "all" || item.status === contentStatus)
                        && (!contentSearch.trim() || `${item.title} ${item.body} ${item.platform} ${item.kind}`
                          .toLowerCase().includes(contentSearch.trim().toLowerCase())))
                      .slice(0, 30)
                      .map((item) => (
                        <div key={item.id} className="mt-1.5 rounded-xl bg-black/25 px-3 py-2.5 text-xs">
                          <p className="flex flex-wrap items-center gap-2">
                            <b className="text-sm">Day {item.day} · {item.title}</b>
                            <span className="rounded-full bg-white/10 px-2 py-0.5 font-black uppercase">{item.platform}</span>
                            <span className="rounded-full bg-white/10 px-2 py-0.5 font-black">{item.kind.replace(/_/g, " ")}</span>
                            <span className={`rounded-full px-2 py-0.5 font-black ${item.status === "approved"
                              ? "bg-emerald-400/25 text-emerald-200" : item.status === "discarded"
                                ? "bg-red-500/25 text-red-200" : "bg-amber-400/25 text-amber-200"}`}>{item.status}</span>
                          </p>
                          <p className="mt-1 leading-relaxed text-white/85">{item.body}</p>
                          <p className="mt-1 text-white/55">Asset: {item.asset}</p>
                          <span className="mt-1.5 flex flex-wrap gap-1.5">
                            <button aria-label={`Copy content ${item.title}`} className={smallBtn}
                              onClick={() => { void navigator.clipboard?.writeText(item.body).then(() => toast("Content copied. Post manually only after owner approval.")); }}>
                              Copy
                            </button>
                            {([["approved", "Approve"], ["draft", "Back to draft"], ["discarded", "Discard"]] as const).map(([s, label]) => (
                              <button key={s} aria-label={`${label}: ${item.title}`} className={smallBtn}
                                onClick={() => void act({ action: "launch_content_update", contentId: item.id, draftStatus: s })}>
                                {label}
                              </button>
                            ))}
                          </span>
                        </div>
                      ))}

                    <p className="mt-4 font-bold">Final launch checklist</p>
                    {(g.launch.checklist ?? []).map((item: AnyRec) => (
                      <div key={item.id} className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl bg-black/25 px-3 py-2.5 text-xs">
                        <span className="min-w-52 flex-1">
                          <b className="text-sm">{item.done ? "✓ " : ""}{item.label}</b>
                          {item.ownerOnly && <span className="ml-1.5 rounded-full bg-amber-400/25 px-2 py-0.5 font-black text-amber-200">OWNER</span>}
                          <span className="block text-white/65">{item.how}</span>
                          {item.at && <span className="text-white/45">Marked {new Date(item.at).toLocaleString()}</span>}
                        </span>
                        <button aria-label={`${item.done ? "Reopen" : "Mark done"}: ${item.label}`} className={smallBtn}
                          onClick={() => void act({ action: "launch_checklist_update", checklistId: item.id, active: !item.done })}>
                          {item.done ? "Reopen" : "Mark done"}
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Registration sources</p>
              {Object.entries(g.sources ?? {}).length === 0
                ? <p className="text-white/60">No source records yet.</p>
                : Object.entries(g.sources ?? {}).map(([k, v]) => (
                  <p key={k} className="text-xs text-white/80">{k}: {String(v)}</p>
                ))}
              <p className="mt-1.5 font-bold">Acquisition cost</p>
              <p className="text-xs text-white/75">{g.acquisitionCost?.note}</p>
              {(g.acquisitionCost?.byCurrency ?? []).map((c: AnyRec) => (
                <p key={c.currency} className="text-xs text-white/80">
                  {c.spend.toFixed(2)} {c.currency} spent · {c.perRegistration === null ? "—" : `${c.perRegistration.toFixed(2)} ${c.currency}`} per registration
                </p>
              ))}
            </div>
            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Referral funnel</p>
              <p className="text-xs leading-relaxed text-white/80">
                Codes issued {g.referral?.codesIssued ?? 0} · referred registrations {g.referral?.referredRegistrations ?? 0}
                {" "}({g.referral?.conversionPct === null ? "—" : `${g.referral?.conversionPct}%`} of registrations) ·
                heroes {g.referral?.heroesCreated ?? 0} · tutorial {g.referral?.tutorialComplete ?? 0} ·
                total Lv 20 {g.referral?.totalLevel20 ?? 0} · guild {g.referral?.guildJoined ?? 0} ·
                flagged {g.referral?.flagged ?? 0} · confirmed abuse {g.referral?.confirmedAbuse ?? 0} ·
                rewards paid {g.referral?.rewardsPaidGold ?? 0} SNOW GOLD (cap {g.referral?.monthlyCapGold ?? 0}/referrer/month)
              </p>
              {(g.referral?.records ?? []).map((r: AnyRec) => (
                <div key={r.referredAccountId} className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                  <span className="flex-1">
                    <b>{r.referredHero ?? r.referred}</b> referred by <b>{r.referrerHero ?? r.referrer}</b>
                    {" "}· {new Date(r.at).toLocaleDateString()} · {r.review}
                    {r.flagReasons?.length > 0 && <span className="block text-amber-200">{r.flagReasons.join("; ")}</span>}
                  </span>
                  {can("referral_review") && r.review === "flagged" && (
                    <>
                      <button aria-label={`Clear referral for ${r.referred}`} className={smallBtn}
                        onClick={() => void act({ action: "referral_review", referredAccountId: r.referredAccountId, decision: "clear" })}>
                        Clear (genuine)
                      </button>
                      <button aria-label={`Confirm duplicate referral for ${r.referred}`}
                        className="rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold"
                        onClick={() => void act({ action: "referral_review", referredAccountId: r.referredAccountId, decision: "confirm" })}>
                        Confirm duplicate
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
            {can("growth_manage") && (
              <div className="ck-card rounded-2xl p-3">
                <p className="font-bold">Scheduled announcements</p>
                <label className={labelCls} htmlFor="ann-title">Title</label>
                <input id="ann-title" {...FIELDS.admin.title} className={inputCls} value={annForm.title}
                  onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} placeholder="Winter Festival begins" />
                <label className={labelCls} htmlFor="ann-body">Body</label>
                <textarea id="ann-body" {...FIELDS.admin.body} className={inputCls} rows={2} value={annForm.body}
                  onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })}
                  placeholder="What is happening, where, and until when?" />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls} htmlFor="ann-starts">Starts (empty = now)</label>
                    <input id="ann-starts" type="datetime-local" className={inputCls} value={annForm.startsAt}
                      onChange={(e) => setAnnForm({ ...annForm, startsAt: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="ann-ends">Ends (empty = +7 days)</label>
                    <input id="ann-ends" type="datetime-local" className={inputCls} value={annForm.endsAt}
                      onChange={(e) => setAnnForm({ ...annForm, endsAt: e.target.value })} />
                  </div>
                </div>
                <button className="ck-btn-primary mt-2.5 rounded-full px-5 py-2 font-black"
                  onClick={() => void act({
                    action: "announcement_create", title: annForm.title.trim(), body: annForm.body.trim(),
                    startsAt: annForm.startsAt ? new Date(annForm.startsAt).toISOString() : undefined,
                    endsAt: annForm.endsAt ? new Date(annForm.endsAt).toISOString() : undefined,
                  }).then((r) => { if (r?.ok) setAnnForm({ title: "", body: "", startsAt: "", endsAt: "" }); })}>
                  Publish / schedule announcement
                </button>
                {(g.announcements ?? []).map((ann: AnyRec) => (
                  <div key={ann.id} className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                    <span className="flex-1">
                      <b>{ann.title}</b> {ann.live ? <span className="font-black text-emerald-300">LIVE</span> : <span className="text-white/55">scheduled/ended</span>}
                      <span className="block text-white/65">{ann.body}</span>
                      <span className="text-white/50">{new Date(ann.startsAt).toLocaleString()} → {new Date(ann.endsAt).toLocaleString()}</span>
                    </span>
                    <button aria-label={`Delete announcement ${ann.title}`} className={smallBtn}
                      onClick={() => void act({ action: "announcement_delete", announcementId: ann.id })}>Delete</button>
                  </div>
                ))}
              </div>
            )}
            {can("growth_manage") && (
              <div className="ck-card rounded-2xl p-3">
                <p className="font-bold">Beta invite requests</p>
                {(g.inviteRequests ?? []).length === 0 && <p className="text-white/60">No invite requests yet.</p>}
                {(g.inviteRequests ?? []).map((r: AnyRec) => (
                  <div key={r.id} className="mt-1.5 rounded-xl bg-black/25 px-3 py-2 text-xs">
                    <p><b>{r.contact}</b> · {r.status} · {new Date(r.at).toLocaleString()}
                      {r.desiredUsername ? ` · wants @${r.desiredUsername}` : ""}
                      {r.referralCode ? ` · referral ${r.referralCode}` : ""} · source {r.source}</p>
                    {r.message && <p className="text-white/70">{r.message}</p>}
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {(["invited", "declined", "pending"] as const).map((s) => (
                        <button key={s} aria-label={`Mark invite request from ${r.contact} as ${s}`} className={smallBtn}
                          onClick={() => void act({ action: "invite_request_update", inviteRequestId: r.id, requestStatus: s })}>
                          {s}
                        </button>
                      ))}
                      <button aria-label={`Delete invite request from ${r.contact}`}
                        className="rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold"
                        onClick={() => void act({ action: "invite_request_update", inviteRequestId: r.id, requestStatus: "deleted" })}>
                        Delete contact
                      </button>
                    </span>
                  </div>
                ))}
                <p className="mt-1.5 text-xs text-white/55">
                  Create invite codes in Beta &amp; Support, then send them through your own channel.
                  Contacts are stored only to send invites; delete them when done.
                </p>
              </div>
            )}
            {can("creator_manage") && (
              <div className="ck-card rounded-2xl p-3">
                <p className="font-bold">Creator program</p>
                {(g.creators ?? []).length === 0 && <p className="text-white/60">No creator applications yet.</p>}
                {(g.creators ?? []).map((c: AnyRec) => (
                  <div key={c.accountId} className="mt-1.5 rounded-xl bg-black/25 px-3 py-2 text-xs">
                    <p><b>{c.hero ?? c.username}</b> · {c.status} · {c.platform} · applied {new Date(c.appliedAt).toLocaleDateString()}</p>
                    {c.channelUrl && <p><a className="text-sky-300 underline" href={c.channelUrl} target="_blank" rel="noreferrer">{c.channelUrl}</a></p>}
                    {c.audienceNote && <p className="text-white/70">{c.audienceNote}</p>}
                    <p className="text-white/75">
                      Verified referrals {c.referredRegistrations} · reached total Lv 20: {c.referredLevel20} ·
                      bonus paid {c.bonusPaidGold} SNOW GOLD ({c.bonusGold} per verified hero, owner-approved only)
                    </p>
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {(["approved", "rejected", "suspended"] as const).map((d) => (
                        <button key={d} aria-label={`Mark creator ${c.username} as ${d}`} className={smallBtn}
                          onClick={() => void act({ action: "creator_review", targetAccountId: c.accountId, decision: d })}>
                          {d}
                        </button>
                      ))}
                      {c.status === "approved" && (
                        <button aria-label={`Approve creator bonus payout for ${c.username}`}
                          className="rounded-full bg-amber-400 px-3 py-1.5 text-xs font-black text-black"
                          onClick={() => void act({ action: "creator_payout_approve", targetAccountId: c.accountId })}>
                          Approve bonus payout
                        </button>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {can("growth_manage") && (
              <div className="ck-card rounded-2xl p-3">
                <p className="font-bold">Social media drafts (owner approval — never auto-posted)</p>
                <div className="mt-1.5 flex flex-wrap items-end gap-2">
                  <div className="min-w-44 flex-1">
                    <label className={labelCls} htmlFor="draft-kind">Draft kind</label>
                    <select id="draft-kind" value={draftKind} onChange={(e) => setDraftKind(e.target.value)} className={inputCls}>
                      <option value="weekly_update">Weekly update</option>
                      <option value="event_spotlight">Event spotlight</option>
                      <option value="boss_call">Boss call</option>
                      <option value="invite_wave">Invite wave</option>
                      <option value="milestone">Milestone</option>
                    </select>
                  </div>
                  <button className="ck-btn-primary rounded-full px-5 py-2.5 font-black"
                    onClick={() => void act({ action: "social_draft_generate", draftKind })}>
                    Generate draft from real data
                  </button>
                </div>
                {(g.socialDrafts ?? []).map((d: AnyRec) => (
                  <div key={d.id} className="mt-1.5 rounded-xl bg-black/25 px-3 py-2 text-xs">
                    <p className="font-bold">{d.kind} · {d.status} · {new Date(d.createdAt).toLocaleString()}</p>
                    <p className="mt-0.5 leading-relaxed text-white/85">{d.text}</p>
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      <button aria-label="Copy social draft" className={smallBtn}
                        onClick={() => { void navigator.clipboard?.writeText(d.text).then(() => toast("Draft copied. Post it manually only after owner approval.")); }}>
                        Copy
                      </button>
                      {(["approved", "discarded", "draft"] as const).map((s) => (
                        <button key={s} aria-label={`Mark draft as ${s}`} className={smallBtn}
                          onClick={() => void act({ action: "social_draft_update", draftId: d.id, draftStatus: s })}>
                          {s}
                        </button>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {can("growth_manage") && (
              <div className="ck-card rounded-2xl p-3">
                <p className="font-bold">Advertising spend (actual spend only)</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className={labelCls} htmlFor="ad-campaign">Campaign</label>
                    <input id="ad-campaign" {...FIELDS.admin.campaign} className={inputCls} value={adForm.campaign}
                      onChange={(e) => setAdForm({ ...adForm, campaign: e.target.value })} placeholder="December invite wave" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="ad-amount">Amount spent</label>
                    <input id="ad-amount" inputMode="decimal" className={inputCls} value={adForm.amount}
                      onChange={(e) => setAdForm({ ...adForm, amount: e.target.value })} placeholder="25.00" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="ad-currency">Currency</label>
                    <input id="ad-currency" {...FIELDS.admin.currency} className={inputCls} value={adForm.currency}
                      onChange={(e) => setAdForm({ ...adForm, currency: e.target.value.toUpperCase() })} placeholder="USD" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="ad-notes">Note</label>
                    <input id="ad-notes" {...FIELDS.admin.notes} className={inputCls} value={adForm.notes}
                      onChange={(e) => setAdForm({ ...adForm, notes: e.target.value })} placeholder="Where it ran" />
                  </div>
                </div>
                <button className="ck-btn-primary mt-2.5 rounded-full px-5 py-2 font-black"
                  onClick={() => {
                    const amountMinor = Math.round(Number(adForm.amount) * 100);
                    if (!Number.isFinite(amountMinor) || amountMinor <= 0) { toast("Enter the actual amount spent.", false); return; }
                    void act({
                      action: "ad_spend_add", campaign: adForm.campaign.trim() || "Campaign",
                      amountMinor, currency: adForm.currency.trim() || "USD", notes: adForm.notes.trim(),
                    }).then((r) => { if (r?.ok) setAdForm({ campaign: "", amount: "", currency: "USD", notes: "" }); });
                  }}>
                  Record ad spend
                </button>
                {(g.adSpend ?? []).map((s: AnyRec) => (
                  <div key={s.id} className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                    <span className="flex-1"><b>{s.campaign}</b> · {s.amount.toFixed(2)} {s.currency} · {new Date(s.at).toLocaleDateString()}{s.note ? ` · ${s.note}` : ""}</span>
                    <button aria-label={`Delete ad spend ${s.campaign}`} className={smallBtn}
                      onClick={() => void act({ action: "ad_spend_delete", expenseId: s.id })}>Delete</button>
                  </div>
                ))}
              </div>
            )}
            <div className="ck-card rounded-2xl p-3">
              <p className="font-bold">Weekly growth report (generated from real records)</p>
              <pre className="mt-1.5 whitespace-pre-wrap rounded-xl bg-black/30 px-3.5 py-2.5 text-xs leading-relaxed text-white/85">
                {g.weeklyReport ?? "No report data yet."}
              </pre>
              <button className={smallBtn}
                onClick={() => { void navigator.clipboard?.writeText(g.weeklyReport ?? "").then(() => toast("Weekly growth report copied.")); }}>
                Copy report
              </button>
            </div>
          </div>
        );
      })()}

      {tab === "exports" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="DAU / WAU / MAU" value={`${a.analytics?.dau ?? 0} / ${a.analytics?.wau ?? 0} / ${a.analytics?.mau ?? 0}`} />
            <Stat label="Retention (7d)" value={a.analytics?.retention7dPct === null || a.analytics?.retention7dPct === undefined ? "—" : `${a.analytics.retention7dPct}%`} sub={`cohort ${a.analytics?.retentionCohort ?? 0}`} />
            <Stat label="Cosmetic sales" value={`${a.analytics?.cosmeticPurchases ?? 0}`} sub={`${(a.analytics?.cosmeticSalesGold ?? 0).toLocaleString()} SNOW GOLD`} />
          </div>
          <div className="ck-card rounded-2xl p-3">
            <p className="font-bold">Generate report</p>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Export format">
              {(["csv", "json"] as const).map((f) => (
                <button key={f} aria-label={`Export format ${f.toUpperCase()}`} aria-pressed={reportFormat === f}
                  onClick={() => setReportFormat(f)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold ${reportFormat === f ? "bg-amber-400 text-black" : "bg-white/15"}`}>
                  {f.toUpperCase()}</button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {([
                ["daily_players", " Daily players", "overview"], ["weekly_activity", " Weekly activity", "overview"],
                ["monthly_economy", "Monthly economy", "economy_view"], ["events", " Events", "events_manage"],
                ["marketplace", " Marketplace", "economy_view"], ["security", " Security", "security_view"],
                ["revenue", " Verified revenue", "sponsors_manage"], ["sponsors", " Sponsors", "sponsors_manage"],
                ["players", " Players", "overview"], ["ledger", " Ledger", "economy_view"],
              ] as [string, string, string][]).filter(([, , perm]) => can(perm)).map(([type, label]) => (
                <button key={type} aria-label={`Export ${label} report`} className={smallBtn}
                  onClick={() => void exportReport(type)}>{label}</button>
              ))}
            </div>
            <p className="mt-2 text-xs text-white/60">
              Reports are generated from real records only. Verified revenue includes staff-recorded sponsorship
              payments; with no payment provider connected, other real-money revenue is $0.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function FeedbackSection({ state, run }: PanelProps) {
  const [category, setCategory] = useState("gameplay");
  const [satisfaction, setSatisfaction] = useState(0);
  const [visual, setVisual] = useState(0);
  const [performance, setPerformance] = useState(0);
  const [device, setDevice] = useState("unknown");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const mine = state.phase8?.myFeedback ?? [];
  const inputCls = "mt-1 w-full rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40";
  const ratingRow = (label: string, value: number, set: (n: number) => void) => (
    <div className="mt-3">
      <p className="text-sm font-semibold">{label}</p>
      <div className="mt-1 flex gap-1.5" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-label={`${label} ${n} of 5`} aria-pressed={value === n}
            onClick={() => { set(n); setError(""); }}
            className={`ck-tab flex-1 rounded-full py-2 text-sm font-black ${value === n ? "ck-tab-active" : "bg-white/10"}`}>
            {n}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="ck-card rounded-2xl p-3">
      <h3 className="flex items-center gap-2 font-serif font-bold">
        <Icon name="sparkle" size={17} className="text-amber-300" /> Player feedback — Global Beta
      </h3>
      <p className="mt-1 text-sm text-white/75">
        Your ratings shape the Global Beta release decision. Feedback is private to the
        beta team (your hero name is shown for follow-up); never include your password
        or recovery code. You can delete your own entries below.
      </p>
      <label className="mt-3 block text-sm font-semibold" htmlFor="feedback-category">Feedback type</label>
      <select id="feedback-category" value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
        <option value="gameplay">Gameplay satisfaction</option>
        <option value="visuals">Visual quality</option>
        <option value="performance">Performance</option>
        <option value="bug">Bug report</option>
        <option value="feature">Requested feature</option>
        <option value="purchase">Purchase experience</option>
      </select>
      {category === "purchase" && (
        <p className="mt-1 text-sm text-amber-200">
          Payments are not enabled and nothing is on sale for real money — tell us about
          the SNOW GOLD cosmetic store experience instead.
        </p>
      )}
      {ratingRow("Overall satisfaction (required)", satisfaction, setSatisfaction)}
      {ratingRow("Visual quality", visual, setVisual)}
      {ratingRow("Performance on this device", performance, setPerformance)}
      <label className="mt-3 block text-sm font-semibold" htmlFor="feedback-device">Device</label>
      <select id="feedback-device" value={device} onChange={(e) => setDevice(e.target.value)} className={inputCls}>
        <option value="mobile">Mobile phone</option>
        <option value="tablet">Tablet</option>
        <option value="desktop">Desktop / laptop</option>
        <option value="unknown">Prefer not to say</option>
      </select>
      <label className="mt-3 block text-sm font-semibold" htmlFor="feedback-message">Message</label>
      <textarea id="feedback-message" {...FIELDS.playerFeedback.message} value={message} rows={3}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="What worked, what broke, what should we build or fix next?"
        className={inputCls} />
      {error && <p className="mt-1 text-sm font-semibold text-red-300">{error}</p>}
      <button className="ck-btn-primary mt-3 w-full rounded-full py-2.5 font-black"
        onClick={() => {
          if (satisfaction < 1) { setError("Pick an overall satisfaction rating (1-5) first."); return; }
          void run(api.playerFeedback({
            action: "submit",
            category: category as "gameplay" | "visuals" | "performance" | "bug" | "feature" | "purchase",
            satisfaction,
            ...(visual > 0 ? { visualRating: visual } : {}),
            ...(performance > 0 ? { performanceRating: performance } : {}),
            message: message.trim(),
            device: device as "mobile" | "desktop" | "tablet" | "unknown",
          })).then((r) => {
            if (r?.ok) { setMessage(""); setSatisfaction(0); setVisual(0); setPerformance(0); }
          });
        }}>
        Send feedback
      </button>
      {mine.length > 0 && (
        <div className="mt-3 flex flex-col gap-1.5">
          <p className="text-sm font-bold">Your feedback</p>
          {mine.map((f) => (
            <div key={f.id} className="rounded-xl bg-black/25 px-3 py-2 text-sm">
              <p className="font-semibold">
                {f.category} · satisfaction {f.satisfaction}/5
                {f.visualRating ? ` · visuals ${f.visualRating}/5` : ""}
                {f.performanceRating ? ` · performance ${f.performanceRating}/5` : ""}{" "}
                <span className="text-xs font-bold text-amber-200">{f.status}</span>
              </p>
              {f.message && <p className="text-white/70">{f.message}</p>}
              <p className="mt-0.5 text-xs text-white/50">{new Date(f.createdAt).toLocaleString()} · {f.device}</p>
              <button aria-label={`Delete feedback ${f.id}`} className={smallBtn + " mt-1"}
                onClick={() => void run(api.playerFeedback({ action: "delete", feedbackId: f.id }))}>
                Delete this feedback
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SupportSection({ state, run }: PanelProps) {
  const [kind, setKind] = useState<"bug" | "support">("bug");
  const [category, setCategory] = useState("gameplay");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [error, setError] = useState("");
  const tickets = state.phase8?.myTickets ?? [];
  const inputCls = "mt-1 w-full rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40";
  return (
    <div className="ck-card rounded-2xl p-3">
      <h3 className="flex items-center gap-2 font-serif font-bold"><Icon name="bug" size={17} className="text-amber-300" /> Bug reports & player support</h3>
      <p className="mt-1 text-sm text-white/75">
        Found a bug or need help? Staff reply here. Never share your password or recovery code in a ticket.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-1.5" role="group" aria-label="Ticket type">
        {([["bug", "bug", "Bug report"], ["support", "ticket", "Support"]] as const).map(([k, icon, label]) => (
          <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}
            className={`ck-tab flex items-center justify-center gap-1.5 rounded-full py-2 text-sm font-bold ${kind === k ? "ck-tab-active" : "bg-white/10"}`}><Icon name={icon} size={15} /> {label}</button>
        ))}
      </div>
      <label className="mt-3 block text-sm font-semibold" htmlFor="ticket-category">Category</label>
      <select id="ticket-category" value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
        <option value="gameplay">Gameplay</option>
        <option value="account">Account</option>
        <option value="account_recovery">Account recovery (lost password / recovery code)</option>
        <option value="economy">SNOW GOLD / marketplace</option>
        <option value="purchase_dispute">Purchase dispute</option>
        <option value="refund_request">Refund request</option>
        <option value="moderation_appeal">Moderation appeal (mute / suspension)</option>
        <option value="multiplayer">Multiplayer / chat</option>
        <option value="technical">Technical / loading</option>
        <option value="other">Other</option>
      </select>
      {(category === "purchase_dispute" || category === "refund_request") && (
        <p className="mt-1 text-sm text-amber-200">Payments are not enabled and nothing is on sale for real money, so there is no real-money charge to dispute or refund. If SNOW GOLD is missing, tell us the item and time and staff will check your ledger.</p>
      )}
      {category === "account_recovery" && (
        <p className="mt-1 text-sm text-amber-200">Staff can never see or reset your password. If you still have your recovery code, use “Forgot password” on the login screen. Never share your password or recovery code in a ticket.</p>
      )}
      <label className="mt-3 block text-sm font-semibold" htmlFor="ticket-title">Title</label>
      <input id="ticket-title" {...FIELDS.supportTicket.title} value={title}
        onChange={(e) => { setTitle(e.target.value); setError(""); }}
        placeholder={kind === "bug" ? "e.g. Gather button does nothing in the mines" : "e.g. I lost my recovery code"}
        className={inputCls} />
      <label className="mt-3 block text-sm font-semibold" htmlFor="ticket-detail">Details</label>
      <textarea id="ticket-detail" {...FIELDS.supportTicket.detail} value={detail} rows={3}
        onChange={(e) => setDetail(e.target.value)}
        placeholder="What happened? Where were you in the kingdom? Steps to reproduce help a lot."
        className={inputCls} />
      {error && <p className="mt-1 text-sm font-semibold text-red-300">{error}</p>}
      <button className="mt-3 w-full rounded-full bg-[#1e8a4c] py-2.5 font-bold"
        onClick={() => {
          if (title.trim().length < 3) { setError("Give your report a short title (3+ characters)."); return; }
          void run(api.supportTicket({
            action: "create", kind,
            category: category as "gameplay" | "account" | "account_recovery" | "economy" | "purchase_dispute" | "refund_request" | "moderation_appeal" | "multiplayer" | "technical" | "other",
            title: title.trim(), detail: detail.trim(),
          })).then((r) => { if (r?.ok) { setTitle(""); setDetail(""); } });
        }}>
        Send {kind === "bug" ? "bug report" : "support request"}
      </button>
      {tickets.length > 0 && (
        <div className="mt-3 flex flex-col gap-1.5">
          <p className="text-sm font-bold">Your tickets</p>
          {tickets.map((t) => (
            <div key={t.id} className="rounded-xl bg-black/25 px-3 py-2 text-sm">
              <p className="font-semibold">
                {t.kind === "bug" ? "" : ""} #{t.id} {t.title}{" "}
                <span className="text-xs font-bold text-amber-200">{t.status.replace(/_/g, " ")}</span>
              </p>
              {t.detail && <p className="text-white/70">{t.detail}</p>}
              {t.staffReply && <p className="mt-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-emerald-100"> Staff: {t.staffReply}</p>}
              <p className="mt-0.5 text-xs text-white/50">{new Date(t.createdAt).toLocaleString()}</p>
              {t.status !== "closed" && t.status !== "resolved" && (
                <button aria-label={`Close ticket ${t.id}`} className={smallBtn + " mt-1"}
                  onClick={() => void run(api.supportTicket({ action: "close", ticketId: t.id }))}>
                  Close ticket
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


function KingdomPlusPanel({ state, ch, run, setPanel }: PanelProps) {
  const [tab, setTab] = useState<"guide" | "membership" | "season">("guide");
  const [slotName, setSlotName] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const cat = state.catalog.commercial;
  const com = state.commercial;
  if (!cat || !com) {
    return <p className="text-sm text-white/75">Kingdom Plus loads with your hero. Reopen this panel in a moment.</p>;
  }
  const today = new Date().toISOString().slice(0, 10);
  const dailyReady = ch.lastDaily !== today;
  const resetsIn = Math.max(0, new Date(com.goals.dailyResetsAt).getTime() - Date.now());
  const resetLabel = `${Math.floor(resetsIn / 3600_000)}h ${Math.floor((resetsIn % 3600_000) / 60_000)}m`;
  const starterQuests = ["q1", "story1", "daily_wood"]
    .map((id) => state.catalog.quests.find((q) => q.id === id))
    .filter((q): q is NonNullable<typeof q> => !!q);
  const productCard = (product: (typeof cat.membershipPlans)[number], ownedLabel: string | null) => (
    <div key={product.id} className="ck-card rounded-3xl p-4">
      <p className="flex flex-wrap items-center gap-2 font-serif text-lg font-black text-amber-100">
        <Icon name="crown" size={20} className="text-amber-300" /> {product.name}
        <span className="rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-black text-white/85">NOT YET ON SALE</span>
        {ownedLabel && <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-black text-white">{ownedLabel}</span>}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-white/80">{product.desc}</p>
      <p className="mt-2 text-sm font-black text-amber-200">{product.priceLabel}</p>
      <ul className="mt-2 flex flex-col gap-1 text-sm text-white/80">
        {product.benefits.map((b) => (
          <li key={b} className="flex items-start gap-2">
            <Icon name="check" size={15} className="mt-0.5 shrink-0 text-emerald-300" /> {b}
          </li>
        ))}
      </ul>
      {product.grantsCosmetics.length > 0 && (
        <p className="mt-2 text-xs text-white/60">
          Includes: {product.grantsCosmetics.map((id) => state.catalog.cosmetics.find((c) => c.id === id)?.name ?? id).join(", ")}.
        </p>
      )}
      <button disabled aria-label={`${product.name} is not yet on sale`}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-white/12 py-2.5 font-black text-white/60">
        <Icon name="lock" size={16} /> Not yet on sale — payments not enabled
      </button>
      <button aria-label={`Try to buy ${product.name} (payments disabled)`} className={`${smallBtn} mt-2`}
        onClick={() => void run(api.commercialAction({ action: "purchase", productId: product.id }))}>
        Why can't I buy this yet?
      </button>
    </div>
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-3xl bg-gradient-to-br from-[#7c1d12] via-[#14532d] to-[#0d2f3a] p-4">
        <p className="flex items-center gap-2 font-serif text-xl font-black">
          <Icon name="crown" size={24} className="text-amber-300" /> Kingdom Plus
          {com.membership.active && <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-black text-black">MEMBER</span>}
          {com.seasonPass.premium && <span className="rounded-full bg-sky-400 px-2.5 py-0.5 text-[11px] font-black text-black">SEASON PREMIUM</span>}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-white/85">
          The core game is free forever. Membership and the season pass are cosmetic/social only —
          no combat strength, XP or ranking advantage, no gambling, no loot boxes.
          <b> Payments are not enabled and nothing here is on sale yet</b>; staff test grants are labelled as grants, never sales.
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-black/30 p-2.5">
            <p className="font-serif text-lg font-black text-amber-300">{com.onboarding.doneCount}/{com.onboarding.total}</p>
            <p className="text-[11px] text-white/70">Tutorial steps</p>
          </div>
          <div className="rounded-2xl bg-black/30 p-2.5">
            <p className="font-serif text-lg font-black text-amber-300">{com.seasonPass.points}</p>
            <p className="text-[11px] text-white/70">Season points</p>
          </div>
          <div className="rounded-2xl bg-black/30 p-2.5">
            <p className="font-serif text-lg font-black text-amber-300">{dailyReady ? "Ready" : `Streak ${com.goals.dailyStreak}`}</p>
            <p className="text-[11px] text-white/70">Daily gift · resets {resetLabel}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Kingdom Plus sections">
        {([["guide", "compass", "Guide"], ["membership", "crown", "Membership"], ["season", "snow", "Season Pass"]] as const).map(([t, icon, label]) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} aria-label={`Open ${label} section`}
            className={`ck-tab flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-bold sm:text-sm ${tab === t ? "ck-tab-active" : "bg-white/10"}`}>
            <Icon name={icon} size={16} /> {label}
          </button>
        ))}
      </div>

      {tab === "guide" && (
        <>
          <div className="ck-card rounded-3xl p-4">
            <p className="flex items-center gap-2 font-serif text-lg font-black">
              <Icon name="target" size={20} className="text-amber-300" /> Guided tutorial
              <span className="text-sm text-white/65">{com.onboarding.doneCount}/{com.onboarding.total} complete</span>
            </p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/50" role="progressbar"
              aria-label="Tutorial progress" aria-valuenow={com.onboarding.doneCount} aria-valuemax={com.onboarding.total}>
              <div className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all"
                style={{ width: `${Math.round((com.onboarding.doneCount / Math.max(1, com.onboarding.total)) * 100)}%` }} />
            </div>
            <div className="mt-3 flex flex-col gap-2">
              {com.onboarding.steps.map((step, i) => (
                <div key={step.id} className={`rounded-2xl p-3 ${step.claimed ? "bg-emerald-500/12" : step.done ? "bg-amber-400/15 ring-1 ring-amber-300/50" : "bg-black/25"}`}>
                  <p className="flex items-center gap-2 font-bold">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${step.claimed ? "bg-emerald-500 text-white" : "bg-amber-400 text-black"}`}>
                      {step.claimed ? "✓" : i + 1}
                    </span>
                    {step.title}
                    <span className="ml-auto shrink-0 text-xs text-amber-200">{step.progress}/{step.target} · +{step.rewardGold} SNOW GOLD</span>
                  </p>
                  <p className="mt-1 text-sm text-white/75">{step.desc}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {!step.done && (
                      <button className={smallBtn} aria-label={`${step.actionLabel} for tutorial step ${step.title}`}
                        onClick={() => setPanel(step.panel as Panel)}>{step.actionLabel}</button>
                    )}
                    {step.done && !step.claimed && (
                      <button className="rounded-full bg-[#1e8a4c] px-4 py-1.5 text-xs font-black"
                        aria-label={`Claim tutorial reward for ${step.title}`}
                        onClick={() => void run(api.commercialAction({ action: "tutorial_claim", stepId: step.id }))}>
                        Claim +{step.rewardGold} SNOW GOLD
                      </button>
                    )}
                    {step.claimed && <span className="text-xs font-bold text-emerald-300">Reward claimed ✓</span>}
                  </div>
                </div>
              ))}
            </div>
            {com.onboarding.complete && (
              <p className="mt-3 rounded-2xl bg-emerald-500/15 p-3 text-sm font-bold text-emerald-100">
                🎓 Tutorial complete. Next goals: {com.goals.nextUnlocks.map((u) => `${u.label} (${u.detail})`).join(" · ")}
              </p>
            )}
            <button className={`${smallBtn} mt-3`} aria-label="Replay the welcome tutorial"
              onClick={() => void run(api.commercialAction({ action: "restart_onboarding" }))}>
              Replay welcome tutorial
            </button>
          </div>

          <div className="ck-card rounded-3xl p-4">
            <p className="flex items-center gap-2 font-serif text-lg font-black">
              <Icon name="scroll" size={20} className="text-amber-300" /> Guided starter quests
            </p>
            <p className="mt-1 text-sm text-white/75">Real quests from the journal — accept, play, claim. Progress is verified by the server.</p>
            <div className="mt-2 flex flex-col gap-2">
              {starterQuests.map((q) => {
                const active = q.id in ch.activeQuests;
                const done = ch.doneQuests.includes(q.id) && !q.repeat;
                const progress = active
                  ? Math.max(0, Math.min(q.target, (ch.counters[q.counter] ?? 0) - (ch.activeQuests[q.id] ?? 0))) : 0;
                return (
                  <div key={q.id} className="flex items-center gap-3 rounded-2xl bg-black/25 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{q.name}</p>
                      <p className="text-sm text-white/70">{q.desc}</p>
                      <p className="text-xs text-amber-200">{q.xp} {q.skill} XP · {q.gold} SNOW GOLD{active ? ` · ${progress}/${q.target}` : ""}</p>
                    </div>
                    {done ? <span className="shrink-0 rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-black">Done ✓</span>
                      : active ? (
                        <button className="shrink-0 rounded-full bg-[#1e8a4c] px-4 py-2 text-sm font-black disabled:opacity-35"
                          disabled={progress < q.target} aria-label={`Claim starter quest ${q.name}`}
                          onClick={() => void run(api.questAction({ questId: q.id, action: "claim" }))}>Claim</button>
                      ) : (
                        <button className="ck-btn-primary shrink-0 rounded-full px-4 py-2 text-sm font-black"
                          aria-label={`Accept starter quest ${q.name}`}
                          onClick={() => void run(api.questAction({ questId: q.id, action: "accept" }))}>Accept</button>
                      )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ck-card rounded-3xl p-4">
            <p className="flex items-center gap-2 font-serif text-lg font-black">
              <Icon name="compass" size={20} className="text-amber-300" /> Progression goals
            </p>
            <div className="mt-2 flex flex-col gap-1.5 text-sm">
              <p className="flex justify-between rounded-xl bg-black/25 px-3 py-2">
                <span>Daily gift</span>
                <b>{dailyReady ? "Ready to claim now" : `Claimed · streak ${com.goals.dailyStreak} · resets in ${resetLabel}`}</b>
              </p>
              {com.goals.nextUnlocks.map((u) => (
                <p key={u.label} className="flex justify-between rounded-xl bg-black/25 px-3 py-2">
                  <span>{u.label}</span><b>{u.detail}</b>
                </p>
              ))}
              <p className="flex justify-between rounded-xl bg-black/25 px-3 py-2">
                <span>Season pass</span>
                <b>{com.seasonPass.points}/{com.seasonPass.maxPoints} pts{com.seasonPass.nextTier ? ` · ${com.seasonPass.nextTier.remaining} to tier ${com.seasonPass.nextTier.tier}` : " · all tiers reached"}</b>
              </p>
              {(state.phase7?.customEvents ?? []).filter((e) => e.live).map((e) => (
                <p key={e.id} className="flex justify-between rounded-xl bg-black/25 px-3 py-2">
                  <span>Live event: {e.name}</span>
                  <b>ends {new Date(e.endsAt).toLocaleDateString()}</b>
                </p>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button className={smallBtn} onClick={() => setPanel("quests")}>Quest journal</button>
              <button className={smallBtn} onClick={() => setPanel("events")}>Seasonal events</button>
              <button className={smallBtn} onClick={() => setPanel("map")}>World map</button>
              <button className={smallBtn} onClick={() => setPanel("cosmetics")}>Cosmetic store</button>
            </div>
          </div>
        </>
      )}

      {tab === "membership" && (
        <>
          <div className="ck-card rounded-3xl p-4">
            <p className="font-serif text-lg font-black">Your membership</p>
            {com.membership.active ? (
              <>
                <p className="mt-1 text-sm text-white/85">
                  <b className="text-amber-200">{cat.membershipPlans.find((pl) => pl.id === com.membership.planId)?.name ?? com.membership.planId}</b>
                  {" "}· {com.membership.status === "cancelled" ? "cancelled — benefits continue until" : "active until"}{" "}
                  {com.membership.expiresAt ? new Date(com.membership.expiresAt).toLocaleDateString() : "—"}
                  {com.membership.source === "admin_grant" ? " · staff test grant (not a purchase)" : ""}
                </p>
                <p className="mt-1 text-xs text-white/65">
                  Benefits are cosmetic/social only. Cancelling stops renewal; benefits continue to expiry. Nothing was charged while payments are disabled.
                </p>
                {com.membership.status === "active" && (!confirmCancel ? (
                  <button className={`${smallBtn} mt-3`} aria-label="Cancel membership"
                    onClick={() => setConfirmCancel(true)}>Cancel membership…</button>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button className="rounded-full bg-red-600 px-4 py-1.5 text-xs font-black"
                      aria-label="Confirm cancel membership"
                      onClick={() => { setConfirmCancel(false); void run(api.commercialAction({ action: "cancel_membership" })); }}>
                      Yes, cancel (keep benefits to expiry)
                    </button>
                    <button className={smallBtn} onClick={() => setConfirmCancel(false)}>Keep membership</button>
                  </div>
                ))}
              </>
            ) : (
              <p className="mt-1 text-sm text-white/80">
                No active membership{com.membership.status === "expired" ? " — your previous membership expired" : ""}
                {com.membership.status === "revoked" ? " — membership was revoked by staff" : ""}.
                The full game stays free; membership only adds cosmetics, a badge, appearance slots and social features.
              </p>
            )}
          </div>
          {cat.membershipPlans.map((plan) => productCard(plan,
            com.membership.active && com.membership.planId === plan.id ? "ACTIVE" : null))}
          {cat.supporterPacks.map((pack) => productCard(pack, null))}
          {(cat.collectionProducts ?? []).map((pack) => productCard(pack, null))}

          <div className="ck-card rounded-3xl p-4">
            <p className="flex items-center gap-2 font-serif text-lg font-black">
              <Icon name="gift" size={20} className="text-amber-300" /> Seasonal collections
            </p>
            <p className="mt-1 text-sm text-white/75">
              Fixed contents, listed in advance — no random loot boxes, ever. SNOW GOLD items are in
              Shop → Cosmetics; earnable and membership items say exactly how they are obtained.
            </p>
            <div className="mt-2 flex flex-col gap-2">
              {(cat.storeCollections ?? []).map((col) => (
                <div key={col.id} className="rounded-2xl bg-black/25 p-3">
                  <p className="font-bold">{col.icon} {col.name}</p>
                  <p className="mt-0.5 text-sm text-white/75">{col.desc}</p>
                  <p className="mt-1 text-xs text-white/60">
                    {col.cosmeticIds.map((id) => state.catalog.cosmetics.find((c) => c.id === id)?.name ?? id).join(" · ")}
                  </p>
                  <p className="mt-1 text-xs font-bold text-amber-200">{col.availability}</p>
                </div>
              ))}
            </div>
            <button className={`${smallBtn} mt-3`} onClick={() => setPanel("cosmetics")}>Open cosmetic store (SNOW GOLD)</button>
          </div>

          <div className="ck-card rounded-3xl p-4">
            <p className="flex items-center gap-2 font-serif text-lg font-black">
              <Icon name="scroll" size={20} className="text-amber-300" /> Purchase history & refunds
            </p>
            <p className="mt-1 text-sm text-white/75">{com.purchaseHistoryNote}</p>
            {(com.purchaseHistory ?? []).map((order) => (
              <p key={order.id} className="mt-1.5 flex flex-wrap justify-between gap-2 border-b border-white/10 py-1 text-sm text-white/85">
                <span><b>{order.productName}</b> · {order.status.replace(/_/g, " ")}</span>
                <span>{(order.amountMinor / 100).toFixed(2)} {order.currency}
                  {order.refundedMinor > 0 ? ` · refunded ${(order.refundedMinor / 100).toFixed(2)}` : ""}
                  {" · "}{new Date(order.at).toLocaleDateString()}</span>
              </p>
            ))}
            <p className="mt-2 text-xs text-white/60">
              When payments exist, every order will appear here with its status; refunds return to the
              original payment method and are shown on the order. Card details are never stored by the game.
              Until then, support can reverse SNOW GOLD cosmetic purchases — open a ticket in Settings.
            </p>
          </div>

          <div className="ck-card rounded-3xl p-4">
            <p className="flex items-center gap-2 font-serif text-lg font-black">
              <Icon name="shirt" size={20} className="text-amber-300" /> Appearance slots
              <span className="text-sm text-white/65">{com.appearanceSlots.length}/{com.appearanceSlotLimit}</span>
            </p>
            <p className="mt-1 text-sm text-white/75">
              Save outfit + hair + pet looks. Free heroes keep 1 slot; members get 5. Looks are cosmetic only.
            </p>
            <div className="mt-2 flex gap-1.5">
              <input aria-label="Appearance slot name" {...FIELDS.commercialAction.slotName} value={slotName}
                onChange={(e) => setSlotName(e.target.value)} placeholder="Slot name (optional)"
                className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/30 px-4 py-2 text-sm placeholder:text-white/40" />
              <button className="ck-btn-primary shrink-0 rounded-full px-4 py-2 text-sm font-black"
                aria-label="Save current look to an appearance slot"
                onClick={() => void run(api.commercialAction({
                  action: "save_slot", slotIndex: com.appearanceSlots.length, slotName: slotName.trim(),
                })).then((r) => { if (r?.ok) setSlotName(""); })}>
                Save look
              </button>
            </div>
            <div className="mt-2 flex flex-col gap-1.5">
              {com.appearanceSlots.map((slot, i) => (
                <div key={`${slot.name}-${i}`} className="flex items-center gap-2 rounded-2xl bg-black/25 px-3 py-2 text-sm">
                  <span className="h-7 w-7 shrink-0 rounded-full border border-white/25" style={{ background: OUTFITS[slot.outfit] ?? "#d63a2f" }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate"><b>{slot.name}</b> <span className="text-white/60">· {slot.outfit} outfit · {slot.hair} hair · {slot.pet}</span></span>
                  <button className={smallBtn} aria-label={`Load appearance slot ${slot.name}`}
                    onClick={() => void run(api.commercialAction({ action: "load_slot", slotIndex: i }))}>Load</button>
                  <button className={smallBtn} aria-label={`Delete appearance slot ${slot.name}`}
                    onClick={() => void run(api.commercialAction({ action: "delete_slot", slotIndex: i }))}>Delete</button>
                </div>
              ))}
              {com.appearanceSlots.length === 0 && <p className="text-sm text-white/60">No saved looks yet.</p>}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button className={smallBtn} aria-label="Use equipped emote"
                onClick={() => void run(api.commercialAction({ action: "use_emote" }))}>
                Use equipped emote{ch.equippedCosmetics.emote ? `: ${state.catalog.cosmetics.find((c) => c.id === ch.equippedCosmetics.emote)?.name ?? ""}` : " (none equipped)"}
              </button>
              <button className={smallBtn} onClick={() => setPanel("cosmetics")}>Cosmetic collection</button>
            </div>
          </div>
        </>
      )}

      {tab === "season" && (
        <>
          <div className="ck-card rounded-3xl p-4">
            <p className="flex flex-wrap items-center gap-2 font-serif text-lg font-black">
              <Icon name="snow" size={20} className="text-sky-300" /> {cat.season.name}
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${com.seasonPass.premium ? "bg-sky-400 text-black" : "bg-white/12 text-white/85"}`}>
                {com.seasonPass.premium ? "PREMIUM TRACK UNLOCKED" : "FREE TRACK"}
              </span>
            </p>
            <p className="mt-1 text-sm leading-relaxed text-white/80">{cat.season.desc}</p>
            <p className="mt-2 text-sm">
              <b className="text-amber-200">{com.seasonPass.points} / {com.seasonPass.maxPoints} season points</b>
              {com.seasonPass.nextTier
                ? <span className="text-white/75"> · {com.seasonPass.nextTier.remaining} pts to tier {com.seasonPass.nextTier.tier}</span>
                : <span className="text-emerald-300"> · every tier reached</span>}
              {com.seasonPass.premium && com.seasonPass.premiumSource === "admin_grant"
                ? <span className="block text-xs text-white/60">Premium unlocked by staff test grant — not a purchase.</span> : null}
            </p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/50" role="progressbar"
              aria-label="Season points" aria-valuenow={com.seasonPass.points} aria-valuemax={com.seasonPass.maxPoints}>
              <div className="h-full bg-gradient-to-r from-sky-400 to-amber-300 transition-all"
                style={{ width: `${Math.round((com.seasonPass.points / Math.max(1, com.seasonPass.maxPoints)) * 100)}%` }} />
            </div>
          </div>

          <div className="ck-card rounded-3xl p-4">
            <p className="font-serif text-lg font-black">Seasonal missions</p>
            <p className="mt-1 text-xs text-white/65">Same server counters as quests and events. Points cap per mission — no farming past the listed maximum, no paid shortcuts.</p>
            <div className="mt-2 flex flex-col gap-2">
              {com.seasonPass.missions.map((m) => (
                <div key={m.id} className="rounded-2xl bg-black/25 p-3">
                  <p className="flex justify-between gap-2 text-sm font-bold">
                    <span>{m.name} <span className="font-normal text-white/65">· {m.desc}</span></span>
                    <span className="shrink-0 text-amber-200">{m.progress}/{m.target} · {m.earned}/{m.points} pts</span>
                  </p>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/60" role="progressbar"
                    aria-label={`${m.name} progress`} aria-valuenow={m.progress} aria-valuemax={m.target}>
                    <div className={`h-full ${m.complete ? "bg-emerald-400" : "bg-gradient-to-r from-sky-400 to-amber-300"}`}
                      style={{ width: `${Math.round((m.progress / Math.max(1, m.target)) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="ck-card rounded-3xl p-4">
            <p className="font-serif text-lg font-black">Reward tracks</p>
            <p className="mt-1 text-xs text-white/65">
              Every reward is fixed and listed in advance. No random paid loot boxes, no XP or power for sale.
              Premium rewards need the premium track{com.seasonPass.premium ? " (unlocked on this hero)" : " (not on sale yet)"}.
            </p>
            <div className="mt-2 flex flex-col gap-2">
              {cat.season.tiers.map((tier) => {
                const reached = com.seasonPass.points >= tier.points;
                const freeClaimed = com.seasonPass.claimedFree.includes(tier.tier);
                const premiumClaimed = com.seasonPass.claimedPremium.includes(tier.tier);
                return (
                  <div key={tier.tier} className={`rounded-2xl p-3 ${reached ? "bg-amber-400/12 ring-1 ring-amber-300/40" : "bg-black/25"}`}>
                    <p className="flex justify-between text-sm font-black">
                      <span>Tier {tier.tier}</span>
                      <span className={reached ? "text-emerald-300" : "text-white/60"}>{tier.points} pts{reached ? " · reached" : ""}</span>
                    </p>
                    <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      <div className="rounded-xl bg-black/30 p-2.5">
                        <p className="text-[11px] font-black tracking-wide text-emerald-300">FREE TRACK</p>
                        <p className="mt-0.5 text-sm font-bold">{tier.free.label}</p>
                        {freeClaimed
                          ? <p className="mt-1.5 text-xs font-bold text-emerald-300">Claimed ✓</p>
                          : <button disabled={!reached} aria-label={`Claim season tier ${tier.tier} free reward`}
                              className="mt-1.5 rounded-full bg-[#1e8a4c] px-4 py-1.5 text-xs font-black disabled:opacity-35"
                              onClick={() => void run(api.commercialAction({ action: "season_claim", track: "free", tier: tier.tier }))}>
                              Claim free reward
                            </button>}
                      </div>
                      <div className="rounded-xl bg-black/30 p-2.5">
                        <p className="flex items-center gap-1 text-[11px] font-black tracking-wide text-sky-300">
                          PREMIUM TRACK {!com.seasonPass.premium && <Icon name="lock" size={11} />}
                        </p>
                        <p className="mt-0.5 text-sm font-bold">{tier.premium.label}</p>
                        {premiumClaimed
                          ? <p className="mt-1.5 text-xs font-bold text-emerald-300">Claimed ✓</p>
                          : <button disabled={!reached || !com.seasonPass.premium}
                              aria-label={`Claim season tier ${tier.tier} premium reward`}
                              className="mt-1.5 rounded-full bg-sky-600 px-4 py-1.5 text-xs font-black disabled:opacity-35"
                              onClick={() => void run(api.commercialAction({ action: "season_claim", track: "premium", tier: tier.tier }))}>
                              {com.seasonPass.premium ? "Claim premium reward" : "Premium not unlocked"}
                            </button>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {productCard(cat.seasonPassProduct, com.seasonPass.premium ? "PREMIUM UNLOCKED" : null)}
        </>
      )}
    </div>
  );
}


// ---- Growth Engine: Invite & Rewards panel ----
function GrowthPanel({ state, ch, run, setPanel, toast }: PanelProps) {
  const growth = state.growth;
  const me = growth?.me;
  const [tab, setTab] = useState<"referrals" | "rewards" | "creator">("referrals");
  const [platform, setPlatform] = useState("youtube");
  const [channelUrl, setChannelUrl] = useState("");
  const [audienceNote, setAudienceNote] = useState("");
  const [disclosure, setDisclosure] = useState(false);
  if (!growth || !me) {
    return <p className="text-sm text-white/75">Growth data is loading — reopen this panel in a moment.</p>;
  }
  const inviteText = me.referralCode
    ? `Join me in Christmas Kingdom: Eternal Winter, a free Christmas fantasy MMORPG in your browser. It is in invite-only beta, so you will need a beta invite code — when you register, enter my referral code ${me.referralCode} too and we both earn SNOW GOLD as you reach milestones.`
    : "";
  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} copied. Share it anywhere — no tracking links, ever.`);
    } catch {
      toast("Copy failed on this device — long-press the text to copy it manually.", false);
    }
  };
  const shareInvite = async () => {
    const nav = navigator as Navigator & { share?: (d: { title: string; text: string }) => Promise<void> };
    if (nav.share) {
      try { await nav.share({ title: "Christmas Kingdom: Eternal Winter", text: inviteText }); return; }
      catch { /* user cancelled; fall through to copy */ }
    }
    await copyText(inviteText, "Invite message");
  };
  const dailyReady = ch.lastDaily !== new Date().toISOString().slice(0, 10);
  const nextAchievements = state.catalog.achievements
    .filter((a) => !ch.claimedAchievements.includes(a.id))
    .map((a) => ({ ...a, progress: Math.min(a.target, ch.counters[a.counter] ?? 0) }))
    .sort((a, b) => (b.progress / b.target) - (a.progress / a.target))
    .slice(0, 3);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Invite and rewards sections">
        {([["referrals", "gift", "Referrals"], ["rewards", "star", "Rewards"], ["creator", "sparkle", "Creator"]] as const).map(([id, icon, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
            className={`ck-tab flex items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold ${tab === id ? "ck-tab-active" : "bg-white/10"}`}>
            <Icon name={icon} size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === "referrals" && (
        <>
          <div className="ck-card rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif text-lg font-black text-amber-100">
              <Icon name="gift" size={20} className="text-amber-300" /> Your referral code
            </h3>
            {me.referralCode ? (
              <>
                <p className="mt-2 rounded-2xl border border-amber-300/40 bg-black/40 px-4 py-3 text-center font-mono text-2xl font-black tracking-widest text-amber-300">
                  {me.referralCode}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-white/80">
                  Friends register with a <b>beta invite code plus your referral code</b> (or a link
                  ending in <span className="font-mono">?ref={me.referralCode.replace("CK-", "").replace("-", "")}</span> where
                  links are supported). You earn SNOW GOLD as they genuinely reach milestones —
                  up to {me.referralMonthlyCap.toLocaleString()} per month
                  ({me.referralGoldThisMonth.toLocaleString()} earned this month).
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button className={smallBtn} onClick={() => void copyText(me.referralCode ?? "", "Referral code")}>Copy code</button>
                  <button className={smallBtn} onClick={() => void copyText(inviteText, "Invite message")}>Copy invite message</button>
                  <button className="ck-btn-primary rounded-full px-4 py-1.5 text-xs font-black" onClick={() => void shareInvite()}>
                    Share invite
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-1.5 text-sm text-white/80">
                  Get your unique code and earn SNOW GOLD when friends you invite reach verified milestones.
                </p>
                <button className="ck-btn-primary mt-3 rounded-full px-5 py-2.5 font-black"
                  onClick={() => void run(api.growthAction({ action: "ensure_code" }))}>
                  Get my referral code
                </button>
              </>
            )}
            <ul className="mt-3 grid gap-1.5 text-sm text-white/80 sm:grid-cols-2">
              {growth.referralMilestones.map((m) => (
                <li key={m.id} className="rounded-xl bg-black/25 px-3 py-2">
                  <span className="flex items-center justify-between gap-2">
                    <b>{m.name}</b>
                    <span className="flex items-center gap-1 font-black text-amber-300"><Coin size={14} /> {m.rewardGold}</span>
                  </span>
                  <span className="text-xs text-white/65">{m.desc}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-xs leading-relaxed text-white/60">{growth.referralRules}</p>
          </div>

          {me.referredBy && (
            <div className="ck-card rounded-3xl p-4">
              <h3 className="font-serif font-black text-amber-100">You were invited by {me.referredBy.heroName ?? "a kingdom hero"}</h3>
              {me.referredBy.welcomeClaimed ? (
                <p className="mt-1 text-sm text-white/75">Welcome gift claimed. Keep reaching milestones — your friend earns SNOW GOLD as you grow.</p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-white/80">A welcome gift of {me.referredBy.welcomeGold} SNOW GOLD is waiting for your hero.</p>
                  <button className="ck-btn-primary mt-2.5 rounded-full px-5 py-2.5 font-black"
                    onClick={() => void run(api.growthAction({ action: "claim_welcome" }))}>
                    Claim welcome gift
                  </button>
                </>
              )}
            </div>
          )}

          <div className="ck-card rounded-3xl p-4">
            <h3 className="font-serif font-black text-amber-100">Referral history</h3>
            {me.referrals.length === 0 ? (
              <p className="mt-1 text-sm text-white/70">
                No referrals yet. Share your code with friends who receive a beta invite —
                their milestones will appear here with claim buttons.
              </p>
            ) : me.referrals.map((r) => (
              <div key={r.referredAccountId} className="mt-2.5 rounded-2xl bg-black/25 p-3">
                <p className="flex flex-wrap items-center gap-x-2 text-sm font-bold">
                  {r.heroName ?? "Hero not created yet"}
                  <span className="text-xs font-semibold text-white/60">
                    joined {new Date(r.joinedAt).toLocaleDateString()}
                    {r.totalLevel !== null ? ` · total Lv ${r.totalLevel}` : ""}
                  </span>
                  {r.review === "flagged" && (
                    <span className="rounded-full bg-amber-400/25 px-2 py-0.5 text-[11px] font-black text-amber-200">UNDER REVIEW — rewards withheld</span>
                  )}
                  {r.review === "confirmed" && (
                    <span className="rounded-full bg-red-400/25 px-2 py-0.5 text-[11px] font-black text-red-200">CONFIRMED DUPLICATE — no rewards</span>
                  )}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {r.milestones.map((m) => (
                    <button key={m.id}
                      aria-label={`Claim ${m.name} referral reward (${m.rewardGold} SNOW GOLD)`}
                      disabled={!m.met || m.claimed || r.review !== "clear"}
                      onClick={() => void run(api.growthAction({
                        action: "claim_referral", referredAccountId: r.referredAccountId, milestoneId: m.id,
                      }))}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold ${m.claimed
                        ? "bg-emerald-400/25 text-emerald-200"
                        : m.met && r.review === "clear"
                          ? "bg-amber-400 text-black"
                          : "bg-white/10 text-white/55"}`}>
                      {m.claimed ? `✓ ${m.name}` : `${m.name} · ${m.rewardGold}`}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === "rewards" && (
        <>
          {me.returning?.eligible && (
            <div className="rounded-3xl border border-amber-300/50 bg-amber-400/15 p-4">
              <h3 className="flex items-center gap-2 font-serif text-lg font-black text-amber-100">
                <Icon name="tree" size={20} className="text-amber-300" /> Welcome back, hero!
              </h3>
              <p className="mt-1 text-sm text-white/85">
                You were away {me.returning.absenceDays}+ days. Claim {me.returning.rewardGold} SNOW GOLD
                and full energy, then check Events and this week's challenges to catch up.
              </p>
              <button className="ck-btn-primary mt-2.5 rounded-full px-5 py-2.5 font-black"
                onClick={() => void run(api.growthAction({ action: "claim_returning" }))}>
                Claim welcome-back gift
              </button>
            </div>
          )}
          <div className="ck-card rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif font-black text-amber-100">
              <Icon name="gift" size={18} className="text-amber-300" /> Daily gift & streak
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-white/80">
              Streak: <b>{ch.dailyStreak} day{ch.dailyStreak === 1 ? "" : "s"}</b>. Missing one day no longer
              wipes your streak — one freeze per week bridges the gap automatically. The streak bonus is
              capped so it stays a thank-you, not an income.
            </p>
            <button disabled={!dailyReady}
              className="ck-btn-primary mt-2.5 rounded-full px-5 py-2.5 font-black disabled:opacity-45"
              onClick={() => void run(api.dailyClaim({}))}>
              {dailyReady ? "Claim today's gift" : "Today's gift claimed — back tomorrow"}
            </button>
          </div>
          <div className="ck-card rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif font-black text-amber-100">
              <Icon name="calendar" size={18} className="text-amber-300" /> Weekly challenges
            </h3>
            {me.weekly ? (
              <>
                <p className="mt-1 text-xs text-white/65">
                  Week {me.weekly.week} · resets {new Date(me.weekly.endsAt).toLocaleString()} (UTC Monday).
                  {me.weekly.started
                    ? " Progress counts from when your week started (first login this week)."
                    : " Your week starts at your next login or when you claim — progress counts from then."}
                </p>
                <div className="mt-2.5 flex flex-col gap-2">
                  {me.weekly.challenges.map((c) => (
                    <div key={c.id} className="rounded-2xl bg-black/25 p-3">
                      <p className="flex items-center justify-between gap-2 text-sm font-bold">
                        <span>{c.name}</span>
                        <span className="flex items-center gap-1 text-amber-300"><Coin size={14} /> {c.rewardGold}</span>
                      </p>
                      <p className="text-xs text-white/70">{c.desc}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/60" role="progressbar"
                          aria-label={`${c.name} progress`} aria-valuenow={c.progress} aria-valuemax={c.target}>
                          <div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-300"
                            style={{ width: `${Math.round((c.progress / Math.max(1, c.target)) * 100)}%` }} />
                        </div>
                        <span className="text-xs font-black text-amber-200">{c.progress}/{c.target}</span>
                        <button disabled={c.claimed || c.progress < c.target}
                          aria-label={`Claim weekly challenge ${c.name}`}
                          onClick={() => void run(api.growthAction({ action: "claim_weekly", challengeId: c.id }))}
                          className="rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-black text-black disabled:bg-white/15 disabled:text-white/55">
                          {c.claimed ? "Claimed" : "Claim"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : <p className="mt-1 text-sm text-white/70">Weekly challenges appear once your hero is created.</p>}
          </div>
          <div className="ck-card rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif font-black text-amber-100">
              <Icon name="castle" size={18} className="text-amber-300" /> Guild mission
            </h3>
            {me.guildMission ? (
              <>
                <p className="mt-1 text-sm text-white/85">
                  <b>{me.guildMission.name}</b> with {me.guildMission.guildName}: {me.guildMission.desc}
                </p>
                <p className="mt-1 text-xs text-white/65">
                  Guild progress {me.guildMission.progress}/{me.guildMission.target} · your contribution{" "}
                  {me.guildMission.myContribution} (claim needs {me.guildMission.minContribution}+) ·
                  ends {new Date(me.guildMission.endsAt).toLocaleString()}
                </p>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/60" role="progressbar"
                  aria-label="Guild mission progress" aria-valuenow={Math.min(me.guildMission.progress, me.guildMission.target)}
                  aria-valuemax={me.guildMission.target}>
                  <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300"
                    style={{ width: `${Math.round(Math.min(1, me.guildMission.progress / Math.max(1, me.guildMission.target)) * 100)}%` }} />
                </div>
                <button disabled={me.guildMission.claimed}
                  className="ck-btn-primary mt-2.5 rounded-full px-5 py-2.5 font-black disabled:opacity-45"
                  onClick={() => void run(api.growthAction({ action: "claim_guild_mission" }))}>
                  {me.guildMission.claimed ? "Guild mission claimed" : `Claim ${me.guildMission.rewardGold} SNOW GOLD`}
                </button>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-white/80">
                  Join a guild to take on a shared weekly mission — every contributing member claims the reward.
                </p>
                <button className={smallBtn} onClick={() => setPanel("community")}>Browse recruiting guilds</button>
              </>
            )}
          </div>
          <div className="ck-card rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif font-black text-amber-100">
              <Icon name="medal" size={18} className="text-amber-300" /> Closest achievements
            </h3>
            {nextAchievements.length === 0
              ? <p className="mt-1 text-sm text-white/70">All achievements claimed — legendary!</p>
              : nextAchievements.map((a) => (
                <p key={a.id} className="mt-1.5 flex items-center justify-between gap-2 text-sm text-white/85">
                  <span>{a.name} <span className="text-xs text-white/60">{a.progress}/{a.target}</span></span>
                  <span className="flex items-center gap-1 font-black text-amber-300"><Coin size={13} /> {a.rewardGold}</span>
                </p>
              ))}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <button className={smallBtn} onClick={() => setPanel("achievements")}>All achievements</button>
              <button className={smallBtn} onClick={() => setPanel("events")}>Seasonal events</button>
              <button className={smallBtn} onClick={() => setPanel("plus")}>Guide & next goals</button>
            </div>
          </div>
        </>
      )}

      {tab === "creator" && (
        <div className="ck-card rounded-3xl p-4">
          <h3 className="flex items-center gap-2 font-serif text-lg font-black text-amber-100">
            <Icon name="sparkle" size={20} className="text-amber-300" /> Creator program
          </h3>
          {me.creator ? (
            <>
              <p className="mt-1.5 text-sm leading-relaxed text-white/85">
                Status: <b className="capitalize">{me.creator.status}</b> · {me.creator.platform}
                {me.creator.channelUrl ? <> · <a className="font-bold text-sky-300 underline" href={me.creator.channelUrl} target="_blank" rel="noreferrer">{me.creator.channelUrl}</a></> : null}
              </p>
              {me.creator.reviewNote && <p className="mt-1 text-sm text-white/75">Staff note: {me.creator.reviewNote}</p>}
              {me.creator.status === "approved" && (
                <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl bg-black/25 px-2 py-2.5">
                    <p className="font-serif text-lg font-black text-amber-300">{me.creator.referredHeroes}</p>
                    <p className="text-[11px] font-bold text-white/65">VERIFIED REFERRALS</p>
                  </div>
                  <div className="rounded-2xl bg-black/25 px-2 py-2.5">
                    <p className="font-serif text-lg font-black text-amber-300">{me.creator.referredLevel20}</p>
                    <p className="text-[11px] font-bold text-white/65">REACHED TOTAL LV 20</p>
                  </div>
                  <div className="rounded-2xl bg-black/25 px-2 py-2.5">
                    <p className="font-serif text-lg font-black text-amber-300">{me.creator.bonusPaid}</p>
                    <p className="text-[11px] font-bold text-white/65">BONUS GOLD PAID</p>
                  </div>
                </div>
              )}
              <p className="mt-2.5 text-sm leading-relaxed text-white/80">
                Creator bonus: {me.creator.bonusGold} SNOW GOLD per verified referred hero reaching total
                level 20, <b>payable only after staff/owner approval</b> in the command center. Your referral
                code carries your creator attribution — share it from the Referrals tab.
              </p>
            </>
          ) : (
            <>
              <p className="mt-1.5 text-sm leading-relaxed text-white/85">
                Streamers and video creators can apply for verified creator status: your referral link
                carries creator attribution, registrations and engagement are tracked from real records,
                and a SNOW GOLD bonus is defined per verified hero reaching total level 20 — payable only
                after owner approval. Registration stays invite-only for your audience.
              </p>
              <label className="mt-3 block text-sm font-semibold" htmlFor="creator-platform">Main platform</label>
              <select id="creator-platform" value={platform} onChange={(e) => setPlatform(e.target.value)}
                className="ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-3 text-white">
                <option value="youtube">YouTube</option>
                <option value="twitch">Twitch</option>
                <option value="x">X</option>
                <option value="discord">Discord</option>
                <option value="other">Other</option>
              </select>
              <label className="mt-3 block text-sm font-semibold" htmlFor="creator-channel">Channel / profile link</label>
              <input id="creator-channel" {...FIELDS.growthAction.channelUrl} value={channelUrl}
                onChange={(e) => setChannelUrl(e.target.value)}
                placeholder="https://youtube.com/@yourchannel"
                className="ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-3 text-white placeholder:text-white/40" />
              <label className="mt-3 block text-sm font-semibold" htmlFor="creator-note">
                About your audience <span className="font-normal text-white/55">(optional)</span>
              </label>
              <textarea id="creator-note" {...FIELDS.growthAction.audienceNote} value={audienceNote} rows={3}
                onChange={(e) => setAudienceNote(e.target.value)}
                placeholder="What do you stream or post, and how often?"
                className="ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-3 text-white placeholder:text-white/40" />
              <label className="mt-3 flex items-start gap-2.5 text-sm text-white/85" htmlFor="creator-disclosure">
                <input id="creator-disclosure" type="checkbox" checked={disclosure}
                  aria-label="Accept the sponsorship disclosure requirements"
                  onChange={(e) => setDisclosure(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
                <span>I accept the sponsorship disclosure requirements below.</span>
              </label>
              <button className="ck-btn-primary mt-3.5 w-full rounded-full py-3 font-black"
                onClick={() => void run(api.growthAction({
                  action: "apply_creator", platform, channelUrl: channelUrl.trim(),
                  audienceNote: audienceNote.trim() || undefined, disclosureAccepted: disclosure,
                }))}>
                Apply as a creator
              </button>
            </>
          )}
          <p className="mt-3 rounded-2xl bg-black/25 px-3.5 py-2.5 text-xs leading-relaxed text-white/70">
            <b className="text-amber-200">Disclosure requirement:</b> {growth.creatorDisclosure}
          </p>
        </div>
      )}
    </div>
  );
}

// ---- Growth Engine: Community Hub panel ----
function CommunityPanel({ state, ch, run, setPanel }: PanelProps) {
  const growth = state.growth;
  const me = growth?.me;
  const [tab, setTab] = useState<"news" | "guilds" | "profiles">("news");
  const [bio, setBio] = useState(me?.profile.bio ?? "");
  const [linkKind, setLinkKind] = useState("youtube");
  const [linkUrl, setLinkUrl] = useState("");
  const [pitch, setPitch] = useState(me?.guildRecruitment?.pitch ?? "");
  const [profileSearch, setProfileSearch] = useState("");
  if (!growth || !me) {
    return <p className="text-sm text-white/75">Community data is loading — reopen this panel in a moment.</p>;
  }
  const profiles = (growth.profiles ?? []).filter((p) =>
    !profileSearch.trim() || p.heroName.toLowerCase().includes(profileSearch.trim().toLowerCase()));
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Community sections">
        {([["news", "bell", "News & Calendar"], ["guilds", "castle", "Guild Board"], ["profiles", "people", "Profiles"]] as const).map(([id, icon, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
            className={`ck-tab flex items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold ${tab === id ? "ck-tab-active" : "bg-white/10"}`}>
            <Icon name={icon} size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === "news" && (
        <>
          {growth.announcements.length === 0 && (
            <p className="ck-card rounded-3xl p-4 text-sm text-white/75">
              No official announcements right now. Scheduled announcements from the kingdom team appear here and in the HUD.
            </p>
          )}
          {growth.announcements.map((a) => (
            <article key={a.id} className="ck-card rounded-3xl p-4">
              <h3 className="flex items-center gap-2 font-serif font-black text-amber-100">
                <Icon name="bell" size={17} className="text-amber-300" /> {a.title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-white/85">{a.body}</p>
              <p className="mt-1 text-xs text-white/55">Until {new Date(a.endsAt).toLocaleString()}</p>
            </article>
          ))}
          <div className="ck-card rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif font-black text-amber-100">
              <Icon name="calendar" size={18} className="text-amber-300" /> Community event calendar
            </h3>
            <ul className="mt-2 flex flex-col gap-2">
              {growth.calendar.map((item) => (
                <li key={item.id} className="rounded-2xl bg-black/25 px-3.5 py-2.5 text-sm">
                  <span className="font-bold">{item.name}</span>
                  {item.live && <span className="ml-2 rounded-full bg-emerald-400/25 px-2 py-0.5 text-[11px] font-black text-emerald-200">LIVE</span>}
                  <span className="mt-0.5 block text-white/75">{item.detail}</span>
                  {item.startsAt && !item.live && <span className="text-xs text-sky-200/85">Starts {new Date(item.startsAt).toLocaleString()} · </span>}
                  {item.endsAt && <span className="text-xs text-amber-200/85">Ends {new Date(item.endsAt).toLocaleString()}</span>}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button className={smallBtn} onClick={() => setPanel("chat")}>Kingdom chat</button>
              <button className={smallBtn} onClick={() => setPanel("events")}>Seasonal events</button>
              <button className={smallBtn} onClick={() => setPanel("boss")}>Co-op bosses</button>
              <button className={smallBtn} onClick={() => setPanel("people")}>Friends & party</button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-white/60">
              Discussion happens in the real chat channels (global, local, guild, party, private) with
              mute/block/report tools. Moderators review reports in the command center.
            </p>
          </div>
          <div className="ck-card rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif font-black text-amber-100">
              <Icon name="globe" size={18} className="text-amber-300" /> Official channels & Discord
            </h3>
            {Object.keys(state.launch?.links ?? {}).length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Object.entries(state.launch?.links ?? {}).map(([kind, url]) => (
                  <a key={kind} href={url} target="_blank" rel="noreferrer"
                    className="ck-chip rounded-full px-3.5 py-1.5 text-xs font-black capitalize text-emerald-50">
                    {kind === "x" ? "X" : kind} ↗
                  </a>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-sm text-white/75">
                Official social and Discord links appear here once the owner opens those accounts —
                beware impostors; staff never DM asking for your password or recovery code.
              </p>
            )}
            <ul className="mt-2.5 grid gap-1.5 text-sm text-white/80 sm:grid-cols-2">
              {(state.launch?.discordChannels ?? []).map((c) => (
                <li key={c.name} className="rounded-xl bg-black/25 px-3 py-2">
                  <b>{c.name}</b>
                  <span className="block text-xs text-white/65">{c.purpose}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {tab === "guilds" && (
        <>
          {me.guildRecruitment && (
            <div className="ck-card rounded-3xl p-4">
              <h3 className="font-serif font-black text-amber-100">Your guild's recruitment</h3>
              {me.guildRecruitment.canManage ? (
                <>
                  <p className="mt-1 text-sm text-white/80">
                    {me.guildRecruitment.recruiting
                      ? "Your guild is listed on the recruitment board."
                      : "Your guild is not listed. Turn recruitment on to receive join requests."}
                  </p>
                  <label className="mt-2.5 block text-sm font-semibold" htmlFor="guild-pitch">Recruitment pitch</label>
                  <input id="guild-pitch" {...FIELDS.growthAction.pitch} value={pitch}
                    onChange={(e) => setPitch(e.target.value)}
                    placeholder="Friendly weekly guild — all levels welcome!"
                    className="ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-2.5 text-white placeholder:text-white/40" />
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <button className="ck-btn-primary rounded-full px-4 py-2 text-sm font-black"
                      onClick={() => void run(api.growthAction({
                        action: "guild_recruitment_set", recruiting: true, pitch: pitch.trim(),
                      }))}>
                      {me.guildRecruitment.recruiting ? "Update listing" : "Start recruiting"}
                    </button>
                    {me.guildRecruitment.recruiting && (
                      <button className={smallBtn}
                        onClick={() => void run(api.growthAction({
                          action: "guild_recruitment_set", recruiting: false, pitch: pitch.trim(),
                        }))}>
                        Stop recruiting
                      </button>
                    )}
                  </div>
                  {me.guildRecruitment.joinRequests.length > 0 && (
                    <div className="mt-3">
                      <p className="text-sm font-black text-amber-200">Join requests</p>
                      {me.guildRecruitment.joinRequests.map((r) => (
                        <div key={r.id} className="mt-1.5 flex flex-wrap items-center gap-2 rounded-2xl bg-black/25 px-3.5 py-2.5 text-sm">
                          <span className="flex-1 font-bold">{r.heroName ?? `Account #${r.accountId}`}
                            <span className="block text-xs font-semibold text-white/60">{new Date(r.at).toLocaleString()}</span>
                          </span>
                          <button aria-label={`Accept ${r.heroName ?? "hero"} into the guild`}
                            className="rounded-full bg-[#1e8a4c] px-3.5 py-1.5 text-xs font-black"
                            onClick={() => void run(api.growthAction({
                              action: "guild_join_review", requestId2: r.id, approve: true,
                            }))}>Accept</button>
                          <button aria-label={`Decline ${r.heroName ?? "hero"}'s join request`}
                            className={smallBtn}
                            onClick={() => void run(api.growthAction({
                              action: "guild_join_review", requestId2: r.id, approve: false,
                            }))}>Decline</button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="mt-1 text-sm text-white/80">
                  {me.guildRecruitment.recruiting
                    ? "Your guild is recruiting — join requests go to your leader and officers."
                    : "Your guild is not currently recruiting. Leaders and officers manage the listing."}
                </p>
              )}
            </div>
          )}
          <div className="ck-card rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif font-black text-amber-100">
              <Icon name="castle" size={18} className="text-amber-300" /> Guild recruitment board
            </h3>
            {(growth.recruitingGuilds ?? []).length === 0 ? (
              <p className="mt-1 text-sm text-white/70">
                No guilds are recruiting right now. Found your own guild from People → Guild,
                then list it here.
              </p>
            ) : (growth.recruitingGuilds ?? []).map((g) => (
              <div key={g.id} className="mt-2.5 rounded-2xl bg-black/25 p-3.5">
                <p className="flex flex-wrap items-center gap-x-2 font-serif font-black">
                  {g.name}{g.mine ? " (yours)" : ""}
                  <span className="text-xs font-bold text-white/60">
                    {g.members} member{g.members === 1 ? "" : "s"} · {g.totalXp.toLocaleString()} XP
                  </span>
                </p>
                {g.pitch && <p className="mt-0.5 text-sm text-amber-100/90">{g.pitch}</p>}
                {g.description && <p className="text-sm text-white/70">{g.description}</p>}
                {!g.mine && (
                  <button disabled={g.requested}
                    aria-label={`Request to join guild ${g.name}`}
                    onClick={() => void run(api.growthAction({ action: "guild_join_request", guildId: g.id }))}
                    className="ck-btn-primary mt-2 rounded-full px-4 py-2 text-sm font-black disabled:opacity-45">
                    {g.requested ? "Request pending" : "Request to join"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {tab === "profiles" && (
        <>
          <div className="ck-card rounded-3xl p-4">
            <h3 className="font-serif font-black text-amber-100">Your public profile</h3>
            <p className="mt-1 text-xs leading-relaxed text-white/65">
              Optional and public to other heroes: a short bio and validated social links
              (https YouTube/Twitch/X/Discord only, tracking parameters stripped).
            </p>
            <label className="mt-2.5 block text-sm font-semibold" htmlFor="profile-bio">Bio</label>
            <textarea id="profile-bio" {...FIELDS.growthAction.bio} value={bio} rows={2}
              onChange={(e) => setBio(e.target.value)}
              placeholder={`Hi, I am ${ch.name} — I love the Frozen Mines and guild missions.`}
              className="ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-2.5 text-white placeholder:text-white/40" />
            <button className={smallBtn}
              onClick={() => void run(api.growthAction({ action: "update_profile", bio: bio.trim() }))}>
              Save bio
            </button>
            <div className="mt-3 grid gap-2 sm:grid-cols-[140px_1fr_auto]">
              <div>
                <label className="text-sm font-semibold" htmlFor="profile-link-kind">Link type</label>
                <select id="profile-link-kind" value={linkKind} onChange={(e) => setLinkKind(e.target.value)}
                  className="ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-3 py-2.5 text-white">
                  <option value="youtube">YouTube</option>
                  <option value="twitch">Twitch</option>
                  <option value="x">X</option>
                  <option value="discord">Discord</option>
                </select>
              </div>
              <div>
                <label className="text-sm font-semibold" htmlFor="profile-link-url">Link URL (empty removes it)</label>
                <input id="profile-link-url" {...FIELDS.growthAction.linkUrl} value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://youtube.com/@you"
                  className="ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-2.5 text-white placeholder:text-white/40" />
              </div>
              <button className="self-end rounded-full bg-white/15 px-4 py-2.5 text-sm font-black"
                onClick={() => void run(api.growthAction({
                  action: "update_profile", linkKind, linkUrl: linkUrl.trim(),
                }))}>
                Save link
              </button>
            </div>
            {Object.entries(me.profile.links).length > 0 && (
              <p className="mt-2 flex flex-wrap gap-1.5 text-xs">
                {Object.entries(me.profile.links).map(([kind, url]) => (
                  <a key={kind} href={url} target="_blank" rel="noreferrer"
                    className="rounded-full bg-sky-400/20 px-2.5 py-1 font-bold text-sky-200 underline">
                    {kind}: {url}
                  </a>
                ))}
              </p>
            )}
          </div>
          <div className="ck-card rounded-3xl p-4">
            <h3 className="flex items-center gap-2 font-serif font-black text-amber-100">
              <Icon name="people" size={18} className="text-amber-300" /> Hero profiles
            </h3>
            <label className="mt-2 block text-sm font-semibold" htmlFor="profile-search">Search heroes</label>
            <input id="profile-search" value={profileSearch} onChange={(e) => setProfileSearch(e.target.value)}
              placeholder="Hero name…" aria-label="Search hero profiles"
              className="ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-2.5 text-white placeholder:text-white/40" />
            {profiles.length === 0 && <p className="mt-2 text-sm text-white/70">No heroes match that search.</p>}
            {profiles.map((p) => (
              <div key={p.accountId} className="mt-2.5 flex gap-3 rounded-2xl bg-black/25 p-3.5">
                <span className="ck-portrait flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
                  style={{ background: `linear-gradient(160deg, ${OUTFITS[p.outfit] ?? "#d63a2f"}, #0b2e2a 130%)` }} aria-hidden>
                  <PetIcon pet={p.pet} size={26} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 font-bold">
                    {p.heroName}{p.isYou ? " (you)" : ""}
                    {p.creator && <span className="rounded-full bg-purple-400/25 px-2 py-0.5 text-[11px] font-black text-purple-200">CREATOR</span>}
                    <span className={`text-xs font-bold ${p.online ? "text-emerald-300" : "text-white/50"}`}>
                      {p.online ? "online" : "offline"}
                    </span>
                  </p>
                  <p className="text-xs text-white/65">
                    Total Lv {p.totalLevel}{p.guild ? ` · ${p.guild}` : " · no guild"}
                  </p>
                  {p.bio && <p className="mt-0.5 text-sm text-white/85">{p.bio}</p>}
                  {Object.entries(p.links).length > 0 && (
                    <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                      {Object.entries(p.links).map(([kind, url]) => (
                        <a key={kind} href={url} target="_blank" rel="noreferrer"
                          aria-label={`${p.heroName} on ${kind}`}
                          className="rounded-full bg-sky-400/20 px-2.5 py-1 font-bold capitalize text-sky-200 underline">
                          {kind}
                        </a>
                      ))}
                    </p>
                  )}
                </div>
              </div>
            ))}
            <p className="mt-2.5 text-xs leading-relaxed text-white/60">
              Report or block heroes from People. Staff moderate reports, chat and profiles;
              every staff action is audit-logged.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

// ---- Ecosystem 2.0 panel: portal, guilds, creators, market, plus, sponsors, privacy ----
const ECO_FRAME_LABEL: Record<string, string> = {
  evergreen: "🌲 Evergreen (free)", frost: "❄️ Frost (free)",
  aurora: "🌌 Aurora (Kingdom Plus)", crimson: "🎀 Crimson (Kingdom Plus)",
  gold: "👑 Gold (Kingdom Plus)",
};
const ecoDate = (iso: string | null) => iso
  ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
  : "—";

function EcosystemPanel(props: PanelProps) {
  const { state, ch, run, setPanel, toast } = props;
  const eco = state.ecosystem;
  const [tab, setTab] = useState("portal");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [rules, setRules] = useState<string | null>(null);
  const [eventTitle, setEventTitle] = useState("");
  const [eventDesc, setEventDesc] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [eventEnd, setEventEnd] = useState("");
  const [videoTitle, setVideoTitle] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [campaignTitle, setCampaignTitle] = useState("");
  const [campaignDesc, setCampaignDesc] = useState("");
  const [campaignStart, setCampaignStart] = useState("");
  const [campaignEnd, setCampaignEnd] = useState("");
  const [brand, setBrand] = useState("");
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [campaignType, setCampaignType] = useState("general");
  const [placement, setPlacement] = useState("");
  const [budgetNote, setBudgetNote] = useState("");
  const [sponsorMessage, setSponsorMessage] = useState("");
  const [listPrices, setListPrices] = useState<Record<string, number>>({});
  const [reportTarget, setReportTarget] = useState<{ kind: "item" | "cosmetic"; id: string; name: string } | null>(null);
  const [reportReason, setReportReason] = useState("scam");
  const [reportDetail, setReportDetail] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  if (!eco || !eco.me) return <p className="text-sm text-white/70">Ecosystem is loading…</p>;
  const me = eco.me;
  const portal = eco.portal;
  const act = (args: Record<string, unknown>) => void run(api.ecosystem(args as never));
  const inputCls = "ck-input w-full rounded-xl border border-white/20 bg-black/35 px-3 py-2 text-sm text-white";
  const tabs: [string, string][] = [
    ["portal", "Portal"], ["guilds", "Guilds"], ["creators", "Creators"],
    ["market", "Market"], ["plus", "Kingdom Plus"], ["sponsors", "Sponsors"],
    ["privacy", "Privacy & Data"],
  ];
  const profiles = portal.profiles.filter((p) =>
    !search || p.heroName.toLowerCase().includes(search.toLowerCase())
    || (p.guild ?? "").toLowerCase().includes(search.toLowerCase()));
  const profile = portal.profiles.find((p) => p.accountId === selected) ?? null;
  const exportData = async () => {
    try {
      const res = await api.ecosystem({ action: "export_data" }) as
        { ok: boolean; message: string; exportData?: unknown };
      if (!res.ok || !res.exportData) { toast(res.message, false); return; }
      const blob = new Blob([JSON.stringify(res.exportData, null, 2)],
        { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `christmas-kingdom-${ch.name}-data.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast("Your data export downloaded. It never contains passwords, recovery codes or session tokens.");
    } catch {
      toast("Export failed — check your connection and try again.", false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card rounded-2xl p-3.5 text-sm">
        <p className="font-serif text-base font-bold text-amber-200">Ecosystem 2.0 · One account, every surface</p>
        <p className="mt-1 text-white/75">
          Player portal, guild headquarters, creators, cosmetic trading, Kingdom Plus and sponsors —
          all on your existing account. Invite-only beta, payments disabled, SNOW GOLD is in-game coin
          with no cash-out, and nothing here is pay-to-win or gambling.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Ecosystem sections">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`ck-tab rounded-full px-3.5 py-2 text-sm font-bold ${tab === id ? "ck-tab-active" : "bg-white/10"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "portal" && (
        <div className="flex flex-col gap-3">
          <input aria-label="Search player profiles" className={inputCls} value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search heroes or guilds…" />
          <p className="text-xs text-white/60">
            Profiles respect each hero's privacy setting. Yours is currently
            {" "}<b className="text-amber-200">{me.privacy.visibility}</b> — change it in Privacy &amp; Data.
            Logged-out visitors only ever see profiles marked public.
          </p>
          {profiles.length === 0 && (
            <p className="ck-card rounded-2xl p-3 text-sm text-white/70">
              No visible profiles match. Heroes who choose private never appear here.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {profiles.map((p) => (
              <button key={p.accountId} onClick={() => setSelected(p.accountId)}
                aria-label={`View ${p.heroName} character showcase`}
                className="ck-card ck-card-hover rounded-2xl p-3 text-left">
                <p className="font-serif font-bold text-amber-100">
                  {p.online ? "🟢 " : ""}{p.heroName}{p.isYou ? " (you)" : ""}
                  {p.member ? " 👑" : ""}{p.creator ? " 🎥" : ""}
                </p>
                <p className="text-xs text-white/70">
                  Total level {p.totalLevel}{p.className ? ` · ${p.className}` : ""}
                  {p.title ? ` · ${p.title}` : ""}{p.guild ? ` · ${p.guild}` : ""}
                </p>
                <p className="text-xs text-white/55">
                  {ECO_FRAME_LABEL[p.frame] ?? p.frame}
                  {p.showcaseBadge ? ` · ${p.showcaseBadge.icon} ${p.showcaseBadge.name}` : ""}
                  {p.showcaseCosmetic ? ` · ${p.showcaseCosmetic.icon} ${p.showcaseCosmetic.name}` : ""}
                </p>
              </button>
            ))}
          </div>
          {profile && (
            <div className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif text-lg font-black text-amber-200">{profile.heroName}</p>
              <p className="text-white/75">
                Total level {profile.totalLevel}
                {profile.className ? ` · ${profile.className}` : ""}
                {profile.title ? ` · ${profile.title}` : ""}
                {profile.guild ? ` · Guild: ${profile.guild}` : ""}
                {profile.member ? " · Kingdom Member 👑" : ""}
                {profile.creator ? " · Approved creator 🎥" : ""}
              </p>
              {profile.bio && <p className="mt-1 text-white/80">{profile.bio}</p>}
              {Object.entries(profile.links).length > 0 && (
                <p className="mt-1 flex flex-wrap gap-2 text-xs">
                  {Object.entries(profile.links).map(([k, v]) => (
                    <a key={k} href={v} target="_blank" rel="noreferrer"
                      className="rounded-full bg-white/10 px-2.5 py-1 font-bold text-sky-200 underline">
                      {k}
                    </a>
                  ))}
                </p>
              )}
              {profile.stats ? (
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {([
                    ["Quests", profile.stats.quests], ["Boss wins", profile.stats.bossWins],
                    ["Dungeon clears", profile.stats.dungeonClears],
                    ["Arena rating", profile.stats.arenaRating],
                    ["Arena wins", profile.stats.arenaWins],
                    ["Areas discovered", profile.stats.zonesDiscovered],
                    ["Companion level", profile.stats.companionLevel],
                    ["Mastery tier", profile.stats.masteryTier],
                  ] as [string, number][]).map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-black/30 px-3 py-2 text-center">
                      <p className="font-serif font-black text-amber-300">{value}</p>
                      <p className="text-[11px] text-white/60">{label}</p>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-1 text-xs text-white/55">Statistics hidden by this hero.</p>}
              {profile.stats && (
                <p className="mt-2 text-xs text-white/70">
                  Skills: {Object.entries(profile.stats.skills)
                    .map(([k, v]) => `${k} ${v}`).join(" · ")}
                </p>
              )}
              {profile.achievements ? (
                <div className="mt-2 text-xs text-white/75">
                  <p className="font-bold text-amber-200">
                    Achievement collection · {profile.achievements.cosmeticsOwned} cosmetics owned
                  </p>
                  <p className="mt-1">
                    {profile.achievements.badges.map((b) => `${b.icon} ${b.name}`).join(" · ") || "No event badges yet."}
                  </p>
                  <p className="mt-1">
                    {profile.achievements.claimed.map((a) => `${a.icon} ${a.name}`).join(" · ") || "No claimed achievements yet."}
                  </p>
                </div>
              ) : <p className="mt-1 text-xs text-white/55">Achievements hidden by this hero.</p>}
            </div>
          )}
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">🏆 Leaderboard (privacy-filtered)</p>
            {portal.leaders.length === 0
              ? <p className="mt-1 text-white/70">No visible heroes yet.</p>
              : <ol className="mt-1 flex flex-col gap-1">
                {portal.leaders.map((l, i) => (
                  <li key={l.accountId} className="flex flex-wrap justify-between gap-2">
                    <span>{i + 1}. {l.name}{l.isYou ? " (you)" : ""}{l.guild ? ` · ${l.guild}` : ""}</span>
                    <span className="text-white/65">Lv {l.totalLevel} · {l.quests} quests · {l.bossWins} boss wins</span>
                  </li>
                ))}
              </ol>}
            <button className={`${smallBtn} mt-2`} onClick={() => setPanel("leaders")}>
              Full leaderboards
            </button>
          </div>
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">📅 Public event calendar</p>
            {portal.calendar.length === 0
              ? <p className="mt-1 text-white/70">Nothing scheduled right now.</p>
              : <ul className="mt-1 flex flex-col gap-1.5">
                {portal.calendar.slice(0, 12).map((c) => (
                  <li key={c.id}>
                    <b>{c.name}</b>{c.live ? " · live now" : ""}
                    <span className="block text-xs text-white/65">
                      {c.detail} · {ecoDate(c.startsAt)} → {ecoDate(c.endsAt)}
                    </span>
                  </li>
                ))}
              </ul>}
          </div>
        </div>
      )}

      {tab === "guilds" && (
        <div className="flex flex-col gap-3">
          {me.guild ? (
            <div className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif font-bold text-amber-200">
                🏰 {me.guild.name} · you are {me.guild.myRole}
              </p>
              {me.guild.announcement && <p className="mt-1 text-white/85">📣 {me.guild.announcement}</p>}
              {me.guild.rules && <p className="mt-1 whitespace-pre-wrap text-white/75">Rules: {me.guild.rules}</p>}
              {me.guild.canManage && (
                <div className="mt-2 flex flex-col gap-2">
                  <input aria-label="Guild announcement" {...FIELDS.ecosystem.announcement}
                    className={inputCls} value={announcement ?? me.guild.announcement}
                    onChange={(e) => setAnnouncement(e.target.value)}
                    placeholder="Guild announcement (leader/officer)" />
                  <textarea aria-label="Guild rules" {...FIELDS.ecosystem.rules}
                    className={inputCls} value={rules ?? me.guild.rules}
                    onChange={(e) => setRules(e.target.value)}
                    placeholder="Guild rules (leader/officer)" rows={3} />
                  <button className="ck-btn-primary rounded-full px-4 py-2 font-bold text-white"
                    aria-label="Save guild announcement and rules"
                    onClick={() => act({ action: "guild_meta_set",
                      announcement: announcement ?? me.guild?.announcement ?? "",
                      rules: rules ?? me.guild?.rules ?? "" })}>
                    Save announcement &amp; rules
                  </button>
                </div>
              )}
              <p className="mt-3 font-serif font-bold text-amber-200">Guild events</p>
              {me.guild.events.length === 0
                ? <p className="mt-1 text-white/70">No guild events scheduled.</p>
                : <ul className="mt-1 flex flex-col gap-2">
                  {me.guild.events.map((e) => (
                    <li key={e.id} className="rounded-xl bg-black/30 p-2.5">
                      <p className="font-bold">{e.title}{e.status === "cancelled" ? " (cancelled)" : ""}</p>
                      <p className="text-xs text-white/65">
                        {e.desc} · {ecoDate(e.startsAt)} → {ecoDate(e.endsAt)} · {e.rsvpCount} RSVP
                      </p>
                      {e.status === "scheduled" && (
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          <button className={smallBtn} aria-label={`${e.rsvped ? "Withdraw RSVP from" : "RSVP to"} ${e.title}`}
                            onClick={() => act({ action: "guild_event_rsvp", eventId: e.id })}>
                            {e.rsvped ? "Withdraw RSVP" : "RSVP"}
                          </button>
                          {(e.mine || me.guild?.canManage) && (
                            <button className={smallBtn} aria-label={`Cancel guild event ${e.title}`}
                              onClick={() => act({ action: "guild_event_cancel", eventId: e.id })}>
                              Cancel event
                            </button>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>}
              {me.guild.canManage && (
                <div className="mt-3 flex flex-col gap-2">
                  <p className="font-serif font-bold text-amber-200">Schedule a guild event</p>
                  <input aria-label="Guild event title" {...FIELDS.ecosystem.title}
                    className={inputCls} value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)} placeholder="Event title" />
                  <input aria-label="Guild event description" {...FIELDS.ecosystem.description}
                    className={inputCls} value={eventDesc}
                    onChange={(e) => setEventDesc(e.target.value)} placeholder="What is happening?" />
                  <label className="text-xs text-white/65">Starts
                    <input aria-label="Guild event start" type="datetime-local" className={inputCls}
                      value={eventStart} onChange={(e) => setEventStart(e.target.value)} />
                  </label>
                  <label className="text-xs text-white/65">Ends
                    <input aria-label="Guild event end" type="datetime-local" className={inputCls}
                      value={eventEnd} onChange={(e) => setEventEnd(e.target.value)} />
                  </label>
                  <button className="ck-btn-primary rounded-full px-4 py-2 font-bold text-white"
                    aria-label="Create guild event"
                    onClick={() => {
                      if (!eventTitle.trim() || !eventStart || !eventEnd) {
                        toast("Give the event a title, start and end time.", false); return;
                      }
                      act({ action: "guild_event_create", title: eventTitle,
                        description: eventDesc,
                        startsAt: new Date(eventStart).toISOString(),
                        endsAt: new Date(eventEnd).toISOString() });
                      setEventTitle(""); setEventDesc("");
                    }}>
                    Schedule event
                  </button>
                </div>
              )}
              <button className={`${smallBtn} mt-3`} onClick={() => setPanel("guild")}>
                Guild headquarters, missions &amp; members
              </button>
            </div>
          ) : (
            <p className="ck-card rounded-2xl p-3 text-sm text-white/75">
              You are not in a guild yet. Browse recruiting guilds below, or create one in the Guild panel.
              <button className={`${smallBtn} ml-2`} onClick={() => setPanel("guild")}>Open Guild panel</button>
            </p>
          )}
          <p className="font-serif font-bold text-amber-200">Guild directory &amp; rankings</p>
          {portal.guilds.length === 0 && (
            <p className="ck-card rounded-2xl p-3 text-sm text-white/70">No guilds founded yet.</p>
          )}
          {portal.guilds.map((g) => (
            <div key={g.id} className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif font-bold text-amber-100">
                #{g.rank} 🏰 {g.name} · Guild level {g.level}
                {g.recruiting ? " · recruiting" : ""}{g.mine ? " · your guild" : ""}
              </p>
              <p className="text-xs text-white/70">
                Leader {g.leaderName ?? "—"} · {g.members} members · {g.quests} quests ·
                {" "}{g.bossWins} boss wins · HQ {g.hqTierName} (level {g.hqLevel},
                {" "}{g.hqContributedGold.toLocaleString()} SNOW GOLD contributed) ·
                {" "}{g.upcomingEvents} upcoming events
              </p>
              {g.description && <p className="mt-1 text-white/80">{g.description}</p>}
              {g.pitch && <p className="mt-1 text-white/75">Recruitment: {g.pitch}</p>}
              {g.announcement && <p className="mt-1 text-white/75">📣 {g.announcement}</p>}
              {g.rules && <p className="mt-1 whitespace-pre-wrap text-xs text-white/65">Rules: {g.rules}</p>}
              <p className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                {g.achievements.map((a) => (
                  <span key={a.id} className={`rounded-full px-2 py-0.5 font-bold ${a.earned ? "bg-amber-400/25 text-amber-100" : "bg-white/10 text-white/55"}`}>
                    {a.icon} {a.name} {Math.min(a.progress, a.target)}/{a.target}
                  </span>
                ))}
              </p>
              {!g.mine && g.recruiting && (
                <button className={`${smallBtn} mt-2`} disabled={g.requested}
                  aria-label={g.requested ? `Join request pending for ${g.name}` : `Request to join ${g.name}`}
                  onClick={() => void run(api.growthAction({ action: "guild_join_request", guildId: g.id }))}>
                  {g.requested ? "Join request pending" : "Request to join"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "creators" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">🎥 Your creator status: {me.creator.status ?? "not applied"}</p>
            <p className="mt-1 text-white/75">
              Referred heroes {me.creator.analytics.referredHeroes} ·
              {" "}reached level 20: {me.creator.analytics.referredLevel20} ·
              {" "}level 35: {me.creator.analytics.referredLevel35} ·
              {" "}referral SNOW GOLD earned {me.creator.analytics.referralGoldEarned.toLocaleString()} ·
              {" "}creator bonus paid {me.creator.analytics.creatorBonusPaid.toLocaleString()} SNOW GOLD
            </p>
            <p className="mt-1 text-xs text-white/60">
              Creator rewards are SNOW GOLD only, recorded below for transparency. Referral codes never
              bypass beta invites. Apply or manage your referral code in Invite &amp; Rewards.
            </p>
            <button className={`${smallBtn} mt-2`} onClick={() => setPanel("growth")}>
              Invite &amp; Rewards
            </button>
            {me.creator.rewards.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 text-xs text-white/75">
                {me.creator.rewards.map((r) => (
                  <li key={r.id}>{ecoDate(r.at)} · {r.kind.replace(/_/g, " ")} · +{r.gold.toLocaleString()} SNOW GOLD · {r.detail}</li>
                ))}
              </ul>
            )}
          </div>
          {me.creator.status === "approved" ? (
            <>
              <div className="ck-card rounded-2xl p-3.5 text-sm">
                <p className="font-serif font-bold text-amber-200">Submit a gameplay video</p>
                <p className="mt-1 text-xs text-white/65">
                  YouTube, Twitch or X links only. Staff review every video before it appears publicly;
                  tracking parameters are stripped.
                </p>
                <div className="mt-2 flex flex-col gap-2">
                  <input aria-label="Video title" {...FIELDS.ecosystem.title} className={inputCls}
                    value={videoTitle} onChange={(e) => setVideoTitle(e.target.value)}
                    placeholder="Video title" />
                  <input aria-label="Video URL" {...FIELDS.ecosystem.videoUrl} className={inputCls}
                    value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=…" />
                  <button className="ck-btn-primary rounded-full px-4 py-2 font-bold text-white"
                    aria-label="Submit gameplay video for review"
                    onClick={() => {
                      if (!videoTitle.trim() || !videoUrl.trim()) {
                        toast("Give the video a title and a link.", false); return;
                      }
                      act({ action: "creator_video_submit", title: videoTitle, videoUrl });
                      setVideoTitle(""); setVideoUrl("");
                    }}>
                    Submit for review
                  </button>
                </div>
                {me.creator.videos.length > 0 && (
                  <ul className="mt-2 flex flex-col gap-1.5 text-xs text-white/75">
                    {me.creator.videos.map((v) => (
                      <li key={v.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <a href={v.url} target="_blank" rel="noreferrer" className="font-bold text-sky-200 underline">{v.title}</a>
                          {" "}· {v.platform} · {v.status}
                          {v.reviewNote ? ` · staff note: ${v.reviewNote}` : ""}
                        </span>
                        <button className={smallBtn} aria-label={`Delete video ${v.title}`}
                          onClick={() => act({ action: "creator_video_delete", videoId: v.id })}>
                          Delete
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="ck-card rounded-2xl p-3.5 text-sm">
                <p className="font-serif font-bold text-amber-200">Propose a creator campaign</p>
                <p className="mt-1 text-xs text-white/65">
                  Approved campaigns appear on the public event calendar. Campaigns never change rewards,
                  rankings or gameplay.
                </p>
                <div className="mt-2 flex flex-col gap-2">
                  <input aria-label="Campaign title" {...FIELDS.ecosystem.title} className={inputCls}
                    value={campaignTitle} onChange={(e) => setCampaignTitle(e.target.value)}
                    placeholder="Campaign title" />
                  <input aria-label="Campaign description" {...FIELDS.ecosystem.description}
                    className={inputCls} value={campaignDesc}
                    onChange={(e) => setCampaignDesc(e.target.value)}
                    placeholder="What are you running?" />
                  <label className="text-xs text-white/65">Starts
                    <input aria-label="Campaign start" type="datetime-local" className={inputCls}
                      value={campaignStart} onChange={(e) => setCampaignStart(e.target.value)} />
                  </label>
                  <label className="text-xs text-white/65">Ends
                    <input aria-label="Campaign end" type="datetime-local" className={inputCls}
                      value={campaignEnd} onChange={(e) => setCampaignEnd(e.target.value)} />
                  </label>
                  <button className="ck-btn-primary rounded-full px-4 py-2 font-bold text-white"
                    aria-label="Propose creator campaign"
                    onClick={() => {
                      if (!campaignTitle.trim() || !campaignStart || !campaignEnd) {
                        toast("Give the campaign a title, start and end time.", false); return;
                      }
                      act({ action: "creator_campaign_propose", title: campaignTitle,
                        description: campaignDesc,
                        startsAt: new Date(campaignStart).toISOString(),
                        endsAt: new Date(campaignEnd).toISOString() });
                      setCampaignTitle(""); setCampaignDesc("");
                    }}>
                    Propose campaign
                  </button>
                </div>
                {me.creator.campaigns.length > 0 && (
                  <ul className="mt-2 flex flex-col gap-1.5 text-xs text-white/75">
                    {me.creator.campaigns.map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span><b>{c.title}</b> · {c.status} · {ecoDate(c.startsAt)} → {ecoDate(c.endsAt)}</span>
                        {(c.status === "pending" || c.status === "approved") && (
                          <button className={smallBtn} aria-label={`Cancel campaign ${c.title}`}
                            onClick={() => act({ action: "creator_campaign_cancel", campaignId: c.id })}>
                            Cancel
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <p className="ck-card rounded-2xl p-3 text-sm text-white/75">
              Approved creators can showcase gameplay videos and propose campaigns here.
              {me.creator.status === "pending" ? " Your application is awaiting staff review." : ""}
            </p>
          )}
          <p className="font-serif font-bold text-amber-200">Approved creators</p>
          {portal.creators.length === 0 && (
            <p className="ck-card rounded-2xl p-3 text-sm text-white/70">No approved creators yet.</p>
          )}
          {portal.creators.map((c) => (
            <div key={c.accountId} className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif font-bold text-amber-100">🎥 {c.heroName}</p>
              <p className="text-xs text-white/70">
                {c.platform}
                {c.channelUrl && <> · <a href={c.channelUrl} target="_blank" rel="noreferrer" className="text-sky-200 underline">channel</a></>}
                {c.referralCode ? ` · referral code ${c.referralCode} (invite still required)` : ""}
              </p>
              {c.videos.length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-1 text-xs">
                  {c.videos.map((v) => (
                    <li key={v.id}>
                      ▶️ <a href={v.url} target="_blank" rel="noreferrer" className="font-bold text-sky-200 underline">{v.title}</a>
                      <span className="text-white/55"> · {v.platform}</span>
                    </li>
                  ))}
                </ul>
              )}
              {c.campaigns.length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-1 text-xs text-white/75">
                  {c.campaigns.map((x) => (
                    <li key={x.id}>📣 <b>{x.title}</b>{x.live ? " · live" : ""} · {x.desc} · {ecoDate(x.startsAt)} → {ecoDate(x.endsAt)}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "market" && (
        <div className="flex flex-col gap-3">
          <p className="ck-card rounded-2xl p-3 text-sm text-white/80">{portal.market.feeNote}</p>
          {reportTarget && (
            <div className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif font-bold text-amber-200">Report listing: {reportTarget.name}</p>
              <div className="mt-2 flex flex-col gap-2">
                <select aria-label="Report reason" className={inputCls} value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}>
                  <option value="scam">Scam</option>
                  <option value="price_manipulation">Price manipulation</option>
                  <option value="inappropriate">Inappropriate</option>
                  <option value="duplicate">Duplicate</option>
                  <option value="other">Other</option>
                </select>
                <input aria-label="Report detail" {...FIELDS.ecosystem.detail} className={inputCls}
                  value={reportDetail} onChange={(e) => setReportDetail(e.target.value)}
                  placeholder="What should staff check? (optional)" />
                <span className="flex flex-wrap gap-1.5">
                  <button className="ck-btn-primary rounded-full px-4 py-2 font-bold text-white"
                    aria-label={`Submit report for ${reportTarget.name}`}
                    onClick={() => {
                      act({ action: "market_report", reportKind: reportTarget.kind,
                        listingId: reportTarget.id, reason: reportReason, detail: reportDetail });
                      setReportTarget(null); setReportDetail("");
                    }}>
                    Submit report
                  </button>
                  <button className={smallBtn} aria-label="Cancel report"
                    onClick={() => setReportTarget(null)}>Cancel</button>
                </span>
                <p className="text-xs text-white/60">Reports go to staff moderation. Reporting never auto-punishes anyone.</p>
              </div>
            </div>
          )}
          <p className="font-serif font-bold text-amber-200">🎀 Cosmetic listings (escrowed, SNOW GOLD)</p>
          {portal.market.cosmeticListings.length === 0 && (
            <p className="ck-card rounded-2xl p-3 text-sm text-white/70">
              No cosmetic listings right now. List a store-bought cosmetic below.
            </p>
          )}
          {portal.market.cosmeticListings.map((l) => (
            <div key={l.id} className="ck-card flex flex-wrap items-center gap-3 rounded-2xl p-3 text-sm">
              <span className="text-2xl" aria-hidden>{l.icon}</span>
              <div className="min-w-[160px] flex-1">
                <p className="font-bold">{l.name}</p>
                <p className="text-xs text-white/65">
                  {l.category} · seller {l.sellerName}
                  {l.storePrice !== null ? ` · store price ${l.storePrice.toLocaleString()}` : ""}
                  {" "}· fee {l.fee.toLocaleString()} · seller receives {l.sellerReceives.toLocaleString()}
                  {" "}· expires {ecoDate(l.expiresAt)}
                </p>
              </div>
              <p className="font-serif font-black text-amber-300">{l.price.toLocaleString()} SNOW GOLD</p>
              {l.mine ? (
                <button className={smallBtn} aria-label={`Cancel your listing of ${l.name}`}
                  onClick={() => act({ action: "cosmetic_cancel", listingId: l.id })}>
                  Cancel listing
                </button>
              ) : (
                <span className="flex gap-1.5">
                  <button className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold disabled:opacity-40"
                    disabled={ch.gold < l.price}
                    aria-label={`Buy ${l.name} for ${l.price} SNOW GOLD`}
                    onClick={() => act({ action: "cosmetic_buy", listingId: l.id })}>
                    Buy
                  </button>
                  <button className={smallBtn} aria-label={`Report cosmetic listing ${l.name}`}
                    onClick={() => setReportTarget({ kind: "cosmetic", id: l.id, name: l.name })}>
                    Report
                  </button>
                </span>
              )}
            </div>
          ))}
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Your cosmetics &amp; trading eligibility</p>
            <p className="mt-1 text-xs text-white/65">
              Only SNOW GOLD store cosmetics with a verified purchase record can trade. Earned, membership,
              season and supporter cosmetics never trade. Listing escrows the cosmetic server-side for
              7 days; cancelling or expiry returns it.
            </p>
            {me.market.tradeable.length === 0
              ? <p className="mt-2 text-white/70">You own no cosmetics yet.</p>
              : <ul className="mt-2 flex flex-col gap-2">
                {me.market.tradeable.map((t) => (
                  <li key={t.cosmeticId} className="rounded-xl bg-black/30 p-2.5">
                    <p className="font-bold">{t.icon} {t.name}
                      <span className="text-xs font-normal text-white/60">
                        {" "}· {t.category} · store {t.storePrice.toLocaleString()} SNOW GOLD
                      </span>
                    </p>
                    {t.listed
                      ? <p className="text-xs text-amber-200">Listed in escrow — cancel it above to get it back.</p>
                      : t.tradeable ? (
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <input aria-label={`Listing price for ${t.name}`} type="number"
                            {...FIELDS.ecosystem.price} className="ck-input w-32 rounded-xl border border-white/20 bg-black/35 px-3 py-2 text-sm text-white"
                            value={listPrices[t.cosmeticId] ?? t.storePrice}
                            onChange={(e) => setListPrices((prev) => ({
                              ...prev, [t.cosmeticId]: Number(e.target.value) }))} />
                          <span className="text-xs text-white/60">
                            {t.minPrice.toLocaleString()}–{t.maxPrice.toLocaleString()} SNOW GOLD ·
                            {" "}fee {portal.market.feePct}% burned
                          </span>
                          <button className={smallBtn} aria-label={`List ${t.name} for sale`}
                            onClick={() => act({ action: "cosmetic_list", cosmeticId: t.cosmeticId,
                              price: listPrices[t.cosmeticId] ?? t.storePrice })}>
                            List for sale
                          </button>
                        </span>
                      ) : <p className="text-xs text-white/60">{t.problem}</p>}
                  </li>
                ))}
              </ul>}
            {me.market.myCosmeticListings.length > 0 && (
              <>
                <p className="mt-3 font-serif font-bold text-amber-200">Your cosmetic listing history</p>
                <ul className="mt-1 flex flex-col gap-1 text-xs text-white/75">
                  {me.market.myCosmeticListings.map((l) => (
                    <li key={l.id}>
                      {l.icon} {l.name} · {l.price.toLocaleString()} SNOW GOLD · {l.status}
                      {l.buyerName ? ` · bought by ${l.buyerName}` : ""}
                      {l.fee !== null ? ` · fee ${l.fee.toLocaleString()}` : ""}
                      {" "}· {ecoDate(l.at)}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <p className="font-serif font-bold text-amber-200">🧺 Item listings</p>
          <p className="text-xs text-white/60">
            Buy and list items in Shop → Marketplace; report a listing here for staff moderation.
            <button className={`${smallBtn} ml-2`} onClick={() => setPanel("market")}>Open Marketplace</button>
          </p>
          {portal.market.itemListings.length === 0 && (
            <p className="ck-card rounded-2xl p-3 text-sm text-white/70">No item listings right now.</p>
          )}
          {portal.market.itemListings.map((l) => (
            <div key={l.id} className="ck-card flex flex-wrap items-center gap-3 rounded-2xl p-3 text-sm">
              <span className="text-2xl" aria-hidden>{l.icon}</span>
              <div className="min-w-[160px] flex-1">
                <p className="font-bold">{l.name} × {l.qty}</p>
                <p className="text-xs text-white/65">
                  seller {l.seller} · expires {ecoDate(l.expiresAt)}
                </p>
              </div>
              <p className="font-serif font-black text-amber-300">{l.price.toLocaleString()} SNOW GOLD</p>
              {!l.mine && (
                <button className={smallBtn} aria-label={`Report item listing ${l.name}`}
                  onClick={() => setReportTarget({ kind: "item", id: String(l.id), name: `${l.name} × ${l.qty}` })}>
                  Report
                </button>
              )}
            </div>
          ))}
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Your marketplace transaction history</p>
            {me.market.transactions.length === 0
              ? <p className="mt-1 text-white/70">No marketplace trades yet.</p>
              : <ul className="mt-1 flex flex-col gap-1 text-xs text-white/75">
                {me.market.transactions.map((t) => (
                  <li key={t.id}>
                    {ecoDate(t.at)} · {t.direction} {t.icon} {t.item} × {t.qty} ·
                    {" "}{t.price.toLocaleString()} SNOW GOLD · fee {t.fee.toLocaleString()} ·
                    {" "}{t.status}{t.counterparty ? ` · with ${t.counterparty}` : ""}
                  </li>
                ))}
              </ul>}
            {me.market.myReports.length > 0 && (
              <>
                <p className="mt-3 font-serif font-bold text-amber-200">Your reports</p>
                <ul className="mt-1 flex flex-col gap-1 text-xs text-white/75">
                  {me.market.myReports.map((r) => (
                    <li key={r.id}>{ecoDate(r.at)} · {r.kind} listing · {r.reason.replace(/_/g, " ")} · {r.status}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      {tab === "plus" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">👑 Kingdom Plus membership</p>
            <p className="mt-1 text-white/75">
              Status: <b>{state.commercial?.membership.status ?? "none"}</b>
              {state.commercial?.membership.planId ? ` · plan ${state.commercial.membership.planId}` : ""}
              {state.commercial?.membership.source ? ` · source ${state.commercial.membership.source.replace(/_/g, " ")}` : ""}
              {state.commercial?.membership.expiresAt
                ? ` · ${state.commercial.membership.status === "cancelled" ? "benefits until" : "active until"} ${ecoDate(state.commercial.membership.expiresAt)}`
                : ""}
            </p>
            <p className="mt-1 text-xs text-white/65">
              {state.catalog.commercial?.paymentsNote
                ?? "Payments are disabled; membership is not on sale."}
              {" "}Membership is cosmetic and social only — profile frames, appearance slots, collections
              and community perks. Never power, never loot boxes.
            </p>
            {state.commercial?.membership.active && state.commercial.membership.status !== "cancelled" && (
              confirmCancel ? (
                <span className="mt-2 flex flex-wrap gap-1.5">
                  <button className="ck-btn-primary rounded-full px-4 py-2 font-bold text-white"
                    aria-label="Confirm membership cancellation"
                    onClick={() => { setConfirmCancel(false);
                      void run(api.commercialAction({ action: "cancel_membership" })); }}>
                    Confirm cancellation
                  </button>
                  <button className={smallBtn} aria-label="Keep membership"
                    onClick={() => setConfirmCancel(false)}>Keep membership</button>
                </span>
              ) : (
                <button className={`${smallBtn} mt-2`} aria-label="Cancel membership"
                  onClick={() => setConfirmCancel(true)}>
                  Cancel membership
                </button>
              )
            )}
            <p className="mt-2 text-xs text-white/60">
              Refund support: open a support ticket in Settings. While payments are disabled there are no
              charges to refund; staff test grants are never sales.
            </p>
            <span className="mt-2 flex flex-wrap gap-1.5">
              <button className={smallBtn} onClick={() => setPanel("plus")}>
                Collections, appearance slots &amp; season pass
              </button>
              <button className={smallBtn} onClick={() => setPanel("settings")}>
                Support &amp; account settings
              </button>
            </span>
          </div>
          {(state.catalog.commercial?.membershipPlans ?? []).map((plan) => (
            <div key={plan.id} className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif font-bold text-amber-100">
                {plan.name} · {plan.priceLabel}
                {plan.periodDays ? ` · ${plan.periodDays} days` : ""}
              </p>
              <p className="mt-1 text-white/75">{plan.desc}</p>
              <ul className="mt-1 list-inside list-disc text-xs text-white/70">
                {plan.benefits.map((b) => <li key={b}>{b}</li>)}
              </ul>
              <p className="mt-1 text-xs text-amber-200">
                Not on sale — price unset until the owner approves payments after legal/tax review.
              </p>
            </div>
          ))}
          {(state.catalog.commercial?.storeCollections ?? []).length > 0 && (
            <div className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif font-bold text-amber-200">Cosmetic collections</p>
              <ul className="mt-1 flex flex-col gap-1.5 text-white/75">
                {(state.catalog.commercial?.storeCollections ?? []).map((c) => (
                  <li key={c.id}>{c.icon} <b>{c.name}</b> — {c.desc}
                    <span className="block text-xs text-white/55">{c.availability}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {tab === "sponsors" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">🤝 Current sponsors</p>
            {portal.sponsors.length === 0
              ? <p className="mt-1 text-white/70">
                  No sponsor is displayed right now. A sponsor appears only with an approved agreement,
                  active status and inside its campaign window.
                </p>
              : <ul className="mt-1 flex flex-col gap-1.5">
                {portal.sponsors.map((s) => (
                  <li key={s.id}><b>{s.brand}</b> · {s.campaignType.replace(/_/g, " ")}
                    {s.placement ? ` · ${s.placement}` : ""}
                    <span className="block text-xs text-white/60">
                      {ecoDate(s.startsAt)} → {ecoDate(s.endsAt)} · Sponsors never affect gameplay,
                      rewards or rankings.
                    </span>
                  </li>
                ))}
              </ul>}
          </div>
          {me.sponsor.dashboards.map((d) => (
            <div key={d.sponsorId} className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif font-bold text-amber-200">📊 Sponsor dashboard · {d.brand}</p>
              <p className="mt-1 text-white/75">
                Status {d.status} · {d.campaignType.replace(/_/g, " ")}
                {d.placement ? ` · ${d.placement}` : ""} · agreement
                {" "}{d.agreementApproved ? "approved" : "not approved yet"} ·
                {" "}{d.displayable ? "currently displayed" : "not displayed"}
              </p>
              <p className="mt-1 text-white/75">
                Campaign window {ecoDate(d.startsAt)} → {ecoDate(d.endsAt)} ·
                {" "}{d.impressions.toLocaleString()} impressions across {d.impressionDays} player-days
              </p>
              {d.payments.length > 0 ? (
                <ul className="mt-1 text-xs text-white/70">
                  {d.payments.map((pp, i) => (
                    <li key={i}>Verified payment {pp.amount.toLocaleString()} {pp.currency} · {ecoDate(pp.at)}</li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-xs text-white/60">No verified payments recorded for this sponsor.</p>}
              <p className="mt-1 text-xs text-white/55">{d.note}</p>
            </div>
          ))}
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Apply to sponsor Christmas Kingdom</p>
            <p className="mt-1 text-xs text-white/65">
              One application per account at a time. Staff review every application; approval creates a
              prospect record and your sponsor dashboard — nothing is displayed or charged until an
              agreement is approved by the owner.
            </p>
            <div className="mt-2 flex flex-col gap-2">
              <input aria-label="Sponsor brand" {...FIELDS.ecosystem.brand} className={inputCls}
                value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Brand name" />
              <input aria-label="Sponsor contact" {...FIELDS.ecosystem.contact} className={inputCls}
                value={contact} onChange={(e) => setContact(e.target.value)}
                placeholder="Contact (email or handle)" />
              <input aria-label="Sponsor website" {...FIELDS.ecosystem.website} className={inputCls}
                value={website} onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://your-brand.example (optional)" />
              <select aria-label="Sponsorship campaign type" className={inputCls} value={campaignType}
                onChange={(e) => setCampaignType(e.target.value)}>
                <option value="general">General sponsorship</option>
                <option value="seasonal_event">Seasonal event</option>
                <option value="brand_placement">Brand placement</option>
                <option value="community_competition">Community competition</option>
                <option value="cosmetic_collection">Cosmetic collection</option>
              </select>
              <input aria-label="Sponsor placement" {...FIELDS.ecosystem.placement} className={inputCls}
                value={placement} onChange={(e) => setPlacement(e.target.value)}
                placeholder="Desired placement (optional)" />
              <input aria-label="Sponsor budget note" {...FIELDS.ecosystem.budgetNote} className={inputCls}
                value={budgetNote} onChange={(e) => setBudgetNote(e.target.value)}
                placeholder="Budget note (optional, no payment taken here)" />
              <textarea aria-label="Sponsor message" {...FIELDS.ecosystem.message} className={inputCls}
                value={sponsorMessage} onChange={(e) => setSponsorMessage(e.target.value)}
                placeholder="Tell us about your campaign" rows={3} />
              <button className="ck-btn-primary rounded-full px-4 py-2 font-bold text-white"
                aria-label="Submit sponsorship application"
                onClick={() => {
                  if (!brand.trim() || !contact.trim()) {
                    toast("Give your brand name and a contact.", false); return;
                  }
                  act({ action: "sponsor_apply", brand, contact, website,
                    campaignType, placement, budgetNote, message: sponsorMessage });
                  setBrand(""); setContact(""); setSponsorMessage("");
                }}>
                Submit application
              </button>
            </div>
            {me.sponsor.applications.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 text-xs text-white/75">
                {me.sponsor.applications.map((a) => (
                  <li key={a.id}>{ecoDate(a.at)} · {a.brand} · {a.campaignType.replace(/_/g, " ")} · {a.status}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {tab === "privacy" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">🔒 Profile privacy</p>
            <p className="mt-1 text-xs text-white/65">
              Public: anyone, including logged-out visitors. Members: logged-in heroes only (the original
              Community behaviour). Private: only you.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Profile visibility">
              {(["public", "members", "private"] as const).map((v) => (
                <button key={v} aria-pressed={me.privacy.visibility === v}
                  aria-label={`Set profile visibility to ${v}`}
                  onClick={() => act({ action: "set_privacy", visibility: v })}
                  className={`ck-tab rounded-full px-3.5 py-2 text-sm font-bold capitalize ${me.privacy.visibility === v ? "ck-tab-active" : "bg-white/10"}`}>
                  {v}
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-col gap-1.5">
              {([
                ["showStats", "Show player statistics"],
                ["showAchievements", "Show achievement collection"],
                ["showGuild", "Show guild"],
                ["showLinks", "Show social links"],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-white/85">
                  <input type="checkbox" aria-label={label} checked={me.privacy[key]}
                    onChange={(e) => act({ action: "set_privacy", [key]: e.target.checked })} />
                  {label}
                </label>
              ))}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-white/65">Showcase badge
                <select aria-label="Showcase badge" className={inputCls}
                  value={me.privacy.showcaseBadge ?? ""}
                  onChange={(e) => act({ action: "set_privacy", showcaseBadge: e.target.value })}>
                  <option value="">None</option>
                  {ch.badges.map((id) => {
                    const b = state.catalog.badges.find((x) => x.id === id);
                    return <option key={id} value={id}>{b ? `${b.icon} ${b.name}` : id}</option>;
                  })}
                </select>
              </label>
              <label className="text-xs text-white/65">Showcase cosmetic
                <select aria-label="Showcase cosmetic" className={inputCls}
                  value={me.privacy.showcaseCosmetic ?? ""}
                  onChange={(e) => act({ action: "set_privacy", showcaseCosmetic: e.target.value })}>
                  <option value="">None</option>
                  {ch.cosmetics.map((id) => {
                    const c = state.catalog.cosmetics.find((x) => x.id === id);
                    return <option key={id} value={id}>{c ? `${c.icon} ${c.name}` : id}</option>;
                  })}
                </select>
              </label>
              <label className="text-xs text-white/65">Profile frame
                <select aria-label="Profile frame" className={inputCls} value={me.privacy.frame}
                  onChange={(e) => act({ action: "set_privacy", frame: e.target.value })}>
                  {me.frames.map((f) => (
                    <option key={f} value={f}>{ECO_FRAME_LABEL[f] ?? f}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="mt-2 text-xs text-white/60">
              Aurora, Crimson and Gold frames are a Kingdom Plus cosmetic perk — the server checks
              membership. Bio and social links are edited in the Community Hub.
            </p>
            <button className={`${smallBtn} mt-2`} onClick={() => setPanel("community")}>
              Community Hub profile editor
            </button>
          </div>
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">🛡️ Account security &amp; your data</p>
            <p className="mt-1 text-white/75">
              One unified account for the game, portal, creator and sponsor surfaces — no duplicate logins.
              Change your password, regenerate your recovery code, sign out everywhere, or delete your
              account in Settings.
            </p>
            <span className="mt-2 flex flex-wrap gap-1.5">
              <button className={smallBtn} onClick={() => setPanel("settings")}>
                Account security settings
              </button>
              <button className="ck-btn-primary rounded-full px-4 py-2 font-bold text-white"
                aria-label="Download my data export"
                onClick={() => void exportData()}>
                Download my data (JSON)
              </button>
            </span>
            <p className="mt-2 text-xs text-white/60">
              The export contains your account, hero, profile, privacy, referrals, creator records,
              sponsor applications, listings, ledger, claims, purchases, marketplace trades and support
              tickets. It never contains password hashes, recovery codes or session tokens. Account
              deletion (Settings) removes your ecosystem records too; completed trade history stays for
              the other party's records.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

const MENU_GROUPS: [string, [Panel, IconName, string, string][]][] = [
  ["Hero", [
    ["character", "user", "Character", "C"], ["equipment", "shield", "Equipment", "E"],
    ["bag", "bag", "Backpack", "B"], ["skills", "chart", "Skills", "K"],
    ["quests", "scroll", "Quest Journal", "Q"], ["achievements", "medal", "Achievements", "J"],
    ["gamemaster", "sparkle", "Game Master", "H"],
  ]],
  ["World", [
    ["map", "map", "World Map", "M"], ["expansion", "sparkle", "Kingdom 2.0", "X"],
    ["dungeon", "key", "Dungeon", "U"],
    ["boss", "dragon", "Bosses", "Y"], ["events", "tree", "Seasonal Events", ""],
    ["workshop", "hammer", "Workshop", ""], ["arena", "snowball", "Arena", ""],
    ["craft", "hammer", "Crafting", ""], ["leaders", "trophy", "Leaderboards", "L"],
  ]],
  ["Social & economy", [
    ["people", "people", "People", "P"], ["friends", "people", "Friends & Party", "F"],
    ["guild", "castle", "Guild", "G"], ["chat", "chat", "Chat", "T"],
    ["shop", "shop", "Shop & Bank", ""], ["market", "scale", "Marketplace", ""],
    ["cosmetics", "bow", "Cosmetics", ""], ["plus", "crown", "Kingdom Plus", "V"],
    ["growth", "gift", "Invite & Rewards", "R"], ["community", "globe", "Community Hub", "N"],
    ["ecosystem", "globe", "Ecosystem", "O"],
    ["settings", "gear", "Settings", ""],
  ]],
];

// ---- Kingdom 2.0 panel: classes, companions, titles, dungeons, social, endgame ----
function ExpansionPanel(props: PanelProps) {
  const { state, ch, run, setPanel } = props;
  const cat = state.catalog;
  const xcat = cat.expansion;
  const x = state.expansion;
  const exp = ch.expansion;
  const [tab, setTab] = useState("class");
  const [difficulty, setDifficulty] = useState("normal");
  const [tradeTo, setTradeTo] = useState("");
  const [giveItem, setGiveItem] = useState("");
  const [giveQty, setGiveQty] = useState(1);
  const [giveGold, setGiveGold] = useState(0);
  const [wantItem, setWantItem] = useState("");
  const [wantQty, setWantQty] = useState(1);
  const [wantGold, setWantGold] = useState(0);
  const [activity, setActivity] = useState("Any adventure");
  const [hqAmount, setHqAmount] = useState(100);
  const [companionName, setCompanionName] = useState("");
  if (!xcat || !x || !exp) return <p className="text-sm text-white/70">Kingdom 2.0 is loading…</p>;
  const totalLvl = SKILLS.reduce((sum, k) => sum + levelForXp(ch.skills[k] ?? 0), 0);
  const myClass = xcat.classes.find((c) => c.id === exp.classId) ?? null;
  const act = (args: Record<string, unknown>) => void run(api.expansionAction(args as never));
  const tabs: [string, string][] = [
    ["class", "Class & Talents"], ["companions", "Companions"], ["titles", "Titles & Look"],
    ["dungeons", "Dungeons"], ["social", "Social"], ["endgame", "Endgame"],
  ];
  const inputCls = "ck-input w-full rounded-xl border border-white/20 bg-black/35 px-3 py-2 text-sm text-white";
  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card rounded-2xl p-3.5 text-sm">
        <p className="font-serif text-base font-bold text-amber-200">Kingdom 2.0 · Fourteen worlds</p>
        <p className="mt-1 text-white/75">
          {myClass ? `${myClass.icon} ${myClass.name}${exp.specId ? ` · ${myClass.specs.find((s) => s.id === exp.specId)?.name}` : ""}` : "No class chosen yet — pick one below (free)."}
          {" "}· Total level {totalLvl} · Talent points {x.me.talentPointsUsed}/{x.me.talentPoints}
          {" "}· Mastery tier {x.me.masteryTier} · Areas {ch.discoveredZones.length}/{cat.zones.length}
        </p>
        <p className="mt-1 text-xs text-white/55">
          Everything here is earned by playing. Premium stays cosmetic-only; SNOW GOLD is in-game coin.
          Weekly dungeon: <b className="text-amber-200">{x.me.weeklyDungeon.dungeonName} ({x.me.weeklyDungeon.difficulty})</b>
          {x.me.weeklyDungeon.claimed ? " — claimed ✓" : ` — clear it for ${x.me.weeklyDungeon.rewardGold} SNOW GOLD`}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Kingdom 2.0 sections">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`ck-tab rounded-full px-3.5 py-2 text-sm font-bold ${tab === id ? "ck-tab-active" : "bg-white/10"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "class" && (
        <div className="flex flex-col gap-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {xcat.classes.map((c) => (
              <div key={c.id} className={`ck-card rounded-2xl p-3.5 ${exp.classId === c.id ? "ring-2 ring-amber-300" : ""}`}>
                <p className="font-serif text-base font-bold" style={{ color: c.color }}>{c.icon} {c.name}</p>
                <p className="text-xs font-bold text-white/60">{c.role} · {c.primarySkills.join(" + ")}</p>
                <p className="mt-1 text-sm text-white/75">{c.identity}</p>
                <p className="mt-1.5 text-xs text-white/60">
                  {c.abilities.map((a) => `${a.icon} ${a.name}${a.unlockTotalLevel ? ` (Lv ${a.unlockTotalLevel})` : ""}`).join(" · ")}
                </p>
                <button disabled={exp.classId === c.id} aria-label={`Choose class ${c.name}`}
                  onClick={() => act({ action: "choose_class", targetId: c.id })}
                  className="mt-2 w-full rounded-full bg-[#1e8a4c] py-2 text-sm font-bold disabled:opacity-40">
                  {exp.classId === c.id ? "Your class" : exp.classId ? `Change class (${xcat.costs.classChange} SNOW GOLD)` : "Choose this class (free)"}
                </button>
              </div>
            ))}
          </div>
          {myClass && (
            <>
              <div className="ck-card rounded-2xl p-3.5">
                <p className="font-serif font-bold text-amber-200">Specialization {totalLvl < xcat.specUnlockTotalLevel ? `(unlocks at total level ${xcat.specUnlockTotalLevel})` : ""}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {myClass.specs.map((s) => (
                    <div key={s.id} className={`rounded-2xl bg-black/25 p-3 ${exp.specId === s.id ? "ring-2 ring-amber-300" : ""}`}>
                      <p className="font-bold">{s.name}</p>
                      <p className="text-sm text-white/75">{s.desc}</p>
                      <p className="text-xs text-amber-200">{s.bonus}</p>
                      <button disabled={exp.specId === s.id || totalLvl < xcat.specUnlockTotalLevel}
                        aria-label={`Choose specialization ${s.name}`}
                        onClick={() => act({ action: "choose_spec", targetId: s.id })}
                        className="mt-2 w-full rounded-full bg-white/15 py-1.5 text-sm font-bold disabled:opacity-40">
                        {exp.specId === s.id ? "Active" : exp.specId ? `Switch (${xcat.costs.specChange} SNOW GOLD)` : "Choose (free)"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div className="ck-card rounded-2xl p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-serif font-bold text-amber-200">
                    Talent tree · {x.me.talentPoints - x.me.talentPointsUsed} point(s) available
                  </p>
                  <button className={smallBtn} onClick={() => act({ action: "respec_talents" })}>
                    Respec ({xcat.costs.talentRespec} SNOW GOLD)
                  </button>
                </div>
                <p className="mt-1 text-xs text-white/60">
                  Earn 1 point per 6 total levels (cap 12). Branches: resilience · power · heart.
                  Current bonuses: +{x.me.effects.damagePct.toFixed(1)}% damage, +{x.me.effects.defencePct}% defence,
                  +{x.me.effects.critPct}% crit, +{x.me.effects.healPct}% healing, +{x.me.effects.gatherYieldPct.toFixed(1)}% gather yield,
                  +{x.me.effects.xpPct}% primary-skill XP.
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {myClass.talentNames.map((branch, b) => (
                    <div key={b} className="flex flex-col gap-1.5">
                      {branch.map((name, t) => {
                        const node = `${b}:${t}`;
                        const learned = exp.talents.includes(node);
                        const locked = t > 0 && !exp.talents.includes(`${b}:${t - 1}`);
                        return (
                          <button key={node} disabled={learned || locked || x.me.talentPointsUsed >= x.me.talentPoints}
                            aria-label={`Learn talent ${name}`}
                            onClick={() => act({ action: "learn_talent", targetId: node })}
                            className={`rounded-xl px-2 py-2.5 text-xs font-bold ${learned ? "bg-amber-400 text-black" : "bg-white/12"} disabled:opacity-45`}>
                            {learned ? "★ " : ""}{name}
                            <span className="block font-semibold opacity-70">
                              {b === 0 ? "+3% defence, +10% shield" : b === 1 ? "+3% damage, +1% crit" : "+8% heal, +2% yield/XP"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-white/60">
                  Abilities: {myClass.abilities.map((a) => `${a.icon} ${a.name} — ${a.desc} (${a.energy} energy, ${a.cooldownTurns}-turn cooldown)`).join(" ")}
                  {" "}Alternate basic attacks and abilities to build combo; at ×3 your next basic attack is a +50% finisher.
                </p>
              </div>
            </>
          )}
        </div>
      )}

      {tab === "companions" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">
              Companion: {exp.companion.name || ch.pet} · level {x.me.companionLevel}
            </p>
            <ProgressBar value={exp.companion.xp} max={x.me.companionXpNext} />
            <p className="mt-1 text-xs text-white/65">
              {exp.companion.xp} XP · fed {exp.companion.fed} times. Bond grants up to +4% gather yield and +3% damage.
              Companions also gain XP as you gather and battle. Change pet kind in the Character panel.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Object.entries(xcat.companionFood).map(([food, xp]) => (
                <button key={food} disabled={(ch.inventory[food] ?? 0) < 1}
                  aria-label={`Feed companion ${cat.items[food]?.name ?? food}`}
                  onClick={() => act({ action: "feed_companion", item: food })}
                  className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold disabled:opacity-35">
                  Feed {cat.items[food]?.icon} {cat.items[food]?.name ?? food} ×{ch.inventory[food] ?? 0} (+{xp} XP)
                </button>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <input aria-label="Companion name" className={inputCls} placeholder="Companion name"
                value={companionName} onChange={(e) => setCompanionName(e.target.value)} {...FIELDS.expansionAction.note} />
              <button className="shrink-0 rounded-full bg-[#1e8a4c] px-4 font-bold"
                onClick={() => act({ action: "rename_companion", note: companionName })}>Rename</button>
            </div>
          </div>
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Mount · level {x.me.mountLevel} {exp.mount.riding ? "· riding" : ""}</p>
            <p className="mt-1 text-xs text-white/65">
              {exp.mount.xp} XP · fed {exp.mount.fed} times. At mount level 5+, travel costs no energy while riding.
              {ch.equipment.mount ? ` Equipped: ${cat.items[ch.equipment.mount]?.name}.` : " Equip a mount item or own a mount appearance to ride."}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button className="rounded-full bg-[#d63a2f] px-4 py-1.5 text-xs font-bold"
                onClick={() => act({ action: "toggle_mount" })}>{exp.mount.riding ? "Dismount" : "Mount up"}</button>
              {Object.entries(xcat.mountFood).map(([food, xp]) => (
                <button key={food} disabled={(ch.inventory[food] ?? 0) < 1}
                  aria-label={`Feed mount ${cat.items[food]?.name ?? food}`}
                  onClick={() => act({ action: "feed_mount", item: food })}
                  className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold disabled:opacity-35">
                  Feed {cat.items[food]?.icon} {cat.items[food]?.name ?? food} ×{ch.inventory[food] ?? 0} (+{xp} XP)
                </button>
              ))}
            </div>
          </div>
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Cosmetic collections</p>
            <p className="mt-1 text-white/75">
              Owned cosmetics: {ch.cosmetics.length}. Rare 2.0 pieces are earned: Mythic Champion outfit
              (Mythic dungeon), Sanctuary Dragon mount (raid boss), Weekly Champion theme (competition),
              Guild Hall Banner (HQ level 2), Frost Whelp companion (Dragon Sanctum).
            </p>
            <button className="mt-2 rounded-full bg-white/15 px-4 py-2 text-sm font-bold" onClick={() => setPanel("cosmetics")}>
              Open cosmetic collection
            </button>
          </div>
        </div>
      )}

      {tab === "titles" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Advanced appearance</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="text-xs font-bold text-white/70">Skin tone
                <span className="mt-1 flex gap-1.5">
                  {xcat.skinTones.map((tone) => (
                    <button key={tone} aria-label={`Skin tone ${tone}`}
                      onClick={() => act({ action: "set_appearance", skin: tone })}
                      className={`h-8 w-8 rounded-full border-2 ${exp.appearance.skin === tone ? "border-amber-300" : "border-white/25"}`}
                      style={{ background: tone }} />
                  ))}
                </span>
              </label>
              <label className="text-xs font-bold text-white/70">Hair style
                <select aria-label="Hair style" className={inputCls} value={exp.appearance.hairStyle}
                  onChange={(e) => act({ action: "set_appearance", hairStyle: e.target.value })}>
                  {xcat.hairStyles.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-white/70">Accessory
                <select aria-label="Accessory" className={inputCls} value={exp.appearance.accessory}
                  onChange={(e) => act({ action: "set_appearance", accessory: e.target.value })}>
                  {xcat.accessories.map((a) => <option key={a} value={a}>{a.replace("_", " ")}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-white/70">Aura (Aurora Lv 36 · Celestial Lv 72)
                <select aria-label="Aura" className={inputCls} value={exp.appearance.aura}
                  onChange={(e) => act({ action: "set_appearance", aura: e.target.value })}>
                  {xcat.auras.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-white/70">Cape colour
                <select aria-label="Cape colour" className={inputCls} value={exp.appearance.cape}
                  onChange={(e) => act({ action: "set_appearance", cape: e.target.value })}>
                  {xcat.capeColors.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <p className="mt-2 text-xs text-white/55">Outfit colour, hair colour and pet kind stay in the Character panel; equipment appearances in Equipment.</p>
          </div>
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Titles ({x.me.titlesEarned.length}/{xcat.titles.length} earned)</p>
            <div className="mt-2 flex flex-col gap-1.5">
              {xcat.titles.map((t) => {
                const earned = x.me.titlesEarned.includes(t.id);
                return (
                  <div key={t.id} className={`flex items-center gap-2 rounded-xl px-3 py-2 ${earned ? "bg-white/10" : "bg-black/25 text-white/55"}`}>
                    <span aria-hidden>{t.icon}</span>
                    <span className="min-w-0 flex-1">
                      <b>{t.name}</b>
                      <span className="block text-xs opacity-75">{t.desc}</span>
                    </span>
                    <button disabled={!earned} aria-label={`Equip title ${t.name}`}
                      onClick={() => act({ action: "equip_title", targetId: exp.titleId === t.id ? undefined : t.id })}
                      className="shrink-0 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold disabled:opacity-35">
                      {exp.titleId === t.id ? "Equipped — tap to remove" : earned ? "Equip" : "Locked"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === "dungeons" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card flex flex-wrap items-center gap-2 rounded-2xl p-3.5 text-sm">
            <span className="font-serif font-bold text-amber-200">Difficulty</span>
            {xcat.difficulties.map((d) => (
              <button key={d.id} aria-pressed={difficulty === d.id} onClick={() => setDifficulty(d.id)}
                className={`ck-tab rounded-full px-3.5 py-1.5 text-sm font-bold ${difficulty === d.id ? "ck-tab-active" : "bg-white/10"}`}>
                {d.name}{d.minTotalLevel ? ` · Lv ${d.minTotalLevel}` : ""}
              </button>
            ))}
            <span className="w-full text-xs text-white/60">
              {xcat.difficulties.find((d) => d.id === difficulty)?.desc} Weekly challenge: {x.me.weeklyDungeon.dungeonName} on {x.me.weeklyDungeon.difficulty}
              {x.me.weeklyDungeon.claimed ? " (claimed ✓)" : ` (+${x.me.weeklyDungeon.rewardGold} SNOW GOLD on clear)`}.
            </span>
          </div>
          {x.dungeonRuns.length > 0 && (
            <div className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif font-bold text-amber-200">Active party/guild runs</p>
              {x.dungeonRuns.map((r) => (
                <div key={r.id} className="mt-2 rounded-xl bg-black/25 p-3">
                  <p className="font-bold">{r.dungeonName} ({r.difficulty}) · stage {r.stage + 1}/{r.stagesTotal}: {r.stageName}</p>
                  <ProgressBar value={r.hp} max={r.maxHp} color="bg-red-500" />
                  <p className="mt-1 text-xs text-white/65">
                    Shared HP {r.hp}/{r.maxHp} · {r.members.map((m) => `${m.name} ${m.damage}`).join(" · ")}
                  </p>
                  <div className="mt-2 flex gap-2">
                    {!r.joined && (
                      <button className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold"
                        onClick={() => act({ action: "run_join", targetId: r.id })}>Join run</button>
                    )}
                    {r.joined && (
                      <button className="ck-btn-primary rounded-full px-4 py-2 font-black"
                        onClick={() => act({ action: "run_attack", targetId: r.id })}>Attack {r.stageName}</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {xcat.dungeons.map((d) => {
            const world = cat.worlds.find((w) => w.id === d.world);
            const here = ch.world === d.world;
            const cd = exp.dungeonCooldowns[d.id] ?? 0;
            const onCooldown = Date.now() < cd;
            const inRun = exp.dungeonRun?.dungeonId === d.id;
            return (
              <div key={d.id} className="ck-card rounded-2xl p-3.5 text-sm">
                <p className="font-serif text-base font-bold">{d.icon} {d.name}
                  <span className="ml-2 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-black uppercase">{d.mode}</span>
                </p>
                <p className="text-white/75">{d.desc}</p>
                <p className="mt-1 text-xs text-white/60">
                  {world?.name} · total level {d.minTotalLevel}+ · stages: {d.stages.map((id) => cat.monsters.find((m) => m.id === id)?.name ?? id).join(" → ")}
                  <br />Mechanic: {d.mechanic}
                  <br />Clear loot ({difficulty}): {Math.round(d.baseGold * (xcat.difficulties.find((dd) => dd.id === difficulty)?.rewardMult ?? 1))} SNOW GOLD pool
                  + {cat.items[d.rewardItem]?.icon} {cat.items[d.rewardItem]?.name} for qualifiers.
                  {onCooldown ? ` Cooldown ~${Math.ceil((cd - Date.now()) / 3600_000)}h.` : ""}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {!here && (
                    <button className="rounded-full bg-white/15 px-4 py-2 font-bold" onClick={() => setPanel("map")}>
                      Travel via World Map ({world?.name})
                    </button>
                  )}
                  {here && d.mode === "solo" && !inRun && (
                    <button disabled={onCooldown || !!exp.dungeonRun}
                      aria-label={`Enter ${d.name} on ${difficulty}`}
                      onClick={() => { act({ action: "dungeon_start", targetId: d.id, difficulty }); setPanel(null); }}
                      className="rounded-full bg-[#d63a2f] px-4 py-2 font-black disabled:opacity-40">
                      Enter ({difficulty})
                    </button>
                  )}
                  {here && d.mode === "solo" && inRun && (
                    <>
                      <button className="rounded-full bg-[#d63a2f] px-4 py-2 font-black"
                        onClick={() => { act({ action: "dungeon_continue", targetId: d.id }); setPanel(null); }}>
                        Continue stage {(exp.dungeonRun?.stage ?? 0) + 1}/{d.stages.length}
                      </button>
                      <button className={smallBtn} onClick={() => act({ action: "dungeon_abandon" })}>Abandon</button>
                    </>
                  )}
                  {here && d.mode !== "solo" && (
                    <button aria-label={`Create ${d.name} run on ${difficulty}`}
                      onClick={() => act({ action: "run_create", targetId: d.id, difficulty })}
                      className="rounded-full bg-[#7c3aed] px-4 py-2 font-black">
                      Create {d.mode} run ({difficulty})
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <p className="text-xs text-white/55">
            Fair loot: party/guild gold pools split by damage share; heroes dealing 10%+ of total damage
            qualify for the reward item. Dungeon achievements and the Mythic cosmetic are in Achievements/Companions.
          </p>
        </div>
      )}

      {tab === "social" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Party finder</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <select aria-label="Party activity" className={`${inputCls} w-auto flex-1`} value={activity}
                onChange={(e) => setActivity(e.target.value)}>
                {xcat.partyActivities.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <button className="rounded-full bg-[#1e8a4c] px-4 font-bold"
                onClick={() => act({ action: "party_list", note: activity })}>List me</button>
              <button className={smallBtn} onClick={() => act({ action: "party_unlist" })}>Unlist</button>
            </div>
            <div className="mt-2 flex flex-col gap-1.5">
              {x.partyListings.length === 0 && <p className="text-white/60">No heroes listed right now — list yourself and they will come.</p>}
              {x.partyListings.map((l) => (
                <div key={l.accountId} className="flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <b>{l.name}</b> · total Lv {l.totalLevel}
                    {l.classId ? ` · ${xcat.classes.find((c) => c.id === l.classId)?.name}` : ""}
                    <span className="block text-xs text-white/65">{l.activity}</span>
                  </span>
                  {!l.mine && (
                    <button className="shrink-0 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold"
                      aria-label={`Join party with ${l.name}`}
                      onClick={() => act({ action: "party_join", targetId: String(l.accountId) })}>
                      Join party
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Direct player trading</p>
            <p className="mt-1 text-xs text-white/60">
              Dual confirmation, both sides re-validated at execution, 2% tax on gold exchanged (burned).
              Offers expire in 1 hour. Blocked heroes cannot trade.
            </p>
            {x.trades.map((t) => (
              <div key={t.id} className="mt-2 rounded-xl bg-black/25 p-3">
                <p>
                  <b>{t.fromName}</b> gives {t.giveItem ? `${t.giveQty}× ${cat.items[t.giveItem]?.name}` : ""}{t.giveItem && t.giveGold ? " + " : ""}{t.giveGold ? `${t.giveGold} SNOW GOLD` : ""}
                  {" "}for {t.wantItem ? `${t.wantQty}× ${cat.items[t.wantItem]?.name}` : ""}{t.wantItem && t.wantGold ? " + " : ""}{t.wantGold ? `${t.wantGold} SNOW GOLD` : ""}
                  {" "}from <b>{t.toName}</b>
                </p>
                <div className="mt-2 flex gap-2">
                  {!t.mine && (
                    <button className="rounded-full bg-[#1e8a4c] px-4 py-1.5 font-bold"
                      onClick={() => act({ action: "trade_confirm", targetId: t.id })}>Confirm trade</button>
                  )}
                  <button className={smallBtn} onClick={() => act({ action: "trade_cancel", targetId: t.id })}>Cancel</button>
                </div>
              </div>
            ))}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <input aria-label="Trade partner hero name" className={inputCls} placeholder="Partner hero name"
                value={tradeTo} onChange={(e) => setTradeTo(e.target.value)} {...FIELDS.expansionAction.toName} />
              <select aria-label="Item you give" className={inputCls} value={giveItem} onChange={(e) => setGiveItem(e.target.value)}>
                <option value="">Give: no item</option>
                {Object.entries(ch.inventory).filter(([, q]) => q > 0).map(([id, q]) => (
                  <option key={id} value={id}>Give {cat.items[id]?.name ?? id} (have {q})</option>
                ))}
              </select>
              <label className="text-xs font-bold text-white/70">Give qty
                <input aria-label="Give quantity" className={inputCls} {...FIELDS.expansionAction.qty}
                  value={giveQty} onChange={(e) => setGiveQty(Math.max(1, Number(e.target.value) || 1))} />
              </label>
              <label className="text-xs font-bold text-white/70">Give SNOW GOLD
                <input aria-label="Give gold" className={inputCls} {...FIELDS.expansionAction.gold}
                  value={giveGold} onChange={(e) => setGiveGold(Math.max(0, Number(e.target.value) || 0))} />
              </label>
              <select aria-label="Item you want" className={inputCls} value={wantItem} onChange={(e) => setWantItem(e.target.value)}>
                <option value="">Want: no item</option>
                {Object.values(cat.items).map((i) => <option key={i.id} value={i.id}>Want {i.name}</option>)}
              </select>
              <label className="text-xs font-bold text-white/70">Want qty
                <input aria-label="Want quantity" className={inputCls} {...FIELDS.expansionAction.wantQty}
                  value={wantQty} onChange={(e) => setWantQty(Math.max(1, Number(e.target.value) || 1))} />
              </label>
              <label className="text-xs font-bold text-white/70">Want SNOW GOLD
                <input aria-label="Want gold" className={inputCls} {...FIELDS.expansionAction.wantGold}
                  value={wantGold} onChange={(e) => setWantGold(Math.max(0, Number(e.target.value) || 0))} />
              </label>
            </div>
            <button className="mt-2 w-full rounded-full bg-[#d63a2f] py-2.5 font-black"
              onClick={() => act({ action: "trade_create", toName: tradeTo, item: giveItem || undefined,
                qty: giveQty, gold: giveGold, wantItem: wantItem || undefined, wantQty, wantGold })}>
              Send trade offer
            </button>
          </div>

          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Guild progression & headquarters</p>
            {x.guild ? (
              <>
                <p className="mt-1 text-white/75">
                  {x.guild.name} · guild level {x.guild.level} · {x.guild.members} member(s) · HQ level {x.guild.hqLevel}
                  {x.guild.nextHqTier ? ` · next: ${x.guild.nextHqTier.name} (${x.guild.hqContributedGold}/${x.guild.nextHqTier.cost} SNOW GOLD) — ${x.guild.nextHqTier.perk}` : " · HQ complete"}
                </p>
                <div className="mt-2 flex gap-2">
                  <input aria-label="Guild HQ contribution gold" className={inputCls} {...FIELDS.expansionAction.gold}
                    value={hqAmount} onChange={(e) => setHqAmount(Math.max(10, Number(e.target.value) || 10))} />
                  <button className="shrink-0 rounded-full bg-[#1e8a4c] px-4 font-bold"
                    onClick={() => act({ action: "guild_hq_contribute", gold: hqAmount })}>Contribute</button>
                </div>
                <div className="mt-3 rounded-xl bg-black/25 p-3">
                  <p className="font-bold">Weekly guild mission: {x.guild.mission.name}</p>
                  <p className="text-xs text-white/65">{x.guild.mission.desc} Reward {x.guild.mission.rewardGold} SNOW GOLD
                    {x.guild.mission.hqBonusPct ? ` (incl. +${x.guild.mission.hqBonusPct}% HQ bonus)` : ""}.
                    Contribute {x.guild.mission.minContribution}+ yourself to claim.</p>
                  <ProgressBar value={x.guild.mission.progress} max={x.guild.mission.target} />
                  <p className="mt-1 text-xs text-white/65">
                    Progress {x.guild.mission.progress}/{x.guild.mission.target} · you {x.guild.mission.myContribution}
                    {" "}· {x.guild.mission.contributions.map((c) => `${c.name} ${c.amount}`).join(" · ")}
                  </p>
                  <button disabled={!x.guild.mission.complete || x.guild.mission.claimed}
                    className="mt-2 rounded-full bg-amber-400 px-4 py-2 font-black text-black disabled:opacity-40"
                    onClick={() => act({ action: "guild_mission_claim" })}>
                    {x.guild.mission.claimed ? "Mission reward claimed ✓" : "Claim mission reward"}
                  </button>
                </div>
              </>
            ) : (
              <p className="mt-1 text-white/70">Join or found a guild in the People panel to build a headquarters and run weekly guild missions.</p>
            )}
          </div>

          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Friend activity</p>
            {x.activity.length === 0
              ? <p className="mt-1 text-white/60">No recent activity from you or your friends yet — clear a dungeon or choose a class.</p>
              : x.activity.map((a, i) => (
                <p key={i} className="mt-1 text-white/75">
                  <b>{a.name}</b> {a.text} <span className="text-xs text-white/45">{new Date(a.at).toLocaleDateString()}</span>
                </p>
              ))}
          </div>
        </div>
      )}

      {tab === "endgame" && (
        <div className="flex flex-col gap-3">
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Rotating seasonal challenges</p>
            {xcat.seasonalChallenges.map((s) => (
              <p key={s.id} className="mt-1.5 text-white/75">
                <b>{s.name}</b> — {s.desc} <span className="text-amber-200">{s.reward}</span>
              </p>
            ))}
            <p className="mt-2 text-xs text-white/60">
              Seasonal raid bosses: Ancient Frost Dragon (Frozen Dragon Sanctuary, Lv 64) and Celestial Warden
              (Celestial Ice Palace, Lv 72) — shared-HP encounters on the World Map, loot by damage share.
            </p>
            <button className="mt-2 rounded-full bg-white/15 px-4 py-2 font-bold" onClick={() => setPanel("map")}>Open World Map</button>
          </div>
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Weekly community competition</p>
            {x.competition ? (
              <>
                <p className="mt-1 text-white/75"><b>{x.competition.name}</b> ({x.competition.week}) — {x.competition.desc}
                  Winner claims 500 SNOW GOLD + Weekly Champion theme next week.</p>
                {!x.competition.joined && (
                  <button className="mt-2 rounded-full bg-[#1e8a4c] px-4 py-2 font-bold"
                    onClick={() => act({ action: "competition_join" })}>Enter competition</button>
                )}
                <div className="mt-2 flex flex-col gap-1">
                  {x.competition.standings.length === 0 && <p className="text-white/60">No entrants yet this week.</p>}
                  {x.competition.standings.map((s, i) => (
                    <p key={s.accountId} className={s.isYou ? "font-bold text-amber-200" : "text-white/75"}>
                      {i + 1}. {s.name} — {s.progress}{s.isYou ? " (you)" : ""}
                    </p>
                  ))}
                </div>
                {x.competition.previous?.iWon && !x.competition.previous.claimed && (
                  <button className="mt-2 rounded-full bg-amber-400 px-4 py-2 font-black text-black"
                    onClick={() => act({ action: "competition_claim" })}>
                    Claim last week's champion prize
                  </button>
                )}
              </>
            ) : <p className="mt-1 text-white/60">Competition loading…</p>}
          </div>
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">Mastery (long-term progression)</p>
            <p className="mt-1 text-white/75">
              Mastery tier {x.me.masteryTier} · claimed {x.me.masteryClaimed}. Tiers grow with total level past 60
              and every 5 dungeon clears; each tier pays {x.me.masteryRewardGold}×tier SNOW GOLD.
            </p>
            <button disabled={x.me.masteryClaimed >= x.me.masteryTier}
              className="mt-2 rounded-full bg-amber-400 px-4 py-2 font-black text-black disabled:opacity-40"
              onClick={() => act({ action: "claim_mastery" })}>
              Claim mastery reward
            </button>
          </div>
          {([
            ["Dungeon clears", x.leaderboards.dungeon],
            ["Companion level", x.leaderboards.companion],
            ["Mastery tier", x.leaderboards.mastery],
          ] as const).map(([label, rows]) => (
            <div key={label} className="ck-card rounded-2xl p-3.5 text-sm">
              <p className="font-serif font-bold text-amber-200">Leaderboard · {label}</p>
              {rows.length === 0 ? <p className="mt-1 text-white/60">No heroes yet.</p>
                : rows.map((r, i) => (
                  <p key={String(r.accountId)} className={r.isYou ? "mt-1 font-bold text-amber-200" : "mt-1 text-white/75"}>
                    {i + 1}. {r.name}{r.classId ? ` · ${xcat.classes.find((c) => c.id === r.classId)?.name}` : ""} — {r.value}{r.isYou ? " (you)" : ""}
                  </p>
                ))}
            </div>
          ))}
          <div className="ck-card rounded-2xl p-3.5 text-sm">
            <p className="font-serif font-bold text-amber-200">High-level crafting</p>
            <p className="mt-1 text-white/75">
              New materials from the eight worlds feed six endgame recipes: Aurora Longbow, Prism Pickaxe,
              Temple Guardian Robe, Dragonheart Armor, Celestial Blade and Celestial Sleigh (workshop bench required).
            </p>
            <button className="mt-2 rounded-full bg-white/15 px-4 py-2 font-bold" onClick={() => setPanel("craft")}>Open Crafting</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- AI Game Master panel (Beta 0.13.0): assistant, smart NPCs, support,
// and the staff dashboard. The engine is deterministic and read-only; this
// panel only sends questions and renders grounded answers.
type GmRec = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const GM_SUGGESTION_CHIPS = [
  "What quest should I do next?",
  "Recommend a build for my hero",
  "How do I craft a Wrapped Gift?",
  "Am I ready for the Royal Dungeon?",
  "How do I beat the Ice Dragon?",
  "Where do I find starwood?",
  "I just started — what do I do first?",
  "How do I earn SNOW GOLD?",
];
const GM_TOPICS: [string, string][] = [
  ["greeting", "Greet"], ["quest", "Quest hint"], ["tip", "Ask for a tip"],
  ["role", "Who are you?"], ["farewell", "Farewell"],
];

function GmAnswerCard({ answer, onAsk, onPanel, onEscalate, busy }: {
  answer: GmRec;
  onAsk: (q: string) => void;
  onPanel: (p: Panel) => void;
  onEscalate?: () => void;
  busy: boolean;
}) {
  return (
    <div className="ck-card rounded-3xl p-4">
      <h3 className="flex items-center gap-2 font-serif text-base font-black text-amber-200">
        <Icon name="sparkle" size={18} /> {answer.title}
      </h3>
      {(answer.body ?? []).map((line: string, i: number) => (
        <p key={i} className="mt-1.5 text-sm leading-relaxed text-white/85">{line}</p>
      ))}
      {(answer.bullets ?? []).length > 0 && (
        <ul className="mt-2 flex flex-col gap-1.5">
          {(answer.bullets as string[]).map((b, i) => (
            <li key={i} className="flex gap-2 text-sm leading-relaxed text-white/80">
              <span className="mt-0.5 shrink-0 text-amber-300" aria-hidden>✦</span>
              <span>{b}</span>
            </li>
          ))}
        </ul>
      )}
      {(answer.sources ?? []).length > 0 && (
        <p className="mt-2.5 text-[11px] text-white/45">
          Based on: {(answer.sources as string[]).join(" · ")}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {answer.panel && (
          <button className="ck-btn-primary rounded-full px-4 py-2 text-sm font-black"
            aria-label={`Open ${PANEL_TITLES[answer.panel] ?? answer.panel} panel`}
            onClick={() => onPanel(answer.panel as Panel)}>
            Open {PANEL_TITLES[answer.panel] ?? answer.panel}
          </button>
        )}
        {answer.escalate && onEscalate && (
          <button className="rounded-full bg-red-700 px-4 py-2 text-sm font-black disabled:opacity-40"
            disabled={busy} aria-label="Send this to a human administrator"
            onClick={onEscalate}>
            Send to staff
          </button>
        )}
        {(answer.suggestions ?? []).map((s: string) => (
          <button key={s} className={smallBtn} disabled={busy}
            aria-label={`Ask: ${s}`} onClick={() => onAsk(s)}>{s}</button>
        ))}
      </div>
    </div>
  );
}

function GameMasterPanel(props: PanelProps) {
  const { state, ch, run, toast, setPanel } = props;
  const cat = state.catalog;
  const staff = isStaff(state.account?.role);
  const [tab, setTab] = useState("assistant");
  const [enabled, setEnabledState] = useState(() => {
    try { return localStorage.getItem("ck-gm-enabled") !== "off"; } catch { return true; }
  });
  const setEnabled = (b: boolean) => {
    setEnabledState(b);
    try { localStorage.setItem("ck-gm-enabled", b ? "on" : "off"); } catch { /* session only */ }
  };
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ q: string; answer: GmRec }[]>([]);
  const npcsHere = cat.npcs.filter((n) => n.world === ch.world);
  const [npcId, setNpcId] = useState(() => {
    try {
      const saved = localStorage.getItem("ck-gm-npc");
      if (saved && cat.npcs.some((n) => n.id === saved)) return saved;
    } catch { /* fall through */ }
    return npcsHere[0]?.id ?? cat.npcs[0]?.id ?? "";
  });
  const [dialogue, setDialogue] = useState<GmRec | null>(null);
  const [supportQ, setSupportQ] = useState("");
  const [supportAnswer, setSupportAnswer] = useState<GmRec | null>(null);
  const [supportSummary, setSupportSummary] = useState<GmRec | null>(null);
  const [dash, setDash] = useState<GmRec | null>(null);
  const [dashBusy, setDashBusy] = useState(false);

  const ask = async (raw: string) => {
    const q = raw.trim();
    if (busy) return;
    if (!q) { toast("Type a question for the Game Master first.", false); return; }
    setBusy(true);
    try {
      const r = await api.gameMaster({ action: "ask", question: q });
      const gm = (r as GmRec).gm as GmRec | null;
      if (r.ok && gm?.answer) {
        setHistory((h) => [{ q, answer: gm.answer }, ...h].slice(0, 6));
        setQuestion("");
      } else toast(r.message, r.ok);
    } catch (e) {
      toast(e instanceof Error ? e.message : "The Game Master could not answer.", false);
    } finally { setBusy(false); }
  };
  const talk = async (topic: string) => {
    if (!npcId || busy) return;
    setBusy(true);
    try {
      const r = await api.gameMaster({ action: "npc", npcId, topic: topic as never });
      const gm = (r as GmRec).gm as GmRec | null;
      if (r.ok && gm?.dialogue) setDialogue(gm.dialogue);
      else toast(r.message, r.ok);
    } catch (e) {
      toast(e instanceof Error ? e.message : "That character could not reply.", false);
    } finally { setBusy(false); }
  };
  const askSupport = async () => {
    const q = supportQ.trim();
    if (busy) return;
    if (!q) { toast("Describe the problem first, then ask the support assistant.", false); return; }
    setBusy(true);
    try {
      const r = await api.gameMaster({ action: "support_ask", question: q });
      const gm = (r as GmRec).gm as GmRec | null;
      if (r.ok && gm?.answer) {
        setSupportAnswer(gm.answer);
        setSupportSummary(gm.summary ?? null);
      } else toast(r.message, r.ok);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Support assistant unavailable.", false);
    } finally { setBusy(false); }
  };
  const escalate = async (text: string) => {
    if (busy) return;
    if (!text.trim()) { toast("Describe the problem first, then send it to staff.", false); return; }
    setBusy(true);
    try {
      const r = await run(api.gameMaster({ action: "support_escalate", question: text.trim() }));
      if (r?.ok) { setSupportQ(""); setSupportAnswer(null); setSupportSummary(null); }
    } finally { setBusy(false); }
  };
  const loadDash = useCallback(async () => {
    setDashBusy(true);
    try {
      const r = await api.gameMaster({ action: "dashboard" });
      const gm = (r as GmRec).gm as GmRec | null;
      if (r.ok && gm?.dashboard) setDash(gm);
      else toast(r.message, r.ok);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not load the Game Master dashboard.", false);
    } finally { setDashBusy(false); }
  }, [toast]);
  useEffect(() => {
    if (tab === "dashboard" && staff && !dash && !dashBusy) void loadDash();
  }, [tab, staff, dash, dashBusy, loadDash]);
  const dashAct = async (args: GmRec) => {
    if (dashBusy) return;
    setDashBusy(true);
    try {
      const r = await run(api.gameMaster(args as never));
      const gm = (r as GmRec | null)?.gm as GmRec | undefined;
      if (gm?.dashboard) setDash(gm);
    } finally { setDashBusy(false); }
  };

  const tabs: [string, string][] = [
    ["assistant", "Assistant"], ["npcs", "Smart NPCs"], ["support", "Support"],
    ...(staff ? [["dashboard", "GM Dashboard"] as [string, string]] : []),
  ];
  const npc = cat.npcs.find((n) => n.id === npcId);
  const d = (dash?.dashboard ?? {}) as GmRec;
  const totals = (d.totals ?? {}) as GmRec;
  const trend = (d.activityTrend ?? []) as GmRec[];
  const trendMax = Math.max(1, ...trend.map((t) => Number(t.activeAccounts) || 0));

  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card rounded-3xl p-4">
        <p className="text-sm leading-relaxed text-white/85">
          Your in-game Game Master: quest guidance, builds, crafting, dungeon and boss
          strategy, and support — answered from the kingdom&apos;s real catalogs and{" "}
          {ch.name}&apos;s own progress. It is a deterministic in-game engine: no paid AI
          APIs, no external service sees your data, and it can never change your balance,
          grant rewards or complete quests for you.
        </p>
        <button aria-pressed={enabled} aria-label={`Game Master assistant ${enabled ? "on" : "off"}`}
          onClick={() => setEnabled(!enabled)}
          className="mt-2.5 rounded-full bg-white/10 px-4 py-2 text-sm font-bold">
          Assistant {enabled ? "on — tap to turn off" : "off — tap to turn on"}
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Game Master sections">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id}
            aria-label={`Game Master ${label}`}
            onClick={() => setTab(id)}
            className={`ck-tab rounded-full px-4 py-2 text-sm font-bold ${tab === id ? "ck-tab-active" : "bg-white/10"}`}>
            {label}
          </button>
        ))}
      </div>

      {!enabled && tab !== "dashboard" && (
        <div className="ck-card rounded-3xl p-4 text-sm text-white/80">
          The assistant is off — gameplay is unaffected. Turn it on above whenever you want guidance.
        </div>
      )}

      {enabled && tab === "assistant" && (
        <>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(question); }}>
            <label className="sr-only" htmlFor="gm-question">Ask the Game Master</label>
            <input id="gm-question" {...FIELDS.gameMaster.question}
              className="ck-input min-w-0 flex-1 rounded-full border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40"
              placeholder="Ask about quests, builds, crafting, bosses…"
              value={question} onChange={(e) => setQuestion(e.target.value)} />
            <button type="submit" disabled={busy || !question.trim()}
              aria-label="Ask the Game Master"
              className="ck-btn-primary shrink-0 rounded-full px-5 py-2.5 font-black disabled:opacity-40">
              {busy ? "…" : "Ask"}
            </button>
          </form>
          <div className="flex flex-wrap gap-1.5">
            {GM_SUGGESTION_CHIPS.map((s) => (
              <button key={s} className={smallBtn} disabled={busy}
                aria-label={`Ask: ${s}`} onClick={() => void ask(s)}>{s}</button>
            ))}
          </div>
          {history.map((h, i) => (
            <div key={`${h.q}-${i}`} className="flex flex-col gap-1.5">
              <p className="self-end rounded-2xl bg-amber-400/20 px-3.5 py-2 text-sm font-semibold text-amber-100">{h.q}</p>
              <GmAnswerCard answer={h.answer} busy={busy}
                onAsk={(q) => void ask(q)} onPanel={setPanel}
                onEscalate={() => void escalate(h.q)} />
            </div>
          ))}
          {history.length === 0 && (
            <p className="text-center text-sm text-white/55">
              Tap a question above, or type your own — try naming a quest, item, recipe, dungeon or boss.
            </p>
          )}
        </>
      )}

      {enabled && tab === "npcs" && (
        <>
          <div className="ck-card rounded-3xl p-4">
            <label className="text-sm font-bold" htmlFor="gm-npc">Talk to a kingdom character</label>
            <select id="gm-npc" aria-label="Choose a character to talk to"
              className="ck-input mt-1.5 w-full rounded-2xl border border-white/15 bg-black/40 px-3 py-2.5"
              value={npcId}
              onChange={(e) => { setNpcId(e.target.value); setDialogue(null); }}>
              {npcsHere.length > 0 && (
                <optgroup label={`Here in ${cat.worlds.find((w) => w.id === ch.world)?.name ?? ch.world}`}>
                  {npcsHere.map((n) => (
                    <option key={n.id} value={n.id}>{n.icon} {n.name} — {n.role}</option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Elsewhere in the kingdom">
                {cat.npcs.filter((n) => n.world !== ch.world).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.icon} {n.name} — {n.role} ({cat.worlds.find((w) => w.id === n.world)?.name ?? n.world})
                  </option>
                ))}
              </optgroup>
            </select>
            {npc && <p className="mt-2 text-sm italic text-white/70">“{npc.line}”</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {GM_TOPICS.map(([topic, label]) => (
                <button key={topic} className={smallBtn} disabled={busy || !npcId}
                  aria-label={`${label} — talk to ${npc?.name ?? "character"}`}
                  onClick={() => void talk(topic)}>{label}</button>
              ))}
            </div>
            <p className="mt-2.5 text-[11px] text-white/45">
              Dialogue adapts to your level, class and progress. It never changes quest
              requirements or rewards — those stay server-verified in the journal.
            </p>
          </div>
          {dialogue && (
            <div className="ck-card rounded-3xl p-4">
              <h3 className="font-serif text-base font-black text-amber-200">
                {dialogue.npcName} <span className="text-sm font-semibold text-white/60">· {dialogue.role}</span>
              </h3>
              {(dialogue.lines as string[]).map((line, i) => (
                <p key={i} className="mt-1.5 text-sm leading-relaxed text-white/85">{line}</p>
              ))}
              {dialogue.panel && (
                <button className="ck-btn-primary mt-3 rounded-full px-4 py-2 text-sm font-black"
                  aria-label={`Open ${PANEL_TITLES[dialogue.panel] ?? dialogue.panel} panel`}
                  onClick={() => setPanel(dialogue.panel as Panel)}>
                  Open {PANEL_TITLES[dialogue.panel] ?? dialogue.panel}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {enabled && tab === "support" && (
        <>
          <div className="ck-card rounded-3xl p-4">
            <label className="text-sm font-bold" htmlFor="gm-support">Describe your problem</label>
            <textarea id="gm-support" {...FIELDS.gameMaster.question} rows={4}
              className="ck-input mt-1.5 w-full rounded-2xl border border-white/15 bg-black/30 px-3.5 py-2.5 placeholder:text-white/40"
              placeholder="e.g. My quest progress looks wrong, or: I cannot log in…"
              value={supportQ} onChange={(e) => setSupportQ(e.target.value)} />
            <p className="mt-1.5 text-[11px] leading-relaxed text-white/50">
              Never type your password, recovery code or session token — staff will never
              ask for them, and anything credential-shaped is stripped before a ticket is filed.
              Account, payment and security issues always go to a human administrator.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <button className="ck-btn-primary rounded-full px-4 py-2 text-sm font-black disabled:opacity-40"
                disabled={busy || !supportQ.trim()} aria-label="Ask the support assistant"
                onClick={() => void askSupport()}>Ask support assistant</button>
              <button className="rounded-full bg-red-700 px-4 py-2 text-sm font-black disabled:opacity-40"
                disabled={busy || !supportQ.trim()} aria-label="Send to staff with an assistant summary"
                onClick={() => void escalate(supportQ)}>Send to staff with summary</button>
            </div>
          </div>
          {supportAnswer && (
            <GmAnswerCard answer={supportAnswer} busy={busy}
              onAsk={(q) => { setSupportQ(q); }} onPanel={setPanel}
              onEscalate={() => void escalate(supportQ)} />
          )}
          {supportSummary && (
            <div className="ck-card rounded-3xl p-4">
              <h3 className="font-serif text-sm font-black text-amber-200">Ticket summary preview</h3>
              <p className="mt-1 text-sm text-white/80">
                {supportSummary.title} · {String(supportSummary.category).replace(/_/g, " ")} · priority {supportSummary.priority}
              </p>
              <pre className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-white/65">{supportSummary.summary}</pre>
            </div>
          )}
        </>
      )}

      {tab === "dashboard" && staff && (
        <>
          <div className="flex items-center gap-2">
            <p className="flex-1 text-sm text-white/70">
              Verified records only — no fabricated statistics.
              {d.generatedAt ? ` Generated ${new Date(d.generatedAt).toLocaleString()}.` : ""}
            </p>
            <button className={smallBtn} disabled={dashBusy}
              aria-label="Refresh Game Master dashboard"
              onClick={() => void loadDash()}>{dashBusy ? "Loading…" : "Refresh"}</button>
          </div>
          {!dash && <p className="text-center text-sm text-white/55">Loading dashboard…</p>}
          {dash && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Stat label="Accounts" value={totals.accounts ?? 0} />
                <Stat label="Heroes" value={totals.heroes ?? 0} />
                <Stat label="Online now" value={totals.onlineNow ?? 0} />
                <Stat label="Quests done" value={totals.questsDone ?? 0} />
                <Stat label="Open tickets" value={totals.openTickets ?? 0} />
                <Stat label="SNOW GOLD in circulation" value={Number(totals.circulation ?? 0).toLocaleString()} />
              </div>
              <div className="ck-card rounded-3xl p-4">
                <h3 className="font-serif font-black text-amber-200">AI recommendations</h3>
                {((d.recommendations ?? []) as GmRec[]).map((r, i) => (
                  <p key={i} className="mt-1.5 text-sm leading-relaxed text-white/85">
                    <strong>{r.severity === "act" ? "🔴" : r.severity === "watch" ? "🟠" : "✦"} {r.title}.</strong> {r.detail}
                  </p>
                ))}
                <p className="mt-2 text-[11px] text-white/45">
                  Assistant usage: {dash.stats?.asks ?? 0} questions ({dash.stats?.cacheHits ?? 0} cache hits),{" "}
                  {dash.stats?.npcTalks ?? 0} NPC talks, {dash.stats?.escalations ?? 0} escalations. Every recommendation is logged below.
                </p>
              </div>
              <div className="ck-card rounded-3xl p-4">
                <h3 className="font-serif font-black text-amber-200">Player activity trend (7 days)</h3>
                <div className="mt-2 flex flex-col gap-1.5">
                  {trend.map((t) => (
                    <div key={t.day} className="flex items-center gap-2 text-xs text-white/75">
                      <span className="w-20 shrink-0">{t.day}</span>
                      <span className="h-3 rounded-full bg-amber-400/70"
                        style={{ width: `${Math.max(3, (Number(t.activeAccounts) / trendMax) * 45)}%` }} aria-hidden />
                      <span>{t.activeAccounts} active · +{Number(t.goldEarned).toLocaleString()} / −{Number(t.goldSpent).toLocaleString()} gold · {t.claims} claims</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="ck-card rounded-3xl p-4">
                <h3 className="font-serif font-black text-amber-200">Quest completion problems</h3>
                {((d.questProblems ?? []) as GmRec[]).length === 0
                  ? <p className="mt-1 text-sm text-white/70">No quest has been started yet.</p>
                  : ((d.questProblems ?? []) as GmRec[]).map((q) => (
                    <p key={q.id} className="mt-1 text-sm text-white/80">
                      {q.name} <span className="text-white/50">({q.category})</span> — {q.active} active, {q.done} done
                      {q.stuckRatio >= 70 && q.active >= 2 ? <strong className="text-orange-300"> · possibly blocking</strong> : null}
                    </p>
                  ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="ck-card rounded-3xl p-4">
                  <h3 className="font-serif font-black text-amber-200">Popular areas</h3>
                  {((d.popularAreas ?? []) as GmRec[]).slice(0, 6).map((w) => (
                    <p key={w.world} className="mt-1 text-sm text-white/80">
                      {w.name} — {w.online} online, {w.heroes} hero(es) here, discovered by {w.discoveredBy}
                    </p>
                  ))}
                </div>
                <div className="ck-card rounded-3xl p-4">
                  <h3 className="font-serif font-black text-amber-200">Boss failure rates</h3>
                  {((d.bossFailure ?? []) as GmRec[]).length === 0
                    ? <p className="mt-1 text-sm text-white/70">No co-op boss encounters recorded yet.</p>
                    : ((d.bossFailure ?? []) as GmRec[]).map((b) => (
                      <p key={b.bossId} className="mt-1 text-sm text-white/80">
                        {b.name} — {b.defeated} defeated, {b.expired} expired, {b.active} active
                        {b.failurePct !== null ? ` · ${b.failurePct}% failure` : ""}
                      </p>
                    ))}
                </div>
                <div className="ck-card rounded-3xl p-4">
                  <h3 className="font-serif font-black text-amber-200">Economy anomalies</h3>
                  <p className="mt-1 text-sm text-white/80">
                    Circulation {Number(d.economy?.circulation ?? 0).toLocaleString()} · earned 7d {Number(d.economy?.earned7d ?? 0).toLocaleString()} · spent 7d {Number(d.economy?.spent7d ?? 0).toLocaleString()}
                  </p>
                  {((d.economy?.anomalies ?? []) as GmRec[]).length === 0
                    ? <p className="mt-1 text-sm text-emerald-200">No anomalies in the current records.</p>
                    : ((d.economy?.anomalies ?? []) as GmRec[]).map((a, i) => (
                      <p key={i} className="mt-1 text-sm text-orange-200">{a.signal}: {a.detail}</p>
                    ))}
                </div>
                <div className="ck-card rounded-3xl p-4">
                  <h3 className="font-serif font-black text-amber-200">Support & event trends</h3>
                  {((d.supportTrends ?? []) as GmRec[]).length === 0
                    ? <p className="mt-1 text-sm text-white/70">No support tickets yet.</p>
                    : ((d.supportTrends ?? []) as GmRec[]).map((t) => (
                      <p key={t.category} className="mt-1 text-sm text-white/80">
                        {String(t.category).replace(/_/g, " ")} — {t.open} open / {t.total} total ({t.last7d} in 7d)
                      </p>
                    ))}
                  {((d.eventParticipation ?? []) as GmRec[]).map((e) => (
                    <p key={e.kind} className="mt-1 text-sm text-white/80">
                      Event {e.kind}: {e.claims} claim(s), {e.participants} participant(s), {Number(e.goldPaid).toLocaleString()} gold paid
                    </p>
                  ))}
                  {((d.customParticipation ?? []) as GmRec[]).map((e) => (
                    <p key={e.id} className="mt-1 text-sm text-white/80">
                      {e.name}{e.active ? " (live)" : ""}: {e.claims} claim(s), {e.participants} participant(s)
                    </p>
                  ))}
                </div>
              </div>
              <div className="ck-card rounded-3xl p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="flex-1 font-serif font-black text-amber-200">Dynamic event proposals</h3>
                  <button className="ck-btn-primary rounded-full px-4 py-2 text-sm font-black disabled:opacity-40"
                    disabled={dashBusy} aria-label="Generate an event proposal from approved templates"
                    onClick={() => void dashAct({ action: "generate_proposal" })}>
                    Generate proposal
                  </button>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-white/60">
                  Generated only from approved templates, with difficulty adapted to real
                  participation. Nothing goes live without administrator approval; rewards
                  are capped and claimed once through the normal ledger. The assistant
                  never modifies player balances.
                </p>
                {((dash.proposals ?? []) as GmRec[]).length === 0 && (
                  <p className="mt-2 text-sm text-white/70">No proposals yet — generate the first one.</p>
                )}
                {((dash.proposals ?? []) as GmRec[]).map((pr) => (
                  <div key={pr.id} className="mt-2.5 rounded-2xl bg-black/25 p-3">
                    <p className="font-bold text-white">
                      {pr.icon} {pr.name}{" "}
                      <span className={pr.status === "approved" ? "text-emerald-300" : pr.status === "rejected" ? "text-red-300" : "text-amber-200"}>
                        · {pr.status}
                      </span>
                    </p>
                    <p className="mt-0.5 text-sm text-white/80">
                      {pr.target}× {pr.counter} → {pr.gold} SNOW GOLD · {pr.days} days · {String(pr.kind).replace(/_/g, " ")}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-white/60">{pr.rationale} Basis: {pr.participationBasis}</p>
                    {pr.status === "proposed" && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <ConfirmBtn label="Approve & launch event" ariaLabel={`Approve event proposal ${pr.name}`}
                          className="rounded-full bg-[#1e8a4c] px-4 py-2 text-sm font-black"
                          onConfirm={() => void dashAct({ action: "approve_proposal", proposalId: pr.id })} />
                        <button className={smallBtn} disabled={dashBusy}
                          aria-label={`Reject event proposal ${pr.name}`}
                          onClick={() => void dashAct({ action: "reject_proposal", proposalId: pr.id })}>
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                <p className="mt-2.5 text-[11px] text-white/45">
                  Approved templates: {((dash.templates ?? []) as GmRec[]).map((t) => `${t.icon} ${t.name}`).join(" · ")}
                </p>
              </div>
              <div className="ck-card rounded-3xl p-4">
                <h3 className="font-serif font-black text-amber-200">Recommendation log</h3>
                {((dash.log ?? []) as GmRec[]).length === 0
                  ? <p className="mt-1 text-sm text-white/70">Nothing logged yet.</p>
                  : ((dash.log ?? []) as GmRec[]).slice(0, 12).map((e, i) => (
                    <p key={i} className="mt-1 text-xs leading-relaxed text-white/65">
                      {new Date(e.at).toLocaleString()} · {e.kind} · {e.summary}
                    </p>
                  ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function MorePanel(props: PanelProps) {
  const { ch, setPanel } = props;
  const staff = isStaff(props.state.account?.role);
  return (
    <div className="flex flex-col gap-4">
      <div className="ck-card flex items-center gap-3 rounded-3xl p-4">
        <span className="ck-portrait flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white"
          style={{ background: `linear-gradient(160deg, ${OUTFITS[ch.outfit] ?? "#d63a2f"}, #0b2e2a 130%)` }} aria-hidden>
          <PetIcon pet={ch.pet} size={32} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="ck-gold-text truncate font-serif text-xl font-black">{ch.name}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-white/70">
            <span>Total Lv {SKILLS.reduce((sum, k) => sum + levelForXp(ch.skills[k] ?? 0), 0)}</span>
            <span className="flex items-center gap-1"><Coin size={12} /> {ch.gold.toLocaleString()} SNOW GOLD</span>
            <span>{props.state.catalog.worlds.find((w) => w.id === ch.world)?.name}</span>
          </p>
        </div>
        {props.onCharacterSelect && (
          <button className={smallBtn} onClick={props.onCharacterSelect}>Character select</button>
        )}
      </div>
      {MENU_GROUPS.map(([group, items]) => (
        <div key={group}>
          <h3 className="font-serif text-sm font-black tracking-wide text-amber-200">{group.toUpperCase()}</h3>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {items.map(([panel, icon, label, hotkey]) => (
              <button key={label} onClick={() => setPanel(panel)} aria-label={`Open ${label}${hotkey ? ` (key ${hotkey})` : ""}`}
                className="ck-card ck-card-hover relative flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3.5 text-sm font-bold">
                <Icon name={icon} size={24} className="text-amber-300" />
                {label}
                {hotkey && <span className="ck-kbd absolute right-1.5 top-1.5 hidden lg:inline-flex">{hotkey}</span>}
              </button>
            ))}
          </div>
        </div>
      ))}
      {staff && (
        <button onClick={() => setPanel("admin")}
          className="ck-card ck-card-hover flex items-center justify-center gap-2 rounded-2xl py-3.5 font-black text-amber-200">
          <Icon name="wrench" size={20} /> Admin Command Center
        </button>
      )}
      <p className="hidden text-center text-xs text-white/55 lg:block">
        Keyboard: WASD / arrows move · 1 attack · 2 eat · 3 daily gift · 4 inn rest · Esc closes panels
      </p>
    </div>
  );
}

function SettingsPanel(props: PanelProps) {
  const { ch, run, setPanel, snowOn, setSnowOn, soundOn, setSoundOn } = props;
  const quality = props.quality ?? "balanced";
  const [outfit, setOutfit] = useState(ch.outfit);
  const [hair, setHair] = useState(ch.hair);
  const [pet, setPet] = useState(ch.pet);
  const lookChanged = outfit !== ch.outfit || hair !== ch.hair || pet !== ch.pet;
  return (
    <div className="flex flex-col gap-3">
      <div className="ck-card rounded-2xl p-4">
        <h3 className="flex items-center gap-2 font-serif font-bold"><Icon name="sparkle" size={18} className="text-amber-300" /> Graphics quality</h3>
        <p className="mt-1 text-sm text-white/75">
          High adds denser snowfall, aurora ribbons, magical glow and finer terrain detail.
          Low keeps the kingdom smooth on older phones. Saved on this device.
        </p>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5" role="group" aria-label="Graphics quality">
          {([["high", "High"], ["balanced", "Balanced"], ["low", "Low · smooth"]] as [GraphicsQuality, string][]).map(([q, label]) => (
            <button key={q} type="button" aria-pressed={quality === q} aria-label={`Graphics quality ${label}`}
              onClick={() => props.setQuality?.(q)}
              className={`ck-tab rounded-full py-2.5 text-sm font-bold ${quality === q ? "ck-tab-active" : "bg-white/10"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button aria-pressed={snowOn} onClick={() => setSnowOn(!snowOn)}
            className="flex items-center justify-center gap-2 rounded-full bg-white/10 py-2.5 font-bold">
            <Icon name="snow" size={17} className="text-sky-300" /> Snowfall {snowOn ? "on" : "off"}
          </button>
          <button aria-pressed={soundOn} onClick={() => setSoundOn(!soundOn)}
            className="flex items-center justify-center gap-2 rounded-full bg-white/10 py-2.5 font-bold">
            <Icon name={soundOn ? "volume" : "mute"} size={17} className="text-amber-300" /> Sound {soundOn ? "on" : "off"}
          </button>
        </div>
        <p className="mt-2 text-xs text-white/55">Sound is the real in-game chime for actions and toasts; snowfall and quality affect the world renderer immediately.</p>
      </div>

      <div className="ck-card rounded-2xl p-4">
        <h3 className="flex items-center gap-2 font-serif font-bold"><Icon name="shirt" size={18} className="text-amber-300" /> Change your look</h3>
        <p className="mt-2.5 text-sm font-semibold">Outfit colour</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {Object.entries(OUTFITS).map(([k, color]) => (
            <button key={k} aria-label={`Outfit ${k}`} aria-pressed={outfit === k} onClick={() => setOutfit(k)} title={k}
              className={`h-10 w-10 rounded-full border-4 ${outfit === k ? "border-amber-300" : "border-white/20"}`} style={{ background: color }} />
          ))}
        </div>
        <p className="mt-3.5 text-sm font-semibold">Hair colour</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {Object.entries(HAIRS).map(([k, color]) => (
            <button key={k} aria-label={`Hair ${k}`} aria-pressed={hair === k} onClick={() => setHair(k)} title={k}
              className={`h-10 w-10 rounded-full border-4 ${hair === k ? "border-amber-300" : "border-white/20"}`} style={{ background: color }} />
          ))}
        </div>
        <p className="mt-3.5 text-sm font-semibold">Companion pet</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {Object.keys(PETS).map((k) => (
            <button key={k} aria-label={`Pet ${k}`} aria-pressed={pet === k} onClick={() => setPet(k)}
              className={`flex flex-col items-center gap-0.5 rounded-2xl px-3 py-2 text-[11px] font-bold capitalize ${pet === k ? "bg-amber-400/30 ring-2 ring-amber-300" : "bg-white/10"}`}>
              <PetIcon pet={k} size={24} /> {k}
            </button>
          ))}
        </div>
        <button className="ck-btn-primary mt-4 w-full rounded-full py-2.5 font-black disabled:opacity-40" disabled={!lookChanged}
          onClick={() => void run(api.updateAppearance({ outfit, hair, pet }))}>
          {lookChanged ? "Save look" : "Look saved"}
        </button>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button className={smallBtn} onClick={() => setPanel("cosmetics")}>Cosmetic collection</button>
          <button className={smallBtn} onClick={() => setPanel("plus")}>Kingdom Plus & tutorial</button>
          <button className={smallBtn} aria-label="Replay welcome tutorial"
            onClick={() => void run(api.commercialAction({ action: "restart_onboarding" }))}>Replay welcome tutorial</button>
        </div>
      </div>

      <ProfileSection {...props} />
      <FeedbackSection {...props} />
      <SupportSection {...props} />
      <StatusCard state={props.state} />
      <LegalSections />

      <div className="ck-card rounded-2xl p-4 text-sm leading-relaxed text-white/85">
        <h3 className="flex items-center gap-2 font-serif text-base font-bold text-white"><Icon name="book" size={18} className="text-amber-300" /> How to play</h3>
        <p className="mt-1.5">Tap a tile to walk. Tap trees, ponds, veins and presents to gather. Tap monsters to battle, and characters to talk. WASD / arrow keys work too; panel shortcuts are shown in the Kingdom Menu.</p>
        <p className="mt-1.5">Forest for wood and presents · Mines (total Lv 12) for five depths of crystals and gems · Workshop for toys, gifts, bench upgrades, cooperative projects and deliveries · Ice Kingdom (total Lv 20) for the fortress, dungeon and elite monsters · Arena for snowball duels, time trials, skill contests and co-op bosses.</p>
        <p className="mt-1.5">SNOW GOLD is an in-game coin only — never cash, crypto, loot boxes or pay-to-win. Playing never requires a wallet.</p>
        <p className="mt-1.5">Multiplayer is live: real heroes move in the same world, with global/local/guild/party/private chat, friends, parties, guilds and cooperative bosses. The online count is always real.</p>
      </div>
    </div>
  );
}


function ProfileSection({ state, ch, run, onCharacterSelect }: PanelProps) {
  const account = state.account;
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputCls = "mt-1 w-full rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40";
  if (!account) return null;
  const totalLevel = SKILLS.reduce((sum, k) => sum + levelForXp(ch.skills[k] ?? 0), 0);
  return (
    <div className="ck-card rounded-2xl p-3">
      <h3 className="flex items-center gap-2 font-serif font-bold"><Icon name="user" size={17} className="text-amber-300" /> Account & security</h3>
      <p className="mt-1 text-sm text-white/80">
        @{account.username} · {account.role} · hero {ch.name} (total Lv {totalLevel})<br />
        Joined {new Date(account.createdAt).toLocaleDateString()} · {account.sessionCount} active session(s)
        {account.lastLoginAt ? ` · last login ${new Date(account.lastLoginAt).toLocaleString()}` : ""}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button className="flex items-center justify-center gap-2 rounded-full bg-white/10 py-2.5 font-bold"
          onClick={onCharacterSelect}>
          <Icon name="people" size={17} className="text-amber-300" /> Character select
        </button>
        <button className="ck-btn-primary flex items-center justify-center gap-2 rounded-full py-2.5 font-bold"
          onClick={() => { void run(api.logout({})).finally(() => setSessionToken(null)); }}>
          <Icon name="logout" size={17} /> Log out
        </button>
      </div>
      <p className="mt-1.5 text-xs text-white/55">Logging out keeps your hero saved on the server.</p>
      <label className="mt-4 block text-sm font-semibold" htmlFor="profile-current">Current password</label>
      <input id="profile-current" {...FIELDS.accountAction.currentPassword} type="password" autoComplete="current-password" value={currentPassword}
        onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Required for security changes" className={inputCls} />
      <label className="mt-3 block text-sm font-semibold" htmlFor="profile-new">New password</label>
      <input id="profile-new" {...FIELDS.accountAction.newPassword} type="password" autoComplete="new-password" value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 8 characters" className={inputCls} />
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button className={smallBtn} onClick={() => void run(api.accountAction({
          action: "change_password", currentPassword, newPassword,
        }))}>Change password</button>
        <button className={smallBtn} onClick={async () => {
          const r = await run(api.accountAction({ action: "regenerate_recovery", currentPassword }));
          if (r?.recoveryCode) setIssuedCode(r.recoveryCode);
        }}>New recovery code</button>
        <button className={smallBtn} onClick={() => { void run(api.accountAction({ action: "logout_all" })).finally(() => setSessionToken(null)); }}>
          Sign out everywhere
        </button>
      </div>
      {issuedCode && (
        <p className="mt-3 rounded-2xl bg-black/40 px-4 py-3 text-center font-mono text-lg font-black tracking-widest text-amber-300">
          {issuedCode}
          <span className="block font-sans text-xs font-semibold tracking-normal text-white/70">Save this recovery code now — shown only once.</span>
        </p>
      )}
      <div className="mt-4 border-t border-white/10 pt-3">
        {!confirmDelete ? (
          <button className="text-sm font-bold text-red-300" onClick={() => setConfirmDelete(true)}>Delete account…</button>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            <button className="rounded-full bg-red-600 px-3.5 py-1.5 text-xs font-bold"
              onClick={() => { void run(api.accountAction({ action: "delete_account", currentPassword })).then((r) => { if (r?.ok) setSessionToken(null); }); }}>
              Yes, delete account + hero
            </button>
            <button className={smallBtn} onClick={() => setConfirmDelete(false)}>Keep my account</button>
          </div>
        )}
      </div>
    </div>
  );
}
