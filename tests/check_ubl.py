"""Checks the OASIS UBL 2.1 exchange with suppliers, against the official UBL 2.1 schemas.

  1. The sample documents in data/ubl are valid UBL 2.1 (OrderResponse, DespatchAdvice).
  2. Recording an option on a call sends each supplier the right document per purchase order: an
     OrderCancellation when every line of the order is cancelled in SCO, else an OrderChange with the
     changed lines as SCO now holds them. Every document is schema-valid and goes out through the
     production's file operation. Undo sends an OrderChange that gives the lines back as they were.
  3. An incoming OrderResponse changes SCO's purchase order lines: accepted with changes (the sample)
     sets the new quantity, value and delivery date; rejected marks the lines REJECTED.
  4. An incoming DespatchAdvice (the sample) creates SCO's supply shipment and its lines, tied to the
     purchase order lines, makes the order PARTIALSHIP, and the review counts the shipment. The same
     notice again changes nothing.
  5. Bad documents (not XML, not UBL, a DOCTYPE, a document type the desk does not take, an unknown
     order, another supplier's order) are kept as rejected, with the reason, and answered with 400.
  6. Undo of each incoming document puts SCO back: line fields, order status, and the shipment it
     created is deleted.

The schemas come from OASIS (the UBL 2.1 zip at docs.oasis-open.org), checked against a pinned
SHA-256 and kept in a cache outside the repository (UBL_CACHE, default ~/.cache/open-orders). The
check needs the xmlschema package: python3 -m pip install xmlschema.

Usage: python3 tests/check_ubl.py [base url]
"""
import base64
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

try:
    import xmlschema
except ImportError:
    raise SystemExit("check_ubl.py needs xmlschema: python3 -m pip install xmlschema")

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:52773"
AUTH = "Basic " + base64.b64encode((os.environ.get("IRIS_USER", "SuperUser") + ":" + os.environ.get("IRIS_PASSWORD", "SYS")).encode()).decode()
OO, SCO = "/api/openorders/v1", "/api/SC/scdata/v1"
ROOT = Path(__file__).resolve().parent.parent
UBL_ZIP = "https://docs.oasis-open.org/ubl/os-UBL-2.1/UBL-2.1.zip"
UBL_SHA256 = "60b80d76394a8a2add90723ecb8e0e2e9d826775de9749df37a72d60703f86ed"
CACHE = Path(os.environ.get("UBL_CACHE", Path.home() / ".cache" / "open-orders"))
CAC = "{urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2}"
CBC = "{urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2}"
# The samples' orders (made up for this project, on the contest dataset's open orders).
SHIP_PO, SHIP_UID = "b8e9f3fb-dfb4-47e6-99a3-3b6a4b099022", "UBL-SUP-0004-HH-ASN-26-1211"
ANSWER_LINE = "260397fe-a378-4f96-93e7-6ab9fb962bad-10"
failures = []


