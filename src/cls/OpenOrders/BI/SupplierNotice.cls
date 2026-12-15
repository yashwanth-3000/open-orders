/// Each supplier's delivered shipments by days of notice (10 meaning 10 or more), the on-time rate
/// at that notice, and the notice the supplier needs by the rule in OpenOrders.Buying.Notice.
Class OpenOrders.BI.SupplierNotice [ ClassType = view, CompileAfter = (OpenOrders.Data.NoticeStat,OpenOrders.Buying.Notice), DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = SupplierNotice, ViewQuery = {
    SELECT %EXACT(n.supplierId) AS SupplierId, %EXACT(sup.name) AS Supplier, n.noticeDays AS NoticeDays, n.shipments AS Shipments,
    n.onTime AS OnTime, ROUND(100.0 * n.onTime / n.shipments, 1) AS OnTimeRate, n.worstDaysLate AS WorstDaysLate,
    OpenOrders_Buying.NoticeNeeded(n.supplierId) AS NoticeNeeded
    FROM OpenOrders_Data.NoticeStat n LEFT JOIN SC_Data.Supplier sup ON sup.uid = n.supplierId
} ]
{

}
