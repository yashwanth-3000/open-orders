"use client";
// The three pictures of "How a review runs", drawn after the Air template's 3-step process: a radar whose sweep
// lights the parts that run short, a code window where light runs along a grid while the review works, and a
// stepped line of the money each supplier call stops, worked in order of urgency.

import { useEffect, useRef, useState, type RefObject } from "react";
import { SNAP } from "@/lib/figures";
import { num, usd } from "@/lib/format";
import { useOnScreen, useReducedMotion } from "@/lib/hooks";
import { shortName } from "./marks";

/** The width and height of an element, kept up to date. */
function useBox<T extends HTMLElement>(): [RefObject<T | null>, number, number] {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box[0], box[1]];
}

/* ------------------------------------------------------------------ 1. Project: the radar */

const SPIN = 12; // seconds a turn of the sweep takes; a blip lights as the beam passes it and fades over 3 s
const partLabel = (n: string) => n.replace(/ \(.*\)$/, "");
// Where the blips sit: degrees clockwise from straight up, and pixels from the centre. Two carry the names
// of the parts that run short.
const BLIPS: { deg: number; r: number; label?: string; left?: boolean }[] = [
  { deg: 38, r: 150, label: partLabel(SNAP.short[0] ?? ""), left: true },
  { deg: 102, r: 96 },
  { deg: 158, r: 150 },
  { deg: 212, r: 118, label: partLabel(SNAP.short[1] ?? "") },
  { deg: 272, r: 168 },
  { deg: 326, r: 78 },
];

export function Radar() {
  const ref = useRef<HTMLDivElement>(null);
  const on = useOnScreen(ref);
  return (
    <div className={"pr-radar" + (on ? " on" : "")} ref={ref} role="img"
      aria-label={`A radar sweeping the parts; it picks out the ones that run short: ${SNAP.short.map(partLabel).join(" and ")}.`}>
      <div className="pr-rings" aria-hidden />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <i key={a} className="pr-spoke" style={{ transform: `translate(-50%, -50%) rotate(${a}deg)` }} aria-hidden />)}
      {BLIPS.map((b, i) => {
        const rad = (b.deg * Math.PI) / 180;
        return (
          <span key={i} className={"pr-blip" + (b.left ? " left" : "")} aria-hidden
            style={{ left: `calc(50% + ${(Math.sin(rad) * b.r).toFixed(1)}px)`, top: `calc(50% - ${(Math.cos(rad) * b.r).toFixed(1)}px)`, animationDelay: `${((b.deg / 360) * SPIN).toFixed(3)}s` }}>
            <i />
            {b.label && <em>{b.label}</em>}
          </span>
        );
      })}
      <div className="pr-sweep-clip" aria-hidden>
        <div className="pr-sweep"><div className="pr-wedge" /><div className="pr-beam" /></div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 2. Decide: the code window */

type Trace = { id: number; d: string; dur: number };
const COLS = 5, ROWS = 4;

/** A walk of three or four turns along the grid lines, from a random crossing. */
function walk(w: number, h: number): string {
  const cw = w / COLS, rh = h / ROWS;
  let c = Math.floor(Math.random() * (COLS + 1)), r = Math.floor(Math.random() * (ROWS + 1));
  const pts: [number, number][] = [[c, r]];
  let across = Math.random() < 0.5;
  const turns = 3 + Math.floor(Math.random() * 2);
  for (let k = 0; k < turns; k++) {
    if (across) { const opts = [-1, 1].filter((s) => c + s >= 0 && c + s <= COLS); c += opts[Math.floor(Math.random() * opts.length)]; }
    else { const opts = [-1, 1].filter((s) => r + s >= 0 && r + s <= ROWS); r += opts[Math.floor(Math.random() * opts.length)]; }
    pts.push([c, r]);
    across = !across;
  }
  return pts.map(([x, y], i) => `${i ? "L" : "M"}${(x * cw).toFixed(2)} ${(y * rh).toFixed(2)}`).join(" ");
}