def call(method, path, body=None, xml=None):
    data = xml.encode() if xml is not None else json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, method=method, data=data, headers={
        "Authorization": AUTH, "Content-Type": "application/xml" if xml is not None else "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=240) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw) if "json" in resp.headers.get("Content-Type", "") else raw.decode())
    except urllib.error.HTTPError as e:
        raw = e.read() or b"{}"
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, raw.decode(errors="replace")


def get(path):
    status, body = call("GET", path)
    if status != 200:
        raise SystemExit(f"GET {path} answered {status}: {body}")
    return body


def check(ok, what):
    print(("PASS  " if ok else "FAIL  ") + what)
    if not ok:
        failures.append(what)


def wait_for(what, test, seconds=120):
    end = time.time() + seconds
    while time.time() < end:
        got = test()
        if got:
            return got
        time.sleep(3)
    check(False, f"{what} within {seconds} s")
    return None


# ---- the official schemas
def schemas():
    CACHE.mkdir(parents=True, exist_ok=True)
    archive = CACHE / "UBL-2.1.zip"
    if not archive.exists() or hashlib.sha256(archive.read_bytes()).hexdigest() != UBL_SHA256:
        print(f"Downloading {UBL_ZIP} (58 MB) into {CACHE}")
        urllib.request.urlretrieve(UBL_ZIP, archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != UBL_SHA256:
        raise SystemExit(f"{archive} does not match the pinned SHA-256; delete it and run again")
    xsd = CACHE / "ubl-2.1"
    if not (xsd / "xsd" / "maindoc" / "UBL-OrderChange-2.1.xsd").exists():
        with zipfile.ZipFile(archive) as z:
            z.extractall(xsd, [n for n in z.namelist() if n.startswith("xsd/") and ".." not in n])
    return xsd / "xsd"


XSD = schemas()
_loaded = {}


def valid(text, what):
    kind = re.search(r"<(\w+)\s+xmlns=\"urn:oasis:names:specification:ubl:schema:xsd:(\w+)-2\"", text)
    if not kind:
        check(False, f"{what} is a UBL document")
        return None
    kind = kind.group(1)
    if kind not in _loaded:
        _loaded[kind] = xmlschema.XMLSchema(str(XSD / "maindoc" / f"UBL-{kind}-2.1.xsd"))
    errors = list(_loaded[kind].iter_errors(text))
    check(not errors, f"{what} is a valid UBL 2.1 {kind}" + (f": {errors[0].reason}" if errors else ""))
    return ET.fromstring(text.encode())


def t(node, path):
    found = node.find(path.replace("cac:", CAC).replace("cbc:", CBC))
    return (found.text or "").strip() if found is not None else ""


def sco_line(uid):
    return get(f"{SCO}/purchaseorderlines/{uid}")


def order_lines(po):
    return get(f"{SCO}/purchaseorders/{po}").get("lineItems") or []


def docs(**query):
    q = "&".join(f"{k}={v}" for k, v in query.items())
    return get(OO + "/ubl" + (f"?{q}" if q else ""))


def newest():
    d = docs()
    return max((x["id"] for x in d), default=0)


# ---- 1. the samples
samples = {}
for name in ("order-response", "despatch-advice"):
    text = (ROOT / "data" / "ubl" / f"{name}.xml").read_text(encoding="utf-8")
    samples[name] = text
    valid(text, f"sample data/ubl/{name}.xml")
    status, served = call("GET", f"{OO}/ubl/samples/{name}")
    check(status == 200 and t(ET.fromstring(served.encode()), "cbc:ID") == t(ET.fromstring(text.encode()), "cbc:ID"),
          f"the API serves the sample {name}")

# ---- 2. a call's decision sends OrderChange / OrderCancellation
# A review moments ago (a sample sent, an undo) starts the call analyses again: wait for SCO to price them.
ready = wait_for("an open supplier call priced by SCO to answer", lambda: [
    c for c in get(OO + "/calls") if c["uid"].startswith("BUY-SUPPLIER-") and c["status"] == "workflow"
    and (c.get("analysis") or {}).get("status") == "workflow"], seconds=300)
uid = None
if ready:
    # The call with the most lines to stop: it changes the most purchase orders.
    review = get(OO + "/po-review")["lines"]
    uid = max(sorted(c["uid"] for c in ready),
              key=lambda u: sum(1 for l in review if l["supplierId"] == u[len("BUY-SUPPLIER-"):] and l["decision"] == "Stop"))
    supplier = uid[len("BUY-SUPPLIER-"):]
    changing = [l for l in review if l["supplierId"] == supplier and l["decision"] in ("Switch", "Stop", "Reduce")]
    before = {l["purchaseOrderLineId"]: sco_line(l["purchaseOrderLineId"]) for l in changing}
    pos = sorted({l["purchaseOrderId"] for l in changing})
    po_lines = {p: [x["uid"] for x in order_lines(p)] for p in pos}
    first = newest()
    status, body = call("POST", f"{OO}/calls/{uid}/decide", {"option": "A", "comment": "UBL check: agreed in full."})
    check(status == 202, f"decide {uid} option A answered {status}")

    def all_sent():
        mine = [d for d in docs(issue=uid) if d["id"] > first]
        return mine if len(mine) >= len(pos) and all(d["status"] == "sent" for d in mine) else None

    sent = wait_for(f"{uid}: one UBL document per purchase order sent", all_sent, 180) or []
    check(sorted(d["purchaseOrderId"] for d in sent) == pos, f"{uid}: {len(sent)} documents for the {len(pos)} orders changed")
    for d in sorted(sent, key=lambda d: d["purchaseOrderId"]):
        po = d["purchaseOrderId"]
        now = {u: sco_line(u) for u in po_lines[po]}
        cancelled = all((x.get("status") or "").upper() == "CANCELLED" for x in now.values())
        want = "OrderCancellation" if cancelled else "OrderChange"
        check(d["docType"] == want, f"order {po[:8]}: {d['docType']} sent ({want} expected)")
        status, text = call("GET", f"{OO}/ubl/{d['id']}")
        root = valid(text, f"{d['docType']} {d['docId']}") if status == 200 else None
        if root is None:
            continue
        check(t(root, "cac:OrderReference/cbc:ID") == po, f"{d['docId']} refers to order {po[:8]}")
        check(t(root, "cac:SellerSupplierParty/cac:Party/cac:PartyIdentification/cbc:ID") == supplier,
              f"{d['docId']} is addressed to {supplier}")
        if want == "OrderChange":
            changed = {x["lineNumber"]: x for u, x in now.items() if u in before}
            got = {t(ol, "cac:LineItem/cbc:ID"): ol for ol in root.findall(CAC + "OrderLine")}
            check(sorted(got) == sorted(changed), f"{d['docId']} lists the changed lines {sorted(changed)}")
            for n, ol in got.items():
                line = changed.get(n)
                if not line:
                    continue
                ok = (float(t(ol, "cac:LineItem/cbc:Quantity")) == float(line["quantity"])
                      and t(ol, "cac:LineItem/cac:Item/cac:BuyersItemIdentification/cbc:ID") == line["productId"]
                      and t(ol, "cac:LineItem/cbc:LineStatusCode") == ("Cancelled" if (line.get("status") or "").upper() == "CANCELLED" else "Revised"))
                check(ok, f"{d['docId']} line {n}: {t(ol, 'cac:LineItem/cbc:LineStatusCode')}, "
                          f"{t(ol, 'cac:LineItem/cbc:Quantity')} {t(ol, 'cac:LineItem/cac:Item/cac:BuyersItemIdentification/cbc:ID')} as in SCO")
    # Undo: the lines go back, and each order gets an OrderChange with the lines as they were.
    after_decision = newest()
    status, body = call("POST", f"{OO}/calls/{uid}/undo")
    check(status == 200, f"undo {uid} answered {status}")
    back = wait_for(f"{uid}: the undo's documents sent", lambda: (lambda m: m if len(m) >= len(pos) and all(d["status"] == "sent" for d in m) else None)(
        [d for d in docs(issue=uid) if d["id"] > after_decision]), 60) or []
    check(all(d["docType"] == "OrderChange" for d in back) and sorted(d["purchaseOrderId"] for d in back) == pos,
          f"undo sent an OrderChange for each of the {len(pos)} orders")
    for d in back:
        status, text = call("GET", f"{OO}/ubl/{d['id']}")
        root = valid(text, f"undo {d['docId']}") if status == 200 else None
        if root is None:
            continue
        restored = {x["lineNumber"]: x for u, x in before.items() if x["purchaseOrderId"] == d["purchaseOrderId"]}
        got = {t(ol, "cac:LineItem/cbc:ID"): ol for ol in root.findall(CAC + "OrderLine")}
        check(all(n in got and float(t(got[n], "cac:LineItem/cbc:Quantity")) == float(x["quantity"])
                  and t(got[n], "cac:LineItem/cac:Item/cac:BuyersItemIdentification/cbc:ID") == x["productId"]
                  and t(got[n], "cac:LineItem/cbc:LineStatusCode") == "Revised" for n, x in restored.items()),
              f"{d['docId']} gives back the lines as they were")
    check(all({k: sco_line(u).get(k) for k in ("productId", "quantity", "status", "value")}
              == {k: x.get(k) for k in ("productId", "quantity", "status", "value")} for u, x in before.items()),
          f"undo put the {len(before)} lines back in SCO")

# ---- 3. OrderResponse in
original = sco_line(ANSWER_LINE)
status, body = call("POST", f"{OO}/ubl/samples/order-response")
check(status == 200 and body.get("status") == "applied", f"the sample OrderResponse is applied ({status} {body.get('status') if isinstance(body, dict) else body})")
answer_id = body.get("id") if isinstance(body, dict) else None
line = sco_line(ANSWER_LINE)
check(float(line["quantity"]) == 120 and abs(float(line["value"]) - float(original["value"]) / float(original["quantity"]) * 120) < 0.01,
      f"accepted with changes: the line is now 120 (value {line['value']})")
check((line.get("requestedDeliveryDate") or "")[:10] == "2026-12-17" and line.get("status") == "CONFIRMED",
      f"accepted with changes: delivery {(line.get('requestedDeliveryDate') or '')[:10]}, status {line.get('status')}")

# A rejection, built here as a supplier would send it: every line of the order becomes REJECTED.
reject_po = "5ea8ffee-8bad-4e49-be2b-044cbc80ace4"
reject_lines = order_lines(reject_po)
reject_before = {x["uid"]: x.get("status") for x in reject_lines}
reject_order = get(f"{SCO}/purchaseorders/{reject_po}")
rejection = samples["order-response"].replace("CR-ORSP-50117", "GO-ORSP-REJ-1").replace(">CA<", ">RE<") \
    .replace("260397fe-a378-4f96-93e7-6ab9fb962bad", reject_po).replace("SUP-0003", reject_order["supplierId"]) \
    .replace("Cocoa Ridge Chocolatiers", "Golden Oven Bakery")
rejection = re.sub(r"\s*<cac:OrderLine>.*</cac:OrderLine>", "", rejection, flags=re.S)
valid(rejection, "the rejection built for this check")
status, body = call("POST", OO + "/ubl", xml=rejection)
check(status == 200 and body.get("status") == "applied", f"a rejected OrderResponse is applied ({status})")
reject_id = body.get("id") if isinstance(body, dict) else None
check(all(sco_line(u).get("status") == "REJECTED" for u in reject_before), f"rejected: the order's {len(reject_before)} lines are REJECTED in SCO")

# ---- 4. DespatchAdvice in
ship_lines = {x["lineNumber"]: x for x in order_lines(SHIP_PO)}
ship_order = get(f"{SCO}/purchaseorders/{SHIP_PO}")
review_before = {l["purchaseOrderLineId"]: l for l in get(OO + "/po-review")["lines"] if l["purchaseOrderId"] == SHIP_PO}
status, body = call("POST", f"{OO}/ubl/samples/despatch-advice")
check(status == 200 and body.get("status") == "applied", f"the sample DespatchAdvice is applied ({status})")
ship_id = body.get("id") if isinstance(body, dict) else None
status, shipment = call("GET", f"{SCO}/supplyshipments/{SHIP_UID}")
check(status == 200 and (shipment.get("estimatedTimeOfArrival") or "")[:10] == "2026-12-16" and shipment.get("supplierId") == "SUP-0004",
      f"SCO has supply shipment {SHIP_UID}, arriving 2026-12-16")
got = {x["purchaseOrderLineId"]: float(x["quantityShipped"]) for x in (shipment.get("lineItems") or [])} if status == 200 else {}
check(got == {ship_lines["10"]["uid"]: 490.0, ship_lines["20"]["uid"]: 300.0},
      f"its lines ship 490 and 300 against order lines 10 and 20 ({got})")
check(get(f"{SCO}/purchaseorders/{SHIP_PO}").get("orderStatus") == "PARTIALSHIP", "the order is PARTIALSHIP")


def review_counts_shipment():
    lines = {l["purchaseOrderLineId"]: l for l in get(OO + "/po-review")["lines"] if l["purchaseOrderId"] == SHIP_PO}
    l20 = lines.get(ship_lines["20"]["uid"])
    return lines if l20 and abs(float(l20["openQty"]) - (float(ship_lines["20"]["quantity"]) - 300)) < 0.01 \
        and ship_lines["10"]["uid"] not in lines else None


if wait_for("the review counts the shipment", review_counts_shipment, 180):
    check(True, "the review counts the shipment: line 20 has 110 left to come, line 10 none")
status, body = call("POST", f"{OO}/ubl/samples/despatch-advice")
check(status == 200 and body.get("status") == "accepted", f"the same notice again changes nothing ({body.get('status') if isinstance(body, dict) else body})")

# ---- 5. bad documents
other = samples["despatch-advice"].replace("HH-ASN-26-1211", "HH-ASN-BAD-1").replace("SUP-0004", "SUP-0001")
bad = {
    "not XML": "this is not a document",
    "not UBL": "<?xml version=\"1.0\"?><Order xmlns=\"urn:example\"><ID>1</ID></Order>",
    "a DOCTYPE": "<?xml version=\"1.0\"?><!DOCTYPE x [<!ENTITY a \"aaaa\">]>" + samples["order-response"].split("?>", 1)[1],
    "an OrderChange sent to the buyer": samples["order-response"].replace("OrderResponse", "OrderChange"),
    "an unknown order": samples["order-response"].replace("260397fe-a378-4f96-93e7-6ab9fb962bad", "no-such-order"),
    "another supplier's order": other,
}
for what, text in bad.items():
    start = newest()
    status, body = call("POST", OO + "/ubl", xml=text)
    kept = [d for d in docs() if d["id"] > start]
    check(status == 400 and isinstance(body, dict) and body.get("status") == "rejected" and body.get("note")
          and kept and kept[0]["status"] == "rejected", f"{what}: refused with 400 and kept as rejected ({body.get('note') if isinstance(body, dict) else body})")
check(call("GET", f"{SCO}/supplyshipments/UBL-SUP-0001-HH-ASN-BAD-1")[0] == 404, "the refused notice created no shipment")

# ---- 6. undo of each incoming document puts SCO back
for mid, what in ((ship_id, "shipping notice"), (reject_id, "rejection"), (answer_id, "answer")):
    if mid:
        status, body = call("POST", f"{OO}/ubl/{mid}/undo")
        check(status == 200 and body.get("restored", 0) > 0, f"undo of the {what} restored {body.get('restored') if isinstance(body, dict) else body} fields")
line = sco_line(ANSWER_LINE)
check(all(line.get(k) == original.get(k) for k in ("quantity", "value", "status", "requestedDeliveryDate")), "the answered line is back as it was")
check(all(sco_line(u).get("status") == s for u, s in reject_before.items()), "the rejected lines are back as they were")
check(call("GET", f"{SCO}/supplyshipments/{SHIP_UID}")[0] == 404
      and all(call("GET", f"{SCO}/supplyshipmentlines/{SHIP_UID}-{n}")[0] == 404 for n in (1, 2)), "the shipment and its lines are deleted")
check(get(f"{SCO}/purchaseorders/{SHIP_PO}").get("orderStatus") == ship_order.get("orderStatus"), "the order's status is back")
back = {l["purchaseOrderLineId"]: l["openQty"] for l in get(OO + "/po-review")["lines"] if l["purchaseOrderId"] == SHIP_PO}
check(back == {k: v["openQty"] for k, v in review_before.items()}, "the review is back as it was for the shipped order")
check(all(d["status"] == "reverted" for d in docs() if d["id"] in (ship_id, reject_id, answer_id)), "the three documents show as reverted")
status, body = call("POST", f"{OO}/ubl/{answer_id}/undo")
check(status == 409, f"a reverted document cannot be undone twice ({status})")

print()
print("All checks passed" if not failures else f"{len(failures)} check(s) failed: {', '.join(failures)}")
sys.exit(1 if failures else 0)
