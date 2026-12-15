# Open Orders

**The buying desk for the holiday rush, built on InterSystems Supply Chain Orchestrator.**

**TL;DR** Open Orders reviews every open purchase order line against what the stores will actually
use by 31 January. Of $537,557 still on order, $444,091 is not needed in time. It says which of the
343 lines to keep, cut, stop or switch to a part that runs short, and puts the buyer's calls into
SCO as Issues. It also measures how much notice each supplier really needs to deliver on time.
One `docker compose up -d --build` installs it all.

CrunchCo has 343 purchase order lines open with its six suppliers, worth $537,557. Open Orders
reads them from SCO and projects every part day by day through January. It compares what is on
order with what the store orders and the forecast actually use. Then it gives the buyer one decision
per line (keep, reduce, switch, stop or ask the supplier) and the calls to make, as SCO Issues.

What the review finds in the contest data (snapshot day Fri 11 Dec 2026, horizon 31 Jan 2027):

| Open purchase order value | $537,557 |
|---|---|
| not used by 31 Jan | $444,091 |
| **to stop: 184 lines** | **$319,250** |
| to switch to a part that runs short: 28 lines | $55,925 |
| to ask the supplier about (partly shipped or already due): 38 lines | $67,692 |
| to cut back: 4 lines | $4,548 |
| to keep: 89 lines | $90,143 |

- **Most of it is not needed yet.** Stock on hand and orders that arrive earlier cover the demand
  through January, so most of what is still on order would sit unused until February or later.
- **Two parts run short in January.**
  - Gingerbread Cookies: 4,660 short from 4 Jan.
  - Dark Chocolate Santas: 10,570 short from 6 Jan. An approved substitute covers 3,028 of
    them with Milk Chocolate Truffles that would otherwise expire unused.
- **Switching covers both shortages.** Each of the 28 switches keeps the supplier, the delivery date
  and the spend, and orders a short part in place of one nobody needs. Every switch arrives in time
  even if its supplier is as late as it has ever been with that much notice. Nothing is left
  uncovered.
- **Notice, not lead time.** Every supplier ships within a few days. What differs is how often
  each one makes a date that is close. Golden Oven Bakery delivered on time 3 times out of 34 with
  one day's notice; Ribbon & Box needs only 3 days. The review knows each supplier's notice and
  gives an order-by date for every short week.

What it does that SCO alone does not:

- **A decision per purchase order line.** Not a list of late orders, but keep, reduce, stop, switch
  or ask, each with the reason and the dollars.
- **Switch instead of buy.** Lines nobody needs are turned into the parts that run short, with the
  same supplier and the same spend, so the shortage is covered without a new purchase order.
- **Notice, measured.** Each supplier's on-time rate by how many days' notice it was given, from
  its own delivery history, and the notice it needs to reach 90%.
- **Calls kept in step.** One SCO Issue per supplier call. A re-review updates them, and a call a
  person closed stays closed, with their note.
- **A call sheet to print.** The week's calls as a PDF with a box to tick on every line.

