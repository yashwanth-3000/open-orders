"use client";
// Calls: the buyer's calls, each an Issue in SCO. SCO's issue analysis prices the ways a call can end
// (ActionScenarios) and waits for the buyer's answer through Interoperability Workflow. Picking an
// option answers that task; SCO's process writes the agreed changes to the purchase orders and closes
// the Issue. A decision can be undone: the orders go back as they were and the call opens again.

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { OO, isSignedOut, useDesk, useLoad } from "@/lib/desk";
import { MIDDOT, NDASH, dayName, num, shortName, usd } from "@/lib/format";
import { LAYOUT } from "@/lib/motion";
import { DECISIONS, type Call, type CallChange, type CallOption, type Review, type UBLDoc } from "@/lib/types";
import { Dec, Hatch, LoadError, Table } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { lineAction, lineNo } from "./Review";
import { Loading, PageHead } from "./parts";

const GROUPS: [string, string, string][] = [
  ["BUY-SUPPLIER-", "Supplier calls", "One call per supplier, covering every line to switch, stop, cut or ask about. SCO prices how each call can end; pick the one that happened and SCO carries it out. Calls a shortage depends on come first, then the ones whose next line ships soonest."],
  ["BUY-SUBSTITUTE-", "Substitutes to use", "Approved substitutes the projection uses, from stock that would otherwise be written off. Turning one down ends it in SCO's bill of materials."],
];

function Lines({ c, r }: { c: Call; r: Review }) {
  if (c.uid.startsWith("BUY-SUPPLIER-")) {
    const lines = r.lines.filter((l) => l.supplierId === c.impactedObjectId && l.decision !== "Keep")
      .sort((a, b) => DECISIONS.indexOf(a.decision) - DECISIONS.indexOf(b.decision) || (a.requestShipDate < b.requestShipDate ? -1 : 1));
    if (!lines.length) return null;
    return (
      <details><summary>The {lines.length} lines behind this call</summary>
        <Table head={["Order / line", "Part", "Ships", { label: "Open value", num: true }, "Decision", "What to do"]}
          rows={lines.map((l) => [lineNo(l), l.name, dayName(l.requestShipDate), usd(l.openValue), <Dec key="d" d={l.decision} />, lineAction(l)])} />
      </details>
    );
  }
  const subs = r.substitutes.filter((x) => c.uid === "BUY-SUBSTITUTE-" + x.productId + "-" + x.substituteId);
  if (!subs.length) return null;
  return (
    <details><summary>Baskets and lots</summary>
      <Table head={["Basket", "Days", { label: "Units covered", num: true }, { label: "Substitute used", num: true }, { label: "Write-off avoided", num: true }]}
        rows={subs.map((x) => [x.basket, dayName(x.from, false) + " " + NDASH + " " + dayName(x.to, false), num(x.partUnits), num(x.substituteUnits), usd(x.savedValue)])} />
    </details>
  );
}

const NOTE_MAX = 500;
const URGENCY: Record<number, string> = { 1: "call within 3 days", 2: "call within 10 days", 3: "no rush: more than 10 days" };
const SEVERITY: Record<number, string> = { 1: "a shortage depends on it", 2: "$20,000 or more to stop", 3: "smaller stops only" };
const FIELD: Record<string, string> = { productId: "part", quantity: "quantity", status: "status", value: "value", effectiveEndDate: "ends" };
/** Statuses of an Issue while SCO is still working on it. */
const BUSY = ["open", "workflow action triggered", "workflow action success"];

/** Who the call is about, in words: the supplier (or the part). */
function who(c: Call, r: Review): string {
  if (c.impactedObjectType === "Supplier") return r.suppliers.find((x) => x.supplierId === c.impactedObjectId)?.supplier || c.impactedObjectId;
  if (c.impactedObjectType === "Product") return r.parts.find((x) => x.productId === c.impactedObjectId)?.name || c.impactedObjectId;
  return c.impactedObjectId;
}

