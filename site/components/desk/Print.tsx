"use client";
// Print: pick the parts of the buyer's call sheet and their order, then open the PDF IRIS builds.
// The parts can be dragged into order (Motion's Reorder) or moved with the up and down buttons.

import { Reorder } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { OO, isSignedOut, useDesk } from "@/lib/desk";
import { HELLIP } from "@/lib/format";
import { LAYOUT } from "@/lib/motion";
import { RollText, ChevronDown } from "@/components/air/kit";
import { PageHead } from "./parts";

const SECTIONS: [string, string, string][] = [
  ["summary", "Summary", "Summary: open value, not needed, and the lines per decision"],
  ["calls", "Supplier calls", "Supplier calls: the lines to switch, stop, reduce or ask about"],
  ["shortages", "Shortages", "Shortages: what covers them, and order-by dates"],
  ["notice", "Supplier notice", "Supplier notice and on-time rate"],
  ["dock", "Dock humidity", "Dock humidity: deliveries at risk and when to receive them"],
];
const SHORT = Object.fromEntries(SECTIONS.map((s) => [s[0], s[1]]));
const LABEL = Object.fromEntries(SECTIONS.map((s) => [s[0], s[2]]));
/** Building the sheet reads the whole review; give it longer than a page load, but not forever. */
const PDF_TIMEOUT = 60000;

export default function PrintView() {
  const { api, review } = useDesk();
  const [order, setOrder] = useState(SECTIONS.map((s) => s[0]));
  const [on, setOn] = useState<Record<string, boolean>>(Object.fromEntries(SECTIONS.map((s) => [s[0], true])));
  const [status, setStatus] = useState<{ text: string; bad?: boolean; url?: string; name?: string } | null>(null);
  const [building, setBuilding] = useState(false);
  // After a move, the focus stays on the part that moved: on the button pressed, or on the other one if
  // the part reached the top or the bottom and that button is now disabled.
  const moved = useRef<{ key: string; by: number } | null>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});

  const move = (k: string, by: number) => {
    moved.current = { key: k, by };
    setOrder((o) => {
      const i = o.indexOf(k), j = i + by;
      if (j < 0 || j >= o.length) return o;
      const n = o.slice(); n[i] = o[j]; n[j] = k; return n;
    });
  };
  useEffect(() => {
    const m = moved.current;
    if (!m) return;
    moved.current = null;
    const i = order.indexOf(m.key);
    const atEdge = (m.by < 0 && i === 0) || (m.by > 0 && i === order.length - 1);
    const dir = atEdge ? -m.by : m.by;
    buttons.current[m.key + (dir < 0 ? ":up" : ":down")]?.focus();
  }, [order]);

  async function open(ev: FormEvent) {
    ev.preventDefault();
    if (building) return;
    const sections = order.filter((k) => on[k]);
    if (!sections.length) { setStatus({ text: "Pick at least one part to print.", bad: true }); return; }
    // Open the tab now, while the click still counts as the reader's, then point it at the PDF.
    const win = window.open("", "_blank");
    if (win) {
      try { win.document.title = "Building the call sheet" + HELLIP; win.document.body.style.cssText = "background:#000;color:#999;font:15px sans-serif;padding:40px"; win.document.body.textContent = "Building the PDF" + HELLIP; } catch { /* another origin */ }
    }
    setBuilding(true);
    setStatus({ text: "Building the PDF" + HELLIP });
    try {
      const blob = await api<Blob>(OO + "/review/sheet?sections=" + sections.join(","), { blob: true, timeout: PDF_TIMEOUT });
      const url = URL.createObjectURL(blob);
      if (win && !win.closed) { win.location.href = url; setStatus({ text: "Opened in a new tab." }); }
      else { const r = await review().catch(() => null); setStatus({ text: "The PDF is ready.", url, name: "call-sheet-" + (r?.asOf || "") + ".pdf" }); }
    } catch (e: any) {
      win?.close();
      if (!isSignedOut(e)) setStatus({ text: "The PDF was not built: " + e.message + " The tab that was opened for it has been closed.", bad: true });
    } finally {
      setBuilding(false);
    }
  }

  return (
    <section id="view-print" className="view">
      <PageHead title="Print the call sheet" lead="Pick the parts of the buyer’s call sheet to print and the order they come in, then open the PDF for the week’s calls." />
      <form id="print-form" className="panel" onSubmit={open}>
        <Reorder.Group as="ol" axis="y" values={order} onReorder={setOrder} className="print-sections" id="print-sections" aria-label="Parts of the call sheet, in print order">
          {order.map((k, i) => (
            <Reorder.Item key={k} value={k} data-s={k} transition={LAYOUT} whileDrag={{ scale: 1.01 }}>
              <span className="grip" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
              <label><input type="checkbox" checked={!!on[k]} onChange={(e) => setOn({ ...on, [k]: e.target.checked })} /> {LABEL[k]}</label>
              <button type="button" data-move="-1" ref={(el) => { buttons.current[k + ":up"] = el; }} aria-label={"Move " + SHORT[k] + " up"}
                disabled={i === 0} onClick={() => move(k, -1)}><span className="up"><ChevronDown size={14} /></span></button>
              <button type="button" data-move="1" ref={(el) => { buttons.current[k + ":down"] = el; }} aria-label={"Move " + SHORT[k] + " down"}
                disabled={i === order.length - 1} onClick={() => move(k, 1)}><ChevronDown size={14} /></button>
            </Reorder.Item>
          ))}
        </Reorder.Group>
        <div className="form-row">
          <button type="submit" className="primary big" disabled={building} aria-busy={building || undefined}>
            <RollText text={building ? "Building the PDF…" : "Open PDF"} />
          </button>
        </div>
        <p id="print-status" className={"small " + (status?.bad ? "error" : "muted")} role={status?.bad ? "alert" : "status"}>
          {status?.text}{status?.url && <> <a href={status.url} download={status.name}>Download the PDF</a></>}
        </p>
      </form>
    </section>
  );
}
