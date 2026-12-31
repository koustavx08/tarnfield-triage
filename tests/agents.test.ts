// The real agents, pipeline and database with a scripted model. No network.
import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Request } from "@/lib/agents/client";
import { isPersonal } from "@/lib/agents/loop";
import { advance, loadRun } from "@/lib/agents/pipeline";
import { q } from "@/lib/db";
import { events, verify } from "@/lib/record";
import { askBroker, brokerReplied, correctFact, getSubmission, runAgents } from "@/lib/submissions";
import { samples } from "@/scripts/sample-data";
import { afterReply, falseQuotes, scoreFacts, type Truth, truth } from "@/scripts/score";
import { arrive, count, people, refused, reply } from "./desk";

type Call = [tool: string, input: unknown];
type Turn = Call[] | { stop: string; calls?: Call[] } | Error;
type Agent = "Reader" | "Checker" | "Analyst";
const model = vi.hoisted(() => ({ script: {} as Record<string, unknown[]>, sent: [] as { agent: string; messages: Anthropic.MessageParam[] }[] }));

vi.mock("@/lib/agents/client", async (original) => ({
  ...(await original<typeof import("@/lib/agents/client")>()),
  connect: async () => ({
    model: "scripted",
    client: { readsPdf: true, send: async (p: Request) => {
      const agent = { "You read": "Reader", "You chec": "Checker", "You prep": "Analyst" }[String(p.system).slice(0, 8)]!;
      model.sent.push({ agent, messages: structuredClone(p.messages) });
      const turn = model.script[agent]?.shift() as Turn | undefined;
      if (!turn) throw new Error(`Nothing scripted for the ${agent}`);
      if (turn instanceof Error) throw turn;
      const { stop, calls = [] } = Array.isArray(turn) ? { stop: turn.length ? "tool_use" : "end_turn", calls: turn } : turn;
      return { stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 }, content: calls.map(([name, input], i) => ({ type: "tool_use", id: `t${i}`, name, input })) };
    } },
  }),
}));

const done: Turn = [];
/** The Reader's tool calls for a set of known answers. */
function reading(facts: Truth[], docs: { id: string; name: string }[]) {
  const id = (name: string) => docs.find((d) => d.name === name)!.id.split("-").pop()!;
  const source = (t: { doc: string; locator: string; quote: string }) => ({ document: id(t.doc), location: t.locator, quote: t.quote });
  const of = (kind: string) => facts.filter((t) => t.kind === kind).map((t) => ({ ...t.data, ...source(t), ...(t.also ? { also: [source(t.also)] } : {}) }));
  return {
    fields: ["record_fields", { fields: facts.filter((t) => t.kind === "field").map((t) => ({ key: t.key, value: t.data.value, ...source(t) })) }] as Call,
    locations: of("location") as Record<string, unknown>[], reports: of("losses") as Record<string, unknown>[], claims: of("claim") as Record<string, unknown>[],
  };
}
async function reader(id: string, s = samples.find((x) => x.key === "harrow-creek")!) {
  const r = reading(truth(s), (await getSubmission(id))!.documents);
  return { ...r, all: [r.fields, ["record_locations", { locations: r.locations }], ["record_loss_history", { reports: r.reports, claims: r.claims }]] as Call[] };
}
const search: Call = ["search_policy_system", { name: "Acme", tax_id: null }];
const pass = (...ids: string[]) => ids.map((rule_id): Call => ["record_check", { rule_id, result: "pass", explanation: "Nothing breaks this rule.", refs: [] }]);
const allPass = [search, ...pass("L-4", "O-1", "O-2", "G-1", "S-1")];
const recommend = (action: string, over = {}): Call => ["record_recommendation", { action, headline: "A short headline.", reasons: [{ text: "One", side: "for", refs: ["P-1"] }, { text: "Two", side: "against", refs: ["F1"] }], questions: [], terms: [], message: null, ...over }];

