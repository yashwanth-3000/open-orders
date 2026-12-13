/// Adds the Open Orders hosts (weather, buying desk) to SCO's own production, SC.Core.BP.SCDefaultProduction.
/// SCO runs one production per namespace, so new integrations are added to it rather than
/// started as a second production.
Class OpenOrders.Setup.Production
{

Parameter PRODUCTION = "SC.Core.BP.SCDefaultProduction";

ClassMethod Run() As %Status
{
    try {
        set prod = ##class(Ens.Config.Production).%OpenId(..#PRODUCTION, , .sc)
        $$$ThrowOnError(sc)
        do ..AddItem(prod, "OpenOrders.Weather.PollService", "OpenOrders.Weather.PollService", "CallInterval", 3600, "Adapter")
        do ..AddItem(prod, "OpenOrders.Weather.HumidityProcess", "OpenOrders.Weather.HumidityProcess")
        do ..AddItem(prod, "OpenOrders.Weather.ForecastOperation", "OpenOrders.Weather.ForecastOperation")
        do ..AddItem(prod, "OpenOrders.Buying.ReviewService", "OpenOrders.Buying.ReviewService", "CallInterval", 3600, "Adapter")
        $$$ThrowOnError(prod.%Save())
        set sc = $$$OK
        if ##class(Ens.Director).IsProductionRunning() {
            set sc = ##class(Ens.Director).UpdateProduction()
        }
    } catch ex {
        set sc = ex.AsStatus()
    }
    return sc
}

ClassMethod AddItem(prod As Ens.Config.Production, name As %String, className As %String, setting As %String = "", value As %String = "", target As %String = "Host")
{
    for i = 1:1:prod.Items.Count() {
        if prod.Items.GetAt(i).Name = name return
    }
    set item = ##class(Ens.Config.Item).%New()
    set item.Name = name, item.ClassName = className, item.PoolSize = 1, item.Enabled = 1
    if setting '= "" {
        set s = ##class(Ens.Config.Setting).%New()
        set s.Name = setting, s.Value = value, s.Target = target
        do item.Settings.Insert(s)
    }
    do prod.Items.Insert(item)
}

}
