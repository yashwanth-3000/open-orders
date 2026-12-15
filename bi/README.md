# Open Orders in Tableau

Open Orders publishes its purchase order review and SCO's own data as SQL views in the schema
`OpenOrders_BI`. They are made for a BI tool: one flat table per question, readable column names,
real dates and no internal codes. Tableau Desktop reads them live over JDBC with the driver that
ships inside the SCO image.

The report this is for: **Sam picks a supplier, sees how often it is late and how much notice it
needs, reviews its open purchase order lines and decides what to say on the call**: which lines to
stop, cut or switch, and by when to order a short part from it.

## Connect Tableau Desktop

1. Start Open Orders (`docker compose up -d --build`, see the main README). The superserver port 1972
   is published by `docker-compose.yml`.
2. Copy the InterSystems JDBC driver out of the running container into Tableau's driver folder.

   macOS:
   ```bash
   mkdir -p ~/Library/Tableau/Drivers
   docker cp open-orders-sco:/usr/irissys/dev/java/lib/1.8/intersystems-jdbc-3.10.5.jar ~/Library/Tableau/Drivers/
   ```
   Windows (PowerShell):
   ```powershell
   docker cp open-orders-sco:/usr/irissys/dev/java/lib/1.8/intersystems-jdbc-3.10.5.jar "C:\Program Files\Tableau\Drivers\"
   ```

   Then start (or restart) Tableau Desktop.
3. **Connect > To a Server > Other Databases (JDBC)**, and fill in:

   | Field | Value |
   |---|---|
   | URL | `jdbc:IRIS://localhost:1972/SC` |
   | Dialect | SQL92 (Generic SQL-92) |
   | Username / Password | `SuperUser` / `SYS` (or your own SCO login) |

4. Pick the schema `OpenOrders_BI` and drag in the views below. A live connection follows every
   review; an extract keeps a copy that opens without the server.

Or skip steps 3 and 4: open [`open-orders.twb`](open-orders.twb), the finished report, and enter
the password when Tableau asks for it. It connects to `localhost:1972`; if you changed
`SUPERSERVER_PORT`, change the port under **Data > Edit Data Source**.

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
| `BuyerCalls` | buyer's SCO Issue (`BUY-*`, `DAMPDOCK-*`) | IssueId, Kind (`Supplier call`, `Substitute`, `Damp dock`), SupplierId, Supplier, Description, Severity, Urgency, Status, Raised, Closed, Note |

Definitions are the app's own:

- **On time** means the shipment arrived on or before the requested day, compared by day, as in
  the `SupplierOnTimeDelivery` KPI.
- **NoticeDays** is the purchase order's requested delivery date minus the day it was placed.
  10 means 10 or more.
- **NoticeNeeded** comes from the same rule as the review: the shortest notice at which this
  notice, and every longer one with 5 or more shipments, reaches 90% on time.
- **ShipmentValue** is units times the part's cost, because the dataset leaves shipment line
  values empty.
- **Supplier in `BuyerCalls`**: a supplier call names its supplier; a damp-dock call takes the
  supplier of the shipment it is about. A substitute has no single supplier and stays empty.
- **Text columns keep their letter case when grouped.** IRIS groups strings by an uppercase
  collation and would answer `GOLDEN OVEN BAKERY` to a `GROUP BY`, which is every query Tableau
  sends; the views mark their text columns `%EXACT`.

`tests/check_bi_views.py` checks every view against the raw CSV files and the app's APIs.

## The report

![Tableau dashboard: Golden Oven Bakery picked, with the notice it needs, its late shipments, its open lines by decision, the order-by dates for its short parts and its open calls in SCO](../docs/images/tableau.png)

[`open-orders.twb`](open-orders.twb) has one dashboard, *The supplier call*, on five live data sources:

| Sheet | Data source | What it shows |
|---|---|---|
| Notice needed | `SupplierNotice` | Days of notice each supplier needs to reach 90% on time: Golden Oven Bakery and Prairie Crunch Snacks 8, Ribbon & Box Packaging 3 |
| On time by notice | `SupplierNotice` | On-time rate by days of notice, one line per supplier, with the 90% line |
| Late by notice | `SupplierShipments` | Late shipments by the notice they were given |
| Open value by decision | `POLines` | Open purchase order value per decision (`Stop`, `Switch`, `Reduce`, `Ask`, `Keep`) |
| Lines to change | `POLines` | The lines to stop, switch, reduce or ask about: part, the part to switch to, quantity and value; the reason is in the tooltip |
| Order by | `OrderBy` | For each short week, the date to order by and whether that is already too late |
| Buyer calls | `BuyerCalls` (open) | The supplier calls and damp-dock calls already raised in SCO |

One filter action makes it a workflow: **click a supplier** in *Notice needed* and every other sheet
shows only that supplier. Golden Oven Bakery, for example: it needs 8 days' notice, it was late 106
times, 27 of its open lines ($51,075) can stop and 3 ($7,078) can switch, Gingerbread Cookies must
be ordered from it by 26 Dec and Dark Chocolate Santas by 28 Dec, and SCO already holds its supplier
call and two damp-dock calls for its deliveries.

To build the same report yourself, put the views together as in the table, with one filter action
on Supplier from `SupplierNotice` to the other four views.

## IRIS over generic JDBC: what to know

- **Dates on a computer east of UTC (Europe, Asia, Australia).** The views return real SQL dates, and
  the driver hands each one to Java as midnight of that day in the computer's time zone, as JDBC
  asks. Tableau's generic JDBC connector then reads that moment in UTC, so east of UTC every date
  shows one day early (11 Dec 2026 becomes 10 Dec 2026 in India, UTC+5:30); in the Americas and in
  UTC the dates are right. Start Tableau in UTC to see the dates as SCO holds them:

  ```bash
  TZ=UTC "/Applications/Tableau Desktop 2026.3.app/Contents/MacOS/Tableau" &
  ```

  On Windows, set the computer's time zone to UTC while you use the report.
- **Use dates as Exact Date.** For Year, Month or Day, Tableau's SQL-92 dialect writes
  `EXTRACT(...)`, which IRIS SQL does not have (it has `YEAR()`, `MONTH()`, `DATEPART()`). An exact
  date is sent as the column itself.
- **Related views with the same column name.** If you relate two views that share a column name,
  Tableau groups by the select alias and IRIS reads that as the ambiguous column (SQLCODE -27).
  `open-orders.twb` turns that off in its connection (`CAP_QUERY_GROUP_BY_ALIAS` = no); build new
  sheets inside it to keep the setting.
