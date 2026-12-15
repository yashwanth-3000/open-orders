"use client";
// The first screen, laid out as Air's hero: 700px tall, a 1200x600 field of squares between the rails, and a
// centred stack 28px apart: the badge (a pill with the day the data is of, one line of news at a time fading
// to the next, an arrow), the heading, two lines of text and two buttons. Then the strip of suppliers, four
// cells whose names change every 4 seconds.

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useRef } from "react";
import DotGrid from "@/components/DotGrid";
import { asOfName, CALL_COUNT, SNAP, useFigures } from "@/lib/figures";
import { dayName, num, usd } from "@/lib/format";
import { Btn, ChevronRight, Corners, useCycle } from "./kit";
import { Mark, Wordmark } from "./marks";

export default function Hero() {
  const fig = useFigures();
  const badgeRef = useRef<HTMLAnchorElement>(null);
  const news = [
    `${num(fig.lines)} open lines reviewed`,
    `${usd(fig.unneeded)} not needed by ${dayName(SNAP.horizon, false)}`,
    `${CALL_COUNT.all} calls: ${CALL_COUNT.supplier} supplier, ${CALL_COUNT.substitute} substitute`,
  ];
  // One message at a time, every 3.5 seconds while the badge is on screen; the first one stays under reduced
  // motion and before any script runs. Figures read again for a signed-in reader are live; otherwise the pill
  // says the day the page's figures are of.
  const [at] = useCycle(badgeRef, news.length, 3500);
  const day = asOfName(fig.asOf).split(" ");
  return (
    <section className="a-hero" aria-labelledby="hero-title">
      <div className="a-col a-hero-in">
        <DotGrid className="dotfield a-hero-field" />
        <Link href="/review" className="a-badge" ref={badgeRef}>
          <span className="a-badge-pill"><span>{fig.live ? "Live" : <><span className="a-badge-of">Data of </span><span className="a-badge-wd">{day[0]} </span>{day[1]} {day[2]}</>}</span></span>
          <span className="a-sr">{news.join(". ")}. Open the review.</span>
          <span className="a-badge-news" aria-hidden>
            {news.map((n, i) => (
              <span key={i} className="a-badge-msg" data-on={i === at || undefined}><Mark size={14} />{n}</span>
            ))}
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
