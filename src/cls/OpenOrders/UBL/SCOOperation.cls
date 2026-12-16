/// Carries an incoming UBL document out in SCO (<class>OpenOrders.UBL.Inbound</class>): an OrderResponse
/// changes the purchase order lines, a DespatchAdvice creates or updates the supply shipment. When SCO
/// changed, the review runs again in the background, so every page shows the orders as they now stand.
Class OpenOrders.UBL.SCOOperation Extends Ens.BusinessOperation
{

Parameter INVOCATION = "Queue";

Method Apply(request As OpenOrders.UBL.Message, Output response As OpenOrders.UBL.Result) As %Status
{
    do request.xml.Rewind()
    set xml = request.xml.Read(request.xml.Size + 1)
    set result = {}.%FromJSON(##class(OpenOrders.UBL.Inbound).Receive(xml, request.channel))
    set response = ##class(OpenOrders.UBL.Result).%New()
    set response.messageId = result.id, response.docType = result.docType, response.docId = result.docId
    set response.status = result.status, response.note = result.note
    $$$LOGINFO("UBL "_result.docType_" "_result.docId_" ("_request.channel_"): "_result.status_". "_result.note)
    if result.status = "applied" {
        job ##class(OpenOrders.Buying.Desk).RefreshAfterDecision()
    }
    return $$$OK
}

XData MessageMap
{
<MapItems>
  <MapItem MessageType="OpenOrders.UBL.Message">
    <Method>Apply</Method>
  </MapItem>
</MapItems>
}

}
