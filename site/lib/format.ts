// How numbers, money and days are written on every page.

export const NDASH = "–";
export const MIDDOT = "·";
export const TIMES = "×";
export const DIVIDE = "÷";
export const RSQUO = "’";
export const HELLIP = "…";

export function num(v: number | string | null | undefined, digits = 0): string {
  if (v == null || v === "") return NDASH;
  return Number(v).toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function usd(v: number | null | undefined): string {
  if (v == null) return NDASH;
  return (v < 0 ? "-$" : "$") + num(Math.abs(v), 0);
}

export function sum<T>(list: T[], key: keyof T): number {
  return list.reduce((a, x) => a + (Number(x[key]) || 0), 0);
}

function parseDay(s: string): Date {
  const p = String(s).slice(0, 10).split("-");
  return new Date(+p[0], +p[1] - 1, +p[2]);
}

// The day the data is as of; dates far from it (old lots, long expiries) carry their year.
let asOfDay = "2026-12-11";
export function setAsOf(day: string | null | undefined) {
  if (day) asOfDay = day;
}

export function dayName(s: string | null | undefined, withWeekday = true): string {
  if (!s) return NDASH;
  const d = parseDay(s);
  const o: Intl.DateTimeFormatOptions = withWeekday ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" };
  if (Math.abs(d.getTime() - parseDay(asOfDay).getTime()) > 180 * 864e5) o.year = "numeric";
  return d.toLocaleDateString("en-GB", o).replace(",", ""); // "Thu 14 Jan", "Sat 7 Oct 2028"
}

export function hourName(s: string | null | undefined): string {
  return s ? dayName(s) + " " + String(s).slice(11, 16) : NDASH;
}

export const shortId = (uid: string) => String(uid).slice(0, 8);
export const shortName = (name: string | null | undefined) => String(name || "").split(" (")[0];

export function pctText(v: number | null | undefined): string {
  if (v == null) return NDASH;
  const r = Math.round(Number(v) * 10) / 10;
  return num(r, r % 1 ? 1 : 0) + "%";
}
