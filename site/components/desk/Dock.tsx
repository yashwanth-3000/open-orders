"use client";
// Dock humidity: the receiving dock's humidity by hour from the weather forecast, the deliveries due in the
// window, and which of them would wait on a dock damper than a part on board can take.

import { motion } from "motion/react";
import { useState } from "react";
import { OO, SCO_DATA, useDesk, useLoad } from "@/lib/desk";
import { MIDDOT, NDASH, dayName, hourName, num, shortId } from "@/lib/format";
import { useWidth } from "@/lib/hooks";
import { EASE_OUT } from "@/lib/motion";
import type { Issue } from "@/lib/types";
import { Legend, LoadError, Table } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { Loading, PageHead, SecHead, TipBody } from "./parts";

interface Load { name: string; quantity: number; maxHumidity: number; aboveLimit: boolean; effect: string }
interface Delivery { eta: string; supplier: string; shipmentId: string; dockHumidity: number; atRisk: boolean; unitsAtRisk: number; safeFrom: string | null; load: Load[]; issue?: { status: string } }
interface Humidity {
  dock: { name: string; tempC: number }; from: string; to: string; source: string | null; rule: string;
  hourly: { hour: string; dock: number; outdoor: number | null; dewPointC: number | null }[];
  deliveries: Delivery[];
}

function Chart({ d }: { d: Humidity }) {
  const { showTip, hideTip } = useDesk();
  const [box, W] = useWidth<HTMLDivElement>(640);
  const hours = d.hourly;
  if (!hours.length) return <div className="chart" id="dock-chart"><p className="muted">No forecast yet.</p></div>;
  const H = 250, left = 40, bottom = 30, top = 12;
  const idx: Record<string, number> = {};
  hours.forEach((h, i) => { idx[h.hour] = i; });
  const x = (i: number) => left + ((W - left - 10) * i) / Math.max(1, hours.length - 1);
  const y = (v: number) => top + (H - top - bottom) * (1 - v / 100);
  const limits = Array.from(new Set(d.deliveries.flatMap((dl) => dl.load.map((l) => l.maxHumidity))));
  const strict = Math.min(...(limits.length ? limits : [100]));
  const path = (key: "dock" | "outdoor") => hours.map((h, i) => (h[key] == null ? null : x(i).toFixed(1) + "," + y(h[key] as number).toFixed(1))).filter(Boolean).join(" L");
  const byHour: Record<string, Delivery[]> = {};
  d.deliveries.forEach((dl) => { (byHour[dl.eta] = byHour[dl.eta] || []).push(dl); });
  // The two lines draw themselves along the hours; the delivery dots then pop in where they sit.
  const draw = { initial: { pathLength: 0 }, whileInView: { pathLength: 1 }, viewport: { once: true }, transition: { duration: 1.4, ease: EASE_OUT } };
  return (
    <div className="chart" id="dock-chart" ref={box}>
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label="Dock and outdoor humidity by hour, with deliveries">
          <defs>
            <linearGradient id="dock-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#fafafa" stopOpacity="0.14" />
              <stop offset="1" stopColor="#fafafa" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 20, 40, 60, 80, 100].map((t) => (
            <g key={t}><line className="gridline" x1={left} x2={W} y1={y(t)} y2={y(t)} /><text x={left - 6} y={y(t) + 4} textAnchor="end">{t}%</text></g>
          ))}
          {hours.map((h, i) => h.hour.slice(11, 13) === "00" && (
            <g key={h.hour}><line className="gridline" x1={x(i)} x2={x(i)} y1={top} y2={y(0)} /><text x={x(i) + 3} y={H - bottom + 14}>{dayName(h.hour)}</text></g>
          ))}
          <line className="ref" x1={left} x2={W} y1={y(strict)} y2={y(strict)} />
          <text className="ref-label" x={W - 4} y={y(strict) - 4} textAnchor="end">Strictest part limit {strict}%</text>
          {/* A soft fill under the dock line, as under Air's step chart; it fades in once the line is drawn. */}
          <motion.path d={"M" + x(0).toFixed(1) + "," + y(0).toFixed(1) + " L" + path("dock") + " L" + x(hours.length - 1).toFixed(1) + "," + y(0).toFixed(1) + " Z"}
            fill="url(#dock-fill)" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ duration: 0.8, delay: 0.8 }} />
          <motion.path d={"M" + path("outdoor")} fill="none" stroke="var(--zone-2)" strokeWidth={1.25} {...draw} />
          <motion.path d={"M" + path("dock")} fill="none" stroke="var(--accent)" strokeWidth={1.5} {...draw} />
          {Object.keys(byHour).map((eta) => {
            const list = byHour[eta], i = idx[eta];
            if (i == null) return null;
            const bad = list.filter((dl) => dl.atRisk);
            return (
              <motion.circle key={eta} className="eta" cx={x(i).toFixed(1)} cy={y(hours[i].dock).toFixed(1)} r={5 + Math.min(5, list.length)}
                fill={bad.length ? "var(--stop)" : "var(--keep)"} stroke="var(--bg)" strokeWidth={2}
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
                initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ type: "spring", bounce: 0.2, duration: 0.4, delay: 0.6 + (1.2 * i) / hours.length }}
                onMouseMove={(ev) => showTip(<TipBody title={hourName(list[0].eta)} rows={[
                  ["Deliveries due", String(list.length)], ["Dock on arrival", hours[i].dock + "%"], ["While they wait", "up to " + list[0].dockHumidity + "%"],
                  ...(bad.length ? [["At risk", bad.length + ": " + Array.from(new Set(bad.map((dl) => dl.supplier))).join(", ")] as [string, string]] : []),
                ]} />, ev)}
                onMouseLeave={hideTip} />
            );
          })}
          <line className="axis-line" x1={left} x2={W} y1={y(0)} y2={y(0)} />
        </svg>
      )}
    </div>
  );
}

