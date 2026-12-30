import { describe, expect, test } from "vitest";
import { loadRun } from "@/lib/agents/pipeline";
import { q } from "@/lib/db";
import { events, verify } from "@/lib/record";
import { askBroker, brokerReplied, correctFact, createSubmission, decide, getSubmission, returnToAssistant, runAgents, sendToUnderwriter, type Upload } from "@/lib/submissions";
import { arrive, count, people, prepared, refused, reply, waiting } from "./desk";
import { fixtureRun } from "./fixture";

const { maya, robert, priya, james, helen } = people;
const reason = "Clean losses and good protection.", difference = "The file gives me enough to decide.";
const status = async (id: string) => (await getSubmission(id))!.submission.status;

describe("who can decide", () => {
  test("assistants and compliance cannot, whatever the action", async () => {
    const { id, runId } = await waiting("harrow-creek");
    for (const p of [maya, robert]) for (const action of ["quote", "decline", "refer"] as const) await refused(decide(id, p, { runId, action, reason, difference, referTo: "helen" }), /Only an underwriter/);
    expect(await count("decisions", id)).toBe(0);
  });
  test("the database refuses their decisions even when the application is bypassed", async () => {
    const { id, runId } = await waiting("harrow-creek");
    for (const user of ["maya", "robert", "nobody"])
      await expect(q("insert into decisions (submission_id,run_id,user_id,action,reason,recommended) values ($1,$2,$3,'quote','x','quote')", [id, runId, user])).rejects.toThrow(/Only an underwriter can record a decision/);
  });
  test("compliance can look but not change anything", async () => {
    const { id } = await prepared("northgate");
    await refused(correctFact(id, robert, { factId: "F1", field: "value", value: "Other", reason }), /Compliance can view/);
    await refused(askBroker(id, robert, "Questions", "Please send the missing details."), /Compliance can view/);
    await refused(sendToUnderwriter(id, robert, true), /Compliance can view/);
    await refused(runAgents(id, robert, "recheck"), /Compliance can view/);
  });
  test("an underwriter cannot quote above their authority", async () => {
    const { id, runId } = await waiting("northgate"); // $37 million
    await refused(decide(id, priya, { runId, action: "quote", reason, difference }), /Your authority is \$30,000,000/);
    await decide(id, james, { runId, action: "quote", reason, difference });
    expect(await status(id)).toBe("quoted");
  });
  test("only a senior underwriter can quote past a referral, and only the chief past a decline", async () => {
    const referral = await waiting("bellweather"), decline = await waiting("summit-seasonal");
    await refused(decide(referral.id, priya, { runId: referral.runId, action: "quote", reason, difference }), /senior underwriter/);
    await refused(decide(decline.id, james, { runId: decline.runId, action: "quote", reason, difference }), /Only the Chief/);
    await decide(decline.id, helen, { runId: decline.runId, action: "quote", reason, difference });
    expect(await status(decline.id)).toBe("quoted");
  });
});

describe("referring", () => {
  test("goes only to an underwriter with more authority", async () => {
    const { id, runId } = await waiting("bellweather");
    for (const referTo of ["priya", "james", "maya", "robert", "nobody", undefined]) await refused(decide(id, james, { runId, action: "refer", reason, referTo }), /more authority than you/);
    await refused(decide(id, helen, { runId, action: "refer", reason, referTo: "helen" }), /no one above you/);
    expect(await status(id)).toBe("underwriter");
  });
  test("leaves the decision to the person it went to", async () => {
    const { id, runId } = await waiting("bellweather");
    await decide(id, priya, { runId, action: "refer", reason, referTo: "james" });
    await refused(decide(id, priya, { runId, action: "decline", reason, difference }), /referred to someone else/);
    await decide(id, james, { runId, action: "decline", reason, difference });
    expect((await getSubmission(id))!.decisions.map((d) => [d.user_id, d.action, d.referred_to])).toEqual([["priya", "refer", "james"], ["james", "decline", null]]);
  });
  test("the chief can step in on any referral", async () => {
    const { id, runId } = await waiting("bellweather");
    await decide(id, priya, { runId, action: "refer", reason, referTo: "james" });
    await decide(id, helen, { runId, action: "decline", reason, difference });
    expect(await status(id)).toBe("declined");
  });
});

