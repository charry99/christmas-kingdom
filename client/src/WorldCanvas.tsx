import { useEffect, useRef } from "react";
import type { CharState, GameState } from "./types";
import { HAIRS, OUTFITS, PETS } from "./types";

// Tile size scales up on desktop so the world fills the screen.
const tileW = (w: number) => Math.max(54, Math.min(86, w / 16));

interface Props {
  state: GameState;
  character: CharState;
  target: { x: number; y: number };
  snowOn: boolean;
  onTileClick: (x: number, y: number) => void;
  onArrive: () => void;
}

// Deterministic pseudo-random for tile decoration
function hash(x: number, y: number, salt: number) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) | 0;
  h = (h ^ (h >> 13)) | 0;
  return ((h * 1274126177) >>> 0) / 4294967295;
}

export function WorldCanvas({ state, character, target, snowOn, onTileClick, onArrive }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const posRef = useRef({ x: character.x, y: character.y });
  const targetRef = useRef(target);
  const arrivedRef = useRef(true);
  const propsRef = useRef({ state, character, snowOn });
  propsRef.current = { state, character, snowOn };
  const arriveRef = useRef(onArrive);
  arriveRef.current = onArrive;
  const otherPosRef = useRef(new Map<string, { x: number; y: number }>());

  useEffect(() => {
    if (target.x !== targetRef.current.x || target.y !== targetRef.current.y) {
      targetRef.current = target;
      arrivedRef.current = false;
    }
  }, [target]);

  // Teleport (travel / faint) snaps the sprite
  const worldRef = useRef(character.world);
  useEffect(() => {
    if (worldRef.current !== character.world) {
      worldRef.current = character.world;
      posRef.current = { x: character.x, y: character.y };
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
    const flakes = Array.from({ length: 130 }, () => ({
      x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.4, s: 0.02 + Math.random() * 0.05, drift: Math.random() * Math.PI * 2,
    }));

    const draw = (now: number) => {
      const parent = canvas.parentElement;
      if (parent) {
        const w = parent.clientWidth, h = parent.clientHeight;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr; canvas.height = h * dpr;
          canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        render(ctx, w, h, now);
      }
      raf = requestAnimationFrame(draw);
    };

    const render = (c: CanvasRenderingContext2D, W: number, H: number, now: number) => {
      const TW = tileW(W), TH = TW / 2;
      const { state: st, character: ch, snowOn: snow } = propsRef.current;
      const cat = st.catalog;
      const world = cat.worlds.find((w) => w.id === ch.world) ?? cat.worlds[0];
      if (!world) return;

      // Move sprite toward target
      const pos = posRef.current, tgt = targetRef.current;
      const dx = tgt.x - pos.x, dy = tgt.y - pos.y;
      const dist = Math.hypot(dx, dy);
      const moving = dist > 0.05;
      if (moving) {
        const step = 0.09;
        pos.x += (dx / dist) * Math.min(step, dist);
        pos.y += (dy / dist) * Math.min(step, dist);
      } else if (!arrivedRef.current) {
        arrivedRef.current = true;
        arriveRef.current();
      }

      // Sky
      const sky = c.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, world.palette[2]);
      sky.addColorStop(0.55, shade(world.palette[2], 38));
      sky.addColorStop(1, world.palette[1]);
      c.fillStyle = sky;
      c.fillRect(0, 0, W, H);

      // Moon + stars
      c.fillStyle = "rgba(255,244,200,0.95)";
      c.beginPath(); c.arc(W - 64, 54, 22, 0, Math.PI * 2); c.fill();
      c.fillStyle = "rgba(255,255,255,0.8)";
      for (let i = 0; i < 60; i++) {
        const sx = hash(i, 3, 7) * W, sy = hash(i, 9, 11) * H * 0.35;
        c.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(now / 900 + i));
        c.fillRect(sx, sy, 2, 2);
      }
      c.globalAlpha = 1;

      // Camera follows character
      const camX = W / 2 - ((pos.x - pos.y) * TW) / 2;
      const camY = H / 2 - ((pos.x + pos.y) * TH) / 2 - 10;
      const iso = (x: number, y: number) => ({
        sx: camX + ((x - y) * TW) / 2,
        sy: camY + ((x + y) * TH) / 2,
      });

      // Distant pine silhouettes
      c.fillStyle = "rgba(6,40,34,0.55)";
      for (let i = 0; i < 16; i++) {
        const tx = (i / 16) * W + hash(i, 1, 5) * 30;
        const th = 46 + hash(i, 2, 5) * 54;
        const base = H * 0.34;
        c.beginPath();
        c.moveTo(tx, base - th); c.lineTo(tx - 16, base); c.lineTo(tx + 16, base);
        c.closePath(); c.fill();
      }

      // Tiles
      for (let y = 0; y < 14; y++) {
        for (let x = 0; x < 14; x++) {
          const { sx, sy } = iso(x, y);
          if (sx < -TW || sx > W + TW || sy < -TH * 2 || sy > H + TH * 2) continue;
          c.beginPath();
          c.moveTo(sx, sy - TH / 2); c.lineTo(sx + TW / 2, sy); c.lineTo(sx, sy + TH / 2); c.lineTo(sx - TW / 2, sy);
          c.closePath();
          c.fillStyle = (x + y) % 2 === 0 ? world.palette[0] : world.palette[1];
          c.fill();
          c.strokeStyle = "rgba(120,160,200,0.25)";
          c.stroke();
          // sparkle / path stones
          const r = hash(x, y, 3);
          if (r > 0.86) {
            c.fillStyle = "rgba(255,255,255,0.9)";
            c.beginPath(); c.arc(sx + (r - 0.9) * 60, sy, 1.6, 0, Math.PI * 2); c.fill();
          }
          if (world.id === "village" && (x === 7 || y === 7)) {
            c.fillStyle = "rgba(190,170,150,0.35)";
            c.beginPath(); c.ellipse(sx, sy, 10, 4, 0, 0, Math.PI * 2); c.fill();
          }
        }
      }

      // Target marker
      if (moving || dist > 0.05) {
        const t = iso(tgt.x, tgt.y);
        c.strokeStyle = "#f2b63c"; c.lineWidth = 2;
        c.beginPath(); c.ellipse(t.sx, t.sy, 14 + Math.sin(now / 160) * 3, 7, 0, 0, Math.PI * 2); c.stroke();
        c.lineWidth = 1;
      }

      // Collect drawable objects, sort by depth
      type Obj = { depth: number; draw: () => void };
      const objs: Obj[] = [];
      const add = (x: number, y: number, draw: () => void) => objs.push({ depth: x + y, draw });

      // World decor buildings
      const decor: Record<string, [number, number, string][]> = {
        village: [[2, 2, "house"], [11, 2, "house"], [2, 11, "house"], [11, 11, "house"], [7, 1, "bigtree"], [1, 6, "tree"], [12, 8, "tree"], [5, 1, "house"], [9, 12, "tree"], [5, 12, "house"]],
        forest: [[1, 1, "tree"], [12, 1, "tree"], [1, 12, "tree"], [12, 12, "tree"], [7, 6, "bigtree"]],
        mines: [[1, 1, "rock"], [12, 12, "rock"], [7, 1, "rock"], [1, 5, "tree"], [4, 4, "rock"], [10, 12, "rock"], [12, 6, "rock"]],
        workshop: [[7, 1, "workshop"], [2, 2, "house"], [11, 11, "house"], [2, 11, "tree"]],
        ice: [[7, 1, "castle"], [1, 2, "tree"], [12, 2, "tree"], [6, 12, "pillar"], [12, 7, "pillar"], [1, 7, "tree"]],
        arena: [[1, 1, "pillar"], [12, 1, "pillar"], [1, 12, "pillar"], [12, 12, "pillar"], [7, 1, "bigtree"], [6, 11, "pillar"], [10, 6, "tree"]],
      };
      for (const [x, y, kind] of decor[world.id] ?? []) {
        const p = iso(x, y);
        add(x, y, () => drawDecor(c, kind, p.sx, p.sy, now));
      }

      // Resource nodes
      for (const node of cat.nodes.filter((n) => n.world === world.id)) {
        const p = iso(node.x, node.y);
        const ready = (ch.nodeReadyAt[node.id] ?? 0) <= Date.now();
        add(node.x, node.y, () => {
          c.save();
          if (!ready) c.globalAlpha = 0.35;
          drawNode(c, node.kind, p.sx, p.sy, now);
          c.restore();
          label(c, ready ? node.label : `${node.label} ⏳`, p.sx, p.sy - 52, ready ? "#ffffff" : "#cbd5e1");
        });
      }

      // NPCs
      for (const npc of cat.npcs.filter((n) => n.world === world.id)) {
        const p = iso(npc.x, npc.y);
        add(npc.x, npc.y, () => {
          const bob = Math.sin(now / 500 + npc.x) * 2;
          shadow(c, p.sx, p.sy);
          c.fillStyle = "rgba(214,58,47,0.28)";
          c.beginPath(); c.arc(p.sx, p.sy - 20 + bob, 21, 0, Math.PI * 2); c.fill();
          c.strokeStyle = "rgba(242,182,60,0.8)"; c.stroke();
          c.font = "34px serif"; c.textAlign = "center";
          c.fillText(npc.icon, p.sx, p.sy - 8 + bob);
          label(c, npc.name, p.sx, p.sy - 48, "#ffe9a8");
        });
      }

      // Monsters
      for (const m of cat.monsters.filter((x) => x.world === world.id)) {
        const p = iso(m.x, m.y);
        const inBattle = ch.battle?.monsterId === m.id;
        add(m.x, m.y, () => {
          const bob = Math.sin(now / 380 + m.x * 2) * 3;
          shadow(c, p.sx, p.sy, m.boss ? 30 : 20);
          c.fillStyle = "rgba(30,41,82,0.30)";
          c.beginPath(); c.arc(p.sx, p.sy - 20 + bob, m.boss ? 34 : 23, 0, Math.PI * 2); c.fill();
          c.font = m.boss ? "58px serif" : "38px serif"; c.textAlign = "center";
          c.fillText(m.icon, p.sx, p.sy - 6 + bob);
          label(c, `${m.name}${m.boss ? " 👑 BOSS" : ""}`, p.sx, p.sy - (m.boss ? 72 : 52), m.boss ? "#ffb3c1" : "#ffd7d7");
          if (inBattle && ch.battle) {
            bar(c, p.sx - 30, p.sy - (m.boss ? 66 : 46), 60, 7, ch.battle.hp / m.hp, "#e11d48");
          }
        });
      }

      // Other real online players in this world, interpolated between
      // server heartbeat positions so movement animates smoothly.
      for (const other of st.others.filter((o) => o.world === world.id && o.online)) {
        const key = String(other.accountId ?? other.name);
        const prev = otherPosRef.current.get(key) ?? { x: other.x, y: other.y };
        const odx = other.x - prev.x, ody = other.y - prev.y;
        const odist = Math.hypot(odx, ody);
        const walking = odist > 0.03 || other.anim === "walk";
        if (odist > 6) { prev.x = other.x; prev.y = other.y; }
        else if (odist > 0.01) {
          const step = Math.min(odist, 0.07);
          prev.x += (odx / odist) * step;
          prev.y += (ody / odist) * step;
        }
        otherPosRef.current.set(key, prev);
        const op = iso(prev.x, prev.y);
        const depthX = prev.x, depthY = prev.y;
        add(depthX, depthY, () => {
          const ghost: CharState = { ...ch, name: other.name, outfit: other.outfit, hair: other.hair, pet: other.pet, equipment: other.equipment ?? {} };
          drawCharacter(c, op.sx, op.sy, ghost, now, walking);
          const petIcon = PETS[other.pet];
          if (petIcon && other.pet !== "none") {
            c.font = "20px serif"; c.textAlign = "center";
            c.fillText(petIcon, op.sx + 28, op.sy + 2 + Math.sin(now / 300) * 2);
          }
          label(c, `🟢 ${other.name} · Lv ${other.totalLevel ?? "?"}${other.guild ? ` · ${other.guild}` : ""}`,
            op.sx, op.sy - 66, "#bfdbfe");
        });
      }

      // Player character + pet
      const pp = iso(pos.x, pos.y);
      add(pos.x, pos.y + 0.01, () => {
        drawCharacter(c, pp.sx, pp.sy, ch, now, moving);
        const petIcon = ch.equipment.pet ? cat.items[ch.equipment.pet]?.icon : PETS[ch.pet];
        if (petIcon && ch.pet !== "none") {
          c.font = "22px serif"; c.textAlign = "center";
          c.fillText(petIcon, pp.sx + 30, pp.sy + 2 + Math.sin(now / 300) * 2);
        }
        label(c, ch.name, pp.sx, pp.sy - 66, "#ffffff");
      });

      objs.sort((a, b) => a.depth - b.depth).forEach((o) => o.draw());

      // Falling snow
      if (snow) {
        c.fillStyle = "rgba(255,255,255,0.9)";
        for (const f of flakes) {
          f.y += f.s / 60; f.drift += 0.01;
          if (f.y > 1) { f.y = 0; f.x = Math.random(); }
          c.beginPath();
          c.arc(f.x * W + Math.sin(f.drift) * 14, f.y * H, f.r, 0, Math.PI * 2);
          c.fill();
        }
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
    const pos = posRef.current;
    const TW = tileW(rect.width), TH = TW / 2;
    const camX = rect.width / 2 - ((pos.x - pos.y) * TW) / 2;
    const camY = rect.height / 2 - ((pos.x + pos.y) * TH) / 2 - 10;
    const a = (mx - camX) / (TW / 2); // x - y
    const b = (my - camY) / (TH / 2); // x + y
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

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, (n >> 16) + amt));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + amt));
  const b = Math.min(255, Math.max(0, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}
function shadow(c: CanvasRenderingContext2D, x: number, y: number, r = 18) {
  c.fillStyle = "rgba(30,60,90,0.25)";
  c.beginPath(); c.ellipse(x, y + 4, r, r / 2.6, 0, 0, Math.PI * 2); c.fill();
}
function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  c.font = "600 11px system-ui, sans-serif";
  c.textAlign = "center";
  const w = c.measureText(text).width + 12;
  c.fillStyle = "rgba(8,30,28,0.62)";
  c.beginPath(); c.roundRect(x - w / 2, y - 10, w, 16, 8); c.fill();
  c.fillStyle = color;
  c.fillText(text, x, y + 2);
}
function bar(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, color: string) {
  c.fillStyle = "rgba(0,0,0,0.45)";
  c.beginPath(); c.roundRect(x, y, w, h, 3); c.fill();
  c.fillStyle = color;
  c.beginPath(); c.roundRect(x, y, Math.max(0, w * Math.min(1, frac)), h, 3); c.fill();
}

