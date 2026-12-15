/// Sends a visitor at the server's root (/) or at /openorders without its slash to the home page, /openorders/.
/// Registered only in the demo container (docker/iris.script calls OpenOrders.Setup.WebApps.Root): on an
/// instance the package is installed into, the root belongs to its owner.
Class OpenOrders.API.Home Extends %CSP.REST
{

Parameter UseSession As BOOLEAN = 0;

XData UrlMap [ XMLNamespace = "http://www.intersystems.com/urlmap" ]
{
<Routes>
  <Route Url="/(.*)" Method="GET" Call="Go"/>
  <Route Url="/(.*)" Method="HEAD" Call="Go"/>
</Routes>
}

ClassMethod Go(path As %String) As %Status
{
    // Only the root and the app's own name move; anything else under / is not ours.
    if (path '= "") && (path '= "openorders") {
        set %response.Status = "404 Not Found"
        set %response.ContentType = "text/plain"
        write:%request.Method'="HEAD" "Not found"
        return $$$OK
    }
    set %response.Status = "302 Found"
    do %response.SetHeader("Location", "/openorders/")
    do %response.SetHeader("Cache-Control", "no-cache")
    return $$$OK
}

}
