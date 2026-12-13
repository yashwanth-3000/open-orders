/// Builds a ready-to-use Open Orders instance on a fresh SCO Community Edition image.
/// Called once from docker/iris.script at image build time; safe to re-run.
Class OpenOrders.Setup.Installer
{

/// Entry point. <var>root</var> is the folder the repository was copied to.
ClassMethod Run(root As %String = "/opt/openorders") As %Status
{
    set sc = $$$OK
    try {
        set dataset = ##class(%File).NormalizeDirectory(root_"/dataset")
        $$$ThrowOnError(..LoadContestData(dataset))
        $$$ThrowOnError(##class(OpenOrders.Setup.DataFixes).Apply(dataset))
        $$$ThrowOnError(##class(OpenOrders.Setup.DataCheck).Run(dataset))
        $$$ThrowOnError(##class(OpenOrders.Setup.OwnData).Load(##class(%File).NormalizeDirectory(root_"/data")))
        write !, "Supplier notice: ", ##class(OpenOrders.Buying.Notice).Measure()
        // The buyer's SCO Issues are raised when the production starts (OpenOrders.Buying.ReviewService).
        write !, "Projection: ", ##class(OpenOrders.Buying.Projection).Run()
        write !, "PO review: ", ##class(OpenOrders.Buying.Review).Run(), !
        $$$ThrowOnError(##class(OpenOrders.Setup.Analytics).Run(root))
        $$$ThrowOnError(##class(OpenOrders.Setup.Dashboards).Run(root))
        $$$ThrowOnError(##class(OpenOrders.Setup.WebApps).Run())
        $$$ThrowOnError(##class(OpenOrders.Setup.Production).Run())
    } catch ex {
        set sc = ex.AsStatus()
    }
    return sc
}

/// Loads the 17 contest CSV files with SCO's own loader.
/// It reads the files exactly as published; DataFixes fills in what it leaves out.
ClassMethod LoadContestData(dataset As %String) As %Status
{
    // Start from empty tables so a re-run never duplicates rows.
    $$$ThrowOnError(##class(SC.Core.Util.DataLoader).DeleteAll())
    return ##class(SC.Core.Util.DataLoader).LoadData(dataset)
}

}
