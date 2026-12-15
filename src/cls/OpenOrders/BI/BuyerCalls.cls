/// The buyer's SCO Issues, open and closed: supplier calls, substitutes used and deliveries due on a
/// damp dock, with the note a person left. A supplier call, and a damp-dock call through its shipment,
/// carries the supplier and its name, so a BI tool can filter it by Supplier like the other views.
Class OpenOrders.BI.BuyerCalls [ ClassType = view, DdlAllowed, Owner = {_SYSTEM}, Not ProcedureBlock, SqlTableName = BuyerCalls, ViewQuery = {
    SELECT c.IssueId, c.Kind, c.SupplierId, %EXACT(sup.name) AS Supplier, c.Description, c.Severity, c.Urgency,
    c.Status, c.Raised, c.Closed, c.Note
    FROM (SELECT %EXACT(i.uid) AS IssueId,
    %EXACT(CASE WHEN i.uid %STARTSWITH 'BUY-SUPPLIER-' THEN 'Supplier call' WHEN i.uid %STARTSWITH 'BUY-SUBSTITUTE-' THEN 'Substitute'
    WHEN i.uid %STARTSWITH 'DAMPDOCK-' THEN 'Damp dock' ELSE 'Other' END) AS Kind,
    %EXACT(CASE WHEN i.uid %STARTSWITH 'BUY-SUPPLIER-' THEN SUBSTRING(i.uid, 14, 50)
    WHEN i.impactedObjectType = 'SupplyShipment' THEN (SELECT s.supplierId FROM SC_Data.SupplyShipment s WHERE s.uid = i.impactedObjectId)
    ELSE NULL END) AS SupplierId,
    %EXACT(i.description) AS Description, i.severity AS Severity, i.urgency AS Urgency, %EXACT(i.status) AS Status,
    i.recordCreatedTime AS Raised, i.closeTime AS Closed, %EXACT(i.resolutionNote) AS Note
    FROM SC_Data.Issue i WHERE i.uid %STARTSWITH 'BUY-' OR i.uid %STARTSWITH 'DAMPDOCK-') c
    LEFT JOIN SC_Data.Supplier sup ON sup.uid = c.SupplierId
} ]
{

}
