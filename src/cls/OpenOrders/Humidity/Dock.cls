/// Checks the deliveries that are on their way against the weather they will arrive in.
///
/// A delivery is unloaded on the receiving dock and waits there for a few hours. Every time the dock
/// doors open, outside air comes in and cools or warms to the dock's temperature. What matters is
/// how much water that air carries (its dew point) compared with the dock temperature, not the
/// outside relative humidity: cold winter air at 90% outside can be dry on a 9 C dock, while mild
/// wet air before a storm turns a cold dock damp.
///
/// For each in-transit shipment with an ETA in the forecast, this works out the dock humidity while
/// it waits, which parts on board go above their limit, and the first later hour that would be
/// safe. One SCO Issue is kept per delivery at risk.
Class OpenOrders.Humidity.Dock
{

/// How far ahead to look, in hours.
Parameter HORIZON = 96;

/// Prefix of the SCO Issues this class raises.
Parameter PREFIX = "DAMPDOCK-";

/// Relative humidity (%) of air with dew point <var>dewPointC</var> once it is at <var>tempC</var>.
/// Magnus formula, as used by the WMO; accurate to well under 1% in this range.
ClassMethod RelativeHumidity(dewPointC As %Numeric, tempC As %Numeric) As %Integer [ Language = python ]
{
    import math
    es = lambda t: 6.112 * math.exp(17.62 * t / (243.12 + t))
    return int(round(min(100.0, 100.0 * es(float(dewPointC)) / es(float(tempC)))))
}

/// Rebuilds DockHour and ArrivalRisk for one location for the forecast window that starts at
/// <var>fromHour</var>: deliveries due in the next HORIZON hours, and the dock hours they and the
/// safe-time search need. Older weather is left out, so the cube and KPIs describe the same window
/// as the API. Returns the number of in-transit deliveries checked.
ClassMethod Recompute(locationId As %String, fromHour As %String) As %Integer [ Language = python ]
{
    import iris
    from datetime import datetime, timedelta

    start = datetime.fromisoformat(fromHour[:16])
    end = start + timedelta(hours=int(iris.cls("OpenOrders.Humidity.Dock")._GetParameter("HORIZON")))

    dock = next(iter(iris.sql.exec(
        "SELECT dockTempC, hoursOnDock FROM OpenOrders_Data.ReceivingDock WHERE locationId = ?", locationId)), None)
    if dock is None:
        return 0
    temp, on_dock = float(dock[0]), int(dock[1])
    rh_of = iris.cls("OpenOrders.Humidity.Dock").RelativeHumidity

    for table in ("OpenOrders_Data.DockHour", "OpenOrders_Data.ArrivalRisk"):
        if next(iter(iris.sql.exec(f"SELECT COUNT(*) FROM {table} WHERE locationId = ?", locationId)))[0]:
            iris.sql.exec(f"DELETE FROM {table} WHERE locationId = ?", locationId)

    hours = {}
    for hour, dew in iris.sql.exec(
            "SELECT forecastHour, dewPointC FROM OpenOrders_Data.WeatherHour "
            "WHERE locationId = ? AND forecastHour >= ? ORDER BY forecastHour",
            locationId, start.strftime("%Y-%m-%d %H:%M:%S")):
        if dew is None:
            continue
        h = datetime.fromisoformat(str(hour)[:19])
        hours[h] = rh_of(dew, temp)
        iris.sql.exec("INSERT INTO OpenOrders_Data.DockHour (locationId, forecastHour, humidity) VALUES (?, ?, ?)",
                      locationId, h.strftime("%Y-%m-%d %H:%M:%S"), hours[h])
    if not hours:
        return 0

    limits = {p: int(m) for p, m in iris.sql.exec("SELECT productId, maxHumidity FROM OpenOrders_Data.HumidityLimit")}

    def window(start):
        """Dock humidity for each hour the delivery waits, or None past the end of the forecast."""
        values = [hours.get(start + timedelta(hours=i)) for i in range(on_dock)]
        return None if None in values else values

    checked = 0
    shipments = list(iris.sql.exec(
        "SELECT uid, supplierId, estimatedTimeOfArrival FROM SC_Data.SupplyShipment "
        "WHERE destinationLocationId = ? AND actualTimeOfArrival IS NULL AND estimatedTimeOfArrival IS NOT NULL",
        locationId))
    for uid, supplier, eta in shipments:
        arrive = datetime.fromisoformat(str(eta)[:13] + ":00:00")
        if not start <= arrive < end:
            continue                      # due outside the window (or ETA already passed)
        during = window(arrive)
        if during is None:
            continue                      # the forecast ends before the delivery is put away
        load = {}
        for product, qty in iris.sql.exec(
                "SELECT productId, quantityShipped FROM SC_Data.SupplyShipmentLine WHERE supplyShipmentId = ?", uid):
            load[product] = load.get(product, 0) + float(qty or 0)
        if not load:
            continue
        peak = max(during)
        lowest = min(limits.get(p, 100) for p in load)
        harmed = sorted(p for p in load if peak > limits.get(p, 100))
        safe = None
        if harmed:
            h = arrive
            while h in hours:
                w = window(h)
                if w is not None and max(w) <= lowest:
                    safe = h
                    break
                h += timedelta(hours=1)
        values = {
            "shipmentId": uid, "locationId": locationId, "supplierId": supplier,
            "eta": arrive.strftime("%Y-%m-%d %H:%M:%S"), "peakHumidity": peak, "lowestLimit": lowest,
            "partsAtRisk": len(harmed), "parts": ",".join(harmed),
            "unitsAtRisk": sum(load[p] for p in harmed),
            "safeFrom": safe.strftime("%Y-%m-%d %H:%M:%S") if safe else "",
        }
        values = {k: v for k, v in values.items() if v != ""}
        iris.sql.exec(f"INSERT INTO OpenOrders_Data.ArrivalRisk ({', '.join(values)}) "
                      f"VALUES ({', '.join('?' * len(values))})", *values.values())
        checked += 1
    return checked
}

/// Keeps one open SCO Issue per in-transit delivery that will wait on a damp dock in the next
/// HORIZON hours. Issues for deliveries no longer at risk are closed, and reopened if the risk
/// comes back; an Issue closed by a person is left alone. Returns a JSON summary.
ClassMethod Evaluate(locationId As %String, fromHour As %String) As %String [ Language = python ]
{
    import iris, json
    from datetime import datetime, timedelta

    cls = iris.cls("OpenOrders.Humidity.Dock")
    sco = iris.cls("OpenOrders.Util.SCO")
    lookup = iris.cls("OpenOrders.Util.Lookup")
    prefix = cls._GetParameter("PREFIX")
    start = datetime.fromisoformat(fromHour[:16])
    end = start + timedelta(hours=int(cls._GetParameter("HORIZON")))
    AUTO_CLOSE_NOTE = "No longer at risk:"
    summary = {"raised": [], "updated": [], "reopened": [], "closed": [], "kept closed": [], "checked": 0}

    wanted = {}
    for uid, supplier, eta, peak, lowest, n, safe in iris.sql.exec(
            "SELECT shipmentId, supplierId, eta, peakHumidity, lowestLimit, partsAtRisk, safeFrom "
            "FROM OpenOrders_Data.ArrivalRisk WHERE locationId = ? AND eta >= ? AND eta < ?",
            locationId, start.strftime("%Y-%m-%d %H:%M:%S"), end.strftime("%Y-%m-%d %H:%M:%S")):
        summary["checked"] += 1
        if not n:
            continue
        arrive = datetime.fromisoformat(str(eta)[:16])
        when = "receive from " + datetime.fromisoformat(str(safe)[:16]).strftime("%a %H:%M") if safe else "no safe slot in forecast"
        description = (f"{lookup.SupplierName(supplier)} delivery due {arrive:%a %d %b %H:%M}: dock {peak}%, "
                       f"{n} part{'s' if n > 1 else ''} over limit; {when} or use climate room")
        margin = int(peak) - int(lowest)
        hours_away = (arrive - start).total_seconds() / 3600
        wanted[prefix + uid] = {
            "uid": prefix + uid,
            "description": description[:128],
            "triggerType": "externalEvent",
            "impactedObjectType": "SupplyShipment",
            "impactedObjectId": uid,
            "status": "open",
            "severity": 1 if margin >= 20 else 2 if margin >= 10 else 3,
            "urgency": 1 if hours_away < 24 else 2 if hours_away < 48 else 3,
        }

    def call(method, api, path, body):
        resp = json.loads(sco.CallJSON(method, api, path, json.dumps(body)))
        if int(resp["status"]) not in (200, 201):
            raise RuntimeError(f"SCO refused {method} {path}: {resp}")

    existing = {}
    for uid, status, note, desc, sev, urg in iris.sql.exec(
            "SELECT %EXACT(uid), status, resolutionNote, description, severity, urgency FROM SC_Data.Issue "
            "WHERE uid %STARTSWITH ?", prefix):
        existing[uid] = {"status": status, "auto": status == "closed" and (note or "").startswith(AUTO_CLOSE_NOTE),
                         "description": desc, "severity": int(sev or 0), "urgency": int(urg or 0)}

    for uid, issue in wanted.items():
        e = existing.get(uid)
        if e is None:
            call("POST", "scdata", "/issues", issue)
            summary["raised"].append(uid)
        elif e["status"] == "closed":
            if e["auto"]:
                call("PUT", "scdata", f"/issues/{uid}", issue)
                summary["reopened"].append(uid)
            else:
                summary["kept closed"].append(uid)     # a person closed it: their decision wins
        elif (e["description"], e["severity"], e["urgency"]) != (issue["description"], issue["severity"], issue["urgency"]):
            # Only when something changed, and without touching a status a person may have set.
            call("PUT", "scdata", f"/issues/{uid}", {**issue, "status": e["status"]})
            summary["updated"].append(uid)

    for uid, e in existing.items():
        if uid not in wanted and e["status"] != "closed":
            call("POST", "scbi", f"/closeissue/{uid}", {"comment": AUTO_CLOSE_NOTE +
                 " the latest forecast keeps the dock within the limits of this delivery, or it has arrived."})
            summary["closed"].append(uid)
    return json.dumps(summary)
}

}
