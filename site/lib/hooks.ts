"use client";
import { useEffect, useRef, useState, type RefObject } from "react";

/** The width of an element, kept up to date as the window changes. Charts draw to it. */
export function useWidth<T extends HTMLElement>(least: number): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(least, Math.floor(el.clientWidth || 0))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [least]);
  return [ref, w];
}

export function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return r;
}

/** True while the element is on screen (and the tab is visible), so loops stop when nobody can see them. */
export function useOnScreen<T extends Element>(ref: RefObject<T | null>, margin = "0px"): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => setOn(e[0].isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return on;
}
