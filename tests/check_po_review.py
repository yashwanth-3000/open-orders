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
  - Keep / Reduce / Stop / Ask per line, then Switch stopped lines to the short parts, week by week.

Usage: python3 tests/check_po_review.py <dataset dir> [base url]
"""
import base64
import csv
import json
import math
import sys
import urllib.request
from collections import defaultdict
from datetime import date, timedelta

DATASET = sys.argv[1]
BASE = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:52773"
AUTH = "Basic " + base64.b64encode(b"SuperUser:SYS").decode()
TODAY, HORIZON, MARGIN = date(2026, 12, 11), date(2027, 1, 31), 21
failures = []


def rows(name):
    with open(f"{DATASET}/{name}.csv", newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def get(path):
    req = urllib.request.Request(BASE + path, headers={"Authorization": AUTH})
    with urllib.request.urlopen(req) as resp:
        return json.load(resp)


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
for basket in bom:
    for w in sorted({week(x) for x in days}):
        wd = [x for x in days if week(x) == w]
        F, O = sum(forecast[basket][x] for x in wd), sum(ordered[basket][x] for x in wd)
        for x in wd:
            b = ordered[basket][x] + (forecast[basket][x] / F * (F - O) if F > O else 0)
            for p, n in bom[basket].items():
                need[p][x] += b * n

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
        po_lines[r["ID"]] = {"part": r["ProductId"], "open": left, "used": 0.0, "first": None, "status": o["Status"],
                             "shipBy": d(o["RequestShipDate"]), "wanted": d(o["RequestedDeliveryDate"])}
        receipts[r["ProductId"]].append({"date": max(TODAY, d(o["RequestedDeliveryDate"])), "ref": o["ID"], "line": r["ID"], "qty": left})

short = {}
for p in parts:
    stock = sorted(lots[p])
    recs = sorted((dict(r, rem=r["qty"]) for r in receipts[p]), key=lambda r: (r["date"], r["ref"], r["line"]))
    weeks, first = defaultdict(float), None
    for x in days:
        for lot in stock:
            if lot[0] <= x + timedelta(days=MARGIN):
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
            weeks[week(x)] += n
            first = first or x
    short[p] = (first, weeks)

# Decisions
for uid, l in po_lines.items():
    changeable = l["status"] == "Open" and l["shipBy"] >= TODAY
    unused = l["open"] - l["used"]
    l["decision"] = ("Keep" if unused < 0.5 else "Ask" if not changeable else "Reduce" if l["used"] >= 0.5 else "Stop")
tranches = sorted(({"part": p, "by": max(w, first), "units": math.ceil(u - 1e-9)}
                   for p, (first, weeks) in short.items() for w, u in weeks.items() if u > 0),
                  key=lambda t: (t["by"], t["part"]))
pool = sorted((uid for uid, l in po_lines.items() if l["decision"] == "Stop"), key=lambda uid: (po_lines[uid]["wanted"], uid))
for t in tranches:
    left = t["units"]
    for uid in pool:
        l = po_lines[uid]
        if left <= 0:
            break
        if l["decision"] != "Stop" or l["wanted"] > t["by"]:
            continue
        take = min(left, math.floor(l["open"] * cost[l["part"]] / cost[t["part"]] + 1e-9))
        if take > 0:
            l.update(decision="Switch", switchTo=t["part"], switchQty=take)
            left -= take
    t["uncovered"] = left

# Compare with the API
report = get("/api/openorders/v1/po-review")
api_parts = {p["productId"]: p for p in report["parts"]}
for p in parts:
    first, weeks = short[p]
    check(f"{p} first short day", api_parts[p]["firstShort"], first.isoformat() if first else None)
    check(f"{p} units short", round(api_parts[p]["shortUnits"]), round(sum(weeks.values())))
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
stop_value = sum((l["open"]) * cost[l["part"]] for l in po_lines.values() if l["decision"] == "Stop")
check("value of lines to stop", round(report["summary"]["stopValue"], 2), round(stop_value, 2))

print()
print("All checks passed" if not failures else f"{len(failures)} check(s) failed: {', '.join(failures)}")
sys.exit(1 if failures else 0)
