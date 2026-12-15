"use client";
// Review: the number not needed, every open line as a square, the five decisions, SCO's KPIs, the open
// value per supplier, and the lines themselves with filters. review#Stop opens it filtered to Stop.

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SCO_BI, useDesk, useLoad } from "@/lib/desk";
import { MIDDOT, RSQUO, dayName, num, shortId, shortName, sum, usd } from "@/lib/format";
import { useWidth } from "@/lib/hooks";
import { SPRING } from "@/lib/motion";
import { COLOUR, DECISIONS, MEANING, type Decision, type KpiDef, type KpiValue, type Line, type Review } from "@/lib/types";
import { Count } from "@/components/Count";
import { Arrow, Dec, Legend, LoadError, Table } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { Loading, SecHead, TipBody } from "./parts";

const KPIS = ["InboundNotNeeded", "SupplierOnTimeDelivery", "DeliveriesArrivingDamp", "DockHumidityAtArrival",
  "ExpiringInventoryShare", "OrdersPastDue", "OrdersLateForChristmas", "RevenueByBasket"];
const KPI_UNITS: Record<string, string> = { InboundNotNeeded: "usd", RevenueByBasket: "usd", DockHumidityAtArrival: "pct" };

export const lineNo = (l: Line) => shortId(l.purchaseOrderId) + " / " + l.purchaseOrderLineId.slice(l.purchaseOrderId.length + 1);

export function lineAction(l: Line): string {
  switch (l.decision) {
    case "Keep": return "Keep all " + num(l.openQty);
    case "Reduce": return "Cut to " + num(l.keepQty) + " of " + num(l.openQty);
    case "Stop": return "Cancel " + num(l.openQty) + " " + shortName(l.name);
    case "Switch": return "Order " + num(l.switchQty) + " " + shortName(l.switchName) + " instead";
    default: return "Ask to hold " + num(l.openQty - l.usedQty);
  }
}

// SCO rounds a percentage KPI's value; the status is judged on the exact share when SCO gives the numerator
// and denominator, so 89.5% is not called "On target" against a 90% threshold.
export function kpiExact(v: KpiValue): number {
  const d = v.details;
  return d && Number(d.baseValue) > 0 ? (100 * Number(d.rawValue)) / Number(d.baseValue) : v.value;
}
export function kpiStatus(def: KpiDef, value: number | null) {
  const watch = Number(def.watchingThreshold), warn = Number(def.warningThreshold);
  if (value == null || watch === warn) return { cls: "none", text: "No threshold" };
  const higher = watch > warn;
  const ok = higher ? value >= watch : value < watch;
  const watching = higher ? value >= warn : value < warn;
  return ok ? { cls: "ok", text: "On target" } : watching ? { cls: "watch", text: "Watch" } : { cls: "warn", text: "Act" };
}

function Kpi({ name }: { name: string }) {
  const { api } = useDesk();
  const { data, error } = useLoad(() => Promise.all([api<KpiDef>(SCO_BI + "/kpi/definitions/" + name), api<{ values: KpiValue[] }>(SCO_BI + "/kpi/values/" + name)]), [name]);
  if (error) return <div className="kpi"><div className="label">{name}</div><p className="error small">{error}</p></div>;
  if (!data) return <div className="kpi kpi-wait"><div className="label">&nbsp;</div></div>;
  const [def, vals] = data, v = vals.values?.[0] || ({} as KpiValue);
  const pct = def.deepseeKpiSpec?.valueType === "percentage";
  const st = kpiStatus(def, pct ? kpiExact(v) : v.value);
  const fmt = (x: number) => (KPI_UNITS[name] === "usd" ? usd(x) : num(x) + (pct || KPI_UNITS[name] === "pct" ? "%" : ""));
  return (
    <div className="kpi" title={def.description}>
      <div className="label">{def.label}</div>
      <div className="value">{v.value == null ? "–" : <Count value={v.value} format={fmt} duration={1} />}</div>
      <span className={"status " + st.cls}><i />{st.text}</span>
      {pct && v.details && <span className="detail">{num(v.details.rawValue)} of {num(v.details.baseValue)}</span>}
    </div>
  );
}

