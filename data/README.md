# Our own data

The contest dataset says nothing about the receiving dock or how much humidity each part can
stand. These files add it. They are made up for this project, not part of CrunchCo's data, and are
labelled that way in the app.

| File | What it holds |
|---|---|
| `receiving-dock.csv` | The warehouse's receiving dock: its air temperature in winter and how long a delivery waits there before it is put away. Outside air comes in each time the doors open, so the dock follows the weather. |
| `humidity-limits.csv` | For each part, the relative humidity above which it starts to spoil (soft cookies go stale, candy turns sticky, chocolate blooms). |
