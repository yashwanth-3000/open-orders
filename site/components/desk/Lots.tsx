"use client";
// Lots: the in-stock lot of an item that ships next (first expiring first out), and why each lot that
// expires sooner was passed over. The answer comes from GET /lots/next/{item}.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type FormEvent } from "react";
import { OO, SCO_DATA, useDesk, useLoad } from "@/lib/desk";
import { MIDDOT, dayName, num } from "@/lib/format";
import { ARRIVE } from "@/lib/motion";
import { LoadError, Table } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { Loading, PageHead } from "./parts";

interface Lot { lotNumber: string; quantity: number; location: string; expires: string; daysLeft: number }
interface Answer {
  name?: string; rule?: string; error?: string; lot?: Lot; shippableLots?: number; shippableQuantity?: number;
  pick?: { requested: number; short: number; lots: { lotNumber: string; expires: string; take: number }[] };
  skipped?: (Lot & { reason: string })[];
}

export default function LotsView() {
  const { api, review } = useDesk();
  const products = useLoad(() => api<{ uid: string; name: string }[]>(SCO_DATA + "/products").then((p) => p.sort((a, b) => (a.uid < b.uid ? -1 : 1))));
  const [shipDate, setShipDate] = useState("");
  const [item, setItem] = useState("PART008");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { review().then((r) => setShipDate((d) => d || r.asOf)).catch(() => {}); }, [review]);

  async function find(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = ev.currentTarget, v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value;
    const qs = "?shipDate=" + encodeURIComponent(v("shipDate")) + "&minDays=" + encodeURIComponent(v("minDays")) + (v("quantity") ? "&quantity=" + encodeURIComponent(v("quantity")) : "");
    setLooking(true); setError(null);
    try {
      const r = await api<{ status: number; body: Answer }>(OO + "/lots/next/" + encodeURIComponent(v("item")) + qs, { allowError: true });
      setAnswer(r.body);
    } catch (e: any) { if (e.message !== "not signed in") setError("Could not load this: " + e.message); }
    finally { setLooking(false); }
  }

  const d = answer;
  return (
    <section id="view-lots" className="view">
      <PageHead title="Next lot to ship" lead="The in-stock lot of an item that ships next (first expiring first out), and why each lot that expires sooner was passed over." />
      <form id="lot-form" className="panel form-row" onSubmit={find}>
        <label>Item{" "}
          <select name="item" required value={item} onChange={(e) => setItem(e.target.value)}>
            {(products.data || []).map((x) => <option key={x.uid} value={x.uid}>{x.uid + " " + MIDDOT + " " + x.name}</option>)}
          </select>
        </label>
        <label>Ship date <input name="shipDate" type="date" required value={shipDate} onChange={(e) => setShipDate(e.target.value)} /></label>
        <label>Min days left <input name="minDays" type="number" min={0} max={999} defaultValue={21} required /></label>
        <label>Quantity <input name="quantity" type="number" min={0} placeholder="any" /></label>
        <button type="submit" className="primary" disabled={looking} aria-busy={looking || undefined}><RollText text="Find lot" /></button>
      </form>
      <div id="lot-result">
        <LoadError error={products.error || error} />
        {looking && <Loading text="Looking" />}
        <AnimatePresence mode="wait">
          {d && !looking && (
            <motion.div key={JSON.stringify(d.lot) + d.error} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={ARRIVE}>
              <div className={"panel lot-pick" + (d.lot ? "" : " none")}>
                {d.lot ? (
                  <>
                    <p className="muted small">{d.name}: {d.rule}</p>
                    <p className="big">Ship lot {d.lot.lotNumber}</p>
                    <p>{num(d.lot.quantity)} units at {d.lot.location}, expires {dayName(d.lot.expires)} ({num(d.lot.daysLeft)} days after the ship date).{" "}
                      {num(d.shippableLots)} lots, {num(d.shippableQuantity)} units can ship.</p>
                  </>
                ) : (
                  <>
                    <p className="big">{d.error ? d.error.charAt(0).toUpperCase() + d.error.slice(1) : "No lot"}</p>
                    <p className="muted">{d.name ? d.name + ": " : ""}{d.rule || ""}</p>
                  </>
                )}
              </div>
              {d.pick && (
                <>
                  {d.pick.lots.length > 0 && <><h3>Lots to pick for {num(d.pick.requested)} units</h3>
                    <Table head={["Lot", "Expires", { label: "Take", num: true }]} rows={d.pick.lots.map((l) => [l.lotNumber, dayName(l.expires), num(l.take)])} /></>}
                  {d.pick.short > 0 && <p className="error">{num(d.pick.short)} units short: not enough stock can ship.</p>}
                </>
              )}
              {d.skipped && d.skipped.length > 0 && (
                <>
                  <h3>Passed over because they expire sooner</h3>
                  <Table head={["Lot", { label: "Units", num: true }, "Expires", { label: "Days left", num: true }, "Why"]}
                    rows={d.skipped.map((s) => [s.lotNumber, num(s.quantity), dayName(s.expires), num(s.daysLeft), s.reason])} />
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
