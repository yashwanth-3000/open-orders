"use client";
// The bar at the top, as on Air: a 26px announcement line over a 78px navigation bar (black at 50% with an 8px
// blur). Scrolling down slides the announcement away; the link of the section being read sits on a pill that
// slides from link to link.

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { SNAP } from "@/lib/figures";
import { Btn, SPRING_TAB } from "./kit";
import { Mark } from "./marks";

export const NAV: { id: string; label: string; count?: number }[] = [
  { id: "features", label: "Features" }, { id: "process", label: "Process" }, { id: "results", label: "Results" },
  { id: "trust", label: "Trust" }, { id: "decisions", label: "Decisions" }, { id: "pages", label: "Pages", count: 8 }, { id: "faq", label: "FAQ" },
];

const asOf = new Date(SNAP.asOf + "T00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(",", "");
const horizon = new Date(SNAP.horizon + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** A row of small pixel squares either side of the announcement; a few of them light and go out. */
function Pixels({ seed }: { seed: number }) {
  const [lit, setLit] = useState<number[]>([]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let k = seed;
    const t = setInterval(() => { k = (k * 9301 + 49297) % 233280; setLit([k % 16, (k >> 3) % 16, (k >> 6) % 16]); }, 1400);
    return () => clearInterval(t);
  }, [seed]);
  return (
    <span className="a-pixels" aria-hidden>
      {Array.from({ length: 16 }, (_, i) => <i key={i} className={lit.includes(i) ? "on" : ""} />)}
    </span>
  );
}

export default function Header() {
  const [at, setAt] = useState<string | null>(null);
  const [down, setDown] = useState(false);
  useEffect(() => {
    let queued = false;
    const spy = () => {
      queued = false;
      setDown(window.scrollY > 26);
      let cur: string | null = null;
      for (const n of NAV) { const s = document.getElementById(n.id); if (s && s.getBoundingClientRect().top <= 140) cur = n.id; }
      setAt(cur);
    };
    const on = () => { if (!queued) { queued = true; requestAnimationFrame(spy); } };
    window.addEventListener("scroll", on, { passive: true });
    spy();
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={"a-top" + (down ? " down" : "")}>
      <div className="a-announce">
        <Pixels seed={7} />
        <p><Link href="/review">Data as of</Link> {asOf}, need to {horizon}</p>
        <Pixels seed={31} />
      </div>
      <div className="a-nav">
        <div className="a-nav-in">
          <div className="a-nav-side"><Link href="/" className="a-logo" aria-label="Open Orders, home"><Mark /><span>Open Orders</span></Link></div>
          <nav className="a-menu" aria-label="On this page">
            {NAV.map((n) => (
              <a key={n.id} href={"#" + n.id} aria-current={at === n.id ? "true" : undefined}>
                {at === n.id && <motion.span layoutId="a-menu-pill" className="a-menu-pill" transition={SPRING_TAB} />}
                <span>{n.label}</span>
                {n.count != null && <span className="a-count">{n.count}</span>}
              </a>
            ))}
          </nav>
          <div className="a-nav-side end"><Btn href="/review" size="small">Open the desk</Btn></div>
        </div>
      </div>
    </header>
  );
}
