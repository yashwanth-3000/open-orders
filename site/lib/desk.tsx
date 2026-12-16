"use client";
// The desk's shared state, held by the desk layout so it lives while the reader moves from page to page:
// the login, the answers already read (one review, one supplier notice), the toast and the tooltip.
// Moving between desk pages does not reload anything; Review again throws the answers away and every page
// that is open reads them again.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Issue, Notice, Review } from "./types";
import { setAsOf } from "./format";

export const OO = "/api/openorders/v1";
export const SCO_BI = "/api/SC/scbi/v1";
export const SCO_DATA = "/api/SC/scdata/v1";
const KEY = "oo-auth";
/** A request that has not answered in this long is given up, so nothing waits forever. */
export const TIMEOUT = 20000;

interface CallOpts { method?: string; body?: unknown; blob?: boolean; allowError?: boolean; timeout?: number }
export interface Tip { content: ReactNode; x: number; y: number }
// online: written by the hosted demo's setup (Setup.Demo), whose reset task undoes visitors' answers.
export interface DemoLogin { user: string; password: string; online?: boolean }
type Toast = { text: string; bad: boolean; id: number };

/** An answer that was not a success: the status, the message to show, and for 429 how long to wait. */
export class ApiError extends Error {
  status: number;
  retryAfter: number;
  constructor(message: string, status: number, retryAfter = 0) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
class SignedOut extends Error {}
export const isSignedOut = (e: unknown) => e instanceof SignedOut;

const sentence = (s: string) => {
  const t = s.trim();
  if (!t) return t;
  return t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? "" : ".");
};

/** The message an answer carries, in words a buyer can read: ours ({error}), SCO's ({Status, Message} or
 *  {errors, summary}); never raw ObjectScript errors or an HTML page. */
export function messageOf(status: number, body: any, text: string): string {
  const raw: string = typeof body === "object" && body
    ? String(body.error || body.Message || (Array.isArray(body.errors) && body.errors[0]?.error) || body.summary || "")
    : "";
  const generic = "The server could not answer just now (error " + status + ").";
  if (!raw) {
    if (status === 403) return "This login may not do this (error 403).";
    if (status === 404) return "Not found (error 404).";
    if (status === 503) return "The server is busy; try again in a minute (error 503).";
    return /^\s*</.test(text) || !text ? generic : generic;
  }
  if (/ERROR #\d+|<[a-z!]/i.test(raw)) {
    if (status === 401 || status === 403) return "This login may not do this (error " + status + ").";
    return generic;
  }
  return sentence(raw);
}

interface Desk {
  auth: string | null;
  user: string;
  ready: boolean;
  signIn: (user: string, password: string) => Promise<void>;
  signOut: (message?: string, bad?: boolean) => void;
  signOutMessage: { text: string; bad: boolean };
  demo: DemoLogin | null;
  demoChecked: boolean;
  api: <T = any>(path: string, opts?: CallOpts) => Promise<T>;
  review: () => Promise<Review>;
  notice: () => Promise<Notice>;
  /** Bumped by Review again: pages read their data again when it changes. */
  version: number;
  /** Bumped whenever a review is read: the date strip picks it up after another part of the page retried. */
  reviewRead: number;
  reviewAgain: () => Promise<void>;
  callsOpen: number | null;
  countCalls: (issues?: Issue[]) => void;
  flash: (text: string, bad?: boolean) => void;
  toast: Toast | null;
  closeToast: () => void;
  tip: Tip | null;
  showTip: (content: ReactNode, ev: { clientX: number; clientY: number }) => void;
  hideTip: () => void;
}

const Ctx = createContext<Desk | null>(null);
export function useDesk(): Desk {
  const d = useContext(Ctx);
  if (!d) throw new Error("useDesk outside the desk");
  return d;
}

