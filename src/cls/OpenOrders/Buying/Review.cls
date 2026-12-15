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
/// Shortages are what is left after approved substitutes (OpenOrders.Buying.Projection). They are
/// covered week by week, earliest first, from lines that would be stopped and that
/// arrive by the first short day of that week. A switch gives the supplier notice from today to
/// the line's requested delivery date; lines that arrive in time even if their supplier is as late
/// as it has ever been with that much notice (OpenOrders.Buying.Notice) are used first.
///
/// For every shortage week the review also works out the last day a new order could still be
/// placed with each supplier, in case a switch falls through (OpenOrders_Data.OrderBy).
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
    today = date.fromisoformat(iris.cls("OpenOrders.Util.Dates")._GetParameter("ASOF"))
    notice = iris.cls("OpenOrders.Buying.Notice")
    rule = json.loads(notice.Rule())
    cap, least = rule["cap"], rule["minShipments"]

    def worst_late(supplier, days):
        """Most days the supplier was late with this much notice; its worst ever if that notice is too thin."""
        seen = rule["suppliers"].get(supplier, {"byNotice": {}})["byNotice"]
        g = seen.get(str(min(cap, days)))
        if g and g["shipments"] >= least:
            return g["worstDaysLate"]
        return max((x["worstDaysLate"] for x in seen.values()), default=0)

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
        keep = math.ceil(l["used"] - 1e-9)
        if unused < 0.5 or keep >= l["open"]:
            # Fewer than one whole unit spare: cutting the line would leave it short.
            l["decision"] = "Keep"
            first = f", the first on {l['firstUsed']:%a} {l['firstUsed'].day} {l['firstUsed']:%b}" if l["firstUsed"] else ""
            l["reason"] = f"All {units(l['open'])} {name} are used{first}."
        elif not l["changeable"]:
            l["decision"] = "Ask"
            why = ("the order is already partly shipped" if l["status"] == "PARTIALSHIP"
                   else f"the supplier was due to ship it on {l['shipBy'].day} {l['shipBy']:%b}" if l["shipBy"]
                   else "the order is no longer open to change")
            hold = "them" if l["used"] < 0.5 else f"the {units(unused)} not needed"
            l["reason"] = (f"{units(unused)} of {units(l['open'])} {name} are not used by 31 Jan, but {why}: "
                           f"ask the supplier whether they can still hold {hold}.")
        elif l["used"] >= 0.5:
            l["decision"] = "Reduce"
            l["keepQty"] = keep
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

    pool = [uid for uid, l in lines.items() if l["decision"] == "Stop"]
    for uid in pool:
        l = lines[uid]
        l["notice"] = (l["wanted"] - today).days
        l["worstLate"] = worst_late(l["supplier"], l["notice"])
        l["worstArrival"] = l["wanted"] + timedelta(days=l["worstLate"])
    for t in tranches:
        target, left = t["part"], t["units"]
        t["covered"] = 0
        t["atRisk"] = 0
        for uid in sorted(pool, key=lambda u: (lines[u]["worstArrival"] > t["neededBy"], lines[u]["wanted"], u)):
            if left <= 0:
                break
            l = lines[uid]
            if l["decision"] != "Stop" or l["wanted"] > t["neededBy"]:
                continue
            if cost.get(target, 0) <= 0:
                break                                    # no unit cost: nothing to swap value against
            budget = l["open"] * cost.get(l["part"], 0)
            take = min(left, math.floor(budget / cost[target] + 1e-9))
            if take <= 0:
                continue
            l.update(decision="Switch", switchProductId=target, switchQty=take)
            who, days, late = lookup.SupplierName(l["supplier"]), l["notice"], l["worstLate"]
            l["reason"] = (f"Order {units(take)} {lookup.ProductName(target)} on this line instead of "
                           f"{units(l['open'])} {lookup.ProductName(l['part'])}, which are not used by 31 Jan. "
                           f"Due {l['wanted'].day} {l['wanted']:%b}, for the shortage from {t['neededBy'].day} {t['neededBy']:%b}. ")
            if l["worstArrival"] > t["neededBy"]:
                t["atRisk"] += take
                l["reason"] += (f"With {days} days' notice {who} has been up to {late} day{'s' if late != 1 else ''} late, which would miss it: "
                                f"confirm the date with them.")
            elif late:
                l["reason"] += (f"Even {late} day{'s' if late != 1 else ''} late, the worst {who} has been with {days} days' notice, "
                                f"it is in time.")
            else:
                l["reason"] += f"{who} has never been late with {days} days' notice."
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
            sets["noticeDays"] = l["notice"]
        iris.sql.exec("UPDATE OpenOrders_Data.POLineReview SET keepQty = NULL, switchProductId = NULL, switchQty = NULL, "
                      "noticeDays = NULL, worstArrival = NULL WHERE purchaseOrderLineId = ?", uid)
        marks = [k + " = ?" for k in sets]
        args = list(sets.values())
        if "switchProductId" in l:
            marks.append("worstArrival = TO_DATE(?, 'YYYY-MM-DD')")
            args.append(l["worstArrival"].isoformat())
        iris.sql.exec(f"UPDATE OpenOrders_Data.POLineReview SET {', '.join(marks)} WHERE purchaseOrderLineId = ?",
                      *args, uid)

    counts = defaultdict(int)
    value = defaultdict(float)
    for l in lines.values():
        counts[l["decision"]] += 1
        value[l["decision"]] += l["open"] * cost.get(l["part"], 0)
    shortages = [{**t, "neededBy": t["neededBy"].isoformat()} for t in tranches]
    order_by = json.loads(notice.OrderBy(json.dumps([{k: t[k] for k in ("part", "neededBy", "units")}
                                                      for t in shortages])))
    covered = {p: {"shortBefore": float(b), "covered": float(c)} for p, b, c in q(
        "SELECT %EXACT(productId), shortBeforeSubstitutes, substitutedUnits FROM OpenOrders_Data.PartPlan "
        "WHERE shortBeforeSubstitutes > 0 ORDER BY productId")}
    saved = q("SELECT SUM(savedValue) FROM OpenOrders_Data.Substitution")[0][0]
    summary = json.dumps({
        "substitutes": {"byPart": covered, "savedValue": round(float(saved or 0), 2)},
        "decisions": dict(counts),
        "valueByDecision": {k: round(v, 2) for k, v in value.items()},
        "stopValue": round(value["Stop"], 2),
        "shortages": shortages,
        "uncoveredUnits": sum(t["uncovered"] for t in tranches),
        "atRiskUnits": sum(t["atRisk"] for t in tranches),
        "noticeNeeded": {k: v["needs"] for k, v in sorted(rule["suppliers"].items())},
        "orderBy": order_by,
    })
    iris.gref("^OpenOrders.Review")["summary"] = summary
    return summary
}

}
