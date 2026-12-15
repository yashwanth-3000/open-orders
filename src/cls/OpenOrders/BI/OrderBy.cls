/// For every week a part runs short, the last day to order it from each supplier at the notice that
/// supplier needs.
Class OpenOrders.BI.OrderBy [ ClassType = view, CompileAfter = (OpenOrders.Data.OrderBy), DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = OrderBy, ViewQuery = {
    SELECT %EXACT(b.productId) AS PartId, %EXACT(p.name) AS Part, b.neededBy AS NeededBy, b.units AS Units,
    %EXACT(b.supplierId) AS SupplierId, %EXACT(sup.name) AS Supplier, b.noticeDays AS NoticeDays, b.orderBy AS OrderBy,
    b.onTimeRate AS OnTimeRate, b.worstDaysLate AS WorstDaysLate, %EXACT(CASE WHEN b.tooLate = 1 THEN 'Yes' ELSE 'No' END) AS TooLate
    FROM OpenOrders_Data.OrderBy b LEFT JOIN SC_Data.Product p ON p.uid = b.productId
    LEFT JOIN SC_Data.Supplier sup ON sup.uid = b.supplierId
} ]
{

}
