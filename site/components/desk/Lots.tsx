"use client";
// Lots: the in-stock lot of an item that ships next (first expiring first out), and why each other lot was
// passed over. The answer comes from GET /lots/next/{item}; "no lot can ship" is an answer (HTTP 404), not an error.

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { OO, SCO_DATA, isSignedOut, useDesk, useLoad } from "@/lib/desk";
import { MIDDOT, NDASH, num } from "@/lib/format";
import { ARRIVE } from "@/lib/motion";
import { LoadError, Table } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { Loading, PageHead } from "./parts";

interface Lot { lotNumber: string; quantity: number; location: string; expires: string; daysLeft: number | null }
interface Answer {
  name?: string; rule?: string; error?: string; lot?: Lot | null; shippableLots?: number; shippableQuantity?: number;
  pick?: { requested: number; short: number; lots: { lotNumber: string; expires: string; take: number }[] };
  skipped?: (Lot & { reason: string })[];
}

/** "Fri 1 Jan 2027": a lot's day, always with its year. */
function fullDay(s: string | null | undefined): string {
  if (!s) return NDASH;
  const p = String(s).slice(0, 10).split("-");
  const d = new Date(+p[0], +p[1] - 1, +p[2]);
  if (isNaN(d.getTime())) return String(s);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(",", "");
}
const readable = (rule: string | undefined) => (rule || "").replace(/\d{4}-\d{2}-\d{2}/g, (m) => fullDay(m));

/** Why lots were passed over, one heading per reason, in the order a picker reads them. */
function group(reason: string): [number, string] {
  if (reason === "expired") return [0, "Already expired"];
  const m = /^expires within (\d+) days?/.exec(reason);
  if (m) return [1, "Expire too soon: within " + m[1] + " days of the ship date"];
  if (reason === "empty") return [2, "Empty: no units left in the lot"];
  if (reason === "no expiry date") return [3, "No expiry date recorded"];
  return [4, reason.charAt(0).toUpperCase() + reason.slice(1)];
}

