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

interface CallOpts { method?: string; body?: unknown; blob?: boolean; allowError?: boolean }
export interface Tip { content: ReactNode; x: number; y: number }

interface Desk {
  auth: string | null;
  ready: boolean;
  signIn: (user: string, password: string) => Promise<void>;
  signOut: (message?: string) => void;
  signOutMessage: string;
  api: <T = any>(path: string, opts?: CallOpts) => Promise<T>;
  review: () => Promise<Review>;
  notice: () => Promise<Notice>;
  /** Bumped by Review again: pages read their data again when it changes. */
  version: number;
  reviewAgain: () => Promise<void>;
  callsOpen: number | null;
  countCalls: (issues?: Issue[]) => void;
  flash: (text: string, bad?: boolean) => void;
  toast: { text: string; bad: boolean } | null;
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

class SignedOut extends Error {}

export function DeskProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [signOutMessage, setSignOutMessage] = useState("");
  const [version, setVersion] = useState(0);
  const [callsOpen, setCallsOpen] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const cache = useRef<{ review?: Promise<Review>; notice?: Promise<Notice> }>({});
  const authRef = useRef<string | null>(null);

  // The login lives in sessionStorage: kept while the tab is open, forgotten when it closes.
  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    authRef.current = saved;
    setAuth(saved);
    setReady(true);
  }, []);

  const signOut = useCallback((message = "") => {
    sessionStorage.removeItem(KEY);
    authRef.current = null;
    cache.current = {};
    setAuth(null);
    setCallsOpen(null);
    setSignOutMessage(message);
  }, []);

  const api = useCallback(async <T,>(path: string, opts: CallOpts = {}): Promise<T> => {
    const headers: Record<string, string> = { Authorization: "Basic " + authRef.current };
    if (opts.body) headers["Content-Type"] = "application/json";
    const r = await fetch(path, { method: opts.method || "GET", headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    if (r.status === 401) {
      signOut("Your login was not accepted. Sign in again.");
      throw new SignedOut("not signed in");
    }
    if (opts.blob && r.ok) return (await r.blob()) as T;
    const t = await r.text();
    let body: any;
    try { body = t ? JSON.parse(t) : {}; } catch { body = { error: r.status + " " + r.statusText }; }
    if (opts.allowError) return { status: r.status, body } as T;
    if (!r.ok) throw new Error(body.error || body.summary || r.status + " " + r.statusText);
    return body as T;
  }, [signOut]);

  const review = useCallback(() => {
    if (!cache.current.review) {
      // A failed load is forgotten, so the next page or retry asks again instead of reusing the error.
      cache.current.review = api<Review>(OO + "/po-review").then((r) => { setAsOf(r.asOf); return r; });
      cache.current.review.catch(() => { cache.current.review = undefined; });
    }
    return cache.current.review;
  }, [api]);

  const notice = useCallback(() => {
    if (!cache.current.notice) {
      cache.current.notice = api<Notice>(OO + "/suppliers");
      cache.current.notice.catch(() => { cache.current.notice = undefined; });
    }
    return cache.current.notice;
  }, [api]);

  const flash = useCallback((text: string, bad = false) => setToast(text ? { text, bad } : null), []);
  useEffect(() => {
    if (!toast || toast.bad) return;
    const t = setTimeout(() => setToast((cur) => (cur === toast ? null : cur)), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  // The Calls tab carries the number of calls still open in SCO.
  const countCalls = useCallback((issues?: Issue[]) => {
    const count = (list: Issue[]) => setCallsOpen(list.filter((i) => i.uid.startsWith("BUY-") && i.status !== "closed").length);
    if (issues) count(issues);
    else api<Issue[]>(SCO_DATA + "/issues").then(count).catch(() => {});
  }, [api]);

  const signIn = useCallback(async (user: string, password: string) => {
    const token = btoa(user + ":" + password);
    const r = await fetch(OO + "/suppliers", { headers: { Authorization: "Basic " + token } });
    if (!r.ok) throw new Error(r.status === 401 ? "User or password not accepted." : "The server answered " + r.status + ".");
    sessionStorage.setItem(KEY, token);
    authRef.current = token;
    cache.current = {};
    setSignOutMessage("");
    setAuth(token);
  }, []);

  useEffect(() => { if (auth) countCalls(); }, [auth, countCalls]);

  const reviewAgain = useCallback(async () => {
    flash("Reviewing the open purchase orders again from the current SCO data…");
    try {
      const r = await api<any>(OO + "/po-review/refresh", { method: "POST" });
      const d = r.decisions || {}, i = r.issues || {};
      const n = (k: string) => (i[k] || []).length;
      cache.current = {};
      setVersion((v) => v + 1);
      flash(`Reviewed again: ${d.Stop || 0} to stop, ${d.Switch || 0} to switch, ${d.Reduce || 0} to reduce, ${d.Ask || 0} to ask about. ` +
        `Calls: ${n("raised")} raised, ${n("updated")} updated, ${n("closed")} closed, ${n("kept closed")} kept closed.`);
      countCalls();
    } catch (e: any) {
      if (!(e instanceof SignedOut)) flash("The review failed: " + e.message, true);
    }
  }, [api, flash, countCalls]);

  const showTip = useCallback((content: ReactNode, ev: { clientX: number; clientY: number }) => {
    setTip({ content, x: Math.min(ev.clientX + 12, window.innerWidth - 290), y: ev.clientY + 14 });
  }, []);
  const hideTip = useCallback(() => setTip(null), []);
  const closeToast = useCallback(() => setToast(null), []);

  const value = useMemo<Desk>(() => ({
    auth, ready, signIn, signOut, signOutMessage, api, review, notice, version, reviewAgain,
    callsOpen, countCalls, flash, toast, closeToast, tip, showTip, hideTip,
  }), [auth, ready, signIn, signOut, signOutMessage, api, review, notice, version, reviewAgain, callsOpen, countCalls, flash, toast, closeToast, tip, showTip, hideTip]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Runs a load when the page opens, again after Review again, and keeps its error for the page to show. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []): { data: T | null; error: string | null } {
  const { version, auth } = useDesk();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!auth) return;
    let live = true;
    load().then((d) => { if (live) { setData(d); setError(null); } })
      .catch((e) => { if (live && e.message !== "not signed in") setError("Could not load this: " + e.message); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, auth, ...deps]);
  return { data, error };
}
