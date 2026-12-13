/// Reviews the open purchase orders again on a schedule (CallInterval, default one hour), so the
/// decisions and the buyer's SCO Issues follow whatever changed in SCO: new or changed purchase
/// orders, deliveries, stock or forecast. It also runs once when the production starts.
Class OpenOrders.Buying.ReviewService Extends Ens.BusinessService
{

Parameter ADAPTER = "Ens.InboundAdapter";

Method OnProcessInput(pInput As %RegisteredObject, Output pOutput As %RegisteredObject) As %Status
{
    $$$LOGINFO("Buying desk: "_##class(OpenOrders.Buying.Desk).Refresh())
    return $$$OK
}

}
