"use client";
// Show the math: every number on the desk, how it is worked out, and the API calls it comes from.

import { useState } from "react";
import { OO, SCO_DATA, useDesk, useLoad } from "@/lib/desk";
import { TIMES, dayName, num, sum, usd } from "@/lib/format";
import { DECISIONS, MEANING } from "@/lib/types";
import { LoadError } from "@/components/ui";
import { Loading, PageHead } from "./parts";

// Example values for the parts of a path that change, so a copied command runs as it is.
const EXAMPLE: Record<string, string> = { "{uid}": "BUY-SUPPLIER-SUP-0001", "{name}": "InboundNotNeeded", "{id}": "1" };

function Call({ call }: { call: string }) {
  const { user } = useDesk();
  const [done, setDone] = useState<"" | "ok" | "no">("");
  const [method, path] = call.split(" ");
  async function copy() {
    const url = location.origin + path.replace(/\{uid\}|\{name\}|\{id\}/g, (m) => EXAMPLE[m]);
    const who = "-u " + (user ? "'" + user.replace(/'/g, "'\\''") + "'" : "<your SCO user>");
    const cmd = method === "POST" && path.endsWith("/ubl")
      ? "curl " + who + " -X POST -H \"Content-Type: application/xml\" --data-binary @data/ubl/despatch-advice.xml \"" + url + "\""
      : method === "POST"
      ? "curl " + who + " -X POST -H \"Content-Type: application/json\"" + (path.endsWith("/decide") ? " -d '{\"option\":\"A\",\"comment\":\"Agreed on the phone\"}'" : "") + " \"" + url + "\""
      : "curl " + who + " \"" + url + "\"";
    try { await navigator.clipboard.writeText(cmd); setDone("ok"); }
    catch {
      // Without clipboard access, select the command in a prompt the reader can copy from.
      window.prompt("Copy this command:", cmd);
      setDone("no");
    }
    setTimeout(() => setDone(""), 2500);
  }
  return (
    <li>
      <code>{call}</code>
      <button type="button" className="copy-curl" onClick={copy} aria-label={"Copy " + call + " as a curl command"}>
        {done === "ok" ? "Copied" : "Copy as curl"}
      </button>
    </li>
  );
}

const RIGHTS = "Who may call what. Every GET under " + OO + " needs SC_Data_API:READ, the right to read SCO data; so do SCO's own data reads under " + SCO_DATA +
  " (issues, products, locations). POST " + OO + "/po-review/refresh and POST " + OO + "/humidity/refresh need SC_Data_API:WRITE; POST " + OO + "/calls/{uid}/decide needs SC_BI_API:WRITE, and POST " + OO + "/calls/{uid}/undo needs SC_BI_API:WRITE and SC_Data_API:WRITE. POST " + OO + "/ubl and its undo need SC_Data_API:WRITE. " +
  "The online demo's login (SCO's read-only role plus the Open Orders desk role) has these, so it can make every Open Orders POST, but not SCO's own: SCO's /api/SC/scbi/v1 " +
  "(its KPI, issue analysis and workflow calls) refuses it with 403, which is why the desk reads KPIs and answers calls through Open Orders. With the desk role, a second refresh within 20 seconds " +
  "answers 429 with Retry-After. The POSTs send Content-Type: application/json.";

export default function MathView() {
  const { review, notice } = useDesk();
  const { data, error, reload } = useLoad(() => Promise.all([review(), notice()]));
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
        ["GET " + OO + "/po-review", "GET " + OO + "/kpi/InboundNotNeeded"]],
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
      ["KPI status", "From each KPI's own thresholds in SCO, applied to SCO's own value, as the IRIS BI dashboard does. If watching is above warning, higher is better: on target at or above watching, watch at or above warning, act below. " +
        "Otherwise lower is better: on target below watching, watch below warning, act at or above it. A KPI whose thresholds are equal has no status. SCO gives a percentage KPI as a whole percent; " +
        "where it gives the numerator and denominator too, the desk shows the exact share beside it (Cocoa Ridge's on-time rate is 90 in SCO, exactly 89.5%), but the status still follows SCO's 90. " +
        "Open Orders' KPI endpoint returns SCO's definition and values in one answer, read through SCO's KPI API (scbiAPI) on the server.",
        ["GET " + OO + "/kpi/{name}", "GET " + OO + "/kpi/SupplierOnTimeDelivery?expandDimension=supplier"]],
      ["Dock humidity", "Outside air brings its water (dew point) onto the dock and cools or warms to the dock's temperature. Dock humidity = saturation vapour pressure at the dew point " +
        "/ saturation vapour pressure at the dock temperature (Magnus formula, 6.112 " + TIMES + " exp(17.62 t / (243.12 + t))). A delivery is at risk when, in the hours it waits after its ETA, the dock is above the limit of a part on board.",
        ["GET " + OO + "/humidity", "POST " + OO + "/humidity/refresh"]],
      ["Next lot", "A lot can ship only if it expires after the ship date plus the minimum days left (21 by default); among those, the one expiring first ships first.",
        ["GET " + OO + "/lots/next/PART008?shipDate=" + r.asOf + "&minDays=21", "GET " + SCO_DATA + "/products", "GET " + SCO_DATA + "/locations"]],
      ["Rights and requests", RIGHTS, ["GET " + OO + "/suppliers", "POST " + OO + "/po-review/refresh"]],
      ["Calls", "The review keeps one SCO Issue per supplier to call and one per substitute used (uids starting BUY-), and one per delivery at risk on the dock (DAMPDOCK-). " +
        "Each call names the business process OpenOrders.BP.CallAnalysis, and SCO's issue analysis runs it: the process prices the ways the call can end as SCO ActionScenarios " +
        "(for a supplier: A agreed in full, B switches only, C no change; cost = dollars still on order and unused by 31 Jan, time = days to the first line to change), " +
        "then waits for the buyer as an Interoperability Workflow task. Answering it (decide) completes that task; the process writes the agreed changes to SCO's purchase orders " +
        "or bills of materials, records each changed field, and SCO closes the Issue with the buyer's note. Undo puts every field back and opens the call again, and SCO prices it afresh. " +
        "Reviewing again changes only what has changed, and an Issue closed here stays closed.",
        ["GET " + OO + "/calls", "POST " + OO + "/calls/{uid}/decide", "POST " + OO + "/calls/{uid}/undo", "POST " + OO + "/po-review/refresh"]],
      ["Supplier messages (OASIS UBL 2.1)", "A decision on a call sends, per purchase order it changed, a UBL OrderCancellation when every line of the order is cancelled in SCO, " +
        "else an OrderChange with the changed lines as SCO now holds them (part, quantity, delivery date, Cancelled or Revised); Undo sends the lines back as they were. " +
        "The process hands each document to the production's file operation Open Orders UBL Out. A supplier's OrderResponse (AP accepted, RE rejected, CA accepted with " +
        "changes) sets its order lines CONFIRMED or REJECTED, with the new quantity, value and delivery date; a DespatchAdvice creates or updates SCO's SupplyShipment and " +
        "its lines, tied to the order lines, with the estimated arrival, and marks the order PARTIALSHIP or FULLSHIP. Documents come in through the service Open Orders UBL In " +
        "(a folder, or POST /ubl) and are carried out by the operation Open Orders UBL to SCO. Every change is recorded and can be undone; a document that is not UBL 2.1 or " +
        "does not fit SCO's orders changes nothing and is kept as refused, with the reason.",
        ["GET " + OO + "/ubl", "GET " + OO + "/ubl/{id}", "POST " + OO + "/ubl", "POST " + OO + "/ubl/samples/despatch-advice", "POST " + OO + "/ubl/{id}/undo"]],
    ];
  }
  return (
    <section id="view-math" className="view">
      <PageHead title="Show the math" lead="Every number on these pages, how it is worked out, and the API calls it comes from." />
      <LoadError what="the figures" error={error} onRetry={reload} />
      <div id="math">
        {!data && !error && <Loading />}
        {items.map(([title, text, calls], i) => (
          <div key={title} className="panel math-item">
            <h3><span className="math-no">{String(i + 1).padStart(2, "0")}</span>{title}</h3>
            <p>{text}</p>
            <ul className="calls-list">{calls.map((c) => <Call key={c} call={c} />)}</ul>
          </div>
        ))}
        {r && n && (
          <div className="panel math-item">
            <h3>The raw numbers</h3>
            <p className="small">Every call above can be made outside this page too, with the same login; the buttons copy a <code>curl</code> command that asks for your password rather than holding it.</p>
            <details><summary>Review summary as JSON</summary><pre>{JSON.stringify(r.summary, null, 2)}</pre></details>
            <details><summary>Notice rule as JSON</summary><pre>{JSON.stringify({ rule: n.rule, suppliers: n.suppliers }, null, 2)}</pre></details>
          </div>
        )}
      </div>
    </section>
  );
}
