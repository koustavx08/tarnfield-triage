import { expect, test } from "vitest";
import { areaOf, areaResults, worstByArea } from "../lib/areas";
import { RULES } from "../lib/guide";

test("every guide rule belongs to an area of the diamond", () => {
  expect(RULES.filter((r) => !areaOf(r.id)).map((r) => r.id)).toEqual([]);
});

test("an area takes its most serious result, in any order", () => {
  const checks = [
    { rule_id: "P-1", result: "pass" as const }, { rule_id: "P-5", result: "refer" as const }, { rule_id: "P-6", result: "ask" as const },
    { rule_id: "O-1", result: "decline" as const }, { rule_id: "G-1", result: "refer" as const }, { rule_id: "R-1", result: "pass" as const },
  ];
  const expected = { property: "refer", operations: "decline", information: "pass" };
  expect(areaResults(checks)).toEqual(expected);
  expect(areaResults([...checks].reverse())).toEqual(expected);
  expect(worstByArea(checks).property?.rule_id).toBe("P-5");
});

test("an area with no checks stays empty", () => {
  expect(areaResults([])).toEqual({});
});
