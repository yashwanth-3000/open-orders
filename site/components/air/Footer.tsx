// The foot, as on Air: the logo on the left, three columns of links 150px apart on the right, and a line at
// the bottom. Links roll to white on hover.

import Link from "next/link";
import { asOfName, CALL_COUNT, SNAP } from "@/lib/figures";
import { NAV } from "./Header";
import { DASHBOARD, GITHUB } from "@/components/ui";
import { RollText } from "./kit";
import { Mark } from "./marks";

// The first column follows the bar's links in the bar's order; the second lists the desk's nine pages.
export const DESK: [string, string][] = [
  ["Review", "/review"], ["Calls", "/calls"], ["Shortages", "/shortages"], ["Suppliers", "/suppliers"],
  ["Supplier messages", "/messages"], ["Dock humidity", "/dock"], ["Lots", "/lots"], ["Show the math", "/math"], ["Print", "/print"],
];
const COLS: { title: string; links: [string, string, number?][] }[] = [
  { title: "Navigate", links: NAV.map((n) => [n.label, "/#" + n.id]) },
  { title: "The desk", links: DESK.map(([l, h]) => [l, h, h === "/calls" ? CALL_COUNT.all : undefined]) },
  { title: "Project", links: [["SCO dashboard", DASHBOARD], ["Source", GITHUB]] },
];

export default function Footer() {
  return (
    <footer className="a-foot">
      <div className="a-foot-in">
        <div className="a-foot-menu">
          <Link href="/" className="a-logo" aria-label="Open Orders, home"><Mark /><span>Open Orders</span></Link>
          <div className="a-foot-cols">
            {COLS.map((c) => (
              <nav key={c.title} aria-label={c.title}>
                <p className="a-small">{c.title}</p>
                <ul>
                  {c.links.map(([label, href, n]) => (
                    <li key={label}>
                      {href.startsWith("/") && !href.startsWith("/csp") ? <Link href={href}><RollText text={label} /></Link> : <a href={href}><RollText text={label} /></a>}
                      {n != null && <span className="a-count">{n}</span>}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <div className="a-foot-bar a-small">
          <p>CrunchCo Holiday Rush data, as of {asOfName(SNAP.asOf)}</p>
          <p>Built on InterSystems Supply Chain Orchestrator</p>
        </div>
      </div>
    </footer>
  );
}
