/// Turns a container into the public online demo. Developer Cloud calls it after IRIS starts
/// (IRIS init method <b>SC:##class(OpenOrders.Setup.Demo).Run()</b>); a local install never runs it.
/// <ul>
/// <li>SuperUser, _SYSTEM and Admin get the password in the ADMIN_PASSWORD variable, or a random
/// one nobody knows when it is not set, so the image's well-known password never faces the
/// internet.</li>
/// <li>A demo user (DEMO_USER / DEMO_PASSWORD, default demo / holiday-rush) gets SCO's read-only API
/// role and OpenOrdersDesk: it can use every desk page, answer a buyer's call (or undo the answer) and review again through
/// the Open Orders API, but cannot change or delete SCO's data through SCO's own APIs, and has no
/// Management Portal page past the empty home page, no code and no security rights. The login is
/// written to web/demo.json, so the sign-in card can show it.</li>
/// <li>The forecast operation replays the recorded storm week in process, since the replay
/// container does not exist there (WEATHER_MODE=live uses Open-Meteo instead).</li>
/// <li>Every 30 minutes, calls answered more than 30 minutes ago are undone and opened again, so the
/// next visitor finds the same desk.</li>
/// </ul>
Class OpenOrders.Setup.Demo
{

Parameter ROLES = "SC_SC_API_RO,OpenOrdersDesk";

Parameter TASK = "Open Orders demo reset";

/// Minutes a call closed by hand stays closed before the reset opens it again.
Parameter KEEPMINUTES = 30;

ClassMethod Run(root As %String = "/opt/openorders") As %Status
{
    set sc = $$$OK
    try {
        $$$ThrowOnError(..Lock())
        $$$ThrowOnError(..DemoUser())
        $$$ThrowOnError(..Announce(root))
        if $zconvert($system.Util.GetEnviron("WEATHER_MODE"), "L") '= "live" {
            $$$ThrowOnError(##class(OpenOrders.Setup.Production).Run(##class(OpenOrders.Setup.Package).FileURL(##class(%File).NormalizeDirectory(root_"/weather-replay"))))
        }
        // The production's first poll ran when the container started, before the source was set, so the
        // dock would stay empty until the next hourly poll. Ask for the forecast now, as the dock page does.
        if ##class(Ens.Director).IsProductionRunning() {
            $$$ThrowOnError(##class(Ens.Director).CreateBusinessService("OpenOrders.Weather.PollService", .service))
            $$$ThrowOnError(service.ProcessInput(##class(Ens.StringContainer).%New()))
        }
        $$$ThrowOnError(..Schedule())
        // The reset only tidies up after earlier visitors: if it fails, the demo still starts and the
        // error goes to the console log; the scheduled task tries again in 30 minutes.
        try {
            write !, "Online demo ready; reset: ", ..Reset(), !
        } catch resetErr {
            do ##class(%SYS.System).WriteToConsoleLog("Open Orders demo reset failed: "_resetErr.DisplayString(), 0, 1)
        }
    } catch ex {
        set sc = ex.AsStatus()
    }
    return sc
}

/// Replaces the image's default passwords on the administrator accounts.
ClassMethod Lock() As %Status
{
    new $namespace
    set $namespace = "%SYS"
    set password = $system.Util.GetEnviron("ADMIN_PASSWORD")
    if password = "" set password = $translate($system.Encryption.Base64Encode($system.Encryption.GenCryptRand(24)), "+/=", "xyz")
    for user = "SuperUser", "_SYSTEM", "Admin" {
        continue:'##class(Security.Users).Exists(user)
        kill p
        set p("Password") = password, p("ChangePassword") = 0, p("PasswordNeverExpires") = 1
        set sc = ##class(Security.Users).Modify(user, .p)
        return:$$$ISERR(sc) sc
    }
    return $$$OK
}

ClassMethod DemoUser() As %Status
{
    new $namespace
    set $namespace = "%SYS"
    set name = ..DemoName()
    set password = $system.Util.GetEnviron("DEMO_PASSWORD")
    set:password="" password = "holiday-rush"
    kill p
    set p("Password") = password, p("Roles") = ..#ROLES, p("NameSpace") = "SC", p("Enabled") = 1
    set p("FullName") = "Open Orders demo", p("ChangePassword") = 0, p("PasswordNeverExpires") = 1
    if '##class(Security.Users).Exists(name) {
        set sc = ##class(Security.Users).Create(name, ..#ROLES, password, "Open Orders demo", "SC")
        return:$$$ISERR(sc) sc
    }
    return ##class(Security.Users).Modify(name, .p)
}

/// Puts the demo login in web/demo.json, so the sign-in card starts filled in with it. The Docker install
/// gets the file from docker-compose.yml instead; an install into an existing SCO has none, and the card
/// asks for the reader's own SCO login.
ClassMethod Announce(root As %String) As %Status
{
    set password = $system.Util.GetEnviron("DEMO_PASSWORD")
    set:password="" password = "holiday-rush"
    set file = ##class(%Stream.FileCharacter).%New()
    $$$QuitOnError(file.LinkToFile(##class(%File).NormalizeDirectory(root_"/web")_"demo.json"))
    set file.TranslateTable = "UTF8"
    do file.Write({"user": (..DemoName()), "password": (password), "online": true}.%ToJSON())
    return file.%Save()
}

ClassMethod DemoName() As %String
{
    set name = $system.Util.GetEnviron("DEMO_USER")
    return $select(name = "": "demo", 1: name)
}

/// Runs the reset every 30 minutes, as SuperUser (it reopens Issues through SCO's own API).
ClassMethod Schedule() As %Status
{
    new $namespace
    set $namespace = "%SYS"
    set id = "", name = ..#TASK
    &sql(SELECT ID INTO :id FROM %SYS.Task WHERE Name = :name)
    set task = $select(SQLCODE = 0: ##class(%SYS.Task).%OpenId(id), 1: ##class(%SYS.Task).%New())
    set task.Name = ..#TASK, task.NameSpace = "SC", task.TaskClass = "OpenOrders.Setup.DemoResetTask"
    set task.Description = "Opens again the buyer's calls the online demo's visitors closed"
    // A new task's StartDate defaults to tomorrow; the demo needs its reset from the first day.
    set task.StartDate = +$horolog
    set task.RunAsUser = "SuperUser"
    set task.TimePeriod = 0, task.DailyFrequency = 1, task.DailyFrequencyTime = 0, task.DailyIncrement = 30
    set task.DailyStartTime = 0, task.DailyEndTime = 86399
    return task.%Save()
}

/// Puts back what visitors' decisions on calls and their supplier documents changed in SCO
/// (OpenOrders.Buying.CallOptions.Revert, which also deletes the shipments a document created), then
/// opens again, through SCO's own Issue API, every Open Orders call (BUY-) and dock alert (DAMPDOCK-) closed
/// by hand (on the demo, by a visitor) that has not changed for KEEPMINUTES. Issues the review or the dock
/// check closed itself, whose note starts "No longer needed:" or "No longer at risk:", are left alone: the
/// next review or forecast manages those. Returns how many it
/// opened. (SCO's close action records neither who closed an Issue nor closeTime, so the note and
/// lastUpdatedTime are what tell them apart.) Supplier documents older than KEEPMINUTES are deleted from the log. <var>minutes</var> overrides KEEPMINUTES; 0 opens them all now.
ClassMethod Reset(minutes As %Integer = -1) As %Integer [ Language = python ]
{
    import iris, json

    sco = iris.cls("OpenOrders.Util.SCO")
    keep = int(minutes) if int(minutes) >= 0 else int(iris.cls("OpenOrders.Setup.Demo")._GetParameter("KEEPMINUTES"))
    # First put back what visitors' decisions changed in SCO's purchase orders and bill of materials.
    restored = iris.cls("OpenOrders.Buying.CallOptions").Revert(keep)
    opened = 0
    for (uid,) in list(iris.sql.exec(
            "SELECT %EXACT(uid) FROM SC_Data.Issue WHERE status = 'closed' "
            "AND (uid %STARTSWITH 'BUY-' OR uid %STARTSWITH 'DAMPDOCK-') "
            "AND (resolutionNote IS NULL OR NOT (resolutionNote %STARTSWITH 'No longer needed:' "
            "OR resolutionNote %STARTSWITH 'No longer at risk:')) "
            "AND lastUpdatedTime <= DATEADD('mi', ?, GETUTCDATE())", -keep)):
        got = json.loads(sco.CallJSON("GET", "scdata", f"/issues/{uid}", ""))
        if int(got["status"]) != 200:
            raise RuntimeError(f"SCO refused GET /issues/{uid}: {got}")
        issue = got["body"]
        issue.update({"status": "open", "resolutionNote": "", "resolutionType": ""})
        # Fields SCO fills in itself are refused on the way back in.
        for k in ("ID", "closeTime", "resolutionUser", "lastUpdatedTime", "recordCreatedTime", "latestAnalysis"):
            issue.pop(k, None)
        put = json.loads(sco.CallJSON("PUT", "scdata", f"/issues/{uid}", json.dumps(issue)))
        if int(put["status"]) not in (200, 201):
            raise RuntimeError(f"SCO refused PUT /issues/{uid}: {put}")
        opened += 1
    # Then clear the supplier documents visitors sent or received, so the next visitor's Messages page
    # starts empty, as the image ships. A document still queued for the file operation is left to go out.
    try:
        iris.sql.exec("DELETE FROM OpenOrders_Data.UBLMessage WHERE status <> 'queued' "
                      "AND createdAt <= DATEADD('mi', ?, GETUTCDATE())", -keep)
    except Exception as e:
        # Clearing the log is housekeeping: the calls above are what the next visitor needs.
        iris.cls("%SYS.System").WriteToConsoleLog(
            "Open Orders demo reset could not clear old supplier documents: "
            + repr(e) + " " + str(getattr(e, "sqlcode", "")) + " " + str(getattr(e, "message", "")), 0, 1)
    if restored or opened:
        # Review again: the calls get their options priced from the orders as they were.
        iris.cls("OpenOrders.Buying.Desk").Refresh(120)
    return opened
}

}
