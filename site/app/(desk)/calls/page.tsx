import type { Metadata } from "next";
import CallsView from "@/components/desk/Calls";

export const metadata: Metadata = { title: "Calls", description: "The buyer's calls, kept as Issues in Supply Chain Orchestrator." };

export default function Page() {
  return <CallsView />;
}