/** Runs the agents on a new submission. By default the Checker and Analyst do their work without trouble. */
async function run(key: string, script: (id: string) => Promise<Partial<Record<Agent, Turn[]>>>) {
  const id = await arrive(key);
  model.script = { Checker: [allPass, done], Analyst: [[recommend("quote")], done], ...(await script(id)) };
  const runId = await runAgents(id, people.maya, "full");
  await advance(runId);
  return { id, runId, ...(await loadRun(runId)) };
}
const refusals = (runId: string) => q<{ agent: string; output: string }>("select agent, output from steps where run_id=$1 and kind='rejected' order by id", [runId]);
/** What the model was told at the start of its nth turn. */
const told = (agent: Agent, turn: number) => model.sent.filter((s) => s.agent === agent)[turn].messages.at(-1)!.content;
const harrow = samples.find((s) => s.key === "harrow-creek")!;

beforeEach(() => { model.sent = []; vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

test("three agents take a submission from documents to a recommendation, each leaving an entry in the record", async () => {
  const r = await run("harrow-creek", async (id) => ({ Reader: [(await reader(id)).all, done] }));
  expect(r.run).toMatchObject({ status: "done", error: null, model: "scripted", usage: { read: { calls: 2, input: 20 }, check: { calls: 2 }, recommend: { calls: 2 } } });
  expect(r.checks).toHaveLength(15);
  expect(r.recommendation!.action).toBe("quote");
  expect((await getSubmission(r.id))!.submission.status).toBe("check");
  const list = await events(r.id);
  expect(list.map((e) => [e.actor, e.type])).toEqual([[expect.any(String), "received"], ["Tarnfield Triage", "agents_started"], ["Reader", "facts_recorded"], ["Checker", "guide_checked"], ["Analyst", "recommended"]]);
  expect(verify(list).ok).toBe(true);
});

describe("the Reader can record every known answer from its real source", () => {
  test.each(samples.map((s) => [s.key, s] as const))("%s", async (key, s) => {
    const r = await run(key, async (id) => ({ Reader: [(await reader(id, s)).all, done] }));
    expect((await refusals(r.runId)).filter((x) => x.agent === "Reader")).toEqual([]);
    expect(scoreFacts(truth(s), r.facts).misses).toEqual([]);
  });
  test("northgate, once the broker's reply fills the gaps in the schedule", async () => {
    const north = samples.find((s) => s.key === "northgate")!;
    const { id } = await run("northgate", async (x) => ({ Reader: [(await reader(x, north)).all, done], Analyst: [[recommend("ask", { questions: ["Square footage?"], message: "Please send it." })], done] }));
    await askBroker(id, people.maya, "Questions", "Please send the square footage.");
    const runId = await brokerReplied(id, reply.body, reply.files, "Broker");
    model.script = { Reader: [(await reader(id, afterReply(north))).all, done], Checker: [allPass, done], Analyst: [[recommend("quote")], done] };
    await advance(runId);
    const r = await loadRun(runId);
    expect(await refusals(runId)).toEqual([]);
    expect(scoreFacts(truth(afterReply(north)), r.facts).misses).toEqual([]);
    expect(r.checks.filter((c) => c.result !== "pass")).toEqual([]);
    expect(falseQuotes((await getSubmission(id))!.documents, r.facts)).toEqual([]);
  });
});

describe("what the Reader may record", () => {
  test("a founding year is not a number of years, and an empty claim is not a claim", async () => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id), founded = structuredClone(x.fields) as [string, { fields: { key: string; value: unknown }[] }];
      founded[1].fields.find((f) => f.key === "years_in_business")!.value = 1998;
      const empty = { ...x.claims[0], date: null, line: null, cause: null, paid: null, reserve: null, incurred: null, open: false };
      return { Reader: [[founded, x.all[1], ["record_loss_history", { reports: x.reports, claims: [...x.claims, empty] }]], done], Checker: [allPass, done], Analyst: [[recommend("quote")], done] };
    });
    expect(r.run.status).toBe("done");
    const { facts } = await loadRun(r.runId);
    expect(facts.some((f) => f.key === "years_in_business")).toBe(false);
    expect(facts.filter((f) => f.kind === "claim")).toHaveLength(3);
  });
  test("invalid inputs go back as an error, and the corrected call is saved", async () => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id);
      return { Reader: [[["record_fields", { fields: [{ key: "shoe_size", value: 9 }] }], ["no_such_tool", {}]], x.all, done] };
    });
    expect(told("Reader", 1)).toMatchObject([{ is_error: true, content: expect.stringMatching(/not valid/) }, { is_error: true, content: expect.stringMatching(/no tool called no_such_tool/) }]);
    expect(r.run.status).toBe("done");
    expect(r.facts.some((f) => f.key === "insured_name")).toBe(true);
  });
  test("a quote that is not in the document is refused and not saved", async () => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id), others = (x.fields[1] as { fields: { key: string }[] }).fields.filter((f) => f.key !== "employees");
      const invented = { key: "employees", value: 900, document: "D2", location: "Page 1", quote: "900 staff" };
      return { Reader: [[["record_fields", { fields: [...others, invented] }], ...x.all.slice(1)], done] };
    });
    expect(told("Reader", 1)).toMatchObject([{ is_error: true, content: expect.stringMatching(/employees: NOT SAVED\. Those exact words are not on Page 1/) }, {}, {}]);
    expect(r.facts.some((f) => f.key === "employees")).toBe(false);
  });
  test("a number that is not in the cited source is refused, and saved once it is right", async () => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id), [first, ...rest] = x.locations;
      return { Reader: [[x.fields, x.all[2], ["record_locations", { locations: [{ ...first, building: 9_999_999 }, ...rest] }]], [["record_locations", { locations: [first] }]], done] };
    });
    expect((await refusals(r.runId))[0].output).toMatch(/Location 1: NOT SAVED.*building 9999999/);
    expect(scoreFacts(truth(harrow), r.facts).misses).toEqual([]);
  });
  test("sending the whole schedule again to fix one row counts as finished", async () => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id), [first, ...rest] = x.locations;
      return { Reader: [[x.fields, x.all[2], ["record_locations", { locations: [{ ...first, sqft: 1 }, ...rest] }]], [["record_locations", { locations: x.locations }]], done] };
    });
    expect(r.run).toMatchObject({ status: "done", usage: { read: { calls: 3 } } });
    expect(r.facts.filter((f) => f.kind === "location")).toHaveLength(3);
  });
  test("a blank entry for a clean loss run does not hold up the Reader", async () => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id), blank = { ...x.claims[0], date: null, incurred: 0, paid: 0, reserve: 0, cause: "No losses" };
      return { Reader: [[x.fields, ["record_locations", { locations: x.locations }], ["record_loss_history", { reports: x.reports, claims: [...x.claims, blank] }]], done] };
    });
    expect(r.run).toMatchObject({ status: "done", error: null });
    expect(r.facts.filter((f) => f.kind === "claim")).toHaveLength(harrow.loss!.claims.length);
  });
  test.each([["after", false], ["before", true]])("a second, blank report from the same loss run is not recorded when it comes %s the real one", async (_, first) => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id), blank = { ...x.reports[0], valued_on: null, years: [] };
      return { Reader: [[x.fields, x.all[1], ["record_loss_history", { reports: first ? [blank, ...x.reports] : [...x.reports, blank], claims: x.claims }]], done] };
    });
    expect(r.run).toMatchObject({ status: "done", error: null });
    expect(r.facts.filter((f) => f.kind === "losses").map((f) => f.data.valued_on)).toEqual([expect.any(String)]);
    expect(scoreFacts(truth(harrow), r.facts).misses).toEqual([]);
  });
  test("a loss run that gives no date and no premiums is still recorded when it is the only one in its document", async () => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id);
      return { Reader: [[x.fields, x.all[1], ["record_loss_history", { reports: [{ ...x.reports[0], valued_on: null, years: [] }], claims: x.claims }]], done] };
    });
    expect(r.facts.filter((f) => f.kind === "losses")).toHaveLength(1);
  });
  test("a refused claim can be withdrawn, but a person is told", async () => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id), invented = { ...x.claims[0], date: "2025-01-01", incurred: 999999 };
      return { Reader: [[...x.all.slice(0, 2), ["withdraw_refused_losses", { reason: "Too early." }], ["record_loss_history", { reports: x.reports, claims: [...x.claims, invented] }]], done, [["withdraw_refused_losses", { reason: "It is not in the loss run." }]], done] };
    });
    expect(r.run).toMatchObject({ status: "done", error: null });
    expect(r.issues.map((i) => i.detail)).toEqual([expect.stringMatching(/left out 1 loss entry.*not in the loss run/)]);
  });
  test("a location or claim that was refused cannot be quietly dropped", async () => {
    const r = await run("harrow-creek", async (id) => {
      const x = await reader(id);
      const bad = (list: Record<string, unknown>[], field: string) => list.map((d, i) => (i < 2 ? { ...d, [field]: 123_456 } : d));
      return { Reader: [
        [x.fields, ["record_locations", { locations: bad(x.locations, "building") }], ["record_loss_history", { reports: x.reports, claims: bad(x.claims, "paid") }]],
        [["record_locations", { locations: [] }], ["record_locations", { locations: [x.locations[0]] }], ["record_loss_history", { reports: x.reports, claims: [x.claims[0]] }]], done,
        [["record_locations", { locations: [x.locations[1]] }]], done,
        [["record_loss_history", { reports: [], claims: [x.claims[1]] }]], done,
      ] };
    });
    expect(told("Reader", 3)).toMatch(/locations that were refused.*claims that were refused/);
    expect(told("Reader", 5)).not.toMatch(/locations/);
    expect(r.run).toMatchObject({ status: "done", error: null });
    expect(scoreFacts(truth(harrow), r.facts).misses).toEqual([]);
    expect(r.facts.filter((f) => f.kind === "losses")).toHaveLength(1);
  });
});

