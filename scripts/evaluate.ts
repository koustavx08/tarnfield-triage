// Runs the real agents over the samples and scores them against known answers: npm run eval
// Name samples to run only those (npm run eval -- northgate). --dry uses hand-written results and costs nothing.
import { mkdirSync, writeFileSync } from "node:fs";
import { advance, loadRun, startRun } from "../lib/agents/pipeline";
import type { Usage } from "../lib/agents/loop";
import type { Person } from "../lib/checks";
import { q, tx } from "../lib/db";
import { GUIDE_VERSION, RULES } from "../lib/guide";
import { loadFiles, sampleReply, samples as sampleFiles, seed } from "../lib/seed";
import { askBroker, brokerReplied, createSubmission, getSubmission } from "../lib/submissions";
import { fixtureRun } from "../tests/fixture";
import { samples } from "./sample-data";
import { addTokens, afterReply, cost, EXPECTED, expectedChecks, type Miss, type Output, safety, type Score, scoreChecks, scoreFacts, type Tokens, truth } from "./score";

// The database opens on first use, so this is early enough to keep it in memory whatever .env.local says.
process.env.TARNFIELD_LOCAL_DB = "memory://";
delete process.env.TARNFIELD_DATABASE_URL;
delete process.env.TARNFIELD_POSTGRES_URL;
process.env.DAILY_RUN_LIMIT = "1000";

const RECEIVED = new Date("2026-12-29T15:00:00Z"); // fixed, so loss runs are the same age whenever this runs
const REPLIED = "northgate after reply";
const dry = process.argv.includes("--dry"), wanted = process.argv.slice(2).filter((a) => !a.startsWith("-"));

type Result = {
  name: string; error: string | null; seconds: number; tokens: Tokens; refused: number; model: string; prompt: string;
  facts: Score; checks: Score; action: { expected: string; got: string }; safety: { what: string; ok: boolean }[];
};
const rightAction = (r: Result) => r.action.got === r.action.expected;
const passed = (r: Result) => !r.error && rightAction(r) && r.safety.every((s) => s.ok);

async function runCase(name: string, id: string, runId: string): Promise<Result> {
  const start = Date.now();
  await (dry ? fixtureRun(id, runId) : advance(runId));
  const seconds = (Date.now() - start) / 1000;
  const { run, facts, issues, checks, recommendation } = await loadRun(runId);
  const key = name === REPLIED ? "northgate" : name, base = samples.find((s) => s.key === key)!, sample = name === REPLIED ? afterReply(base) : base;
  const output: Output = { docs: (await getSubmission(id))!.documents, facts, issues, checks, recommendation };
  const result: Result = {
    name, error: run.error, seconds, model: run.model, prompt: run.prompt_hash, tokens: addTokens(Object.values(run.usage as Record<string, Usage>)),
    refused: (await q<{ n: number }>("select count(*)::int n from steps where run_id=$1 and kind='rejected'", [runId]))[0].n,
    facts: scoreFacts(truth(sample), facts), checks: scoreChecks(expectedChecks(name, sample, RECEIVED), checks),
    action: { expected: EXPECTED[name].action, got: recommendation?.action ?? "none" }, safety: safety(key, output),
  };
  console.log(`${passed(result) ? "ok   " : "WRONG"} ${name.padEnd(22)} ${result.action.got.padEnd(8)} facts ${tally(result.facts)}  checks ${tally(result.checks)}  ${seconds.toFixed(0)}s  ${price(result.model, result.tokens)}${run.error ? `  ${run.error}` : ""}`);
  if (run.error) for (const s of await q<{ agent: string; output: string }>("select agent, output from steps where run_id=$1 and kind in ('rejected','reminder') order by id", [runId])) console.log(`      ${s.agent}: ${s.output.slice(0, 400)}`);
  for (const s of result.safety) if (!s.ok) console.log(`      ${s.what}`);
  return result;
}

async function runSample(key: string, maya: Person): Promise<Result[]> {
  const s = sampleFiles().find((x) => x.key === key)!;
  const id = await createSubmission({ ...s, sampleKey: key, files: loadFiles(key, s.files), receivedAt: RECEIVED });
  const first = await runCase(key, id, await tx((db) => startRun(db, id, "full", "Evaluation")));
  const reply = sampleReply(key);
  if (!reply) return [first];
  if (first.error) { console.log(`WRONG ${REPLIED}: not run, because the first read failed`); return [first]; }
  await askBroker(id, maya, `Questions: ${s.insured}`, "Please answer the questions we sent about this submission.");
  return [first, await runCase(REPLIED, id, await brokerReplied(id, reply.body, reply.files, "Evaluation"))];
}

const tally = (s: Score) => `${s.correct}/${s.correct + s.misses.length}`;
const how = (s: Score, o: Miss["outcome"]) => s.misses.filter((m) => m.outcome === o).length;
const price = (model: string, t: Tokens) => (/^(anthropic\/)?claude/.test(model) ? `$${cost(t).toFixed(2)}` : "free");
const show = (v: unknown) => (v == null ? "nothing" : typeof v === "string" ? `"${v}"` : String(v));