![Review page: $444,091 of open purchase orders is not needed by 31 Jan, one square per open line coloured by its decision, and the review's totals](docs/images/review.png)

| Parts that run short, and the substitutes used | How much notice each supplier needs |
|---|---|
| ![Shortages page: Gingerbread Cookies and Dark Chocolate Santas, needed, arriving and short by week, and what substitutes cover](docs/images/shortages.png) | ![Suppliers page: on-time rate by days of notice for each of the six suppliers, with the notice each one needs](docs/images/suppliers.png) |
| **Receiving dock humidity** | **IRIS BI dashboard** |
| ![Dock humidity page: forecast dock and outdoor humidity, and the deliveries due, safe or at risk](docs/images/dock.png) | ![IRIS BI dashboard Inbound Desk: supplier on-time, on-time by notice, damp dock, PO decisions, expiry, revenue](docs/images/dashboard.png) |

## Quick start

You need Docker (Docker Desktop, colima or Linux Docker) and about 6 GB of free memory. With
colima, clone under your home folder, because colima shares only `$HOME` with its VM.

```bash
git clone https://github.com/yashwanth-3000/open-orders.git
cd open-orders
docker compose up -d --build
```

The build takes 3-5 minutes. It starts from the official SCO image
`containers.intersystems.com/intersystems/supplychainorchestrator-community:2026.1-1.7.3`. Then it
does the rest in this order:

1. Fetches the contest dataset at a pinned commit and checks each file's checksum.
2. Loads the dataset into SCO, with our own data (see [data/README.md](data/README.md)).
3. Compiles the code, measures each supplier's notice, and runs the projection and the review.
4. Builds the cubes, the Business KPIs and the dashboard.
5. Adds the weather feed and the hourly review to SCO's production.

When `docker compose ps` shows `open-orders-sco` as healthy, open:

| What | Where (login `SuperUser` / `SYS`) |
|---|---|
| Open Orders web page | http://localhost:52773/openorders/ |
| IRIS BI dashboard | http://localhost:52773/csp/sc/_DeepSee.UserPortal.DashboardViewer.zen?DASHBOARD=Open%20Orders/Inbound%20Desk.dashboard |
| PO review API | http://localhost:52773/api/openorders/v1/po-review |
| Supplier notice API | http://localhost:52773/api/openorders/v1/suppliers |
| SCO Issues raised by the review | http://localhost:52773/api/SC/scdata/v1/issues |

Ports 52773 and 1972 can be changed with `WEB_PORT=... SUPERSERVER_PORT=... docker compose up -d`.

### Check that it works

Every number above is checked against an independent recomputation from the raw CSV files. That
recomputation reads the files directly, not SCO's tables. With the stack running (Python 3.9+,
standard library only):

```bash
sh docker/fetch-dataset.sh ./dataset
python3 tests/check_lots_api.py dataset
python3 tests/check_dock_humidity.py dataset
python3 tests/check_kpis.py dataset
python3 tests/check_po_review.py dataset
python3 tests/check_web.py
python3 tests/check_bi_views.py dataset
```

`check_web.py` takes the web address first if it is not http://localhost:52773, for example
`python3 tests/check_web.py http://localhost:52774`; the other scripts take it after the dataset.

The checks write to SCO, as a user would: they review again, refresh the forecast, and close and
reopen one Issue. Run them on a test instance, not on data you care about.

Each script prints one `PASS`/`FAIL` line per check and ends with `All checks passed`. The
checks cover: lots 30, dock humidity 39, KPIs 84, PO review 70, web page and call sheet 34, BI views 30.

### Or install with IPM

The same application is an IPM package (`module.xml`), for an SCO Community Edition instance that
is already running. IPM is not preinstalled on the SCO image, so install it in `%SYS` first and
map it to `SC`. Open a terminal on the instance, for example with
`docker exec -it <container> iris session IRIS -U %SYS`, then run:

```
set r=##class(%Net.HttpRequest).%New(),r.Server="pm.community.intersystems.com",r.SSLConfiguration="ISC.FeatureTracker.SSL.Config" do r.Get("/packages/zpm/latest/installer"),$system.OBJ.LoadStream(r.HttpResponse.Data,"c")
zpm "enable -map -ns SC"
zn "SC"
zpm "install open-orders"
do ##class(OpenOrders.Setup.Package).Wait()
```

From a clone, use `zpm "load /path/to/open-orders"` in place of `zpm "install open-orders"`.
IPM compiles the classes and copies the files. Then a setup process does what the Docker build
does:

- fetches and checks the contest dataset;
- loads it into SC, **replacing the SC data that is there**;
- runs the review and builds the cubes, KPIs and dashboard;
- adds the weather feed and the hourly review to SCO's production.

The setup runs in its own process because IPM keeps the locks of an install until the whole
install ends. `Wait()` prints its log and ends with `Open Orders: ready`. There is no replay
container next to an IPM install, so the storm week is replayed from the package's own
`weather-replay` folder.

To verify: `zpm "list"` shows `open-orders 1.0.0`, the web page opens at `/openorders/`,
and the checks above pass when given the instance's address as a second argument, for example
`python3 tests/check_po_review.py dataset http://localhost:52773`.

