/// How one supplier delivered when given a certain number of days' notice: every delivered supply
/// shipment, grouped by the notice on its purchase order (requested delivery date minus the day
/// the order was placed).
Class OpenOrders.Data.NoticeStat Extends %Persistent
{

Property supplierId As %String(MAXLEN = 50) [ Required ];

/// Days of notice; the last group holds every shipment with at least that much notice.
Property noticeDays As %Integer [ Required ];

Property shipments As %Integer;

/// Shipments that arrived on or before the requested day.
Property onTime As %Integer;

/// Most days any of these shipments arrived after the requested day (0 when none was late).
Property worstDaysLate As %Integer;

Index SupplierNoticeIdx On (supplierId, noticeDays) [ Unique ];

}
