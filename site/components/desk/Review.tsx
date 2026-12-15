"use client";
// Review: the number not needed, every open line as a square, the five decisions, SCO's KPIs, the open
// value per supplier, and the lines themselves with filters. review#Stop opens it filtered to Stop.

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { OO, useDesk, useLoad } from "@/lib/desk";
import { MIDDOT, RSQUO, dayName, num, shortId, shortName, sum, usd } from "@/lib/format";
import { useWidth } from "@/lib/hooks";
import { SPRING } from "@/lib/motion";
import { COLOUR, DECISIONS, MEANING, type Decision, type KpiDef, type KpiValue, type Line, type Review } from "@/lib/types";
import { Count } from "@/components/Count";
import { Arrow, Dec, Legend, LoadError, Table } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { DrawIn, Loading, SecHead, TipBody, useTip } from "./parts";

// The KPIs the desk shows, read through Open Orders' own KPI endpoint (GET /api/openorders/v1/kpi/{name}).
// The names are here too, so a KPI that does not load is still called by its name, not its id.
type Unit = "usd" | "pct" | "rh" | "count";
export const KPIS: { name: string; label: string; unit: Unit; of?: (raw: number, base: number) => string }[] = [
  { name: "InboundNotNeeded", label: "Inbound value not needed by 31 Jan", unit: "usd" },
  { name: "SupplierOnTimeDelivery", label: "Supplier on-time delivery", unit: "pct", of: (a, b) => num(a) + " of " + num(b) + " shipments on time" },
  { name: "DeliveriesArrivingDamp", label: "Deliveries due on a damp dock", unit: "count" },
  { name: "DockHumidityAtArrival", label: "Dock humidity when deliveries arrive", unit: "rh" },
  { name: "ExpiringInventoryShare", label: "Inventory value expired or expiring within 21 days", unit: "pct", of: (a, b) => usd(a) + " of " + usd(b) + " stock value" },
  { name: "OrdersPastDue", label: "Open sales orders past their committed ship date", unit: "count" },
  { name: "OrdersLateForChristmas", label: "Open orders wanted by Christmas but promised after it", unit: "count" },
  { name: "RevenueByBasket", label: "Revenue by gift basket", unit: "usd" },
];
export interface KpiAnswer { definition: KpiDef; values: KpiValue[] }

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

/** The exact share behind a percentage KPI, when SCO gives the numerator and denominator. SCO's own value
 *  is that share rounded to a whole percent, and the status follows SCO's value, as the IRIS BI dashboard does. */
export function kpiExact(v: KpiValue): number | null {
  const d = v.details;
  return d && Number(d.baseValue) > 0 ? (100 * Number(d.rawValue)) / Number(d.baseValue) : null;
}
export function kpiStatus(def: KpiDef, value: number | null) {
  const watch = Number(def.watchingThreshold), warn = Number(def.warningThreshold);
  if (value == null || watch === warn) return { cls: "none", text: "No threshold" };
  const higher = watch > warn;
  const ok = higher ? value >= watch : value < watch;
  const watching = higher ? value >= warn : value < warn;
  return ok ? { cls: "ok", text: "On target" } : watching ? { cls: "watch", text: "Watch" } : { cls: "warn", text: "Act" };
}
/** "Exactly 89.5%" when SCO's whole percent differs from the exact share. */
export function exactNote(v: KpiValue): string {
  const e = kpiExact(v);
  if (e == null) return "";
  const r = Math.round(e * 10) / 10;
  return Math.abs(r - v.value) >= 0.05 ? "exactly " + num(r, r % 1 ? 1 : 0) + "%" : "";
}

function Kpi({ k, answer }: { k: (typeof KPIS)[number]; answer: KpiAnswer | null }) {
  if (!answer) {
    return <div className="kpi kpi-missing"><div className="label">{k.label}</div><div className="value">&ndash;</div><span className="status none"><i />Not loaded</span></div>;
  }
  const def = answer.definition, v = answer.values?.[0] || ({} as KpiValue);
  const st = kpiStatus(def, v.value ?? null);
  const fmt = (x: number) => (k.unit === "usd" ? usd(x) : num(x) + (k.unit === "pct" || k.unit === "rh" ? "%" : ""));
  const exact = exactNote(v);
  const of = k.of && v.details ? k.of(Number(v.details.rawValue), Number(v.details.baseValue)) : "";
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const detail = (of ? cap(of) + (exact ? ", " + exact : "") + "." : exact ? cap(exact) + "." : "") + (exact ? " SCO rounds to a whole percent." : "");
  const unitWord = k.unit === "rh" ? " relative humidity" : "";
  return (
    <div className="kpi" title={def.description}>
      <div className="label">{def.label || k.label}</div>
      <div className="value" aria-label={v.value == null ? "No value" : fmt(v.value) + unitWord}>{v.value == null ? "–" : <Count value={v.value} format={fmt} duration={1} />}</div>
      <span className={"status " + st.cls}><i />{st.text}</span>
      {(detail || unitWord) && <span className="detail">{unitWord ? "Relative humidity at its peak." : detail}</span>}
    </div>
  );
}

