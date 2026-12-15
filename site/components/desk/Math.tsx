"use client";
// Show the math: every number on the desk, how it is worked out, and the API calls it comes from.

import { OO, SCO_BI, SCO_DATA, useDesk, useLoad } from "@/lib/desk";
import { TIMES, dayName, num, sum, usd } from "@/lib/format";
import { DECISIONS, MEANING } from "@/lib/types";
import { LoadError } from "@/components/ui";
import { Loading, PageHead } from "./parts";

export default function MathView() {
  const { review, notice } = useDesk();
  const { data, error } = useLoad(() => Promise.all([review(), notice()]));
  let items: [string, string, string[]][] = [];
  const [r, n] = data || [];
  if (r && n) {
    const s = r.summary, lines = r.lines, open = sum(lines, "openValue"), unneeded = sum(lines, "unneededValue");
    const sub = s.substitutes.byPart, subParts = Object.keys(sub);
    const partName = (id: string) => (r.parts.find((p) => p.productId === id) || { name: id }).name;
    items = [
      ["Projection to " + dayName(r.horizon, false), "Each part is projected day by day from " + dayName(r.asOf) + " to " + dayName(r.horizon) +
        ". Basket demand per week is the larger of the forecast and the open sales orders due that week; part demand is basket demand times the bill of materials. " +
        "On-hand lots count only while they still expire more than 21 days ahead; in-transit shipments arrive on their ETA, open purchase order lines on their requested delivery date. " +
        "Demand takes lots first expiring first out, then receipts in the order they arrive, so inbound that is never used is always the last to arrive.", ["GET " + OO + "/po-review"]],
      ["Not needed: " + usd(unneeded), "For each open line, the units still to come that the projection never uses, times the unit cost, summed over " +
        num(lines.length) + " lines (" + usd(open) + " still to come in all). The SCO KPI InboundNotNeeded reads the same number from the review cube.",
        ["GET " + OO + "/po-review", "GET " + SCO_BI + "/kpi/values/InboundNotNeeded"]],
      ["The five decisions", DECISIONS.map((d) => d + ": " + num(s.decisions[d] || 0) + " lines, " + usd(s.valueByDecision[d]) + ". " + MEANING[d]).join(" ") +
        " A line can no longer simply be changed when the order is partly shipped or its ship date has passed.", ["GET " + OO + "/po-review?decision=Stop"]],
      ["Shortages", s.shortages.length + " shortage weeks across " + subParts.length + " parts. " +
        subParts.map((k) => partName(k) + ": " + num(sub[k].shortBefore) + " short as ordered, " + num(sub[k].covered) + " covered by substitutes").join("; ") +
        ". The rest is covered week by week, earliest first, by switching lines that would be stopped and that arrive by the first short day of the week, " +
        "spending no more than the line already does (switched units = line value / the short part's unit cost). " + num(s.uncoveredUnits) + " units are left uncovered and " +
        num(s.atRiskUnits) + " sit on switches that could arrive late.", ["GET " + OO + "/po-review"]],
      ["Substitutes", "Approved substitutes are alternate rows in SCO's bill of materials. A basket takes one only from lots of the substitute that would otherwise be written off unused, " +
        "so the substitute's own projection and orders do not change. Write-off avoided: " + usd(s.substitutes.savedValue) + " (substitute units used " + TIMES + " unit cost).", ["GET " + OO + "/po-review"]],
      ["Notice each supplier needs", "Notice = requested delivery date minus the day the order was placed; on time = arrived on or before the requested day, from every delivered supply shipment. " +
        "A supplier needs N days when at N days and every longer notice at least " + num(n.rule.target) + "% came on time, skipping notice values with fewer than " +
        n.rule.minShipments + " shipments. " + n.suppliers.map((x) => x.supplier + " " + x.noticeNeeded + " d").join(", ") + ".", ["GET " + OO + "/suppliers"]],
      ["Order-by dates", "Order by = needed-by day minus the notice the supplier needs, moved to the day before if it falls on a day the desk is closed (25 Dec, 1 Jan). " +
        "\"Too late\" if that day has already passed. A switch is safe when the line's requested delivery plus the most days that supplier has been late with that much notice is still on or before the needed-by day.",
        ["GET " + OO + "/suppliers"]],
      ["KPI status", "From each KPI's own thresholds in SCO. If watching is above warning, higher is better: on target at or above watching, watch at or above warning, act below. " +
        "Otherwise lower is better: on target below watching, watch below warning, act at or above it. A KPI whose thresholds are equal has no status.",
        ["GET " + SCO_BI + "/kpi/definitions/{name}", "GET " + SCO_BI + "/kpi/values/{name}"]],
      ["Dock humidity", "Outside air brings its water (dew point) onto the dock and cools or warms to the dock's temperature. Dock humidity = saturation vapour pressure at the dew point " +
        "/ saturation vapour pressure at the dock temperature (Magnus formula, 6.112 " + TIMES + " exp(17.62 t / (243.12 + t))). A delivery is at risk when, in the hours it waits after its ETA, the dock is above the limit of a part on board.",
        ["GET " + OO + "/humidity", "POST " + OO + "/humidity/refresh"]],
      ["Next lot", "A lot can ship only if it expires after the ship date plus the minimum days left (21 by default); among those, the one expiring first ships first.",
        ["GET " + OO + "/lots/next/PART008?shipDate=" + r.asOf + "&minDays=21"]],
      ["Calls", "The review keeps one SCO Issue per supplier to call and one per substitute used (uids starting BUY-), and one per delivery at risk on the dock (DAMPDOCK-). " +
        "Reviewing again changes only what has changed, and an Issue closed here stays closed.",
        ["GET " + SCO_DATA + "/issues", "POST " + SCO_BI + "/closeissue/{uid}", "POST " + OO + "/po-review/refresh"]],
    ];
  }
  return (
    <section id="view-math" className="view">
      <PageHead title="Show the math" lead="Every number on these pages, how it is worked out, and the API calls it comes from." />
      <LoadError error={error} />
      <div id="math">
        {!data && !error && <Loading />}
        {items.map(([title, text, calls], i) => (
          <div key={title} className="panel math-item">
            <h3><span className="math-no">{String(i + 1).padStart(2, "0")}</span>{title}</h3>
            <p>{text}</p>
            <p className="small muted">{calls.map((c) => <code key={c}>{c}</code>).reduce<React.ReactNode[]>((a, c, k) => (k ? [...a, " ", c] : [c]), [])}</p>
          </div>
        ))}
        {r && n && (
          <div className="panel math-item">
            <h3>The raw numbers</h3>
            <p className="small">Every call above can be made with an SCO login, outside this page too.</p>
            <details><summary>Review summary as JSON</summary><pre>{JSON.stringify(r.summary, null, 2)}</pre></details>
            <details><summary>Notice rule as JSON</summary><pre>{JSON.stringify({ rule: n.rule, suppliers: n.suppliers }, null, 2)}</pre></details>
          </div>
        )}
      </div>
    </section>
  );
}
