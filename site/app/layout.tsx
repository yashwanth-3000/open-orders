import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "@/styles/app.css";
import "@/styles/motion.css";
import "@/styles/air.css";
import "@/styles/air/frame.css";
import "@/styles/air/features.css";
import "@/styles/air/process.css";
import "@/styles/air/results.css";
import "@/styles/air/trust.css";
import "@/styles/air/decisions.css";
import "@/styles/air/data.css";
import "@/styles/air/calls.css";
import "@/styles/air/pages.css";
import "@/styles/air/cta.css";

// Both faces ship with the pages (SIL Open Font License, fonts/OFL.txt); nothing is fetched from a font service.
const sans = localFont({ src: "./fonts/inter-latin.woff2", weight: "100 900", variable: "--font-sans", display: "swap" });
const mono = localFont({ src: "./fonts/geist-mono-latin.woff2", weight: "100 900", variable: "--font-mono", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: "Open Orders · the buying desk for the holiday rush", template: "%s · Open Orders" },
  description:
    "Open Orders checks every open purchase order in InterSystems Supply Chain Orchestrator against what will be used, and gives the buyer one decision per line: stop, switch, reduce, ask or keep.",
  icons: { icon: "/openorders/icon.png", apple: "/openorders/apple-icon.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#000000", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
