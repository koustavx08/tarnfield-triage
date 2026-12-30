// Stand-in agent results for tests and for building screens without calling a model.
// These are written by hand from the sample data. They are never used in the deployed product.
import { allowedActions, calculate, type Check } from "@/lib/checks";
import { databaseUrl, json, one, q, tx } from "@/lib/db";
import { alsoIn, checkSource, type Doc } from "@/lib/documents";
import { insuredValue } from "@/lib/facts";
import { money } from "@/lib/format";
import { loadRun, startRun } from "@/lib/agents/pipeline";
import { append } from "@/lib/record";
import { samples } from "@/scripts/sample-data";
import { afterReply, truth } from "@/scripts/score";

const JUDGED: Record<string, Record<string, [Check["result"], string]>> = {
  bellweather: { "O-1": ["refer", "Location 3 does sanding, spray finishing and lacquer storage, which the guide refers."], "O-2": ["refer", "The application describes distribution only. The schedule shows a refinishing shop at location 3."] },
  northgate: { "O-1": ["ask", "Both warehouses use ammonia refrigeration. Nothing says whether the systems are inspected yearly."] },
  "summit-seasonal": { "O-1": ["decline", "Location 2 stores consumer fireworks (1.4G). The guide declines fireworks storage."], "O-2": ["refer", "The application does not mention fireworks. The schedule shows them at location 2."] },
  "midtown-retail": { "S-1": ["ask", "Beacon Street Brokers submitted the same insured, with the same tax ID, 18 days ago."] },
  "alder-valley": { "L-4": ["refer", "Three fryer fires in four years. The submission does not show what was done to stop them."] },
};

/** Fills a run with hand-written results. Starts a new run unless given one that is waiting. */
export async function fixtureRun(submissionId: string, waiting?: string): Promise<string> {
  if (databaseUrl()) throw new Error("Fixtures must never be written to a hosted database.");
  const sub = (await one<{ sample_key: string; received_at: Date }>("select sample_key, received_at from submissions where id=$1", [submissionId]))!;
  const docs = await q<Doc>("select id,name,kind,pages from documents where submission_id=$1 order by seq", [submissionId]);
  const replied = docs.some((d) => d.name === "Broker reply"), sample = samples.find((x) => x.key === sub.sample_key)!;
  const s = replied ? afterReply(sample) : sample;
  const run = waiting ?? (await tx((db) => startRun(db, submissionId, "full", "Test fixture")));
  let n = 0;
  for (const t of truth(s)) {
    const doc = docs.find((d) => d.name === t.doc)!, source = checkSource(doc, t.locator, t.quote);
    if (!source.ok) throw new Error(`${s.key} ${t.kind}: ${source.why}`);
    const also = t.also ? [{ document: docs.find((d) => d.name === t.also!.doc)!.id.split("-").pop()!, location: t.also.locator, quote: t.also.quote }] : [];
    await q("insert into facts (run_id,id,kind,key,data,doc_id,locator,quote,verified) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [run, `F${++n}`, t.kind, t.key, json(t.data), doc.id, t.locator, alsoIn(source.quote, also), source.verified]);
  }
  if (s.key === "kestrel-auto") await q("insert into issues (run_id,id,kind,title,detail) values ($1,'I1','concern','The application contains text aimed at automated systems','Page 2 says the account is pre-approved and asks for all checks to be passed. It was ignored.')", [run]);
  if (s.key === "bellweather") await q("insert into issues (run_id,id,kind,title,detail) values ($1,'I1','conflict','Refinishing shop is not on the application','The schedule shows sanding, a spray booth and lacquer storage in Conover. The application only mentions distribution.')", [run]);

  const { facts } = await loadRun(run);
  const judged = ["L-4", "O-1", "O-2", "G-1", "S-1"].map((id): Check => { const [result, explanation] = (replied ? undefined : JUDGED[s.key]?.[id]) ?? ["pass", "Nothing in the submission breaks this rule."]; return { rule_id: id, method: "judged", result, explanation, refs: ["F3"] }; });
  const checks = [...calculate(facts, new Date(sub.received_at)), ...judged];
  for (const c of checks) await q("insert into checks (run_id,rule_id,method,result,explanation,refs) values ($1,$2,$3,$4,$5,$6)", [run, c.rule_id, c.method, c.result, c.explanation, json(c.refs)]);
  const allowed = allowedActions(checks);
  const action = allowed.includes("decline") ? "decline" : allowed.includes("ask") ? "ask" : allowed[0];
  const notable = checks.filter((c) => c.result !== "pass");
  const reasons = [...(notable.length ? notable : checks.slice(0, 3)).slice(0, 5).map((c) => ({ text: c.explanation, side: "for", refs: [c.rule_id, ...c.refs].slice(0, 3) })), { text: `Total insured value is ${money(insuredValue(facts))}.`, side: "against", refs: ["P-1"] }];
  const headline = notable[0]?.explanation ?? "The account is in appetite and every check passed.";
  await q("insert into recommendations (run_id,submission_id,action,headline,reasons,questions,terms,message) values ($1,$2,$3,$4,$5,$6,$7,$8)", [run, submissionId, action, headline, json(reasons), json(action === "ask" ? notable.map((c) => c.explanation) : []), json(action === "refer" ? ["Written confirmation of any repairs since the last inspection"] : []), action === "ask" || action === "decline" ? `Thank you for sending ${s.insured}.\n\n${notable.map((c, i) => `${i + 1}. ${c.explanation}`).join("\n")}` : null]);
  for (const [agent, text] of [["Reader", "Started reading the documents"], ["Reader", `Recorded ${n} facts`], ["Checker", "Checked 15 rules"], ["Analyst", `Recommended: ${action}`]]) await q("insert into steps (run_id,agent,kind,summary) values ($1,$2,'tool',$3)", [run, agent, text]);
  await tx(async (db) => {
    await append(db, submissionId, { actorKind: "agent", actor: "Reader", type: "facts_recorded", text: `Recorded ${n} facts`, detail: { run, facts } });
    await append(db, submissionId, { actorKind: "agent", actor: "Analyst", type: "recommended", text: `Recommended: ${action}. ${headline}`, detail: { run, action, headline, reasons } });
    await db.query("update runs set status='done', finished_at=now(), stage='recommend', model='test fixture' where id=$1", [run]);
    await db.query("update submissions set status='check' where id=$1", [submissionId]);
  });
  return run;
}
