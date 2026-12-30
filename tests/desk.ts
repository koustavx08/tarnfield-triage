// What the tests share: the people, fresh submissions, and a check that a refusal is a plain one.
import { expect } from "vitest";
import type { Person } from "@/lib/checks";
import { q } from "@/lib/db";
import { loadFiles, ready, sampleReply, samples } from "@/lib/seed";
import { createSubmission, Refused, sendToUnderwriter } from "@/lib/submissions";
import { fixtureRun } from "./fixture";

process.env.DAILY_RUN_LIMIT = "1000";
await ready();
export const people = Object.fromEntries((await q<Person>("select * from users")).map((p) => [p.id, p]));

/** A new copy of a sample. The date is fixed so that loss runs do not go stale as the calendar moves. */
export function arrive(key: string) {
  const s = samples().find((x) => x.key === key)!;
  return createSubmission({ ...s, sampleKey: key, files: loadFiles(key, s.files), receivedAt: new Date("2026-12-29T15:00:00Z") });
}
/** A submission the agents have prepared, waiting for an assistant. */
export async function prepared(key: string) { const id = await arrive(key); return { id, runId: await fixtureRun(id) }; }
/** A submission an assistant has checked, waiting for an underwriter. */
export async function waiting(key: string) { const s = await prepared(key); await sendToUnderwriter(s.id, people.maya, true); return s; }
export const reply = sampleReply("northgate")!;

export async function refused(attempt: Promise<unknown>, why: RegExp) {
  const e = await attempt.then(() => null, (x) => x);
  expect(e).toBeInstanceOf(Refused);
  expect(e.message).toMatch(why);
}
export const count = async (table: string, id: string) => (await q<{ n: number }>(`select count(*)::int n from ${table} where submission_id=$1`, [id]))[0].n;
