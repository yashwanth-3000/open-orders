"use client";
// The home page's figures. They start as the snapshot the page was built with (lib/snapshot.json, the review
// of the contest dataset), so the page is complete before any script runs. A reader already signed in to the
// desk gets them read again from the API.

import { useEffect, useState } from "react";
import snapshot from "./snapshot.json";
import { DECISIONS, type Decision, type Review } from "./types";

export type Figures = {
  lines: number; open: number; unneeded: number; decisions: Record<Decision, { lines: number; value: number }>;
  /** The day the figures are as of, and whether they were just read from the API (a signed-in reader). */
  asOf: string; live: boolean;
};
export const SNAP = snapshot;

/** The buyer's calls in the snapshot: one per supplier (BUY-SUPPLIER-*) and the substitutions (BUY-SUBSTITUTE-*). */
export const CALL_COUNT = {
  all: snapshot.callList.length,
  supplier: snapshot.callList.filter((c) => c.uid.startsWith("BUY-SUPPLIER-")).length,
  substitute: snapshot.callList.filter((c) => c.uid.startsWith("BUY-SUBSTITUTE-")).length,
};

/** "Fri 11 Dec 2026": the one way the home page writes the day its data is as of. */
export function asOfName(day: string): string {
  return new Date(day + "T00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(",", "");
}

// The parts that run short, each with the first day it does.
const FIRST_SHORT: Record<string, string> = snapshot.shortFrom;
export const SHORT_PARTS = snapshot.short.map((name) => ({ name, from: FIRST_SHORT[name] ?? null }));

const start: Figures = {
  lines: snapshot.lines, open: snapshot.open, unneeded: snapshot.unneeded,
  decisions: snapshot.decisions as Figures["decisions"],
  asOf: snapshot.asOf, live: false,
};

export function useFigures(): Figures {
  const [fig, setFig] = useState(start);
  useEffect(() => {
    const auth = sessionStorage.getItem("oo-auth");
    if (!auth) return;
    let live = true;
    fetch("/api/openorders/v1/po-review", { headers: { Authorization: "Basic " + auth } })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Review>; })
      .then((r) => {
        if (!live) return;
        const total = (k: "openValue" | "unneededValue") => r.lines.reduce((a, l) => a + (Number(l[k]) || 0), 0);
        setFig({
          lines: r.lines.length, open: Math.round(total("openValue")), unneeded: Math.round(total("unneededValue")),
          decisions: Object.fromEntries(DECISIONS.map((d) => [d, { lines: r.summary.decisions[d] || 0, value: r.summary.valueByDecision[d] || 0 }])) as Figures["decisions"],
          asOf: r.asOf || snapshot.asOf, live: true,
        });
      })
      .catch(() => {}); // not reachable or no longer signed in: the page keeps the figures it was built with
    return () => { live = false; };
  }, []);
  return fig;
}

/** Every open line as its decision, in the order a buyer works through them. */
export function lineDecisions(fig: Figures): Decision[] {
  return DECISIONS.flatMap((d) => Array.from({ length: fig.decisions[d].lines }, () => d));
}
