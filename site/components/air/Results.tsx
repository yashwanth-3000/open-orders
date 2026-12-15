"use client";
// "What it found": one large statement per subject, chosen with tabs, after the Air template's Achievements.
// Every figure is read from the snapshot of the review. As on Air, the statement starts grey and brightens
// letter by letter, left to right, as it is scrolled past the middle of the window; the marks in it (our
// glyphs and supplier wordmarks, where Air shows client logos) light up as the brightening reaches them, and
// the button turns light once the whole statement is lit.

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { SHORT_PARTS, SNAP, useFigures } from "@/lib/figures";
import { dayName, num, RSQUO, usd } from "@/lib/format";
import { useOnScreen, useReducedMotion } from "@/lib/hooks";
import { Btn, Guides, Seg } from "./kit";
import { Wordmark } from "./marks";

type Tab = "orders" | "shortages" | "suppliers" | "dock";
type Piece = string | { mark: ReactNode; label: string };

/* ------------------------------------------------------------------ small line icons for the tabs, 12px */
const ic = { width: 12, height: 12, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: 1.1, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const ICONS: Record<Tab, ReactNode> = {
  orders: <svg {...ic}><rect x="2" y="1" width="8" height="10" rx="1.2" /><path d="M4 4h4M4 6h4M4 8h2.5" /></svg>,
  shortages: <svg {...ic}><path d="M1 2.5l3.5 3.5 2-2L11 8.5" /><path d="M8 8.5h3v-3" /></svg>,
  suppliers: <svg {...ic}><path d="M1 3h6.5v5.5H1zM7.5 5H10l1 1.5v2H7.5" /><circle cx="3.2" cy="9.3" r="1" /><circle cx="9" cy="9.3" r="1" /></svg>,
  dock: <svg {...ic}><path d="M1 11V4.5L6 1.5l5 3V11" /><path d="M3.5 11V6.5h5V11M3.5 8.2h5" /></svg>,
};
const TABS: { key: Tab; label: string; icon: ReactNode }[] = [
  { key: "orders", label: "Orders", icon: ICONS.orders },
  { key: "shortages", label: "Shortages", icon: ICONS.shortages },
  { key: "suppliers", label: "Suppliers", icon: ICONS.suppliers },
  { key: "dock", label: "Dock", icon: ICONS.dock },
];

/* ------------------------------------------------------------------ the marks set into the statements */
function Glyph({ children, word }: { children: ReactNode; word?: string }) {
  return (
    <span className="a-wordmark rs-glyph">
      <svg viewBox="0 0 16 16" aria-hidden>{children}</svg>
      {word && <span>{word}</span>}
    </span>
  );
}
const STOP = <Glyph word="Stop"><path d="M5.2 1h5.6L15 5.2v5.6L10.8 15H5.2L1 10.8V5.2z" fill="currentColor" /><path d="M5 8h6" stroke="#000" strokeWidth="1.8" strokeLinecap="round" /></Glyph>;
const SWITCH = <Glyph word="Switch"><path d="M2 5h10.5M10 2l3 3-3 3M14 11H3.5M6 8l-3 3 3 3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" /></Glyph>;
const COOKIE = <Glyph><circle cx="8" cy="8" r="7" fill="currentColor" /><circle cx="5.5" cy="6" r="1.1" fill="#000" /><circle cx="10" cy="5.2" r="0.9" fill="#000" /><circle cx="9.6" cy="10" r="1.2" fill="#000" /><circle cx="5.6" cy="10.4" r="0.8" fill="#000" /></Glyph>;
const DOCK = <Glyph word="Dock"><path d="M1 15V5.5L8 1l7 4.5V15h-3V8H4v7z" fill="currentColor" /><path d="M5 10.5h6M5 13h6" stroke="currentColor" strokeWidth="1.4" /></Glyph>;

const supplierId = (name: string) => SNAP.supplierList.find((s) => s.name === name)?.id ?? "";
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const share = (pct: number) => (pct % 10 === 0 && pct > 0 && pct < 100 ? `${WORDS[pct / 10]} in ten` : `${pct}%`);
const plain = (name: string) => name.replace(/ \(.*\)$/, "");

function useStatements(): Record<Tab, Piece[]> {
  const fig = useFigures();
  const D = fig.decisions;
  const [first, ...rest] = SHORT_PARTS;
  const from = (p: (typeof SHORT_PARTS)[number]) => (p.from ? ` from ${dayName(p.from)}` : "");
  const sup = SNAP.supplier;
  // The first damp delivery with a load that minds the damp, and the item in it that minds it least.
  const risk = SNAP.riskDeliveries[0];
  const load = [...risk.load].sort((a, b) => b.maxHumidity - a.maxHumidity)[0];
  return {
    orders: [
      { mark: STOP, label: "Stop:" }, ` ${num(D.Stop.lines)} lines worth ${usd(D.Stop.value)} can be cancelled. `,
      { mark: SWITCH, label: "Switch:" }, ` ${num(D.Switch.lines)} more switch to parts that run short.`,
    ],
    shortages: [
      { mark: COOKIE, label: "" },
      ` ${plain(first.name)} run short${from(first)}${rest.map((p) => `, ${plain(p.name)}${from(p)}`).join("")}. Switches and a substitute cover ${rest.length ? "them" : "it"}: ${num(SNAP.uncovered)} units left short.`,
    ],
    suppliers: [
      { mark: <Wordmark id={supplierId(sup.name)} name={sup.name} size={30} />, label: sup.name },
      ` needs ${sup.noticeNeeded} days${RSQUO} notice to arrive on time ${share(sup.target)}. Across ${WORDS[SNAP.suppliers] ?? num(SNAP.suppliers)} suppliers, ${num(SNAP.onTime)} of ${num(SNAP.shipments)} shipments came on time.`,
    ],
    dock: [
      { mark: DOCK, label: "Dock:" }, ` ${num(SNAP.dock.atRisk)} of ${num(SNAP.dock.deliveries)} deliveries would wait on a damp dock. `,
      { mark: <Wordmark id={supplierId(risk.supplier)} name={risk.supplier} size={30} />, label: risk.supplier },
      ` ${plain(load.name).split(" ").pop()!.toLowerCase()} hold to ${load.maxHumidity}% humidity.`,
    ],
  };
}

/* ------------------------------------------------------------------ the statement: letters light with the scroll */

/** How far the block has been scrolled past the middle of the window, 0 to 1 (Air: lit share = passed share). */
function useScrollShare(ref: React.RefObject<HTMLElement | null>): number {
  const near = useOnScreen(ref, "200px 0px");
  const reduced = useReducedMotion();
  const [p, setP] = useState(0);
  useEffect(() => {
    if (reduced) { setP(1); return; }
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      setP(Math.max(0, Math.min(1, (innerHeight / 2 - r.top) / Math.max(1, r.height))));
    };
    read();
    if (!near) return;
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    return () => { removeEventListener("scroll", on); removeEventListener("resize", on); if (raf) cancelAnimationFrame(raf); };
  }, [ref, near, reduced]);
  return p;
}

