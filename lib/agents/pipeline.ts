import { createHash, randomUUID } from "node:crypto";
import { type Action, type Check, ruleTitle } from "../checks";
import { type Db, json, one, pool, q, tx } from "../db";
import { type Doc, isScan } from "../documents";
import { applyCorrections, type Correction, type Fact } from "../facts";
import { GUIDE_VERSION, PRINCIPLES, RULES } from "../guide";
import { append, log } from "../record";
import { ANALYST_PROMPT, recommend } from "./analyst";
import { CHECKER_PROMPT, check } from "./checker";
import { type Client, connect, plainError } from "./client";
import { step, type Usage } from "./loop";
import { read, READER_PROMPT } from "./reader";

export type Context = { runId: string; submissionId: string; docs: Doc[]; receivedAt: Date; client: Client; model: string };
export type Issue = { id: string; kind: "conflict" | "concern"; title: string; detail: string; refs: string[] };
export type Recommendation = { run_id: string; action: Action; headline: string; reasons: { text: string; side: "for" | "against"; refs: string[] }[]; questions: string[]; terms: string[]; message: string | null; at: Date };
export type Run = { id: string; submission_id: string; kind: "full" | "recheck"; facts_run: string; stage: Stage; status: "running" | "done" | "failed"; lease_until: Date | null; error: string | null; model: string; guide_version: string; prompt_hash: string; usage: Record<string, Usage>; started_by: string; started_at: Date; finished_at: Date | null };
const STAGES = ["read", "check", "recommend"] as const;
export type Stage = (typeof STAGES)[number];
const LEASE = "60 seconds";
const PROMPT_HASH = createHash("sha256").update(READER_PROMPT + CHECKER_PROMPT + ANALYST_PROMPT + JSON.stringify([RULES, PRINCIPLES])).digest("hex").slice(0, 12);

/** Everything an agent run produced, with people's corrections applied. */
export async function loadRun(runId: string, db: Db = pool) {
  // Inside a transaction, pass its connection. Asking for a second one there could wait on itself forever.
  const get = async <T,>(sql: string, id: string) => (await db.query<T>(sql, [id])).rows;
  const byNumber = <T extends { id: string }>(rows: T[]) => rows.sort((a, b) => +a.id.slice(1) - +b.id.slice(1));
  const run = (await get<Run>("select * from runs where id=$1", runId))[0];
  const raw = await get<Fact>("select * from facts where run_id=$1", run.facts_run);
  const corrections = await get<Correction>("select * from corrections where run_id=$1 order by id", run.facts_run);
  const issues = await get<Issue>("select * from issues where run_id=$1", run.facts_run);
  const checks = await get<Check>("select * from checks where run_id=$1", runId);
  const recommendation = (await get<Recommendation>("select * from recommendations where run_id=$1", runId))[0];
  const order = RULES.map((r) => r.id);
  return {
    run, corrections, original: byNumber(raw), facts: byNumber(applyCorrections(raw, corrections)), issues: byNumber(issues), recommendation,
    checks: checks.map((c) => ({ ...c, title: ruleTitle(c.rule_id) })).sort((a, b) => order.indexOf(a.rule_id) - order.indexOf(b.rule_id)),
    /** True when someone corrected a fact after the recommendation was made. */
    outdated: !!recommendation && corrections.some((c) => +new Date(c.at) > +new Date(run.started_at)),
  };
}