function partName(r: Review, id: string) {
  return shortName(r.parts.find((p) => p.productId === id)?.name) || id;
}

function changeValue(r: Review, ch: CallChange, v: string) {
  if (!v || v === "None") return NDASH;
  if (ch.field === "productId") return partName(r, v);
  if (ch.field === "quantity") return num(Number(v));
  if (ch.field === "value") return usd(Number(v));
  if (ch.field === "status") return v.toLowerCase();
  return v;
}

/** What an option leaves on order unused, and how long there is to act. */
function figures(o: CallOption, supplierCall: boolean) {
  const left = supplierCall
    ? (o.costImpact > 0.5 ? usd(o.costImpact) + " stays on order, unused by 31 Jan" : "nothing left on order unused")
    : (o.costImpact > 0.5 ? usd(o.costImpact) + " written off unused" : "no write-off");
  const time = o.timeImpact > 0 ? (supplierCall ? "first line ships in " : "needed in ") + o.timeImpact + (o.timeImpact === 1 ? " day" : " days")
    : o.recommended || o.optionName !== "No change" ? (supplierCall ? "first line ships today" : "") : "";
  return [left, time].filter(Boolean).join(" " + MIDDOT + " ");
}

function Options({ c, name, onChanged }: { c: Call; name: string; onChanged: () => void }) {
  const { api, flash } = useDesk();
  const a = c.analysis!;
  const recommended = a.options.find((o) => o.recommended)?.optionNumber || a.options[0]?.optionNumber;
  const [pick, setPick] = useState(recommended);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const group = useId();
  const supplierCall = c.uid.startsWith("BUY-SUPPLIER-");
  const chosen = a.options.find((o) => o.optionNumber === pick);
  async function decide(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!chosen) return;
    setBusy(true);
    try {
      await api(OO + "/calls/" + encodeURIComponent(c.uid) + "/decide", { method: "POST", body: { option: chosen.optionNumber, comment: note.trim() } });
      flash("Sent to SCO: " + chosen.optionNumber + ". " + chosen.optionName + ". SCO carries it out and closes the call in a few seconds.");
    } catch (e: any) {
      if (isSignedOut(e)) return;
      flash("SCO did not take the answer for " + name + ": " + e.message, true);
    } finally {
      setBusy(false);
      onChanged();
    }
  }
  return (
    <form className="call-options" onSubmit={decide} aria-busy={busy || undefined}>
      <fieldset>
        <legend>How did the call end? <span className="src">SCO issue analysis {MIDDOT} run {a.run}</span></legend>
        <div className="opts">{a.options.map((o) => (
          <label key={o.optionNumber} className={"opt" + (o.optionNumber === pick ? " on" : "")}>
            <input type="radio" name={group} value={o.optionNumber} checked={o.optionNumber === pick} onChange={() => setPick(o.optionNumber)} />
            <span className="opt-mark" aria-hidden>{o.optionNumber}</span>
            <span className="opt-body">
              <span className="opt-name">{o.optionName}{o.recommended && <span className="tag">recommended</span>}</span>
              <span className="opt-text">{o.description}</span>
              <span className="opt-data">{o.supportingData}</span>
              <span className="opt-figs">{figures(o, supplierCall)}</span>
            </span>
          </label>
        ))}</div>
      </fieldset>
      <div className="call-answer">
        <span className="note-field">
          <input name="note" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)}
            placeholder="Note for SCO, e.g. who you spoke to and what they said" aria-label={"Note for the call to " + name} />
          <span className={"note-count" + (note.length > NOTE_MAX - 50 ? " near" : "")}>{note.length} / {NOTE_MAX}</span>
        </span>
        <button type="submit" className="primary" disabled={busy || !chosen} aria-busy={busy || undefined}
          aria-label={"Record option " + (chosen?.optionNumber || "") + " for the call to " + name}>
          <RollText text={busy ? "Sending…" : "Record " + (chosen?.optionNumber || "") + " in SCO"} />
        </button>
      </div>
    </form>
  );
}

