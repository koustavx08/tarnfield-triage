import { readFileSync } from "node:fs";
import { getDocumentProxy } from "unpdf";
import { expect, test } from "vitest";
import { columnName, findQuote, readRange } from "@/components/submission/highlight";

const marked = (texts: string[], quote: string) => findQuote(texts, quote).map((s) => texts[s.item].slice(s.from, s.to));

test("finds a quote split across pieces, ignoring spaces and case", () => {
  expect(marked(["Total insured", " ", "value: $42,000"], "total insured value: $42,000")).toEqual(["Total insured", "value: $42,000"]);
  expect(marked(["the client’s roof – new"], "client's roof - new")).toEqual(["client’s roof – new"]);
});
test("prefers a whole number to part of a longer one", () => {
  expect(findQuote(["$120,000 and 12 staff"], "12")).toEqual([{ item: 0, from: 13, to: 15 }]);
});
test("returns nothing for a scan or an absent quote", () => {
  expect(findQuote([], "anything")).toEqual([]);
  expect(findQuote(["some text"], "other")).toEqual([]);
  expect(findQuote(["some text"], "")).toEqual([]);
});
test("reads spreadsheet locations", () => {
  expect(readRange("'Loss Runs'!A4:AB5")).toEqual({ sheet: "Loss Runs", from: { x: 1, y: 4 }, to: { x: 28, y: 5 } });
  expect(readRange("Page 1")).toBeNull();
  expect([1, 26, 27, 52, 53, 702, 703].map(columnName)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
});
test("finds a quote in a real sample PDF", async () => {
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync("samples/northgate/Application.pdf")));
  const { items } = await (await pdf.getPage(1)).getTextContent();
  expect(marked(items.flatMap((i) => ("str" in i ? [i.str] : [])), "Northgate Cold Storage Company").join(" ")).toBe("Northgate Cold Storage Company");
});
