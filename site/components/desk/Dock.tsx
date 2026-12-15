"use client";
// Dock humidity: the receiving dock's humidity by hour from the weather forecast, the deliveries due in the
// window, and which of them would wait on a dock damper than a part on board can take.

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ApiError, OO, SCO_DATA, isSignedOut, useDesk, useLoad } from "@/lib/desk";
import { MIDDOT, NDASH, dayName, hourName, num, shortId } from "@/lib/format";
import { useReducedMotion, useWidth } from "@/lib/hooks";
import { EASE_OUT } from "@/lib/motion";
import type { Issue } from "@/lib/types";
import { Legend, LoadError, Refresh, Table } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { Loading, PageHead, SecHead, TipBody, tipText, useTip } from "./parts";

interface Load { name: string; quantity: number; maxHumidity: number; aboveLimit: boolean; effect: string }
interface Delivery { eta: string; supplier: string; shipmentId: string; dockHumidity: number; atRisk: boolean; unitsAtRisk: number; safeFrom: string | null; load: Load[]; issue?: { status: string } }
interface Humidity {
  dock: { name: string; tempC: number }; from: string; to: string; source: string | null; rule: string; receivedAt?: string | null;
  hourly: { hour: string; dock: number; outdoor: number | null; dewPointC: number | null }[];
  deliveries: Delivery[];
}

// The forecast and the deliveries are for the dock in Harrisburg, PA: every hour on this page is Eastern time.
const et = (s: string | null | undefined) => (s ? hourName(s) + " ET" : NDASH);

function Chart({ d }: { d: Humidity }) {
  const tipFor = useTip();
  const reduced = useReducedMotion();
  const [box, W] = useWidth<HTMLDivElement>(240);
  const hours = d.hourly;
  if (!hours.length) return <div className="chart" id="dock-chart"><p className="muted">No forecast yet.</p></div>;
  const narrow = W < 560;
  const H = narrow ? 220 : 250, left = narrow ? 34 : 40, right = 10, bottom = 30, top = 26;
  const idx: Record<string, number> = {};
  hours.forEach((h, i) => { idx[h.hour] = i; });
  const x = (i: number) => left + ((W - left - right) * i) / Math.max(1, hours.length - 1);
  const y = (v: number) => top + (H - top - bottom) * (1 - v / 100);
  const strict = strictest(d);
  const path = (key: "dock" | "outdoor") => hours.map((h, i) => (h[key] == null ? null : x(i).toFixed(1) + "," + y(h[key] as number).toFixed(1))).filter(Boolean).join(" L");
  const byHour: Record<string, Delivery[]> = {};
  d.deliveries.forEach((dl) => { (byHour[dl.eta] = byHour[dl.eta] || []).push(dl); });
  // The two lines draw themselves along the hours; the delivery dots then pop in where they sit.
  const draw = reduced ? { initial: false as const } : { initial: { pathLength: 0 }, whileInView: { pathLength: 1 }, viewport: { once: true, amount: 0 }, transition: { duration: 1.4, ease: EASE_OUT } };
  const dayLabel = (s: string) => (narrow ? dayName(s).split(" ").slice(0, 2).join(" ") : dayName(s));
  return (
    <div className="chart" id="dock-chart" ref={box}>
      {W > 0 && (
        <svg width={W} height={H} role="group" aria-label="Dock and outdoor relative humidity by hour, Eastern time, with the deliveries due">
          <defs>
            <linearGradient id="dock-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#fafafa" stopOpacity="0.14" />
              <stop offset="1" stopColor="#fafafa" stopOpacity="0" />
            </linearGradient>
          </defs>
          <text className="axis-title" x={0} y={12}>Relative humidity</text>
          {(narrow ? [0, 50, 100] : [0, 20, 40, 60, 80, 100]).map((t) => (
            <g key={t}><line className="gridline" x1={left} x2={W} y1={y(t)} y2={y(t)} /><text x={left - 6} y={y(t) + 4} textAnchor="end">{t}%</text></g>
          ))}
          {hours.map((h, i) => {
            if (h.hour.slice(11, 13) !== "00") return null;
            const label = dayLabel(h.hour), fits = x(i) + 3 + label.length * 6.8 <= W;
            return <g key={h.hour}><line className="gridline" x1={x(i)} x2={x(i)} y1={top} y2={y(0)} />{fits && <text x={x(i) + 3} y={H - bottom + 16}>{label}</text>}</g>;
          })}
          <line className="ref" x1={left} x2={W} y1={y(strict)} y2={y(strict)} />
          {/* A soft fill under the dock line, as under Air's step chart; it fades in once the line is drawn. */}
          <motion.path d={"M" + x(0).toFixed(1) + "," + y(0).toFixed(1) + " L" + path("dock") + " L" + x(hours.length - 1).toFixed(1) + "," + y(0).toFixed(1) + " Z"}
            fill="url(#dock-fill)" initial={reduced ? false : { opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, amount: 0 }} transition={{ duration: 0.8, delay: 0.8 }} />
          <motion.path d={"M" + path("outdoor")} fill="none" stroke="var(--zone-2)" strokeWidth={1.25} {...draw} />
          <motion.path d={"M" + path("dock")} fill="none" stroke="var(--accent)" strokeWidth={1.5} {...draw} />
          {Object.keys(byHour).map((eta) => {
            const list = byHour[eta], i = idx[eta];
            if (i == null) return null;
            const bad = list.filter((dl) => dl.atRisk);
            const title = et(list[0].eta);
            const rows: [string, string][] = [
              ["Deliveries due", String(list.length)], ["Dock on arrival", hours[i].dock + "%"], ["While they wait", "up to " + list[0].dockHumidity + "%"],
              ...(bad.length ? [["At risk", bad.length + ": " + Array.from(new Set(bad.map((dl) => dl.supplier))).join(", ")] as [string, string]] : [["At risk", "none"] as [string, string]]),
            ];
            return (
              <motion.circle key={eta} className="eta" cx={x(i).toFixed(1)} cy={y(hours[i].dock).toFixed(1)} r={(narrow ? 4 : 5) + Math.min(narrow ? 3 : 5, list.length)}
                fill={bad.length ? "var(--stop)" : "var(--keep)"} stroke="var(--bg)" strokeWidth={2}
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
                initial={reduced ? false : { scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true, amount: 0 }} transition={{ type: "spring", bounce: 0.2, duration: 0.4, delay: 0.6 + (1.2 * i) / hours.length }}
                {...tipFor(<TipBody title={title} rows={rows} />, tipText("Deliveries due " + title, rows))} />
            );
          })}
          <line className="axis-line" x1={left} x2={W} y1={y(0)} y2={y(0)} />
        </svg>
      )}
    </div>
  );
}

