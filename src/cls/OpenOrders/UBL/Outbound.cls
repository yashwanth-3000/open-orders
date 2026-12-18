/// The documents the desk sends its suppliers when a call changes their purchase orders.
/// <p>After <class>OpenOrders.Buying.CallOptions</class> has written a decision to SCO, <method>Prepare</method>
/// writes one document per purchase order it touched, from the lines as SCO now holds them: an
/// OrderCancellation when every line of the order is cancelled, otherwise an OrderChange with the changed
/// lines (their quantity, part and delivery date, and Cancelled or Revised). Undo prepares an OrderChange
/// that gives the supplier the lines as they were again. The documents wait as "queued" until the
/// production's file operation (<class>OpenOrders.UBL.FileOperation</class>) has written them.</p>
Class OpenOrders.UBL.Outbound
{

/// The production items: the file operation that sends documents, and the service that hands it the
/// documents prepared outside a business process (by Undo).
Parameter OPERATION = "Open Orders UBL Out";

Parameter SENDER = "Open Orders UBL Send";

/// <var>spec</var> is JSON {issueUid, note, lines: {lineUid: why}}. Returns the new documents' ids,
/// comma-separated.
ClassMethod Prepare(spec As %String) As %String [ Language = python ]
{
    import iris, json
    from datetime import datetime, timezone

    s = json.loads(spec)
    lookup = iris.cls("OpenOrders.Util.Lookup")
    ubl = iris.cls("OpenOrders.UBL.Document")
    buyer = {"id": ubl._GetParameter("BUYERID"), "name": ubl._GetParameter("BUYERNAME")}
    now = datetime.now(timezone.utc)
    why = s.get("lines") or {}
    if not why:
        return ""
    marks = ",".join("?" * len(why))
    by_po = {}
    for po, uid in iris.sql.exec(f"SELECT %EXACT(purchaseOrderId), %EXACT(uid) FROM SC_Data.PurchaseOrderLine WHERE uid IN ({marks})",
                                 *why.keys()):
        by_po.setdefault(po, []).append(uid)
    ids = []
    for po, changed in sorted(by_po.items()):
        head = list(iris.sql.exec("SELECT %EXACT(supplierId), orderPlacedDate, requestedDeliveryDate FROM SC_Data.PurchaseOrder "
                                  "WHERE uid = ?", po))
        if not head:
            continue
        supplier, placed, wanted = head[0]
        lines = list(iris.sql.exec("SELECT %EXACT(uid), lineNumber, %EXACT(productId), quantity, status, requestedDeliveryDate, "
                                   "unitOfMeasure FROM SC_Data.PurchaseOrderLine WHERE purchaseOrderId = ? ORDER BY lineNumber", po))
        cancelled = all((l[4] or "").upper() == "CANCELLED" for l in lines)
        sent = list(iris.sql.exec("SELECT COUNT(*) FROM OpenOrders_Data.UBLMessage WHERE direction = 'out' AND purchaseOrderId = ?", po))[0][0]
        changes = list(iris.sql.exec("SELECT COUNT(*) FROM OpenOrders_Data.UBLMessage WHERE direction = 'out' AND purchaseOrderId = ? "
                                     "AND docType = 'OrderChange'", po))[0][0]
        kind = "OrderCancellation" if cancelled else "OrderChange"
        doc = {"docType": kind, "id": f"{'OCN' if cancelled else 'OC'}-{po[:8].upper()}-{int(sent) + 1}",
               "uuid": None, "issueDate": now.strftime("%Y-%m-%d"), "issueTime": now.strftime("%H:%M:%S"),
               "notes": [s.get("note")] if s.get("note") else [], "orderId": po, "orderIssueDate": str(placed or "")[:10] or None,
               "buyer": buyer, "supplier": {"id": supplier, "name": lookup.SupplierName(supplier)}}
        if cancelled:
            doc["cancellationNote"] = " ".join(dict.fromkeys(why[u].rstrip(".;") + "." for u in changed if why.get(u)))[:1000] or "Order cancelled by the buyer."
        else:
            doc["sequence"] = int(changes) + 1
            doc["lines"] = [{"id": l[1], "status": "Cancelled" if (l[4] or "").upper() == "CANCELLED" else "Revised",
                             "quantity": float(l[3] or 0), "unit": "EA" if (l[6] or "Each") == "Each" else l[6],
                             "deliveryDate": str(l[5] or wanted or "")[:10] or None, "note": (why.get(l[0]) or "")[:500] or None,
                             "item": {"id": l[2], "name": lookup.ProductName(l[2])}}
                            for l in lines if l[0] in changed]
        xml = ubl.Build(json.dumps(doc))
        msg = iris.cls("OpenOrders.Data.UBLMessage")._New()
        msg.direction, msg.status, msg.docType, msg.docId = "out", "queued", kind, doc["id"]
        msg.supplierId, msg.purchaseOrderId, msg.issueUid = supplier, po, s.get("issueUid") or ""
        msg.note = (f"Cancels order {po[:8]}." if cancelled else
                    f"Changes {len(doc['lines'])} line{'s' if len(doc['lines']) != 1 else ''} of order {po[:8]}.")
        msg.xml.Write(xml)
        st = msg._Save()
        if not iris.cls("%SYSTEM.Status").IsOK(st):
            raise RuntimeError(iris.cls("%SYSTEM.Status").GetErrorText(st))
        ids.append(str(msg._Id()))
    return ",".join(ids)
}

/// The documents of a call still waiting to be sent, comma-separated.
ClassMethod Queued(issueUid As %String) As %String
{
    set ids = ""
    set rs = ##class(%SQL.Statement).%ExecDirect(, "SELECT ID FROM OpenOrders_Data.UBLMessage WHERE direction = 'out' AND status = 'queued' AND issueUid = ? ORDER BY ID", issueUid)
    while rs.%Next() { set ids = ids_$select(ids = "": "", 1: ",")_rs.ID }
    return ids
}

/// Sends a call's queued documents through the production, from outside a business process.
/// Returns how many were handed over.
ClassMethod SendQueued(issueUid As %String) As %Integer
{
    set ids = ..Queued(issueUid), n = 0
    quit:ids="" 0
    $$$ThrowOnError(##class(Ens.Director).CreateBusinessService(..#SENDER, .service))
    for i = 1:1:$length(ids, ",") {
        $$$ThrowOnError(service.ProcessInput(##class(OpenOrders.UBL.Message).For($piece(ids, ",", i))))
        set n = n + 1
    }
    return n
}

}
