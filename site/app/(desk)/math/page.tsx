import type { Metadata } from "next";
import MathView from "@/components/desk/Math";

export const metadata: Metadata = { title: "Show the math", description: "Every number on the desk, how it is worked out, and the API calls behind it." };

export default function Page() {
  return <MathView />;
}