/** What the decision sent the supplier, as UBL documents, with a link to read them. */
function Sent({ c, since, docs }: { c: Call; since: string; docs: UBLDoc[] }) {
  // Only this decision's documents: those written once it was taken (times are UTC, as text).
  const mine = docs.filter((d) => d.issueUid === c.uid && d.direction === "out" && d.createdAt >= since.slice(0, 19));
  if (!mine.length) return null;
  const count = (k: string) => mine.filter((d) => d.docType === k).length;
  const parts = [["OrderChange", "order change"], ["OrderCancellation", "order cancellation"]]
    .filter(([k]) => count(k)).map(([k, w]) => count(k) + " " + w + (count(k) === 1 ? "" : "s"));
  return (
    <p className="muted ubl-sent">Sent to the supplier in OASIS UBL: {parts.join(" and ")}.{" "}
      <Link href={"/messages/?issue=" + encodeURIComponent(c.uid)}>See the documents</Link></p>
  );
}

function Outcome({ c, r, name, docs, onChanged }: { c: Call; r: Review; name: string; docs: UBLDoc[]; onChanged: () => void }) {
  const { api, flash } = useDesk();
  const [busy, setBusy] = useState(false);
  const d = c.decision;
  async function undo() {
    setBusy(true);
    try {
      const res = await api<{ restored: number }>(OO + "/calls/" + encodeURIComponent(c.uid) + "/undo", { method: "POST", timeout: 180000 });
      flash("Undone: " + res.restored + " field" + (res.restored === 1 ? "" : "s") + " put back in SCO. SCO prices the call again.");
    } catch (e: any) {
      if (isSignedOut(e)) return;
      flash("Could not undo the call to " + name + ": " + e.message, true);
    } finally {
      setBusy(false);
      onChanged();
    }
  }
  if (!d || d.reverted) {
    return c.resolutionNote ? <p className="call-outcome"><b>Closed.</b> {c.resolutionNote}</p> : null;
  }
  const at = d.at ? new Date(d.at.replace(" ", "T") + "Z").toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <div className="call-outcome">
      <p><b>{d.option}. {d.optionName}.</b> {d.changes.length ? d.changes.length + " change" + (d.changes.length === 1 ? "" : "s") + " written to SCO" : "Nothing in SCO to change"}
        {d.by ? " " + MIDDOT + " " + d.by : ""}{at ? " " + MIDDOT + " " + at : ""}</p>
      {d.comment && <p className="muted"><b>Note:</b> {d.comment}</p>}
      <Sent c={c} since={d.at} docs={docs} />
      {d.changes.length > 0 && (
        <details><summary>What changed in SCO</summary>
          <Table head={["SCO object", "Field", "Before", "After"]}
            rows={d.changes.map((ch) => [(ch.objectType === "PurchaseOrderLine" ? "PO line " : "BOM ") + ch.objectId.slice(-12), FIELD[ch.field] || ch.field,
              changeValue(r, ch, ch.before), changeValue(r, ch, ch.after)])} />
        </details>
      )}
      <button type="button" onClick={undo} disabled={busy} aria-busy={busy || undefined} aria-label={"Undo the decision on the call to " + name}>
        <RollText text={busy ? "Undoing…" : "Undo"} />
      </button>
    </div>
  );
}

