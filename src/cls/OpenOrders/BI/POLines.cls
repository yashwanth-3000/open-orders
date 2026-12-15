/// Every open purchase order line with the review's decision (Keep, Reduce, Switch, Stop, Ask), what
/// to do and why.
Class OpenOrders.BI.POLines [ ClassType = view, CompileAfter = (OpenOrders.Data.POLineReview), DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = POLines, ViewQuery = {
    SELECT %EXACT(r.purchaseOrderLineId) AS PurchaseOrderLineId, %EXACT(r.purchaseOrderId) AS PurchaseOrderId,
    %EXACT(r.supplierId) AS SupplierId, %EXACT(sup.name) AS Supplier, %EXACT(r.productId) AS PartId, %EXACT(p.name) AS Part,
    %EXACT(CASE r.orderStatus WHEN 'OPEN' THEN 'Open' WHEN 'PARTIALSHIP' THEN 'PartialShip' ELSE r.orderStatus END) AS OrderStatus, r.requestShipDate AS RequestShipDate, r.requestedDelivery AS RequestedDelivery,
    r.openQty AS OpenQty, r.usedQty AS UsedQty, r.firstUsed AS FirstUsed, r.unitCost AS UnitCost,
    r.openValue AS OpenValue, r.unneededValue AS UnneededValue,
    %EXACT(CASE WHEN r.changeable = 1 THEN 'Yes' ELSE 'No' END) AS Changeable,
    %EXACT(r.decision) AS Decision, r.keepQty AS KeepQty, %EXACT(r.switchProductId) AS SwitchPartId, %EXACT(sp.name) AS SwitchPart,
    r.switchQty AS SwitchQty, r.noticeDays AS NoticeDays, r.worstArrival AS WorstArrival, %EXACT(r.reason) AS Reason
    FROM OpenOrders_Data.POLineReview r LEFT JOIN SC_Data.Supplier sup ON sup.uid = r.supplierId
    LEFT JOIN SC_Data.Product p ON p.uid = r.productId LEFT JOIN SC_Data.Product sp ON sp.uid = r.switchProductId
} ]
{

}
