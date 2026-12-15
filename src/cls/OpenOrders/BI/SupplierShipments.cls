/// Every supply shipment with its supplier, the notice it was ordered with and whether it came on
/// time: arrived on or before the requested day (by day, as in the SupplierOnTimeDelivery KPI).
/// Notice is the purchase order's requested delivery date minus the day it was placed, 10 meaning
/// 10 or more (as in OpenOrders.Buying.Notice). The dataset leaves shipment line values empty, so
/// value is units times the part's cost. For a BI tool such as Tableau.
Class OpenOrders.BI.SupplierShipments [ ClassType = view, DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = SupplierShipments, ViewQuery = {
    SELECT %EXACT(s.uid) AS ShipmentId, %EXACT(s.supplierId) AS SupplierId, %EXACT(sup.name) AS Supplier, %EXACT(s.status) AS Status,
    %EXACT(l.poId) AS PurchaseOrderId,
    CASE WHEN DATEDIFF('dd', CAST(o.orderPlacedDate AS DATE), CAST(o.requestedDeliveryDate AS DATE)) >= 10 THEN 10
    WHEN DATEDIFF('dd', CAST(o.orderPlacedDate AS DATE), CAST(o.requestedDeliveryDate AS DATE)) < 0 THEN 0
    ELSE DATEDIFF('dd', CAST(o.orderPlacedDate AS DATE), CAST(o.requestedDeliveryDate AS DATE)) END AS NoticeDays,
    CAST(s.requestedTimeOfArrival AS DATE) AS RequestedDay,
    CAST(s.estimatedTimeOfArrival AS DATE) AS EstimatedDay,
    CAST(s.actualTimeOfArrival AS DATE) AS ArrivedDay,
    %EXACT(CASE WHEN s.actualTimeOfArrival IS NULL THEN 'In transit'
    WHEN CAST(s.actualTimeOfArrival AS DATE) <= CAST(s.requestedTimeOfArrival AS DATE) THEN 'On time'
    ELSE 'Late' END) AS Outcome,
    CASE WHEN s.actualTimeOfArrival IS NULL THEN NULL
    WHEN CAST(s.actualTimeOfArrival AS DATE) <= CAST(s.requestedTimeOfArrival AS DATE) THEN 0
    ELSE DATEDIFF('dd', CAST(s.requestedTimeOfArrival AS DATE), CAST(s.actualTimeOfArrival AS DATE)) END AS DaysLate,
    l.qty AS Units, l.val AS ShipmentValue
    FROM SC_Data.SupplyShipment s
    LEFT JOIN (SELECT sl.supplyShipmentId, MAX(%EXACT(sl.purchaseOrderId)) AS poId, SUM(sl.quantityShipped) AS qty,
    SUM(sl.quantityShipped * p.standardCost) AS val
    FROM SC_Data.SupplyShipmentLine sl LEFT JOIN SC_Data.Product p ON p.uid = sl.productId GROUP BY sl.supplyShipmentId) l
    ON l.supplyShipmentId = s.uid
    LEFT JOIN SC_Data.PurchaseOrder o ON o.uid = l.poId
    LEFT JOIN SC_Data.Supplier sup ON sup.uid = s.supplierId
} ]
{

}
