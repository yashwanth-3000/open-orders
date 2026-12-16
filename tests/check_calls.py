"""Checks the buyer's calls end to end, through SCO's own APIs.

  1. Every open call (BUY- Issue) names the analysis process, and SCO's issue analysis has priced its
     options: the Issue waits in workflow, and its latest analysis (read from SCO's data API) has the
     options A, B, C (or A, B for a substitute), A recommended.
  2. The option prices follow from the purchase order review (GET /po-review, itself checked against
     the raw CSV files by check_po_review.py): for a supplier call, A leaves $0 unused, B leaves the
     stopped lines' value plus the cut part of the reduced lines, C adds the unused part of the lines
     to switch. timeImpact is the days to the first line to change.
  3. Picking an option works: B on one supplier call switches its lines in SCO's purchase orders (read
     back from SCO's data API), SCO closes the Issue with the buyer's note, the decision lists every
     change, and the review no longer switches that supplier's lines.
  4. Undo puts every line back, opens the call again, and SCO prices it again.

Usage: python3 tests/check_calls.py [base url]
"""
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import date

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:52773"
AUTH = "Basic " + base64.b64encode((os.environ.get("IRIS_USER", "SuperUser") + ":" + os.environ.get("IRIS_PASSWORD", "SYS")).encode()).decode()
OO, SCO = "/api/openorders/v1", "/api/SC/scdata/v1"
PROCESS = "OpenOrders.BP.CallAnalysis"
TODAY = date(2026, 12, 11)
failures = []


def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, headers={"Authorization": AUTH, "Content-Type": "application/json"},
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            return resp.status, json.load(resp)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def get(path):
    status, body = call("GET", path)
    if status != 200:
        raise SystemExit(f"GET {path} answered {status}: {body}")
    return body


def check(ok, what):
    print(("PASS  " if ok else "FAIL  ") + what)
    if not ok:
        failures.append(what)


def wait_for(what, test, seconds=240):
    """Polls test() until it returns something true; SCO's queue starts one analysis every few seconds."""
    end = time.time() + seconds
    while time.time() < end:
        got = test()
        if got:
            return got
        time.sleep(3)
    check(False, f"{what} within {seconds} s")
    return None


def issue(uid):
    return get(f"{SCO}/issues/{uid}")


def priced(uid):
    i = issue(uid)
    a = i.get("latestAnalysis") or {}
    return i if i["status"] == "workflow" and a.get("status") == "workflow" and a.get("processName") == PROCESS else None


# ---- 1. every open call is priced by SCO's issue analysis
calls = [i for i in get(OO + "/calls") if i["status"] != "closed"]
check(len(calls) >= 7, f"{len(calls)} open calls (6 suppliers and a substitute expected)")
issues = {}
for c in calls:
    i = wait_for(f"{c['uid']} priced by SCO's issue analysis", lambda: priced(c["uid"]))
    if not i:
        continue
    issues[c["uid"]] = i
    check(i.get("processName") == PROCESS, f"{c['uid']} names {PROCESS}")
    options = sorted(i["latestAnalysis"]["scenarios"], key=lambda s: s["optionNumber"])
    letters = [s["optionNumber"] for s in options]
    want = ["A", "B"] if c["uid"].startswith("BUY-SUBSTITUTE-") else ["A", "B", "C"]
    check(letters == want, f"{c['uid']} options {letters}")
    check([s["recommended"] for s in options][0] == 1 and sum(s["recommended"] for s in options) == 1,
          f"{c['uid']} recommends option A only")

