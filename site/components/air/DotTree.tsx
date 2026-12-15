"use client";
// A tree drawn in dots on a canvas, shared by the "Built on SCO data" section and the closing call.
// Roots at the bottom (what the desk reads), a trunk and three branches in the middle (what it decides), and
// a canopy of six bright square clusters (the suppliers it writes calls to). The dots sit on a 6px grid and
// twinkle a little; in the data section one part of the tree is lit at a time and the view glides to it.
// The canvas is drawn at the screen's pixel density, and the loop rests when the tree is off screen or the
// tab is hidden. Under reduced motion it is drawn once per change, without twinkle or gliding.

import { useEffect, useRef, type CSSProperties } from "react";
import { useReducedMotion } from "@/lib/hooks";

export type Part = 0 | 1 | 2; // 0 roots, 1 trunk and branches, 2 canopy
type Kind = "node" | "hub" | "cluster";
// ndy: how far the label moves up or down on a narrow canvas (under 500px), where the roots sit close together.
type TreeNode = { id: string; x: number; y: number; part: Part; kind: Kind; side?: "l" | "r"; ndy?: number };
export type TreeLabels = Record<string, { name: string; sub: string }>;

// The tree in its own units: the fork at the top of the trunk is (0, 0), y grows downwards; 1 unit = 1px on
// a 700px wide canvas.
export const NODES: TreeNode[] = [
  { id: "hub", x: 0, y: 294, part: 0, kind: "hub" },
  { id: "po", x: -205, y: 346, part: 0, kind: "node", side: "l", ndy: -16 },
  { id: "ship", x: -108, y: 394, part: 0, kind: "node", side: "l", ndy: 14 },
  { id: "stock", x: 196, y: 362, part: 0, kind: "node", side: "r" },
  { id: "need", x: 0, y: 0, part: 1, kind: "node", side: "r" },
  { id: "cover", x: -146, y: -90, part: 1, kind: "node", side: "l" },
  { id: "notice", x: 159, y: -79, part: 1, kind: "node", side: "r" },
  { id: "decide", x: 12, y: -158, part: 1, kind: "node", side: "r" },
  { id: "c0", x: -262, y: -238, part: 2, kind: "cluster", side: "r" },
  { id: "c1", x: -150, y: -345, part: 2, kind: "cluster", side: "l" },
  { id: "c2", x: 25, y: -392, part: 2, kind: "cluster", side: "r" },
  { id: "c3", x: 180, y: -330, part: 2, kind: "cluster", side: "r" },
  { id: "c4", x: 290, y: -228, part: 2, kind: "cluster", side: "l" },
  { id: "c5", x: -95, y: -252, part: 2, kind: "cluster", side: "r" },
];
const AT = Object.fromEntries(NODES.map((n) => [n.id, n]));

// Dotted paths between nodes, each belonging to the part it lights with.
const EDGES: [string, string, Part][] = [
  ["hub", "po", 0], ["hub", "ship", 0], ["hub", "stock", 0],
  ["hub", "need", 1], ["need", "cover", 1], ["need", "notice", 1], ["need", "decide", 1],
  ["decide", "c2", 2], ["decide", "c5", 2], ["decide", "c4", 2], ["cover", "c0", 2], ["cover", "c1", 2],
  ["notice", "c3", 2], ["notice", "c4", 2], ["c0", "c1", 2], ["c1", "c2", 2], ["c2", "c3", 2], ["c3", "c4", 2], ["c5", "c1", 2],
];

// The skeleton the dots grow around: [x1, y1, x2, y2, half-width, part].
const BONES: [number, number, number, number, number, Part][] = [
  [0, 300, 0, 0, 15, 1], [0, 0, 12, -158, 10, 1],
  [0, -6, -146, -90, 9, 1], [0, -6, 159, -79, 9, 1],
  [-146, -90, -262, -238, 8, 2], [-146, -90, -150, -345, 6, 2], [12, -158, 25, -392, 6, 2], [12, -158, -95, -252, 6, 2],
  [159, -79, 180, -330, 6, 2], [159, -79, 290, -228, 8, 2],
  [0, 294, -150, 324, 9, 0], [0, 294, -80, 352, 6, 0], [0, 294, 135, 322, 9, 0], [0, 294, 64, 348, 6, 0], [-60, 306, -190, 312, 5, 0],
];

