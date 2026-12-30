import { type CheckResult, LIMITS, RULES } from "./guide";
import { type ClaimData, type Fact, type FieldKey, FIELDS, LABELS, type LocationData, type LossesData, field, locationTotal, scheduleTotal, value } from "./facts";
import { lookUpHazard } from "./standins";
import { money } from "./format";

export type Check = { rule_id: string; method: "calculated" | "judged"; result: CheckResult; explanation: string; refs: string[] };
export type Action = "quote" | "decline" | "refer" | "ask";
const DAY = 86_400_000;

const REQUIRED: FieldKey[] = ["insured_name", "operations", "annual_revenue", "effective_date", "coverage", "stated_tiv"];
const REQUIRED_LOCATION: (keyof LocationData)[] = ["address", "city", "state", "zip", "occupancy", "construction", "year_built", "sqft", "sprinklered", "building"];

/** The rules that are arithmetic or look-ups. No model is involved. */
export function calculate(facts: Fact[], receivedAt: Date): Check[] {
  const out: Check[] = [];
  const add = (rule_id: string, result: CheckResult, explanation: string, refs: (string | undefined)[] = []) =>
    out.push({ rule_id, method: "calculated", result, explanation, refs: refs.filter((r): r is string => !!r) });
  const locs = facts.filter((f) => f.kind === "location").map((f) => ({ id: f.id, d: f.data as unknown as LocationData }));
  const claims = facts.filter((f) => f.kind === "claim").map((f) => ({ id: f.id, d: f.data as unknown as ClaimData }));
  const losses = facts.filter((f) => f.kind === "losses").map((f) => ({ id: f.id, d: f.data as unknown as LossesData }));
  const name = (l: LocationData) => `Location ${l.number}${l.city ? ` (${l.city})` : ""}`;
  const stated = value(facts, "stated_tiv") as number | null;
  const sum = scheduleTotal(facts);
  const tiv = Math.max(stated ?? 0, sum);
  const tivRef = field(facts, "stated_tiv")?.id;

  const missing: string[] = REQUIRED.filter((k) => value(facts, k) == null).map((k) => FIELDS[k]);
  const missingRefs: string[] = [];
  if (!locs.length) missing.push("Schedule of locations and values");
  for (const { id, d } of locs) {
    const gaps = REQUIRED_LOCATION.filter((k) => d[k] == null).map((k) => LABELS[k].toLowerCase());
    if (gaps.length) { missing.push(`${name(d)}: ${gaps.join(", ")}`); missingRefs.push(id); }
  }
  add("R-1", missing.length ? "ask" : "pass", missing.length ? `Missing: ${missing.join("; ")}.` : "Everything we require was supplied.", missingRefs);

  if (!tiv) add("P-1", "ask", "No insured values were supplied.");
  else add("P-1", tiv < LIMITS.tivMin || tiv > LIMITS.tivMax ? "decline" : "pass", `Total insured value is ${money(tiv)}. Our range is ${money(LIMITS.tivMin)} to ${money(LIMITS.tivMax)}.`, [tivRef]);

  const big = [...locs].sort((a, b) => locationTotal(b.d) - locationTotal(a.d))[0];
  if (!big) add("P-2", "ask", "No locations were supplied.");
  else add("P-2", locationTotal(big.d) > LIMITS.largestLocation ? "refer" : "pass", `The largest is ${name(big.d)} at ${money(locationTotal(big.d))}. The limit is ${money(LIMITS.largestLocation)}.`, [big.id]);

  const frame = locs.filter(({ d }) => /\b(wood |light )?frame\b/i.test(d.construction ?? "") && !/steel frame/i.test(d.construction ?? "") && (d.year_built ?? 9999) < LIMITS.oldFrameYear && d.sprinklered !== "yes" && (d.building ?? 0) > LIMITS.oldFrameBuilding);
  add("P-3", frame.length ? "refer" : "pass", frame.length ? `${frame.map((l) => name(l.d)).join(", ")}: older frame building without full sprinklers.` : "No older unsprinklered frame buildings above the limit.", frame.map((l) => l.id));

  const zones = locs.map((l) => ({ ...l, h: lookUpHazard(l.d.zip ?? "") }));
  const exposed = zones.filter((l) => l.h.hail || l.h.wind !== "none");
  const oldRoof = exposed.filter((l) => l.d.roof_year != null && receivedAt.getFullYear() - l.d.roof_year > LIMITS.roofAgeYears);
  const noRoof = exposed.filter((l) => l.d.roof_year == null);
  if (oldRoof.length) add("P-4", "refer", oldRoof.map((l) => `${name(l.d)} has a ${receivedAt.getFullYear() - l.d.roof_year!}-year-old roof in a ${l.h.hail ? "hail" : "coastal wind"} zone.`).join(" "), oldRoof.map((l) => l.id));
  else if (noRoof.length) add("P-4", "ask", `Roof year not given for ${noRoof.map((l) => name(l.d)).join(", ")}, in a hail or wind zone.`, noRoof.map((l) => l.id));
  else add("P-4", "pass", exposed.length ? `Every roof in a hail or wind zone is ${LIMITS.roofAgeYears} years old or newer.` : "No location is in a hail or coastal wind zone.", exposed.map((l) => l.id));

  const coast = zones.filter((l) => l.h.wind !== "none" || l.h.flood === "high");
  const unknown = zones.filter((l) => l.h.flood === "unknown");
  if (coast.length) add("P-5", "refer", coast.map((l) => `${name(l.d)}, ZIP ${l.h.zip}: ${[l.h.wind !== "none" && "tier 1 coastal wind", l.h.flood === "high" && "high-hazard flood zone"].filter(Boolean).join(" and ")}.`).join(" "), coast.map((l) => l.id));
  else if (unknown.length) add("P-5", "refer", `The hazard lookup has no data for ${unknown.map((l) => `${name(l.d)}, ZIP ${l.d.zip ?? "not given"}`).join("; ")}. A person needs to check the hazard.`, unknown.map((l) => l.id));
  else add("P-5", "pass", "No location is in a tier 1 coastal wind county or a high-hazard flood zone.", zones.map((l) => l.id));

  if (stated == null || !locs.length) add("P-6", "ask", "We need both the application total and the schedule to compare them.");
  else {
    const gap = Math.abs(stated - sum) / Math.max(stated, sum);
    add("P-6", gap > LIMITS.totalsTolerance ? "ask" : "pass", `The application says ${money(stated)} and the schedule adds up to ${money(sum)}${gap > 0 ? `, a difference of ${money(Math.abs(stated - sum))}` : ""}.`, [tivRef, ...locs.map((l) => l.id)]);
  }

  // Later reports replace earlier ones for the same policy year.
  const byYear = new Map<number, { premium: number | null; valued: string }>();
  for (const { d } of [...losses].sort((a, b) => (a.d.valued_on ?? "").localeCompare(b.d.valued_on ?? "")))
    for (const y of d.years) byYear.set(y.year, { premium: y.premium, valued: d.valued_on ?? "" });
  const years = [...byYear.keys()];
  const oldest = [...byYear.values()].map((y) => y.valued).sort()[0];
  const age = oldest ? Math.floor((receivedAt.getTime() - Date.parse(oldest)) / DAY) : null;
  const lossProblems = [
    years.length < LIMITS.lossYears && `${years.length} of ${LIMITS.lossYears} years supplied`,
    years.length > 0 && age == null && "no valuation date",
    age != null && age > LIMITS.lossRunMaxAgeDays && `valued ${age} days before we received the submission (limit ${LIMITS.lossRunMaxAgeDays})`,
  ].filter(Boolean);
  add("L-1", lossProblems.length ? "ask" : "pass", lossProblems.length ? `Loss history: ${lossProblems.join("; ")}.` : `${years.length} years supplied, valued ${Math.max(age!, 0)} days before we received the submission.`, losses.map((l) => l.id));

  const premium = [...byYear.values()].reduce((a, y) => a + (y.premium ?? 0), 0);
  const incurred = claims.reduce((a, c) => a + (c.d.incurred ?? (c.d.paid ?? 0) + (c.d.reserve ?? 0)), 0);
  if (!premium) add("L-2", "ask", "No premium history was supplied, so we cannot work out a loss ratio.");
  else {
    const r = incurred / premium;
    add("L-2", r > LIMITS.lossRatioDecline ? "decline" : r > LIMITS.lossRatioRefer ? "refer" : "pass", `Loss ratio is ${(r * 100).toFixed(1)}%: ${money(incurred)} incurred on ${money(premium)} of premium over ${years.length} years.`, [...losses.map((l) => l.id), ...claims.map((c) => c.id)]);
  }

  const open = claims.filter((c) => c.d.open && (c.d.incurred ?? 0) > LIMITS.openClaim);
  add("L-3", open.length ? "refer" : "pass", open.length ? open.map((c) => `Open claim of ${money(c.d.incurred!)}: ${c.d.cause ?? "cause not given"}.`).join(" ") : `No open claim is above ${money(LIMITS.openClaim)}.`, open.map((c) => c.id));
  return out;
}