function Statement({ pieces, lit }: { pieces: Piece[]; lit: number }) {
  let k = 0;
  return (
    <>
      {pieces.map((pc, i) => {
        if (typeof pc !== "string") { const idx = k++; return <span key={i} className={"rs-mark" + (idx < lit ? " lit" : "")}>{pc.mark}</span>; }
        return (
          <Fragment key={i}>
            {pc.split(/(\s+)/).map((word, j) => {
              if (!word) return null;
              if (/^\s+$/.test(word)) return " ";
              return <span key={j} className="rs-word">{[...word].map((ch, c) => { const idx = k++; return <span key={c} className={idx < lit ? "lit" : undefined}>{ch}</span>; })}</span>;
            })}
          </Fragment>
        );
      })}
    </>
  );
}

const count = (pieces: Piece[]) => pieces.reduce((n, pc) => n + (typeof pc === "string" ? pc.replace(/\s+/g, "").length : 1), 0);
const sayText = (pieces: Piece[]) => pieces.map((pc) => (typeof pc === "string" ? pc : pc.label)).join("").replace(/\s+/g, " ").trim();

export default function Results() {
  const [tab, setTab] = useState<Tab>("orders");
  const statements = useStatements();
  const pieces = statements[tab];
  const textRef = useRef<HTMLParagraphElement>(null);
  const p = useScrollShare(textRef);
  const total = count(pieces);
  const lit = Math.round(p * total);
  return (
    <section className="a-section" id="results" aria-labelledby="results-title">
      <div className="a-col">
        <div className="rs-in">
          <Guides at={[25, 50, 75]} />
          <h2 className="a-h2" id="results-title">What it found</h2>
          <div className="rs-switch">
            <div className="rs-tabs"><Seg items={TABS} value={tab} onChange={setTab} id="rs-tab" label="What the review found" /></div>
            <div className="rs-stmt" role="tabpanel" aria-label={TABS.find((t) => t.key === tab)!.label}>
              <p className="rs-text" ref={textRef}>
                <span className="a-sr">{sayText(pieces)}</span>
                <span aria-hidden><Statement pieces={pieces} lit={lit} /></span>
              </p>
              <div className={"rs-cta" + (lit >= total ? " done" : "")}>
                <Btn href="/review" tone={lit >= total ? "light" : "dark"}>Read the review</Btn>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
