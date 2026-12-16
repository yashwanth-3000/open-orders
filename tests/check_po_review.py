"""Checks the purchase order review against a projection worked out independently from the raw
contest CSV files (not from SCO's tables).

Rules (the same as the README states them):
  - Basket demand per week = max(forecast, open sales orders due that week); forecast spread evenly
    over its days, open orders on max(today, committed ship day). Part demand = baskets x BOM.
  - On-hand lots usable on day D only if they expire after D + 21 days; in-transit shipments arrive
    max(today, ETA); what is left on Open/PartialShip purchase order lines arrives max(today, the
    order's requested delivery day). Inbound is fresh.
  - Each day: write off lots that can no longer ship, then use lots first expiring first out, then
    arrived receipts in arrival order.
  - Approved substitutes (data/approved-substitutes.csv, our own data): on a day a part is short,
    the baskets with a substitute take it, at the substitute quantity per basket, only from the
    substitute's on-hand lots that would be written off unused, first expiring first, while they can
    ship. The shortage left is what the switches below must cover.
  - Keep / Reduce / Stop / Ask per line, then Switch stopped lines to the short parts, week by week.
  - Supplier notice: delivered shipments grouped by the notice on their purchase order (requested
    delivery minus placed, 10+ as one group). A supplier needs N days when N and every longer notice
    with at least 5 shipments came on time at least 90% of the time. A switch gives notice from today
    to the line's requested delivery; lines that arrive in time even at the supplier's worst lateness
    for that notice are switched first. Order by = shortage day minus the notice needed, moved off
    25 Dec and 1 Jan.

Usage: python3 tests/check_po_review.py <dataset dir> [base url]
"""
import base64
import csv
import json
import os
import math
import sys
import time
import urllib.request
from collections import defaultdict
from datetime import date, timedelta

DATASET = sys.argv[1]
BASE = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:52773"
# The login the checks sign in with: IRIS_USER / IRIS_PASSWORD, or the image's SuperUser / SYS.
AUTH = "Basic " + base64.b64encode((os.environ.get("IRIS_USER", "SuperUser") + ":" + os.environ.get("IRIS_PASSWORD", "SYS")).encode()).decode()
TODAY, HORIZON, MARGIN = date(2026, 12, 11), date(2027, 1, 31), 21
TARGET, MIN_SHIPMENTS, CAP, CLOSED = 90, 5, 10, {date(2026, 12, 25), date(2027, 1, 1)}
failures = []


def rows(name):
    with open(f"{DATASET}/{name}.csv", newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def get(path):
    req = urllib.request.Request(BASE + path, headers={"Authorization": AUTH})
    with urllib.request.urlopen(req) as resp:
        return json.load(resp)


def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers={"Authorization": AUTH, "Content-Type": "application/json"},
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req) as resp:
            text = resp.read()
            return resp.status, json.loads(text) if text else None
    except urllib.error.HTTPError as e:
        return e.code, None


def check(name, got, want):
    ok = got == want
    print(f"{'PASS' if ok else 'FAIL'}  {name}: {got}" + ("" if ok else f" (expected {want})"))
    if not ok:
        failures.append(name)


d = lambda s: date.fromisoformat(s[:10]) if s else None
week = lambda x: x - timedelta(days=x.weekday())
days = [TODAY + timedelta(days=i) for i in range((HORIZON - TODAY).days + 1)]

cost = {r["ProductId"]: float(r["Value"]) / float(r["Quantity"]) for r in rows("purchaseOrderLines")}
bom = defaultdict(dict)
for r in rows("BOM"):
    bom[r["ProductId"]][r["ItemId"]] = float(r["Quantity"])
parts = sorted(p["ID"] for p in rows("products") if p["ID"].startswith("PART"))

forecast = defaultdict(lambda: defaultdict(float))
for r in rows("demandPlan"):
    n = int(r["PeriodLength"])
    for i in range(n):
        x = d(r["StartDate"]) + timedelta(days=i)
        if TODAY <= x <= HORIZON:
            forecast[r["Product"]][x] += float(r["Quantity"]) / n
sold_shipped = defaultdict(float)
for r in rows("salesShipmentLines"):
    sold_shipped[r["OrderLineId"]] += float(r["Quantity"])
