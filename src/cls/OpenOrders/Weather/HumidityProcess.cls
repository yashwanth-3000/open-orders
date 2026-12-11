/// One refresh: get the forecast, store each hour, work out the humidity on the receiving dock,
/// then raise, update or close SCO Issues for deliveries that would wait on a damp dock.
Class OpenOrders.Weather.HumidityProcess Extends Ens.BusinessProcess
{

Property Operation As Ens.DataType.ConfigName [ InitialExpression = "OpenOrders.Weather.ForecastOperation" ];

Parameter SETTINGS = "Operation:Basic";

Method OnRequest(request As OpenOrders.Weather.RefreshRequest, Output response As Ens.Response) As %Status
{
    &sql(SELECT latitude, longitude INTO :lat, :lon FROM SC_Data.Location WHERE uid = :request.locationId)
    if SQLCODE '= 0 return $$$ERROR($$$GeneralError, "Unknown location "_request.locationId)

    set fetch = ##class(OpenOrders.Weather.FetchRequest).%New()
    set fetch.locationId = request.locationId, fetch.latitude = lat, fetch.longitude = lon
    $$$ThrowOnError(..SendRequestSync(..Operation, fetch, .forecast))

    set stored = ##class(OpenOrders.Weather.Ingest).Store(request.locationId, forecast.source, forecast.forecast.Read(10000000))
    set from = ##class(OpenOrders.Weather.Ingest).ForecastFrom()
    set checked = ##class(OpenOrders.Humidity.Dock).Recompute(request.locationId, from)
    $$$ThrowOnError(##class(%DeepSee.Utils).%BuildCube("OpenOrdersInboundHumidity", 0, 0))
    set result = ##class(OpenOrders.Humidity.Dock).Evaluate(request.locationId, from)
    $$$LOGINFO("Stored "_stored_" weather hours, checked "_checked_" deliveries; issues: "_result)
    return $$$OK
}

}
