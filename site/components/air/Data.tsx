"use client";
// "Built on SCO data", after Air's "Rooted in your data": a heading and a three-row accordion on the left
// (what the desk reads, decides and writes), a tree drawn in dots on the right. The open row lights its part
// of the tree (roots, trunk, canopy) and the view glides to it; the rows step on every 8 seconds, a ring
// filling as the time runs, and a click opens a row and holds it for a full turn.

import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { SNAP, useFigures } from "@/lib/figures";
import { dayName, num } from "@/lib/format";
import { useCycle } from "./kit";
import { shortName } from "./marks";
import DotTree, { type Part, type TreeLabels } from "./DotTree";

const STEP = 8000;

// Small pictures for the rows, drawn in dots: # bright, + dim.
const ICONS = [
  ["....#....", "....#....", "....#....", "...###...", "..#.#.#..", ".#..#..#.", "#..+.+..#", "..+...+.."],
  ["#...#...#", ".#..#..#.", "..#.#.#..", "...###...", "....#....", "....#....", "....#....", "...+.+..."],
  [".##...##.", ".##...##.", "....#....", "##.###.##", "##..#..##", "....#....", "....#....", "...+.+..."],
];

function Icon({ rows }: { rows: string[] }) {
  return (
    <svg className="dt-icon" width="25" height="25" viewBox="0 0 25 25" aria-hidden>
      {rows.flatMap((r, j) => [...r].map((ch, i) => ch === "." ? null : (
        <rect key={i + "-" + j} x={0.4 + i * 2.7} y={1.6 + j * 2.7} width="2" height="2" opacity={ch === "#" ? 1 : 0.45} />
      )))}
    </svg>
  );
}

export default function Data() {
  const fig = useFigures();
  const ref = useRef<HTMLDivElement>(null);
  const [open, pick, running] = useCycle(ref, 3, STEP);
  const [turn, setTurn] = useState(0);

  const suppliers = SNAP.supplierList;
  const rows = [
    { title: "Reads", text: "Purchase orders, sales orders, stock and shipments come straight from SCO." },
    { title: "Decides", text: `Need to ${dayName(SNAP.horizon, false)}, cover by week and supplier notice are worked out per part and line.` },
    { title: "Writes", text: "One call per supplier, kept as an Issue in SCO for the buyer to close." },
  ];

  const labels: TreeLabels = {
    po: { name: "Purchase orders", sub: `${num(fig.lines)} lines` },
    ship: { name: "Shipments", sub: `${num(SNAP.shipments)} delivered` },
    stock: { name: "Stock", sub: `${num(SNAP.parts)} parts` },
    need: { name: "Need", sub: `to ${dayName(SNAP.horizon, false)}` },
    cover: { name: "Cover", sub: "by week" },
    notice: { name: "Notice", sub: `${num(SNAP.suppliers)} suppliers` },
    decide: { name: "Decision", sub: "one per line" },
  };
  suppliers.slice(0, 6).forEach((s, i) => { labels["c" + i] = { name: shortName(s.name), sub: `${s.noticeNeeded} days notice` }; });

  return (
    <section className="a-section dt" id="data" aria-labelledby="dt-title">
      <div className="a-col dt-box" ref={ref}>
        <div className="dt-text">
          <div className="dt-headw"><h2 className="dt-h2" id="dt-title">Built on<br />SCO data</h2></div>
          <div className="dt-acc">
            <i className="dt-rule" aria-hidden />
            {rows.map((r, i) => {
              const on = i === open;
              return (
                <div key={r.title} className="dt-rowwrap">
                  <div className={"dt-row" + (on ? " on" : "")}>
                    <button type="button" className="dt-head" aria-expanded={on} aria-controls={"dt-desc-" + i}
                      onClick={() => { pick(i); setTurn((t) => t + 1); }}>
                      <span className="dt-title"><Icon rows={ICONS[i]} /><span>{r.title}</span></span>
                      {on && running && (
                        <svg key={open + "-" + turn} className="dt-loader" width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                          <circle cx="8" cy="8" r="7.25" fill="none" stroke="#1f1f1f" strokeWidth="1.5" />
                          <motion.path d="M 8 0.75 A 7.25 7.25 0 1 1 8 15.25 A 7.25 7.25 0 1 1 8 0.75" fill="none" stroke="#fafafa" strokeWidth="1.5"
                            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: STEP / 1000, ease: "linear" }} />
                        </svg>
                      )}
                    </button>
                    <AnimatePresence initial={false}>
                      {on && (
                        <motion.div key="d" id={"dt-desc-" + i} className="dt-desc"
                          initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}>
                          <p>{r.text}</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  <i className="dt-rule" aria-hidden />
                </div>
              );
            })}
          </div>
        </div>
        <figure className="dt-vis">
          <DotTree mode="data" active={open as Part} labels={labels} className="dt-tree" />
          <figcaption className="a-sr">
            A tree drawn in dots. Roots: purchase orders ({num(fig.lines)} lines), {num(SNAP.shipments)} delivered shipments and stock of {SNAP.parts} parts.
            Trunk: need to {dayName(SNAP.horizon, false)}, cover by week, notice for {SNAP.suppliers} suppliers and one decision per line.
            Canopy: one call to each supplier, {suppliers.map((s) => shortName(s.name)).join(", ")}.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
