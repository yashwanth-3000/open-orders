"use client";
// Suppliers: how many days of notice each supplier needs to deliver on time, from its own delivery
// history, and SCO's SupplierOnTimeDelivery KPI by supplier and by the notice given.

import { OO, useDesk, useLoad } from "@/lib/desk";
import { NDASH, RSQUO, MIDDOT, num, pctText, usd } from "@/lib/format";
import { useWidth } from "@/lib/hooks";
import type { KpiDef, KpiValue, NoticeSupplier } from "@/lib/types";
import { Legend, LoadError, Table } from "@/components/ui";
import { exactNote, kpiExact, kpiStatus, type KpiAnswer } from "./Review";
import { DrawIn, Loading, PageHead, RiseBar, SecHead, TipBody, tipText, useTip } from "./parts";

type Rule = { target: number; minShipments: number; cap: number };
const plus = (days: number, rule: Rule) => days + (days >= rule.cap ? "+" : "");

function NoticeChart({ s, rule }: { s: NoticeSupplier; rule: Rule }) {
  const tipFor = useTip();
  const [box, W] = useWidth<HTMLDivElement>(180);
  const H = 150, left = 34, bottom = 24, top = 8, groups = s.byNotice, n = groups.length;
  const y = (v: number) => top + (H - top - bottom) * (1 - v / 100);
  const band = (W - left - 4) / Math.max(1, n);
  const firstNeed = groups.map((g) => g.noticeDays).indexOf(s.noticeNeeded ?? -1);
  return (
    <div className="chart" ref={box}>
      {W > 0 && (
        <DrawIn width={W} height={H} label={"On-time rate by days of notice, " + s.supplier}>
          {firstNeed >= 0 && <rect x={left + firstNeed * band} y={top} width={W - left - firstNeed * band} height={H - top - bottom} fill="var(--accent-soft)" />}
          {[0, 50, 100].map((t) => (
            <g key={t}><line className="gridline" x1={left} x2={W} y1={y(t)} y2={y(t)} /><text x={left - 4} y={y(t) + 4} textAnchor="end">{t}%</text></g>
          ))}
          {groups.map((g, i) => {
            const x = left + i * band + 3, w = Math.max(3, band - 6);
            const fill = g.shipments < rule.minShipments ? "var(--quiet-bar)" : g.onTimeRate >= rule.target ? "var(--accent)" : "var(--stop)";
            return (
              <g key={g.noticeDays}>
                <RiseBar x={x} y={y(g.onTimeRate)} w={w} h={y(0) - y(g.onTimeRate)} fill={fill} delay={0.04 * i} />
                {(() => {
                  const title = plus(g.noticeDays, rule) + " days" + RSQUO + " notice";
                  const rows: [string, string][] = [["On time", g.onTime + " of " + g.shipments], ["Rate", num(g.onTimeRate, 1) + "%"], ["Worst", g.worstDaysLate + " days late"]];
                  return <rect className="hit" x={left + i * band} y={top} width={band} height={H - top - bottom} fill="transparent"
                    {...tipFor(<TipBody title={title} rows={rows} />, s.supplier + ", " + tipText(title, rows))} />;
                })()}
                <text x={x + w / 2} y={H - 8} textAnchor="middle">{plus(g.noticeDays, rule)}</text>
              </g>
            );
          })}
          <line className="ref" x1={left} x2={W} y1={y(rule.target)} y2={y(rule.target)} />
        </DrawIn>
      )}
      <p className="muted small">Days of notice (requested delivery minus order placed)</p>
    </div>
  );
}

