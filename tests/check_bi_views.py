"""Checks the SQL views a BI tool such as Tableau reads (schema OpenOrders_BI) against the raw
contest CSV files and against the app's own APIs.

The views are queried through IRIS's Atelier REST API (/api/atelier/v1/SC/action/query), which
answers dates as day numbers ($HOROLOG); they are turned back into dates here. Over JDBC or ODBC,
which is how Tableau connects, the same columns are ordinary dates.

Usage: python3 tests/check_bi_views.py <dataset dir> [base url]
"""
import base64
import csv
import json
import os
import sys
import urllib.request
from collections import Counter, defaultdict
from datetime import date, timedelta

DATASET = sys.argv[1]
BASE = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:52773"
# The login the checks sign in with: IRIS_USER / IRIS_PASSWORD, or the image's SuperUser / SYS.
AUTH = "Basic " + base64.b64encode((os.environ.get("IRIS_USER", "SuperUser") + ":" + os.environ.get("IRIS_PASSWORD", "SYS")).encode()).decode()
failures = []


def rows(name):
    with open(f"{DATASET}/{name}", newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def call(path, body=None):
    req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(),
                                 headers={"Authorization": AUTH, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.load(resp)


def sql(query):
    answer = call("/api/atelier/v1/SC/action/query", {"query": query, "parameters": []})
    if answer["status"]["errors"]:
        raise RuntimeError(answer["status"]["errors"])
    return answer["result"]["content"]


def day(value):
    """A view date as YYYY-MM-DD: a $HOROLOG day number from the Atelier API, or a date string."""
    if value in ("", None):
        return None
    if str(value).isdigit():
        return (date(1840, 12, 31) + timedelta(days=int(value))).isoformat()
    return str(value)[:10]


def check(name, got, want):
    ok = got == want
    shown = got if len(repr(got)) <= 120 or not ok else f"{len(got)} rows as expected"
    print(f"{'PASS' if ok else 'FAIL'}  {name}: {shown}" + ("" if ok else f" (expected {want})"))
    if not ok:
        failures.append(name)


supplier_names = {r["ID"]: r["Name"] for r in rows("suppliers.csv")}
orders = {r["ID"]: r for r in rows("purchaseOrders.csv")}
order_of = {r["ShipmentId"]: r["OrderId"] for r in rows("supplyShipmentLines.csv")}

# SupplierShipments: one row per supply shipment; on time by day; notice from its purchase order.
view = sql("SELECT * FROM OpenOrders_BI.SupplierShipments")
check("SupplierShipments: one row per shipment", len(view), len(rows("supplyShipments.csv")))
want_outcome, want_notice, history = defaultdict(Counter), {}, defaultdict(lambda: [0, 0, 0])
for r in rows("supplyShipments.csv"):
    po = orders[order_of[r["ID"]]]
    notice = min(10, max(0, (date.fromisoformat(po["RequestedDeliveryDate"][:10])
                             - date.fromisoformat(po["PlacedDate"][:10])).days))
    want_notice[r["ID"]] = notice
    if not r["DeliveryDate"]:
        outcome = "In transit"
    else:
        late = max(0, (date.fromisoformat(r["DeliveryDate"][:10]) - date.fromisoformat(r["RequestedDeliveryDate"][:10])).days)
        outcome = "On time" if late == 0 else "Late"
        h = history[(r["SupplierId"], notice)]
        h[0] += 1
        h[1] += late == 0
        h[2] = max(h[2], late)
    want_outcome[supplier_names[r["SupplierId"]]][outcome] += 1
got = defaultdict(Counter)
for v in view:
    got[v["Supplier"]][v["Outcome"]] += 1
for name in sorted(want_outcome):
    check(f"SupplierShipments: outcomes for {name}", dict(got[name]), dict(want_outcome[name]))
check("SupplierShipments: notice of every shipment", {v["ShipmentId"]: v["NoticeDays"] for v in view}, want_notice)

# SupplierNotice: the same history by supplier and notice, and the notice the rule says it needs.
view = sql("SELECT * FROM OpenOrders_BI.SupplierNotice")
check("SupplierNotice: shipments, on time and worst lateness by supplier and notice",
      {(v["SupplierId"], v["NoticeDays"]): [v["Shipments"], v["OnTime"], v["WorstDaysLate"]] for v in view},
      {k: list(h) for k, h in history.items()})
needs = {s["supplierId"]: s["noticeNeeded"] for s in call("/api/openorders/v1/suppliers")["suppliers"]}
check("SupplierNotice: notice needed", {v["SupplierId"]: v["NoticeNeeded"] for v in view}, needs)

# POLines: the review the PO review API serves, line by line.
review = call("/api/openorders/v1/po-review")
view = sql("SELECT * FROM OpenOrders_BI.POLines")
check("POLines: one row per open line", len(view), len(review["lines"]))
check("POLines: decision of every line", {v["PurchaseOrderLineId"]: v["Decision"] for v in view},
      {l["purchaseOrderLineId"]: l["decision"] for l in review["lines"]})
check("POLines: lines per decision", dict(Counter(v["Decision"] for v in view)), review["summary"]["decisions"])
check("POLines: value not needed by 31 Jan", round(sum(float(v["UnneededValue"]) for v in view), 2),
      round(sum(l["unneededValue"] for l in review["lines"]), 2))
check("POLines: what to order instead",
      {v["PurchaseOrderLineId"]: (v["SwitchPartId"], v["SwitchQty"]) for v in view if v["Decision"] == "Switch"},
      {l["purchaseOrderLineId"]: (l["switchProductId"], l["switchQty"]) for l in review["lines"] if l["decision"] == "Switch"})

# OrderBy: for every short week, the supplier that leaves the most time and its order-by day.
view = sql("SELECT * FROM OpenOrders_BI.OrderBy")
latest = {}
for v in view:
    key = (v["PartId"], day(v["NeededBy"]))
    if key not in latest or day(v["OrderBy"]) > latest[key][1]:
        latest[key] = (v["SupplierId"], day(v["OrderBy"]))
check("OrderBy: latest order-by day per short week", {k: v[1] for k, v in latest.items()},
      {(w["part"], w["neededBy"]): w["latest"]["orderBy"] for w in review["summary"]["orderBy"]})
check("OrderBy: one row per short week and supplier", len(view), len(review["summary"]["orderBy"]) * len(needs))

# PartWeeks and Substitutions against the projection.
view = sql("SELECT * FROM OpenOrders_BI.PartWeeks")
short = defaultdict(float)
for v in view:
    short[v["PartId"]] += float(v["ShortUnits"])
check("PartWeeks: units short per part", {k: round(v, 2) for k, v in short.items() if v},
      {p["productId"]: round(p["shortUnits"], 2) for p in review["parts"] if p["shortUnits"]})
view = sql("SELECT * FROM OpenOrders_BI.Substitutions")
check("Substitutions: stock saved from write-off", round(sum(float(v["SavedValue"]) for v in view), 2),
      round(review["summary"]["substitutes"]["savedValue"], 2))
covered = defaultdict(float)
for v in view:
    covered[v["PartId"]] += float(v["PartUnits"])
check("Substitutions: units covered per part", {k: round(v, 2) for k, v in covered.items()},
      {k: round(v["covered"], 2) for k, v in review["summary"]["substitutes"]["byPart"].items() if v["covered"]})

# DockArrivals: the deliveries the dock humidity API checks.
humidity = call("/api/openorders/v1/humidity")
view = sql("SELECT * FROM OpenOrders_BI.DockArrivals")
check("DockArrivals: every delivery with its risk", {v["ShipmentId"]: v["Risk"] == "At risk" for v in view},
      {d["shipmentId"]: d["atRisk"] for d in humidity["deliveries"]})
check("DockArrivals: highest dock humidity while each waits",
      {v["ShipmentId"]: v["PeakDockHumidity"] for v in view},
      {d["shipmentId"]: d["dockHumidity"] for d in humidity["deliveries"]})

# BuyerCalls: the buyer's Issues as SCO's Issue API has them.
issues = [i for i in call("/api/SC/scdata/v1/issues") if i["uid"].startswith(("BUY-", "DAMPDOCK-"))]
view = sql("SELECT * FROM OpenOrders_BI.BuyerCalls")
check("BuyerCalls: every BUY- and DAMPDOCK- Issue, with its status", {v["IssueId"]: v["Status"] for v in view},
      {i["uid"]: i["status"] for i in issues})
check("BuyerCalls: supplier of each call",
      {v["IssueId"]: v["SupplierId"] for v in view if v["Kind"] == "Supplier call"},
      {i["uid"]: i["uid"][len("BUY-SUPPLIER-"):] for i in issues if i["uid"].startswith("BUY-SUPPLIER-")})
shipment_supplier = {r["ID"]: r["SupplierId"] for r in rows("supplyShipments.csv")}


def call_supplier(issue):
    """The supplier a buyer's call is about: named in a supplier call's uid, or the supplier of the
    shipment a damp-dock call is about. A substitute has no single supplier."""
    if issue["uid"].startswith("BUY-SUPPLIER-"):
        return issue["uid"][len("BUY-SUPPLIER-"):]
    if issue.get("impactedObjectType") == "SupplyShipment":
        return shipment_supplier.get(issue.get("impactedObjectId"))
    return None


check("BuyerCalls: damp-dock calls carry their shipment's supplier",
      {v["IssueId"]: v["SupplierId"] or None for v in view if v["Kind"] == "Damp dock"},
      {i["uid"]: call_supplier(i) for i in issues if i["uid"].startswith("DAMPDOCK-")})
check("BuyerCalls: supplier name of each call, empty for substitutes",
      {v["IssueId"]: v["Supplier"] or None for v in view},
      {i["uid"]: supplier_names.get(call_supplier(i)) for i in issues})

# Text columns keep their letter case when a BI tool groups by them (IRIS would otherwise group
# by, and answer with, the uppercase collation: GOLDEN OVEN BAKERY).
check("Grouping keeps names as stored",
      sorted(v["Supplier"] for v in sql("SELECT Supplier FROM OpenOrders_BI.SupplierShipments GROUP BY Supplier")),
      sorted(set(supplier_names.values())))
check("Grouping keeps outcomes as stored",
      sorted(v["Outcome"] for v in sql("SELECT Outcome FROM OpenOrders_BI.SupplierShipments GROUP BY Outcome")),
      sorted({v["Outcome"] for v in sql("SELECT Outcome FROM OpenOrders_BI.SupplierShipments")}))
check("Grouping keeps decisions as stored",
      sorted(v["Decision"] for v in sql("SELECT Decision FROM OpenOrders_BI.POLines GROUP BY Decision")),
      sorted(review["summary"]["decisions"]))
check("Order status spelt as in SCO",
      sorted(v["OrderStatus"] for v in sql("SELECT OrderStatus FROM OpenOrders_BI.POLines GROUP BY OrderStatus")),
      sorted({o["Status"] for o in orders.values()} & {"Open", "PartialShip"}))

print("\nAll checks passed" if not failures else f"\n{len(failures)} check(s) failed")
sys.exit(1 if failures else 0)
