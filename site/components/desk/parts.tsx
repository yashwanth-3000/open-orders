"use client";
// Pieces every desk page uses: the page head, the tooltip body and the marks that open it (by mouse, tap or
// keyboard), the "Loading…" line, and charts that draw themselves in once they are scrolled to.

import { motion } from "motion/react";
import { useCallback, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from "react";
import { Hatch } from "@/components/ui";
import { useDesk } from "@/lib/desk";
import { useReducedMotion } from "@/lib/hooks";
import { EASE_OUT } from "@/lib/motion";

/** A view opens with Air's section heading: the page's name (64/80) as its h1, what it is under it in grey,
 *  a hairline below. */
export function PageHead({ title, lead, id }: { title: ReactNode; lead?: ReactNode; id?: string }) {
  return (
    <header className="view-head">
      <h1>{title}</h1>
      <p className="muted" id={id}>{lead}</p>
    </header>
  );
}

/** A section inside a view: the hatched band, then a heading like the page's, over a hairline. */
export function SecHead({ title, lead, id, hRef }: { title: ReactNode; lead?: ReactNode; id?: string; hRef?: Ref<HTMLHeadingElement> }) {
  return (
    <>
      <Hatch />
      <header className="view-sec">
        <h2 id={id} ref={hRef} tabIndex={hRef ? -1 : undefined}>{title}</h2>
        {lead && <p className="muted">{lead}</p>}
      </header>
    </>
  );
}

/** What a tooltip says: a title and a few label / value rows, on a #1A1A1A panel. */
export function TipBody({ title, rows }: { title: ReactNode; rows: [ReactNode, ReactNode][] }) {
  return (
    <>
      <p className="tip-title">{title}</p>
      <dl className="tip-rows">{rows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </>
  );
}

/** The same details in plain words, for the mark's accessible name. */
export const tipText = (title: string, rows: [string, string][]) => title + ": " + rows.map(([k, v]) => k + " " + v).join(", ");

/** Props for a chart mark whose details open as a tooltip: on hover, on tap, and when it is reached with the
 *  keyboard. Its accessible name carries the same details. With `onActivate`, a click or Enter also acts. */
export function useTip() {
  const { showTip, hideTip } = useDesk();
  return useCallback((content: ReactNode, label: string, onActivate?: () => void) => {
    const at = (el: Element) => {
      const b = el.getBoundingClientRect();
      showTip(content, { clientX: b.left + b.width / 2, clientY: b.top + Math.min(b.height / 2, 24) });
    };
    return {
      tabIndex: 0,
      role: "button",
      "aria-label": label,
      "data-tip": "",
      onMouseMove: (ev: MouseEvent) => showTip(content, ev),
      onMouseLeave: hideTip,
      onFocus: (ev: FocusEvent<Element>) => at(ev.currentTarget),
      onBlur: hideTip,
      onClick: (ev: MouseEvent<Element>) => { if (onActivate) { hideTip(); onActivate(); } else at(ev.currentTarget); },
      onKeyDown: (ev: KeyboardEvent<Element>) => {
        if (ev.key === "Escape") hideTip();
        else if (onActivate && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); hideTip(); onActivate(); }
      },
    };
  }, [showTip, hideTip]);
}

/** While data is on its way: one line of text with a sheen running across it. */
export function Loading({ text = "Loading" }: { text?: string }) {
  return <p className="loading-text" role="status">{text}&hellip;</p>;
}

/** An SVG chart that wipes in from the left the first time it is scrolled to (1.2 s); with reduced motion
 *  it is simply there. Its marks stay reachable: the chart is a labelled group, not a picture. */
export function DrawIn({ children, width, height, label }: { children: ReactNode; width: number; height: number; label: string }) {
  const reduced = useReducedMotion();
  if (reduced) return <svg width={width} height={height} role="group" aria-label={label}>{children}</svg>;
  return (
    <motion.svg width={width} height={height} role="group" aria-label={label}
      initial={{ clipPath: "inset(0 100% 0 0)" }} whileInView={{ clipPath: "inset(0 0% 0 0)" }} viewport={{ once: true, amount: 0 }}
      transition={{ duration: 1.2, ease: EASE_OUT }}>
      {children}
    </motion.svg>
  );
}

/** A bar that grows up out of its baseline: only a transform animates. */
export function RiseBar({ x, y, w, h, fill, delay = 0, stroke }: { x: number; y: number; w: number; h: number; fill: string; delay?: number; stroke?: string }) {
  const reduced = useReducedMotion();
  return (
    <motion.rect x={x.toFixed(1)} y={y.toFixed(1)} width={Math.max(0, w).toFixed(1)} height={Math.max(0, h).toFixed(1)} fill={fill} stroke={stroke}
      style={{ transformBox: "fill-box", originX: 0.5, originY: 1 }}
      initial={reduced ? false : { scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true, amount: 0 }} transition={{ type: "spring", bounce: 0, duration: 0.6, delay }} />
  );
}
