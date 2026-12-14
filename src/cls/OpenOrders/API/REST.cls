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
  <Route Url="/review/sheet" Method="GET" Call="ReviewSheet"/>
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
    if '$system.Security.Check("SC_Data_API", "WRITE") return ..Reply(403, {"error": "a forecast refresh needs SC_Data_API:WRITE, the right to change SCO data"})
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
    return ..Read("Build", decision, supplier)
}

/// POST /po-review/refresh
/// Reviews the open purchase orders again from the current SCO data and brings the buyer's SCO
/// Issues in step. The production does the same every hour.
ClassMethod RefreshPOReview() As %Status
{
    if '$system.Security.Check("SC_Data_API", "WRITE") return ..Reply(403, {"error": "reviewing again needs SC_Data_API:WRITE, the right to change SCO data"})
    try {
        set result = ##class(OpenOrders.Buying.Desk).Refresh(5)
    } catch ex {
        if ex.Name = "Busy" return ..Reply(409, {"error": "another review is running; try again in a minute"})
        throw ex
    }
    return ..Reply(200, {}.%FromJSON(result))
}

/// GET /suppliers
/// How much notice each supplier needs to deliver on time (measured from its delivery history),
/// and for every shortage week the last day to place a new order with each supplier.
ClassMethod Suppliers() As %Status
{
    return ..Read("Suppliers")
}

/// GET /review/sheet?sections=summary,calls,shortages,notice,dock
/// The buyer's call sheet for the week as a PDF. <var>sections</var> picks the parts and the order
/// they print in; all of them, in this order, when it is left out.
ClassMethod ReviewSheet() As %Status
{
    set sections = $zconvert($get(%request.Data("sections", 1)), "L")
    set:sections="" sections = ##class(OpenOrders.Buying.Sheet).#SECTIONS
    set known = $listfromstring(##class(OpenOrders.Buying.Sheet).#SECTIONS)
    for i = 1:1:$length(sections, ",") {
        if '$listfind(known, $piece(sections, ",", i)) {
            return ..Reply(400, {"error": ("sections is a comma-separated list of: "_##class(OpenOrders.Buying.Sheet).#SECTIONS)})
        }
    }
    if '##class(OpenOrders.Buying.Desk).BeginRead() {
        return ..Reply(503, {"error": "the review is being rebuilt; try again in a few seconds"})
    }
    try {
        set pdf = ##class(OpenOrders.Buying.Sheet).Build(sections)
    } catch ex {
        do ##class(OpenOrders.Buying.Desk).EndRead()
        throw ex
    }
    do ##class(OpenOrders.Buying.Desk).EndRead()
    set %response.ContentType = "application/pdf"
    set %response.CharSet = ""
    set %response.NoCharSetConvert = 1
    do %response.SetHeader("Content-Disposition", "inline; filename=""call-sheet-"_##class(OpenOrders.Util.Dates).#ASOF_".pdf""")
    for i = 1:32000:$length(pdf) {
        write $extract(pdf, i, i + 31999)
    }
    return $$$OK
}

/// Answers with OpenOrders.Buying.Report's <var>method</var>, read while no review is being
/// written, or 503 if a review takes longer than half a minute.
ClassMethod Read(method As %String, args...) As %Status
{
    if '##class(OpenOrders.Buying.Desk).BeginRead() {
        return ..Reply(503, {"error": "the review is being rebuilt; try again in a few seconds"})
    }
    try {
        set json = $classmethod("OpenOrders.Buying.Report", method, args...)
    } catch ex {
        do ##class(OpenOrders.Buying.Desk).EndRead()
        throw ex
    }
    do ##class(OpenOrders.Buying.Desk).EndRead()
    return ..Reply(200, {}.%FromJSON(json))
}

/// The web application lets any signed-in user read SCO's tables (it grants %DB_SC), so the
/// right to use this API is checked here, the same one SCO's data API asks for: SC_Data_API:READ.
/// Endpoints that change SCO data check SC_Data_API:WRITE themselves.
ClassMethod OnPreDispatch(pUrl As %String, pMethod As %String, ByRef pContinue As %Boolean) As %Status
{
    if (pMethod '= "OPTIONS") && '$system.Security.Check("SC_Data_API", "READ") {
        set pContinue = 0
        do ..Reply(403, {"error": "this API needs SC_Data_API:READ, the right to read SCO data"})
    }
    return $$$OK
}

ClassMethod Reply(status As %Integer, body As %DynamicObject) As %Status
{
    set %response.Status = status_" "_$case(status, 200: "OK", 202: "Accepted", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 409: "Conflict", 503: "Service Unavailable", : "Error")
    write body.%ToJSON()
    return $$$OK
}

}
