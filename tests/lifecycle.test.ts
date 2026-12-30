import { expect, test } from "vitest";
import type { Person } from "@/lib/checks";
import { q } from "@/lib/db";
import { events, verify } from "@/lib/record";
import { ready } from "@/lib/seed";
import { decide, getSubmission, sendToUnderwriter } from "@/lib/submissions";
import { fixtureRun } from "./fixture";

test("a submission goes from arrival to a recorded decision by a person", async () => {
  await ready();
  const { id } = (await q<{ id: string }>("select id from submissions where sample_key='harrow-creek'"))[0];
  const people = Object.fromEntries((await q<Person>("select * from users")).map((p) => [p.id, p]));
  const runId = await fixtureRun(id);
  await sendToUnderwriter(id, people.maya, false);
  await decide(id, people.priya, { runId, action: "quote", reason: "Clean losses and good protection." });
  expect((await getSubmission(id))!.submission.status).toBe("quoted");
  const list = await events(id);
  expect(list.at(-1)).toMatchObject({ actor: "Priya Nair", actor_kind: "person", type: "decided" });
  expect(verify(list).ok).toBe(true);
});
