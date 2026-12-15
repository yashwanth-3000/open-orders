"use client";
// Shortages: the parts that run short before the horizon, week by week; the substitutes taken from stock
// that would be written off; how each shortage week is covered by switches; the order-by dates; every part.

import Link from "next/link";
import { useDesk, useLoad } from "@/lib/desk";
import { DIVIDE, MIDDOT, NDASH, TIMES, dayName, num, shortName, sum, usd } from "@/lib/format";
import { useWidth } from "@/lib/hooks";
import type { Notice, Part, Review } from "@/lib/types";
import { Legend, LoadError, Table } from "@/components/ui";
import { RollText } from "@/components/air/kit";
import { DrawIn, Loading, PageHead, RiseBar, SecHead, TipBody, tipText, useTip } from "./parts";

const partName = (r: Review, id: string) => (r.parts.find((p) => p.productId === id) || { name: id }).name;
const late = (v: number) => (v ? { node: num(v), cls: "late" } : num(v));
/** What the switches do for one part: the units they cover and what is left uncovered after them. */
const afterSwitches = (r: Review, id: string) => {
  const weeks = r.summary.shortages.filter((t) => t.part === id);
  return { covered: sum(weeks, "covered"), uncovered: sum(weeks, "uncovered"), atRisk: sum(weeks, "atRisk") };
};

function Weeks({ p }: { p: Part }) {
  const tipFor = useTip();
  const [box, W] = useWidth<HTMLDivElement>(200);
  const H = 190, left = 44, bottom = 26, top = 10;
  const max = Math.max(10, ...p.weeks.map((w) => Math.max(w.needed, w.receipts)));
  let step = Math.pow(10, Math.floor(Math.log10(max)));
  if (max / step < 3) step /= 2;
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const band = (W - left - 6) / p.weeks.length, bw = Math.max(3, (band - 8) / 3);
  const ticks: number[] = [];
  for (let t = 0; t <= max; t += step) ticks.push(t);
  return (
    <div className="chart" ref={box}>
      {W > 0 && (
        <DrawIn width={W} height={H} label={"Weekly need and supply of " + p.name}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="gridline" x1={left} x2={W} y1={y(t)} y2={y(t)} />
              <text x={left - 5} y={y(t) + 4} textAnchor="end">{num(t)}</text>
            </g>
          ))}
          {p.weeks.map((w, i) => {
            const x = left + i * band + 4;
            return (
              <g key={w.weekStart}>
                {([[w.needed, "var(--accent)"], [w.receipts, "var(--accent-3)"], [w.shortUnits, "var(--short)"]] as [number, string][]).map(([v, fill], k) => (
                  <RiseBar key={k} x={x + k * bw} y={y(v)} w={bw - 1} h={y(0) - y(v)} fill={fill} stroke={k === 2 ? "var(--ink-2)" : undefined} delay={0.03 * i} />
                ))}
                {(() => {
                  const title = "Week of " + dayName(w.weekStart);
                  const rows: [string, string][] = [["Needed", num(w.needed)], ["Arriving", num(w.receipts)], ["Short before switches", num(w.shortUnits)], ["Stock at week end", num(w.endStock)]];
                  return <rect className="hit" x={left + i * band} y={top} width={band} height={H - top - bottom} fill="transparent"
                    {...tipFor(<TipBody title={title} rows={rows} />, p.name + ", " + tipText(title, rows))} />;
                })()}
                {i % (band < 34 ? 2 : 1) === 0 && <text x={x + 1.5 * bw} y={H - 8} textAnchor="middle">{dayName(w.weekStart, false)}</text>}
              </g>
            );
          })}
          <line className="axis-line" x1={left} x2={W} y1={y(0)} y2={y(0)} />
        </DrawIn>
      )}
    </div>
  );
}

