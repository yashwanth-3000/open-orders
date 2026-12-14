# Open Orders in Tableau

Open Orders publishes its purchase order review and SCO's own data as SQL views in the schema
`OpenOrders_BI`. They are made for a BI tool: one flat table per question, readable column names,
real dates and no internal codes. Tableau Desktop reads them live over JDBC with the driver that
ships inside the SCO image.

The report this is for: **Sam picks a supplier, sees how often it is late and how much notice it
needs, reviews its open purchase order lines and decides what to say on the call**: which lines to
stop, cut or switch, and by when to order a short part from it.

## Connect Tableau Desktop

1. Start Open Orders (`docker compose up -d`, see the main README). The superserver port 1972 is
   published by `docker-compose.yml`.
2. Copy the InterSystems JDBC driver out of the running container into Tableau's driver folder.

   macOS:
   ```bash
   mkdir -p ~/Library/Tableau/Drivers
   docker cp open-orders-sco:/usr/irissys/dev/java/lib/1.8/intersystems-jdbc-3.10.5.jar ~/Library/Tableau/Drivers/
   ```
   Windows: copy the same file to `C:\Program Files\Tableau\Drivers`.

   Then start (or restart) Tableau Desktop.
3. **Connect > To a Server > Other Databases (JDBC)**, and fill in:

   | Field | Value |
   |---|---|
   | URL | `jdbc:IRIS://localhost:1972/SC` |
   | Dialect | SQL92 (Generic SQL-92) |
   | Username / Password | `SuperUser` / `SYS` (or your own SCO login) |

4. Pick the schema `OpenOrders_BI` and drag in the views below. A live connection follows every
   review; an extract keeps a copy that opens without the server.

The driver registers `com.intersystems.jdbc.IRISDriver`, and Tableau finds it from the `jdbc:IRIS`
prefix of the URL. Tableau calls this connector "limited support": it is generic JDBC, not a named
InterSystems connector.

## The views

| View | One row per | Columns |
|---|---|---|
| `SupplierShipments` | supply shipment (1,777) | ShipmentId, SupplierId, Supplier, Status, PurchaseOrderId, NoticeDays, RequestedDay, EstimatedDay, ArrivedDay, Outcome (`On time`, `Late`, `In transit`), DaysLate, Units, ShipmentValue |
| `SupplierNotice` | supplier and days of notice (60) | SupplierId, Supplier, NoticeDays, Shipments, OnTime, OnTimeRate, WorstDaysLate, NoticeNeeded |
| `POLines` | open purchase order line (343) | PurchaseOrderLineId, PurchaseOrderId, SupplierId, Supplier, PartId, Part, OrderStatus, RequestShipDate, RequestedDelivery, OpenQty, UsedQty, FirstUsed, UnitCost, OpenValue, UnneededValue, Changeable, Decision (`Keep`, `Reduce`, `Switch`, `Stop`, `Ask`), KeepQty, SwitchPartId, SwitchPart, SwitchQty, NoticeDays, WorstArrival, Reason |
| `OrderBy` | short week and supplier (48) | PartId, Part, NeededBy, Units, SupplierId, Supplier, NoticeDays, OrderBy, OnTimeRate, WorstDaysLate, TooLate |
| `PartWeeks` | part and week to 31 Jan | PartId, Part, WeekStart, Needed, Arriving, ShortUnits, WrittenOff, EndStock |
| `Substitutions` | day, basket and lot a substitute comes from | SwapDay, PartId, Part, BasketId, Basket, SubstituteId, Substitute, LotUid, LotExpires, PartUnits, SubstituteUnits, SavedValue |
| `DockArrivals` | in-transit delivery in the forecast window | ShipmentId, SupplierId, Supplier, ETA, PeakDockHumidity, LowestPartLimit, PartsAtRisk, Parts, UnitsAtRisk, SafeFrom, Risk |
| `BuyerCalls` | buyer's SCO Issue (`BUY-*`, `DAMPDOCK-*`) | IssueId, Kind (`Supplier call`, `Substitute`, `Damp dock`), SupplierId, Description, Severity, Urgency, Status, Raised, Closed, Note |

Definitions are the app's own:

- **On time** means the shipment arrived on or before the requested day, compared by day, as in
  the `SupplierOnTimeDelivery` KPI.
- **NoticeDays** is the purchase order's requested delivery date minus the day it was placed.
  10 means 10 or more.
- **NoticeNeeded** comes from the same rule as the review: the shortest notice at which this
  notice, and every longer one with 5 or more shipments, reaches 90% on time.
- **ShipmentValue** is units times the part's cost, because the dataset leaves shipment line
  values empty.

`tests/check_bi_views.py` checks every view against the raw CSV files and the app's APIs.

## Building the report

The four sheets, then one dashboard:

1. **On-time by notice.** `SupplierNotice`: NoticeDays on Columns, OnTimeRate on Rows, one line per
   Supplier, a reference line at 90%, and NoticeNeeded on the label. Golden Oven Bakery and Prairie
   Crunch Snacks need 8 days; Ribbon & Box Packaging needs 3.
2. **Late shipments.** `SupplierShipments` filtered to `Late`: RequestedDay, ArrivedDay, DaysLate,
   NoticeDays, Units, ShipmentValue.
3. **Open lines to talk about.** `POLines`: one bar per Decision sized by OpenValue, then the line
   table with Part, OpenQty, the switch (SwitchPart, SwitchQty) and Reason.
4. **The call.** The supplier's open `BuyerCalls` row (Description) next to its `OrderBy` dates for
   the short parts.

Put them on one dashboard. Use a Supplier filter (or sheet 1 as a filter action) on all four sheets,
and Decision on sheet 3 as a highlight. Picking Golden Oven Bakery then shows that it needs 8 days'
notice, its late shipments, the open lines to stop or switch with their value, and the order-by
dates to give on the call.
