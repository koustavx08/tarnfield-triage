import Link from "next/link";
import { notFound } from "next/navigation";
import { getRecord } from "@/components/records/data";
import { Agreement, Checks, DecisionItem, Facts, Recommendation, Sub, Timeline } from "@/components/records/parts";
import { PrintButton } from "@/components/records/print-button";
import { Table } from "@/components/records/table";
import { Shell } from "@/components/shell";
import { buttonClass, Notice, PageHead, Panel } from "@/components/ui";
import { dateTime, STATUS } from "@/lib/format";
import { requireUser } from "@/lib/session";

type Props = { params: Promise<{ id: string }> };
export const generateMetadata = async ({ params }: Props) => ({ title: `Record of ${(await params).id}` });

export default async function RecordPage({ params }: Props) {
  await requireUser();
  const record = await getRecord((await params).id);
  if (!record) notFound();
  const { submission: s, documents, runs, decisions, messages, events, integrity } = record;
  const last = decisions.at(-1), earlier = decisions.slice(0, -1);
  const main = runs.find((r) => r.run.id === (last?.run_id ?? s.current_run));
  const others = runs.filter((r) => r !== main);
  const problem = !integrity.ok
    ? integrity.broken_at ? `Entry ${integrity.broken_at} does not match its fingerprint, or an entry before it is missing. Do not rely on this record until it has been investigated.` : "This submission has no timeline entries. Do not rely on this record until it has been investigated."
    : !integrity.documents_unchanged ? "The timeline is intact, but a stored document does not match the fingerprint taken when it arrived. See the documents below." : null;

  return (
    <Shell>
      <PageHead title={s.insured} aside={
        <div className="no-print flex flex-wrap gap-2"><Link href={`/submissions/${s.id}`} className={buttonClass("quiet")}>Open the submission</Link><PrintButton /><a href={`/api/submissions/${s.id}/record`} download className={buttonClass()}>Download</a></div>
      }>Record of {s.id}. Sent by {s.contact}, {s.broker}, on {dateTime(s.received_at)}.</PageHead>
      <p className="mb-4 hidden print:block">Printed from Tarnfield Triage. Record as it stood on {dateTime(record.loaded_at)}.</p>
      <div className="space-y-5">
        {problem && <Notice tone="decline" title="This record has a problem">{problem}</Notice>}

        <Panel title="Decision">
          {last ? <DecisionItem d={last} /> : <p><b>No decision yet.</b> Current stage: {STATUS[s.status].toLowerCase()}{s.status === "underwriter" && record.assigned ? `, ${record.assigned.name}` : ""}.</p>}
          {last?.action === "refer" && s.status === "referred" && <p className="mt-2">This is waiting for {record.assigned?.name ?? "someone with more authority"} to make the final decision.</p>}
          {last && last.run_id !== s.current_run && <p className="mt-2">The agents have run again since this decision. The newer results are under &ldquo;Other agent runs&rdquo;. Current stage: {STATUS[s.status].toLowerCase()}.</p>}
          {earlier.length > 0 && <><Sub>Earlier decisions</Sub><ul className="space-y-4">{[...earlier].reverse().map((d) => <li key={d.id}><DecisionItem d={d} /><Agreement d={d} /></li>)}</ul></>}
        </Panel>

        <Panel title="What the agents recommended">
          {last && <div className="mb-4"><Agreement d={last} /></div>}
          {main ? <Recommendation r={main} /> : <p>The agents have not started on this submission.</p>}
        </Panel>

        <Panel title="Information used">
          <Sub>Documents</Sub>
          <Table label="Documents received" head={["Document", "Added", "Fingerprint (SHA-256)", "Stored file"]}>
            {documents.map((d) => (
              <tr key={d.id}><th scope="row" className="font-semibold"><a href={`/api/documents/${d.id}`} className="text-act underline">{d.name}</a><span className="block text-sm font-normal text-soft">{d.id}</span></th><td>{dateTime(d.added_at)}</td><td className="font-mono text-xs break-all">{d.sha256}</td><td>{d.unchanged ? "Unchanged since it arrived" : <b className="text-decline">Does not match</b>}</td></tr>
            ))}
          </Table>
          {main && <div className="mt-6"><Facts r={main} documents={documents} /></div>}
        </Panel>

        <Panel title="Guide checks">
          {main ? <div id={`run-${main.run.id}`}><p className="mb-3">From agent run {main.run.id}{last ? ", which the decision was based on" : ""}.</p><Checks r={main} /></div> : <p>The guide has not been checked, because the agents have not started.</p>}
        </Panel>

        <Panel title="Messages to the broker">
          {!messages.length ? <p>None.</p> : <ul className="space-y-5">{messages.map((m) => <li key={m.id}><p><b>{m.subject}</b></p><p className="text-sm text-soft">From {m.user_name} to {m.to_email}, {dateTime(m.at)}</p><p className="mt-1 whitespace-pre-wrap">{m.body}</p></li>)}</ul>}
          {messages.length > 0 && <p className="mt-4 text-sm text-soft">This demonstration records emails but does not deliver them.</p>}
        </Panel>

        {others.length > 0 && (
          <Panel title="Other agent runs">
            <div className="space-y-4">
              {others.map((r) => (
                <details key={r.run.id} id={`run-${r.run.id}`} open={decisions.some((d) => d.run_id === r.run.id)}>
                  <summary className="font-semibold text-act">Run {r.run.id}, started {dateTime(r.run.started_at)}</summary>
                  <div className="mt-3 border-l-2 border-line pl-4"><Sub>Recommendation</Sub><Recommendation r={r} /><Facts r={r} documents={documents} /><Sub>Guide checks</Sub><Checks r={r} /></div>
                </details>
              ))}
            </div>
          </Panel>
        )}

        <Panel title="Timeline">
          <div className="mb-5 max-w-prose space-y-2">
            <p><b>{integrity.ok ? `The timeline is intact: all ${integrity.entries} entries match their fingerprints.` : "The timeline is not intact."}</b></p>
            <p>Each entry has a fingerprint worked out from its own content and the entry before it. We worked them all out again when you opened this page. If someone changed an entry, or removed one from the middle, they would no longer match.</p>
            <p>This check does not prove that the last entries were not removed, or that someone with full control of the database did not rebuild the whole timeline. To check for that, compare the last fingerprint with an earlier printed or downloaded copy.</p>
            <p>It covers the timeline, not the sections above it. Those come from the working tables. The details of each entry hold what was recorded at the time.</p>
            {integrity.last_hash && <p className="text-sm">Last fingerprint, entry {integrity.entries}: <span className="font-mono text-xs break-all">{integrity.last_hash}</span></p>}
          </div>
          <Timeline events={events} />
        </Panel>
      </div>
    </Shell>
  );
}
