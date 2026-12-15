"use client";
// The picture beside "Read only by design.": three isometric layers over construction lines. The top plate
// is SCO's data (a grid of squares, some lit and twinkling), the middle plate is the review (a "Call" flag
// and decision markers), the bottom box is the record (the calls kept as Issues, as log lines). The layer
// that matches the chosen row is lit; the other two are dimmed. Drawn here, on a 400 x 480 grid.

import { useEffect, useRef, useState } from "react";
import { useOnScreen, useReducedMotion } from "@/lib/hooks";
import { SNAP } from "@/lib/figures";

const C = 200; // centre line
const W = 132; // half-width of a plate
const H = W * Math.tan(Math.PI / 6); // half-height of a plate (isometric, 30 degrees)
const TOP = 128, MID = 212, BOX = 291; // the plates' centre levels
const THICK = 15, BOX_H = 58;

type Pt = [number, number];
const pt = (p: Pt) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
const poly = (...ps: Pt[]) => ps.map(pt).join(" ");
/** A point on a plate's top face: u runs from the back corner to the right one, v to the left one. */
const on = (y: number, u: number, v: number, w = W): Pt => {
  const h = w * Math.tan(Math.PI / 6);
  return [C + w * (u - v), y - h + h * (u + v)];
};

/** A small deterministic random, so the grid looks the same on the server and in the browser. */
function rand(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

// The data grid: 20 x 20 squares, a margin of one, the centre 6 x 6 left for the SCO chip.
const N = 20;
const GRID = (() => {
  const r = rand(7);
  const cells: { u: number; v: number; tone: number; tw: number; d: number; dur: number }[] = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    if (i >= 7 && i <= 12 && j >= 7 && j <= 12) continue;
    const x = r();
    const tone = x < 0.1 ? 3 : x < 0.3 ? 2 : x < 0.62 ? 1 : 0; // 3 lit, 2 grey, 1 dim, 0 dark
    const tw = r() < 0.16 ? 1 : 0; // twinkles
    cells.push({ u: i / N, v: j / N, tone, tw, d: +(r() * 4).toFixed(2), dur: +(1.8 + r() * 2.6).toFixed(2) });
  }
  return cells;
})();
const TONE = ["#141414", "#262626", "#5c5c5c", "#fafafa"];

// The review plate: a finer dot grid and the markers of the decisions it gives.
const M = 24;
const DOTS = (() => {
  const r = rand(11);
  const out: { u: number; v: number; o: number }[] = [];
  for (let i = 1; i < M; i++) for (let j = 1; j < M; j++) out.push({ u: i / M, v: j / M, o: r() < 0.25 ? 0.55 : 0.22 });
  return out;
})();
const MARKS: { u: number; v: number; k: "stop" | "switch" | "ask" }[] = [
  { u: 0.3, v: 0.62, k: "stop" }, { u: 0.62, v: 0.42, k: "switch" }, { u: 0.74, v: 0.5, k: "stop" },
  { u: 0.42, v: 0.78, k: "ask" }, { u: 0.82, v: 0.2, k: "stop" },
];

/** The record: the first two supplier calls, opened and closed as Issues in SCO. */
function logLines(): { t: string; ev: string; arg: string }[] {
  const calls = SNAP.callList.filter((c) => c.objectType === "Supplier");
  const a = calls[0], b = calls[1];
  const stop = /stop (\d+)/.exec(a?.description ?? "")?.[1];
  const ask = /ask about (\d+)/.exec(a?.description ?? "")?.[1];
  const out = [{ t: "09:41", ev: "issue.open", arg: a?.uid ?? "" }];
  if (stop && ask) out.push({ t: "09:52", ev: "issue.note", arg: `stop ${stop}, ask ${ask}` });
  out.push({ t: "10:02", ev: "issue.close", arg: "[DONE]" });
  if (b) out.push({ t: "10:05", ev: "issue.open", arg: b.uid });
  return out;
}
const LOG = logLines();

