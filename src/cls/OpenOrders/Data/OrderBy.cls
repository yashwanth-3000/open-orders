/// The last day a new order can still be placed with one supplier for one shortage week, if
/// switching open lines falls through: the day the shortage starts minus the notice that supplier
/// needs to deliver on time.
Class OpenOrders.Data.OrderBy Extends %Persistent
{

Property productId As %String(MAXLEN = 50) [ Required ];

/// First short day of the shortage week.
Property neededBy As %Date [ Required ];

/// Units short that week.
Property units As %Numeric;

Property supplierId As %String(MAXLEN = 50) [ Required ];

/// Days of notice this supplier needs (see OpenOrders.Buying.Notice).
Property noticeDays As %Integer;

/// Last day to place the order.
Property orderBy As %Date;

/// Share of this supplier's shipments with exactly that notice that came on time (%).
Property onTimeRate As %Numeric(SCALE = 1);

/// Most days any of them was late.
Property worstDaysLate As %Integer;

/// 1 when the order-by day is already past.
Property tooLate As %Boolean;

Index TrancheSupplierIdx On (productId, neededBy, supplierId) [ Unique ];

}
