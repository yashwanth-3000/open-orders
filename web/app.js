/* Open Orders: the inbound buying desk page.
 *
 * A static page that holds no data. Everything it shows is read from two APIs on the same IRIS
 * server, with the SCO login typed into the sign-in form:
 *   /api/openorders/v1   purchase order review, supplier notice, lots and dock humidity (this project)
 *   /api/SC/...          SCO's own KPI, Issue and product APIs
 * The file is plain ASCII; other characters are written as \u escapes.
 */
(function () {
  "use strict";

  var OO = "/api/openorders/v1";
  var SCO_BI = "/api/SC/scbi/v1";
  var SCO_DATA = "/api/SC/scdata/v1";
  var KPIS = ["InboundNotNeeded", "SupplierOnTimeDelivery", "DeliveriesArrivingDamp", "DockHumidityAtArrival",
              "ExpiringInventoryShare", "OrdersPastDue", "OrdersLateForChristmas", "RevenueByBasket"];
  var KPI_UNITS = { InboundNotNeeded: "usd", RevenueByBasket: "usd", DockHumidityAtArrival: "pct" };
  // The order a buyer works through them, and the colours used on the IRIS BI dashboard.
  var DECISIONS = ["Stop", "Switch", "Reduce", "Ask", "Keep"];
  var COLOUR = { Keep: "#009E73", Reduce: "#E69F00", Switch: "#0072B2", Stop: "#CC3311", Ask: "#8C8C8C" };
  var MEANING = {
    Stop: "None of it is used by 31 Jan: cancel the line.",
    Switch: "Not needed, but a part that runs short can be ordered on the line instead.",
    Reduce: "Only part of it is used: cut the line to that.",
    Ask: "Not all used, but the line can no longer simply be changed: ask the supplier.",
    Keep: "Every unit still to come is used."
  };
  var VIEWS = ["review", "shortages", "suppliers", "calls", "lots", "dock", "math", "print"];
  // The parts of the printable call sheet, in the order they print unless the reader moves them.
  var SECTIONS = [
    ["summary", "Summary: open value, not needed, and the lines per decision"],
    ["calls", "Supplier calls: the lines to switch, stop, reduce or ask about"],
    ["shortages", "Shortages: what covers them, and order-by dates"],
    ["notice", "Supplier notice and on-time rate"],
    ["dock", "Dock humidity: deliveries at risk and when to receive them"]
  ];
  var NDASH = "\u2013", MIDDOT = "\u00b7", TIMES = "\u00d7", RSQUO = "\u2019", HELLIP = "\u2026";

  var state = {
    auth: sessionStorage.getItem("oo-auth"), loaded: {}, review: null, suppliers: null,
    decision: "All", supplier: "", lineLimit: 25, asOf: null
  };
  var $ = function (id) { return document.getElementById(id); };

  // ---------------------------------------------------------------- helpers
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v, digits) {
    if (v == null || v === "") return NDASH;
    return Number(v).toLocaleString("en-US", { maximumFractionDigits: digits || 0, minimumFractionDigits: digits || 0 });
  }
  function usd(v) { return v == null ? NDASH : (v < 0 ? "-$" : "$") + num(Math.abs(v), 0); }
  function sum(list, key) { return list.reduce(function (a, x) { return a + (Number(x[key]) || 0); }, 0); }
  function parseDay(s) { var p = String(s).slice(0, 10).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function dayName(s, withWeekday) {
    if (!s) return NDASH;
    var d = parseDay(s), o = withWeekday === false ? { day: "numeric", month: "short" } : { weekday: "short", day: "numeric", month: "short" };
    // Dates far from the data's day (old lots, long expiries) carry their year.
    if (Math.abs(d - parseDay(state.asOf || "2026-12-11")) > 180 * 864e5) o.year = "numeric";
    return d.toLocaleDateString("en-GB", o);
  }
  function hourName(s) { return s ? dayName(s) + " " + String(s).slice(11, 16) : NDASH; }
  function shortId(uid) { return String(uid).slice(0, 8); }
  function shortName(name) { return String(name || "").split(" (")[0]; }
  function lineNo(l) { return shortId(l.purchaseOrderId) + " / " + l.purchaseOrderLineId.slice(l.purchaseOrderId.length + 1); }
  function dec(d) { return "<span class='dec dec-" + esc(d) + "'><i></i>" + esc(d) + "</span>"; }
  function table(head, rows, opts) {
    opts = opts || {};
    var h = "<div class='table-wrap'><table><thead><tr>" + head.map(function (c) {
      return "<th" + (c.num ? " class='num'" : "") + ">" + esc(c.label || c) + "</th>";
    }).join("") + "</tr></thead><tbody>";
    if (!rows.length) h += "<tr><td colspan='" + head.length + "' class='muted'>" + esc(opts.empty || "Nothing here.") + "</td></tr>";
    rows.forEach(function (r) {
      h += "<tr>" + r.map(function (cell, i) {
        var cls = [head[i].num ? "num" : "", head[i].cls || ""].join(" ").trim();
        if (cell && typeof cell === "object") { cls = (cls + " " + cell.cls).trim(); cell = cell.html; }
        return "<td" + (cls ? " class='" + cls + "'" : "") + ">" + cell + "</td>";
      }).join("") + "</tr>";
    });
    return h + "</tbody></table></div>";
  }
  function flash(text, bad) {
    var f = $("flash");
    f.textContent = text;
    f.className = "flash" + (bad ? " bad" : "");
    f.hidden = !text;
    if (text && !bad) setTimeout(function () { if (f.textContent === text) f.hidden = true; }, 7000);
  }
  function tip(el, html) {
    var t = $("tooltip");
    el.addEventListener("mousemove", function (ev) {
      t.innerHTML = html();
      t.hidden = false;
      t.style.left = Math.min(ev.clientX + 12, window.innerWidth - 290) + "px";
      t.style.top = (ev.clientY + 14) + "px";
    });
    el.addEventListener("mouseleave", function () { t.hidden = true; });
  }
  function width(el, least) { return Math.max(least, Math.floor(el.clientWidth || 0)); }

  // ---------------------------------------------------------------- API
  function api(path, opts) {
    opts = opts || {};
    var headers = { Authorization: "Basic " + state.auth };
    if (opts.body) headers["Content-Type"] = "application/json";
    return fetch(path, { method: opts.method || "GET", headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) {
        if (r.status === 401) { signOut("Your login was not accepted. Sign in again."); throw new Error("not signed in"); }
        if (opts.blob && r.ok) return r.blob();
        return r.text().then(function (t) {
          var body;
          try { body = t ? JSON.parse(t) : {}; } catch (e) { body = { error: r.status + " " + r.statusText }; }
          if (opts.allowError) return { status: r.status, body: body };
          if (!r.ok) throw new Error(body.error || body.summary || (r.status + " " + r.statusText));
          return body;
        });
      });
  }
  // Shows a load error. For a whole view the message goes above its content, which is kept, so the
  // view can still be drawn once the next load works; anything else is replaced by the message.
  function failed(where) {
    return function (e) {
      if (e.message === "not signed in") return;
      var msg = "Could not load this: " + e.message;
      if (where.classList.contains("view")) {
        var p = where.querySelector(":scope > p.load-error");
        if (!p) { p = document.createElement("p"); p.className = "error load-error"; where.insertBefore(p, where.firstChild); }
        p.textContent = msg;
        state.loaded[where.id.replace("view-", "")] = false;
        return;
      }
      where.innerHTML = "<p class='error'>" + esc(msg) + "</p>";
    };
  }
  function review() {
    if (!state.review) {
      // A failed load is forgotten, so the next view or retry asks again instead of reusing the error.
      state.review = api(OO + "/po-review").catch(function (e) { state.review = null; throw e; });
    }
    return state.review;
  }
  function supplierNotice() {
    if (!state.suppliers) state.suppliers = api(OO + "/suppliers");
    return state.suppliers;
  }

  // ---------------------------------------------------------------- sign in
  function signOut(message) {
    sessionStorage.removeItem("oo-auth");
    state.auth = null; state.review = null; state.suppliers = null; state.loaded = {};
    $("app").hidden = true;
    $("signin").hidden = false;
    $("signin-error").textContent = message || "";
  }
  $("signin-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var f = ev.target;
    state.auth = btoa(f.user.value + ":" + f.password.value);
    $("signin-error").textContent = "";
    fetch(OO + "/suppliers", { headers: { Authorization: "Basic " + state.auth } }).then(function (r) {
      if (!r.ok) throw new Error(r.status === 401 ? "User or password not accepted." : "The server answered " + r.status + ".");
      sessionStorage.setItem("oo-auth", state.auth);
      f.password.value = "";
      start();
    }).catch(function (e) { state.auth = null; $("signin-error").textContent = e.message; });
  });
  $("signout").addEventListener("click", function () { signOut(""); });

  // ---------------------------------------------------------------- routing
  function route() {
    var name = (location.hash || "#review").slice(1);
    if (VIEWS.indexOf(name) < 0) name = "review";
    VIEWS.forEach(function (v) { $("view-" + v).hidden = v !== name; });
    document.querySelectorAll(".tabs a").forEach(function (a) {
      if (a.getAttribute("href") === "#" + name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    load(name);
  }
  window.addEventListener("hashchange", route);

  function load(name) {
    if (state.loaded[name]) return;
    state.loaded[name] = true;
    ({ review: loadReview, shortages: loadShortages, suppliers: loadSuppliers, calls: loadCalls, lots: loadLots,
       dock: loadDock, math: loadMath, print: loadPrint })[name]();
  }

  function start() {
    $("signin").hidden = true;
    $("app").hidden = false;
    review().then(function (r) {
      state.asOf = r.asOf;
      $("asof").textContent = "Data as of " + dayName(r.asOf) + " " + MIDDOT + " need projected to " + dayName(r.horizon, false) + " " + r.horizon.slice(0, 4);
    }).catch(function () {});
    route();
  }

  // ---------------------------------------------------------------- KPIs
  // SCO rounds a percentage KPI's value; the status is judged on the exact share when SCO gives
  // the numerator and denominator, so 89.5% is not called "On target" against a 90% threshold.
  function kpiExact(v) {
    var d = v.details;
    return d && Number(d.baseValue) > 0 ? 100 * Number(d.rawValue) / Number(d.baseValue) : v.value;
  }
  function pctText(v) {
    if (v == null) return NDASH;
    var r = Math.round(Number(v) * 10) / 10;
    return num(r, r % 1 ? 1 : 0) + "%";
  }
  function kpiStatus(def, value) {
    var watch = Number(def.watchingThreshold), warn = Number(def.warningThreshold);
    if (value == null || watch === warn) return { cls: "none", text: "No threshold" };
    var higherIsBetter = watch > warn;
    var ok = higherIsBetter ? value >= watch : value < watch;
    var watching = higherIsBetter ? value >= warn : value < warn;
    return ok ? { cls: "ok", text: "On target" } : watching ? { cls: "watch", text: "Watch" } : { cls: "warn", text: "Act" };
  }
  function kpiValue(name, def, value) {
    if (value == null) return NDASH;
    var pct = def.deepseeKpiSpec && def.deepseeKpiSpec.valueType === "percentage";
    if (KPI_UNITS[name] === "usd") return usd(value);
    return num(value) + (pct || KPI_UNITS[name] === "pct" ? "%" : "");
  }
  function kpiCard(name) {
    return Promise.all([api(SCO_BI + "/kpi/definitions/" + name), api(SCO_BI + "/kpi/values/" + name)]).then(function (r) {
      var def = r[0], v = (r[1].values || [])[0] || {};
      var pct = def.deepseeKpiSpec && def.deepseeKpiSpec.valueType === "percentage";
      var st = kpiStatus(def, pct ? kpiExact(v) : v.value);
      var detail = pct && v.details ? num(v.details.rawValue) + " of " + num(v.details.baseValue) : "";
      return "<div class='kpi' title='" + esc(def.description) + "'><div class='label'>" + esc(def.label) + "</div>" +
        "<div class='value'>" + kpiValue(name, def, v.value) + "</div>" +
        "<span class='status " + st.cls + "'><i></i>" + st.text + "</span>" +
        (detail ? " <span class='detail'>" + detail + "</span>" : "") + "</div>";
    }).catch(function (e) {
      return "<div class='kpi'><div class='label'>" + esc(name) + "</div><p class='error small'>" + esc(e.message) + "</p></div>";
    });
  }

  // ---------------------------------------------------------------- review
  function loadReview() {
    Promise.all(KPIS.map(kpiCard)).then(function (cards) { $("kpis").innerHTML = cards.join(""); });
    review().then(function (r) {
      var stale = $("view-review").querySelector(":scope > p.load-error");
      if (stale) stale.remove();
      var s = r.summary, lines = r.lines;
      var unneeded = sum(lines, "unneededValue"), open = sum(lines, "openValue");
      $("hero-number").textContent = usd(unneeded);
      $("hero-text").textContent = "of the value still to come on open purchase orders is not needed by " + dayName(r.horizon, false) +
        ". Stop " + num(s.decisions.Stop) + " lines worth " + usd(s.stopValue) + ", and switch " + num(s.decisions.Switch) +
        " others to the parts that run short.";
      var side = [
        ["Open purchase order lines", num(lines.length)],
        ["Value still to come", usd(open)],
        ["Not needed by " + dayName(r.horizon, false), usd(unneeded)],
        ["To stop", usd(s.stopValue)],
        ["Shortage units left uncovered", num(s.uncoveredUnits)],
        ["Write-off avoided with substitutes", usd(s.substitutes.savedValue)]
      ];
      $("hero-side").innerHTML = side.map(function (x) { return "<div class='row'><span>" + esc(x[0]) + "</span><b>" + x[1] + "</b></div>"; }).join("") +
        "<div class='share' role='img' aria-label='Open value by decision'>" + DECISIONS.map(function (d) {
          return "<span style='width:" + (100 * (s.valueByDecision[d] || 0) / open).toFixed(2) + "%;background:" + COLOUR[d] + "' title='" +
            d + ": " + usd(s.valueByDecision[d]) + "'></span>";
        }).join("") + "</div>";
      $("decision-strip").innerHTML = DECISIONS.map(function (d) {
        return "<button type='button' class='decision-tile dec-" + d + "' data-d='" + d + "' title='" + esc(MEANING[d]) + "'>" +
          "<span class='name'>" + d + "</span><span class='value'>" + usd(s.valueByDecision[d]) + "</span>" +
          "<span class='count'>" + num(s.decisions[d] || 0) + " lines</span></button>";
      }).join("");
      $("decision-strip").querySelectorAll("button").forEach(function (b) {
        b.addEventListener("click", function () { showLines(b.getAttribute("data-d"), ""); });
      });
      drawSupplierStack(r);
      var sel = $("supplier-filter");
      sel.innerHTML = "<option value=''>All suppliers</option>" + r.suppliers.slice().sort(function (a, b) {
        return a.supplier < b.supplier ? -1 : 1;
      }).map(function (x) { return "<option value='" + esc(x.supplierId) + "'>" + esc(x.supplier) + "</option>"; }).join("");
      sel.value = state.supplier;
      drawLines(r);
    }).catch(failed($("view-review")));
  }

  function showLines(decision, supplier) {
    state.decision = decision; state.supplier = supplier; state.lineLimit = 25;
    $("supplier-filter").value = supplier;
    review().then(drawLines);
    $("lines-title").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function drawSupplierStack(r) {
    var box = $("supplier-stack");
    var rows = r.suppliers.map(function (s) {
      var by = {};
      r.lines.forEach(function (l) { if (l.supplierId === s.supplierId) by[l.decision] = (by[l.decision] || 0) + l.openValue; });
      return { id: s.supplierId, name: s.supplier, by: by, total: s.openValue, unneeded: s.unneededValue };
    });
    var W = width(box, 300), narrow = W < 600, left = narrow ? 0 : 190, rowH = narrow ? 46 : 34, barH = 20;
    var max = Math.max.apply(null, rows.map(function (x) { return x.total; }));
    var step = max > 100000 ? 25000 : 10000, top = 4, H = rows.length * rowH + 26;
    var right = narrow ? 56 : 70;
    var x = function (v) { return left + (W - left - right) * v / max; };
    var svg = "<svg width='" + W + "' height='" + H + "' role='img' aria-label='Open value by decision per supplier'>";
    for (var t = 0; t <= max; t += step) {
      svg += "<line class='gridline' x1='" + x(t) + "' x2='" + x(t) + "' y1='0' y2='" + (H - 20) + "'/>" +
        "<text x='" + x(t) + "' y='" + (H - 6) + "' text-anchor='" + (t === 0 && narrow ? "start" : "middle") + "'>$" + (t ? t / 1000 + "k" : "0") + "</text>";
    }
    rows.forEach(function (row, i) {
      var y = top + i * rowH + (narrow ? 18 : 6), at = 0;
      svg += narrow ? "<text class='name' x='0' y='" + (y - 5) + "'>" + esc(row.name) + "</text>"
                    : "<text class='name' x='" + (left - 8) + "' y='" + (y + 14) + "' text-anchor='end'>" + esc(row.name) + "</text>";
      DECISIONS.forEach(function (d) {
        var v = row.by[d] || 0;
        if (!v) return;
        svg += "<rect class='seg' data-s='" + esc(row.id) + "' data-d='" + d + "' x='" + x(at).toFixed(1) + "' y='" + y + "' width='" +
          Math.max(1, x(at + v) - x(at) - 1).toFixed(1) + "' height='" + barH + "' fill='" + COLOUR[d] + "'/>";
        at += v;
      });
      svg += "<text class='value-label' x='" + (x(at) + 4) + "' y='" + (y + 14) + "'>" + usd(at / 1000).replace("$", "$") + "k</text>";
    });
    box.innerHTML = svg + "</svg>";
    $("supplier-legend").innerHTML = DECISIONS.map(function (d) {
      return "<span><i style='background:" + COLOUR[d] + "'></i>" + d + "</span>";
    }).join("");
    box.querySelectorAll(".seg").forEach(function (el) {
      var row = rows.filter(function (x) { return x.id === el.getAttribute("data-s"); })[0], d = el.getAttribute("data-d");
      var n = r.lines.filter(function (l) { return l.supplierId === row.id && l.decision === d; }).length;
      tip(el, function () { return "<b>" + esc(row.name) + "</b><br>" + d + ": " + usd(row.by[d]) + " on " + n + " lines"; });
      el.addEventListener("click", function () { $("tooltip").hidden = true; showLines(d, row.id); });
    });
    $("supplier-stack-table").innerHTML = table(["Supplier"].concat(DECISIONS.map(function (d) { return { label: d, num: 1 }; }),
      [{ label: "Open value", num: 1 }, { label: "Not needed", num: 1 }]),
      rows.map(function (row) {
        return [esc(row.name)].concat(DECISIONS.map(function (d) { return usd(row.by[d] || 0); }), [usd(row.total), usd(row.unneeded)]);
      }));
  }

  function lineAction(l) {
    var name = shortName(l.name);
    switch (l.decision) {
      case "Keep": return "Keep all " + num(l.openQty);
      case "Reduce": return "Cut to " + num(l.keepQty) + " of " + num(l.openQty);
      case "Stop": return "Cancel " + num(l.openQty) + " " + esc(name);
      case "Switch": return "Order " + num(l.switchQty) + " " + esc(shortName(l.switchName)) + " instead";
      default: return "Ask to hold " + num(l.openQty - l.usedQty);
    }
  }
  function drawLines(r) {
    var q = $("line-search").value.trim().toLowerCase();
    var bySupplier = r.lines.filter(function (l) { return !state.supplier || l.supplierId === state.supplier; });
    var counts = { All: bySupplier.length };
    bySupplier.forEach(function (l) { counts[l.decision] = (counts[l.decision] || 0) + 1; });
    $("decision-chips").innerHTML = ["All"].concat(DECISIONS).map(function (d) {
      return "<button type='button' data-d='" + d + "' aria-pressed='" + (state.decision === d) + "'>" +
        (d === "All" ? "All" : dec(d)) + " (" + num(counts[d] || 0) + ")</button>";
    }).join("");
    $("decision-chips").querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () { state.decision = b.getAttribute("data-d"); state.lineLimit = 25; drawLines(r); });
    });
    var list = bySupplier.filter(function (l) {
      if (state.decision !== "All" && l.decision !== state.decision) return false;
      return !q || (l.name + " " + l.productId + " " + l.purchaseOrderId + " " + (l.switchName || "")).toLowerCase().indexOf(q) >= 0;
    });
    var rows = list.slice(0, state.lineLimit).map(function (l) {
      var extra = l.decision === "Switch" ? "<span class='sub'>" + num(l.noticeDays) + " days" + RSQUO + " notice " + MIDDOT +
        " at worst arrives " + dayName(l.worstArrival, false) + "</span>" : "";
      return [esc(lineNo(l)), esc(l.supplier), esc(l.name), dayName(l.requestedDelivery) + "<span class='sub'>ships " + dayName(l.requestShipDate, false) + "</span>",
        num(l.openQty), usd(l.openValue), usd(l.unneededValue), dec(l.decision),
        "<b>" + lineAction(l) + "</b>" + extra + "<span class='sub'>" + esc(l.reason) + "</span>"];
    });
    var shown = list.reduce(function (a, l) { return a + l.openValue; }, 0);
    $("lines").innerHTML = "<p class='muted small'>" + num(list.length) + " lines, " + usd(shown) + " still to come.</p>" +
      table([{ label: "Order / line", cls: "nowrap" }, "Supplier", "Part", { label: "Due", cls: "nowrap" }, { label: "Open qty", num: 1 }, { label: "Open value", num: 1 },
        { label: "Not needed", num: 1 }, "Decision", { label: "What to do", cls: "reason" }], rows, { empty: "No lines match." }) +
      (list.length > state.lineLimit ? "<p class='more'><button type='button' id='more-lines'>Show " +
        num(Math.min(50, list.length - state.lineLimit)) + " more of " + num(list.length - state.lineLimit) + "</button></p>" : "");
    var more = $("more-lines");
    if (more) more.addEventListener("click", function () { state.lineLimit += 50; drawLines(r); });
  }
  $("supplier-filter").addEventListener("change", function () { state.supplier = this.value; state.lineLimit = 25; review().then(drawLines); });
  $("line-search").addEventListener("input", function () { state.lineLimit = 25; review().then(drawLines); });

  // ---------------------------------------------------------------- shortages
  function loadShortages() {
    review().then(function (r) {
      var s = r.summary;
      var short = r.parts.filter(function (p) { return p.shortBeforeSubstitutes > 0; });
      $("short-intro").textContent = short.length + " of " + r.parts.length + " parts run short before " + dayName(r.horizon, false) +
        ", even with every open line kept. Substitutes from stock that would be written off cover part of it; lines that are not needed " +
        "are switched to cover the rest (" + num(s.uncoveredUnits) + " units left uncovered, " + num(s.atRiskUnits) + " on switches at risk of arriving late).";
      $("short-parts").innerHTML = "<div class='short-grid'>" + short.map(function (p) {
        return "<div class='panel short-part'><h3>" + esc(p.name) + "</h3><p class='muted small'>" + esc(p.productId) +
          " " + MIDDOT + " first short " + dayName(p.firstShort) + "</p><div class='figures'>" +
          "<div><b>" + num(p.needed) + "</b><span>needed to " + dayName(r.horizon, false) + "</span></div>" +
          "<div class='bad'><b>" + num(p.shortBeforeSubstitutes) + "</b><span>short as ordered</span></div>" +
          "<div class='sub-used'><b>" + num(p.substitutedUnits) + "</b><span>covered by substitutes</span></div>" +
          "<div class='bad'><b>" + num(p.shortUnits) + "</b><span>left to cover</span></div></div>" +
          "<div class='legend'><span><i style='background:var(--accent)'></i>Needed</span><span><i style='background:#8fb3e8'></i>Arriving</span>" +
          "<span><i style='background:var(--stop)'></i>Short</span></div>" +
          "<div class='chart' id='weeks-" + esc(p.productId) + "'></div>" +
          "<details class='table-view'><summary>Table view</summary>" + table(["Week of", { label: "Needed", num: 1 }, { label: "Arriving", num: 1 },
            { label: "Short", num: 1 }, { label: "Stock at week end", num: 1 }], p.weeks.map(function (w) {
              return [dayName(w.weekStart), num(w.needed), num(w.receipts), num(w.shortUnits), num(w.endStock)];
            })) + "</details></div>";
      }).join("") + "</div>";
      short.forEach(function (p) { drawWeeks($("weeks-" + p.productId), p); });

      var byPart = s.substitutes.byPart;
      var none = Object.keys(byPart).filter(function (k) { return !byPart[k].covered; }).map(function (k) {
        return (r.parts.filter(function (p) { return p.productId === k; })[0] || { name: k }).name;
      });
      $("substitutes").innerHTML = table(["Basket", "Short part", "Substitute", "Days", { label: "Units covered", num: 1 },
        { label: "Substitute used", num: 1 }, { label: "Write-off avoided", num: 1 }, "From lots"],
        r.substitutes.map(function (x) {
          var exp = x.lots.map(function (l) { return l.expires; }).sort();
          return [esc(x.basket), esc(x.name), esc(x.substitute), dayName(x.from, false) + " " + NDASH + " " + dayName(x.to, false),
            num(x.partUnits), num(x.substituteUnits), usd(x.savedValue),
            x.lots.length + " lot" + (x.lots.length === 1 ? "" : "s") + ", expiring " + dayName(exp[0], false) +
              (exp.length > 1 ? " " + NDASH + " " + dayName(exp[exp.length - 1], false) : "")];
        }), { empty: "No substitute is used." }) +
        (none.length ? "<p class='muted small'>" + esc(none.join(", ")) + ": approved substitutes exist, but none of their stock would be written off " +
          "while the part is short, so none is taken.</p>" : "");

      var switched = r.lines.filter(function (l) { return l.decision === "Switch"; });
      $("coverage").innerHTML = table(["Part", "Needed by", { label: "Units short", num: 1 }, { label: "Covered by switches", num: 1 },
        { label: "Of which at risk", num: 1 }, { label: "Uncovered", num: 1 }], s.shortages.map(function (t) {
          return [esc(partName(r, t.part)), dayName(t.neededBy), num(t.units), num(t.covered),
            t.atRisk ? { html: num(t.atRisk), cls: "late" } : num(t.atRisk), t.uncovered ? { html: num(t.uncovered), cls: "late" } : num(t.uncovered)];
        })) + "<p class='more'><button type='button' id='see-switches'>See the " + switched.length + " switched lines (" +
        usd(sum(switched, "openValue")) + ")</button></p>";
      $("see-switches").addEventListener("click", function () {
        state.decision = "Switch"; state.supplier = ""; state.lineLimit = 50;
        location.hash = "#review";
        review().then(function (rv) { if (state.loaded.review) { $("supplier-filter").value = ""; drawLines(rv); } });
      });

      $("all-parts").innerHTML = table(["Part", { label: "Needed", num: 1 }, { label: "Usable today", num: 1 }, { label: "In transit", num: 1 },
        { label: "On order", num: 1 }, { label: "Inbound " + TIMES + " need", num: 1 }, "First short", { label: "Short", num: 1 },
        { label: "Inbound not used", num: 1 }, { label: "Written off", num: 1 }], r.parts.map(function (p) {
          return [esc(p.name), num(p.needed), num(p.usableToday), num(p.inboundInTransit), num(p.inboundOnOrder),
            p.inboundVsNeed == null ? NDASH : num(p.inboundVsNeed, 1) + TIMES, p.firstShort ? dayName(p.firstShort) : NDASH,
            p.shortUnits ? { html: num(p.shortUnits), cls: "late" } : "0", num(p.unusedInbound), num(p.wasteUnits)];
        }));
    }).catch(failed($("short-parts")));
    supplierNotice().then(drawOrderBy).catch(failed($("order-by")));
  }
  function partName(r, id) { return (r.parts.filter(function (p) { return p.productId === id; })[0] || { name: id }).name; }

  function drawWeeks(box, p) {
    var W = width(box, 290), H = 190, left = 44, bottom = 26, top = 10;
    var max = Math.max.apply(null, p.weeks.map(function (w) { return Math.max(w.needed, w.receipts); }).concat([10]));
    var step = Math.pow(10, Math.floor(Math.log(max) / Math.LN10));
    if (max / step < 3) step /= 2;
    var y = function (v) { return top + (H - top - bottom) * (1 - v / max); };
    var band = (W - left - 6) / p.weeks.length, bw = Math.max(3, (band - 8) / 3);
    var svg = "<svg width='" + W + "' height='" + H + "' role='img' aria-label='Weekly need and supply of " + esc(p.name) + "'>";
    for (var t = 0; t <= max; t += step) {
      svg += "<line class='gridline' x1='" + left + "' x2='" + W + "' y1='" + y(t) + "' y2='" + y(t) + "'/>" +
        "<text x='" + (left - 5) + "' y='" + (y(t) + 4) + "' text-anchor='end'>" + num(t) + "</text>";
    }
    p.weeks.forEach(function (w, i) {
      var x = left + i * band + 4;
      [[w.needed, "var(--accent)"], [w.receipts, "#8fb3e8"], [w.shortUnits, "var(--stop)"]].forEach(function (s, k) {
        svg += "<rect x='" + (x + k * bw).toFixed(1) + "' y='" + y(s[0]).toFixed(1) + "' width='" + (bw - 1).toFixed(1) + "' height='" +
          (y(0) - y(s[0])).toFixed(1) + "' fill='" + s[1] + "'/>";
      });
      svg += "<rect class='hit' data-i='" + i + "' x='" + (left + i * band) + "' y='" + top + "' width='" + band + "' height='" + (H - top - bottom) + "' fill='transparent'/>";
      if (i % (band < 34 ? 2 : 1) === 0) svg += "<text x='" + (x + 1.5 * bw) + "' y='" + (H - 8) + "' text-anchor='middle'>" + dayName(w.weekStart, false) + "</text>";
    });
    box.innerHTML = svg + "<line class='axis-line' x1='" + left + "' x2='" + W + "' y1='" + y(0) + "' y2='" + y(0) + "'/></svg>";
    box.querySelectorAll(".hit").forEach(function (el) {
      var w = p.weeks[+el.getAttribute("data-i")];
      tip(el, function () {
        return "<b>Week of " + dayName(w.weekStart) + "</b><br>Needed " + num(w.needed) + ", arriving " + num(w.receipts) +
          "<br>Short " + num(w.shortUnits) + ", stock at week end " + num(w.endStock);
      });
    });
  }

  function drawOrderBy(d) {
    var sups = d.suppliers.slice().sort(function (a, b) { return a.noticeNeeded - b.noticeNeeded || (a.supplier < b.supplier ? -1 : 1); });
    var head = ["Part", "Needed by", { label: "Units", num: 1 }].concat(sups.map(function (s) {
      return s.supplier + " (" + s.noticeNeeded + " d)";
    }));
    $("order-by").innerHTML = "<div class='matrix'>" + table(head, d.shortages.map(function (sh) {
      var latest = sh.orderBy.reduce(function (a, o) { return o.orderBy > a ? o.orderBy : a; }, "");
      return [esc(shortName(sh.name)), dayName(sh.neededBy, false), num(sh.units)].concat(sups.map(function (s) {
        var o = sh.orderBy.filter(function (x) { return x.supplierId === s.supplierId; })[0];
        if (!o) return NDASH;
        return { html: dayName(o.orderBy, false) + (o.tooLate ? " (too late)" : ""), cls: o.tooLate ? "late" : o.orderBy === latest ? "latest" : "" };
      }));
    }), { empty: "Nothing runs short." }) + "</div><p class='muted small'>In brackets: the days of notice each supplier needs. An order-by day on a day the desk is closed moves to the day before.</p>";
  }

  // ---------------------------------------------------------------- suppliers
  function loadSuppliers() {
    Promise.all([supplierNotice(), review()]).then(function (res) {
      var d = res[0], r = res[1], rule = d.rule;
      $("notice-intro").textContent = "Lead time says little here: every supplier delivers close to the date it is asked for. What differs is how " +
        "often it makes a date that is close. A supplier needs N days of notice when, at N days and at every longer notice, at least " +
        num(rule.target) + "% of its shipments came on time. Notice with fewer than " + rule.minShipments + " shipments is too thin to judge; " +
        rule.cap + " days or more is one group.";
      $("notice-legend").innerHTML = "<span><i style='background:var(--accent)'></i>At or above " + num(rule.target) + "%</span>" +
        "<span><i style='background:var(--stop)'></i>Below</span><span><i style='background:#c3cad5'></i>Too few shipments</span>" +
        "<span><i style='background:var(--accent-soft)'></i>Notice it needs</span><span><i class='dash'></i>" + num(rule.target) + "% target</span>";
      $("notice-grid").innerHTML = d.suppliers.map(function (s) {
        return "<div class='panel notice-card'><h3>" + esc(s.supplier) + "</h3><p class='needs'>Needs <b>" +
          (s.noticeNeeded == null ? "no rule" : s.noticeNeeded + " days" + RSQUO + " notice") + "</b> " + MIDDOT + " " + num(s.onTimeRate, 1) +
          "% on time over " + num(s.shipments) + " shipments</p><div class='chart' id='notice-" + esc(s.supplierId) + "'></div>" +
          "<details class='table-view'><summary>Table view</summary>" + table([{ label: "Notice", num: 1 }, { label: "Shipments", num: 1 },
            { label: "On time", num: 1 }, { label: "Rate", num: 1 }, { label: "Worst days late", num: 1 }], s.byNotice.map(function (g) {
              return [g.noticeDays + (g.noticeDays >= rule.cap ? "+" : "") + " d", num(g.shipments), num(g.onTime), num(g.onTimeRate, 1) + "%", num(g.worstDaysLate)];
            })) + "</details></div>";
      }).join("");
      d.suppliers.forEach(function (s) { drawNotice($("notice-" + s.supplierId), s, rule); });
      $("notice-table").innerHTML = table(["Supplier", { label: "Notice needed", num: 1 }, { label: "Shipments", num: 1 },
        { label: "On time", num: 1 }, { label: "Open lines", num: 1 }, { label: "Open value", num: 1 }, { label: "Not needed", num: 1 }],
        d.suppliers.map(function (s) {
          var o = r.suppliers.filter(function (x) { return x.supplierId === s.supplierId; })[0] || {};
          return [esc(s.supplier), s.noticeNeeded == null ? NDASH : s.noticeNeeded + " d", num(s.shipments), num(s.onTimeRate, 1) + "%",
            num(o.lines), usd(o.openValue), usd(o.unneededValue)];
        }));
    }).catch(failed($("notice-grid")));

    Promise.all([api(SCO_BI + "/kpi/definitions/SupplierOnTimeDelivery"),
                 api(SCO_BI + "/kpi/values/SupplierOnTimeDelivery?expandDimension=supplier"),
                 api(SCO_BI + "/kpi/values/SupplierOnTimeDelivery?expandDimension=notice")]).then(function (res) {
      var def = res[0], vals = res[1].values.slice().sort(function (a, b) { return b.value - a.value; });
      drawOnTime(def, vals);
      var row = function (v) {
        var st = kpiStatus(def, kpiExact(v));
        return [esc(v.label), num(v.details.rawValue), num(v.details.baseValue), pctText(kpiExact(v)), "<span class='status " + st.cls + "'><i></i>" + st.text + "</span>"];
      };
      var head = [{ label: "On time", num: 1 }, { label: "Delivered", num: 1 }, { label: "Rate", num: 1 }, "Status"];
      $("ontime-table").innerHTML = table(["Supplier"].concat(head), vals.map(row));
      $("ontime-notice").innerHTML = table(["Notice given"].concat(head), res[2].values.map(row));
    }).catch(failed($("ontime-chart")));
  }

  function drawNotice(box, s, rule) {
    var W = width(box, 280), H = 150, left = 34, bottom = 24, top = 8;
    var groups = s.byNotice, n = groups.length;
    var y = function (v) { return top + (H - top - bottom) * (1 - v / 100); };
    var band = (W - left - 4) / n;
    var svg = "<svg width='" + W + "' height='" + H + "' role='img' aria-label='On-time rate by days of notice, " + esc(s.supplier) + "'>";
    var firstNeed = groups.map(function (g) { return g.noticeDays; }).indexOf(s.noticeNeeded);
    if (firstNeed >= 0) svg += "<rect x='" + (left + firstNeed * band) + "' y='" + top + "' width='" + (W - left - firstNeed * band) +
      "' height='" + (H - top - bottom) + "' fill='var(--accent-soft)'/>";
    [0, 50, 100].forEach(function (t) {
      svg += "<line class='gridline' x1='" + left + "' x2='" + W + "' y1='" + y(t) + "' y2='" + y(t) + "'/><text x='" + (left - 4) +
        "' y='" + (y(t) + 4) + "' text-anchor='end'>" + t + "%</text>";
    });
    groups.forEach(function (g, i) {
      var x = left + i * band + 3, w = Math.max(3, band - 6);
      var fill = g.shipments < rule.minShipments ? "#c3cad5" : g.onTimeRate >= rule.target ? "var(--accent)" : "var(--stop)";
      svg += "<rect x='" + x.toFixed(1) + "' y='" + y(g.onTimeRate).toFixed(1) + "' width='" + w.toFixed(1) + "' height='" +
        (y(0) - y(g.onTimeRate)).toFixed(1) + "' fill='" + fill + "'/>" +
        "<rect class='hit' data-i='" + i + "' x='" + (left + i * band) + "' y='" + top + "' width='" + band + "' height='" + (H - top - bottom) + "' fill='transparent'/>" +
        "<text x='" + (x + w / 2) + "' y='" + (H - 8) + "' text-anchor='middle'>" + g.noticeDays + (g.noticeDays >= rule.cap ? "+" : "") + "</text>";
    });
    svg += "<line class='ref' x1='" + left + "' x2='" + W + "' y1='" + y(rule.target) + "' y2='" + y(rule.target) + "'/>";
    box.innerHTML = svg + "</svg><p class='muted small'>Days of notice (requested delivery minus order placed)</p>";
    box.querySelectorAll(".hit").forEach(function (el) {
      var g = groups[+el.getAttribute("data-i")];
      tip(el, function () {
        return "<b>" + g.noticeDays + (g.noticeDays >= rule.cap ? "+" : "") + " days" + RSQUO + " notice</b><br>" + g.onTime + " of " + g.shipments +
          " on time (" + num(g.onTimeRate, 1) + "%)<br>Worst: " + g.worstDaysLate + " days late";
      });
    });
  }

  function drawOnTime(def, vals) {
    var box = $("ontime-chart");
    var W = width(box, 300), narrow = W < 600, left = narrow ? 0 : 190, rowH = narrow ? 44 : 30, barH = narrow ? 18 : 20;
    var H = vals.length * rowH + 30;
    var x = function (v) { return left + (W - left - 44) * v / 100; };
    var svg = "<svg width='" + W + "' height='" + H + "' role='img' aria-label='On-time delivery by supplier'>";
    [0, 25, 50, 75, 100].forEach(function (t) {
      svg += "<line class='gridline' x1='" + x(t) + "' x2='" + x(t) + "' y1='0' y2='" + (H - 20) + "'/><text x='" + x(t) +
        "' y='" + (H - 6) + "' text-anchor='" + (t === 0 && narrow ? "start" : "middle") + "'>" + t + "%</text>";
    });
    vals.forEach(function (v, i) {
      var y = i * rowH + (narrow ? 18 : 5), st = kpiStatus(def, kpiExact(v));
      svg += (narrow ? "<text class='name' x='0' y='" + (y - 4) + "'>" + esc(v.label) + "</text>"
                     : "<text class='name' x='" + (left - 8) + "' y='" + (y + 14) + "' text-anchor='end'>" + esc(v.label) + "</text>") +
        "<rect x='" + left + "' y='" + y + "' width='" + (x(v.value) - left) + "' height='" + barH + "' fill='" +
        (st.cls === "ok" ? "var(--accent)" : st.cls === "watch" ? "var(--warning)" : "var(--critical)") + "'/>" +
        "<text class='value-label' x='" + (x(v.value) + 4) + "' y='" + (y + 14) + "'>" + pctText(kpiExact(v)) + "</text>";
    });
    // Thresholds come from SCO's KPI definition; Number() keeps anything else out of the page.
    var watchAt = Number(def.watchingThreshold), warnAt = Number(def.warningThreshold);
    [watchAt, warnAt].forEach(function (t) {
      svg += "<line class='ref' x1='" + x(t) + "' x2='" + x(t) + "' y1='0' y2='" + (H - 20) + "'/>";
    });
    box.innerHTML = svg + "</svg><p class='small muted'>On target from " + num(watchAt) + "%, act below " + num(warnAt) +
      "%. Bars: navy on target, amber watch, red act.</p>";
  }

  // ---------------------------------------------------------------- calls
  var GROUPS = [
    ["BUY-SUPPLIER-", "Supplier calls", "One call per supplier, covering every line to switch, stop, reduce or ask about. Severity 1 when a switch covers a shortage; urgency from the first day the supplier is due to ship a line that can still be changed."],
    ["BUY-SUBSTITUTE-", "Substitutes to use", "Approved substitutes the projection uses, from stock that would otherwise be written off."]
  ];
  function loadCalls() {
    var box = $("calls");
    box.innerHTML = "<p class='muted'>Loading" + HELLIP + "</p>";
    Promise.all([api(SCO_DATA + "/issues"), review()]).then(function (res) {
      var mine = res[0].filter(function (i) { return i.uid.indexOf("BUY-") === 0; }), r = res[1];
      var h = "";
      GROUPS.forEach(function (g) {
        var list = mine.filter(function (i) { return i.uid.indexOf(g[0]) === 0; }).sort(function (a, b) {
          return (a.status === "closed" ? 1 : 0) - (b.status === "closed" ? 1 : 0) || a.severity - b.severity || a.urgency - b.urgency;
        });
        var open = list.filter(function (i) { return i.status !== "closed"; }).length;
        h += "<section class='call-group'><h3>" + esc(g[1]) + " <span class='badge'>" + open + " open of " + list.length + "</span></h3>" +
          "<p class='muted small'>" + esc(g[2]) + "</p>";
        if (!list.length) h += "<p class='muted'>None.</p>";
        list.forEach(function (i) { h += callCard(i, r); });
        h += "</section>";
      });
      box.innerHTML = h;
      box.querySelectorAll("form[data-uid]").forEach(function (f) {
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var b = f.querySelector("button");
          b.disabled = true;
          api(SCO_BI + "/closeissue/" + encodeURIComponent(f.getAttribute("data-uid")), {
            method: "POST", body: { comment: f.note.value.trim() || "Done" }
          }).then(function () {
            flash("Closed in SCO. Reviewing again keeps it closed.");
            state.loaded.calls = false; load("calls");
          }).catch(function (e) { b.disabled = false; flash("SCO did not close it: " + e.message, true); });
        });
      });
    }).catch(failed(box));
  }
  function callCard(i, r) {
    var closed = i.status === "closed", detail = "";
    if (i.uid.indexOf("BUY-SUPPLIER-") === 0) {
      var lines = r.lines.filter(function (l) { return l.supplierId === i.impactedObjectId && l.decision !== "Keep"; })
        .sort(function (a, b) { return DECISIONS.indexOf(a.decision) - DECISIONS.indexOf(b.decision) || (a.requestShipDate < b.requestShipDate ? -1 : 1); });
      if (lines.length) {
        detail = "<details><summary>The " + lines.length + " lines behind this call</summary>" + table(["Order / line", "Part", "Ships",
          { label: "Open value", num: 1 }, "Decision", "What to do"], lines.map(function (l) {
            return [esc(lineNo(l)), esc(l.name), dayName(l.requestShipDate), usd(l.openValue), dec(l.decision), lineAction(l)];
          })) + "</details>";
      }
    } else {
      var subs = r.substitutes.filter(function (x) { return i.uid === "BUY-SUBSTITUTE-" + x.productId + "-" + x.substituteId; });
      if (subs.length) {
        detail = "<details><summary>Baskets and lots</summary>" + table(["Basket", "Days", { label: "Units covered", num: 1 },
          { label: "Substitute used", num: 1 }, { label: "Write-off avoided", num: 1 }], subs.map(function (x) {
            return [esc(x.basket), dayName(x.from, false) + " " + NDASH + " " + dayName(x.to, false), num(x.partUnits), num(x.substituteUnits), usd(x.savedValue)];
          })) + "</details>";
      }
    }
    return "<div class='panel call" + (closed ? " closed" : "") + "'><p>" + esc(i.description) + "</p>" +
      "<span class='badge " + (closed ? "" : "open") + "'>" + (closed ? "done" : "open") + "</span>" +
      "<span class='meta'>" + esc(i.impactedObjectType) + " " + esc(i.impactedObjectId) + " " + MIDDOT + " severity " + esc(i.severity) +
      " " + MIDDOT + " urgency " + esc(i.urgency) + " " + MIDDOT + " " + esc(i.uid) +
      (closed && i.resolutionNote ? " " + MIDDOT + " note: " + esc(i.resolutionNote) : "") + "</span>" + detail +
      (closed ? "" : "<form data-uid='" + esc(i.uid) + "'><input name='note' placeholder='Note for SCO, e.g. who was called and what they said' aria-label='Note'>" +
        "<button type='submit'>Mark done</button></form>") + "</div>";
  }

  // ---------------------------------------------------------------- review again
  $("review-again").addEventListener("click", function () {
    var b = this;
    b.disabled = true;
    flash("Reviewing the open purchase orders again from the current SCO data" + HELLIP);
    api(OO + "/po-review/refresh", { method: "POST" }).then(function (r) {
      var d = r.decisions || {}, i = r.issues || {};
      var count = function (k) { return (i[k] || []).length; };
      state.review = null; state.suppliers = null; state.loaded = {};
      flash("Reviewed again: " + num(d.Stop || 0) + " to stop, " + num(d.Switch || 0) + " to switch, " + num(d.Reduce || 0) + " to reduce, " +
        num(d.Ask || 0) + " to ask about. Calls: " + count("raised") + " raised, " + count("updated") + " updated, " + count("closed") +
        " closed, " + count("kept closed") + " kept closed.");
      route();
    }).catch(function (e) { flash("The review failed: " + e.message, true); })
      .then(function () { b.disabled = false; });
  });

  // ---------------------------------------------------------------- lots
  function loadLots() {
    var f = $("lot-form");
    review().then(function (r) { if (!f.shipDate.value) f.shipDate.value = r.asOf; });
    api(SCO_DATA + "/products").then(function (products) {
      products.sort(function (a, b) { return a.uid < b.uid ? -1 : 1; });
      f.item.innerHTML = products.map(function (x) {
        return "<option value='" + esc(x.uid) + "'>" + esc(x.uid + " " + MIDDOT + " " + x.name) + "</option>";
      }).join("");
      f.item.value = "PART008";
    }).catch(failed($("lot-result")));
  }
  $("lot-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var f = ev.target;
    var qs = "?shipDate=" + encodeURIComponent(f.shipDate.value) + "&minDays=" + encodeURIComponent(f.minDays.value) +
             (f.quantity.value ? "&quantity=" + encodeURIComponent(f.quantity.value) : "");
    $("lot-result").innerHTML = "<p class='muted'>Looking" + HELLIP + "</p>";
    api(OO + "/lots/next/" + encodeURIComponent(f.item.value) + qs, { allowError: true }).then(function (r) {
      var d = r.body, h = "<div class='panel lot-pick" + (d.lot ? "" : " none") + "'>";
      if (d.lot) {
        h += "<p class='muted small'>" + esc(d.name) + ": " + esc(d.rule) + "</p><p class='big'>Ship lot " + esc(d.lot.lotNumber) + "</p>" +
          "<p>" + num(d.lot.quantity) + " units at " + esc(d.lot.location) + ", expires " + dayName(d.lot.expires) + " (" + num(d.lot.daysLeft) +
          " days after the ship date). " + num(d.shippableLots) + " lots, " + num(d.shippableQuantity) + " units can ship.</p>";
      } else {
        h += "<p class='big'>" + esc(d.error ? d.error.charAt(0).toUpperCase() + d.error.slice(1) : "No lot") + "</p><p class='muted'>" +
          esc(d.name ? d.name + ": " : "") + esc(d.rule || "") + "</p>";
      }
      h += "</div>";
      if (d.pick) {
        h += (d.pick.lots.length ? "<h3>Lots to pick for " + num(d.pick.requested) + " units</h3>" + table(["Lot", "Expires", { label: "Take", num: 1 }],
          d.pick.lots.map(function (l) { return [esc(l.lotNumber), dayName(l.expires), num(l.take)]; })) : "") +
          (d.pick.short ? "<p class='error'>" + num(d.pick.short) + " units short: not enough stock can ship.</p>" : "");
      }
      if (d.skipped && d.skipped.length) {
        h += "<h3>Passed over because they expire sooner</h3>" + table(["Lot", { label: "Units", num: 1 }, "Expires", { label: "Days left", num: 1 }, "Why"],
          d.skipped.map(function (s) { return [esc(s.lotNumber), num(s.quantity), dayName(s.expires), num(s.daysLeft), esc(s.reason)]; }));
      }
      $("lot-result").innerHTML = h;
    }).catch(failed($("lot-result")));
  });

  // ---------------------------------------------------------------- dock humidity
  function loadDock() {
    api(OO + "/humidity").then(function (d) {
      var risk = d.deliveries.filter(function (x) { return x.atRisk; });
      $("dock-intro").innerHTML = esc(d.dock.name + ", kept at " + num(d.dock.tempC) + " " + "\u00b0C. Forecast " + hourName(d.from) + " to " +
        hourName(d.to) + " " + MIDDOT + " source: " + (d.source || "none yet") + ". " + d.rule + ".") +
        " Weather data by <a href='https://open-meteo.com/' target='_blank' rel='noopener'>Open-Meteo.com</a>, CC BY 4.0.";
      drawDock(d);
      $("dock-risk").innerHTML = "<p class='muted small'>" + risk.length + " of " + d.deliveries.length + " deliveries due in the window are at risk.</p>" +
        table(["Due", "Supplier", { label: "Dock peak", num: 1 }, "Parts over their limit", { label: "Units at risk", num: 1 }, "Receive from", "SCO Issue"],
          risk.map(function (x) {
            return [hourName(x.eta), esc(x.supplier) + "<span class='sub'>" + esc(shortId(x.shipmentId)) + "</span>", num(x.dockHumidity) + "%",
              x.load.filter(function (l) { return l.aboveLimit; }).map(function (l) {
                return esc(l.name) + " (" + num(l.quantity) + ", limit " + l.maxHumidity + "%)<span class='sub'>" + esc(l.effect) + "</span>";
              }).join(""), num(x.unitsAtRisk), x.safeFrom ? hourName(x.safeFrom) : "No safe hour in the forecast",
              x.issue ? "<span class='badge " + (x.issue.status === "open" ? "open" : "") + "'>" + esc(x.issue.status) + "</span>" : NDASH];
          }), { empty: "No delivery in the forecast window would wait on a damp dock." });
    }).catch(failed($("dock-risk")));
    api(SCO_DATA + "/issues").then(function (all) {
      var list = all.filter(function (i) { return i.uid.indexOf("DAMPDOCK-") === 0; });
      $("dock-issues").innerHTML = table(["Issue", "Status", "What", { label: "Severity", num: 1 }, "Note"], list.map(function (i) {
        return [esc(shortId(i.uid.slice(9))), "<span class='badge " + (i.status === "open" ? "open" : "") + "'>" + esc(i.status) + "</span>",
          esc(i.description), esc(i.severity), esc(i.resolutionNote || "")];
      }), { empty: "No dock Issues." });
    }).catch(failed($("dock-issues")));
  }
  function drawDock(d) {
    var box = $("dock-chart"), hours = d.hourly;
    if (!hours.length) { box.innerHTML = "<p class='muted'>No forecast yet.</p>"; return; }
    var W = width(box, 640), H = 250, left = 40, bottom = 30, top = 12;
    var idx = {};
    hours.forEach(function (h, i) { idx[h.hour] = i; });
    var x = function (i) { return left + (W - left - 10) * i / Math.max(1, hours.length - 1); };
    var y = function (v) { return top + (H - top - bottom) * (1 - v / 100); };
    var limits = [];
    d.deliveries.forEach(function (dl) { dl.load.forEach(function (l) { if (limits.indexOf(l.maxHumidity) < 0) limits.push(l.maxHumidity); }); });
    var strict = Math.min.apply(null, limits.length ? limits : [100]);
    var svg = "<svg width='" + W + "' height='" + H + "' role='img' aria-label='Dock and outdoor humidity by hour, with deliveries'>";
    [0, 20, 40, 60, 80, 100].forEach(function (t) {
      svg += "<line class='gridline' x1='" + left + "' x2='" + W + "' y1='" + y(t) + "' y2='" + y(t) + "'/><text x='" + (left - 6) +
        "' y='" + (y(t) + 4) + "' text-anchor='end'>" + t + "%</text>";
    });
    hours.forEach(function (h, i) {
      if (h.hour.slice(11, 13) === "00") {
        svg += "<line class='gridline' x1='" + x(i) + "' x2='" + x(i) + "' y1='" + top + "' y2='" + y(0) + "'/>" +
          "<text x='" + (x(i) + 3) + "' y='" + (H - bottom + 14) + "'>" + dayName(h.hour) + "</text>";
      }
    });
    svg += "<line class='ref' x1='" + left + "' x2='" + W + "' y1='" + y(strict) + "' y2='" + y(strict) + "'/>" +
      "<text class='ref-label' x='" + (W - 4) + "' y='" + (y(strict) - 4) + "' text-anchor='end'>Strictest part limit " + strict + "%</text>";
    var line = function (key) {
      return hours.map(function (h, i) { return h[key] == null ? null : x(i).toFixed(1) + "," + y(h[key]).toFixed(1); }).filter(Boolean).join(" ");
    };
    svg += "<polyline fill='none' stroke='#9aa5b5' stroke-width='1.5' points='" + line("outdoor") + "'/>" +
      "<polyline fill='none' stroke='var(--accent)' stroke-width='2.5' points='" + line("dock") + "'/>";
    var byHour = {};
    d.deliveries.forEach(function (dl) { (byHour[dl.eta] = byHour[dl.eta] || []).push(dl); });
    Object.keys(byHour).forEach(function (eta) {
      var list = byHour[eta], i = idx[eta];
      if (i == null) return;
      var bad = list.filter(function (dl) { return dl.atRisk; }).length;
      svg += "<circle class='eta' data-eta='" + eta + "' cx='" + x(i).toFixed(1) + "' cy='" + y(hours[i].dock).toFixed(1) + "' r='" +
        (5 + Math.min(5, list.length)) + "' fill='" + (bad ? "var(--stop)" : "var(--keep)") + "' fill-opacity='.85' stroke='#fff'/>";
    });
    box.innerHTML = svg + "<line class='axis-line' x1='" + left + "' x2='" + W + "' y1='" + y(0) + "' y2='" + y(0) + "'/></svg>";
    $("dock-legend").innerHTML = "<span><i style='background:var(--accent)'></i>Dock humidity</span><span><i style='background:#9aa5b5'></i>Outdoor humidity</span>" +
      "<span><i class='dot' style='background:var(--keep)'></i>Deliveries due, all safe</span><span><i class='dot' style='background:var(--stop)'></i>Some at risk</span>" +
      "<span><i class='dash'></i>Lowest limit of a part on board</span>";
    box.querySelectorAll(".eta").forEach(function (el) {
      var list = byHour[el.getAttribute("data-eta")];
      tip(el, function () {
        var bad = list.filter(function (dl) { return dl.atRisk; });
        return "<b>" + hourName(list[0].eta) + "</b><br>" + list.length + " deliveries due, dock " + hours[idx[list[0].eta]].dock + "% on arrival, up to " + list[0].dockHumidity + "% while they wait" +
          (bad.length ? "<br>" + bad.length + " at risk: " + esc(bad.map(function (dl) { return dl.supplier; }).filter(function (v, k, a) { return a.indexOf(v) === k; }).join(", ")) : "");
      });
    });
    $("dock-table").innerHTML = table(["Hour", { label: "Dock", num: 1 }, { label: "Outdoor", num: 1 }, { label: "Dew point", num: 1 }, { label: "Deliveries due", num: 1 }],
      hours.map(function (h) {
        return [hourName(h.hour), num(h.dock) + "%", h.outdoor == null ? NDASH : num(h.outdoor) + "%", h.dewPointC == null ? NDASH : num(h.dewPointC, 1) + " \u00b0C",
          num((byHour[h.hour] || []).length)];
      }));
  }
  $("dock-refresh").addEventListener("click", function () {
    var b = this;
    b.disabled = true;
    api(OO + "/humidity/refresh", { method: "POST" }).then(function () {
      flash("Forecast requested. The dock view reloads in a few seconds.");
      setTimeout(function () { b.disabled = false; state.loaded.dock = false; load("dock"); }, 4000);
    }).catch(function (e) { b.disabled = false; flash("Could not start the refresh: " + e.message, true); });
  });

  // ---------------------------------------------------------------- the math
  function loadMath() {
    Promise.all([review(), supplierNotice()]).then(function (res) {
      var r = res[0], n = res[1], s = r.summary, lines = r.lines;
      var open = sum(lines, "openValue"), unneeded = sum(lines, "unneededValue");
      var sub = s.substitutes.byPart, subParts = Object.keys(sub);
      var items = [
        ["Projection to " + dayName(r.horizon, false), "Each part is projected day by day from " + dayName(r.asOf) + " to " + dayName(r.horizon) +
          ". Basket demand per week is the larger of the forecast and the open sales orders due that week; part demand is basket demand times the bill of materials. " +
          "On-hand lots count only while they still expire more than 21 days ahead; in-transit shipments arrive on their ETA, open purchase order lines on their requested delivery date. " +
          "Demand takes lots first expiring first out, then receipts in the order they arrive, so inbound that is never used is always the last to arrive.",
          ["GET " + OO + "/po-review"]],
        ["Not needed: " + usd(unneeded), "For each open line, the units still to come that the projection never uses, times the unit cost, summed over " +
          num(lines.length) + " lines (" + usd(open) + " still to come in all). The SCO KPI InboundNotNeeded reads the same number from the review cube.",
          ["GET " + OO + "/po-review", "GET " + SCO_BI + "/kpi/values/InboundNotNeeded"]],
        ["The five decisions", DECISIONS.map(function (d) {
          return d + ": " + num(s.decisions[d] || 0) + " lines, " + usd(s.valueByDecision[d]) + ". " + MEANING[d];
        }).join(" ") + " A line can no longer simply be changed when the order is partly shipped or its ship date has passed.", ["GET " + OO + "/po-review?decision=Stop"]],
        ["Shortages", s.shortages.length + " shortage weeks across " + subParts.length + " parts. " + subParts.map(function (k) {
          return partName(r, k) + ": " + num(sub[k].shortBefore) + " short as ordered, " + num(sub[k].covered) + " covered by substitutes";
        }).join("; ") + ". The rest is covered week by week, earliest first, by switching lines that would be stopped and that arrive by the first short day of the week, " +
          "spending no more than the line already does (switched units = line value / the short part's unit cost). " + num(s.uncoveredUnits) + " units are left uncovered and " +
          num(s.atRiskUnits) + " sit on switches that could arrive late.", ["GET " + OO + "/po-review"]],
        ["Substitutes", "Approved substitutes are alternate rows in SCO's bill of materials. A basket takes one only from lots of the substitute that would otherwise be written off unused, " +
          "so the substitute's own projection and orders do not change. Write-off avoided: " + usd(s.substitutes.savedValue) + " (substitute units used " + TIMES + " unit cost).",
          ["GET " + OO + "/po-review"]],
        ["Notice each supplier needs", "Notice = requested delivery date minus the day the order was placed; on time = arrived on or before the requested day, from every delivered supply shipment. " +
          "A supplier needs N days when at N days and every longer notice at least " + num(n.rule.target) + "% came on time, skipping notice values with fewer than " +
          n.rule.minShipments + " shipments. " + n.suppliers.map(function (x) { return x.supplier + " " + x.noticeNeeded + " d"; }).join(", ") + ".",
          ["GET " + OO + "/suppliers"]],
        ["Order-by dates", "Order by = needed-by day minus the notice the supplier needs, moved to the day before if it falls on a day the desk is closed (25 Dec, 1 Jan). " +
          "\"Too late\" if that day has already passed. A switch is safe when the line's requested delivery plus the most days that supplier has been late with that much notice is still on or before the needed-by day.",
          ["GET " + OO + "/suppliers"]],
        ["KPI status", "From each KPI's own thresholds in SCO. If watching is above warning, higher is better: on target at or above watching, watch at or above warning, act below. " +
          "Otherwise lower is better: on target below watching, watch below warning, act at or above it. A KPI whose thresholds are equal has no status.",
          ["GET " + SCO_BI + "/kpi/definitions/{name}", "GET " + SCO_BI + "/kpi/values/{name}"]],
        ["Dock humidity", "Outside air brings its water (dew point) onto the dock and cools or warms to the dock's temperature. Dock humidity = saturation vapour pressure at the dew point " +
          "/ saturation vapour pressure at the dock temperature (Magnus formula, 6.112 " + TIMES + " exp(17.62 t / (243.12 + t))). A delivery is at risk when, in the hours it waits after its ETA, the dock is above the limit of a part on board.",
          ["GET " + OO + "/humidity", "POST " + OO + "/humidity/refresh"]],
        ["Next lot", "A lot can ship only if it expires after the ship date plus the minimum days left (21 by default); among those, the one expiring first ships first.",
          ["GET " + OO + "/lots/next/PART008?shipDate=" + r.asOf + "&minDays=21"]],
        ["Calls", "The review keeps one SCO Issue per supplier to call and one per substitute used (uids starting BUY-), and one per delivery at risk on the dock (DAMPDOCK-). " +
          "Reviewing again changes only what has changed, and an Issue closed here stays closed.",
          ["GET " + SCO_DATA + "/issues", "POST " + SCO_BI + "/closeissue/{uid}", "POST " + OO + "/po-review/refresh"]]
      ];
      $("math").innerHTML = items.map(function (it) {
        return "<div class='panel math-item'><h3>" + esc(it[0]) + "</h3><p>" + esc(it[1]) + "</p><p class='small muted'>" +
          it[2].map(function (c) { return "<code>" + esc(c) + "</code>"; }).join(" ") + "</p></div>";
      }).join("") + "<div class='panel math-item'><h3>The raw numbers</h3><p class='small'>Every call above can be made with an SCO login, outside this page too.</p>" +
        "<details><summary>Review summary as JSON</summary><pre>" + esc(JSON.stringify(s, null, 2)) + "</pre></details>" +
        "<details><summary>Notice rule as JSON</summary><pre>" + esc(JSON.stringify({ rule: n.rule, suppliers: n.suppliers }, null, 2)) + "</pre></details></div>";
    }).catch(failed($("math")));
  }

  // ---------------------------------------------------------------- print
  // The list keeps the reader's order and ticks when the view loads again (after Review again).
  function loadPrint() {
    var list = $("print-sections");
    if (list.children.length) return;
    list.innerHTML = SECTIONS.map(function (sct) {
      return "<li data-s='" + sct[0] + "'><label><input type='checkbox' checked> " + esc(sct[1]) + "</label>" +
        "<button type='button' data-move='-1' aria-label='Move up'>\u2191</button><button type='button' data-move='1' aria-label='Move down'>\u2193</button></li>";
    }).join("");
  }
  $("print-sections").addEventListener("click", function (ev) {
    var b = ev.target.closest("button[data-move]"), list = $("print-sections");
    if (!b) return;
    var li = b.closest("li");
    if (b.getAttribute("data-move") === "-1" && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
    if (b.getAttribute("data-move") === "1" && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
    b.focus();
  });
  $("print-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var sections = Array.prototype.filter.call($("print-sections").children, function (li) { return li.querySelector("input").checked; })
      .map(function (li) { return li.getAttribute("data-s"); });
    if (!sections.length) { $("print-status").textContent = "Pick at least one part to print."; return; }
    // Open the tab now, while the click still counts as the user's, then point it at the PDF.
    var win = window.open("", "_blank");
    $("print-status").textContent = "Building the PDF" + HELLIP;
    api(OO + "/review/sheet?sections=" + sections.join(","), { blob: true })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        if (win) { win.location = url; $("print-status").textContent = "Opened in a new tab."; }
        else { $("print-status").innerHTML = "<a href='" + url + "' download='call-sheet-" + esc(state.asOf || "") + ".pdf'>Download the PDF</a>"; }
      }).catch(function (e) { if (win) win.close(); $("print-status").textContent = "Could not build it: " + e.message; });
  });

  // ---------------------------------------------------------------- go
  if (state.auth) start(); else signOut("");
})();
