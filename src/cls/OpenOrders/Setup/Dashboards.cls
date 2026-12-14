/// Imports the IRIS BI pivots and dashboard in dfi/ (folder "Open Orders" in the User Portal).
/// Each pivot is a saved MDX query on one of the Open Orders cubes; the dashboard lays them out.
Class OpenOrders.Setup.Dashboards
{

/// Term list that gives each purchase order decision its own chart colour, so the decisions can
/// be told apart at a glance (the dashboard widget names it in dataColorList).
Parameter DECISIONCOLOURS = "Open Orders decision colours";

/// Damp dock red, safe green, for the deliveries widget.
Parameter DOCKCOLOURS = "Open Orders dock colours";

/// Expired red, inside the 21-day window orange, shippable green, for the inventory widget.
Parameter EXPIRYCOLOURS = "Open Orders expiry colours";

ClassMethod Run(root As %String) As %Status
{
    set sc = $$$OK
    try {
        $$$ThrowOnError(..Colours(..#DECISIONCOLOURS, "Decision colours", "Chart colour for each purchase order decision", "Keep=#009E73,Reduce=#E69F00,Switch=#0072B2,Stop=#CC3311,Ask=#8C8C8C"))
        $$$ThrowOnError(..Colours(..#DOCKCOLOURS, "Dock colours", "Chart colour for deliveries due on a damp or a safe dock", "DampDock=#CC3311,Safe=#009E73"))
        $$$ThrowOnError(..Colours(..#EXPIRYCOLOURS, "Expiry colours", "Chart colour for inventory by expiry state", "Expired=#CC3311,Within21Days=#E69F00,Shippable=#009E73"))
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

/// Creates term list <var>list</var> with one chart colour per series, in the order the pivot shows
/// the series (IRIS BI takes the colours of dataColorList in that order).
/// <var>pairs</var> is "series=#rrggbb,...".
ClassMethod Colours(list As %String, caption As %String, description As %String, pairs As %String) As %Status
{
    $$$QuitOnError(##class(%DeepSee.TermList).%CreateTermList(list, caption, , , description))
    for i = 1:1:$length(pairs, ",") {
        set pair = $piece(pairs, ",", i)
        $$$QuitOnError(##class(%DeepSee.TermList).%SetValue(list, $piece(pair, "="), $piece(pair, "=", 2)))
    }
    return $$$OK
}

}