sales = {r["ID"]: r for r in rows("salesOrders")}
ordered = defaultdict(lambda: defaultdict(float))
for r in rows("salesOrderLines"):
    o = sales[r["OrderId"]]
    left = float(r["Quantity"]) - sold_shipped[r["ID"]]
    if o["Status"] in ("Open", "PartialShip") and left > 0:
        x = max(TODAY, d(o["CommittedShipDate"]))
        if x <= HORIZON:
            ordered[r["ProductId"]][x] += left
need = defaultdict(lambda: defaultdict(float))
need_in = defaultdict(lambda: defaultdict(float))
for basket in bom:
    for w in sorted({week(x) for x in days}):
        wd = [x for x in days if week(x) == w]
        F, O = sum(forecast[basket][x] for x in wd), sum(ordered[basket][x] for x in wd)
        for x in wd:
            b = ordered[basket][x] + (forecast[basket][x] / F * (F - O) if F > O else 0)
            for p, n in bom[basket].items():
                need[p][x] += b * n
                need_in[(p, basket)][x] += b * n

lots = defaultdict(list)
for r in rows("productInventory"):
    if float(r["Quantity"]) > 0:
        lots[r["ProductId"]].append([d(r["ExpirationDate"]), r["id"], float(r["Quantity"])])
receipts = defaultdict(list)
shipments = {r["ID"]: r for r in rows("supplyShipments")}
po_shipped = defaultdict(float)
for r in rows("supplyShipmentLines"):
    po_shipped[r["OrderLineId"]] += float(r["Quantity"])
    s = shipments[r["ShipmentId"]]
    if not s["DeliveryDate"]:
        receipts[r["ProductId"]].append({"date": max(TODAY, d(s["ETA"])), "ref": s["ID"], "line": "", "qty": float(r["Quantity"])})
orders = {r["ID"]: r for r in rows("purchaseOrders")}
po_lines = {}
for r in rows("purchaseOrderLines"):
    o = orders[r["OrderId"]]
    left = float(r["Quantity"]) - po_shipped[r["ID"]]
    if o["Status"] in ("Open", "PartialShip") and left > 0:
        po_lines[r["ID"]] = {"part": r["ProductId"], "supplier": o["SupplierId"], "open": left, "used": 0.0, "first": None, "status": o["Status"],
                             "shipBy": d(o["RequestShipDate"]), "wanted": d(o["RequestedDeliveryDate"])}
        receipts[r["ProductId"]].append({"date": max(TODAY, d(o["RequestedDeliveryDate"])), "ref": o["ID"], "line": r["ID"], "qty": left})

short, daily_short, spare, waste = {}, defaultdict(dict), {}, defaultdict(float)
for p in parts:
    stock = sorted(lots[p])
    recs = sorted((dict(r, rem=r["qty"]) for r in receipts[p]), key=lambda r: (r["date"], r["ref"], r["line"]))
    weeks, first = defaultdict(float), None
    for x in days:
        for lot in stock:
            if lot[0] <= x + timedelta(days=MARGIN) and lot[2] > 0:
                spare[lot[1]] = lot[2]
                waste[p] += lot[2]
                lot[2] = 0.0
        n = need[p].get(x, 0.0)
        for lot in stock:
            take = min(n, lot[2]); lot[2] -= take; n -= take
        for r in recs:
            if n <= 1e-9:
                break
            if r["date"] <= x and r["rem"] > 0:
                take = min(n, r["rem"]); r["rem"] -= take; n -= take
                if r["line"]:
                    po_lines[r["line"]]["used"] += take
                    po_lines[r["line"]]["first"] = po_lines[r["line"]]["first"] or x
        if n > 1e-6:
            daily_short[p][x] = n

# Approved substitutes, from lots that would otherwise be written off
with open("data/approved-substitutes.csv", newline="") as f:
    alts = [r for r in csv.DictReader(f)]
covered, given, swaps = defaultdict(lambda: defaultdict(float)), defaultdict(float), defaultdict(lambda: [0.0, 0.0])
for x in days:
    for p in sorted({a["substituteFor"] for a in alts}):
        left = daily_short[p].get(x, 0.0)
        for a in sorted((a for a in alts if a["substituteFor"] == p), key=lambda a: (a["productId"], a["uid"])):
            per = float(a["quantity"]) / bom[a["productId"]][p]
            n = min(left, need_in[(p, a["productId"])].get(x, 0.0))
            for e, uid, _ in sorted(lots[a["itemId"]]):
                if n <= 1e-9:
                    break
                if spare.get(uid, 0) > 1e-9 and e > x + timedelta(days=MARGIN):
                    units = min(n * per, spare[uid])
                    spare[uid] -= units
                    given[a["itemId"]] += units
                    covered[p][x] += units / per
                    swaps[(p, a["productId"], a["itemId"])][0] += units / per
                    swaps[(p, a["productId"], a["itemId"])][1] += units
                    left -= units / per
                    n -= units / per
