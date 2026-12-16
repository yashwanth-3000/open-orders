/// Hands the desk's prepared UBL documents to the file operation that sends them, for code that runs
/// outside the production (Undo on the Calls page). Has no adapter: it is called with
/// Ens.Director.CreateBusinessService by <class>OpenOrders.UBL.Outbound</class>.
Class OpenOrders.UBL.SendService Extends Ens.BusinessService
{

Property TargetConfigName As Ens.DataType.ConfigName [ InitialExpression = {##class(OpenOrders.UBL.Outbound).#OPERATION} ];

Parameter SETTINGS = "TargetConfigName:Basic";

Method OnProcessInput(input As OpenOrders.UBL.Message, Output output As %RegisteredObject, ByRef hint As %String) As %Status
{
    return ..SendRequestAsync(..TargetConfigName, input)
}

}
