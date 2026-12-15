"use client";
// "One decision per line", after Air's "Our pricing": three cards for the decisions a buyer acts on (Stop,
// Switch, Ask), each with its figure, five rules and a way into the lines; a toggle turns the figures
// between open value and lines, the digits rolling. Under them, the two decisions that need no call.

import { useId, useState } from "react";
import { Btn, Corners, Head, Seg } from "./kit";
import { DcRoll, DcStage, ICONS } from "./DecisionsParts";
import { SNAP, useFigures } from "@/lib/figures";
import { dayName, num, usd } from "@/lib/format";

type Mode = "value" | "lines";
type Rule = { icon: string; text: string; tip?: string };
type Card = { key: "Stop" | "Switch" | "Ask"; rules: Rule[] };

const BY = dayName(SNAP.horizon, false); // "31 Jan"

const CARDS: Card[] = [
  { key: "Stop", rules: [
    { icon: "calendar", text: `None of it is used by ${BY}` },
    { icon: "boxes", text: "Stock and deliveries cover the need", tip: `Stock on hand and the deliveries due before this one already meet the projected need to ${BY}.` },
    { icon: "cancel", text: "Cancel the line with the supplier" },
    { icon: "coin", text: "Freed money shown per line" },
    { icon: "phone", text: "Grouped into one call per supplier" },
  ] },
  { key: "Switch", rules: [
    { icon: "minus", text: "Not needed as ordered" },
    { icon: "swap", text: "A short part goes on the line", tip: "The line keeps its supplier and date, and orders a part the projection shows running short." },
    { icon: "same", text: "Same supplier, same date" },
    { icon: "even", text: "No more money spent" },
    { icon: "steps", text: "Covers the shortage week by week" },
  ] },
  { key: "Ask", rules: [
    { icon: "part", text: "Not all of it is used" },
    { icon: "truck", text: "Partly shipped, or the ship date has passed", tip: "Goods that may already be on their way are not simply cancelled: the supplier is asked first." },
    { icon: "hold", text: "Ask the supplier to hold it" },
    { icon: "clock", text: "Kept open until they answer" },
    { icon: "list", text: "Listed in the supplier's call" },
  ] },
];

function RuleRow({ r }: { r: Rule }) {
  const id = useId();
  return (
    <li className="dc-rule">
      {ICONS[r.icon]}
      {r.tip ? (
        <span className="dc-explained">
          <span className="dc-u" tabIndex={0} aria-describedby={id}>{r.text}</span>
          <span className="dc-tip" role="tooltip" id={id}>{r.tip}</span>
        </span>
      ) : <span>{r.text}</span>}
    </li>
  );
}

export default function Decisions() {
  const fig = useFigures();
  const [mode, setMode] = useState<Mode>("value");
  const [hot, setHot] = useState(0);
  const d = fig.decisions;
  return (
    <section className="a-section dc" id="decisions" aria-labelledby="decisions-title">
      <div className="a-col">
        <div className="dc-top">
          <Head title="One decision per line" guides={[33.333, 66.667]} id="decisions-title">
            <Seg<Mode> id="dc-mode" label="Show the figures as" value={mode} onChange={setMode}
              items={[{ key: "value", label: "Value" }, { key: "lines", label: "Lines" }]} />
          </Head>
        </div>
        <div className="dc-cards" onMouseLeave={() => setHot(0)}>
          {CARDS.map((c, k) => (
            <article key={c.key} className={`dc-card${hot === k ? " is-hot" : ""}`} onMouseEnter={() => setHot(k)} onFocus={() => setHot(k)}>
              <Corners />
              <div className="dc-head">
                <div className="dc-title"><h3 className="dc-name">{c.key}</h3><DcStage k={k as 0 | 1 | 2} /></div>
                <div className="dc-price">
                  <DcRoll text={mode === "value" ? usd(d[c.key].value) : num(d[c.key].lines)} />
                  <span className="dc-unit">{mode === "value" ? "/ of open value" : "/ lines"}</span>
                </div>
              </div>
              <ul className="dc-rules">{c.rules.map((r) => <RuleRow key={r.text} r={r} />)}</ul>
              <div className="dc-btn">
                <Btn href={`/review#${c.key}`} tone={k === 0 ? "light" : "dark"} wide arrow>{`See the ${num(d[c.key].lines)} lines`}</Btn>
              </div>
            </article>
          ))}
        </div>
        <div className="dc-foot">
          <p>{`${num(d.Keep.lines)} lines keep and ${num(d.Reduce.lines)} reduce. Want the rule behind each one?`}</p>
          <Btn href="/math" tone="dark">Show the math</Btn>
        </div>
      </div>
    </section>
  );
}
