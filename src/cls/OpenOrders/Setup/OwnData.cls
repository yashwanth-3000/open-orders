/// Loads our own data files (data/*.csv): the receiving dock, part humidity limits and the
/// approved substitutes (as alternate rows in SCO's bill of materials).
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

    # Approved substitutes go into SC_Data.BOM itself, as SCO models them: an alternate row for the
    # basket, with the part it stands in for. Only our own rows (uid ALT-) are replaced.
    if next(iter(iris.sql.exec("SELECT COUNT(*) FROM SC_Data.BOM WHERE uid %STARTSWITH 'ALT-'")))[0]:
        iris.sql.exec("DELETE FROM SC_Data.BOM WHERE uid %STARTSWITH 'ALT-'")
    with open(os.path.join(dir, "approved-substitutes.csv"), newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        primary = list(iris.sql.exec("SELECT COUNT(*) FROM SC_Data.BOM WHERE productId = ? AND itemId = ? AND isAlternate = 0",
                                     r["productId"], r["substituteFor"]))[0][0]
        if not primary:
            raise RuntimeError(f"{r['uid']}: {r['productId']} has no {r['substituteFor']} to substitute")
        iris.sql.exec("INSERT INTO SC_Data.BOM (uid, productId, itemId, substituteFor, quantity, unitOfMeasure, isAlternate) "
                      "VALUES (?, ?, ?, ?, ?, 'EACH', 1)", r["uid"], r["productId"], r["itemId"], r["substituteFor"],
                      float(r["quantity"]))
    print(f"  {'SC_Data.BOM (alternates)':<32} {len(rows):>4} rows from approved-substitutes.csv")
}

}
