"use client";
// The bar at the top, as on Air: a 26px announcement line over a 78px navigation bar (black at 50% with an 8px
// blur). Scrolling down slides the announcement away; the link of the section being read sits on a pill that
// slides from link to link. Below 1200px the links move into a menu that a button opens under the bar.

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { asOfName, SNAP } from "@/lib/figures";
import { Btn, SPRING_TAB } from "./kit";
import { Mark } from "./marks";

export const NAV: { id: string; label: string; count?: number }[] = [
  { id: "features", label: "Features" }, { id: "process", label: "Process" }, { id: "results", label: "Results" },
  { id: "trust", label: "Trust" }, { id: "decisions", label: "Decisions" }, { id: "pages", label: "Pages", count: 8 }, { id: "faq", label: "FAQ" },
];

const asOf = asOfName(SNAP.asOf);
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

/** The section being read: the last one whose top has passed 40% of the window's height. Sections that are
    not in the bar (the hero, the data, the calls, the close) light nothing. */
function useSpy(): [string | null, boolean] {
  const [at, setAt] = useState<string | null>(null);
  const [down, setDown] = useState(false);
  useEffect(() => {
    let queued = false;
    const spy = () => {
      queued = false;
      setDown(window.scrollY > 26);
      const line = window.innerHeight * 0.4;
      let cur: string | null = null;
      for (const s of document.querySelectorAll<HTMLElement>("main section[id]")) if (s.getBoundingClientRect().top <= line) cur = s.id;
      setAt(NAV.some((n) => n.id === cur) ? cur : null);
    };
    const on = () => { if (!queued) { queued = true; requestAnimationFrame(spy); } };
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    spy();
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); };
  }, []);
  return [at, down];
}

export default function Header() {
  const [at, down] = useSpy();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  // Open: the first link takes the focus. Escape closes and gives it back to the button; so does a click
  // outside, or the focus leaving the menu.
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("a")?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const wide = window.matchMedia("(min-width: 1200px)");
    const resize = () => { if (wide.matches) setOpen(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", down);
    wide.addEventListener("change", resize);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", down); wide.removeEventListener("change", resize); };
  }, [open]);
  const leave = (e: React.FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (to && !panel.current?.contains(to) && !btn.current?.contains(to)) setOpen(false);
  };

  return (
    <header className={"a-top" + (down ? " down" : "") + (open ? " open" : "")}>
      <div className="a-announce">
        <Pixels seed={7} />
        <p>Data as of {asOf}, need to {horizon}</p>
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
          <div className="a-nav-side end">
            <Btn href="/review" size="small">Open the desk</Btn>
            <button ref={btn} type="button" className="a-menu-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} onBlur={leave}>
              <span className="a-menu-ic" aria-hidden><i /><i /></span>
              <span className="a-menu-word">Menu</span>
            </button>
          </div>
        </div>
        <div ref={panel} id={id} className="a-drawer" hidden={!open} onBlur={leave}>
          <nav aria-label="On this page">
            <ul>
              {NAV.map((n, i) => (
                <li key={n.id}>
                  <a href={"#" + n.id} aria-current={at === n.id ? "true" : undefined} onClick={() => setOpen(false)}>
                    <span className="a-drawer-n" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
                    <span>{n.label}</span>
                    {n.count != null && <span className="a-count">{n.count}</span>}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
