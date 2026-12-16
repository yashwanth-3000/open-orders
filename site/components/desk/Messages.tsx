"use client";
// Supplier messages: the OASIS UBL 2.1 documents the desk exchanges with its suppliers, through SCO's
// Interoperability production. A call's decision sends an OrderChange or OrderCancellation per purchase order;
// a supplier's OrderResponse or DespatchAdvice (from the in-folder, or posted to the API) changes SCO's orders
// and shipments. Each document can be read as it went over the wire, and a received one can be undone.

import Link from "next/link";
import { useEffect, useState } from "react";
import { OO, isSignedOut, useDesk, useLoad } from "@/lib/desk";
import { MIDDOT, NDASH } from "@/lib/format";
import type { UBLDoc } from "@/lib/types";
import { LoadError } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { Loading, PageHead, SecHead } from "./parts";

const KIND: Record<string, string> = {
  OrderChange: "Order change", OrderCancellation: "Order cancellation", OrderResponse: "Order response", DespatchAdvice: "Shipping notice",
};
const STATE: Record<string, string> = {
  queued: "waiting to send", sent: "sent", failed: "not sent", received: "received", applied: "applied to SCO",
  accepted: "read, nothing to change", rejected: "refused", reverted: "undone",
};

function when(at: string) {
  return at ? new Date(at.replace(" ", "T") + "Z").toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
}

/** The document as XML, read when it is opened. */
function Xml({ id }: { id: number }) {
  const { api } = useDesk();
  const { data, error, reload } = useLoad(async () => (await api<Blob>(OO + "/ubl/" + id, { blob: true })).text(), [id]);
  if (error) return <LoadError what="the document" error={error} onRetry={reload} quiet />;
  return data ? <pre className="ubl-xml" tabIndex={0} aria-label={"UBL document " + id + " as XML"}>{data}</pre> : <Loading />;
}

function Row({ d, onChanged }: { d: UBLDoc; onChanged: () => void }) {
  const { api, flash } = useDesk();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function undo() {
    setBusy(true);
    try {
      const res = await api<{ restored: number }>(OO + "/ubl/" + d.id + "/undo", { method: "POST", timeout: 180000 });
      flash("Undone: " + res.restored + " change" + (res.restored === 1 ? "" : "s") + " from " + d.docId + " put back in SCO.");
    } catch (e: any) {
      if (isSignedOut(e)) return;
      flash("Could not undo " + d.docId + ": " + e.message, true);
    } finally {
      setBusy(false);
      onChanged();
    }
  }
  return (
    <div className={"panel call ubl-doc" + (d.status === "rejected" ? " closed" : "")}>
      <p>{d.direction === "out" ? "To " : "From "}{d.supplier || d.supplierId || "an unknown sender"}: {KIND[d.docType] || d.docType || "unreadable document"}
        {d.docId && <> <code>{d.docId}</code></>}</p>
      <span className={"badge" + (d.status === "applied" || d.status === "sent" ? " open" : d.status === "rejected" || d.status === "failed" ? " risk" : "")}>{STATE[d.status] || d.status}</span>
      <span className="meta">
        {d.direction === "out" ? "out" : "in"} {MIDDOT} {when(d.createdAt)}
        {d.purchaseOrderId ? " " + MIDDOT + " order " + d.purchaseOrderId.slice(0, 8) : ""}
        {d.channel ? " " + MIDDOT + " " + d.channel : ""}
        {d.issueUid ? <> {MIDDOT} <Link href="/calls">{d.issueUid}</Link></> : null}
      </span>
      {d.note && <div className="call-why"><p className="muted">{d.note}</p></div>}
      <div className="call-outcome">
        <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
          <summary>View the XML</summary>
          {open && <Xml id={d.id} />}
        </details>
        {d.direction === "in" && d.status === "applied" && d.changes > 0 && (
          <button type="button" onClick={undo} disabled={busy} aria-busy={busy || undefined} aria-label={"Undo what " + d.docId + " changed in SCO"}>
            <RollText text={busy ? "Undoing…" : "Undo"} />
          </button>
        )}
      </div>
    </div>
  );
}

