"use client";
// Calls: the buyer's calls, kept as Issues in SCO. Marking one done closes it in SCO with the note;
// the card then moves down among the done ones (a layout animation), and a tick draws itself.

import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { SCO_BI, SCO_DATA, useDesk, useLoad } from "@/lib/desk";
import { MIDDOT, NDASH, dayName, num, usd } from "@/lib/format";
import { LAYOUT } from "@/lib/motion";
import { DECISIONS, type Issue, type Review } from "@/lib/types";
import { Dec, Hatch, LoadError, Table } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { lineAction, lineNo } from "./Review";
import { Loading, PageHead } from "./parts";

const GROUPS: [string, string, string][] = [
  ["BUY-SUPPLIER-", "Supplier calls", "One call per supplier, covering every line to switch, stop, reduce or ask about. Severity 1 when a switch covers a shortage; urgency from the first day the supplier is due to ship a line that can still be changed."],
  ["BUY-SUBSTITUTE-", "Substitutes to use", "Approved substitutes the projection uses, from stock that would otherwise be written off."],
];

function Detail({ i, r }: { i: Issue; r: Review }) {
  if (i.uid.startsWith("BUY-SUPPLIER-")) {
    const lines = r.lines.filter((l) => l.supplierId === i.impactedObjectId && l.decision !== "Keep")
      .sort((a, b) => DECISIONS.indexOf(a.decision) - DECISIONS.indexOf(b.decision) || (a.requestShipDate < b.requestShipDate ? -1 : 1));
    if (!lines.length) return null;
    return (
      <details><summary>The {lines.length} lines behind this call</summary>
        <Table head={["Order / line", "Part", "Ships", { label: "Open value", num: true }, "Decision", "What to do"]}
          rows={lines.map((l) => [lineNo(l), l.name, dayName(l.requestShipDate), usd(l.openValue), <Dec key="d" d={l.decision} />, lineAction(l)])} />
      </details>
    );
  }
  const subs = r.substitutes.filter((x) => i.uid === "BUY-SUBSTITUTE-" + x.productId + "-" + x.substituteId);
  if (!subs.length) return null;
  return (
    <details><summary>Baskets and lots</summary>
      <Table head={["Basket", "Days", { label: "Units covered", num: true }, { label: "Substitute used", num: true }, { label: "Write-off avoided", num: true }]}
        rows={subs.map((x) => [x.basket, dayName(x.from, false) + " " + NDASH + " " + dayName(x.to, false), num(x.partUnits), num(x.substituteUnits), usd(x.savedValue)])} />
    </details>
  );
}

function Call({ i, r, onClosed }: { i: Issue; r: Review; onClosed: () => void }) {
  const { api, flash } = useDesk();
  const [busy, setBusy] = useState(false);
  const closed = i.status === "closed";
  async function close(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const note = (ev.currentTarget.elements.namedItem("note") as HTMLInputElement).value.trim();
    setBusy(true);
    try {
      await api(SCO_BI + "/closeissue/" + encodeURIComponent(i.uid), { method: "POST", body: { comment: note || "Done" } });
      flash("Closed in SCO. Reviewing again keeps it closed.");
      onClosed();
    } catch (e: any) {
      setBusy(false);
      if (e.message !== "not signed in") flash("SCO did not close it: " + e.message, true);
    }
  }
  return (
    <motion.div layout="position" transition={LAYOUT} className={"panel call" + (closed ? " closed" : "")} aria-busy={busy || undefined}>
      <p>{i.description}</p>
      <span className={"badge " + (closed ? "" : "open")}>{closed ? "done" : "open"}</span>
      <span className="meta">
        {i.impactedObjectType} {i.impactedObjectId} {MIDDOT} severity {i.severity} {MIDDOT} urgency {i.urgency} {MIDDOT} {i.uid}
        {closed && i.resolutionNote ? " " + MIDDOT + " note: " + i.resolutionNote : ""}
      </span>
      <Detail i={i} r={r} />
      {!closed && (
        <form data-uid={i.uid} onSubmit={close}>
          <input name="note" placeholder="Note for SCO, e.g. who was called and what they said" aria-label="Note" />
          <button type="submit" disabled={busy}><RollText text="Mark done" /></button>
        </form>
      )}
    </motion.div>
  );
}

export default function CallsView() {
  const { api, review, countCalls } = useDesk();
  const [again, setAgain] = useState(0);
  const { data, error } = useLoad(async () => {
    const [issues, r] = await Promise.all([api<Issue[]>(SCO_DATA + "/issues"), review()]);
    countCalls(issues);
    return { mine: issues.filter((i) => i.uid.startsWith("BUY-")), r };
  }, [again]);

  return (
    <section id="view-calls" className="view">
      <PageHead title="The buyer’s calls"
        lead="Each call is an Issue in SCO, listed straight from SCO’s Issue API. Marking one done closes it in SCO with your note, and reviewing again leaves it closed: the review never reopens a call a person closed." />
      <LoadError error={error} />
      <div id="calls">
        {!data && !error && <Loading />}
        {data && GROUPS.map(([prefix, title, about], k) => {
          const list = data.mine.filter((i) => i.uid.startsWith(prefix))
            .sort((a, b) => (a.status === "closed" ? 1 : 0) - (b.status === "closed" ? 1 : 0) || a.severity - b.severity || a.urgency - b.urgency);
          const n = list.filter((i) => i.status !== "closed").length;
          return (
            <section key={prefix} className="call-group">
              {k > 0 && <Hatch />}
              <h3>{title} <span className="badge">{n} open of {list.length}</span></h3>
              <p className="muted small">{about}</p>
              {!list.length && <p className="muted">None.</p>}
              <AnimatePresence initial={false}>
                {list.map((i) => <Call key={i.uid} i={i} r={data.r} onClosed={() => setAgain((v) => v + 1)} />)}
              </AnimatePresence>
            </section>
          );
        })}
      </div>
    </section>
  );
}
