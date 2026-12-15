"use client";
// What the calls say: one buyer call per supplier, kept as an Issue in SCO, shown the way Air shows its client
// quotes. The call's own words come in one after another (each from blurred, faded and 10px low), then the
// supplier it goes to. Under it a row of supplier wordmarks slides to centre the one being read; it steps on
// by itself every six seconds while on screen, and a click or a drag picks another.

import { animate, motion, useMotionValue, useTransform, type MotionValue } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { SNAP } from "@/lib/figures";
import { RSQUO } from "@/lib/format";

const LDQUO = "\u201c";
const RDQUO = "\u201d";
import { useOnScreen, useReducedMotion } from "@/lib/hooks";
import { Corners, Guides } from "./kit";
import { Wordmark } from "./marks";

type Call = { uid: string; description: string; severity: number; urgency: number; objectId: string; supplier: string | null };

/** "Call Golden Oven Bakery: switch 3 to …" read as the call's own words: "Switch 3 lines to …". */
function words(c: Call): string[] {
  const body = c.description.replace(/^Call [^:]+:\s*/, "").replace(/^switch (\d+) to/, "switch $1 lines to");
  const text = body.charAt(0).toUpperCase() + body.slice(1) + ".";
  return text.split(" ");
}

/** How many of the supplier's open lines the call is about: "switch 3 …, stop 27 ($51,075), ask about 7" -> 37. */
function lines(c: Call): number {
  return [...c.description.matchAll(/(?:switch|stop|reduce|ask about) (\d+)/g)].reduce((n, m) => n + Number(m[1]), 0);
}

const CALLS = (SNAP.callList as Call[])
  .filter((c) => c.supplier)
  .sort((a, b) => a.objectId.localeCompare(b.objectId))
  .map((c) => ({ ...c, name: c.supplier as string, words: words(c), lines: lines(c) }));
const N = CALLS.length;
const mod = (v: number) => ((v % N) + N) % N;

const STEP = 0.05; // seconds between words
const WORD = { duration: 0.45, ease: [0.25, 1, 0.5, 1] as const };
const SLIDE = { duration: 1, ease: [0.25, 1, 0.5, 1] as const };
const EVERY = 6000; // ms between calls when nobody picks one
const SWAP_AFTER = 450; // ms into the slide when the quote changes, as on Air

export default function Calls() {
  const ref = useRef<HTMLElement>(null);
  const on = useOnScreen(ref, "-10% 0px");
  const reduced = useReducedMotion();
  const [target, setTarget] = useState(0); // unbounded: the row slides on and on to the right
  const [shown, setShown] = useState(0);
  const [stamp, setStamp] = useState(0); // a pick restarts the six seconds
  const [seen, setSeen] = useState(false);
  const pos = useMotionValue(0);

  useEffect(() => { if (on) setSeen(true); }, [on]);

  // Slide the row to the target and change the quote part way through.
  useEffect(() => {
    if (reduced) { pos.set(target); setShown(mod(target)); return; }
    const a = animate(pos, target, SLIDE);
    const t = setTimeout(() => setShown(mod(target)), SWAP_AFTER);
    return () => { a.stop(); clearTimeout(t); };
  }, [target, stamp, reduced, pos]);

  // Step on by itself while on screen.
  useEffect(() => {
    if (!on || reduced) return;
    const t = setTimeout(() => setTarget((v) => v + 1), EVERY);
    return () => clearTimeout(t);
  }, [on, reduced, target, stamp]);

  const pick = (j: number) => { setTarget(j); setStamp((s) => s + 1); };

  return (
    <section className="a-section cl" id="calls" ref={ref} aria-labelledby="calls-title">
      <div className="a-col">
        <Corners bottom={false} />
        <div className="cl-review">
          <Guides at={[33.333, 66.667]} />
          <h2 className="cl-h2" id="calls-title">What the calls say</h2>
          <div className="cl-stage">
            {CALLS.map((c, i) => (
              <Quote key={c.uid} call={c} active={i === shown} play={seen && i === shown} reduced={reduced} />
            ))}
          </div>
        </div>
        <Selector pos={pos} target={target} pick={pick} />
      </div>
    </section>
  );
}

