/// Every open purchase order line with the review's decision (Keep, Reduce, Switch, Stop, Ask), what
/// to do and why.
Class OpenOrders.BI.POLines [ ClassType = view, CompileAfter = (OpenOrders.Data.POLineReview), DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = POLines, ViewQuery = {
    SELECT r.purchaseOrderLineId AS PurchaseOrderLineId, r.purchaseOrderId AS PurchaseOrderId,
    r.supplierId AS SupplierId, sup.name AS Supplier, r.productId AS PartId, p.name AS Part,
    r.orderStatus AS OrderStatus, r.requestShipDate AS RequestShipDate, r.requestedDelivery AS RequestedDelivery,
    r.openQty AS OpenQty, r.usedQty AS UsedQty, r.firstUsed AS FirstUsed, r.unitCost AS UnitCost,
    r.openValue AS OpenValue, r.unneededValue AS UnneededValue,
    CASE WHEN r.changeable = 1 THEN 'Yes' ELSE 'No' END AS Changeable,
    r.decision AS Decision, r.keepQty AS KeepQty, r.switchProductId AS SwitchPartId, sp.name AS SwitchPart,
    r.switchQty AS SwitchQty, r.noticeDays AS NoticeDays, r.worstArrival AS WorstArrival, r.reason AS Reason
    FROM OpenOrders_Data.POLineReview r LEFT JOIN SC_Data.Supplier sup ON sup.uid = r.supplierId
    LEFT JOIN SC_Data.Product p ON p.uid = r.productId LEFT JOIN SC_Data.Product sp ON sp.uid = r.switchProductId
} ]
{

}
