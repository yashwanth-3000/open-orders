// The foot, as on Air: the logo on the left, three columns of links 150px apart on the right, and a line at
// the bottom. Links roll to white on hover.

import Link from "next/link";
import { SNAP } from "@/lib/figures";
import { DASHBOARD, GITHUB } from "@/components/ui";
import { RollText } from "./kit";
import { Mark } from "./marks";

const COLS: { title: string; links: [string, string, number?][] }[] = [
  { title: "Navigate", links: [["Features", "/#features"], ["Process", "/#process"], ["Decisions", "/#decisions"], ["Trust", "/#trust"], ["FAQ", "/#faq"]] },
  { title: "The desk", links: [["Review", "/review"], ["Calls", "/calls", SNAP.calls], ["Shortages", "/shortages"], ["Suppliers", "/suppliers"], ["Dock humidity", "/dock"]] },
  { title: "Project", links: [["Show the math", "/math"], ["SCO dashboard", DASHBOARD], ["Source", GITHUB]] },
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
          <p>CrunchCo Holiday Rush data, as of {SNAP.asOf}</p>
          <p>Built on InterSystems Supply Chain Orchestrator</p>
        </div>
      </div>
    </footer>
  );
}
