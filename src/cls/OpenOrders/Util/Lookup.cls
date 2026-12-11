/// Small cached lookups used while cubes are built.
Class OpenOrders.Util.Lookup
{

ClassMethod SupplierName(id As %String) As %String
{
    if id = "" return ""
    if $data(^||OpenOrders.Supplier(id), name) return name
    &sql(SELECT name INTO :name FROM SC_Data.Supplier WHERE uid = :id)
    set name = $select(SQLCODE = 0: name, 1: id)
    set ^||OpenOrders.Supplier(id) = name
    return name
}

ClassMethod ProductName(id As %String) As %String
{
    if id = "" return ""
    if $data(^||OpenOrders.Product(id), name) return name
    &sql(SELECT name INTO :name FROM SC_Data.Product WHERE uid = :id)
    set name = $select(SQLCODE = 0: name, 1: id)
    set ^||OpenOrders.Product(id) = name
    return name
}

/// How much notice the supplier had: whole days from the day the purchase order was placed to the
/// day delivery was requested, grouped as "1-3 days", "4-7 days" or "8+ days".
/// Every supply shipment carries lines from exactly one purchase order.
ClassMethod NoticeWindow(shipmentId As %String) As %String
{
    &sql(SELECT TOP 1 o.orderPlacedDate, o.requestedDeliveryDate INTO :placed, :requested
         FROM SC_Data.SupplyShipmentLine l JOIN SC_Data.PurchaseOrder o ON o.uid = l.purchaseOrderId
         WHERE l.supplyShipmentId = :shipmentId)
    if SQLCODE '= 0 return "Unknown"
    set days = $zdateh($piece(requested, " "), 3) - $zdateh($piece(placed, " "), 3)
    return $select(days <= 3: "1-3 days", days <= 7: "4-7 days", 1: "8+ days")
}

}