/** The construction lines: four outline levels, the outer edges, ticks to each plate, the front edge. */
function construction() {
  const R = 166, RH = R * Math.tan(Math.PI / 6);
  const levels = [108.4, 180, 257.5, 371.6];
  const out: { d: string; dash?: boolean }[] = [];
  levels.forEach((y) => {
    out.push({ d: `M${C + R} ${y}L${C} ${y - RH}L${C - R} ${y}`, dash: true }); // back edges
    out.push({ d: `M${C - R} ${y}L${C} ${y + RH}L${C + R} ${y}` }); // front edges
  });
  out.push({ d: `M${C - R} ${levels[0]}L${C - R} ${levels[3]}M${C + R} ${levels[0]}L${C + R} ${levels[3]}` });
  out.push({ d: `M${C} ${levels[0] + RH}L${C} ${levels[3] + RH}` });
  [TOP, MID, BOX].forEach((y) => out.push({ d: `M${C - R} ${y}L${C - W} ${y}M${C + W} ${y}L${C + R} ${y}` }));
  return out;
}
const LINES = construction();

function Plate({ y, t = THICK, face = "#0a0a0a" }: { y: number; t?: number; face?: string }) {
  const top = on(y, 0, 0), right = on(y, 1, 0), front = on(y, 1, 1), left = on(y, 0, 1);
  const dn = (p: Pt): Pt => [p[0], p[1] + t];
  return (
    <>
      <polygon points={poly(left, front, dn(front), dn(left))} fill="#070707" />
      <polygon points={poly(front, right, dn(right), dn(front))} fill="#050505" />
      <polygon points={poly(top, right, front, left)} fill={face} />
      <path d={`M${pt(left)}L${pt(top)}L${pt(right)}L${pt(dn(right))}L${pt(dn(front))}L${pt(dn(left))}ZM${pt(left)}L${pt(front)}L${pt(right)}M${pt(front)}L${pt(dn(front))}`}
        fill="none" stroke="currentColor" strokeWidth="0.75" strokeLinejoin="round" />
    </>
  );
}

/** A solid black shape under each layer, so a dimmed layer still hides what is behind it. */
function Mask({ y, t }: { y: number; t: number }) {
  const top = on(y, 0, 0), right = on(y, 1, 0), front = on(y, 1, 1), left = on(y, 0, 1);
  return <polygon points={poly(left, top, right, [right[0], right[1] + t], [front[0], front[1] + t], [left[0], left[1] + t])} fill="#000" />;
}

function DataLayer() {
  const s = 1 / N, g = 0.18 / N;
  const chip = (u0: number, u1: number, lift: number): Pt[] => [on(TOP - lift, u0, u0), on(TOP - lift, u1, u0), on(TOP - lift, u1, u1), on(TOP - lift, u0, u1)];
  const base = chip(0.36, 0.64, 0), lid = chip(0.36, 0.64, 9);
  const ring = 0.5;
  return (
    <g className="tr-data">
      <Plate y={TOP} />
      {/* the inner dashed edge */}
      <polygon points={poly(on(TOP, 0.03, 0.03), on(TOP, 0.97, 0.03), on(TOP, 0.97, 0.97), on(TOP, 0.03, 0.97))} fill="none" stroke="#3d3d3d" strokeWidth="0.6" strokeDasharray="3 3" />
      {GRID.map((c, k) => (
        <polygon key={k} className={c.tw ? "tr-tw" : undefined}
          style={c.tw ? { animationDelay: `-${c.d}s`, animationDuration: `${c.dur}s` } : undefined}
          points={poly(on(TOP, c.u + g, c.v + g), on(TOP, c.u + s - g, c.v + g), on(TOP, c.u + s - g, c.v + s - g), on(TOP, c.u + g, c.v + s - g))}
          fill={TONE[c.tw ? 3 : c.tone]} />
      ))}
      {/* a ring that spreads from the chip while this layer is lit */}
      <g transform={`translate(${C} ${TOP}) scale(1 ${Math.tan(Math.PI / 6)})`}>
        <circle className="tr-ring" r={W * Math.SQRT2 * ring * 0.9} fill="none" stroke="#999" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      </g>
      {/* the SCO chip in the middle */}
      <polygon points={poly(base[3], base[2], lid[2], lid[3])} fill="#0d0d0d" stroke="currentColor" strokeWidth="0.6" />
      <polygon points={poly(base[2], base[1], lid[1], lid[2])} fill="#0a0a0a" stroke="currentColor" strokeWidth="0.6" />
      <polygon points={poly(...lid)} fill="#141414" stroke="currentColor" strokeWidth="0.75" />
      <text x={C} y={TOP - 9 + 2.5} textAnchor="middle" className="tr-chip">SCO</text>
    </g>
  );
}

