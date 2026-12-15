/// Open Orders REST API, served at /api/openorders/v1.
Class OpenOrders.API.REST Extends %CSP.REST
{

Parameter CONTENTTYPE = "application/json";

Parameter CHARSET = "utf-8";

Parameter HandleCorsRequest = 1;

/// The KPIs Open Orders defines in SCO (kpi/*.json). GET /kpi reads only these.
Parameter KPIS = "DeliveriesArrivingDamp,DockHumidityAtArrival,ExpiringInventoryShare,InboundNotNeeded,OrdersLateForChristmas,OrdersPastDue,RevenueByBasket,SupplierOnTimeDelivery";

/// Seconds between two reviews, or two forecast refreshes, asked for by desk-only users (the OpenOrdersDesk
/// role, such as the online demo's public login). Each rebuilds the cubes or calls the weather service, so a
/// visitor pressing the button again and again would otherwise keep everyone else waiting.
Parameter COOLDOWN = 20;

/// Longest note kept with a closed call.
Parameter NOTELENGTH = 500;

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
  <Route Url="/kpi/:name" Method="GET" Call="Kpi"/>
  <Route Url="/calls" Method="GET" Call="Calls"/>
  <Route Url="/calls/:uid/decide" Method="POST" Call="DecideCall"/>
  <Route Url="/calls/:uid/undo" Method="POST" Call="UndoCall"/>
  <Route Url="/calls/:uid/close" Method="POST" Call="CloseCall"/>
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
    set location = $get(%request.Data("location", 1))
    set:location="" location = "LOC-WARE-001"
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
    if ..TooSoon("humidity", .wait) return ..Wait("the forecast was asked for moments ago; try again in "_wait_" seconds", wait)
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
    if ..TooSoon("review", .wait) return ..Wait("the orders were reviewed moments ago; try again in "_wait_" seconds", wait)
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

/// GET /kpi/{name}?expandDimension=supplier
/// One of Open Orders' KPIs as SCO computes it: its definition (thresholds, dimensions) and its values,
/// through SCO's KPI API (scbiAPI) called in this process. The desk reads its KPIs here rather than from
/// /api/SC/scbi, whose web application admits only users who may also edit and delete KPI definitions.
ClassMethod Kpi(name As %String) As %Status
{
    if '$listfind($listfromstring(..#KPIS), name) return ..Reply(404, {"error": ("not an Open Orders KPI; one of: "_..#KPIS)})
    set status = ##class(OpenOrders.Util.SCO).Call("GET", "scbi", "/kpi/definitions/"_name, , .definition)
    if status '= 200 return ..Reply(status, definition)
    set status = ##class(OpenOrders.Util.SCO).Call("GET", "scbi", "/kpi/values/"_name, , .values)
    if status '= 200 return ..Reply(status, values)
    return ..Reply(200, {"definition": (definition), "values": (values.values)})
}

/// POST /calls/{uid}/close  {"comment": "Supplier agreed to cut it to 40"}
/// Closes one of Open Orders' dock alerts (DAMPDOCK-*) with SCO's own close action (scbiAPI CloseIssue),
/// so SCO records the note and the next check keeps it closed. A buyer's call (BUY-*) is answered with
/// POST /calls/{uid}/decide instead: 409 here.
ClassMethod CloseCall(uid As %String) As %Status
{
    if ($extract(uid, 1, 4) '= "BUY-") && ($extract(uid, 1, 9) '= "DAMPDOCK-") {
        return ..Reply(404, {"error": "not an Open Orders call; their ids start with BUY- or DAMPDOCK-"})
    }
    if '$system.Security.Check("SC_BI_API", "WRITE") return ..Reply(403, {"error": "closing a call needs SC_BI_API:WRITE, the right to use SCO's Issue actions"})
    // A buyer's call is closed by answering it (POST /calls/{uid}/decide): SCO's analysis prices the
    // ways it can end, and the answer is carried out and recorded. Closing it here would leave that
    // analysis waiting for an answer that never comes.
    if $extract(uid, 1, 4) = "BUY-" {
        return ..Reply(409, {"error": "a buyer's call is closed by picking how it ended: POST /calls/{uid}/decide with one of its options"})
    }
    set comment = "Done"
    try {
        set body = {}.%FromJSON(%request.Content)
        set:$zstrip(body.comment, "<>W")'="" comment = $zstrip(body.comment, "<>W")
    } catch {
        // No body or not JSON: close with the default note.
    }
    // SCO 1.7.3 answers success to a close whose comment is longer than 512 characters, but leaves the Issue
    // open; so the note is held to 500 here, and the Issue is read back before the desk is told it closed.
    if $length(comment) > ..#NOTELENGTH {
        return ..Reply(400, {"error": ("the note is "_$length(comment)_" characters; SCO keeps at most "_..#NOTELENGTH)})
    }
    set status = ##class(OpenOrders.Util.SCO).Call("POST", "scbi", "/closeissue/"_uid, {"comment": (comment)}, .result)
    if (status '= "") && (status '= 200) return ..Reply(status, result)
    set status = ##class(OpenOrders.Util.SCO).Call("GET", "scdata", "/issues/"_uid, , .issue)
    if status '= 200 return ..Reply(status, issue)
    if issue.status '= "closed" return ..Reply(502, {"error": ("SCO answered that it closed "_uid_", but the Issue is still "_issue.status)})
    return ..Reply(200, {"closed": (uid), "status": (issue.status), "note": (issue.resolutionNote)})
}

/// GET /calls
/// The buyer's calls with SCO's analysis of each (root cause, impact, the priced options) and the
/// decision taken, with every change it made in SCO.
ClassMethod Calls() As %Status
{
    return ..Reply(200, [].%FromJSON(##class(OpenOrders.Buying.CallOptions).Calls()))
}

/// POST /calls/{uid}/decide {"option": "A", "comment": "..."}
/// Answers the call's workflow task through SCO's completeissueworkflow API with the option the
/// buyer picked. SCO hands the answer to OpenOrders.BP.CallAnalysis, which carries it out and closes
/// the Issue within a few seconds: 202 Accepted, then GET /calls shows the result.
ClassMethod DecideCall(uid As %String) As %Status
{
    if $extract(uid, 1, 4) '= "BUY-" return ..Reply(404, {"error": "not a buyer's call; their ids start with BUY-"})
    if '$system.Security.Check("SC_BI_API", "WRITE") return ..Reply(403, {"error": "deciding a call needs SC_BI_API:WRITE, the right to use SCO's Issue actions"})
    try {
        set body = {}.%FromJSON(%request.Content)
    } catch {
        return ..Reply(400, {"error": "send a JSON body with the option (A, B or C) and an optional comment"})
    }
    set option = $zstrip(body.option, "<>W"), comment = $zstrip(body.comment, "<>W")
    if $length(comment) > ..#NOTELENGTH {
        return ..Reply(400, {"error": ("the note is "_$length(comment)_" characters; SCO keeps at most "_..#NOTELENGTH)})
    }
    set calls = [].%FromJSON(##class(OpenOrders.Buying.CallOptions).Calls()), call = ""
    set iter = calls.%GetIterator()
    while iter.%GetNext(, .c) { set:c.uid=uid call = c }
    if call = "" return ..Reply(404, {"error": ("no call "_uid)})
    if call.status = "closed" return ..Reply(409, {"error": "this call is already closed"})
    set analysis = call.analysis
    if ('$isobject(analysis)) || (analysis.status '= "workflow") || (call.status '= "workflow") {
        return ..Reply(409, {"error": "SCO is still pricing the options for this call; try again in a few seconds", "retryAfter": 5})
    }
    set offered = 0, iter = analysis.options.%GetIterator()
    while iter.%GetNext(, .o) { set:o.optionNumber=option offered = 1 }
    if 'offered return ..Reply(400, {"error": ("option "_option_" is not one of this call's options")})
    // Who decided, and the note: SCO's API completes the task without a user, so the process reads them here.
    kill ^OpenOrders.Decision(uid)
    set ^OpenOrders.Decision(uid, "option") = option, ^OpenOrders.Decision(uid, "user") = $username
    set ^OpenOrders.Decision(uid, "comment") = comment
    set status = ##class(OpenOrders.Util.SCO).Call("POST", "scbi", "/completeissueworkflow/"_uid, {"selectedOption": (option), "comment": ($select(comment = "": "Option "_option, 1: comment))}, .result)
    if (status '= 200) && (status '= 201) {
        kill ^OpenOrders.Decision(uid)
        return ..Reply($select(status = "": 502, 1: status), result)
    }
    return ..Reply(202, {"uid": (uid), "option": (option), "message": "SCO is carrying out the decision; the call closes in a few seconds."})
}

/// POST /calls/{uid}/undo
/// Undoes the decision taken on a call: puts back what it changed in SCO's purchase orders or bill of
/// materials, opens the call again and reviews again.
ClassMethod UndoCall(uid As %String) As %Status
{
    if $extract(uid, 1, 4) '= "BUY-" return ..Reply(404, {"error": "not a buyer's call; their ids start with BUY-"})
    if '$system.Security.Check("SC_Data_API", "WRITE") || '$system.Security.Check("SC_BI_API", "WRITE") {
        return ..Reply(403, {"error": "undoing a decision needs SC_Data_API:WRITE and SC_BI_API:WRITE"})
    }
    try {
        set restored = ##class(OpenOrders.Buying.CallOptions).Undo(uid)
    } catch ex {
        if ex.DisplayString() [ "no decision to undo" return ..Reply(409, {"error": "this call has no decision to undo"})
        if ex.Name = "Busy" return ..Reply(409, {"error": "another review is running; try again in a minute"})
        throw ex
    }
    return ..Reply(200, {"uid": (uid), "restored": (restored), "message": "Put back as it was; SCO is pricing the call's options again."})
}

/// 429 Too Many Requests, with the seconds to wait in the body and in the Retry-After header.
ClassMethod Wait(message As %String, seconds As %Integer) As %Status
{
    do %response.SetHeader("Retry-After", seconds)
    return ..Reply(429, {"error": (message), "retryAfter": (seconds)})
}

/// True, with the seconds left in <var>wait</var>, when a desk-only user asks for the same refresh less than
/// COOLDOWN seconds after the last one. Other users are never held back.
ClassMethod TooSoon(what As %String, Output wait As %Integer) As %Boolean
{
    set wait = 0, now = $zdatetime($ztimestamp, -2)
    return:'$listfind($listfromstring($roles), "OpenOrdersDesk") 0
    lock +^OpenOrders.Setup("cooldown", what):1
    set last = $get(^OpenOrders.Setup("cooldown", what))
    if (last '= "") && ((now - last) < ..#COOLDOWN) {
        set wait = ..#COOLDOWN - (now - last)
        lock -^OpenOrders.Setup("cooldown", what)
        return 1
    }
    set ^OpenOrders.Setup("cooldown", what) = now
    lock -^OpenOrders.Setup("cooldown", what)
    return 0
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
    // Web server processes are reused from request to request: names cached by an earlier one could be stale.
    do ##class(OpenOrders.Util.Lookup).Clear()
    if (pMethod '= "OPTIONS") && '$system.Security.Check("SC_Data_API", "READ") {
        set pContinue = 0
        do ..Reply(403, {"error": "this API needs SC_Data_API:READ, the right to read SCO data"})
    }
    return $$$OK
}

ClassMethod Reply(status As %Integer, body As %DynamicObject) As %Status
{
    set %response.Status = status_" "_$case(status, 200: "OK", 202: "Accepted", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 409: "Conflict", 429: "Too Many Requests", 502: "Bad Gateway", 503: "Service Unavailable", : "Error")
    write body.%ToJSON()
    return $$$OK
}

}
