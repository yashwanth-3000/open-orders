/// Runs the whole buying desk from the current SCO data: the projection (with approved
/// substitutes), the purchase order review, the cube behind the dashboard, and the SCO Issues.
/// Called by OpenOrders.Buying.ReviewService on its schedule and by POST /po-review/refresh.
Class OpenOrders.Buying.Desk
{

ClassMethod Refresh() As %String
{
    set projection = ##class(OpenOrders.Buying.Projection).Run()
    set review = ##class(OpenOrders.Buying.Review).Run()
    $$$ThrowOnError(##class(%DeepSee.Utils).%BuildCube("OpenOrdersPOReview", 0, 0))
    set issues = ##class(OpenOrders.Buying.Calls).Raise()
    set result = {"projection": ({}.%FromJSON(projection)), "decisions": ({}.%FromJSON(review).decisions), "issues": ({}.%FromJSON(issues))}
    return result.%ToJSON()
}

}
