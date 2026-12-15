import type { Metadata } from "next";
import LotsView from "@/components/desk/Lots";

export const metadata: Metadata = { title: "Lots", description: "The next lot of an item to ship, first expiring first out, and the lots passed over." };

export default function Page() {
  return <LotsView />;
}
