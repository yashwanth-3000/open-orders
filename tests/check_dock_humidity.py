"""Checks the dock humidity feature end to end against an answer worked out independently from the
recorded weather (weather-replay/), our own data files (data/) and the supply shipment CSV files.

It checks GET /api/openorders/v1/humidity, the SCO Issues raised for deliveries at risk, the KPI,
that a refresh really runs (the weather is received again) and that it updates the same Issues
instead of adding new ones.

Usage: python3 tests/check_dock_humidity.py <dataset dir> [base url]
"""
import base64
import csv
import json
import os
import math
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta

DATASET = sys.argv[1]
BASE = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:52773"
# The login the checks sign in with: IRIS_USER / IRIS_PASSWORD, or the image's SuperUser / SYS.
AUTH = "Basic " + base64.b64encode((os.environ.get("IRIS_USER", "SuperUser") + ":" + os.environ.get("IRIS_PASSWORD", "SYS")).encode()).decode()
START = datetime(2026, 12, 11, 6)
END = START + timedelta(hours=96)
SHIFT = timedelta(days=360)
PREFIX = "DAMPDOCK-"
failures = []


def call(method, path):
    req = urllib.request.Request(BASE + path, method=method, headers={"Authorization": AUTH})
    try:
        with urllib.request.urlopen(req) as resp:
            return resp.status, json.load(resp)
    except urllib.error.HTTPError as err:
        return err.code, json.load(err)


def check(name, got, want):
    ok = got == want
    print(f"{'PASS' if ok else 'FAIL'}  {name}: {got}" + ("" if ok else f" (expected {want})"))
    if not ok:
        failures.append(name)


def rows(path, encoding="utf-8-sig"):
    with open(path, newline="", encoding=encoding) as f:
        return list(csv.DictReader(f))


def rh(dew, temp):
    es = lambda t: 6.112 * math.exp(17.62 * t / (243.12 + t))
    return int(round(min(100.0, 100.0 * es(dew) / es(temp))))


dock = rows("data/receiving-dock.csv")[0]
temp, on_dock = float(dock["dockTempC"]), int(dock["hoursOnDock"])
weather = json.load(open("weather-replay/harrisburg-2025-12-16.json"))["hourly"]
dock_rh = {datetime.fromisoformat(t) + SHIFT: rh(d, temp) for t, d in zip(weather["time"], weather["dew_point_2m"])}
limits = {r["productId"]: int(r["maxHumidity"]) for r in rows("data/humidity-limits.csv")}
suppliers = {r["ID"]: r["Name"] for r in rows(f"{DATASET}/suppliers.csv")}
load = defaultdict(lambda: defaultdict(float))
for r in rows(f"{DATASET}/supplyShipmentLines.csv"):
    load[r["ShipmentId"]][r["ProductId"]] += float(r["Quantity"])

want = {}
for s in rows(f"{DATASET}/supplyShipments.csv"):
    if s["DeliveryDate"] or not s["ETA"]:
        continue
    eta = datetime.fromisoformat(s["ETA"][:13] + ":00")
    if not START <= eta < END:
        continue
    during = [dock_rh.get(eta + timedelta(hours=i)) for i in range(on_dock)]
    if None in during:
        continue
    peak = max(during)
    harmed = sorted(p for p in load[s["ID"]] if peak > limits[p])
    safe = None
    if harmed:
        lowest = min(limits[p] for p in load[s["ID"]])
        h = eta
        while h in dock_rh:
            w = [dock_rh.get(h + timedelta(hours=i)) for i in range(on_dock)]
            if None not in w and max(w) <= lowest:
                safe = h.strftime("%Y-%m-%d %H:%M")
                break
            h += timedelta(hours=1)
    want[s["ID"]] = {"supplier": suppliers[s["SupplierId"]], "peak": peak, "harmed": harmed, "safe": safe}

status, report = call("GET", "/api/openorders/v1/humidity")
check("GET /humidity status", status, 200)
check("forecast window", (report["from"], report["to"]), ("2026-12-11 06:00", "2026-12-15 06:00"))
expected_hourly = [dock_rh[START + timedelta(hours=i)] for i in range(96)]
check("dock humidity, 96 hours", [h["dock"] for h in report["hourly"]], expected_hourly)
got = {d["shipmentId"]: d for d in report["deliveries"]}
check("deliveries due in the window", sorted(got), sorted(want))
for uid, w in sorted(want.items(), key=lambda kv: -len(kv[1]["harmed"])):
    d = got.get(uid, {})
    label = f"{w['supplier']} {uid[:8]}"
    if w["harmed"] or d.get("atRisk"):
        check(f"{label} dock humidity", d.get("dockHumidity"), w["peak"])
        check(f"{label} parts over limit", sorted(l["productId"] for l in d.get("load", []) if l["aboveLimit"]), w["harmed"])
        check(f"{label} safe from", d.get("safeFrom"), w["safe"])
        check(f"{label} issue open", (d.get("issue") or {}).get("status"), "open")
at_risk = sorted(PREFIX + uid for uid, w in want.items() if w["harmed"])
check("deliveries at risk", len(at_risk), sum(1 for d in report["deliveries"] if d["atRisk"]))

status, issues = call("GET", "/api/SC/scdata/v1/issues")
ours = sorted(i["uid"] for i in issues if i["uid"].startswith(PREFIX))
check("dock issues in SCO", ours, at_risk)

per_supplier = defaultdict(int)
for w in want.values():
    if w["harmed"]:
        per_supplier[w["supplier"]] += 1
status, values = call("GET", "/api/SC/scbi/v1/kpi/values/DeliveriesArrivingDamp?expandDimension=supplier")
check("KPI DeliveriesArrivingDamp by supplier",
      {v["label"]: v["value"] for v in values["values"] if v["value"]}, dict(per_supplier))

status, _ = call("GET", "/api/openorders/v1/humidity?location=NOWHERE")
check("unknown location returns 404", status, 404)

received = report["receivedAt"]
status, _ = call("POST", "/api/openorders/v1/humidity/refresh")
check("POST /humidity/refresh status", status, 202)
for _ in range(30):
    time.sleep(1)
    status, again = call("GET", "/api/openorders/v1/humidity")
    if again["receivedAt"] != received:
        break
check("refresh received the weather again", again["receivedAt"] != received, True)
time.sleep(2)
status, issues = call("GET", "/api/SC/scdata/v1/issues")
check("no duplicate issues after refresh", sorted(i["uid"] for i in issues if i["uid"].startswith(PREFIX)), at_risk)

print()
print("All checks passed" if not failures else f"{len(failures)} check(s) failed: {', '.join(failures)}")
sys.exit(1 if failures else 0)
