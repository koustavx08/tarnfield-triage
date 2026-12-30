import { LABELS, MONEY } from "./facts";

export const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
export const shortMoney = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : money(n));
export const date = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: typeof d === "string" && d.length === 10 ? "UTC" : "America/New_York" });
export const dateTime = (d: Date | string) => new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET";
export function since(from: Date | string, to: Date | string = new Date()) {
  const m = Math.max(0, Math.round((+new Date(to) - +new Date(from)) / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} hour${h === 1 ? "" : "s"}` : `${Math.round(h / 24)} days`;
}
export function show(field: string, v: unknown): string {
  if (v == null || v === "") return "Not given";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return MONEY.includes(field) ? money(v) : /year/.test(field) && field !== "years_in_business" ? String(v) : v.toLocaleString("en-US");
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return date(String(v));
  return String(v);
}
export const label = (f: string) => LABELS[f] ?? f;
export const ACTIONS: Record<string, string> = { quote: "Quote", decline: "Decline", refer: "Refer", ask: "Ask the broker" };
export const STATUS: Record<string, string> = {
  reading: "Agents reading", check: "Assistant to check", broker: "Waiting on broker", underwriter: "Ready for underwriter", referred: "Referred", quoted: "Quoted", declined: "Declined",
};