describe("deciding", () => {
  test("needs a reason, and a second one to disagree with the agents", async () => {
    const { id, runId } = await waiting("harrow-creek");
    await refused(decide(id, priya, { runId, action: "quote", reason: "ok" }), /Give the reason/);
    await refused(decide(id, priya, { runId, action: "decline", reason }), /Say why you disagree/);
    await decide(id, priya, { runId, action: "decline", reason, difference });
    expect((await getSubmission(id))!.decisions[0]).toMatchObject({ recommended: "quote", action: "decline", difference });
  });
  test("is refused on a recommendation that has since been replaced", async () => {
    const { id, runId: old } = await waiting("harrow-creek");
    await returnToAssistant(id, priya, "Please run this again.");
    const runId = await fixtureRun(id);
    await sendToUnderwriter(id, maya, false);
    await refused(decide(id, priya, { runId: old, action: "quote", reason }), /agents have run again/);
    await decide(id, priya, { runId, action: "quote", reason });
  });
  test("is not possible before an assistant sends it on, or twice", async () => {
    const { id, runId } = await prepared("harrow-creek");
    await refused(decide(id, priya, { runId, action: "quote", reason }), /not waiting for a decision/);
    await sendToUnderwriter(id, maya, false);
    await decide(id, priya, { runId, action: "quote", reason });
    await refused(decide(id, helen, { runId, action: "decline", reason, difference }), /not waiting for a decision/);
  });
  test("by two people at the same moment records exactly one decision", async () => {
    const { id, runId } = await waiting("harrow-creek");
    const both = await Promise.allSettled([decide(id, priya, { runId, action: "quote", reason }), decide(id, james, { runId, action: "decline", reason, difference })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await count("decisions", id)).toBe(1);
    expect(verify(await events(id)).ok).toBe(true);
  });
});

describe("correcting facts", () => {
  test("makes the recommendation out of date until the checks run again", async () => {
    const { id, runId } = await prepared("harrow-creek");
    const revenue = (await loadRun(runId)).facts.find((f) => f.key === "annual_revenue")!;
    await correctFact(id, maya, { factId: revenue.id, field: "value", value: "$25,000,000", reason: "Typing error" });
    const after = await loadRun(runId);
    expect(after.outdated).toBe(true);
    expect(after.facts.find((f) => f.id === revenue.id)!.data.value).toBe(25_000_000);
    expect(after.original.find((f) => f.id === revenue.id)!.data.value).toBe(24_600_000);
    await refused(sendToUnderwriter(id, maya, true), /Run the checks again/);

    const recheck = await runAgents(id, maya, "recheck");
    expect((await loadRun(recheck)).facts.find((f) => f.id === revenue.id)!.data.value).toBe(25_000_000);
    expect((await loadRun(recheck)).run).toMatchObject({ stage: "check", facts_run: runId });
  });
  test("of an amount paid also updates the incurred total", async () => {
    const { id, runId } = await prepared("kestrel-auto");
    const claim = (await loadRun(runId)).facts.find((f) => f.data.incurred === 410_000)!;
    await correctFact(id, maya, { factId: claim.id, field: "paid", value: "65,000", reason: "Misread from the scan" });
    expect((await loadRun(runId)).facts.find((f) => f.id === claim.id)!.data).toMatchObject({ paid: 65_000, reserve: 350_000, incurred: 415_000 });
  });
  test("is refused for details that do not exist, bad values and submissions that have moved on", async () => {
    const { id, runId } = await prepared("harrow-creek");
    const location = (await loadRun(runId)).facts.find((f) => f.kind === "location")!.id;
    const change = (field: string, value: string, factId = location) => correctFact(id, maya, { factId, field, value, reason: "Checked the schedule" });
    await refused(change("sqft", "many"), /must be a number/);
    await refused(change("sqft", "92,000"), /already recorded/);
    for (const field of ["number", "colour", "toString", "constructor"]) await refused(change(field, "9"), /cannot be edited/);
    await refused(change("sqft", "1", "F999"), /does not exist/);
    await sendToUnderwriter(id, maya, true);
    await refused(change("sqft", "1"), /while the submission is with an assistant/);
    expect((await loadRun(runId)).corrections).toEqual([]);
  });
});

test("facts read from a scan need a person to confirm them", async () => {
  const { id } = await prepared("kestrel-auto");
  await refused(sendToUnderwriter(id, maya, false), /compared the 4 facts read from a scan/);
  await sendToUnderwriter(id, maya, true);
  expect((await events(id)).at(-1)!.detail).toMatchObject({ confirmed_scanned_facts: expect.arrayContaining([expect.stringMatching(/^F\d+$/)]) });
});

test("a broker's reply starts a full new read and keeps the earlier one", async () => {
  const { id, runId: first } = await prepared("northgate");
  await refused(brokerReplied(id, reply.body, reply.files, "Broker"), /not waiting on the broker/);
  await askBroker(id, maya, "Questions on Northgate", "Please send the square footage and current loss runs.");
  const earlier = await loadRun(first);
  const second = await brokerReplied(id, reply.body, reply.files, "Broker");
  expect((await loadRun(second)).run).toMatchObject({ kind: "full", stage: "read", facts_run: second, status: "running" });
  await fixtureRun(id, second);
  expect(await loadRun(first)).toEqual(earlier);
  expect([earlier.recommendation!.action, (await loadRun(second)).recommendation!.action]).toEqual(["ask", "quote"]);
  expect((await getSubmission(id))!.documents.map((d) => d.name)).toEqual(["Covering email", "Application.pdf", "Schedule of values.xlsx", "Loss run Dakota Farm and Fire.pdf", "Broker reply", "Updated loss runs - five years.pdf"]);
});

test("a full lifecycle leaves a record that verifies and names everyone who acted", async () => {
  const { id, runId: first } = await prepared("northgate");
  await correctFact(id, maya, { factId: "F1", field: "value", value: "Northgate Cold Storage Co.", reason: "Legal name" });
  await askBroker(id, maya, "Questions on Northgate", "Please send the square footage and current loss runs.");
  const runId = await brokerReplied(id, reply.body, reply.files, "Broker");
  await fixtureRun(id, runId);
  await sendToUnderwriter(id, maya, false);
  await decide(id, james, { runId, action: "refer", reason, difference, referTo: "helen" });
  await decide(id, helen, { runId, action: "quote", reason });
  const list = await events(id);
  expect(verify(list).ok).toBe(true);
  expect(list.map((e) => e.type)).toEqual(["received", "agents_started", "facts_recorded", "recommended", "fact_corrected", "emailed_broker", "broker_replied", "agents_started", "facts_recorded", "recommended", "keyed", "sent_to_underwriter", "decided", "decided"]);
  expect(list.filter((e) => e.actor_kind === "person").map((e) => e.actor)).toEqual(["Maya Torres", "Maya Torres", "Maya Torres", "James Whitlock", "Helen Marsh"]);
  expect(first).not.toBe(runId);
});

test("nobody can rewrite or remove what was recorded", async () => {
  const { id } = await prepared("northgate");
  await correctFact(id, maya, { factId: "F1", field: "value", value: "Northgate Cold Storage Co.", reason: "Legal name" });
  await askBroker(id, maya, "Questions", "Please send the missing details.");
  const { id: decided, runId } = await waiting("harrow-creek");
  await decide(decided, priya, { runId, action: "quote", reason });
  for (const [table, change] of [["events", "text='x'"], ["decisions", "reason='x'"], ["corrections", "reason='x'"], ["messages", "body='x'"]]) {
    await expect(q(`update ${table} set ${change}`)).rejects.toThrow(/permanent/);
    await expect(q(`delete from ${table}`)).rejects.toThrow(/permanent/);
  }
});

test("the daily limit on agent runs stops new runs and changes nothing", async () => {
  const id = await arrive("harrow-creek"), before = process.env.DAILY_RUN_LIMIT;
  process.env.DAILY_RUN_LIMIT = "1";
  try { await refused(runAgents(id, maya, "full"), /limit of 1 agent runs/); } finally { process.env.DAILY_RUN_LIMIT = before; }
  expect((await getSubmission(id))!.submission).toMatchObject({ status: "reading", current_run: null });
  expect(await count("runs", id)).toBe(0);
});

describe("files we cannot take", () => {
  const send = (files: Upload[]) => createSubmission({ insured: "Acme", broker: "B", contact: "C", email: "c@b.example", subject: "New", body: "Please see attached.", files });
  const file = (name: string, content: string | Uint8Array): Upload => ({ name, bytes: typeof content === "string" ? new TextEncoder().encode(content) : content });
  const cases: [string, () => Upload[] | Promise<Upload[]>, RegExp][] = [
    ["more than eight files", () => Array.from({ length: 9 }, (_, i) => file(`${i}.txt`, "x")), /up to 8 files/],
    ["more than 4 MB", () => [file("a.txt", new Uint8Array(4_000_001))], /more than 4 MB/],
    ["a type we do not read", () => [file("a.docx", "x")], /not a file type we can read/],
    ["something else renamed to PDF", () => [file("a.pdf", "hello")], /not a readable PDF/],
    ["a damaged PDF", () => [file("a.pdf", "%PDF-1.7 broken")], /could not open a\.pdf/],
    ["a damaged spreadsheet", () => [file("a.xlsx", "PK broken")], /could not open a\.xlsx/],
    ["something else renamed to TXT", () => [file("a.txt", new Uint8Array([80, 0, 1, 2]))], /not a readable text file/],
    ["a spreadsheet too long to read whole", async () => {
      const { default: ExcelJS } = await import("exceljs");
      const book = new ExcelJS.Workbook(), sheet = book.addWorksheet("Schedule");
      for (let i = 0; i < 501; i++) sheet.addRow([i, "Warehouse"]);
      return [file("a.xlsx", new Uint8Array(await book.xlsx.writeBuffer()))];
    }, /more than 500 rows/],
  ];
  test.each(cases)("%s: refused in plain words, with nothing saved", async (_, files, why) => {
    const rows = async () => q("select (select count(*) from submissions) s, (select count(*) from documents) d, (select count(*) from events) e");
    const before = await rows();
    await refused(send([file("good.txt", "fine"), ...(await files())].slice(0, 9)), why);
    expect(await rows()).toEqual(before);
  });
  test("a bad file in a broker's reply leaves the submission waiting on the broker", async () => {
    const { id } = await prepared("northgate");
    await askBroker(id, maya, "Questions", "Please send the missing details.");
    await refused(brokerReplied(id, reply.body, [file("a.pdf", "hello")], "Broker"), /not a readable PDF/);
    expect(await status(id)).toBe("broker");
    expect(await count("documents", id)).toBe(4);
    expect(await count("runs", id)).toBe(1);
  });
});
