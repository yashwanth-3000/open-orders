"use client";
// "How a review runs": three steps side by side under the section heading, after the Air template's 3-step
// process. Each step is a picture (400 x 355 on a wide screen) over a short text: the projection finds the
// parts that run short, every open line gets a decision, and the buyer works through one call per supplier.

import type { ReactNode } from "react";
import { SNAP } from "@/lib/figures";
import { dayName, usd } from "@/lib/format";
import { Guides, Head } from "./kit";
import { CALLS, CallChart, CodeWindow, Radar } from "./ProcessVisuals";

function Step({ lead, children, visual, kind }: { lead: string; children: ReactNode; visual: ReactNode; kind: string }) {
  return (
    <article className="pr-card">
      <div className={"pr-visual " + kind}>{visual}</div>
      <p className="pr-desc">{lead} <span>{children}</span></p>
    </article>
  );
}

export default function Process() {
  return (
    <section className="a-section" id="process" aria-labelledby="process-title">
      <div className="a-col">
        <Head title="How a review runs" guides={[33.333, 66.667]} id="process-title" />
        <div className="pr-steps">
          <Guides at={[33.333, 66.667]} />
          <Step lead="Project." kind="radar" visual={<Radar />}>
            Need for every part to {dayName(SNAP.horizon, false)}, from orders and stock.
          </Step>
          <Step lead="Decide." kind="code" visual={<CodeWindow />}>
            Each open line gets one decision and its reason.
          </Step>
          <Step lead="Call." kind="chart" visual={
            <>
              <CallChart />
              <div className="pr-legend">
                <span className="pr-chip">{usd(SNAP.decisions.Stop.value)}</span>
                <span>to stop, in {CALLS.length} supplier calls</span>
              </div>
            </>
          }>
            One call per supplier, most urgent first.
          </Step>
        </div>
      </div>
    </section>
  );
}