export async function startRun(db: Db, submissionId: string, kind: "full" | "recheck", startedBy: string): Promise<string> {
  const limit = Number(process.env.DAILY_RUN_LIMIT ?? 40);
  const used = (await db.query<{ n: number }>("select count(*)::int n from runs where started_at > now() - interval '24 hours'")).rows[0].n;
  if (used >= limit) throw new Error(`Today's limit of ${limit} agent runs has been reached. This limit protects the demonstration's AI budget.`);
  const sub = (await db.query<{ current_run: string | null }>("select current_run from submissions where id=$1 for update", [submissionId])).rows[0];
  const last = sub.current_run ? (await db.query<Run>("select * from runs where id=$1", [sub.current_run])).rows[0] : undefined;
  if (last?.status === "running") throw new Error("The agents are already working on this submission.");
  if (kind === "recheck" && !last) throw new Error("There is nothing to check again yet.");
  if (kind === "recheck" && (await db.query<Run>("select * from runs where id=$1", [last!.facts_run])).rows[0].stage === "read") throw new Error("The agents did not finish reading the documents. Start a full read instead.");
  const id = randomUUID().slice(0, 8);
  await db.query("insert into runs (id,submission_id,kind,facts_run,stage,status,model,guide_version,prompt_hash,started_by) values ($1,$2,$3,$4,$5,'running','pending',$6,$7,$8)",
    [id, submissionId, kind, kind === "recheck" ? last!.facts_run : id, kind === "recheck" ? "check" : "read", GUIDE_VERSION, PROMPT_HASH, startedBy]);
  await db.query("update submissions set current_run=$2, status='reading' where id=$1", [submissionId, id]);
  await append(db, submissionId, { actorKind: "system", actor: "Tarnfield Triage", type: "agents_started", text: kind === "recheck" ? "Agents started checking the corrected facts" : "Agents started reading the submission", detail: { run: id, guide_version: GUIDE_VERSION, prompt_version: PROMPT_HASH, started_by: startedBy } });
  return id;
}

/** Continues a run from wherever it stopped. Safe to call twice: only one caller can hold the lease. */
export async function advance(runId: string): Promise<void> {
  const claimed = await one<Run>(`update runs set lease_until=now()+interval '${LEASE}' where id=$1 and status='running' and (lease_until is null or lease_until < now()) returning *`, [runId]);
  if (!claimed) return;
  const beat = setInterval(() => void q(`update runs set lease_until=now()+interval '${LEASE}' where id=$1 and status='running'`, [runId]).catch(() => {}), 20_000);
  const sid = claimed.submission_id;
  try {
    const { client, model } = await connect();
    const docs = await q<Doc>("select * from documents where submission_id=$1 order by seq", [sid]);
    const { received_at } = (await one<{ received_at: Date }>("select received_at from submissions where id=$1", [sid]))!;
    const readWith = client.scanModel && docs.some((d) => d.kind === "pdf" && d.pages.some(isScan)) ? client.scanModel : model;
    await q("update runs set model=$2 where id=$1", [runId, readWith === model ? model : `${model}, with ${readWith} for scans`]);
    const base: Context = { runId, submissionId: sid, docs, receivedAt: new Date(received_at), client, model };
    for (const stage of STAGES.slice(STAGES.indexOf(claimed.stage))) {
      const tries = (await one<{ n: number }>("select count(*)::int n from steps where run_id=$1 and kind='start' and input->>'stage'=$2", [runId, stage]))!.n;
      if (tries >= 3) throw new Error("The agents stopped three times at the same point. Try again, or handle this one by hand.");
      const ctx = stage === "read" ? { ...base, model: readWith } : base;
      await clear(runId, stage);
      await q("update runs set stage=$2 where id=$1", [runId, stage]);
      const name = { read: "Reader", check: "Checker", recommend: "Analyst" }[stage];
      await step(runId, name, "start", { read: "Started reading the documents", check: "Started checking the appetite guide", recommend: "Started preparing the recommendation" }[stage], { stage });
      const usage = await { read, check, recommend }[stage](ctx);
      if (stage === "read") await keepCorrections(ctx);
      await q("update runs set usage = usage || $2::jsonb where id=$1", [runId, json({ [stage]: usage })]);
      await recordStage(ctx, stage);
    }
    await tx(async (db) => {
      await db.query("update runs set status='done', finished_at=now(), lease_until=null where id=$1", [runId]);
      await db.query("update submissions set status='check' where id=$1 and current_run=$2", [sid, runId]);
    });
  } catch (e) {
    console.error("agent run failed", runId, e);
    const why = plainError(e);
    await q("update runs set status='failed', error=$2, finished_at=now(), lease_until=null where id=$1", [runId, why]);
    await log(sid, { actorKind: "system", actor: "Tarnfield Triage", type: "agents_failed", text: "The agents could not finish", detail: { run: runId, reason: why } });
  } finally { clearInterval(beat); }
}