// Every open line as one square, in the order a buyer works through the decisions.
function Matrix({ r, focus, onPick }: { r: Review; focus: Decision | null; onPick: (d: Decision) => void }) {
  const { showTip, hideTip } = useDesk();
  const ordered = useMemo(() => r.lines.slice().sort((a, b) => DECISIONS.indexOf(a.decision) - DECISIONS.indexOf(b.decision) || b.openValue - a.openValue), [r]);
  const s = r.summary;
  return (
    <div className="hero-matrix">
      <div className="matrix-dots in" id="hero-matrix" role="img" data-focus={focus || undefined}
        aria-label={num(ordered.length) + " open lines: " + DECISIONS.map((d) => num(s.decisions[d] || 0) + " to " + d.toLowerCase()).join(", ")}
        onMouseLeave={hideTip}>
        {ordered.map((l, i) => (
          <i key={l.purchaseOrderLineId} className={"dec-" + l.decision} style={{ ["--k" as string]: i }}
            onMouseMove={(ev) => showTip(<TipBody title={l.name} rows={[["Supplier", l.supplier], ["Order / line", lineNo(l)], ["Decision", <Dec key="d" d={l.decision} />], ["Still to come", usd(l.openValue)]]} />, ev)}
            onClick={() => { hideTip(); onPick(l.decision); }} />
        ))}
      </div>
      <p className="matrix-key" id="matrix-key">
        <span>One square per open line</span>
        {DECISIONS.map((d) => <span key={d} className={"dec-" + d}><i />{d} <b>{num(s.decisions[d] || 0)}</b></span>)}
      </p>
    </div>
  );
}

function SupplierStack({ r, onPick }: { r: Review; onPick: (d: Decision, supplier: string) => void }) {
  const { showTip, hideTip } = useDesk();
  const [box, W] = useWidth<HTMLDivElement>(300);
  const rows = r.suppliers.map((s) => {
    const by: Partial<Record<Decision, number>> = {};
    r.lines.forEach((l) => { if (l.supplierId === s.supplierId) by[l.decision] = (by[l.decision] || 0) + l.openValue; });
    return { id: s.supplierId, name: s.supplier, by, total: s.openValue, unneeded: s.unneededValue };
  });
  const narrow = W < 600, left = narrow ? 0 : 190, rowH = narrow ? 46 : 34, barH = 20, right = narrow ? 56 : 70;
  const max = Math.max(1, ...rows.map((x) => x.total)), step = max > 100000 ? 25000 : 10000, H = rows.length * rowH + 26;
  const x = (v: number) => left + ((W - left - right) * v) / max;
  const ticks: number[] = [];
  for (let t = 0; t <= max; t += step) ticks.push(t);
  return (
    <div className="panel chart-panel">
      <Legend items={DECISIONS.map((d) => ({ label: d, color: COLOUR[d] }))} />
      <div className="chart" id="supplier-stack" ref={box}>
        {W > 0 && (
          <motion.svg width={W} height={H} role="img" aria-label="Open value by decision per supplier"
            initial={{ clipPath: "inset(0 100% 0 0)" }} whileInView={{ clipPath: "inset(0 0% 0 0)" }} viewport={{ once: true }}
            transition={{ duration: 1.2, ease: [0.23, 1, 0.32, 1] }}>
            {ticks.map((t) => (
              <g key={t}>
                <line className="gridline" x1={x(t)} x2={x(t)} y1={0} y2={H - 20} />
                <text x={x(t)} y={H - 6} textAnchor={t === 0 && narrow ? "start" : "middle"}>{"$" + (t ? t / 1000 + "k" : "0")}</text>
              </g>
            ))}
            {rows.map((row, i) => {
              const y = 4 + i * rowH + (narrow ? 18 : 6);
              let at = 0;
              return (
                <g key={row.id}>
                  {narrow ? <text className="name" x={0} y={y - 5}>{row.name}</text>
                    : <text className="name" x={left - 8} y={y + 14} textAnchor="end">{row.name}</text>}
                  {DECISIONS.map((d) => {
                    const v = row.by[d] || 0;
                    if (!v) return null;
                    const x0 = x(at);
                    at += v;
                    const n = r.lines.filter((l) => l.supplierId === row.id && l.decision === d).length;
                    return (
                      <rect key={d} className="seg" x={x0.toFixed(1)} y={y} width={Math.max(1, x(at) - x0 - 2).toFixed(1)} height={barH} rx={2} fill={COLOUR[d]}
                        onMouseMove={(ev) => showTip(<TipBody title={row.name} rows={[[d, usd(v)], ["Lines", String(n)]]} />, ev)} onMouseLeave={hideTip}
                        onClick={() => { hideTip(); onPick(d, row.id); }} />
                    );
                  })}
                  <text className="value-label" x={x(at) + 4} y={y + 14}>{"$" + num(at / 1000)}k</text>
                </g>
              );
            })}
          </motion.svg>
        )}
      </div>
      <details className="table-view"><summary>Table view</summary>
        <Table head={["Supplier", ...DECISIONS.map((d) => ({ label: d, num: true })), { label: "Open value", num: true }, { label: "Not needed", num: true }]}
          rows={rows.map((row) => [row.name, ...DECISIONS.map((d) => usd(row.by[d] || 0)), usd(row.total), usd(row.unneeded)])} />
      </details>
    </div>
  );
}

