/// Registers the Open Orders web applications: the REST API and the web page that uses it.
Class OpenOrders.Setup.WebApps
{

/// <var>root</var> is the folder holding web/.
ClassMethod Run(root As %String = "/opt/openorders") As %Status
{
    new $namespace
    set $namespace = "%SYS"
    // The API's code queries SC_Data and keeps the review in OpenOrders_Data. SQL checks table privileges
    // apart from resources, so a user SCO lets read its data (SC_Data_API) could still not run those
    // queries; only %All skips the check. SCO's own APIs solve this the same way: they give their users
    // SQL-only roles. So the API gives everyone who signs in to it one role holding exactly these SQL
    // privileges, and what each user may ask for is still decided by the SC_Data_API READ/WRITE checks in
    // OpenOrders.API.REST.
    // The role also reads SCO's KPIs (SC_BI_API:READ), so the desk can show Open Orders' KPIs to a user
    // with SCO's read-only role; GET /kpi only serves the KPIs Open Orders defines.
    if '##class(Security.Roles).Exists("OpenOrdersAPI") {
        $$$ThrowOnError(##class(Security.Roles).Create("OpenOrdersAPI", "SQL privileges the Open Orders API runs with", "SC_BI_API:R"))
    } else {
        kill r
        set r("Resources") = "SC_BI_API:R"
        $$$ThrowOnError(##class(Security.Roles).Modify("OpenOrdersAPI", .r))
    }
    $$$ThrowOnError(..GrantSQL("OpenOrdersAPI"))
    // OpenOrdersDesk is for a user who may work the desk (close its calls, review again) but must not change
    // SCO's data anywhere else, such as the online demo's public login. It holds no rights of its own outside
    // this API (it only lets the user open IRIS BI dashboards: SCO's /csp/sc application asks for %Ens_Portal,
    // the dashboard viewer for %DeepSee_Portal); inside it, the application roles below add SCO's write
    // rights, so its only ways to change anything are this API's own endpoints.
    kill r
    set r("Description") = "Works the Open Orders desk without other SCO write rights"
    set r("Resources") = "%Ens_Portal:U,%DeepSee_Portal:U"
    if ##class(Security.Roles).Exists("OpenOrdersDesk") {
        $$$ThrowOnError(##class(Security.Roles).Modify("OpenOrdersDesk", .r))
    } else {
        $$$ThrowOnError(##class(Security.Roles).Create("OpenOrdersDesk", r("Description"), r("Resources")))
    }
    kill p
    set p("DispatchClass") = "OpenOrders.API.REST"
    set p("NameSpace") = "SC"
    set p("AutheEnabled") = 32          // password, same login as SCO's own APIs
    // Application roles, each "role a user holds:roles added in this application", as SCO's own APIs do:
    // everyone gets the API's SQL role and SCO's KPI SQL role; SCO's CRUD role gets its SQL role, as in
    // SCO's data API, since raising and closing Issues runs SCO's Issue code in this process; OpenOrdersDesk
    // gets SCO's write roles here, and only here.
    set p("MatchRoles") = ":%DB_SC:OpenOrdersAPI:SC_SC_KPI_Select,SC_SC_API_CRUD:SC_SC_Dictionary_All,"_
        "OpenOrdersDesk:SC_SC_API_CRUD:SC_SC_API_Analytics:SC_SC_Dictionary_All"
    set p("Enabled") = 1
    set p("Description") = "Open Orders REST API"
    $$$ThrowOnError(..Save("/api/openorders/v1", .p))

    // The page is the built site in web/: static files that hold no data. Every number it shows comes
    // from the password-protected APIs (this project's and SCO's), called with the login typed into it.
    // OpenOrders.API.Site serves the files, so anyone may load the page. While it does, the visitor holds
    // one role, which may only read the SC database: enough to run that class, not to change anything.
    set web = ##class(%File).NormalizeDirectory(root_"/web")
    set ^|"SC"|OpenOrders.Setup("web") = web
    kill r
    set r("Description") = "Open Orders web page: run the class that serves its files"
    set r("Resources") = "%DB_SC:R"
    if ##class(Security.Roles).Exists("OpenOrdersWeb") {
        $$$ThrowOnError(##class(Security.Roles).Modify("OpenOrdersWeb", .r))
    } else {
        $$$ThrowOnError(##class(Security.Roles).Create("OpenOrdersWeb", r("Description"), r("Resources")))
    }
    kill p
    set p("DispatchClass") = "OpenOrders.API.Site"
    set p("Path") = web
    set p("NameSpace") = "SC"
    set p("AutheEnabled") = 64          // unauthenticated: anyone may load the page, not the data
    set p("MatchRoles") = ":OpenOrdersWeb"
    set p("ServeFiles") = 0             // every request goes to the class, which knows the page addresses
    set p("Enabled") = 1
    set p("Description") = "Open Orders web page"
    return ..Save("/openorders", .p)
}

/// Reading SCO's data; reading and writing the review's own tables. Granted per schema, so tables added
/// later are covered too.
ClassMethod GrantSQL(role As %String) As %Status
{
    new $namespace
    set $namespace = "SC"
    for stmt = "GRANT SELECT ON SCHEMA SC_Data TO "_role,
               "GRANT SELECT, INSERT, UPDATE, DELETE ON SCHEMA OpenOrders_Data TO "_role,
               "GRANT SELECT ON SCHEMA OpenOrders_Buying TO "_role {
        set rs = ##class(%SQL.Statement).%ExecDirect(, stmt)
        if rs.%SQLCODE < 0 return $$$ERROR($$$SQLError, rs.%SQLCODE, rs.%Message)
    }
    return $$$OK
}

/// Demo container only: the server's root (/) and /openorders without its slash lead to the home page.
/// Called from docker/iris.script after the install, never by the package install: on an instance the
/// package is installed into, the root belongs to its owner.
ClassMethod Root() As %Status
{
    new $namespace
    set $namespace = "%SYS"
    if ##class(Security.Applications).Exists("/") {
        set app = ##class(Security.Applications).%OpenId("/")
        // Leave a root application that someone else set up alone.
        return:$isobject(app)&&(app.DispatchClass'="OpenOrders.API.Home") $$$OK
    }
    kill p
    set p("DispatchClass") = "OpenOrders.API.Home"
    set p("NameSpace") = "SC"
    set p("AutheEnabled") = 64
    set p("MatchRoles") = ":OpenOrdersWeb"
    set p("Enabled") = 1
    set p("Description") = "Leads to the Open Orders home page"
    return ..Save("/", .p)
}

ClassMethod Save(name As %String, ByRef props) As %Status
{
    if ##class(Security.Applications).Exists(name) {
        return ##class(Security.Applications).Modify(name, .props)
    }
    return ##class(Security.Applications).Create(name, .props)
}

}