for p in parts:
    weeks, first = defaultdict(float), None
    for x, n in sorted(daily_short[p].items()):
        n -= covered[p].get(x, 0.0)
        if n > 1e-6:
            weeks[week(x)] += n
            first = first or x
    short[p] = (first, weeks)

# Supplier notice, from the delivered shipments
po_of_shipment = {}
for r in rows("supplyShipmentLines"):
    po_of_shipment.setdefault(r["ShipmentId"], r["OrderId"])
stats = defaultdict(lambda: [0, 0, 0])
for s in shipments.values():
    if not s["DeliveryDate"]:
        continue
    o = orders[po_of_shipment[s["ID"]]]
    n = min(CAP, (d(o["RequestedDeliveryDate"]) - d(o["PlacedDate"])).days)
    late = max(0, (d(s["DeliveryDate"]) - d(s["RequestedDeliveryDate"])).days)
    g = stats[(s["SupplierId"], n)]
    g[0] += 1; g[1] += late == 0; g[2] = max(g[2], late)
suppliers = sorted({k[0] for k in stats})
needs = {}
for sup in suppliers:
    counted = sorted(n for (s2, n), g in stats.items() if s2 == sup and g[0] >= MIN_SHIPMENTS)
    needs[sup] = next((n for n in counted
                       if all(100 * stats[(sup, m)][1] / stats[(sup, m)][0] >= TARGET for m in counted if m >= n)), None)


def worst_late(sup, n):
    g = stats.get((sup, min(CAP, n)))
    if g and g[0] >= MIN_SHIPMENTS:
        return g[2]
    return max(g[2] for (s2, _), g in stats.items() if s2 == sup)


# Decisions
for uid, l in po_lines.items():
    changeable = l["status"] == "Open" and l["shipBy"] >= TODAY
    unused = l["open"] - l["used"]
    # Keep when less than one whole unit would be spare: cutting the line would leave it short.
    keep_all = unused < 0.5 or math.ceil(l["used"] - 1e-9) >= l["open"]
    l["decision"] = ("Keep" if keep_all else "Ask" if not changeable else "Reduce" if l["used"] >= 0.5 else "Stop")
tranches = sorted(({"part": p, "by": max(w, first), "units": math.ceil(u - 1e-9)}
                   for p, (first, weeks) in short.items() for w, u in weeks.items() if u > 0),
                  key=lambda t: (t["by"], t["part"]))
pool = [uid for uid, l in po_lines.items() if l["decision"] == "Stop"]
for uid in pool:
    l = po_lines[uid]
    l["notice"] = (l["wanted"] - TODAY).days
    l["worstArrival"] = l["wanted"] + timedelta(days=worst_late(l["supplier"], l["notice"]))
for t in tranches:
    left = t["units"]
    t["atRisk"] = 0
    for uid in sorted(pool, key=lambda u: (po_lines[u]["worstArrival"] > t["by"], po_lines[u]["wanted"], u)):
        l = po_lines[uid]
        if left <= 0:
            break
        if l["decision"] != "Stop" or l["wanted"] > t["by"]:
            continue
        take = min(left, math.floor(l["open"] * cost[l["part"]] / cost[t["part"]] + 1e-9))
        if take > 0:
            l.update(decision="Switch", switchTo=t["part"], switchQty=take)
            t["atRisk"] += take if l["worstArrival"] > t["by"] else 0
            left -= take
    t["uncovered"] = left

# Compare with the API
report = get("/api/openorders/v1/po-review")
api_parts = {p["productId"]: p for p in report["parts"]}
for p in parts:
    first, weeks = short[p]
    check(f"{p} first short day", api_parts[p]["firstShort"], first.isoformat() if first else None)
    check(f"{p} units short", round(api_parts[p]["shortUnits"]), round(sum(weeks.values())))