export default function DockView() {
  const { api, flash } = useDesk();
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false);
  const { data: d, error } = useLoad(() => api<Humidity>(OO + "/humidity"), [again]);
  const issues = useLoad(() => api<Issue[]>(SCO_DATA + "/issues").then((all) => all.filter((i) => i.uid.startsWith("DAMPDOCK-"))), [again]);
  const risk = d ? d.deliveries.filter((x) => x.atRisk) : [];
  const byHour: Record<string, number> = {};
  d?.deliveries.forEach((dl) => { byHour[dl.eta] = (byHour[dl.eta] || 0) + 1; });

  async function refresh() {
    setBusy(true);
    try {
      await api(OO + "/humidity/refresh", { method: "POST" });
      flash("Forecast requested. The dock view reloads in a few seconds.");
      setTimeout(() => { setBusy(false); setAgain((v) => v + 1); }, 4000);
    } catch (e: any) { setBusy(false); if (e.message !== "not signed in") flash("Could not start the refresh: " + e.message, true); }
  }

  return (
    <section id="view-dock" className="view">
      <PageHead title="Receiving dock humidity" id="dock-intro"
        lead={d ? <>{d.dock.name}, kept at {num(d.dock.tempC)} °C. Forecast {hourName(d.from)} to {hourName(d.to)} {MIDDOT} source: {d.source || "none yet"}. {d.rule}.
          Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>, CC BY 4.0.</> : null} />
      <LoadError error={error} />
      {!d && !error && <Loading />}
      {d && (
        <div className="panel chart-panel">
          <div id="dock-legend"><Legend items={[{ label: "Dock humidity", color: "var(--accent)" }, { label: "Outdoor humidity", color: "var(--zone-2)" },
            { label: "Deliveries due, all safe", color: "var(--keep)", kind: "dot" }, { label: "Some at risk", color: "var(--stop)", kind: "dot" }, { label: "Lowest limit of a part on board", kind: "dash" }]} /></div>
          <Chart d={d} />
          <details className="table-view"><summary>Table view</summary><div id="dock-table">
            <Table head={["Hour", { label: "Dock", num: true }, { label: "Outdoor", num: true }, { label: "Dew point", num: true }, { label: "Deliveries due", num: true }]}
              rows={d.hourly.map((h) => [hourName(h.hour), num(h.dock) + "%", h.outdoor == null ? NDASH : num(h.outdoor) + "%", h.dewPointC == null ? NDASH : num(h.dewPointC, 1) + " °C", num(byHour[h.hour] || 0)])} />
          </div></details>
        </div>
      )}
      <SecHead title="Deliveries at risk" />
      <div id="dock-risk">
        {!d && !error && <Loading />}
        {d && (
          <>
            <p className="muted small">{risk.length} of {d.deliveries.length} deliveries due in the window are at risk.</p>
            <Table empty="No delivery in the forecast window would wait on a damp dock."
              head={["Due", "Supplier", { label: "Dock peak", num: true }, "Parts over their limit", { label: "Units at risk", num: true }, "Receive from", "SCO Issue"]}
              rows={risk.map((x) => [hourName(x.eta), <>{x.supplier}<span className="sub">{shortId(x.shipmentId)}</span></>, num(x.dockHumidity) + "%",
                <>{x.load.filter((l) => l.aboveLimit).map((l) => <span key={l.name}>{l.name} ({num(l.quantity)}, limit {l.maxHumidity}%)<span className="sub">{l.effect}</span></span>)}</>,
                num(x.unitsAtRisk), x.safeFrom ? hourName(x.safeFrom) : "No safe hour in the forecast",
                x.issue ? <span className={"badge " + (x.issue.status === "open" ? "open" : "")}>{x.issue.status}</span> : NDASH])} />
          </>
        )}
      </div>
      <SecHead title="Dock Issues in SCO" />
      <div id="dock-issues">
        <LoadError error={issues.error} />
        {!issues.data && !issues.error && <Loading />}
        {issues.data && (
          <Table empty="No dock Issues." head={["Issue", "Status", "What", { label: "Severity", num: true }, "Note"]}
            rows={issues.data.map((i) => [shortId(i.uid.slice(9)), <span key="b" className={"badge " + (i.status === "open" ? "open" : "")}>{i.status}</span>, i.description, String(i.severity), i.resolutionNote || ""])} />
        )}
      </div>
      <p className="more"><button id="dock-refresh" disabled={busy} aria-busy={busy || undefined} onClick={refresh}><RollText text="Fetch the forecast now" /></button></p>
    </section>
  );
}
