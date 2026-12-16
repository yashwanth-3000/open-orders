/// What each buyer call can end with, priced, and what the chosen ending changes in SCO.
///
/// <p>SCO's issue analysis runs <class>OpenOrders.BP.CallAnalysis</class> for every call (an SCO Issue
/// raised by <class>OpenOrders.Buying.Calls</class>). That process asks <method>Analyse</method> for
/// the root cause, the impact and the options, saves them as SCO's IssueAnalysis and ActionScenarios,
/// and waits for the buyer's answer through Interoperability Workflow. The answer comes from the Calls
/// page (SCO's completeissueworkflow API) or from IRIS's Workflow inbox (User Portal). Then
/// <method>Apply</method> carries it out.</p>
///
/// <h3>A supplier call (BUY-SUPPLIER-{supplier})</h3>
/// The options are how the call can end:
/// <ul>
/// <li><b>A. Agreed in full</b>: the supplier accepts every switch, stop and cut. Recommended.</li>
/// <li><b>B. Switches only</b>: the supplier makes the short parts instead, but will not cancel.
/// Offered when the call has both switches and stops or cuts.</li>
/// <li><b>C. No change</b>: the supplier will not change the orders.</li>
/// </ul>
/// <b>costImpact</b> is the dollars of the lines this call is about (switch, stop, cut) that stay on
/// order and are not used by 31 January once the option is carried out: lower is better. Lines to ask
/// about are left out: no option changes them. <b>timeImpact</b> is the days
/// left before the first line to change is due to ship, after which the change is no longer simple
/// (0 for "no change"). <b>feasibility</b> is 1 while that day has not passed, else 0.
///
/// <p>Carrying out A or B writes the agreed changes to SCO's purchase order lines through SCO's Data
/// API: a switch puts the short part and its quantity on the line (same supplier, same date, same
/// spend), a stop sets the line's status to CANCELLED, a cut lowers its quantity and value. Lines to
/// ask about are left alone: they need a conversation, not an option. Every field changed is recorded
/// in <class>OpenOrders.Data.CallChange</class> with its value before and after.</p>
///
/// <h3>A substitute (BUY-SUBSTITUTE-{part}-{substitute})</h3>
/// <ul>
/// <li><b>A. Use the substitute</b>: recommended; nothing to change, the projection already uses it.</li>
/// <li><b>B. Do not use it</b>: the substitute's alternate rows in SCO's bill of materials get an
/// effectiveEndDate of today, so the next review no longer uses it.</li>
/// </ul>
/// costImpact is the value of the substitute's stock written off unused; timeImpact the days from
/// today to the first day the substitute is needed.
Class OpenOrders.Buying.CallOptions
{

/// The analysis of one call as JSON: severity, urgency, rootCause, impact, recommendation, supporting,
/// options [{optionNumber, optionName, description, costImpact, timeImpact, feasibility, recommended,
/// supportingData}] and task {subject, message, actions}. {"nothing": true} when the latest review
/// no longer calls for it.
ClassMethod Analyse(issueUid As %String) As %String [ Language = python ]
{
    import iris, json
    from datetime import date, timedelta

    me = iris.cls("OpenOrders.Buying.CallOptions")
    prefix = iris.cls("OpenOrders.Buying.Calls")._GetParameter("PREFIX")
    if issueUid.startswith(prefix + "SUPPLIER-"):
        return me.SupplierCase(issueUid[len(prefix + "SUPPLIER-"):])
    if issueUid.startswith(prefix + "SUBSTITUTE-"):
        part, _, sub = issueUid[len(prefix + "SUBSTITUTE-"):].partition("-")
        return me.SubstituteCase(part, sub)
    return json.dumps({"nothing": True})
}

/// The lines of one supplier the latest review wants changed or asked about, as a JSON list
/// (shipBy as an ISO date).
ClassMethod SupplierLines(supplier As %String) As %String [ Language = python ]
{
    import iris, json
    from datetime import date, timedelta

    def to_day(v):
        if v in (None, ""):
            return None
        text = str(v)
        return date(1840, 12, 31) + timedelta(days=int(text)) if text.isdigit() else date.fromisoformat(text[:10])

    out = []
    for (line, po, part, decision, open_qty, keep_qty, unit, open_value, unneeded, switch_to, switch_qty, ship_by,
         reason) in iris.sql.exec(
            "SELECT %EXACT(purchaseOrderLineId), %EXACT(purchaseOrderId), %EXACT(productId), decision, openQty, "
            "keepQty, unitCost, openValue, unneededValue, %EXACT(switchProductId), switchQty, requestShipDate, reason "
            "FROM OpenOrders_Data.POLineReview WHERE supplierId = ? AND decision IN ('Switch', 'Stop', 'Reduce', 'Ask') "
            "ORDER BY requestShipDate, purchaseOrderLineId", supplier):
        out.append({"line": line, "po": po, "part": part, "decision": decision, "open": float(open_qty or 0),
                    "keep": float(keep_qty or 0), "unit": float(unit or 0), "value": float(open_value or 0),
                    "unneeded": float(unneeded or 0), "switchTo": switch_to or "", "switchQty": float(switch_qty or 0),
                    "shipBy": (to_day(ship_by).isoformat() if to_day(ship_by) else None), "reason": reason or ""})
    return json.dumps(out)
}

ClassMethod SupplierCase(supplier As %String) As %String [ Language = python ]
{
    import iris, json
    from collections import defaultdict
    from datetime import date

    lookup = iris.cls("OpenOrders.Util.Lookup")
    today = date.fromisoformat(iris.cls("OpenOrders.Util.Dates")._GetParameter("ASOF"))
    horizon = date.fromisoformat(iris.cls("OpenOrders.Buying.Projection")._GetParameter("HORIZON"))
    lines = json.loads(iris.cls("OpenOrders.Buying.CallOptions").SupplierLines(supplier))
    for l in lines:
        l["shipBy"] = date.fromisoformat(l["shipBy"]) if l["shipBy"] else None
    if not lines:
        return json.dumps({"nothing": True})
    name = lookup.SupplierName(supplier)
    short = lambda p: lookup.ProductName(p).split(" (")[0]
    money = lambda v: f"${int(v + 0.5):,}"
    units = lambda v: f"{v:,.0f}"
    when = lambda d: f"{d:%a} {d.day} {d:%b}"
    end = f"{horizon.day} {horizon:%b}"

    by = defaultdict(list)
    for l in lines:
        by[l["decision"]].append(l)
    sw, st, re, ask = by["Switch"], by["Stop"], by["Reduce"], by["Ask"]
    stop_value = sum(l["value"] for l in st)
    cut_value = sum(l["unneeded"] for l in re)
    ask_unneeded = sum(l["unneeded"] for l in ask)
    switch_unneeded = sum(l["unneeded"] for l in sw)
    covers = defaultdict(float)
    for l in sw:
        covers[l["switchTo"]] += l["switchQty"]
    cover_text = " and ".join(f"{units(q)} {short(p)}" for p, q in sorted(covers.items()))
    changing = [l for l in sw + st + re if l["shipBy"]]
    first = max(today, min(l["shipBy"] for l in changing)) if changing else today
    days_left = (first - today).days
    notice = json.loads(iris.cls("OpenOrders.Buying.Notice").Rule())["suppliers"].get(supplier, {}).get("needs")

    def plural(n, word):
        return f"{n} {word}{'' if n == 1 else 's'}"

    parts = []
    if sw:
        parts.append(f"switch {plural(len(sw), 'line')} to {cover_text}")
    if st:
        parts.append(f"stop {plural(len(st), 'line')} ({money(stop_value)})")
    if re:
        parts.append(f"cut {plural(len(re), 'line')} ({money(cut_value)})")
    full = ", ".join(parts)

    options = []
    if sw or st or re:
        options.append({
            "optionNumber": "A", "optionName": "Agreed in full", "recommended": 1,
            "description": f"{name} agrees to {full}.",
            "costImpact": 0, "timeImpact": days_left, "feasibility": 1 if days_left >= 0 else 0,
            "supportingData": (f"Covers {cover_text} for the January shortage. " if sw else "")
                              + f"Frees {money(stop_value + cut_value + switch_unneeded)} of orders nobody uses by {end}."
                              + (f" {plural(len(ask), 'line')} to ask about stay as they are." if ask else ""),
            "action": "all"})
    if sw and (st or re):
        options.append({
            "optionNumber": "B", "optionName": "Switches only", "recommended": 0,
            "description": f"{name} makes the short parts instead ({cover_text}) but will not cancel the rest.",
            "costImpact": round(stop_value + cut_value, 2), "timeImpact": days_left,
            "feasibility": 1 if days_left >= 0 else 0,
            "supportingData": f"The shortage is covered; {money(stop_value + cut_value)} stays on order "
                              f"and is not used by {end}.",
            "action": "switches"})
    options.append({
        "optionNumber": "C" if len(options) == 2 else chr(ord("A") + len(options)), "optionName": "No change",
        "recommended": 0 if options else 1,
        "description": f"{name} will not change the orders.",
        "costImpact": round(stop_value + cut_value + switch_unneeded, 2), "timeImpact": 0,
        "feasibility": 1,
        "supportingData": (f"{cover_text} stay short in January. " if sw else "")
                          + f"{money(stop_value + cut_value + switch_unneeded)} is bought and not used by {end}.",
        "action": "none"})

    owner = name + ("'" if name.endswith("s") else "'s")
    root = (f"Of {owner} open purchase order lines, {plural(len(sw) + len(st) + len(re), 'line')} order parts that "
            f"no store order or forecast uses by {end}"
            + (f", while {' and '.join(short(p) for p in sorted(covers))} run short in January" if sw else "")
            + ". " + (f"{plural(len(ask), 'line')} are already shipped in part or due, so they are only asked about. " if ask else "")
            + (f"{name} needs {notice} days' notice to deliver on time." if notice else ""))
    impact = (f"{money(stop_value + cut_value + switch_unneeded)} is on order with {name} and not used by {end}."
              + (f" Switching covers {cover_text}." if sw else "")
              + f" The first line to change is due to ship {when(first)}" + (" (today)." if days_left == 0 else "."))
    counts = ", ".join(x for x in [f"switch {len(sw)}" if sw else "", f"stop {len(st)}" if st else "",
                                   f"cut {len(re)}" if re else ""] if x)
    recommendation = next(t for t in (f"Call {name} by {when(first)}: {full}.", f"Call {name} by {when(first)}: {counts}.",
                                      f"Call {name} by {when(first)}.") if len(t) <= 128)
    message = "\n".join([root, "", impact, ""]
                        + [f"{o['optionNumber']}{' (recommended)' if o['recommended'] else ''}: {o['optionName']}. "
                           f"{o['description']} {o['supportingData']}" for o in options]
                        + ["", "Answer on the Open Orders Calls page, or with SCO's completeissueworkflow API."])
    return json.dumps({"kind": "supplier", "supplier": supplier, "severity": 1 if sw else 2 if stop_value >= 20000 else 3,
            "urgency": 1 if days_left <= 3 else 2 if days_left <= 10 else 3,
            "rootCause": root, "impact": impact, "recommendation": recommendation,
            "supporting": f"lines: switch {len(sw)}, stop {len(st)}, cut {len(re)}, ask {len(ask)}",
            "options": options,
            "task": {"subject": f"Call {name}: how did it end?", "message": message,
                     "actions": ",".join(o["optionNumber"] for o in options)}})
}

ClassMethod SubstituteCase(part As %String, sub As %String) As %String [ Language = python ]
{
    import iris, json
    from datetime import date, timedelta

    lookup = iris.cls("OpenOrders.Util.Lookup")
    today = date.fromisoformat(iris.cls("OpenOrders.Util.Dates")._GetParameter("ASOF"))
    short = lambda p: lookup.ProductName(p).split(" (")[0]

    def to_day(v):
        text = str(v)
        return date(1840, 12, 31) + timedelta(days=int(text)) if text.isdigit() else date.fromisoformat(text[:10])

    rows = list(iris.sql.exec(
        "SELECT MIN(swapDay), MAX(swapDay), COUNT(DISTINCT basketId), SUM(partUnits), SUM(substituteUnits), "
        "SUM(savedValue) FROM OpenOrders_Data.Substitution WHERE productId = ? AND substituteId = ?", part, sub))
    if not rows or rows[0][0] in (None, ""):
        return json.dumps({"nothing": True})
    first, last, baskets, covered, used, saved = rows[0]
    first, last, covered, used, saved = to_day(first), to_day(last), float(covered), float(used), float(saved or 0)
    span = f"{first.day} {first:%b} to {last.day} {last:%b}"
    a, b = short(sub), short(part)
    options = [
        {"optionNumber": "A", "optionName": "Use the substitute", "recommended": 1,
         "description": f"Put {a} in place of {b} in {int(baskets)} basket{'s' if int(baskets) != 1 else ''}, {span}.",
         "costImpact": 0, "timeImpact": (first - today).days, "feasibility": 1,
         "supportingData": f"Covers {covered:,.0f} {b} with {used:,.0f} {a} that would otherwise be written off "
                           f"(${int(saved + 0.5):,}).", "action": "use"},
        {"optionNumber": "B", "optionName": "Do not use it", "recommended": 0,
         "description": f"Keep {b} only; {a} is not used in its place.",
         "costImpact": round(saved, 2), "timeImpact": (first - today).days, "feasibility": 1,
         "supportingData": f"{covered:,.0f} more {b} are short, and ${int(saved + 0.5):,} of {a} is written off unused.",
         "action": "drop"}]
    root = (f"{b} runs short in the baskets that can take {a} instead, while {a} stock expires before it is used.")
    impact = f"Using {a} covers {covered:,.0f} {b}, {span}, from stock that is otherwise written off."
    message = "\n".join([root, "", impact, ""]
                        + [f"{o['optionNumber']}{' (recommended)' if o['recommended'] else ''}: {o['optionName']}. "
                           f"{o['description']} {o['supportingData']}" for o in options]
                        + ["", "Answer on the Open Orders Calls page, or with SCO's completeissueworkflow API."])
    return json.dumps({"kind": "substitute", "part": part, "substitute": sub, "severity": 1,
            "urgency": 1 if (first - today).days <= 3 else 2 if (first - today).days <= 10 else 3,
            "rootCause": root, "impact": impact, "recommendation": f"Use {a} for {b}, {span}.",
            "supporting": f"baskets {int(baskets)}, covered {covered:.0f}, substitute used {used:.0f}",
            "options": options,
            "task": {"subject": f"Use {a} for {b}?", "message": message, "actions": "A,B"}})
}

/// Writes the analysis into SCO's analysis record of this run (context.analysis) and its scenarios.
/// Returns 1 when there is a decision to ask for, 0 when the review no longer calls for this Issue.
ClassMethod Fill(context As SC.Core.BP.IssueContext, Output case As %DynamicObject) As %Boolean
{
    // request.issueId (and so context.issueId) is the Issue's row ID; the options go by its uid.
    set issue = context.issue
    set a = context.analysis
    // A run queued just before the call was answered starts after SCO closed it: it records nothing to
    // decide and leaves the Issue as it is, rather than putting it back into the workflow.
    if $isobject(issue) && (issue.status = "closed") {
        set a.rootCauseAnalysis = "Closed before this analysis ran."
        set a.recommendation = "Nothing to decide."
        return 0
    }
    // A review rewrites its tables line by line: wait for one running now to finish, as the pages do, so
    // the options are never priced from a half-written review. A run that times out fails, and the next
    // review asks SCO for a new one.
    if '##class(OpenOrders.Buying.Desk).BeginRead(120) {
        throw ##class(%Exception.General).%New("Busy", , , "the purchase order review did not finish within two minutes")
    }
    try {
        set case = {}.%FromJSON(..Analyse($select($isobject(issue): issue.uid, 1: context.issueId)))
    } catch ex {
        do ##class(OpenOrders.Buying.Desk).EndRead()
        throw ex
    }
    do ##class(OpenOrders.Buying.Desk).EndRead()
    if case.nothing {
        set a.rootCauseAnalysis = "The latest purchase order review no longer calls for this."
        set a.recommendation = "Nothing to decide."
        return 0
    }
    set a.severity = case.severity, a.urgency = case.urgency
    set a.rootCauseAnalysis = $extract(case.rootCause, 1, 512)
    set a.impactAnalysis = $extract(case.impact, 1, 512)
    set a.recommendation = $extract(case.recommendation, 1, 128)
    set a.supportingData = $extract(case.supporting, 1, 512)
    set iter = case.options.%GetIterator()
    while iter.%GetNext(, .o) {
        $$$ThrowOnError(context.createNewScenario())
        set s = context.newScenario
        set s.optionNumber = o.optionNumber, s.optionName = $extract(o.optionName, 1, 64)
        set s.description = $extract(o.description, 1, 512), s.supportingData = $extract(o.supportingData, 1, 512)
        set s.costImpact = o.costImpact, s.timeImpact = o.timeImpact
        set s.feasibility = o.feasibility, s.recommended = o.recommended
        $$$ThrowOnError(context.addScenarioToAnalysis())
    }
    return 1
}

