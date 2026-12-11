/// One part and one week of the projection.
Class OpenOrders.Data.PlanWeek Extends %Persistent
{

Property productId As %String(MAXLEN = 50) [ Required ];

/// Monday of the week.
Property weekStart As %Date [ Required ];

Property needed As %Numeric;

Property receipts As %Numeric;

Property shortUnits As %Numeric;

Property wasteUnits As %Numeric;

/// Usable stock at the end of the week (on-hand lots that can still ship plus arrived inbound).
Property endStock As %Numeric;

Index ProductWeekIdx On (productId, weekStart) [ Unique ];

}