function OnTime({ def, vals }: { def: KpiDef; vals: KpiValue[] }) {
  const tipFor = useTip();
  const [box, W] = useWidth<HTMLDivElement>(200);
  const narrow = W < 600, left = narrow ? 0 : 190, right = 48, rowH = narrow ? 44 : 30, barH = narrow ? 18 : 20, H = vals.length * rowH + 30;
  const x = (v: number) => left + ((W - left - right) * v) / 100;
  // Thresholds come from SCO's KPI definition; Number() keeps anything else out of the page.
  const watchAt = Number(def.watchingThreshold), warnAt = Number(def.warningThreshold);
  return (
    <div className="chart" id="ontime-chart" ref={box}>
      {W > 0 && (
        <DrawIn width={W} height={H} label="On-time delivery by supplier, as SCO's KPI gives it">
          {(narrow ? [0, 50, 100] : [0, 25, 50, 75, 100]).map((t) => (
            <g key={t}><line className="gridline" x1={x(t)} x2={x(t)} y1={0} y2={H - 20} />
              <text x={x(t)} y={H - 6} textAnchor={t === 0 && narrow ? "start" : "middle"}>{t}%</text></g>
          ))}
          {[watchAt, warnAt].map((t) => <line key={t} className="ref" x1={x(t)} x2={x(t)} y1={0} y2={H - 20} />)}
          {vals.map((v, i) => {
            const y = i * rowH + (narrow ? 18 : 5), st = kpiStatus(def, v.value), exact = exactNote(v);
            const rows: [string, string][] = [["SCO's value", num(v.value) + "%"], ...(exact ? [["Exact", exact.replace("exactly ", "")] as [string, string]] : []),
              ["On time", num(v.details?.rawValue) + " of " + num(v.details?.baseValue)], ["Status", st.text]];
            return (
              <g key={v.label}>
                {narrow ? <text className="name" x={0} y={y - 4}>{v.label}</text> : <text className="name" x={left - 8} y={y + 14} textAnchor="end">{v.label}</text>}
                <rect x={left} y={y} width={Math.max(0, x(v.value) - left)} height={barH}
                  fill={st.cls === "ok" ? "var(--accent)" : st.cls === "watch" ? "var(--warning)" : "var(--critical)"} />
                <rect className="hit" x={left} y={y - 2} width={Math.max(0, W - left)} height={barH + 4} fill="transparent"
                  {...tipFor(<TipBody title={v.label} rows={rows} />, tipText(v.label, rows))} />
                <text className="value-label" x={x(v.value) + 4} y={y + 14}>{num(v.value)}%</text>
              </g>
            );
          })}
        </DrawIn>
      )}
      <p className="small muted">On target from {num(watchAt)}%, act below {num(warnAt)}%. Bars: white on target, amber watch, red act. The status follows SCO&apos;s value, a whole percent; the exact share is in the tooltip and the table.</p>
    </div>
  );
}