function Lines({ r, decision, setDecision, supplier, setSupplier }: {
  r: Review; decision: string; setDecision: (d: string) => void; supplier: string; setSupplier: (s: string) => void;
}) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(25);
  useEffect(() => setLimit(25), [decision, supplier, q]);
  const bySupplier = r.lines.filter((l) => !supplier || l.supplierId === supplier);
  const counts: Record<string, number> = { All: bySupplier.length };
  bySupplier.forEach((l) => { counts[l.decision] = (counts[l.decision] || 0) + 1; });
  const query = q.trim().toLowerCase();
  const list = bySupplier.filter((l) => (decision === "All" || l.decision === decision) &&
    (!query || (l.name + " " + l.productId + " " + l.purchaseOrderId + " " + (l.switchName || "")).toLowerCase().includes(query)));
  const shown = list.reduce((a, l) => a + l.openValue, 0);
  return (
    <>
      <div className="filters">
        <div className="chips" id="decision-chips" role="group" aria-label="Decision">
          {["All", ...DECISIONS].map((d) => (
            <button key={d} type="button" data-d={d} aria-pressed={decision === d} onClick={() => setDecision(d)}>
              {decision === d && <motion.span layoutId="chip-ink" className="chip-ink" transition={SPRING} />}
              <span className="chip-label">{d === "All" ? "All" : <Dec d={d} />} ({num(counts[d] || 0)})</span>
            </button>
          ))}
        </div>
        <label className="inline">Supplier{" "}
          <select id="supplier-filter" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">All suppliers</option>
            {r.suppliers.slice().sort((a, b) => (a.supplier < b.supplier ? -1 : 1)).map((x) => <option key={x.supplierId} value={x.supplierId}>{x.supplier}</option>)}
          </select>
        </label>
        <input id="line-search" type="search" placeholder="Part or order" aria-label="Filter by part or order" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div id="lines">
        <p className="muted small">{num(list.length)} lines, {usd(shown)} still to come.</p>
        <Table empty="No lines match."
          head={[{ label: "Order / line", cls: "nowrap" }, "Supplier", "Part", { label: "Due", cls: "nowrap" }, { label: "Open qty", num: true }, { label: "Open value", num: true },
            { label: "Not needed", num: true }, "Decision", { label: "What to do", cls: "reason" }]}
          rows={list.slice(0, limit).map((l) => [
            lineNo(l), l.supplier, l.name,
            <>{dayName(l.requestedDelivery)}<span className="sub">ships {dayName(l.requestShipDate, false)}</span></>,
            num(l.openQty), usd(l.openValue), usd(l.unneededValue), <Dec d={l.decision} />,
            <><b>{lineAction(l)}</b>
              {l.decision === "Switch" && <span className="sub">{num(l.noticeDays)} days{RSQUO} notice {MIDDOT} at worst arrives {dayName(l.worstArrival, false)}</span>}
              <span className="sub">{l.reason}</span></>,
          ])} />
        {list.length > limit && (
          <p className="more"><button type="button" id="more-lines" onClick={() => setLimit(limit + 50)}>
            <RollText text={"Show " + num(Math.min(50, list.length - limit)) + " more of " + num(list.length - limit)} />
          </button></p>
        )}
      </div>
    </>
  );
}

