import { type Action, blockedReason, type Check, type Person } from "./checks";
import { type Db, json, one, q, tx } from "./db";
import { type Doc, readPages, sha256 } from "./documents";
import { type Fact, insuredValue, parseValue } from "./facts";
import { loadRun, type Run, startRun } from "./agents/pipeline";
import { type AreaResults, areaResults } from "./areas";
import { append } from "./record";
import { date, label, money, show } from "./format";

export type Status = "reading" | "check" | "broker" | "underwriter" | "referred" | "quoted" | "declined";
export type Submission = { id: string; sample_key: string | null; insured: string; broker: string; contact: string; email: string; subject: string; received_at: Date; status: Status; assigned_to: string | null; policy_ref: string | null; first_response_at: Date | null; current_run: string | null };
export type Decision = { id: number; submission_id: string; run_id: string; user_id: string; user_name: string; action: "quote" | "decline" | "refer"; reason: string; recommended: Action; difference: string | null; referred_to: string | null; referred_name: string | null; at: Date };
export type Message = { id: number; to_email: string; subject: string; body: string; user_name: string; at: Date };
export type Upload = { name: string; bytes: Uint8Array };
export type DocInfo = Omit<Doc, "bytes"> & { added_at: Date };

/** A problem we can explain to the person. Anything else is treated as a fault. */
export class Refused extends Error {}
const refuse = (why: string): never => { throw new Refused(why); };
const need = (text: string, what: string, min = 10) => (text.trim().length < min ? refuse(`${what} (at least ${min} characters).`) : text.trim());
const person = (p: Person) => ({ actorKind: "person" as const, actor: p.name });
const LIMIT = { files: 8, bytes: 4_000_000 };

async function addDocuments(db: Db, sid: string, body: string, files: Upload[]) {
  if (files.length > LIMIT.files) refuse(`Send up to ${LIMIT.files} files.`);
  if (files.reduce((a, f) => a + f.bytes.length, 0) > LIMIT.bytes) refuse("The files add up to more than 4 MB. Send smaller files.");
  const n = (await db.query<{ n: number }>("select count(*)::int n from documents where submission_id=$1", [sid])).rows[0].n;
  const all: Upload[] = [{ name: n ? "Broker reply.txt" : "Covering email.txt", bytes: new TextEncoder().encode(body) }, ...files];
  const saved = [];
  for (const [i, f] of all.entries()) {
    const { kind, pages } = await readPages(f.name, f.bytes).catch((e) => refuse(e instanceof Error && /not a|pages|500 rows/.test(e.message) ? e.message : `We could not open ${f.name}. It may be damaged or password-protected.`));
    const d = { id: `${sid}-D${n + i + 1}`, name: f.name.replace(/\.txt$/, ""), sha256: sha256(f.bytes) };
    await db.query("insert into documents (id,submission_id,name,kind,sha256,bytes,pages) values ($1,$2,$3,$4,$5,$6,$7)", [d.id, sid, d.name, kind, d.sha256, Buffer.from(f.bytes), json(pages)]);
    saved.push(d);
  }
  return saved;
}

export async function createSubmission(s: { sampleKey?: string; insured: string; broker: string; contact: string; email: string; subject: string; body: string; files: Upload[]; receivedAt?: Date }): Promise<string> {
  return tx(async (db) => {
    await db.query("select pg_advisory_xact_lock(1)");
    const n = (await db.query<{ n: number }>("select coalesce(max(substr(id,4)::int),1000)+1 n from submissions")).rows[0].n;
    const id = `TF-${n}`;
    await db.query("insert into submissions (id,sample_key,insured,broker,contact,email,subject,received_at,status) values ($1,$2,$3,$4,$5,$6,$7,$8,'reading')", [id, s.sampleKey ?? null, s.insured, s.broker, s.contact, s.email, s.subject, (s.receivedAt ?? new Date()).toISOString()]);
    const documents = await addDocuments(db, id, s.body, s.files);
    await append(db, id, { actorKind: "broker", actor: `${s.contact}, ${s.broker}`, type: "received", text: `Submission received with ${s.files.length} attachment${s.files.length === 1 ? "" : "s"}`, detail: { subject: s.subject, from: s.email, documents } });
    return id;
  });
}

async function lock(db: Db, id: string): Promise<Submission> {
  return (await db.query<Submission>("select * from submissions where id=$1 for update", [id])).rows[0] ?? refuse("That submission does not exist.");
}
function desk(p: Person) { if (p.role === "compliance") refuse("Compliance can view submissions but not change them."); }

