/// Adds the Open Orders hosts (weather, buying desk) to SCO's own production, SC.Core.BP.SCDefaultProduction.
/// SCO runs one production per namespace, so new integrations are added to it rather than
/// started as a second production.
Class OpenOrders.Setup.Production
{

Parameter PRODUCTION = "SC.Core.BP.SCDefaultProduction";

/// <var>weatherURL</var>, when given, becomes the forecast operation's BaseURL.
ClassMethod Run(weatherURL As %String = "") As %Status
{
    try {
        set prod = ##class(Ens.Config.Production).%OpenId(..#PRODUCTION, , .sc)
        $$$ThrowOnError(sc)
        do ..AddItem(prod, "OpenOrders.Weather.PollService", "OpenOrders.Weather.PollService", "CallInterval", 3600, "Adapter")
        do ..AddItem(prod, "OpenOrders.Weather.HumidityProcess", "OpenOrders.Weather.HumidityProcess")
        do ..AddItem(prod, "OpenOrders.Weather.ForecastOperation", "OpenOrders.Weather.ForecastOperation")
        if weatherURL '= "" do ..SetHostSetting(prod, "OpenOrders.Weather.ForecastOperation", "BaseURL", weatherURL)
        do ..AddItem(prod, "OpenOrders.Buying.ReviewService", "OpenOrders.Buying.ReviewService", "CallInterval", 3600, "Adapter")
        // The buyer's calls: SCO's issue analysis runs CallAnalysis, which asks the buyer through
        // Interoperability Workflow. The operation's name is the workflow role it hands tasks to.
        do ..AddItem(prod, "OpenOrders.BP.CallAnalysis", "OpenOrders.BP.CallAnalysis")
        do ..AddItem(prod, ##class(OpenOrders.BP.CallAnalysis).#BUYER, "EnsLib.Workflow.Operation")
        $$$ThrowOnError(..BuyerRole())
        // OASIS UBL 2.1 with the suppliers: documents in through a folder (and the REST API), carried out
        // in SCO by an operation; the desk's own documents out through another folder.
        set ubl = ..UBLFolder()
        do ..AddItem(prod, "Open Orders UBL In", "OpenOrders.UBL.FileService", "FilePath", ##class(%File).NormalizeDirectory(ubl_"in"), "Adapter")
        do ..SetHostSetting(prod, "Open Orders UBL In", "FilePath", ##class(%File).NormalizeDirectory(ubl_"in"), "Adapter")
        do ..SetHostSetting(prod, "Open Orders UBL In", "FileSpec", "*.xml", "Adapter")
        do ..SetHostSetting(prod, "Open Orders UBL In", "ArchivePath", ##class(%File).NormalizeDirectory(ubl_"done"), "Adapter")
        do ..SetHostSetting(prod, "Open Orders UBL In", "Charset", "UTF-8", "Adapter")
        do ..SetHostSetting(prod, "Open Orders UBL In", "CallInterval", 5, "Adapter")
        do ..AddItem(prod, "Open Orders UBL to SCO", "OpenOrders.UBL.SCOOperation")
        do ..AddItem(prod, ##class(OpenOrders.UBL.Outbound).#OPERATION, "OpenOrders.UBL.FileOperation", "FilePath", ##class(%File).NormalizeDirectory(ubl_"out"), "Adapter")
        do ..SetHostSetting(prod, ##class(OpenOrders.UBL.Outbound).#OPERATION, "FilePath", ##class(%File).NormalizeDirectory(ubl_"out"), "Adapter")
        do ..SetHostSetting(prod, ##class(OpenOrders.UBL.Outbound).#OPERATION, "Charset", "UTF-8", "Adapter")
        // Called in process by Undo (Ens.Director.CreateBusinessService), so it runs no job of its own.
        do ..AddItem(prod, ##class(OpenOrders.UBL.Outbound).#SENDER, "OpenOrders.UBL.SendService")
        for i = 1:1:prod.Items.Count() {
            set:prod.Items.GetAt(i).Name=##class(OpenOrders.UBL.Outbound).#SENDER prod.Items.GetAt(i).PoolSize = 0
        }
        // SCO's queue starts one issue analysis at a time; it looks every 30 seconds by default, so the
        // seven calls of a review would take over three minutes to be priced. Every 5 seconds is enough.
        do ..SetHostSetting(prod, "Queue Issue Analysis", "CallInterval", 5, "Adapter")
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

/// The folder the UBL documents go through, with in, out and done under it: under /data when the
/// container has one, else under the instance's own mgr directory. Made here when missing.
ClassMethod UBLFolder() As %String
{
    set base = ""
    if ##class(%File).DirectoryExists("/data") {
        set base = ##class(%File).NormalizeDirectory("/data/openorders/ubl")
        if '##class(%File).CreateDirectoryChain(base) set base = ""
    }
    if base = "" set base = ##class(%File).NormalizeDirectory(##class(%File).ManagerDirectory()_"openorders/ubl")
    for sub = "in", "out", "done" {
        set dir = ##class(%File).NormalizeDirectory(base_sub)
        if '##class(%File).DirectoryExists(dir) && '##class(%File).CreateDirectoryChain(dir) {
            $$$ThrowStatus($$$ERROR($$$GeneralError, "cannot make the UBL folder "_dir))
        }
    }
    return base
}

/// The workflow role the buyer's tasks go to, with SuperUser and the demo login as members, so the
/// tasks also show in IRIS's Workflow inbox (User Portal). Safe to run again.
ClassMethod BuyerRole() As %Status
{
    set role = ##class(OpenOrders.BP.CallAnalysis).#BUYER
    try {
        if '##class(EnsLib.Workflow.RoleDefinition).%ExistsId(role) {
            $$$ThrowOnError(##class(EnsLib.Workflow.RoleDefinition).CreateRole(role))
        }
        for user = "SuperUser", ##class(OpenOrders.Setup.Demo).DemoName() {
            if '##class(EnsLib.Workflow.UserDefinition).%ExistsId(user) {
                $$$ThrowOnError(##class(EnsLib.Workflow.UserDefinition).CreateUser(user, $select(user = "SuperUser": "Buyer", 1: "Buyer (demo login)")))
            }
            set rs = ##class(%SQL.Statement).%ExecDirect(, "SELECT COUNT(*) AS n FROM EnsLib_Workflow.RoleMembership WHERE RoleName = ? AND UserName = ?", role, user)
            if rs.%Next() && (rs.n = 0) {
                $$$ThrowOnError(##class(EnsLib.Workflow.RoleDefinition).AddUserToRole(role, user))
            }
        }
        set sc = $$$OK
    } catch ex {
        set sc = ex.AsStatus()
    }
    return sc
}

ClassMethod SetHostSetting(prod As Ens.Config.Production, itemName As %String, name As %String, value As %String, target As %String = "Host")
{
    for i = 1:1:prod.Items.Count() {
        set item = prod.Items.GetAt(i)
        continue:item.Name'=itemName
        for j = 1:1:item.Settings.Count() {
            set s = item.Settings.GetAt(j)
            if (s.Name = name) && (s.Target = target) set s.Value = value return
        }
        set s = ##class(Ens.Config.Setting).%New()
        set s.Name = name, s.Value = value, s.Target = target
        do item.Settings.Insert(s)
    }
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
