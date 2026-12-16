// Small pieces used on many pages: icons, the brand, the foot, tables, a decision tag.
import Link from "next/link";
import type { ReactNode } from "react";
import type { Decision } from "@/lib/types";
import { RollText } from "@/components/air/kit";
import { Mark } from "@/components/air/marks";

type IcoProps = { className?: string };
const ico = (paths: ReactNode) =>
  function Icon({ className = "ico" }: IcoProps) {
    return <svg className={className} viewBox="0 0 24 24" aria-hidden="true">{paths}</svg>;
  };
export const Arrow = ico(<><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></>);
export const Chevron = ico(<path d="m9 18 6-6-6-6" />);
export const ChevronDown = ico(<path d="m6 9 6 6 6-6" />);
export const Refresh = ico(<><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /></>);
export const SignOutIcon = ico(<><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /></>);
export const ListCheck = ico(<><path d="m3 17 2 2 4-4" /><path d="m3 7 2 2 4-4" /><path d="M13 6h8" /><path d="M13 12h8" /><path d="M13 18h8" /></>);
export const UserCheck = ico(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="m16 11 2 2 4-4" /></>);
export const Box = ico(<><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></>);
export const Down = ico(<><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></>);
export const Split = ico(<><path d="M16 3h5v5" /><path d="M8 3H3v5" /><path d="M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3" /><path d="m15 9 6-6" /></>);
export const Close = ico(<><path d="M18 6 6 18" /><path d="m6 6 12 12" /></>);
export const Up = ico(<><path d="M12 21V9" /><path d="m7 14 5-5 5 5" /><path d="M5 3h14" /></>);

export const PAGES: [string, string][] = [
  ["review", "Review"], ["shortages", "Shortages"], ["suppliers", "Suppliers"], ["calls", "Calls"],
  ["messages", "Messages"], ["lots", "Lots"], ["dock", "Dock humidity"], ["math", "Show the math"], ["print", "Print"],
];
export const DASHBOARD = "/csp/sc/_DeepSee.UserPortal.DashboardViewer.zen?DASHBOARD=Open%20Orders/Inbound%20Desk.dashboard";
export const GITHUB = "https://github.com/yashwanth-3000/open-orders";

/** The logo as on the home page's bar: the mark and the name, 20px. */
export function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Open Orders, home">
      <Mark />
      <strong>Open Orders</strong>
    </Link>
  );
}

/** The foot, as on the home page: the logo on the left, link columns 150px apart, a line at the bottom. */
export function Foot({ home = false }: { home?: boolean }) {
  const page = ([k, label]: [string, string]) => <li key={k}><Link href={"/" + k}><RollText text={label} /></Link></li>;
  return (
    <footer className="foot">
      <div className="foot-in">
        <div className="foot-menu">
          <div className="foot-brand">
            <Brand />
            <p>The buying desk for the holiday rush, on InterSystems Supply Chain Orchestrator.</p>
          </div>
          <div className="foot-cols">
            <nav aria-label="The desk"><b>The desk</b><ul>{PAGES.slice(0, 4).map(page)}</ul></nav>
            <nav aria-label="More pages"><b>More</b><ul>{PAGES.slice(4).map(page)}</ul></nav>
            <nav aria-label="Project">
              <b>Project</b>
              <ul>
                <li>{home ? <a href="#what"><RollText text="What it does" /></a> : <Link href="/"><RollText text="Home" /></Link>}</li>
                <li className="foot-dash"><a href={DASHBOARD} target="_blank" rel="noopener" aria-describedby="dash-note"><RollText text="IRIS BI dashboard" /><span className="sr"> (opens in a new tab)</span></a>
                  <span id="dash-note" className="foot-hint">Asks for the same SCO login</span></li>
                <li><a href={GITHUB} target="_blank" rel="noopener"><RollText text="GitHub" /></a></li>
              </ul>
            </nav>
          </div>
        </div>
        <p className="foot-note"><span>CrunchCo Holiday Rush data</span><span>Weather data by Open-Meteo.com, CC BY 4.0</span></p>
      </div>
    </footer>
  );
}

/** The 50px hatched band that parts two blocks, with a cross on each corner where it meets the rails. */
export function Hatch() {
  return (
    <div className="hatch" aria-hidden="true">
      <i className="a-corner tl" /><i className="a-corner tr" /><i className="a-corner bl" /><i className="a-corner br" />
    </div>
  );
}

export function Dec({ d }: { d: Decision | string }) {
  return <span className={"dec dec-" + d}><i />{d}</span>;
}

export type Col = string | { label: string; num?: boolean; cls?: string };
export type Cell = ReactNode | { node: ReactNode; cls: string };
const isCell = (c: Cell): c is { node: ReactNode; cls: string } => !!c && typeof c === "object" && "cls" in (c as object) && "node" in (c as object);

export function Table({ head, rows, foot, empty = "Nothing here.", stack = false, label }: {
  head: Col[]; rows: Cell[][]; foot?: Cell[]; empty?: string; stack?: boolean; label?: string;
}) {
  const meta = head.map((c) => (typeof c === "string" ? { label: c } : c));
  const row = (r: Cell[], Tag: "td" | "th" = "td") => r.map((cell, i) => {
    let cls = [meta[i]?.num ? "num" : "", meta[i]?.cls || ""].join(" ").trim();
    let node: ReactNode = cell as ReactNode;
    if (isCell(cell)) { cls = (cls + " " + cell.cls).trim(); node = cell.node; }
    return Tag === "th"
      ? <th key={i} scope="row" className={cls || undefined} data-label={stack ? meta[i]?.label : undefined}>{node}</th>
      : <td key={i} className={cls || undefined} data-label={stack ? meta[i]?.label : undefined}>{stack ? <span className="cell">{node}</span> : node}</td>;
  });
  return (
    <div className={"table-wrap" + (stack ? " stack" : "")} role={label ? "region" : undefined} aria-label={label} tabIndex={label ? 0 : undefined}>
      <table>
        <thead><tr>{meta.map((c, i) => <th key={i} scope="col" className={c.num ? "num" : undefined}>{c.label}</th>)}</tr></thead>
        <tbody>
          {!rows.length && <tr><td colSpan={head.length} className="muted">{empty}</td></tr>}
          {rows.map((r, j) => <tr key={j}>{row(r)}</tr>)}
        </tbody>
        {foot && rows.length > 0 && <tfoot><tr>{row(foot)}</tr></tfoot>}
      </table>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color?: string; kind?: "dash" | "dot" | "band" | "outline" }[] }) {
  return (
    <div className="legend">
      {items.map((x) => (
        <span key={x.label}><i className={x.kind} style={x.color ? { background: x.color } : undefined} />{x.label}</span>
      ))}
    </div>
  );
}

/** One clear message for a part of a page that did not load, with a button that asks again. */
export function LoadError({ error, onRetry, what, quiet = false }: { error: string | null; onRetry?: () => void; what?: string; quiet?: boolean }) {
  if (!error) return null;
  return (
    <div className="load-error" role={quiet ? undefined : "alert"}>
      <p className="error">{what ? "Could not load " + what + ". " : ""}{error}</p>
      {onRetry && <button type="button" className="small-btn" onClick={onRetry}>Try again</button>}
    </div>
  );
}
