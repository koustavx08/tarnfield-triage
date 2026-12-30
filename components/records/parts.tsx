import type { ReactNode } from "react";
import { ActionTag, ResultTag, Tag } from "@/components/ui";
import type { ActorKind, Event } from "@/lib/record";
import type { Decision } from "@/lib/submissions";
import { type Fact, LABELS } from "@/lib/facts";
import { ACTIONS, dateTime, label, money, show } from "@/lib/format";
import { differs, type RecordRun, type SubmissionRecord } from "./data";
import { Table } from "./table";

const link = "text-act underline";
const When = ({ at }: { at: Date | string }) => <time dateTime={new Date(at).toISOString()}>{dateTime(at)}</time>;
export const Sub = ({ children }: { children: ReactNode }) => <h3 className="mt-6 mb-1 font-bold first:mt-0">{children}</h3>;
export const RunLink = ({ id }: { id: string }) => <a href={`#run-${id}`} className={link}>agent run {id}</a>;

export const Agreement = ({ d }: { d: Decision }) => differs(d)
  ? <p><b>{d.user_name} disagreed.</b> The agents recommended: {ACTIONS[d.recommended].toLowerCase()}. Reason for disagreeing: {d.difference}</p>
  : <p>{d.user_name} agreed with the agents&rsquo; recommendation.</p>;

export const DecisionItem = ({ d }: { d: Decision }) => (
  <div className="space-y-1">
    <p className="flex flex-wrap items-center gap-2"><ActionTag action={d.action} /><span>by <b>{d.user_name}</b> on <When at={d.at} />{d.referred_name && <>, to <b>{d.referred_name}</b></>}</span></p>
    <p><b>Reason:</b> {d.reason}</p>
    <p className="text-soft">Based on <RunLink id={d.run_id} />.</p>
  </div>
);

