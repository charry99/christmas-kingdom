import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, setSessionToken } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { WorldCanvas, type GraphicsQuality } from "./WorldCanvas";
import {
HAIRS, OUTFITS, PETS, RARITY_COLOR, SKILLS, SKILL_ICON, isBlocked, zoneAt,
levelForXp, xpForLevel, type CharState, type CommunityGoalState, type CoopBossDef, type GameState, type MpState, type PlayerSummary, type TierDef,
} from "./types";

const FIELDS = actionFields<typeof Actions>();
const STAFF_ROLES = ["super_admin", "game_admin", "moderator", "economy_manager", "event_manager", "support_agent", "admin"];
const isStaff = (role: string | undefined | null) => !!role && STAFF_ROLES.includes(role);

export type Panel = "bag" | "quests" | "skills" | "craft" | "shop" | "events" | "map" | "chat" | "people" | "leaders" | "admin" | "more" | "workshop" | "arena" | null;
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
export interface RunResult { ok: boolean; message: string; state: unknown; sessionToken?: string | null; recoveryCode?: string | null; mp?: unknown }
export type RunFn = (p: Promise<RunResult>) => Promise<RunResult | null>;

interface Toast { id: number; text: string; ok: boolean }
let toastId = 0;

const PANEL_TITLES: Record<string, string> = {
  bag: "🎒 Backpack & Equipment", quests: "📜 Quest Board", skills: "📊 Skills",
  workshop: "🚂 Santa's Workshop", arena: "☃️ Christmas Arena",
  craft: "🔨 Crafting & Cooking", shop: "🛒 Shop · Bank · Marketplace", events: "🎄 Christmas Events",
  map: "🗺️ World Map — Six Worlds", chat: "💬 Kingdom Chat", people: "👥 People · Friends · Party · Guild",
  leaders: "🏆 Leaderboards & Achievements",
  admin: "🛠️ Admin Command Center", more: "☰ Kingdom Menu",
};

