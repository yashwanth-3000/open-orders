<div align="center">

<img src="docs/images/logo.png" alt="Open Orders logo: three order lines, kept, stopped and switched" width="96" height="96">

# Open Orders

**The buying desk for the holiday rush, built on InterSystems Supply Chain Orchestrator.**

[![checks](https://github.com/yashwanth-3000/open-orders/actions/workflows/checks.yml/badge.svg)](https://github.com/yashwanth-3000/open-orders/actions/workflows/checks.yml)
[![Open Exchange](https://img.shields.io/badge/Open%20Exchange-Open%20Orders-27272a)](https://openexchange.intersystems.com/package/Open-Orders)
[![IPM](https://img.shields.io/badge/IPM-open--orders%201.1.1-27272a)](https://openexchange.intersystems.com/package/Open-Orders)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

</div>

<table>
<tr>
<td width="50%" align="center" valign="top">
<a href="https://youtu.be/hCnam9XJ9j8"><img src="https://img.youtube.com/vi/hCnam9XJ9j8/maxresdefault.jpg" alt="Watch the Open Orders film on YouTube" width="100%"></a>
<br>
<a href="https://youtu.be/hCnam9XJ9j8"><img src="https://img.shields.io/badge/%E2%96%B6%20Watch%20the%20film-4%3A52-c4302b?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch the film, 4:52"></a>
<br>
<sub>Jordan's buying desk, from 343 open lines to a supplier call recorded in SCO</sub>
</td>
<td width="50%" align="center" valign="top">
<a href="https://open-orders.developer.iris-cloud.app/openorders/"><img src="docs/images/live-demo.png" alt="Open the online demo: the Review page, $444,091 of open purchase orders not needed by 31 January" width="100%"></a>
<br>
<a href="https://open-orders.developer.iris-cloud.app/openorders/"><img src="https://img.shields.io/badge/Try%20it%20live-online%20demo-16a34a?style=for-the-badge" alt="Try it live"></a>
<br>
<sub>Sign in as <code>demo</code> / <code>holiday-rush</code>. Visitors' answers are undone every 30 minutes.</sub>
</td>
</tr>
</table>

**TL;DR** Open Orders reviews every open purchase order line against what the stores will actually
use by 31 January. Of $537,557 still on order, $444,091 is not needed in time. It says which of the
343 lines to keep, cut, stop, switch to a part that runs short, or ask the supplier about, and turns
the buyer's calls into SCO Issues. SCO's issue analysis prices each call, the buyer's answer is
written back to SCO's purchase orders, and the supplier is told in OASIS UBL 2.1. One
`docker compose up -d --build` installs it all.

## How it works, in pictures

<p align="center"><img src="docs/images/walkthrough-call.png" alt="A supplier call start to finish. 1, from the film: a warehouse of stock nobody needs; $47,331 is on order with North Pole Confections and not used by 31 January. 2, the Calls page: SCO's issue analysis prices A, agreed in full (nothing left on order unused), B, switches only ($44,206 stays on order) and C, no change ($47,331 stays on order). 3, Jordan records A with a note. 4, What changed in SCO: 30 changes to North Pole's purchase order lines, starting with two switches from Honey Roasted Cashews to Gingerbread Cookies and Dark Chocolate Santas. 5, the Messages page: the OASIS UBL 2.1 OrderChange sent to North Pole, carrying Jordan's note." width="100%"></p>

<details>
<summary><b>How these five steps run inside SCO</b></summary>

1. **The review finds it.** Every open purchase order line is checked against what the stores need by
   31 January. The lines to change at one supplier become one SCO Issue, `BUY-SUPPLIER-{supplier}`.
2. **SCO prices it.** The Issue names `OpenOrders.BP.CallAnalysis` as its process, so SCO's issue
   analysis (`runissueanalysis`) runs it. The process adds one action scenario per ending: cost is the
   dollars still on order and unused by 31 Jan, time is the days before the first line to change ships.
3. **The buyer answers.** The process waits as an Interoperability Workflow task for the role
   *Open Orders Buyer*: on the Calls page or in IRIS's Workflow inbox. Recording A completes the task
   through SCO's `completeissueworkflow`.
4. **SCO is changed.** The process writes the agreed changes to SCO's purchase order lines (a switch
   changes the part and quantity, a stop cancels the line, a cut lowers it), keeps each changed field in
   `OpenOrders.Data.CallChange`, and SCO closes the Issue with the buyer's note. **Undo** writes every
   field back and opens the call again.
5. **The supplier is told.** The process sends one OASIS UBL 2.1 OrderChange or OrderCancellation per
   purchase order through the operation *Open Orders UBL Out* in SCO's production, so the call's Visual
   Trace shows the documents next to the decision. The review then runs again on the changed orders.

</details>

What the review finds in the contest data (snapshot day Fri 11 Dec 2026, horizon 31 Jan 2027):

| Open purchase order value | $537,557 |
|---|---|
| of that, not used by 31 Jan | $444,091 |
| *what the review says to do with all 343 lines (adds up to $537,557):* | |
| **to stop: 184 lines** | **$319,250** |
| to switch to a part that runs short: 28 lines | $55,925 |
| to ask the supplier about (partly shipped or already due): 38 lines | $67,692 |
| to cut back: 4 lines | $4,547.50 |
| to keep: 89 lines | $90,142.50 |

- **Most of it is not needed yet.** Stock on hand and orders that arrive earlier cover the demand
  through January, so most of what is still on order would sit unused until February or later.
- **Two parts run short.**
  - Gingerbread Cookies: 4,660 short from 4 Jan.
  - Dark Chocolate Santas: 10,570 short from 22 Dec. An approved substitute covers 3,028 of
    them, 22 Dec to 5 Jan, with Milk Chocolate Truffles that would otherwise expire unused; the
    other 7,542 are short from 6 Jan.
- **Switching covers both shortages.** Each of the 28 switches keeps the supplier, the delivery date
  and the spend, and orders a short part in place of one nobody needs. Every switch arrives in time
  even if its supplier is as late as it has ever been with that much notice. Nothing is left
  uncovered.
- **Notice, not lead time.** Every supplier ships within a few days. What differs is how often
  each one makes a date that is close. Golden Oven Bakery delivered on time 3 times out of 34 with
  one day's notice; Ribbon & Box needs only 3 days. The review knows each supplier's notice and
  gives an order-by date for every short week.

What it does that SCO alone does not:

- **A decision per purchase order line.** Keep, reduce, stop, switch or ask, each with the reason and
  the dollars.
- **Switch instead of buy.** Lines nobody needs carry the parts that run short instead: the same
  supplier, the same spend, no new purchase order.
- **Notice, measured.** Each supplier's on-time rate by days of notice, from its own deliveries, and
  the notice it needs to reach 90%.
- **Calls decided in SCO.** SCO's issue analysis runs Open Orders' business process, prices how each
  call can end, and waits for the buyer as a Workflow task. The answer is written to SCO's purchase
  order lines, and Undo puts every field back.
- **Kept in step.** A re-review updates the calls; one a person closed stays closed.
- **Suppliers told in UBL.** Each decision goes out as an OASIS UBL 2.1 OrderChange or
  OrderCancellation; the supplier's OrderResponse and DespatchAdvice come back and change SCO.
- **A call sheet to print.** The week's calls as a PDF with a box to tick on every line.

| Parts that run short, and the substitutes used | How much notice each supplier needs |
|---|---|
| ![Shortages page: Gingerbread Cookies and Dark Chocolate Santas, needed, arriving and short by week, and what substitutes cover](docs/images/shortages.png) | ![Suppliers page: on-time rate by days of notice for each of the six suppliers, with the notice each one needs](docs/images/suppliers.png) |
| **Receiving dock humidity** | **IRIS BI dashboard** |
| ![Dock humidity page: forecast dock and outdoor humidity, and the deliveries due, safe or at risk](docs/images/dock.png) | ![IRIS BI dashboard Inbound Desk: supplier on-time, on-time by notice, damp dock, PO decisions, expiry, revenue](docs/images/dashboard.png) |

## Try it: a morning at the buying desk

1. Open the [online demo](https://open-orders.developer.iris-cloud.app/openorders/) and sign in as `demo` / `holiday-rush`, or your own install (below). **Review** shows the open value nobody needs by 31 Jan, the
   decision tiles and the SCO KPIs. Click a segment of a supplier's bar to list its lines, each with what to do
   and why ("Order 583 Gingerbread Cookies (10 ct) on this line instead of 420 Honey Roasted Cashews").
2. Open **Shortages**. Week by week it shows what is needed, what arrives, what is short, which
   switches and substitutes cover it, and the last day to order from each supplier if a switch
   falls through.
3. Open **Suppliers**. Each chart shows on-time rate by days of notice, the 90% target and the notice
   that supplier needs.
4. Open **Calls**. These are the buyer's Issues in SCO: one per supplier and one per substitute.
   Each shows the options SCO's issue analysis priced: what stays on order unused by 31 Jan, and the
   days left before the first line to change ships. Pick how the call ended, add a note and record
   it. SCO's process writes the switches, stops and cuts to the purchase orders and closes the
   Issue. **What changed in SCO** lists every field it wrote. **Undo** puts them back and opens the
   call again.
5. Open **Messages**. A call you recorded sent its supplier one UBL document per purchase order
   (the Calls page links to them). Press **Send the sample shipping notice**: Harvest Hollow Nut Co.'s
   DespatchAdvice goes through SCO's production and becomes an SCO supply shipment, arriving
   16 Dec, and the review counts it. **View the XML** shows each document as it went over the
   wire; **Undo** takes the shipment out again.
6. Open **Dock humidity**. The recorded storm week makes the receiving dock damp. The page shows
   which deliveries arrive into it, which parts on board are over their limit, and the first
   safe hour to receive them.
7. Open **Show the math** for how each number is worked out and the API calls behind it.
8. Open **Print**. Pick the sections of the buyer's call sheet and their order, then open the PDF
   for the week's calls: one sheet per supplier, with a box to tick on every line.

## The four contest tasks

| Task | Where it lives in SCO | How to try it |
|---|---|---|
| **1. Supplier on-time KPI** | Cube `OpenOrdersSupplierDelivery` on `SC.Data.SupplyShipment`; Business KPI `SupplierOnTimeDelivery`, by supplier and by days of notice | `GET /api/SC/scbi/v1/kpi/values/SupplierOnTimeDelivery?expandDimension=supplier`, or through Open Orders (any login with the desk role `OpenOrdersDesk`, such as `demo`): `GET /api/openorders/v1/kpi/SupplierOnTimeDelivery?expandDimension=supplier`; Suppliers view; dashboard |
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
the dock goes above the limit of a part it carries while it waits. In the storm week 7 of the 41
deliveries due are at risk: the dock reaches 100%, and the dampest delivery waits in 92%. The
weather comes from a recorded storm week (default), or live from Open-Meteo with
`WEATHER_MODE=live docker compose up -d`. The contest data's last open delivery is due on 19
December, so from that day live mode shows the forecast with no deliveries in it. Weather data by
[Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Architecture

<p align="center"><img src="docs/images/architecture.svg" alt="Open Orders architecture: the buying desk website calls the REST API; the purchase order review reads SCO's purchase orders, stock and forecast; Issue sync raises SCO Issues from the buyer calls and the deliveries at risk; SCO's issue analysis prices the call options and asks the buyer through a Workflow task; the chosen option changes the purchase order lines in SCO" width="820"></p>

Open Orders runs inside SCO's own IRIS instance, in its SC namespace. It reads SCO's data with SQL,
writes through SCO's own API, and adds its hosts to SCO's production. Blue arrows are calls into
SCO, red is SCO's analysis and Workflow round trip, dashed green is the buyer's answer, grey is a read.

<details>
<summary><b>What each part does, and the SCO and IRIS features it uses</b></summary>

| Part | What happens | SCO and IRIS features used |
|---|---|---|
| Buying desk website | The review, calls, shortages, suppliers, dock, lots and print pages | IRIS web application |
| REST API | `/api/openorders/v1`: reads the review, reviews again, answers a call, takes a supplier's UBL document | `%CSP.REST` |
| Purchase order review | Measures each supplier's notice, projects every part day by day to 31 January, gives every open line a decision and groups them into buyer calls; runs again every hour | Embedded Python, SQL on `SC_Data`, business service in SCO's production |
| Dock humidity check | Every hour, checks each delivery on its way against the humidity on the receiving dock when it arrives | Business service, process and operation in SCO's production |
| Issue sync | Raises, updates and closes SCO Issues so they match the latest review, and asks SCO to analyse them | SCO Data API and issue actions, called in process |
| Call options | Prices how each call can end, then carries out the one the buyer chose | BPL run by SCO's issue analysis, action scenarios |
| Workflow task | Waits for the buyer's answer, from the Calls page or the Workflow inbox | Interoperability Workflow, `completeissueworkflow` |
| Supplier messages | Sends each supplier an OASIS UBL 2.1 OrderChange or OrderCancellation per changed order; takes in its OrderResponse and DespatchAdvice and changes SCO's order lines and shipments | File service and operations in SCO's production, SCO Data API, Embedded Python |
| KPIs and BI cubes | Eight Business KPIs and six cubes behind the dashboard *Inbound Desk* | SCO KPI API, IRIS BI |
| Forecast | A recorded storm week by default, or live from Open-Meteo | HTTP operation |

</details>

## Quick start

You need Docker (Docker Desktop, colima or Linux Docker) and about 6 GB of free memory. With
colima, clone under your home folder, because colima shares only `$HOME` with its VM.

```bash
git clone https://github.com/yashwanth-3000/open-orders.git
cd open-orders
docker compose up -d --build
```

<details>
<summary><b>What the build does</b></summary>

The build takes 3-5 minutes. It starts from the official SCO image
`containers.intersystems.com/intersystems/supplychainorchestrator-community:2026.1-1.7.3`. Then it
does the rest in this order:

1. Fetches the contest dataset at a pinned commit and checks each file's checksum.
2. Loads the dataset into SCO, with our own data (see [data/README.md](data/README.md)).
3. Compiles the code, measures each supplier's notice, and runs the projection and the review.
4. Builds the cubes, the Business KPIs and the dashboard.
5. Adds the weather feed, the hourly review and the call analysis process with its Workflow operation
   *Open Orders Buyer* to SCO's production, and has SCO's *Queue Issue Analysis* look for work every 5 seconds.

</details>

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

<details>
<summary><b>Run the checks yourself: 8 scripts, the same ones GitHub Actions runs on every push</b></summary>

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
python3 tests/check_calls.py
python3 -m pip install xmlschema
python3 tests/check_ubl.py
```

`check_web.py`, `check_calls.py` and `check_ubl.py` take the web address first if it is not
http://localhost:52773, for example `python3 tests/check_web.py http://localhost:52774`; the other
scripts take it after the dataset. `check_calls.py` reads each call's priced options from SCO's own
Issue API and works them out again from the review's lines. It then answers one call, reads the
changed purchase order lines back from SCO, undoes the answer and checks that every line is back.
`check_ubl.py` validates every UBL document against the official OASIS UBL 2.1 schemas. It downloads
them once from docs.oasis-open.org, checks the zip's SHA-256 and keeps it in `~/.cache/open-orders`,
outside the repository. It answers a call and checks the documents sent, sends the sample
OrderResponse and DespatchAdvice and reads the changes back from SCO, sends documents that must be
refused, and undoes everything.

The checks write to SCO, as a user would: they review again, refresh the forecast, answer three calls,
send supplier documents, and undo all of it. Run them on a test instance, not on data you care about.

Every push runs the same steps on GitHub Actions (`.github/workflows/checks.yml`). It builds the web
pages, installs the app with `docker compose up` on SCO's community image, and runs every check above.

Each script prints one `PASS`/`FAIL` line per check and ends with `All checks passed`. The
checks cover: lots 30, dock humidity 39, KPIs 84, PO review 79, web page and call sheet 37, BI views 30,
calls 59, UBL 245.

</details>

### Or install with IPM

The same application is an IPM package (`module.xml`), for an SCO Community Edition instance that
is already running. IPM is not preinstalled on the SCO image, so install it in `%SYS` first,
then point it at the community registry and map it to every namespace, `SC` included
(`enable -community` replaces the instance's IPM repository settings, so use it on an instance
without repositories of its own). Open a terminal on the instance, for example with
`docker exec -it <container> iris session IRIS -U %SYS`, then run:

```
set r=##class(%Net.HttpRequest).%New(),r.Server="pm.community.intersystems.com",r.SSLConfiguration="ISC.FeatureTracker.SSL.Config" do r.Get("/packages/zpm/latest/installer"),$system.OBJ.LoadStream(r.HttpResponse.Data,"c")
zpm "enable -community"
zn "SC"
zpm "install open-orders"
do ##class(OpenOrders.Setup.Package).Wait()
```

<details>
<summary><b>Install from a clone, what the setup does, and how to remove it</b></summary>

From a clone, use `zpm "load /path/to/open-orders"` in place of `zpm "install open-orders"`; the
path is one the instance can read, for example a folder copied into the container with `docker cp`
or mounted with `-v /path/to/open-orders:/path/to/open-orders:ro`.
IPM compiles the classes and copies the files. Then a setup process does what the Docker build
does:

- fetches and checks the contest dataset;
- loads it into SC, **replacing the SC data that is there**;
- runs the review and builds the cubes, KPIs and dashboard;
- adds the weather feed, the hourly review, the call analysis process (with its Workflow operation
  and role) and the UBL service and operations (with their folders under `mgr/openorders/ubl`) to
  SCO's production.

The setup runs in its own process because IPM keeps the locks of an install until the whole
install ends. `Wait()` prints its log and ends with `Open Orders: ready`. There is no replay
container next to an IPM install, so the storm week is replayed from the package's own
`weather-replay` folder.

On a brand-new SCO container, sign in to the Management Portal once first: the image's `SuperUser`
must change its password at the first login, and until then the REST API and the checks get `401`.
The checks sign in as `SuperUser` / `SYS` unless `IRIS_USER` and `IRIS_PASSWORD` say otherwise.

To verify: `zpm "list"` shows `open-orders 1.1.1`, the web page opens at `/openorders/`,
and the checks above pass when given the instance's address (after the dataset, or first for
`check_web.py`, `check_calls.py` and `check_ubl.py`), for example
`python3 tests/check_po_review.py dataset http://localhost:52773`.

To remove it: `zpm "uninstall open-orders"`. It takes out what the setup added to SCO (the weather,
review and UBL items in the production, the call analysis process and the *Open Orders Buyer* Workflow
operation and role, the web applications, roles, demo login and reset task, the KPI definitions, the
dashboard, pivots and colour lists, the cube data, the review's own tables) and puts SCO's *Queue Issue
Analysis* interval back. It keeps the SCO Issues the review raised and SCO's tables, including any
purchase order changes from answered calls and supplier documents: undo those first if you want
them back. The UBL folder keeps the documents written to it.

</details>

### Or host it on Developer Cloud

<details>
<summary><b>The project settings, and what the init method locks down</b></summary>

[Developer Cloud](https://cloud.sandbox.developer.intersystems.com/) builds the `Dockerfile` in this
repository as one container, so the online demo is the same image as the Docker install. Create a
project from this repository with:

| Setting | Value |
|---|---|
| IRIS init method | `SC:##class(OpenOrders.Setup.Demo).Run()` |
| Variable `ADMIN_PASSWORD` | a password of your own for SuperUser (left unset, it becomes a random one) |
| Variable `DEMO_PASSWORD` | optional; the demo login is `demo` / `holiday-rush` by default |

The init method makes the container safe to put online:

- SuperUser, _SYSTEM and Admin lose the image's default password.
- The `demo` login reads SCO through SCO's read-only API role (`SC_SC_API_RO`) and opens the IRIS BI
  dashboard. It changes nothing in SCO except through the Open Orders API: answer a call or undo
  the answer, send a sample supplier document or undo it, review again, fetch the forecast. It cannot delete or edit SCO's data, Issues or KPI definitions, and of
  the Management Portal it opens only the dashboards. The sign-in card shows this login, with a
  button that fills it in.
- The storm week is replayed in process, since there is no replay container next to it, and the
  first forecast runs as soon as the container starts.
- Every 30 minutes the calls answered more than 30 minutes earlier are undone: their purchase
  order lines are put back and the calls opened again, so the next visitor finds the same desk.
  What visitors' supplier documents changed is put back the same way, and the shipments they
  created are deleted.

</details>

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

<details>
<summary><b>How the calls are kept in SCO and decided there, and the API</b></summary>

- **SCO Issues.**
  - `BUY-SUPPLIER-*`: one call per supplier, covering every line to switch, stop, reduce or ask about.
  - `BUY-SUBSTITUTE-*`: one per substitute used.
  - `DAMPDOCK-*`: one per delivery at risk on the dock.
  - They are kept in step with each review: raised when needed, updated only when something
    changed, closed with a note when no longer needed. An Issue a person closed stays closed.
- **Decisions, through SCO's issue analysis** (`OpenOrders.BP.CallAnalysis`,
  `OpenOrders.Buying.CallOptions`). Each `BUY-*` Issue names this business process as its
  `processName`. Whenever a call is raised, changed or opened again, the review asks SCO to analyse it
  (`scbi` `runissueanalysis`). The process does three things:
  1. It fills SCO's analysis: root cause, impact, recommendation, severity and urgency.
  2. It adds one SCO action scenario per way the call can end. For a supplier call these are
     A *agreed in full*, B *switches only* (offered when the call has both switches and stops or cuts)
     and *no change* as the last option. For a substitute they are A *use it*
     and B *do not use it*. Cost is the dollars still on order and unused by 31 Jan. Time is the days
     left before the first line to change ships. A is recommended.
  3. It waits for the buyer as an Interoperability Workflow task. The task goes to the role
     *Open Orders Buyer*, so it also shows in IRIS's Workflow inbox (User Portal,
     `/csp/sc/_DeepSee.UserPortal.Workflow.zen`), where a buyer can answer it with the A, B or C button.

  Answering the task (`POST /calls/{uid}/decide`, which completes it through SCO's
  `completeissueworkflow`) runs the rest of the process. For a supplier call it writes the agreed
  changes to SCO's purchase order lines: a switch changes the part and quantity, a stop sets the
  status to `CANCELLED`, and a cut lowers the quantity and value. For a substitute that is turned
  down, it ends the substitute's rows in the bill of materials. Every changed field is recorded in
  `OpenOrders.Data.CallChange` with its old and new value. SCO then closes the Issue with the
  buyer's note, and the review runs again on the changed orders. Cancelled lines and ended
  substitutes leave the review. Undo (`POST /calls/{uid}/undo`) writes the old values back,
  newest first, reopens the Issue, and SCO prices it again.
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
| `GET /api/openorders/v1/kpi/{name}` | one of the eight Open Orders KPIs from SCO: its definition and values, `expandDimension` passed on |
| `GET /api/openorders/v1/calls` | every buyer's call with SCO's latest analysis of it (its priced options) and the decision taken, with each field it changed |
| `POST /api/openorders/v1/calls/{uid}/decide` | `{"option": "B", "comment": "..."}` answers the call's workflow task in SCO; `202`, and SCO closes the Issue a few seconds later. `409` while SCO is still pricing the call, `400` for an option it did not offer |
| `POST /api/openorders/v1/calls/{uid}/undo` | puts back every field the decision changed in SCO and opens the call again |
| `POST /api/openorders/v1/calls/{uid}/close` | closes a `DAMPDOCK-*` Issue with a note of up to 500 characters, then reads it back to confirm SCO closed it. A `BUY-*` call answers `409`: it is closed by deciding it |

The `POST` calls take `Content-Type: application/json`. For a desk-only login (role `OpenOrdersDesk`, such as `demo`) a second review
or forecast fetch within 20 seconds answers `429` with `Retry-After`.

</details>

## Suppliers in OASIS UBL 2.1

This is the InterSystems Community Idea
[DP-I-165, "OASIS UBL integration example"](https://ideas.intersystems.com/ideas/DP-I-165): standard
UBL 2.1 documents flow between the buyer and its suppliers through an Interoperability production,
SCO's own, and change SCO's data. The buyer's call with a supplier used to end on the phone; now the
supplier gets the change in a document its systems can read, and its answer and shipping notice
update SCO without anyone typing them in.

| Document | Direction | When | What changes in SCO |
|---|---|---|---|
| `OrderChange` | buyer to supplier | a call's decision changes some lines of a purchase order; Undo sends the lines back as they were | nothing more: the decision already changed the lines. The document lists them as SCO now holds them (part, quantity, delivery date, `Cancelled` or `Revised`) |
| `OrderCancellation` | buyer to supplier | a call's decision cancels every line of a purchase order | nothing more |
| `OrderResponse` | supplier to buyer | the supplier answers an order: `AP` accepted, `RE` rejected, `CA` accepted with changes | the order's lines become `CONFIRMED` or `REJECTED`; with changes, each line named takes its new quantity, value and delivery date. The review no longer counts rejected lines and uses a line's own delivery date |
| `DespatchAdvice` | supplier to buyer | the supplier ships | a `SupplyShipment` with its estimated arrival, one `SupplyShipmentLine` per despatch line tied to its purchase order line, and the order `PARTIALSHIP` or `FULLSHIP`. The review counts the shipment |

<details>
<summary><b>How it runs, the samples, and the API</b></summary>

How it runs (`OpenOrders.UBL`, Embedded Python for the documents):

- **Out.** After the call analysis process (`OpenOrders.BP.CallAnalysis`) has carried out a decision, it
  sends each document to the operation *Open Orders UBL Out* (`EnsLib.File.OutboundAdapter`), so the
  call's Visual Trace shows the documents next to the decision. The operation writes them to
  `mgr/openorders/ubl/out` (or `/data/openorders/ubl/out` when the container has `/data`).
- **In.** The service *Open Orders UBL In* (`EnsLib.File.InboundAdapter`) picks up every `*.xml` in
  `mgr/openorders/ubl/in` and moves it to `done`. `POST /api/openorders/v1/ubl` hands a document to the
  same service. Both go to the operation *Open Orders UBL to SCO*, which checks the document and
  writes the changes through SCO's Data API.
- **Checked first.** A document must be UBL 2.1 in its OASIS namespace, addressed to CrunchCo, of a
  type the desk takes, about a purchase order SCO has with that supplier, and about lines that
  order has. Otherwise nothing changes, the document is kept as refused with the reason, and the API
  answers `400`. DTDs and entities are refused before parsing.
- **Undo.** Every field a document changed is recorded with its old value, like a call's decision.
  Undo (`POST /ubl/{id}/undo`, or the button on the Messages page) and the online demo's reset put
  them back and delete the shipments the document created.
- **Every document is kept** in `OpenOrders.Data.UBLMessage`: direction, type, id, supplier, order,
  the call that sent it, status, what it did, and the XML.

The two samples in [data/ubl](data/README.md) (a DespatchAdvice from Harvest Hollow Nut Co. and an
OrderResponse from Cocoa Ridge Chocolatiers, on real open orders of the contest data) are made up for
this project. `tests/check_ubl.py` validates the samples and every document the desk writes
against the official OASIS UBL 2.1 XSDs.

| API | Returns |
|---|---|
| `GET /api/openorders/v1/ubl?issue=` | the UBL documents in and out, newest first; `issue` keeps the ones a call's decision sent |
| `GET /api/openorders/v1/ubl/{id}` | one document's XML |
| `POST /api/openorders/v1/ubl` | takes a supplier's OrderResponse or DespatchAdvice (`Content-Type: application/xml`); `200` with what it did, `400` with the reason it was refused |
| `POST /api/openorders/v1/ubl/samples/{name}` | sends `despatch-advice` or `order-response` from `data/ubl` as if the supplier had |
| `POST /api/openorders/v1/ubl/{id}/undo` | puts back what a received document changed in SCO and reviews again |

The `POST` calls need `SC_Data_API:WRITE`; the `demo` login has it inside this API only.

</details>

## Bonus points

| Bonus Title | Proof | Added |
|---|---|---|
| Complete the Survey | Submitted on 16 Dec 2026. | + |
| Build Your Own Dataset | `data/`: the receiving dock, a humidity limit per part, and the approved substitutes, loaded into SCO's own bill of materials. Made up for this project and labelled as ours; see [data/README.md](data/README.md). Also `weather-replay/`: a recorded storm week (Open-Meteo archive for Harrisburg PA, 16-22 Dec 2025, CC BY 4.0). | + |
| Docker Container Usage | One `docker compose up -d --build` from a clean clone. The dataset is fetched at a pinned commit and checksum-verified, not committed. | + |
| IPM Package Deployment | `module.xml`: `zpm "install open-orders"` installs the whole application into SCO's SC namespace: classes, web page, REST API, cubes, KPIs, dashboard, production hosts and the dataset. Tested on a fresh SCO 1.7.3 container with IPM 0.10.11, where every check passes. | + |
| Online Demo | [open-orders.developer.iris-cloud.app/openorders/](https://open-orders.developer.iris-cloud.app/openorders/) on InterSystems Developer Cloud, built from this repository's `main`. Sign in as `demo` / `holiday-rush`; visitors' answers are undone every 30 minutes. | + |
| Embedded Python | The projection, review, supplier notice, dock humidity physics, Issue sync, the call options and their write-back, the UBL documents written and read, and the call sheet PDF are all `[Language = python]` methods running inside IRIS. | + |
| Business Intelligence Visualization | IRIS BI: six cubes, eight SCO Business KPIs and the dashboard *Inbound Desk*. Tableau: SQL views in the schema `OpenOrders_BI` (supplier shipments with their notice, on-time by notice and the notice each supplier needs, every PO line with its decision, order-by dates, part weeks, substitutes, dock arrivals, buyer calls), read live over JDBC with the driver inside the SCO image, and the Tableau workbook [bi/open-orders.twb](bi/open-orders.twb): pick a supplier, see how much notice it needs and its open lines, decide what to say on the call ([bi/README.md](bi/README.md)). | + |
| Implement InterSystems Community Idea | [DP-I-165](https://ideas.intersystems.com/ideas/DP-I-165), "OASIS UBL integration example". Standard UBL 2.1 documents flow through SCO's Interoperability production and change SCO's data: a call's decision sends the supplier an OrderChange or OrderCancellation per purchase order, and the supplier's OrderResponse and DespatchAdvice (from a folder or `POST /ubl`) update SCO's order lines and create its supply shipments. For Sam's warehouse, the end of the buyer's call reaches the supplier's system, and the supplier's answer and shipping notice reach SCO without being typed in, so Sam knows what arrives at the dock and when. See it on the **Messages** page (**Send the sample shipping notice**), in the call's Visual Trace, and in [Suppliers in OASIS UBL 2.1](#suppliers-in-oasis-ubl-21); every document is checked against the official OASIS schemas by `tests/check_ubl.py`. | + |
| Find a bug in Supply Chain Orchestrator (first) | [sco-bug-reports#78](https://github.com/intersystems-community/sco-bug-reports/issues/78): when an analysis run fails before its analysis record is loaded (a process missing from the production, or a uid over 50 characters), `RunIssueAnalysisJob`'s `OnError` throws `<UNDEFINED> *issueAnalysisObj` and terminates the process. Found while building the call analysis process. | + |
| Find a bug in Supply Chain Orchestrator (second) | [sco-bug-reports#80](https://github.com/intersystems-community/sco-bug-reports/issues/80): `GET /billofmaterials` returns the Boolean `isAlternate` as `1`/`0`, while a single GET and the OpenAPI definition use `true`/`false`, and PUT refuses the list's value. Found while reading the approved substitutes, which are alternate BOM rows. | + |
| First Article on Developer Community | [From a buyer's phone call to a changed purchase order in InterSystems Supply Chain Orchestrator](https://community.intersystems.com/post/buyers-phone-call-changed-purchase-order-intersystems-supply-chain-orchestrator) | + |
| Second Article On DC | [Do we still need this? Reviewing every open purchase order in InterSystems Supply Chain Orchestrator](https://community.intersystems.com/post/do-we-still-need-reviewing-every-open-purchase-order-intersystems-supply-chain-orchestrator) | + |
| Video | [Open Orders: a Christmas buying desk on InterSystems Supply Chain Orchestrator](https://youtu.be/hCnam9XJ9j8) (4:52): Jordan the buyer's story, from too much on order that nobody needs and two parts about to run short to the right call on every line before January. | + |

## Project layout

<details>
<summary><b>Where everything is</b></summary>

```
src/cls/OpenOrders/   ObjectScript and Embedded Python classes
  Buying/             projection, review, supplier notice, buyer calls and their options, hourly review service
  BP/                 the business process SCO's issue analysis runs on every buyer's call
  API/                REST API (/api/openorders/v1) and the web page server
  Data/               the review's own tables, our own data, weather and dock hours, every field a decision or a supplier document changed in SCO, and the UBL documents
  UBL/                OASIS UBL 2.1 documents with the suppliers: write and read them, the production's file service and operations
  Util/  Orders/      SCO API calls, Issue sync, dates and lookups; sales order status
  Lots/  Humidity/    next-lot picker; dock humidity and Issues
  Weather/            production hosts: poll service, forecast operation, process
  Cube/               IRIS BI cubes behind the Business KPIs
  BI/                 SQL views for Tableau (schema OpenOrders_BI)
  Setup/              installer run at image build time, and the IPM entry point
kpi/  dfi/            Business KPI definitions; IRIS BI pivots and dashboard
data/                 our own dataset (see data/README.md), with two sample UBL documents in data/ubl
weather-replay/       recorded storm week and the small service that replays it
site/                 the web page's source, a Next.js app; npm run build writes it into web/
web/                  the built web page, served by IRIS through OpenOrders.API.Site
bi/                   the Tableau workbook and how to connect it
docs/images/          the logo and the screenshots in this README
tests/                the 8 checks: numbers against the raw CSV files, the buyer's calls, the web page, UBL documents
```

</details>

## Known limits

- One warehouse (LOC-WARE-001), the only one in the data.
- Inbound receipts carry no lot or expiry date in the data, so inbound stock is treated as fresh.
- A switch assumes the supplier sells the short part at its list price. Every supplier in the
  data sells every part, at one price per part.
- SCO 1.7.3 does not evaluate Business KPI thresholds. The web page applies each KPI's own watching
  and warning thresholds when it shows a status.

## License

MIT