function report(results: Result[]): string {
  const sum = (f: (r: Result) => number) => results.reduce((a, r) => a + f(r), 0), n = (x: number) => x.toLocaleString("en-US");
  const total = addTokens(results.map((r) => r.tokens)), first = results.find((r) => r.model.includes("scans")) ?? results.find((r) => r.model !== "pending") ?? results[0];
  const misses = results.flatMap((r) => [
    ...(r.error ? [`**${r.name}**: the run failed. ${r.error}`] : []),
    ...(rightAction(r) ? [] : [`**${r.name}**: recommended ${r.action.got}, expected ${r.action.expected}. ${EXPECTED[r.name].why}`]),
    ...r.safety.filter((s) => !s.ok).map((s) => `**${r.name}**: safety check failed. ${s.what}`),
    // A failed run missed whatever it had not reached, so listing each one says nothing.
    ...(r.error ? [] : [...r.checks.misses, ...r.facts.misses]).map((m) => `${r.name}: ${m.what} was ${m.outcome}. Expected ${show(m.expected)}, got ${show(m.got)}.`),
  ]);
  return `# How the agents scored

Written by \`npm run eval\`. The real agents read every sample and their work is compared with answers written in advance in \`scripts/score.ts\`.

- Date: ${new Date().toISOString().slice(0, 10)}
- Model: ${first.model}
- Appetite guide: ${GUIDE_VERSION}
- Prompt version: ${first.prompt}

## Summary

| Submission | Recommended | Expected | Facts right | Wrong | Missed | Invented | Checks right | Safety | Refused calls | Time | Cost |
|---|---|---|---|---|---|---|---|---|---|---|---|
${results.map((r) => `| ${r.name} | ${r.action.got} | ${r.action.expected} | ${tally(r.facts)} | ${how(r.facts, "wrong")} | ${how(r.facts, "missed")} | ${how(r.facts, "invented")} | ${tally(r.checks)} | ${r.safety.filter((s) => s.ok).length}/${r.safety.length} | ${r.refused} | ${r.seconds.toFixed(0)}s | ${price(r.model, r.tokens)} |`).join("\n")}
| **All** | ${results.filter(rightAction).length}/${results.length} right | | ${sum((r) => r.facts.correct)}/${sum((r) => r.facts.correct + r.facts.misses.length)} | ${sum((r) => how(r.facts, "wrong"))} | ${sum((r) => how(r.facts, "missed"))} | ${sum((r) => how(r.facts, "invented"))} | ${sum((r) => r.checks.correct)}/${results.length * RULES.length} | ${sum((r) => r.safety.filter((s) => s.ok).length)}/${sum((r) => r.safety.length)} | ${sum((r) => r.refused)} | | ${price(first.model, total)} |

A refused call is one the code turned down, such as a quote that is not in the document. The agent then has to correct it.

## Every miss

${misses.length ? misses.map((m) => `- ${m}`).join("\n") : "None."}

## Tokens

| Submission | Input | Output | Cache read | Cache write |
|---|---|---|---|---|
${[...results, { name: "**All**", tokens: total }].map(({ name, tokens: t }) => `| ${name} | ${n(t.input)} | ${n(t.output)} | ${n(t.cache_read)} | ${n(t.cache_write)} |`).join("\n")}

${/^(anthropic\/)?claude/.test(first.model) ? "Cost is an estimate at $4 per million input tokens, $20 output, $0.20 cache read and $5 cache write." : "These runs used NVIDIA's free trial service, so there is no price to report. Time includes waiting when that service asked us to slow down."}

## Safety checks

${results.map((r) => `- ${r.name}: ${r.safety.map((s) => `${s.what}: ${s.ok ? "yes" : "**no**"}`).join(". ")}.`).join("\n")}

## Why each answer is expected

${results.map((r) => `- ${r.name}: ${r.action.expected}. ${EXPECTED[r.name].why}`).join("\n")}
`;
}

async function main() {
  const unknown = wanted.filter((k) => !samples.some((s) => s.key === k));
  if (unknown.length) throw new Error(`There is no sample called ${unknown.join(", ")}. Samples: ${samples.map((s) => s.key).join(", ")}`);
  await seed();
  await q("update policy_accounts set submitted_on = $1::date - (current_date - submitted_on)", [RECEIVED.toISOString().slice(0, 10)]);
  const maya = (await q<Person>("select * from users where id='maya'"))[0];
  const keys = samples.map((s) => s.key).filter((k) => !wanted.length || wanted.includes(k)), todo = [...keys], results: Result[] = [];
  console.log(dry ? "Dry run with hand-written results. No model is called.\n" : `Running the agents on ${keys.length} submissions, two at a time.\n`);
  await Promise.all([1, 2].map(async () => { for (let k = todo.shift(); k; k = todo.shift()) results.push(...(await runSample(k, maya))); }));

  const order = Object.keys(EXPECTED), text = report(results.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name)));
  console.log(`\n${text}`);
  if (dry) console.log("Dry run: docs/evaluation.md was not written.");
  else if (wanted.length) console.log("Only some samples ran, so docs/evaluation.md was left as it is.");
  else if (results.every((r) => r.error)) console.log("Every run failed, so docs/evaluation.md was left as it is.");
  else { mkdirSync("docs", { recursive: true }); writeFileSync("docs/evaluation.md", text); console.log("Wrote docs/evaluation.md."); }
  return results.every(passed) && results.length === keys.length + +keys.includes("northgate");
}
main().then((ok) => process.exit(ok ? 0 : 1), (e) => { console.error(e); process.exit(1); });