const PITCH = 6;
const LEVELS = [0.1, 0.16, 0.24, 0.34, 0.46, 0.6];

type Dot = { x: number; y: number; a: number; s: number; part: Part; tw: number; ph: number; sp: number };
type Scene = { dots: Dot[]; k: number };

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function segDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return [Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)), t] as const;
}

/** Lays the dots out on the grid for a tree drawn at scale k (cells stay 6px whatever the scale). */
function build(k: number, lush: number): Scene {
  const r = rng(7);
  const dots: Dot[] = [];
  const taken = new Set<string>();
  const push = (i: number, j: number, a: number, s: number, part: Part, twinkle: number) => {
    const key = i + "," + j;
    if (taken.has(key)) return;
    taken.add(key);
    dots.push({ x: i * PITCH, y: j * PITCH, a, s, part, tw: r() < 0.45 ? twinkle : 0, ph: r() * Math.PI * 2, sp: 0.6 + r() * 1.6 });
  };
  // The clusters first: 9 by 9 bright squares (7 by 7 on small canvases), corners cut.
  const half = k > 0.75 ? 4 : 2;
  for (const n of NODES) {
    if (n.kind !== "cluster") continue;
    const ci = Math.round((n.x * k) / PITCH), cj = Math.round((n.y * k) / PITCH);
    for (let di = -half; di <= half; di++) for (let dj = -half; dj <= half; dj++) {
      if (Math.abs(di) === half && Math.abs(dj) === half) continue;
      const edge = Math.abs(di) === half || Math.abs(dj) === half;
      push(ci + di, cj + dj, edge ? 0.45 + r() * 0.3 : r() < 0.15 ? 0.55 : 0.82 + r() * 0.18, 4, 2, 0.12);
    }
  }
  // Then the branches, and a thin cloud around the canopy and trunk.
  const i0 = Math.floor((-380 * k) / PITCH), i1 = Math.ceil((380 * k) / PITCH);
  const j0 = Math.floor((-460 * k) / PITCH), j1 = Math.ceil((430 * k) / PITCH);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const wx = (i * PITCH) / k, wy = (j * PITCH) / k;
    let best = 0, part: Part = 1;
    for (const [x1, y1, x2, y2, w, p] of BONES) {
      const [d, t] = segDist(wx, wy, x1, y1, x2, y2);
      const ww = w * (p === 0 ? 1.1 - 0.6 * t : 1) * Math.max(1, 0.85 / k) * (p === 2 ? lush : 1 + (lush - 1) / 2);
      const f = d < ww ? 0.78 * Math.pow(1 - d / ww, 0.55) + 0.12 : d < ww * 2.4 ? 0.1 * (1 - (d - ww) / (ww * 1.4)) : 0;
      if (f > best) { best = f; part = p; }
    }
    // the canopy cloud
    const ex = (wx - 10) / 350, ey = (wy + 285) / 165, e = ex * ex + ey * ey;
    const cloud = lush > 1 ? 0.42 : 0.13;
    if (e < 1 && cloud * Math.pow(1 - e, 0.6) > best) { best = cloud * Math.pow(1 - e, 0.6); part = 2; }
    // the root spread
    const rx = wx / 230, ry = (wy - 318) / 42, re = rx * rx + ry * ry;
    if (re < 1 && 0.12 * (1 - re) > best) { best = 0.12 * (1 - re); part = 0; }
    if (r() >= best) continue;
    const top = best > 0.5 ? 2 : best > 0.25 ? 1 : 0;
    const a = LEVELS[Math.min(LEVELS.length - 1, Math.floor(r() * 4) + top)];
    push(i, j, a, 3, part, 0.5);
  }
  return { dots, k };
}

type Props = {
  mode: "data" | "cta";
  /** The lit part, in the data section. */
  active?: Part;
  labels?: TreeLabels;
  className?: string;
  style?: CSSProperties;
};

