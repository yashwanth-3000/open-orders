/// A UBL document travelling through the production, to a supplier or from one. The document itself
/// is in <property>xml</property>, so Visual Trace shows it as sent or received.
Class OpenOrders.UBL.Message Extends Ens.Request
{

/// The document's row in OpenOrders.Data.UBLMessage; empty for an incoming document not yet stored.
Property messageId As %Integer;

Property docType As %String(MAXLEN = 40);

Property docId As %String(MAXLEN = 80);

Property supplierId As %String(MAXLEN = 80);

Property purchaseOrderId As %String(MAXLEN = 80);

/// Where it came from: the file name, or REST.
Property channel As %String(MAXLEN = 255);

Property xml As %Stream.GlobalCharacter;

/// The message for a stored document.
ClassMethod For(id As %Integer) As OpenOrders.UBL.Message
{
    set row = ##class(OpenOrders.Data.UBLMessage).%OpenId(id, 0, .sc)
    $$$ThrowOnError(sc)
    set msg = ..%New()
    set msg.messageId = id, msg.docType = row.docType, msg.docId = row.docId
    set msg.supplierId = row.supplierId, msg.purchaseOrderId = row.purchaseOrderId
    do msg.xml.CopyFrom(row.xml)
    return msg
}

}