export function App() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}), refetchInterval: 12000 });
  const [panel, setPanel] = useState<Panel>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [target, setTarget] = useState<{ x: number; y: number } | null>(null);
  const [snowOn, setSnowOn] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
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
    enabled: !!ch,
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

  const run: RunFn = useCallback(async (p) => {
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
        toast(`${npc.icon} ${npc.name}: ${npc.line}`);
        if (["merchant", "banker", "smith"].includes(npc.id)) setPanel("shop");
        else if (["santa", "questmaster"].includes(npc.id)) setPanel("quests");
        else if (npc.id === "elf") setPanel("craft");
        else if (["delivery_chief", "project_elf"].includes(npc.id)) setPanel("workshop");
        else if (["arena_ref", "trial_keeper"].includes(npc.id)) setPanel("arena");
        else if (npc.id === "guildmaster") setPanel("people");
        else if (npc.id === "festival_host") setPanel("events");
        else if (npc.id === "innkeeper") setPanel("bag");
        else if (["dungeon_keeper", "queen", "ranger", "foreman", "miner"].includes(npc.id)) setPanel("map");
      });
    } else {
      goTo(x, y);
    }
  }, [state, ch, goTo, run, toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!ch || panel) return;
      const k = e.key.toLowerCase();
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
  }, [ch, panel, target, goTo]);

  if (query.isPending) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-[#071a24] text-white">
        <span className="ck-loading-star text-5xl" aria-hidden>✦</span>
        <p className="ck-gold-text font-serif text-2xl font-black">Christmas Kingdom</p>
        <p className="text-sm font-semibold tracking-[0.3em] text-emerald-100/80">ETERNAL WINTER</p>
        <p className="text-sm text-white/70">Raising the aurora…</p>
      </div>
    );
  }
  if (query.error || !state) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-[#071a24] p-6 text-center text-white">
        <p>Could not load the kingdom.</p>
        <button className="ck-btn-primary rounded-full px-5 py-2 font-semibold" onClick={() => void query.refetch()}>Retry</button>
      </div>
    );
  }
  if (!state.account) return <AuthScreen state={state} />;
  if (!ch) return <CreateCharacter state={state} run={run} />;

  const cat = state.catalog;
  const world = cat.worlds.find((w) => w.id === ch.world);
  const totalXp = SKILLS.reduce((s, k) => s + (ch.skills[k] ?? 0), 0);
  const totalLevel = SKILLS.reduce((s, k) => s + levelForXp(ch.skills[k] ?? 0), 0);
  const activeQuest = Object.entries(ch.activeQuests)[0];
  const activeQuestDef = activeQuest ? cat.quests.find((q) => q.id === activeQuest[0]) : undefined;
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

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#071a24] text-white">
      <header className="z-20 flex items-center gap-2 bg-gradient-to-b from-[#04141f]/85 via-[#04141f]/45 to-transparent px-3 pb-1 pt-safe">
        <div className="min-w-0 flex-1 pt-2">
          <div className="flex items-center gap-2">
            <span className="text-xl" aria-hidden>{PETS[ch.pet] ?? "🎅"}</span>
            <span className="ck-gold-text truncate font-serif text-lg font-black">{ch.name}</span>
            <span className="shrink-0 rounded-full border border-amber-100/70 bg-gradient-to-b from-[#ffe9a8] to-[#d99a16] px-2 py-0.5 text-xs font-black text-[#3a2403] shadow">Lv {totalLevel}</span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-xs">❤️</span>
            <div className="ck-hud-bar h-3 w-28 overflow-hidden rounded-full bg-black/55" role="progressbar" aria-label="Health" aria-valuenow={ch.hp} aria-valuemax={ch.maxHp}>
              <div className="h-full rounded-full bg-gradient-to-r from-red-500 to-rose-400 transition-all" style={{ width: `${(ch.hp / ch.maxHp) * 100}%` }} />
            </div>
            <span className="text-xs font-semibold">{ch.hp}/{ch.maxHp}</span>
            <span className="text-xs">⚡</span>
            <div className="ck-hud-bar h-3 w-16 overflow-hidden rounded-full bg-black/55" role="progressbar" aria-label="Energy" aria-valuenow={ch.energy} aria-valuemax={ch.maxEnergy}>
              <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-all" style={{ width: `${(ch.energy / ch.maxEnergy) * 100}%` }} />
            </div>
            <span className="text-xs font-semibold">{ch.energy}</span>
            <span className="hidden text-xs text-amber-200 sm:inline">⭐ {totalXp.toLocaleString()} XP</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 pt-2">
          <span className="ck-chip rounded-full px-3 py-1 text-sm font-black text-amber-300">🪙 {ch.gold.toLocaleString()} <span className="text-[10px] font-semibold text-amber-100/80">SNOW GOLD</span></span>
          <span className="text-xs text-emerald-100/90">📍 {world?.name}{(() => { const z = zoneAt(cat.zones, ch.world, target?.x ?? ch.x, target?.y ?? ch.y); return z ? ` · ${z.icon} ${z.name}` : ""; })()}</span>
          <button aria-label="Open people panel — online players, friends, party and guild"
            onClick={() => setPanel("people")}
            className="ck-chip rounded-full px-2.5 py-0.5 text-xs font-bold text-emerald-200">
            🟢 {mp ? `${mp.onlineCount} online` : "connecting…"}
            {pendingSocial > 0 ? ` · ${pendingSocial} invite${pendingSocial > 1 ? "s" : ""}!` : ""}
          </button>
        </div>
      </header>
      {mp?.duplicate && (
        <div className="z-30 flex items-center justify-center gap-3 bg-amber-500 px-4 py-2 text-center text-sm font-bold text-amber-950">
          <span>⚠️ This account is already playing in another tab or device.</span>
          <button className="rounded-full bg-amber-950 px-3 py-1 text-amber-100"
            onClick={() => { forceRef.current = true; void mpQuery.refetch(); }}>
            Play here instead
          </button>
        </div>
      )}
      {state.phase8?.announcement && (
        <div className="z-30 bg-[#14532d] px-4 py-1.5 text-center text-sm font-bold text-emerald-50" role="status">
          📣 {state.phase8.announcement}
        </div>
      )}
      {state.phase7?.maintenance && (
        <div className="z-30 bg-amber-600 px-4 py-1.5 text-center text-sm font-bold text-amber-50" role="status">
          🛠️ {state.phase7.maintenanceMessage}
        </div>
      )}
      {mpQuery.isError && !mp?.duplicate && (
        <div className="z-30 bg-red-700 px-4 py-1.5 text-center text-sm font-bold" role="status">
          🔌 Connection lost — reconnecting automatically… your hero is saved on the server.
        </div>
      )}

      <main className="relative min-h-0 flex-1">
        <WorldCanvas state={displayState} character={ch} target={target ?? { x: ch.x, y: ch.y }}
          snowOn={snowOn} quality={quality}
          bossFx={(() => { const b = mp?.bosses?.find((x) => x.world === ch.world && x.status === "active") ?? (mp?.boss?.world === ch.world && mp.boss.status === "active" ? mp.boss : null); return b ? { world: b.world, hp: b.hp, maxHp: b.maxHp, name: b.name } : null; })()}
          onTileClick={onTileClick} onArrive={onArrive} />

        <div className="pointer-events-none absolute left-3 top-2 flex max-w-[70%] flex-col gap-2">
          {activeQuestDef && activeQuest && (
            <button className="ck-chip pointer-events-auto rounded-2xl px-3 py-2 text-left"
              onClick={() => setPanel("quests")} aria-label={`Quest tracker: ${activeQuestDef.name}`}>
              <span className="text-xs font-bold text-amber-300">📜 {activeQuestDef.name}</span>
              <span className="block text-xs text-white/90">
                {Math.min(activeQuestDef.target, (ch.counters[activeQuestDef.counter] ?? 0) - activeQuest[1])}/{activeQuestDef.target} — {activeQuestDef.desc.split(".")[0]}
              </span>
            </button>
          )}
          {dailyReady && (
            <button className="ck-btn-primary pointer-events-auto animate-pulse rounded-full px-4 py-2 text-sm font-black"
              onClick={() => void run(api.dailyClaim({}))}>🎁 Claim daily gift</button>
          )}
          {(ch.inventory.lost_present ?? 0) > 0 && ch.world === "village" && (
            <button className="pointer-events-auto rounded-full border border-emerald-200/50 bg-gradient-to-b from-[#22a35a] to-[#14532d] px-4 py-2 text-sm font-black shadow-lg"
              onClick={() => void run(api.eventAction({ action: "deliver_present" }))}>
              🎅 Deliver present to Santa ({ch.inventory.lost_present})
            </button>
          )}
        </div>

        <div className="absolute right-3 top-2 flex flex-col gap-2">
          <HudButton label="World map" icon="🗺️" onClick={() => setPanel("map")} />
          <HudButton label="Skills" icon="📊" onClick={() => setPanel("skills")} />
          <HudButton label="Leaderboard and achievements" icon="🏆" onClick={() => setPanel("leaders")} />
        </div>

        {mp?.party && (
          <div className="absolute left-3 bottom-3 z-10 flex flex-col gap-1" aria-label="Party members">
            {mp.party.members.map((m) => (
              <span key={m.accountId} className="ck-chip rounded-full px-2.5 py-1 text-[11px] font-semibold">
                {m.leader ? "👑" : "🎄"} {m.name} · Lv {m.totalLevel} · {m.online ? "🟢" : "⚪"} {cat.worlds.find((w) => w.id === m.world)?.name ?? m.world}
              </span>
            ))}
          </div>
        )}

        {!ch.battle && cat.coopBosses.filter((b) => b.world === ch.world).slice(0, 1).map((def) => (
          <BossCard key={def.id} mp={mp} run={run} compact bossId={def.id} def={def} />
        ))}

        {ch.battle && battleMonster && (
          <div className="ck-panel absolute inset-x-3 bottom-3 z-20 rounded-3xl !border-red-400/60 p-4 sm:left-auto sm:w-96">
            <div className="flex items-center gap-3">
              <span className="text-4xl" aria-hidden>{battleMonster.icon}</span>
              <div className="flex-1">
                <p className="font-serif text-lg font-black text-red-100">{battleMonster.name}{battleMonster.boss ? " 👑 BOSS" : ""}</p>
                <div className="mt-1 h-3 overflow-hidden rounded-full bg-black/60">
                  <div className="h-full bg-gradient-to-r from-red-600 to-orange-400 transition-all" style={{ width: `${Math.max(0, (ch.battle.hp / battleMonster.hp) * 100)}%` }} />
                </div>
                <p className="mt-1 text-xs text-white/80">Monster HP {Math.max(0, ch.battle.hp)}/{battleMonster.hp} · Your HP {ch.hp}/{ch.maxHp}</p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <button className="ck-btn-primary flex-1 rounded-full py-3 font-black" onClick={() => void run(api.attack({}))}>⚔️ Attack</button>
              <button className="rounded-full bg-white/15 px-4 py-3 font-semibold" onClick={() => {
                const food = Object.keys(ch.inventory).find((i) => cat.items[i]?.heal);
                if (food) void run(api.useItem({ item: food }));
                else toast("No food in your bag — cook or buy some!", false);
              }}>🍪 Eat</button>
              <button className="rounded-full bg-white/15 px-4 py-3 font-semibold" onClick={() => void run(api.flee({}))}>🏃 Flee</button>
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-30 flex flex-col items-center gap-2" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`ck-toast max-w-md rounded-2xl px-4 py-2.5 text-center text-sm font-semibold ${t.ok ? "bg-[#123f2e]/95 text-emerald-50" : "bg-[#5b1a1a]/95 text-red-50"}`}>
              {t.text}
            </div>
          ))}
        </div>

        {panel && (
          <section aria-label={`${panel} panel`}
            className="ck-panel absolute inset-x-0 bottom-0 top-10 z-40 flex flex-col rounded-t-3xl sm:bottom-3 sm:left-auto sm:right-3 sm:top-3 sm:w-[430px] sm:rounded-3xl">
            <div className="flex items-center justify-between px-4 pb-2 pt-3">
              <h2 className="ck-gold-text font-serif text-xl font-black">{PANEL_TITLES[panel]}</h2>
              <button aria-label="Close panel" className="rounded-full bg-white/10 px-3 py-1.5 font-bold" onClick={() => setPanel(null)}>✕</button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
              <Panels panel={panel} state={displayState} ch={ch} run={run} toast={toast}
                setPanel={setPanel} snowOn={snowOn} setSnowOn={setSnowOn}
                soundOn={soundOn} setSoundOn={setSoundOn} quality={quality} setQuality={setQuality} admin={admin} setAdmin={setAdmin}
                mp={mp} pmTarget={pmTarget} setPmTarget={setPmTarget} />
            </div>
          </section>
        )}
      </main>

      <nav aria-label="Game menu" className="ck-nav z-20 grid grid-cols-8 gap-0.5 px-1.5 pb-safe pt-1.5">
        {([
          ["bag", "🎒", "Bag"], ["quests", "📜", "Quests"], ["craft", "🔨", "Craft"],
          ["shop", "🛒", "Shop"], ["events", "🎄", "Events"], ["chat", "💬", "Chat"],
          ["people", "👥", "People"], ["more", "☰", "More"],
        ] as [Panel, string, string][]).map(([p, icon, label]) => (
          <button key={label} aria-label={`Open ${label}`} aria-pressed={panel === p}
            onClick={() => setPanel(panel === p ? null : p)}
            className={`ck-nav-btn flex flex-col items-center rounded-2xl py-1.5 text-[11px] font-semibold ${panel === p ? "ck-nav-active text-white" : "text-emerald-50/85"}`}>
            <span className="relative text-xl leading-6" aria-hidden>{icon}
              {p === "people" && pendingSocial > 0 && (
                <span className="absolute -right-3 -top-1 rounded-full bg-amber-400 px-1 text-[10px] font-black text-black">{pendingSocial}</span>
              )}
            </span>{label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function HudButton({ label, icon, onClick }: { label: string; icon: string; onClick: () => void }) {
  return (
    <button aria-label={label} onClick={onClick} className="ck-chip rounded-full px-3 py-2 text-lg">
      <span aria-hidden>{icon}</span>
    </button>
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
    ["terms", "📜 Terms of Service", [
      "Christmas Kingdom is a free browser game in public beta. SNOW GOLD is an in-game coin only: it has no cash value, is not crypto, and cannot be withdrawn, traded for money, or redeemed.",
      "You need one account per person. Keep your password and recovery code private — anyone with them can access your hero. You are responsible for activity on your account.",
      "No cheating, exploiting bugs for gain, automation/bots, impersonating staff or other players, or attempting to access accounts or data that are not yours. Staff may suspend accounts that break these rules; rewards gained by exploits may be reversed.",
      "Cosmetics are purely visual. There is no pay-to-win, no gambling, no loot boxes and no paid-entry competition. No payment provider is connected during beta; if optional cosmetic purchases are ever added, prices and refund terms will be shown before any payment.",
      "Beta software may change or reset features. We try to preserve hero progress, but do not guarantee uninterrupted service. The game is provided as-is without warranties.",
      "You can delete your account and hero at any time in the Kingdom Menu. Deleting is permanent.",
    ]],
    ["privacy", "🔒 Privacy Policy", [
      "We store only what the game needs: username, a salted password hash and recovery-code hash (never the plain text), hero progress, inventory, SNOW GOLD ledger, chat messages, friends/party/guild membership, support tickets, and security/audit logs of important actions.",
      "We do not ask for your real name, email, phone, location, or payment details during beta, and we do not sell personal data or run advertising trackers.",
      "Other players can see your hero name, appearance, level, guild, online status and messages you send in shared channels. Private messages are visible to you, the recipient, and staff moderating reports.",
      "Session tokens are stored in your browser so you stay logged in; logging out or using “sign out everywhere” revokes them. Password changes and recovery revoke all sessions.",
      "When you delete your account, your hero, listings, social links and tickets are deleted. Economy ledger and audit rows are retained without your account link so kingdom totals stay consistent and abuse can be investigated.",
      "Backups made by staff never include password or recovery hashes. Contact support in-game for data questions.",
    ]],
    ["rules", "🤝 Community Rules", [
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
        <div key={id} className="rounded-2xl bg-white/10">
          <button aria-label={`Read ${label}`} aria-expanded={open === id}
            onClick={() => setOpen(open === id ? null : id)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm font-bold">
            <span>{label}</span><span aria-hidden>{open === id ? "▾" : "▸"}</span>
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
    <div className="rounded-2xl bg-white/10 p-3.5 text-sm">
      <p className="font-serif font-bold">🌐 Kingdom status · {b.version}</p>
      <p className="mt-1 text-white/85">
        {b.maintenance ? `🛠️ Maintenance: ${b.maintenanceMessage}` : "🟢 Servers online"} ·
        {" "}{b.onlineNow} hero{b.onlineNow === 1 ? "" : "es"} online now · {b.registeredAccounts} registered account{b.registeredAccounts === 1 ? "" : "s"}
      </p>
      <p className="text-white/85">🎟️ {modeLabel}</p>
      {b.announcement && <p className="mt-1.5 rounded-xl bg-amber-400/15 px-3 py-2 font-semibold text-amber-100">📣 {b.announcement}</p>}
      <p className="mt-1.5 text-xs text-white/60">{b.payments}</p>
      <details className="mt-2">
        <summary className="cursor-pointer font-bold" aria-label="Read release notes">🗞️ Release notes</summary>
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

function AuthScreen({ state }: { state: GameState }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"login" | "register" | "recover">(
    state.legacyAvailable || state.accountCount === 0 ? "register" : "login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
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
        const r = await api.register({ username: username.trim(), password, inviteCode: inviteCode.trim() || undefined, acceptTerms });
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
  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#071a24] text-white">
      <div className="relative min-h-0 flex-1">
        <WorldCanvas state={state} character={preview} target={{ x: 7, y: 7 }} snowOn quality="balanced" onTileClick={() => {}} onArrive={() => {}} />
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-emerald-950/85 via-emerald-950/55 to-transparent px-4 pb-8 pt-safe text-center">
          <p className="pt-4 text-[11px] font-black tracking-[0.42em] text-emerald-100/85" aria-hidden>✦ ✦ ✦</p>
          <h1 className="ck-gold-text font-serif text-4xl font-black sm:text-5xl">Christmas Kingdom</h1>
          <p className="mt-0.5 text-xs font-black tracking-[0.38em] text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">ETERNAL WINTER</p>
          <p className="mx-auto mt-1 max-w-sm text-sm font-medium text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
            Six snowy worlds, gathering, crafting, quests, monsters and the Ice Dragon — your hero is saved on the server.
          </p>
        </div>
      </div>
      <div className="ck-sheet z-10 max-h-[68%] overflow-y-auto rounded-t-3xl px-5 pb-safe pt-4">
        {issuedCode ? (
          <div className="pb-4">
            <h2 className="ck-gold-text font-serif text-2xl font-black">🔑 Save your recovery code</h2>
            {notice && <p className="mt-1 text-sm text-emerald-100/90">{notice}</p>}
            <p className="mt-3 rounded-2xl bg-black/40 px-4 py-4 text-center font-mono text-2xl font-black tracking-widest text-amber-300">{issuedCode}</p>
            <p className="mt-2 text-sm text-white/70">This code resets your password if you forget it. It is shown only once — store it somewhere safe.</p>
            <button className="ck-btn-primary mt-4 w-full rounded-full py-3.5 text-lg font-black"
              onClick={() => { setIssuedCode(null); if (pendingState) { applyState(pendingState); setPendingState(null); } }}>
              I saved it — enter the kingdom
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="pb-4">
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Account options">
              {([["login", "Log in"], ["register", "Register"], ["recover", "Recover"]] as const).map(([m, label]) => (
                <button key={m} type="button" aria-pressed={mode === m}
                  onClick={() => { setMode(m); setError(""); }}
                  className={`rounded-full py-2 text-sm font-bold ${mode === m ? "ck-btn-primary" : "bg-white/10"}`}>{label}</button>
              ))}
            </div>
            {mode === "register" && beta?.mode === "invite" && (
              <p className="mt-3 rounded-2xl bg-amber-400/15 px-3.5 py-2.5 text-sm text-amber-100">
                🎟️ Christmas Kingdom is in <b>invite-only public beta</b>. Enter the invite code you received to create your account. Existing heroes can log in as usual.
              </p>
            )}
            {mode === "register" && beta?.mode === "closed" && (
              <p className="mt-3 rounded-2xl bg-red-400/15 px-3.5 py-2.5 text-sm text-red-100">
                🔒 Beta registration is currently closed. Existing heroes can still log in.
              </p>
            )}
            {mode === "register" && beta?.mode === "open" && (
              <p className="mt-3 rounded-2xl bg-emerald-400/15 px-3.5 py-2.5 text-sm text-emerald-100">
                🌍 Public beta is open — welcome to Christmas Kingdom!
              </p>
            )}
            {beta?.maintenance && (
              <p className="mt-3 rounded-2xl bg-amber-500/20 px-3.5 py-2.5 text-sm font-semibold text-amber-100" role="status">
                🛠️ {beta.maintenanceMessage}
              </p>
            )}
            {state.legacyAvailable && mode === "register" && (
              <p className="mt-3 rounded-2xl bg-amber-400/15 px-3.5 py-2.5 text-sm text-amber-100">
                🎅 An existing hero was found in this kingdom. The first account created adopts that hero (with all progress) and becomes the admin.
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
            <label className="mt-3 block text-sm font-semibold" htmlFor="auth-password">
              {mode === "recover" ? "New password" : "Password"}
            </label>
            <input id="auth-password" {...FIELDS.register.password} type="password" value={password}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "login" ? "Your password" : "At least 8 characters"} className={inputCls} />
            {mode === "register" && (
              <label className="mt-4 flex items-start gap-2.5 text-sm text-white/85" htmlFor="auth-terms">
                <input id="auth-terms" type="checkbox" checked={acceptTerms}
                  onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
                <span>I accept the Terms of Service, Privacy Policy and Community Rules (read them below).</span>
              </label>
            )}
            {error && <p className="mt-2 text-sm font-semibold text-red-300">{error}</p>}
            {notice && <p className="mt-2 text-sm text-emerald-200">{notice}</p>}
            <button type="submit" disabled={busy} className="ck-btn-primary mt-5 w-full rounded-full py-3.5 text-lg font-black">
              {busy ? "Please wait…" : mode === "login" ? "🎅 Log in & play" : mode === "register" ? "🎄 Create account" : "🔑 Reset password"}
            </button>
            <p className="mt-2 text-center text-xs text-white/60">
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

function CreateCharacter({ state, run }: { state: GameState; run: RunFn }) {
  const [name, setName] = useState("");
  const [outfit, setOutfit] = useState("red");
  const [hair, setHair] = useState("brown");
  const [pet, setPet] = useState("penguin");
  const [error, setError] = useState("");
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

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#071a24] text-white">
      <div className="relative min-h-0 flex-1">
        <WorldCanvas state={state} character={preview} target={{ x: 7, y: 7 }} snowOn quality="balanced" onTileClick={() => {}} onArrive={() => {}} />
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-emerald-950/85 via-emerald-950/55 to-transparent px-4 pb-8 pt-safe text-center">
          <p className="pt-4 text-[11px] font-black tracking-[0.42em] text-emerald-100/85" aria-hidden>✦ ✦ ✦</p>
          <h1 className="ck-gold-text font-serif text-4xl font-black sm:text-5xl">Christmas Kingdom</h1>
          <p className="mt-0.5 text-xs font-black tracking-[0.38em] text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">ETERNAL WINTER</p>
          <p className="mx-auto mt-1 max-w-sm text-sm font-medium text-emerald-50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
            A playable Christmas RPG: six snowy worlds, gathering, crafting, quests, monsters and the Ice Dragon.
          </p>
        </div>
      </div>
      <form className="ck-sheet z-10 max-h-[62%] overflow-y-auto rounded-t-3xl px-5 pb-safe pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length < 2) { setError("Give your hero a name (at least 2 characters)."); return; }
          void run(api.createCharacter({ name: name.trim(), outfit, hair, pet }));
        }}>
        <h2 className="ck-gold-text font-serif text-2xl font-black">Create your hero</h2>
        <label className="mt-3 block text-sm font-semibold" htmlFor="hero-name">Character name</label>
        <input id="hero-name" {...FIELDS.createCharacter.name} value={name} placeholder="e.g. SnowyPrasad"
          onChange={(e) => { setName(e.target.value); setError(""); }}
          className="ck-input mt-1 w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-3 text-white placeholder:text-white/40" />
        {error && <p className="mt-1 text-sm text-red-300">{error}</p>}
        <p className="mt-4 text-sm font-semibold">Outfit colour</p>
        <div className="mt-1.5 flex gap-2">
          {Object.entries(OUTFITS).map(([k, color]) => (
            <button key={k} type="button" aria-label={`Outfit ${k}`} aria-pressed={outfit === k} onClick={() => setOutfit(k)}
              className={`h-10 w-10 rounded-full border-4 ${outfit === k ? "border-amber-300" : "border-white/20"}`} style={{ background: color }} />
          ))}
        </div>
        <p className="mt-4 text-sm font-semibold">Hair colour</p>
        <div className="mt-1.5 flex gap-2">
          {Object.entries(HAIRS).map(([k, color]) => (
            <button key={k} type="button" aria-label={`Hair ${k}`} aria-pressed={hair === k} onClick={() => setHair(k)}
              className={`h-10 w-10 rounded-full border-4 ${hair === k ? "border-amber-300" : "border-white/20"}`} style={{ background: color }} />
          ))}
        </div>
        <p className="mt-4 text-sm font-semibold">Companion pet</p>
        <div className="mt-1.5 flex gap-2">
          {Object.entries(PETS).map(([k, icon]) => (
            <button key={k} type="button" aria-label={`Pet ${k}`} aria-pressed={pet === k} onClick={() => setPet(k)}
              className={`rounded-2xl px-3 py-2 text-2xl ${pet === k ? "bg-amber-400/30 ring-2 ring-amber-300" : "bg-white/10"}`}>
              <span aria-hidden>{icon}</span>
            </button>
          ))}
        </div>
        <button type="submit" className="ck-btn-primary mt-5 w-full rounded-full py-3.5 text-lg font-black">
          🎅 Enter Christmas Village
        </button>
        <p className="mt-2 pb-2 text-center text-xs text-white/60">Free to play · SNOW GOLD is in-game coin only, never cash or crypto</p>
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
}

function Panels(props: PanelProps) {
  const { panel, state, ch } = props;
  const cat = state.catalog;
  switch (panel) {
    case "bag": return <BagPanel {...props} />;
    case "quests": return <QuestsPanel {...props} />;
    case "skills": return (
      <div className="flex flex-col gap-2">
        {SKILLS.map((s) => {
          const xp = ch.skills[s] ?? 0;
          const lvl = levelForXp(xp);
          const cur = xpForLevel(lvl), next = xpForLevel(lvl + 1);
          return (
            <div key={s} className="rounded-2xl bg-white/10 p-3">
              <div className="flex justify-between text-sm font-semibold">
                <span>{SKILL_ICON[s]} {s[0]?.toUpperCase()}{s.slice(1)}</span>
                <span>Level {lvl} · {xp.toLocaleString()} XP</span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-black/40">
                <div className="h-full bg-gradient-to-r from-emerald-400 to-amber-300" style={{ width: `${Math.min(100, ((xp - cur) / Math.max(1, next - cur)) * 100)}%` }} />
              </div>
              <p className="mt-1 text-xs text-white/65">{next - xp} XP to level {lvl + 1} · unlocks stronger nodes, recipes and gear</p>
            </div>
          );
        })}
      </div>
    );
    case "craft": return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-white/75">Craft anywhere — advanced recipes need a workshop bench upgrade and must be crafted in Santa's Workshop (your bench: level {ch.workshopLevel}/3). Ingredients are checked by the server.</p>
        {cat.recipes.map((r) => {
          const lvl = levelForXp(ch.skills[r.skill] ?? 0);
          const can = lvl >= r.minLevel && (!r.reqWorkshop || (ch.workshopLevel >= r.reqWorkshop && ch.world === "workshop"))
            && Object.entries(r.inputs).every(([i, q]) => (ch.inventory[i] ?? 0) >= q);
          return (
            <div key={r.id} className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
              <span className="text-3xl" aria-hidden>{r.icon}</span>
              <div className="min-w-[150px] flex-1">
                <p className="font-semibold">{r.name}</p>
                <p className="text-xs text-white/70">
                  {Object.entries(r.inputs).map(([i, q]) => `${cat.items[i]?.icon} ${q}× ${cat.items[i]?.name} (have ${ch.inventory[i] ?? 0})`).join(" + ")}
                </p>
                <p className="text-xs text-amber-200">{r.skill} Lv {r.minLevel}+ · +{r.xp} XP · sells for {cat.items[r.output]?.sell} 🪙{r.reqWorkshop ? ` · 🔨 bench Lv ${r.reqWorkshop} in Workshop` : ""}</p>
              </div>
              <button aria-label={`Craft ${r.name}`} disabled={!can}
                onClick={() => void props.run(api.craft({ recipeId: r.id }))}
                className="shrink-0 rounded-full bg-[#1e8a4c] px-4 py-2 font-bold disabled:opacity-35">Craft</button>
            </div>
          );
        })}
      </div>
    );
    case "shop": return <ShopPanel {...props} />;
    case "events": return <EventsPanel {...props} />;
    case "map": return <MapPanel {...props} />;
    case "workshop": return <WorkshopPanel {...props} />;
    case "arena": return <ArenaPanel {...props} />;
    case "chat": return <ChatPanel {...props} />;
    case "people": return <PeoplePanel {...props} />;
    case "leaders": return <LeadersPanel {...props} />;
    case "admin": return <AdminPanel {...props} />;
    case "more": return <MorePanel {...props} />;
    default: return null;
  }
}

export function ItemRow({ icon, name, rarity, qty, sub, children }: {
  icon: string; name: string; rarity: string; qty?: number; sub?: string; children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/10 p-3">
      <span className="text-3xl" aria-hidden>{icon}</span>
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

function BagPanel({ state, ch, run }: PanelProps) {
  const cat = state.catalog;
  const [search, setSearch] = useState("");
  const entries = Object.entries(ch.inventory)
    .filter(([id]) => (cat.items[id]?.name ?? id).toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (cat.items[b[0]]?.sell ?? 0) - (cat.items[a[0]]?.sell ?? 0));
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-2xl bg-black/30 p-3">
        <p className="text-sm font-bold">Equipped</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {["weapon", "tool", "outfit", "pet", "mount"].map((slot) => {
            const id = ch.equipment[slot];
            return id ? (
              <button key={slot} aria-label={`Unequip ${cat.items[id]?.name}`} className={smallBtn}
                onClick={() => void run(api.unequip({ slot: slot as "weapon" | "tool" | "outfit" | "pet" | "mount" }))}>
                {slot}: {cat.items[id]?.icon} {cat.items[id]?.name} ✕
              </button>
            ) : <span key={slot} className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-white/50">{slot}: —</span>;
          })}
        </div>
        <p className="mt-2 text-xs text-white/65">⚡ Energy {ch.energy}/{ch.maxEnergy} — gathering, crafting and fighting use energy; food and inn rest restore it.</p>
        {ch.world === "village" && (
          <button className="mt-2 rounded-full bg-[#1e8a4c] px-4 py-2 text-sm font-bold" onClick={() => void run(api.heal({}))}>
            🔥 Rest at inn (10 🪙, full HP + energy)
          </button>
        )}
      </div>
      <label className="sr-only" htmlFor="bag-search">Search bag</label>
      <input id="bag-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="🔍 Search your bag…"
        className="rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40" />
      {entries.length === 0 && <p className="py-6 text-center text-white/60">Your bag is empty. Tap trees, ponds and veins in the world to gather!</p>}
      {entries.map(([id, qty]) => {
        const def = cat.items[id];
        if (!def) return null;
        return (
          <ItemRow key={id} icon={def.icon} name={def.name} rarity={def.rarity} qty={qty}
            sub={`${def.desc} Sells for ${state.phase6?.sellPrices[id] ?? def.sell} 🪙.${def.reqSkill ? ` Equip needs ${def.reqSkill} Lv ${def.reqLevel}.` : ""}`}>
            {(def.heal || def.slot) && (
              <button aria-label={`${def.heal ? "Eat" : "Equip"} ${def.name}`} className={smallBtn} onClick={() => void run(api.useItem({ item: id }))}>
                {def.heal ? "Eat" : "Equip"}
              </button>
            )}
            <button aria-label={`Sell one ${def.name}`} className={smallBtn} onClick={() => void run(api.sell({ item: id, qty: 1 }))}>Sell 1</button>
            {qty > 1 && <button aria-label={`Sell all ${def.name}`} className={smallBtn} onClick={() => void run(api.sell({ item: id, qty }))}>Sell all</button>}
          </ItemRow>
        );
      })}
    </div>
  );
}

function QuestsPanel({ state, ch, run }: PanelProps) {
  const cat = state.catalog;
  const cats = ["All", ...Array.from(new Set(cat.quests.map((q) => q.category)))];
  const [filter, setFilter] = useState("All");
  const active = cat.quests.filter((q) => q.id in ch.activeQuests);
  const available = cat.quests.filter((q) => !(q.id in ch.activeQuests)
    && (!ch.doneQuests.includes(q.id) || (q.repeat && (ch.questCooldowns[q.id] ?? 0) <= Date.now()))
    && (filter === "All" || q.category === filter));
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-white/75">Completed {ch.doneQuests.length}/{cat.quests.length} quests across all six regions · Active {active.length}/5. Main storyline, daily/weekly repeats, cooperative and boss quests included. Rewards are verified by the server on claim.</p>
      {active.length > 0 && <h3 className="mt-1 font-serif font-bold text-amber-300">Active quests</h3>}
      {active.map((q) => {
        const progress = Math.min(q.target, (ch.counters[q.counter] ?? 0) - (ch.activeQuests[q.id] ?? 0));
        const done = progress >= q.target;
        return (
          <div key={q.id} className="rounded-2xl border border-amber-300/40 bg-amber-400/10 p-3">
            <p className="font-semibold">{q.name} <span className="text-xs text-white/60">· {q.category} · {q.difficulty}{q.region ? ` · 📍 ${cat.worlds.find((w) => w.id === q.region)?.name}` : ""}{q.repeat ? ` · 🔁 ${q.repeat}` : ""}</span></p>
            <p className="text-sm text-white/80">{q.desc}</p>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-black/40">
              <div className="h-full bg-amber-400" style={{ width: `${(progress / q.target) * 100}%` }} />
            </div>
            <p className="mt-1 text-xs text-white/70">{progress}/{q.target} · Reward {q.xp} {q.skill} XP + {q.gold} 🪙</p>
            <div className="mt-2 flex gap-2">
              <button aria-label={`Claim quest ${q.name}`} disabled={!done}
                onClick={() => void run(api.questAction({ questId: q.id, action: "claim" }))}
                className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold disabled:opacity-35">🏆 Claim reward</button>
              <button aria-label={`Abandon quest ${q.name}`} className={smallBtn}
                onClick={() => void run(api.questAction({ questId: q.id, action: "abandon" }))}>Abandon</button>
            </div>
          </div>
        );
      })}
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Quest category filter">
        {cats.map((c) => (
          <button key={c} aria-pressed={filter === c} onClick={() => setFilter(c)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${filter === c ? "bg-[#d63a2f]" : "bg-white/10"}`}>{c}</button>
        ))}
      </div>
      {available.slice(0, 40).map((q) => (
        <div key={q.id} className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{q.name} <span className="text-xs text-white/60">· {q.category} · {q.difficulty}{q.region ? ` · 📍 ${cat.worlds.find((w) => w.id === q.region)?.name}` : ""}{q.repeat ? ` · 🔁 ${q.repeat}` : ""}</span></p>
            <p className="text-sm text-white/75">{q.desc}</p>
            <p className="text-xs text-amber-200">Reward {q.xp} {q.skill} XP + {q.gold} 🪙</p>
          </div>
          {q.prereq && !ch.doneQuests.includes(q.prereq) ? (
            <span className="shrink-0 rounded-full bg-white/10 px-3.5 py-2 text-xs font-bold text-white/60">
              🔒 Finish “{cat.quests.find((x) => x.id === q.prereq)?.name}” first
            </span>
          ) : (
            <button aria-label={`Accept quest ${q.name}`} className="shrink-0 rounded-full bg-[#d63a2f] px-4 py-2 font-bold"
              onClick={() => void run(api.questAction({ questId: q.id, action: "accept" }))}>Accept</button>
          )}
        </div>
      ))}
      {available.length > 40 && <p className="text-center text-xs text-white/55">Showing 40 of {available.length} — use the category filter to browse all {cat.quests.length} quests.</p>}
    </div>
  );
}

function CosmeticsTab({ state, ch, run }: PanelProps) {
  const cat = state.catalog;
  const cats = ["outfit", "pet", "mount", "housing", "character", "bundle"] as const;
  const labels: Record<string, string> = {
    outfit: "👗 Christmas outfits", pet: "🐾 Pets", mount: "🛷 Mount appearances",
    housing: "🏠 Housing decorations", character: "✨ Character cosmetics", bundle: "🎀 Cosmetic bundles",
  };
  return (
    <>
      <p className="text-sm text-white/75">
        Optional cosmetics for 🪙 SNOW GOLD earned by playing. No real-money purchases exist in this game,
        cosmetics give no stats or advantages, and core gameplay is fully free. You have 🪙 {ch.gold}.
      </p>
      {cats.map((category) => (
        <div key={category} className="flex flex-col gap-2">
          <h3 className="mt-1 font-serif font-bold">{labels[category]}</h3>
          {cat.cosmetics.filter((c) => c.category === category).map((c) => {
            const owned = c.contains ? c.contains.every((g) => ch.cosmetics.includes(g)) : ch.cosmetics.includes(c.id);
            const equipped = ch.equippedCosmetics[c.category] === c.id;
            return (
              <ItemRow key={c.id} icon={c.icon} name={c.name} rarity={c.price === 0 ? "Legendary" : "Rare"}
                sub={`${c.desc}${c.contains ? ` Contains: ${c.contains.map((g) => cat.cosmetics.find((x) => x.id === g)?.name).join(", ")}.` : ""}${c.earnable ? ` Earn: ${c.earnable}.` : ""}${equipped ? " Equipped." : owned ? " Owned." : ""}`}>
                {owned && c.category !== "bundle" ? (
                  <button aria-label={`${equipped ? "Unequip" : "Equip"} ${c.name}`} className={smallBtn}
                    onClick={() => void run(api.cosmeticAction({ action: equipped ? "unequip" : "equip", cosmeticId: c.id }))}>
                    {equipped ? "Unequip" : "Equip"}
                  </button>
                ) : owned ? <span className="rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-bold">✓ Owned</span>
                : c.price === 0 ? <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white/70">🏅 Earnable</span>
                : (
                  <button aria-label={`Buy ${c.name} for ${c.price} SNOW GOLD`} disabled={ch.gold < c.price}
                    onClick={() => void run(api.cosmeticAction({ action: "buy", cosmeticId: c.id }))}
                    className="rounded-full bg-[#1e8a4c] px-3.5 py-2 text-sm font-bold disabled:opacity-35">🪙 {c.price}</button>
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
              <span>{cat.cosmetics.find((c) => c.id === pp.cosmeticId)?.icon} {cat.cosmetics.find((c) => c.id === pp.cosmeticId)?.name ?? pp.cosmeticId}
                <span className="text-white/50"> · {new Date(pp.at).toLocaleDateString()}</span></span>
              <span>{pp.status === "reversed" ? "↩️ reversed" : `🪙 ${pp.priceGold}`}</span>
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
    <div className="rounded-2xl bg-white/10 p-3 text-center">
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
        {stat("Gold in circulation", `🪙 ${e.circulation.toLocaleString()}`)}
        {stat("Heroes", String(e.heroes))}
        {stat("Transactions", String(e.transactions))}
        {stat("Avg balance", `🪙 ${e.averageBalance}`)}
        {stat("Median balance", `🪙 ${e.medianBalance}`)}
        {stat("Net issuance 7d", `${e.net7d >= 0 ? "+" : ""}${e.net7d} (${e.inflation7dPct}%)`)}
        {stat("Earned 7d", `🪙 ${e.earned7d}`)}
        {stat("Spent 7d", `🪙 ${e.spent7d}`)}
        {stat("Net 30d", `${e.net30d >= 0 ? "+" : ""}${e.net30d}`)}
        {stat("Market volume", `🪙 ${e.marketVolume}`)}
        {stat("Fees burned", `🪙 ${e.marketFees}`)}
        {stat("Market sales", String(e.marketSales))}
      </div>
      <h3 className="mt-1 font-serif font-bold">Supply &amp; demand (marketplace)</h3>
      {p6.marketSupply.length === 0 && <p className="text-sm text-white/60">No marketplace listings right now — supply is empty.</p>}
      {p6.marketSupply.slice(0, 10).map((m) => (
        <p key={m.item} className="flex flex-wrap justify-between gap-1 border-b border-white/10 py-1.5 text-sm text-white/80">
          <span>{state.catalog.items[m.item]?.icon} {state.catalog.items[m.item]?.name}</span>
          <span className="text-white/60">supply {m.supply} · {m.listings} listing(s) · avg 🪙 {m.avgPrice} · merchant buys 🪙 {m.npcSell} · demand 7d {m.demand7d}</span>
        </p>
      ))}
      <h3 className="mt-1 font-serif font-bold">Your transaction history</h3>
      {p6.myLedger.length === 0 && <p className="text-sm text-white/60">No transactions yet.</p>}
      {p6.myLedger.map((l) => (
        <p key={l.id} className="flex justify-between gap-2 border-b border-white/10 py-1.5 text-sm text-white/80">
          <span>{l.note} <span className="text-white/45">{new Date(l.at).toLocaleString()}</span></span>
          <span className={l.amount >= 0 ? "shrink-0 text-emerald-300" : "shrink-0 text-rose-300"}>
            {l.amount >= 0 ? "+" : ""}{l.amount} 🪙{l.balanceAfter !== null ? ` → ${l.balanceAfter}` : ""}
          </span>
        </p>
      ))}
      <h3 className="mt-1 font-serif font-bold">Your reward claims</h3>
      {p6.myClaims.length === 0 && <p className="text-sm text-white/60">No seasonal rewards claimed yet — open 🎄 Events.</p>}
      {p6.myClaims.map((c) => (
        <p key={c.id} className="flex justify-between gap-2 border-b border-white/10 py-1.5 text-sm text-white/80">
          <span>{c.detail} <span className="text-white/45">{new Date(c.at).toLocaleDateString()}</span></span>
          <span className="shrink-0 text-emerald-300">+{c.gold} 🪙</span>
        </p>
      ))}
      <p className="rounded-2xl bg-black/25 p-3 text-xs leading-relaxed text-white/70">
        {p6.revenue.note} Optional BNB Chain / Base collectibles are prepared for a future phase only —
        nothing is deployed, and playing never requires a wallet, gas or paid APIs. Your balance: 🪙 {ch.gold}.
      </p>
    </>
  );
}

function ShopPanel({ state, ch, run }: PanelProps) {
  const cat = state.catalog;
  const [tab, setTab] = useState<"shop" | "bank" | "market" | "cosmetics" | "economy">("shop");
  const [listItem, setListItem] = useState("");
  const [listPrice, setListPrice] = useState(50);
  const bagItems = Object.keys(ch.inventory);
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Shop sections">
        {([["shop", "🛒 Shop"], ["bank", "🏦 Bank"], ["market", "🏪 Market"], ["cosmetics", "🎀 Cosmetics"], ["economy", "🪙 Economy"]] as const).map(([t, label]) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}
            className={`rounded-full py-2 text-sm font-bold ${tab === t ? "bg-[#d63a2f]" : "bg-white/10"}`}>{label}</button>
        ))}
      </div>
      {tab === "shop" && (
        <>
          <p className="text-sm text-white/75">Merry the Merchant · You have 🪙 {ch.gold}. SNOW GOLD is in-game coin only — never cash, never crypto, no loot boxes, no pay-to-win.</p>
          {cat.shop.map(({ item, price: basePrice }) => {
            const def = cat.items[item];
            if (!def) return null;
            const priced = state.phase6?.shopPrices.find((x) => x.item === item);
            const price = priced?.price ?? basePrice;
            return (
              <ItemRow key={item} icon={def.icon} name={def.name} rarity={def.rarity}
                sub={`${def.desc} Owned: ${ch.inventory[item] ?? 0}${price !== basePrice ? ` · dynamic price (base ${basePrice}, demand ${priced?.demand ?? 0}, market supply ${priced?.supply ?? 0})` : ""} · merchant buys back for 🪙 ${state.phase6?.sellPrices[item] ?? def.sell}`}>
                <button aria-label={`Buy ${def.name} for ${price} SNOW GOLD`} disabled={ch.gold < price}
                  onClick={() => void run(api.buy({ item, qty: 1 }))}
                  className="rounded-full bg-[#1e8a4c] px-3.5 py-2 text-sm font-bold disabled:opacity-35">🪙 {price}</button>
              </ItemRow>
            );
          })}
        </>
      )}
      {tab === "bank" && (
        <>
          <p className="text-sm text-white/75">🦉 Pine the Banker keeps your vault safe. Deposit from your bag, withdraw any time.</p>
          <h3 className="font-serif font-bold">In your bag</h3>
          {bagItems.length === 0 && <p className="text-sm text-white/60">Bag is empty.</p>}
          {bagItems.map((id) => {
            const def = cat.items[id]; if (!def) return null;
            return (
              <ItemRow key={id} icon={def.icon} name={def.name} rarity={def.rarity} qty={ch.inventory[id]}>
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
              <ItemRow key={id} icon={def.icon} name={def.name} rarity={def.rarity} qty={qty}>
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
            {bagItems.map((id) => <option key={id} value={id}>{cat.items[id]?.icon} {cat.items[id]?.name} × {ch.inventory[id]}</option>)}
          </select>
          <label className="text-sm font-semibold" htmlFor="list-price">Price (SNOW GOLD)</label>
          <input id="list-price" {...FIELDS.marketplace.price} value={listPrice}
            onChange={(e) => setListPrice(Math.max(1, Number(e.target.value) || 1))}
            className="rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5" />
          <button className="rounded-full bg-[#d63a2f] py-2.5 font-bold disabled:opacity-35" disabled={!listItem}
            onClick={() => void run(api.marketplace({ action: "list", item: listItem, qty: 1, price: listPrice }))}>
            🏪 List on marketplace
          </button>
          <h3 className="mt-2 font-serif font-bold">Marketplace listings</h3>
          {state.listings.length === 0 && <p className="text-sm text-white/60">No listings yet.</p>}
          {state.listings.map((l) => {
            const def = cat.items[l.item]; if (!def) return null;
            return (
              <ItemRow key={l.id} icon={def.icon} name={def.name} rarity={def.rarity} qty={l.qty}
                sub={`Seller: ${l.seller}${l.mine ? " (you)" : ""} · 🪙 ${l.price}`}>
                {l.mine ? (
                  <button aria-label={`Cancel listing of ${def.name}`} className={smallBtn}
                    onClick={() => void run(api.marketplace({ action: "cancel", listingId: l.id }))}>Cancel</button>
                ) : (
                  <button aria-label={`Buy ${def.name} from ${l.seller} for ${l.price} SNOW GOLD`}
                    disabled={ch.gold < l.price}
                    className="rounded-full bg-[#1e8a4c] px-3.5 py-2 text-sm font-bold disabled:opacity-35"
                    onClick={() => void run(api.marketplace({ action: "buy", listingId: l.id }))}>Buy 🪙 {l.price}</button>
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
          🎁 {ch.lastDaily === today ? "Daily gift claimed" : "Claim daily gift"}
        </button>
        <button className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold" onClick={() => void run(api.eventAction({ action: "deliver_present" }))}>
          🎅 Deliver present ({ch.inventory.lost_present ?? 0})
        </button>
        <button className="rounded-full bg-[#7c3aed] px-4 py-2 font-bold" onClick={() => void run(api.eventAction({ action: "contribute_decoration" }))}>
          🎄 Hang decoration ({ch.inventory.decoration ?? 0})
        </button>
      </div>
      <p className="text-sm text-white/70">Daily streak: {ch.dailyStreak} day(s). Event milestones pay SNOW GOLD; final milestones add a bonus item.</p>
      {ch.world === "arena" && cat.coopBosses[0]
        ? <BossCard mp={mp} run={run} bossId={cat.coopBosses[0].id} def={cat.coopBosses[0]} />
        : (
          <div className="rounded-2xl border border-sky-300/50 bg-sky-500/10 p-4">
            <p className="font-serif text-lg font-bold">🐉 Cooperative Ice Dragon</p>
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
          <div key={ev.id} className="rounded-2xl bg-white/10 p-3">
            <p className="font-serif text-lg font-bold">{ev.icon} {ev.name}{off ? " (switched off)" : ""}</p>
            <p className="text-sm text-white/75">{ev.desc}</p>
            <div className="mt-2 flex gap-1.5">
              {ev.milestones.map((m, i) => (
                <span key={m} className={`flex-1 rounded-full py-1 text-center text-xs font-bold ${i < claimed ? "bg-emerald-500" : progress >= m ? "bg-amber-400 text-black" : "bg-white/10"}`}>
                  {i < claimed ? "✓ " : ""}{m}
                </span>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-white/70">Progress {progress}{next !== undefined ? ` · next milestone at ${next} (+${ev.rewardGold} 🪙)` : " · all milestones claimed 🏆"}</p>
            {next !== undefined && (
              <button aria-label={`Claim ${ev.name} milestone`} disabled={progress < next || off}
                onClick={() => void run(api.eventAction({ action: "claim_milestone", eventId: ev.id }))}
                className="mt-2 rounded-full bg-[#1e8a4c] px-4 py-2 font-bold disabled:opacity-35">Claim milestone</button>
            )}
          </div>
        );
      })}
      {(state.phase7?.customEvents ?? []).map((ev) => {
        const progress = ch.counters[ev.counter] ?? 0;
        return (
          <div key={ev.id} className="rounded-2xl border border-amber-300/40 bg-amber-400/10 p-3">
            <p className="font-serif text-lg font-bold">{ev.icon} {ev.name}{ev.live ? " · LIVE" : ""}</p>
            <p className="text-sm text-white/75">{ev.desc}</p>
            {ev.rules && <p className="text-xs text-amber-200">{ev.rules}</p>}
            <p className="mt-1 text-xs text-white/70">
              Progress {Math.min(progress, ev.target)}/{ev.target} · reward +{ev.gold} 🪙 ·
              {new Date(ev.startsAt).toLocaleDateString()} → {new Date(ev.endsAt).toLocaleDateString()}
            </p>
            <button aria-label={`Claim event ${ev.name}`} disabled={!ev.live || progress < ev.target}
              onClick={() => void run(api.seasonAction({ action: "claim_custom_event", targetId: ev.id }))}
              className="mt-2 rounded-full bg-[#1e8a4c] px-4 py-2 font-bold disabled:opacity-35">Claim reward</button>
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
    <div className="rounded-2xl bg-white/10 p-3">
      <p className="font-serif text-lg font-bold">{icon} {title}</p>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {tiers.map((t) => {
          const progress = ch.counters[t.counter] ?? 0;
          const done = claimed.has(`tier:${track}:${t.tier}`);
          return (
            <div key={t.tier} className="flex flex-wrap items-center gap-2 rounded-2xl bg-black/25 px-3 py-2">
              <div className="min-w-[160px] flex-1">
                <p className="text-sm font-semibold">Tier {t.tier} · {t.label}</p>
                <p className="text-xs text-white/65">{Math.min(progress, t.target)}/{t.target} · +{t.gold} 🪙{t.item ? ` + ${state.catalog.items[t.item]?.icon} ${state.catalog.items[t.item]?.name}` : ""}</p>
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
      <p className="font-serif text-lg font-bold">{def.icon} {goal?.name ?? def.name}{off ? " (switched off)" : ""}</p>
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
            {state.catalog.items[item]?.icon} {state.catalog.items[item]?.name} +{points} (have {ch.inventory[item] ?? 0})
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
      <div key={id} className="rounded-2xl bg-white/10 p-3">
        <button aria-expanded={isOpen} aria-label={`${isOpen ? "Collapse" : "Expand"} ${ev.name}`}
          onClick={() => setOpen(isOpen ? "" : id)} className="flex w-full items-center justify-between text-left">
          <span className="font-serif text-lg font-bold">{ev.icon} {ev.name}{off ? " (off)" : ""}</span>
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
        <p className="font-serif text-lg font-bold">🎄 Season of Christmas — rewards engine</p>
        <p className="text-sm text-white/80">
          Seven seasonal events, every reward server-verified and claimable once, paid in SNOW GOLD and recorded
          in your transaction history (Shop → Economy). Badges: {ch.badges.length}/{cat.badges.length}
          {ch.badges.length > 0 ? ` · ${ch.badges.map((b) => cat.badges.find((x) => x.id === b)?.icon ?? "").join(" ")}` : ""}.
          {p6 && p6.activeSponsors.length > 0 ? ` Presented with ${p6.activeSponsors.map((s) => s.brand).join(", ")}.` : ""}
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
                  <p className="text-sm font-semibold">{done ? "✓ " : ""}Day {m.day} · {m.icon} {m.name}</p>
                  <p className="text-xs text-white/65">{m.desc} {Math.min(progress, m.target)}/{m.target} · +{m.gold} 🪙{m.item ? ` + ${cat.items[m.item]?.icon}` : ""}{m.day === 12 ? " + ⭐ Starlight Outfit" : ""}</p>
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
          <p className="text-xs text-white/70">{ch.giftsFound.length}/12 hidden gifts found · two per region · find all 12 for the 🦌 Gift Hunt Reindeer companion</p>
          {cat.giftSpots.map((g) => {
            const found = ch.giftsFound.includes(g.id);
            const here = ch.world === g.world;
            return (
              <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-black/25 px-3 py-2">
                <div className="min-w-[170px] flex-1">
                  <p className="text-sm font-semibold">{found ? "✓ " : "🎁 "}{cat.worlds.find((w) => w.id === g.world)?.name} · {g.zone}</p>
                  <p className="text-xs text-white/65">{g.hint} Reward +{g.gold} 🪙{g.item ? ` + ${cat.items[g.item]?.icon} ${cat.items[g.item]?.name}` : ""}</p>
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
        <TierTrack title="Ice Dragon Festival tiers" icon="🐉" tiers={cat.dragonTiers} track="dragon"
          state={state} ch={ch} run={run} panel="events" toast={() => {}} setPanel={setPanel}
          snowOn soundOn setSnowOn={() => {}} setSoundOn={() => {}} admin={null} setAdmin={() => {}}
          mp={null} pmTarget={null} setPmTarget={() => {}} />)}
      {section("snowball_championship",
        <TierTrack title="Snowball Championship tiers" icon="☃️" tiers={cat.snowballTiers} track="snowball"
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
                  <p className="text-sm font-semibold">{done ? "✓ " : ""}{cp.icon} {cp.name} · {cat.worlds.find((w) => w.id === cp.world)?.name}</p>
                  <p className="text-xs text-white/65">{cp.desc} Reward +{cp.gold} 🪙{discovered && !done ? " · area discovered!" : ""}</p>
                </div>
                {!done && <button aria-label={`Claim expedition checkpoint ${cp.name}`} disabled={!discovered}
                  onClick={() => void run(api.seasonAction({ action: "claim_expedition", targetId: cp.id }))}
                  className="rounded-full bg-[#1e8a4c] px-3.5 py-1.5 text-xs font-bold disabled:opacity-35">Claim</button>}
              </div>
            );
          })}
        </>
      ))}
      <TierTrack title="Guild contribution rewards" icon="🛡️" tiers={cat.guildTiers} track="guild"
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
  ["global", "🌍 Global"], ["local", "📍 Local"], ["guild", "🏰 Guild"],
  ["party", "🎄 Party"], ["private", "✉️ Private"],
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
        {CHANNELS.map(([c, label]) => (
          <button key={c} aria-pressed={channel === c} onClick={() => setChannel(c)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${channel === c ? "bg-[#d63a2f]" : "bg-white/10"}`}>
            {label}{c === "local" ? ` (${worldName})` : ""}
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
                {p.online ? "🟢" : "⚪"} {p.name} · Lv {p.totalLevel}
              </option>
            ))}
          </select>
        </div>
      )}
      {channel === "guild" && !mp?.guild && (
        <p className="rounded-2xl bg-white/10 p-3 text-sm">You are not in a guild yet — create or join one in the 👥 People panel.</p>
      )}
      {channel === "party" && !mp?.party && (
        <p className="rounded-2xl bg-white/10 p-3 text-sm">You are not in a party yet — create one in the 👥 People panel.</p>
      )}
      {mp?.mutedUntil && (
        <p className="rounded-2xl bg-red-500/20 p-3 text-sm font-semibold text-red-100">
          🔇 You are muted by a moderator until {new Date(mp.mutedUntil).toLocaleString()}.
        </p>
      )}
      <div className="flex flex-col gap-2">
        {messages.length === 0 && <p className="py-4 text-center text-sm text-white/55">No messages here yet. Say hello! 🎅</p>}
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
                  🗑 delete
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
        <button type="submit" className="shrink-0 rounded-full bg-[#d63a2f] px-5 font-bold">Send</button>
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
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/10 p-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl"
        style={{ background: OUTFITS[p.outfit] ?? "#d63a2f" }} aria-hidden>
        {PETS[p.pet] ?? "🎅"}
      </span>
      <div className="min-w-[150px] flex-1">
        <p className="truncate font-semibold">
          {p.online ? "🟢" : "⚪"} {p.name}{p.isYou ? " (you)" : ""}{badge ? ` ${badge}` : ""}
        </p>
        <p className="text-xs text-white/65">
          Lv {p.totalLevel} · ⚔️ {p.combatLevel} · 📍 {world}
          {p.guild ? ` · 🏰 ${p.guild}` : ""} · ❤️ {p.hp}/{p.maxHp}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-1.5">{children}</div>
    </div>
  );
}

function PeoplePanel(props: PanelProps) {
  const { state, run, mp, setPanel, setPmTarget } = props;
  const [tab, setTab] = useState<"online" | "friends" | "party" | "guild">("online");
  const [friendName, setFriendName] = useState("");
  const [guildName, setGuildName] = useState("");
  const [guildDesc, setGuildDesc] = useState("");
  const [error, setError] = useState("");
  if (!mp) {
    return <p className="py-6 text-center text-white/70">🔌 Connecting to the kingdom… online players will appear here.</p>;
  }
  const friendIds = new Set(mp.friends.map((f) => f.accountId));
  const blockedIds = new Set(mp.blocks.map((b) => b.accountId));
  const pending = mp.friendRequests.length + mp.partyInvites.length + mp.guildInvites.length;
  const pm = (p: PlayerSummary) => { setPmTarget(p); setPanel("chat"); };
  const interact = (p: PlayerSummary, opts: { friend?: boolean } = {}) => (
    <>
      <button aria-label={`Message ${p.name}`} className={smallBtn} onClick={() => pm(p)}>✉️ PM</button>
      {!friendIds.has(p.accountId) && (
        <button aria-label={`Send friend request to ${p.name}`} className={smallBtn}
          onClick={() => void run(api.social({ action: "friend_request", targetAccountId: p.accountId }))}>➕ Friend</button>
      )}
      {opts.friend && (
        <button aria-label={`Join ${p.name}'s location`} className={smallBtn}
          onClick={() => void run(api.social({ action: "join_friend", targetAccountId: p.accountId }))}>🧭 Join</button>
      )}
      {mp.party && !mp.party.members.some((m) => m.accountId === p.accountId) && (
        <button aria-label={`Invite ${p.name} to party`} className={smallBtn}
          onClick={() => void run(api.party({ action: "invite", targetAccountId: p.accountId }))}>🎄 Party</button>
      )}
      {mp.guild && (mp.guild.myRole === "leader" || mp.guild.myRole === "officer")
        && !mp.guild.members.some((m) => m.accountId === p.accountId) && (
        <button aria-label={`Invite ${p.name} to guild`} className={smallBtn}
          onClick={() => void run(api.guild({ action: "invite", targetAccountId: p.accountId }))}>🏰 Guild</button>
      )}
      <button aria-label={`Report ${p.name} to moderators`} className={smallBtn}
        onClick={() => void run(api.reportPlayer({ targetAccountId: p.accountId, reason: "other", detail: "Reported from People panel" }))}>⚠️ Report</button>
      {!blockedIds.has(p.accountId) ? (
        <>
          <button aria-label={`Mute ${p.name}`} className={smallBtn}
            onClick={() => void run(api.social({ action: "mute", targetAccountId: p.accountId }))}>🔇</button>
          <button aria-label={`Block ${p.name}`} className={smallBtn}
            onClick={() => void run(api.social({ action: "block", targetAccountId: p.accountId }))}>🚫</button>
        </>
      ) : (
        <button aria-label={`Unblock ${p.name}`} className={smallBtn}
          onClick={() => void run(api.social({ action: "unblock", targetAccountId: p.accountId }))}>Unblock</button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-white/75">
        🟢 <strong>{mp.onlineCount}</strong> hero{mp.onlineCount === 1 ? "" : "es"} online now — real players only, never fake counts.
        {pending > 0 ? ` You have ${pending} pending invite${pending > 1 ? "s" : ""}!` : ""}
      </p>
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="People sections">
        {([["online", "🟢 Online"], ["friends", `💚 Friends${mp.friendRequests.length ? ` (${mp.friendRequests.length})` : ""}`],
          ["party", `🎄 Party${mp.partyInvites.length ? ` (${mp.partyInvites.length})` : ""}`],
          ["guild", `🏰 Guild${mp.guildInvites.length ? ` (${mp.guildInvites.length})` : ""}`]] as const).map(([t, label]) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}
            className={`rounded-full py-2 text-xs font-bold ${tab === t ? "bg-[#d63a2f]" : "bg-white/10"}`}>{label}</button>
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
            <p className="rounded-2xl bg-white/10 p-3 text-sm text-white/75">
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
                  <span className="text-sm">{b.kind === "block" ? "🚫" : "🔇"} {b.name}</span>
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
            <button type="submit" className="shrink-0 rounded-full bg-[#1e8a4c] px-4 font-bold">➕ Add</button>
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
              ⏳ Request sent to {r.to.name} — waiting for them to accept.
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
            <div className="rounded-2xl bg-white/10 p-4 text-center">
              <p className="text-sm text-white/80">Parties hold up to 5 heroes: party chat, rally calls and shared Ice Dragon damage tracking.</p>
              <button className="mt-3 rounded-full bg-[#d63a2f] px-5 py-2.5 font-bold"
                onClick={() => void run(api.party({ action: "create" }))}>🎄 Create party</button>
            </div>
          ) : (
            <>
              <p className="text-sm text-white/75">Party of {mp.party.members.length}/5 — invite more heroes from Online or Friends.</p>
              {mp.party.members.map((m) => (
                <PlayerRow key={m.accountId} p={m} state={state} badge={m.leader ? "👑 leader" : ""}>
                  {!m.isYou && interact(m, { friend: friendIds.has(m.accountId) })}
                  {!m.isYou && mp.party && mp.party.leaderId === mp.players.find((p) => p.isYou)?.accountId && (
                    <button aria-label={`Remove ${m.name} from party`} className={smallBtn}
                      onClick={() => void run(api.party({ action: "kick", targetAccountId: m.accountId }))}>Kick</button>
                  )}
                </PlayerRow>
              ))}
              <div className="flex flex-wrap gap-2">
                <button className="rounded-full bg-[#7c3aed] px-4 py-2 font-bold"
                  onClick={() => void run(api.party({ action: "rally" }))}>🐉 Rally to Arena boss</button>
                <button className="rounded-full bg-white/15 px-4 py-2 font-bold"
                  onClick={() => setPanel("chat")}>💬 Party chat</button>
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
              <p className="font-semibold">🏰 {i.from.name} invited you to <strong>{i.guildName}</strong></p>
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
            <form className="flex flex-col gap-2 rounded-2xl bg-white/10 p-4" onSubmit={(e) => {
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
              <button type="submit" className="rounded-full bg-[#d63a2f] py-2.5 font-bold">🏰 Create guild</button>
              <p className="text-xs text-white/55">Or accept an invitation above. Guilds get guild chat, officers, achievements and a leaderboard.</p>
            </form>
          ) : (
            <>
              <div className="rounded-2xl bg-white/10 p-4">
                <p className="font-serif text-xl font-bold">🏰 {mp.guild.name}</p>
                {mp.guild.description && <p className="text-sm text-white/75">{mp.guild.description}</p>}
                <p className="mt-1 text-xs text-white/65">
                  You are {mp.guild.myRole} · {mp.guild.members.length} member(s) · ⭐ {mp.guild.totals.totalXp.toLocaleString()} XP
                  · 📜 {mp.guild.totals.quests} quests · 🐉 {mp.guild.totals.bossWins} boss wins
                </p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {mp.guild.achievements.map((a) => (
                    <span key={a.id} className={`rounded-full px-2.5 py-1 text-center text-[11px] font-bold ${a.progress >= a.target ? "bg-amber-400 text-black" : "bg-white/10"}`}>
                      {a.icon} {a.name} {Math.min(a.progress, a.target)}/{a.target}
                    </span>
                  ))}
                </div>
              </div>
              {mp.guild.members.map((m) => (
                <PlayerRow key={m.accountId} p={m} state={state}
                  badge={m.role === "leader" ? "👑 leader" : m.role === "officer" ? "⭐ officer" : ""}>
                  {!m.isYou && interact(m, { friend: friendIds.has(m.accountId) })}
                  {!m.isYou && mp.guild?.myRole === "leader" && m.role !== "leader" && (
                    m.role === "officer" ? (
                      <button aria-label={`Demote ${m.name} to member`} className={smallBtn}
                        onClick={() => void run(api.guild({ action: "demote", targetAccountId: m.accountId }))}>Demote</button>
                    ) : (
                      <button aria-label={`Promote ${m.name} to officer`} className={smallBtn}
                        onClick={() => void run(api.guild({ action: "promote", targetAccountId: m.accountId }))}>⭐ Officer</button>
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
                <button className="rounded-full bg-white/15 px-4 py-2 font-bold" onClick={() => setPanel("chat")}>💬 Guild chat</button>
                <button className="rounded-full bg-red-600 px-4 py-2 font-bold"
                  onClick={() => void run(api.guild({ action: "leave" }))}>Leave guild</button>
              </div>
            </>
          )}
          <h3 className="mt-2 font-serif font-bold">🏆 Guild leaderboard</h3>
          {mp.guildLeaderboard.length === 0 && <p className="text-sm text-white/60">No guilds yet — found the first one!</p>}
          {mp.guildLeaderboard.map((g, i) => (
            <div key={g.id} className={`flex items-center justify-between rounded-2xl px-4 py-3 ${g.mine ? "bg-amber-400/20 ring-1 ring-amber-300" : "bg-white/10"}`}>
              <span className="font-semibold">{i + 1}. 🏰 {g.name}{g.mine ? " (yours)" : ""}
                <span className="block text-xs font-normal text-white/60">{g.members} member(s) · 📜 {g.quests} · 🐉 {g.bossWins}</span>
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
        <span className="text-4xl" aria-hidden>{def.icon}</span>
        <div className="min-w-0 flex-1">
          <p className="font-serif text-lg font-bold">Cooperative {def.name}</p>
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
            {boss.participants.slice(0, 6).map((p) => (
              <p key={p.accountId} className="flex justify-between text-xs text-white/85">
                <span>{p.online ? "🟢" : "⚪"} {p.name}{p.inMyParty ? " 🎄" : ""}</span>
                <span className="font-bold">{p.damage} dmg · {p.hits} hits</span>
              </p>
            ))}
            <p className="text-xs text-amber-200">Your damage: {boss.myDamage}{boss.partyDamage > 0 ? ` · Party damage: ${boss.partyDamage}` : ""}</p>
          </div>
        </>
      )}
      {boss?.status === "defeated" && boss.participants.length > 0 && (
        <div className="mt-2 flex flex-col gap-1">
          {boss.participants.slice(0, 6).map((p) => (
            <p key={p.accountId} className="flex justify-between text-xs text-white/85">
              <span>🏆 {p.name}</span><span className="font-bold">{p.damage} dmg{p.rewarded ? " · rewarded ✓" : ""}</span>
            </p>
          ))}
        </div>
      )}
      <div className="mt-3 flex gap-2">
        {active ? (
          <button className="flex-1 rounded-full bg-[#d63a2f] py-3 font-bold"
            onClick={() => void run(api.coopBoss({ action: "attack", bossId }))}>⚔️ Attack {def.name}</button>
        ) : (
          <button className="flex-1 rounded-full bg-[#d63a2f] py-3 font-bold disabled:opacity-40" disabled={!!cooldown}
            onClick={() => void run(api.coopBoss({ action: "start", bossId }))}>
            {cooldown ? `${def.icon} Boss recovering…` : `${def.icon} Start co-op encounter`}
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[11px] text-white/55">Server-validated damage · 2.5s hit cooldown · 2 energy/hit · max 20 heroes · the boss strikes back and can faint you (damage still counts).</p>
    </div>
  );
}

const WORLD_ICON: Record<string, string> = {
  village: "🏠", forest: "🌲", mines: "⛏️", workshop: "🚂", ice: "🏰", arena: "☃️",
};
const WORLD_POS: Record<string, [number, number]> = {
  ice: [50, 8], mines: [14, 26], forest: [16, 62],
  village: [48, 48], workshop: [82, 34], arena: [80, 72],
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
      <p className="text-sm text-white/75">
        📍 You are in <b>{cat.worlds.find((w) => w.id === ch.world)?.name}</b>
        {myZone ? <> · {myZone.icon} {myZone.name}</> : null}
        {" "}· Zones discovered {ch.discoveredZones.length}/{cat.zones.length} · Total level {totalLevel}
      </p>
      <div className="relative h-72 overflow-hidden rounded-3xl bg-gradient-to-b from-[#123a5e] via-[#0e2a4a] to-[#0b2e2a]"
        role="group" aria-label="Interactive world map of the six regions">
        <span className="absolute left-3 top-2 text-xs font-bold text-sky-200/70" aria-hidden>❄️ Aurora North</span>
        <span className="absolute bottom-2 right-3 text-xs font-bold text-emerald-200/60" aria-hidden>Festival South 🎄</span>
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
              <span className="text-2xl leading-6" aria-hidden>{locked ? "🔒" : WORLD_ICON[w.id]}</span>
              <span className="text-[11px] font-black leading-tight">{w.name.replace("Christmas ", "").replace("Santa's ", "")}</span>
              <span className="text-[10px] font-semibold leading-tight">
                {here ? "📍 You are here" : locked ? `Lv ${w.minTotalLevel}` : discovered ? "✓ Discovered" : "Undiscovered"}
                {onlineIn(w.id) > 0 ? ` · 🟢${onlineIn(w.id)}` : ""}
                {questsHere > 0 ? ` · 📜${questsHere}` : ""}
              </span>
            </button>
          );
        })}
      </div>
      {sel && (
        <div className="rounded-2xl bg-white/10 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-serif text-lg font-bold">{WORLD_ICON[sel.id]} {sel.name}</p>
            <button aria-label={`Travel to ${sel.name}`} disabled={selLocked || ch.world === sel.id}
              onClick={() => { void run(api.travel({ world: sel.id })); setPanel(null); }}
              className="shrink-0 rounded-full bg-[#d63a2f] px-4 py-2 font-bold disabled:opacity-35">
              {ch.world === sel.id ? "📍 Here" : selLocked ? `🔒 Lv ${sel.minTotalLevel}` : "🧭 Travel (1⚡)"}
            </button>
          </div>
          <p className="text-sm text-white/75">{sel.desc}</p>
          <p className="mt-1 text-xs text-white/60">
            🟢 {onlineIn(sel.id)} hero(es) here now
            {(activeByRegion.get(sel.id) ?? 0) > 0 ? ` · 📜 ${activeByRegion.get(sel.id)} active quest(s) in this region` : ""}
            {sel.minTotalLevel > 0 ? ` · Unlocks at total level ${sel.minTotalLevel} (you: ${totalLevel})` : " · Open to all heroes"}
          </p>
          <h3 className="mt-3 font-serif font-bold text-amber-300">Areas</h3>
          <div className="mt-1.5 flex flex-col gap-1.5">
            {cat.zones.filter((z) => z.world === sel.id).map((z) => {
              const found = ch.discoveredZones.includes(z.id);
              const reqMet = !z.reqSkill || !z.reqLevel
                || levelForXp(ch.skills[z.reqSkill] ?? 0) >= z.reqLevel;
              return (
                <div key={z.id} className={`rounded-xl px-3 py-2 text-sm ${found ? "bg-white/10" : "bg-black/25 text-white/60"}`}>
                  <span className="font-bold">{found ? z.icon : "❓"} {found ? z.name : "Undiscovered area"}</span>
                  {z.reqSkill && z.reqLevel ? (
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${reqMet ? "bg-emerald-500/30 text-emerald-200" : "bg-red-500/30 text-red-200"}`}>
                      {reqMet ? "✓" : "🔒"} {z.reqSkill} Lv {z.reqLevel}
                    </span>
                  ) : null}
                  <span className="block text-xs text-white/65">{found ? z.desc : "Walk into this area to discover it (+15 exploration XP)."}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-white/60">
            <b className="text-white/80">Gather:</b> {cat.nodes.filter((n) => n.world === sel.id).map((n) => n.label).join(" · ") || "—"}<br />
            <b className="text-white/80">Monsters:</b> {cat.monsters.filter((m) => m.world === sel.id).map((m) => `${m.icon} ${m.name}`).join(" · ") || "—"}<br />
            <b className="text-white/80">People:</b> {cat.npcs.filter((n) => n.world === sel.id).map((n) => `${n.icon} ${n.name} (${n.role})`).join(" · ") || "—"}
          </p>
          {sel.id === "workshop" && (
            <button className="mt-3 w-full rounded-full bg-[#1e8a4c] py-2.5 font-bold" onClick={() => setPanel("workshop")}>
              🔨 Open Workshop board (upgrades · project · deliveries)
            </button>
          )}
          {sel.id === "arena" && (
            <button className="mt-3 w-full rounded-full bg-[#7c3aed] py-2.5 font-bold" onClick={() => setPanel("arena")}>
              ☃️ Open Arena board (duels · trials · contests)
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
        Frozen Mines unlock at total level 12, Ice Kingdom at 20 — unchanged from earlier phases.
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
      <p className="font-serif text-lg font-bold">🗝️ Royal Dungeon Challenge</p>
      <p className="text-sm text-white/75">
        Three stages: {cat.dungeonStages.map((id) => {
          const m = cat.monsters.find((x) => x.id === id);
          return m ? `${m.icon} ${m.name}` : id;
        }).join(" → ")}. Clear reward 300 🪙 + 250 combat XP; party members present in the
        Ice Kingdom share 100 🪙. Combat 10+ · 4-hour cooldown · clears so far: {ch.counters.dungeon_clear ?? 0}.
      </p>
      {ch.dungeon ? (
        <div className="mt-2 flex gap-2">
          <button className="flex-1 rounded-full bg-[#d63a2f] py-2.5 font-bold"
            onClick={() => void run(api.dungeon({ action: "continue" }))}>
            ⚔️ Continue stage {stage + 1}/{cat.dungeonStages.length}
          </button>
          <button className={smallBtn} onClick={() => void run(api.dungeon({ action: "abandon" }))}>Abandon</button>
        </div>
      ) : (
        <button className="mt-2 w-full rounded-full bg-[#d63a2f] py-2.5 font-bold disabled:opacity-40"
          disabled={cooldown || ch.world !== "ice"}
          onClick={() => void run(api.dungeon({ action: "start" }))}>
          {ch.world !== "ice" ? "Travel to the Ice Kingdom to enter"
            : cooldown ? `🗝️ Dungeon resets in ~${Math.ceil((ch.dungeonCooldownUntil - Date.now()) / 3600_000)}h`
            : "🗝️ Enter the dungeon"}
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
      <div className="rounded-2xl bg-white/10 p-3">
        <p className="font-serif text-lg font-bold">🔨 Your bench — level {ch.workshopLevel}/3</p>
        <p className="text-sm text-white/75">
          {ch.workshopLevel === 0
            ? "A basic bench. Upgrades unlock advanced crafting and bonus crafting XP in the Workshop."
            : cat.workshopUpgrades.find((u) => u.level === ch.workshopLevel)?.perk}
        </p>
        {nextUpgrade ? (
          <>
            <p className="mt-1.5 text-sm text-amber-200">
              Next: <b>{nextUpgrade.name}</b> — {nextUpgrade.gold} 🪙 +{" "}
              {Object.entries(nextUpgrade.inputs).map(([i, q]) => `${cat.items[i]?.icon} ${q}× ${cat.items[i]?.name} (have ${ch.inventory[i] ?? 0})`).join(" + ")}
              <span className="block text-xs text-white/65">{nextUpgrade.perk}</span>
            </p>
            <button className="mt-2 w-full rounded-full bg-[#1e8a4c] py-2.5 font-bold"
              onClick={() => void run(api.workshop({ action: "upgrade" }))}>
              Upgrade bench {ch.world !== "workshop" ? "(in Santa's Workshop)" : ""}
            </button>
          </>
        ) : <p className="mt-1 text-sm font-bold text-amber-300">⭐ Starforge bench — fully upgraded!</p>}
        <button className="mt-2 w-full rounded-full bg-white/15 py-2.5 font-bold" onClick={() => setPanel("craft")}>
          🔨 Craft toys, gifts &amp; gear
        </button>
      </div>

      <div className="rounded-2xl border border-emerald-300/40 bg-emerald-500/10 p-3">
        <p className="font-serif text-lg font-bold">🧝 Cooperative Kingdom Project</p>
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
              {cat.items[item]?.icon} {cat.items[item]?.name} ×{ch.inventory[item] ?? 0}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-white/55">Contribute in Santa's Workshop. Decorations 1pt · toys 2–3pts · gifts 3pts · royal gifts 6pts.</p>
      </div>

      <div className="rounded-2xl bg-white/10 p-3">
        <p className="font-serif text-lg font-bold">🛷 Christmas Delivery Missions</p>
        {delivery ? (
          <>
            <p className="text-sm text-white/80">
              Carry <b>{delivery.qty}× {cat.items[delivery.item]?.icon} {cat.items[delivery.item]?.name}</b> (have {ch.inventory[delivery.item] ?? 0})
              to <b>{cat.worlds.find((w) => w.id === delivery.destWorld)?.name}</b> for {delivery.reward} 🪙.
              Expires {new Date(delivery.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
              {ch.world === delivery.destWorld ? " You are at the destination!" : ""}
            </p>
            <div className="mt-2 flex gap-2">
              <button className="flex-1 rounded-full bg-[#d63a2f] py-2.5 font-bold"
                onClick={() => void run(api.workshop({ action: "deliver" }))}>🎁 Deliver goods</button>
              <button className={smallBtn} onClick={() => void run(api.workshop({ action: "abandon_delivery" }))}>Abandon</button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-white/75">Take a mission at the Delivery Dock, craft or gather the goods, carry them to their region. Deliveries completed: {ch.counters.delivery_done ?? 0}.</p>
            <button className="mt-2 w-full rounded-full bg-[#d63a2f] py-2.5 font-bold"
              onClick={() => void run(api.workshop({ action: "accept_delivery" }))}>
              🛷 Take a delivery mission {ch.world !== "workshop" ? "(at the Workshop dock)" : ""}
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
      <p className="rounded-2xl bg-white/10 p-3 text-sm text-white/80">
        ☃️ Free entry · fair matchmaking by rating · <b>no gambling, no paid entry, ever.</b>
        Your rating: <b className="text-amber-300">{ch.arenaRating}</b> · Duel wins {ch.counters.arena_win ?? 0} ·
        Snowball wins {ch.counters.snowball_win ?? 0}
        {ch.bestTrialMs > 0 ? ` · Best trial ${(ch.bestTrialMs / 1000).toFixed(1)}s` : ""}
      </p>

      <div className="rounded-2xl border border-violet-300/40 bg-violet-500/10 p-3">
        <p className="font-serif text-lg font-bold">☃️ Snowball Duel — matchmaking</p>
        {match ? (
          <>
            <p className="text-sm text-white/85">
              Round {match.round} · <b>{match.aName} {match.aScore} – {match.bScore} {match.bName}</b> (first to 2)
              {match.myChoice ? ` · Your throw: ${match.myChoice} 🔒` : " · Pick your throw!"}
              {match.opponentChoiceLocked && !match.myChoice ? " · Opponent has thrown…" : ""}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {([["high", "⬆️ High", "beats curve"], ["low", "⬇️ Low", "beats high"], ["curve", "🌀 Curve", "beats low"]] as const).map(([choice, label, sub]) => (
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
                : `Queue for a best-of-3 snowball duel against a real player near your rating. Winner: 90 🪙 + medal + rating. Queue now: ${p5?.arenaQueue.length ?? 0} hero(es).`}
            </p>
            {inQueue ? (
              <button className="mt-2 w-full rounded-full bg-white/15 py-2.5 font-bold"
                onClick={() => void run(api.arena({ action: "leave_queue" }))}>Leave queue</button>
            ) : (
              <button className="mt-2 w-full rounded-full bg-[#7c3aed] py-2.5 font-bold"
                onClick={() => void run(api.arena({ action: "queue" }))}>
                ☃️ Join matchmaking {ch.world !== "arena" ? "(at the Arena)" : ""}
              </button>
            )}
          </>
        )}
      </div>

      <div className="rounded-2xl bg-white/10 p-3">
        <p className="font-serif text-lg font-bold">⏱️ Time Trial</p>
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
                ✅ Checkpoint {ch.trial.checkpoint + 1}
              </button>
              <button className={smallBtn} onClick={() => void run(api.arena({ action: "trial_abandon" }))}>Abandon</button>
            </>
          ) : (
            <button className="flex-1 rounded-full bg-[#d63a2f] py-2.5 font-bold"
              onClick={() => void run(api.arena({ action: "trial_start" }))}>
              ⏱️ Start time trial {ch.world !== "arena" ? "(at the Arena)" : ""}
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-white/10 p-3">
        <p className="font-serif text-lg font-bold">🏅 Skill Competition</p>
        <p className="text-sm text-white/75">
          {ch.contest
            ? `Running: ${(ch.counters.gather_total ?? 0) - ch.contest.baseline} gathered so far. Ends ${new Date(ch.contest.endsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Gather anywhere, then claim.`
            : "Gather as much as you can in 3 minutes (any region). Prize scales with your haul, up to 200 🪙."}
        </p>
        <button className="mt-2 w-full rounded-full bg-[#1e8a4c] py-2.5 font-bold"
          onClick={() => void run(api.arena({ action: ch.contest ? "contest_claim" : "contest_start" }))}>
          {ch.contest ? "🏅 Claim competition prize" : `🏅 Start skill competition ${ch.world !== "arena" ? "(at the Arena)" : ""}`}
        </button>
      </div>

      {dragon && <BossCard mp={mp} run={run} bossId={dragon.id} def={dragon} />}

      <div className="rounded-2xl bg-white/10 p-3">
        <p className="font-serif text-lg font-bold">🏆 Seasonal Rankings</p>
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
            <span>{i + 1}. 🛡️ {g.name} ({g.members})</span>
            <span className="font-bold">{g.arenaWins} duel wins · {g.dungeonClears} dungeon clears</span>
          </p>
        ))}
      </div>
    </div>
  );
}

function LeadersPanel({ state, ch, run }: PanelProps) {
  const cat = state.catalog;
  const boards: [string, (r: (typeof state.leaderboard)[number]) => number][] = [
    ["⭐ Total XP", (r) => r.totalXp],
    ["⚔️ Combat level", (r) => r.combat],
    ["⛏️ Mining level", (r) => r.mining],
    ["🪓 Woodcutting level", (r) => r.woodcutting],
    ["🎣 Fishing level", (r) => r.fishing],
    ["🔨 Crafting level", (r) => r.crafting],
    ["📜 Quests completed", (r) => r.quests],
    ["🐉 Boss victories", (r) => r.bossWins],
    ["🎄 Event contributions", (r) => r.eventPoints],
    ["🪙 SNOW GOLD earned", (r) => r.goldEarned],
    ["☃️ Arena rating", (r) => r.arenaRating],
    ["🏅 Duel wins", (r) => r.arenaWins],
    ["🗝️ Dungeon clears", (r) => r.dungeonClears],
    ["🛷 Deliveries", (r) => r.deliveries],
    ["🗺️ Zones discovered", (r) => r.zonesDiscovered],
  ];
  const [board, setBoard] = useState(0);
  const metric = boards[board]?.[1] ?? boards[0]![1];
  const rows = [...state.leaderboard].sort((a, b) => metric(b) - metric(a));
  const online = state.others.filter((o) => o.online);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-white/75">
        Real heroes in this kingdom, ranked by the server — no fake players.
        {online.length > 0 ? ` Online now: ${online.map((o) => o.name).join(", ")}.` : " You are the only hero online right now."}
      </p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Leaderboard category">
        {boards.map(([label], i) => (
          <button key={label} aria-pressed={board === i} onClick={() => setBoard(i)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${board === i ? "bg-[#d63a2f]" : "bg-white/10"}`}>{label}</button>
        ))}
      </div>
      {rows.map((r, i) => (
        <div key={r.name} className={`flex items-center justify-between rounded-2xl px-4 py-3 ${r.isYou ? "bg-amber-400/20 ring-1 ring-amber-300" : "bg-white/10"}`}>
          <span className="font-semibold">{i + 1}. {r.name}{r.isYou ? " (you)" : ""} <span className="text-xs text-white/55">· total Lv {r.totalLevel}</span></span>
          <span className="font-serif text-xl font-black text-amber-300">{metric(r).toLocaleString()}</span>
        </div>
      ))}
      {rows.length === 0 && <p className="text-sm text-white/60">No heroes yet.</p>}
      <h3 className="mt-2 font-serif text-lg font-bold">Achievements</h3>
      <div className="grid grid-cols-2 gap-2">
        {cat.achievements.map((a) => {
          const progress = ch.counters[a.counter] ?? 0;
          const done = progress >= a.target;
          const claimed = ch.claimedAchievements.includes(a.id);
          return (
            <div key={a.id} className={`rounded-2xl p-3 text-center ${done ? "bg-amber-400/20 ring-1 ring-amber-300" : "bg-white/10 opacity-70"}`}>
              <p className="text-3xl" aria-hidden>{done ? a.icon : "🔒"}</p>
              <p className="text-sm font-bold">{a.name}</p>
              <p className="text-xs text-white/65">{Math.min(progress, a.target)}/{a.target} · reward {a.rewardGold} 🪙</p>
              {done && !claimed && (
                <button aria-label={`Claim achievement ${a.name}`}
                  className="mt-1.5 rounded-full bg-[#1e8a4c] px-3.5 py-1.5 text-xs font-bold"
                  onClick={() => void run(api.claimAchievement({ achievementId: a.id }))}>Claim {a.rewardGold} 🪙</button>
              )}
              {claimed && <p className="mt-1 text-xs font-bold text-emerald-300">✓ Claimed</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---- Phase 7 Admin Command Center ----
type AnyRec = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ROLE_LABELS: Record<string, string> = {
  player: "Player", super_admin: "👑 Super Admin", game_admin: "🎮 Game Administrator",
  moderator: "🛡️ Moderator", economy_manager: "🪙 Economy Manager",
  event_manager: "🎄 Event Manager", support_agent: "💬 Support Agent",
};
const STAFF_ROLE_OPTIONS = ["player", "support_agent", "moderator", "event_manager", "economy_manager", "game_admin", "super_admin"] as const;
const COUNTER_OPTIONS = ["gather_wood", "gather_crystal", "gather_fish", "gather_iron", "gather_total",
  "kill_monster", "kill_elite", "craft_toy", "craft_gift", "find_present", "deliver_present",
  "contribute_decoration", "cook_food", "snowball_win", "arena_win", "boss_win", "quest_done",
  "daily_claim", "delivery_done", "dungeon_clear", "explore_zone", "guild_contrib", "cosmetic_buy"];

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-2xl bg-white/10 p-3 text-center">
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
      {armed ? "⚠️ Tap again to confirm" : label}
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
  const [eventForm, setEventForm] = useState({ name: "", description: "", rules: "", counter: "deliver_present", target: "3", gold: "150", startsAt: "", endsAt: "" });
  const [cosForm, setCosForm] = useState({ name: "", description: "", category: "character", priceGold: "500", icon: "🎀" });
  const [sponsorForm, setSponsorForm] = useState({ brand: "", contact: "", valueNote: "" });
  const [paymentForm, setPaymentForm] = useState<Record<number, { amount: string; currency: string; reference: string }>>({});
  const [npcEdits, setNpcEdits] = useState<Record<string, { name: string; line: string }>>({});
  const [questSearch, setQuestSearch] = useState("");
  const [reportFormat, setReportFormat] = useState<"csv" | "json">("csv");
  const [inviteForm, setInviteForm] = useState({ label: "", maxUses: "1", expiresDays: "30" });
  const [announcement, setAnnouncement] = useState("");
  const [ticketReplies, setTicketReplies] = useState<Record<number, string>>({});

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
    ["overview", "🌐 Command", true],
    ["players", "👥 Players", can("players_view")],
    ["world", "🗺️ World", can("world_config") || can("maintenance")],
    ["economy", "🪙 Economy", can("economy_view") || can("economy_config")],
    ["quests", "📜 Quests", can("quests_manage")],
    ["events", "🎄 Events", can("events_manage")],
    ["community", "🏰 Guilds & Reports", can("reports_manage") || can("chat_moderate")],
    ["market", "🎀 Market & Cosmetics", can("cosmetics_manage") || can("economy_view")],
    ["sponsors", "🤝 Sponsors", can("sponsors_manage") || can("economy_view")],
    ["security", "🔐 Security", can("security_view")],
    ["backup", "💾 Backup", can("backup")],
    ["roles", "👑 Roles", true],
    ["exports", "📊 Exports", can("export")],
    ["beta", "🎟️ Beta & Support", can("beta_manage") || can("tickets_manage") || can("overview")],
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
        <p className="font-serif text-lg font-black">🛠️ Admin Command Center</p>
        <p className="text-white/80">
          Signed in as {ROLE_LABELS[a.myRole ?? state.account?.role ?? ""] ?? a.myRole ?? "staff"} ·
          least-privilege permissions enforced on the server · every action audit-logged.
          Passwords, recovery codes and session tokens are never shown here.
        </p>
        {cmd.serverHealth?.maintenance && (
          <p className="mt-1 font-bold text-amber-300">🛠️ Maintenance mode is ON — players are blocked from game actions.</p>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Command center sections">
        {tabs.filter(([, , visible]) => visible).map(([id, label]) => (
          <button key={id} aria-label={`Open ${label} section`} aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${tab === id ? "bg-amber-400 text-black" : "bg-white/15"}`}>
            {label}{id === "community" && cmd.openReports > 0 ? ` (${cmd.openReports})` : ""}{id === "beta" && (a.beta?.openTickets ?? 0) > 0 ? ` (${a.beta.openTickets})` : ""}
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
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Verified revenue</p>
            {(cmd.verifiedRevenue ?? []).length === 0
              ? <p className="text-white/75">{cmd.realMoneyNote ?? "Real-money revenue $0."}</p>
              : (cmd.verifiedRevenue as AnyRec[]).map((r) => (
                <p key={r.currency} className="text-emerald-300 font-bold">{r.amount.toFixed(2)} {r.currency} <span className="text-xs text-white/60">(verified sponsorship payments)</span></p>
              ))}
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">World population (live presence)</p>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {(cmd.worldPopulation ?? []).map((w: AnyRec) => (
                <p key={w.world} className="rounded-xl bg-black/25 px-2.5 py-1.5 text-xs">
                  <b>{w.name}</b><br />{w.online} online · {w.heroes} heroes here
                </p>
              ))}
            </div>
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Event participation (reward claims)</p>
            {Object.keys(cmd.eventParticipation ?? {}).length === 0
              ? <p className="text-white/60">No event claims yet.</p>
              : Object.entries(cmd.eventParticipation ?? {}).map(([kind, n]) => (
                <p key={kind} className="text-xs text-white/80">{kind}: {String(n)} claims</p>
              ))}
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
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
              <p className="font-bold text-rose-200">⚠️ Suspicious activity signals</p>
              {(a.suspicious as AnyRec[]).slice(0, 10).map((sItem, i) => (
                <p key={i} className="text-xs text-white/85"><b>{sItem.signal}</b> — {sItem.detail}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "players" && (
        <div className="flex flex-col gap-2">
          <div className="flex gap-1.5">
            <input aria-label="Search accounts by username or hero" {...FIELDS.admin.search} className={inputCls}
              placeholder="Search username or hero…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <button aria-label="Search players" className={smallBtn}
              onClick={() => void act({ action: "overview", search })}>Search</button>
          </div>
          {(a.players ?? []).map((pl: AnyRec) => (
            <div key={pl.accountId} className="rounded-2xl bg-white/10 p-3">
              <p className="font-semibold">
                {pl.online ? "🟢 " : "⚪ "}{pl.hero ?? "No hero yet"}{" "}
                <span className="text-xs text-white/60">@{pl.username} · {ROLE_LABELS[pl.role] ?? pl.role}{pl.disabled ? " · SUSPENDED" : ""}{pl.mutedUntil ? " · MUTED" : ""}{pl.openReports > 0 ? ` · ⚠️ ${pl.openReports} open report(s)` : ""}</span>
              </p>
              <p className="text-xs text-white/65">
                {pl.totalLevel !== null ? `Total Lv ${pl.totalLevel} · 🪙 ${pl.gold} · quests ${pl.quests} · ${pl.world ?? ""} · ` : ""}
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
                      <p className="mt-1"><b>{detail.hero.name}</b> · total Lv {detail.hero.totalLevel} · 🪙 {detail.hero.gold} ·
                        quests {detail.hero.doneQuests.length} done / {detail.hero.activeQuests.length} active ·
                        achievements {detail.hero.claimedAchievements.length} · badges {detail.hero.badges.length} ·
                        zones discovered {detail.hero.discoveredZones} · arena rating {detail.hero.arenaRating}</p>
                      <p className="text-white/70">Skills: {Object.entries(detail.hero.skills as Record<string, AnyRec>).map(([k, v]) => `${k} Lv ${v.level}`).join(" · ")}</p>
                      <p className="text-white/70">Bag: {detail.hero.inventory.map((i: AnyRec) => `${i.qty}× ${i.name}`).join(", ") || "empty"}</p>
                      <p className="text-white/70">Cosmetics: {detail.hero.cosmetics.join(", ") || "none"}</p>
                    </>
                  ) : <p className="mt-1">No hero created yet.</p>}
                  {(detail.suspicious ?? []).map((sItem: AnyRec, i: number) => (
                    <p key={i} className="text-rose-200">⚠️ {sItem.signal} — {sItem.detail}</p>
                  ))}
                  <p className="mt-2 font-bold">Recent transactions</p>
                  {(detail.ledger ?? []).slice(0, 8).map((l: AnyRec) => (
                    <p key={l.id} className="text-white/75">{l.amount >= 0 ? "+" : ""}{l.amount} 🪙 {l.note} <span className="text-white/45">({new Date(l.at).toLocaleString()})</span></p>
                  ))}
                  {(detail.ledger ?? []).length === 0 && <p className="text-white/55">No transactions yet.</p>}
                  <p className="mt-2 font-bold">Reward claims</p>
                  {(detail.claims ?? []).slice(0, 8).map((c: AnyRec) => (
                    <p key={c.id} className="text-white/75">{c.kind}: {c.detail} (+{c.gold} 🪙)</p>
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
                        <ConfirmBtn label={`Grant ${grantAmount || 0} 🪙`} ariaLabel={`Grant SNOW GOLD to ${pl.username}`}
                          onConfirm={() => void act({ action: "grant_gold", targetAccountId: pl.accountId, amount: Number(grantAmount), notes: grantReason.trim(), confirm: "CONFIRM" })} />
                        <button aria-label={`Grant gift box to ${pl.username}`} className={smallBtn}
                          onClick={() => void act({ action: "grant_item", targetAccountId: pl.accountId, item: "gift_box" })}>Grant 🎀 gift</button>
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
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Regions & zones</p>
            {(a.world?.population ?? []).map((w: AnyRec) => (
              <div key={w.world} className="mt-1.5">
                <p className="text-xs font-bold">{w.name} — {w.online} online · {w.heroes} heroes</p>
                <p className="text-xs text-white/65">
                  {w.zones.map((z: AnyRec) => `${z.icon} ${z.name} (${z.online} online, discovered by ${z.discoveredBy})`).join(" · ")}
                </p>
              </div>
            ))}
            <p className="mt-1 text-xs text-white/60">{a.world?.nodes ?? 0} resource nodes · {a.world?.monsters ?? 0} monsters across six regions.</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3 flex flex-col gap-2">
            <p className="font-bold">World configuration</p>
            {numField("spawn", "Resource spawn rate % (25–400, higher = faster respawn)", a.worldConfig?.spawnPct ?? 100, "set_spawn")}
            {numField("difficulty", "Monster difficulty % (25–300, HP + damage)", a.worldConfig?.difficultyPct ?? 100, "set_difficulty")}
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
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
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">NPC configuration</p>
            <div className="mt-1.5 flex flex-col gap-2">
              {(a.world?.npcs ?? []).map((npc: AnyRec) => {
                const edit = npcEdits[npc.id] ?? { name: npc.name, line: npc.line };
                return (
                  <div key={npc.id} className="rounded-xl bg-black/25 p-2.5">
                    <p className="text-xs font-bold">{npc.icon} {npc.name} · {npc.role} · {npc.world}{npc.enabled ? "" : " · DISABLED"}</p>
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
            <div className="rounded-2xl bg-white/10 p-3 flex flex-col gap-2">
              <p className="font-bold">Economy configuration</p>
              <p className="text-xs text-white/65">
                Current: marketplace fee {a.config?.feePct ?? "…"}% · season rewards ×{a.config?.rewardPct ?? "…"}% ·
                NPC prices ×{a.config?.npcPct ?? "…"}% (limits {a.config?.npcMinPct ?? "…"}–{a.config?.npcMaxPct ?? "…"}%) ·
                reward cap {a.config?.rewardCapGold ?? "…"} 🪙 per claim. Currency is never created without a recorded grant reason.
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
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Currency ledger (latest 50)</p>
            {(a.ledger ?? []).map((l: AnyRec) => (
              <p key={l.id} className="text-xs text-white/80">
                {l.amount >= 0 ? "+" : ""}{l.amount} 🪙 @{l.account} — {l.note}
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
          <div className="rounded-2xl bg-white/10 p-3 flex flex-col gap-2">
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
            <p className="text-xs text-white/60">Reward cap: {a.config?.rewardCapGold ?? "…"} 🪙 per claim (Economy tab). Duplicate claims are blocked server-side.</p>
          </div>
          <input aria-label="Filter quests" className={inputCls} placeholder="Filter quests by name…"
            value={questSearch} onChange={(e) => setQuestSearch(e.target.value)} />
          <div className="flex flex-col gap-1.5">
            {(a.quests ?? []).filter((q: AnyRec) => q.name.toLowerCase().includes(questSearch.toLowerCase()))
              .slice(0, 60).map((q: AnyRec) => (
              <div key={q.id} className="rounded-2xl bg-white/10 p-3">
                <p className="font-semibold text-xs">{q.name} <span className="text-white/55">· {q.category}{q.custom ? " · custom" : ""}{q.active ? "" : " · OFF"}</span></p>
                <p className="text-xs text-white/65">{q.counter} × {q.target} · +{q.xp} {q.skill} XP · +{q.gold} 🪙 · {q.completions} completed · {q.inProgress} in progress</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button aria-label={`${q.active ? "Disable" : "Enable"} quest ${q.name}`} className={smallBtn}
                    onClick={() => void act(q.custom
                      ? { action: "quest_update", questId: q.id, active: !q.active }
                      : { action: "quest_override", questId: q.id, active: !q.active })}>
                    {q.active ? "Disable" : "Enable"}</button>
                  <button aria-label={`Raise gold reward for ${q.name} by 25`} className={smallBtn}
                    onClick={() => void act(q.custom
                      ? { action: "quest_update", questId: q.id, amount: q.gold + 25 }
                      : { action: "quest_override", questId: q.id, amount: q.gold + 25 })}>+25 🪙 reward</button>
                  <button aria-label={`Lower gold reward for ${q.name} by 25`} className={smallBtn}
                    onClick={() => void act(q.custom
                      ? { action: "quest_update", questId: q.id, amount: Math.max(0, q.gold - 25) }
                      : { action: "quest_override", questId: q.id, amount: Math.max(0, q.gold - 25) })}>−25 🪙 reward</button>
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Achievements</p>
            {(a.achievements ?? []).map((ach: AnyRec) => (
              <div key={ach.id} className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="flex-1">{ach.name} — {ach.counter} × {ach.target} · +{ach.rewardGold} 🪙 · claimed by {ach.claimed}{ach.active ? "" : " · OFF"}</span>
                <button aria-label={`${ach.active ? "Disable" : "Enable"} achievement ${ach.name}`} className={smallBtn}
                  onClick={() => void act({ action: "achievement_override", achievementId: ach.id, active: !ach.active })}>
                  {ach.active ? "Disable" : "Enable"}</button>
              </div>
            ))}
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Reward claims (latest 50, duplicate-proof)</p>
            {(a.claims ?? []).map((c: AnyRec) => (
              <p key={c.id} className="text-xs text-white/80">@{c.account} · {c.kind}: {c.detail} (+{c.gold} 🪙) <span className="text-white/45">{new Date(c.at).toLocaleString()}</span></p>
            ))}
            {(a.claims ?? []).length === 0 && <p className="text-white/60">No claims yet.</p>}
          </div>
        </div>
      )}

      {tab === "events" && (
        <div className="flex flex-col gap-3">
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Seasonal & legacy events</p>
            <div className="mt-1.5 flex flex-col gap-1.5">
              {[...(a.events?.season ?? []), ...(a.events?.legacy ?? [])].map((ev: AnyRec) => (
                <div key={ev.id} className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="flex-1">{ev.icon} {ev.name}{ev.participants !== undefined ? ` · ${ev.participants} participants` : ""} · {ev.on ? "ON" : "OFF"}</span>
                  <button aria-label={`Toggle event ${ev.name}`} className={smallBtn}
                    onClick={() => void act({ action: "toggle_event", eventId: ev.id })}>{ev.on ? "Switch off" : "Switch on"}</button>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-white/65">Participation by claim kind: {Object.entries(a.events?.participation ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(" · ") || "none yet"}</p>
            <p className="text-xs text-white/65">Community goals: {(a.events?.communityGoals ?? []).map((g: AnyRec) => `${g.name} ${g.progress}/${g.goal} (${g.status})`).join(" · ") || "none"}</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3 flex flex-col gap-2">
            <p className="font-bold">Create seasonal event</p>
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
                startsAt: eventForm.startsAt ? new Date(eventForm.startsAt).toISOString() : undefined,
                endsAt: eventForm.endsAt ? new Date(eventForm.endsAt).toISOString() : undefined })}>
              Create event</button>
          </div>
          <div className="flex flex-col gap-1.5">
            {(a.events?.custom ?? []).map((ev: AnyRec) => (
              <div key={ev.id} className="rounded-2xl bg-white/10 p-3">
                <p className="font-semibold text-xs">{ev.icon} {ev.name} {ev.live ? "· LIVE" : ev.active ? "· scheduled/ended" : "· OFF"}</p>
                <p className="text-xs text-white/65">
                  {ev.counter} × {ev.target} · +{ev.gold} 🪙 · {new Date(ev.startsAt).toLocaleDateString()} → {new Date(ev.endsAt).toLocaleDateString()} ·
                  {ev.claims} claims by {ev.participants} player(s)
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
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
          <div className="rounded-2xl bg-white/10 p-3">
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
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Guilds ({(a.multiplayer?.guilds ?? []).length}) · Parties ({(a.multiplayer?.parties ?? []).length})</p>
            {(a.multiplayer?.guilds ?? []).map((g: AnyRec) => (
              <p key={g.id} className="text-xs text-white/80">🏰 {g.name} — leader @{g.leader} · {g.members} members ({g.online} online){g.description ? ` · ${g.description}` : ""}</p>
            ))}
            {(a.multiplayer?.parties ?? []).map((pp: AnyRec) => (
              <p key={pp.id} className="text-xs text-white/80">🎄 Party #{pp.id} — leader @{pp.leader} · {pp.members} members ({pp.online} online)</p>
            ))}
            <p className="mt-2 font-bold">Boss encounters</p>
            {(a.multiplayer?.bosses ?? []).slice(0, 10).map((b: AnyRec) => (
              <p key={b.id} className="text-xs text-white/80">🐉 {b.bossId} #{b.id} — {b.status} · HP {b.hp}/{b.maxHp} · {b.participants} participant(s) · {new Date(b.startedAt).toLocaleString()}</p>
            ))}
            {(a.multiplayer?.bosses ?? []).length === 0 && <p className="text-xs text-white/60">No boss encounters yet.</p>}
            <p className="mt-2 text-xs text-white/65">
              Connections: {a.multiplayer?.connections?.online ?? 0} online · {a.multiplayer?.connections?.activeSessions ?? 0} active sessions ·
              {a.multiplayer?.connections?.chat24h ?? 0} chat messages (24h) ·
              {a.multiplayer?.connections?.securityEvents24h ?? 0} security events (24h, includes multiplayer errors/rate limits)
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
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
            <div className="rounded-2xl bg-white/10 p-3 flex flex-col gap-2">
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
              <div key={c.id} className="rounded-2xl bg-white/10 p-3">
                <p className="font-semibold text-xs">{c.icon} {c.name} <span className="text-white/55">· {c.category}{c.custom ? " · custom" : ""}{c.available ? "" : " · UNAVAILABLE"}</span></p>
                <p className="text-xs text-white/65">{c.desc} · {c.price > 0 ? `${c.price} 🪙` : "earnable only"} · owned by {c.ownedBy} · {c.sales} sale(s) · {c.salesGold} 🪙</p>
                {c.custom && can("cosmetics_manage") && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button aria-label={`${c.available ? "Hide" : "Show"} cosmetic ${c.name}`} className={smallBtn}
                      onClick={() => void act({ action: "cosmetic_update", cosmeticId: c.id, active: !c.available })}>
                      {c.available ? "Make unavailable" : "Make available"}</button>
                    <button aria-label={`Raise price of ${c.name} by 100`} className={smallBtn}
                      onClick={() => void act({ action: "cosmetic_update", cosmeticId: c.id, priceGold: c.price + 100 })}>+100 🪙</button>
                    <button aria-label={`Lower price of ${c.name} by 100`} className={smallBtn}
                      onClick={() => void act({ action: "cosmetic_update", cosmeticId: c.id, priceGold: Math.max(0, c.price - 100) })}>−100 🪙</button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Cosmetic sales</p>
            {(a.purchases ?? []).map((pp: AnyRec) => (
              <div key={pp.id} className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="flex-1">#{pp.id} @{pp.account} bought {pp.cosmeticId} for {pp.priceGold} 🪙 · {pp.status} · {new Date(pp.at).toLocaleString()}</span>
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
                <span className="flex-1">#{t.id} @{t.seller} → @{t.buyer}: {t.qty}× {state.catalog.items[t.itemId]?.name ?? t.itemId} @ {t.price} 🪙 (fee {t.fee} burned) · {t.status}</span>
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
            <div className="rounded-2xl bg-white/10 p-3 flex flex-col gap-2">
              <p className="font-bold">Add sponsor / brand partner</p>
              <input aria-label="Sponsor brand" {...FIELDS.admin.brand} className={inputCls} placeholder="Brand / partner name"
                value={sponsorForm.brand} onChange={(e) => setSponsorForm({ ...sponsorForm, brand: e.target.value })} />
              <input aria-label="Sponsor contact" {...FIELDS.admin.contact} className={inputCls} placeholder="Contact name / email"
                value={sponsorForm.contact} onChange={(e) => setSponsorForm({ ...sponsorForm, contact: e.target.value })} />
              <input aria-label="Sponsor value note" {...FIELDS.admin.valueNote} className={inputCls} placeholder="Only what was actually agreed"
                value={sponsorForm.valueNote} onChange={(e) => setSponsorForm({ ...sponsorForm, valueNote: e.target.value })} />
              <button aria-label="Add sponsorship record" className="rounded-full bg-[#1e8a4c] px-4 py-2 font-bold"
                onClick={() => void act({ action: "sponsor_add", brand: sponsorForm.brand.trim(),
                  contact: sponsorForm.contact, valueNote: sponsorForm.valueNote })}>
                Add sponsor (prospect)</button>
            </div>
          )}
          {(a.sponsorships ?? []).map((sp: AnyRec) => {
            const pay = paymentForm[sp.id] ?? { amount: "", currency: "USD", reference: "" };
            return (
              <div key={sp.id} className="rounded-2xl bg-white/10 p-3">
                <p className="font-semibold">{sp.brand} <span className="text-xs text-white/60">· {sp.status}</span></p>
                <p className="text-xs text-white/65">
                  {sp.contact ? `${sp.contact} · ` : ""}{sp.valueNote || "no value note"} ·
                  impressions {sp.impressions} (unique player-days in Events) ·
                  event participants since start {sp.participation}
                  {sp.startsAt ? ` · from ${new Date(sp.startsAt).toLocaleDateString()}` : ""}
                  {sp.endsAt ? ` to ${new Date(sp.endsAt).toLocaleDateString()}` : ""}
                </p>
                {(sp.payments ?? []).map((pp: AnyRec) => (
                  <p key={pp.id} className="text-xs text-emerald-300">✓ Verified payment {pp.amount.toFixed(2)} {pp.currency} · ref {pp.reference} · {new Date(pp.at).toLocaleString()}</p>
                ))}
                {can("sponsors_manage") && (
                  <>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(["prospect", "active", "ended"] as const).map((st) => (
                        <button key={st} aria-label={`Set ${sp.brand} to ${st}`} className={smallBtn}
                          onClick={() => void act({ action: "sponsor_update", sponsorId: sp.id, sponsorStatus: st })}>{st}</button>
                      ))}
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
            <p key={sItem.accountId} className="text-xs text-rose-200">⚠️ @{sItem.account} has {sItem.activeSessions} active sessions — review.</p>
          ))}
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Database integrity</p>
            <button aria-label="Run database integrity check" className={`${smallBtn} mt-1.5`}
              onClick={() => void act({ action: "integrity_check" })}>Run integrity check</button>
            {a.integrity && (
              <div className="mt-2">
                <p className={a.integrity.healthy ? "text-emerald-300 font-bold" : "text-rose-300 font-bold"}>
                  {a.integrity.healthy ? "✓ Healthy" : "⚠️ Issues found"} · {new Date(a.integrity.at).toLocaleString()}
                </p>
                {(a.integrity.checks ?? []).map((c: AnyRec) => (
                  <p key={c.check} className="text-xs text-white/80">{c.ok ? "✓" : "✗"} {c.check} — {c.detail}</p>
                ))}
              </div>
            )}
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Security event history</p>
            {(a.security?.events ?? []).slice(0, 50).map((e: AnyRec) => (
              <p key={e.id} className="text-xs text-white/80"><b>{e.kind}</b> @{e.account} — {e.detail} <span className="text-white/45">{new Date(e.at).toLocaleString()}</span></p>
            ))}
            {(a.security?.events ?? []).length === 0 && <p className="text-white/60">No security events recorded yet.</p>}
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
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
          <div className="rounded-2xl bg-white/10 p-3">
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
          <div className="rounded-2xl bg-white/10 p-3 flex flex-col gap-2">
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
              <div key={b.id} className="rounded-2xl bg-white/10 p-3">
                <p className="font-semibold text-xs">Backup #{b.id} · {b.kind} · {new Date(b.createdAt).toLocaleString()} · by @{b.createdBy}</p>
                <p className="text-xs text-white/65">
                  {b.sizeBytes.toLocaleString()} bytes · SHA-256 {b.checksum}… · {b.verified ? "✓ verified" : "not verified"} ·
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
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">Recovery documentation</p>
            {(a.backups?.recoveryDoc ?? []).map((line: string, i: number) => (
              <p key={i} className="text-xs text-white/75">{line}</p>
            ))}
          </div>
        </div>
      )}

      {tab === "roles" && (
        <div className="flex flex-col gap-3">
          <div className="rounded-2xl bg-white/10 p-3">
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
            <div className="rounded-2xl bg-white/10 p-3">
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
          <div className="rounded-2xl bg-white/10 p-3">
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
            <div className="rounded-2xl bg-white/10 p-3">
              <p className="font-bold">Recent audit log</p>
              {(a.audit as AnyRec[]).slice(0, 20).map((e) => (
                <p key={e.id} className="text-xs text-white/80">{e.action} by @{e.by}: {e.detail} <span className="text-white/45">{new Date(e.at).toLocaleString()}</span></p>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "beta" && (
        <div className="flex flex-col gap-3">
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">🎟️ Controlled beta rollout</p>
            <p className="text-xs text-white/75">
              Current mode: <b>{a.beta?.mode ?? "…"}</b> · {a.beta?.version ?? ""} ·
              {" "}{a.beta?.onlineNow ?? 0} online · {a.beta?.registeredAccounts ?? 0} accounts.
              Public registration opens only when the Super Admin switches it here.
            </p>
            {can("beta_manage") ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button aria-label="Set beta registration to invite only" className={smallBtn}
                  onClick={() => void act({ action: "beta_set_mode", betaMode: "invite" })}>✉️ Invite-only</button>
                <ConfirmBtn label="🌍 Open public beta" ariaLabel="Open public beta registration"
                  onConfirm={() => void act({ action: "beta_set_mode", betaMode: "open", confirm: "CONFIRM" })} />
                <button aria-label="Close beta registration" className={smallBtn}
                  onClick={() => void act({ action: "beta_set_mode", betaMode: "closed" })}>🔒 Close registration</button>
              </div>
            ) : <p className="mt-1 text-xs text-white/55">Only the Super Admin changes the beta mode or invites.</p>}
          </div>
          {can("beta_manage") && (
            <div className="rounded-2xl bg-white/10 p-3">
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
            <div className="rounded-2xl bg-white/10 p-3">
              <p className="font-bold">📣 Maintenance / beta announcement</p>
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
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-bold">🎫 Support & bug tickets ({a.beta?.openTickets ?? 0} open)</p>
            {!can("tickets_manage") && <p className="text-xs text-white/55">Your role cannot reply to tickets.</p>}
            {(a.beta?.tickets ?? []).map((t: AnyRec) => (
              <div key={t.id} className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs">
                <p className="text-sm font-semibold">
                  {t.kind === "bug" ? "🐞" : "💬"} #{t.id} {t.title}{" "}
                  <span className="text-amber-200">{t.status.replace(/_/g, " ")}</span>
                </p>
                <p className="text-white/65">by {t.account} · {t.category} · {new Date(t.createdAt).toLocaleString()}</p>
                {t.detail && <p className="mt-0.5 text-white/85">{t.detail}</p>}
                {t.staffReply && <p className="mt-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-emerald-100">🛠️ {t.staffReply}</p>}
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
          <div className="rounded-2xl bg-white/10 p-3 text-xs leading-relaxed text-white/80">
            <p className="text-sm font-bold text-white">💳 Payment readiness (not activated)</p>
            <p>Provider: {a.beta?.paymentReadiness?.provider ?? "none"}</p>
            <p>{a.beta?.paymentReadiness?.model}</p>
            <p>{a.beta?.paymentReadiness?.candidates}</p>
            <p>{a.beta?.paymentReadiness?.revenue}</p>
          </div>
        </div>
      )}

      {tab === "exports" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="DAU / WAU / MAU" value={`${a.analytics?.dau ?? 0} / ${a.analytics?.wau ?? 0} / ${a.analytics?.mau ?? 0}`} />
            <Stat label="Retention (7d)" value={a.analytics?.retention7dPct === null || a.analytics?.retention7dPct === undefined ? "—" : `${a.analytics.retention7dPct}%`} sub={`cohort ${a.analytics?.retentionCohort ?? 0}`} />
            <Stat label="Cosmetic sales" value={`${a.analytics?.cosmeticPurchases ?? 0}`} sub={`${(a.analytics?.cosmeticSalesGold ?? 0).toLocaleString()} SNOW GOLD`} />
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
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
                ["daily_players", "📅 Daily players", "overview"], ["weekly_activity", "📈 Weekly activity", "overview"],
                ["monthly_economy", "🪙 Monthly economy", "economy_view"], ["events", "🎄 Events", "events_manage"],
                ["marketplace", "🛒 Marketplace", "economy_view"], ["security", "🔐 Security", "security_view"],
                ["revenue", "💵 Verified revenue", "sponsors_manage"], ["sponsors", "🤝 Sponsors", "sponsors_manage"],
                ["players", "👥 Players", "overview"], ["ledger", "📒 Ledger", "economy_view"],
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

function SupportSection({ state, run }: PanelProps) {
  const [kind, setKind] = useState<"bug" | "support">("bug");
  const [category, setCategory] = useState("gameplay");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [error, setError] = useState("");
  const tickets = state.phase8?.myTickets ?? [];
  const inputCls = "mt-1 w-full rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40";
  return (
    <div className="rounded-2xl bg-white/10 p-3">
      <h3 className="font-serif font-bold">🎫 Bug reports & player support</h3>
      <p className="mt-1 text-sm text-white/75">
        Found a bug or need help? Staff reply here. Never share your password or recovery code in a ticket.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-1.5" role="group" aria-label="Ticket type">
        {([["bug", "🐞 Bug report"], ["support", "💬 Support"]] as const).map(([k, label]) => (
          <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}
            className={`rounded-full py-2 text-sm font-bold ${kind === k ? "bg-[#d63a2f]" : "bg-white/10"}`}>{label}</button>
        ))}
      </div>
      <label className="mt-3 block text-sm font-semibold" htmlFor="ticket-category">Category</label>
      <select id="ticket-category" value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
        <option value="gameplay">Gameplay</option>
        <option value="account">Account</option>
        <option value="economy">SNOW GOLD / marketplace</option>
        <option value="multiplayer">Multiplayer / chat</option>
        <option value="technical">Technical / loading</option>
        <option value="other">Other</option>
      </select>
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
            category: category as "gameplay" | "account" | "economy" | "multiplayer" | "technical" | "other",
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
                {t.kind === "bug" ? "🐞" : "💬"} #{t.id} {t.title}{" "}
                <span className="text-xs font-bold text-amber-200">{t.status.replace(/_/g, " ")}</span>
              </p>
              {t.detail && <p className="text-white/70">{t.detail}</p>}
              {t.staffReply && <p className="mt-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-emerald-100">🛠️ Staff: {t.staffReply}</p>}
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

function MorePanel(props: PanelProps) {
  const { ch, run, setPanel, snowOn, setSnowOn, soundOn, setSoundOn } = props;
  const quality = props.quality ?? "balanced";
  const [outfit, setOutfit] = useState(ch.outfit);
  const [hair, setHair] = useState(ch.hair);
  const [pet, setPet] = useState(ch.pet);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {([["skills", "📊 Skills"], ["leaders", "🏆 Leaderboards"], ["map", "🗺️ World Map"],
          ["workshop", "🚂 Workshop"], ["arena", "☃️ Arena"],
          ...(isStaff(props.state.account?.role) ? [["admin", "🛠️ Admin"] as [Panel, string]] : [])] as [Panel, string][]).map(([p, label]) => (
          <button key={label} onClick={() => setPanel(p)} className="rounded-2xl bg-white/10 py-3 font-bold">{label}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <button aria-pressed={snowOn} onClick={() => setSnowOn(!snowOn)} className="flex-1 rounded-full bg-white/10 py-2.5 font-bold">
          ❄️ Snow {snowOn ? "on" : "off"}
        </button>
        <button aria-pressed={soundOn} onClick={() => setSoundOn(!soundOn)} className="flex-1 rounded-full bg-white/10 py-2.5 font-bold">
          🔊 Sound {soundOn ? "on" : "off"}
        </button>
      </div>
      <div className="rounded-2xl bg-white/10 p-3">
        <h3 className="font-serif font-bold">✦ Graphics quality</h3>
        <p className="mt-1 text-sm text-white/75">
          High adds denser snowfall, aurora ribbons, magical glow and finer terrain detail.
          Low keeps the kingdom smooth on older phones. Your choice is saved on this device.
        </p>
        <div className="mt-2 grid grid-cols-3 gap-1.5" role="group" aria-label="Graphics quality">
          {([["high", "✦ High"], ["balanced", "Balanced"], ["low", "Low · smooth"]] as [GraphicsQuality, string][]).map(([q, label]) => (
            <button key={q} type="button" aria-pressed={quality === q} aria-label={`Graphics quality ${label}`}
              onClick={() => props.setQuality?.(q)}
              className={`rounded-full py-2.5 text-sm font-bold ${quality === q ? "ck-btn-primary" : "bg-white/10"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <ProfileSection {...props} />
      <SupportSection {...props} />
      <StatusCard state={props.state} />
      <LegalSections />
      <div className="rounded-2xl bg-white/10 p-3">
        <h3 className="font-serif font-bold">🏅 Event badges ({ch.badges.length}/{props.state.catalog.badges.length})</h3>
        <div className="mt-1.5 flex flex-col gap-1">
          {props.state.catalog.badges.map((b) => (
            <p key={b.id} className={`text-sm ${ch.badges.includes(b.id) ? "text-amber-200" : "text-white/45"}`}>
              {b.icon} {b.name} — {b.desc}{ch.badges.includes(b.id) ? " ✓" : ""}
            </p>
          ))}
        </div>
        <p className="mt-2 text-sm text-white/75">
          🎀 Cosmetics owned: {ch.cosmetics.length}
          {Object.keys(ch.equippedCosmetics).length > 0
            ? ` · equipped: ${Object.values(ch.equippedCosmetics).map((id) => props.state.catalog.cosmetics.find((c) => c.id === id)?.name ?? id).join(", ")}`
            : ""} — manage in 🛒 Shop → Cosmetics.
        </p>
      </div>
      <div className="rounded-2xl bg-white/10 p-3">
        <h3 className="font-serif font-bold">Change your look</h3>
        <p className="mt-2 text-sm font-semibold">Outfit</p>
        <div className="mt-1 flex gap-2">
          {Object.entries(OUTFITS).map(([k, color]) => (
            <button key={k} aria-label={`Outfit ${k}`} aria-pressed={outfit === k} onClick={() => setOutfit(k)}
              className={`h-9 w-9 rounded-full border-4 ${outfit === k ? "border-amber-300" : "border-white/20"}`} style={{ background: color }} />
          ))}
        </div>
        <p className="mt-3 text-sm font-semibold">Hair</p>
        <div className="mt-1 flex gap-2">
          {Object.entries(HAIRS).map(([k, color]) => (
            <button key={k} aria-label={`Hair ${k}`} aria-pressed={hair === k} onClick={() => setHair(k)}
              className={`h-9 w-9 rounded-full border-4 ${hair === k ? "border-amber-300" : "border-white/20"}`} style={{ background: color }} />
          ))}
        </div>
        <p className="mt-3 text-sm font-semibold">Pet</p>
        <div className="mt-1 flex gap-2">
          {Object.entries(PETS).map(([k, icon]) => (
            <button key={k} aria-label={`Pet ${k}`} aria-pressed={pet === k} onClick={() => setPet(k)}
              className={`rounded-2xl px-2.5 py-1.5 text-xl ${pet === k ? "bg-amber-400/30 ring-2 ring-amber-300" : "bg-white/10"}`}>
              <span aria-hidden>{icon}</span>
            </button>
          ))}
        </div>
        <button className="mt-3 w-full rounded-full bg-[#d63a2f] py-2.5 font-bold"
          onClick={() => void run(api.updateAppearance({ outfit, hair, pet }))}>Save look</button>
      </div>
      <div className="rounded-2xl bg-white/10 p-3 text-sm leading-relaxed text-white/85">
        <h3 className="font-serif text-base font-bold text-white">How to play</h3>
        <p>👆 Tap a tile to walk. Tap trees, ponds, veins and presents to gather. Tap monsters to battle, and characters to talk. WASD / arrow keys work too.</p>
        <p className="mt-1.5">🌲 Forest → wood &amp; presents · ⛏️ Mines (Lv 12) → five depths of crystals &amp; gems · 🔨 Workshop → toys, gifts, bench upgrades, cooperative projects &amp; deliveries · ❄️ Ice Kingdom (Lv 20) → fortress, dungeon &amp; elite monsters · ☃️ Arena → matchmade snowball duels, time trials, skill contests &amp; co-op bosses. Open 🗺️ World Map for districts, locked areas and quest locations.</p>
        <p className="mt-1.5">🪙 SNOW GOLD is an in-game coin only — never cash, crypto, loot boxes or pay-to-win. Optional BNB Chain / Base collectibles may come later; the game never requires a wallet.</p>
        <p className="mt-1.5">👥 Multiplayer is live: see real heroes move in the same world, global/local/guild/party/private chat, friends, parties, guilds and the cooperative Ice Dragon in the Arena. Open 👥 People to get started. No fake players are ever shown — the online count is real.</p>
      </div>
    </div>
  );
}


function ProfileSection({ state, ch, run }: PanelProps) {
  const account = state.account;
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputCls = "mt-1 w-full rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 placeholder:text-white/40";
  if (!account) return null;
  const totalLevel = SKILLS.reduce((sum, k) => sum + levelForXp(ch.skills[k] ?? 0), 0);
  return (
    <div className="rounded-2xl bg-white/10 p-3">
      <h3 className="font-serif font-bold">👤 Player profile</h3>
      <p className="mt-1 text-sm text-white/80">
        @{account.username} · {account.role} · hero {ch.name} (total Lv {totalLevel})<br />
        Joined {new Date(account.createdAt).toLocaleDateString()} · {account.sessionCount} active session(s)
        {account.lastLoginAt ? ` · last login ${new Date(account.lastLoginAt).toLocaleString()}` : ""}
      </p>
      <button className="mt-3 w-full rounded-full bg-[#d63a2f] py-2.5 font-bold"
        onClick={() => { setSessionToken(null); void run(api.logout({})); }}>
        🚪 Log out (hero stays saved)
      </button>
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
        <button className={smallBtn} onClick={() => { setSessionToken(null); void run(api.accountAction({ action: "logout_all" })); }}>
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
              onClick={() => { setSessionToken(null); void run(api.accountAction({ action: "delete_account", currentPassword })); }}>
              Yes, delete account + hero
            </button>
            <button className={smallBtn} onClick={() => setConfirmDelete(false)}>Keep my account</button>
          </div>
        )}
      </div>
    </div>
  );
}