/// Carries out the option the buyer picked and records it. Returns a one-line outcome.
/// <var>case</var> is the analysis the options were offered from, as JSON, so what is carried out
/// is what the buyer saw, even if a later review moved the numbers.
ClassMethod Apply(issueUid As %String, option As %String, decidedBy As %String, comment As %String, case As %String) As %String [ Language = python ]
{
    import iris, json
    from datetime import date, datetime, timezone

    sco = iris.cls("OpenOrders.Util.SCO")
    me = iris.cls("OpenOrders.Buying.CallOptions")
    case = json.loads(case or "{}")
    # The Calls page records who picked the option, and their note, before it asks SCO to complete the
    # workflow task (SCO's API completes it without a user). An answer from the Workflow inbox carries its user.
    asked = iris.gref("^OpenOrders.Decision")
    if asked[issueUid, "option"] == option:
        decidedBy = asked[issueUid, "user"] or decidedBy
        comment = asked[issueUid, "comment"] or comment
    asked.kill([issueUid])
    chosen = next((o for o in case.get("options", []) if o["optionNumber"] == option), None)
    if chosen is None:
        raise ValueError(f"{issueUid}: option {option!r} was not offered")
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    base = {"issueUid": issueUid, "optionNumber": option, "optionName": chosen["optionName"],
            "decidedBy": decidedBy or "", "decidedAt": now, "comment": (comment or "")[:512]}

    def record(obj_type="", obj_id="", field="", before="", after="", reason=""):
        iris.sql.exec("INSERT INTO OpenOrders_Data.CallChange (issueUid, optionNumber, optionName, decidedBy, decidedAt, "
                      "comment, objectType, objectId, field, \"before\", \"after\", reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                      base["issueUid"], option, base["optionName"], base["decidedBy"], now, base["comment"],
                      obj_type, obj_id, field, str(before)[:200], str(after)[:200], reason[:500])

    def call(method, path, body=None):
        r = json.loads(sco.CallJSON(method, "scdata", path, json.dumps(body) if body is not None else ""))
        if int(r["status"]) not in (200, 201):
            raise RuntimeError(f"SCO refused {method} {path}: {r}")
        return r["body"]

    def put_line(uid, changes, reason):
        line = call("GET", f"/purchaseorderlines/{uid}")
        before = {k: line.get(k) for k in changes}
        for k in ("ID", "lastUpdatedTime", "recordCreatedTime"):
            line.pop(k, None)
        line.update(changes)
        call("PUT", f"/purchaseorderlines/{uid}", line)
        for k, v in changes.items():
            record("PurchaseOrderLine", uid, k, before.get(k), v, reason)
        lines_changed[uid] = reason

    action, done, lines_changed = chosen.get("action"), [], {}
    if case.get("kind") == "supplier" and action in ("all", "switches"):
        for l in json.loads(me.SupplierLines(case["supplier"])):
            if l["decision"] == "Switch":
                put_line(l["line"], {"productId": l["switchTo"], "quantity": round(l["switchQty"], 4)},
                         f"Switch: {l['reason']}")
                done.append("switch")
            elif action == "all" and l["decision"] == "Stop":
                put_line(l["line"], {"status": "CANCELLED"}, f"Stop: {l['reason']}")
                done.append("stop")
            elif action == "all" and l["decision"] == "Reduce":
                put_line(l["line"], {"quantity": round(l["keep"], 4), "value": round(l["keep"] * l["unit"], 2)},
                         f"Cut: {l['reason']}")
                done.append("cut")
    elif case.get("kind") == "substitute" and action == "drop":
        today = iris.cls("OpenOrders.Util.Dates")._GetParameter("ASOF")
        for (uid,) in list(iris.sql.exec("SELECT %EXACT(uid) FROM SC_Data.BOM WHERE isAlternate = 1 AND itemId = ? "
                                         "AND substituteFor = ?", case["substitute"], case["part"])):
            bom = call("GET", f"/boms/{uid}")
            before = bom.get("effectiveEndDate")
            for k in ("ID", "lastUpdatedTime", "recordCreatedTime"):
                bom.pop(k, None)
            bom["effectiveEndDate"] = today
            call("PUT", f"/boms/{uid}", bom)
            record("BOM", uid, "effectiveEndDate", before or "", today, "The buyer turned the substitute down.")
            done.append("bom")
    if not done:
        record(reason="Decision recorded; nothing in SCO to change.")
    # The supplier is told in UBL: one OrderChange or OrderCancellation per purchase order, sent by the
    # process once SCO has closed the call. A document that cannot be written leaves the decision standing.
    sent = ""
    if lines_changed:
        try:
            sent = iris.cls("OpenOrders.UBL.Outbound").Prepare(json.dumps({
                "issueUid": issueUid, "lines": lines_changed,
                "note": f"{chosen['optionName']}: {base['comment']}" if base["comment"] else chosen["optionName"]}))
        except Exception as e:
            iris.cls("%SYS.System").WriteToConsoleLog(f"Open Orders: UBL documents for {issueUid} not prepared: {e}", 0, 1)
    counts = {k: done.count(k) for k in dict.fromkeys(done)}
    summary = ", ".join(f"{n} {k}{'es' if k == 'switch' and n != 1 else 's' if n != 1 else ''}" for k, n in counts.items())
    docs = len([x for x in sent.split(",") if x])
    return (f"{option}. {chosen['optionName']}" + (f": {summary} written to SCO." if summary else ": nothing in SCO to change.")
            + (f" {docs} UBL document{'s' if docs != 1 else ''} for the supplier." if docs else ""))
}

