"use client";
// The frame every desk page shares, drawn as the home page's bar after the Air template: a 26px line with the
// date of the data over a 78px bar (black at 50% under an 8px blur), the logo, the page tabs, "Review again"
// and sign-out; then the 1200px column between two rails, a hatched band and the foot. It is the desk layout,
// so it stays mounted while the reader moves from page to page: only the page inside it changes, and the pill
// behind the tabs slides to the new tab. The sign-in screen, the toast and the tooltip live here too.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useDesk } from "@/lib/desk";
import { dayName } from "@/lib/format";
import { SPRING } from "@/lib/motion";
import DotGrid from "@/components/DotGrid";
import { Band, RollText } from "@/components/air/kit";
import { Mark } from "@/components/air/marks";
import { Brand, Foot, PAGES, Refresh, SignOutIcon } from "@/components/ui";

function SignIn() {
  const { signIn, signOutMessage } = useDesk();
  const [error, setError] = useState(signOutMessage);
  const [busy, setBusy] = useState(false);
  useEffect(() => setError(signOutMessage), [signOutMessage]);
  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = ev.currentTarget, user = (f.elements.namedItem("user") as HTMLInputElement).value;
    const pw = f.elements.namedItem("password") as HTMLInputElement;
    setError(""); setBusy(true);
    try { await signIn(user, pw.value); pw.value = ""; } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  return (
    <section id="signin" className="signin">
      <DotGrid calmCentre={0.85} />
      <form id="signin-form" className="signin-card" onSubmit={submit}>
        <Link className="signin-logo" href="/" aria-label="Open Orders home"><Mark size={20} /><span>Open Orders</span></Link>
        <p className="pill"><b>CrunchCo</b><span>Inbound buying desk</span></p>
        <h1>Sign in to the desk</h1>
        <p className="muted">Every open purchase order line checked against what the baskets need up to 31 January. Sign in with your Supply Chain Orchestrator login.</p>
        <label>User <input name="user" autoComplete="username" required /></label>
        <label>Password <input name="password" type="password" autoComplete="current-password" required /></label>
        <button type="submit" className="primary big" disabled={busy} aria-busy={busy || undefined}><RollText text="Sign in" /></button>
        <p id="signin-error" className="error" role="alert">{error}</p>
        <p className="muted small">Your login stays in this browser tab and is forgotten when the tab closes. <Link href="/">Back to the home page</Link></p>
      </form>
    </section>
  );
}

/** Two rows of small squares either side of the date line, as on the home page; a few light and go out. */
function Pixels({ seed }: { seed: number }) {
  const [lit, setLit] = useState<number[]>([]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let k = seed;
    const t = setInterval(() => {
      if (document.hidden) return;
      k = (k * 9301 + 49297) % 233280;
      setLit([k % 16, (k >> 3) % 16, (k >> 6) % 16]);
    }, 1400);
    return () => clearInterval(t);
  }, [seed]);
  return <span className="pixels" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} className={lit.includes(i) ? "on" : undefined} />)}</span>;
}

function Strip() {
  const { review, version } = useDesk();
  const [text, setText] = useState<[string, string] | null>(null);
  useEffect(() => {
    review().then((r) => setText(["Data as of " + dayName(r.asOf), "need projected to " + dayName(r.horizon, false) + " " + r.horizon.slice(0, 4)])).catch(() => {});
  }, [review, version]);
  return (
    <div className="strip">
      <Pixels seed={7} />
      <p><span id="asof">{text?.[0]}</span><i aria-hidden="true" /><span id="horizon-text">{text?.[1]}</span></p>
      <Pixels seed={31} />
    </div>
  );
}

function Bar() {
  const { callsOpen, reviewAgain, signOut } = useDesk();
  const path = usePathname();
  const current = path.replace(/\/$/, "").split("/").pop();
  const [busy, setBusy] = useState(false);
  const [down, setDown] = useState(false);
  const tabs = useRef<HTMLElement>(null);
  // As on the home page, the date line slides away once the page is scrolled.
  useEffect(() => {
    let queued = false;
    const spy = () => { queued = false; setDown(window.scrollY > 26); };
    const on = () => { if (!queued) { queued = true; requestAnimationFrame(spy); } };
    window.addEventListener("scroll", on, { passive: true });
    spy();
    return () => window.removeEventListener("scroll", on);
  }, []);
  // Where the tabs scroll sideways (tablet and phone), the current one is brought into view.
  useEffect(() => {
    const nav = tabs.current, on = nav?.querySelector<HTMLElement>("a[aria-current]");
    if (nav && on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  }, [current]);
  return (
    <header className={"top" + (down ? " down" : "")}>
      <Strip />
      <div className="top-bar">
        <div className="top-inner">
          <Brand />
          <LayoutGroup id="desk-tabs">
            <nav className="tabs" aria-label="Pages" ref={tabs}>
              {PAGES.map(([k, label]) => (
                <Link key={k} href={"/" + k} data-v={k} aria-current={k === current ? "page" : undefined}>
                  {/* The pill is one element that moves: Motion animates it from the old tab to the new one. */}
                  {k === current && <motion.span layoutId="tab-ink" className="tab-ink on" transition={SPRING} />}
                  <span>{label}</span>
                  {k === "calls" && !!callsOpen && <span className="count" id="calls-count" title="Open calls">{callsOpen}</span>}
                </Link>
              ))}
            </nav>
          </LayoutGroup>
          <div className="top-end">
            <button className="primary small" id="review-again" title="Review the open purchase orders again from the current SCO data"
              disabled={busy} aria-busy={busy || undefined}
              onClick={async () => { setBusy(true); await reviewAgain(); setBusy(false); }}>
              <Refresh /><RollText text="Review again" />
            </button>
            <button id="signout" className="quiet icon" title="Sign out" onClick={() => signOut("")}>
              <SignOutIcon /><span className="sr">Sign out</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

function Toast() {
  const { toast, closeToast } = useDesk();
  return (
    <AnimatePresence>
      {toast && (
        <motion.p key={toast.text} id="flash" className={"flash" + (toast.bad ? " bad" : "")} role="status" onClick={closeToast}
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={SPRING}>
          {toast.text}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

function Tooltip() {
  const { tip } = useDesk();
  return (
    <AnimatePresence>
      {tip && (
        <motion.div id="tooltip" className="tooltip" style={{ left: tip.x, top: tip.y }}
          initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}>
          {tip.content}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function Frame({ children }: { children: ReactNode }) {
  const { auth, ready } = useDesk();
  // Until the saved login has been read, nothing is drawn, so the sign-in form never flashes for a reader who is signed in.
  if (!ready) return null;
  if (!auth) return <MotionConfig reducedMotion="user"><SignIn /></MotionConfig>;
  return (
    <MotionConfig reducedMotion="user">
    <div id="app" className="shell desk">
      <Bar />
      <div className="sheet">
        <main>
          {children}
        </main>
      </div>
      <Band />
      <Foot />
      <Toast />
      <Tooltip />
    </div>
    </MotionConfig>
  );
}