export function CodeWindow() {
  const [ref, w, h] = useBox<HTMLDivElement>();
  const on = useOnScreen(ref);
  const reduced = useReducedMotion();
  const [traces, setTraces] = useState<Trace[]>([]);
  useEffect(() => {
    if (!on || reduced || !w || !h) return;
    let id = 0;
    const add = () => {
      const dur = 4 + Math.random() * 1;
      const t = { id: ++id, d: walk(w, h), dur };
      setTraces((list) => [...list.slice(-2), t]);
    };
    add();
    const timer = setInterval(add, 2200);
    return () => { clearInterval(timer); setTraces([]); };
  }, [on, reduced, w, h]);
  const cw = w / COLS, rh = h / ROWS;
  return (
    <div className={"pr-code" + (on ? " on" : "")}>
      <div className="pr-bar">
        <span className="pr-wdots" aria-hidden><i /><i /><i /></span>
        <span className="pr-file">
          <svg width="10" height="12" viewBox="0 0 10 12" fill="none" aria-hidden><rect x="0.75" y="5.25" width="8.5" height="6" rx="1.25" stroke="currentColor" strokeWidth="1.1" /><path d="M2.75 5.25V3.5a2.25 2.25 0 0 1 4.5 0v1.75" stroke="currentColor" strokeWidth="1.1" /></svg>
          <span>po-review.cls</span>
        </span>
        <span className="pr-copy" aria-hidden>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="4.25" y="4.25" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.1" /><path d="M9.75 2.25v-.5c0-.55-.45-1-1-1h-7c-.55 0-1 .45-1 1v7c0 .55.45 1 1 1h.5" stroke="currentColor" strokeWidth="1.1" /></svg>
        </span>
      </div>
      <div className="pr-grid" ref={ref}>
        {w > 0 && (
          <svg width={w} height={h} aria-hidden>
            <g className="pr-gridlines" shapeRendering="crispEdges">
              {Array.from({ length: COLS + 1 }, (_, i) => <path key={"c" + i} d={`M${(i * cw).toFixed(2)} 0V${h}`} />)}
              {Array.from({ length: ROWS + 1 }, (_, i) => <path key={"r" + i} d={`M0 ${(i * rh).toFixed(2)}H${w}`} />)}
            </g>
            {traces.map((t) => (
              <g key={t.id} className="pr-trace" style={{ animationDuration: `${t.dur}s` }}>
                <path d={t.d} pathLength={100} className="glow" style={{ animationDuration: `${t.dur}s` }} />
                <path d={t.d} pathLength={100} style={{ animationDuration: `${t.dur}s` }} />
              </g>
            ))}
          </svg>
        )}
      </div>
      <div className="pr-badge" role="status">
        <span className="pr-loader" aria-hidden>{[0, 1, 2, 7, 8, 3, 6, 5, 4].map((k, i) => <i key={i} style={k === 8 ? undefined : { animationDelay: `${k * 100 - 800}ms` }} className={k === 8 ? "mid" : undefined} />)}</span>
        <span>Reviewing</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 3. Call: the stepped chart */

// Each supplier call's stop value, read from its description ("stop 27 ($51,075)"), in order of urgency.
export const CALLS = SNAP.callList
  .map((c, i) => ({ c, i, m: c.supplier ? /stop (\d+) \(\$([\d,]+)\)/.exec(c.description) : null }))
  .filter((x) => x.m)
  .sort((a, b) => a.c.urgency - b.c.urgency || a.i - b.i)
  .map(({ c, m }) => ({ supplier: c.supplier as string, id: c.objectId, urgency: c.urgency, lines: Number(m![1]), value: Number(m![2].replace(/,/g, "")) }));

export function CallChart() {
  const [ref, w, h] = useBox<HTMLDivElement>();
  const seen = useSeenOnce(ref);
  const [hover, setHover] = useState<number | null>(null);
  const n = CALLS.length;
  const totals = CALLS.reduce<number[]>((acc, c) => [...acc, (acc[acc.length - 1] ?? 0) + c.value], []);
  const max = totals[n - 1] || 1;
  const right = w - 2.75, top = 2.75, bottom = h - 23.6;
  const step = right / n;
  const y = (v: number) => 18 + (1 - v / max) * (bottom - 18 - 40);
  let line = "";
  totals.forEach((v, i) => { line += i === 0 ? `M0,${y(v)} L${step},${y(v)}` : ` L${i * step},${y(v)} L${(i + 1) * step},${y(v)}`; });
  const fill = `${line} L${right},${h + 10} L0,${h + 10} Z`;
  const urgent = CALLS.filter((c) => c.urgency === CALLS[0]?.urgency).length;
  const mark = urgent * step;
  const move = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setHover(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))));
  };
  const hc = hover != null ? CALLS[hover] : null;
  const hx = hover != null ? hover * step : 0, hy = hover != null ? y(totals[hover]) : 0;
  const flip = hover != null && hover >= n / 2;
  return (
    <div className="pr-graph" ref={ref} onPointerMove={move} onPointerLeave={() => setHover(null)} role="img"
      aria-label={`The money the supplier calls stop, added up in order of urgency: ${CALLS.map((c) => `${shortName(c.supplier)} ${usd(c.value)}`).join(", ")}; ${usd(max)} in all.`}>
      {w > 0 && (
        <svg width={w} height={h} aria-hidden>
          <defs>
            <linearGradient id="pr-fill" x1="0" y1={top} x2="0" y2={h + 24} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fafafa" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#fafafa" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1={mark} x2={mark} y1={top} y2={bottom} className="pr-mark" />
          <g className={"pr-reveal" + (seen ? " in" : "")}>
            <path d={fill} fill="url(#pr-fill)" />
            <path d={line} className="pr-line" />
          </g>
          {CALLS.map((c, i) => (
            <text key={c.id} x={(i + 0.5) * step} y={h - 6.6} textAnchor="middle" dominantBaseline="middle" className="pr-axis">{String(i + 1).padStart(2, "0")}</text>
          ))}
          {hc && <><circle cx={Math.max(3.5, hx)} cy={hy} r="3.5" className="pr-dot" /><path d={flip ? `M${hx - 4},${hy} h-10` : `M${Math.max(3.5, hx) + 4},${hy} h10`} className="pr-tie" /></>}
        </svg>
      )}
      {hc && (
        <div className={"pr-tip" + (flip ? " flip" : "")} style={{ left: flip ? hx - 14 : Math.max(3.5, hx) + 14, top: hy }}>
          <span>{shortName(hc.supplier)}</span>
          <b>{usd(hc.value)}</b>
          <em>{num(hc.lines)} lines</em>
        </div>
      )}
    </div>
  );
}

/** True from the first time the element comes on screen. */
function useSeenOnce(ref: RefObject<Element | null>): boolean {
  const on = useOnScreen(ref, "0px 0px -15% 0px");
  const [seen, setSeen] = useState(false);
  useEffect(() => { if (on) setSeen(true); }, [on]);
  return seen;
}
