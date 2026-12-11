/// Turns the projection into a decision for every open purchase order line.
///
/// <ul>
/// <li><b>Keep</b>: every unit still to come is used before the end of the horizon.</li>
/// <li><b>Reduce</b>: only part of it is used; keep that much.</li>
/// <li><b>Stop</b>: none of it is used before the end of the horizon.</li>
/// <li><b>Switch</b>: none of it is used, and a part that runs short can be ordered on this line
/// instead. Each supplier sells every part, at one price per part, so switching a line keeps the
/// supplier and the delivery date and spends no more than the line already does.</li>
/// <li><b>Ask</b>: none or only part of it is used, but the line can no longer simply be changed
/// (the order is partly shipped, or the supplier was due to ship already): ask the supplier.</li>
/// </ul>
///
/// Shortages are covered week by week, earliest first, from lines that would be stopped and that
/// arrive by the first short day of that week.
Class OpenOrders.Buying.Review
{

/// Applies the decisions to OpenOrders_Data.POLineReview and returns a JSON summary.
ClassMethod Run() As %String [ Language = python ]
{
    import iris, json, math
    from collections import defaultdict
    from datetime import date, timedelta

    lookup = iris.cls("OpenOrders.Util.Lookup")
    q = lambda sql, *a: list(iris.sql.exec(sql, *a))
    def to_day(v):
        """A %Date column comes back as its internal day number ($HOROLOG) or as an ISO string."""
        if v in (None, ""):
            return None
        text = str(v)
        return date(1840, 12, 31) + timedelta(days=int(text)) if text.isdigit() else date.fromisoformat(text[:10])
    cost = {p: float(c) for p, c in q("SELECT %EXACT(productId), unitCost FROM OpenOrders_Data.PartPlan")}

    lines = {}
    for (uid, po, supplier, part, status, open_qty, used, first_used, changeable, ship_by, wanted) in q(
            "SELECT %EXACT(purchaseOrderLineId), %EXACT(purchaseOrderId), %EXACT(supplierId), %EXACT(productId), "
            "orderStatus, openQty, usedQty, firstUsed, changeable, requestShipDate, requestedDelivery "
            "FROM OpenOrders_Data.POLineReview"):
        lines[uid] = {"po": po, "supplier": supplier, "part": part, "status": status,
                      "open": float(open_qty), "used": float(used or 0),
                      "firstUsed": to_day(first_used), "changeable": int(changeable or 0) == 1,
                      "shipBy": to_day(ship_by), "wanted": to_day(wanted)}

    def units(n):
        return f"{n:,.0f}"

    for uid, l in lines.items():
        name = lookup.ProductName(l["part"])
        unused = l["open"] - l["used"]
        if unused < 0.5:
            l["decision"] = "Keep"
            l["reason"] = f"All {units(l['open'])} {name} are used, the first on {l['firstUsed']:%a %d %b}."
        elif not l["changeable"]:
            l["decision"] = "Ask"
            why = ("the order is already partly shipped" if l["status"] == "PARTIALSHIP"
                   else f"the supplier was due to ship it on {l['shipBy']:%d %b}")
            hold = "them" if l["used"] < 0.5 else f"the {units(unused)} not needed"
            l["reason"] = (f"{units(unused)} of {units(l['open'])} {name} are not used by 31 Jan, but {why}: "
                           f"ask the supplier whether they can still hold {hold}.")
        elif l["used"] >= 0.5:
            l["decision"] = "Reduce"
            l["keepQty"] = math.ceil(l["used"] - 1e-9)
            l["reason"] = (f"Only {units(l['keepQty'])} of {units(l['open'])} {name} are used by 31 Jan; "
                           f"the stock and earlier deliveries cover the rest.")
        else:
            l["decision"] = "Stop"
            l["reason"] = (f"None of the {units(l['open'])} {name} are used by 31 Jan: stock and earlier deliveries "
                           f"cover every need of this part.")

    # Shortages, week by week: units short and the first short day of the week.
    tranches = []
    for part, first_short in q("SELECT %EXACT(productId), firstShort FROM OpenOrders_Data.PartPlan WHERE shortUnits > 0"):
        first_short = to_day(first_short)
        for week, short in q("SELECT weekStart, shortUnits FROM OpenOrders_Data.PlanWeek "
                             "WHERE productId = ? AND shortUnits > 0 ORDER BY weekStart", part):
            needed_by = max(to_day(week), first_short)
            tranches.append({"part": part, "neededBy": needed_by, "units": math.ceil(float(short) - 1e-9)})
    tranches.sort(key=lambda t: (t["neededBy"], t["part"]))

    pool = sorted((uid for uid, l in lines.items() if l["decision"] == "Stop"),
                  key=lambda uid: (lines[uid]["wanted"], uid))
    for t in tranches:
        target, left = t["part"], t["units"]
        t["covered"] = 0
        for uid in pool:
            if left <= 0:
                break
            l = lines[uid]
            if l["decision"] != "Stop" or l["wanted"] > t["neededBy"]:
                continue
            budget = l["open"] * cost[l["part"]]
            take = min(left, math.floor(budget / cost[target] + 1e-9))
            if take <= 0:
                continue
            l.update(decision="Switch", switchProductId=target, switchQty=take)
            l["reason"] = (f"Order {units(take)} {lookup.ProductName(target)} on this line instead of "
                           f"{units(l['open'])} {lookup.ProductName(l['part'])}, which are not used by 31 Jan. "
                           f"It arrives by {l['wanted']:%d %b}, in time for the shortage from {t['neededBy']:%d %b}.")
            left -= take
            t["covered"] += take
        t["uncovered"] = left

    for uid, l in lines.items():
        sets = {"decision": l["decision"], "reason": l["reason"][:500]}
        if "keepQty" in l:
            sets["keepQty"] = l["keepQty"]
        if "switchProductId" in l:
            sets["switchProductId"] = l["switchProductId"]
            sets["switchQty"] = l["switchQty"]
        iris.sql.exec("UPDATE OpenOrders_Data.POLineReview SET keepQty = NULL, switchProductId = NULL, switchQty = NULL "
                      "WHERE purchaseOrderLineId = ?", uid)
        iris.sql.exec(f"UPDATE OpenOrders_Data.POLineReview SET {', '.join(k + ' = ?' for k in sets)} "
                      f"WHERE purchaseOrderLineId = ?", *sets.values(), uid)

    counts = defaultdict(int)
    value = defaultdict(float)
    for l in lines.values():
        counts[l["decision"]] += 1
        value[l["decision"]] += l["open"] * cost[l["part"]]
    summary = json.dumps({
        "decisions": dict(counts),
        "valueByDecision": {k: round(v, 2) for k, v in value.items()},
        "stopValue": round(value["Stop"], 2),
        "shortages": [{**t, "neededBy": t["neededBy"].isoformat()} for t in tranches],
        "uncoveredUnits": sum(t["uncovered"] for t in tranches),
    })
    iris.gref("^OpenOrders.Review")["summary"] = summary
    return summary
}

}
