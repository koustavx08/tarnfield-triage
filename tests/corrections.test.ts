import { afterEach, expect, test, vi } from "vitest";
import type { Person } from "@/lib/checks";
import { q } from "@/lib/db";
import { ready } from "@/lib/seed";
import { askBroker, brokerReplied, correctFact, getSubmission } from "@/lib/submissions";
import { fixtureRun } from "./fixture";

// The model is replaced by one that records the same two locations again, then stops.
vi.mock("@/lib/agents/client", () => ({ connect: async () => ({ client: {}, model: "test" }), plainError: String }));
vi.mock("@/lib/agents/reader", async () => {
  const { q: run } = await import("@/lib/db");
  return { READER_PROMPT: "", read: async (ctx: { runId: string; submissionId: string }) => {
    await run("insert into facts select $1, id, kind, key, case when data->>'number'='2' then jsonb_set(data,'{roof_year}','2020') else data end, doc_id, locator, quote, verified from facts where run_id=(select id from runs where submission_id=$2 and id<>$1 limit 1)", [ctx.runId, ctx.submissionId]);
    return {};
  } };
});
vi.mock("@/lib/agents/checker", () => ({ CHECKER_PROMPT: "", check: async () => ({}) }));
vi.mock("@/lib/agents/analyst", () => ({ ANALYST_PROMPT: "", recommend: async () => { throw new Error("stop here"); } }));
afterEach(() => vi.restoreAllMocks());

test("a person's correction survives a broker reply, unless the documents now say something different", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await ready();
  const { advance } = await import("@/lib/agents/pipeline");
  const { id } = (await q<{ id: string }>("select id from submissions where sample_key='northgate'"))[0];
  const maya = (await q<Person>("select * from users where id='maya'"))[0];
  await fixtureRun(id);
  const at = async (n: number) => (await getSubmission(id))!.run!.facts.find((f) => f.kind === "location" && f.data.number === n)!;
  await correctFact(id, maya, { factId: (await at(1)).id, field: "year_built", value: "2011", reason: "Confirmed by phone" });
  await correctFact(id, maya, { factId: (await at(2)).id, field: "roof_year", value: "2015", reason: "Confirmed by phone" });
  await askBroker(id, maya, "Questions", "Please send the missing loss runs.");
  await advance(await brokerReplied(id, "Here is what you asked for.", [], "Maya Torres"));
  expect((await at(1)).data.year_built).toBe(2011);
  expect((await at(2)).data.roof_year).toBe(2020);
  expect((await getSubmission(id))!.run!.outdated).toBe(false);
});
