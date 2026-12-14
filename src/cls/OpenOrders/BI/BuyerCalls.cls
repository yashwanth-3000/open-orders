/// The buyer's SCO Issues, open and closed: supplier calls, substitutes used and deliveries due on a
/// damp dock, with the note a person left.
Class OpenOrders.BI.BuyerCalls [ ClassType = view, DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = BuyerCalls, ViewQuery = {
    SELECT i.uid AS IssueId,
    CASE WHEN i.uid %STARTSWITH 'BUY-SUPPLIER-' THEN 'Supplier call' WHEN i.uid %STARTSWITH 'BUY-SUBSTITUTE-' THEN 'Substitute'
    WHEN i.uid %STARTSWITH 'DAMPDOCK-' THEN 'Damp dock' ELSE 'Other' END AS Kind,
    CASE WHEN i.uid %STARTSWITH 'BUY-SUPPLIER-' THEN SUBSTRING(i.uid, 14, 50) ELSE NULL END AS SupplierId,
    i.description AS Description, i.severity AS Severity, i.urgency AS Urgency, i.status AS Status,
    i.recordCreatedTime AS Raised, i.closeTime AS Closed, i.resolutionNote AS Note
    FROM SC_Data.Issue i WHERE i.uid %STARTSWITH 'BUY-' OR i.uid %STARTSWITH 'DAMPDOCK-'
} ]
{

}