function Quote({ call, active, play, reduced }: { call: (typeof CALLS)[number]; active: boolean; play: boolean; reduced: boolean }) {
  const n = call.words.length;
  const still = reduced || !active;
  const hidden = { opacity: 0, filter: "blur(10px)", y: 10 };
  const shownW = { opacity: 1, filter: "blur(0px)", y: 0 };
  const word = (i: number) => ({
    initial: still ? false : hidden,
    animate: still || play ? shownW : hidden,
    transition: { ...WORD, delay: i * STEP },
  });
  return (
    <figure className="cl-quote" aria-hidden={!active} data-on={active || undefined}>
      <blockquote className="cl-text">
        <motion.span key={"o" + String(play)} className="cl-mark cl-open" {...word(0)}>{LDQUO}</motion.span>
        {call.words.map((w, i) => (
          <span key={i + w + String(play)}>
            {i > 0 && " "}
            <motion.span className="cl-word" {...word(i)}>{w}</motion.span>
          </span>
        ))}
        <motion.span key={"c" + String(play)} className="cl-mark" {...word(n - 1)}>{RDQUO}</motion.span>
      </blockquote>
      <motion.figcaption
        key={"a" + String(play)}
        className="cl-author"
        initial={still ? false : { opacity: 0, y: 10 }}
        animate={still || play ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
        transition={{ opacity: { duration: 0.5, ease: "easeOut", delay: (n - 1) * STEP }, y: { duration: 0.4, ease: [0.25, 1, 0.5, 1], delay: (n - 1) * STEP } }}
      >
        <span className="cl-avatar" aria-hidden><Wordmark id={call.objectId} name={call.name} size={18} /></span>
        <span className="cl-who">
          <span className="cl-name">{call.name}</span>
          <span className="cl-role">The buyer{RSQUO}s call about {call.lines} open lines</span>
        </span>
      </motion.figcaption>
    </figure>
  );
}

/** The wordmark row: slots of 225px (155px on a phone), the current one centred and lit. */
function Selector({ pos, target, pick }: { pos: MotionValue<number>; target: number; pick: (j: number) => void }) {
  const drag = useRef<{ x: number; p: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const slotW = () => (rowRef.current && rowRef.current.clientWidth < 400 ? 155 : 225);
  const end = () => {
    const d = drag.current; drag.current = null;
    if (d?.moved) { dragged.current = true; setTimeout(() => { dragged.current = false; }, 0); pick(Math.round(pos.get())); }
  };
  // Keep the keyboard focus on the chosen wordmark as the row moves.
  useEffect(() => {
    const row = rowRef.current;
    if (row && row.contains(document.activeElement)) row.querySelector<HTMLElement>("[aria-selected=true]")?.focus({ preventScroll: true });
  }, [target]);
  const js: number[] = [];
  for (let j = target - 4; j <= target + 4; j++) js.push(j);

  return (
    <div
      className="cl-row"
      ref={rowRef}
      role="tablist"
      aria-label="Supplier calls"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") { e.preventDefault(); pick(target + 1); }
        if (e.key === "ArrowLeft") { e.preventDefault(); pick(target - 1); }
      }}
      onPointerDown={(e) => { if (e.pointerType === "mouse" && e.button !== 0) return; drag.current = { x: e.clientX, p: pos.get(), moved: false }; }}
      onPointerMove={(e) => {
        const d = drag.current; if (!d) return;
        const dx = e.clientX - d.x;
        if (d.moved || Math.abs(dx) > 5) { d.moved = true; pos.stop(); pos.set(d.p - dx / slotW()); }
      }}
      onPointerUp={end}
      onPointerLeave={end}
    >
      {js.map((j) => <Slot key={j} j={j} pos={pos} selected={j === target} onPick={() => { if (!dragged.current) pick(j); }} />)}
    </div>
  );
}

function Slot({ j, pos, selected, onPick }: { j: number; pos: MotionValue<number>; selected: boolean; onPick: () => void }) {
  const c = CALLS[mod(j)];
  const x = useTransform(pos, (v) => `calc(${j - v} * var(--cl-slot))`);
  const opacity = useTransform(pos, (v) => 0.25 + 0.75 * Math.max(0, 1 - Math.abs(j - v)));
  return (
    <motion.button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={`${c.name}: ${c.words.join(" ")}`}
      tabIndex={selected ? 0 : -1}
      className="cl-slot"
      style={{ x }}
      onClick={onPick}
    >
      <motion.span style={{ opacity }}><Wordmark id={c.objectId} name={c.name} size={20} /></motion.span>
    </motion.button>
  );
}
