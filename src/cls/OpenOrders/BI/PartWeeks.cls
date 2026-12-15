/// Each part's projection week by week to 31 January: needed, arriving, short, written off, end stock.
Class OpenOrders.BI.PartWeeks [ ClassType = view, CompileAfter = (OpenOrders.Data.PlanWeek), DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = PartWeeks, ViewQuery = {
    SELECT %EXACT(w.productId) AS PartId, %EXACT(p.name) AS Part, w.weekStart AS WeekStart, w.needed AS Needed,
    w.receipts AS Arriving, w.shortUnits AS ShortUnits, w.wasteUnits AS WrittenOff, w.endStock AS EndStock
    FROM OpenOrders_Data.PlanWeek w LEFT JOIN SC_Data.Product p ON p.uid = w.productId
} ]
{

}
