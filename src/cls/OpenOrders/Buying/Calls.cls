/// Turns the purchase order review into SCO Issues a buyer works through:
/// <ul>
/// <li><b>BUY-SUPPLIER-{supplier}</b>: one call per supplier, covering every line to switch,
/// stop, reduce or ask about. Severity 1 when a switch covers a shortage, 2 when the lines to stop
/// are worth $20,000 or more, else 3. Urgency from the first day the supplier is due to ship a line
/// that can still be switched, stopped or reduced: after that day the change is no longer simple.</li>
/// <li><b>BUY-SUBSTITUTE-{part}-{substitute}</b>: one per approved substitute the projection uses,
/// with the days, the units covered and the stock it saves from being written off.</li>
/// </ul>
/// Kept in step by OpenOrders.Util.Issues after every review, so a run changes nothing that has not
/// changed, and an Issue a person closed stays closed.
Class OpenOrders.Buying.Calls
{

Parameter PREFIX = "BUY-";

/// The SCO issue analysis process every call names: it prices the ways a call can end and asks the
/// buyer which one it was (OpenOrders.BP.CallAnalysis).
Parameter PROCESS = "OpenOrders.BP.CallAnalysis";

ClassMethod Raise() As %String [ Language = python ]
{
    import iris, json
    from collections import defaultdict
    from datetime import date, timedelta

    lookup = iris.cls("OpenOrders.Util.Lookup")
    prefix = iris.cls("OpenOrders.Buying.Calls")._GetParameter("PREFIX")
    today = date.fromisoformat(iris.cls("OpenOrders.Util.Dates")._GetParameter("ASOF"))
    q = lambda sql, *a: list(iris.sql.exec(sql, *a))
    short_name = lambda p: lookup.ProductName(p).split(" (")[0]

    def to_day(v):
        if v in (None, ""):
            return None
        text = str(v)
        return date(1840, 12, 31) + timedelta(days=int(text)) if text.isdigit() else date.fromisoformat(text[:10])

    def urgency(first):
        days = (first - today).days
        return 1 if days <= 3 else 2 if days <= 10 else 3

    def fit(*options):
        """The first wording that fits SCO's 128-character description."""
        return next((t for t in options if len(t) <= 128), options[-1][:128])

    wanted = {}
    calls = defaultdict(lambda: {"Switch": 0, "Stop": 0, "Reduce": 0, "Ask": 0, "stopValue": 0.0, "first": None, "to": set()})
    for supplier, decision, ship_by, open_value, switch_to in q(
            "SELECT %EXACT(supplierId), decision, requestShipDate, openValue, %EXACT(switchProductId) "
            "FROM OpenOrders_Data.POLineReview WHERE decision IN ('Switch', 'Stop', 'Reduce', 'Ask')"):
        c = calls[supplier]
        c[decision] += 1
        c["stopValue"] += float(open_value) if decision == "Stop" else 0
        if decision != "Ask":
            when = max(today, to_day(ship_by) or today)
            c["first"] = min(c["first"] or when, when)
        if switch_to:
            c["to"].add(short_name(switch_to))
    for supplier, c in sorted(calls.items()):
        name = lookup.SupplierName(supplier)
        def say(targets, ask):
            bits = []
            if c["Switch"]:
                bits.append(f"switch {c['Switch']}" + (f" to {targets}" if targets else ""))
            if c["Stop"]:
                # Whole dollars rounded half up, as the web page and the call sheet show them.
                bits.append(f"stop {c['Stop']} (${int(c['stopValue'] + 0.5):,})")
            if c["Reduce"]:
                bits.append(f"reduce {c['Reduce']}")
            if c["Ask"]:
                bits.append(ask)
            return f"Call {name}: " + ", ".join(bits)
        to = sorted(c["to"])
        wanted[f"{prefix}SUPPLIER-{supplier}"] = {
            "description": fit(say(" and ".join(to), f"ask about {c['Ask']}"),
                               say(" and ".join(t.split()[-1] for t in to), f"ask about {c['Ask']}"),
                               say("", f"ask about {c['Ask']}")),
            "triggerType": "externalEvent", "impactedObjectType": "Supplier", "impactedObjectId": supplier,
            "severity": 1 if c["Switch"] else 2 if c["stopValue"] >= 20000 else 3,
            "urgency": urgency(c["first"] or today),
        }

    swaps = q("SELECT %EXACT(productId), %EXACT(substituteId), MIN(swapDay), MAX(swapDay), COUNT(DISTINCT basketId), "
              "SUM(partUnits), SUM(substituteUnits) FROM OpenOrders_Data.Substitution GROUP BY productId, substituteId")
    for part, sub, first, last, baskets, covered, used in swaps:
        first, last, baskets = to_day(first), to_day(last), int(baskets)
        what = f"{baskets} basket{'s' if baskets > 1 else ''}"
        span = f"{first.day} {first:%b}\u2013{last.day} {last:%b}"     # 22 Dec–5 Jan, as the web page writes dates
        wanted[f"{prefix}SUBSTITUTE-{part}-{sub}"] = {
            "description": fit(
                f"Use {short_name(sub)} for {short_name(part)} in {what}, {span}: covers "
                f"{float(covered):,.0f} with {float(used):,.0f} otherwise written off",
                f"Use {short_name(sub)} for {short_name(part)}, {span}: covers {float(covered):,.0f}"),
            "triggerType": "externalEvent", "impactedObjectType": "Product", "impactedObjectId": part,
            "severity": 1, "urgency": urgency(first),
        }

    # What SCO's analysis will price for each one, as a fingerprint: the Issue's own text is cut to 128
    # characters, so it can stay the same while the figures behind it change.
    import hashlib
    for uid, issue in wanted.items():
        issue["_inputs"] = hashlib.sha1(iris.cls("OpenOrders.Buying.CallOptions").Analyse(uid).encode()).hexdigest()

    process = iris.cls("OpenOrders.Buying.Calls")._GetParameter("PROCESS")
    return iris.cls("OpenOrders.Util.Issues").Sync(prefix, json.dumps(wanted), "the latest purchase order review no longer calls for it.",
                                                   "No longer needed:", process)
}

}
