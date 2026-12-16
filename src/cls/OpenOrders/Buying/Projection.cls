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
///
/// <h3>Approved substitutes</h3>
/// Substitutes are alternate rows in SCO's bill of materials (isAlternate = 1, substituteFor = the
/// part they replace, quantity = how many go in that basket instead). Where a part runs short, the
/// baskets that have an approved substitute take it, but only from on-hand lots of the substitute
/// that would otherwise be written off unused: lots first expiring first, while they can still ship.
/// Taking units a lot would have lost anyway never touches the substitute's own demand, so its
/// projection and its purchase order lines stay exactly as they were.
/// An alternate row whose effectiveEndDate has passed is not used: that is how a buyer's "do not use
/// this substitute" is recorded in SCO (OpenOrders.Buying.CallOptions).
///
/// <h3>Cancelled lines</h3>
/// A purchase order line whose status is CANCELLED (a stop the supplier agreed to) or REJECTED (the
/// supplier turned it down in its UBL OrderResponse) is not on order. A delivery date on the line itself
/// (one the supplier moved in its OrderResponse) comes before the order's.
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
    projected = set(parts)
    cost = {p: float(c) for p, c in q("SELECT %EXACT(uid), standardCost FROM SC_Data.Product WHERE standardCost IS NOT NULL")}
    bom = defaultdict(dict)
    alternates = defaultdict(list)                       # part -> [(basket, substitute, units per part unit)]
    for basket, item, n, alt, instead, ends in q("SELECT %EXACT(productId), %EXACT(itemId), quantity, isAlternate, "
                                                 "%EXACT(substituteFor), effectiveEndDate FROM SC_Data.BOM ORDER BY productId, uid"):
        if int(alt or 0) == 1:
            if ends and day(ends) <= TODAY:
                continue                                 # a substitute the buyer turned down (or one that has expired)
            alternates[instead].append((basket, item, float(n)))
        else:
            bom[basket][item] = float(n)
    for part, options in alternates.items():
        alternates[part] = [(b, sub, n / bom[b][part]) for b, sub, n in options if part in bom.get(b, {})]
    limits = {p: (float(lo or 0), float(hi or 0)) for p, lo, hi in q(
        "SELECT %EXACT(productId), quantityLowerThreshold, quantityUpperThreshold FROM SC_Data.InventoryThreshold")}

    # ---- demand per basket per day
    forecast = defaultdict(lambda: defaultdict(float))
    for basket, start, length, qty in q("SELECT %EXACT(productId), startDate, timeFrameDays, quantity FROM SC_Data.DemandPlan"):
        n = int(length or 0)
        if not start or n <= 0:
            continue                                     # a plan with no start or length forecasts nothing
        for i in range(n):
            x = day(start) + timedelta(days=i)
            if TODAY <= x <= HORIZON:
                forecast[basket][x] += float(qty or 0) / n
    shipped_sales = defaultdict(float)
    for line, qty in q("SELECT %EXACT(salesOrderLineId), quantityShipped FROM SC_Data.SalesShipmentLine"):
        shipped_sales[line] += float(qty or 0)
    ordered = defaultdict(lambda: defaultdict(float))
    for line, basket, qty, committed in q(
            "SELECT %EXACT(l.uid), %EXACT(l.productId), l.quantity, o.committedShipDate FROM SC_Data.SalesOrderLine l "
            "JOIN SC_Data.SalesOrder o ON o.uid = l.salesOrderId WHERE o.orderStatus IN ('OPEN', 'PARTIALSHIP')"):
        left = float(qty or 0) - shipped_sales[line]
        if left > 0:
            x = max(TODAY, day(committed) or TODAY)      # no committed date: wanted now
            if x <= HORIZON:
                ordered[basket][x] += left
    need = defaultdict(lambda: defaultdict(float))       # part -> day -> units
    need_in = defaultdict(lambda: defaultdict(float))    # (part, basket) -> day -> units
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
                    need_in[(part, basket)][x] += b * n

    # ---- supply: on-hand lots and inbound receipts
    lots = defaultdict(list)
    for uid, part, qty, expires in q("SELECT %EXACT(uid), %EXACT(productId), quantity, expirationDate "
                                     "FROM SC_Data.ProductInventory WHERE quantity > 0"):
        # A lot without an expiry date never expires.
        lots[part].append({"uid": uid, "exp": day(expires) or date.max, "qty": float(qty), "q0": float(qty)})
    receipts = defaultdict(list)
    for ship, part, qty, eta in q(
            "SELECT %EXACT(s.uid), %EXACT(l.productId), l.quantityShipped, s.estimatedTimeOfArrival "
            "FROM SC_Data.SupplyShipmentLine l JOIN SC_Data.SupplyShipment s ON s.uid = l.supplyShipmentId "
            "WHERE s.actualTimeOfArrival IS NULL"):
        receipts[part].append({"date": max(TODAY, day(eta) or TODAY), "qty": float(qty or 0), "ref": ship, "line": None})
    shipped_po = defaultdict(float)
    for line, qty in q("SELECT %EXACT(purchaseOrderLineId), quantityShipped FROM SC_Data.SupplyShipmentLine"):
        shipped_po[line] += float(qty or 0)
    po_lines = {}
    for line, po, supplier, part, qty, status, ship_by, wanted in q(
            "SELECT %EXACT(l.uid), %EXACT(o.uid), %EXACT(o.supplierId), %EXACT(l.productId), l.quantity, o.orderStatus, "
            "o.requestedShipDate, COALESCE(l.requestedDeliveryDate, o.requestedDeliveryDate) FROM SC_Data.PurchaseOrderLine l "
            "JOIN SC_Data.PurchaseOrder o ON o.uid = l.purchaseOrderId WHERE o.orderStatus IN ('OPEN', 'PARTIALSHIP') "
            "AND (l.status IS NULL OR UPPER(l.status) NOT IN ('CANCELLED', 'REJECTED'))"):
        left = float(qty or 0) - shipped_po[line]
        if left <= 0 or part not in projected:
            continue                                     # only the parts the baskets are made of are projected
        # No requested delivery date: the ship date, or now; no ship date: the supplier has not been told to ship.
        wanted = day(wanted) or day(ship_by) or TODAY
        po_lines[line] = {"po": po, "supplier": supplier, "part": part, "status": (status or "").upper(),
                          "shipBy": day(ship_by), "wanted": wanted, "open": left, "used": 0.0, "firstUsed": None}
        receipts[part].append({"date": max(TODAY, wanted), "qty": left, "ref": po, "line": line})

    # ---- day by day, per part
    def project(part, give=None, cover=None):
        """One part, day by day. give: {day: [(lot uid, units)]} taken from lots for substitutes;
        cover: {day: units} of shortage covered by substitutes."""
        give, cover = give or {}, cover or {}
        stock = sorted((dict(l) for l in lots[part]), key=lambda l: (l["exp"], l["uid"]))
        by_uid = {l["uid"]: l for l in stock}
        recs = sorted((dict(r, rem=r["qty"]) for r in receipts[part]), key=lambda r: (r["date"], r["ref"], r["line"] or ""))
        weeks = defaultdict(lambda: {"needed": 0.0, "receipts": 0.0, "short": 0.0, "waste": 0.0, "end": 0.0})
        out = {"weeks": weeks, "short": {}, "spare": {}, "firstShort": None, "shortTotal": 0.0, "wasteTotal": 0.0,
               "use": defaultdict(lambda: [0.0, None]), "stock": stock, "recs": recs}
        for x in days:
            wk = weeks[week(x)]
            for l in stock:
                if l["qty"] > 0 and l["exp"] <= x + timedelta(days=MARGIN):
                    wk["waste"] += l["qty"]
                    out["wasteTotal"] += l["qty"]
                    out["spare"][l["uid"]] = l["qty"]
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
                        use = out["use"][r["line"]]
                        use[0] += take
                        use[1] = use[1] or x
            for uid, units in give.get(x, []):
                by_uid[uid]["qty"] -= units
            if n > 1e-6:
                out["short"][x] = n
                n -= min(n, cover.get(x, 0.0))
            if n > 1e-6:
                wk["short"] += n
                out["shortTotal"] += n
                out["firstShort"] = out["firstShort"] or x
            wk["end"] = (sum(l["qty"] for l in stock if l["exp"] > x + timedelta(days=MARGIN))
                         + sum(r["rem"] for r in recs if r["date"] <= x))
        return out

    base = {part: project(part) for part in parts}

    # Substitutes, day by day: a short part's baskets with an approved substitute take it from the
    # substitute's lots that would be written off unused, first expiring first, while they can ship.
    spare = {uid: units for part in parts for uid, units in base[part]["spare"].items()}
    lot_of = {l["uid"]: l for part in parts for l in lots[part]}
    give, cover, swaps = defaultdict(lambda: defaultdict(list)), defaultdict(lambda: defaultdict(float)), []
    for x in days:
        for part in sorted(alternates):
            short = base[part]["short"].get(x, 0.0)
            for basket, sub, per in alternates[part]:
                n = min(short, need_in[(part, basket)].get(x, 0.0))
                for l in sorted(lots[sub], key=lambda l: (l["exp"], l["uid"])):
                    if n <= 1e-9:
                        break
                    if spare.get(l["uid"], 0) <= 1e-9 or l["exp"] <= x + timedelta(days=MARGIN):
                        continue
                    units = min(n * per, spare[l["uid"]])
                    spare[l["uid"]] -= units
                    give[sub][x].append((l["uid"], units))
                    cover[part][x] += units / per
                    short -= units / per
                    n -= units / per
                    swaps.append({"day": x, "productId": part, "basketId": basket, "substituteId": sub, "lotUid": l["uid"],
                                  "partUnits": units / per, "substituteUnits": units})
    final = {part: project(part, give.get(part), cover.get(part)) if part in give or part in cover else base[part]
             for part in parts}
    for part in give:
        # Taking only what would be written off must leave the substitute's own projection unchanged.
        if (round(final[part]["shortTotal"], 6), dict(final[part]["use"])) != (round(base[part]["shortTotal"], 6), dict(base[part]["use"])):
            raise RuntimeError(f"substituting from {part} changed its own projection")

    for table in ("OpenOrders_Data.PartPlan", "OpenOrders_Data.PlanWeek", "OpenOrders_Data.Substitution"):
        if q(f"SELECT COUNT(*) FROM {table}")[0][0]:
            iris.sql.exec(f"DELETE FROM {table}")
    totals = {"short": [], "unusedInboundValue": 0.0, "wasteValue": 0.0}
    for part in parts:
        r = final[part]
        for line, (used, first) in r["use"].items():
            po_lines[line]["used"], po_lines[line]["firstUsed"] = used, first
        lo, hi = limits.get(part, (0.0, 0.0))
        unused = sum(x["rem"] for x in r["recs"])
        row = {
            "productId": part, "lowerThreshold": lo, "upperThreshold": hi,
            "onHand": sum(l["q0"] for l in lots[part]),
            "usableToday": sum(l["q0"] for l in lots[part] if l["exp"] > TODAY + timedelta(days=MARGIN)),
            "needed": round(sum(need[part].values()), 2),
            "inboundInTransit": sum(x["qty"] for x in r["recs"] if not x["line"]),
            "inboundOnOrder": sum(x["qty"] for x in r["recs"] if x["line"]),
            "shortUnits": round(r["shortTotal"], 2), "endStock": round(r["weeks"][week(HORIZON)]["end"], 2),
            "unusedInbound": round(unused, 2), "wasteUnits": round(r["wasteTotal"], 2), "unitCost": cost.get(part, 0),
            "shortBeforeSubstitutes": round(base[part]["shortTotal"], 2),
            "substitutedUnits": round(sum(cover[part].values()), 2) if part in cover else 0,
            "givenAsSubstitute": round(sum(u for g in give[part].values() for _, u in g), 2) if part in give else 0,
        }
        cols, marks, args = list(row), ["?"] * len(row), list(row.values())
        if r["firstShort"]:
            cols.append("firstShort")
            marks.append("TO_DATE(?, 'YYYY-MM-DD')")
            args.append(r["firstShort"].isoformat())
            totals["short"].append({"part": part, "from": r["firstShort"].isoformat(), "units": round(r["shortTotal"])})
        iris.sql.exec(f"INSERT INTO OpenOrders_Data.PartPlan ({', '.join(cols)}) VALUES ({', '.join(marks)})", *args)
        for w, v in sorted(r["weeks"].items()):
            iris.sql.exec("INSERT INTO OpenOrders_Data.PlanWeek (productId, weekStart, needed, receipts, shortUnits, "
                          "wasteUnits, endStock) VALUES (?, TO_DATE(?, 'YYYY-MM-DD'), ?, ?, ?, ?, ?)",
                          part, w.isoformat(), round(v["needed"], 2), round(v["receipts"], 2), round(v["short"], 2),
                          round(v["waste"], 2), round(v["end"], 2))
        totals["unusedInboundValue"] += unused * cost.get(part, 0)
        totals["wasteValue"] += r["wasteTotal"] * cost.get(part, 0)

    # One row per day, basket and lot a substitute is taken from.
    for w in swaps:
        iris.sql.exec("INSERT INTO OpenOrders_Data.Substitution (swapDay, productId, basketId, substituteId, lotUid, "
                      "lotExpires, partUnits, substituteUnits, savedValue) "
                      "VALUES (TO_DATE(?, 'YYYY-MM-DD'), ?, ?, ?, ?, TO_DATE(?, 'YYYY-MM-DD'), ?, ?, ?)",
                      w["day"].isoformat(), w["productId"], w["basketId"], w["substituteId"], w["lotUid"],
                      lot_of[w["lotUid"]]["exp"].isoformat(), round(w["partUnits"], 4), round(w["substituteUnits"], 4),
                      round(w["substituteUnits"] * cost.get(w["substituteId"], 0), 2))
    totals["substituted"] = {part: round(sum(c.values()), 2) for part, c in sorted(cover.items())}
    totals["substituteWasteSaved"] = round(sum(w["substituteUnits"] * cost.get(w["substituteId"], 0) for w in swaps), 2)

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
            "changeable": 1 if pl["status"] == "OPEN" and (pl["shipBy"] or TODAY) >= TODAY else 0,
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
