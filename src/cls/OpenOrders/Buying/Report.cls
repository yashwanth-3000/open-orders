/// The purchase order review as one JSON document: totals, the projection of every part, and the
/// decision for every open purchase order line, grouped the way a buyer works through them.
Class OpenOrders.Buying.Report
{

/// Each supplier's notice history and the notice it needs, and for every shortage week the last day
/// to place a new order with each supplier.
ClassMethod Suppliers() As %String [ Language = python ]
{
    import iris, json
    from collections import defaultdict
    from datetime import date, timedelta

    lookup = iris.cls("OpenOrders.Util.Lookup")
    rule = json.loads(iris.cls("OpenOrders.Buying.Notice").Rule())

    def iso(v):
        text = str(v)
        return (date(1840, 12, 31) + timedelta(days=int(text))).isoformat() if text.isdigit() else text[:10]

    suppliers = []
    for sid, s in sorted(rule["suppliers"].items()):
        history = [{"noticeDays": int(d), **g} for d, g in sorted(s["byNotice"].items(), key=lambda kv: int(kv[0]))]
        total = sum(g["shipments"] for g in history)
        suppliers.append({
            "supplierId": sid, "supplier": lookup.SupplierName(sid), "noticeNeeded": s["needs"],
            "shipments": total, "onTimeRate": round(100.0 * sum(g["onTime"] for g in history) / total, 1),
            "byNotice": history,
        })
    weeks = defaultdict(list)
    for part, needed_by, units, sid, days, order_by, rate, worst, too_late in iris.sql.exec(
            "SELECT %EXACT(productId), neededBy, units, %EXACT(supplierId), noticeDays, orderBy, onTimeRate, "
            "worstDaysLate, tooLate FROM OpenOrders_Data.OrderBy ORDER BY neededBy, productId, orderBy DESC, supplierId"):
        weeks[(iso(needed_by), part, float(units))].append({
            "supplierId": sid, "supplier": lookup.SupplierName(sid), "noticeDays": int(days),
            "orderBy": iso(order_by), "onTimeRate": float(rate), "worstDaysLate": int(worst), "tooLate": bool(too_late)})
    shortages = [{"productId": part, "name": lookup.ProductName(part), "neededBy": needed_by, "units": units,
                  "orderBy": options} for (needed_by, part, units), options in sorted(weeks.items())]
    return json.dumps({
        "asOf": iris.cls("OpenOrders.Util.Dates")._GetParameter("ASOF"),
        "rule": {"target": rule["target"], "minShipments": rule["minShipments"], "cap": rule["cap"]},
        "suppliers": suppliers, "shortages": shortages,
    })
}

ClassMethod Build(decision As %String = "", supplier As %String = "") As %String [ Language = python ]
{
    import iris, json
    from datetime import date, timedelta

    lookup = iris.cls("OpenOrders.Util.Lookup")

    def iso(v):
        if v in (None, ""):
            return None
        text = str(v)
        return (date(1840, 12, 31) + timedelta(days=int(text))).isoformat() if text.isdigit() else text[:10]

    num = lambda v: float(v) if v not in (None, "") else None
    summary = json.loads(iris.gref("^OpenOrders.Review")["summary"] or "{}")

    parts = []
    for row in iris.sql.exec(
            "SELECT %EXACT(productId), lowerThreshold, upperThreshold, onHand, usableToday, needed, inboundInTransit, "
            "inboundOnOrder, firstShort, shortUnits, endStock, unusedInbound, wasteUnits, unitCost, "
            "shortBeforeSubstitutes, substitutedUnits, givenAsSubstitute FROM OpenOrders_Data.PartPlan ORDER BY productId"):
        (p, lo, hi, on_hand, usable, needed, transit, on_order, first, short, end, unused, waste, unit,
         short_before, substituted, given) = row
        weeks = [{"weekStart": iso(w), "needed": num(n), "receipts": num(r), "shortUnits": num(s), "endStock": num(e)}
                 for w, n, r, s, e in iris.sql.exec(
                     "SELECT weekStart, needed, receipts, shortUnits, endStock FROM OpenOrders_Data.PlanWeek "
                     "WHERE productId = ? ORDER BY weekStart", p)]
        parts.append({
            "productId": p, "name": lookup.ProductName(p), "lowerThreshold": num(lo), "upperThreshold": num(hi),
            "onHand": num(on_hand), "usableToday": num(usable), "needed": num(needed),
            "inboundInTransit": num(transit), "inboundOnOrder": num(on_order),
            "inboundVsNeed": round((num(transit) + num(on_order)) / num(needed), 1) if num(needed) else None,
            "firstShort": iso(first), "shortUnits": num(short), "endStock": num(end),
            "unusedInbound": num(unused), "wasteUnits": num(waste), "unitCost": num(unit),
            "shortBeforeSubstitutes": num(short_before), "substitutedUnits": num(substituted),
            "givenAsSubstitute": num(given), "weeks": weeks,
        })

    # Approved substitutes used, per short part, basket and substitute, with the lots they come from.
    substitutes = {}
    for (day_, p, basket, sub, lot, expires, part_units, sub_units, saved) in iris.sql.exec(
            "SELECT swapDay, %EXACT(productId), %EXACT(basketId), %EXACT(substituteId), %EXACT(lotUid), lotExpires, "
            "partUnits, substituteUnits, savedValue FROM OpenOrders_Data.Substitution ORDER BY swapDay, productId, basketId"):
        e = substitutes.setdefault((p, basket, sub), {
            "productId": p, "name": lookup.ProductName(p), "basketId": basket, "basket": lookup.ProductName(basket),
            "substituteId": sub, "substitute": lookup.ProductName(sub), "from": iso(day_), "to": iso(day_),
            "partUnits": 0.0, "substituteUnits": 0.0, "savedValue": 0.0, "lots": {}})
        e["to"] = iso(day_)
        e["partUnits"] += float(part_units)
        e["substituteUnits"] += float(sub_units)
        e["savedValue"] += float(saved)
        l = e["lots"].setdefault(lot, {"lotUid": lot, "expires": iso(expires), "units": 0.0})
        l["units"] += float(sub_units)
    for e in substitutes.values():
        for k in ("partUnits", "substituteUnits", "savedValue"):
            e[k] = round(e[k], 2)
        e["lots"] = [{**l, "units": round(l["units"], 2)} for l in e["lots"].values()]

    sql = ("SELECT %EXACT(purchaseOrderLineId), %EXACT(purchaseOrderId), %EXACT(supplierId), %EXACT(productId), "
           "orderStatus, requestShipDate, requestedDelivery, openQty, usedQty, firstUsed, unitCost, openValue, "
           "unneededValue, changeable, decision, keepQty, switchProductId, switchQty, noticeDays, worstArrival, reason "
           "FROM OpenOrders_Data.POLineReview WHERE 1 = 1")
    args = []
    if decision:
        sql += " AND decision = ?"
        args.append(decision)
    if supplier:
        sql += " AND supplierId = ?"
        args.append(supplier)
    sql += " ORDER BY requestedDelivery, purchaseOrderId, purchaseOrderLineId"
    lines = []
    for row in iris.sql.exec(sql, *args):
        (uid, po, sup, p, status, ship_by, wanted, open_qty, used, first, unit, open_value, unneeded,
         changeable, dec, keep, switch_to, switch_qty, notice, worst_arrival, reason) = row
        lines.append({
            "purchaseOrderLineId": uid, "purchaseOrderId": po, "supplierId": sup, "supplier": lookup.SupplierName(sup),
            "productId": p, "name": lookup.ProductName(p), "orderStatus": status,
            "requestShipDate": iso(ship_by), "requestedDelivery": iso(wanted),
            "openQty": num(open_qty), "usedQty": num(used), "firstUsed": iso(first), "unitCost": num(unit),
            "openValue": num(open_value), "unneededValue": num(unneeded), "changeable": bool(changeable),
            "decision": dec, "keepQty": num(keep), "switchProductId": switch_to or None,
            "switchName": lookup.ProductName(switch_to) if switch_to else None,
            "switchQty": num(switch_qty),
            "noticeDays": int(notice) if notice not in (None, "") else None, "worstArrival": iso(worst_arrival),
            "reason": reason,
        })

    by_supplier = {}
    for l in lines:
        s = by_supplier.setdefault(l["supplierId"], {"supplierId": l["supplierId"], "supplier": l["supplier"],
                                                     "lines": 0, "openValue": 0.0, "unneededValue": 0.0, "decisions": {}})
        s["lines"] += 1
        s["openValue"] = round(s["openValue"] + (l["openValue"] or 0), 2)
        s["unneededValue"] = round(s["unneededValue"] + (l["unneededValue"] or 0), 2)
        s["decisions"][l["decision"]] = s["decisions"].get(l["decision"], 0) + 1

    return json.dumps({
        "asOf": iris.cls("OpenOrders.Util.Dates")._GetParameter("ASOF"),
        "horizon": iris.cls("OpenOrders.Buying.Projection")._GetParameter("HORIZON"),
        "summary": summary, "parts": parts, "substitutes": list(substitutes.values()),
        "suppliers": sorted(by_supplier.values(), key=lambda s: -s["unneededValue"]),
        "lines": lines,
    })
}

}
