import type { Metadata } from "next";
import DockView from "@/components/desk/Dock";

export const metadata: Metadata = { title: "Dock humidity", description: "Receiving dock humidity from the weather forecast, and the deliveries that would wait on a damp dock." };

export default function Page() {
  return <DockView />;
}
