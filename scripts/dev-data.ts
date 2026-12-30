// Fills the local database with hand-written results, so screens can be built without a model: npm run dev:data
import { q } from "../lib/db";
import { setup } from "../lib/seed";
import { cannotDecide, decide, getSubmission, sendToUnderwriter } from "../lib/submissions";
import type { Person } from "../lib/checks";
import { fixtureRun } from "../tests/fixture";

async function main() {
  await setup();
  const people = Object.fromEntries((await q<Person>("select * from users")).map((p) => [p.id, p]));
  for (const { id, sample_key } of await q<{ id: string; sample_key: string }>("select id, sample_key from submissions where status='reading' order by id")) {
    if (sample_key === "alder-valley") continue; // left unread, so the "agents have not started" state can be seen
    const runId = await fixtureRun(id);
    if (["harrow-creek", "pelican-bay", "summit-seasonal", "bellweather"].includes(sample_key)) await sendToUnderwriter(id, people.maya, true);
    if (sample_key === "summit-seasonal") {
      const s = (await getSubmission(id))!, who = people[s.submission.assigned_to!];
      if (!cannotDecide(who, s.submission, "decline", s.tiv, s.run!.checks)) await decide(id, who, { runId, action: "decline", reason: "Consumer fireworks are stored in Carthage, which we do not write." });
    }
    if (sample_key === "bellweather") await decide(id, people.james, { runId, action: "refer", reason: "The spray booth needs a view from the chief before we go further.", referTo: "helen" });
  }
  console.log("Local test data is ready.");
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
