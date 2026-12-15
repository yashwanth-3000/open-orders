// One set of timings for everything that moves. Springs are given as bounce and duration (seconds),
// the way Motion reads them: a bounce of 0 settles without overshoot.
import type { Transition } from "motion/react";

/** State changes: a tab, a toggle, a hover. */
export const SPRING: Transition = { type: "spring", bounce: 0.2, duration: 0.4 };
/** Things that open and close in place, such as a question's answer. */
export const LAYOUT: Transition = { type: "spring", bounce: 0.1, duration: 0.5 };
/** Arriving on screen: no overshoot. */
export const ARRIVE: Transition = { type: "spring", bounce: 0, duration: 0.6 };
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_SOFT = [0.215, 0.61, 0.355, 1] as const;
export const EASE_EXIT = [0.4, 0, 0.2, 1] as const;

/** Rises 10px and fades in once, the first time it is scrolled to. */
export const rise = (delay = 0) => ({
  initial: { opacity: 0, y: 10 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "0px 0px -10% 0px" },
  transition: { ...ARRIVE, delay },
});