function ReviewLayer() {
  const ringAt = on(MID, 0.06, 0.74);
  const flag: Pt = [ringAt[0], ringAt[1] - 34];
  return (
    <g className="tr-review">
      <Plate y={MID} />
      {DOTS.map((d, k) => { const p = on(MID, d.u, d.v); return <rect key={k} x={p[0] - 0.9} y={p[1] - 0.9} width="1.8" height="1.8" fill="#999" opacity={d.o} />; })}
      {/* three lanes across the plate */}
      {[0.33, 0.66].map((u) => <path key={u} d={`M${pt(on(MID, u, 0.04))}L${pt(on(MID, u, 0.96))}`} stroke="#262626" strokeWidth="0.6" />)}
      {MARKS.map((m, k) => {
        const c = on(MID, m.u, m.v), q = 0.035;
        const pts = poly(on(MID, m.u - q, m.v - q), on(MID, m.u + q, m.v - q), on(MID, m.u + q, m.v + q), on(MID, m.u - q, m.v + q));
        return (
          <g key={k} className="tr-mark" style={{ ["--k" as string]: k }}>
            <polygon points={pts} fill="#262626" stroke="#5c5c5c" strokeWidth="0.5" />
            {m.k === "stop" && <path d={`M${c[0] - 3.2} ${c[1] - 1.6}L${c[0] + 3.2} ${c[1] + 1.6}M${c[0] + 3.2} ${c[1] - 1.6}L${c[0] - 3.2} ${c[1] + 1.6}`} stroke="#000" strokeWidth="1.1" />}
            {m.k === "switch" && <path d={`M${c[0] - 3.5} ${c[1] - 0.8}L${c[0] + 3} ${c[1] - 0.8}M${c[0] + 3.5} ${c[1] + 0.8}L${c[0] - 3} ${c[1] + 0.8}`} stroke="#000" strokeWidth="1.1" />}
            {m.k === "ask" && <circle cx={c[0]} cy={c[1]} r="1.4" fill="#000" />}
          </g>
        );
      })}
      {/* the call flag on its pole */}
      <g transform={`translate(${ringAt[0]} ${ringAt[1]}) scale(1 ${Math.tan(Math.PI / 6)})`}>
        <circle r="7" fill="none" stroke="#5c5c5c" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
        <circle r="3" fill="none" stroke="#999" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
      </g>
      <path d={`M${ringAt[0]} ${ringAt[1]}L${ringAt[0]} ${flag[1] + 19}`} stroke="#999" strokeWidth="0.75" />
      <g transform={`translate(${flag[0] - 50} ${flag[1]})`}>
        <rect width="64" height="19" rx="3" fill="#0d0d0d" stroke="#3d3d3d" strokeWidth="0.6" />
        <rect className="tr-switch" x="5" y="5.5" width="14" height="8" rx="4" fill="#141414" stroke="#5c5c5c" strokeWidth="0.6" />
        <circle className="tr-knob" cx="9" cy="9.5" r="2.4" fill="#5c5c5c" />
        <text x="24" y="13" className="tr-flag">Call</text>
      </g>
    </g>
  );
}

