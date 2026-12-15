"use client";
// "Read only by design.": what the desk may and may not do with SCO. Three rows on the left, a picture of
// three layers on the right; the row that is chosen (it moves on by itself every 8 seconds while the
// section is on screen) lights its layer and dims the other two, as on Air's "Secure by design.".

import { useRef } from "react";
import { useCycle } from "./kit";
import TrustStack, { TrustIcon } from "./TrustStack";

const ROWS = [
  { lead: "SCO stays the record.", text: "Orders, stock and demand are read, never edited." },
  { lead: "The buyer decides.", text: "Every stop or switch is a call the buyer makes." },
  { lead: "Every call is on the record.", text: "Closed with a note, as an Issue in SCO." },
];

export default function Trust() {
  const ref = useRef<HTMLDivElement>(null);
  const [active, pick] = useCycle(ref, ROWS.length, 8000);
  return (
    <section className="a-section tr" id="trust" aria-labelledby="trust-title">
      <div className="a-col tr-stage" ref={ref}>
        <div className="tr-text">
          <div className="tr-head"><h2 className="tr-h2" id="trust-title">Read only<br />by design.</h2></div>
          <div className="tr-rows">
            <i className="tr-rule" aria-hidden />
            {ROWS.map((r, k) => (
              <div key={k} className="tr-item">
                <button type="button" className={`tr-row${active === k ? " is-on" : ""}`} aria-pressed={active === k} onClick={() => pick(k)}>
                  <span className="tr-icon"><TrustIcon k={k} /></span>
                  <span className="tr-copy"><b>{r.lead}</b> {r.text}</span>
                </button>
                {k < ROWS.length - 1 && <i className="tr-rule" aria-hidden />}
              </div>
            ))}
          </div>
        </div>
        <div className="tr-visual">
          <i className="tr-vline" aria-hidden />
          <i className="tr-hline" aria-hidden />
          <div className="tr-pic" role="img"
            aria-label="Three layers: SCO's data on top, read only; the review in the middle, where the buyer makes each call; the record at the bottom, where each call is kept as an Issue in SCO.">
            <TrustStack active={active} />
          </div>
        </div>
      </div>
    </section>
  );
}
