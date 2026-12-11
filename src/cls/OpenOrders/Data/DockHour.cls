/// Expected relative humidity on a receiving dock for one hour, from the outside dew point and the
/// dock's temperature.
Class OpenOrders.Data.DockHour Extends %Persistent
{

Property locationId As %String(MAXLEN = 50) [ Required ];

Property forecastHour As %TimeStamp [ Required ];

Property humidity As %Integer;

Index LocationHourIdx On (locationId, forecastHour) [ Unique ];

}
