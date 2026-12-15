"use client";
import Link from "next/link";
import { useEffect } from "react";
import { RollText } from "@/components/air/kit";

// If a page breaks, the bar, the tabs and the sign-out stay usable, and the buyer gets a way forward.
export default function DeskError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <section className="view">
      <header className="view-head"><h1>This page did not open</h1>
        <p className="muted">Something went wrong while drawing it. Nothing in SCO was changed. Try again; if it keeps happening, go back to the review.</p></header>
      <div className="hero-actions"><button type="button" className="primary big" onClick={reset}><RollText text="Try again" /></button><Link className="button big" href="/review"><RollText text="Open the review" /></Link></div>
    </section>
  );
}
