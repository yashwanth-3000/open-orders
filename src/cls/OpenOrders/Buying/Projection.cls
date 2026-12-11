/// Projects every part day by day from the snapshot day to the end of the horizon, to find out
/// which open purchase order lines are needed, which are not, and where parts run short.
///
/// <h3>Demand</h3>
/// Basket demand per week is the larger of the forecast (demandPlan, spread evenly over its days)
/// and the open sales orders due that week (on their committed ship day, or today if overdue).
/// Open orders are part of the forecast, so they are a floor, not an addition. Part demand is
/// basket demand times the bill of materials.
///
/// <h3>Supply</h3>
/// On-hand lots can be used on day D only if they expire after D + 21 days (the same rule as the
/// lot API). In-transit shipments arrive on their ETA (today if overdue). What is still to come on
/// open purchase order lines arrives on the order's requested delivery date (today if overdue).
/// Inbound stock is treated as fresh: receipts carry no lot or expiry date in the data.
///
/// <h3>Each day</h3>
/// Lots that can no longer ship are written off; demand takes on-hand lots first expiring first
/// out, then arrived receipts in the order they arrived. So inbound that is never used is always
/// the last to arrive: exactly the lines worth stopping.
Class OpenOrders.Buying.Projection
{

/// Last day of the projection.
Parameter HORIZON = "2027-01-31";

/// Runs the projection and stores PartPlan, PlanWeek and the used quantity of each open purchase
/// order line in POLineReview (decisions are added by OpenOrders.Buying.Review).
/// Returns a JSON summary.
ClassMethod Run() As %String [ Language = python ]
{
    import iris, json
    from collections import defaultdict
    from datetime import date, timedelta

    cls = iris.cls("OpenOrders.Buying.Projection")
    TODAY = date.fromisoformat(iris.cls("OpenOrders.Util.Dates")._GetParameter("ASOF"))
    HORIZON = date.fromisoformat(cls._GetParameter("HORIZON"))
    MARGIN = int(iris.cls("OpenOrders.Util.Dates")._GetParameter("MINDAYS"))
    days = [TODAY + timedelta(days=i) for i in range((HORIZON - TODAY).days + 1)]
    week = lambda x: x - timedelta(days=x.weekday())
    day = lambda v: date.fromisoformat(str(v)[:10]) if v else None
    q = lambda sql, *a: list(iris.sql.exec(sql, *a))

    # ---- master data
    parts = [p for (p,) in q("SELECT %EXACT(uid) FROM SC_Data.Product WHERE uid %STARTSWITH 'PART' ORDER BY uid")]
    cost = {p: float(c) for p, c in q("SELECT %EXACT(uid), standardCost FROM SC_Data.Product WHERE standardCost IS NOT NULL")}
    bom = defaultdict(dict)
    for basket, item, n in q("SELECT %EXACT(productId), %EXACT(itemId), quantity FROM SC_Data.BOM"):
        bom[basket][item] = float(n)
    limits = {p: (float(lo or 0), float(hi or 0)) for p, lo, hi in q(
        "SELECT %EXACT(productId), quantityLowerThreshold, quantityUpperThreshold FROM SC_Data.InventoryThreshold")}

    # ---- demand per basket per day
    forecast = defaultdict(lambda: defaultdict(float))
    for basket, start, length, qty in q("SELECT %EXACT(productId), startDate, timeFrameDays, quantity FROM SC_Data.DemandPlan"):
        n = int(length)
        for i in range(n):
            x = day(start) + timedelta(days=i)
            if TODAY <= x <= HORIZON:
                forecast[basket][x] += float(qty) / n
    shipped_sales = defaultdict(float)
    for line, qty in q("SELECT %EXACT(salesOrderLineId), quantityShipped FROM SC_Data.SalesShipmentLine"):
        shipped_sales[line] += float(qty or 0)
    ordered = defaultdict(lambda: defaultdict(float))
    for line, basket, qty, committed in q(
            "SELECT %EXACT(l.uid), %EXACT(l.productId), l.quantity, o.committedShipDate FROM SC_Data.SalesOrderLine l "
            "JOIN SC_Data.SalesOrder o ON o.uid = l.salesOrderId WHERE o.orderStatus IN ('OPEN', 'PARTIALSHIP')"):
        left = float(qty) - shipped_sales[line]
        if left > 0:
            x = max(TODAY, day(committed))
            if x <= HORIZON:
                ordered[basket][x] += left
    need = defaultdict(lambda: defaultdict(float))       # part -> day -> units
    for basket in bom:
        for w in sorted({week(x) for x in days}):
            wd = [x for x in days if week(x) == w]
            F = sum(forecast[basket][x] for x in wd)
            O = sum(ordered[basket][x] for x in wd)
            baskets = {x: ordered[basket][x] for x in wd}
            if F > O:
                for x in wd:
                    baskets[x] += forecast[basket][x] / F * (F - O)
            for x, b in baskets.items():
                for part, n in bom[basket].items():
                    need[part][x] += b * n

    # ---- supply: on-hand lots and inbound receipts
    lots = defaultdict(list)
    for uid, part, qty, expires in q("SELECT %EXACT(uid), %EXACT(productId), quantity, expirationDate "
                                     "FROM SC_Data.ProductInventory WHERE quantity > 0"):
        lots[part].append({"uid": uid, "exp": day(expires), "qty": float(qty), "q0": float(qty)})
    receipts = defaultdict(list)
    for ship, part, qty, eta in q(
            "SELECT %EXACT(s.uid), %EXACT(l.productId), l.quantityShipped, s.estimatedTimeOfArrival "
            "FROM SC_Data.SupplyShipmentLine l JOIN SC_Data.SupplyShipment s ON s.uid = l.supplyShipmentId "
            "WHERE s.actualTimeOfArrival IS NULL"):
        receipts[part].append({"date": max(TODAY, day(eta)), "qty": float(qty), "ref": ship, "line": None})
    shipped_po = defaultdict(float)
    for line, qty in q("SELECT %EXACT(purchaseOrderLineId), quantityShipped FROM SC_Data.SupplyShipmentLine"):
        shipped_po[line] += float(qty or 0)
    po_lines = {}
    for line, po, supplier, part, qty, status, ship_by, wanted in q(
            "SELECT %EXACT(l.uid), %EXACT(o.uid), %EXACT(o.supplierId), %EXACT(l.productId), l.quantity, o.orderStatus, "
            "o.requestedShipDate, o.requestedDeliveryDate FROM SC_Data.PurchaseOrderLine l "
            "JOIN SC_Data.PurchaseOrder o ON o.uid = l.purchaseOrderId WHERE o.orderStatus IN ('OPEN', 'PARTIALSHIP')"):
        left = float(qty) - shipped_po[line]
        if left <= 0:
            continue
        po_lines[line] = {"po": po, "supplier": supplier, "part": part, "status": status.upper(),
                          "shipBy": day(ship_by), "wanted": day(wanted), "open": left, "used": 0.0, "firstUsed": None}
        receipts[part].append({"date": max(TODAY, day(wanted)), "qty": left, "ref": po, "line": line})

    # ---- day by day, per part
    for table in ("OpenOrders_Data.PartPlan", "OpenOrders_Data.PlanWeek"):
        if q(f"SELECT COUNT(*) FROM {table}")[0][0]:
            iris.sql.exec(f"DELETE FROM {table}")
    totals = {"short": [], "unusedInboundValue": 0.0, "wasteValue": 0.0}
    for part in parts:
        stock = sorted((dict(l) for l in lots[part]), key=lambda l: (l["exp"], l["uid"]))
        recs = sorted((dict(r, rem=r["qty"]) for r in receipts[part]), key=lambda r: (r["date"], r["ref"], r["line"] or ""))
        usable_today = sum(l["qty"] for l in stock if l["exp"] > TODAY + timedelta(days=MARGIN))
        weeks = defaultdict(lambda: {"needed": 0.0, "receipts": 0.0, "short": 0.0, "waste": 0.0, "end": 0.0})
        first_short, short_total, waste_total = None, 0.0, 0.0
        for x in days:
            wk = weeks[week(x)]
            for l in stock:
                if l["qty"] > 0 and l["exp"] <= x + timedelta(days=MARGIN):
                    wk["waste"] += l["qty"]
                    waste_total += l["qty"]
                    l["qty"] = 0.0
            n = need[part].get(x, 0.0)
            wk["needed"] += n
            wk["receipts"] += sum(r["qty"] for r in recs if r["date"] == x)
            for l in stock:
                if n <= 1e-9:
                    break
                take = min(n, l["qty"])
                l["qty"] -= take
                n -= take
            for r in recs:
                if n <= 1e-9:
                    break
                if r["date"] <= x and r["rem"] > 0:
                    take = min(n, r["rem"])
                    r["rem"] -= take
                    n -= take
                    if r["line"]:
                        pl = po_lines[r["line"]]
                        pl["used"] += take
                        pl["firstUsed"] = pl["firstUsed"] or x
            if n > 1e-6:
                wk["short"] += n
                short_total += n
                first_short = first_short or x
            wk["end"] = (sum(l["qty"] for l in stock if l["exp"] > x + timedelta(days=MARGIN))
                         + sum(r["rem"] for r in recs if r["date"] <= x))
        lo, hi = limits.get(part, (0.0, 0.0))
        unused = sum(r["rem"] for r in recs)
        row = {
            "productId": part, "lowerThreshold": lo, "upperThreshold": hi,
            "onHand": sum(l["q0"] for l in lots[part]), "usableToday": usable_today,
            "needed": round(sum(need[part].values()), 2),
            "inboundInTransit": sum(r["qty"] for r in recs if not r["line"]),
            "inboundOnOrder": sum(r["qty"] for r in recs if r["line"]),
            "shortUnits": round(short_total, 2), "endStock": round(weeks[week(HORIZON)]["end"], 2),
            "unusedInbound": round(unused, 2), "wasteUnits": round(waste_total, 2), "unitCost": cost.get(part, 0),
        }
        cols, marks, args = list(row), ["?"] * len(row), list(row.values())
        if first_short:
            cols.append("firstShort")
            marks.append("TO_DATE(?, 'YYYY-MM-DD')")
            args.append(first_short.isoformat())
            totals["short"].append({"part": part, "from": first_short.isoformat(), "units": round(short_total)})
        iris.sql.exec(f"INSERT INTO OpenOrders_Data.PartPlan ({', '.join(cols)}) VALUES ({', '.join(marks)})", *args)
        for w, v in sorted(weeks.items()):
            iris.sql.exec("INSERT INTO OpenOrders_Data.PlanWeek (productId, weekStart, needed, receipts, shortUnits, "
                          "wasteUnits, endStock) VALUES (?, TO_DATE(?, 'YYYY-MM-DD'), ?, ?, ?, ?, ?)",
                          part, w.isoformat(), round(v["needed"], 2), round(v["receipts"], 2), round(v["short"], 2),
                          round(v["waste"], 2), round(v["end"], 2))
        totals["unusedInboundValue"] += unused * cost.get(part, 0)
        totals["wasteValue"] += waste_total * cost.get(part, 0)

    # ---- what each open purchase order line is used for
    if q("SELECT COUNT(*) FROM OpenOrders_Data.POLineReview")[0][0]:
        iris.sql.exec("DELETE FROM OpenOrders_Data.POLineReview")
    for line, pl in po_lines.items():
        unit = cost.get(pl["part"], 0)
        row = {
            "purchaseOrderId": pl["po"], "purchaseOrderLineId": line, "supplierId": pl["supplier"],
            "productId": pl["part"], "orderStatus": pl["status"],
            "openQty": pl["open"], "usedQty": round(pl["used"], 2), "unitCost": unit,
            "openValue": round(pl["open"] * unit, 2), "unneededValue": round((pl["open"] - pl["used"]) * unit, 2),
            "changeable": 1 if pl["status"] == "OPEN" and pl["shipBy"] >= TODAY else 0,
        }
        dates = {"requestShipDate": pl["shipBy"], "requestedDelivery": pl["wanted"], "firstUsed": pl["firstUsed"]}
        cols = list(row) + [k for k, v in dates.items() if v]
        marks = ["?"] * len(row) + ["TO_DATE(?, 'YYYY-MM-DD')" for k, v in dates.items() if v]
        iris.sql.exec(f"INSERT INTO OpenOrders_Data.POLineReview ({', '.join(cols)}) VALUES ({', '.join(marks)})",
                      *row.values(), *[v.isoformat() for v in dates.values() if v])
    totals["unusedInboundValue"] = round(totals["unusedInboundValue"], 2)
    totals["wasteValue"] = round(totals["wasteValue"], 2)
    totals["openLines"] = len(po_lines)
    return json.dumps(totals)
}

}
