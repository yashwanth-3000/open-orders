"use client";
// A field of squares on a grid, measured from the Air template's hero: 4px squares on an 8px pitch, almost
// black at rest (#313131 at 10%). Regions drift slowly across (smooth noise moving over the grid); inside a
// region the squares are a step brighter and some light, most in flat #333 and a few in white, each holding
// its state for 0.5 to 4 seconds. The middle, where the heading sits, stays quiet. It draws only while on
// screen and the tab is visible, and once, still, for reduced motion.

import { useEffect, useRef } from "react";

interface Props {
  className?: string;
  spacing?: number;      // grid pitch, px
  dot?: number;          // square size, px
  base?: number;         // opacity of an unlit square
  pattern?: number;      // size of a lit region, px
  coverage?: number;     // share of the field inside a lit region
  softness?: number;     // how soft a region's edge is
  density?: number;      // share of squares in a region that light
  blink?: number;        // share of lit squares that blink
  speed?: number;        // how fast the regions drift
  accentRatio?: number;  // share of lit squares in the grey accent
  calmCentre?: number;   // 0..1: how much less likely a square in the middle is to light
  seed?: number;
}

function hash(x: number, y: number, s: number) {
  const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
function noise(x: number, y: number, s: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export default function DotGrid({
  className = "dotfield", spacing = 8, dot = 4, base = 0.1, pattern = 220, coverage = 0.55, softness = 0.12,
  density = 0.85, blink = 0.35, speed = 1, accentRatio = 0.8, calmCentre = 0.97, seed = 7,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, raf = 0, last = 0, onScreen = true;
    // One record per square: where it is, whether it lights, blinks, its colour, and its blink clock.
    let cells: { x: number; y: number; lit: number; blinks: boolean; grey: boolean; on: boolean; until: number; level: number }[] = [];

    function build() {
      const box = canvas!.getBoundingClientRect();
      if (!box.width) return;
      const scale = Math.min(2, window.devicePixelRatio || 1);
      W = box.width; H = box.height;
      canvas!.width = Math.round(W * scale); canvas!.height = Math.round(H * scale);
      g!.setTransform(scale, 0, 0, scale, 0, 0);
      cells = [];
      let k = 0;
      for (let y = spacing / 2; y < H; y += spacing) {
        for (let x = spacing / 2; x < W; x += spacing) {
          k++;
          const r = hash(k, 1, seed), r2 = hash(k, 2, seed), r3 = hash(k, 3, seed), r4 = hash(k, 4, seed);
          const r5 = (n: number) => hash(n, 5, seed);
          // The middle, where the heading sits, is quieter. Measured on Air, the share of lit squares runs from
          // about 3% in the middle columns to 34% at the rails, and from 8% in the middle rows to 20-25% at the top
          // and bottom; so the chance that a square may light falls off sideways (|dx|^1.5) and, less, upwards.
          const dx = Math.abs(x / W - 0.5) * 2, dy = Math.abs(y / H - 0.5) * 2;
          const across = 1 - calmCentre * (1 - Math.pow(dx, 1.5)), down = 1 - 0.65 * calmCentre * (1 - Math.pow(dy, 1.2));
          const may = r5(k) < across * down;
          cells.push({ x, y, lit: r < density && may ? 1 : 0, blinks: r2 < blink, grey: r3 < accentRatio, on: r2 < blink / 2, until: r4 * 4000, level: 1 });
        }
      }
      draw(performance.now(), 0);
    }

    function draw(now: number, dt: number) {
      const t = now / 1000;
      g!.clearRect(0, 0, W, H);
      const drift = reduced ? 0 : t * 0.035 * speed, lo = 1 - coverage - softness, hi = 1 - coverage + softness;
      for (const c of cells) {
        const region = smooth(lo, hi, noise(c.x / pattern + drift, c.y / pattern + drift * 0.6, seed));
        // Every square is drawn; deep inside a region it is one step brighter (10% to 20%), about a third of them on Air.
        g!.fillStyle = `rgba(49,49,49,${(base * (1 + smooth(0.5, 1, region))).toFixed(3)})`;
        g!.fillRect(c.x - dot / 2, c.y - dot / 2, dot, dot);
        if (!c.lit) continue;
        if (c.blinks && !reduced) {
          if (now > c.until) { c.on = !c.on; c.until = now + 500 + Math.random() * 3500; }
          // A square fades between its states instead of snapping (0.15 s).
          c.level += ((c.on ? 1 : 0) - c.level) * Math.min(1, dt / 150);
        }
        // A square in a region is fully on or off (only the blink fades it); white is full white, as on Air.
        const a = smooth(0.35, 0.65, region) * c.level;
        if (a < 0.02) continue;
        g!.fillStyle = c.grey ? `rgba(51,51,51,${a.toFixed(3)})` : `rgba(250,250,250,${a.toFixed(3)})`;
        g!.fillRect(c.x - dot / 2, c.y - dot / 2, dot, dot);
      }
    }

    function loop(now: number) {
      raf = requestAnimationFrame(loop);
      if (!onScreen || document.hidden) { last = now; return; }
      const dt = now - last;
      if (dt < 33) return; // about 30 frames a second is plenty for a slow field
      last = now;
      draw(now, dt);
    }

    build();
    const ro = new ResizeObserver(build);
    ro.observe(canvas);
    const io = new IntersectionObserver((e) => { onScreen = e[0].isIntersecting; });
    io.observe(canvas);
    if (!reduced) raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [spacing, dot, base, pattern, coverage, softness, density, blink, speed, accentRatio, calmCentre, seed]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
