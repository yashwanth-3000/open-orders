import type { Metadata } from "next";
import SuppliersView from "@/components/desk/Suppliers";

export const metadata: Metadata = { title: "Suppliers", description: "How many days of notice each supplier needs, and its on-time delivery from SCO's KPI." };

export default function Page() {
  return <SuppliersView />;
}