function Kpis() {
  const { api } = useDesk();
  const { data, error, loading, reload } = useLoad(async () => {
    const all = await Promise.allSettled(KPIS.map((k) => api<KpiAnswer>(OO + "/kpi/" + k.name)));
    if (all.every((x) => x.status === "rejected")) throw (all[0] as PromiseRejectedResult).reason;
    return all.map((x) => (x.status === "fulfilled" ? x.value : null));
  });
  const missing = data ? KPIS.filter((_, i) => !data[i]).map((k) => k.label) : [];
  return (
    <>
      {error && <LoadError what="SCO's KPIs" error={error} onRetry={reload} />}
      {missing.length > 0 && <LoadError what={missing.length === 1 ? "one KPI (" + missing[0] + ")" : missing.length + " KPIs"} error="SCO did not answer for it." onRetry={reload} />}
      {(data || !error) && (
        <div className="kpis" id="kpis" aria-busy={loading && !data ? true : undefined}>
          {data && KPIS.map((k, i) => <Kpi key={k.name} k={k} answer={data[i]} />)}
        </div>
      )}
    </>
  );
}

// Every open line as one square, in the order a buyer works through the decisions. A square shows its line on
// hover; the keyboard way to the same lines is the decision buttons under it and the table of lines below.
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
      <div className="matrix-key" id="matrix-key" role="group" aria-label="List the lines of one decision">
        <span>One square per open line</span>
        {DECISIONS.map((d) => (
          <button key={d} type="button" className={"dec-" + d} onClick={() => onPick(d)} aria-label={"List the " + num(s.decisions[d] || 0) + " lines to " + d.toLowerCase()}>
            <i />{d} <b>{num(s.decisions[d] || 0)}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

function SupplierStack({ r, onPick }: { r: Review; onPick: (d: Decision, supplier: string) => void }) {
  const tipFor = useTip();
  const [box, W] = useWidth<HTMLDivElement>(200);
  const rows = r.suppliers.map((s) => {
    const by: Partial<Record<Decision, number>> = {}, n: Partial<Record<Decision, number>> = {};
    r.lines.forEach((l) => { if (l.supplierId === s.supplierId) { by[l.decision] = (by[l.decision] || 0) + l.openValue; n[l.decision] = (n[l.decision] || 0) + 1; } });
    return { id: s.supplierId, name: s.supplier, by, n, total: s.openValue, unneeded: s.unneededValue };
  }).sort((a, b) => b.total - a.total);
  const narrow = W < 600, left = narrow ? 0 : 190, rowH = narrow ? 46 : 34, barH = 20, right = narrow ? 64 : 76;
  const max = Math.max(1, ...rows.map((x) => x.total)), step = max > 100000 ? (narrow ? 50000 : 25000) : 10000, H = rows.length * rowH + 26;
  const x = (v: number) => left + ((W - left - right) * v) / max;
  const ticks: number[] = [];
  for (let t = 0; t <= max; t += step) ticks.push(t);
  return (
    <div className="panel chart-panel">
      <Legend items={DECISIONS.map((d) => ({ label: d, color: COLOUR[d] }))} />
      <div className="chart" id="supplier-stack" ref={box}>
        {W > 0 && (
          <DrawIn width={W} height={H} label="Open value by decision per supplier, largest first">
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
                    const n = row.n[d] || 0;
                    return (
                      <rect key={d} className="seg" x={x0.toFixed(1)} y={y} width={Math.max(1, x(at) - x0 - 2).toFixed(1)} height={barH} rx={2} fill={COLOUR[d]}
                        {...tipFor(<TipBody title={row.name} rows={[[d, usd(v)], ["Lines", String(n)], ["", "Click to list them"]]} />,
                          row.name + ", " + d + ": " + usd(v) + " on " + n + " line" + (n === 1 ? "" : "s") + ". List these lines.", () => onPick(d, row.id))} />
                    );
                  })}
                  <text className="value-label" x={x(at) + 4} y={y + 14}>{"$" + num(at / 1000)}k</text>
                </g>
              );
            })}
          </DrawIn>
        )}
      </div>
      <details className="table-view"><summary>Table view</summary>
        <Table head={["Supplier", ...DECISIONS.map((d) => ({ label: d, num: true })), { label: "Open value", num: true }, { label: "Not needed", num: true }]}
          rows={rows.map((row) => [row.name, ...DECISIONS.map((d) => row.by[d]
            ? <button key={d} type="button" className="cell-link" onClick={() => onPick(d, row.id)}
                aria-label={row.name + ", " + d + ": " + usd(row.by[d] || 0) + " on " + (row.n[d] || 0) + " lines. List these lines."}>
                {usd(row.by[d] || 0)}<span className="sub">{row.n[d]} line{row.n[d] === 1 ? "" : "s"}</span></button>
            : usd(0)), usd(row.total), usd(row.unneeded)])}
          foot={["Total", ...DECISIONS.map((d) => usd(r.summary.valueByDecision[d] || 0)), usd(sum(r.lines, "openValue")), usd(sum(r.lines, "unneededValue"))]} />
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
    (!query || (l.name + " " + l.productId + " " + l.purchaseOrderId + " " + l.purchaseOrderLineId + " " + l.supplier + " " + (l.switchName || "")).toLowerCase().includes(query)));
  const left = list.length - limit;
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
        <input id="line-search" type="search" placeholder="Part, order or supplier" aria-label="Filter by part, order or supplier" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div id="lines">
        <p className="muted small" role="status">{num(list.length)} line{list.length === 1 ? "" : "s"}, {usd(shown)} still to come.</p>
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
            <RollText text={left <= 50 ? (left === 1 ? "Show the last line" : "Show the last " + num(left) + " lines") : "Show 50 more (" + num(left) + " not shown)"} />
          </button></p>
        )}
      </div>
    </>
  );
}