export default function ReviewView() {
  const { review } = useDesk();
  const { data: r, error } = useLoad(review);
  const [decision, setDecision] = useState("All");
  const [supplier, setSupplier] = useState("");
  const [focus, setFocus] = useState<Decision | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const jump = useRef(false);

  // review#Stop (or another decision) opens the review with its lines already filtered to that decision.
  useEffect(() => {
    const read = () => {
      const asked = decodeURIComponent(location.hash.slice(1));
      if ((DECISIONS as readonly string[]).includes(asked)) { setDecision(asked); setSupplier(""); jump.current = true; }
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    if (r && jump.current) { jump.current = false; requestAnimationFrame(() => title.current?.scrollIntoView({ block: "start" })); }
  }, [r, decision]);

  function showLines(d: string, s: string) {
    setDecision(d); setSupplier(s);
    title.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const s = r?.summary;
  const unneeded = r ? sum(r.lines, "unneededValue") : 0, open = r ? sum(r.lines, "openValue") : 0;
  return (
    <section id="view-review" className="view">
      <LoadError error={error} />
      <div className="hero">
        <div className="hero-figure">
          <h2 className="pill"><b>Review</b><span>Open purchase orders</span></h2>
          {r ? <Count id="hero-number" className="hero-number" value={Math.round(unneeded)} format={usd} duration={1.4} /> : <span className="hero-number" id="hero-number" />}
          <p className="hero-text" id="hero-text">
            {r && s && <><b>of the value still to come on open purchase orders is not needed by {dayName(r.horizon, false)}.</b> Stop {num(s.decisions.Stop)} lines
              worth {usd(s.stopValue)}, and switch {num(s.decisions.Switch)} others to the parts that run short.</>}
          </p>
          <div className="hero-actions">
            <button type="button" className="primary big" id="hero-stop" onClick={() => showLines("Stop", "")}><RollText text="See what to stop" /></button>
            <Link className="button big" href="/calls"><RollText text={"The buyer" + RSQUO + "s calls"} /></Link>
          </div>
        </div>
        {r ? <Matrix r={r} focus={focus} onPick={(d) => showLines(d, "")} /> : <div className="hero-matrix"><div className="matrix-dots" /></div>}
      </div>
      <div className="hero-side" id="hero-side">
        {r && s && ([
          ["Open purchase order lines", r.lines.length, num],
          ["Value still to come", open, usd],
          ["Not needed by " + dayName(r.horizon, false), unneeded, usd],
          ["To stop", s.stopValue, usd],
          ["Shortage units left uncovered", s.uncoveredUnits, num],
          ["Write-off avoided with substitutes", s.substitutes.savedValue, usd],
        ] as [string, number, (v: number) => string][]).map(([label, v, f]) => (
          <div key={label} className="row">
            <span>{label}</span><b><Count value={Math.round(v)} format={f} duration={1} /></b>
          </div>
        ))}
      </div>

      <SecHead title="One decision per line" lead="Every open line gets one of five. Pick a decision to list its lines." />
      <div className="decision-strip" id="decision-strip">
        {r && s && DECISIONS.map((d) => (
          <button key={d} type="button" className={"decision-tile dec-" + d} data-d={d} aria-pressed={decision === d}
            onClick={() => showLines(d, "")} onMouseEnter={() => setFocus(d)} onFocus={() => setFocus(d)} onMouseLeave={() => setFocus(null)} onBlur={() => setFocus(null)}>
            <span className="name">{d}</span>
            <span className="value"><Count value={Math.round(s.valueByDecision[d] || 0)} format={usd} inView /></span>
            <span className="count">{num(s.decisions[d] || 0)} lines</span>
            <span className="meaning">{MEANING[d]}</span>
            <span className="go"><RollText text="Show lines" /><Arrow /></span>
          </button>
        ))}
      </div>

      <SecHead title="SCO KPIs" lead={<>Read live from SCO&apos;s KPI API (<code>/api/SC/scbi/v1/kpi/values</code>). The status follows each KPI&apos;s own watching and warning thresholds.</>} />
      <div className="kpis" id="kpis">{KPIS.map((k) => <Kpi key={k} name={k} />)}</div>

      <SecHead title="Open value by decision, per supplier" lead="Value still to come on each supplier's open lines, split by what to do with it. Click a segment to list those lines below." />
      {r ? <SupplierStack r={r} onPick={showLines} /> : !error && <Loading />}

      <SecHead title="Purchase order lines" id="lines-title" hRef={title} />
      {r && <Lines r={r} decision={decision} setDecision={setDecision} supplier={supplier} setSupplier={setSupplier} />}
    </section>
  );
}

