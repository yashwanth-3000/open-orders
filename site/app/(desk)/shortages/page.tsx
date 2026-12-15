import type { Metadata } from "next";
import ShortagesView from "@/components/desk/Shortages";

export const metadata: Metadata = { title: "Shortages", description: "The parts that run short before 31 January, what covers them, and the order-by dates." };

export default function Page() {
  return <ShortagesView />;
}
