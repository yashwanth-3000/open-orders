"use client";
// Pieces of "One decision per line": the figure whose digits roll when the toggle changes, the small
// isometric stack in each card's corner that builds itself the first time it is seen, and the 16px line
// icons of the rules.

import { motion, useInView } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { EASE_OUT } from "@/lib/motion";

const DIGITS = "0123456789".split("");

/**
 * A figure in rolling digits. Each digit sits on a wheel of 0-9 that turns to its new value when the text
 * changes, one after another from the left; places are matched from the right, so units stay in line, and
 * a place that is new rolls up from 0. Other characters ($ and ,) stand still.
 */
export function DcRoll({ text }: { text: string }) {
  const ready = useRef(false);
  useEffect(() => { ready.current = true; }, []);
  const chars = [...text];
  const n = chars.length;
  return (
    <span className="dc-fig" aria-label={text} role="img">
      {chars.map((ch, i) => {
        const place = n - i;
        if (!/\d/.test(ch)) return <span key={"c" + place} className="dc-ch" aria-hidden>{ch}</span>;
        return (
          <span key={"d" + place} className="dc-slot" aria-hidden>
            <motion.span className="dc-wheel"
              initial={ready.current ? { y: "0%" } : false}
              animate={{ y: `${-(+ch) * 10}%` }}
              transition={{ duration: 0.75, delay: i * 0.07, ease: EASE_OUT }}>
              {DIGITS.map((d) => <span key={d}>{d}</span>)}
            </motion.span>
          </span>
        );
      })}
    </span>
  );
}

/** The 35px stack in a card's corner: three plates that draw themselves from the bottom up, then a mark. */
export function DcStage({ k }: { k: 0 | 1 | 2 }) {
  const ref = useRef<SVGSVGElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const cx = 17.5, w = 13, h = w * Math.tan(Math.PI / 6), t = 2.6;
  const plate = (y: number) => {
    const top = `M${cx} ${y - h}L${cx + w} ${y}L${cx} ${y + h}L${cx - w} ${y}Z`;
    const side = `M${cx - w} ${y}L${cx - w} ${y + t}L${cx} ${y + h + t}L${cx + w} ${y + t}L${cx + w} ${y}`;
    return { top, side };
  };
  const levels = [23.5, 18, 12.5];
  const draw = (i: number) => ({
    initial: { pathLength: 0, opacity: 0 },
    animate: seen ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 },
    transition: { pathLength: { duration: 0.5, delay: 0.15 + i * 0.2, ease: EASE_OUT }, opacity: { duration: 0.15, delay: 0.15 + i * 0.2 } },
  });
  const fill = (i: number) => ({
    initial: { opacity: 0 },
    animate: { opacity: seen ? 1 : 0 },
    transition: { duration: 0.4, delay: 0.35 + i * 0.2 },
  });
  const y = levels[2];
  return (
    <svg ref={ref} className="dc-stage" width="35" height="35" viewBox="0 0 35 35" fill="none" aria-hidden>
      {levels.map((ly, i) => {
        const p = plate(ly);
        return (
          <g key={i}>
            <motion.path d={`${p.top}${p.side}Z`} fill={i === 2 ? "#141414" : "#0d0d0d"} {...fill(i)} />
            <motion.path d={p.side} stroke={i === 2 ? "#999" : "#5c5c5c"} strokeWidth="0.75" strokeLinejoin="round" {...draw(i)} />
            <motion.path d={p.top} stroke={i === 2 ? "#fafafa" : "#999"} strokeWidth="0.75" strokeLinejoin="round" {...draw(i)} />
          </g>
        );
      })}
      <motion.g initial={{ opacity: 0 }} animate={{ opacity: seen ? 1 : 0 }} transition={{ duration: 0.4, delay: 0.85 }} stroke="#fafafa" strokeWidth="0.9" strokeLinecap="round">
        {k === 0 && <path d={`M${cx - 3.4} ${y - 1.7}L${cx + 3.4} ${y + 1.7}M${cx + 3.4} ${y - 1.7}L${cx - 3.4} ${y + 1.7}`} />}
        {k === 1 && <path d={`M${cx - 4.5} ${y - 0.4}L${cx + 2.5} ${y - 0.4}M${cx + 1} ${y - 1.6}L${cx + 2.6} ${y - 0.4}M${cx + 4.5} ${y + 1.4}L${cx - 2.5} ${y + 1.4}M${cx - 1} ${y + 2.6}L${cx - 2.6} ${y + 1.4}`} />}
        {k === 2 && <ellipse cx={cx} cy={y} rx="3.6" ry="2.1" />}
      </motion.g>
    </svg>
  );
}

const I = ({ children }: { children: ReactNode }) => (
  <svg className="dc-ico" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
);

/** The rules' icons, by name. */
export const ICONS: Record<string, ReactNode> = {
  calendar: <I><rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" /></I>,
  boxes: <I><path d="M2.5 9.5h5v4h-5zM8.5 9.5h5v4h-5zM5.5 4.5h5v5h-5z" /></I>,
  cancel: <I><circle cx="8" cy="8" r="5.5" /><path d="M4.2 11.8l7.6-7.6" /></I>,
  coin: <I><circle cx="8" cy="8" r="5.5" /><path d="M9.8 6.2C9.4 5.6 8.8 5.3 8 5.3c-1 0-1.8.5-1.8 1.3 0 1.8 3.7.9 3.7 2.8 0 .8-.8 1.3-1.9 1.3-.8 0-1.5-.3-1.9-.9M8 4.2v1.1M8 10.7v1.1" /></I>,
  phone: <I><path d="M5.6 2.5H4a1.5 1.5 0 0 0-1.5 1.6c.4 5 4.4 9 9.4 9.4a1.5 1.5 0 0 0 1.6-1.5v-1.6l-2.8-1.2-1.3 1.3A7 7 0 0 1 6 7l1.3-1.3z" /></I>,
  minus: <I><circle cx="8" cy="8" r="5.5" /><path d="M5.5 8h5" /></I>,
  swap: <I><path d="M3 5.5h9M9.5 3l2.5 2.5L9.5 8M13 10.5H4M6.5 8L4 10.5 6.5 13" /></I>,
  same: <I><rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3M6 10l1.5 1.5L10.5 8.5" /></I>,
  even: <I><path d="M3 6h10M3 10h10" /></I>,
  steps: <I><path d="M2.5 13.5h11M3.5 13.5v-3h3v3M6.5 13.5v-6h3v6M9.5 13.5v-9h3v9" /></I>,
  part: <I><circle cx="8" cy="8" r="5.5" /><path d="M8 2.5V8h5.5" /></I>,
  truck: <I><path d="M1.5 4.5h8v6h-8zM9.5 7h2.5l2 2v1.5h-4.5" /><circle cx="4.5" cy="12" r="1.3" /><circle cx="11.5" cy="12" r="1.3" /></I>,
  hold: <I><circle cx="8" cy="8" r="5.5" /><path d="M6.5 6v4M9.5 6v4" /></I>,
  clock: <I><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3l2 1.5" /></I>,
  list: <I><path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5" /><circle cx="3" cy="4.5" r="0.6" /><circle cx="3" cy="8" r="0.6" /><circle cx="3" cy="11.5" r="0.6" /></I>,
};
