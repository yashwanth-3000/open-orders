"use client";
// Questions, as on Air: the heading in the left third; the questions in the right two thirds, each an 84px
// row between hairlines that opens to its answer; dashed guides above and below the list.

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { SNAP, useFigures } from "@/lib/figures";
import { num, usd } from "@/lib/format";
import { ChevronDown, Guides } from "./kit";

export default function Faq() {
  const fig = useFigures();
  const [open, setOpen] = useState<number | null>(null);
  const items: [string, string][] = [
    ["What data does it run on?", `The CrunchCo Holiday Rush data in InterSystems Supply Chain Orchestrator: ${num(fig.lines)} open purchase order lines, ${num(SNAP.parts)} parts, ${num(SNAP.suppliers)} suppliers and ${num(SNAP.shipments)} delivered shipments, with need projected to 31 Jan.`],
    ["Does it change anything in SCO?", "No. It reads orders, stock and demand. The only thing it writes is a call for the buyer, kept as an Issue in SCO, which the buyer closes with a note."],
    ["How is a decision worked out?", `Each line is checked against what will be used by 31 Jan after stock and earlier deliveries. Lines with no use stop (${num(fig.decisions.Stop.lines)} of them, ${usd(fig.decisions.Stop.value)}), and some switch to a part that runs short. Show the math lists every rule.`],
    ["Why calls and not automatic changes?", "Cancelling or switching an order is a conversation with the supplier. Open Orders groups everything to change with one supplier into one call, so the buyer makes it once."],
    ["Can I see it without signing in?", "This page, yes: it shows the review of the contest dataset as it was built. The desk asks for an SCO login and then reads the figures live. On the online demo, the sign-in card shows the demo login to use."],
  ];
  return (
    <section className="a-section a-faq" id="faq" aria-labelledby="faq-title">
      <div className="a-col a-faq-in">
        <div className="a-faq-guides" aria-hidden><Guides at={[33.333, 66.667]} /></div>
        <h2 className="a-h2" id="faq-title">Questions?<br />Answered.</h2>
        <div className="a-faq-list">
          {items.map(([q, a], i) => (
            <div key={i} className={"a-faq-item" + (open === i ? " open" : "")}>
              <h3>
                <button type="button" aria-expanded={open === i} aria-controls={"faq-" + i} onClick={() => setOpen(open === i ? null : i)}>
                  <span>{q}</span>
                  <motion.span className="a-faq-chev" animate={{ rotate: open === i ? 180 : 0 }} transition={{ type: "spring", bounce: 0, duration: 0.4 }}><ChevronDown /></motion.span>
                </button>
              </h3>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div id={"faq-" + i} className="a-faq-answer" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                    transition={{ type: "spring", bounce: 0, duration: 0.4 }}>
                    <p className="a-text">{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
