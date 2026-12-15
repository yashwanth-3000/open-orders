import Link from "next/link";
import { Brand } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="lost">
      <Brand />
      <h1>This page is not part of the desk</h1>
      <p className="muted">The address may be old: the desk&apos;s pages are Review, Shortages, Suppliers, Calls, Lots, Dock humidity, Show the math and Print.</p>
      <div className="hero-actions"><Link className="button primary" href="/review">Open the review</Link><Link className="button" href="/">Home</Link></div>
    </div>
  );
}
