/// Imports the IRIS BI pivots and dashboard in dfi/ (folder "Open Orders" in the User Portal).
/// Each pivot is a saved MDX query on one of the Open Orders cubes; the dashboard lays them out.
Class OpenOrders.Setup.Dashboards
{

/// Term list that gives each purchase order decision its own chart colour, so the decisions can
/// be told apart at a glance (the dashboard widget names it in dataColorList).
Parameter DECISIONCOLOURS = "Open Orders decision colours";

ClassMethod Run(root As %String) As %Status
{
    set sc = $$$OK
    try {
        $$$ThrowOnError(..DecisionColours())
        set dir = ##class(%File).NormalizeDirectory(root_"/dfi")
        // Pivots first: the dashboard refers to them by name.
        for pattern = "*.pivot.dfi", "*.dashboard.dfi" {
            set rs = ##class(%ResultSet).%New("%File:FileSet")
            $$$ThrowOnError(rs.Execute(dir, pattern))
            while rs.Next() {
                $$$ThrowOnError(##class(%DeepSee.UserLibrary.Utils).%Import(rs.Get("Name"), 1, 0))
                write !, "  imported ", ##class(%File).GetFilename(rs.Get("Name"))
            }
        }
        write !
    } catch ex {
        set sc = ex.AsStatus()
    }
    return sc
}

/// Keep green, Reduce orange, Switch blue, Stop red, Ask grey.
ClassMethod DecisionColours() As %Status
{
    set list = ..#DECISIONCOLOURS
    $$$QuitOnError(##class(%DeepSee.TermList).%CreateTermList(list, "Decision colours", , , "Chart colour for each purchase order decision"))
    for pair = "Keep=#009E73", "Reduce=#E69F00", "Switch=#0072B2", "Stop=#CC3311", "Ask=#8C8C8C" {
        $$$QuitOnError(##class(%DeepSee.TermList).%SetValue(list, $piece(pair, "="), $piece(pair, "=", 2)))
    }
    return $$$OK
}

}
