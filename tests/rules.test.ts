import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { allowedActions, blockedReason, calculate, type Check, type Person } from "@/lib/checks";
import { checkSource, type Doc, readPages, unsupportedNumbers } from "@/lib/documents";
import type { Fact } from "@/lib/facts";
import { type Event, hashEvent, verify } from "@/lib/record";

const received = new Date("2026-12-29T15:00:00Z");
const f = (id: string, kind: Fact["kind"], data: Record<string, unknown>, key: Fact["key"] = null): Fact => ({ id, kind, key, data, doc_id: "d", locator: "", quote: "", verified: true });
const loc = (over = {}) => ({ number: 1, address: "1 Main", city: "Dayton", state: "OH", zip: "45402", occupancy: "Warehouse", construction: "Masonry", year_built: 2000, roof_year: 2015, sqft: 1000, sprinklered: "yes", building: 8e6, contents: 1e6, business_income: 1e6, total: 1e7, ...over });
const years = [2022, 2023, 2024, 2025, 2026].map((year) => ({ year, premium: 100_000 }));
const base = (l = {}, tiv = 1e7): Fact[] => [
  f("F1", "field", { value: "Acme" }, "insured_name"), f("F2", "field", { value: "Boxes" }, "operations"), f("F3", "field", { value: 5e6 }, "annual_revenue"),
  f("F4", "field", { value: "2027-03-01" }, "effective_date"), f("F5", "field", { value: "Property" }, "coverage"), f("F6", "field", { value: tiv }, "stated_tiv"),
  f("F7", "location", loc(l)), f("F8", "losses", { carrier: "X", valued_on: "2026-12-01", years }),
];
const claim = (incurred: number, open = false) => f(`F${100 + incurred}`, "claim", { date: "2024-01-01", line: "GL", cause: "Fall", paid: incurred, reserve: 0, incurred, open });
const result = (facts: Fact[], rule: string) => calculate(facts, received).find((c) => c.rule_id === rule)!.result;

describe("calculated rules", () => {
  test("a clean account passes everything", () => expect(calculate(base(), received).filter((c) => c.result !== "pass")).toEqual([]));
  test("missing square footage asks the broker", () => expect(result(base({ sqft: null }), "R-1")).toBe("ask"));
  test("value outside the range is a decline", () => expect(result(base({ building: 1e6 }, 3e6), "P-1")).toBe("decline"));
  test("totals 2% apart pass, more than 2% ask", () => { expect(result(base({}, 1.02e7), "P-6")).toBe("pass"); expect(result(base({}, 1.03e7), "P-6")).toBe("ask"); });
  test("loss ratio limits sit exactly at 45% and 65%", () => {
    expect(result([...base(), claim(225_000)], "L-2")).toBe("pass"); expect(result([...base(), claim(225_100)], "L-2")).toBe("refer");
    expect(result([...base(), claim(325_000)], "L-2")).toBe("refer"); expect(result([...base(), claim(325_100)], "L-2")).toBe("decline");
  });
  test("a large claim matters only while it is open", () => { expect(result([...base(), claim(260_000)], "L-3")).toBe("pass"); expect(result([...base(), claim(260_000, true)], "L-3")).toBe("refer"); });
  test("three years of losses is not enough", () => { const x = base(); x[7].data.years = years.slice(2); expect(result(x, "L-1")).toBe("ask"); });
  test("coastal location with an old roof is referred twice", () => { const x = base({ zip: "77550", roof_year: 2002 }); expect(result(x, "P-4")).toBe("refer"); expect(result(x, "P-5")).toBe("refer"); });
  test("a ZIP we have no hazard data for never passes silently", () => expect(result(base({ zip: "99999" }), "P-5")).toBe("refer"));
  test("no facts at all never produces a quote", () => expect(allowedActions(calculate([], received))).not.toContain("quote"));
  test("non-combustible steel frame is not a frame building", () => expect(result(base({ construction: "Steel frame", year_built: 1970, sprinklered: "no" }), "P-3")).toBe("pass"));
});

const c = (r: Check["result"]): Check => ({ rule_id: "X", method: "judged", result: r, explanation: "", refs: [] });
describe("who can decide what", () => {
  const p = (o: Partial<Person>): Person => ({ id: "p", name: "P", title: "", role: "underwriter", authority: 3e7, senior: false, chief: false, ...o });
  test("agents may only recommend what the checks allow", () => {
    expect(allowedActions([c("pass")])).toEqual(["quote"]); expect(allowedActions([c("pass"), c("refer")])).toEqual(["refer"]);
    expect(allowedActions([c("ask"), c("refer")])).toEqual(["ask", "refer"]); expect(allowedActions([c("decline")])).toContain("decline");
  });
  test("limits on people", () => {
    expect(blockedReason(p({}), "quote", 1e7, [])).toBeNull(); expect(blockedReason(p({}), "quote", 4e7, [])).toMatch(/authority/);
    expect(blockedReason(p({}), "quote", 1e7, [c("refer")])).toMatch(/senior/); expect(blockedReason(p({ senior: true }), "quote", 1e7, [c("refer")])).toBeNull();
    expect(blockedReason(p({ senior: true }), "quote", 1e7, [c("decline")])).toMatch(/Chief/); expect(blockedReason(p({ role: "assistant" }), "decline", 1, [])).toMatch(/Only an underwriter/);
  });
});

describe("sources", async () => {
  const load = async (path: string): Promise<Doc> => { const bytes = new Uint8Array(readFileSync(path)); return { id: "d", name: path, sha256: "", bytes, ...(await readPages(path, bytes)) }; };
  const app = await load("samples/harrow-creek/Application.pdf"), sov = await load("samples/harrow-creek/Schedule of values.xlsx"), scan = await load("samples/kestrel-auto/Kestrel loss run (scan).pdf");
  test("accepts a real quote and refuses an invented one", () => { expect(checkSource(app, "Page 1", "$24,600,000")).toMatchObject({ ok: true, verified: true }); expect(checkSource(app, "Page 1", "$99,600,000").ok).toBe(false); });
  test("resolves spreadsheet cells", () => expect(checkSource(sov, "Schedule!L4:O4", "")).toMatchObject({ ok: true, quote: "6200000 | 3100000 | 1500000 | 10800000" }));
  test("a scan is accepted but marked for a person to confirm", () => expect(checkSource(scan, "Page 1", "anything")).toMatchObject({ ok: true, verified: false }));
  test("numbers must be in the source", () => { expect(unsupportedNumbers({ paid: 14200 }, "Paid $14,200")).toEqual([]); expect(unsupportedNumbers({ paid: 14300 }, "Paid $14,200")).toEqual(["paid 14300"]); });
});

test("changing any past entry breaks the record", () => {
  const list: Event[] = []; let prev = "start";
  for (let seq = 1; seq <= 3; seq++) { const e = { submission_id: "s", seq, at: received.toISOString(), actor_kind: "system" as const, actor: "a", type: "t", text: `n${seq}`, detail: { b: 1, a: 2 }, prev_hash: prev }; prev = hashEvent(e); list.push({ ...e, hash: prev }); }
  expect(verify(list).ok).toBe(true);
  expect(verify(list.map((e) => (e.seq === 2 ? { ...e, text: "changed" } : e)))).toEqual({ ok: false, brokenAt: 2 });
});