export async function runAgents(id: string, p: Person, kind: "full" | "recheck"): Promise<string> {
  desk(p);
  return tx(async (db) => {
    const s = await lock(db, id);
    if (!["reading", "check"].includes(s.status)) refuse("The agents can only run while the submission is with an assistant.");
    return startRun(db, id, kind, p.name).catch((e) => refuse((e as Error).message));
  });
}

/** The broker answered. Their reply and files join the submission and the agents read it all again. */
export async function brokerReplied(id: string, body: string, files: Upload[], startedBy: string): Promise<string> {
  return tx(async (db) => {
    const s = await lock(db, id);
    if (s.status !== "broker") refuse("We are not waiting on the broker for this submission.");
    const documents = await addDocuments(db, id, need(body, "Paste the broker's reply"), files);
    await append(db, id, { actorKind: "broker", actor: `${s.contact}, ${s.broker}`, type: "broker_replied", text: `Broker replied with ${files.length} attachment${files.length === 1 ? "" : "s"}`, detail: { documents } });
    return startRun(db, id, "full", startedBy).catch((e) => refuse((e as Error).message));
  });
}

export async function correctFact(id: string, p: Person, c: { factId: string; field: string; value: string; reason: string }) {
  desk(p);
  const reason = need(c.reason, "Say why you are changing this", 5);
  await tx(async (db) => {
    const s = await lock(db, id);
    if (s.status !== "check") refuse("Facts can only be corrected while the submission is with an assistant.");
    const r = await loadRun(s.current_run!, db);
    const f = r.facts.find((x) => x.id === c.factId) ?? refuse("That fact does not exist.");
    if (!Object.hasOwn(f.data, c.field) || Array.isArray(f.data[c.field]) || c.field === "number" || c.field === "open") refuse("That detail cannot be edited.");
    const name = c.field === "value" ? f.key! : c.field;
    let next: unknown;
    try { next = parseValue(name, c.value); } catch (e) { refuse((e as Error).message); }
    const old = f.data[c.field];
    if (next === old) refuse("That is the value already recorded.");
    const changes: [string, unknown, unknown][] = [[c.field, old, next]];
    if (["paid", "reserve"].includes(c.field)) changes.push(["incurred", f.data.incurred, Number(c.field === "paid" ? next : f.data.paid) + Number(c.field === "reserve" ? next : f.data.reserve)]);
    for (const [fld, was, now] of changes) await db.query("insert into corrections (run_id,fact_id,field,old_value,new_value,reason,user_id) values ($1,$2,$3,$4,$5,$6,$7)", [r.run.facts_run, f.id, fld, json(was), json(now), reason, p.id]);
    if (f.key === "insured_name" && next) await db.query("update submissions set insured=$2 where id=$1", [id, next]);
    await append(db, id, { ...person(p), type: "fact_corrected", text: `Changed ${label(name).toLowerCase()} from ${show(name, old)} to ${show(name, next)}`, detail: { run: r.run.id, fact: f.id, field: c.field, from: old, to: next, reason } });
  });
}

async function sendMessage(db: Db, s: Submission, p: Person, subject: string, body: string) {
  await db.query("insert into messages (submission_id,to_email,subject,body,user_id) values ($1,$2,$3,$4,$5)", [s.id, s.email, subject, body, p.id]);
  await db.query("update submissions set first_response_at=coalesce(first_response_at, now()) where id=$1", [s.id]);
  await append(db, s.id, { ...person(p), type: "emailed_broker", text: `Emailed ${s.contact} at ${s.broker}`, detail: { to: s.email, subject, body } });
}

export async function askBroker(id: string, p: Person, subject: string, body: string) {
  desk(p);
  await tx(async (db) => {
    const s = await lock(db, id);
    if (s.status !== "check") refuse("This submission is no longer waiting for an assistant.");
    await sendMessage(db, s, p, need(subject, "Give the email a subject", 3), need(body, "Write the email", 20));
    await db.query("update submissions set status='broker' where id=$1", [id]);
  });
}