function RecordLayer() {
  const y = BOX, h = BOX_H;
  const left = on(y, 0, 1), front = on(y, 1, 1), right = on(y, 1, 0), top = on(y, 0, 0);
  const dn = (p: Pt): Pt => [p[0], p[1] + h];
  const cos = Math.cos(Math.PI / 6);
  // the left face in its own flat coordinates: x along the face (0..W/cos), y down (0..h)
  const face = `matrix(${cos} 0.5 0 1 ${left[0]} ${left[1]})`;
  const rface = `matrix(${cos} -0.5 0 1 ${front[0]} ${front[1]})`;
  const len = W / cos;
  return (
    <g className="tr-record">
      <polygon points={poly(left, front, dn(front), dn(left))} fill="#070707" />
      <polygon points={poly(front, right, dn(right), dn(front))} fill="#050505" />
      <polygon points={poly(top, right, front, left)} fill="#0a0a0a" />
      <polygon points={poly(on(y, 0.05, 0.05), on(y, 0.95, 0.05), on(y, 0.95, 0.95), on(y, 0.05, 0.95))} fill="none" stroke="#262626" strokeWidth="0.6" />
      <path d={`M${pt(left)}L${pt(top)}L${pt(right)}L${pt(dn(right))}L${pt(dn(front))}L${pt(dn(left))}ZM${pt(left)}L${pt(front)}L${pt(right)}M${pt(front)}L${pt(dn(front))}`}
        fill="none" stroke="currentColor" strokeWidth="0.75" strokeLinejoin="round" />
      {/* the screen with the log */}
      <g transform={face}>
        <rect x="7" y="7" width={len - 26} height={h - 14} rx="2" fill="#030303" stroke="#3d3d3d" strokeWidth="0.6" />
        {LOG.map((l, k) => (
          <text key={k} x="11" y={15.5 + k * 8} className="tr-log" style={{ ["--k" as string]: k }}>
            <tspan fill="#5c5c5c">{l.t} </tspan><tspan fill="#fafafa">{l.ev} </tspan><tspan fill={l.arg === "[DONE]" ? "#4ade80" : "#999"}>{l.arg}</tspan>
          </text>
        ))}
        <text x="11" y={15.5 + LOG.length * 8} className="tr-log tr-cursor" style={{ ["--k" as string]: LOG.length }} fill="#999">{">"}</text>
        {[0, 1, 2].map((k) => <circle key={k} cx={len - 11} cy={14 + k * 5} r="1.1" fill={k === 0 ? "#4ade80" : "#3d3d3d"} className={k === 0 ? "tr-led" : undefined} />)}
      </g>
      {/* the right face: vents and a fan */}
      <g transform={rface}>
        {Array.from({ length: 7 }, (_, k) => <path key={k} d={`M${22 + k * 4} 14L${22 + k * 4} 44`} stroke="#262626" strokeWidth="0.8" />)}
        <circle cx={len - 34} cy={h / 2} r="13" fill="none" stroke="#262626" strokeWidth="0.8" />
        <circle cx={len - 34} cy={h / 2} r="8" fill="none" stroke="#262626" strokeWidth="0.6" />
        <circle cx={len - 34} cy={h / 2} r="2" fill="#262626" />
        <rect x={len - 14} y="10" width="5" height="4" fill="none" stroke="#3d3d3d" strokeWidth="0.6" />
      </g>
    </g>
  );
}

export default function TrustStack({ active }: { active: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const seen = useOnScreen(ref, "0px 0px -15% 0px");
  const reduced = useReducedMotion();
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { if (seen || reduced) setDrawn(true); }, [seen, reduced]);
  const state = (k: number) => (active === k ? "is-on" : "is-off");
  return (
    <svg ref={ref} className={`tr-svg${drawn ? " is-drawn" : ""}${seen && !reduced ? " is-run" : ""}${reduced ? " is-still" : ""}`} viewBox="0 0 400 480" aria-hidden>
      <g className="tr-lines" fill="none" stroke="#3d3d3d" strokeWidth="0.75">
        {LINES.map((l, k) => l.dash
          ? <path key={k} d={l.d} className="tr-dash" style={{ ["--k" as string]: k }} />
          : <path key={k} d={l.d} pathLength={1} className="tr-draw" style={{ ["--k" as string]: k }} />)}
      </g>
      <g className="tr-layers">
        <g className="tr-in" style={{ ["--k" as string]: 0 }}><Mask y={BOX} t={BOX_H} /><g className={`tr-layer ${state(2)}`}><RecordLayer /></g></g>
        <g className="tr-in" style={{ ["--k" as string]: 1 }}><Mask y={MID} t={THICK} /><g className={`tr-layer ${state(1)}`}><ReviewLayer /></g></g>
        <g className="tr-in" style={{ ["--k" as string]: 2 }}><Mask y={TOP} t={THICK} /><g className={`tr-layer ${state(0)}`}><DataLayer /></g></g>
      </g>
    </svg>
  );
}

