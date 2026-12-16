# Our own data

The contest dataset says nothing about the receiving dock or how much humidity each part can
stand. These files add it. They are made up for this project, not part of CrunchCo's data, and are
labelled that way in the app.

| File | What it holds |
|---|---|
| `receiving-dock.csv` | The warehouse's receiving dock: its air temperature in winter and how long a delivery waits there before it is put away. Outside air comes in each time the doors open, so the dock follows the weather. |
| `humidity-limits.csv` | For each part, the relative humidity above which it starts to spoil (soft cookies go stale, candy turns sticky, chocolate blooms). |
| `approved-substitutes.csv` | Swaps a buyer has approved for when a part runs short, loaded into SCO's own bill of materials as alternate rows (`isAlternate = 1`, `substituteFor` = the part replaced). The contest BOM has none. `quantity` is how many of the substitute go into that basket in place of the part's whole quantity. |

The substitutes, and why they are approved:

| Basket | Part replaced | Substitute | Why |
|---|---|---|---|
| Chocolate Deluxe Basket | 3 Dark Chocolate Santas | 1 box of Milk Chocolate Truffles (12 ct) | Chocolate for chocolate; a 12-piece box in place of three pieces, close in cost ($8.50 against $9.75) |
| Office Party Sharing Tray | 4 Dark Chocolate Santas | 1 box of Milk Chocolate Truffles (12 ct) | A sharing tray needs pieces to share: 12 truffles in place of 4 Santas ($8.50 against $13.00) |
| Classic Holiday Cookie Basket | 1 pack of Gingerbread Cookies (10 ct) | 1 pack of Butter Sugar Cookies (12 ct) | Cookie for cookie, same price band |
| Office Party Sharing Tray | 3 packs of Gingerbread Cookies | 3 packs of Butter Sugar Cookies | As above |

Gingerbread is the point of the Gingerbread House Kit Basket, so it has no substitute.

## Supplier documents (OASIS UBL 2.1)

`ubl/` holds two documents a supplier could send the desk, made up for this project on real open
orders of the contest dataset. They are valid UBL 2.1 (checked against the OASIS schemas by
`tests/check_ubl.py`), and the Supplier messages page sends them through SCO's production.

| File | What it is |
|---|---|
| `ubl/despatch-advice.xml` | Harvest Hollow Nut Co.'s shipping notice for its order `b8e9f3fb…`: 490 Dark Chocolate Santas and 300 of 410 Candy Canes, by FedEx, arriving Wed 16 Dec. |
| `ubl/order-response.xml` | Cocoa Ridge Chocolatiers' answer to its order `260397fe…`: accepted with changes, 120 Dark Chocolate Santas instead of 160, delivered 17 Dec instead of 15 Dec. |

## Weather

`../weather-replay/harrisburg-2025-12-16.json` is hourly weather for Harrisburg, PA, 16-22 Dec 2025,
from the [Open-Meteo](https://open-meteo.com/) historical weather API, used under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app replays it as a storm week when no
live forecast is fetched.
