// Christmas Kingdom: Eternal Winter — Premium Phase 1 world renderer.
// Fully procedural Canvas 2.5D isometric art (no external assets): aurora
// skies, day/night + weather cycles, textured terrain on a floating-island
// diorama, detailed buildings, animated heroes/NPCs/monsters/pets/mounts,
// combat lunges, slash effects, hit reactions, floating damage numbers and
// boss breath effects. Gameplay is untouched: click-to-move mapping, tile
// coordinates and interactions are exactly as before; this file only draws.
import { useEffect, useRef } from "react";
import type { CharState, GameState } from "./types";
import { HAIRS, OUTFITS, levelForXp } from "./types";

export type GraphicsQuality = "high" | "balanced" | "low";

interface Props {
  state: GameState;
  character: CharState;
  target: { x: number; y: number };
  snowOn: boolean;
  quality?: GraphicsQuality;
  bossFx?: { world: string; hp: number; maxHp: number; name: string } | null;
  onTileClick: (x: number, y: number) => void;
  onArrive: () => void;
}

const tileW = (w: number) => Math.max(54, Math.min(92, w / 15));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hash(x: number, y: number, salt: number) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) | 0;
  h = (h ^ (h >> 13)) | 0;
  return ((h * 1274126177) >>> 0) / 4294967295;
}
function rgb(color: string): [number, number, number] {
  if (color.startsWith("rgb")) {
    const parts = color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
  }
  const n = parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number) {
  const A = rgb(a), B = rgb(b);
  return `rgb(${Math.round(lerp(A[0], B[0], t))},${Math.round(lerp(A[1], B[1], t))},${Math.round(lerp(A[2], B[2], t))})`;
}
function rgba(hex: string, alpha: number) {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

interface Theme {
  skyTop: string; skyMid: string; skyLow: string;
  groundA: string; groundB: string; path: string; cliff: string; cliffDark: string;
  accent: string; aurora: [string, string, string]; pine: string; pineDark: string;
  water: string; fog: string;
}
const THEMES: Record<string, Theme> = {
  village: { skyTop: "#071a33", skyMid: "#0d3350", skyLow: "#1d5c5a", groundA: "#eef6ff", groundB: "#d9eafb", path: "#c9b18c", cliff: "#7fa8c9", cliffDark: "#4a6f92", accent: "#f2b63c", aurora: ["#34d399", "#22d3ee", "#a78bfa"], pine: "#166534", pineDark: "#0b3d24", water: "#7dd3fc", fog: "#bfe3f7" },
  forest: { skyTop: "#041f1c", skyMid: "#0a3a30", skyLow: "#14532d", groundA: "#e9f8ef", groundB: "#cdeeda", path: "#b7a37e", cliff: "#6d9a86", cliffDark: "#3f6655", accent: "#6ee7b7", aurora: ["#4ade80", "#2dd4bf", "#818cf8"], pine: "#14532d", pineDark: "#082f1c", water: "#67e8f9", fog: "#a7f3d0" },
  mines: { skyTop: "#0a0f24", skyMid: "#16213f", skyLow: "#27355c", groundA: "#e6ebf7", groundB: "#c3cfe8", path: "#8d93a8", cliff: "#5b6b8c", cliffDark: "#333f5c", accent: "#a5f3fc", aurora: ["#67e8f9", "#818cf8", "#e879f9"], pine: "#1e3a4c", pineDark: "#10222e", water: "#93c5fd", fog: "#c7d2fe" },
  workshop: { skyTop: "#241126", skyMid: "#4a1f2e", skyLow: "#7c3f21", groundA: "#fff6e6", groundB: "#ffe7c2", path: "#c0392b", cliff: "#a87a5a", cliffDark: "#6e4a33", accent: "#fbbf24", aurora: ["#fbbf24", "#f472b6", "#34d399"], pine: "#166534", pineDark: "#0b3d24", water: "#fda4af", fog: "#fde68a" },
  ice: { skyTop: "#06182e", skyMid: "#0e2f52", skyLow: "#1e5a7a", groundA: "#eaf7ff", groundB: "#c2e4f9", path: "#a8d4f0", cliff: "#8fc3e8", cliffDark: "#4f83ad", accent: "#7dd3fc", aurora: ["#22d3ee", "#34d399", "#c084fc"], pine: "#155e63", pineDark: "#0a363b", water: "#38bdf8", fog: "#bae6fd" },
  arena: { skyTop: "#160a2e", skyMid: "#2c1450", skyLow: "#4c1d6e", groundA: "#f6efff", groundB: "#e0d0fb", path: "#c4a8e8", cliff: "#8b76b8", cliffDark: "#55457a", accent: "#f0abfc", aurora: ["#e879f9", "#818cf8", "#22d3ee"], pine: "#2e1065", pineDark: "#1b083e", water: "#c084fc", fog: "#e9d5ff" },
  // Kingdom 2.0 worlds
  frostfall_capital: { skyTop: "#1a1408", skyMid: "#3d2c10", skyLow: "#6e4f1c", groundA: "#fdf6e3", groundB: "#f0dfae", path: "#b91c1c", cliff: "#a8895a", cliffDark: "#6e5636", accent: "#f2b63c", aurora: ["#fbbf24", "#f472b6", "#38bdf8"], pine: "#166534", pineDark: "#0b3d24", water: "#7dd3fc", fog: "#fde68a" },
  enchanted_forest: { skyTop: "#02180f", skyMid: "#06382a", skyLow: "#0f5c3a", groundA: "#eafff2", groundB: "#bdeecb", path: "#8a6d3b", cliff: "#4d8a68", cliffDark: "#2c5c42", accent: "#fde68a", aurora: ["#4ade80", "#fde68a", "#2dd4bf"], pine: "#0f5132", pineDark: "#062e1c", water: "#5eead4", fog: "#bbf7d0" },
  aurora_highlands: { skyTop: "#050a2e", skyMid: "#12245e", skyLow: "#1e4a7a", groundA: "#eef2ff", groundB: "#c3d2fb", path: "#93a5c9", cliff: "#6b7fae", cliffDark: "#3d4c74", accent: "#34d399", aurora: ["#34d399", "#22d3ee", "#e879f9"], pine: "#134e4a", pineDark: "#082f2c", water: "#67e8f9", fog: "#bfdbfe" },
  crystal_caverns: { skyTop: "#120826", skyMid: "#2a1450", skyLow: "#43247a", groundA: "#f3e8ff", groundB: "#ddc2fb", path: "#a78bfa", cliff: "#7c5cb8", cliffDark: "#4a3474", accent: "#e879f9", aurora: ["#e879f9", "#818cf8", "#22d3ee"], pine: "#3b1470", pineDark: "#220a44", water: "#c084fc", fog: "#e9d5ff" },
  ancient_snow_temple: { skyTop: "#1c1206", skyMid: "#42300f", skyLow: "#7a5a1e", groundA: "#fff7e6", groundB: "#ffe3ae", path: "#c9a86a", cliff: "#a8895a", cliffDark: "#6e5636", accent: "#fbbf24", aurora: ["#fbbf24", "#f472b6", "#a78bfa"], pine: "#365314", pineDark: "#1a2e08", water: "#fcd34d", fog: "#fde68a" },
  winterfall_citadel: { skyTop: "#1c0606", skyMid: "#451010", skyLow: "#7a1e1e", groundA: "#fff0f0", groundB: "#f5c6c6", path: "#8a8f98", cliff: "#7a6a6a", cliffDark: "#4a3d3d", accent: "#ef4444", aurora: ["#ef4444", "#f97316", "#a78bfa"], pine: "#3f3f46", pineDark: "#1c1c21", water: "#fca5a5", fog: "#fecaca" },
  frozen_dragon_sanctuary: { skyTop: "#041a2e", skyMid: "#0a3452", skyLow: "#14607a", groundA: "#e8f8ff", groundB: "#b5e3f9", path: "#8fc3e8", cliff: "#5b8ab0", cliffDark: "#33546e", accent: "#38bdf8", aurora: ["#38bdf8", "#34d399", "#818cf8"], pine: "#0f4c5c", pineDark: "#072e38", water: "#0ea5e9", fog: "#bae6fd" },
  celestial_ice_palace: { skyTop: "#060d2e", skyMid: "#14245e", skyLow: "#2a4a8a", groundA: "#f0f7ff", groundB: "#c9defb", path: "#d6b25e", cliff: "#7a94c4", cliffDark: "#46587e", accent: "#ffe9a8", aurora: ["#ffe9a8", "#7dd3fc", "#e879f9"], pine: "#1e3a5f", pineDark: "#0f1f38", water: "#93c5fd", fog: "#dbeafe" },
};
const QUALITY = {
  high: { snow: 240, ambient: 90, dpr: 2, glow: true, detail: 2, aurora: 3 },
  balanced: { snow: 130, ambient: 45, dpr: 1.5, glow: true, detail: 1, aurora: 2 },
  low: { snow: 45, ambient: 12, dpr: 1, glow: false, detail: 0, aurora: 1 },
} as const;

type Ctx2D = CanvasRenderingContext2D;
function poly(c: Ctx2D, pts: [number, number][], fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
  c.closePath(); c.fill();
}
function circ(c: Ctx2D, x: number, y: number, r: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}
function ell(c: Ctx2D, x: number, y: number, rx: number, ry: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
}
function glowPool(c: Ctx2D, x: number, y: number, r: number, color: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  c.fillStyle = g;
  c.beginPath(); c.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI * 2); c.fill();
}
function softShadow(c: Ctx2D, x: number, y: number, r: number, alpha = 0.28) {
  ell(c, x + r * 0.18, y + 4, r, r * 0.38, `rgba(23,48,80,${alpha})`);
  ell(c, x + r * 0.1, y + 3, r * 0.62, r * 0.24, `rgba(23,48,80,${alpha * 0.8})`);
}
function label(c: Ctx2D, text: string, x: number, y: number, color: string, gold = false) {
  c.font = "700 11px system-ui, sans-serif";
  c.textAlign = "center";
  const w = c.measureText(text).width + 14;
  const g = c.createLinearGradient(x, y - 11, x, y + 6);
  g.addColorStop(0, "rgba(10,42,38,0.82)");
  g.addColorStop(1, "rgba(6,24,30,0.82)");
  c.fillStyle = g;
  c.beginPath(); c.roundRect(x - w / 2, y - 11, w, 17, 8); c.fill();
  c.strokeStyle = gold ? "rgba(242,182,60,0.85)" : "rgba(255,255,255,0.22)";
  c.lineWidth = 1; c.stroke();
  c.fillStyle = color;
  c.fillText(text, x, y + 1.5);
}
function hpBar(c: Ctx2D, x: number, y: number, w: number, frac: number, color: string) {
  c.fillStyle = "rgba(4,16,24,0.72)";
  c.beginPath(); c.roundRect(x - w / 2 - 1, y - 1, w + 2, 8, 4); c.fill();
  c.strokeStyle = "rgba(242,182,60,0.55)"; c.stroke();
  const fw = Math.max(0, w * clamp(frac, 0, 1));
  if (fw > 0) {
    const g = c.createLinearGradient(x - w / 2, y, x - w / 2 + fw, y);
    g.addColorStop(0, color); g.addColorStop(1, mix(color.startsWith("#") ? color : "#e11d48", "#ffffff", 0.35));
    c.fillStyle = g;
    c.beginPath(); c.roundRect(x - w / 2, y, fw, 6, 3); c.fill();
    c.fillStyle = "rgba(255,255,255,0.35)";
    c.fillRect(x - w / 2 + 1, y + 1, Math.max(0, fw - 2), 2);
  }
}

interface Floater { x: number; y: number; text: string; color: string; born: number; big: boolean }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number; color: string; grav: number }
interface Ring { x: number; y: number; born: number; color: string; maxR: number }