function OrderBy({ d }: { d: Notice }) {
  const sups = d.suppliers.slice().sort((a, b) => (a.noticeNeeded ?? 0) - (b.noticeNeeded ?? 0) || (a.supplier < b.supplier ? -1 : 1));
  return (
    <>
      <div className="matrix">
        <Table empty="Nothing runs short."
          head={["Part", "Needed by", { label: "Units", num: true }, ...sups.map((s) => s.supplier + " (" + s.noticeNeeded + " d)")]}
          rows={d.shortages.map((sh) => {
            const latest = sh.orderBy.reduce((a, o) => (o.orderBy > a ? o.orderBy : a), "");
            return [shortName(sh.name), dayName(sh.neededBy, false), num(sh.units), ...sups.map((s) => {
              const o = sh.orderBy.find((x) => x.supplierId === s.supplierId);
              if (!o) return NDASH;
              return { node: dayName(o.orderBy, false) + (o.tooLate ? " (too late)" : ""), cls: o.tooLate ? "late" : o.orderBy === latest ? "latest" : "" };
            })];
          })} />
      </div>
      <p className="muted small">In brackets: the days of notice each supplier needs. An order-by day on a day the desk is closed moves to the day before.</p>
    </>
  );
}

export default function ShortagesView() {
  const { review, notice } = useDesk();
  const { data: r, error, reload } = useLoad(review);
  const { data: d, error: noticeError, reload: reloadNotice } = useLoad(notice);
  const failed = !r && !!error;
  const s = r?.summary;
  const short = r ? r.parts.filter((p) => p.shortBeforeSubstitutes > 0) : [];
  const switched = r ? r.lines.filter((l) => l.decision === "Switch") : [];
  const none = r && s ? Object.keys(s.substitutes.byPart).filter((k) => !s.substitutes.byPart[k].covered).map((k) => partName(r, k)) : [];

  return (
    <section id="view-shortages" className="view">
      <PageHead title="Parts that run short" id="short-intro"
        lead={r && s ? <>{short.length} of {r.parts.length} parts run short before {dayName(r.horizon, false)}, even with every open line kept.
          Substitutes from stock that would be written off cover part of it; lines that are not needed are switched to cover the rest
          ({num(s.uncoveredUnits)} units left uncovered, {num(s.atRiskUnits)} on switches at risk of arriving late).</> : null}
      />
      <LoadError what="the shortages" error={error} onRetry={reload} />

      <div id="short-parts">
        {!r && !error && <Loading />}
        {r && (
          <div className="short-grid">
            {short.map((p) => {
              const sw = afterSwitches(r, p.productId);
              return (
                <div key={p.productId} className="panel short-part">
                  <h3>{p.name}</h3>
                  <p className="muted small">{p.productId} {MIDDOT} first short {dayName(p.firstShort)}</p>
                  <div className="figures">
                    <div><b>{num(p.needed)}</b><span>needed to {dayName(r.horizon, false)}</span></div>
                    <div className="was-short"><b>{num(p.shortBeforeSubstitutes)}</b><span>short as ordered</span></div>
                    <div className="sub-used"><b>{num(p.substitutedUnits)}</b><span>covered by substitutes</span></div>
                    <div className="was-short"><b>{num(p.shortUnits)}</b><span>short before the switches</span></div>
                    <div className="sub-used"><b>{num(sw.covered)}</b><span>ordered on switches, rounded up to whole units each week</span></div>
                    <div className={sw.uncovered ? "bad" : "ok"}><b>{num(sw.uncovered)}</b><span>still uncovered</span></div>
                  </div>
                  <Legend items={[{ label: "Needed", color: "var(--accent)" }, { label: "Arriving", color: "var(--accent-3)" }, { label: "Short before switches", kind: "outline" }]} />
                  <Weeks p={p} />
                  <details className="table-view"><summary>Table view</summary>
                    <Table head={["Week of", { label: "Needed", num: true }, { label: "Arriving", num: true }, { label: "Short before switches", num: true }, { label: "Stock at week end", num: true }]}
                      rows={p.weeks.map((w) => [dayName(w.weekStart), num(w.needed), num(w.receipts), num(w.shortUnits), num(w.endStock)])}
                      foot={["Total to " + dayName(r.horizon, false), num(p.needed), num(p.inboundInTransit + p.inboundOnOrder), num(p.shortUnits), ""]} />
                    <p className="muted small">Weeks are rounded to whole units; the total row is the review&apos;s own total, so the weeks may add up to a unit or two more or less.</p>
                  </details>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <SecHead title="Approved substitutes used" lead="Baskets that may take another part in place of a short one take it only from lots that would otherwise be written off unused." />
      <div id="substitutes">
        {!r && !error && <Loading />}
        {failed && <LoadError quiet what="the substitutes" error={error} onRetry={reload} />}
        {r && (
          <>
            <Table empty="No substitute is used."
              head={["Basket", "Short part", "Substitute", "Days", { label: "Units covered", num: true }, { label: "Substitute used", num: true }, { label: "Write-off avoided", num: true }, "From lots"]}
              rows={r.substitutes.map((x) => {
                const exp = x.lots.map((l) => l.expires).sort();
                return [x.basket, x.name, x.substitute, dayName(x.from, false) + " " + NDASH + " " + dayName(x.to, false), num(x.partUnits), num(x.substituteUnits), usd(x.savedValue),
                  x.lots.length + " lot" + (x.lots.length === 1 ? "" : "s") + ", expiring " + dayName(exp[0], false) + (exp.length > 1 ? " " + NDASH + " " + dayName(exp[exp.length - 1], false) : "")];
              })}
              foot={["Total", "", "", "", num(Object.values(s!.substitutes.byPart).reduce((a, x) => a + x.covered, 0)), num(sum(r.substitutes, "substituteUnits")), usd(s!.substitutes.savedValue), ""]} />
            <p className="muted small">Each row is rounded to whole units; totals are worked out from the exact figures, so a column may add up to one unit less or more than its total.</p>
            {none.length > 0 && <p className="muted small">{none.join(", ")}: approved substitutes exist, but none of their stock would be written off while the part is short, so none is taken.</p>}
          </>
        )}
      </div>

      <SecHead title="How each shortage week is covered" lead={<>Lines that would be stopped are switched to the short part, earliest week first. A line is &quot;at risk&quot; if its supplier, as late as it has been with that much notice, would miss the week.</>} />
      <div id="coverage">
        {!r && !error && <Loading />}
        {failed && <LoadError quiet what="the coverage" error={error} onRetry={reload} />}
        {r && s && (
          <>
            <Table head={["Part", "Needed by", { label: "Units short", num: true }, { label: "Covered by switches", num: true }, { label: "Of which at risk", num: true }, { label: "Uncovered", num: true }]}
              rows={s.shortages.map((t) => [partName(r, t.part), dayName(t.neededBy), num(t.units), num(t.covered), late(t.atRisk), late(t.uncovered)])}
              foot={["Total", "", num(sum(s.shortages, "units")), num(sum(s.shortages, "covered")), late(s.atRiskUnits), late(s.uncoveredUnits)]} />
            <p className="more"><Link className="button" id="see-switches" href="/review#Switch"><RollText text={"See the " + switched.length + " switched lines (" + usd(sum(switched, "openValue")) + ")"} /></Link></p>
          </>
        )}
      </div>

      <SecHead title="Order-by dates" lead="If a switch falls through: the last day to place a new order with each supplier, at the notice it needs, for each shortage week. The latest date in each row is marked." />
      <div id="order-by">
        <LoadError what="the order-by dates" error={noticeError} onRetry={reloadNotice} />
        {!d && !noticeError && <Loading />}
        {d && <OrderBy d={d} />}
      </div>

      <SecHead title={"Every part to " + (r ? dayName(r.horizon, false) : "31 Jan")} />
      <div id="all-parts">
        {!r && !error && <Loading />}
        {failed && <LoadError quiet what="the parts" error={error} onRetry={reload} />}
        {r && (
          <Table head={["Part", { label: "Needed", num: true }, { label: "Usable today", num: true }, { label: "In transit", num: true }, { label: "On order", num: true },
            { label: "Inbound " + DIVIDE + " need", num: true }, "First short", { label: "Short before switches", num: true }, { label: "Covered by switches", num: true }, { label: "Still uncovered", num: true },
            { label: "Inbound not used", num: true }, { label: "Written off", num: true }]}
            rows={r.parts.map((p) => {
              const sw = afterSwitches(r, p.productId);
              return [p.name, num(p.needed), num(p.usableToday), num(p.inboundInTransit), num(p.inboundOnOrder),
                p.inboundVsNeed == null ? NDASH : num(p.inboundVsNeed, 1) + TIMES, p.firstShort ? dayName(p.firstShort) : NDASH,
                num(p.shortUnits), num(sw.covered), late(sw.uncovered), num(p.unusedInbound), num(p.wasteUnits)];
            })} />
        )}
      </div>
    </section>
  );
}
