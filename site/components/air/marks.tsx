// Small marks drawn for the home page: the Open Orders mark, and one wordmark glyph per supplier for the logo
// strip and the calls selector. They are simple shapes of our own, 16px on a 16px grid.

export function Mark({ size = 17 }: { size?: number }) {
  // Two stacked sheets, the top one with a tick cut out: an order, checked.
  return (
    <svg width={size} height={size * 16 / 17} viewBox="0 0 17 16" fill="none" aria-hidden>
      <rect x="0.5" y="3.5" width="12" height="12" rx="2.5" fill="#fafafa" fillOpacity="0.35" />
      <rect x="4" y="0" width="13" height="13" rx="3" fill="#fafafa" />
      <path d="M7.5 6.8l2 2 3.6-3.8" stroke="#000" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const GLYPHS: Record<string, React.ReactNode> = {
  // North Pole Confections: a star
  "SUP-0001": <path d="M8 0.8l1.9 4.6 4.9.4-3.7 3.2 1.1 4.8L8 11.3l-4.2 2.5 1.1-4.8L1.2 5.8l4.9-.4z" fill="currentColor" />,
  // Golden Oven Bakery: an oven door
  "SUP-0002": <><path d="M1 15V7a7 7 0 0 1 14 0v8z" fill="currentColor" /><rect x="5" y="8" width="6" height="4" rx="1" fill="#000" /></>,
  // Cocoa Ridge Chocolatiers: two ridges
  "SUP-0003": <path d="M0.5 14.5l5-9 3 5 2.5-4 4.5 8z" fill="currentColor" />,
  // Harvest Hollow Nut Co.: a nut
  "SUP-0004": <><ellipse cx="8" cy="9" rx="5.5" ry="6.2" fill="currentColor" /><path d="M8 3v12" stroke="#000" strokeWidth="1.3" /></>,
  // Prairie Crunch Snacks: three stalks
  "SUP-0005": <path d="M3 15V5M8 15V1.5M13 15V5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />,
  // Ribbon & Box Packaging: a wrapped box
  "SUP-0006": <><rect x="1" y="4" width="14" height="11" rx="1.5" fill="currentColor" /><path d="M8 4v11M1 9h14" stroke="#000" strokeWidth="1.4" /></>,
};

/** A supplier as a wordmark: its glyph and a short name. */
export function Wordmark({ id, name, size = 18 }: { id: string; name: string; size?: number }) {
  return (
    <span className="a-wordmark" style={{ fontSize: size }}>
      <svg width={size * 0.95} height={size * 0.95} viewBox="0 0 16 16" aria-hidden>{GLYPHS[id] ?? <circle cx="8" cy="8" r="7" fill="currentColor" />}</svg>
      <span>{shortName(name)}</span>
    </span>
  );
}

export function shortName(name: string) {
  return name.replace(/ (Confections|Bakery|Chocolatiers|Nut Co\.|Snacks|Packaging)$/, "");
}