/// Every call (BUY- Issue) with SCO's latest analysis of it (root cause, impact, recommendation and the
/// priced options, read back from SCO's IssueAnalysis and ActionScenarios) and the decision taken on it,
/// with every change it made in SCO. A JSON list for GET /calls.
ClassMethod Calls() As %String [ Language = python ]
{
    import iris, json

    prefix = iris.cls("OpenOrders.Buying.Calls")._GetParameter("PREFIX")
    process = iris.cls("OpenOrders.Buying.Calls")._GetParameter("PROCESS")
    out = []
    issues = list(iris.sql.exec(
        "SELECT ID, %EXACT(uid), description, status, severity, urgency, impactedObjectType, %EXACT(impactedObjectId), "
        "resolutionNote, resolutionType FROM SC_Data.Issue WHERE uid %STARTSWITH ? ORDER BY uid", prefix))
    for iid, uid, desc, status, sev, urg, otype, oid, note, rtype in issues:
        call = {"uid": uid, "description": desc, "status": status, "severity": int(sev or 0), "urgency": int(urg or 0),
                "impactedObjectType": otype, "impactedObjectId": oid, "resolutionNote": note or "",
                "resolutionType": rtype or "", "analysis": None, "decision": None}
        runs = list(iris.sql.exec("SELECT TOP 1 ID FROM SC_Core_Data_Internal.IssueAnalysis WHERE issueId = ? "
                                  "AND processName = ? ORDER BY runSequence DESC", iid, process))
        if runs:
            a = iris.cls("SC.Core.Data.Internal.IssueAnalysis")._OpenId(runs[0][0])
            options = []
            for k in range(1, a.scenarios.Count() + 1):
                o = a.scenarios.GetAt(k)
                options.append({"optionNumber": o.optionNumber, "optionName": o.optionName, "description": o.description,
                                "supportingData": o.supportingData, "costImpact": float(o.costImpact or 0),
                                "timeImpact": float(o.timeImpact or 0), "feasibility": int(o.feasibility or 0),
                                "recommended": int(o.recommended or 0) == 1})
            options.sort(key=lambda o: o["optionNumber"])
            call["analysis"] = {"run": int(a.runSequence or 0), "status": a.status, "rootCause": a.rootCauseAnalysis,
                                "impact": a.impactAnalysis, "recommendation": a.recommendation,
                                "workflowTask": a.workflowId or "", "options": options}
        changes = list(iris.sql.exec(
            "SELECT optionNumber, optionName, decidedBy, decidedAt, comment, objectType, %EXACT(objectId), field, "
            "\"before\", \"after\", reason, revertedAt FROM OpenOrders_Data.CallChange WHERE issueUid = ? ORDER BY ID", uid))
        if changes:
            last = changes[-1]
            same = [c for c in changes if c[3] == last[3]]          # the latest decision's rows
            call["decision"] = {
                "option": last[0], "optionName": last[1], "by": last[2] or "", "at": str(last[3]), "comment": last[4] or "",
                "reverted": bool(last[11]),
                "changes": [{"objectType": c[5], "objectId": c[6], "field": c[7], "before": c[8], "after": c[9],
                             "reason": c[10]} for c in same if c[5]]}
        out.append(call)
    return json.dumps(out)
}

