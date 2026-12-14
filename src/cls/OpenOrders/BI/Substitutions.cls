/// Where an approved substitute covers a short part: day, basket, the lot it comes from and the stock
/// it saves from being written off.
Class OpenOrders.BI.Substitutions [ ClassType = view, CompileAfter = (OpenOrders.Data.Substitution), DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = Substitutions, ViewQuery = {
    SELECT x.swapDay AS SwapDay, x.productId AS PartId, p.name AS Part, x.basketId AS BasketId, b.name AS Basket,
    x.substituteId AS SubstituteId, s.name AS Substitute, x.lotUid AS LotUid, x.lotExpires AS LotExpires,
    x.partUnits AS PartUnits, x.substituteUnits AS SubstituteUnits, x.savedValue AS SavedValue
    FROM OpenOrders_Data.Substitution x LEFT JOIN SC_Data.Product p ON p.uid = x.productId
    LEFT JOIN SC_Data.Product b ON b.uid = x.basketId LEFT JOIN SC_Data.Product s ON s.uid = x.substituteId
} ]
{

}
