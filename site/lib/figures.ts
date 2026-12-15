"use client";
// The home page's figures. They start as the snapshot the page was built with (lib/snapshot.json, the review
// of the contest dataset), so the page is complete before any script runs. A reader already signed in to the
// desk gets them read again from the API.

import { useEffect, useState } from "react";
import snapshot from "./snapshot.json";
import { DECISIONS, type Decision, type Review } from "./types";

export type Figures = { lines: number; open: number; unneeded: number; decisions: Record<Decision, { lines: number; value: number }> };
export const SNAP = snapshot;

const start: Figures = {
  lines: snapshot.lines, open: snapshot.open, unneeded: snapshot.unneeded,
  decisions: snapshot.decisions as Figures["decisions"],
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
