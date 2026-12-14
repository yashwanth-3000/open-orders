/// Builds the Open Orders cubes and registers their Business KPIs with SCO.
/// KPI definitions live as JSON files in kpi/ and are sent through SCO's own KPI REST API,
/// so they are created exactly as if someone had defined them in SCO.
Class OpenOrders.Setup.Analytics
{

/// Cubes in build order.
Parameter CUBES = "OpenOrdersSupplierDelivery,OpenOrdersInboundHumidity,OpenOrdersInventory,OpenOrdersSalesOrders,OpenOrdersRevenue,OpenOrdersPOReview";

ClassMethod Run(root As %String) As %Status
{
    try {
        do ##class(OpenOrders.Util.Lookup).Clear()
        for i = 1:1:$length(..#CUBES, ",") {
            set cube = $piece(..#CUBES, ",", i)
            $$$ThrowOnError(##class(%DeepSee.Utils).%BuildCube(cube, 0, 0))
            write !, "Cube built: ", cube
        }
        $$$ThrowOnError(..DefineKPIs(##class(%File).NormalizeDirectory(root_"/kpi")))
        set sc = $$$OK
    } catch ex {
        set sc = ex.AsStatus()
    }
    return sc
}

/// Creates each KPI, or replaces it if it already exists, so re-running is harmless.
ClassMethod DefineKPIs(dir As %String) As %Status
{
    set rs = ##class(%File).FileSetFunc(dir, "*.json")
    while rs.%Next() {
        set def = ##class(%DynamicObject).%FromJSONFile(rs.Name)
        set exists = (##class(OpenOrders.Util.SCO).Call("GET", "scbi", "/kpi/definitions/"_def.name) = 200)
        set status = $select(exists: ##class(OpenOrders.Util.SCO).Call("PUT", "scbi", "/kpi/definitions/"_def.name, def, .result),
                             1: ##class(OpenOrders.Util.SCO).Call("POST", "scbi", "/kpi/definitions", def, .result))
        if (status '= 200) && (status '= 201) {
            return $$$ERROR($$$GeneralError, "KPI "_def.name_" rejected ("_status_"): "_$select($isobject($get(result)): result.%ToJSON(), 1: ""))
        }
        write !, "KPI ", $select(exists: "updated", 1: "created"), ": ", def.name
    }
    return $$$OK
}

}
