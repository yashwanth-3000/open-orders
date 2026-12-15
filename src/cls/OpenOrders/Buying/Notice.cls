/// How much notice each supplier needs to deliver on time, measured from its delivery history.
///
/// <p>Lead time in the contest data says little: every supplier ships within a few days and
/// delivers close to whatever date it is asked for. What does differ between suppliers is how
/// often they make that date when the date is close. So the rule is written in days of notice
/// (requested delivery date minus the day the order is placed), not in lead time.</p>
///
/// <p>A supplier <b>needs N days</b> when, at N days' notice and at every longer notice, at least
/// TARGET percent of its shipments came on time. Notice values with fewer than MINSHIPMENTS
/// shipments are too thin to judge and are skipped. Notice of CAP days or more is one group.</p>
Class OpenOrders.Buying.Notice
{

/// On-time share (%) a notice must reach.
Parameter TARGET = 90;

/// Fewest shipments a notice value needs before it counts.
Parameter MINSHIPMENTS = 5;

/// Notice of this many days or more is counted as one group.
Parameter CAP = 10;

/// Days the buying desk is closed: an order-by day that falls on one moves to the day before.
Parameter CLOSED = "2026-12-25,2027-01-01";

/// Rebuilds OpenOrders_Data.NoticeStat from the delivered supply shipments and returns the rule
/// as JSON: days of notice needed per supplier.
ClassMethod Measure() As %String [ Language = python ]
{
    import iris, json
    from collections import defaultdict
    from datetime import date

    cap = int(iris.cls("OpenOrders.Buying.Notice")._GetParameter("CAP"))
    day = lambda v: date.fromisoformat(str(v)[:10])
    groups = defaultdict(lambda: [0, 0, 0])            # (supplier, notice) -> shipments, on time, worst days late
    for supplier, arrived, requested, placed, wanted in iris.sql.exec(
            "SELECT %EXACT(s.supplierId), s.actualTimeOfArrival, s.requestedTimeOfArrival, o.orderPlacedDate, "
            "o.requestedDeliveryDate FROM SC_Data.SupplyShipment s "
            "JOIN (SELECT DISTINCT supplyShipmentId, purchaseOrderId FROM SC_Data.SupplyShipmentLine) l "
            "ON l.supplyShipmentId = s.uid JOIN SC_Data.PurchaseOrder o ON o.uid = l.purchaseOrderId "
            "WHERE s.actualTimeOfArrival IS NOT NULL"):
        if not (arrived and requested and placed and wanted):
            continue                                     # a shipment without its dates says nothing about notice
        notice = min(cap, max(0, (day(wanted) - day(placed)).days))
        late = max(0, (day(arrived) - day(requested)).days)
        g = groups[(supplier, notice)]
        g[0] += 1
        g[1] += 1 if late == 0 else 0
        g[2] = max(g[2], late)

    if list(iris.sql.exec("SELECT COUNT(*) FROM OpenOrders_Data.NoticeStat"))[0][0]:
        iris.sql.exec("DELETE FROM OpenOrders_Data.NoticeStat")
    for (supplier, notice), (n, on_time, worst) in sorted(groups.items()):
        iris.sql.exec("INSERT INTO OpenOrders_Data.NoticeStat (supplierId, noticeDays, shipments, onTime, worstDaysLate) "
                      "VALUES (?, ?, ?, ?, ?)", supplier, notice, n, on_time, worst)
    return iris.cls("OpenOrders.Buying.Notice").Rule()
}

/// The notice history and the rule as JSON:
/// {"target", "minShipments", "cap", "suppliers": {id: {"needs", "byNotice": {days: {shipments, onTime, worstDaysLate}}}}}
ClassMethod Rule() As %String [ Language = python ]
{
    import iris, json

    cls = iris.cls("OpenOrders.Buying.Notice")
    target = float(cls._GetParameter("TARGET"))
    least = int(cls._GetParameter("MINSHIPMENTS"))
    suppliers = {}
    for supplier, notice, n, on_time, worst in iris.sql.exec(
            "SELECT %EXACT(supplierId), noticeDays, shipments, onTime, worstDaysLate FROM OpenOrders_Data.NoticeStat "
            "ORDER BY supplierId, noticeDays"):
        s = suppliers.setdefault(supplier, {"needs": None, "byNotice": {}})
        s["byNotice"][int(notice)] = {"shipments": int(n), "onTime": int(on_time), "worstDaysLate": int(worst),
                                      "onTimeRate": round(100.0 * int(on_time) / int(n), 1)}
    for s in suppliers.values():
        counted = sorted(d for d, g in s["byNotice"].items() if g["shipments"] >= least)
        for d in counted:
            if all(100.0 * s["byNotice"][m]["onTime"] / s["byNotice"][m]["shipments"] >= target
                   for m in counted if m >= d):
                s["needs"] = d
                break
    return json.dumps({"target": target, "minShipments": least, "cap": int(cls._GetParameter("CAP")),
                       "suppliers": suppliers})
}

/// Days of notice <var>supplierId</var> needs by the rule (empty when no notice reaches the target).
/// A SQL function, OpenOrders_Buying.NoticeNeeded(supplierId), for the BI views.
ClassMethod NoticeNeeded(supplierId As %String) As %Integer [ Language = python, SqlName = NoticeNeeded, SqlProc ]
{
    import iris, json
    needs = json.loads(iris.cls("OpenOrders.Buying.Notice").Rule())["suppliers"].get(supplierId, {}).get("needs")
    return "" if needs is None else needs
}

/// For each shortage week (JSON list of {part, neededBy, units}), the last day to order from each
/// supplier at the notice it needs. Rebuilds OpenOrders_Data.OrderBy and returns, per week, the
/// supplier that leaves the most time.
ClassMethod OrderBy(tranches As %String) As %String [ Language = python ]
{
    import iris, json
    from datetime import date, timedelta

    cls = iris.cls("OpenOrders.Buying.Notice")
    rule = json.loads(cls.Rule())
    closed = {date.fromisoformat(d) for d in cls._GetParameter("CLOSED").split(",")}
    today = date.fromisoformat(iris.cls("OpenOrders.Util.Dates")._GetParameter("ASOF"))
    if list(iris.sql.exec("SELECT COUNT(*) FROM OpenOrders_Data.OrderBy"))[0][0]:
        iris.sql.exec("DELETE FROM OpenOrders_Data.OrderBy")
    out = []
    for t in json.loads(tranches):
        needed_by = date.fromisoformat(t["neededBy"])
        options = []
        for supplier, s in sorted(rule["suppliers"].items()):
            if s["needs"] is None:
                continue
            g = s["byNotice"][str(s["needs"])]
            order_by = needed_by - timedelta(days=s["needs"])
            while order_by in closed:
                order_by -= timedelta(days=1)
            options.append({"supplierId": supplier, "noticeDays": s["needs"], "orderBy": order_by.isoformat(),
                            "onTimeRate": g["onTimeRate"], "worstDaysLate": g["worstDaysLate"],
                            "tooLate": order_by < today})
            iris.sql.exec("INSERT INTO OpenOrders_Data.OrderBy (productId, neededBy, units, supplierId, noticeDays, "
                          "orderBy, onTimeRate, worstDaysLate, tooLate) VALUES (?, TO_DATE(?, 'YYYY-MM-DD'), ?, ?, ?, "
                          "TO_DATE(?, 'YYYY-MM-DD'), ?, ?, ?)", t["part"], t["neededBy"], t["units"], supplier,
                          s["needs"], order_by.isoformat(), g["onTimeRate"], g["worstDaysLate"],
                          1 if order_by < today else 0)
        # The latest order-by date, then the better on-time rate; on a tie, the first supplier by id.
        best = max(sorted(options, key=lambda o: o["supplierId"]), key=lambda o: (o["orderBy"], o["onTimeRate"]), default=None)
        out.append({"part": t["part"], "neededBy": t["neededBy"], "units": t["units"],
                    "latest": best and {"supplierId": best["supplierId"], "orderBy": best["orderBy"]}})
    return json.dumps(out)
}

}
