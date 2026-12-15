/// The online demo's scheduled reset: see <class>OpenOrders.Setup.Demo</class>.
Class OpenOrders.Setup.DemoResetTask Extends %SYS.Task.Definition
{

Parameter TaskName = "Open Orders demo reset";

Method OnTask() As %Status
{
    try {
        do ##class(OpenOrders.Setup.Demo).Reset()
    } catch ex {
        return ex.AsStatus()
    }
    return $$$OK
}

}
