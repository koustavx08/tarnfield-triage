import { expect, test } from "vitest";
import { differs, filterRecords, getRecord, listRecords } from "@/components/records/data";
import type { Person } from "@/lib/checks";
import { q } from "@/lib/db";
import { byBroker, type Case, corrections, disagreements, firstResponse, loadOverview, median, openWork, outcomes, type Ruling, share } from "@/lib/overview";
import { log } from "@/lib/record";
import { ready } from "@/lib/seed";
import { correctFact, decide, runAgents, sendToUnderwriter } from "@/lib/submissions";
import { fixtureRun } from "./fixture";

const at = (hour: number) => new Date(Date.UTC(2027, 0, 4, hour));
const make = (id: string, status: Case["status"], received: number, answered: number | null, broker = "Lakeline"): Case => ({ id, insured: `Insured ${id}`, broker, status, received_at: at(received), first_response_at: answered == null ? null : at(answered), simulated: id === "A" });
const ruling = (id: string, recommended: Ruling["recommended"], action: Ruling["action"]): Ruling => ({ submission_id: id, insured: id, recommended, action });

test("median and share say nothing when there is nothing", () => {
  expect(median([])).toBeNull();
  expect(median([5, 1, 3])).toBe(3);
  expect(median([4, 1, 3, 2])).toBe(2.5);
  expect(share(0, 0)).toBe("None yet");
  expect(share(2, 3)).toBe("2 of 3 (67%)");
});

test("first response counts only answered submissions, and exactly 24 hours is within a day", () => {
  expect(firstResponse([make("A", "check", 0, null)])).toBeNull();
  const r = firstResponse([make("A", "quoted", 0, 24), make("B", "broker", 0, 2), make("C", "declined", 0, 25), make("D", "check", 0, null)])!;
  expect(r).toEqual({ count: 3, median: 24 * 3600_000, withinDay: 2, simulated: 1 });
});

test("open work shows the longest waiting at each stage and leaves out finished work", () => {
  const stages = openWork([make("A", "check", 5, null), make("B", "check", 1, null), make("C", "quoted", 0, 1)]);
  expect(stages.find((s) => s.status === "check")).toMatchObject({ count: 2, longest: { id: "B" } });
  expect(stages.reduce((a, s) => a + s.count, 0)).toBe(2);
  expect(stages.find((s) => s.status === "referred")).toMatchObject({ count: 0, longest: null });
});

test("disagreements are grouped by direction", () => {
  const rulings = [ruling("A", "refer", "decline"), ruling("B", "quote", "quote"), ruling("C", "refer", "decline"), ruling("D", "decline", "quote")];
  expect(disagreements(rulings).map((d) => [d.recommended, d.decided, d.cases.map((c) => c.submission_id)])).toEqual([["refer", "decline", ["A", "C"]], ["decline", "quote", ["D"]]]);
  expect(outcomes(rulings)).toEqual([{ action: "quote", count: 2 }, { action: "decline", count: 2 }, { action: "refer", count: 0 }]);
});

test("corrections count facts and submissions separately", () => {
  expect(corrections([])).toBeNull();
  expect(corrections([{ submission_id: "A", facts: 10, corrected: 1 }, { submission_id: "A", facts: 12, corrected: 2 }, { submission_id: "B", facts: 8, corrected: 0 }])).toEqual({ facts: 30, corrected: 3, submissions: 2, submissionsCorrected: 1 });
});

test("brokers are listed by volume with outcomes", () => {
  expect(byBroker([make("A", "quoted", 0, 1, "Zed"), make("B", "declined", 0, 1), make("C", "referred", 0, null)])).toEqual([
    { broker: "Lakeline", received: 2, quoted: 0, declined: 1, open: 1 }, { broker: "Zed", received: 1, quoted: 1, declined: 0, open: 0 },
  ]);
});

test("the record covers every run and separates corrections a run used from later ones", async () => {
  await ready();
  const people = Object.fromEntries((await q<Person>("select * from users")).map((p) => [p.id, p]));
  const id = (await q<{ id: string }>("select id from submissions where sample_key='harrow-creek'"))[0].id;
  const first = await fixtureRun(id);
  await correctFact(id, people.maya, { factId: "F1", field: "value", value: "Harrow Creek Milling", reason: "Legal name on the application" });
  const second = await runAgents(id, people.maya, "recheck");
  // Copies the first run's results, so no model is needed.
  await q("insert into checks (run_id,rule_id,method,result,explanation,refs) select $2,rule_id,method,result,explanation,refs from checks where run_id=$1", [first, second]);
  await q("insert into recommendations (run_id,submission_id,action,headline,reasons,questions,terms,message) select $2,submission_id,action,headline,reasons,questions,terms,message from recommendations where run_id=$1", [first, second]);
  await q("update runs set status='done', finished_at=now() where id=$1", [second]);
  await q("update submissions set status='check' where id=$1", [id]);
  await sendToUnderwriter(id, people.maya, true);
  await decide(id, people.helen, { runId: second, action: "decline", reason: "Outside our plan for this year.", difference: "We have too much milling already." });

  const record = (await getRecord(id))!;
  expect(record.runs.map((r) => r.run.id)).toEqual([first, second]);
  expect(record.runs.map((r) => r.corrections[0].used)).toEqual([false, true]);
  expect(record.runs.map((r) => r.facts_used[0].data.value === "Harrow Creek Milling")).toEqual([false, true]);
  expect(record.runs[1].corrections[0].user_name).toBe("Maya Torres");
  expect(record.integrity).toMatchObject({ ok: true, documents_unchanged: true });
  expect(record.documents[0]).not.toHaveProperty("bytes");
  expect(differs(record.decisions[0])).toBe(true);

  const all = await listRecords();
  const none = { text: "", decision: "", by: "", disagreed: false };
  expect(filterRecords(all, { ...none, disagreed: true, by: "helen" }).map((r) => r.id)).toEqual([id]);
  expect(filterRecords(all, { ...none, disagreed: true, by: "james" })).toEqual([]);
  expect(filterRecords(all, { ...none, decision: "none" })).toHaveLength(all.length - 1);
  expect(filterRecords(all, { ...none, text: id.toLowerCase() })).toHaveLength(1);

  const { cases, readings } = await loadOverview();
  expect(cases.every((c) => c.simulated)).toBe(true);
  expect(readings).toEqual([{ submission_id: id, facts: record.runs[1].facts_used.length, corrected: 1 }]);

  expect(record.runs[1].corrections[0].carried_over).toBe(false);
  await log(id, { actorKind: "system", actor: "Tarnfield Triage", type: "correction_kept", text: "Kept", detail: { run: first, fact: "F1", field: "value" } });
  expect((await getRecord(id))!.runs[0].corrections[0].carried_over).toBe(true);

  await q("update documents set bytes='changed' where id=$1", [record.documents[0].id]);
  expect((await getRecord(id))!.integrity.documents_unchanged).toBe(false);
  await q("alter table events disable trigger events_permanent");
  await q("update events set text='changed' where submission_id=$1 and seq=3", [id]);
  await q("alter table events enable trigger events_permanent");
  expect((await getRecord(id))!.integrity).toMatchObject({ ok: false, broken_at: 3 });
});
