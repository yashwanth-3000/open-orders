/// One day's use of an approved substitute in one basket, from one lot that would otherwise be
/// written off unused. Rebuilt by OpenOrders.Buying.Projection.
Class OpenOrders.Data.Substitution Extends %Persistent
{

Property swapDay As %Date [ Required ];

/// The short part.
Property productId As %String(MAXLEN = 50) [ Required ];

/// The basket the substitute goes into.
Property basketId As %String(MAXLEN = 50);

Property substituteId As %String(MAXLEN = 50);

/// The substitute's inventory lot (SC_Data.ProductInventory uid).
Property lotUid As %String(MAXLEN = 50);

Property lotExpires As %Date;

/// Units of the short part covered.
Property partUnits As %Numeric(SCALE = 4);

/// Units of the substitute used.
Property substituteUnits As %Numeric(SCALE = 4);

/// Cost of the substitute units used, which would otherwise be written off.
Property savedValue As %Numeric(SCALE = 2);

Index DayIdx On swapDay;

}