export function Recommendation({ r }: { r: RecordRun }) {
  const rec = r.recommendation;
  if (!rec) return <p>{r.run.status === "failed" ? `The agents could not finish, so there is no recommendation. ${r.run.error ?? ""}` : "The agents have not finished, so there is no recommendation yet."}</p>;
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-2"><ActionTag action={rec.action} /><b>{rec.headline}</b></p>
      {(["for", "against"] as const).map((side) => {
        const reasons = rec.reasons.filter((x) => x.side === side);
        return reasons.length > 0 && <div key={side}><p className="font-semibold">{side === "for" ? "Supports it" : "Counts against it"}</p><ul className="list-disc pl-5">{reasons.map((x, i) => <li key={i}>{x.text} <span className="text-soft">({x.refs.join(", ")})</span></li>)}</ul></div>;
      })}
      {rec.questions.length > 0 && <div><p className="font-semibold">Questions for the broker</p><ul className="list-disc pl-5">{rec.questions.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {rec.terms.length > 0 && <div><p className="font-semibold">Suggested terms</p><ul className="list-disc pl-5">{rec.terms.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {rec.message && <details><summary className="font-semibold text-act">Email the agents drafted</summary><p className="mt-2 whitespace-pre-wrap">{rec.message}</p></details>}
    </div>
  );
}

const KIND: Record<Fact["kind"], string> = { field: "", location: "Location", losses: "Loss run", claim: "Claim" };
const factName = (f: Fact) => (f.kind === "field" ? label(f.key!) : f.kind === "location" ? `Location ${f.data.number}` : KIND[f.kind]);
const order = (k: string) => (k in LABELS ? Object.keys(LABELS).indexOf(k) : 99);
function factText(f: Fact) {
  if (f.kind === "field") return show(f.key!, f.data.value);
  return Object.entries(f.data).filter(([k]) => k !== "number").sort(([a], [b]) => order(a) - order(b)).map(([k, v]) =>
    k === "years" ? `Premium by year: ${(v as { year: number; premium: number | null }[]).map((y) => `${y.year} ${y.premium == null ? "not given" : money(y.premium)}`).join(", ")}` : `${label(k)}: ${show(k, v)}`).join("; ");
}

export function Facts({ r, documents }: { r: RecordRun; documents: SubmissionRecord["documents"] }) {
  const doc = (id: string) => documents.find((d) => d.id === id)?.name ?? id;
  const named = (id: string) => { const f = r.facts_as_read.find((x) => x.id === id); return f ? `${factName(f)} (${id})` : id; };
  const fieldName = (id: string, field: string) => (field === "value" ? r.facts_as_read.find((x) => x.id === id)?.key ?? field : field);
  return (
    <>
      <Sub>Facts and where they came from</Sub>
      {!r.facts_used.length ? <p>The agents have not recorded any facts.</p> : (
        <Table label={`Facts used in agent run ${r.run.id}`} head={["Fact", "What was recorded", "Source"]}>
          {r.facts_used.map((f) => (
            <tr key={f.id}>
              <th scope="row" className="font-semibold">{factName(f)}<span className="block text-sm font-normal text-soft">{f.id}</span></th>
              <td>{factText(f)}{r.corrections.some((c) => c.used && c.fact_id === f.id) && <span className="mt-1 block"><Tag tone="act">Corrected by a person</Tag></span>}</td>
              <td>{doc(f.doc_id)}, {f.locator}{f.quote && <span className="block text-sm break-words text-soft">&ldquo;{f.quote}&rdquo;</span>}{!f.verified && <span className="mt-1 block text-sm font-semibold text-ask">Read from a scan. It could not be matched to text in the file.</span>}</td>
            </tr>
          ))}
        </Table>
      )}
      <Sub>Corrections people made</Sub>
      {!r.corrections.length ? <p>No one corrected these facts.</p> : (
        <Table label={`Corrections to the facts in agent run ${r.run.id}`} head={["Fact", "Change", "Who and when", "Why", "Used in this run"]}>
          {r.corrections.map((c, i) => {
            const field = fieldName(c.fact_id, c.field);
            return <tr key={i}><th scope="row" className="font-semibold">{named(c.fact_id)}</th><td>{label(field)}: {show(field, c.old_value)} to {show(field, c.new_value)}</td><td>{c.user_name}<span className="block text-sm text-soft">{c.carried_over ? "Carried over from an earlier reading. The timeline shows when it was made." : <When at={c.at} />}</span></td><td>{c.reason}</td><td>{c.used ? "Yes" : "No, made after it started"}</td></tr>;
          })}
        </Table>
      )}
      <Sub>Issues the agents raised</Sub>
      {!r.issues.length ? <p>None.</p> : <ul className="space-y-2">{r.issues.map((i) => <li key={i.id}><b>{i.title}</b> <span className="text-soft">({i.kind}, {i.id})</span><span className="block">{i.detail}</span></li>)}</ul>}
    </>
  );
}

export function Checks({ r }: { r: RecordRun }) {
  const about: [string, ReactNode][] = [
    ["Guide version", r.run.guide_version], ["Model", r.run.model === "pending" ? "Not connected yet" : r.run.model], ["Prompt version", r.run.prompt_hash],
    ["Started", <><When at={r.run.started_at} />, by {r.run.started_by}</>], ["Finished", r.run.finished_at ? <When at={r.run.finished_at} /> : "Not yet"],
    ["Kind", r.run.kind === "full" ? "Read everything" : `Checked again, using the facts from run ${r.run.facts_run}`],
  ];
  return (
    <>
      <dl className="mb-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">{about.map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="break-words">{v}</dd></div>)}</dl>
      {!r.checks.length ? <p>The guide has not been checked.</p> : (
        <Table label={`Guide checks in agent run ${r.run.id}`} head={["Rule", "Result", "Explanation", "Method", "Facts"]}>
          {r.checks.map((c) => <tr key={c.rule_id}><th scope="row" className="font-semibold">{c.title}<span className="block text-sm font-normal text-soft">{c.rule_id}</span></th><td><ResultTag result={c.result} /></td><td>{c.explanation}</td><td>{c.method === "calculated" ? "Calculated by code" : "Judged by an agent"}</td><td>{c.refs.join(", ") || "None cited"}</td></tr>)}
        </Table>
      )}
    </>
  );
}

const words = (k: string) => k.replaceAll("_", " ");
function flat(v: unknown): string {
  if (v == null || v === "") return "none";
  if (Array.isArray(v)) return v.length ? v.map(flat).join(", ") : "none";
  if (typeof v === "object") return Object.entries(v).map(([k, x]) => `${words(k)}: ${flat(x)}`).join("; ");
  return String(v);
}
const WHO: Record<ActorKind, string> = { person: "Person", agent: "Agent", system: "System", broker: "Broker" };

export const Timeline = ({ events }: { events: Event[] }) => (
  <ol className="divide-y divide-line">
    {events.map((e) => (
      <li key={e.seq} id={`entry-${e.seq}`} className="py-3 first:pt-0">
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-soft"><span>{e.seq}.</span><Tag tone={e.actor_kind === "person" ? "act" : "neutral"}>{WHO[e.actor_kind]}</Tag><b className="text-ink">{e.actor}</b><When at={e.at} /></p>
        <p className="mt-1">{e.text}</p>
        <details className="mt-1">
          <summary className="w-fit text-sm font-semibold text-act">Details<span className="sr-only"> of entry {e.seq}</span></summary>
          <dl className="mt-2 space-y-2 rounded-md bg-wash p-3 text-sm print:p-0">
            {Object.entries({ ...(e.detail as object), fingerprint: e.hash }).map(([k, v]) => (
              <div key={k}><dt className="font-semibold first-letter:uppercase">{words(k)}</dt><dd className="break-words whitespace-pre-wrap">{Array.isArray(v) && typeof v[0] === "object" ? <ul className="list-disc space-y-1 pl-5">{v.map((x, i) => <li key={i}>{flat(x)}</li>)}</ul> : flat(v)}</dd></div>
            ))}
          </dl>
        </details>
      </li>
    ))}
  </ol>
);