export function WorldCanvas({ state, character, target, snowOn, quality = "balanced", bossFx = null, onTileClick, onArrive }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const posRef = useRef({ x: character.x, y: character.y });
  const camRef = useRef({ x: character.x, y: character.y, camX: 0, camY: 0, TW: 64, TH: 32 });
  const targetRef = useRef(target);
  const arrivedRef = useRef(true);
  const propsRef = useRef({ state, character, snowOn, quality, bossFx });
  propsRef.current = { state, character, snowOn, quality, bossFx };
  const arriveRef = useRef(onArrive);
  arriveRef.current = onArrive;
  const otherPosRef = useRef(new Map<string, { x: number; y: number; phase: number; facing: number }>());
  const petPosRef = useRef({ x: character.x + 0.6, y: character.y + 0.4 });
  const facingRef = useRef(1);
  const walkPhaseRef = useRef(0);

  useEffect(() => {
    if (target.x !== targetRef.current.x || target.y !== targetRef.current.y) {
      targetRef.current = target;
      arrivedRef.current = false;
    }
  }, [target]);

  const worldRef = useRef(character.world);
  const fadeStartRef = useRef(0);
  useEffect(() => {
    if (worldRef.current !== character.world) {
      worldRef.current = character.world;
      fadeStartRef.current = performance.now();
      posRef.current = { x: character.x, y: character.y };
      camRef.current.x = character.x; camRef.current.y = character.y;
      petPosRef.current = { x: character.x + 0.6, y: character.y + 0.4 };
      targetRef.current = { x: character.x, y: character.y };
      arrivedRef.current = true;
    }
  }, [character.world, character.x, character.y]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    const flakes = Array.from({ length: 240 }, () => ({
      x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 2.6,
      s: 0.015 + Math.random() * 0.05, drift: Math.random() * Math.PI * 2, depth: Math.random(),
    }));
    const ambient = Array.from({ length: 90 }, () => ({
      x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 1.8,
      vx: (Math.random() - 0.5) * 0.008, vy: -0.004 - Math.random() * 0.01, ph: Math.random() * Math.PI * 2,
    }));
    const floaters: Floater[] = [];
    const particles: Particle[] = [];
    const rings: Ring[] = [];
    const footprints: { x: number; y: number; born: number; side: number }[] = [];
    let lastFoot = 0;
    const prev = { battleHp: -1, battleId: "", hp: -1, gold: -1, xp: -1, level: -1, counters: -1, bossHp: -1, world: "" };
    const anim = { playerAtk: -9999, monsterHit: -9999, monsterAtk: -9999, playerHit: -9999, lastBreath: 0 };
    let snowIntensity = 0.6, mistIntensity = 0.3;

    const burst = (x: number, y: number, colors: string[], n: number, speed = 90, size = 3) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.9);
        particles.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
          life: 0, maxLife: 450 + Math.random() * 550, size: 1 + Math.random() * size,
          color: colors[i % colors.length] ?? "#ffffff", grav: 190,
        });
      }
      if (particles.length > 420) particles.splice(0, particles.length - 420);
    };
    const floater = (x: number, y: number, text: string, color: string, big = false, now = performance.now()) => {
      floaters.push({ x: x + (Math.random() - 0.5) * 18, y, text, color, born: now, big });
      if (floaters.length > 14) floaters.shift();
    };

    const draw = (now: number) => {
      const dt = clamp((now - last) / 1000, 0.001, 0.05);
      last = now;
      // Performance: skip rendering entirely while the tab/app is hidden.
      if (typeof document !== "undefined" && document.hidden) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const parent = canvas.parentElement;
      if (parent) {
        const w = parent.clientWidth, h = parent.clientHeight;
        const q = QUALITY[propsRef.current.quality];
        const dpr = Math.min(q.dpr, window.devicePixelRatio || 1);
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
          canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        render(ctx, w, h, now, dt);
      }
      raf = requestAnimationFrame(draw);
    };

    const render = (c: Ctx2D, W: number, H: number, now: number, dt: number) => {
      const TW = tileW(W), TH = TW / 2;
      const { state: st, character: ch, snowOn: snow, quality: qName, bossFx: boss } = propsRef.current;
      const q = QUALITY[qName];
      const cat = st.catalog;
      const world = cat.worlds.find((w) => w.id === ch.world) ?? cat.worlds[0];
      if (!world) return;
      const theme = THEMES[world.id] ?? THEMES.village!;

      // ---- movement (frame-rate independent, walk/run) ----
      const pos = posRef.current, tgt = targetRef.current;
      const dx = tgt.x - pos.x, dy = tgt.y - pos.y;
      const dist = Math.hypot(dx, dy);
      const moving = dist > 0.04;
      const running = dist > 3;
      if (moving) {
        const speed = running ? 4.4 : 3.1;
        const step = Math.min(dist, speed * dt);
        pos.x += (dx / dist) * step;
        pos.y += (dy / dist) * step;
        walkPhaseRef.current += dt * (running ? 13 : 9.5);
        const screenDx = (dx - dy);
        if (Math.abs(screenDx) > 0.15) facingRef.current = screenDx > 0 ? 1 : -1;
        if (now - lastFoot > (running ? 150 : 230)) {
          lastFoot = now;
          footprints.push({ x: pos.x, y: pos.y, born: now, side: footprints.length % 2 ? 1 : -1 });
          if (footprints.length > 26) footprints.shift();
          if (q.detail > 0) burst(0, 0, ["#ffffff"], 0); // no-op keep array warm
        }
      } else if (!arrivedRef.current) {
        arrivedRef.current = true;
        arriveRef.current();
      }
      // smooth camera with lookahead
      const lookX = moving ? (dx / (dist || 1)) * 0.55 : 0;
      const lookY = moving ? (dy / (dist || 1)) * 0.55 : 0;
      const cam = camRef.current;
      const camLerp = 1 - Math.pow(0.0018, dt);
      cam.x = lerp(cam.x, pos.x + lookX, camLerp);
      cam.y = lerp(cam.y, pos.y + lookY, camLerp);
      const camX = W / 2 - ((cam.x - cam.y) * TW) / 2;
      const camY = H / 2 - ((cam.x + cam.y) * TH) / 2 - 6;
      cam.camX = camX; cam.camY = camY; cam.TW = TW; cam.TH = TH;
      const iso = (x: number, y: number) => ({
        sx: camX + ((x - y) * TW) / 2,
        sy: camY + ((x + y) * TH) / 2,
      });

      // ---- day/night (12-minute cycle, starts at aurora night) ----
      const cycle = ((now / 1000) / 720 + 0.78) % 1;
      const sunAngle = cycle * Math.PI * 2;
      const daylight = clamp(0.5 + Math.sin(sunAngle - Math.PI / 2) * 0.85, 0, 1);
      const dusk = clamp(1 - Math.abs(daylight - 0.42) * 3.2, 0, 1);
      const night = 1 - daylight;
      // ---- weather rotation: aurora clear / snowfall / blizzard / mist ----
      const weatherIdx = Math.floor(now / 90000) % 4;
      // Kingdom 2.0 per-world weather bias (caverns: no snow; enchanted
      // forest: misty; highlands/palace: aurora-clear).
      const snowBias = world.id === "crystal_caverns" ? 0
        : world.id === "aurora_highlands" || world.id === "celestial_ice_palace" ? 0.45
        : world.id === "frozen_dragon_sanctuary" ? 1.15 : 1;
      const mistBias = world.id === "enchanted_forest" || world.id === "crystal_caverns" ? 1.5
        : world.id === "aurora_highlands" ? 0.5 : 1;
      const targetSnow = (!snow ? 0 : weatherIdx === 0 ? 0.25 : weatherIdx === 1 ? 0.65 : weatherIdx === 2 ? 1 : 0.4) * snowBias;
      const targetMist = Math.min(1, (weatherIdx === 3 ? 0.85 : weatherIdx === 2 ? 0.45 : 0.22) * mistBias);
      snowIntensity = lerp(snowIntensity, targetSnow, dt * 0.25);
      mistIntensity = lerp(mistIntensity, targetMist, dt * 0.25);

      // ---- sky ----
      const sky = c.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, mix(theme.skyTop, "#7db8e8", daylight * 0.55));
      sky.addColorStop(0.45, mix(theme.skyMid, "#a8d4f0", daylight * 0.5));
      sky.addColorStop(0.78, mix(theme.skyLow, "#f7c98b", dusk * 0.45 + daylight * 0.18));
      sky.addColorStop(1, mix(theme.skyLow, "#ffffff", 0.12));
      c.fillStyle = sky;
      c.fillRect(0, 0, W, H);

      // stars
      if (night > 0.25) {
        for (let i = 0; i < 90; i++) {
          const sx = hash(i, 3, 7) * W, sy = hash(i, 9, 11) * H * 0.42;
          c.globalAlpha = night * (0.25 + 0.7 * Math.abs(Math.sin(now / 800 + i * 1.3)));
          c.fillStyle = i % 7 === 0 ? "#ffe9a8" : "#ffffff";
          const r = hash(i, 5, 2) > 0.92 ? 2 : 1.2;
          c.fillRect(sx, sy, r, r);
        }
        c.globalAlpha = 1;
      }
      // aurora ribbons
      if (night > 0.2) {
        c.save();
        c.globalCompositeOperation = "lighter";
        for (let band = 0; band < q.aurora; band++) {
          const baseY = H * (0.06 + band * 0.055);
          const amp = 16 + band * 9;
          const grad = c.createLinearGradient(0, baseY - 30, 0, baseY + 90);
          grad.addColorStop(0, rgba(theme.aurora[band % 3]!, 0));
          grad.addColorStop(0.35, rgba(theme.aurora[band % 3]!, 0.20 * night));
          grad.addColorStop(0.75, rgba(theme.aurora[(band + 1) % 3]!, 0.10 * night));
          grad.addColorStop(1, rgba(theme.aurora[(band + 1) % 3]!, 0));
          c.fillStyle = grad;
          c.beginPath();
          c.moveTo(-20, baseY + Math.sin(now / 4200 + band) * amp);
          for (let x = 0; x <= W + 40; x += 40) {
            c.lineTo(x, baseY + Math.sin(x / 190 + now / 3600 + band * 1.7) * amp + Math.sin(x / 61 - now / 2100) * 5);
          }
          for (let x = W + 40; x >= -20; x -= 40) {
            c.lineTo(x, baseY + 74 + band * 16 + Math.sin(x / 210 + now / 3900 + band) * amp * 0.8);
          }
          c.closePath(); c.fill();
        }
        c.restore();
      }
      // moon / sun
      const moonX = W * (0.16 + cycle * 0.68), moonY = H * 0.16 - Math.sin(cycle * Math.PI) * H * 0.07;
      if (q.glow) glowPool(c, moonX, moonY, 90, night > 0.5 ? "#fef3c7" : "#fde68a", 0.30);
      circ(c, moonX, moonY, 21, mix("#fff7d6", "#fff2b0", daylight));
      if (night > 0.4) {
        circ(c, moonX - 7, moonY - 4, 4, "rgba(203,213,225,0.55)");
        circ(c, moonX + 6, moonY + 7, 3, "rgba(203,213,225,0.45)");
        circ(c, moonX + 9, moonY - 8, 2.4, "rgba(203,213,225,0.4)");
      }

      // ---- parallax mountains + pine silhouettes ----
      const par = (cam.x - cam.y) * 4;
      drawMountains(c, W, H, par * 0.35, H * 0.40, mix(theme.skyMid, "#ffffff", 0.16 + daylight * 0.2), 0.55, 3);
      drawMountains(c, W, H, par * 0.7, H * 0.46, mix(theme.pineDark, "#0a2436", 0.35), 0.8, 8);
      c.fillStyle = rgba(theme.pineDark, 0.85);
      for (let i = 0; i < 22; i++) {
        const tx = ((i / 22) * (W + 120) - 60 - par * 1.1 % 60 + W + 120) % (W + 120) - 60;
        const th = 34 + hash(i, 2, 5) * 52;
        const base = H * 0.475;
        poly(c, [[tx, base - th], [tx - th * 0.34, base], [tx + th * 0.34, base]], rgba(theme.pineDark, 0.85));
        poly(c, [[tx, base - th], [tx - th * 0.13, base - th * 0.72], [tx + th * 0.13, base - th * 0.72]], "rgba(255,255,255,0.5)");
      }
      // mist band behind island
      if (mistIntensity > 0.05) {
        for (let i = 0; i < 3; i++) {
          const my = H * (0.44 + i * 0.05) + Math.sin(now / 5200 + i * 2) * 6;
          const g = c.createLinearGradient(0, my - 16, 0, my + 16);
          g.addColorStop(0, rgba(theme.fog, 0));
          g.addColorStop(0.5, rgba(theme.fog, 0.16 * mistIntensity));
          g.addColorStop(1, rgba(theme.fog, 0));
          c.fillStyle = g;
          c.fillRect(0, my - 16, W, 32);
        }
      }

      // ---- island shadow + cliff sides (2.5D diorama) ----
      const center = iso(6.5, 6.5);
      ell(c, center.sx, center.sy + TH * 7.4, TW * 5.6, TH * 1.15, "rgba(3,18,32,0.42)");
      const cliffH = TW * 0.62;
      for (let x = 0; x < 14; x++) {
        const a = iso(x - 0.5, 13.5), b = iso(x + 0.5, 13.5);
        const jag = hash(x, 13, 4) * 10;
        poly(c, [[a.sx, a.sy], [b.sx, b.sy], [b.sx, b.sy + cliffH - jag], [a.sx, a.sy + cliffH - hash(x, 13, 9) * 10]],
          mix(theme.cliff, theme.cliffDark, 0.25 + hash(x, 1, 3) * 0.4));
        poly(c, [[a.sx, a.sy + cliffH * 0.45], [b.sx, b.sy + cliffH * 0.45], [b.sx, b.sy + cliffH * 0.58], [a.sx, a.sy + cliffH * 0.58]],
          rgba(theme.cliffDark, 0.5));
        if (q.detail > 0 && hash(x, 7, 6) > 0.45) {
          const ix = (a.sx + b.sx) / 2;
          poly(c, [[ix - 4, a.sy + 2], [ix + 4, a.sy + 2], [ix, a.sy + 16 + hash(x, 3, 6) * 14]], "rgba(224,242,254,0.9)");
        }
      }
      for (let y = 0; y < 14; y++) {
        const a = iso(13.5, y - 0.5), b = iso(13.5, y + 0.5);
        const jag = hash(13, y, 4) * 10;
        poly(c, [[a.sx, a.sy], [b.sx, b.sy], [b.sx, b.sy + cliffH - jag], [a.sx, a.sy + cliffH - hash(13, y, 9) * 10]],
          mix(theme.cliffDark, theme.cliff, 0.15 + hash(y, 1, 3) * 0.3));
        if (q.detail > 0 && hash(y, 7, 6) > 0.5) {
          const ix = (a.sx + b.sx) / 2;
          poly(c, [[ix - 4, a.sy + 2], [ix + 4, a.sy + 2], [ix, a.sy + 14 + hash(y, 3, 6) * 12]], "rgba(224,242,254,0.85)");
        }
      }

      // ---- terrain tiles ----
      const zoneOf = (x: number, y: number) =>
        cat.zones.find((z) => z.world === world.id && x >= z.x1 && x <= z.x2 && y >= z.y1 && y <= z.y2);
      for (let y = 0; y < 14; y++) {
        for (let x = 0; x < 14; x++) {
          const { sx, sy } = iso(x, y);
          if (sx < -TW * 1.4 || sx > W + TW * 1.4 || sy < -TH * 3 || sy > H + TH * 3) continue;
          const r = hash(x, y, 3);
          const zone = zoneOf(x, y);
          const zoneTint = zone ? (hash(zone.id.length, zone.x1 + zone.y1, 8) - 0.5) * 0.16 : 0;
          let base = (x + y) % 2 === 0 ? theme.groundA : theme.groundB;
          base = mix(base, theme.accent, clamp(zoneTint + (r - 0.5) * 0.05, 0, 0.14));
          base = mix(base, "#f7c98b", dusk * 0.10);
          base = mix(base, "#274b73", night * 0.16);
          const isPath = isPathTile(world.id, x, y);
          const isWater = isWaterTile(world.id, x, y);
          poly(c, [[sx, sy - TH / 2], [sx + TW / 2, sy], [sx, sy + TH / 2], [sx - TW / 2, sy]],
            isWater ? mix(theme.water, "#ffffff", 0.25 + r * 0.2) : isPath ? mix(theme.path, "#ffffff", 0.18 + r * 0.22) : base);
          c.strokeStyle = isWater ? "rgba(56,150,220,0.35)" : "rgba(110,160,210,0.20)";
          c.lineWidth = 1;
          c.beginPath();
          c.moveTo(sx, sy - TH / 2); c.lineTo(sx + TW / 2, sy); c.lineTo(sx, sy + TH / 2); c.lineTo(sx - TW / 2, sy);
          c.closePath(); c.stroke();
          if (q.detail === 0) continue;
          // textured detail, deterministic per tile
          if (isWater) {
            const shimmer = 0.35 + 0.4 * Math.abs(Math.sin(now / 700 + x * 1.7 + y));
            c.strokeStyle = `rgba(255,255,255,${shimmer})`;
            c.beginPath();
            c.moveTo(sx - TW * 0.26, sy + (r - 0.5) * 8);
            c.lineTo(sx - TW * 0.05, sy - 3 + (r - 0.5) * 8);
            c.lineTo(sx + TW * 0.18, sy + 2 + (r - 0.5) * 8);
            c.stroke();
            if (r > 0.6) {
              c.strokeStyle = "rgba(255,255,255,0.55)";
              c.beginPath(); c.moveTo(sx - 8, sy + 5); c.lineTo(sx + 2, sy - 2); c.lineTo(sx + 12, sy + 4); c.stroke();
            }
          } else if (isPath) {
            if (world.id === "mines") {
              c.strokeStyle = "rgba(90,70,50,0.75)"; c.lineWidth = 2;
              c.beginPath(); c.moveTo(sx - TW * 0.3, sy - 3); c.lineTo(sx + TW * 0.3, sy + 3); c.stroke();
              c.beginPath(); c.moveTo(sx - TW * 0.3, sy + 3); c.lineTo(sx + TW * 0.3, sy + 9); c.stroke();
              c.lineWidth = 1;
            } else if (r > 0.35) {
              ell(c, sx + (r - 0.5) * 26, sy + (hash(x, y, 12) - 0.5) * 10, 7 + r * 6, 3.4, "rgba(255,255,255,0.38)");
              ell(c, sx - (r - 0.5) * 20, sy - 3, 4.5, 2.2, "rgba(120,95,70,0.30)");
            }
          } else {
            if (r > 0.78) ell(c, sx + (r - 0.85) * 90, sy + 3, 11, 4, "rgba(255,255,255,0.55)"); // snow drift
            if (r > 0.9 && q.detail > 1) {
              c.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.abs(Math.sin(now / 500 + x + y * 2))})`;
              const gx = sx + (hash(x, y, 21) - 0.5) * 30, gy = sy + (hash(x, y, 22) - 0.5) * 12;
              c.fillRect(gx - 0.7, gy - 3, 1.4, 6); c.fillRect(gx - 3, gy - 0.7, 6, 1.4);
            }
            if (world.id === "forest" && r > 0.62 && r <= 0.78) {
              c.strokeStyle = "rgba(21,101,52,0.8)"; c.lineWidth = 1.6;
              for (let bI = -1; bI <= 1; bI++) {
                c.beginPath();
                c.moveTo(sx + bI * 4, sy + 5);
                c.quadraticCurveTo(sx + bI * 6, sy - 3, sx + bI * 8, sy - 7 - r * 5);
                c.stroke();
              }
              c.lineWidth = 1;
            }
            if ((world.id === "ice" || world.id === "mines") && r > 0.66 && r <= 0.78) {
              c.strokeStyle = "rgba(125,211,252,0.65)";
              c.beginPath();
              c.moveTo(sx - 12, sy + 2); c.lineTo(sx - 3, sy - 3); c.lineTo(sx + 5, sy + 1); c.lineTo(sx + 13, sy - 3);
              c.stroke();
            }
            if (world.id === "arena" && Math.hypot(x - 6.5, y - 6.5) < 3.4 && r > 0.5) {
              ell(c, sx, sy + 2, 6, 2.6, "rgba(255,255,255,0.7)");
            }
          }
        }
      }
      // arena centre ring / village plaza medallion
      if (world.id === "arena" || world.id === "village") {
        const m = iso(6.5, 6.5);
        c.strokeStyle = rgba(theme.accent, 0.55); c.lineWidth = 2.5;
        c.beginPath(); c.ellipse(m.sx, m.sy, TW * 1.55, TH * 1.55, 0, 0, Math.PI * 2); c.stroke();
        c.strokeStyle = "rgba(255,255,255,0.5)"; c.lineWidth = 1.2;
        c.beginPath(); c.ellipse(m.sx, m.sy, TW * 1.25, TH * 1.25, 0, 0, Math.PI * 2); c.stroke();
        c.lineWidth = 1;
      }
      // footprints in the snow
      for (const f of footprints) {
        const age = (now - f.born) / 6000;
        if (age > 1) continue;
        const p = iso(f.x, f.y);
        ell(c, p.sx + f.side * 5, p.sy + 5, 4.6, 2.4, `rgba(140,175,215,${0.4 * (1 - age)})`);
      }

      // target rune ring
      if (moving) {
        const t = iso(tgt.x, tgt.y);
        const pulse = 1 + Math.sin(now / 170) * 0.14;
        if (q.glow) glowPool(c, t.sx, t.sy, 34 * pulse, "#f2b63c", 0.35);
        c.strokeStyle = "#f2b63c"; c.lineWidth = 2.4;
        c.beginPath(); c.ellipse(t.sx, t.sy, 16 * pulse, 8 * pulse, 0, 0, Math.PI * 2); c.stroke();
        c.strokeStyle = "rgba(255,240,200,0.9)"; c.lineWidth = 1.4;
        for (let i = 0; i < 4; i++) {
          const a = now / 420 + (i * Math.PI) / 2;
          circ(c, t.sx + Math.cos(a) * 16 * pulse, t.sy + Math.sin(a) * 8 * pulse, 2.2, "#ffe9a8");
        }
        c.lineWidth = 1;
      }

      // ---- combat / reward event detection (real server state changes) ----
      const pp = iso(pos.x, pos.y);
      const battleMonster = ch.battle ? cat.monsters.find((m) => m.id === ch.battle?.monsterId) : undefined;
      const mp0 = battleMonster ? iso(battleMonster.x, battleMonster.y) : null;
      if (prev.world !== ch.world) {
        prev.world = ch.world; prev.battleHp = -1; prev.hp = ch.hp; prev.gold = ch.gold;
        prev.xp = Object.values(ch.skills).reduce((s, v) => s + v, 0);
        prev.level = Object.values(ch.skills).reduce((s, v) => s + levelForXp(v), 0);
        prev.counters = Object.values(ch.counters).reduce((s, v) => s + v, 0);
        prev.bossHp = boss?.hp ?? -1;
      }
      if (ch.battle && battleMonster && mp0) {
        if (prev.battleId !== battleMonster.id) {
          prev.battleId = battleMonster.id; prev.battleHp = ch.battle.hp;
          rings.push({ x: mp0.sx, y: mp0.sy, born: now, color: battleMonster.boss ? "#f43f5e" : "#f2b63c", maxR: battleMonster.boss ? 90 : 56 });
        } else if (ch.battle.hp < prev.battleHp) {
          const dmg = prev.battleHp - ch.battle.hp;
          anim.playerAtk = now; anim.monsterHit = now;
          floater(mp0.sx, mp0.sy - (battleMonster.boss ? 118 : 78), `-${dmg}`, dmg >= 25 ? "#fbbf24" : "#ffffff", dmg >= 25, now);
          burst(mp0.sx, mp0.sy - 34, ["#ffffff", "#bae6fd", theme.accent], q.detail === 0 ? 5 : 14, 110, 3.4);
          if (battleMonster.boss) rings.push({ x: mp0.sx, y: mp0.sy, born: now, color: "#7dd3fc", maxR: 80 });
        }
        prev.battleHp = ch.battle.hp;
        if (battleMonster.boss && now - anim.lastBreath > 2600) {
          anim.lastBreath = now;
          rings.push({ x: mp0.sx, y: mp0.sy, born: now, color: "#38bdf8", maxR: 110 });
          for (let i = 0; i < (q.detail === 0 ? 6 : 20); i++) {
            const t = i / 20;
            particles.push({
              x: lerp(mp0.sx, pp.sx, t) + (Math.random() - 0.5) * 22,
              y: lerp(mp0.sy - 70, pp.sy - 30, t) + (Math.random() - 0.5) * 18,
              vx: (pp.sx - mp0.sx) * 0.35, vy: 26, life: -i * 22, maxLife: 620,
              size: 2 + Math.random() * 3.4, color: i % 3 ? "#bae6fd" : "#ffffff", grav: -30,
            });
          }
        }
      } else { prev.battleId = ""; prev.battleHp = -1; }
      if (prev.hp >= 0 && ch.hp < prev.hp) {
        anim.monsterAtk = now; anim.playerHit = now;
        floater(pp.sx, pp.sy - 86, `-${prev.hp - ch.hp}`, "#fb7185", prev.hp - ch.hp >= 18, now);
        burst(pp.sx, pp.sy - 38, ["#fb7185", "#ffffff"], q.detail === 0 ? 4 : 10, 84, 3);
      } else if (prev.hp >= 0 && ch.hp > prev.hp && prev.hp > 0) {
        floater(pp.sx, pp.sy - 86, `+${ch.hp - prev.hp} HP`, "#4ade80", false, now);
        burst(pp.sx, pp.sy - 34, ["#4ade80", "#bbf7d0", "#ffffff"], 10, 62, 2.8);
      }
      prev.hp = ch.hp;
      if (prev.gold >= 0 && ch.gold > prev.gold) {
        floater(pp.sx, pp.sy - 104, `+${ch.gold - prev.gold} SNOW GOLD`, "#fbbf24", false, now);
        burst(pp.sx, pp.sy - 46, ["#fbbf24", "#fde68a", "#ffffff"], 12, 76, 2.8);
      }
      prev.gold = ch.gold;
      const xpNow = Object.values(ch.skills).reduce((s, v) => s + v, 0);
      const levelNow = Object.values(ch.skills).reduce((s, v) => s + levelForXp(v), 0);
      if (prev.xp >= 0 && xpNow > prev.xp && levelNow === prev.level) {
        floater(pp.sx + 26, pp.sy - 70, `+${xpNow - prev.xp} XP`, "#c4b5fd", false, now);
      }
      if (prev.level >= 0 && levelNow > prev.level) {
        floater(pp.sx, pp.sy - 122, "LEVEL UP!", "#fde68a", true, now);
        rings.push({ x: pp.sx, y: pp.sy, born: now, color: "#f2b63c", maxR: 76 });
        burst(pp.sx, pp.sy - 44, ["#fbbf24", "#ffffff", "#6ee7b7", "#f472b6"], 34, 150, 3.6);
      }
      prev.xp = xpNow; prev.level = levelNow;
      const countersNow = Object.values(ch.counters).reduce((s, v) => s + v, 0);
      if (prev.counters >= 0 && countersNow > prev.counters && !ch.battle) {
        burst(pp.sx, pp.sy - 30, ["#ffffff", "#a7f3d0", theme.accent], q.detail === 0 ? 4 : 10, 70, 2.6);
      }
      prev.counters = countersNow;
      if (boss && boss.world === ch.world) {
        const anchor = BOSS_ANCHOR[ch.world] ?? [7, 7];
        const ap = iso(anchor[0], anchor[1]);
        if (prev.bossHp >= 0 && boss.hp < prev.bossHp) {
          floater(ap.sx, ap.sy - 132, `-${prev.bossHp - boss.hp}`, "#fda4af", true, now);
          burst(ap.sx, ap.sy - 70, ["#fda4af", "#ffffff", "#7dd3fc"], 16, 130, 3.6);
          rings.push({ x: ap.sx, y: ap.sy, born: now, color: "#f43f5e", maxR: 96 });
        }
        prev.bossHp = boss.hp;
      } else prev.bossHp = boss?.hp ?? -1;

      // ---- drawable objects, depth sorted ----
      type Obj = { depth: number; draw: () => void };
      const objs: Obj[] = [];
      const add = (x: number, y: number, draw: () => void) => objs.push({ depth: x + y, draw });

      for (const d of DECOR[world.id] ?? []) {
        const p = iso(d[0], d[1]);
        add(d[0], d[1], () => drawDecor(c, d[2], p.sx, p.sy, now, theme, q.glow, q.detail));
      }
      for (const [lx, ly] of LAMPS[world.id] ?? []) {
        const p = iso(lx, ly);
        add(lx, ly, () => drawLamp(c, p.sx, p.sy, now, theme, q.glow, night));
      }
      // string lights between village/workshop houses
      if (q.detail > 0 && (world.id === "village" || world.id === "workshop")) {
        const pairs: [number, number, number, number][] = world.id === "village"
          ? [[2, 2, 5, 1], [5, 1, 7, 1], [7, 1, 11, 2], [2, 11, 5, 12], [5, 12, 11, 11]]
          : [[2, 2, 7, 1], [7, 1, 11, 11]];
        for (const [x1, y1, x2, y2] of pairs) {
          const a = iso(x1, y1), b = iso(x2, y2);
          add((x1 + x2) / 2, (y1 + y2) / 2 + 0.4, () => drawStringLights(c, a.sx, a.sy - 58, b.sx, b.sy - 58, now));
        }
      }

      for (const node of cat.nodes.filter((n) => n.world === world.id)) {
        const p = iso(node.x, node.y);
        const ready = (ch.nodeReadyAt[node.id] ?? 0) <= Date.now();
        add(node.x, node.y, () => {
          c.save();
          if (!ready) c.globalAlpha = 0.38;
          drawNode(c, node.kind, node.label, p.sx, p.sy, now, theme, q.glow);
          c.restore();
          if (ready && q.glow) glowPool(c, p.sx, p.sy, 30 + Math.sin(now / 480 + node.x) * 5, theme.accent, 0.16);
          label(c, ready ? node.label : `${node.label} · resting`, p.sx, p.sy - 58, ready ? "#ffffff" : "#cbd5e1");
        });
      }

      for (const npc of cat.npcs.filter((n) => n.world === world.id)) {
        const p = iso(npc.x, npc.y);
        add(npc.x, npc.y, () => {
          drawNpc(c, npc.id, npc.role, p.sx, p.sy, now, q.glow);
          if (npc.id === "santa" || npc.id === "questmaster") {
            const bobY = Math.sin(now / 340) * 3;
            circ(c, p.sx, p.sy - 92 + bobY, 9, "#f2b63c");
            c.strokeStyle = "#fff7d6"; c.lineWidth = 1.6;
            c.beginPath(); c.arc(p.sx, p.sy - 92 + bobY, 9, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1;
            c.fillStyle = "#5b3a06"; c.font = "900 13px system-ui, sans-serif"; c.textAlign = "center";
            c.fillText("!", p.sx, p.sy - 87.5 + bobY);
          }
          label(c, npc.name, p.sx, p.sy - 76, "#ffe9a8", true);
        });
      }

      for (const m of cat.monsters.filter((x) => x.world === world.id)) {
        const p = iso(m.x, m.y);
        const inBattle = ch.battle?.monsterId === m.id;
        add(m.x, m.y, () => {
          const hitT = inBattle ? clamp((now - anim.monsterHit) / 380, 0, 1) : 1;
          const atkT = inBattle ? clamp((now - anim.monsterAtk) / 420, 0, 1) : 1;
          const lunge = atkT < 1 ? Math.sin(atkT * Math.PI) * 16 : 0;
          const dirX = pp.sx >= p.sx ? 1 : -1;
          const shake = hitT < 1 ? Math.sin(now / 24) * 3.4 * (1 - hitT) : 0;
          if (m.boss) {
            c.strokeStyle = `rgba(244,63,94,${0.4 + 0.3 * Math.sin(now / 420)})`;
            c.lineWidth = 2.4;
            c.beginPath(); c.ellipse(p.sx, p.sy + 4, 58 + Math.sin(now / 420) * 5, 24, 0, 0, Math.PI * 2); c.stroke();
            c.lineWidth = 1;
            if (q.glow) glowPool(c, p.sx, p.sy, 92, "#38bdf8", 0.18 + 0.07 * Math.sin(now / 500));
          }
          drawMonster(c, m.id, p.sx + shake + dirX * lunge, p.sy, now, !!m.boss, hitT, q.glow);
          label(c, m.boss ? `${m.name} · BOSS` : m.name, p.sx, p.sy - (m.boss ? 128 : 82), m.boss ? "#ffb3c1" : "#ffd7d7", !!m.boss);
          if (inBattle && ch.battle) {
            hpBar(c, p.sx, p.sy - (m.boss ? 120 : 74), m.boss ? 92 : 64, ch.battle.hp / m.hp, "#e11d48");
          }
        });
      }

      // other real online players, interpolated
      for (const other of st.others.filter((o) => o.world === world.id && o.online)) {
        const key = String(other.accountId ?? other.name);
        const prevPos = otherPosRef.current.get(key) ?? { x: other.x, y: other.y, phase: 0, facing: 1 };
        const odx = other.x - prevPos.x, ody = other.y - prevPos.y;
        const odist = Math.hypot(odx, ody);
        const walking = odist > 0.03 || other.anim === "walk";
        if (odist > 6) { prevPos.x = other.x; prevPos.y = other.y; }
        else if (odist > 0.01) {
          const step = Math.min(odist, 3.4 * dt);
          prevPos.x += (odx / odist) * step;
          prevPos.y += (ody / odist) * step;
          prevPos.phase += dt * 9.5;
          if (Math.abs(odx - ody) > 0.1) prevPos.facing = odx - ody > 0 ? 1 : -1;
        }
        otherPosRef.current.set(key, prevPos);
        const op = iso(prevPos.x, prevPos.y);
        const ox = prevPos.x, oy = prevPos.y, phase = prevPos.phase, facing = prevPos.facing;
        add(ox, oy, () => {
          const ghost: CharState = { ...ch, name: other.name, outfit: other.outfit, hair: other.hair, pet: other.pet, equipment: other.equipment ?? {} };
          drawHero(c, op.sx, op.sy, ghost, now, walking, phase, facing, 1, 1, q.glow);
          if (other.pet !== "none") drawPet(c, other.pet, op.sx + 30 * facing, op.sy + 4, now, walking, facing);
          circ(c, op.sx - 34, op.sy - 78, 3.4, "#4ade80");
          label(c, `${other.name} · Lv ${other.totalLevel ?? "?"}${other.guild ? ` · ${other.guild}` : ""}`, op.sx + 4, op.sy - 76, "#bfdbfe");
        });
      }

      // player + pet/mount
      const atkT = clamp((now - anim.playerAtk) / 420, 0, 1);
      const hitT = clamp((now - anim.playerHit) / 380, 0, 1);
      const lungeDir = battleMonster && mp0 ? (mp0.sx >= pp.sx ? 1 : -1) : facingRef.current;
      const lunge = atkT < 1 ? Math.sin(atkT * Math.PI) * 20 : 0;
      const shake = hitT < 1 ? Math.sin(now / 24) * 3 * (1 - hitT) : 0;
      // pet trails behind
      const pet = petPosRef.current;
      const petTargetX = pos.x - (moving ? (dx / (dist || 1)) * 0.85 : 0.55);
      const petTargetY = pos.y - (moving ? (dy / (dist || 1)) * 0.85 : -0.35);
      pet.x = lerp(pet.x, petTargetX, 1 - Math.pow(0.01, dt));
      pet.y = lerp(pet.y, petTargetY, 1 - Math.pow(0.01, dt));
      const petScreen = iso(pet.x, pet.y);
      add(pos.x, pos.y + 0.02, () => {
        if (q.glow) glowPool(c, pp.sx, pp.sy, 44, theme.accent, 0.20);
        // selection ring under hero
        c.strokeStyle = "rgba(242,182,60,0.75)"; c.lineWidth = 2;
        c.beginPath(); c.ellipse(pp.sx, pp.sy + 5, 21, 9, 0, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1;
        const mounted = !!ch.equipment.mount;
        if (mounted) drawMount(c, pp.sx + shake + lungeDir * lunge, pp.sy + 6, now, moving, facingRef.current);
        drawHero(c, pp.sx + shake + lungeDir * lunge, pp.sy - (mounted ? 26 : 0), ch, now, moving, walkPhaseRef.current, facingRef.current, atkT, hitT, q.glow);
        const petKind = ch.equipment.pet === "pet_fox" ? "fox" : ch.equipment.pet === "pet_penguin" ? "penguin" : ch.pet;
        if (!mounted && petKind !== "none") drawPet(c, petKind, petScreen.sx, petScreen.sy + 4, now, moving, facingRef.current);
        label(c, ch.name, pp.sx, pp.sy - (mounted ? 104 : 80), "#ffffff", true);
        if (ch.battle) hpBar(c, pp.sx, pp.sy - (mounted ? 96 : 72), 56, ch.hp / ch.maxHp, "#22c55e");
      });

      objs.sort((a, b) => a.depth - b.depth).forEach((o) => o.draw());

      // slash arc
      if (atkT < 1 && battleMonster && mp0) {
        const sx = lerp(pp.sx, mp0.sx, 0.72), sy = lerp(pp.sy - 40, mp0.sy - 42, 0.72);
        const weapon = ch.equipment.weapon ?? "";
        const slashColor = weapon.includes("aurora") ? "#c084fc" : weapon.includes("frost") || weapon.includes("royal") ? "#7dd3fc" : weapon.includes("candy") ? "#f472b6" : "#ffffff";
        c.save();
        c.globalCompositeOperation = "lighter";
        c.strokeStyle = rgba(slashColor.startsWith("#") ? slashColor : "#ffffff", 0.85 * (1 - atkT));
        c.lineWidth = 5 * (1 - atkT) + 1.5;
        c.lineCap = "round";
        c.beginPath();
        c.arc(sx, sy, 30, -1.9 + atkT * 2.4, -0.7 + atkT * 2.4, lungeDir < 0);
        c.stroke();
        c.restore();
        c.lineWidth = 1;
      }

      // rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]!;
        const t = (now - r.born) / 750;
        if (t > 1) { rings.splice(i, 1); continue; }
        c.strokeStyle = rgba(r.color, 0.65 * (1 - t));
        c.lineWidth = 3 * (1 - t) + 1;
        c.beginPath(); c.ellipse(r.x, r.y + 4, r.maxR * t, r.maxR * 0.42 * t, 0, 0, Math.PI * 2); c.stroke();
      }
      c.lineWidth = 1;
      // burst particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]!;
        p.life += dt * 1000;
        if (p.life > p.maxLife) { particles.splice(i, 1); continue; }
        if (p.life < 0) continue;
        p.vy += p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const a = 1 - p.life / p.maxLife;
        c.globalAlpha = a;
        circ(c, p.x, p.y, p.size * a + 0.4, p.color);
      }
      c.globalAlpha = 1;

      // ambient magical motes / fireflies
      if (q.ambient > 0) {
        c.save();
        c.globalCompositeOperation = "lighter";
        const n = Math.round(q.ambient * (0.4 + night * 0.6));
        for (let i = 0; i < n; i++) {
          const a = ambient[i]!;
          a.x += a.vx * dt * 8; a.y += a.vy * dt * 8;
          if (a.y < 0.08) { a.y = 0.92; a.x = Math.random(); }
          if (a.x < 0) a.x = 1; if (a.x > 1) a.x = 0;
          const tw = 0.25 + 0.75 * Math.abs(Math.sin(now / 640 + a.ph));
          c.globalAlpha = tw * (0.25 + night * 0.55);
          circ(c, a.x * W + Math.sin(now / 900 + a.ph) * 12, a.y * H, a.r, i % 5 === 0 ? theme.accent : "#d9f99d");
        }
        c.restore();
        c.globalAlpha = 1;
      }

      // snowfall (weather-scaled, depth parallax)
      if (snowIntensity > 0.02) {
        const count = Math.round(q.snow * snowIntensity);
        for (let i = 0; i < count; i++) {
          const f = flakes[i]!;
          f.y += f.s * dt * (0.7 + f.depth) * 2.2;
          f.drift += dt * (0.6 + f.depth);
          f.x += Math.sin(f.drift) * dt * 0.008 + (weatherIdx === 2 ? dt * 0.03 : 0);
          if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
          if (f.x > 1.02) f.x = -0.02;
          c.globalAlpha = 0.35 + f.depth * 0.6;
          circ(c, f.x * W + Math.sin(f.drift) * 16, f.y * H, f.r * (0.6 + f.depth * 0.7), "#ffffff");
        }
        c.globalAlpha = 1;
      }
      // foreground mist
      if (mistIntensity > 0.3) {
        const g = c.createLinearGradient(0, H * 0.72, 0, H);
        g.addColorStop(0, rgba(theme.fog, 0));
        g.addColorStop(1, rgba(theme.fog, 0.20 * mistIntensity));
        c.fillStyle = g;
        c.fillRect(0, H * 0.72, W, H * 0.28);
      }
      // floating combat / reward numbers
      for (let i = floaters.length - 1; i >= 0; i--) {
        const f = floaters[i]!;
        const t = (now - f.born) / 1250;
        if (t > 1) { floaters.splice(i, 1); continue; }
        const scale = f.big ? 1.35 : 1;
        const pop = t < 0.16 ? 0.7 + (t / 0.16) * 0.45 : 1.15 - Math.min(0.15, (t - 0.16) * 0.3);
        c.save();
        c.globalAlpha = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
        c.font = `900 ${Math.round(17 * scale * pop)}px system-ui, sans-serif`;
        c.textAlign = "center";
        c.lineWidth = 4; c.strokeStyle = "rgba(4,20,28,0.85)";
        const fy = f.y - t * 52;
        c.strokeText(f.text, f.x, fy);
        c.fillStyle = f.color;
        c.fillText(f.text, f.x, fy);
        c.restore();
      }
      // cinematic vignette + dusk warmth
      const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, `rgba(2,10,24,${0.34 + night * 0.14})`);
      c.fillStyle = vg;
      c.fillRect(0, 0, W, H);
      if (dusk > 0.05) {
        c.fillStyle = `rgba(247,160,80,${dusk * 0.07})`;
        c.fillRect(0, 0, W, H);
      }
      // Smooth travel transition: brief fade-in on world change.
      const fadeT = (now - fadeStartRef.current) / 450;
      if (fadeStartRef.current > 0 && fadeT < 1) {
        c.fillStyle = `rgba(4,14,24,${0.85 * (1 - fadeT)})`;
        c.fillRect(0, 0, W, H);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const cam = camRef.current;
    const TW = cam.TW || tileW(rect.width), TH = cam.TH || TW / 2;
    const camX = cam.camX || rect.width / 2 - ((posRef.current.x - posRef.current.y) * TW) / 2;
    const camY = cam.camY || rect.height / 2 - ((posRef.current.x + posRef.current.y) * TH) / 2 - 6;
    const a = (mx - camX) / (TW / 2);
    const b = (my - camY) / (TH / 2);
    const x = Math.round((a + b) / 2);
    const y = Math.round((b - a) / 2);
    onTileClick(Math.max(0, Math.min(13, x)), Math.max(0, Math.min(13, y)));
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handleClick}
      aria-label="Christmas Kingdom world — tap a tile, resource, monster or character to move and interact"
      className="absolute inset-0 touch-none cursor-pointer"
    />
  );
}

const BOSS_ANCHOR: Record<string, [number, number]> = {
  arena: [10, 9], ice: [7, 3], mines: [7, 12],
  frozen_dragon_sanctuary: [11, 9], celestial_ice_palace: [11, 9],
};
const DECOR: Record<string, [number, number, string][]> = {
  village: [[2, 2, "house"], [11, 2, "house"], [2, 11, "house"], [11, 11, "house"], [7, 1, "bigtree"], [1, 6, "tree"], [12, 8, "tree"], [5, 1, "house"], [9, 12, "tree"], [5, 12, "house"], [0, 0, "tree"], [13, 0, "tree"], [0, 13, "snowman"], [13, 6, "tree"]],
  forest: [[1, 1, "tree"], [12, 1, "tree"], [1, 12, "tree"], [12, 12, "tree"], [7, 6, "bigtree"], [0, 4, "pine"], [4, 0, "pine"], [9, 0, "pine"], [13, 4, "pine"], [0, 9, "pine"], [5, 13, "pine"], [13, 13, "pine"], [6, 4, "rock"]],
  mines: [[1, 1, "rock"], [12, 12, "rock"], [7, 1, "mine"], [1, 5, "pine"], [4, 4, "rock"], [10, 12, "rock"], [12, 6, "rock"], [0, 0, "crystal"], [13, 0, "crystal"], [0, 13, "support"], [5, 6, "support"], [9, 3, "support"], [13, 10, "crystal"]],
  workshop: [[7, 1, "workshop"], [2, 2, "house"], [11, 11, "house"], [2, 11, "tree"], [0, 0, "candy"], [13, 0, "candy"], [0, 13, "gifts"], [13, 13, "tree"], [5, 0, "tree"], [9, 13, "gifts"]],
  ice: [[7, 1, "castle"], [1, 2, "pine"], [12, 2, "pine"], [6, 12, "pillar"], [12, 7, "pillar"], [1, 7, "pine"], [0, 0, "spire"], [13, 0, "spire"], [0, 13, "spire"], [13, 13, "spire"], [4, 1, "spire"], [10, 12, "pine"]],
  arena: [[1, 1, "pillar"], [12, 1, "pillar"], [1, 12, "pillar"], [12, 12, "pillar"], [7, 1, "bigtree"], [6, 11, "pillar"], [10, 6, "tree"], [0, 6, "banner"], [13, 6, "banner"], [3, 0, "snowman"], [10, 13, "snowman"]],
  frostfall_capital: [[1, 1, "house"], [12, 1, "house"], [1, 12, "house"], [12, 12, "house"], [7, 1, "castle"], [0, 6, "banner"], [13, 6, "banner"], [4, 0, "pillar"], [9, 13, "pillar"], [6, 11, "bigtree"]],
  enchanted_forest: [[1, 1, "tree"], [12, 1, "tree"], [1, 12, "tree"], [12, 12, "tree"], [7, 1, "bigtree"], [0, 5, "pine"], [5, 0, "pine"], [9, 13, "pine"], [13, 8, "pine"], [4, 9, "tree"]],
  aurora_highlands: [[1, 1, "rock"], [12, 1, "rock"], [1, 12, "rock"], [12, 12, "rock"], [7, 1, "spire"], [0, 7, "pine"], [13, 4, "pine"], [5, 13, "rock"], [10, 0, "crystal"]],
  crystal_caverns: [[1, 1, "crystal"], [12, 1, "crystal"], [1, 12, "crystal"], [12, 12, "crystal"], [7, 1, "spire"], [0, 6, "rock"], [13, 7, "rock"], [4, 0, "crystal"], [9, 13, "crystal"], [6, 6, "support"]],
  ancient_snow_temple: [[1, 1, "pillar"], [12, 1, "pillar"], [1, 12, "pillar"], [12, 12, "pillar"], [7, 1, "castle"], [0, 7, "rock"], [13, 6, "pillar"], [4, 13, "tree"], [10, 0, "pillar"]],
  winterfall_citadel: [[1, 1, "pillar"], [12, 1, "pillar"], [1, 12, "pillar"], [12, 12, "pillar"], [7, 1, "castle"], [0, 6, "banner"], [13, 6, "banner"], [5, 0, "rock"], [9, 13, "rock"]],
  frozen_dragon_sanctuary: [[1, 1, "spire"], [12, 1, "spire"], [1, 12, "spire"], [12, 12, "spire"], [7, 1, "spire"], [0, 7, "pine"], [13, 5, "crystal"], [5, 13, "rock"], [10, 0, "pine"]],
  celestial_ice_palace: [[1, 1, "pillar"], [12, 1, "pillar"], [1, 12, "pillar"], [12, 12, "pillar"], [7, 1, "castle"], [0, 6, "crystal"], [13, 6, "crystal"], [4, 0, "spire"], [9, 13, "spire"], [6, 11, "bigtree"]],
};
const LAMPS: Record<string, [number, number][]> = {
  village: [[6, 5], [8, 5], [6, 8], [8, 8], [3, 6], [10, 7]],
  forest: [[6, 6], [8, 7]],
  mines: [[3, 1], [10, 2], [5, 9], [11, 11]],
  workshop: [[5, 4], [9, 4], [6, 10], [9, 8]],
  ice: [[5, 3], [9, 3], [6, 8]],
  arena: [[4, 6], [9, 6], [6, 3]],
  frostfall_capital: [[3, 6], [7, 8], [11, 6]], enchanted_forest: [[4, 6], [9, 7]],
  aurora_highlands: [[4, 7], [10, 6]], crystal_caverns: [[3, 5], [7, 10], [11, 5]],
  ancient_snow_temple: [[4, 6], [10, 7]], winterfall_citadel: [[3, 7], [11, 7]],
  frozen_dragon_sanctuary: [[4, 8], [10, 6]], celestial_ice_palace: [[3, 6], [7, 9], [11, 6]],
};
function isPathTile(world: string, x: number, y: number) {
  if (world === "village") return x === 7 || y === 7 || (x >= 6 && x <= 8 && y >= 6 && y <= 8);
  if (world === "forest") return Math.abs(x - y) <= 0 || (x === 6 && y >= 6) || (y === 7 && x <= 7);
  if (world === "mines") return y === 2 || y === 6 || y === 10 || x === 7;
  if (world === "workshop") return x === 7 || y === 6 || (x >= 5 && x <= 9 && y >= 5 && y <= 7);
  if (world === "ice") return x === 7 || (y === 3 && x >= 4 && x <= 10);
  if (world === "arena") return Math.hypot(x - 6.5, y - 6.5) < 2.2 || x === 6 || y === 6;
  // Kingdom 2.0 worlds: a grand east-west avenue through the zone bands.
  return y === 7 || x === 2;
}
function isWaterTile(world: string, x: number, y: number) {
  if (world === "ice") return x <= 2 && y >= 8 && y <= 12;
  if (world === "village") return x <= 2 && y >= 10 && y <= 12;
  if (world === "forest") return x >= 11 && y >= 11;
  if (world === "frozen_dragon_sanctuary") return x <= 2 && y >= 9;
  if (world === "enchanted_forest") return x >= 11 && y <= 2;
  return false;
}
function drawMountains(c: Ctx2D, W: number, H: number, par: number, base: number, color: string, alpha: number, salt: number) {
  c.fillStyle = color;
  c.globalAlpha = alpha;
  c.beginPath();
  c.moveTo(-40, base);
  for (let i = 0; i <= 10; i++) {
    const x = (i / 10) * (W + 80) - 40 - (par % 80);
    const peak = base - (50 + hash(i, salt, 3) * H * 0.16);
    c.lineTo(x - 30, base);
    c.lineTo(x, peak);
    c.lineTo(x + 34, base);
  }
  c.lineTo(W + 40, base);
  c.closePath(); c.fill();
  c.globalAlpha = alpha * 0.85;
  c.fillStyle = "rgba(255,255,255,0.75)";
  for (let i = 0; i <= 10; i++) {
    const x = (i / 10) * (W + 80) - 40 - (par % 80);
    const peak = base - (50 + hash(i, salt, 3) * H * 0.16);
    poly(c, [[x, peak], [x - 13, peak + 20], [x - 4, peak + 15], [x + 3, peak + 22], [x + 13, peak + 19]], "rgba(255,255,255,0.7)");
  }
  c.globalAlpha = 1;
}
function drawStringLights(c: Ctx2D, x1: number, y1: number, x2: number, y2: number, now: number) {
  const colors = ["#ef4444", "#fbbf24", "#22c55e", "#38bdf8", "#f472b6"];
  c.strokeStyle = "rgba(30,41,59,0.65)"; c.lineWidth = 1.4;
  c.beginPath();
  c.moveTo(x1, y1);
  c.quadraticCurveTo((x1 + x2) / 2, Math.max(y1, y2) + 26, x2, y2);
  c.stroke(); c.lineWidth = 1;
  for (let i = 1; i < 9; i++) {
    const t = i / 9;
    const x = lerp(lerp(x1, (x1 + x2) / 2, t), lerp((x1 + x2) / 2, x2, t), t);
    const y = lerp(lerp(y1, Math.max(y1, y2) + 26, t), lerp(Math.max(y1, y2) + 26, y2, t), t);
    const col = colors[i % colors.length]!;
    glowPool(c, x, y + 3, 11, col, 0.30 + 0.18 * Math.sin(now / 280 + i * 1.8));
    circ(c, x, y + 3, 2.8, col);
  }
}
function drawLamp(c: Ctx2D, x: number, y: number, now: number, theme: Theme, glow: boolean, night: number) {
  softShadow(c, x, y, 9, 0.2);
  if (glow) glowPool(c, x, y, 52, "#fbbf24", 0.16 + night * 0.20);
  c.strokeStyle = "#334155"; c.lineWidth = 3.4; c.lineCap = "round";
  c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 46); c.stroke();
  c.lineWidth = 1;
  poly(c, [[x - 8, y - 46], [x + 8, y - 46], [x + 5, y - 62], [x - 5, y - 62]], "#1e293b");
  const flicker = 0.82 + 0.18 * Math.sin(now / 190 + x);
  c.fillStyle = `rgba(255,214,110,${flicker})`;
  c.beginPath(); c.roundRect(x - 5.5, y - 60, 11, 13, 3); c.fill();
  circ(c, x, y - 66, 3.4, "#f2b63c");
  ell(c, x, y - 63, 8, 2.6, "rgba(255,255,255,0.9)");
  void theme;
}

// ---- environment art ----
function drawTree(c: Ctx2D, x: number, y: number, scale: number, now: number, theme: Theme, decorated: boolean, variant: "pine" | "frost" | "star" = "pine") {
  softShadow(c, x, y, 22 * scale);
  const trunk = "#5b3a22";
  c.fillStyle = trunk;
  c.beginPath(); c.roundRect(x - 4 * scale, y - 16 * scale, 8 * scale, 16 * scale, 2); c.fill();
  const greens = variant === "frost"
    ? ["#155e63", "#1b7a72", "#2a9d8f"]
    : variant === "star"
      ? ["#312e81", "#4338ca", "#6d28d9"]
      : [theme.pineDark, theme.pine, mix(theme.pine, "#22c55e", 0.35)];
  for (let i = 0; i < 4; i++) {
    const w = (52 - i * 11) * scale;
    const top = y - (78 - i * 17) * scale;
    const base = y - (12 + i * 15) * scale;
    const sway = Math.sin(now / 1600 + x * 0.05 + i) * 1.4 * scale;
    // jagged layered boughs
    c.fillStyle = greens[Math.min(i, 2)]!;
    c.beginPath();
    c.moveTo(x + sway, top);
    const steps = 4;
    for (let sIdx = 1; sIdx <= steps; sIdx++) {
      const t = sIdx / steps;
      c.lineTo(x + sway + (w / 2) * t, top + (base - top) * t - (sIdx % 2 ? 4 * scale : 0));
      c.lineTo(x + sway + (w / 2) * t * 0.82, top + (base - top) * t + 3 * scale);
    }
    c.lineTo(x + sway - w / 2, base);
    for (let sIdx = steps; sIdx >= 1; sIdx--) {
      const t = sIdx / steps;
      c.lineTo(x + sway - (w / 2) * t * 0.82, top + (base - top) * t + 3 * scale);
      c.lineTo(x + sway - (w / 2) * t, top + (base - top) * t - (sIdx % 2 ? 4 * scale : 0));
    }
    c.closePath(); c.fill();
    // snow on boughs
    c.fillStyle = "rgba(255,255,255,0.82)";
    c.beginPath();
    c.moveTo(x + sway, top);
    c.lineTo(x + sway - w * 0.20, top + 11 * scale);
    c.quadraticCurveTo(x + sway, top + 6 * scale, x + sway + w * 0.20, top + 11 * scale);
    c.closePath(); c.fill();
  }
  if (variant === "star") {
    for (let i = 0; i < 10; i++) {
      const bx = x + (hash(i, 4, 2) - 0.5) * 36 * scale;
      const by = y - (18 + hash(i, 8, 2) * 52) * scale;
      c.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(now / 420 + i * 1.9));
      circ(c, bx, by, 2.1 * scale, "#fde68a");
    }
    c.globalAlpha = 1;
  }
  if (decorated) {
    const colors = ["#ef4444", "#fbbf24", "#38bdf8", "#f472b6", "#a78bfa", "#4ade80"];
    // garland swags
    c.strokeStyle = "rgba(242,182,60,0.8)"; c.lineWidth = 1.6 * scale;
    for (let row = 0; row < 3; row++) {
      const gy = y - (26 + row * 17) * scale, gw = (34 - row * 8) * scale;
      c.beginPath();
      c.moveTo(x - gw / 2, gy);
      c.quadraticCurveTo(x, gy + 9 * scale, x + gw / 2, gy);
      c.stroke();
    }
    c.lineWidth = 1;
    for (let i = 0; i < 13; i++) {
      const bx = x + (hash(i, 4, 2) - 0.5) * 40 * scale;
      const by = y - (16 + hash(i, 8, 2) * 54) * scale;
      const col = colors[i % colors.length]!;
      glowPool(c, bx, by, 9 * scale, col, 0.22 + 0.14 * Math.sin(now / 300 + i * 1.7));
      circ(c, bx, by, 3 * scale, col);
      circ(c, bx - 1 * scale, by - 1 * scale, 1 * scale, "rgba(255,255,255,0.85)");
    }
    drawStar(c, x, y - 84 * scale, 8 * scale, "#fbbf24", now);
  }
}
function drawStar(c: Ctx2D, x: number, y: number, r: number, color: string, now: number) {
  glowPool(c, x, y, r * 3.2, color, 0.35 + 0.12 * Math.sin(now / 380));
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.closePath(); c.fill();
  c.strokeStyle = "#fff7d6"; c.lineWidth = 1; c.stroke();
}
function drawGift(c: Ctx2D, x: number, y: number, s: number, box: string, ribbon: string, now: number) {
  softShadow(c, x, y, 16 * s, 0.22);
  const bob = Math.sin(now / 420 + x) * 1.6;
  c.fillStyle = box;
  c.beginPath(); c.roundRect(x - 15 * s, y - 22 * s + bob, 30 * s, 22 * s, 3 * s); c.fill();
  c.fillStyle = mix(box, "#000000", 0.22);
  c.beginPath(); c.roundRect(x + 4 * s, y - 22 * s + bob, 11 * s, 22 * s, 3 * s); c.fill();
  c.fillStyle = ribbon;
  c.fillRect(x - 3 * s, y - 22 * s + bob, 6 * s, 22 * s);
  c.fillRect(x - 16 * s, y - 27 * s + bob, 32 * s, 7 * s);
  ell(c, x - 6 * s, y - 31 * s + bob, 6 * s, 3.6 * s, ribbon);
  ell(c, x + 6 * s, y - 31 * s + bob, 6 * s, 3.6 * s, ribbon);
  circ(c, x, y - 29 * s + bob, 3 * s, mix(ribbon, "#ffffff", 0.3));
}
function drawHouse(c: Ctx2D, x: number, y: number, now: number, theme: Theme, glow: boolean, big = false, seed = 0) {
  const s = big ? 1.42 : 1;
  softShadow(c, x, y, 46 * s, 0.3);
  if (glow) glowPool(c, x, y, 74 * s, "#fbbf24", 0.14);
  const wallL = seed % 2 ? "#a06a42" : "#8a5a3b";
  const wallR = seed % 2 ? "#7c5233" : "#6e4527";
  // side wall (right, in shade) then front wall
  poly(c, [[x + 8 * s, y - 44 * s], [x + 32 * s, y - 54 * s], [x + 32 * s, y - 10 * s], [x + 8 * s, y]], wallR);
  poly(c, [[x - 32 * s, y - 44 * s], [x + 8 * s, y - 44 * s], [x + 8 * s, y], [x - 32 * s, y]], wallL);
  // stone foundation + timber framing
  c.fillStyle = "#64748b";
  c.fillRect(x - 32 * s, y - 7 * s, 40 * s, 7 * s);
  poly(c, [[x + 8 * s, y - 7 * s], [x + 32 * s, y - 17 * s], [x + 32 * s, y - 10 * s], [x + 8 * s, y]], "#475569");
  c.strokeStyle = "rgba(70,42,22,0.8)"; c.lineWidth = 2.6 * s;
  c.strokeRect(x - 32 * s, y - 44 * s, 40 * s, 44 * s);
  c.beginPath(); c.moveTo(x - 32 * s, y - 22 * s); c.lineTo(x + 8 * s, y - 22 * s); c.stroke();
  c.beginPath(); c.moveTo(x - 12 * s, y - 44 * s); c.lineTo(x - 12 * s, y); c.stroke();
  c.lineWidth = 1;
  // gabled roof: side plane then front plane, snowy ridge
  const roof = seed % 3 === 0 ? "#b91c1c" : seed % 3 === 1 ? "#14532d" : "#7c2d12";
  poly(c, [[x + 14 * s, y - 44 * s], [x - 12 * s, y - 74 * s], [x + 12 * s, y - 84 * s], [x + 38 * s, y - 54 * s]], mix(roof, "#000000", 0.22));
  poly(c, [[x - 38 * s, y - 44 * s], [x - 12 * s, y - 74 * s], [x + 14 * s, y - 44 * s]], roof);
  poly(c, [[x - 38 * s, y - 44 * s], [x - 12 * s, y - 74 * s], [x + 14 * s, y - 44 * s], [x + 6 * s, y - 44 * s], [x - 12 * s, y - 64 * s], [x - 30 * s, y - 44 * s]], "rgba(255,255,255,0.92)");
  poly(c, [[x - 12 * s, y - 74 * s], [x + 12 * s, y - 84 * s], [x + 38 * s, y - 54 * s], [x + 30 * s, y - 54 * s], [x + 10 * s, y - 76 * s], [x - 6 * s, y - 68 * s]], "rgba(255,255,255,0.85)");
  // chimney + smoke
  c.fillStyle = "#7f1d1d";
  c.fillRect(x + 16 * s, y - 84 * s, 10 * s, 18 * s);
  ell(c, x + 21 * s, y - 84 * s, 7 * s, 2.6 * s, "#ffffff");
  for (let i = 0; i < 3; i++) {
    const t = ((now / 2600 + i / 3 + seed * 0.13) % 1);
    c.globalAlpha = 0.30 * (1 - t);
    circ(c, x + 21 * s + t * 14 * s + Math.sin(now / 700 + i) * 2, y - 90 * s - t * 34 * s, (4 + t * 8) * s, "#e2e8f0");
  }
  c.globalAlpha = 1;
  // door with wreath (front) + glowing windows
  c.fillStyle = "#4a2c17";
  c.beginPath(); c.roundRect(x - 19 * s, y - 30 * s, 15 * s, 30 * s, 6 * s); c.fill();
  circ(c, x - 7.5 * s, y - 15 * s, 1.8 * s, "#f2b63c");
  c.strokeStyle = "#15803d"; c.lineWidth = 3.6 * s;
  c.beginPath(); c.arc(x - 11.5 * s, y - 23 * s, 5 * s, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1;
  circ(c, x - 11.5 * s, y - 28 * s, 2 * s, "#ef4444");
  const winGlow = 0.78 + 0.22 * Math.sin(now / 720 + x + seed);
  const win = (wx: number, wy: number, skew: number) => {
    poly(c, [[wx - 6 * s, wy - skew], [wx + 6 * s, wy + skew], [wx + 6 * s, wy + 12 * s + skew], [wx - 6 * s, wy + 12 * s - skew]], `rgba(255,199,82,${winGlow})`);
    c.strokeStyle = "rgba(70,42,22,0.9)"; c.lineWidth = 1.6 * s;
    c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx, wy + 12 * s); c.stroke();
    c.beginPath(); c.moveTo(wx - 6 * s, wy + 6 * s - skew); c.lineTo(wx + 6 * s, wy + 6 * s + skew); c.stroke();
    c.lineWidth = 1;
    if (glow) glowPool(c, wx, wy + 8 * s, 26 * s, "#fbbf24", 0.22);
  };
  win(x - 25 * s, y - 38 * s, 0);
  win(x + 1 * s, y - 38 * s, 0);
  win(x + 20 * s, y - 42 * s, -2.4 * s);
  // string lights along the front eave
  const colors = ["#ef4444", "#fbbf24", "#22c55e", "#38bdf8"];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const lx = lerp(x - 36 * s, x + 12 * s, t);
    const ly = y - 43 * s + Math.sin(t * Math.PI) * 4.5 * s;
    const col = colors[i % 4]!;
    if (glow) glowPool(c, lx, ly, 10 * s, col, 0.26 + 0.14 * Math.sin(now / 260 + i * 2 + seed));
    circ(c, lx, ly, 2.5 * s, col);
  }
  void theme;
}
function drawCastle(c: Ctx2D, x: number, y: number, now: number, theme: Theme, glow: boolean) {
  softShadow(c, x, y, 58, 0.32);
  if (glow) glowPool(c, x, y, 110, "#7dd3fc", 0.20);
  const iceL = "#cfeafb", iceR = "#9fd0f2", iceD = "#6fb3e0";
  // side towers
  for (const tx of [-46, 46]) {
    poly(c, [[x + tx - 15, y], [x + tx + 15, y], [x + tx + 12, y - 72], [x + tx - 12, y - 72]], tx < 0 ? iceL : iceR);
    for (let bI = -1; bI <= 1; bI++) c.fillStyle = iceD, c.fillRect(x + tx + bI * 10 - 4, y - 82, 8, 11);
    poly(c, [[x + tx - 19, y - 80], [x + tx, y - 116], [x + tx + 19, y - 80]], "#ffffff");
    poly(c, [[x + tx, y - 116], [x + tx + 19, y - 80], [x + tx, y - 80]], "#dbeafe");
    const wave = Math.sin(now / 380 + tx) * 3;
    poly(c, [[x + tx, y - 116], [x + tx + 20 + wave, y - 110], [x + tx, y - 103]], "#0ea5e9");
    c.fillStyle = "rgba(255,199,82,0.95)";
    c.beginPath(); c.roundRect(x + tx - 4, y - 58, 8, 13, 4); c.fill();
    if (glow) glowPool(c, x + tx, y - 50, 24, "#fbbf24", 0.25);
  }
  // main keep
  poly(c, [[x - 40, y], [x, y + 12], [x, y - 92], [x - 40, y - 80]], iceL);
  poly(c, [[x + 40, y], [x, y + 12], [x, y - 92], [x + 40, y - 80]], iceR);
  c.strokeStyle = "rgba(79,131,173,0.55)"; c.lineWidth = 1.4;
  for (let row = 0; row < 4; row++) {
    c.beginPath();
    c.moveTo(x - 40, y - 18 - row * 18); c.lineTo(x, y - 6 - row * 18); c.lineTo(x + 40, y - 18 - row * 18);
    c.stroke();
  }
  c.lineWidth = 1;
  poly(c, [[x - 48, y - 78], [x, y - 108], [x + 48, y - 78], [x + 38, y - 70], [x, y - 96], [x - 38, y - 70]], "#ffffff");
  poly(c, [[x - 10, y - 104], [x, y - 140], [x + 10, y - 104]], "#e0f2fe");
  drawStar(c, x, y - 146, 8, "#7dd3fc", now);
  // gate + windows
  poly(c, [[x - 11, y + 6], [x + 11, y + 6], [x + 11, y - 34], [x, y - 46], [x - 11, y - 34]], "#123a5c");
  c.fillStyle = `rgba(255,199,82,${0.75 + 0.25 * Math.sin(now / 600)})`;
  c.beginPath(); c.roundRect(x - 6, y - 30, 12, 34, 6); c.fill();
  if (glow) glowPool(c, x, y - 12, 44, "#fbbf24", 0.30);
  for (const wx of [-24, 24]) {
    c.fillStyle = "rgba(186,230,253,0.95)";
    c.beginPath(); c.roundRect(x + wx - 4, y - 66, 8, 15, 4); c.fill();
  }
  // banners
  for (const bx of [-30, 30]) {
    const wave = Math.sin(now / 420 + bx) * 2.4;
    poly(c, [[x + bx - 6, y - 76], [x + bx + 6, y - 76], [x + bx + 6 + wave, y - 44], [x + bx, y - 50], [x + bx - 6 + wave, y - 44]], bx < 0 ? "#b91c1c" : "#14532d");
    drawStar(c, x + bx + wave * 0.4, y - 64, 4, "#fbbf24", now);
  }
  void theme;
}
function drawRock(c: Ctx2D, x: number, y: number, s: number, theme: Theme, crystal = false, now = 0) {
  softShadow(c, x, y, 28 * s, 0.26);
  poly(c, [[x - 30 * s, y], [x - 20 * s, y - 26 * s], [x - 4 * s, y - 44 * s], [x + 16 * s, y - 38 * s], [x + 30 * s, y]], mix(theme.cliff, "#64748b", 0.45));
  poly(c, [[x - 4 * s, y - 44 * s], [x + 16 * s, y - 38 * s], [x + 30 * s, y], [x + 4 * s, y]], mix(theme.cliffDark, "#475569", 0.4));
  poly(c, [[x - 20 * s, y - 26 * s], [x - 4 * s, y - 44 * s], [x + 8 * s, y - 34 * s], [x - 6 * s, y - 24 * s]], "rgba(255,255,255,0.92)");
  c.strokeStyle = "rgba(51,65,85,0.5)";
  c.beginPath(); c.moveTo(x - 14 * s, y - 8 * s); c.lineTo(x - 4 * s, y - 24 * s); c.lineTo(x + 8 * s, y - 14 * s); c.stroke();
  if (crystal) drawCrystals(c, x + 12 * s, y - 4 * s, 0.8 * s, "#a5f3fc", now, true);
}
function drawCrystals(c: Ctx2D, x: number, y: number, s: number, color: string, now: number, glow: boolean) {
  if (glow) glowPool(c, x, y - 16 * s, 40 * s, color, 0.28 + 0.10 * Math.sin(now / 520 + x));
  const shards: [number, number, number][] = [[-14, 30, -0.3], [0, 46, 0], [14, 34, 0.32], [7, 22, 0.16], [-7, 20, -0.16]];
  for (const [ox, hgt, lean] of shards) {
    const bx = x + ox * s, tipX = bx + lean * hgt * s, tipY = y - hgt * s;
    poly(c, [[bx - 7 * s, y], [tipX, tipY], [bx + 1 * s, y]], mix(color, "#ffffff", 0.35));
    poly(c, [[bx + 1 * s, y], [tipX, tipY], [bx + 8 * s, y]], mix(color, "#0369a1", 0.28));
    c.strokeStyle = "rgba(255,255,255,0.75)";
    c.beginPath(); c.moveTo(tipX, tipY); c.lineTo(bx + 1 * s, y); c.stroke();
  }
  for (let i = 0; i < 4; i++) {
    c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(now / 460 + i * 2.1 + x));
    circ(c, x + (hash(i, 3, 9) - 0.5) * 36 * s, y - (14 + hash(i, 6, 9) * 34) * s, 1.8, "#ffffff");
  }
  c.globalAlpha = 1;
}
function drawSnowman(c: Ctx2D, x: number, y: number, s: number, now: number, grumpy = false) {
  softShadow(c, x, y, 20 * s, 0.24);
  const sway = Math.sin(now / 900 + x) * 1.6 * s;
  ell(c, x, y - 10 * s, 19 * s, 14 * s, "#ffffff");
  ell(c, x + sway * 0.4, y - 30 * s, 14 * s, 12 * s, "#f8fafc");
  circ(c, x + sway, y - 48 * s, 10.5 * s, "#ffffff");
  ell(c, x - 6 * s, y - 14 * s, 8 * s, 5 * s, "rgba(186,220,248,0.55)");
  // stick arms
  c.strokeStyle = "#6b4226"; c.lineWidth = 2.6 * s; c.lineCap = "round";
  const wave = Math.sin(now / 480 + x) * 4 * s;
  c.beginPath(); c.moveTo(x - 12 * s, y - 34 * s); c.lineTo(x - 26 * s, y - 46 * s + wave); c.stroke();
  c.beginPath(); c.moveTo(x + 12 * s, y - 34 * s); c.lineTo(x + 26 * s, y - 42 * s - wave); c.stroke();
  c.lineWidth = 1;
  // scarf + hat
  c.fillStyle = grumpy ? "#334155" : "#d63a2f";
  c.beginPath(); c.roundRect(x + sway - 10 * s, y - 41 * s, 20 * s, 6 * s, 3 * s); c.fill();
  c.fillRect(x + sway + 5 * s, y - 36 * s, 6 * s, 14 * s);
  c.fillStyle = "#1f2937";
  c.fillRect(x + sway - 11 * s, y - 58 * s, 22 * s, 4 * s);
  c.fillRect(x + sway - 7.5 * s, y - 72 * s, 15 * s, 15 * s);
  c.fillStyle = "#d63a2f";
  c.fillRect(x + sway - 7.5 * s, y - 61 * s, 15 * s, 4 * s);
  // face: carrot nose, coal eyes/buttons
  poly(c, [[x + sway + 2 * s, y - 49 * s], [x + sway + 17 * s, y - 46.5 * s], [x + sway + 2 * s, y - 44.5 * s]], "#f97316");
  circ(c, x + sway - 4 * s, y - 52 * s, 1.7 * s, "#111827");
  circ(c, x + sway + 4 * s, y - 52 * s, 1.7 * s, "#111827");
  if (grumpy) {
    c.strokeStyle = "#111827"; c.lineWidth = 1.8 * s;
    c.beginPath(); c.moveTo(x + sway - 7 * s, y - 56 * s); c.lineTo(x + sway - 1 * s, y - 54 * s); c.stroke();
    c.beginPath(); c.moveTo(x + sway + 7 * s, y - 56 * s); c.lineTo(x + sway + 1 * s, y - 54 * s); c.stroke();
    c.lineWidth = 1;
  }
  circ(c, x + sway * 0.4, y - 30 * s, 2 * s, "#111827");
  circ(c, x + sway * 0.4, y - 21 * s, 2 * s, "#111827");
}
function drawDecor(c: Ctx2D, kind: string, x: number, y: number, now: number, theme: Theme, glow: boolean, detail: number) {
  const seed = Math.round(x + y) % 7;
  switch (kind) {
    case "tree": drawTree(c, x, y, 0.98, now, theme, true); break;
    case "pine": drawTree(c, x, y, 1.08, now, theme, false, theme.pine === "#155e63" ? "frost" : "pine"); break;
    case "bigtree": {
      if (glow) glowPool(c, x, y - 60, 130, "#fbbf24", 0.20);
      drawTree(c, x, y, 1.85, now, theme, true);
      drawGift(c, x - 34, y + 6, 0.8, "#b91c1c", "#fbbf24", now);
      drawGift(c, x + 36, y + 8, 0.7, "#14532d", "#f472b6", now + 400);
      drawGift(c, x + 8, y + 12, 0.6, "#1d4ed8", "#ffffff", now + 800);
      break;
    }
    case "house": drawHouse(c, x, y, now, theme, glow, false, seed); break;
    case "workshop": {
      drawHouse(c, x, y, now, theme, glow, true, 1);
      // candy pillars + sign gear + gift stack
      for (const px of [-52, 52]) {
        c.fillStyle = "#ffffff";
        c.beginPath(); c.roundRect(x + px - 6, y - 54, 12, 54, 5); c.fill();
        c.strokeStyle = "#d63a2f"; c.lineWidth = 4;
        for (let i = 0; i < 4; i++) {
          c.beginPath(); c.moveTo(x + px - 6, y - 46 + i * 13); c.lineTo(x + px + 6, y - 52 + i * 13); c.stroke();
        }
        c.lineWidth = 1;
        circ(c, x + px, y - 60, 7, "#fbbf24");
      }
      drawGift(c, x, y - 118, 1.05, "#b91c1c", "#fbbf24", now);
      break;
    }
    case "castle": drawCastle(c, x, y, now, theme, glow); break;
    case "pillar": {
      softShadow(c, x, y, 17, 0.26);
      poly(c, [[x - 11, y], [x + 11, y], [x + 8, y - 64], [x - 8, y - 64]], "#dbeafe");
      poly(c, [[x, y], [x + 11, y], [x + 8, y - 64], [x, y - 64]], "#a8cdea");
      c.fillStyle = "#ffffff";
      c.beginPath(); c.roundRect(x - 14, y - 72, 28, 10, 3); c.fill();
      c.fillStyle = "#475569";
      c.beginPath(); c.roundRect(x - 10, y - 80, 20, 9, 3); c.fill();
      // brazier flame
      if (glow) glowPool(c, x, y - 84, 46, "#fb923c", 0.34 + 0.1 * Math.sin(now / 210 + x));
      const fl = Math.sin(now / 150 + x) * 2.4;
      poly(c, [[x - 7, y - 78], [x + fl, y - 104 - Math.abs(Math.sin(now / 260 + x)) * 7], [x + 7, y - 78]], "#f97316");
      poly(c, [[x - 4, y - 78], [x + fl * 0.6, y - 94], [x + 4, y - 78]], "#fbbf24");
      circ(c, x, y - 82, 3, "#fff7d6");
      break;
    }
    case "spire": drawCrystals(c, x, y, 1.25, "#bae6fd", now, glow); break;
    case "crystal": drawCrystals(c, x, y, 1.0, "#a5f3fc", now, glow); break;
    case "rock": drawRock(c, x, y, 1.05, theme, detail > 0 && seed % 3 === 0, now); break;
    case "mine": {
      softShadow(c, x, y, 44, 0.3);
      drawRock(c, x, y, 1.7, theme, false, now);
      // tunnel mouth with timber frame + lanterns + rails
      poly(c, [[x - 20, y], [x + 20, y], [x + 16, y - 44], [x, y - 56], [x - 16, y - 44]], "#0b1220");
      c.fillStyle = `rgba(255,180,80,${0.16 + 0.06 * Math.sin(now / 800)})`;
      c.beginPath(); c.ellipse(x, y - 16, 15, 20, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#6b4226"; c.lineWidth = 6; c.lineCap = "round";
      c.beginPath(); c.moveTo(x - 22, y); c.lineTo(x - 19, y - 46); c.lineTo(x, y - 58); c.lineTo(x + 19, y - 46); c.lineTo(x + 22, y); c.stroke();
      c.lineWidth = 1;
      c.strokeStyle = "#94a3b8"; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(x - 9, y); c.lineTo(x - 16, y + 20); c.stroke();
      c.beginPath(); c.moveTo(x + 9, y); c.lineTo(x + 16, y + 20); c.stroke();
      c.lineWidth = 1;
      for (const lx of [-26, 26]) {
        if (glow) glowPool(c, x + lx, y - 34, 30, "#fbbf24", 0.3);
        circ(c, x + lx, y - 34, 4.4, "#ffd66e");
        c.strokeStyle = "#334155"; c.strokeRect(x + lx - 5, y - 41, 10, 14);
      }
      break;
    }
    case "support": {
      c.strokeStyle = "#6b4226"; c.lineWidth = 6; c.lineCap = "round";
      c.beginPath(); c.moveTo(x - 20, y); c.lineTo(x - 20, y - 52); c.stroke();
      c.beginPath(); c.moveTo(x + 20, y); c.lineTo(x + 20, y - 52); c.stroke();
      c.beginPath(); c.moveTo(x - 26, y - 52); c.lineTo(x + 26, y - 52); c.stroke();
      c.lineWidth = 1;
      ell(c, x, y - 56, 27, 5, "rgba(255,255,255,0.85)");
      if (glow) glowPool(c, x, y - 40, 34, "#fbbf24", 0.26);
      circ(c, x, y - 40 + Math.sin(now / 700 + x) * 1.6, 4.6, "#ffd66e");
      break;
    }
    case "candy": {
      softShadow(c, x, y, 14, 0.22);
      c.strokeStyle = "#ffffff"; c.lineWidth = 11; c.lineCap = "round";
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 56); c.arc(x + 13, y - 56, 13, Math.PI, Math.PI * 2.15); c.stroke();
      c.strokeStyle = "#d63a2f"; c.lineWidth = 5;
      for (let i = 0; i < 4; i++) {
        c.beginPath(); c.moveTo(x - 5, y - 10 - i * 13); c.lineTo(x + 5, y - 16 - i * 13); c.stroke();
      }
      c.lineWidth = 1;
      break;
    }
    case "gifts": {
      drawGift(c, x - 14, y, 0.95, "#14532d", "#fbbf24", now);
      drawGift(c, x + 18, y + 4, 0.8, "#b91c1c", "#ffffff", now + 500);
      drawGift(c, x + 2, y - 22, 0.66, "#1d4ed8", "#f472b6", now + 900);
      break;
    }
    case "snowman": drawSnowman(c, x, y, 0.95, now); break;
    case "banner": {
      softShadow(c, x, y, 10, 0.2);
      c.strokeStyle = "#475569"; c.lineWidth = 3.6; c.lineCap = "round";
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 78); c.stroke();
      c.lineWidth = 1;
      const wave = Math.sin(now / 400 + x) * 3;
      poly(c, [[x, y - 78], [x + 30 + wave, y - 70], [x, y - 58]], "#7c3aed");
      drawStar(c, x + 11 + wave * 0.4, y - 68, 4.6, "#fbbf24", now);
      circ(c, x, y - 80, 3.6, "#f2b63c");
      break;
    }
    default: drawTree(c, x, y, 0.95, now, theme, true);
  }
}
function drawNode(c: Ctx2D, kind: string, labelText: string, x: number, y: number, now: number, theme: Theme, glow: boolean) {
  const pulse = 1 + Math.sin(now / 430 + x * 0.1) * 0.035;
  const lower = labelText.toLowerCase();
  if (kind === "tree") {
    const variant = lower.includes("starwood") ? "star" : lower.includes("frostwood") ? "frost" : "pine";
    drawTree(c, x, y, (lower.includes("ancient") ? 1.22 : 1.05) * pulse, now, theme, variant === "pine", variant);
    return;
  }
  if (lower.includes("snowbank")) {
    softShadow(c, x, y, 26, 0.2);
    ell(c, x, y - 8, 30, 15, "#ffffff");
    ell(c, x - 12, y - 14, 17, 10, "#f8fafc");
    ell(c, x + 13, y - 13, 15, 9, "#eef6ff");
    for (const [ox, oy] of [[-14, -20], [2, -24], [16, -18]] as [number, number][]) {
      circ(c, x + ox, y + oy, 6.4, "#ffffff");
      c.strokeStyle = "rgba(148,190,230,0.8)";
      c.beginPath(); c.arc(x + ox, y + oy, 6.4, 0.4, 2.4); c.stroke();
    }
    return;
  }
  if (lower.includes("bench") || lower.includes("rack") || lower.includes("bin") || lower.includes("stall")) {
    softShadow(c, x, y, 28, 0.24);
    // workbench / market stall with striped awning
    c.fillStyle = "#8a5a3b";
    c.beginPath(); c.roundRect(x - 27, y - 24, 54, 9, 3); c.fill();
    c.fillStyle = "#6e4527";
    c.fillRect(x - 24, y - 16, 6, 16); c.fillRect(x + 18, y - 16, 6, 16);
    for (const px of [-26, 26]) {
      c.strokeStyle = "#5b3a22"; c.lineWidth = 3.4;
      c.beginPath(); c.moveTo(x + px, y - 20); c.lineTo(x + px, y - 52); c.stroke();
    }
    c.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      poly(c, [[x - 32 + i * 11, y - 50], [x - 21 + i * 11, y - 50], [x - 18 + i * 11, y - 62], [x - 29 + i * 11, y - 62]], i % 2 ? "#ffffff" : "#d63a2f");
    }
    ell(c, x, y - 63, 32, 4, "rgba(255,255,255,0.9)");
    if (lower.includes("berry") || lower.includes("stall")) {
      for (let i = 0; i < 7; i++) circ(c, x - 18 + i * 6, y - 28 - (i % 2) * 3, 3.4, i % 3 ? "#7c3aed" : "#db2777");
    } else if (lower.includes("crystal") || lower.includes("bin")) {
      drawCrystals(c, x, y - 22, 0.55, "#a5f3fc", now, glow);
    } else {
      drawGift(c, x - 12, y - 22, 0.62, "#14532d", "#fbbf24", now);
      drawGift(c, x + 13, y - 22, 0.55, "#b91c1c", "#ffffff", now + 600);
    }
    if (glow) glowPool(c, x, y - 30, 42, "#fbbf24", 0.18);
    return;
  }
  switch (kind) {
    case "pond": {
      softShadow(c, x, y, 34, 0.18);
      ell(c, x, y - 2, 38, 17, mix(theme.water, "#ffffff", 0.3));
      ell(c, x, y - 3, 30, 12.5, mix(theme.water, "#0369a1", 0.22));
      // ice hole + shimmering reflection
      ell(c, x - 4, y - 4, 13, 6, "#0c4a6e");
      const shimmer = 0.4 + 0.4 * Math.abs(Math.sin(now / 640 + x));
      c.strokeStyle = `rgba(255,255,255,${shimmer})`; c.lineWidth = 2;
      c.beginPath(); c.moveTo(x - 26, y - 8); c.lineTo(x - 8, y - 11); c.stroke();
      c.beginPath(); c.moveTo(x + 8, y + 3); c.lineTo(x + 26, y); c.stroke();
      c.lineWidth = 1;
      // fishing rod + bobber
      c.strokeStyle = "#6b4226"; c.lineWidth = 2.6; c.lineCap = "round";
      c.beginPath(); c.moveTo(x + 24, y - 26); c.quadraticCurveTo(x + 10, y - 34, x - 4, y - 22); c.stroke();
      c.lineWidth = 1;
      c.strokeStyle = "rgba(255,255,255,0.8)";
      c.beginPath(); c.moveTo(x - 4, y - 22); c.lineTo(x - 4, y - 6 + Math.sin(now / 500) * 1.6); c.stroke();
      circ(c, x - 4, y - 5 + Math.sin(now / 500) * 1.6, 3.2, "#ef4444");
      circ(c, x - 4, y - 7 + Math.sin(now / 500) * 1.6, 3.2, "#ffffff");
      c.strokeStyle = "rgba(255,255,255,0.5)";
      c.beginPath(); c.ellipse(x - 4, y - 3, 9 + Math.sin(now / 500) * 2.4, 4, 0, 0, Math.PI * 2); c.stroke();
      // reeds
      c.strokeStyle = "#15803d"; c.lineWidth = 2;
      for (const rx of [-32, 30, 34]) {
        c.beginPath(); c.moveTo(x + rx, y - 2); c.quadraticCurveTo(x + rx + 3, y - 14, x + rx + 6, y - 20); c.stroke();
      }
      c.lineWidth = 1;
      break;
    }
    case "farm": {
      softShadow(c, x, y, 30, 0.2);
      ell(c, x, y - 2, 34, 15, "#7c5a3a");
      ell(c, x, y - 4, 29, 12, "#8a6a44");
      c.strokeStyle = "rgba(90,60,35,0.8)"; c.lineWidth = 2.4;
      for (let row = -1; row <= 1; row++) {
        c.beginPath(); c.moveTo(x - 26, y - 2 + row * 6); c.quadraticCurveTo(x, y - 6 + row * 6, x + 26, y - 2 + row * 6); c.stroke();
      }
      c.lineWidth = 1;
      const pumpkin = lower.includes("pumpkin");
      for (let i = 0; i < 5; i++) {
        const cx = x - 20 + i * 10, cy = y - 8 - (i % 2) * 5;
        if (pumpkin) {
          ell(c, cx, cy, 7.5, 6, "#f97316");
          c.strokeStyle = "rgba(154,52,18,0.7)";
          c.beginPath(); c.ellipse(cx, cy, 3.6, 6, 0, 0, Math.PI * 2); c.stroke();
          c.fillStyle = "#15803d"; c.fillRect(cx - 1.4, cy - 9, 2.8, 4);
        } else {
          poly(c, [[cx - 3.4, cy - 2], [cx + 3.4, cy - 2], [cx, cy + 9]], "#f97316");
          c.strokeStyle = "#22c55e"; c.lineWidth = 2;
          for (const a of [-0.5, 0, 0.5]) {
            c.beginPath(); c.moveTo(cx, cy - 3); c.lineTo(cx + a * 9, cy - 12); c.stroke();
          }
          c.lineWidth = 1;
        }
      }
      ell(c, x - 18, y + 4, 12, 3.6, "rgba(255,255,255,0.75)");
      ell(c, x + 16, y + 5, 10, 3.2, "rgba(255,255,255,0.7)");
      break;
    }
    case "berry": {
      softShadow(c, x, y, 24, 0.24);
      for (const [ox, oy, r] of [[-14, -14, 15], [13, -13, 14], [0, -26, 17], [-6, -8, 13], [9, -24, 12]] as [number, number, number][]) {
        circ(c, x + ox * pulse, y + oy * pulse, r * pulse, "#166534");
        circ(c, x + ox * pulse - 4, y + oy * pulse - 5, r * 0.55, "#1e8a4c");
      }
      ell(c, x, y - 40 * pulse, 15, 6, "rgba(255,255,255,0.92)");
      for (let i = 0; i < 11; i++) {
        const bx = x + (hash(i, 7, 4) - 0.5) * 38;
        const by = y - 8 - hash(i, 9, 4) * 30;
        circ(c, bx, by, 3.3, i % 3 ? "#7c3aed" : "#db2777");
        circ(c, bx - 1, by - 1.2, 1.1, "rgba(255,255,255,0.9)");
      }
      break;
    }
    case "chest": {
      softShadow(c, x, y, 26, 0.28);
      if (glow) glowPool(c, x, y - 18, 52, "#fbbf24", 0.30 + 0.1 * Math.sin(now / 460));
      const bob = Math.sin(now / 420) * 1.6;
      c.fillStyle = "#7c4a24";
      c.beginPath(); c.roundRect(x - 24, y - 26 + bob, 48, 26, 4); c.fill();
      c.fillStyle = "#96602f";
      c.beginPath(); c.roundRect(x - 24, y - 40 + bob, 48, 17, 8); c.fill();
      c.fillStyle = "#f2b63c";
      c.fillRect(x - 24, y - 27 + bob, 48, 5);
      c.fillRect(x - 4, y - 40 + bob, 8, 40);
      c.beginPath(); c.roundRect(x - 7, y - 26 + bob, 14, 13, 3); c.fill();
      circ(c, x, y - 20 + bob, 3.2, "#5b3a06");
      for (let i = 0; i < 5; i++) {
        c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(now / 380 + i * 1.7));
        drawStar(c, x - 26 + i * 13, y - 48 - (i % 2) * 8 + bob, 3.4, "#fde68a", now);
      }
      c.globalAlpha = 1;
      break;
    }
    case "present":
      if (glow) glowPool(c, x, y - 16, 46, "#fbbf24", 0.28 + 0.1 * Math.sin(now / 460 + x));
      drawGift(c, x, y, 1.18 * pulse, "#b91c1c", "#fbbf24", now);
      break;
    default: {
      // mineral veins
      const colors: Record<string, string> = { crystal: "#a5f3fc", iron: "#d08a4e", silver: "#e5e7eb", gold: "#fbbf24", gem: "#67e8f9" };
      drawRock(c, x, y, 1.02 * pulse, theme, false, now);
      drawCrystals(c, x, y - 6, 0.92 * pulse, colors[kind] ?? "#a5f3fc", now, glow);
    }
  }
}

// ---- characters ----
interface FigureStyle {
  coat: string; trim: string; skin: string; hair: string;
  hat: "santa" | "elf" | "hood" | "crown" | "helmet" | "cap" | "none";
  beard?: string; gown?: boolean; armor?: boolean; apron?: boolean;
  accessory?: "staff" | "hammer" | "scroll" | "shield" | "bow" | "keys" | "flag" | "lamp" | "sack" | "none";
  scale?: number;
}
function drawFigure(c: Ctx2D, x: number, y: number, now: number, style: FigureStyle,
  opts: { moving?: boolean; phase?: number; facing?: number; atkT?: number; hitT?: number; weapon?: string; cape?: string } = {}) {
  const s = style.scale ?? 1;
  const moving = !!opts.moving;
  const phase = opts.phase ?? now / 300;
  const facing = opts.facing ?? 1;
  const atkT = opts.atkT ?? 1;
  const hitT = opts.hitT ?? 1;
  const bob = moving ? Math.abs(Math.sin(phase)) * 4.4 : Math.sin(now / 620 + x * 0.05) * 1.5;
  const swing = moving ? Math.sin(phase) * 7 : Math.sin(now / 900 + x) * 1.6;
  softShadow(c, x, y, 17 * s, 0.30);
  c.save();
  c.translate(x, y);
  c.scale(facing * s, s);
  if (opts.cape) {
    const flutter = Math.sin(now / 380 + x) * 3 + (moving ? 5 : 0);
    poly(c, [[-8, -42 - bob], [-19 - flutter, -8 - bob * 0.4], [-6, -12 - bob * 0.4]], opts.cape);
  }
  // legs + boots
  if (!style.gown) {
    c.fillStyle = "#334155";
    c.beginPath(); c.roundRect(-10 + swing * 0.55, -17 - bob * 0.35, 7.5, 14, 3); c.fill();
    c.beginPath(); c.roundRect(2.5 - swing * 0.55, -17 - bob * 0.35, 7.5, 14, 3); c.fill();
    c.fillStyle = "#3b2413";
    c.beginPath(); c.roundRect(-11 + swing * 0.55, -5 - bob * 0.35, 10, 5.4, 2.4); c.fill();
    c.beginPath(); c.roundRect(1.5 - swing * 0.55, -5 - bob * 0.35, 10, 5.4, 2.4); c.fill();
  }
  // body / gown
  if (style.gown) {
    const g = c.createLinearGradient(0, -46 - bob, 0, 0);
    g.addColorStop(0, mix(style.coat, "#ffffff", 0.25));
    g.addColorStop(1, style.coat);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-9, -44 - bob);
    c.quadraticCurveTo(-19, -18 - bob * 0.4, -21, -1);
    c.quadraticCurveTo(0, 4, 21, -1);
    c.quadraticCurveTo(19, -18 - bob * 0.4, 9, -44 - bob);
    c.closePath(); c.fill();
    c.fillStyle = "rgba(255,255,255,0.85)";
    c.beginPath(); c.ellipse(0, -1.5, 20, 3.6, 0, 0, Math.PI * 2); c.fill();
    drawStar(c, 0, -30 - bob, 4.4, "#fbbf24", now);
  } else {
    const g = c.createLinearGradient(0, -46 - bob, 0, -12 - bob);
    g.addColorStop(0, mix(style.coat, "#ffffff", 0.22));
    g.addColorStop(1, mix(style.coat, "#000000", 0.14));
    c.fillStyle = g;
    c.beginPath(); c.roundRect(-13.5, -45 - bob, 27, 31, 10); c.fill();
    if (style.armor) {
      c.fillStyle = "rgba(203,225,245,0.92)";
      c.beginPath(); c.roundRect(-11, -43 - bob, 22, 20, 8); c.fill();
      c.strokeStyle = "rgba(100,150,200,0.8)";
      c.beginPath(); c.moveTo(0, -43 - bob); c.lineTo(0, -24 - bob); c.stroke();
      drawStar(c, 0, -35 - bob, 4, "#38bdf8", now);
    }
    if (style.apron) {
      c.fillStyle = "#f5ead6";
      c.beginPath(); c.roundRect(-9, -38 - bob, 18, 22, 4); c.fill();
    }
    // fur trim + belt
    c.fillStyle = style.trim;
    c.fillRect(-2.4, -45 - bob, 4.8, 27);
    c.fillRect(-13.5, -19 - bob, 27, 5);
    c.fillStyle = "#f2b63c";
    c.beginPath(); c.roundRect(-4.4, -20.4 - bob, 8.8, 7.6, 2); c.fill();
    c.fillStyle = "#5b3a06";
    c.fillRect(-2, -18.4 - bob, 4, 3.6);
  }
  // arms (attack arm swings forward)
  const atkSwing = atkT < 1 ? Math.sin(atkT * Math.PI) : 0;
  c.fillStyle = mix(style.coat, "#000000", 0.08);
  c.save();
  c.translate(-13, -42 - bob);
  c.rotate((swing * 0.045) + 0.12);
  c.beginPath(); c.roundRect(-3.6, 0, 7.4, 21, 3.6); c.fill();
  circ(c, 0, 22, 4.2, style.skin);
  c.restore();
  c.save();
  c.translate(13, -42 - bob);
  c.rotate(-swing * 0.045 - 0.12 - atkSwing * 1.9);
  c.beginPath(); c.roundRect(-3.6, 0, 7.4, 21, 3.6); c.fill();
  circ(c, 0, 22, 4.2, style.skin);
  // weapon / accessory in hand
  const held = opts.weapon ?? (style.accessory !== "none" ? style.accessory : undefined);
  if (held) drawHeld(c, held, 2, 24, now, atkSwing);
  c.restore();
  if (style.accessory === "sack") {
    ell(c, -19, -30 - bob, 11, 14, "#14532d");
    circ(c, -19, -45 - bob, 5, "#166534");
    drawGift(c, -21, -40 - bob, 0.42, "#b91c1c", "#fbbf24", now);
  }
  if (style.accessory === "shield") {
    poly(c, [[-24, -40 - bob], [-11, -40 - bob], [-11, -22 - bob], [-17.5, -13 - bob], [-24, -22 - bob]], "#b91c1c");
    c.strokeStyle = "#f2b63c"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-24, -40 - bob); c.lineTo(-11, -40 - bob); c.lineTo(-11, -22 - bob); c.lineTo(-17.5, -13 - bob); c.lineTo(-24, -22 - bob);
    c.closePath(); c.stroke(); c.lineWidth = 1;
    drawStar(c, -17.5, -30 - bob, 4.4, "#fbbf24", now);
  }
  // head
  const hy = -56 - bob;
  circ(c, 0, hy, 11.5, style.skin);
  ell(c, -6.4, hy + 4.4, 3.2, 2, "rgba(244,114,182,0.45)");
  ell(c, 6.4, hy + 4.4, 3.2, 2, "rgba(244,114,182,0.45)");
  // hair sides
  c.fillStyle = style.hair;
  c.beginPath(); c.arc(0, hy - 2.6, 11.5, Math.PI * 1.02, Math.PI * 1.98); c.fill();
  c.beginPath(); c.roundRect(-11.5, hy - 5, 4.4, style.gown ? 22 : 13, 2); c.fill();
  c.beginPath(); c.roundRect(7.1, hy - 5, 4.4, style.gown ? 22 : 13, 2); c.fill();
  if (style.beard) {
    c.fillStyle = style.beard;
    c.beginPath();
    c.moveTo(-9.5, hy + 1);
    c.quadraticCurveTo(-8, hy + 19, 0, hy + 23);
    c.quadraticCurveTo(8, hy + 19, 9.5, hy + 1);
    c.quadraticCurveTo(0, hy + 8, -9.5, hy + 1);
    c.closePath(); c.fill();
  }
  // face (blink)
  const blink = (now + x * 37) % 3400 < 130;
  c.fillStyle = "#1f2937";
  if (blink) {
    c.fillRect(-5.6, hy - 0.6, 3.4, 1.3);
    c.fillRect(2.2, hy - 0.6, 3.4, 1.3);
  } else {
    circ(c, -3.9, hy - 0.4, 1.75, "#1f2937");
    circ(c, 3.9, hy - 0.4, 1.75, "#1f2937");
    circ(c, -3.3, hy - 1.1, 0.62, "#ffffff");
    circ(c, 4.5, hy - 1.1, 0.62, "#ffffff");
  }
  if (!style.beard) {
    c.strokeStyle = "#b45309"; c.lineWidth = 1.5; c.lineCap = "round";
    c.beginPath(); c.arc(0, hy + 3.4, 4, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    c.lineWidth = 1;
  }
  // hats
  if (style.hat === "santa") {
    poly(c, [[-11.5, hy - 7], [3, hy - 27], [13, hy - 7]], "#d63a2f");
    poly(c, [[3, hy - 27], [13, hy - 7], [7, hy - 7]], "#b91c1c");
    c.fillStyle = "#ffffff";
    c.beginPath(); c.roundRect(-12.5, hy - 10.5, 25, 6.4, 3.2); c.fill();
    circ(c, 4, hy - 27, 4.8, "#ffffff");
  } else if (style.hat === "elf") {
    // pointy ears + curled hat
    poly(c, [[-11, hy - 2], [-19, hy - 8], [-10.5, hy + 3]], style.skin);
    poly(c, [[11, hy - 2], [19, hy - 8], [10.5, hy + 3]], style.skin);
    poly(c, [[-11, hy - 7], [8, hy - 30], [12, hy - 7]], "#1e8a4c");
    c.fillStyle = "#f2b63c";
    c.beginPath(); c.roundRect(-12, hy - 10.5, 24, 5.6, 2.8); c.fill();
    circ(c, 9, hy - 30, 3.8, "#fbbf24");
  } else if (style.hat === "hood") {
    c.strokeStyle = mix(style.coat, "#000000", 0.15); c.lineWidth = 6;
    c.beginPath(); c.arc(0, hy - 1, 12.4, Math.PI * 0.95, Math.PI * 2.05); c.stroke();
    c.lineWidth = 1;
    poly(c, [[-4, hy - 13], [7, hy - 24], [10, hy - 10]], mix(style.coat, "#000000", 0.1));
  } else if (style.hat === "crown") {
    poly(c, [[-9, hy - 9], [-9, hy - 19], [-4.5, hy - 12.5], [0, hy - 21], [4.5, hy - 12.5], [9, hy - 19], [9, hy - 9]], "#f2b63c");
    circ(c, 0, hy - 13, 2.4, "#38bdf8");
    circ(c, -6, hy - 12, 1.8, "#f472b6");
    circ(c, 6, hy - 12, 1.8, "#4ade80");
  } else if (style.hat === "helmet") {
    c.fillStyle = "#cbd5e1";
    c.beginPath(); c.arc(0, hy - 2, 12, Math.PI, Math.PI * 2); c.fill();
    c.fillRect(-12, hy - 4, 24, 4.4);
    circ(c, 0, hy - 15, 3.6, "#fbbf24");
    glowPool(c, 0, hy - 15, 15, "#fbbf24", 0.4);
    c.fillStyle = "#94a3b8";
    c.fillRect(-2, hy - 14, 4, 9);
  } else if (style.hat === "cap") {
    c.fillStyle = style.coat;
    c.beginPath(); c.arc(0, hy - 3, 11.6, Math.PI, Math.PI * 2); c.fill();
    ell(c, 8, hy - 4, 8.5, 2.8, mix(style.coat, "#000000", 0.2));
    circ(c, 0, hy - 14.5, 3, "#ffffff");
  }
  // hit flash
  if (hitT < 1) {
    c.globalAlpha = 0.42 * (1 - hitT);
    ell(c, 0, -38 - bob, 17, 30, "#ffffff");
    c.globalAlpha = 1;
  }
  c.restore();
}
function drawHeld(c: Ctx2D, held: string, x: number, y: number, now: number, atkSwing: number) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.5 - atkSwing * 0.7);
  if (held.includes("candy")) {
    c.strokeStyle = "#ffffff"; c.lineWidth = 6; c.lineCap = "round";
    c.beginPath(); c.moveTo(0, 4); c.lineTo(0, -26); c.arc(7, -26, 7, Math.PI, Math.PI * 2.1); c.stroke();
    c.strokeStyle = "#d63a2f"; c.lineWidth = 3;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-3, -4 - i * 8); c.lineTo(3, -8 - i * 8); c.stroke(); }
  } else if (held === "staff") {
    c.strokeStyle = "#7dd3fc"; c.lineWidth = 3.4; c.lineCap = "round";
    c.beginPath(); c.moveTo(0, 14); c.lineTo(0, -34); c.stroke();
    drawStar(c, 0, -40, 6.4, "#7dd3fc", now);
  } else if (held === "hammer") {
    c.strokeStyle = "#6b4226"; c.lineWidth = 4; c.lineCap = "round";
    c.beginPath(); c.moveTo(0, 8); c.lineTo(0, -20); c.stroke();
    c.fillStyle = "#94a3b8";
    c.beginPath(); c.roundRect(-10, -30, 20, 11, 3); c.fill();
  } else if (held === "scroll") {
    c.fillStyle = "#f5ead6";
    c.beginPath(); c.roundRect(-6, -26, 12, 28, 4); c.fill();
    c.strokeStyle = "#b45309";
    c.beginPath(); c.moveTo(-3, -19); c.lineTo(3, -19); c.moveTo(-3, -13); c.lineTo(3, -13); c.moveTo(-3, -7); c.lineTo(2, -7); c.stroke();
    circ(c, 0, -1, 3, "#d63a2f");
  } else if (held === "bow") {
    c.strokeStyle = "#6b4226"; c.lineWidth = 3;
    c.beginPath(); c.arc(2, -12, 19, -1.25, 1.25); c.stroke();
    c.strokeStyle = "rgba(255,255,255,0.85)"; c.lineWidth = 1.2;
    const topX = 2 + Math.cos(-1.25) * 19, topY = -12 + Math.sin(-1.25) * 19;
    const botX = 2 + Math.cos(1.25) * 19, botY = -12 + Math.sin(1.25) * 19;
    c.beginPath(); c.moveTo(topX, topY); c.lineTo(botX, botY); c.stroke();
  } else if (held === "keys") {
    c.strokeStyle = "#f2b63c"; c.lineWidth = 2.6;
    c.beginPath(); c.arc(0, -6, 6, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(3, -1); c.lineTo(7, 9); c.moveTo(7, 5); c.lineTo(11, 5); c.moveTo(7, 9); c.lineTo(11, 9); c.stroke();
  } else if (held === "flag") {
    c.strokeStyle = "#475569"; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(0, 12); c.lineTo(0, -30); c.stroke();
    const wave = Math.sin(now / 320) * 2;
    poly(c, [[0, -30], [17 + wave, -25], [0, -19]], "#111827");
    poly(c, [[0, -30], [17 + wave, -25], [0, -25]], "#ffffff");
  } else if (held === "lamp") {
    glowPool(c, 0, -14, 24, "#fbbf24", 0.42);
    c.fillStyle = "#ffd66e";
    c.beginPath(); c.roundRect(-5.5, -22, 11, 15, 3); c.fill();
    c.strokeStyle = "#334155"; c.strokeRect(-5.5, -22, 11, 15);
  } else if (held.includes("pick")) {
    c.strokeStyle = "#6b4226"; c.lineWidth = 3.6; c.lineCap = "round";
    c.beginPath(); c.moveTo(0, 8); c.lineTo(0, -22); c.stroke();
    c.strokeStyle = held.includes("starforged") ? "#fbbf24" : held.includes("crystal") ? "#a5f3fc" : "#cbd5e1";
    c.lineWidth = 4.4;
    c.beginPath(); c.arc(0, -16, 15, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
  } else if (held.includes("axe")) {
    c.strokeStyle = "#6b4226"; c.lineWidth = 3.6; c.lineCap = "round";
    c.beginPath(); c.moveTo(0, 8); c.lineTo(0, -24); c.stroke();
    poly(c, [[0, -28], [14, -22], [13, -8], [0, -12]], "#cbd5e1");
  } else {
    // sword family
    const blade = held.includes("aurora") ? "#c084fc" : held.includes("frost") || held.includes("royal") ? "#7dd3fc" : "#e2e8f0";
    if (held.includes("aurora") || held.includes("frost")) glowPool(c, 0, -20, 26, blade, 0.4);
    poly(c, [[-2.6, -6], [0, -34], [2.6, -6]], blade);
    c.fillStyle = "#f2b63c";
    c.beginPath(); c.roundRect(-7, -8, 14, 3.6, 1.8); c.fill();
    c.fillStyle = "#5b3a22";
    c.fillRect(-1.8, -5, 3.6, 9);
    circ(c, 0, 5, 2.8, "#f2b63c");
  }
  c.restore();
  c.lineWidth = 1;
}
function drawHero(c: Ctx2D, x: number, y: number, ch: CharState, now: number, moving: boolean,
  phase: number, facing: number, atkT: number, hitT: number, glow: boolean) {
  const outfitId = ch.equipment.outfit ?? "";
  const coat = outfitId === "santa_suit" ? "#c62828"
    : outfitId === "elf_outfit" ? "#1e8a4c"
    : outfitId === "frost_armor" ? "#2563eb"
    : outfitId === "snow_cape" || outfitId === "champion_cape" ? "#0ea5e9"
    : OUTFITS[ch.outfit] ?? "#d63a2f";
  const hat = outfitId === "elf_outfit" ? "elf" : outfitId === "frost_armor" ? "helmet" : "santa";
  const ap = ch.expansion?.appearance;
  const capeColors: Record<string, string> = { red: "#b91c1c", green: "#166534", blue: "#1d4ed8", purple: "#7c3aed", gold: "#d99a16" };
  const cape = ap && ap.cape !== "none" ? capeColors[ap.cape]
    : outfitId.includes("cape") ? (outfitId === "champion_cape" ? "#7c3aed" : "#e0f2fe") : undefined;
  if (glow && ch.equipment.weapon?.includes("aurora")) glowPool(c, x, y - 36, 52, "#c084fc", 0.22);
  if (glow && ap && ap.aura !== "none") {
    const auraColor = ap.aura === "gold" ? "#f2b63c" : ap.aura === "frost" ? "#7dd3fc"
      : ap.aura === "aurora" ? "#34d399" : ap.aura === "crimson" ? "#ef4444" : "#ffe9a8";
    glowPool(c, x, y - 30, 58, auraColor, 0.30 + 0.10 * Math.sin(now / 420));
  }
  drawFigure(c, x, y, now, {
    coat, trim: "#ffffff", skin: ap?.skin ?? "#f2c79b", hair: HAIRS[ch.hair] ?? "#6b4226",
    hat, armor: outfitId === "frost_armor" || outfitId === "dragonheart_armor",
  }, { moving, phase, facing, atkT, hitT, weapon: ch.equipment.weapon ?? ch.equipment.tool, cape });
  // Kingdom 2.0 accessory + hair style accents.
  if (ap) {
    const hairColor = HAIRS[ch.hair] ?? "#6b4226";
    if (ap.hairStyle === "spiky") {
      poly(c, [[x - 9, y - 66], [x - 4, y - 80], [x, y - 67]], hairColor);
      poly(c, [[x, y - 67], [x + 5, y - 81], [x + 9, y - 66]], hairColor);
    } else if (ap.hairStyle === "long") {
      c.fillStyle = hairColor;
      c.beginPath(); c.roundRect(x - 13, y - 64, 6, 30, 3); c.fill();
      c.beginPath(); c.roundRect(x + 7, y - 64, 6, 30, 3); c.fill();
    } else if (ap.hairStyle === "bun") {
      circ(c, x, y - 76, 6, hairColor);
    }
    if (ap.accessory === "scarf") {
      c.fillStyle = "#b91c1c";
      c.beginPath(); c.roundRect(x - 10, y - 52, 20, 7, 3); c.fill();
      c.fillRect(x + 4, y - 46, 6, 14);
    } else if (ap.accessory === "earmuffs") {
      circ(c, x - 12, y - 62, 5.5, "#f472b6");
      circ(c, x + 12, y - 62, 5.5, "#f472b6");
    } else if (ap.accessory === "santa_hat") {
      poly(c, [[x - 11, y - 70], [x + 11, y - 70], [x + 16, y - 88]], "#c62828");
      circ(c, x + 16, y - 88, 4, "#ffffff");
      c.fillStyle = "#ffffff"; c.fillRect(x - 11, y - 72, 22, 5);
    } else if (ap.accessory === "star_pin") {
      circ(c, x + 7, y - 44, 3.4, "#ffe9a8");
    }
  }
}
const NPC_STYLES: Record<string, FigureStyle> = {
  santa: { coat: "#c62828", trim: "#ffffff", skin: "#f2c79b", hair: "#ffffff", hat: "santa", beard: "#ffffff", accessory: "sack", scale: 1.14 },
  merchant: { coat: "#14532d", trim: "#f2b63c", skin: "#e8b48a", hair: "#3b2413", hat: "santa", apron: true },
  elf: { coat: "#1e8a4c", trim: "#f2b63c", skin: "#f2c79b", hair: "#b84a1e", hat: "elf", accessory: "hammer", scale: 0.92 },
  miner: { coat: "#92600f", trim: "#fde68a", skin: "#d99a68", hair: "#4a2c17", hat: "helmet", beard: "#6b4226", accessory: "lamp" },
  queen: { coat: "#38bdf8", trim: "#ffffff", skin: "#f7d7b5", hair: "#e8f4ff", hat: "crown", gown: true, accessory: "staff", scale: 1.1 },
  innkeeper: { coat: "#9d2c4a", trim: "#ffffff", skin: "#e8b48a", hair: "#5b3a22", hat: "cap", apron: true },
  smith: { coat: "#475569", trim: "#94a3b8", skin: "#c98a5a", hair: "#222222", hat: "none", beard: "#334155", apron: true, accessory: "hammer", scale: 1.08 },
  questmaster: { coat: "#6d28d9", trim: "#f2b63c", skin: "#f2c79b", hair: "#e8c766", hat: "hood", accessory: "scroll" },
  guildmaster: { coat: "#1e3a5f", trim: "#f2b63c", skin: "#d99a68", hair: "#222222", hat: "none", armor: true, accessory: "shield", scale: 1.08 },
  festival_host: { coat: "#db2777", trim: "#ffffff", skin: "#f2c79b", hair: "#7c2d12", hat: "elf" },
  ranger: { coat: "#166534", trim: "#a7f3d0", skin: "#e8b48a", hair: "#3b2413", hat: "hood", accessory: "bow" },
  foreman: { coat: "#b45309", trim: "#fde68a", skin: "#c98a5a", hair: "#222222", hat: "helmet", beard: "#222222", accessory: "lamp", scale: 1.06 },
  delivery_chief: { coat: "#b91c1c", trim: "#ffffff", skin: "#d99a68", hair: "#3b2413", hat: "cap", accessory: "scroll" },
  project_elf: { coat: "#db2777", trim: "#ffffff", skin: "#f2c79b", hair: "#e8c766", hat: "elf", accessory: "hammer", scale: 0.92 },
  dungeon_keeper: { coat: "#1e293b", trim: "#7dd3fc", skin: "#cbd5e1", hair: "#94a3b8", hat: "hood", accessory: "keys", scale: 1.06 },
  arena_ref: { coat: "#111827", trim: "#ffffff", skin: "#e8b48a", hair: "#222222", hat: "cap", accessory: "flag" },
  trial_keeper: { coat: "#0e7490", trim: "#a5f3fc", skin: "#f2c79b", hair: "#b84a1e", hat: "cap", accessory: "lamp" },
  capital_herald: { coat: "#92400e", trim: "#f2b63c", skin: "#e8b48a", hair: "#3b2413", hat: "cap", accessory: "scroll" },
  forest_keeper: { coat: "#14532d", trim: "#fde68a", skin: "#f2c79b", hair: "#e8c766", hat: "hood", accessory: "staff" },
  highland_scout: { coat: "#155e75", trim: "#a5f3fc", skin: "#d99a68", hair: "#222222", hat: "hood", accessory: "bow" },
  cavern_singer: { coat: "#6d28d9", trim: "#e9d5ff", skin: "#f7d7b5", hair: "#7c3aed", hat: "hood", accessory: "lamp" },
  temple_scholar: { coat: "#854d0e", trim: "#fde68a", skin: "#e8b48a", hair: "#94a3b8", hat: "cap", beard: "#e2e8f0", accessory: "scroll" },
  citadel_commander: { coat: "#7f1d1d", trim: "#fca5a5", skin: "#c98a5a", hair: "#222222", hat: "helmet", armor: true, accessory: "shield", scale: 1.08 },
  dragon_keeper: { coat: "#0e7490", trim: "#bae6fd", skin: "#f2c79b", hair: "#0ea5e9", hat: "hood", accessory: "staff" },
  palace_steward: { coat: "#1e3a8a", trim: "#ffe9a8", skin: "#f7d7b5", hair: "#e8c766", hat: "crown", gown: true, accessory: "scroll", scale: 1.06 },
};
function drawNpc(c: Ctx2D, id: string, role: string, x: number, y: number, now: number, glow: boolean) {
  if (id === "banker") { drawOwl(c, x, y, now, 1.35, true); return; }
  const style = NPC_STYLES[id] ?? {
    coat: role.includes("Shop") ? "#14532d" : "#6d28d9", trim: "#ffffff",
    skin: "#f2c79b", hair: "#6b4226", hat: "santa" as const,
  };
  if (glow) glowPool(c, x, y, 40, "#fbbf24", 0.13);
  // gentle idle sway + occasional wave for santa/host
  const wave = (id === "santa" || id === "festival_host") && (now % 5200) < 1500;
  drawFigure(c, x, y, now, style, { phase: now / 620, atkT: wave ? (now % 1500) / 1500 : 1 });
}
function drawOwl(c: Ctx2D, x: number, y: number, now: number, s: number, banker = false) {
  softShadow(c, x, y, 16 * s, 0.26);
  const bob = Math.sin(now / 560 + x) * 2 * s;
  ell(c, x, y - 22 * s + bob, 15 * s, 19 * s, "#8a5a3b");
  ell(c, x, y - 16 * s + bob, 10 * s, 12 * s, "#f5ead6");
  const flap = Math.sin(now / 420 + x) * 4 * s;
  ell(c, x - 15 * s, y - 24 * s + bob + flap * 0.3, 6 * s, 13 * s, "#6e4527");
  ell(c, x + 15 * s, y - 24 * s + bob - flap * 0.3, 6 * s, 13 * s, "#6e4527");
  circ(c, x, y - 42 * s + bob, 12.5 * s, "#9a6a44");
  poly(c, [[x - 11 * s, y - 50 * s + bob], [x - 5 * s, y - 60 * s + bob], [x - 2 * s, y - 50 * s + bob]], "#6e4527");
  poly(c, [[x + 11 * s, y - 50 * s + bob], [x + 5 * s, y - 60 * s + bob], [x + 2 * s, y - 50 * s + bob]], "#6e4527");
  const blink = (now + x * 29) % 3800 < 140;
  circ(c, x - 5 * s, y - 43 * s + bob, 4.6 * s, "#ffffff");
  circ(c, x + 5 * s, y - 43 * s + bob, 4.6 * s, "#ffffff");
  if (!blink) {
    circ(c, x - 5 * s, y - 43 * s + bob, 2.4 * s, "#111827");
    circ(c, x + 5 * s, y - 43 * s + bob, 2.4 * s, "#111827");
  }
  poly(c, [[x - 3 * s, y - 38 * s + bob], [x + 3 * s, y - 38 * s + bob], [x, y - 33 * s + bob]], "#f59e0b");
  if (banker) {
    // spectacles + bow tie + coin
    c.strokeStyle = "#f2b63c"; c.lineWidth = 1.8 * s;
    c.beginPath(); c.arc(x - 5 * s, y - 43 * s + bob, 5.6 * s, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(x + 5 * s, y - 43 * s + bob, 5.6 * s, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 1;
    poly(c, [[x, y - 29 * s + bob], [x - 8 * s, y - 33 * s + bob], [x - 8 * s, y - 25 * s + bob]], "#b91c1c");
    poly(c, [[x, y - 29 * s + bob], [x + 8 * s, y - 33 * s + bob], [x + 8 * s, y - 25 * s + bob]], "#b91c1c");
    circ(c, x + 14 * s, y - 14 * s + bob, 5.4 * s, "#f2b63c");
    c.fillStyle = "#5b3a06"; c.font = `900 ${8 * s}px system-ui, sans-serif`; c.textAlign = "center";
    c.fillText("S", x + 14 * s, y - 11 * s + bob);
  }
  c.fillStyle = "#f59e0b";
  ell(c, x - 6 * s, y - 1 * s, 5 * s, 2.4 * s, "#f59e0b");
  ell(c, x + 6 * s, y - 1 * s, 5 * s, 2.4 * s, "#f59e0b");
}
function drawPet(c: Ctx2D, kind: string, x: number, y: number, now: number, moving: boolean, facing: number) {
  const hop = moving ? Math.abs(Math.sin(now / 150)) * 5 : Math.sin(now / 620 + x) * 1.4;
  softShadow(c, x, y, 12, 0.24);
  c.save();
  c.translate(x, y - hop);
  c.scale(facing, 1);
  if (kind === "penguin") {
    ell(c, 0, -13, 10.5, 14, "#1e293b");
    ell(c, 1.5, -10, 7, 10, "#ffffff");
    circ(c, 1, -27, 8, "#1e293b");
    ell(c, 3, -25, 5.4, 4.6, "#ffffff");
    circ(c, 4.4, -27, 1.6, "#111827");
    poly(c, [[7, -25], [13, -23.4], [7, -21.6]], "#f59e0b");
    const flap = Math.sin(now / (moving ? 130 : 520)) * 0.5;
    c.save(); c.translate(-8, -18); c.rotate(0.5 + flap);
    ell(c, 0, 6, 3.6, 8, "#334155"); c.restore();
    c.fillStyle = "#d63a2f";
    c.beginPath(); c.roundRect(-6, -21.5, 13, 4.6, 2.3); c.fill();
    ell(c, -4, -0.5, 5, 2.2, "#f59e0b");
    ell(c, 5, -0.5, 5, 2.2, "#f59e0b");
  } else if (kind === "fox") {
    const wag = Math.sin(now / 300) * 4;
    ell(c, -15, -13 + wag * 0.3, 11, 6, "#f8fafc");
    ell(c, -8, -13, 8, 6.4, "#e2e8f0");
    ell(c, 0, -12, 14, 8.6, "#f1f5f9");
    circ(c, 13, -19, 8.4, "#f8fafc");
    poly(c, [[7, -25], [9, -34], [13, -26]], "#e2e8f0");
    poly(c, [[14, -26], [19, -33], [20, -24]], "#e2e8f0");
    poly(c, [[18, -17], [27, -14.5], [18, -12]], "#f8fafc");
    circ(c, 26, -14.6, 1.9, "#111827");
    circ(c, 15.5, -20, 1.7, "#111827");
    ell(c, 10, -15.5, 3, 1.8, "rgba(244,114,182,0.4)");
    c.fillStyle = "#cbd5e1";
    const lp = moving ? Math.sin(now / 130) * 3.4 : 0;
    c.fillRect(-9 + lp, -7, 4.4, 7); c.fillRect(6 - lp, -7, 4.4, 7);
  } else if (kind === "reindeer") {
    drawReindeer(c, 0, 0, now, moving, 0.62);
  } else if (kind === "owl") {
    c.restore();
    drawOwl(c, x, y - hop - 8, now, 0.72);
    return;
  } else if (kind === "cat") {
    const wag = Math.sin(now / 360) * 5;
    c.strokeStyle = "#475569"; c.lineWidth = 4.4; c.lineCap = "round";
    c.beginPath(); c.moveTo(-11, -12); c.quadraticCurveTo(-20, -20 + wag, -17, -30 + wag); c.stroke();
    c.lineWidth = 1;
    ell(c, 0, -11, 13, 8.4, "#64748b");
    circ(c, 12, -18, 8, "#64748b");
    poly(c, [[6, -24], [7, -32], [12, -25]], "#475569");
    poly(c, [[13, -25], [18, -32], [19, -23]], "#475569");
    circ(c, 14.5, -18.5, 1.7, "#a7f3d0");
    poly(c, [[18.5, -15.5], [21.5, -14.4], [18.5, -13.2]], "#f472b6");
    c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 1.1;
    for (const wy of [-16, -13.6]) {
      c.beginPath(); c.moveTo(17, wy); c.lineTo(25, wy - 1.4); c.stroke();
    }
    c.lineWidth = 1;
    c.fillStyle = "#475569";
    const lp = moving ? Math.sin(now / 130) * 3 : 0;
    c.fillRect(-9 + lp, -6, 4.2, 6.4); c.fillRect(6 - lp, -6, 4.2, 6.4);
    c.fillStyle = "#d63a2f";
    c.beginPath(); c.roundRect(5, -14.5, 11, 3.8, 1.9); c.fill();
    circ(c, 12, -9.5, 2.6, "#fbbf24");
  } else {
    drawStar(c, 0, -18, 7, "#fde68a", now);
  }
  c.restore();
}
function drawReindeer(c: Ctx2D, x: number, y: number, now: number, moving: boolean, s: number) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  const bob = moving ? Math.abs(Math.sin(now / 160)) * 3 : Math.sin(now / 700) * 1.2;
  const lp = moving ? Math.sin(now / 150) * 6 : 0;
  c.fillStyle = "#7c5233";
  c.beginPath(); c.roundRect(-16 + lp * 0.6, -16, 5.4, 16, 2.4); c.fill();
  c.beginPath(); c.roundRect(10 - lp * 0.6, -16, 5.4, 16, 2.4); c.fill();
  c.fillStyle = "#5b3a22";
  c.beginPath(); c.roundRect(-9 - lp * 0.6, -15, 5.4, 15, 2.4); c.fill();
  c.beginPath(); c.roundRect(16 + lp * 0.6, -15, 5.4, 15, 2.4); c.fill();
  ell(c, 0, -24 - bob, 23, 13.5, "#96602f");
  ell(c, -3, -19 - bob, 15, 8, "#c99a68");
  // saddle blanket
  c.fillStyle = "#b91c1c";
  c.beginPath(); c.roundRect(-11, -38 - bob, 22, 13, 4); c.fill();
  c.fillStyle = "#f2b63c";
  c.fillRect(-11, -28.5 - bob, 22, 3.4);
  // neck + head
  poly(c, [[14, -32 - bob], [27, -48 - bob], [34, -42 - bob], [22, -24 - bob]], "#96602f");
  ell(c, 33, -46 - bob, 11, 8, "#a8703c");
  ell(c, 41, -42 - bob, 6.4, 4.8, "#c99a68");
  circ(c, 46.5, -43.5 - bob, 3.4, "#ef4444");
  glowPool(c, 46.5, -43.5 - bob, 13, "#ef4444", 0.4 + 0.16 * Math.sin(now / 420));
  circ(c, 34, -49 - bob, 2, "#111827");
  ell(c, 25, -52 - bob, 5.4, 3, "#7c5233");
  // antlers with baubles
  c.strokeStyle = "#d9c39a"; c.lineWidth = 3; c.lineCap = "round";
  for (const side of [-1, 1]) {
    const ax = 29 + side * 3;
    c.beginPath();
    c.moveTo(ax, -53 - bob);
    c.quadraticCurveTo(ax - 4 + side * 4, -68 - bob, ax - 8 + side * 7, -76 - bob);
    c.stroke();
    c.beginPath(); c.moveTo(ax - 3 + side * 3, -64 - bob); c.lineTo(ax - 11 + side * 4, -68 - bob); c.stroke();
    c.beginPath(); c.moveTo(ax - 5 + side * 5, -70 - bob); c.lineTo(ax - 2 + side * 10, -78 - bob); c.stroke();
  }
  c.lineWidth = 1;
  circ(c, 20, -70 - bob, 2.8, "#ef4444");
  circ(c, 38, -72 - bob, 2.8, "#38bdf8");
  // harness bells
  c.fillStyle = "#d63a2f";
  c.beginPath(); c.roundRect(16, -38 - bob, 13, 5, 2.5); c.fill();
  circ(c, 22, -31 - bob, 3, "#fbbf24");
  c.restore();
}
function drawMount(c: Ctx2D, x: number, y: number, now: number, moving: boolean, facing: number) {
  softShadow(c, x, y, 34, 0.3);
  c.save();
  c.translate(x, y);
  c.scale(facing, 1);
  drawReindeer(c, 0, 0, now, moving, 1.18);
  c.restore();
}

// ---- monsters ----
function drawMonster(c: Ctx2D, id: string, x: number, y: number, now: number, boss: boolean, hitT: number, glow: boolean) {
  const bob = Math.sin(now / 430 + x * 0.07) * (boss ? 4.4 : 3);
  const flash = hitT < 1 ? 0.45 * (1 - hitT) : 0;
  const finish = (r: number) => {
    if (flash > 0) { c.globalAlpha = flash; ell(c, x, y - r * 0.8, r * 0.72, r, "#ffffff"); c.globalAlpha = 1; }
  };
  switch (id) {
    case "ice_dragon":
    case "aurora_wyrm":
    case "ancient_frost_dragon":
    case "frost_drake":
    case "sanctum_whelp": {
      const aurora = id === "aurora_wyrm";
      const body = aurora ? "#6d28d9" : "#0e7490";
      const belly = aurora ? "#c4b5fd" : "#a5f3fc";
      softShadow(c, x, y, 52, 0.34);
      if (glow) glowPool(c, x, y - 50, 120, aurora ? "#c084fc" : "#38bdf8", 0.26 + 0.08 * Math.sin(now / 520));
      const flap = Math.sin(now / 340) * 16;
      // tail
      c.strokeStyle = mix(body, "#000000", 0.18); c.lineWidth = 13; c.lineCap = "round";
      c.beginPath();
      c.moveTo(x - 34, y - 34 + bob);
      c.quadraticCurveTo(x - 74, y - 22 + bob, x - 88, y - 52 + Math.sin(now / 480) * 9);
      c.stroke(); c.lineWidth = 1;
      poly(c, [[x - 88, y - 66 + Math.sin(now / 480) * 9], [x - 76, y - 48 + Math.sin(now / 480) * 9], [x - 96, y - 44 + Math.sin(now / 480) * 9]], belly);
      // far wing
      poly(c, [[x - 8, y - 66 + bob], [x - 66, y - 118 + bob - flap], [x - 52, y - 76 + bob], [x - 78, y - 88 + bob - flap * 0.6], [x - 34, y - 52 + bob]],
        rgba(aurora ? "#a78bfa" : "#67e8f9", 0.75));
      // legs
      c.fillStyle = mix(body, "#000000", 0.22);
      c.beginPath(); c.roundRect(x - 30, y - 30, 13, 30, 6); c.fill();
      c.beginPath(); c.roundRect(x + 16, y - 30, 13, 30, 6); c.fill();
      for (const fx of [-24, 22]) for (let claw = 0; claw < 3; claw++)
        poly(c, [[x + fx + claw * 6 - 3, y - 2], [x + fx + claw * 6 + 1, y - 9], [x + fx + claw * 6 + 4, y - 2]], "#e0f2fe");
      // body + belly plates
      ell(c, x, y - 46 + bob, 46, 31, body);
      ell(c, x + 8, y - 36 + bob, 30, 20, belly);
      c.strokeStyle = rgba(aurora ? "#7c3aed" : "#0369a1", 0.55); c.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        c.beginPath(); c.arc(x + 8, y - 44 + bob + i * 2, 24 - i * 3, 0.25, Math.PI - 0.7); c.stroke();
      }
      c.lineWidth = 1;
      // back spikes
      for (let i = 0; i < 5; i++) {
        const sx = x - 34 + i * 15, sy = y - 70 + bob + Math.abs(i - 2) * 4;
        poly(c, [[sx - 6, sy + 8], [sx, sy - 13], [sx + 6, sy + 8]], belly);
      }
      // near wing
      poly(c, [[x + 2, y - 68 + bob], [x + 58, y - 128 + bob - flap], [x + 44, y - 80 + bob], [x + 74, y - 92 + bob - flap * 0.6], [x + 26, y - 54 + bob]],
        rgba(aurora ? "#c4b5fd" : "#a5f3fc", 0.88));
      c.strokeStyle = rgba(body, 0.8); c.lineWidth = 3;
      c.beginPath(); c.moveTo(x + 2, y - 68 + bob); c.lineTo(x + 58, y - 128 + bob - flap); c.stroke();
      c.lineWidth = 1;
      // neck + head
      poly(c, [[x + 30, y - 62 + bob], [x + 56, y - 88 + bob], [x + 68, y - 72 + bob], [x + 44, y - 42 + bob]], body);
      ell(c, x + 64, y - 84 + bob, 21, 15, body);
      ell(c, x + 79, y - 78 + bob, 13, 9, mix(body, "#ffffff", 0.18));
      // horns + ear fins
      poly(c, [[x + 50, y - 96 + bob], [x + 38, y - 118 + bob], [x + 58, y - 100 + bob]], belly);
      poly(c, [[x + 62, y - 98 + bob], [x + 56, y - 122 + bob], [x + 70, y - 100 + bob]], belly);
      poly(c, [[x + 46, y - 86 + bob], [x + 30, y - 92 + bob], [x + 44, y - 74 + bob]], rgba(aurora ? "#c4b5fd" : "#a5f3fc", 0.9));
      // eye + nostril frost
      circ(c, x + 68, y - 88 + bob, 3.6, "#fde68a");
      circ(c, x + 68, y - 88 + bob, 1.8, "#111827");
      c.strokeStyle = "#111827"; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(x + 60, y - 94 + bob); c.lineTo(x + 75, y - 91 + bob); c.stroke();
      c.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        const t = ((now / 1500 + i / 3) % 1);
        c.globalAlpha = 0.4 * (1 - t);
        circ(c, x + 90 + t * 22, y - 76 + bob - t * 8, 2.4 + t * 5, "#e0f2fe");
      }
      c.globalAlpha = 1;
      // teeth
      for (let i = 0; i < 3; i++)
        poly(c, [[x + 72 + i * 7, y - 71 + bob], [x + 75 + i * 7, y - 64 + bob], [x + 78 + i * 7, y - 71 + bob]], "#ffffff");
      finish(66);
      break;
    }
    case "ice_wolf":
    case "highland_yeti":
    case "aurora_stag": {
      softShadow(c, x, y, 30, 0.3);
      const run = Math.sin(now / 240 + x) * 3;
      c.fillStyle = "#94a3b8";
      c.beginPath(); c.roundRect(x - 24 + run, y - 20, 6, 20, 3); c.fill();
      c.beginPath(); c.roundRect(x + 16 - run, y - 20, 6, 20, 3); c.fill();
      c.strokeStyle = "#cbd5e1"; c.lineWidth = 9; c.lineCap = "round";
      c.beginPath(); c.moveTo(x - 30, y - 36 + bob); c.quadraticCurveTo(x - 48, y - 44 + bob, x - 52, y - 28 + Math.sin(now / 380) * 5); c.stroke();
      c.lineWidth = 1;
      ell(c, x, y - 32 + bob, 34, 18, "#cbd5e1");
      ell(c, x + 2, y - 26 + bob, 24, 11, "#f1f5f9");
      for (let i = 0; i < 5; i++)
        poly(c, [[x - 26 + i * 12, y - 46 + bob], [x - 20 + i * 12, y - 58 + bob], [x - 14 + i * 12, y - 46 + bob]], "#e2e8f0");
      circ(c, x + 34, y - 44 + bob, 15, "#cbd5e1");
      poly(c, [[x + 24, y - 56 + bob], [x + 27, y - 70 + bob], [x + 33, y - 57 + bob]], "#94a3b8");
      poly(c, [[x + 38, y - 57 + bob], [x + 44, y - 69 + bob], [x + 46, y - 54 + bob]], "#94a3b8");
      ell(c, x + 48, y - 38 + bob, 11, 7, "#e2e8f0");
      circ(c, x + 58, y - 40 + bob, 3.4, "#111827");
      circ(c, x + 38, y - 47 + bob, 2.6, "#38bdf8");
      poly(c, [[x + 44, y - 33 + bob], [x + 47, y - 27 + bob], [x + 50, y - 33 + bob]], "#ffffff");
      finish(42);
      break;
    }
    case "frost_golem":
    case "crystal_golem":
    case "pine_golem":
    case "elder_treant":
    case "prism_golem":
    case "siege_golem":
    case "ancient_guardian":
    case "heart_of_crystal": {
      const pine = id === "pine_golem";
      const crystal = id === "crystal_golem";
      softShadow(c, x, y, 34, 0.32);
      if (glow) glowPool(c, x, y - 44, 72, crystal ? "#a5f3fc" : pine ? "#4ade80" : "#7dd3fc", 0.2);
      const sway = Math.sin(now / 720 + x) * 2.4;
      c.fillStyle = pine ? "#5b3a22" : crystal ? "#155e75" : "#64748b";
      c.beginPath(); c.roundRect(x - 22, y - 26, 15, 26, 6); c.fill();
      c.beginPath(); c.roundRect(x + 8, y - 26, 15, 26, 6); c.fill();
      // torso
      poly(c, [[x - 28 + sway, y - 24], [x + 28 + sway, y - 24], [x + 22 + sway, y - 74 + bob], [x - 22 + sway, y - 74 + bob]],
        pine ? "#6b4226" : crystal ? "#0e7490" : "#7d8aa0");
      poly(c, [[x + sway, y - 24], [x + 28 + sway, y - 24], [x + 22 + sway, y - 74 + bob], [x + sway, y - 74 + bob]],
        pine ? "#54331c" : crystal ? "#155e75" : "#5b6b82");
      // arms
      const armSwing = Math.sin(now / 720 + x) * 5;
      c.fillStyle = pine ? "#5b3a22" : crystal ? "#155e75" : "#64748b";
      c.save(); c.translate(x - 26 + sway, y - 68 + bob); c.rotate(0.24 + armSwing * 0.02);
      c.beginPath(); c.roundRect(-8, 0, 15, 42, 7); c.fill();
      circ(c, 0, 44, 10, pine ? "#6b4226" : crystal ? "#0e7490" : "#7d8aa0");
      c.restore();
      c.save(); c.translate(x + 26 + sway, y - 68 + bob); c.rotate(-0.24 - armSwing * 0.02);
      c.beginPath(); c.roundRect(-7, 0, 15, 42, 7); c.fill();
      circ(c, 0, 44, 10, pine ? "#6b4226" : crystal ? "#0e7490" : "#7d8aa0");
      c.restore();
      if (pine) {
        // foliage crown + ornaments
        for (let i = 0; i < 3; i++) {
          const w = 58 - i * 14, top = y - (96 + i * 4) + bob, base = y - (66 - i * 2) + bob;
          poly(c, [[x + sway, top - i * 12], [x + sway - w / 2, base - i * 8], [x + sway + w / 2, base - i * 8]], i % 2 ? "#166534" : "#14532d");
        }
        ell(c, x + sway, y - 108 + bob, 13, 5, "rgba(255,255,255,0.9)");
        for (let i = 0; i < 6; i++)
          circ(c, x + sway + (hash(i, 4, 6) - 0.5) * 40, y - 62 - hash(i, 8, 6) * 30 + bob, 3, ["#ef4444", "#fbbf24", "#38bdf8"][i % 3]!);
      } else {
        drawCrystals(c, x + sway, y - 66 + bob, 0.72, crystal ? "#a5f3fc" : "#bae6fd", now, glow);
      }
      // glowing core + eyes
      circ(c, x + sway, y - 48 + bob, 8.5, crystal ? "#a5f3fc" : pine ? "#fbbf24" : "#7dd3fc");
      circ(c, x + sway, y - 48 + bob, 4.4, "#ffffff");
      circ(c, x + sway - 7, y - 80 + bob, 2.8, "#fde68a");
      circ(c, x + sway + 7, y - 80 + bob, 2.8, "#fde68a");
      if (!pine) ell(c, x + sway, y - 88 + bob, 17, 6, "rgba(255,255,255,0.92)");
      finish(52);
      break;
    }
    case "snow_imp":
    case "capital_footpad":
    case "thorn_sprite":
    case "storm_sprite":
    case "temple_acolyte": {
      softShadow(c, x, y, 18, 0.26);
      const hop = Math.abs(Math.sin(now / 330 + x)) * 7;
      ell(c, x, y - 18 - hop, 17, 15, "#ffffff");
      circ(c, x, y - 38 - hop, 12.5, "#f8fafc");
      poly(c, [[x - 11, y - 44 - hop], [x - 20, y - 56 - hop], [x - 5, y - 50 - hop]], "#bae6fd");
      poly(c, [[x + 11, y - 44 - hop], [x + 20, y - 56 - hop], [x + 5, y - 50 - hop]], "#bae6fd");
      circ(c, x - 4.4, y - 39 - hop, 2.2, "#0ea5e9");
      circ(c, x + 4.4, y - 39 - hop, 2.2, "#0ea5e9");
      c.strokeStyle = "#0369a1"; c.lineWidth = 2;
      c.beginPath(); c.arc(x, y - 33 - hop, 5.4, 0.1, Math.PI - 0.1); c.stroke(); c.lineWidth = 1;
      poly(c, [[x - 3.4, y - 31 - hop], [x - 1, y - 26 - hop], [x + 1.4, y - 31 - hop]], "#ffffff");
      c.strokeStyle = "#bae6fd"; c.lineWidth = 5; c.lineCap = "round";
      const wave = Math.sin(now / 280 + x) * 5;
      c.beginPath(); c.moveTo(x - 14, y - 24 - hop); c.lineTo(x - 24, y - 34 - hop + wave); c.stroke();
      c.beginPath(); c.moveTo(x + 14, y - 24 - hop); c.lineTo(x + 24, y - 34 - hop - wave); c.stroke();
      c.lineWidth = 1;
      circ(c, x, y - 20 - hop, 3, "#38bdf8");
      ell(c, x - 8, y - 1, 6, 2.6, "#e0f2fe");
      ell(c, x + 8, y - 1, 6, 2.6, "#e0f2fe");
      finish(34);
      break;
    }
    case "frost_sprite":
    case "hollow_queen":
    case "aurora_archon":
    case "celestial_warden": {
      if (glow) glowPool(c, x, y - 40, 56, "#a5f3fc", 0.4);
      const hover = Math.sin(now / 420 + x) * 6;
      const flap = Math.sin(now / 90 + x) * 0.55;
      c.save(); c.translate(x - 8, y - 46 + hover); c.rotate(-0.7 - flap);
      ell(c, -13, 0, 16, 6.4, "rgba(186,230,253,0.75)"); c.restore();
      c.save(); c.translate(x + 8, y - 46 + hover); c.rotate(0.7 + flap);
      ell(c, 13, 0, 16, 6.4, "rgba(186,230,253,0.75)"); c.restore();
      poly(c, [[x - 9, y - 48 + hover], [x + 9, y - 48 + hover], [x + 14, y - 18 + hover], [x, y - 10 + hover], [x - 14, y - 18 + hover]], "#7dd3fc");
      circ(c, x, y - 56 + hover, 10, "#f7d7b5");
      c.fillStyle = "#e0f2fe";
      c.beginPath(); c.arc(x, y - 59 + hover, 10, Math.PI, Math.PI * 2); c.fill();
      c.beginPath(); c.roundRect(x - 10, y - 60 + hover, 4, 16, 2); c.fill();
      c.beginPath(); c.roundRect(x + 6, y - 60 + hover, 4, 16, 2); c.fill();
      circ(c, x - 3.6, y - 55 + hover, 1.7, "#0369a1");
      circ(c, x + 3.6, y - 55 + hover, 1.7, "#0369a1");
      drawStar(c, x, y - 70 + hover, 4.6, "#a5f3fc", now);
      for (let i = 0; i < 6; i++) {
        c.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(now / 400 + i * 2));
        circ(c, x + (hash(i, 3, 8) - 0.5) * 44, y - 14 - hash(i, 6, 8) * 44 + hover, 1.9, "#e0f2fe");
      }
      c.globalAlpha = 1;
      finish(38);
      break;
    }
    case "cave_bat": {
      const hover = Math.sin(now / 380 + x) * 7;
      const flap = Math.sin(now / 110 + x) * 14;
      poly(c, [[x - 8, y - 44 + hover], [x - 42, y - 58 + hover - flap], [x - 34, y - 38 + hover], [x - 46, y - 34 + hover - flap * 0.4], [x - 16, y - 28 + hover]], "#3b2d5c");
      poly(c, [[x + 8, y - 44 + hover], [x + 42, y - 58 + hover - flap], [x + 34, y - 38 + hover], [x + 46, y - 34 + hover - flap * 0.4], [x + 16, y - 28 + hover]], "#46356e");
      ell(c, x, y - 38 + hover, 14, 16, "#4c3a75");
      ell(c, x, y - 32 + hover, 8.4, 10, "#6d5a9e");
      circ(c, x, y - 56 + hover, 10.5, "#4c3a75");
      poly(c, [[x - 9, y - 63 + hover], [x - 7, y - 76 + hover], [x - 2, y - 65 + hover]], "#3b2d5c");
      poly(c, [[x + 9, y - 63 + hover], [x + 7, y - 76 + hover], [x + 2, y - 65 + hover]], "#3b2d5c");
      circ(c, x - 4, y - 57 + hover, 2.3, "#f43f5e");
      circ(c, x + 4, y - 57 + hover, 2.3, "#f43f5e");
      poly(c, [[x - 3.4, y - 50 + hover], [x - 1.4, y - 44 + hover], [x + 0.6, y - 50 + hover]], "#ffffff");
      poly(c, [[x + 1.4, y - 50 + hover], [x + 3.4, y - 44 + hover], [x + 5.4, y - 50 + hover]], "#ffffff");
      drawCrystals(c, x, y - 70 + hover, 0.34, "#a5f3fc", now, glow);
      finish(40);
      break;
    }
    case "deep_wraith": {
      softShadow(c, x, y, 30, 0.3);
      if (glow) glowPool(c, x, y - 52, 86, "#818cf8", 0.32);
      const hover = Math.sin(now / 620 + x) * 5;
      const sway = Math.sin(now / 900 + x) * 4;
      const g = c.createLinearGradient(x, y - 104 + hover, x, y - 6 + hover);
      g.addColorStop(0, "rgba(49,46,129,0.96)");
      g.addColorStop(0.7, "rgba(30,27,75,0.88)");
      g.addColorStop(1, "rgba(30,27,75,0.25)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(x - 24 + sway, y - 8 + hover);
      c.quadraticCurveTo(x - 30 + sway, y - 66 + hover, x - 14 + sway, y - 92 + hover);
      c.quadraticCurveTo(x + sway, y - 108 + hover, x + 14 + sway, y - 92 + hover);
      c.quadraticCurveTo(x + 30 + sway, y - 66 + hover, x + 24 + sway, y - 8 + hover);
      for (let i = 0; i < 5; i++) {
        const tx = x + 24 - i * 12 + sway;
        c.lineTo(tx - 6, y - 20 + hover - (i % 2) * 8);
      }
      c.closePath(); c.fill();
      ell(c, x + sway, y - 84 + hover, 13, 15, "#0f172a");
      circ(c, x + sway - 5, y - 86 + hover, 2.8, "#a5f3fc");
      circ(c, x + sway + 5, y - 86 + hover, 2.8, "#a5f3fc");
      ell(c, x + sway, y - 74 + hover, 3.6, 5.4, "#020617");
      // claw arms
      c.strokeStyle = "rgba(49,46,129,0.95)"; c.lineWidth = 8; c.lineCap = "round";
      const reach = Math.sin(now / 760 + x) * 6;
      c.beginPath(); c.moveTo(x - 22 + sway, y - 62 + hover); c.quadraticCurveTo(x - 42, y - 52 + hover, x - 46, y - 36 + hover + reach); c.stroke();
      c.beginPath(); c.moveTo(x + 22 + sway, y - 62 + hover); c.quadraticCurveTo(x + 42, y - 52 + hover, x + 46, y - 36 + hover - reach); c.stroke();
      c.lineWidth = 1;
      for (const side of [-1, 1]) for (let claw = 0; claw < 3; claw++)
        poly(c, [[x + side * 46 + (claw - 1) * 5, y - 34 + hover + (side < 0 ? reach : -reach)],
          [x + side * 50 + (claw - 1) * 6, y - 22 + hover + (side < 0 ? reach : -reach)],
          [x + side * 42 + (claw - 1) * 5, y - 30 + hover + (side < 0 ? reach : -reach)]], "#c7d2fe");
      drawStar(c, x + sway, y - 52 + hover, 5.4, "#818cf8", now);
      finish(56);
      break;
    }
    case "grumpy_snowman":
      drawSnowman(c, x, y, 1.22, now, true);
      finish(44);
      break;
    case "snowball_rival":
    case "snowball_champion": {
      drawSnowman(c, x, y, id === "snowball_champion" ? 1.3 : 1.12, now);
      // snowball in hand, champion crown
      const toss = Math.sin(now / 520 + x) * 4;
      circ(c, x + 30, y - 52 + toss, 8.4, "#ffffff");
      c.strokeStyle = "rgba(148,190,230,0.9)";
      c.beginPath(); c.arc(x + 30, y - 52 + toss, 8.4, 0.4, 2.6); c.stroke();
      if (id === "snowball_champion") {
        poly(c, [[x - 10, y - 88], [x - 10, y - 100], [x - 5, y - 92], [x, y - 103], [x + 5, y - 92], [x + 10, y - 100], [x + 10, y - 88]], "#f2b63c");
        circ(c, x, y - 94, 2.6, "#38bdf8");
      }
      finish(48);
      break;
    }
    case "runaway_nutcracker": {
      softShadow(c, x, y, 19, 0.28);
      const march = Math.sin(now / 300 + x) * 4;
      c.fillStyle = "#1e3a5f";
      c.beginPath(); c.roundRect(x - 11 + march * 0.5, y - 22, 8, 22, 3); c.fill();
      c.beginPath(); c.roundRect(x + 3 - march * 0.5, y - 22, 8, 22, 3); c.fill();
      c.fillStyle = "#111827";
      ell(c, x - 7 + march * 0.5, y - 1.6, 7, 3, "#111827");
      ell(c, x + 7 - march * 0.5, y - 1.6, 7, 3, "#111827");
      c.fillStyle = "#b91c1c";
      c.beginPath(); c.roundRect(x - 15, y - 56 + bob * 0.5, 30, 36, 7); c.fill();
      c.fillStyle = "#f2b63c";
      c.fillRect(x - 15, y - 56 + bob * 0.5, 30, 5);
      for (let i = 0; i < 3; i++) circ(c, x, y - 44 + i * 9 + bob * 0.5, 2.6, "#fbbf24");
      c.fillStyle = "#ffffff";
      c.fillRect(x - 15, y - 27 + bob * 0.5, 30, 5);
      // arms + rifle
      c.save(); c.translate(x + 15, y - 52 + bob * 0.5); c.rotate(-0.5 + march * 0.03);
      c.fillStyle = "#b91c1c";
      c.beginPath(); c.roundRect(-3.6, 0, 7.4, 24, 3.6); c.fill();
      c.strokeStyle = "#5b3a22"; c.lineWidth = 4; c.lineCap = "round";
      c.beginPath(); c.moveTo(2, 20); c.lineTo(10, -22); c.stroke();
      c.strokeStyle = "#94a3b8"; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(10, -22); c.lineTo(13, -36); c.stroke();
      c.lineWidth = 1;
      c.restore();
      circ(c, x, y - 68 + bob * 0.5, 11.5, "#f2c79b");
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.moveTo(x - 8, y - 63 + bob * 0.5);
      c.quadraticCurveTo(x, y - 48 + bob * 0.5, x + 8, y - 63 + bob * 0.5);
      c.quadraticCurveTo(x, y - 58 + bob * 0.5, x - 8, y - 63 + bob * 0.5);
      c.fill();
      circ(c, x - 4, y - 69 + bob * 0.5, 1.8, "#111827");
      circ(c, x + 4, y - 69 + bob * 0.5, 1.8, "#111827");
      ell(c, x - 7, y - 64 + bob * 0.5, 3, 1.9, "rgba(244,114,182,0.5)");
      ell(c, x + 7, y - 64 + bob * 0.5, 3, 1.9, "rgba(244,114,182,0.5)");
      c.fillStyle = "#111827";
      c.fillRect(x - 10, y - 92 + bob * 0.5, 20, 17);
      c.fillRect(x - 12.5, y - 76 + bob * 0.5, 25, 4);
      circ(c, x, y - 84 + bob * 0.5, 3.4, "#f2b63c");
      finish(46);
      break;
    }
    case "ice_warrior":
    case "ice_knight":
    case "frost_guard":
    case "dungeon_warden":
    case "keep_guard_captain":
    case "frostfall_champion":
    case "crystal_sentinel":
    case "rune_keeper":
    case "citadel_captain":
    case "winterfall_warlord":
    case "spire_sentinel": {
      const warden = id === "dungeon_warden";
      const guard = id === "frost_guard";
      const coat = warden ? "#1e293b" : guard ? "#14532d" : id === "ice_knight" ? "#1d4ed8" : "#0e7490";
      if (glow) glowPool(c, x, y - 40, warden ? 84 : 62, warden ? "#f43f5e" : "#7dd3fc", 0.22);
      drawFigure(c, x, y, now, {
        coat, trim: warden ? "#f43f5e" : "#e0f2fe", skin: "#dbeafe", hair: "#e0f2fe",
        hat: "helmet", armor: true, scale: warden ? 1.32 : guard ? 1.2 : 1.12,
        accessory: warden ? "keys" : "shield",
      }, { phase: now / 700, weapon: warden ? "royal_blade" : guard ? "frost_blade" : "sword", cape: warden ? "#450a0a" : guard ? "#14532d" : "#1e3a5f" });
      if (warden) {
        poly(c, [[x - 13, y - 96 + bob * 0.4], [x - 26, y - 112 + bob * 0.4], [x - 6, y - 104 + bob * 0.4]], "#cbd5e1");
        poly(c, [[x + 13, y - 96 + bob * 0.4], [x + 26, y - 112 + bob * 0.4], [x + 6, y - 104 + bob * 0.4]], "#cbd5e1");
        circ(c, x - 5, y - 82 + bob * 0.4, 2.4, "#f43f5e");
        circ(c, x + 5, y - 82 + bob * 0.4, 2.4, "#f43f5e");
      }
      finish(warden ? 58 : 48);
      break;
    }
    default: {
      softShadow(c, x, y, 22, 0.28);
      ell(c, x, y - 26 + bob, 24, 22, "#7c3aed");
      circ(c, x - 8, y - 34 + bob, 3.4, "#fde68a");
      circ(c, x + 8, y - 34 + bob, 3.4, "#fde68a");
      poly(c, [[x - 16, y - 44 + bob], [x - 24, y - 60 + bob], [x - 6, y - 50 + bob]], "#5b21b6");
      poly(c, [[x + 16, y - 44 + bob], [x + 24, y - 60 + bob], [x + 6, y - 50 + bob]], "#5b21b6");
      finish(40);
    }
  }
}
