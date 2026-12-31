import { ActionTag, Notice, Panel, ResultTag } from "@/components/ui";
import { AreaMark } from "@/components/placard";
import { areaOf } from "@/lib/areas";
import type { Fact } from "@/lib/facts";
import { label } from "@/lib/format";
import type { SubmissionView } from "@/lib/submissions";
import { StartAgents } from "./forms";
import { Ref } from "./refs";

export type RunView = NonNullable<SubmissionView["run"]>;

/** A short name for a fact, for links and form labels. */
export function factName(f: Fact, facts: Fact[]) {
  if (f.key) return label(f.key);
  if (f.kind === "location") return `Location ${f.data.number}`;
  const same = facts.filter((x) => x.kind === f.kind);
  return `${f.kind === "claim" ? "Claim" : "Loss report"} ${same.indexOf(f) + 1}`;
}

function Refs({ ids, run }: { ids: string[]; run: RunView }) {
  const links = [...new Set(ids)].flatMap((id) => {
    const fact = run.facts.find((f) => f.id === id), issue = run.issues.find((i) => i.id === id);
    if (fact) return <Ref key={id} factId={id}>{factName(fact, run.facts)}</Ref>;
    if (issue) return <Ref key={id} target={`issue-${id}`}>Issue {id.slice(1)}</Ref>;
    return run.checks.some((c) => c.rule_id === id) ? <Ref key={id} target={`check-${id}`}>Check {id}</Ref> : [];
  });
  return links.length ? <span className="mt-1 flex flex-wrap gap-1">{links}</span> : null;
}

export function RecommendationPanel({ id, run, canRecheck }: { id: string; run: RunView; canRecheck: boolean }) {
  const r = run.recommendation;
  if (!r) return null;
  const sides = [["What supports it", "for"], ["What counts against it", "against"]] as const;
  return (
    <Panel title="Recommendation" aside={<span className="text-sm text-soft">Prepared by agents. This is advice. A person decides.</span>}>
      <div className="space-y-4">
        {run.outdated && <Notice tone="ask" title="Facts changed after this was prepared"><p>The recommendation and checks below use the old values.</p>{canRecheck && <div className="mt-2"><StartAgents id={id} kind="recheck" look="plain">Run the checks again</StartAgents></div>}</Notice>}
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1"><ActionTag action={r.action} /><p className="min-w-60 flex-1 text-lg leading-snug font-bold">{r.headline}</p></div>
        {sides.map(([title, side]) => {
          const reasons = r.reasons.filter((x) => x.side === side);
          return reasons.length > 0 && <div key={side}><h3 className="font-bold">{title}</h3><ul className="mt-1 space-y-2">{reasons.map((x, i) => <li key={i}>{x.text}<Refs ids={x.refs} run={run} /></li>)}</ul></div>;
        })}
        {r.questions.length > 0 && <div><h3 className="font-bold">Questions for the broker</h3><ol className="mt-1 list-decimal space-y-1 pl-5">{r.questions.map((x, i) => <li key={i}>{x}</li>)}</ol></div>}
        {r.terms.length > 0 && <div><h3 className="font-bold">Suggested terms</h3><ul className="mt-1 list-disc space-y-1 pl-5">{r.terms.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      </div>
    </Panel>
  );
}

export function IssuesPanel({ run }: { run: RunView }) {
  if (!run.issues.length) return null;
  return (
    <Panel title="Issues the Reader raised">
      <ul className="space-y-4">{run.issues.map((i) => (
        <li key={i.id} id={`issue-${i.id}`} tabIndex={-1} className="focus:outline-2 focus:outline-offset-4 focus:outline-act">
          <p className="text-sm font-semibold text-soft">Issue {i.id.slice(1)}, {i.kind === "conflict" ? "documents disagree" : "concern"}</p>
          <p className="font-bold">{i.title}</p><p>{i.detail}</p><Refs ids={i.refs} run={run} />
        </li>
      ))}</ul>
    </Panel>
  );
}

export function ChecksPanel({ run }: { run: RunView }) {
  if (!run.checks.length) return null;
  const passed = run.checks.filter((c) => c.result === "pass"), rest = run.checks.filter((c) => c.result !== "pass");
  const list = (checks: RunView["checks"]) => <ul className="divide-y divide-line">{checks.map((c) => (
    <li key={c.rule_id} id={`check-${c.rule_id}`} tabIndex={-1} className="py-3 first:pt-0 last:pb-0 focus:outline-2 focus:outline-offset-2 focus:outline-act">
      <div className="flex flex-wrap items-center gap-2"><ResultTag result={c.result} />{areaOf(c.rule_id) && <AreaMark area={areaOf(c.rule_id)!.key} />}<h3 className="font-bold">{c.title}</h3><span className="text-sm text-soft">{c.rule_id}, {c.method === "calculated" ? "calculated" : "judged by the Checker"}</span></div>
      <p className="mt-1">{c.explanation}</p><Refs ids={c.refs} run={run} />
    </li>
  ))}</ul>;
  return (
    <Panel title="Guide checks" aside={<span className="text-sm text-soft">Guide {run.run.guide_version}</span>}>
      {rest.length > 0 && list(rest)}
      {passed.length > 0 && <details className={rest.length ? "mt-3 border-t border-line pt-3" : ""}><summary className="w-fit rounded py-0.5 font-bold text-act hover:underline">{passed.length} check{passed.length === 1 ? "" : "s"} passed</summary><div className="mt-3">{list(passed)}</div></details>}
    </Panel>
  );
}
