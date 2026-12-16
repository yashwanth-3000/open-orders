import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { Brand } from "@/components/ui";

export const metadata: Metadata = { title: "Page not found" };

const PAGES: [string, string][] = [
  ["Review", "/review"], ["Shortages", "/shortages"], ["Suppliers", "/suppliers"], ["Calls", "/calls"],
  ["Supplier messages", "/messages"], ["Lots", "/lots"], ["Dock humidity", "/dock"], ["Show the math", "/math"], ["Print", "/print"],
];

export default function NotFound() {
  return (
    <div className="lost">
      <Brand />
      <h1>This page is not part of the desk</h1>
      <p className="muted">
        The address may be old: the desk&apos;s pages are{" "}
        {PAGES.map(([label, href], i) => (
          <Fragment key={href}>
            {i > 0 && (i === PAGES.length - 1 ? " and " : ", ")}
            <Link href={href}>{label}</Link>
          </Fragment>
        ))}
        .
      </p>
      <div className="hero-actions"><Link className="button primary" href="/review">Open the review</Link><Link className="button" href="/">Home</Link></div>
    </div>
  );
}