/// Puts back every field a decision changed (newest first) and marks it reverted. Used by the demo
/// reset (only decisions taken at least <var>minutes</var> ago) and by Undo (only <var>issueUid</var>'s).
/// Returns how many fields it restored.
ClassMethod Revert(minutes As %Integer = 0, issueUid As %String = "") As %Integer [ Language = python ]
{
    import iris, json
    from datetime import datetime, timezone

    sco = iris.cls("OpenOrders.Util.SCO")
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    rows = list(iris.sql.exec("SELECT ID, objectType, %EXACT(objectId), field, \"before\" FROM OpenOrders_Data.CallChange "
                              "WHERE revertedAt IS NULL AND objectType IS NOT NULL AND objectType <> '' "
                              "AND decidedAt <= DATEADD('mi', ?, GETUTCDATE()) AND (? = '' OR issueUid = ?) ORDER BY ID DESC",
                              -int(minutes), issueUid, issueUid))
    path = {"PurchaseOrderLine": "/purchaseorderlines/", "BOM": "/boms/", "PurchaseOrder": "/purchaseorders/",
            "SupplyShipment": "/supplyshipments/", "SupplyShipmentLine": "/supplyshipmentlines/"}
    restored = 0
    for rid, obj_type, obj_id, field, before in rows:
        if field == "(created)":
            # An object a supplier's document created (a shipment, a shipment line) is deleted again.
            gone = json.loads(sco.CallJSON("DELETE", "scdata", path[obj_type] + obj_id, ""))
            if int(gone["status"]) not in (200, 204, 404):
                raise RuntimeError(f"SCO refused DELETE {obj_type} {obj_id}: {gone}")
            iris.sql.exec("UPDATE OpenOrders_Data.CallChange SET revertedAt = ? WHERE ID = ?", now, rid)
            restored += 1
            continue
        got = json.loads(sco.CallJSON("GET", "scdata", path[obj_type] + obj_id, ""))
        if int(got["status"]) != 200:
            raise RuntimeError(f"SCO refused GET {obj_type} {obj_id}: {got}")
        obj = got["body"]
        for k in ("ID", "lastUpdatedTime", "recordCreatedTime"):
            obj.pop(k, None)
        value = before if before not in (None, "", "None") else None
        if field in ("quantity", "value", "quantityShipped") and value is not None:
            value = float(value)
        obj[field] = value
        put = json.loads(sco.CallJSON("PUT", "scdata", path[obj_type] + obj_id, json.dumps(obj)))
        if int(put["status"]) not in (200, 201):
            raise RuntimeError(f"SCO refused PUT {obj_type} {obj_id}: {put}")
        iris.sql.exec("UPDATE OpenOrders_Data.CallChange SET revertedAt = ? WHERE ID = ?", now, rid)
        restored += 1
    # Suppliers' documents whose changes are all put back are marked so.
    if restored:
        for (key,) in list(iris.sql.exec("SELECT DISTINCT %EXACT(issueUid) FROM OpenOrders_Data.CallChange "
                                         "WHERE issueUid %STARTSWITH 'UBL-IN-' AND revertedAt = ?", now)):
            open_rows = list(iris.sql.exec("SELECT COUNT(*) FROM OpenOrders_Data.CallChange WHERE issueUid = ? "
                                           "AND revertedAt IS NULL", key))[0][0]
            mid = int(key[len("UBL-IN-"):])
            state = list(iris.sql.exec("SELECT status FROM OpenOrders_Data.UBLMessage WHERE ID = ?", mid))
            if not open_rows and state and state[0][0] == "applied":
                iris.sql.exec("UPDATE OpenOrders_Data.UBLMessage SET status = 'reverted' WHERE ID = ?", mid)
    return restored
}

