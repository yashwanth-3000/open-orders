/// What the desk does with a UBL document from a supplier. The production's UBL operation
/// (<class>OpenOrders.UBL.SCOOperation</class>) calls <method>Receive</method> for every document that
/// arrives, from the in-folder or from POST /api/openorders/v1/ubl.
/// <ul>
/// <li><b>OrderResponse</b>: the supplier's answer to a purchase order. Accepted (AP): its lines are
/// CONFIRMED. Rejected (RE): its lines are REJECTED, so the review no longer counts on them. Accepted with
/// changes (CA): each line named takes the new quantity (and value) and the new delivery date, and is
/// CONFIRMED, or REJECTED when the line itself is turned down.</li>
/// <li><b>DespatchAdvice</b>: the shipping notice. Creates the SCO SupplyShipment (or updates it when the
/// same notice comes again) with its estimated time of arrival, and a SupplyShipmentLine per despatch
/// line, tied to the purchase order line it ships. The purchase order becomes PARTIALSHIP or FULLSHIP.</li>
/// </ul>
/// Every write goes through SCO's Data API and is kept in <class>OpenOrders.Data.CallChange</class>
/// under the document's key, so Undo (POST /ubl/{id}/undo) and the demo reset can put it back, shipments
/// it created included. A document that is not UBL 2.1, is not one of the two above, or does not fit
/// SCO's data (an unknown order, another supplier's order, a line the order does not have) changes
/// nothing and is kept as rejected, with the reason.
Class OpenOrders.UBL.Inbound
{

/// Stores the document, checks it and carries it out. Returns JSON {id, docType, docId, status, note}.
ClassMethod Receive(xml As %String, channel As %String = "") As %String [ Language = python ]
{
    import iris, json
    from datetime import datetime, timezone

    sco = iris.cls("OpenOrders.Util.SCO")
    lookup = iris.cls("OpenOrders.Util.Lookup")
    ubl = iris.cls("OpenOrders.UBL.Document")
    buyer_id = ubl._GetParameter("BUYERID")

    msg = iris.cls("OpenOrders.Data.UBLMessage")._New()
    msg.direction, msg.status, msg.channel = "in", "received", (channel or "")[:255]
    msg.xml.Write(xml or "")
    st = msg._Save()
    if not iris.cls("%SYSTEM.Status").IsOK(st):
        raise RuntimeError(iris.cls("%SYSTEM.Status").GetErrorText(st))
    mid = int(msg._Id())
    key = iris.cls("OpenOrders.Data.UBLMessage").ChangeKey(mid)

    def finish(status, note, doc=None):
        doc = doc or {}
        msg.status, msg.note = status, note[:1000]
        msg.docType = (doc.get("docType") or "")[:40]
        msg.docId = (doc.get("id") or "")[:80]
        msg.supplierId = ((doc.get("supplier") or {}).get("id") or "")[:80]
        msg.purchaseOrderId = (doc.get("orderIds") or [""])[0][:80] if doc.get("orderIds") else ""
        msg._Save()
        return json.dumps({"id": mid, "docType": msg.docType, "docId": msg.docId, "status": status, "note": note})

    def work():
        doc = json.loads(ubl.Parse(xml or ""))
        if doc.get("error"):
            return finish("rejected", doc["error"], doc)
        kind = doc["docType"]
        if kind not in ("OrderResponse", "DespatchAdvice"):
            why = ("is sent by the buyer, not received" if kind in ("OrderChange", "OrderCancellation")
                   else "is not a document the desk takes; it takes OrderResponse and DespatchAdvice")
            return finish("rejected", f"A UBL {kind} {why}.", doc)
        if doc.get("version") not in ("", "2.1"):
            return finish("rejected", f"UBLVersionID is {doc['version']}; the desk reads UBL 2.1.", doc)
        if not doc.get("id"):
            return finish("rejected", "The document has no cbc:ID.", doc)
        if doc["buyer"].get("id") and doc["buyer"]["id"] != buyer_id:
            return finish("rejected", f"The document is addressed to {doc['buyer']['id']}, not to {buyer_id}.", doc)
        supplier = doc["supplier"].get("id")

        # ---- the orders and lines it names, read from SCO
        def order(uid):
            rows = list(iris.sql.exec("SELECT %EXACT(uid), %EXACT(supplierId), orderStatus, requestedDeliveryDate, "
                                      "shipToLocationId FROM SC_Data.PurchaseOrder WHERE uid = ?", uid))
            return {"uid": rows[0][0], "supplier": rows[0][1], "status": rows[0][2] or "", "wanted": rows[0][3],
                    "shipTo": rows[0][4]} if rows else None

        def lines_of(po):
            return {r[1]: {"uid": r[0], "lineNumber": r[1], "productId": r[2], "quantity": float(r[3] or 0),
                           "value": float(r[4] or 0), "status": r[5] or "", "date": str(r[6] or "")[:10], "unit": r[7] or "Each"}
                    for r in iris.sql.exec("SELECT %EXACT(uid), lineNumber, %EXACT(productId), quantity, value, status, "
                                           "requestedDeliveryDate, unitOfMeasure FROM SC_Data.PurchaseOrderLine "
                                           "WHERE purchaseOrderId = ?", po)}

        def find_line(lines, ref):
            if ref in lines:
                return lines[ref]
            return next((l for l in lines.values() if l["uid"] == ref), None)

        orders = {}
        po_ids = list(dict.fromkeys([p for p in doc.get("orderIds", []) if p]
                                    + [l.get("orderId") for l in doc.get("lines", []) if l.get("orderId")]))
        if not po_ids:
            return finish("rejected", "The document names no purchase order (cac:OrderReference).", doc)
        for p in po_ids:
            o = order(p)
            if not o:
                return finish("rejected", f"Purchase order {p} is not in SCO.", doc)
            if supplier and o["supplier"] != supplier:
                return finish("rejected", f"Purchase order {p} is with {o['supplier']}, not with {supplier}.", doc)
            o["lines"] = lines_of(p)
            orders[p] = o
        supplier = supplier or orders[po_ids[0]]["supplier"]
        doc["supplier"]["id"] = supplier
        who = lookup.SupplierName(supplier) or supplier

        # ---- writing to SCO, each change recorded under this document's key
        now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        paths = {"PurchaseOrderLine": "/purchaseorderlines/", "PurchaseOrder": "/purchaseorders/",
                 "SupplyShipment": "/supplyshipments/", "SupplyShipmentLine": "/supplyshipmentlines/"}
        changed = []

        def record(obj_type, obj_id, field, before, after, reason):
            iris.sql.exec("INSERT INTO OpenOrders_Data.CallChange (issueUid, optionNumber, optionName, decidedBy, decidedAt, "
                          "comment, objectType, objectId, field, \"before\", \"after\", reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                          key, "", kind, who[:128], now, f"UBL {kind} {doc['id']}"[:512], obj_type, obj_id, field,
                          str(before)[:200], str(after)[:200], reason[:500])
            changed.append((obj_type, field))

        def call(method, path, body=None):
            r = json.loads(sco.CallJSON(method, "scdata", path, json.dumps(body) if body is not None else ""))
            if int(r["status"]) not in (200, 201):
                raise RuntimeError(f"SCO refused {method} {path}: {r['body']}")
            return r["body"]

        def put(obj_type, uid, changes, reason):
            obj = call("GET", paths[obj_type] + uid)
            before = {k: obj.get(k) for k in changes}
            changes = {k: v for k, v in changes.items() if not same(before[k], v)}
            if not changes:
                return
            for k in ("ID", "lastUpdatedTime", "recordCreatedTime"):
                obj.pop(k, None)
            obj.update(changes)
            call("PUT", paths[obj_type] + uid, obj)
            for k, v in changes.items():
                record(obj_type, uid, k, before[k], v, reason)

        def same(a, b):
            if a in (None, "") or b in (None, ""):
                return a in (None, "") and b in (None, "")
            try:
                return abs(float(a) - float(b)) < 1e-9
            except (TypeError, ValueError):
                return str(a)[:10] == str(b)[:10] if "T" in str(a) + str(b) else str(a).upper() == str(b).upper()

        def iso(day):
            return f"{day}T00:00:00Z" if day else None

        def valid_day(day):
            try:
                datetime.strptime(day, "%Y-%m-%d")
                return True
            except ValueError:
                return False

        if kind == "OrderResponse":
            po = orders[po_ids[0]]
            code = (doc.get("responseCode") or "").strip().upper()
            accepted, rejected, amended = ("AP", "29", "ACCEPTED"), ("RE", "27", "REJECTED"), ("CA", "30", "AC", "ACCEPTEDWITHCHANGES")
            listed = doc.get("lines") or []
            if not code:
                code = "CA" if any(l.get("quantity") is not None or l.get("deliveryDate") for l in listed) else "AP"
            if code not in accepted + rejected + amended:
                return finish("rejected", f"OrderResponseCode {code} is not one the desk reads (AP accepted, RE rejected, "
                                          "CA accepted with changes).", doc)
            if code in amended and not listed:
                return finish("rejected", "Accepted with changes, but the response names no order line.", doc)
            plan = []
            for l in listed:
                line = find_line(po["lines"], l["orderLineId"])
                if not line:
                    return finish("rejected", f"Order {po['uid']} has no line {l['orderLineId']}.", doc)
                if l.get("productId") and l["productId"] != line["productId"]:
                    return finish("rejected", f"Line {line['lineNumber']} orders {line['productId']}, not {l['productId']}.", doc)
                if l.get("quantity") is not None and l["quantity"] < 0:
                    return finish("rejected", f"Line {line['lineNumber']}: a quantity below zero.", doc)
                if l.get("deliveryDate") and not valid_day(l["deliveryDate"]):
                    return finish("rejected", f"Line {line['lineNumber']}: {l['deliveryDate']} is not a date (YYYY-MM-DD).", doc)
                plan.append((line, l))
            open_lines = [x for x in po["lines"].values() if x["status"].upper() != "CANCELLED"]
            try:
                if code in accepted + rejected:
                    status = "CONFIRMED" if code in accepted else "REJECTED"
                    for line in ([x for x, _ in plan] or open_lines):
                        put("PurchaseOrderLine", line["uid"], {"status": status},
                            f"{who} {'accepted' if status == 'CONFIRMED' else 'rejected'} the order (OrderResponse {doc['id']}).")
                else:
                    named = set()
                    for line, l in plan:
                        named.add(line["uid"])
                        turned_down = (l.get("status") or "").upper() in ("CANCELLED", "REJECTED", "NOTACCEPTED", "DISPUTED", "7")
                        if turned_down:
                            put("PurchaseOrderLine", line["uid"], {"status": "REJECTED"},
                                f"{who} turned line {line['lineNumber']} down (OrderResponse {doc['id']}).")
                            continue
                        changes = {"status": "CONFIRMED"}
                        if l.get("quantity") is not None:
                            unit = line["value"] / line["quantity"] if line["quantity"] else 0
                            changes["quantity"] = round(l["quantity"], 4)
                            changes["value"] = round(unit * l["quantity"], 2)
                        if l.get("deliveryDate"):
                            changes["requestedDeliveryDate"] = iso(l["deliveryDate"])
                        put("PurchaseOrderLine", line["uid"], changes,
                            f"{who} accepted line {line['lineNumber']} with changes (OrderResponse {doc['id']}).")
                    for line in open_lines:
                        if line["uid"] not in named:
                            put("PurchaseOrderLine", line["uid"], {"status": "CONFIRMED"},
                                f"{who} accepted line {line['lineNumber']} as ordered (OrderResponse {doc['id']}).")
            except Exception as e:
                iris.cls("OpenOrders.Buying.CallOptions").Revert(0, key)
                return finish("rejected", f"SCO refused a change, so none was kept: {e}", doc)
            what = "accepted" if code in accepted else "rejected" if code in rejected else "accepted with changes"
            note = f"{who} {what} order {po['uid'][:8]}: " + (f"{len(changed)} field{'s' if len(changed) != 1 else ''} changed in SCO."
                                                               if changed else "nothing in SCO to change.")
            return finish("applied" if changed else "accepted", note, doc)

        # ---- DespatchAdvice
        sh = doc.get("shipment") or {}
        if not doc.get("lines"):
            return finish("rejected", "The shipping notice has no despatch line.", doc)
        eta = sh.get("eta") or str(orders[po_ids[0]]["wanted"] or "")[:10]
        shipped_on = sh.get("despatchDate") or doc.get("issueDate")
        for day, what in ((eta, "estimated arrival"), (shipped_on, "despatch date")):
            if day and not valid_day(day):
                return finish("rejected", f"The {what} {day} is not a date (YYYY-MM-DD).", doc)
        plan = []
        for l in doc["lines"]:
            po = orders.get(l.get("orderId") or po_ids[0])
            line = find_line(po["lines"], l["orderLineId"]) if po else None
            if not line:
                return finish("rejected", f"Order {(po or {}).get('uid', l.get('orderId'))} has no line {l['orderLineId']}.", doc)
            if l.get("productId") and l["productId"] != line["productId"]:
                return finish("rejected", f"Despatch line {l['id']} ships {l['productId']}, but order line {line['lineNumber']} "
                                          f"is for {line['productId']}.", doc)
            if l.get("quantity") is None or l["quantity"] <= 0:
                return finish("rejected", f"Despatch line {l['id']} ships no quantity.", doc)
            if not l.get("id"):
                return finish("rejected", "A despatch line has no cbc:ID.", doc)
            plan.append((po, line, l))
        carrier = sh.get("carrierId") or ""
        if carrier and not list(iris.sql.exec("SELECT 1 FROM SC_Data.Carrier WHERE uid = ?", carrier)):
            carrier = ""
        ship_uid = f"UBL-{supplier}-{doc['id']}"[:80]
        first = orders[po_ids[0]]
        reason = f"Shipping notice {doc['id']} from {who}."
        try:
            got = json.loads(sco.CallJSON("GET", "scdata", f"/supplyshipments/{ship_uid}", ""))
            fields = {"status": "SHIPPED", "estimatedTimeOfArrival": iso(eta), "actualShipDate": iso(shipped_on)}
            if int(got["status"]) == 200:
                put("SupplyShipment", ship_uid, fields, reason)
            else:
                body = dict(fields, uid=ship_uid, supplierId=supplier, destinationLocationId=first["shipTo"] or "LOC-WARE-001",
                            requestedTimeOfArrival=iso(str(first["wanted"] or "")[:10]), notes=f"UBL DespatchAdvice {doc['id']}",
                            externalShipmentID=sh.get("id") or doc["id"])
                if len(po_ids) == 1:
                    body["purchaseOrder"] = first["uid"]
                if carrier:
                    body["carrierId"] = carrier
                call("POST", "/supplyshipments", {k: v for k, v in body.items() if v not in (None, "")})
                record("SupplyShipment", ship_uid, "(created)", "", ship_uid, reason)
            for po, line, l in plan:
                line_uid = f"{ship_uid}-{l['id']}"[:80]
                got = json.loads(sco.CallJSON("GET", "scdata", f"/supplyshipmentlines/{line_uid}", ""))
                if int(got["status"]) == 200:
                    put("SupplyShipmentLine", line_uid, {"quantityShipped": round(l["quantity"], 4)}, reason)
                else:
                    call("POST", "/supplyshipmentlines", {
                        "uid": line_uid, "supplyShipmentId": ship_uid, "lineNumber": str(l["id"]), "productId": line["productId"],
                        "purchaseOrderId": po["uid"], "purchaseOrderLineId": line["uid"], "purchaseOrderLineNumber": line["lineNumber"],
                        "quantityShipped": round(l["quantity"], 4), "unitOfMeasure": line["unit"]})
                    record("SupplyShipmentLine", line_uid, "(created)", "", line_uid, reason)
            # The order is now partly or fully shipped, counting every shipment SCO has for it.
            for p, po in orders.items():
                if po["status"].upper() not in ("OPEN", "PARTIALSHIP"):
                    continue
                shipped = {r[0]: float(r[1] or 0) for r in iris.sql.exec(
                    "SELECT %EXACT(purchaseOrderLineId), SUM(quantityShipped) FROM SC_Data.SupplyShipmentLine "
                    "WHERE purchaseOrderId = ? GROUP BY purchaseOrderLineId", p)}
                live = [x for x in po["lines"].values() if x["status"].upper() not in ("CANCELLED", "REJECTED")]
                full = all(shipped.get(x["uid"], 0) >= x["quantity"] - 1e-9 for x in live)
                put("PurchaseOrder", p, {"orderStatus": "FULLSHIP" if full else "PARTIALSHIP"}, reason)
        except Exception as e:
            iris.cls("OpenOrders.Buying.CallOptions").Revert(0, key)
            return finish("rejected", f"SCO refused a change, so none was kept: {e}", doc)
        units = sum(l["quantity"] for _, _, l in plan)
        note = (f"{who} shipped {units:,.0f} units on {len(plan)} line{'s' if len(plan) != 1 else ''}, arriving {eta}: "
                f"shipment {ship_uid} " + ("created in SCO." if ("SupplyShipment", "(created)") in changed
                                            else "updated in SCO." if changed else "already in SCO as sent."))
        return finish("applied" if changed else "accepted", note, doc)

    try:
        return work()
    except Exception as e:
        # Anything unexpected: what was written is put back, and the document is kept with the reason.
        import traceback
        iris.cls("%SYS.System").WriteToConsoleLog(f"Open Orders: UBL document {mid}: {traceback.format_exc()[-900:]}", 0, 1)
        iris.cls("OpenOrders.Buying.CallOptions").Revert(0, key)
        return finish("rejected", f"Could not be carried out in SCO, so nothing was kept: {e}")
}

}
