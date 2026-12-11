/// The dock humidity picture for one warehouse: hourly dock humidity over the forecast window and
/// every in-transit delivery due in it, with the parts it carries that the dock would harm, the
/// first safe time to receive it, and the SCO Issue raised for it.
Class OpenOrders.Humidity.Report
{

ClassMethod Build(locationId As %String = "LOC-WARE-001") As %String [ Language = python ]
{
    import iris, json
    from datetime import datetime, timedelta

    dock_cls = iris.cls("OpenOrders.Humidity.Dock")
    lookup = iris.cls("OpenOrders.Util.Lookup")
    prefix = dock_cls._GetParameter("PREFIX")
    start = datetime.fromisoformat(iris.cls("OpenOrders.Weather.Ingest").ForecastFrom())
    end = start + timedelta(hours=int(dock_cls._GetParameter("HORIZON")))
    s, e = start.strftime("%Y-%m-%d %H:%M:%S"), end.strftime("%Y-%m-%d %H:%M:%S")

    dock = next(iter(iris.sql.exec(
        "SELECT name, dockTempC, hoursOnDock FROM OpenOrders_Data.ReceivingDock WHERE locationId = ?", locationId)),
        (None, None, None))
    source = next(iter(iris.sql.exec(
        "SELECT TOP 1 source, receivedAt FROM OpenOrders_Data.WeatherHour WHERE locationId = ? ORDER BY receivedAt DESC",
        locationId)), (None, None))
    num = lambda v, kind=float: kind(float(v)) if v is not None else None
    weather = {str(h)[:16]: (num(t), num(d), num(rh, int)) for h, t, d, rh in iris.sql.exec(
        "SELECT forecastHour, tempC, dewPointC, outdoorHumidity FROM OpenOrders_Data.WeatherHour "
        "WHERE locationId = ? AND forecastHour >= ? AND forecastHour < ?", locationId, s, e)}
    hourly = [{"hour": str(h)[:16], "dock": int(rh), "outdoor": weather.get(str(h)[:16], (None, None, None))[2],
               "dewPointC": weather.get(str(h)[:16], (None, None, None))[1]}
              for h, rh in iris.sql.exec(
                  "SELECT forecastHour, humidity FROM OpenOrders_Data.DockHour "
                  "WHERE locationId = ? AND forecastHour >= ? AND forecastHour < ? ORDER BY forecastHour",
                  locationId, s, e)]

    issues = {uid: {"uid": uid, "status": st, "severity": sev, "urgency": urg, "description": desc}
              for uid, st, sev, urg, desc in iris.sql.exec(
                  "SELECT uid, status, severity, urgency, description FROM SC_Data.Issue WHERE uid %STARTSWITH ?", prefix)}
    limits = {p: (int(m), eff) for p, m, eff in iris.sql.exec(
        "SELECT productId, maxHumidity, effect FROM OpenOrders_Data.HumidityLimit")}

    deliveries = []
    for uid, supplier, eta, peak, n, parts, units, safe in iris.sql.exec(
            "SELECT shipmentId, supplierId, eta, peakHumidity, partsAtRisk, parts, unitsAtRisk, safeFrom "
            "FROM OpenOrders_Data.ArrivalRisk WHERE locationId = ? AND eta >= ? AND eta < ? ORDER BY eta, supplierId",
            locationId, s, e):
        load = []
        for product, qty in iris.sql.exec(
                "SELECT productId, SUM(quantityShipped) FROM SC_Data.SupplyShipmentLine "
                "WHERE supplyShipmentId = ? GROUP BY productId", uid):
            limit, effect = limits.get(product, (100, ""))
            load.append({"productId": product, "name": lookup.ProductName(product), "quantity": int(float(qty or 0)),
                         "maxHumidity": limit, "aboveLimit": int(peak) > limit,
                         "effect": effect if int(peak) > limit else None})
        deliveries.append({
            "shipmentId": uid, "supplierId": supplier, "supplier": lookup.SupplierName(supplier),
            "eta": str(eta)[:16], "dockHumidity": int(peak), "atRisk": bool(n),
            "unitsAtRisk": int(float(units or 0)), "safeFrom": str(safe)[:16] if safe else None,
            "load": load, "issue": issues.get(prefix + uid),
        })

    return json.dumps({
        "locationId": locationId, "from": start.strftime("%Y-%m-%d %H:%M"), "to": end.strftime("%Y-%m-%d %H:%M"),
        "dock": {"name": dock[0], "tempC": float(dock[1]) if dock[1] is not None else None, "hoursOnDock": dock[2]},
        "source": source[0], "receivedAt": str(source[1])[:19] if source[1] else None,
        "rule": f"A delivery is at risk when the dock is above the humidity limit of a part it carries at any time "
                f"in the {dock[2]} hours after its ETA",
        "hourly": hourly, "deliveries": deliveries,
    })
}

}
