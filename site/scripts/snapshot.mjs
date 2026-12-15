// Writes lib/snapshot.json: the figures and the few series the home page draws, read from a running Open
// Orders (by default the local container). The home page is built from this file, so it shows the review
// of the contest dataset even to a reader who is not signed in; signed in, it reads the figures again.
//
//   IRIS_URL=http://localhost:52774 IRIS_USER=... IRIS_PASSWORD=... node scripts/snapshot.mjs
import { writeFileSync } from "node:fs";

const base = process.env.IRIS_URL || "http://localhost:52774";
const user = process.env.IRIS_USER, password = process.env.IRIS_PASSWORD;
if (!user || !password) {
  console.error("Set IRIS_USER and IRIS_PASSWORD to an SCO login.");
  process.exit(1);
}
const auth = "Basic " + Buffer.from(user + ":" + password).toString("base64");
async function get(path) {
  const r = await fetch(base + path, { headers: { Authorization: auth } });
  if (!r.ok) throw new Error(path + ": " + r.status);
  return r.json();
}

const [review, notice, humidity, issues] = await Promise.all([
  get("/api/openorders/v1/po-review"), get("/api/openorders/v1/suppliers"), get("/api/openorders/v1/humidity"), get("/api/SC/scdata/v1/issues"),
]);
const lots = await get("/api/openorders/v1/lots/next/PART008?shipDate=" + review.asOf + "&minDays=21");
const total = (k) => review.lines.reduce((a, l) => a + (Number(l[k]) || 0), 0);
const DECISIONS = ["Stop", "Switch", "Reduce", "Ask", "Keep"];
const short = review.parts.filter((p) => p.shortBeforeSubstitutes > 0);
// The part that runs short first, and the supplier that needs the most notice, are the ones drawn.
const part = short.slice().sort((a, b) => (a.firstShort < b.firstShort ? -1 : 1))[0];
const calls = issues.filter((i) => i.uid.startsWith("BUY-"));
const call = calls.find((i) => i.uid.startsWith("BUY-SUPPLIER-") && i.severity === 1) || calls[0];
// Among the suppliers that need the most notice, the one the most urgent call is about.
const most = Math.max(...notice.suppliers.map((s) => s.noticeNeeded ?? 0));
const supplier = notice.suppliers.find((s) => s.noticeNeeded === most && s.supplierId === call?.impactedObjectId) || notice.suppliers.find((s) => s.noticeNeeded === most);
const sample = (d) => review.lines.filter((l) => l.decision === d).sort((a, b) => b.openValue - a.openValue)[0];

const snapshot = {
  asOf: review.asOf,
  horizon: review.horizon,
  lines: review.lines.length,
  open: Math.round(total("openValue")),
  unneeded: Math.round(total("unneededValue")),
  suppliers: notice.suppliers.length,
  parts: review.parts.length,
  shipments: notice.suppliers.reduce((a, s) => a + s.shipments, 0),
  onTime: notice.suppliers.reduce((a, s) => a + s.byNotice.reduce((b, g) => b + g.onTime, 0), 0),
  calls: calls.filter((i) => i.status !== "closed").length,
  dockIssues: issues.filter((i) => i.uid.startsWith("DAMPDOCK-")).length,
  decisions: Object.fromEntries(DECISIONS.map((d) => [d, { lines: review.summary.decisions[d] || 0, value: review.summary.valueByDecision[d] || 0 }])),
  short: short.map((p) => p.name),
  shortFrom: Object.fromEntries(short.map((p) => [p.name, p.firstShort])),
  uncovered: review.summary.uncoveredUnits,
  samples: Object.fromEntries(DECISIONS.map((d) => {
    const l = sample(d);
    return [d, l && { name: l.name, switchName: l.switchName, openQty: l.openQty, keepQty: l.keepQty, usedQty: l.usedQty, switchQty: l.switchQty, openValue: l.openValue }];
  })),
  part: { name: part.name, firstShort: part.firstShort, weeks: part.weeks.map((w) => ({ weekStart: w.weekStart, needed: w.needed, receipts: w.receipts, shortUnits: w.shortUnits, endStock: w.endStock })) },
  supplier: { name: supplier.supplier, noticeNeeded: supplier.noticeNeeded, target: notice.rule.target, minShipments: notice.rule.minShipments, cap: notice.rule.cap,
    byNotice: supplier.byNotice.map((g) => ({ noticeDays: g.noticeDays, shipments: g.shipments, onTime: g.onTime, onTimeRate: g.onTimeRate })) },
  lateSuppliers: notice.suppliers.filter((s) => s.noticeNeeded === supplier.noticeNeeded).map((s) => s.supplier),
  call: call && { description: call.description, impactedObjectId: call.impactedObjectId, severity: call.severity, urgency: call.urgency, uid: call.uid },
  callUids: calls.filter((i) => i.status !== "closed").map((i) => i.uid),
  lot: { name: lots.name, item: "PART008", lot: lots.lot?.lotNumber, skipped: (lots.skipped || []).slice(0, 4).map((s) => ({ lotNumber: s.lotNumber, reason: s.reason })) },
  // Every open buyer call, with who it is about: the home page quotes them.
  callList: calls.filter((i) => i.status !== "closed").map((i) => ({
    uid: i.uid, description: i.description, severity: i.severity, urgency: i.urgency, objectType: i.impactedObjectType, objectId: i.impactedObjectId,
    supplier: notice.suppliers.find((s) => s.supplierId === i.impactedObjectId)?.supplier ?? null,
  })),
  supplierList: notice.suppliers.map((s) => ({ id: s.supplierId, name: s.supplier, noticeNeeded: s.noticeNeeded, shipments: s.shipments })),
  partNames: review.parts.map((p) => p.name),
  riskDeliveries: humidity.deliveries.filter((d) => d.atRisk).slice(0, 3).map((d) => ({
    supplier: d.supplier, eta: d.eta, dockHumidity: d.dockHumidity, safeFrom: d.safeFrom, unitsAtRisk: d.unitsAtRisk,
    load: d.load.filter((l) => l.aboveLimit).map((l) => ({ name: l.name, maxHumidity: l.maxHumidity, effect: l.effect })),
  })),
  dock: {
    from: humidity.from, to: humidity.to,
    deliveries: humidity.deliveries.length, atRisk: humidity.deliveries.filter((d) => d.atRisk).length,
    strictest: Math.min(...humidity.deliveries.flatMap((d) => d.load.map((l) => l.maxHumidity))),
    hourly: humidity.hourly.map((h) => h.dock),
    hours: humidity.hourly.map((h) => h.hour),
    risk: humidity.deliveries.filter((d) => d.atRisk).map((d) => d.eta),
  },
};
writeFileSync(new URL("../lib/snapshot.json", import.meta.url), JSON.stringify(snapshot, null, 1) + "\n");
console.log("snapshot of", snapshot.asOf, ":", snapshot.lines, "lines,", snapshot.calls, "calls open,", snapshot.dock.hourly.length, "dock hours");