for p in parts:
    if daily_short[p] or given[p]:
        check(f"{p} short before substitutes, covered by them, given as one",
              (round(api_parts[p]["shortBeforeSubstitutes"]), round(api_parts[p]["substitutedUnits"], 1),
               round(api_parts[p]["givenAsSubstitute"], 1)),
              (round(sum(daily_short[p].values())), round(sum(covered[p].values()), 1), round(given[p], 1)))
    # The API stores units to two decimals; allow that rounding.
    got, want = api_parts[p]["wasteUnits"], waste[p] - given[p]
    check(f"{p} units written off", round(got, 2), round(got, 2) if abs(got - want) <= 0.01 else round(want, 2))
check("substitutes per short part, basket and substitute (part units, substitute units)",
      {(e["productId"], e["basketId"], e["substituteId"]): (round(e["partUnits"], 1), round(e["substituteUnits"], 1))
       for e in report["substitutes"]},
      {k: (round(a, 1), round(b, 1)) for k, (a, b) in swaps.items()})
check("cost of substitutes that would have been written off", round(report["summary"]["substitutes"]["savedValue"]),
      round(sum(b * cost[k[2]] for k, (_, b) in swaps.items())))
api_lines = {l["purchaseOrderLineId"]: l for l in report["lines"]}
check("open purchase order lines", len(api_lines), len(po_lines))
wrong = [uid for uid, l in po_lines.items()
         if uid not in api_lines
         or api_lines[uid]["decision"] != l["decision"]
         or abs(api_lines[uid]["usedQty"] - l["used"]) > 0.01
         or (l["decision"] == "Switch" and (api_lines[uid]["switchProductId"], api_lines[uid]["switchQty"]) != (l["switchTo"], l["switchQty"]))]
check("lines whose decision, used quantity or switch differs", wrong[:5], [])
counts = defaultdict(int)
for l in po_lines.values():
    counts[l["decision"]] += 1
check("decisions", dict(sorted(report["summary"]["decisions"].items())), dict(sorted(counts.items())))
check("shortage left uncovered after switching (units)", report["summary"]["uncoveredUnits"],
      sum(t["uncovered"] for t in tranches))
check("switched units that could miss the shortage at the supplier's worst", report["summary"]["atRiskUnits"],
      sum(t["atRisk"] for t in tranches))
wrong = [uid for uid, l in po_lines.items() if l["decision"] == "Switch"
         and (api_lines[uid]["noticeDays"], api_lines[uid]["worstArrival"]) != (l["notice"], l["worstArrival"].isoformat())]
check("switches whose notice or worst-case arrival differs", wrong[:5], [])

# Supplier notice and order-by dates
desk = get("/api/openorders/v1/suppliers")
check("days of notice each supplier needs", {s["supplierId"]: s["noticeNeeded"] for s in desk["suppliers"]}, needs)
check("notice history per supplier (shipments, on time, worst days late)",
      {(s["supplierId"], g["noticeDays"]): [g["shipments"], g["onTime"], g["worstDaysLate"]]
       for s in desk["suppliers"] for g in s["byNotice"]},
      {k: list(v) for k, v in stats.items()})
want = {}
for t in tranches:
    for sup, n in needs.items():
        by = t["by"] - timedelta(days=n)
        while by in CLOSED:
            by -= timedelta(days=1)
        want[(t["part"], t["by"].isoformat(), sup)] = (by.isoformat(), by < TODAY)
got = {(w["productId"], w["neededBy"], o["supplierId"]): (o["orderBy"], o["tooLate"])
       for w in desk["shortages"] for o in w["orderBy"]}
check("order-by day for every shortage week and supplier", sorted(k for k in got if got[k] != want.get(k)) +
      sorted(k for k in want if k not in got), [])
check("shortage weeks with an order-by table", len(desk["shortages"]), len(tranches))

stop_value = sum((l["open"]) * cost[l["part"]] for l in po_lines.values() if l["decision"] == "Stop")
check("value of lines to stop", round(report["summary"]["stopValue"], 2), round(stop_value, 2))

# The buyer's SCO Issues: one call per supplier with lines to act on, one per substitute in use
status, refreshed = call("POST", "/api/openorders/v1/po-review/refresh")
check("POST /po-review/refresh status", status, 200)
status, issues = call("GET", "/api/SC/scdata/v1/issues")
buy = {i["uid"]: i for i in issues if i["uid"].startswith("BUY-")}
acts = defaultdict(lambda: defaultdict(int))
for l in po_lines.values():
    if l["decision"] != "Keep":
        acts[l["supplier"]][l["decision"]] += 1
