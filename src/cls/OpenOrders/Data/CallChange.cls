/// One field the buyer's decision changed in SCO, with its value before and after: the record of
/// what a call did, and what the demo reset puts back. Written by OpenOrders.Buying.CallOptions
/// when a buyer picks an option on a call (an SCO Issue).
Class OpenOrders.Data.CallChange Extends %Persistent
{

/// The SCO Issue the decision answered (BUY-...).
Property issueUid As %String(MAXLEN = 80) [ Required ];

/// The option picked: the optionNumber of SCO's scenario (A, B, C).
Property optionNumber As %String(MAXLEN = 5);

Property optionName As %String(MAXLEN = 100);

/// The user who picked it, as the workflow task records it.
Property decidedBy As %String(MAXLEN = 128);

Property decidedAt As %TimeStamp;

Property comment As %String(MAXLEN = 512);

/// The SCO object changed: PurchaseOrderLine or BOM. Empty for a decision that changed nothing.
Property objectType As %String(MAXLEN = 40);

Property objectId As %String(MAXLEN = 80);

Property field As %String(MAXLEN = 40);

Property before As %String(MAXLEN = 200);

Property after As %String(MAXLEN = 200);

/// Why, in the buyer's words: "Stop: none of the 1,200 is used by 31 Jan."
Property reason As %String(MAXLEN = 500);

/// Set when the demo reset put the before value back.
Property revertedAt As %TimeStamp;

Index IssueIdx On issueUid;

}
