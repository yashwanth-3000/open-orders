/// Runs the whole buying desk from the current SCO data: how much notice each supplier needs, the
/// projection (with approved substitutes), the purchase order review, the cubes behind the KPIs and
/// dashboard, and the SCO Issues. Called by OpenOrders.Buying.ReviewService on its schedule and by
/// POST /po-review/refresh.
Class OpenOrders.Buying.Desk
{

/// Lock taken around a review; readers of the review take it shared, so they never see a review
/// that is half written.
Parameter LOCK = "^OpenOrders.Review";

/// One review at a time: POST /po-review/refresh and the hourly ReviewService can ask at once, and
/// the second waits up to <var>wait</var> seconds, then throws an exception named Busy.
ClassMethod Refresh(wait As %Integer = 60) As %String
{
    lock +@..#LOCK:wait
    if '$test throw ##class(%Exception.General).%New("Busy", , , "another review is running; try again in a minute")
    try {
        // Names and states cached by earlier runs in this process may have changed in SCO.
        do ##class(OpenOrders.Util.Lookup).Clear()
        // New deliveries change how much notice a supplier needs, so measure it again first.
        set notice = {}.%FromJSON(##class(OpenOrders.Buying.Notice).Measure())
        set projection = ##class(OpenOrders.Buying.Projection).Run()
        set review = ##class(OpenOrders.Buying.Review).Run()
        set cubes = ##class(OpenOrders.Setup.Analytics).#CUBES
        for i = 1:1:$length(cubes, ",") {
            $$$ThrowOnError(##class(%DeepSee.Utils).%BuildCube($piece(cubes, ",", i), 0, 0))
        }
        set issues = ##class(OpenOrders.Buying.Calls).Raise()
        lock -@..#LOCK
    } catch ex {
        lock -@..#LOCK
        throw ex
    }
    set needs = {}, iter = notice.suppliers.%GetIterator()
    while iter.%GetNext(.supplier, .rule) { do needs.%Set(supplier, rule.needs) }
    set result = {"notice": (needs), "projection": ({}.%FromJSON(projection)), "decisions": ({}.%FromJSON(review).decisions), "issues": ({}.%FromJSON(issues))}
    return result.%ToJSON()
}

/// The review after a buyer's decision, started as a background job by OpenOrders.BP.CallAnalysis.
/// Waits up to two minutes for a review already running; a failure is logged, not thrown.
ClassMethod RefreshAfterDecision()
{
    try {
        do ..Refresh(120)
    } catch ex {
        do ##class(%SYS.System).WriteToConsoleLog("Open Orders: review after a decision failed: "_ex.DisplayString(), 0, 1)
    }
}

/// Waits up to <var>wait</var> seconds for any review to finish and keeps one from starting until
/// EndRead() is called. Returns 0 if the review did not finish in time.
ClassMethod BeginRead(wait As %Integer = 30) As %Boolean
{
    lock +@..#LOCK#"S":wait
    return $test
}

ClassMethod EndRead()
{
    lock -@..#LOCK#"S"
}

}