want_uids = sorted([f"BUY-SUPPLIER-{s2}" for s2 in acts] + [f"BUY-SUBSTITUTE-{p}-{sub}" for p, _, sub in {(k[0], 0, k[2]) for k in swaps}])
check("buyer Issues, one per supplier call and per substitute", sorted(u for u, i in buy.items() if i["status"] != "closed"), want_uids)
wrong = []
for s2, a in acts.items():
    text = buy.get(f"BUY-SUPPLIER-{s2}", {}).get("description", "")
    for decision, word in (("Switch", "switch"), ("Stop", "stop"), ("Reduce", "reduce"), ("Ask", "ask about")):
        if a.get(decision) and f"{word} {a[decision]}" not in text:
            wrong.append((s2, decision))
check("supplier calls whose counts differ from the review", wrong, [])
status, again = call("POST", "/api/openorders/v1/po-review/refresh")
# Nothing raised, changed, reopened or closed. A review may still ask SCO again for an analysis it
# refused while the last one was finishing ("analysed", "analysis busy"): that pricing is still due.
check("reviewing again changes no Issue", {k: v for k, v in again["issues"].items() if v and k not in ("analysed", "analysis busy")}, {})
first = sorted(u for u in buy if u.startswith("BUY-SUPPLIER-"))[0]
# A call waits for the buyer's answer (SCO issue analysis + workflow, see check_calls.py): it is closed by
# picking how the call ended. "No change" changes nothing in SCO, so the review's figures stay as they are.
def priced(uid, seconds=240):
    end = time.time() + seconds
    while time.time() < end:
        i = call("GET", f"/api/SC/scdata/v1/issues/{uid}")[1]
        if i["status"] == "workflow" and (i.get("latestAnalysis") or {}).get("status") == "workflow":
            return i
        time.sleep(3)
    return None
waiting = priced(first)
check("the call waits for the buyer, its options priced by SCO", waiting is not None, True)
check("closing a call that waits for an answer is refused", call("POST", f"/api/openorders/v1/calls/{first}/close", {"comment": "x"})[0], 409)
check("a note longer than SCO keeps is refused", call("POST", f"/api/openorders/v1/calls/{first}/decide", {"option": "C", "comment": "x" * 501})[0], 400)
no_change = next((o["optionNumber"] for o in (waiting or {}).get("latestAnalysis", {}).get("scenarios", []) if o["optionName"] == "No change"), "C")
try:
    status, _ = call("POST", f"/api/openorders/v1/calls/{first}/decide", {"option": no_change, "comment": "Called them this morning"})
    check("POST /calls/{uid}/decide is accepted", status, 202)
    end, closed = time.time() + 60, None
    while time.time() < end and not closed:
        i = call("GET", f"/api/SC/scdata/v1/issues/{first}")[1]
        closed = i if i["status"] == "closed" else None
        time.sleep(2)
    check("SCO closes the call with the buyer's note", (closed or {}).get("resolutionNote"), "Called them this morning")
    # The decision starts a review of its own; while it runs, another answers 409 and asks to try again.
    end = time.time() + 180
    status, again = call("POST", "/api/openorders/v1/po-review/refresh")
    while status == 409 and time.time() < end:
        time.sleep(5)
        status, again = call("POST", "/api/openorders/v1/po-review/refresh")
    check("reviewing again after the decision", status, 200)
    check("an Issue a person closed stays closed", again["issues"]["kept closed"], [first])
finally:
    status, _ = call("POST", f"/api/openorders/v1/calls/{first}/undo")
check("undone and reopened for the next run", status, 200)
check("only Open Orders calls can be closed here", call("POST", "/api/openorders/v1/calls/CUST-1/close", {})[0], 404)
status, kpi = call("GET", "/api/openorders/v1/kpi/InboundNotNeeded")
check("GET /kpi/{name} gives the definition and values", (status, kpi and kpi["definition"].get("name"), bool(kpi and kpi["values"])),
      (200, "InboundNotNeeded", True))
check("GET /kpi only serves Open Orders' KPIs", call("GET", "/api/openorders/v1/kpi/NoSuchKpi")[0], 404)

print()
print("All checks passed" if not failures else f"{len(failures)} check(s) failed: {', '.join(failures)}")
sys.exit(1 if failures else 0)
