import { DeskProvider } from "@/lib/desk";
import Frame from "@/components/desk/Frame";

// The eight desk pages share this layout. It is kept while the reader moves between them, so the login,
// the data already read and the bar stay put; only the page in the middle changes.
export default function DeskLayout({ children }: { children: React.ReactNode }) {
  return (
    <DeskProvider>
      <Frame>{children}</Frame>
    </DeskProvider>
  );
}
