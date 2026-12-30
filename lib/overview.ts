import { q } from "./db";
import type { Decision, Status } from "./submissions";

export type Case = { id: string; insured: string; broker: string; status: Status; received_at: Date; first_response_at: Date | null; simulated: boolean };
export type Ruling = Pick<Decision, "submission_id" | "action" | "recommended"> & { insured: string };
/** One reading of a submission that an assistant finished checking. */
export type Reading = { submission_id: string; facts: number; corrected: number };

/** Below this many cases, a percentage says little. */
export const FEW = 10;
const DAY = 86_400_000;
const OPEN = ["reading", "check", "broker", "underwriter", "referred"] as const;
const isOpen = (c: Case) => OPEN.some((s) => s === c.status);

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b), mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}
export const share = (n: number, of: number) => (of ? `${n} of ${of} (${Math.round((n / of) * 100)}%)` : "None yet");

/** Time from received to the first email or final decision, in elapsed time. Null when nobody has been answered. */
export function firstResponse(cases: Case[]) {
  const answered = cases.filter((c) => c.first_response_at);
  if (!answered.length) return null;
  const waits = answered.map((c) => +new Date(c.first_response_at!) - +new Date(c.received_at));
  return { count: answered.length, median: median(waits)!, withinDay: waits.filter((w) => w <= DAY).length, simulated: answered.filter((c) => c.simulated).length };
}

export function openWork(cases: Case[]) {
  return OPEN.map((status) => {
    const here = cases.filter((c) => c.status === status).sort((a, b) => +new Date(a.received_at) - +new Date(b.received_at));
    return { status, count: here.length, longest: here[0] ?? null };
  });
}

export const outcomes = (rulings: Ruling[]) => (["quote", "decline", "refer"] as const).map((action) => ({ action, count: rulings.filter((r) => r.action === action).length }));

/** Decisions that differ from the recommendation, grouped by what was recommended and what was decided. */
export function disagreements(rulings: Ruling[]) {
  const pairs = new Map<string, { recommended: Ruling["recommended"]; decided: Ruling["action"]; cases: Ruling[] }>();
  for (const r of rulings.filter((r) => r.action !== r.recommended)) {
    const key = `${r.recommended} ${r.action}`;
    if (!pairs.has(key)) pairs.set(key, { recommended: r.recommended, decided: r.action, cases: [] });
    pairs.get(key)!.cases.push(r);
  }
  return [...pairs.values()].sort((a, b) => b.cases.length - a.cases.length);
}

export function corrections(readings: Reading[]) {
  if (!readings.length) return null;
  const sum = (k: "facts" | "corrected") => readings.reduce((a, r) => a + r[k], 0);
  const submissions = new Set(readings.map((r) => r.submission_id)), changed = new Set(readings.filter((r) => r.corrected).map((r) => r.submission_id));
  return { facts: sum("facts"), corrected: sum("corrected"), submissions: submissions.size, submissionsCorrected: changed.size };
}

export function byBroker(cases: Case[]) {
  return [...new Set(cases.map((c) => c.broker))].map((broker) => {
    const mine = cases.filter((c) => c.broker === broker);
    return { broker, received: mine.length, quoted: mine.filter((c) => c.status === "quoted").length, declined: mine.filter((c) => c.status === "declined").length, open: mine.filter(isOpen).length };
  }).sort((a, b) => b.received - a.received || a.broker.localeCompare(b.broker));
}

export async function loadOverview() {
  const [cases, rulings, readings] = await Promise.all([
    // Pre-loaded samples are given a received time earlier than the moment their documents were stored.
    q<Case>(`select s.id, s.insured, s.broker, s.status, s.received_at, s.first_response_at,
      coalesce(s.received_at < (select min(added_at) from documents d where d.submission_id=s.id) - interval '5 minutes', false) simulated from submissions s`),
    q<Ruling>("select d.submission_id, d.action, d.recommended, s.insured from decisions d join submissions s on s.id=d.submission_id order by d.id"),
    q<Reading>(`select x.submission_id, (select count(*)::int from facts f where f.run_id=x.facts_run) facts, (select count(distinct c.fact_id)::int from corrections c where c.run_id=x.facts_run) corrected
      from (select distinct r.submission_id, r.facts_run from events e join runs r on r.id=e.detail->>'run' where e.type='sent_to_underwriter') x`),
  ]);
  return { cases, rulings, readings, now: new Date() };
}
