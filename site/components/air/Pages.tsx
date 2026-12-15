"use client";
// The desk, page by page: all eight of the desk's pages, after Air's "Cases". Three of them as large outlined
// glyphs: a filled shape with an outline and dashed construction lines running across the card; the outlines
// draw themselves in the first time the row is seen, then the fill comes up, and hovering a card lights it.
// The other five follow as a row of compact cards in the same hairline grid, each with a line on what it shows.
// Under them, a button into the desk.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useOnScreen, useReducedMotion } from "@/lib/hooks";
import { ArrowRight, Btn, Head } from "./kit";

type Glyph = { w: number; fill: string; outlines: string[]; lines: number[]; dots?: [number, number][] };

// A rounded rectangle as a path, so it can be filled and outlined by one drawing.
function rect(x: number, y: number, w: number, h: number, r: number) {
  return `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
}
// A bar with rounded top corners standing on the base line (y = 180).
function bar(x: number, w: number, h: number, r: number) {
  const y = 180 - h;
  return `M${x} 180V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V180Z`;
}

// Review: a block of decision squares, three by three, the middle one ticked.
const squares: string[] = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) squares.push(rect(c * 64, r * 64, 52, 52, 10));
const REVIEW: Glyph = {
  w: 180,
  fill: squares.join(""),
  outlines: [...squares, "M77 90l9 9 18-19"],
  lines: [0, 52, 64, 116, 128, 180],
};

// Shortages: four bars against the line of what is needed; the third stops well short of it.
const bars = [bar(0, 40, 180, 10), bar(52, 40, 156, 10), bar(104, 40, 64, 10), bar(156, 40, 168, 10)];
const SHORTAGES: Glyph = { w: 196, fill: bars.join(""), outlines: bars, lines: [0, 24, 116, 180] };

// Dock humidity: the hours' humidity as a curve that rises through the limit and falls back under it.
const curve = "M0 130C50 130 70 20 110 20C150 20 160 100 190 100";
const area = curve + "V172Q190 180 182 180H8Q0 180 0 172Z";
const DOCK: Glyph = { w: 190, fill: area, outlines: [area], lines: [0, 60, 180], dots: [[67.6, 60], [153.75, 60]] };

const CARDS = [
  { href: "/review", label: "Review", glyph: REVIEW, wide: false },
  { href: "/shortages", label: "Shortages", glyph: SHORTAGES, wide: true },
  { href: "/dock", label: "Dock humidity", glyph: DOCK, wide: false },
];
const MORE = [
  { href: "/calls", label: "Calls", text: "The buyer\u2019s calls, kept as Issues in SCO." },
  { href: "/suppliers", label: "Suppliers", text: "Days of notice and on-time delivery." },
  { href: "/lots", label: "Lots", text: "The next lot to ship, first expiring first." },
  { href: "/math", label: "Show the math", text: "Every number and the API call behind it." },
  { href: "/print", label: "Print", text: "The call sheet as a PDF." },
];

export default function Pages() {
  const ref = useRef<HTMLDivElement>(null);
  const on = useOnScreen(ref, "-15% 0px");
  const reduced = useReducedMotion();
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { if (on || reduced) setDrawn(true); }, [on, reduced]);

  return (
    <section className="a-section" id="pages" aria-labelledby="pages-title">
      <div className="a-col">
        <Head title="The desk, page by page" guides={[33.333, 66.667]} id="pages-title" />
        <div className="pg-show" ref={ref} data-drawn={drawn || undefined}>
          <div className="pg-row">
            <div className="pg-stripes" aria-hidden><i /><i /><i /><i /></div>
            {CARDS.map((c) => (
              <Link key={c.href} href={c.href} className={"pg-card" + (c.wide ? " wide" : "")}>
                <Drawing g={c.glyph} />
                <span className="pg-label">{c.label}</span>
              </Link>
            ))}
            <div className="pg-stripes right" aria-hidden><i /><i /><i /><i /></div>
          </div>
          <ul className="pg-more" aria-label="The other five pages">
            {MORE.map((m) => (
              <li key={m.href}>
                <Link href={m.href} className="pg-mini">
                  <span className="pg-mini-top"><span className="pg-label">{m.label}</span><span className="pg-mini-arrow" aria-hidden><ArrowRight size={14} /></span></span>
                  <span className="pg-mini-text">{m.text}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="pg-foot">
            <p className="pg-link">Eight pages, one desk</p>
            <span className="pg-btn"><Btn href="/review" tone="light" size="small">Open the desk</Btn></span>
          </div>
        </div>
      </div>
    </section>
  );
}

/** A glyph centred in a 225px box, its construction lines running out to the card's edges. */
function Drawing({ g }: { g: Glyph }) {
  const lines = g.lines.map((y) => `M-2000 ${y}H2000`).join("");
  return (
    <svg className="pg-svg" width="100%" height="225" aria-hidden overflow="visible">
      <svg x="50%" y="103.5" overflow="visible">
        <g className="pg-scale">
          <g transform={`translate(${-g.w / 2} -90)`}>
            <path className="pg-lines" d={lines} vectorEffect="non-scaling-stroke" />
            <path className="pg-fill" d={g.fill} />
            {g.outlines.map((d, i) => (
              <path key={i} className="pg-out" d={d} pathLength={1} style={{ transitionDelay: `${i * 0.08}s` }} />
            ))}
            {g.dots?.map(([x, y], i) => (
              <circle key={"d" + i} className="pg-out" cx={x} cy={y} r={6} pathLength={1} style={{ transitionDelay: `${(g.outlines.length + i) * 0.08}s` }} />
            ))}
          </g>
        </g>
      </svg>
    </svg>
  );
}
