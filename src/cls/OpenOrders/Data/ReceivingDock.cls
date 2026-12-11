/// The receiving dock of a warehouse (our own data, see data/receiving-dock.csv).
Class OpenOrders.Data.ReceivingDock Extends %Persistent
{

Property locationId As %String(MAXLEN = 50) [ Required ];

Property name As %String(MAXLEN = 100);

/// Typical air temperature on the dock in winter.
Property dockTempC As %Numeric(SCALE = 1);

/// How long a delivery waits on the dock before it is put away.
Property hoursOnDock As %Integer;

Property description As %String(MAXLEN = 300);

Index LocationIdx On locationId [ IdKey, Unique ];

}
