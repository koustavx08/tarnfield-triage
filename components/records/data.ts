import { loadRun } from "@/lib/agents/pipeline";
import type { Person } from "@/lib/checks";
import { q } from "@/lib/db";
import { applyCorrections } from "@/lib/facts";
import { events, verify } from "@/lib/record";
import { type Decision, getSubmission, listSubmissions, type QueueItem } from "@/lib/submissions";

export type RecordRow = QueueItem & { decisions: Decision[] };
export type Filters = { text: string; decision: string; by: string; disagreed: boolean };
export const differs = (d: Decision) => d.action !== d.recommended;

export async function listRecords(): Promise<RecordRow[]> {
  const [submissions, decisions] = await Promise.all([
    listSubmissions(),
    q<Decision>("select d.*, u.name user_name, t.name referred_name from decisions d join users u on u.id=d.user_id left join users t on t.id=d.referred_to order by d.id"),
  ]);
  return submissions.reverse().map((s) => ({ ...s, decisions: decisions.filter((d) => d.submission_id === s.id) }));
}

/** A submission matches when a single one of its decisions meets every decision filter. */
export function filterRecords(rows: RecordRow[], f: Filters): RecordRow[] {
  const text = f.text.trim().toLowerCase();
  return rows.filter((r) => {
    if (text && ![r.insured, r.id, r.broker].some((v) => v.toLowerCase().includes(text))) return false;
    if (f.decision === "none") return !r.decisions.length && !f.by && !f.disagreed;
    if (!f.decision && !f.by && !f.disagreed) return true;
    return r.decisions.some((d) => (!f.decision || d.action === f.decision) && (!f.by || d.user_id === f.by) && (!f.disagreed || differs(d)));
  });
}

/** Everything held about one submission, across every agent run. */
export async function getRecord(id: string) {
  const s = await getSubmission(id);
  if (!s) return null;
  const [runIds, steps, timeline, users, files] = await Promise.all([
    q<{ id: string }>("select id from runs where submission_id=$1 order by started_at", [id]),
    q<{ run_id: string; agent: string; kind: string; summary: string; input: unknown; output: string | null; at: Date }>("select s.run_id, s.agent, s.kind, s.summary, s.input, s.output, s.at from steps s join runs r on r.id=s.run_id where r.submission_id=$1 order by s.id", [id]),
    events(id),
    q<Person>("select * from users"),
    q<{ id: string; now: string }>("select id, encode(sha256(bytes),'hex') now from documents where submission_id=$1", [id]),
  ]);
  const name = (userId: string) => users.find((u) => u.id === userId)?.name ?? userId;
  // A correction carried over to a new reading is stored with that reading's start time, not the time the person made it.
  const kept = new Set(timeline.filter((e) => e.type === "correction_kept").map((e) => { const d = e.detail as { run: string; fact: string; field: string }; return `${d.run} ${d.fact} ${d.field}`; }));
  const runs = await Promise.all(runIds.map(async (r) => {
    const { run, original, corrections, issues, checks, recommendation } = await loadRun(r.id);
    const all = corrections.map((c) => ({ ...c, user_name: name(c.user_id), used: +new Date(c.at) <= +new Date(run.started_at), carried_over: kept.has(`${run.facts_run} ${c.fact_id} ${c.field}`) }));
    return { run, facts_as_read: original, facts_used: applyCorrections(original, all.filter((c) => c.used)), corrections: all, issues, checks, recommendation: recommendation ?? null, steps: steps.filter((x) => x.run_id === r.id) };
  }));
  const arrived = new Map(timeline.filter((e) => ["received", "broker_replied"].includes(e.type)).flatMap((e) => (e.detail as { documents?: { id: string; sha256: string }[] }).documents ?? []).map((d) => [d.id, d.sha256]));
  const documents = s.documents.map(({ id, name, kind, sha256, added_at }) => ({ id, name, kind, sha256, added_at, unchanged: arrived.get(id) === sha256 && files.find((f) => f.id === id)?.now === sha256 }));
  const check = verify(timeline);
  return {
    submission: s.submission, assigned: s.assigned, documents, runs, decisions: s.decisions, messages: s.messages, events: timeline,
    integrity: { ok: check.ok && timeline.length > 0, broken_at: check.brokenAt ?? null, entries: timeline.length, last_hash: timeline.at(-1)?.hash ?? null, documents_unchanged: documents.every((d) => d.unchanged) },
    loaded_at: new Date(),
  };
}
export type SubmissionRecord = NonNullable<Awaited<ReturnType<typeof getRecord>>>;
export type RecordRun = SubmissionRecord["runs"][number];