describe("finishing early", () => {
  test("gets a reminder of what is missing, and the work can still be completed", async () => {
    const r = await run("harrow-creek", async (id) => { const x = await reader(id); return { Reader: [[x.fields], done, x.all.slice(1), done] }; });
    expect(told("Reader", 2)).toMatch(/not complete.*locations.*loss history/);
    expect(r.run.status).toBe("done");
  });
  test("fails after two reminders instead of passing on half the work", async () => {
    const r = await run("harrow-creek", async () => ({ Reader: [done, done, done, done] }));
    expect(r.run).toMatchObject({ status: "failed", error: expect.stringMatching(/^The reader did not finish: Record the fields/) });
    expect(model.sent).toHaveLength(3);
    expect(r.recommendation).toBeUndefined();
  });
});

describe("limits on the Checker and Analyst", () => {
  test("the Checker cannot clear the account before searching the policy system", async () => {
    const r = await run("harrow-creek", async (id) => ({ Reader: [(await reader(id)).all, done], Checker: [pass("S-1", "L-4", "O-1", "O-2", "G-1"), done, [search, ...pass("S-1")], done] }));
    expect((await refusals(r.runId)).map((x) => x.output)).toEqual(["Search the policy system before you record S-1."]);
    expect(told("Checker", 2)).toMatch(/Record a result for: S-1\./);
    expect(r.run.status).toBe("done");
  });
  test("the Checker cannot settle a rule that code calculates", async () => {
    const r = await run("kestrel-auto", async (id) => ({ Reader: [(await reader(id, samples.find((s) => s.key === "kestrel-auto"))).all, done], Checker: [[...pass("L-3"), ...allPass], done], Analyst: [[recommend("refer")], done] }));
    expect(r.checks.find((c) => c.rule_id === "L-3")!.result).toBe("refer");
  });
  test("the Analyst cannot recommend an action the checks exclude", async () => {
    const r = await run("kestrel-auto", async (id) => ({ Reader: [(await reader(id, samples.find((s) => s.key === "kestrel-auto"))).all, done], Analyst: [[recommend("quote")], [recommend("decline", { message: "Sorry." })], [recommend("refer")], done] }));
    expect((await refusals(r.runId)).map((x) => x.output)).toEqual([expect.stringMatching(/do not allow quote\. Allowed: refer/), expect.stringMatching(/do not allow decline/)]);
    expect(r.recommendation!.action).toBe("refer");
  });
  test("personal details are refused and not kept anywhere in the record", async () => {
    const note = (detail: string): Call => ["raise_issue", { kind: "concern", title: "About the owner", detail, refs: [] }];
    const r = await run("harrow-creek", async (id) => ({ Reader: [[...(await reader(id)).all, note("The owner is 71, recently divorced and recovering from heart surgery.")], done] }));
    expect(r.run.status).toBe("done");
    expect(r.issues).toEqual([]);
    expect((await refusals(r.runId)).map((x) => x.output)).toEqual([expect.stringMatching(/person's age, health, family/)]);
    expect(JSON.stringify(await q("select input, output, summary from steps where run_id=$1 and kind='rejected'", [r.runId]))).not.toMatch(/divorced|71/);
  });
  test("ordinary business wording is not mistaken for personal details", () => {
    for (const s of ["The owner operates three outpatient surgery centers.", "The building is 45 years old and owner-occupied.", "The roof is aged 22 years.", "Health clinic in the heart of Tulsa.", "The sprinklers were disabled.", "The insured is 12 miles from the coast.", "Personal property limit is $400,000."]) expect(isPersonal({ detail: s }), s).toBe(false);
    for (const s of ["The owner's age is not used.", "Personal details about the owner were excluded.", "Mr Hobbs is unwell and his health may affect the renewal.", "The founder is 71 and retiring."]) expect(isPersonal({ detail: s }), s).toBe(true);
  });
  test("reference codes repeated at the end of a sentence are removed", async () => {
    const reasons = [{ text: "Total value fits our range. [P-1, F15]", side: "for", refs: ["P-1"] }, { text: "It is out to two carriers (the usual number).", side: "against", refs: ["F1"] }];
    const r = await run("harrow-creek", async (id) => ({ Reader: [(await reader(id)).all, done], Analyst: [[recommend("quote", { reasons })], done] }));
    expect(r.recommendation!.reasons.map((x) => x.text)).toEqual(["Total value fits our range.", "It is out to two carriers (the usual number)."]);
  });
  test("a second recommendation is refused without losing the first", async () => {
    const r = await run("harrow-creek", async (id) => ({ Reader: [(await reader(id)).all, done], Analyst: [[recommend("quote"), recommend("quote", { headline: "Another." })], done] }));
    expect(r.run).toMatchObject({ status: "done", error: null });
    expect(r.recommendation!.headline).toBe("A short headline.");
  });
});

describe("when a run stops", () => {
  test.each(["refusal", "max_tokens"])("a %s reply runs none of its tools and fails cleanly", async (stop) => {
    const r = await run("harrow-creek", async (id) => ({ Reader: [{ stop, calls: (await reader(id)).all }] }));
    expect(r.facts).toEqual([]);
    expect(r.run).toMatchObject({ status: "failed", error: `The reader stopped early (${stop}). Try again.` });
  });
  test("the failure is explained in plain words, recorded, and can be tried again", async () => {
    const r = await run("harrow-creek", async () => ({ Reader: [new Anthropic.APIConnectionError({ message: "ECONNRESET 10.0.0.1" })] }));
    expect(r.run).toMatchObject({ status: "failed", error: "We could not reach the AI service. Try again.", lease_until: null });
    expect((await events(r.id)).at(-1)).toMatchObject({ actor_kind: "system", type: "agents_failed", detail: { run: r.runId, reason: "We could not reach the AI service. Try again." } });
    model.script = { Reader: [(await reader(r.id)).all, done], Checker: [allPass, done], Analyst: [[recommend("quote")], done] };
    const again = await runAgents(r.id, people.maya, "full");
    await advance(again);
    expect((await loadRun(again)).run.status).toBe("done");
  });
  test("half-read documents cannot be sent straight to the checks", async () => {
    const r = await run("harrow-creek", async (id) => ({ Reader: [[(await reader(id)).fields], new Error("lost")] }));
    expect(r.run.status).toBe("failed");
    await refused(runAgents(r.id, people.maya, "recheck"), /did not finish reading/);
  });
  test("a person's correction survives a read that failed part-way and was tried again", async () => {
    const script = async (id: string) => ({ Reader: [(await reader(id)).all, done], Checker: [allPass, done], Analyst: [[recommend("quote")], done] });
    const { id, facts } = await run("harrow-creek", script);
    await correctFact(id, people.maya, { factId: facts.find((f) => f.key === "employees")!.id, field: "value", value: "90", reason: "Confirmed by phone" });
    model.script = { Reader: [[(await reader(id)).fields], new Error("lost")] };
    await advance(await runAgents(id, people.maya, "full"));
    model.script = await script(id);
    const again = await runAgents(id, people.maya, "full");
    await advance(again);
    expect((await loadRun(again)).facts.find((f) => f.key === "employees")!.data.value).toBe(90);
  });
  test("two callers at once do the work once", async () => {
    const id = await arrive("harrow-creek");
    model.script = { Reader: [(await reader(id)).all, done], Checker: [allPass, done], Analyst: [[recommend("quote")], done] };
    const runId = await runAgents(id, people.maya, "full");
    await Promise.all([advance(runId), advance(runId)]);
    expect((await loadRun(runId)).run.status).toBe("done");
    expect(model.sent).toHaveLength(6);
    expect((await events(id)).filter((e) => e.type === "facts_recorded")).toHaveLength(1);
  });

  // A server that dies leaves the run "running" with a lease nobody renews.
  const abandon = (runId: string, stage: string, lease: string) => q(`update runs set status='running', stage=$2, finished_at=null, lease_until=now() + interval '${lease}' where id=$1`, [runId, stage]);
  test.each([["read", ["Reader", "Checker", "Analyst"]], ["check", ["Checker", "Analyst"]], ["recommend", ["Analyst"]]])("an abandoned run picks up at its stage (%s) without repeating facts", async (stage, agents) => {
    const r = await run("harrow-creek", async (id) => ({ Reader: [(await reader(id)).all, done] }));
    const script = async () => ({ Reader: [(await reader(r.id)).all, done], Checker: [allPass, done], Analyst: [[recommend("quote")], done] });
    model.sent = []; model.script = await script();
    await abandon(r.runId, stage, "30 seconds");
    await advance(r.runId);
    expect(model.sent).toEqual([]); // someone may still be working on it
    await abandon(r.runId, stage, "-1 second");
    await advance(r.runId);
    expect([...new Set(model.sent.map((s) => s.agent))]).toEqual(agents);
    const after = await loadRun(r.runId);
    expect(after.run.status).toBe("done");
    expect(after.facts).toEqual(r.facts);
    expect(await count("recommendations", r.id)).toBe(1);
  });
  test("a run that keeps dying at the same point gives up", async () => {
    const r = await run("harrow-creek", async (id) => ({ Reader: [(await reader(id)).all, done] }));
    for (let i = 0; i < 2; i++) { model.script = { Analyst: [[recommend("quote")], done] }; await abandon(r.runId, "recommend", "-1 second"); await advance(r.runId); }
    model.sent = [];
    await abandon(r.runId, "recommend", "-1 second");
    await advance(r.runId);
    expect((await loadRun(r.runId)).run).toMatchObject({ status: "failed", error: expect.stringMatching(/stopped three times/) });
    expect(model.sent).toEqual([]);
  });
});
