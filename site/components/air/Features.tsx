"use client";
// "What it does": four cards in two rows under the section heading, after the Air template's "What we build".
// Each card is a picture over a short text; the pictures move on their own (a review running over a folder of
// lines, the supplier calls stepping by, the dock humidity on the delivery morning, the data the desk reads
// and writes in SCO). A dashed line parts the cards and the rows, with a cross where they meet. The loops
// inside the pictures rest while a picture is off screen.

import type { ReactNode } from "react";
import { Head, useSeen } from "./kit";
import { ReviewVisual, CallsVisual, DockVisual, ScoVisual } from "./FeaturesVisuals";

function Card({ lead, children, visual, fade = true }: { lead: string; children: ReactNode; visual: ReactNode; fade?: boolean }) {
  const [ref, on] = useSeen<HTMLDivElement>("10% 0px");
  return (
    <article className="ft-card">
      <div className={"ft-visual" + (on ? " is-on" : "")} ref={ref}>
        {visual}
        {fade && <div className="ft-fade" aria-hidden />}
      </div>
      <p className="ft-desc">{lead} <span>{children}</span></p>
    </article>
  );
}

export default function Features() {
  return (
    <section className="a-section" id="features" aria-labelledby="features-title">
      <div className="a-col">
        <Head title="What it does" guides={[25, 75]} id="features-title" />
        <div className="ft-row ft-row-1">
          <Card lead="Review." visual={<ReviewVisual />}>
            Every open purchase order line gets one decision, with the reason in words and the money it holds.
          </Card>
          <Card lead="Supplier calls." visual={<CallsVisual />}>
            One call per supplier lists everything to change with it, kept as an Issue in SCO.
          </Card>
          <i className="ft-vline" aria-hidden />
          <i className="ft-hline" aria-hidden />
          <i className="a-cross ft-cross" aria-hidden />
        </div>
        <div className="ft-row ft-row-2">
          <Card lead="Dock humidity." visual={<DockVisual />}>
            The dock hour by hour from the forecast, and deliveries that would wait there too damp.
          </Card>
          <Card lead="Built on SCO." visual={<ScoVisual />} fade={false}>
            It reads orders, stock, demand and shipments from SCO, and writes only the buyer&rsquo;s calls.
          </Card>
          <i className="ft-vline" aria-hidden />
        </div>
      </div>
    </section>
  );
}
