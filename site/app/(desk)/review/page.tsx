import type { Metadata } from "next";
import ReviewView from "@/components/desk/Review";

export const metadata: Metadata = { title: "Review", description: "Every open purchase order line and the decision for it: stop, switch, reduce, ask or keep." };

export default function Page() {
  return <ReviewView />;
}