const DIM = 0.3;

export default function DotTree({ mode, active = 1, labels, className, style }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const cvs = useRef<HTMLCanvasElement>(null);
  const tags = useRef<Record<string, HTMLDivElement | null>>({});
  const reduced = useReducedMotion();
  const activeRef = useRef(active);
  const kick = useRef<() => void>(() => {});
  activeRef.current = active;

  useEffect(() => {
    const el = wrap.current, c = cvs.current;
    if (!el || !c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let W = 0, H = 0, dpr = 1, scene: Scene | null = null;
    let raf = 0, onScreen = false, shown = !document.hidden;
    const lit: number[] = [1, 1, 1].map((_, p): number => (mode === "cta" || p === activeRef.current ? 1 : DIM));
    let cam = 0, camFrom = 0, camTo = 0, camT0 = 0, last = 0;
    let shownActive = activeRef.current;

    const scaleFor = () => (mode === "cta" ? Math.min(0.72, W / 640) : W < 500 ? W / 600 : Math.min(1, W / 660));
    // Data: the roots' nodes sit at 76% of the height, the middle at 58%, the canopy at 45%.
    const camFor = (p: Part) => {
      const k = scaleFor();
      return mode === "cta" ? H * 0.79 : p === 0 ? H * 0.76 - 360 * k : p === 1 ? H * 0.58 + 80 * k : H * 0.45 + 300 * k;
    };
    const widths = new Map<string, number>();

    const resize = () => {
      const w = Math.round(el.clientWidth), h = Math.round(el.clientHeight);
      if (!w || !h) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      if (w !== W || h !== H || c.width !== Math.round(w * dpr)) {
        W = w; H = h;
        c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
        scene = build(scaleFor(), mode === "cta" ? 1.7 : 1);
        el.classList.toggle("narrow", W < 500);
        widths.clear();
        cam = camFrom = camTo = camFor(activeRef.current);
      }
      draw(performance.now());
    };

    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    function draw(now: number) {
      if (!scene) return;
      const still = reduced;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now;
      const a = activeRef.current;
      if (a !== shownActive) {
        shownActive = a;
        camFrom = cam; camTo = camFor(a); camT0 = now;
      }
      // glide the view and the lighting
      if (still) cam = camTo;
      else {
        const t = Math.min(1, (now - camT0) / 1500);
        cam = camFrom + (camTo - camFrom) * ease(t);
      }
      for (let p = 0; p < 3; p++) {
        const target = mode === "cta" || p === a ? 1 : DIM;
        lit[p] = still ? target : lit[p] + (target - lit[p]) * Math.min(1, dt * 3.2);
      }
      const k = scene.k, cx = Math.round(W / 2), cy = cam;
      const time = now / 1000;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, W, H);
      ctx!.fillStyle = "#fff";
      for (const d of scene.dots) {
        const y = cy + d.y;
        if (y < -6 || y > H + 6) continue;
        let al = d.a * lit[d.part];
        if (d.tw && !still) al *= 1 + d.tw * Math.sin(time * d.sp + d.ph);
        if (al < 0.02) continue;
        ctx!.globalAlpha = Math.min(1, al);
        const s = d.s * (k < 0.75 && d.s > 3 ? 0.85 : 1);
        ctx!.fillRect(Math.round((cx + d.x - s / 2) * dpr) / dpr, Math.round((y - s / 2) * dpr) / dpr, s, s);
      }
      if (mode === "data") {
        const pos = (id: string) => [cx + AT[id].x * k, cy + AT[id].y * k] as const;
        const on = (p: Part) => (lit[p] - DIM) / (1 - DIM);
        // dotted paths
        ctx!.lineWidth = 1;
        ctx!.setLineDash([2, 3]);
        ctx!.strokeStyle = "#fff";
        EDGES.forEach(([f, t, p]) => {
          const [x1, y1] = pos(f), [x2, y2] = pos(t);
          ctx!.globalAlpha = 0.14 + 0.66 * on(p);
          ctx!.beginPath(); ctx!.moveTo(x1, y1); ctx!.lineTo(x2, y2); ctx!.stroke();
        });
        ctx!.setLineDash([]);
        // small squares running along the lit paths
        EDGES.forEach(([f, t, p], n) => {
          const o = on(p);
          if (o < 0.05) return;
          const [x1, y1] = pos(f), [x2, y2] = pos(t);
          const u = still ? 0.5 : (time / 3.2 + n * 0.37) % 1;
          ctx!.globalAlpha = o * Math.min(1, Math.sin(u * Math.PI) * 2.5);
          ctx!.fillRect(Math.round(x1 + (x2 - x1) * u) - 1.5, Math.round(y1 + (y2 - y1) * u) - 1.5, 3, 3);
        });
        // nodes: white squares when lit, hollow grey ones when not
        for (const n of NODES) {
          const [x, y] = pos(n.id);
          const o = on(n.part);
          if (n.kind === "hub") {
            ctx!.globalAlpha = 0.35 + 0.65 * o;
            ctx!.fillStyle = "#fff";
            ctx!.fillRect(Math.round(x) - 3, Math.round(y) - 3, 6, 6);
            continue;
          }
          const s = 7 + 2 * o;
          ctx!.globalAlpha = 1;
          ctx!.fillStyle = "#000";
          ctx!.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s);
          ctx!.globalAlpha = o;
          ctx!.fillStyle = "#fff";
          ctx!.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s);
          ctx!.globalAlpha = 1 - o;
          ctx!.strokeStyle = "#5c5c5c";
          ctx!.strokeRect(Math.round(x - s / 2) + 0.5, Math.round(y - s / 2) + 0.5, s - 1, s - 1);
          // its label, kept in step with the view and faded near the edges
          const tag = tags.current[n.id];
          if (tag) {
            const off = n.kind === "cluster" ? (k > 0.75 ? 40 : 24) : 15;
            let tw = widths.get(n.id);
            if (tw === undefined) { tw = tag.offsetWidth; widths.set(n.id, tw); }
            const lx = n.side === "l" ? Math.max(tw + 4, x - off) : Math.min(W - 4 - tw, x + off);
            const fade = Math.max(0, Math.min(1, (y - 24) / 50, (H - y - 30) / 50));
            const dy = W < 500 ? n.ndy ?? 0 : 0;
            tag.style.transform = `translate(${Math.round(lx)}px, ${Math.round(y - 15 + dy)}px)${n.side === "l" ? " translateX(-100%)" : ""}`;
            tag.style.opacity = String(fade);
          }
        }
        ctx!.strokeStyle = "#fff";
        ctx!.fillStyle = "#fff";
      }
      ctx!.globalAlpha = 1;
    }

    const loop = (now: number) => {
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    const run = () => {
      cancelAnimationFrame(raf); raf = 0; last = 0;
      if (onScreen && shown && !reduced) raf = requestAnimationFrame(loop);
      else draw(performance.now());
    };
    kick.current = () => { if (!raf) draw(performance.now()); };

    const ro = new ResizeObserver(resize);
    ro.observe(el);
    const io = new IntersectionObserver((e) => { onScreen = e[0].isIntersecting; run(); }, { rootMargin: "100px 0px" });
    io.observe(el);
    const vis = () => { shown = !document.hidden; run(); };
    document.addEventListener("visibilitychange", vis);
    resize();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, [mode, reduced]);

  // Redraw at once when the lit part changes while the loop is resting (reduced motion).
  useEffect(() => { kick.current(); }, [active]);

  return (
    <div ref={wrap} className={"dtr " + (className ?? "")} style={style} aria-hidden>
      <canvas ref={cvs} className="dtr-canvas" />
      {mode === "data" && labels && NODES.filter((n) => labels[n.id]).map((n) => (
        <div key={n.id} ref={(e) => { tags.current[n.id] = e; }} className={"dtr-tag " + (n.side === "l" ? "l" : "r") + (n.kind === "cluster" ? " cl" : "")} data-on={n.part === active || undefined}>
          <span className="dtr-name">{labels[n.id].name}</span>
          <span className="dtr-sub">{labels[n.id].sub}</span>
        </div>
      ))}
    </div>
  );
}
