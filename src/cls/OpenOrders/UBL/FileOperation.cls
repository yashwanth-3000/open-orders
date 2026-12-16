/// Sends the desk's UBL documents (OrderChange, OrderCancellation) to the supplier: writes each one as a
/// file in the out-folder, named after its type and id, where the supplier's connection picks it up.
Class OpenOrders.UBL.FileOperation Extends Ens.BusinessOperation
{

Parameter ADAPTER = "EnsLib.File.OutboundAdapter";

Parameter INVOCATION = "Queue";

Property Adapter As EnsLib.File.OutboundAdapter;

Method Send(request As OpenOrders.UBL.Message, Output response As Ens.Response) As %Status
{
    set name = request.docType_"-"_$translate(request.docId, "/\:*?""<>| ", "__________")_".xml"
    do request.xml.Rewind()
    // The adapter's Charset setting (UTF-8) writes the characters as the XML declaration says.
    set sc = ..Adapter.PutStream(name, request.xml)
    if request.messageId '= "" {
        set row = ##class(OpenOrders.Data.UBLMessage).%OpenId(request.messageId)
        if $isobject(row) {
            set row.status = $select($$$ISOK(sc): "sent", 1: "failed"), row.channel = name
            set:$$$ISERR(sc) row.note = $extract("Not sent: "_$system.Status.GetErrorText(sc), 1, 1000)
            do row.%Save()
        }
    }
    $$$LOGINFO("UBL "_request.docType_" "_request.docId_" to "_request.supplierId_": "_$select($$$ISOK(sc): ..Adapter.FilePath_name, 1: "failed"))
    return sc
}

XData MessageMap
{
<MapItems>
  <MapItem MessageType="OpenOrders.UBL.Message">
    <Method>Send</Method>
  </MapItem>
</MapItems>
}

}