/** Gives up on a promise after `ms`, with a message that says so. */
export function withTimeout<T>(p: Promise<T>, ms = TIMEOUT + 1000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new ApiError("The server did not answer within " + Math.round(ms / 1000) + " seconds.", 0)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

export function DeskProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [signOutMessage, setSignOutMessage] = useState({ text: "", bad: false });
  const [version, setVersion] = useState(0);
  const [reviewRead, setReviewRead] = useState(0);
  const [callsOpen, setCallsOpen] = useState<number | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [demo, setDemo] = useState<DemoLogin | null>(null);
  const [demoChecked, setDemoChecked] = useState(false);
  const cache = useRef<{ review?: Promise<Review>; notice?: Promise<Notice> }>({});
  const authRef = useRef<string | null>(null);

  // The login lives in sessionStorage: kept while the tab is open, forgotten when it closes.
  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    authRef.current = saved;
    setAuth(saved);
    setReady(true);
  }, []);

  // The Docker install and the online demo publish their login in demo.json; an install into someone's own
  // SCO has none, and the desk asks for an SCO login instead.
  useEffect(() => {
    let live = true;
    fetch("/openorders/demo.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live && j && typeof j.user === "string" && typeof j.password === "string") setDemo({ user: j.user, password: j.password, online: j.online === true }); })
      .catch(() => {})
      .finally(() => { if (live) setDemoChecked(true); });
    return () => { live = false; };
  }, []);

  const signOut = useCallback((message = "", bad = false) => {
    sessionStorage.removeItem(KEY);
    authRef.current = null;
    cache.current = {};
    setAuth(null);
    setCallsOpen(null);
    setTip(null);
    setToast(null);
    setSignOutMessage({ text: message, bad });
  }, []);

  const api = useCallback(async <T,>(path: string, opts: CallOpts = {}): Promise<T> => {
    const headers: Record<string, string> = { Authorization: "Basic " + authRef.current };
    const method = opts.method || "GET";
    if (opts.body || method === "POST") headers["Content-Type"] = "application/json";
    const ctl = new AbortController();
    const ms = opts.timeout ?? TIMEOUT;
    const timer = setTimeout(() => ctl.abort(), ms);
    let r: Response;
    try {
      r = await fetch(path, { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined, signal: ctl.signal });
    } catch (e: any) {
      clearTimeout(timer);
      if (ctl.signal.aborted) throw new ApiError("The server did not answer within " + Math.round(ms / 1000) + " seconds.", 0);
      throw new ApiError("Could not reach the server. Check the connection.", 0);
    }
    try {
      if (r.status === 401) {
        signOut("Your login was not accepted. Sign in again.", true);
        throw new SignedOut("not signed in");
      }
      if (opts.blob && r.ok) return (await r.blob()) as T;
      const t = await r.text();
      let body: any;
      try { body = t ? JSON.parse(t) : {}; } catch { body = null; }
      if (opts.allowError && body) return { status: r.status, body } as T;
      if (!r.ok || !body) {
        const wait = Number(body?.retryAfter || r.headers.get("Retry-After") || 0);
        throw new ApiError(r.ok ? "The server's answer could not be read." : messageOf(r.status, body, t), r.status, wait);
      }
      return body as T;
    } catch (e: any) {
      if (ctl.signal.aborted && !(e instanceof ApiError) && !(e instanceof SignedOut)) throw new ApiError("The server did not answer within " + Math.round(ms / 1000) + " seconds.", 0);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }, [signOut]);

  const review = useCallback(() => {
    if (!cache.current.review) {
      // A failed load is forgotten, so the next page or retry asks again instead of reusing the error.
      const p = api<Review>(OO + "/po-review").then((r) => { setAsOf(r.asOf); setReviewRead((n) => n + 1); return r; });
      cache.current.review = p;
      p.catch(() => { if (cache.current.review === p) cache.current.review = undefined; });
    }
    return cache.current.review;
  }, [api]);

  const notice = useCallback(() => {
    if (!cache.current.notice) {
      const p = api<Notice>(OO + "/suppliers");
      cache.current.notice = p;
      p.catch(() => { if (cache.current.notice === p) cache.current.notice = undefined; });
    }
    return cache.current.notice;
  }, [api]);

  const flash = useCallback((text: string, bad = false) => setToast(text ? { text, bad, id: Date.now() + Math.random() } : null), []);
  // A message stays about 6 seconds, a problem about 15; the reader can close either sooner.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast((cur) => (cur === toast ? null : cur)), toast.bad ? 15000 : 6000);
    return () => clearTimeout(t);
  }, [toast]);

  // The Calls tab carries the number of calls still open in SCO.
  const countCalls = useCallback((issues?: Issue[]) => {
    const count = (list: Issue[]) => setCallsOpen(list.filter((i) => i.uid.startsWith("BUY-") && i.status !== "closed").length);
    if (issues) count(issues);
    else api<Issue[]>(SCO_DATA + "/issues").then(count).catch(() => {});
  }, [api]);

  const signIn = useCallback(async (user: string, password: string) => {
    const token = btoa(unescape(encodeURIComponent(user + ":" + password)));
    let r: Response;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT);
    try {
      r = await fetch(OO + "/suppliers", { headers: { Authorization: "Basic " + token }, signal: ctl.signal });
    } catch {
      throw new Error(ctl.signal.aborted ? "The server did not answer within 20 seconds. Try again." : "Could not reach the server. Check the connection.");
    } finally { clearTimeout(timer); }
    if (!r.ok) {
      if (r.status === 401) throw new Error("User or password not accepted.");
      if (r.status === 403) throw new Error("This login may not read SCO data; it needs SC_Data_API:READ.");
      const t = await r.text().catch(() => "");
      let body: any = null;
      try { body = JSON.parse(t); } catch { /* not JSON */ }
      throw new Error(messageOf(r.status, body, t));
    }
    sessionStorage.setItem(KEY, token);
    authRef.current = token;
    cache.current = {};
    setSignOutMessage({ text: "", bad: false });
    setAuth(token);
  }, []);

  useEffect(() => { if (auth) countCalls(); }, [auth, countCalls]);

  const reviewAgain = useCallback(async () => {
    flash("Reviewing the open purchase orders again from the current SCO data…");
    try {
      const r = await api<any>(OO + "/po-review/refresh", { method: "POST", timeout: 90000 });
      const d = r.decisions || {}, i = r.issues || {};
      const n = (k: string) => (Array.isArray(i[k]) ? i[k].length : Number(i[k]) || 0);
      cache.current = {};
      setVersion((v) => v + 1);
      flash(`Reviewed again: ${d.Stop || 0} to stop, ${d.Switch || 0} to switch, ${d.Reduce || 0} to reduce, ${d.Ask || 0} to ask about. ` +
        `Calls: ${n("raised")} raised, ${n("updated")} updated, ${n("reopened")} reopened, ${n("closed")} closed, ${n("kept closed")} kept closed.`);
      countCalls();
    } catch (e: any) {
      if (e instanceof SignedOut) return;
      if (e instanceof ApiError && e.status === 429) {
        flash("Reviewed a moment ago; try again in " + (e.retryAfter || 20) + " s.");
        return;
      }
      flash("The review did not run: " + e.message, true);
    }
  }, [api, flash, countCalls]);

  const showTip = useCallback((content: ReactNode, ev: { clientX: number; clientY: number }) => {
    setTip({ content, x: Math.max(8, Math.min(ev.clientX + 12, window.innerWidth - 290)), y: ev.clientY + 14 });
  }, []);
  const hideTip = useCallback(() => setTip(null), []);
  const closeToast = useCallback(() => setToast(null), []);

  const user = useMemo(() => {
    if (!auth) return "";
    try { return decodeURIComponent(escape(atob(auth))).split(":")[0]; } catch { return ""; }
  }, [auth]);

  const value = useMemo<Desk>(() => ({
    auth, user, ready, signIn, signOut, signOutMessage, demo, demoChecked, api, review, notice, version, reviewRead, reviewAgain,
    callsOpen, countCalls, flash, toast, closeToast, tip, showTip, hideTip,
  }), [auth, user, ready, signIn, signOut, signOutMessage, demo, demoChecked, api, review, notice, version, reviewRead, reviewAgain, callsOpen, countCalls, flash, toast, closeToast, tip, showTip, hideTip]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export interface Loaded<T> { data: T | null; error: string | null; loading: boolean; reload: () => void }

/** Runs a load when the page opens, again after Review again or reload(), and keeps its error for the page
 *  to show. A load that has not finished after about 20 seconds fails with a message, so nothing hangs. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []): Loaded<T> {
  const { version, auth } = useDesk();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!auth) return;
    let live = true;
    setLoading(true);
    setError(null);
    withTimeout(load()).then((d) => { if (live) { setData(d); setError(null); setLoading(false); } })
      .catch((e) => {
        if (!live || e instanceof SignedOut) return;
        setError(e?.message || "Something went wrong.");
        setLoading(false);
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, auth, nonce, ...deps]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, loading, reload };
}
