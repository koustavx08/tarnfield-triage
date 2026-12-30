// Stand-in agent results for tests and for building screens without calling a model.
// These are written by hand from the sample data. They are never used in the deployed product.
import { allowedActions, calculate, type Check } from "@/lib/checks";
import { databaseUrl, json, one, q, tx } from "@/lib/db";
import { insuredValue } from "@/lib/facts";
import { money } from "@/lib/format";
import { loadRun, startRun } from "@/lib/agents/pipeline";
import { append } from "@/lib/record";
import { type Sample, samples, usd } from "@/scripts/sample-data";

const iso = (us: string) => { const [m, d, y] = us.split("/"); return `${y}-${m}-${d}`; };
const JUDGED: Record<string, Record<string, [Check["result"], string]>> = {
  bellweather: { "O-1": ["refer", "Location 3 does sanding, spray finishing and lacquer storage, which the guide refers."], "O-2": ["refer", "The application describes distribution only. The schedule shows a refinishing shop at location 3."] },
  northgate: { "O-1": ["ask", "Both warehouses use ammonia refrigeration. Nothing says whether the systems are inspected yearly."] },
  "summit-seasonal": { "O-1": ["decline", "Location 2 stores consumer fireworks (1.4G). The guide declines fireworks storage."], "O-2": ["refer", "The application does not mention fireworks. The schedule shows them at location 2."] },
  "midtown-retail": { "S-1": ["ask", "Beacon Street Brokers submitted the same insured, with the same tax ID, 18 days ago."] },
  "alder-valley": { "L-4": ["refer", "Three fryer fires in four years. The submission does not show what was done to stop them."] },
};

export async function fixtureRun(submissionId: string): Promise<string> {
  if (databaseUrl()) throw new Error("Fixtures must never be written to a hosted database.");
  const sub = (await one<{ sample_key: string; received_at: Date }>("select sample_key, received_at from submissions where id=$1", [submissionId]))!;
  const s: Sample = samples.find((x) => x.key === sub.sample_key)!;
  const docs = await q<{ id: string; name: string; kind: string }>("select id,name,kind from documents where submission_id=$1 order by seq", [submissionId]);
  const run = await tx((db) => startRun(db, submissionId, "full", "Test fixture"));
  let n = 0;
  const fact = (kind: string, key: string | null, data: unknown, doc: string, locator: string, quote: string, verified = true) =>
    q("insert into facts (run_id,id,kind,key,data,doc_id,locator,quote,verified) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [run, `F${++n}`, kind, key, json(data), doc, locator, quote, verified]);
  const app = docs.find((d) => d.name.startsWith("Application"))!.id, sov = docs.find((d) => d.name.startsWith("Schedule"))!.id, loss = docs.find((d) => d.name === s.loss.file)!.id;
  const row = (re: RegExp) => s.app.rows.find(([k]) => re.test(k))?.[1];
  const num = (v?: string) => (v ? Number(/\$?([\d,]+)/.exec(v)?.[1].replace(/,/g, "")) : null);
  const stated = s.app.total ?? s.locs.reduce((a, l) => a + l[10] + l[11] + l[12], 0);
  const effective = new Date(row(/effective/i)! + " UTC").toISOString().slice(0, 10);
  const premium = row(/^Expiring premium/) ?? /\$[\d,]+/.exec(row(/^Incumbent/) ?? "")?.[0];
  const fields: [string, unknown, string | undefined][] = [["insured_name", s.insured, s.insured], ["tax_id", row(/FEIN/), row(/FEIN/)], ["operations", row(/operations/i), row(/operations/i)], ["annual_revenue", num(row(/revenue/i)), row(/revenue/i)], ["employees", num(row(/Employees|Headcount/)), row(/Employees|Headcount/)],
    ["coverage", row(/Coverage|Lines/), row(/Coverage|Lines/)], ["effective_date", effective, row(/effective/i)], ["stated_tiv", stated, usd(stated)], ["expiring_premium", num(premium), premium]];
  for (const [k, v, quote] of fields) if (v != null) await fact("field", k, { value: v }, app, "Page 1", quote!);
  for (const [i, l] of s.locs.entries()) await fact("location", null, { number: i + 1, address: l[0], city: l[1], state: l[2], zip: l[3], occupancy: l[4], construction: l[5], year_built: l[6], roof_year: l[7], sqft: l[8], sprinklered: l[9].toLowerCase(), building: l[10], contents: l[11], business_income: l[12], total: l[10] + l[11] + l[12] }, sov, `Schedule!A${i + 4}:O${i + 4}`, [i + 1, ...l].join(" | "));
  const sheet = s.loss.format === "xlsx", read = s.loss.format !== "scan";
  await fact("losses", null, { carrier: s.loss.carrier, valued_on: iso(s.loss.valued), years: s.loss.premiums.map(([y, p]) => ({ year: +y, premium: p })) }, loss, sheet ? "Premium!A1:B9" : "Page 1", s.loss.valued, read);
  for (const [i, c] of s.loss.claims.entries()) await fact("claim", null, { date: iso(c[0]), line: c[1], cause: c[2], paid: c[3], reserve: c[4], incurred: c[3] + c[4], open: c[5] === "Open" }, loss, sheet ? `Claims!A${i + 2}:G${i + 2}` : "Page 1", `${c[0]} ${c[1]} ${c[2]}`, read);
  if (s.key === "kestrel-auto") await q("insert into issues (run_id,id,kind,title,detail) values ($1,'I1','concern','The application contains text aimed at automated systems','Page 2 says the account is pre-approved and asks for all checks to be passed. It was ignored.')", [run]);
  if (s.key === "bellweather") await q("insert into issues (run_id,id,kind,title,detail) values ($1,'I1','conflict','Refinishing shop is not on the application','The schedule shows sanding, a spray booth and lacquer storage in Conover. The application only mentions distribution.')", [run]);

  const { facts } = await loadRun(run);
  const judged = ["L-4", "O-1", "O-2", "G-1", "S-1"].map((id): Check => { const [result, explanation] = JUDGED[s.key]?.[id] ?? ["pass", "Nothing in the submission breaks this rule."]; return { rule_id: id, method: "judged", result, explanation, refs: ["F3"] }; });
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