/** What the agents may recommend, given the check results. Code enforces this, not the prompt. */
export function allowedActions(checks: Check[]): Action[] {
  const has = (r: CheckResult) => checks.some((c) => c.result === r);
  const out: Action[] = [];
  if (!has("ask") && !has("refer") && !has("decline")) out.push("quote");
  if (has("ask")) out.push("ask");
  if (has("refer") || has("decline")) out.push("refer");
  if (has("decline")) out.push("decline");
  return out;
}

export type Person = { id: string; name: string; title: string; role: "assistant" | "underwriter" | "compliance"; authority: number; senior: boolean; chief: boolean };
/** Why this person cannot take this action, or null if they can. */
export function blockedReason(p: Person, action: "quote" | "decline" | "refer", tiv: number, checks: Check[]): string | null {
  if (p.role !== "underwriter") return "Only an underwriter can decide.";
  if (action === "refer") return p.chief ? "There is no one above you to refer to." : null;
  if (action === "decline") return null;
  if (tiv > p.authority) return `Your authority is ${money(p.authority)} and this account is ${money(tiv)}. Refer it instead.`;
  if (checks.some((c) => c.result === "decline") && !p.chief) return "The guide says decline. Only the Chief Underwriting Officer can quote it.";
  if (checks.some((c) => c.result === "refer") && !p.senior) return "A check needs a senior underwriter. Refer it instead.";
  return null;
}
export const ruleTitle = (id: string) => RULES.find((r) => r.id === id)?.title ?? id;
