/// Writes and reads OASIS UBL 2.1 documents: the four the desk exchanges with its suppliers.
/// <ul>
/// <li>OrderChange and OrderCancellation, buyer to supplier, when a call changes purchase orders.</li>
/// <li>OrderResponse and DespatchAdvice, supplier to buyer: the answer to an order, and the shipping notice.</li>
/// </ul>
/// Each document is in its UBL namespace (urn:oasis:names:specification:ubl:schema:xsd:{type}-2),
/// with the common aggregate (cac) and basic (cbc) components, UBLVersionID 2.1, and its elements in
/// the order the UBL 2.1 schema lays down. tests/check_ubl.py validates them against the official XSDs.
///
/// <p>Parties are identified by their SCO ids: the supplier by its SCO supplier id, the buyer as
/// CrunchCo. An order is referred to by its SCO purchase order id, a line by its SCO line number.</p>
Class OpenOrders.UBL.Document
{

/// The document types read and written, with the direction each one travels.
Parameter TYPES = "OrderChange:out,OrderCancellation:out,OrderResponse:in,DespatchAdvice:in";

/// The buyer, as it appears in every document.
Parameter BUYERID = "CRUNCHCO";

Parameter BUYERNAME = "CrunchCo";

/// One document as XML from a JSON description (see the Python below for the fields of each type).
ClassMethod Build(spec As %String) As %String [ Language = python ]
{
    import json
    from xml.sax.saxutils import escape, quoteattr

    s = json.loads(spec)
    kind = s["docType"]
    CAC = "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
    CBC = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"

    def el(tag, *children, text=None, **attrs):
        return (tag, text, [c for c in children if c is not None], attrs)

    def b(tag, value, **attrs):
        """A basic component, left out when it has no value."""
        if value is None or value == "":
            return None
        return el("cbc:" + tag, text=str(value), **attrs)

    def a(tag, *children):
        """An aggregate component, left out when it holds nothing."""
        kids = [c for c in children if c is not None]
        return el("cac:" + tag, *kids) if kids else None

    def qty(tag, value, unit):
        if value is None or value == "":
            return None
        v = float(value)
        return b(tag, int(v) if v == int(v) else round(v, 4), unitCode=unit or "EA")

    def party(p):
        return a("Party", a("PartyIdentification", b("ID", p.get("id"))), a("PartyName", b("Name", p.get("name"))))

    def item(i):
        return a("Item", b("Name", i.get("name")), a("BuyersItemIdentification", b("ID", i.get("id"))))

    def order_ref(order_id, issue_date=None):
        return a("OrderReference", b("ID", order_id), b("IssueDate", issue_date))

    buyer = s.get("buyer") or {}
    supplier = s.get("supplier") or {}
    head = [b("UBLVersionID", "2.1"), b("CustomizationID", s.get("customization")), b("ProfileID", s.get("profile"))]
    notes = [b("Note", n) for n in (s.get("notes") or [])]

    if kind == "OrderChange":
        lines = []
        for l in s["lines"]:
            lines.append(a("OrderLine", a("LineItem",
                b("ID", l["id"]), b("Note", l.get("note")), b("LineStatusCode", l.get("status")),
                qty("Quantity", l.get("quantity"), l.get("unit")),
                a("Delivery", a("RequestedDeliveryPeriod", b("EndDate", l.get("deliveryDate")))),
                item(l.get("item") or {}))))
        body = head + [b("ID", s["id"]), b("UUID", s.get("uuid")), b("IssueDate", s["issueDate"]), b("IssueTime", s.get("issueTime")),
                       b("SequenceNumberID", s.get("sequence", 1))] + notes + [
            order_ref(s["orderId"], s.get("orderIssueDate")),
            el("cac:BuyerCustomerParty", party(buyer)), el("cac:SellerSupplierParty", party(supplier))] + lines
    elif kind == "OrderCancellation":
        body = head + [b("ID", s["id"]), b("UUID", s.get("uuid")), b("IssueDate", s["issueDate"]), b("IssueTime", s.get("issueTime"))] + notes + [
            b("CancellationNote", s.get("cancellationNote") or "Order cancelled by the buyer."),
            order_ref(s["orderId"], s.get("orderIssueDate")),
            el("cac:BuyerCustomerParty", party(buyer)), el("cac:SellerSupplierParty", party(supplier))]
    elif kind == "OrderResponse":
        lines = []
        for l in s.get("lines") or []:
            lines.append(a("OrderLine", a("LineItem",
                b("ID", l["id"]), b("Note", l.get("note")), b("LineStatusCode", l.get("status")),
                qty("Quantity", l.get("quantity"), l.get("unit")),
                a("Delivery", a("PromisedDeliveryPeriod", b("EndDate", l.get("deliveryDate")))),
                item(l.get("item") or {})),
                a("OrderLineReference", b("LineID", l.get("orderLineId") or l["id"]))))
        body = head + [b("ID", s["id"]), b("UUID", s.get("uuid")), b("IssueDate", s["issueDate"]), b("IssueTime", s.get("issueTime")),
                       b("OrderResponseCode", s.get("responseCode"))] + notes + [
            order_ref(s["orderId"], s.get("orderIssueDate")),
            el("cac:SellerSupplierParty", party(supplier)), el("cac:BuyerCustomerParty", party(buyer))] + lines
    elif kind == "DespatchAdvice":
        sh = s.get("shipment") or {}
        lines = []
        for l in s["lines"]:
            lines.append(el("cac:DespatchLine",
                b("ID", l["id"]), b("Note", l.get("note")), qty("DeliveredQuantity", l.get("quantity"), l.get("unit")),
                el("cac:OrderLineReference", b("LineID", l["orderLineId"]), order_ref(l.get("orderId") or s.get("orderId"))),
                item(l.get("item") or {})))
        delivery = a("Delivery",
                     a("EstimatedDeliveryPeriod", b("StartDate", sh.get("eta")), b("EndDate", sh.get("eta"))),
                     a("CarrierParty", a("PartyIdentification", b("ID", sh.get("carrierId")))),
                     a("Despatch", b("ActualDespatchDate", sh.get("despatchDate"))))
        body = head + [b("ID", s["id"]), b("UUID", s.get("uuid")), b("IssueDate", s["issueDate"]), b("IssueTime", s.get("issueTime")),
                       b("DespatchAdviceTypeCode", s.get("typeCode"))] + notes + [
            order_ref(s["orderId"]) if s.get("orderId") else None,
            el("cac:DespatchSupplierParty", party(supplier)), el("cac:DeliveryCustomerParty", party(buyer)),
            a("Shipment", b("ID", sh.get("id") or s["id"]), delivery)] + lines
    else:
        raise ValueError(f"not a document type this desk writes: {kind}")

    root = el(kind, *body, xmlns=f"urn:oasis:names:specification:ubl:schema:xsd:{kind}-2")
    root[3]["xmlns:cac"] = CAC
    root[3]["xmlns:cbc"] = CBC
    out = ['<?xml version="1.0" encoding="UTF-8"?>']

    def write(node, depth):
        tag, text, kids, attrs = node
        pad = "  " * depth
        at = "".join(f" {k}={quoteattr(str(v))}" for k, v in attrs.items())
        if kids:
            out.append(f"{pad}<{tag}{at}>")
            for k in kids:
                write(k, depth + 1)
            out.append(f"{pad}</{tag}>")
        else:
            out.append(f"{pad}<{tag}{at}>{escape(text or '')}</{tag}>")
    write(root, 0)
    return "\n".join(out) + "\n"
}

/// Reads an incoming document. Returns JSON: {docType, id, issueDate, version, orderIds, supplier {id,
/// name}, buyer, responseCode, notes, lines [...], shipment {...}}, or {error} when it is not well-formed
/// XML or not a UBL 2.1 document. Whether it fits SCO's data is checked by <class>OpenOrders.UBL.Inbound</class>.
ClassMethod Parse(xml As %String) As %String [ Language = python ]
{
    import json, re

    CAC = "{urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2}"
    CBC = "{urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2}"
    # Entities and DTDs are refused before anything is read: a document from outside must not make the
    # parser fetch files or expand entities without end.
    if re.search(r"<!(DOCTYPE|ENTITY)", xml or "", re.I):
        return json.dumps({"error": "documents with a DOCTYPE or entities are not accepted"})
    try:
        try:
            from defusedxml import ElementTree as ET
        except ImportError:
            import xml.etree.ElementTree as ET
        root = ET.fromstring((xml or "").encode("utf-8"))
    except Exception as e:
        return json.dumps({"error": f"not well-formed XML: {e}"})
    m = re.fullmatch(r"\{urn:oasis:names:specification:ubl:schema:xsd:(\w+)-2\}(\w+)", root.tag)
    if not m or m.group(1) != m.group(2):
        return json.dumps({"error": f"not a UBL document: root element {root.tag}"})
    kind = m.group(1)

    def text(node, path):
        found = node.find(path.replace("cac:", CAC).replace("cbc:", CBC)) if node is not None else None
        return (found.text or "").strip() if found is not None and found.text else ""

    def all_(node, path):
        return node.findall(path.replace("cac:", CAC).replace("cbc:", CBC))

    def number(node, path):
        t = text(node, path)
        try:
            return float(t) if t else None
        except ValueError:
            raise ValueError(f"{path.split(':')[-1]} is not a number: {t!r}")

    def party(node, path):
        return {"id": text(node, path + "/cac:Party/cac:PartyIdentification/cbc:ID"),
                "name": text(node, path + "/cac:Party/cac:PartyName/cbc:Name")}

    out = {"docType": kind, "id": text(root, "cbc:ID"), "issueDate": text(root, "cbc:IssueDate"),
           "version": text(root, "cbc:UBLVersionID"), "notes": [n.text or "" for n in all_(root, "cbc:Note")],
           "orderIds": [text(r, "cbc:ID") for r in all_(root, "cac:OrderReference")]}
    try:
        if kind == "OrderResponse":
            out["supplier"] = party(root, "cac:SellerSupplierParty")
            out["buyer"] = party(root, "cac:BuyerCustomerParty")
            out["responseCode"] = text(root, "cbc:OrderResponseCode")
            out["lines"] = []
            for ol in all_(root, "cac:OrderLine"):
                li = ol.find(CAC + "LineItem")
                period = "cac:Delivery/cac:PromisedDeliveryPeriod/"
                out["lines"].append({
                    "id": text(li, "cbc:ID"), "orderLineId": text(ol, "cac:OrderLineReference/cbc:LineID") or text(li, "cbc:ID"),
                    "status": text(li, "cbc:LineStatusCode"), "quantity": number(li, "cbc:Quantity"),
                    "deliveryDate": text(li, period + "cbc:EndDate") or text(li, period + "cbc:StartDate")
                                    or text(li, "cac:Delivery/cbc:LatestDeliveryDate"),
                    "productId": text(li, "cac:Item/cac:BuyersItemIdentification/cbc:ID"), "note": text(li, "cbc:Note")})
        elif kind == "DespatchAdvice":
            out["supplier"] = party(root, "cac:DespatchSupplierParty")
            out["buyer"] = party(root, "cac:DeliveryCustomerParty")
            sh = root.find(CAC + "Shipment")
            period = "cac:Delivery/cac:EstimatedDeliveryPeriod/"
            out["shipment"] = {"id": text(sh, "cbc:ID"), "eta": text(sh, period + "cbc:EndDate") or text(sh, period + "cbc:StartDate"),
                               "despatchDate": text(sh, "cac:Delivery/cac:Despatch/cbc:ActualDespatchDate"),
                               "carrierId": text(sh, "cac:Delivery/cac:CarrierParty/cac:PartyIdentification/cbc:ID")}
            out["lines"] = []
            for dl in all_(root, "cac:DespatchLine"):
                ref = dl.find(CAC + "OrderLineReference")
                out["lines"].append({
                    "id": text(dl, "cbc:ID"), "quantity": number(dl, "cbc:DeliveredQuantity"),
                    "orderLineId": text(ref, "cbc:LineID"),
                    "orderId": text(ref, "cac:OrderReference/cbc:ID") or (out["orderIds"][0] if out["orderIds"] else ""),
                    "productId": text(dl, "cac:Item/cac:BuyersItemIdentification/cbc:ID")})
        elif kind in ("OrderChange", "OrderCancellation"):
            out["supplier"] = party(root, "cac:SellerSupplierParty")
            out["buyer"] = party(root, "cac:BuyerCustomerParty")
            out["lines"] = [{"id": text(ol, "cac:LineItem/cbc:ID"), "status": text(ol, "cac:LineItem/cbc:LineStatusCode"),
                             "quantity": number(ol, "cac:LineItem/cbc:Quantity"),
                             "productId": text(ol, "cac:LineItem/cac:Item/cac:BuyersItemIdentification/cbc:ID")}
                            for ol in all_(root, "cac:OrderLine")]
    except ValueError as e:
        return json.dumps({"error": str(e), "docType": kind, "id": out["id"]})
    return json.dumps(out)
}

}