export default function MessagesView() {
  const { api, flash, demo } = useDesk();
  const [again, setAgain] = useState(0);
  const [issue, setIssue] = useState<string | null>(null);
  const [sending, setSending] = useState("");
  // A call on the Calls page links here with ?issue=BUY-..., to list the documents its decision sent.
  useEffect(() => setIssue(new URLSearchParams(window.location.search).get("issue")), []);
  const { data, error, reload } = useLoad(() => api<UBLDoc[]>(OO + "/ubl" + (issue ? "?issue=" + encodeURIComponent(issue) : "")), [again, issue]);
  // Documents the production has not written yet: look again in a moment.
  const waiting = !!data?.some((d) => d.status === "queued" || d.status === "received");
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(reload, 3000);
    return () => clearTimeout(t);
  }, [waiting, data, reload]);

  async function send(name: string, label: string) {
    setSending(name);
    try {
      const res = await api<{ status: string; note: string }>(OO + "/ubl/samples/" + name, { method: "POST", timeout: 120000 });
      flash(label + ": " + (STATE[res.status] || res.status) + ". " + res.note);
    } catch (e: any) {
      if (isSignedOut(e)) return;
      flash(label + " was not taken: " + e.message, true);
    } finally {
      setSending("");
      setAgain((v) => v + 1);
    }
  }

  const inbound = data?.filter((d) => d.direction === "in") || [];
  const outbound = data?.filter((d) => d.direction === "out") || [];
  return (
    <section id="view-messages" className="view">
      <PageHead title="Supplier messages"
        lead={<>The desk talks to its suppliers in OASIS UBL 2.1, through SCO&apos;s Interoperability production. Recording how a call ended sends each supplier an
          OrderChange or OrderCancellation per purchase order; undoing it sends the lines back as they were. A supplier&apos;s OrderResponse changes the order lines in SCO,
          and its DespatchAdvice (shipping notice) creates the shipment SCO expects, with its arrival date. Documents come in from the production&apos;s in-folder or
          from POST {OO}/ubl.{demo?.online && <> On this online demo, what visitors&apos; documents changed is undone after 30 minutes.</>}</>} />
      <div className="panel ubl-try">
        <p>Harvest Hollow Nut Co. ships 490 Dark Chocolate Santas and 300 of 410 Candy Canes on one of its open orders, arriving Wed 16 Dec. Send its shipping notice and
          SCO gets the supply shipment; the review counts it. Cocoa Ridge Chocolatiers answers another order: 120 of 160, two days later.</p>
        <p className="muted small">Both are sample documents made up for this project (data/ubl), on real open orders of the contest data.</p>
        <div className="ubl-actions">
          <button type="button" className="primary" disabled={!!sending} aria-busy={sending === "despatch-advice" || undefined}
            onClick={() => send("despatch-advice", "The shipping notice")}>
            <RollText text={sending === "despatch-advice" ? "Sending…" : "Send the sample shipping notice"} />
          </button>
          <button type="button" disabled={!!sending} aria-busy={sending === "order-response" || undefined}
            onClick={() => send("order-response", "The order response")}>
            <RollText text={sending === "order-response" ? "Sending…" : "Send the sample order response"} />
          </button>
        </div>
      </div>
      <LoadError what="the documents" error={error} onRetry={reload} />
      {issue && <p className="muted small ubl-filter">Showing the documents the decision on {issue} sent. <a href="./" onClick={(e) => { e.preventDefault(); window.history.replaceState(null, "", "./"); setIssue(null); }}>Show them all</a></p>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <SecHead id="ubl-in" title={<>From suppliers <span className="badge">{inbound.length}</span></>}
            lead={"OrderResponse and DespatchAdvice. Applied ones changed SCO and can be undone; refused ones changed nothing and say why."} />
          {!inbound.length && <p className="muted">{issue ? NDASH : "None yet. Send the sample shipping notice above, or put a UBL file in the production's in-folder."}</p>}
          <div className="ubl-list">{inbound.map((d) => <Row key={d.id} d={d} onChanged={() => setAgain((v) => v + 1)} />)}</div>
          <SecHead id="ubl-out" title={<>To suppliers <span className="badge">{outbound.length}</span></>}
            lead={"OrderChange and OrderCancellation, one per purchase order a call changed, written by the production's file operation for the supplier to pick up."} />
          {!outbound.length && <p className="muted">None yet. Record how a call ended on the <Link href="/calls">Calls</Link> page.</p>}
          <div className="ubl-list">{outbound.map((d) => <Row key={d.id} d={d} onChanged={() => setAgain((v) => v + 1)} />)}</div>
        </>
      )}
    </section>
  );
}
