/// Open Orders REST API, served at /api/openorders/v1.
Class OpenOrders.API.REST Extends %CSP.REST
{

Parameter CONTENTTYPE = "application/json";

Parameter CHARSET = "utf-8";

Parameter HandleCorsRequest = 1;

XData UrlMap [ XMLNamespace = "http://www.intersystems.com/urlmap" ]
{
<Routes>
  <Route Url="/lots/next/:item" Method="GET" Call="NextLot"/>
  <Route Url="/humidity" Method="GET" Call="Humidity"/>
  <Route Url="/humidity/refresh" Method="POST" Call="RefreshHumidity"/>
  <Route Url="/po-review" Method="GET" Call="POReview"/>
  <Route Url="/po-review/refresh" Method="POST" Call="RefreshPOReview"/>
  <Route Url="/suppliers" Method="GET" Call="Suppliers"/>
</Routes>
}

/// GET /lots/next/{item}?shipDate=2026-12-11&amp;minDays=21&amp;location=&amp;quantity=
/// The in-stock lot of an item that should ship next, and why earlier-expiring lots were skipped.
ClassMethod NextLot(item As %String) As %Status
{
    // An empty parameter (?quantity=) means the default, the same as leaving it out.
    set shipDate = $get(%request.Data("shipDate", 1)), minDays = $get(%request.Data("minDays", 1))
    set location = $get(%request.Data("location", 1)), quantity = $get(%request.Data("quantity", 1))
    set:shipDate="" shipDate = ##class(OpenOrders.Util.Dates).#ASOF
    set:minDays="" minDays = 21
    set:quantity="" quantity = 0
    if (shipDate '? 4N1"-"2N1"-"2N) || (minDays '? 1.3N) || (quantity '? 1.9N) {
        return ..Reply(400, {"error": "shipDate must be YYYY-MM-DD; minDays and quantity must be whole numbers"})
    }
    // The pattern lets through dates that do not exist, such as 2026-02-30.
    if ($zdateh(shipDate, 3, , , , , , , -1) = -1) || ($extract(shipDate, 1, 4) < 2000) || ($extract(shipDate, 1, 4) > 2100) {
        return ..Reply(400, {"error": "shipDate is not a real date between 2000 and 2100"})
    }
    set result = {}.%FromJSON(##class(OpenOrders.Lots.Picker).Next(item, shipDate, minDays, location, quantity))
    set status = $case(result.error, "": 200, "no shippable lot": 404, "no stock": 404, "unknown item": 404, : 500)
    return ..Reply(status, result)
}

/// GET /humidity?location=LOC-WARE-001
/// Dock humidity over the next 4 days and every delivery due in it, with the SCO Issues raised.
ClassMethod Humidity() As %Status
{
    set location = $get(%request.Data("location", 1), "LOC-WARE-001")
    set report = {}.%FromJSON(##class(OpenOrders.Humidity.Report).Build(location))
    if report.dock.name = "" return ..Reply(404, {"error": "no receiving dock known for this location", "location": (location)})
    return ..Reply(200, report)
}

/// POST /humidity/refresh
/// Asks the weather poller in SCO's production to fetch the forecast now instead of waiting
/// for its next scheduled run. The refresh runs in the production; GET /humidity shows the result.
ClassMethod RefreshHumidity() As %Status
{
    $$$ThrowOnError(##class(Ens.Director).CreateBusinessService("OpenOrders.Weather.PollService", .service))
    $$$ThrowOnError(service.ProcessInput(##class(Ens.StringContainer).%New()))
    return ..Reply(202, {"status": "refresh started", "check": "/api/openorders/v1/humidity"})
}

/// GET /po-review?decision=Stop&amp;supplier=SUP-0002
/// The purchase order review: per part projection to 31 January and the decision for every open
/// purchase order line (Keep, Reduce, Stop, Switch or Ask), with the reason.
ClassMethod POReview() As %Status
{
    set decision = $get(%request.Data("decision", 1)), supplier = $get(%request.Data("supplier", 1))
    if (decision '= "") && ($listfind($listbuild("Keep", "Reduce", "Stop", "Switch", "Ask"), decision) = 0) {
        return ..Reply(400, {"error": "decision must be Keep, Reduce, Stop, Switch or Ask"})
    }
    return ..Reply(200, {}.%FromJSON(##class(OpenOrders.Buying.Report).Build(decision, supplier)))
}

/// POST /po-review/refresh
/// Reviews the open purchase orders again from the current SCO data and brings the buyer's SCO
/// Issues in step. The production does the same every hour.
ClassMethod RefreshPOReview() As %Status
{
    return ..Reply(200, {}.%FromJSON(##class(OpenOrders.Buying.Desk).Refresh()))
}

/// GET /suppliers
/// How much notice each supplier needs to deliver on time (measured from its delivery history),
/// and for every shortage week the last day to place a new order with each supplier.
ClassMethod Suppliers() As %Status
{
    return ..Reply(200, {}.%FromJSON(##class(OpenOrders.Buying.Report).Suppliers()))
}

ClassMethod Reply(status As %Integer, body As %DynamicObject) As %Status
{
    set %response.Status = status_" "_$case(status, 200: "OK", 202: "Accepted", 400: "Bad Request", 404: "Not Found", : "Error")
    write body.%ToJSON()
    return $$$OK
}

}
