/// Takes in suppliers' UBL documents (OrderResponse, DespatchAdvice): every *.xml file put in the
/// in-folder, and every document posted to POST /api/openorders/v1/ubl (which hands it to this service).
/// Each one goes to the UBL operation that carries it out in SCO; a file is then moved to the done
/// folder.
Class OpenOrders.UBL.FileService Extends Ens.BusinessService
{

Parameter ADAPTER = "EnsLib.File.InboundAdapter";

/// The operation that carries documents out in SCO.
Property TargetConfigName As Ens.DataType.ConfigName [ InitialExpression = "Open Orders UBL to SCO" ];

Parameter SETTINGS = "TargetConfigName:Basic:selector?context={Ens.ContextSearch/ProductionItems?targets=1&productionName=@productionId}";

/// <var>input</var> is a file from the adapter, or an OpenOrders.UBL.Message from the REST API.
/// <var>output</var> is the OpenOrders.UBL.Result.
Method OnProcessInput(input As %RegisteredObject, Output output As %RegisteredObject, ByRef hint As %String) As %Status
{
    if input.%IsA("OpenOrders.UBL.Message") {
        set request = input
    } else {
        set request = ##class(OpenOrders.UBL.Message).%New()
        set request.channel = ##class(%File).GetFilename($get(input.Attributes("Filename"), "file"))
        $$$QuitOnError(request.xml.CopyFrom(input))
    }
    return ..SendRequestSync(..TargetConfigName, request, .output)
}

}
