/// What became of an incoming UBL document: applied, accepted or rejected, and why.
Class OpenOrders.UBL.Result Extends Ens.Response
{

Property messageId As %Integer;

Property docType As %String(MAXLEN = 40);

Property docId As %String(MAXLEN = 80);

Property status As %String(MAXLEN = 20);

Property note As %String(MAXLEN = 1000);

}
