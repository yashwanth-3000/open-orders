/// Every in-transit delivery due in the forecast window: the highest dock humidity while it waits,
/// the parts over their limit and the first safe hour to receive it.
Class OpenOrders.BI.DockArrivals [ ClassType = view, CompileAfter = (OpenOrders.Data.ArrivalRisk), DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = DockArrivals, ViewQuery = {
    SELECT %EXACT(a.shipmentId) AS ShipmentId, %EXACT(a.supplierId) AS SupplierId, %EXACT(sup.name) AS Supplier, a.eta AS ETA,
    a.peakHumidity AS PeakDockHumidity, a.lowestLimit AS LowestPartLimit, a.partsAtRisk AS PartsAtRisk,
    %EXACT(a.parts) AS Parts, a.unitsAtRisk AS UnitsAtRisk, a.safeFrom AS SafeFrom,
    %EXACT(CASE WHEN a.partsAtRisk > 0 THEN 'At risk' ELSE 'Safe' END) AS Risk
    FROM OpenOrders_Data.ArrivalRisk a LEFT JOIN SC_Data.Supplier sup ON sup.uid = a.supplierId
} ]
{

}
