"use client";
// The four pictures of "What it does", drawn after the four of the Air template's "What we build" with the
// desk's own figures: a folder of reviewed lines under a frosted panel, the supplier calls stepping through
// a search list, the dock on the delivery morning as an incoming-delivery card, and the SCO data the desk
// reads and writes as nodes on a globe with traces running to a "Reviewing" badge.
// Every number comes from the snapshot (lib/snapshot.json).

import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { SNAP } from "@/lib/figures";
import { num, usd, dayName } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks";
import { Wave, SWAP, useSeen } from "./kit";
import { Wordmark, shortName } from "./marks";

const D = SNAP.decisions;
const horizon = dayName(SNAP.horizon, false); // "31 Jan"

/* ------------------------------------------------------------------ 1. Review: the folder */

const PAPERS = [
  { key: "switch", label: "Switch", text: `${num(D.Switch.lines)} lines move to parts that run short. ${usd(D.Switch.value)}.` },
  { key: "ask", label: "Ask", text: `${num(D.Ask.lines)} lines partly shipped or past due. ${usd(D.Ask.value)}.` },
  { key: "stop", label: "Stop", text: `${num(D.Stop.lines)} lines with no use before ${horizon}. Value ${usd(D.Stop.value)}.` },
];

export function ReviewVisual() {
  const reviewed = SNAP.lines;
  return (
    <div className="ft-folder" role="img"
      aria-label={`Review of ${num(reviewed)} open lines. ${PAPERS.map((p) => p.label + ": " + p.text).join(" ")}`}>
      <svg className="ft-folder-shape" viewBox="0 0 350 260" preserveAspectRatio="none" aria-hidden>
        <path d="M0.25 243V17.5Q0.25 0.25 17.5 0.25H103Q114 0.25 120 9.5L124 15Q127.5 19.75 137 19.75H332.5Q349.75 19.75 349.75 37V243Q349.75 259.75 332.5 259.75H17.5Q0.25 259.75 0.25 243Z"
          vectorEffect="non-scaling-stroke" />
      </svg>
      {PAPERS.map((p) => (
        <div key={p.key} className={`ft-paper ft-paper-${p.key}`} aria-hidden>
          <p className="ft-paper-tab">{p.label}</p>
          <p className="ft-paper-text">{p.text}</p>
        </div>
      ))}
      <div className="ft-front" aria-hidden>
        <div className="ft-status">
          <i className="ft-spin"><i /></i>
          <Wave text="Reviewing..." />
        </div>
        <div className="ft-storage">
          <span>{num(reviewed)}/{num(SNAP.lines)} lines</span>
          <span className="ft-bars">{[0, 1, 2, 3, 4].map((i) => <i key={i} className={i < Math.round((reviewed / SNAP.lines) * 5) ? "on" : ""} />)}</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 2. Supplier calls: the search list */

const VERB: Record<string, string> = { stop: "Stop", switch: "Switch", reduce: "Reduce", "ask about": "Ask" };
/** The biggest action in a call, read from its description: "… switch 3 …, stop 27 ($51,075), ask about 7" -> "Stop 27". */
function biggest(description: string) {
  let best = { verb: "", n: -1 };
  for (const m of description.matchAll(/\b(stop|switch|reduce|ask about) (\d+)/g)) if (+m[2] > best.n) best = { verb: VERB[m[1]], n: +m[2] };
  return `${best.verb} ${best.n}`;
}
const CALLS = SNAP.callList.filter((c) => c.objectType === "Supplier" && c.supplier).map((c) => ({
  id: c.objectId, name: c.supplier as string, chip: biggest(c.description), description: c.description,
}));

const STEP = 55; // an inactive row (40) and the gap (15) under it; the active row is 55
export function CallsVisual() {
  const [ref, on] = useSeen<HTMLDivElement>("-10% 0px");
  const reduced = useReducedMotion();
  const [pos, setPos] = useState(0);
  useEffect(() => {
    if (!on || reduced) return;
    const t = setTimeout(() => setPos((p) => (p + 1) % CALLS.length), 2400);
    return () => clearTimeout(t);
  }, [on, reduced, pos]);
  const n = CALLS.length;
  return (
    <div className="ft-tasks" ref={ref}>
      <div className="ft-search" aria-hidden>
        <i className="ft-caret" />
        <p>Call a supplier&hellip;</p>
        <span className="ft-key">&#8984; + K</span>
      </div>
      <i className="ft-tasks-rule" aria-hidden />
      <ul className="ft-list" aria-label="Supplier calls kept as Issues in SCO">
        {CALLS.map((c, k) => {
          const rel = (k - pos + n) % n;
          const active = rel === 0;
          // Rows under the active one sit 15px lower; the one that just left goes up out of sight, and the
          // row that comes back in at the bottom jumps there while it is hidden.
          const y = rel === n - 1 ? -STEP - 8 : rel * STEP + (rel > 0 ? 15 : 0) - (active ? 0 : 7.5);
          return (
            <motion.li key={c.id} className={"ft-call" + (active ? " on" : "")}
              initial={false} animate={{ y }} transition={rel === n - 2 ? { duration: 0 } : SWAP}
              aria-current={active ? "true" : undefined}>
              <span className="ft-call-bg" aria-hidden />
              <Wordmark id={c.id} name={c.name} size={14} />
              <span className="ft-tag">{c.chip}</span>
              <span className="a-sr">{c.description}</span>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ 3. Dock humidity: the incoming delivery */

const RISK = SNAP.riskDeliveries[0];
const LOAD = RISK.load[0];
const etaHour = RISK.eta.slice(0, 13);
const iEta = SNAP.dock.hours.findIndex((h) => h.startsWith(etaHour));
const HUMID = SNAP.dock.hourly.slice(iEta, iEta + 6); // the six hours from the delivery on
const hourLabel = (h: number) => (h % 12 || 12) + (h < 12 ? " am" : " pm");
const etaH = +RISK.eta.slice(11, 13);
const safeH = +RISK.safeFrom.slice(11, 13);
const SLOTS = [etaH, etaH + 2, safeH].map((h) => ({ h, label: hourLabel(h), humidity: SNAP.dock.hourly[iEta + h - etaH], safe: h >= safeH }));
const product = LOAD.name.replace(/ \([^)]*\)$/, "");
const QUOTE = `“Dock at ${RISK.dockHumidity}%. ${LOAD.effect} above ${LOAD.maxHumidity}%.”`;

export function DockVisual() {
  return (
    <div className="ft-call-card" role="img"
      aria-label={`Incoming delivery from ${RISK.supplier}, ${dayName(RISK.eta)} ${RISK.eta.slice(11, 16)}, with ${product}. ${QUOTE.slice(1, -1)} ${SLOTS.map((s) => `${s.label}: ${s.humidity}%`).join(", ")}; safe from ${hourLabel(safeH)}.`}>
      <div className="ft-bar" aria-hidden>
        <div className="ft-bar-info">
          <p>Incoming delivery</p>
          <p className="ft-bar-time"><span className="ft-wd">{dayName(RISK.eta).split(" ")[0]} </span>{dayName(RISK.eta, false)} {RISK.eta.slice(11, 16)}</p>
        </div>
        <div className="ft-wave">
          {HUMID.map((h, i) => <i key={i} style={{ height: Math.max(6, Math.round(h * 0.24)), ["--d" as string]: `${0.9 + (i % 3) * 0.17}s`, ["--o" as string]: `${-i * 0.23}s` }} />)}
        </div>
      </div>
      <div className="ft-transcript" aria-hidden>
        <div className="ft-said ft-said-first">
          <p className="ft-who">{shortName(RISK.supplier)}</p>
          <p className="ft-msg">“{num(RISK.unitsAtRisk)} units of {product}.”</p>
        </div>
        <div className="ft-said">
          <p className="ft-who"><Drop /> Dock</p>
          <p className="ft-msg">{QUOTE}</p>
        </div>
        <div className="ft-slots">
          {SLOTS.map((s) => <span key={s.h} className={s.safe ? "safe" : ""}>{s.label}</span>)}
        </div>
      </div>
    </div>
  );
}

function Drop() {
  return <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden><path d="M6.5 1.2C6.5 1.2 2.6 5.6 2.6 8.2a3.9 3.9 0 0 0 7.8 0C10.4 5.6 6.5 1.2 6.5 1.2z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg>;
}

/* ------------------------------------------------------------------ 4. Built on SCO: the data it reads and writes */

const ic = { fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const NODES = [
  { key: "po", x: 50, y: 151, label: "Purchase orders", icon: <><rect x="3" y="1.5" width="10" height="13" rx="1.5" {...ic} /><path d="M5.5 5h5M5.5 8h5M5.5 11h3" {...ic} /></> },
  { key: "so", x: 162, y: 96, label: "Sales orders", icon: <><path d="M3 5h10l-.8 9H3.8z" {...ic} /><path d="M5.8 5V4a2.2 2.2 0 0 1 4.4 0v1" {...ic} /></> },
  { key: "stock", x: 250, y: 39, label: "Inventory", icon: <><path d="M8 1.8l5.5 3v6.4L8 14.2l-5.5-3V4.8z" {...ic} /><path d="M2.5 4.8L8 7.8l5.5-3M8 7.8v6.4" {...ic} /></> },
  { key: "ship", x: 338, y: 96, label: "Shipments", icon: <><path d="M1.5 4h8v7h-8zM9.5 6.5h3l2 2.3V11h-5" {...ic} /><circle cx="4.5" cy="12" r="1.3" {...ic} /><circle cx="11.5" cy="12" r="1.3" {...ic} /></> },
  { key: "issue", x: 450, y: 151, label: "Issues (written)", icon: <><path d="M3.5 14.5V2" {...ic} /><path d="M3.5 2.5h8.5l-1.8 3 1.8 3H3.5" {...ic} /></> },
];
// Traces along the globe's lines: the reads run from their node into the badge, the one write runs out.
const TRACES = [
  { d: "M50 151A231 57 0 0 0 185 177.7", t: 2.99, o: 0 },
  { d: "M162 117V185Q162 195 172 195H185", t: 2.55, o: 1.1 },
  { d: "M250 60V174", t: 2.79, o: 2.0 },
  { d: "M338 117V185Q338 195 328 195H315", t: 2.62, o: 0.55 },
  { d: "M315 177.7A231 57 0 0 0 450 151", t: 2.9, o: 1.6 },
];

export function ScoVisual() {
  return (
    <div className="ft-globe" role="img" aria-label="Reads purchase orders, sales orders, inventory and shipments from Supply Chain Orchestrator, and writes Issues.">
      <svg className="ft-globe-grid" viewBox="0 0 500 260" preserveAspectRatio="none" aria-hidden>
        <g className="ft-grid-lines">
          <path d="M250 0C170 12 45 100 33 229" />
          <path d="M250 0C205 24 125 110 125 252" />
          <path d="M250 0V260" />
          <path d="M250 0C295 24 375 110 375 252" />
          <path d="M250 0C330 12 455 100 467 229" />
          <path d="M154 15A96 24 0 0 0 346 15" />
          <path d="M73 58A177 43 0 0 0 427 58" />
          <path d="M19 123A231 57 0 0 0 481 123" />
        </g>
        {TRACES.map((tr, i) => (
          <g key={i} className="ft-trace" style={{ ["--t" as string]: tr.t + "s", ["--o" as string]: tr.o + "s" }}>
            <path d={tr.d} pathLength={100} className="glow" />
            <path d={tr.d} pathLength={100} />
          </g>
        ))}
      </svg>
      {NODES.map((nd) => (
        <span key={nd.key} className="ft-node" style={{ left: `${nd.x / 5}%`, top: `${(nd.y / 260) * 100}%` }} title={nd.label} aria-hidden>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>{nd.icon}</svg>
        </span>
      ))}
      <div className="ft-badge" aria-hidden>
        <span className="ft-dots">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ ["--k" as string]: i }} />)}</span>
        <span className="ft-badge-label">Reviewing</span>
      </div>
    </div>
  );
}