export default function LotsView() {
  const { api, review } = useDesk();
  const products = useLoad(() => api<{ uid: string; name: string; type?: string }[]>(SCO_DATA + "/products")
    .then((p) => p.filter((x) => x.type === "Part" || /^PART/.test(x.uid)).sort((a, b) => (a.uid < b.uid ? -1 : 1))));
  // Lots sit at a location; SCO names it, so the page can say the warehouse rather than its id.
  const places = useLoad(() => api<{ uid: string; name: string }[]>(SCO_DATA + "/locations")
    .then((l) => Object.fromEntries(l.map((x) => [x.uid, x.name]))).catch(() => ({} as Record<string, string>)));
  const asOf = useLoad(() => review().then((r) => r.asOf));
  const [shipDate, setShipDate] = useState("");
  const [item, setItem] = useState("PART008");
  const [minDays, setMinDays] = useState("21");
  const [quantity, setQuantity] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);
  useEffect(() => { if (asOf.data) setShipDate((d) => d || asOf.data!); }, [asOf.data]);

  const find = useCallback(async () => {
    const q = Number(quantity) > 0 ? "&quantity=" + encodeURIComponent(String(Math.floor(Number(quantity)))) : "";
    const qs = "?shipDate=" + encodeURIComponent(shipDate) + "&minDays=" + encodeURIComponent(minDays || "21") + q;
    setLooking(true); setError(null);
    try {
      const r = await api<{ status: number; body: Answer }>(OO + "/lots/next/" + encodeURIComponent(item) + qs, { allowError: true });
      if (r.status === 200 || (r.status === 404 && r.body && (r.body.name || r.body.rule || r.body.error))) setAnswer(r.body);
      else { setAnswer(null); setError((r.body?.error ? r.body.error.charAt(0).toUpperCase() + r.body.error.slice(1) : "The server could not answer just now") + " (error " + r.status + ")."); }
    } catch (e: any) { if (!isSignedOut(e)) setError(e.message); }
    finally { setLooking(false); }
  }, [api, item, shipDate, minDays, quantity]);

  // The page opens with the answer for the default item, once the data's date is known (or could not be read).
  useEffect(() => {
    if (ran.current || asOf.loading) return;
    if (asOf.data && !shipDate) return;
    ran.current = true;
    find();
  }, [asOf.loading, asOf.data, shipDate, find]);

  function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    find();
  }

  const d = answer;
  const groups = new Map<number, { title: string; lots: (Lot & { reason: string })[] }>();
  (d?.skipped || []).forEach((s) => {
    const [k, title] = group(s.reason);
    if (!groups.has(k)) groups.set(k, { title, lots: [] });
    groups.get(k)!.lots.push(s);
  });
  const place = (id: string) => places.data?.[id] || null;
  const list = products.data || [];
  return (
    <section id="view-lots" className="view">
      <PageHead title="Next lot to ship" lead="The in-stock lot of a part that ships next (first expiring first out), and why each other lot was passed over. Only parts are kept in lots; the baskets are packed to order." />
      <form id="lot-form" className="panel form-row" onSubmit={submit}>
        <label className="grow">Part{" "}
          <select name="item" required value={item} onChange={(e) => setItem(e.target.value)} disabled={!products.data} aria-busy={products.loading || undefined}>
            {!products.data && <option value={item}>{products.error ? "Parts could not be loaded" : "Loading parts…"}</option>}
            {list.map((x) => <option key={x.uid} value={x.uid}>{x.uid + " " + MIDDOT + " " + x.name}</option>)}
          </select>
        </label>
        <label>Ship date <input name="shipDate" type="date" value={shipDate} onChange={(e) => setShipDate(e.target.value)} aria-describedby="ship-note" /></label>
        <label>Min days left <input name="minDays" type="number" min={0} max={999} value={minDays} onChange={(e) => setMinDays(e.target.value)} required /></label>
        <label>Quantity <input name="quantity" type="number" min={0} placeholder="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-describedby="qty-note" /></label>
        <button type="submit" className="primary" disabled={looking} aria-busy={looking || undefined}><RollText text={looking ? "Looking…" : "Find lot"} /></button>
        <p className="form-note muted small">
          <span id="qty-note">Leave the quantity empty, or 0, for any quantity: the answer is then the one next lot.</span>{" "}
          <span id="ship-note">{asOf.error ? "The date of the data could not be read; leave the ship date empty to use it." : "The ship date starts at the day of the data."}</span>
        </p>
      </form>
      <LoadError what="the parts" error={products.error} onRetry={products.reload} />
      {asOf.error && !shipDate && <LoadError quiet what="the date of the data" error={asOf.error} onRetry={asOf.reload} />}
      <div id="lot-result" aria-live="polite">
        <LoadError what="the next lot" error={error} onRetry={find} />
        {looking && <Loading text="Looking" />}
        <AnimatePresence mode="wait">
          {d && !looking && (
            <motion.div key={JSON.stringify(d.lot) + d.error + d.name} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ARRIVE}>
              <div className={"panel lot-pick" + (d.lot ? "" : " none")}>
                {d.lot ? (
                  <>
                    <p className="muted small">{d.name}: {readable(d.rule)}</p>
                    <p className="big">Ship lot {d.lot.lotNumber}</p>
                    <p>{num(d.lot.quantity)} units at {place(d.lot.location) ? <>{place(d.lot.location)} <span className="muted">(location {d.lot.location})</span></> : <>location {d.lot.location}</>},
                      expires {fullDay(d.lot.expires)}{d.lot.daysLeft != null && <> ({num(d.lot.daysLeft)} days after the ship date)</>}.{" "}
                      {num(d.shippableLots)} lots, {num(d.shippableQuantity)} units can ship.</p>
                  </>
                ) : (
                  <>
                    <p className="big">{d.error === "no stock" ? "No stock of this part" : d.error === "no shippable lot" ? "No lot can ship" : d.error ? d.error.charAt(0).toUpperCase() + d.error.slice(1) : "No lot"}</p>
                    <p className="muted">{d.name ? d.name + ": " : ""}{readable(d.rule)}{d.error === "no shippable lot" ? ". Every lot in stock was passed over; the reasons are below." : ""}</p>
                  </>
                )}
              </div>
              {d.pick && (
                <>
                  {d.pick.lots.length > 0 && <><h2>Lots to pick for {num(d.pick.requested)} units</h2>
                    <Table head={["Lot", "Expires", { label: "Take", num: true }]} rows={d.pick.lots.map((l) => [l.lotNumber, fullDay(l.expires), num(l.take)])}
                      foot={["Total", "", num(d.pick.lots.reduce((a, l) => a + l.take, 0))]} /></>}
                  {d.pick.short > 0 && <p className="error">{num(d.pick.short)} units short: not enough stock can ship.</p>}
                </>
              )}
              {groups.size > 0 && <h2>Lots passed over</h2>}
              {Array.from(groups.entries()).sort((a, b) => a[0] - b[0]).map(([k, g]) => (
                <div key={k} className="skip-group">
                  <h3>{g.title} <span className="badge">{g.lots.length}</span></h3>
                  <Table head={["Lot", { label: "Units", num: true }, "Expires", { label: "Days left at ship date", num: true }, "Location"]}
                    rows={g.lots.map((s) => [s.lotNumber, num(s.quantity), s.expires ? fullDay(s.expires) : "No date", s.daysLeft == null ? NDASH : num(s.daysLeft),
                      place(s.location) || "Location " + s.location])} />
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
