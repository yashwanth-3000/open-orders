/// The buyer's call sheet for the week, on paper: a PDF put together from sections the reader picks
/// and orders (Community Idea DPI-I-282, "organize widgets on a list, then print this view in a PDF
/// file").
///
/// <ul>
/// <li><b>summary</b>: the review headline: value still to come on open purchase orders, how much of
/// it is not needed by the horizon, and the lines and value for each decision.</li>
/// <li><b>calls</b>: one sheet per supplier call (the SCO Issues BUY-SUPPLIER-, with their status),
/// listing that supplier's lines to switch, stop, reduce or ask about, each with a box to tick.</li>
/// <li><b>shortages</b>: the parts that run short, what substitutes and switches cover, and the
/// last day to order from each supplier if a switch falls through.</li>
/// <li><b>notice</b>: the notice each supplier needs and its on-time rate by days of notice.</li>
/// <li><b>dock</b>: deliveries that would wait on a damp dock, and the hour to receive them from.</li>
/// </ul>
/// Everything comes from the same data as GET /po-review, GET /suppliers, GET /humidity and SCO's
/// Issues.
Class OpenOrders.Buying.Sheet
{

Parameter SECTIONS = "summary,calls,shortages,notice,dock";

Parameter FONTDIR = "/usr/share/fonts/truetype/dejavu/";

/// Returns the PDF as bytes. <var>sections</var> is a comma-separated list from SECTIONS, in the
/// order they should print.
ClassMethod Build(sections As %String) As %String [ Language = python ]
{
    import iris, json, os
    from datetime import date, datetime, timezone
    from decimal import Decimal, ROUND_HALF_UP
    from fpdf import FPDF, FontFace

    r = json.loads(iris.cls("OpenOrders.Buying.Report").Build("", ""))
    n = json.loads(iris.cls("OpenOrders.Buying.Report").Suppliers())
    s = r["summary"]
    lines = r["lines"]
    as_of = date.fromisoformat(r["asOf"])
    horizon = date.fromisoformat(r["horizon"])
    D = date.fromisoformat

    def day(v, weekday=True):
        if not v:
            return "-"
        d = D(str(v)[:10])
        return (f"{d:%a} " if weekday else "") + f"{d.day} {d:%b}" + (f" {d.year}" if abs((d - as_of).days) > 180 else "")
    hour = lambda v: f"{day(v)} {str(v)[11:16]}" if v else "-"
    # Halves round away from zero, as on the web page ($90,142.50 is $90,143 on both).
    rnd = lambda v, digits=0: Decimal(v).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    num = lambda v, digits=0: "-" if v is None else f"{rnd(v, digits):,.{digits}f}"
    usd = lambda v: "-" if v is None else ("-$" if v < 0 else "$") + f"{rnd(abs(v)):,.0f}"
    short_id = lambda uid: str(uid)[:8]
    line_no = lambda l: f"{short_id(l['purchaseOrderId'])} / {l['purchaseOrderLineId'][len(l['purchaseOrderId']) + 1:]}"
    short_name = lambda name: str(name or "").split(" (")[0]
    part_name = {p["productId"]: p["name"] for p in r["parts"]}
    till = f"{horizon.day} {horizon:%b}"
    first_section = sections.split(",")[0]

    # The order a buyer works through them, the colours of the web page and IRIS BI dashboard,
    # and what each decision means.
    DECISIONS = ["Stop", "Switch", "Reduce", "Ask", "Keep"]
    COLOUR = {"Keep": (0, 158, 115), "Reduce": (230, 159, 0), "Switch": (0, 114, 178), "Stop": (204, 51, 17),
              "Ask": (140, 140, 140)}
    MEANING = {
        "Stop": f"None of it is used by {till}: cancel the line.",
        "Switch": "Not needed, but a part that runs short can be ordered on the line instead.",
        "Reduce": "Only part of it is used: cut the line to that.",
        "Ask": "Not all used, but the line can no longer simply be changed: ask the supplier.",
        "Keep": "Every unit still to come is used.",
    }

    def action(l):
        if l["decision"] == "Keep":
            return f"Keep all {num(l['openQty'])}"
        if l["decision"] == "Reduce":
            return f"Cut to {num(l['keepQty'])} of {num(l['openQty'])}"
        if l["decision"] == "Stop":
            return f"Cancel {num(l['openQty'])} {short_name(l['name'])}"
        if l["decision"] == "Switch":
            return f"Order {num(l['switchQty'])} {short_name(l['switchName'])} instead"
        return f"Ask to hold {num(l['openQty'] - (l['usedQty'] or 0))}"

    INK, MUTED, RULE, PAPER = (30, 30, 30), (105, 105, 105), (200, 200, 200), (244, 244, 241)
    BAD = (183, 28, 28)

    class Sheet(FPDF):
        running, running_from = "", 0        # a supplier call carried over to the next page

        def header(self):
            if self.running and self.page_no() > self.running_from:
                self.set_font(BODY, size=7.5)
                self.set_text_color(*MUTED)
                self.cell(0, 5, f"{self.running}, continued", new_x="LMARGIN", new_y="NEXT")
                self.ln(1)

        def footer(self):
            self.set_y(-12)
            self.set_font(BODY, size=7.5)
            self.set_text_color(*MUTED)
            self.cell(0, 5, f"Open Orders buyer's call sheet  |  data as of {as_of.day} {as_of:%b %Y}  |  printed "
                            f"{datetime.now(timezone.utc).day} {datetime.now(timezone.utc):%b %Y %H:%M} UTC", align="L")
            self.cell(0, 5, f"Page {self.page_no()} of {{nb}}", align="R")

    pdf = Sheet(orientation="P", unit="mm", format="A4")
    pdf.set_margins(14, 14, 14)
    pdf.set_auto_page_break(True, margin=16)
    pdf.set_title(f"Buyer's call sheet as of {as_of.day} {as_of:%b %Y}")
    font_dir = iris.cls("OpenOrders.Buying.Sheet")._GetParameter("FONTDIR")
    if os.path.exists(font_dir + "DejaVuSans.ttf"):
        pdf.add_font("Body", "", font_dir + "DejaVuSans.ttf")
        pdf.add_font("Body", "B", font_dir + "DejaVuSans-Bold.ttf")
        pdf.add_font("Narrow", "", font_dir + "DejaVuSansCondensed.ttf")
        pdf.add_font("Narrow", "B", font_dir + "DejaVuSansCondensed-Bold.ttf")
        BODY, NARROW, BOX, TICKED = "Body", "Narrow", "\u2610", "\u2611"
    else:
        # Without a Unicode font the core fonts only cover Latin-1.
        BODY, NARROW, BOX, TICKED = "helvetica", "helvetica", "[ ]", "[x]"
    head_style = FontFace(family=NARROW, emphasis="BOLD", color=INK, fill_color=PAPER, size_pt=8)
    bold = FontFace(emphasis="BOLD")
    faint = FontFace(color=MUTED)
    late = FontFace(emphasis="BOLD", color=BAD)
    W = pdf.epw

    def title(text, sub=None):
        if first_section != "summary" and pdf.page_no() == 1 and pdf.get_y() < pdf.t_margin + 1:
            # Without the summary first, the sheet still says on its first page what it is.
            pdf.set_font(BODY, size=8.5)
            pdf.set_text_color(*MUTED)
            pdf.cell(0, 5, f"Open Orders buyer's call sheet, as of {as_of:%A} {as_of.day} {as_of:%B %Y}", new_x="LMARGIN", new_y="NEXT")
            pdf.ln(1)
        pdf.set_font(BODY, "B", 15)
        pdf.set_text_color(*INK)
        pdf.cell(0, 8, text, new_x="LMARGIN", new_y="NEXT")
        if sub:
            pdf.set_font(BODY, size=8.5)
            pdf.set_text_color(*MUTED)
            pdf.multi_cell(0, 4.4, sub, align="L", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(3)

    def heading(text, room=40):
        # Keep a heading with at least the first rows under it.
        if pdf.get_y() > pdf.h - pdf.b_margin - room:
            pdf.add_page()
        pdf.set_font(BODY, "B", 10.5)
        pdf.set_text_color(*INK)
        pdf.cell(0, 6, text, new_x="LMARGIN", new_y="NEXT")
        pdf.set_draw_color(*RULE)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.l_margin + W, pdf.get_y())
        pdf.ln(1.5)

    def note(text):
        pdf.set_font(BODY, size=8)
        pdf.set_text_color(*MUTED)
        pdf.multi_cell(0, 4, text, align="L", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(1)

    def md(text):
        # Text shown as is in a table that uses **bold**.
        text = str(text).replace(pdf.MARKDOWN_ESCAPE_CHARACTER, pdf.MARKDOWN_ESCAPE_CHARACTER * 2)
        for m in pdf.MARKDOWN_MARKERS:
            text = text.replace(m, pdf.MARKDOWN_ESCAPE_CHARACTER + m)
        return text

    def table(widths, head, body, align=None, empty="Nothing here.", markdown=False):
        # A cell is text, or (text, FontFace) to set it apart. With markdown, text is already escaped with md().
        if not body:
            note(empty)
            return
        pdf.set_font(NARROW, size=8)
        pdf.set_text_color(*INK)
        pdf.set_draw_color(*RULE)
        pdf.set_fill_color(255, 255, 255)
        with pdf.table(col_widths=widths, headings_style=head_style, line_height=4.6, borders_layout="HORIZONTAL_LINES",
                       text_align=align or "LEFT", padding=(0.8, 1.2), first_row_as_headings=True,
                       markdown=markdown) as t:
            t.row([md(h) for h in head] if markdown else head)
            for row in body:
                tr = t.row()
                for c in row:
                    if isinstance(c, tuple):
                        tr.cell(str(c[0]), style=c[1])
                    else:
                        tr.cell(str(c))
        pdf.ln(3)

    # SCO's Issues for the buyer, read the same way the review keeps them in step.
    def issues(prefix):
        return [{"uid": uid, "status": st, "note": note_, "description": desc, "severity": int(sev or 0),
                 "urgency": int(urg or 0), "objectId": obj}
                for uid, st, note_, desc, sev, urg, obj in iris.sql.exec(
                    "SELECT %EXACT(uid), status, resolutionNote, description, severity, urgency, %EXACT(impactedObjectId) "
                    "FROM SC_Data.Issue WHERE uid %STARTSWITH ?", prefix)]

    # ---- sections
    def summary():
        open_value = sum(l["openValue"] or 0 for l in lines)
        unneeded = sum(l["unneededValue"] or 0 for l in lines)
        calls = issues("BUY-SUPPLIER-")
        pdf.add_page()
        title(f"Buyer's call sheet, as of {as_of:%A} {as_of.day} {as_of:%B %Y}" if first_section == "summary" else "Summary",
              f"Every open purchase order line checked against what the baskets need up to {till} {horizon.year}. "
              f"{usd(unneeded)} of the value still to come is not needed by then. Stop {num(s['decisions'].get('Stop', 0))} "
              f"lines worth {usd(s['stopValue'])}, and switch {num(s['decisions'].get('Switch', 0))} others to the parts "
              f"that run short. {sum(1 for c in calls if c['status'] != 'closed')} of {len(calls)} supplier calls are open in SCO.")
        tiles = [("Value still to come on open purchase orders", usd(open_value), MUTED),
                 (f"Not needed by {till}", usd(unneeded), COLOUR["Reduce"]),
                 ("To stop", usd(s["stopValue"]), COLOUR["Stop"])]
        tw = (W - 8) / 3
        y = pdf.get_y()
        for i, (label, value, colour) in enumerate(tiles):
            x = pdf.l_margin + i * (tw + 4)
            pdf.set_fill_color(*PAPER)
            pdf.rect(x, y, tw, 24, style="F")
            pdf.set_fill_color(*colour)
            pdf.rect(x, y, 1.4, 24, style="F")
            pdf.set_xy(x + 4, y + 3)
            pdf.set_font(BODY, "B", 20)
            pdf.set_text_color(*INK)
            pdf.cell(tw - 6, 9, value)
            pdf.set_xy(x + 4, y + 13)
            pdf.set_font(BODY, size=8)
            pdf.set_text_color(*MUTED)
            pdf.multi_cell(tw - 6, 3.8, label, align="L")
        pdf.set_y(y + 29)
        heading("Decisions")
        table((22, 16, 26, 118), ["Decision", "Lines", "Open value", "What it means"],
              [[(d, FontFace(emphasis="BOLD", color=COLOUR[d])), num(s["decisions"].get(d, 0)),
                usd(s["valueByDecision"].get(d, 0)), MEANING[d]] for d in DECISIONS] +
              [[("All", bold), (num(len(lines)), bold), (usd(open_value), bold), ""]],
              align=("LEFT", "RIGHT", "RIGHT", "LEFT"))
        heading("In numbers")
        table((140, 42), ["", "Value"], [
            ["Open purchase order lines", num(len(lines))],
            ["Value still to come", usd(open_value)],
            [f"Not needed by {till}", usd(unneeded)],
            ["To stop", usd(s["stopValue"])],
            ["Shortage units left uncovered", num(s["uncoveredUnits"])],
            ["Shortage units on switches that could arrive late", num(s["atRiskUnits"])],
            ["Write-off avoided with substitutes", usd(s["substitutes"]["savedValue"])],
        ], align=("LEFT", "RIGHT"))

    def calls():
        notice = {x["supplierId"]: x for x in n["suppliers"]}
        order = {"Switch": 0, "Stop": 1, "Reduce": 2, "Ask": 3}
        heads = {"Switch": "Switch to a short part", "Stop": "Stop", "Reduce": "Reduce", "Ask": "Ask about"}
        found = sorted(issues("BUY-SUPPLIER-"), key=lambda i: (i["status"] == "closed", i["severity"], i["urgency"], i["uid"]))
        if not found:
            pdf.add_page()
            title("Supplier calls")
            note("No supplier call in SCO: the review finds nothing to change on any open line.")
            return
        for i in found:
            sup = i["objectId"]
            mine = sorted([l for l in lines if l["supplierId"] == sup and l["decision"] != "Keep"],
                          key=lambda l: (order.get(l["decision"], 9), l["requestShipDate"] or "", l["purchaseOrderLineId"]))
            who = mine[0]["supplier"] if mine else notice.get(sup, {}).get("supplier", sup)
            ns = notice.get(sup)
            # A call waiting for the buyer's answer is in SCO's workflow: still open, not done.
            done = i["status"] == "closed"
            pdf.running = ""
            pdf.add_page()
            pdf.running, pdf.running_from = f"Call {who}", pdf.page_no()
            title(f"Call {who}",
                  f"SCO Issue {i['uid']}, {'done' if done else 'open'}, severity {i['severity']}, urgency {i['urgency']}"
                  + (f", note: {i['note']}" if done and i["note"] else "") + ". "
                  + (f"Needs {ns['noticeNeeded']} days' notice; {num(ns['onTimeRate'], 1)}% on time over "
                     f"{num(ns['shipments'])} shipments." if ns and ns["noticeNeeded"] is not None else ""))
            pdf.set_font(BODY, "B", 10)
            pdf.set_text_color(*INK)
            pdf.multi_cell(0, 5, f"{TICKED if done else BOX}  {i['description']}", align="L", new_x="LMARGIN", new_y="NEXT")
            pdf.set_font(BODY, size=8.5)
            pdf.set_text_color(*MUTED)
            pdf.cell(0, 7, "Spoke to ______________________   on ____________   outcome ______________________________",
                     new_x="LMARGIN", new_y="NEXT")
            pdf.ln(2)
            if not mine:
                note("No open line of this supplier needs a change any more.")
                continue
            for d in ("Switch", "Stop", "Reduce", "Ask"):
                group = [l for l in mine if l["decision"] == d]
                if not group:
                    continue
                heading(f"{heads[d]} ({len(group)} lines, {usd(sum(l['openValue'] or 0 for l in group))} still to come)")
                table((7, 22, 33, 12, 16, 19, 73),
                      ["", "Order / line", "Part", "Open qty", "Open value", "Ships", "What to do, and why"],
                      [[BOX, md(line_no(l)), md(l["name"]), num(l["openQty"]), usd(l["openValue"]), day(l["requestShipDate"]),
                        f"**{md(action(l))}**\n{md(why(l))}"] for l in group],
                      align=("CENTER", "LEFT", "LEFT", "RIGHT", "RIGHT", "LEFT", "LEFT"), markdown=True)

    def why(l):
        # A switch's reason opens with the same order the action column already gives.
        if l["decision"] == "Switch" and ". " in l["reason"]:
            return l["reason"].split(". ", 1)[1]
        return l["reason"]

    def shortages():
        pdf.running = ""
        short = [p for p in r["parts"] if (p["shortBeforeSubstitutes"] or 0) > 0]
        pdf.add_page()
        title("Parts that run short",
              f"{len(short)} of {len(r['parts'])} parts run short before {till}, even with every open line kept. Substitutes "
              f"from stock that would be written off cover part of it; lines that are not needed are switched to cover "
              f"the rest ({num(s['uncoveredUnits'])} units left uncovered, {num(s['atRiskUnits'])} on switches at risk "
              f"of arriving late).")
        table((56, 26, 25, 25, 25, 25),
              ["Part", "First short", f"Needed to {till}", "Short as ordered", "Covered by substitutes", "Left for switches"],
              [[p["name"], day(p["firstShort"]), num(p["needed"]), num(p["shortBeforeSubstitutes"]),
                num(p["substitutedUnits"]), num(p["shortUnits"])] for p in short],
              align=("LEFT", "LEFT", "RIGHT", "RIGHT", "RIGHT", "RIGHT"), empty="Nothing runs short.")
        heading("Approved substitutes used")
        note("Baskets that may take another part in place of a short one take it only from lots that would otherwise be "
             "written off unused.")
        table((36, 30, 34, 26, 18, 18, 20),
              ["Basket", "Short part", "Substitute", "Days", "Units covered", "Substitute used", "Write-off avoided"],
              [[x["basket"], x["name"], x["substitute"], f"{day(x['from'], False)} - {day(x['to'], False)}",
                num(x["partUnits"]), num(x["substituteUnits"]), usd(x["savedValue"])] for x in r["substitutes"]],
              align=("LEFT", "LEFT", "LEFT", "LEFT", "RIGHT", "RIGHT", "RIGHT"), empty="No substitute is used.")
        heading("How each shortage week is covered")
        note("Lines that would be stopped are switched to the short part, earliest week first. A line is \"at risk\" if "
             "its supplier, as late as it has been with that much notice, would miss the week.")
        table((56, 26, 25, 25, 25, 25),
              ["Part", "Needed by", "Units short", "Covered by switches", "Of which at risk", "Uncovered"],
              [[part_name.get(t["part"], t["part"]), day(t["neededBy"]), num(t["units"]), num(t["covered"]),
                (num(t["atRisk"]), late) if t["atRisk"] else num(t["atRisk"]),
                (num(t["uncovered"]), late) if t["uncovered"] else num(t["uncovered"])] for t in s["shortages"]],
              align=("LEFT", "LEFT", "RIGHT", "RIGHT", "RIGHT", "RIGHT"), empty="Nothing runs short.")
        heading("Order-by dates", room=90)
        note("If a switch falls through: the last day to place a new order with each supplier, at the notice it needs, "
             "for each shortage week. In brackets: the days of notice. The latest date in each row is in bold. An "
             "order-by day on a day the desk is closed moves to the day before.")
        sups = sorted(n["suppliers"], key=lambda x: (x["noticeNeeded"] if x["noticeNeeded"] is not None else 99, x["supplier"]))
        cw = (W - 56) / max(1, len(sups))
        body = []
        for sh in n["shortages"]:
            latest = max(o["orderBy"] for o in sh["orderBy"]) if sh["orderBy"] else ""
            row = [short_name(sh["name"]), day(sh["neededBy"], False), num(sh["units"])]
            for x in sups:
                o = next((o for o in sh["orderBy"] if o["supplierId"] == x["supplierId"]), None)
                if not o:
                    row.append("-")
                elif o["tooLate"]:
                    row.append((f"{day(o['orderBy'], False)} (too late)", late))
                else:
                    row.append((day(o["orderBy"], False), bold) if o["orderBy"] == latest else day(o["orderBy"], False))
            body.append(row)
        table((30, 14, 12) + (cw,) * len(sups),
              ["Part", "Needed by", "Units"] + [f"{x['supplier']} ({x['noticeNeeded']} d)" for x in sups], body,
              align=("LEFT", "LEFT", "RIGHT") + ("LEFT",) * len(sups), empty="Nothing runs short.")

    def notice():
        rule = n["rule"]
        open_by = {x["supplierId"]: x for x in r["suppliers"]}
        pdf.add_page()
        title("How much notice each supplier needs",
              f"A supplier needs N days of notice when, at N days and at every longer notice, at least "
              f"{num(rule['target'])}% of its shipments came on time. Notice with fewer than {rule['minShipments']} "
              f"shipments is too thin to judge; {rule['cap']} days or more is one group.")
        table((56, 22, 22, 22, 18, 21, 21),
              ["Supplier", "Notice needed", "Shipments", "On time", "Open lines", "Open value", "Not needed"],
              [[x["supplier"], f"{x['noticeNeeded']} days" if x["noticeNeeded"] is not None else "no rule",
                num(x["shipments"]), f"{num(x['onTimeRate'], 1)}%", num(open_by.get(x["supplierId"], {}).get("lines")),
                usd(open_by.get(x["supplierId"], {}).get("openValue")),
                usd(open_by.get(x["supplierId"], {}).get("unneededValue"))] for x in n["suppliers"]],
              align=("LEFT", "RIGHT", "RIGHT", "RIGHT", "RIGHT", "RIGHT", "RIGHT"))
        heading("On-time rate by days of notice given")
        note(f"Bold: the notice the supplier needs. Grey: fewer than {rule['minShipments']} shipments, too few to judge.")
        days = sorted({g["noticeDays"] for x in n["suppliers"] for g in x["byNotice"]})
        cw = (W - 46) / max(1, len(days))
        body = []
        for x in n["suppliers"]:
            got = {g["noticeDays"]: g for g in x["byNotice"]}
            row = [x["supplier"]]
            for d in days:
                g = got.get(d)
                if not g:
                    row.append("-")
                elif g["shipments"] < rule["minShipments"]:
                    row.append((f"{num(g['onTimeRate'])}%", faint))
                elif d == x["noticeNeeded"]:
                    row.append((f"{num(g['onTimeRate'])}%", bold))
                else:
                    row.append(f"{num(g['onTimeRate'])}%")
            body.append(row)
        table((46,) + (cw,) * len(days),
              ["Supplier"] + [f"{d}{'+' if d >= rule['cap'] else ''} d" for d in days], body,
              align=("LEFT",) + ("RIGHT",) * len(days))

    def dock():
        h = json.loads(iris.cls("OpenOrders.Humidity.Report").Build("LOC-WARE-001"))
        risk = [x for x in h.get("deliveries", []) if x.get("atRisk")]
        d = h.get("dock") or {}
        pdf.add_page()
        title("Deliveries at risk on the damp dock",
              f"{d.get('name') or 'Receiving dock'}, kept at {num(d.get('tempC'))} \u00b0C. Forecast {hour(h.get('from'))} to "
              f"{hour(h.get('to'))}; source: {h.get('source') or 'none yet'}. {h.get('rule', '')}. "
              f"{len(risk)} of {len(h.get('deliveries', []))} deliveries due in the window are at risk.")
        table((7, 22, 32, 14, 62, 14, 19, 12),
              ["", "Due", "Supplier", "Dock peak", "Parts over their limit", "Units at risk", "Receive from", "SCO Issue"],
              [[BOX, hour(x["eta"]), f"{x['supplier']}\n{short_id(x['shipmentId'])}", f"{num(x['dockHumidity'])}%",
                "\n".join(f"{l['name']} ({num(l['quantity'])}, limit {l['maxHumidity']}%): {l['effect']}"
                          for l in x["load"] if l.get("aboveLimit")),
                num(x["unitsAtRisk"]), hour(x["safeFrom"]) if x.get("safeFrom") else "No safe hour in the forecast",
                ("done" if x["issue"]["status"] == "closed" else "open") if x.get("issue") else "-"]
               for x in risk],
              align=("CENTER", "LEFT", "LEFT", "RIGHT", "LEFT", "RIGHT", "LEFT", "LEFT"),
              empty="No delivery in the forecast window would wait on a damp dock.")

    run = {"summary": summary, "calls": calls, "shortages": shortages, "notice": notice, "dock": dock}
    for name in sections.split(","):
        run[name]()
        pdf.running = ""
    return bytes(pdf.output())
}

}
