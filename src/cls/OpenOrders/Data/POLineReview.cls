/// The decision for one open purchase order line: what is still to come, how much of it the
/// projection uses before the end of the horizon, and what to do about it.
Class OpenOrders.Data.POLineReview Extends %Persistent
{

Property purchaseOrderId As %String(MAXLEN = 50) [ Required ];

Property purchaseOrderLineId As %String(MAXLEN = 60) [ Required ];

Property supplierId As %String(MAXLEN = 50);

Property productId As %String(MAXLEN = 50);

/// OPEN (nothing shipped yet) or PARTIALSHIP.
Property orderStatus As %String(MAXLEN = 20);

Property requestShipDate As %Date;

Property requestedDelivery As %Date;

/// Units still to come on this line.
Property openQty As %Numeric;

/// Units of it the projection uses by the end of the horizon.
Property usedQty As %Numeric;

/// First day any of it is used.
Property firstUsed As %Date;

Property unitCost As %Numeric(SCALE = 4);

Property openValue As %Numeric(SCALE = 2);

/// Value of the units not used by the end of the horizon.
Property unneededValue As %Numeric(SCALE = 2);

/// 1 when the line can still be changed: the order is Open and the supplier is not due to ship yet.
Property changeable As %Boolean;

/// Keep, Reduce, Stop, Switch or Ask.
Property decision As %String(MAXLEN = 20);

/// For Reduce: the quantity to keep.
Property keepQty As %Numeric;

/// For Switch: the part to order on this line instead, and how many.
Property switchProductId As %String(MAXLEN = 50);

Property switchQty As %Numeric;

/// For Switch: days between today and the line's requested delivery date, which is the notice
/// the supplier gets for the switched part.
Property noticeDays As %Integer;

/// For Switch: the arrival day if the supplier is as late as it has ever been with that notice.
Property worstArrival As %Date;

Property reason As %String(MAXLEN = 500);

Index LineIdx On purchaseOrderLineId [ Unique ];

Index OrderIdx On purchaseOrderId;

Index DecisionIdx On decision;

}