const strictest = (d: Humidity) => {
  const limits = Array.from(new Set(d.deliveries.flatMap((dl) => dl.load.map((l) => l.maxHumidity))));
  return Math.min(...(limits.length ? limits : [100]));
};

export default function DockView() {
  const { api, flash } = useDesk();
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const { data: d, error, reload } = useLoad(() => api<Humidity>(OO + "/humidity"), [again]);
  const issues = useLoad(() => api<Issue[]>(SCO_DATA + "/issues").then((all) => all.filter((i) => i.uid.startsWith("DAMPDOCK-"))), [again]);
  const risk = d ? d.deliveries.filter((x) => x.atRisk) : [];
  const byHour: Record<string, number> = {};
  d?.deliveries.forEach((dl) => { byHour[dl.eta] = (byHour[dl.eta] || 0) + 1; });
  const failed = !d && !!error;

  // Asks SCO's weather service for the forecast now, then watches GET /humidity until the new forecast is in.
  async function refresh() {
    setBusy(true);
    const before = d?.receivedAt || "";
    try {
      await api(OO + "/humidity/refresh", { method: "POST" });
      for (let k = 0; k < 20 && live.current; k++) {
        await new Promise((ok) => setTimeout(ok, 3000));
        const now = await api<Humidity>(OO + "/humidity").catch(() => null);
        if (now?.receivedAt && now.receivedAt !== before) {
          setAgain((v) => v + 1);
          flash("Forecast received " + now.receivedAt.slice(11, 16) + " ET. The chart and the deliveries at risk are up to date.");
          return;
        }
      }
      if (live.current) flash("The forecast was asked for but has not arrived after a minute; the page still shows the one received " + et(before) + ".", true);
    } catch (e: any) {
      if (isSignedOut(e)) return;
      if (e instanceof ApiError && e.status === 429) flash("The forecast was asked for a moment ago; try again in " + (e.retryAfter || 20) + " s.");
      else flash("Could not ask for the forecast: " + e.message, true);
    } finally {
      if (live.current) setBusy(false);
    }
  }

  return (
    <section id="view-dock" className="view">
      <PageHead title="Receiving dock humidity" id="dock-intro"
        lead={d ? <>{d.dock.name}, kept at {num(d.dock.tempC)} °C, in Harrisburg, PA; every hour on this page is Eastern time (ET). Forecast {et(d.from)} to {et(d.to)} {MIDDOT} source: {d.source || "none yet"}. {d.rule}.
          Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>, CC BY 4.0.</> : null} />
      <LoadError what="the dock forecast" error={error} onRetry={reload} />
      {!d && !error && <Loading />}
      {d && (
        <div className="panel chart-panel">
          <div className="chart-top">
            <p className="muted small" id="forecast-note" role="status">{busy ? "Asking for the forecast…" : "Forecast received " + et(d.receivedAt) + "."}</p>
            <button id="dock-refresh" type="button" disabled={busy} aria-busy={busy || undefined} onClick={refresh}>
              <Refresh /><RollText text={busy ? "Fetching the forecast…" : "Fetch the forecast now"} />
            </button>
          </div>
          <div id="dock-legend"><Legend items={[{ label: "Dock humidity", color: "var(--accent)" }, { label: "Outdoor humidity", color: "var(--zone-2)" },
            { label: "Deliveries due, all safe", color: "var(--keep)", kind: "dot" }, { label: "Some at risk", color: "var(--stop)", kind: "dot" }, { label: "Strictest part limit, " + strictest(d) + "%", kind: "dash" }]} /></div>
          <Chart d={d} />
          <details className="table-view"><summary>Table view</summary><div id="dock-table">
            <Table head={["Hour (ET)", { label: "Dock", num: true }, { label: "Outdoor", num: true }, { label: "Dew point", num: true }, { label: "Deliveries due", num: true }]}
              rows={d.hourly.map((h) => [hourName(h.hour), num(h.dock) + "%", h.outdoor == null ? NDASH : num(h.outdoor) + "%", h.dewPointC == null ? NDASH : num(h.dewPointC, 1) + " °C", num(byHour[h.hour] || 0)])} />
          </div></details>
        </div>
      )}
      <SecHead title="Deliveries at risk" />
      <div id="dock-risk">
        {!d && !error && <Loading />}
        {failed && <LoadError quiet what="the deliveries at risk" error={error} onRetry={reload} />}
        {d && (
          <>
            <p className="muted small">{risk.length} of {d.deliveries.length} deliveries due in the window are at risk.</p>
            <Table stack empty="No delivery in the forecast window would wait on a damp dock."
              head={["Due (ET)", "Supplier", { label: "Dock peak", num: true }, "Parts over their limit", { label: "Units at risk", num: true }, "Receive from (ET)", "SCO Issue"]}
              rows={risk.map((x) => [{ node: hourName(x.eta), cls: "nowrap" }, <>{x.supplier}<span className="sub">{shortId(x.shipmentId)}</span></>, num(x.dockHumidity) + "%",
                <>{x.load.filter((l) => l.aboveLimit).map((l) => <span key={l.name} className="part-over">{l.name} ({num(l.quantity)}, limit {l.maxHumidity}%)<span className="sub">{l.effect}</span></span>)}</>,
                num(x.unitsAtRisk), x.safeFrom ? { node: hourName(x.safeFrom), cls: "nowrap" } : "No safe hour in the forecast",
                x.issue ? <span className={"badge " + (x.issue.status === "open" ? "open" : "")}>{x.issue.status}</span> : NDASH])} />
          </>
        )}
      </div>
      <SecHead title="Dock Issues in SCO" />
      <div id="dock-issues">
        <LoadError what="the dock Issues" error={issues.error} onRetry={issues.reload} />
        {!issues.data && !issues.error && <Loading />}
        {issues.data && (
          <Table stack empty="No dock Issues." head={["Issue", "Status", "What", { label: "Severity", num: true }, "Note"]}
            rows={issues.data.map((i) => [shortId(i.uid.slice(9)), <span key="b" className={"badge " + (i.status === "open" ? "open" : "")}>{i.status}</span>, i.description, String(i.severity), i.resolutionNote || ""])} />
        )}
      </div>
    </section>
  );
}
