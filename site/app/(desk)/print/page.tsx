import type { Metadata } from "next";
import PrintView from "@/components/desk/Print";

export const metadata: Metadata = { title: "Print", description: "Print the buyer's call sheet as a PDF." };

export default function Page() {
  return <PrintView />;
}
