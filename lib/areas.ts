import type { CheckResult } from "./guide";

/** The four parts of the diamond, and the first letters of the guide rules in each. */
export const AREAS = [
  { key: "information", name: "Information", rules: ["R", "S"] },
  { key: "property", name: "Property", rules: ["P"] },
  { key: "losses", name: "Loss history", rules: ["L"] },
  { key: "operations", name: "Operations", rules: ["O", "G"] },
] as const;
export type AreaKey = (typeof AREAS)[number]["key"];

const WORST: CheckResult[] = ["decline", "refer", "ask", "pass"];
export const areaOf = (ruleId: string) => AREAS.find((a) => (a.rules as readonly string[]).includes(ruleId[0]));

/** The check that decides each area's colour: the one with the most serious result. */
export function worstByArea<C extends { rule_id: string; result: CheckResult }>(checks: C[]): Partial<Record<AreaKey, C>> {
  const worst: Partial<Record<AreaKey, C>> = {};
  for (const c of checks) {
    const key = areaOf(c.rule_id)?.key;
    if (!key) continue;
    const now = worst[key];
    if (!now || WORST.indexOf(c.result) < WORST.indexOf(now.result)) worst[key] = c;
  }
  return worst;
}
export type AreaResults = Partial<Record<AreaKey, CheckResult>>;
export const areaResults = (checks: { rule_id: string; result: CheckResult }[]): AreaResults =>
  Object.fromEntries(Object.entries(worstByArea(checks)).map(([k, c]) => [k, c.result]));