export default function SuppliersView() {
  const { notice, review, api } = useDesk();
  const { data, error, reload } = useLoad(() => Promise.all([notice(), review()]));
  const kpi = useLoad(() => Promise.all([
    api<KpiAnswer>(OO + "/kpi/SupplierOnTimeDelivery?expandDimension=supplier"),
    api<KpiAnswer>(OO + "/kpi/SupplierOnTimeDelivery?expandDimension=notice"),
  ]));
  const [d, r] = data || [];
  const rule = d?.rule;
  const kpiRow = (def: KpiDef) => (v: KpiValue) => {
    const st = kpiStatus(def, v.value);
    return [v.label, num(v.details?.rawValue), num(v.details?.baseValue), num(v.value) + "%", pctText(kpiExact(v)), <span key="s" className={"status " + st.cls}><i />{st.text}</span>];
  };
  const kpiHead = [{ label: "On time", num: true }, { label: "Delivered", num: true }, { label: "SCO value", num: true }, { label: "Exact", num: true }, "Status"];

  return (
    <section id="view-suppliers" className="view">
      <PageHead title="How much notice each supplier needs" id="notice-intro"
        lead={rule ? <>Lead time says little here: every supplier delivers close to the date it is asked for. What differs is how often it makes a date
          that is close. A supplier needs N days of notice when, at N days and at every longer notice, at least {num(rule.target)}% of its shipments
          came on time. Notice with fewer than {rule.minShipments} shipments is too thin to judge; {rule.cap} days or more is one group.</> : null} />
      <LoadError what="the supplier notice" error={error} onRetry={reload} />
      <div className="legend" id="notice-legend">
        {rule && <Legend items={[{ label: "At or above " + num(rule.target) + "%", color: "var(--accent)" }, { label: "Below", color: "var(--stop)" },
          { label: "Too few shipments", color: "var(--quiet-bar)" }, { label: "Notice it needs", color: "var(--accent-soft)", kind: "band" }, { label: num(rule.target) + "% target", kind: "dash" }]} />}
      </div>
      {!d && !error && <Loading />}
      <div className="notice-grid" id="notice-grid">
        {d && rule && d.suppliers.map((s) => (
          <div key={s.supplierId} className="panel notice-card">
            <h3>{s.supplier}</h3>
            <p className="needs">Needs <b>{s.noticeNeeded == null ? "no rule" : s.noticeNeeded + " days" + RSQUO + " notice"}</b> {MIDDOT} {num(s.onTimeRate, 1)}% on time over {num(s.shipments)} shipments</p>
            <NoticeChart s={s} rule={rule} />
            <details className="table-view"><summary>Table view</summary>
              <Table head={[{ label: "Notice", num: true }, { label: "Shipped", num: true }, { label: "On time", num: true }, { label: "Rate", num: true }, { label: "Worst late", num: true }]}
                rows={s.byNotice.map((g) => [plus(g.noticeDays, rule) + " d", num(g.shipments), num(g.onTime), num(g.onTimeRate, 1) + "%", num(g.worstDaysLate) + " d"])} />
            </details>
          </div>
        ))}
      </div>
      <div id="notice-table">
        {d && r && (
          <Table head={["Supplier", { label: "Notice needed", num: true }, { label: "Shipments", num: true }, { label: "On time", num: true }, { label: "Open lines", num: true }, { label: "Open value", num: true }, { label: "Not needed", num: true }]}
            rows={d.suppliers.map((s) => {
              const o = r.suppliers.find((x) => x.supplierId === s.supplierId);
              return [s.supplier, s.noticeNeeded == null ? NDASH : s.noticeNeeded + " d", num(s.shipments), num(s.onTimeRate, 1) + "%", num(o?.lines), usd(o?.openValue), usd(o?.unneededValue)];
            })} />
        )}
      </div>

      <SecHead title="Supplier on-time delivery" lead={<>SCO KPI <code>SupplierOnTimeDelivery</code>: delivered shipments that arrived on or before the requested day. Dashed lines mark the KPI&apos;s thresholds. SCO gives the rate as a whole percent, and the status follows that value, as on the IRIS BI dashboard; the exact share is shown beside it.</>} />
      <LoadError what="SCO's on-time KPI" error={kpi.error} onRetry={kpi.reload} />
      {!kpi.data && !kpi.error && <Loading />}
      {kpi.data && (() => {
        const [bySupplier, byNotice] = kpi.data, def = bySupplier.definition;
        const vals = bySupplier.values.slice().sort((a, b) => b.value - a.value || (kpiExact(b) ?? 0) - (kpiExact(a) ?? 0));
        return (
          <>
            <div className="panel chart-panel">
              <OnTime def={def} vals={vals} />
              <details className="table-view"><summary>Table view</summary><div id="ontime-table"><Table head={["Supplier", ...kpiHead]} rows={vals.map(kpiRow(def))} /></div></details>
            </div>
            <h3>The same KPI by notice given</h3>
            <div id="ontime-notice"><Table head={["Notice given", ...kpiHead]} rows={byNotice.values.map(kpiRow(byNotice.definition))} /></div>
          </>
        );
      })()}
    </section>
  );
}