/// Undoes the decision taken on a call: puts back every field it changed in SCO, opens the Issue
/// again through SCO's Issue API and reviews again, so SCO prices the call's options afresh.
/// Returns how many fields it restored.
ClassMethod Undo(issueUid As %String) As %Integer [ Language = python ]
{
    import iris, json

    sco = iris.cls("OpenOrders.Util.SCO")
    me = iris.cls("OpenOrders.Buying.CallOptions")
    decided = list(iris.sql.exec("SELECT COUNT(*) FROM OpenOrders_Data.CallChange WHERE issueUid = ? AND revertedAt IS NULL", issueUid))
    if not decided[0][0]:
        raise ValueError(f"{issueUid}: no decision to undo")
    lines = {uid: reason for uid, reason in iris.sql.exec(
        "SELECT %EXACT(objectId), reason FROM OpenOrders_Data.CallChange WHERE issueUid = ? AND revertedAt IS NULL "
        "AND objectType = 'PurchaseOrderLine'", issueUid)}
    restored = me.Revert(0, issueUid)
    # The supplier gets the lines back as they were, as a UBL OrderChange per purchase order.
    if lines:
        try:
            outbound = iris.cls("OpenOrders.UBL.Outbound")
            outbound.Prepare(json.dumps({"issueUid": issueUid, "note": "Undo: the order lines as they were before the call.",
                                         "lines": {uid: "Back as before the call." for uid in lines}}))
            outbound.SendQueued(issueUid)
        except Exception as e:
            iris.cls("%SYS.System").WriteToConsoleLog(f"Open Orders: UBL documents for the undo of {issueUid} not sent: {e}", 0, 1)
    from datetime import datetime, timezone
    # The decision's rows that changed nothing in SCO are marked undone too.
    for (rid,) in list(iris.sql.exec("SELECT ID FROM OpenOrders_Data.CallChange WHERE issueUid = ? AND revertedAt IS NULL", issueUid)):
        iris.sql.exec("UPDATE OpenOrders_Data.CallChange SET revertedAt = ? WHERE ID = ?",
                      datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"), rid)
    got = json.loads(sco.CallJSON("GET", "scdata", f"/issues/{issueUid}", ""))
    if int(got["status"]) != 200:
        raise RuntimeError(f"SCO refused GET /issues/{issueUid}: {got}")
    issue = got["body"]
    if issue.get("status") == "closed":
        issue.update({"status": "open", "resolutionNote": "", "resolutionType": ""})
        for k in ("ID", "closeTime", "resolutionUser", "lastUpdatedTime", "recordCreatedTime", "latestAnalysis"):
            issue.pop(k, None)
        put = json.loads(sco.CallJSON("PUT", "scdata", f"/issues/{issueUid}", json.dumps(issue)))
        if int(put["status"]) not in (200, 201):
            raise RuntimeError(f"SCO refused PUT /issues/{issueUid}: {put}")
    iris.cls("OpenOrders.Buying.Desk").Refresh(120)
    # The run that carried out the decision may still be finishing; SCO then refuses a new one for a
    # moment, so ask again for up to half a minute.
    import time
    process = iris.cls("OpenOrders.Buying.Calls")._GetParameter("PROCESS")
    for _ in range(15):
        state = list(iris.sql.exec("SELECT status FROM SC_Data.Issue WHERE uid = ?", issueUid))
        if not state or state[0][0] != "open":
            break
        pending = list(iris.sql.exec(
            "SELECT TOP 1 a.status FROM SC_Core_Data_Internal.IssueAnalysis a JOIN SC_Data.Issue i ON i.ID = a.issueId "
            "WHERE i.uid = ? ORDER BY a.runSequence DESC", issueUid))
        if pending and pending[0][0] in ("created", "in progress", "running custom bp", "workflow"):
            break
        resp = json.loads(sco.CallJSON("POST", "scbi", f"/runissueanalysis/{issueUid}", json.dumps({"processName": process})))
        if int(resp["status"]) in (200, 201):
            break
        time.sleep(2)
    return restored
}

/// SCO closes the Issue once the process reports the answer carried out. Now and then its close
/// writes its own text ("Issue closed through workflow ui with option B") over the note the person
/// gave with the answer. The note is kept with the answer's changes, so it is written back here.
ClassMethod KeepNote(issueId As %String)
{
    set issue = ##class(SC.Data.Issue).%OpenId(issueId, 0)
    quit:'$isobject(issue)
    set uid = issue.uid, note = ""
    &sql(SELECT TOP 1 comment INTO :note FROM OpenOrders_Data.CallChange WHERE issueUid = :uid ORDER BY ID DESC)
    quit:(SQLCODE'=0)||(note="")||(issue.resolutionNote=note)
    do ##class(OpenOrders.Util.SCO).Call("PATCH", "scdata", "/issues/"_uid, {"resolutionNote": (note)})
}

}
