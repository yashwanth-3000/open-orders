"use client";
// Pieces every desk page uses: the page head, the tooltip body, the "Loading…" line, and charts that draw
// themselves in once they are scrolled to.

import { motion } from "motion/react";
import type { ReactNode, Ref } from "react";
import { Hatch } from "@/components/ui";
import { EASE_OUT } from "@/lib/motion";

/** A view opens with Air's section heading: the name (64/80), what it is under it in grey, a hairline below. */
export function PageHead({ title, lead, id }: { title: ReactNode; lead?: ReactNode; id?: string }) {
  return (
    <header className="view-head">
      <h2>{title}</h2>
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
        <h2 id={id} ref={hRef}>{title}</h2>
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

/** While data is on its way: one line of text with a sheen running across it. */
export function Loading({ text = "Loading" }: { text?: string }) {
  return <p className="loading-text" role="status">{text}&hellip;</p>;
}

/** An SVG chart that wipes in from the left the first time it is scrolled to (1.2 s). */
export function DrawIn({ children, width, height, label }: { children: ReactNode; width: number; height: number; label: string }) {
  return (
    <motion.svg width={width} height={height} role="img" aria-label={label}
      initial={{ clipPath: "inset(0 100% 0 0)" }} whileInView={{ clipPath: "inset(0 0% 0 0)" }} viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 1.2, ease: EASE_OUT }}>
      {children}
    </motion.svg>
  );
}

/** A bar that grows up out of its baseline: only a transform animates. */
export function RiseBar({ x, y, w, h, fill, delay = 0 }: { x: number; y: number; w: number; h: number; fill: string; delay?: number }) {
  return (
    <motion.rect x={x.toFixed(1)} y={y.toFixed(1)} width={Math.max(0, w).toFixed(1)} height={Math.max(0, h).toFixed(1)} fill={fill}
      style={{ transformBox: "fill-box", originX: 0.5, originY: 1 }}
      initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ type: "spring", bounce: 0, duration: 0.6, delay }} />
  );
}
