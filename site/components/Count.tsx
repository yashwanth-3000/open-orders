"use client";
// Numbers that move to their value: Count tweens from the last value shown (0 at first), Roll turns each
// digit like a counter wheel when it is first scrolled to. Reduced motion shows the value at once.

import { animate, motion, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/hooks";
import { EASE_OUT } from "@/lib/motion";

export function Count({ value, format, duration = 0.8, inView = false, className, id }: {
  value: number; format: (v: number) => string; duration?: number; inView?: boolean; className?: string; id?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const seen = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const go = !inView || seen;
  useEffect(() => {
    if (!go) { setShown(0); return; }
    if (reduced || from.current === value) { setShown(value); from.current = value; return; }
    const c = animate(from.current, value, { duration, ease: [0.33, 1, 0.68, 1], onUpdate: (v) => setShown(v) });
    from.current = value;
    return () => c.stop();
  }, [value, go, reduced, duration]);
  return <span ref={ref} id={id} className={className}>{format(Math.round(shown))}</span>;
}

const DIGITS = "0123456789";

/** Each digit rolls up to its place on a wheel of 0-9; other characters ($ and ,) stand still. */
export function Roll({ text, duration = 0.8, stagger = 0.06, className }: { text: string; duration?: number; stagger?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const reduced = useReducedMotion();
  let d = 0;
  return (
    <span ref={ref} className={"roll " + (className || "")} aria-label={text}>
      {text.split("").map((ch, i) => {
        if (!DIGITS.includes(ch)) return <span key={i} aria-hidden="true">{ch}</span>;
        const k = +ch, delay = d++ * stagger;
        return (
          <span key={i} className="roll-digit" aria-hidden="true">
            <motion.span className="roll-wheel"
              initial={false}
              animate={{ y: seen || reduced ? `-${k * 10}%` : "0%" }}
              transition={reduced ? { duration: 0 } : { duration, delay, ease: EASE_OUT }}>
              {DIGITS.split("").map((x) => <span key={x}>{x}</span>)}
            </motion.span>
          </span>
        );
      })}
    </span>
  );
}