function CallCard({ c, r, docs, onChanged }: { c: Call; r: Review; docs: UBLDoc[]; onChanged: () => void }) {
  const closed = c.status === "closed";
  const waiting = c.status === "workflow" && c.analysis?.status === "workflow";
  const name = who(c, r);
  const supplierCall = c.uid.startsWith("BUY-SUPPLIER-");
  const id = "call-" + c.uid;
  const state = closed ? "done" : waiting ? "your answer" : "SCO working";
  return (
    <motion.div layout="position" transition={LAYOUT} className={"panel call" + (closed ? " closed" : "")} aria-labelledby={id}>
      <p id={id}>{c.description}</p>
      <span className={"badge " + (closed ? "" : "open")}>{state}</span>
      <span className="meta">
        {name} {MIDDOT} {supplierCall ? URGENCY[c.urgency] || "" : (URGENCY[c.urgency] || "").replace("call", "act")}
        {supplierCall && SEVERITY[c.severity] ? " " + MIDDOT + " " + SEVERITY[c.severity] : ""}
      </span>
      {!closed && c.analysis?.rootCause && (
        <div className="call-why">
          <p>{c.analysis.rootCause}</p>
          {c.analysis.impact && <p className="muted">{c.analysis.impact}</p>}
        </div>
      )}
      {waiting && <Options c={c} name={name} onChanged={onChanged} />}
      {!closed && !waiting && <p className="loading-text call-wait">{BUSY.includes(c.status) && c.status !== "open" ? "SCO is carrying out the decision…" : "SCO is pricing the options…"}</p>}
      {closed && <Outcome c={c} r={r} name={name} docs={docs} onChanged={onChanged} />}
      <Lines c={c} r={r} />
    </motion.div>
  );
}

export default function CallsView() {
  const { api, review, countCalls, demo } = useDesk();
  const [again, setAgain] = useState(0);
  const { data, error, reload } = useLoad(async () => {
    // The UBL documents each decision sent; a desk without them still shows its calls.
    const [calls, r, docs] = await Promise.all([api<Call[]>(OO + "/calls"), review(), api<UBLDoc[]>(OO + "/ubl").catch(() => [] as UBLDoc[])]);
    countCalls(calls);
    return { calls, r, docs };
  }, [again]);
  // While SCO is still pricing a call or carrying out an answer, look again every few seconds.
  const working = !!data?.calls.some((c) => c.status !== "closed" && !(c.status === "workflow" && c.analysis?.status === "workflow"));
  useEffect(() => {
    if (!working) return;
    const t = setTimeout(reload, 3000);
    return () => clearTimeout(t);
  }, [working, data, reload]);

  return (
    <section id="view-calls" className="view">
      <PageHead title="The buyer’s calls"
        lead={<>Each call is an Issue in SCO. SCO’s issue analysis prices how it can end and waits for your answer, as a workflow task (also in IRIS’s Workflow inbox). Record what happened: SCO writes the agreed changes to the purchase orders, closes the call with your note, and the review runs again. Undo puts the orders back.
          {demo?.online && <> On this online demo, decisions taken by visitors are undone after 30 minutes, so the next visitor finds the calls open.</>}</>} />
      <LoadError what="the calls" error={error} onRetry={reload} />
      <div id="calls">
        {!data && !error && <Loading />}
        {data && GROUPS.map(([prefix, title, about], k) => {
          const list = data.calls.filter((c) => c.uid.startsWith(prefix))
            .sort((a, b) => (a.status === "closed" ? 1 : 0) - (b.status === "closed" ? 1 : 0) || a.severity - b.severity || a.urgency - b.urgency);
          const n = list.filter((c) => c.status !== "closed").length;
          return (
            <section key={prefix} className="call-group" aria-labelledby={"group-" + k}>
              {k > 0 && <Hatch />}
              <h2 id={"group-" + k}>{title} <span className="badge">{n} open of {list.length}</span></h2>
              <p className="muted small">{about}</p>
              {!list.length && <p className="muted">None.</p>}
              <AnimatePresence initial={false}>
                {list.map((c) => <CallCard key={c.uid} c={c} r={data.r} docs={data.docs} onChanged={() => { setAgain((v) => v + 1); }} />)}
              </AnimatePresence>
            </section>
          );
        })}
      </div>
    </section>
  );
}