export default function ReviewView() {
  const { review } = useDesk();
  const { data: r, error, loading, reload } = useLoad(review);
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
    title.current?.focus({ preventScroll: true });
  }

  const s = r?.summary;
  const failed = !r && !!error;
  const waiting = !r && !error;
  const unneeded = r ? sum(r.lines, "unneededValue") : 0, open = r ? sum(r.lines, "openValue") : 0;
  return (
    <section id="view-review" className="view">
      <div className="hero">
        <div className="hero-figure">
          <h1 className="pill" aria-label="Review of open purchase orders"><b aria-hidden="true">Review</b><span aria-hidden="true">Open purchase orders</span></h1>
          {r ? <Count id="hero-number" className="hero-number" value={Math.round(unneeded)} format={usd} duration={1.4} />
            : waiting ? <span className="hero-number" id="hero-number" aria-hidden="true" /> : null}
          {failed && <LoadError what="the review" error={error} onRetry={reload} />}
          {r && loading && <Loading text="Reading the review again" />}
          <p className="hero-text" id="hero-text">
            {r && s && <><b>of the value still to come on open purchase orders is not needed by {dayName(r.horizon, false)}.</b> Stop {num(s.decisions.Stop)} lines
              worth {usd(s.stopValue)}, and switch {num(s.decisions.Switch)} others to the parts that run short.</>}
          </p>
          <div className="hero-actions">
            <button type="button" className="primary big" id="hero-stop" disabled={!r} onClick={() => showLines("Stop", "")}><RollText text="See what to stop" /></button>
            <Link className="button big" href="/calls"><RollText text={"The buyer" + RSQUO + "s calls"} /></Link>
          </div>
        </div>
        {r ? <Matrix r={r} focus={focus} onPick={(d) => showLines(d, "")} />
          : <div className="hero-matrix">{waiting ? <div className="matrix-dots" aria-hidden="true" /> : <p className="muted">The squares appear once the review loads.</p>}</div>}
      </div>
      <div className={"hero-side" + (failed ? " failed" : "")} id="hero-side">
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
      {failed && <div className="sec-error"><LoadError quiet error={"The decisions are not shown: " + error} onRetry={reload} /></div>}
      <div className={"decision-strip" + (failed ? " failed" : "")} id="decision-strip">
        {r && s && DECISIONS.map((d) => (
          <button key={d} type="button" className={"decision-tile dec-" + d} data-d={d} aria-pressed={decision === d}
            aria-label={d + ": " + usd(Math.round(s.valueByDecision[d] || 0)) + " on " + num(s.decisions[d] || 0) + " lines. " + MEANING[d] + " Show these lines."}
            onClick={() => showLines(d, "")} onMouseEnter={() => setFocus(d)} onFocus={() => setFocus(d)} onMouseLeave={() => setFocus(null)} onBlur={() => setFocus(null)}>
            <span className="name">{d}</span>
            <span className="value"><Count value={Math.round(s.valueByDecision[d] || 0)} format={usd} inView /></span>
            <span className="count">{num(s.decisions[d] || 0)} lines</span>
            <span className="meaning">{MEANING[d]}</span>
            <span className="go"><RollText text="Show lines" /><Arrow /></span>
          </button>
        ))}
      </div>

      <SecHead title="SCO KPIs" lead={<>Read live from SCO&apos;s KPI engine through <code>/api/openorders/v1/kpi/&#123;name&#125;</code>. The status follows each KPI&apos;s own watching and warning thresholds, applied to SCO&apos;s value, as on the IRIS BI dashboard.</>} />
      <Kpis />

      <SecHead title="Open value by decision, per supplier" lead="Value still to come on each supplier's open lines, split by what to do with it, largest supplier first. Click or press Enter on a segment to list those lines below; the table view lists the same." />
      {r ? <SupplierStack r={r} onPick={showLines} /> : failed ? <LoadError quiet error={"The chart is not shown: " + error} onRetry={reload} /> : <Loading />}

      <SecHead title="Purchase order lines" id="lines-title" hRef={title} />
      {r ? <Lines r={r} decision={decision} setDecision={setDecision} supplier={supplier} setSupplier={setSupplier} />
        : failed ? <LoadError quiet error={"The lines are not shown: " + error} onRetry={reload} /> : <Loading />}
    </section>
  );
}