export async function sendToUnderwriter(id: string, p: Person, confirmed: boolean) {
  desk(p);
  await tx(async (db) => {
    const s = await lock(db, id);
    if (s.status !== "check") refuse("This submission is no longer waiting for an assistant.");
    const r = await loadRun(s.current_run!, db);
    if (!r.recommendation) refuse("The agents have not finished. Run them again first.");
    if (r.outdated) refuse("Facts were corrected after the recommendation was made. Run the checks again first.");
    const unread = r.facts.filter((f) => !f.verified);
    if (unread.length && !confirmed) refuse(`Confirm that you compared the ${unread.length} facts read from a scan with the original.`);
    const tiv = insuredValue(r.facts);
    const to = (await db.query<Person>("select * from users where role='underwriter' and not chief and authority >= $1 and (senior or $2) order by authority limit 1", [tiv, !r.checks.some((c) => c.result === "refer" || c.result === "decline")])).rows[0]
      ?? (await db.query<Person>("select * from users where chief limit 1")).rows[0];
    let ref = s.policy_ref;
    if (!ref) {
      ref = `PS-${30000 + Number(id.slice(3))}`;
      const tax = r.facts.find((f) => f.key === "tax_id")?.data.value ?? null;
      await db.query("insert into policy_accounts (ref,insured,tax_id,broker,submitted_on,status) values ($1,$2,$3,$4,current_date,'With underwriter') on conflict (ref) do nothing", [ref, s.insured, tax, s.broker]);
      await append(db, id, { actorKind: "system", actor: "Policy system", type: "keyed", text: `Entered in the policy system as ${ref}`, detail: { ref, insured: s.insured, tax_id: tax, total_insured_value: tiv } });
    }
    await db.query("update submissions set status='underwriter', assigned_to=$2, policy_ref=$3 where id=$1", [id, to.id, ref]);
    await append(db, id, { ...person(p), type: "sent_to_underwriter", text: `Checked the facts and sent it to ${to.name}`, detail: { run: r.run.id, assigned_to: to.name, confirmed_scanned_facts: unread.map((f) => f.id) } });
  });
}

export async function returnToAssistant(id: string, p: Person, note: string) {
  if (p.role !== "underwriter") refuse("Only an underwriter can send this back.");
  const text = need(note, "Say what the assistant should do");
  await tx(async (db) => {
    const s = await lock(db, id);
    if (!["underwriter", "referred"].includes(s.status)) refuse("This submission is not with an underwriter.");
    await db.query("update submissions set status='check', assigned_to=null where id=$1", [id]);
    await append(db, id, { ...person(p), type: "returned", text: `Sent back to the assistants: ${text}`, detail: { note: text } });
  });
}

/** Why this person cannot decide this submission now, or null. The screen uses it too, so they always agree. */
export function cannotDecide(p: Person, s: Submission, action: "quote" | "decline" | "refer", tiv: number, checks: Check[]): string | null {
  if (!["underwriter", "referred"].includes(s.status)) return "This submission is not waiting for a decision.";
  if (s.status === "referred" && s.assigned_to !== p.id && !p.chief && p.role === "underwriter") return "This was referred to someone else, who needs to decide it.";
  return blockedReason(p, action, tiv, checks);
}

export type DecisionInput = { runId: string; action: "quote" | "decline" | "refer"; reason: string; difference?: string; referTo?: string; email?: { subject: string; body: string } };
export async function decide(id: string, p: Person, d: DecisionInput) {
  const reason = need(d.reason, "Give the reason for your decision");
  await tx(async (db) => {
    const s = await lock(db, id);
    if (s.current_run !== d.runId) refuse("The agents have run again since you opened this page. Reload it and look at the new recommendation.");
    const r = await loadRun(d.runId, db);
    const tiv = insuredValue(r.facts);
    const blocked = cannotDecide(p, s, d.action, tiv, r.checks);
    if (blocked) refuse(blocked);
    if (r.outdated || !r.recommendation) refuse("The recommendation is out of date. Send this back so the checks can be run again.");
    const recommended = r.recommendation!.action;
    const difference = recommended !== d.action ? need(d.difference ?? "", "Say why you disagree with the recommendation") : null;
    let to: Person | undefined;
    if (d.action === "refer") {
      to = (await db.query<Person>("select * from users where id=$1", [d.referTo ?? ""])).rows[0];
      if (!to || to.role !== "underwriter" || to.authority <= p.authority) refuse("Choose someone with more authority than you.");
    }
    await db.query("insert into decisions (submission_id,run_id,user_id,action,reason,recommended,difference,referred_to) values ($1,$2,$3,$4,$5,$6,$7,$8)", [id, d.runId, p.id, d.action, reason, recommended, difference, to?.id ?? null]);
    await db.query("update submissions set status=$2, assigned_to=$3, first_response_at=case when $4 then coalesce(first_response_at, now()) else first_response_at end where id=$1", [id, { quote: "quoted", decline: "declined", refer: "referred" }[d.action], to?.id ?? p.id, d.action !== "refer"]);
    if (d.action !== "refer" && s.policy_ref) await db.query("update policy_accounts set status=$2 where ref=$1", [s.policy_ref, d.action === "quote" ? "Approved to quote" : "Declined"]);
    await append(db, id, { ...person(p), type: "decided", text: d.action === "refer" ? `Referred to ${to!.name}` : d.action === "quote" ? "Decided to quote" : "Decided to decline", detail: { action: d.action, reason, agents_recommended: recommended, reason_for_difference: difference, referred_to: to?.name ?? null, run: d.runId, authority: p.authority, total_insured_value: tiv, guide_version: r.run.guide_version } });
    if (d.action === "decline" && d.email?.body.trim()) await sendMessage(db, s, p, need(d.email.subject, "Give the email a subject", 3), d.email.body.trim());
  });
}