async function clear(runId: string, stage: Stage) {
  const tables = { read: ["facts", "issues"], check: ["checks"], recommend: ["recommendations"] }[stage];
  for (const t of tables) await q(`delete from ${t} where run_id=$1`, [runId]);
}

/** When the agents read a submission again, people's earlier corrections still stand unless the documents now say something new. */
async function keepCorrections(ctx: Context) {
  const before = await one<{ id: string }>("select id from runs where submission_id=$1 and kind='full' and id<>$2 and stage<>'read' order by started_at desc limit 1", [ctx.submissionId, ctx.runId]);
  if (!before) return;
  const [old, now] = [await loadRun(before.id), await loadRun(ctx.runId)];
  const same = (a: Fact, b: Fact) => a.kind === b.kind && (a.kind === "field" ? a.key === b.key : a.kind === "location" ? a.data.number === b.data.number : a.kind === "claim" && a.data.date === b.data.date && a.data.line === b.data.line);
  const latest = new Map(old.corrections.map((c) => [`${c.fact_id}.${c.field}`, c]));
  await tx(async (db) => {
    for (const c of latest.values()) {
      const was = old.original.find((f) => f.id === c.fact_id)!;
      const matches = now.original.filter((f) => same(f, was));
      if (matches.length !== 1 || JSON.stringify(matches[0].data[c.field]) !== JSON.stringify(was.data[c.field])) continue;
      const to = matches[0].id;
      if (now.corrections.some((x) => x.fact_id === to && x.field === c.field)) continue;
      await db.query("insert into corrections (run_id,fact_id,field,old_value,new_value,reason,user_id,at) select $1,$2,$3,$4,$5,$6,$7,started_at from runs where id=$1", [ctx.runId, to, c.field, json(was.data[c.field]), json(c.new_value), c.reason, c.user_id]);
      await append(db, ctx.submissionId, { actorKind: "system", actor: "Tarnfield Triage", type: "correction_kept", text: "Kept an earlier correction after the documents were read again", detail: { run: ctx.runId, fact: to, field: c.field, from: was.data[c.field], to: c.new_value, reason: c.reason, corrected_by: c.user_id } });
    }
  });
}

/** Copies each stage's full result into the permanent record. */
async function recordStage(ctx: Context, stage: Stage) {
  const r = await loadRun(ctx.runId);
  const base = { run: ctx.runId, model: ctx.model, guide_version: GUIDE_VERSION, prompt_version: PROMPT_HASH };
  if (stage === "read") await log(ctx.submissionId, { actorKind: "agent", actor: "Reader", type: "facts_recorded", text: `Recorded ${r.facts.length} facts and raised ${r.issues.length} issue${r.issues.length === 1 ? "" : "s"}`, detail: { ...base, documents: ctx.docs.map((d) => ({ id: d.id, name: d.name, sha256: d.sha256 })), facts: r.original.map(({ id, kind, key, data, doc_id, locator, quote, verified }) => ({ id, kind, key, data, doc_id, locator, quote, verified })), issues: r.issues.map(({ id, kind, title, detail }) => ({ id, kind, title, detail })) } });
  if (stage === "check") await log(ctx.submissionId, { actorKind: "agent", actor: "Checker", type: "guide_checked", text: `Checked ${r.checks.length} rules: ${r.checks.filter((c) => c.result === "pass").length} passed`, detail: { ...base, checks: r.checks.map(({ rule_id, method, result, explanation, refs }) => ({ rule_id, method, result, explanation, refs })) } });
  if (stage === "recommend") { const { action, headline, reasons, questions, terms, message } = r.recommendation!; await log(ctx.submissionId, { actorKind: "agent", actor: "Analyst", type: "recommended", text: `Recommended: ${action === "ask" ? "ask the broker" : action}. ${headline}`, detail: { ...base, action, headline, reasons, questions, terms, message } }); }
}