/** The small isometric icons in the rows: a data plate, a review plate, a record box. */
export function TrustIcon({ k }: { k: number }) {
  const w = 22, h = w * Math.tan(Math.PI / 6), cx = 25;
  const at = (y: number, u: number, v: number): Pt => [cx + w * (u - v), y - h + h * (u + v)];
  const plate = (y: number, t: number) => {
    const top = at(y, 0, 0), right = at(y, 1, 0), front = at(y, 1, 1), left = at(y, 0, 1);
    return (
      <>
        <polygon points={poly(left, front, [front[0], front[1] + t], [left[0], left[1] + t])} fill="#070707" />
        <polygon points={poly(front, right, [right[0], right[1] + t], [front[0], front[1] + t])} fill="#050505" />
        <polygon points={poly(top, right, front, left)} fill="#0a0a0a" />
        <path d={`M${pt(left)}L${pt(top)}L${pt(right)}L${right[0]} ${right[1] + t}L${front[0]} ${front[1] + t}L${left[0]} ${left[1] + t}ZM${pt(left)}L${pt(front)}L${pt(right)}M${pt(front)}L${front[0]} ${front[1] + t}`}
          fill="none" stroke="#999" strokeWidth="0.6" strokeLinejoin="round" />
      </>
    );
  };
  return (
    <svg width="50" height="50" viewBox="0 0 50 50" aria-hidden>
      {k === 0 && <>
        {plate(24, 3)}
        <polygon points={poly(at(24, 0.12, 0.12), at(24, 0.88, 0.12), at(24, 0.88, 0.88), at(24, 0.12, 0.88))} fill="none" stroke="#5c5c5c" strokeWidth="0.5" strokeDasharray="1.5 1.5" />
        <polygon points={poly(at(22.5, 0.38, 0.38), at(22.5, 0.62, 0.38), at(22.5, 0.62, 0.62), at(22.5, 0.38, 0.62))} fill="#141414" stroke="#999" strokeWidth="0.5" />
        {[[0.2, 0.3], [0.75, 0.25], [0.3, 0.8], [0.8, 0.7]].map(([u, v], i) => { const p = at(24, u, v); return <rect key={i} x={p[0] - 0.7} y={p[1] - 0.7} width="1.4" height="1.4" fill="#fafafa" />; })}
      </>}
      {k === 1 && <>
        {plate(24, 3)}
        {[0.33, 0.66].map((u) => <path key={u} d={`M${pt(at(24, u, 0.05))}L${pt(at(24, u, 0.95))}`} stroke="#5c5c5c" strokeWidth="0.5" />)}
        {[0.33, 0.66].map((v) => <path key={v} d={`M${pt(at(24, 0.05, v))}L${pt(at(24, 0.95, v))}`} stroke="#3d3d3d" strokeWidth="0.5" />)}
        {[[0.2, 0.55], [0.75, 0.3]].map(([u, v], i) => { const p = at(24, u, v); return <rect key={i} x={p[0] - 1.6} y={p[1] - 1.1} width="3.2" height="2.2" fill="#fafafa" />; })}
      </>}
      {k === 2 && <>
        {plate(20, 11)}
        <polygon points={poly(at(20, 0.1, 1), [at(20, 0.85, 1)[0], at(20, 0.85, 1)[1]], [at(20, 0.85, 1)[0], at(20, 0.85, 1)[1] + 8], [at(20, 0.1, 1)[0], at(20, 0.1, 1)[1] + 8])}
          transform="translate(0 1.5)" fill="#030303" stroke="#5c5c5c" strokeWidth="0.5" />
        {[0, 1, 2].map((i) => { const a = at(20, 0.18, 1), b = at(20, 0.6 - i * 0.12, 1); return <path key={i} d={`M${a[0]} ${a[1] + 3.5 + i * 2}L${b[0]} ${b[1] + 3.5 + i * 2}`} stroke="#999" strokeWidth="0.6" />; })}
      </>}
    </svg>
  );
}
