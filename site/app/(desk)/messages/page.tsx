import type { Metadata } from "next";
import MessagesView from "@/components/desk/Messages";

export const metadata: Metadata = { title: "Supplier messages", description: "OASIS UBL 2.1 documents exchanged with the suppliers through Supply Chain Orchestrator's production." };

export default function Page() {
  return <MessagesView />;
}