// Reading ------------------------------------------------------------------------------------------------

export async function getSubmission(id: string) {
  const submission = await one<Submission>("select * from submissions where id=$1", [id]);
  if (!submission) return null;
  const [documents, decisions, messages, run, assigned] = await Promise.all([
    q<DocInfo>("select id,name,kind,sha256,pages,added_at from documents where submission_id=$1 order by seq", [id]),
    q<Decision>("select d.*, u.name user_name, t.name referred_name from decisions d join users u on u.id=d.user_id left join users t on t.id=d.referred_to where d.submission_id=$1 order by d.id", [id]),
    q<Message>("select m.*, u.name user_name from messages m join users u on u.id=m.user_id where submission_id=$1 order by m.id", [id]),
    submission.current_run ? loadRun(submission.current_run) : null,
    submission.assigned_to ? one<Person>("select * from users where id=$1", [submission.assigned_to]) : undefined,
  ]);
  const returned = await one<{ note: string; actor: string; at: Date }>("select detail->>'note' note, actor, at from events where submission_id=$1 and type='returned' order by seq desc limit 1", [id]);
  return { submission, documents, decisions, messages, run, assigned: assigned ?? null, returned: submission.status === "check" ? returned ?? null : null, tiv: run ? insuredValue(run.facts) : 0 };
}
export type SubmissionView = NonNullable<Awaited<ReturnType<typeof getSubmission>>>;

export type QueueItem = Submission & { action: Action | null; headline: string | null; run_status: Run["status"] | null; run_stage: Run["stage"] | null; stalled: boolean; assigned_name: string | null; tiv: number; effective_date: string | null; decided_by: string | null; decided_action: string | null; differed: boolean; areas: AreaResults | null };
/** Every submission with what a list needs, oldest first. */
export async function listSubmissions(): Promise<QueueItem[]> {
  const [rows, facts, checks] = await Promise.all([
    q<QueueItem>(`select s.*, r.status run_status, r.stage run_stage, (r.status='running' and coalesce(r.lease_until, r.started_at + interval '20 seconds') < now()) stalled,
      rec.action, rec.headline, u.name assigned_name, d.user_name decided_by, d.action decided_action, coalesce(d.difference is not null,false) differed
      from submissions s left join runs r on r.id=s.current_run left join recommendations rec on rec.run_id=s.current_run left join users u on u.id=s.assigned_to
      left join lateral (select d.*, u.name user_name from decisions d join users u on u.id=d.user_id where d.submission_id=s.id order by d.id desc limit 1) d on true order by s.received_at`),
    q<Fact & { submission_id: string }>("select f.*, s.id submission_id from submissions s join runs r on r.id=s.current_run join facts f on f.run_id=r.facts_run where f.kind='location' or f.key in ('stated_tiv','effective_date')"),
    q<Pick<Check, "rule_id" | "result"> & { submission_id: string }>("select c.rule_id, c.result, s.id submission_id from submissions s join checks c on c.run_id=s.current_run"),
  ]);
  return rows.map((s) => {
    const mine = facts.filter((f) => f.submission_id === s.id);
    return { ...s, stalled: !!s.stalled, tiv: insuredValue(mine), effective_date: (mine.find((f) => f.key === "effective_date")?.data.value as string) ?? null,
      areas: s.action ? areaResults(checks.filter((c) => c.submission_id === s.id)) : null }; // while the agents work, the checks are incomplete
  });
}
/** Whose turn it is, for the work queue. */
export function isFor(p: Person, s: QueueItem): boolean {
  if (p.role === "assistant") return ["reading", "check", "broker"].includes(s.status);
  if (p.role === "underwriter") return ["underwriter", "referred"].includes(s.status) && (s.assigned_to === p.id || p.chief);
  return false;
}
export const summary = (s: QueueItem) => [s.tiv ? money(s.tiv) : null, s.effective_date ? `starts ${date(s.effective_date)}` : null].filter(Boolean).join(", ");