function drawTree(c: CanvasRenderingContext2D, x: number, y: number, scale: number, now: number, decorated = true) {
  shadow(c, x, y, 20 * scale);
  c.fillStyle = "#6b4226";
  c.fillRect(x - 4 * scale, y - 14 * scale, 8 * scale, 14 * scale);
  const greens = ["#14532d", "#166534", "#15803d"];
  for (let i = 0; i < 3; i++) {
    const w = (44 - i * 11) * scale, top = y - (66 - i * 18) * scale, base = y - (12 + i * 16) * scale;
    c.fillStyle = greens[i] ?? "#166534";
    c.beginPath(); c.moveTo(x, top); c.lineTo(x - w / 2, base); c.lineTo(x + w / 2, base); c.closePath(); c.fill();
    c.fillStyle = "rgba(255,255,255,0.75)";
    c.beginPath(); c.moveTo(x, top); c.lineTo(x - w / 5, top + 10 * scale); c.lineTo(x + w / 5, top + 10 * scale); c.closePath(); c.fill();
  }
  if (decorated) {
    const colors = ["#ef4444", "#f59e0b", "#3b82f6", "#ec4899", "#a855f7"];
    for (let i = 0; i < 9; i++) {
      const bx = x + (hash(i, 4, 2) - 0.5) * 34 * scale;
      const by = y - (18 + hash(i, 8, 2) * 42) * scale;
      c.fillStyle = colors[i % colors.length] ?? "#ef4444";
      c.globalAlpha = 0.65 + 0.35 * Math.sin(now / 300 + i * 1.7);
      c.beginPath(); c.arc(bx, by, 3 * scale, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    c.font = `${15 * scale}px serif`; c.textAlign = "center";
    c.fillText("⭐", x, y - 68 * scale);
  }
}

function drawHouse(c: CanvasRenderingContext2D, x: number, y: number, now: number, big = false) {
  const s = big ? 1.35 : 1;
  shadow(c, x, y, 40 * s);
  // walls (iso-ish front)
  c.fillStyle = "#8a5a3b";
  c.fillRect(x - 30 * s, y - 38 * s, 60 * s, 38 * s);
  c.fillStyle = "#75502f";
  c.fillRect(x + 8 * s, y - 38 * s, 22 * s, 38 * s);
  // snowy roof
  c.fillStyle = "#b91c1c";
  c.beginPath(); c.moveTo(x - 38 * s, y - 36 * s); c.lineTo(x, y - 66 * s); c.lineTo(x + 38 * s, y - 36 * s); c.closePath(); c.fill();
  c.fillStyle = "#ffffff";
  c.beginPath(); c.moveTo(x - 38 * s, y - 36 * s); c.lineTo(x, y - 66 * s); c.lineTo(x + 38 * s, y - 36 * s);
  c.lineTo(x + 30 * s, y - 36 * s); c.lineTo(x, y - 58 * s); c.lineTo(x - 30 * s, y - 36 * s); c.closePath(); c.fill();
  // door + glowing windows
  c.fillStyle = "#5b3a22";
  c.fillRect(x - 7 * s, y - 24 * s, 14 * s, 24 * s);
  const glow = 0.75 + 0.25 * Math.sin(now / 700 + x);
  c.fillStyle = `rgba(255,196,64,${glow})`;
  c.fillRect(x - 24 * s, y - 30 * s, 11 * s, 11 * s);
  c.fillRect(x + 14 * s, y - 30 * s, 11 * s, 11 * s);
  // string lights
  const colors = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6"];
  for (let i = 0; i < 8; i++) {
    c.fillStyle = colors[i % 4] ?? "#ef4444";
    c.globalAlpha = 0.6 + 0.4 * Math.sin(now / 250 + i * 2);
    c.beginPath(); c.arc(x - 32 * s + i * 9 * s, y - 38 * s + Math.sin(i) * 3, 2.6, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
}

function drawDecor(c: CanvasRenderingContext2D, kind: string, x: number, y: number, now: number) {
  if (kind === "tree") drawTree(c, x, y, 0.95, now);
  else if (kind === "bigtree") drawTree(c, x, y, 1.7, now);
  else if (kind === "house") drawHouse(c, x, y, now);
  else if (kind === "workshop") { drawHouse(c, x, y, now, true); c.font = "26px serif"; c.textAlign = "center"; c.fillText("🎁", x, y - 96); }
  else if (kind === "castle") {
    shadow(c, x, y, 46);
    c.fillStyle = "#bfe3f7"; c.fillRect(x - 38, y - 78, 76, 78);
    c.fillStyle = "#93c8ea"; c.fillRect(x - 52, y - 58, 20, 58); c.fillRect(x + 32, y - 58, 20, 58);
    c.fillStyle = "#ffffff";
    for (const tx of [-42, 42]) { c.beginPath(); c.moveTo(x + tx - 14, y - 56); c.lineTo(x + tx, y - 86); c.lineTo(x + tx + 14, y - 56); c.closePath(); c.fill(); }
    c.beginPath(); c.moveTo(x - 44, y - 76); c.lineTo(x, y - 112); c.lineTo(x + 44, y - 76); c.closePath(); c.fill();
    c.fillStyle = "rgba(255,196,64,0.95)"; c.fillRect(x - 6, y - 40, 12, 40);
    c.font = "22px serif"; c.textAlign = "center"; c.fillText("❄️", x, y - 118);
  } else if (kind === "pillar") {
    shadow(c, x, y, 16);
    c.fillStyle = "#dbeafe"; c.fillRect(x - 8, y - 62, 16, 62);
    c.fillStyle = "#ffffff"; c.fillRect(x - 12, y - 70, 24, 10);
    c.font = "18px serif"; c.textAlign = "center"; c.fillText("🔥", x, y - 72 + Math.sin(now / 200 + x) * 2);
  } else { // rock
    shadow(c, x, y, 26);
    c.fillStyle = "#7d8aa0";
    c.beginPath(); c.moveTo(x - 30, y); c.lineTo(x - 14, y - 38); c.lineTo(x + 10, y - 48); c.lineTo(x + 30, y); c.closePath(); c.fill();
    c.fillStyle = "#ffffff";
    c.beginPath(); c.moveTo(x - 14, y - 38); c.lineTo(x + 10, y - 48); c.lineTo(x + 18, y - 34); c.lineTo(x - 4, y - 28); c.closePath(); c.fill();
  }
}

function drawNode(c: CanvasRenderingContext2D, kind: string, x: number, y: number, now: number) {
  const pulse = 1 + Math.sin(now / 400 + x) * 0.04;
  if (kind === "tree") { drawTree(c, x, y, 1.05 * pulse, now); return; }
  shadow(c, x, y, 20);
  c.textAlign = "center";
  if (kind === "pond") {
    c.fillStyle = "#7dd3fc";
    c.beginPath(); c.ellipse(x, y - 2, 34, 15, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,0.7)";
    c.beginPath(); c.ellipse(x - 8, y - 6, 14, 5, 0, 0, Math.PI * 2); c.fill();
    c.font = "24px serif"; c.fillText("🎣", x, y - 16);
  } else if (kind === "farm") {
    c.fillStyle = "#7c5a3a";
    c.beginPath(); c.ellipse(x, y - 2, 30, 13, 0, 0, Math.PI * 2); c.fill();
    c.font = "24px serif"; c.fillText("🥕", x - 12, y - 8); c.fillText("🌱", x + 12, y - 8);
  } else if (kind === "berry") {
    c.fillStyle = "#166534";
    c.beginPath(); c.arc(x, y - 16, 20 * pulse, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#ffffff";
    c.beginPath(); c.arc(x, y - 28, 13, 0, Math.PI * 2); c.fill();
    c.font = "20px serif"; c.fillText("🫐", x, y - 12);
  } else if (kind === "chest") {
    c.font = `${38 * pulse}px serif`;
    c.fillText("🧰", x, y - 6 + Math.sin(now / 350) * 3);
    c.fillStyle = "rgba(242,182,60,0.95)";
    c.font = "16px serif"; c.fillText("✨", x + 22, y - 36); c.fillText("✨", x - 24, y - 28);
  } else if (kind === "present") {
    c.font = `${36 * pulse}px serif`;
    c.fillText("🎁", x, y - 6 + Math.sin(now / 350) * 3);
    c.fillStyle = "rgba(242,182,60,0.9)";
    c.font = "14px serif"; c.fillText("✨", x + 20, y - 34);
  } else {
    // mineral veins
    const colors: Record<string, string> = { crystal: "#a5f3fc", iron: "#c08552", silver: "#e5e7eb", gold: "#fbbf24", gem: "#67e8f9" };
    c.fillStyle = "#64748b";
    c.beginPath(); c.moveTo(x - 26, y); c.lineTo(x - 8, y - 30); c.lineTo(x + 14, y - 36); c.lineTo(x + 26, y); c.closePath(); c.fill();
    c.fillStyle = colors[kind] ?? "#a5f3fc";
    for (let i = 0; i < 4; i++) {
      const gx = x - 14 + i * 9, gy = y - 12 - (i % 2) * 10;
      c.beginPath(); c.moveTo(gx, gy - 12 * pulse); c.lineTo(gx + 5, gy); c.lineTo(gx, gy + 5); c.lineTo(gx - 5, gy); c.closePath(); c.fill();
    }
    c.font = "18px serif";
    c.fillText(kind === "gem" ? "💎" : kind === "gold" ? "🥇" : kind === "silver" ? "🥈" : "❄️", x, y - 40);
  }
}

function drawCharacter(c: CanvasRenderingContext2D, x: number, y: number, ch: CharState, now: number, moving: boolean) {
  const bob = moving ? Math.abs(Math.sin(now / 110)) * 4 : Math.sin(now / 600) * 1.2;
  shadow(c, x, y, 16);
  const outfit = OUTFITS[ch.outfit] ?? "#d63a2f";
  const equippedOutfit = ch.equipment.outfit;
  const bodyColor = equippedOutfit === "santa_suit" ? "#c62828" : equippedOutfit === "elf_outfit" ? "#1e8a4c" : outfit;
  // legs
  c.fillStyle = "#334155";
  const swing = moving ? Math.sin(now / 110) * 6 : 0;
  c.fillRect(x - 9 + swing * 0.4, y - 16 - bob * 0.3, 7, 15);
  c.fillRect(x + 2 - swing * 0.4, y - 16 - bob * 0.3, 7, 15);
  // body
  c.fillStyle = bodyColor;
  c.beginPath(); c.roundRect(x - 13, y - 42 - bob, 26, 28, 9); c.fill();
  c.fillStyle = "#ffffff";
  c.fillRect(x - 13, y - 20 - bob, 26, 5); // belt trim
  c.fillStyle = "#f2b63c";
  c.fillRect(x - 4, y - 21 - bob, 8, 7); // buckle
  // arms
  c.fillStyle = bodyColor;
  c.beginPath(); c.roundRect(x - 19, y - 40 - bob + swing * 0.5, 7, 20, 4); c.fill();
  c.beginPath(); c.roundRect(x + 12, y - 40 - bob - swing * 0.5, 7, 20, 4); c.fill();
  // head
  c.fillStyle = "#f2c79b";
  c.beginPath(); c.arc(x, y - 52 - bob, 11, 0, Math.PI * 2); c.fill();
  // hair
  c.fillStyle = HAIRS[ch.hair] ?? "#6b4226";
  c.beginPath(); c.arc(x, y - 56 - bob, 11, Math.PI, Math.PI * 2); c.fill();
  c.fillRect(x - 11, y - 56 - bob, 4, 12);
  c.fillRect(x + 7, y - 56 - bob, 4, 12);
  // santa hat
  c.fillStyle = "#d63a2f";
  c.beginPath(); c.moveTo(x - 11, y - 60 - bob); c.lineTo(x + 4, y - 78 - bob); c.lineTo(x + 13, y - 60 - bob); c.closePath(); c.fill();
  c.fillStyle = "#ffffff";
  c.beginPath(); c.roundRect(x - 12, y - 63 - bob, 25, 6, 3); c.fill();
  c.beginPath(); c.arc(x + 5, y - 78 - bob, 4.5, 0, Math.PI * 2); c.fill();
  // face
  c.fillStyle = "#1f2937";
  c.beginPath(); c.arc(x - 4, y - 52 - bob, 1.6, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(x + 4, y - 52 - bob, 1.6, 0, Math.PI * 2); c.fill();
  c.strokeStyle = "#b45309"; c.lineWidth = 1.4;
  c.beginPath(); c.arc(x, y - 48 - bob, 4, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
  c.lineWidth = 1;
  // weapon in hand
  if (ch.equipment.weapon) {
    c.font = "20px serif"; c.textAlign = "center";
    c.fillText(ch.equipment.weapon === "candy_cane" ? "🍭" : "🗡️", x + 22, y - 22 - bob);
  }
}
