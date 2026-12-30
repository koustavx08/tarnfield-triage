import { z } from "zod";

export const FIELDS = {
  insured_name: "Insured", tax_id: "Tax ID", operations: "Operations", years_in_business: "Years in business", annual_revenue: "Annual revenue",
  employees: "Employees", alcohol_sales: "Alcohol sales", subcontracted_work: "Subcontracted work", coverage: "Coverage requested",
  effective_date: "Effective date", stated_tiv: "Total insured value (application)", current_carrier: "Current carrier",
  expiring_premium: "Expiring premium", target_premium: "Target premium",
} as const;
export type FieldKey = keyof typeof FIELDS;
export const MONEY: string[] = ["annual_revenue", "stated_tiv", "expiring_premium", "target_premium", "building", "contents", "business_income", "total", "paid", "reserve", "incurred"];
const NUMERIC: string[] = [...MONEY, "employees", "years_in_business", "year_built", "roof_year", "sqft"];

const num = z.number().nullable();
const text = z.string().nullable();
export const LocationData = z.object({
  number: z.number().int(), address: text, city: text, state: text, zip: text, occupancy: text, construction: text,
  year_built: num, roof_year: num, sqft: num, sprinklered: z.enum(["yes", "no", "partial"]).nullable(), building: num, contents: num, business_income: num, total: num,
});
export const LossesData = z.object({ carrier: text, valued_on: z.string().describe("YYYY-MM-DD").nullable(), years: z.array(z.object({ year: z.number().int(), premium: num })) });
export const ClaimData = z.object({ date: z.string().describe("YYYY-MM-DD").nullable(), line: text, cause: text, paid: num, reserve: num, incurred: num, open: z.boolean() });
export type LocationData = z.infer<typeof LocationData>;
export type LossesData = z.infer<typeof LossesData>;
export type ClaimData = z.infer<typeof ClaimData>;

export const LABELS: Record<string, string> = {
  ...FIELDS, number: "Location", address: "Address", city: "City", state: "State", zip: "ZIP", occupancy: "Occupancy", construction: "Construction",
  year_built: "Year built", roof_year: "Roof year", sqft: "Square feet", sprinklered: "Sprinklers", building: "Building", contents: "Contents",
  business_income: "Business income", total: "Total", carrier: "Carrier", valued_on: "Valued on", date: "Date", line: "Line", cause: "Cause",
  paid: "Paid", reserve: "Reserve", incurred: "Incurred", open: "Open",
};

export type Fact = { id: string; kind: "field" | "location" | "losses" | "claim"; key: FieldKey | null; data: Record<string, unknown>; doc_id: string; locator: string; quote: string; verified: boolean };
export type Correction = { fact_id: string; field: string; old_value: unknown; new_value: unknown; reason: string; user_id: string; at: Date };

/** Turns what a person typed into the type the field needs. */
export function parseValue(field: string, raw: string): unknown {
  const s = raw.trim();
  if (!s) return null;
  if (NUMERIC.includes(field)) {
    const n = Number(s.replace(/[$,\s]/g, ""));
    if (!Number.isFinite(n) || n < 0) throw new Error(`${LABELS[field]} must be a number.`);
    return n;
  }
  if (["effective_date", "valued_on", "date"].includes(field)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new Error(`${LABELS[field]} must be a date like 2027-03-01.`);
    return s;
  }
  if (field === "sprinklered") {
    if (!["yes", "no", "partial"].includes(s.toLowerCase())) throw new Error("Sprinklers must be yes, no or partial.");
    return s.toLowerCase();
  }
  return s;
}

/** Facts as they stand now: what the agent read, with people's corrections on top. */
export function applyCorrections(facts: Fact[], corrections: Correction[]): Fact[] {
  const out = new Map(facts.map((f) => [f.id, { ...f, data: { ...f.data } }]));
  for (const c of corrections) { const f = out.get(c.fact_id); if (f) f.data[c.field] = c.new_value; }
  return [...out.values()];
}
export const field = (facts: Fact[], key: FieldKey) => facts.find((f) => f.kind === "field" && f.key === key);
export const value = (facts: Fact[], key: FieldKey) => field(facts, key)?.data.value ?? null;
export const locationTotal = (l: Partial<LocationData>) => (l.building ?? 0) + (l.contents ?? 0) + (l.business_income ?? 0);
export const scheduleTotal = (facts: Fact[]) => facts.filter((f) => f.kind === "location").reduce((a, f) => a + locationTotal(f.data), 0);
/** The larger of the two totals, so an error in either one cannot slip past a limit. */
export const insuredValue = (facts: Fact[]) => Math.max(scheduleTotal(facts), Number(value(facts, "stated_tiv") ?? 0));