### Or host it on Developer Cloud

[Developer Cloud](https://cloud.sandbox.developer.intersystems.com/) builds the `Dockerfile` in this
repository as one container, so the online demo is the same image as the Docker install. Create a
project from this repository with:

| Setting | Value |
|---|---|
| IRIS init method | `SC:##class(OpenOrders.Setup.Demo).Run()` |
| Variable `ADMIN_PASSWORD` | a password of your own for SuperUser (left unset, it becomes a random one) |
| Variable `DEMO_PASSWORD` | optional; the demo login is `demo` / `holiday-rush` by default |

The init method makes the container safe to put online: SuperUser, _SYSTEM and Admin lose the
image's default password; the `demo` login has only SCO's API roles (`SC_SC_API_CRUD`,
`SC_SC_API_Analytics`), so it can use every page, closing a call included, but no Management Portal
page past the empty home page (SQL, classes, security, operations and interoperability all refuse it); the storm week is replayed in process, since there is no replay container next
to it; and every 30 minutes the calls closed by hand more than 30 minutes earlier are opened again,
so the next visitor finds the same desk.

## Try it: a morning at the buying desk

1. Open the **web page** and sign in. **Review** shows the open value nobody needs by 31 Jan, the
   decision tiles and the SCO KPIs. Click a segment of a supplier's bar to list its lines, each with what to do
   and why ("Order 583 Gingerbread Cookies (10 ct) on this line instead of 420 Honey Roasted Cashews").
2. Open **Shortages**. Week by week it shows what is needed, what arrives, what is short, which
   switches and substitutes cover it, and the last day to order from each supplier if a switch
   falls through.
3. Open **Suppliers**. Each chart shows on-time rate by days of notice, the 90% target and the notice
   that supplier needs.
4. Open **Calls**. These are the buyer's Issues, read straight from SCO: one per supplier and one
   per substitute. Mark one done with a note: it is closed in SCO. Press **Review again**: the
   review runs again from SCO's data and the Issue stays closed.
5. Open **Dock humidity**. The recorded storm week makes the receiving dock damp. The page shows
   which deliveries arrive into it, which parts on board are over their limit, and the first
   safe hour to receive them.
6. Open **Show the math** for how each number is worked out and the API calls behind it.
7. Open **Print**. Pick the sections of the buyer's call sheet and their order, then open the PDF
   for the week's calls: one sheet per supplier, with a box to tick on every line.

## The four contest tasks

| Task | Where it lives in SCO | How to try it |
|---|---|---|
| **1. Supplier on-time KPI** | Cube `OpenOrdersSupplierDelivery` on `SC.Data.SupplyShipment`; Business KPI `SupplierOnTimeDelivery`, by supplier and by days of notice | `GET /api/SC/scbi/v1/kpi/values/SupplierOnTimeDelivery?expandDimension=supplier`; Suppliers view; dashboard |
| **2. Next-expiring lot API** | `GET /api/openorders/v1/lots/next/{item}` reads `SC_Data.ProductInventory` | Lots view, or `curl -u SuperUser:SYS "http://localhost:52773/api/openorders/v1/lots/next/PART008?shipDate=2026-12-11"` |
| **3. Humidity alerts** | Weather service, process and operation added to `SC.Core.BP.SCDefaultProduction`; cube `OpenOrdersInboundHumidity`; KPIs `DeliveriesArrivingDamp`, `DockHumidityAtArrival`; one `SC.Data.Issue` per delivery at risk | Dock humidity view, or `GET /api/openorders/v1/humidity`; `POST /api/openorders/v1/humidity/refresh` |
| **4. Warehouse dashboard** | IRIS BI dashboard `Open Orders/Inbound Desk` (9 widgets) plus the web page; KPIs for inbound not needed, expiring stock, late and past-due orders, revenue by basket | Links above |

**On-time, defined.** A delivered supply shipment is on time when it arrives on or before the day
asked for. The comparison is by day, not hour, because the warehouse receives by the day. Overall
1,381 of 1,667 shipments (83%) were on time. Golden Oven Bakery (64%) and Prairie Crunch Snacks (60%)
are the late ones. Both need 8 days' notice to reach 90%.

**Next lot, defined.** First expiring first out. A lot can ship on day D only if it expires *after*
D + 21 days. With a ship date of 11 Dec, a lot expiring 1 Jan is too soon and one expiring 2 Jan
can ship. Every lot that expires sooner is listed with the reason it was skipped. Optional
parameters: `shipDate`, `minDays`, `quantity` (when given, the answer also says which lots to pick
to fill it) and `location`.

**Humidity, worked out.** A delivery waits about 4 hours on the receiving dock (9 C) before it is
put away. Each time the doors open, outside air comes in and takes the dock's temperature. What
matters is how much water that air carries (its dew point), not the outside relative humidity: cold
winter air at 90% can be dry on the dock, while mild wet air before a storm turns it damp. The
review computes the dock humidity hour by hour with the Magnus formula. A delivery is at risk when
the dock goes above the limit of a part it carries while it waits. In the storm week 7 deliveries
are at risk and the dock reaches 92%. The weather comes from a recorded storm week (default), or
live from Open-Meteo with `WEATHER_MODE=live docker compose up -d`. Weather data by
[Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## The review and its decisions

`OpenOrders.Buying.Projection` and `OpenOrders.Buying.Review` (Embedded Python) project every part
day by day from the snapshot day to 31 Jan 2027.

- **Demand.** Each week takes the larger of the forecast and the open sales orders due that
  week. Open orders are part of the forecast, so they are a floor, not an addition. Part
  demand is basket demand times the bill of materials.
- **Supply.**
  - On-hand lots are used first expiring first out, only while they can still ship (the lot rule).
  - In-transit stock arrives on its ETA.
  - Open purchase order lines arrive on their requested delivery date.
  - Whatever is never used is always the last to arrive: exactly the lines worth stopping.
- **Approved substitutes** are alternate rows in SCO's own bill of materials. A short part's baskets
  take the substitute only from lots that would otherwise be written off. The substitute's own
  plan and purchase orders stay exactly as they were.
- **One decision per line.**
  - *Keep:* all of it is used.
  - *Reduce:* only part of it is; keep that much.
  - *Stop:* none of it is.
  - *Switch:* none of it is, and a short part can be ordered on this line instead, from the same
    supplier, for the same date and no more money.
  - *Ask:* the line can no longer simply be changed, because it is partly shipped or the supplier
    was due to ship already.
- **Notice each supplier needs** (`OpenOrders.Buying.Notice`). Notice is the requested delivery date
  minus the day the order was placed. A supplier needs N days when, at N days and every longer
  notice, at least 90% of its shipments came on time (groups under 5 shipments are skipped).
  Switches that arrive in time even at the supplier's worst lateness for that notice are used first.
  For every short week the review also gives the last day to order from each supplier, moved off
  25 Dec and 1 Jan.
- **SCO Issues.**
  - `BUY-SUPPLIER-*`: one call per supplier, covering every line to switch, stop, reduce or ask about.
  - `BUY-SUBSTITUTE-*`: one per substitute used.
  - `DAMPDOCK-*`: one per delivery at risk on the dock.
  - They are kept in step with each review: raised when needed, updated only when something
    changed, closed with a note when no longer needed. An Issue a person closed stays closed.
- **Reviewing again.** The review runs hourly from SCO's production, or with
  `POST /api/openorders/v1/po-review/refresh`.

| API | Returns |
|---|---|
| `GET /api/openorders/v1/po-review` | summary, every part's projection, the substitutes used, per-supplier totals and every open line with its decision and reason |
| `POST /api/openorders/v1/po-review/refresh` | reviews again and brings the Issues in step |
| `GET /api/openorders/v1/suppliers` | on-time rate by days of notice and the notice each supplier needs |
| `GET /api/openorders/v1/review/sheet?sections=` | the buyer's call sheet as PDF: summary, calls, shortages, notice, dock, in the order given |
| `GET /api/openorders/v1/lots/next/{item}` | the next lot to ship, the lots skipped and why |
| `GET /api/openorders/v1/humidity` | dock humidity hour by hour and every delivery due in the next 4 days with its risk |
| `POST /api/openorders/v1/humidity/refresh` | fetches the forecast now and brings the Issues in step |

## Bonus points

| Bonus Title | Proof | Added |
|---|---|---|
| Complete the Survey | | |
| Build Your Own Dataset | `data/`: the receiving dock, a humidity limit per part, and the approved substitutes, loaded into SCO's own bill of materials. Made up for this project and labelled as ours; see [data/README.md](data/README.md). Also `weather-replay/`: a recorded storm week (Open-Meteo archive for Harrisburg PA, 16-22 Dec 2025, CC BY 4.0). | + |
| Docker Container Usage | One `docker compose up -d --build` from a clean clone. The dataset is fetched at a pinned commit and checksum-verified, not committed. | + |
| IPM Package Deployment | `module.xml`: `zpm "install open-orders"` installs the whole application into SCO's SC namespace: classes, web page, REST API, cubes, KPIs, dashboard, production hosts and the dataset. Tested on a fresh SCO 1.7.3 container with IPM 0.10.11, where every check passes. | + |
| Online Demo | | |
| Embedded Python | The projection, review, supplier notice, dock humidity physics, Issue sync and the call sheet PDF are all `[Language = python]` methods running inside IRIS. | + |
| Business Intelligence Visualization | IRIS BI: six cubes, eight SCO Business KPIs and the dashboard *Inbound Desk*. Tableau: SQL views in the schema `OpenOrders_BI` (supplier shipments with their notice, on-time by notice and the notice each supplier needs, every PO line with its decision, order-by dates, part weeks, substitutes, dock arrivals, buyer calls), read live over JDBC with the driver inside the SCO image, and the Tableau workbook [bi/open-orders.twb](bi/open-orders.twb): pick a supplier, see how much notice it needs and its open lines, decide what to say on the call ([bi/README.md](bi/README.md)). | + |
| Implement InterSystems Community Idea | [DPI-I-282](https://ideas.intersystems.com/ideas/DPI-I-282), "organize widgets on a list, then print". The Print view lets the buyer pick the call sheet's sections and their order, then builds a PDF to work through on the phone: one sheet per supplier, a box to tick on every line (fpdf2, inside IRIS). | + |
| Find a bug in Supply Chain Orchestrator (first) | | |
| Find a bug in Supply Chain Orchestrator (second) | | |
| First Article on Developer Community | | |
| Second Article On DC | | |
| Video | | |

## Project layout

```
src/cls/OpenOrders/   ObjectScript and Embedded Python classes
  Buying/             projection, review, supplier notice, buyer calls, hourly review service
  Lots/  Humidity/    next-lot picker; dock humidity and Issues
  Weather/            production hosts: poll service, forecast operation, process
  Cube/               IRIS BI cubes behind the Business KPIs
  BI/                 SQL views for Tableau (schema OpenOrders_BI)
  Setup/              installer run at image build time, and the IPM entry point
kpi/  dfi/            Business KPI definitions; IRIS BI pivots and dashboard
data/                 our own dataset (see data/README.md)
weather-replay/       recorded storm week and the small service that replays it
site/                 the web page's source, a Next.js app; npm run build writes it into web/
web/                  the built web page, served by IRIS through OpenOrders.API.Site
bi/                   the Tableau workbook and how to connect it
docs/images/          the screenshots in this README
tests/                checks against the raw CSV files
```

## Known limits

- One warehouse (LOC-WARE-001), the only one in the data.
- Inbound receipts carry no lot or expiry date in the data, so inbound stock is treated as fresh.
- A switch assumes the supplier sells the short part at its list price. Every supplier in the
  data sells every part, at one price per part.
- SCO 1.7.3 does not evaluate Business KPI thresholds. The web page applies each KPI's own watching
  and warning thresholds when it shows a status.

## License

MIT
