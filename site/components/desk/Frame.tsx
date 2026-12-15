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
import { useDesk, useLoad } from "@/lib/desk";
import { dayName } from "@/lib/format";
import { SPRING } from "@/lib/motion";
import DotGrid from "@/components/DotGrid";
import { Band, RollText } from "@/components/air/kit";
import { Mark } from "@/components/air/marks";
import { Brand, Chevron, Close, Foot, PAGES, Refresh, SignOutIcon } from "@/components/ui";

function SignIn() {
  const { signIn, signOutMessage, demo, demoChecked } = useDesk();
  const [msg, setMsg] = useState(signOutMessage);
  const [busy, setBusy] = useState(false);
  const userRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => setMsg(signOutMessage), [signOutMessage]);
  // After signing out (or being signed out), the reader lands on the card, not at the top of an empty page.
  useEffect(() => { if (signOutMessage.text) headRef.current?.focus(); }, [signOutMessage]);
  function fill() {
    if (!demo || !userRef.current || !passRef.current) return;
    userRef.current.value = demo.user;
    passRef.current.value = demo.password;
    passRef.current.focus();
  }
  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const user = userRef.current!.value, pw = passRef.current!;
    setMsg({ text: "", bad: false }); setBusy(true);
    try { await signIn(user, pw.value); pw.value = ""; }
    catch (e: any) {
      setMsg({ text: e.message, bad: true });
      // The wrong password is selected, so typing replaces it.
      requestAnimationFrame(() => { pw.focus(); pw.select(); });
    } finally { setBusy(false); }
  }
  const hint = !demoChecked ? null : demo
    ? <p className="demo-hint" id="demo-hint"><span>Demo login: <b>{demo.user}</b> / <b>{demo.password}</b></span>
        <button type="button" className="small-btn" onClick={fill}>Fill in</button></p>
    : <p className="demo-hint muted" id="demo-hint">Sign in with a Supply Chain Orchestrator login that may read SCO data.</p>;
  return (
    <section id="signin" className="signin">
      <DotGrid calmCentre={0.85} />
      <form id="signin-form" className="signin-card" onSubmit={submit} aria-labelledby="signin-title">
        <Link className="signin-logo" href="/" aria-label="Open Orders home"><Mark size={20} /><span>Open Orders</span></Link>
        <p className="pill"><b>CrunchCo</b><span>Inbound buying desk</span></p>
        <h1 id="signin-title" ref={headRef} tabIndex={-1}>Sign in to the desk</h1>
        <p className="muted">Every open purchase order line checked against what the baskets need up to 31 January. Sign in with your Supply Chain Orchestrator login.</p>
        {hint}
        <label>User <input name="user" ref={userRef} autoComplete="username" required /></label>
        <label>Password <input name="password" ref={passRef} type="password" autoComplete="current-password" required aria-describedby="signin-error" /></label>
        <button type="submit" className="primary big" disabled={busy} aria-busy={busy || undefined}><RollText text={busy ? "Signing in…" : "Sign in"} /></button>
        <p id="signin-error" className={msg.bad ? "error" : "signin-note"} role={msg.bad ? "alert" : "status"}>
          {msg.text}{msg.bad && msg.text && demo ? " The demo login is " + demo.user + " / " + demo.password + "." : ""}
        </p>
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
  const { review, reviewRead } = useDesk();
  const { data: r, error, reload } = useLoad(review, [reviewRead]);
  return (
    <div className="strip">
      <Pixels seed={7} />
      {error && !r ? (
        <p className="strip-error"><span>The date of the data could not be read.</span>
          <button type="button" className="strip-retry" onClick={reload}>Try again</button></p>
      ) : (
        <p><span id="asof">{r ? "Data as of " + dayName(r.asOf) : ""}</span><i aria-hidden="true" />
          <span id="horizon-text">{r ? "need projected to " + dayName(r.horizon, false) + " " + r.horizon.slice(0, 4) : ""}</span></p>
      )}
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
  const [more, setMore] = useState({ left: false, right: false });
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
  // Where the tabs do not all fit, an arrow and a fade show on the side where more of them are.
  useEffect(() => {
    const nav = tabs.current;
    if (!nav) return;
    const check = () => setMore({ left: nav.scrollLeft > 4, right: nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4 });
    check();
    nav.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(nav);
    return () => { nav.removeEventListener("scroll", check); ro.disconnect(); };
  }, []);
  const nudge = (by: number) => tabs.current?.scrollBy({ left: by, behavior: "smooth" });
  return (
    <header className={"top" + (down ? " down" : "")}>
      <Strip />
      <div className="top-bar">
        <div className="top-inner">
          <Brand />
          <LayoutGroup id="desk-tabs">
            <div className={"tabs-box" + (more.left ? " more-left" : "") + (more.right ? " more-right" : "")}>
            {more.left && <button type="button" className="tabs-more left" tabIndex={-1} aria-hidden="true" onClick={() => nudge(-160)}><Chevron /></button>}
            <nav className="tabs" aria-label="Pages" ref={tabs}>
              {PAGES.map(([k, label]) => (
                <Link key={k} href={"/" + k} data-v={k} aria-current={k === current ? "page" : undefined}
                  aria-label={k === "calls" && callsOpen ? "Calls, " + callsOpen + " open" : undefined}>
                  {/* The pill is one element that moves: Motion animates it from the old tab to the new one. */}
                  {k === current && <motion.span layoutId="tab-ink" className="tab-ink on" transition={SPRING} />}
                  <span>{label}</span>
                  {k === "calls" && !!callsOpen && <span className="count" id="calls-count" aria-hidden="true">{callsOpen}</span>}
                </Link>
              ))}
            </nav>
            {more.right && <button type="button" className="tabs-more right" tabIndex={-1} aria-hidden="true" onClick={() => nudge(160)}><Chevron /></button>}
            </div>
          </LayoutGroup>
          <div className="top-end">
            <button className="primary small" id="review-again" title="Review the open purchase orders again from the current SCO data"
              aria-label={busy ? "Reviewing again" : "Review again"} disabled={busy} aria-busy={busy || undefined}
              onClick={async () => { setBusy(true); try { await reviewAgain(); } finally { setBusy(false); } }}>
              <Refresh /><RollText text={busy ? "Reviewing…" : "Review again"} />
            </button>
            <button id="signout" className="quiet icon" title="Sign out" onClick={() => signOut("Signed out.")}>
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
  useEffect(() => {
    if (!toast) return;
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") closeToast(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toast, closeToast]);
  return (
    <div className="flash-region" aria-live={toast?.bad ? "assertive" : "polite"}>
      <AnimatePresence>
        {toast && (
          <motion.div key={toast.id} id="flash" className={"flash" + (toast.bad ? " bad" : "")} role={toast.bad ? "alert" : "status"}
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={SPRING}>
            <p>{toast.text}</p>
            <button type="button" className="flash-close" aria-label="Close this message" onClick={closeToast}><Close /></button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Tooltip() {
  const { tip, hideTip } = useDesk();
  // A tapped or focused mark's tooltip closes on a tap elsewhere, on Escape and when the page scrolls.
  useEffect(() => {
    if (!tip) return;
    const down = (ev: PointerEvent) => { if (!(ev.target as Element)?.closest?.("[data-tip]")) hideTip(); };
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") hideTip(); };
    // A focused mark keeps its tooltip while the page scrolls it into view; a hovered one loses it.
    const scroll = () => { if (!document.activeElement?.closest?.("[data-tip]")) hideTip(); };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => { window.removeEventListener("pointerdown", down); window.removeEventListener("keydown", key); window.removeEventListener("scroll", scroll); };
  }, [tip, hideTip]);
  return (
    <AnimatePresence>
      {tip && (
        <motion.div id="tooltip" className="tooltip" role="tooltip" style={{ left: tip.x, top: tip.y }}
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
