"use client";
// The pieces every section of the home page is made of, after the Air template: the hatched band between
// sections, corner marks, dashed guides, the 240px section heading, buttons whose letters roll on hover,
// segmented tabs with a sliding pill, and a timer that steps through states only while it can be seen.

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useOnScreen, useReducedMotion } from "@/lib/hooks";

export const SPRING_TAB = { type: "spring" as const, bounce: 0.2, duration: 0.4 };
export const SWAP = { type: "spring" as const, bounce: 0, duration: 0.6 };

/** Four 17px crosses on the corners of the box they sit in. */
export function Corners({ top = true, bottom = true }: { top?: boolean; bottom?: boolean }) {
  return (
    <>
      {top && <><i className="a-corner tl" aria-hidden /><i className="a-corner tr" aria-hidden /></>}
      {bottom && <><i className="a-corner bl" aria-hidden /><i className="a-corner br" aria-hidden /></>}
    </>
  );
}

/** The 50px hatched band that parts two sections. */
export function Band() {
  return <div className="a-band" aria-hidden><div className="a-col"><Corners /></div></div>;
}

/** Dashed vertical guides at the given percentages of the box. */
export function Guides({ at }: { at: number[] }) {
  return <>{at.map((x) => <i key={x} className="a-guide" style={{ left: x + "%" }} aria-hidden />)}</>;
}

/** A section heading: 240px, the title centred over dashed guides. */
export function Head({ title, guides = [25, 75], children, id }: { title: ReactNode; guides?: number[]; children?: ReactNode; id?: string }) {
  return (
    <header className="a-head">
      <Guides at={guides} />
      <h2 className="a-h2" id={id}>{title}</h2>
      {children}
    </header>
  );
}

/** A label whose letters each roll up to a copy of themselves when the button is hovered. */
export function RollText({ text }: { text: string }) {
  return (
    <span className="a-roll" aria-label={text}>
      {[...text].map((ch, i) => (
        <span key={i} aria-hidden><span data-l={ch} style={{ ["--i" as string]: i }}>{ch}</span></span>
      ))}
    </span>
  );
}

type BtnProps = { href: string; children: string; tone?: "light" | "dark"; size?: "large" | "small"; wide?: boolean; arrow?: boolean; external?: boolean; onClick?: () => void };
/** Air's pill button: light or dark, 52px (or 42px), the label rolling on hover. */
export function Btn({ href, children, tone = "light", size = "large", wide, arrow, external, onClick }: BtnProps) {
  const cls = `a-btn ${tone}${size === "small" ? " small" : ""}${wide ? " wide" : ""}`;
  const body = <><RollText text={children} />{arrow && <span className="a-arrow" aria-hidden><ArrowRight /></span>}</>;
  if (external || href.startsWith("#") || href.startsWith("http") || href.startsWith("/csp")) return <a className={cls} href={href} onClick={onClick}>{body}</a>;
  return <Link className={cls} href={href} onClick={onClick}>{body}</Link>;
}

export function ArrowRight({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function ChevronRight({ size = 10 }: { size?: number }) {
  return <svg width={size * 0.6} height={size} viewBox="0 0 6 10" fill="none" aria-hidden><path d="M1 1l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function ChevronDown({ size = 12 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden><path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

/** Segmented tabs: a #171717 pill slides to the chosen one. */
export function Seg<T extends string>({ items, value, onChange, id, label }: { items: { key: T; label: string; icon?: ReactNode }[]; value: T; onChange: (k: T) => void; id: string; label: string }) {
  return (
    <div className="a-seg" role="tablist" aria-label={label}>
      {items.map((it) => (
        <button key={it.key} type="button" role="tab" aria-selected={value === it.key} onClick={() => onChange(it.key)}>
          {value === it.key && <motion.span layoutId={id} className="a-seg-pill" transition={SPRING_TAB} />}
          {it.icon}
          <span>{it.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Letters that brighten in a wave, left to right. */
export function Wave({ text }: { text: string }) {
  return <span className="a-wave" aria-label={text}>{[...text].map((ch, i) => <span key={i} aria-hidden style={{ ["--i" as string]: i }}>{ch}</span>)}</span>;
}

/**
 * Steps through `count` states every `ms` while the element is on screen; a click on a state (`pick`) holds
 * it for one full period before the stepping goes on. Under reduced motion it stays on the first state.
 */
export function useCycle(ref: RefObject<Element | null>, count: number, ms: number): [number, (i: number) => void, boolean] {
  const on = useOnScreen(ref, "-10% 0px");
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  const [stamp, setStamp] = useState(0);
  useEffect(() => {
    if (!on || reduced || count < 2) return;
    const t = setTimeout(() => setI((v) => (v + 1) % count), ms);
    return () => clearTimeout(t);
  }, [on, reduced, i, stamp, count, ms]);
  return [i, (k: number) => { setI(k); setStamp((s) => s + 1); }, on && !reduced];
}

/** A ref and whether it is on screen, for loops that should rest when nobody can see them. */
export function useSeen<T extends Element>(margin = "0px"): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const on = useOnScreen(ref, margin);
  return [ref, on];
}