# ---- 2. option prices from the review
review = get(OO + "/po-review")
lines = review["lines"]
for uid, i in issues.items():
    if not uid.startswith("BUY-SUPPLIER-"):
        continue
    supplier = uid[len("BUY-SUPPLIER-"):]
    mine = [l for l in lines if l["supplierId"] == supplier]
    stop = sum(l["openValue"] for l in mine if l["decision"] == "Stop")
    cut = sum(l["unneededValue"] for l in mine if l["decision"] == "Reduce")
    switch = sum(l["unneededValue"] for l in mine if l["decision"] == "Switch")
    changing = [date.fromisoformat(l["requestShipDate"][:10]) for l in mine
                if l["decision"] in ("Switch", "Stop", "Reduce") and l.get("requestShipDate")]
    days = (max(TODAY, min(changing)) - TODAY).days if changing else 0

    def current(uid=uid, want=stop + cut):
        # A review that changed the figures queues a new analysis, and SCO starts it once the one
        # running has finished (Util.Issues retries until then): wait for the analysis of this review.
        got = priced(uid)
        scen = {s["optionNumber"]: float(s["costImpact"]) for s in (got or {}).get("latestAnalysis", {}).get("scenarios", [])}
        return got if abs(scen.get("B", -1) - want) < 0.01 else None

    i = wait_for(f"{uid} priced from the latest review", current, 900) or i
    cost = {s["optionNumber"]: float(s["costImpact"]) for s in i["latestAnalysis"]["scenarios"]}
    time_ = {s["optionNumber"]: float(s["timeImpact"]) for s in i["latestAnalysis"]["scenarios"]}
    check(abs(cost["A"]) < 0.01, f"{uid} A leaves $0 unused")
    check(abs(cost["B"] - (stop + cut)) < 0.01, f"{uid} B leaves ${stop + cut:,.2f} unused (SCO says ${cost['B']:,.2f})")
    check(abs(cost["C"] - (stop + cut + switch)) < 0.01, f"{uid} C leaves ${stop + cut + switch:,.2f} unused (SCO says ${cost['C']:,.2f})")
    check(time_["A"] == days and time_["C"] == 0, f"{uid} {days} days to the first line to change")

# ---- 3. pick B on one supplier call
uid = next((u for u in sorted(issues) if u.startswith("BUY-SUPPLIER-")), None)
if uid:
    supplier = uid[len("BUY-SUPPLIER-"):]
    switches = [l for l in lines if l["supplierId"] == supplier and l["decision"] == "Switch"]
    note = "Check script: switches agreed, no cancellations."
    status, body = call("POST", f"{OO}/calls/{uid}/decide", {"option": "B", "comment": note})
    check(status == 202, f"decide {uid} option B answered {status}")
    status, body = call("POST", f"{OO}/calls/{uid}/decide", {"option": "Z"})
    check(status in (400, 409), f"an option not offered is refused ({status})")
    closed = wait_for(f"{uid} closed by SCO after the decision", lambda: (lambda i: i if i["status"] == "closed" else None)(issue(uid)), 60)
    if closed:
        check(closed.get("resolutionNote") == note, f"{uid} closed with the buyer's note")
        check(closed.get("resolutionType") == "bpl", f"{uid} closed by the process (resolutionType {closed.get('resolutionType')})")
    for l in switches:
        po = get(f"{SCO}/purchaseorderlines/{l['purchaseOrderLineId']}")
        check(po["productId"] == l["switchProductId"] and abs(float(po["quantity"]) - float(l["switchQty"])) < 0.01,
              f"line {l['purchaseOrderLineId']} now orders {l['switchQty']} {l['switchProductId']} in SCO")
    mine = next(c for c in get(OO + "/calls") if c["uid"] == uid)
    d = mine.get("decision") or {}
    check(d.get("option") == "B" and len(d.get("changes", [])) == 2 * len(switches),
          f"{uid} decision B lists {2 * len(switches)} changes (product and quantity per switched line)")
    again = wait_for("the review after the decision", lambda: (lambda r: r if not [l for l in r["lines"] if l["supplierId"] == supplier
                                                                                   and l["decision"] == "Switch"] else None)(get(OO + "/po-review")), 120)
    check(again is not None, f"the review no longer switches {supplier}'s lines")

    # ---- 4. undo
    status, body = call("POST", f"{OO}/calls/{uid}/undo")
    check(status == 200 and body.get("restored") == 2 * len(switches), f"undo {uid} restored {body.get('restored')} fields ({status})")
    for l in switches:
        po = get(f"{SCO}/purchaseorderlines/{l['purchaseOrderLineId']}")
        check(po["productId"] == l["productId"], f"line {l['purchaseOrderLineId']} orders {l['productId']} again")
    back = get(OO + "/po-review")
    check(abs(back["totals"]["unneededValue"] - review["totals"]["unneededValue"]) < 0.01 if "totals" in back else
          sum(l["unneededValue"] for l in back["lines"]) == sum(l["unneededValue"] for l in lines), "the review is back as it was")
    check(wait_for(f"{uid} priced again by SCO", lambda: priced(uid)) is not None, f"{uid} waits for the buyer again")

print()
print("All checks passed" if not failures else f"{len(failures)} check(s) failed")
sys.exit(1 if failures else 0)
