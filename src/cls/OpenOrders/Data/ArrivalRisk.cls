/// One in-transit supply shipment whose ETA falls inside the stored forecast: how damp the dock
/// will be while it waits there, which parts on board that harms, and the first safe time to
/// receive it instead.
Class OpenOrders.Data.ArrivalRisk Extends %Persistent
{

Property shipmentId As %String(MAXLEN = 50) [ Required ];

Property locationId As %String(MAXLEN = 50);

Property supplierId As %String(MAXLEN = 50);

Property eta As %TimeStamp;

/// Highest dock humidity during the hours the delivery waits on the dock.
Property peakHumidity As %Integer;

/// Lowest humidity limit among the parts on board.
Property lowestLimit As %Integer;

/// Number of parts on board whose limit the dock humidity exceeds.
Property partsAtRisk As %Integer;

/// Comma-separated part ids above their limit.
Property parts As %String(MAXLEN = 500);

Property unitsAtRisk As %Numeric(SCALE = 0);

/// First hour from the ETA on when the dock stays within the limit of every part on board for
/// the whole time on the dock. Empty if there is none in the stored forecast.
Property safeFrom As %TimeStamp;

Index ShipmentIdx On shipmentId [ Unique ];

}
