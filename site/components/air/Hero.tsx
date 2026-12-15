"use client";
// The first screen, laid out as Air's hero: 700px tall, a 1200x600 field of squares between the rails, and a
// centred stack 28px apart: the badge (a "Live" pill, a line of news scrolling by, an arrow), the heading, two
// lines of text and two buttons. Then the strip of suppliers, four cells whose names change every 4 seconds.

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useRef } from "react";
import DotGrid from "@/components/DotGrid";
import { SNAP, useFigures } from "@/lib/figures";
import { num, usd } from "@/lib/format";
import { Btn, ChevronRight, Corners, useCycle } from "./kit";
import { Mark, Wordmark } from "./marks";

export default function Hero() {
  const fig = useFigures();
  const news = [
    `${num(fig.lines)} open lines reviewed`,
    `${usd(fig.unneeded)} not needed by 31 Jan`,
    `${num(SNAP.calls)} supplier calls ready`,
  ];
  return (
    <section className="a-hero" aria-labelledby="hero-title">
      <div className="a-col a-hero-in">
        <DotGrid className="dotfield a-hero-field" />
        <Link href="/review" className="a-badge">
          <span className="a-badge-pill">Live</span>
          <span className="a-badge-marquee" aria-label={news.join(". ")}>
            <span className="a-badge-track" aria-hidden>
              {[0, 1].map((copy) => news.map((n, i) => (
                <span key={copy + "-" + i} className="a-badge-msg"><Mark size={14} />{n}</span>
              )))}
            </span>
          </span>
          <span className="a-badge-arrow" aria-hidden><ChevronRight /></span>
        </Link>
        <div className="a-hero-text">
          <h1 className="a-h1" id="hero-title">Check every order against real demand.</h1>
          <p className="a-lead">Open Orders reads the purchase orders in SCO and gives each line one decision.</p>
        </div>
        <div className="a-hero-actions">
          <Btn href="/review">Open the desk</Btn>
          <Btn href="#process" tone="dark">How it works</Btn>
        </div>
      </div>
    </section>
  );
}

/** Four cells of supplier names. Every 4 seconds each cell swaps in the next name, 0.1 s after the cell
    before it: the new name drops in from 54px above out of an 8px blur, the old one drops out below. */
export function Logos() {
  const ref = useRef<HTMLDivElement>(null);
  const list = SNAP.supplierList;
  const [round] = useCycle(ref, 3, 4000);
  return (
    <div className="a-logos" ref={ref} aria-label="Suppliers on the desk">
      <div className="a-col a-logos-in">
        <Corners bottom={false} />
        {[0, 1, 2, 3].map((k) => {
          const s = list[(k + 4 * round) % list.length];
          return (
            <div key={k} className="a-logo-cell">
              <AnimatePresence initial={false} mode="popLayout">
                <motion.div key={s.id} className="a-logo-swap"
                  initial={{ y: -54, opacity: 0, filter: "blur(8px)" }} animate={{ y: 0, opacity: 1, filter: "blur(0px)" }} exit={{ y: 54, opacity: 0, filter: "blur(8px)" }}
                  transition={{ type: "spring", bounce: 0, duration: 0.8, delay: k * 0.1 }}>
                  <Wordmark id={s.id} name={s.name} />
                </motion.div>
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
}
