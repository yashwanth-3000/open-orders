"use client";
// Print: pick the parts of the buyer's call sheet and their order, then open the PDF IRIS builds.
// The parts can be dragged into order (Motion's Reorder) or moved with the up and down buttons.

import { Reorder } from "motion/react";
import { useState, type FormEvent } from "react";
import { OO, useDesk } from "@/lib/desk";
import { HELLIP } from "@/lib/format";
import { LAYOUT } from "@/lib/motion";
import { RollText, ChevronDown } from "@/components/air/kit";
import { PageHead } from "./parts";

const SECTIONS: [string, string][] = [
  ["summary", "Summary: open value, not needed, and the lines per decision"],
  ["calls", "Supplier calls: the lines to switch, stop, reduce or ask about"],
  ["shortages", "Shortages: what covers them, and order-by dates"],
  ["notice", "Supplier notice and on-time rate"],
  ["dock", "Dock humidity: deliveries at risk and when to receive them"],
];
const LABEL = Object.fromEntries(SECTIONS);

export default function PrintView() {
  const { api, review } = useDesk();
  const [order, setOrder] = useState(SECTIONS.map((s) => s[0]));
  const [on, setOn] = useState<Record<string, boolean>>(Object.fromEntries(SECTIONS.map((s) => [s[0], true])));
  const [status, setStatus] = useState<{ text: string; url?: string; name?: string } | null>(null);

  const move = (k: string, by: number) => setOrder((o) => {
    const i = o.indexOf(k), j = i + by;
    if (j < 0 || j >= o.length) return o;
    const n = o.slice(); n[i] = o[j]; n[j] = k; return n;
  });

  async function open(ev: FormEvent) {
    ev.preventDefault();
    const sections = order.filter((k) => on[k]);
    if (!sections.length) { setStatus({ text: "Pick at least one part to print." }); return; }
    // Open the tab now, while the click still counts as the reader's, then point it at the PDF.
    const win = window.open("", "_blank");
    setStatus({ text: "Building the PDF" + HELLIP });
    try {
      const blob = await api<Blob>(OO + "/review/sheet?sections=" + sections.join(","), { blob: true });
      const url = URL.createObjectURL(blob);
      if (win) { win.location.href = url; setStatus({ text: "Opened in a new tab." }); }
      else { const r = await review().catch(() => null); setStatus({ text: "", url, name: "call-sheet-" + (r?.asOf || "") + ".pdf" }); }
    } catch (e: any) { win?.close(); setStatus({ text: "Could not build it: " + e.message }); }
  }

  return (
    <section id="view-print" className="view">
      <PageHead title="Print the call sheet" lead="Pick the parts of the buyer’s call sheet to print and the order they come in, then open the PDF for the week’s calls." />
      <form id="print-form" className="panel" onSubmit={open}>
        <Reorder.Group as="ol" axis="y" values={order} onReorder={setOrder} className="print-sections" id="print-sections">
          {order.map((k, i) => (
            <Reorder.Item key={k} value={k} data-s={k} transition={LAYOUT} whileDrag={{ scale: 1.01 }}>
              <span className="grip" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
              <label><input type="checkbox" checked={!!on[k]} onChange={(e) => setOn({ ...on, [k]: e.target.checked })} /> {LABEL[k]}</label>
              <button type="button" data-move="-1" aria-label="Move up" disabled={i === 0} onClick={() => move(k, -1)}><span className="up"><ChevronDown size={14} /></span></button>
              <button type="button" data-move="1" aria-label="Move down" disabled={i === order.length - 1} onClick={() => move(k, 1)}><ChevronDown size={14} /></button>
            </Reorder.Item>
          ))}
        </Reorder.Group>
        <div className="form-row"><button type="submit" className="primary big"><RollText text="Open PDF" /></button></div>
        <p id="print-status" className="muted small" role="status">
          {status?.url ? <a href={status.url} download={status.name}>Download the PDF</a> : status?.text}
        </p>
      </form>
    </section>
  );
}
