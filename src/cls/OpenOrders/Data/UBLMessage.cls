/// One OASIS UBL 2.1 document the desk sent to a supplier or received from one, as it went over the
/// wire, with what became of it. Written by <class>OpenOrders.UBL.Outbound</class> (OrderChange and
/// OrderCancellation, buyer to supplier) and <class>OpenOrders.UBL.Inbound</class> (OrderResponse and
/// DespatchAdvice, supplier to buyer).
Class OpenOrders.Data.UBLMessage Extends %Persistent
{

/// in (from a supplier) or out (to a supplier).
Property direction As %String(MAXLEN = 3, VALUELIST = ",in,out") [ Required ];

/// The UBL document type: OrderChange, OrderCancellation, OrderResponse or DespatchAdvice. Empty when
/// an incoming document could not be read.
Property docType As %String(MAXLEN = 40);

/// The document's own cbc:ID.
Property docId As %String(MAXLEN = 80);

Property supplierId As %String(MAXLEN = 80);

/// The SCO purchase order the document is about.
Property purchaseOrderId As %String(MAXLEN = 80);

/// The buyer's call (BUY- Issue) whose decision sent it; empty for an incoming document.
Property issueUid As %String(MAXLEN = 80);

/// out: queued, then sent once the file is written. in: received, then applied (SCO changed),
/// accepted (read, nothing in SCO to change), rejected (with the reason in note) or reverted (its
/// changes to SCO were put back).
Property status As %String(MAXLEN = 20) [ Required ];

/// What the document did, or why it was refused.
Property note As %String(MAXLEN = 1000);

/// Where it came from or went: the file name, or "REST" for a document posted to the API.
Property channel As %String(MAXLEN = 255);

/// The document as sent or received.
Property xml As %Stream.GlobalCharacter;

Property createdAt As %TimeStamp [ InitialExpression = {$zdatetime($ztimestamp, 3)} ];

Index IssueIdx On issueUid;

Index OrderIdx On purchaseOrderId;

/// The key under which this document's changes to SCO are kept in <class>OpenOrders.Data.CallChange</class>.
ClassMethod ChangeKey(id As %Integer) As %String [ CodeMode = expression ]
{
"UBL-IN-"_id
}

}
