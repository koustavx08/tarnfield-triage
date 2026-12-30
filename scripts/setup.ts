// Creates the tables and sample data. Safe to run again. Add --agents to have the agents read any unread samples.
import { advance, startRun } from "../lib/agents/pipeline";
import { q, tx } from "../lib/db";
import { setup } from "../lib/seed";

async function main() {
  await setup();
  console.log("Tables and samples are ready.");
  if (!process.argv.includes("--agents")) return;
  const todo = await q<{ id: string; insured: string }>("select s.id, s.insured from submissions s left join runs r on r.id=s.current_run where s.status='reading' and (r.id is null or r.status='failed') order by s.id");
  const work = [...todo];
  await Promise.all([0, 1, 2].map(async () => {
    for (let s = work.shift(); s; s = work.shift()) {
      const run = await tx((db) => startRun(db, s.id, "full", "Setup"));
      await advance(run);
      const r = (await q<{ status: string; error: string | null; action: string | null }>("select r.status, r.error, x.action from runs r left join recommendations x on x.run_id=r.id where r.id=$1", [run]))[0];
      console.log(s.id, s.insured, r.status, r.action ?? r.error);
    }
  }));
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
