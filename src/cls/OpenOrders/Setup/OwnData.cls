/// Loads our own data files (data/*.csv): the receiving dock and part humidity limits.
Class OpenOrders.Setup.OwnData
{

ClassMethod Load(dir As %String) As %Status
{
    try {
        do ..LoadFiles(dir)
        set sc = $$$OK
    } catch ex {
        set sc = ex.AsStatus()
    }
    return sc
}

ClassMethod LoadFiles(dir As %String) [ Language = python ]
{
    import csv, os, iris

    def load(file, table, columns, convert=lambda r: r):
        if next(iter(iris.sql.exec(f"SELECT COUNT(*) FROM {table}")))[0]:
            iris.sql.exec(f"DELETE FROM {table}")
        sql = f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({', '.join('?' * len(columns))})"
        with open(os.path.join(dir, file), newline="", encoding="utf-8") as f:
            rows = [convert(r) for r in csv.DictReader(f)]
        for r in rows:
            iris.sql.exec(sql, *[r[c] for c in columns])
        print(f"  {table:<32} {len(rows):>4} rows from {file}")

    load("receiving-dock.csv", "OpenOrders_Data.ReceivingDock",
         ["locationId", "name", "dockTempC", "hoursOnDock", "description"],
         lambda r: {**r, "dockTempC": float(r["dockTempC"]), "hoursOnDock": int(r["hoursOnDock"])})
    load("humidity-limits.csv", "OpenOrders_Data.HumidityLimit",
         ["productId", "maxHumidity", "effect"], lambda r: {**r, "maxHumidity": int(r["maxHumidity"])})
}

}
