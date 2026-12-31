import Link from "next/link";
import { Bar, FewCases } from "@/components/overview/parts";
import { Table } from "@/components/records/table";
import { Shell } from "@/components/shell";
import { ActionTag, PageHead, Panel } from "@/components/ui";
import { ACTIONS, since, STATUS } from "@/lib/format";
import { byBroker, corrections, disagreements, firstResponse, loadOverview, openWork, outcomes, share } from "@/lib/overview";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Overview" };
const RecordLink = ({ id, children }: { id: string; children: string }) => <Link href={`/submissions/${id}/record`} className="text-act underline">{children}</Link>;

export default async function Overview() {
  await requireUser();
  const { cases, rulings, readings, now } = await loadOverview();
  const response = firstResponse(cases), stages = openWork(cases), decided = outcomes(rulings), differed = disagreements(rulings), fixes = corrections(readings), brokers = byBroker(cases);
  const open = stages.reduce((a, s) => a + s.count, 0), disagreed = differed.reduce((a, d) => a + d.cases.length, 0), simulated = cases.filter((c) => c.simulated).length;

  return (
    <Shell wide>
      <PageHead title="Overview">How quickly brokers hear back, what is waiting, and how often people change what the agents prepared.</PageHead>
      {simulated > 0 && <p className="mb-5 max-w-prose">{simulated} of {cases.length} submissions are pre-loaded samples. The time they had already waited when they were loaded is simulated, so every waiting time that includes them is too.</p>}
      <div className="grid items-start gap-5 @5xl:grid-cols-2">
        <Panel className="@5xl:col-span-2" title="Time to first response">
          {!response ? <p>No broker has had a response yet, so there is nothing to measure.</p> : (
            <>
              <Table label="Time to first response compared with the current process" width="min-w-[34rem]" head={["", "Typical time", "Answered within 24 hours"]}>
                <tr><th scope="row">With Tarnfield Triage</th><td><b>{since(new Date(0), new Date(response.median))}</b> (median)</td><td>{share(response.withinDay, response.count)}</td></tr>
                <tr><th scope="row">Current process</th><td>3 working days (average)</td><td>Not known</td></tr>
              </Table>
              <FewCases count={response.count} what="answered submission" />
              {response.simulated > 0 && <p className="mt-2 text-soft">{response.simulated} of the {response.count} answered {response.simulated === 1 ? "is a sample" : "are samples"} with simulated waiting time.</p>}
            </>
          )}
          <p className="mt-2 max-w-prose text-soft">A first response is an email to the broker, or a decision to quote or decline. A referral does not count. We measure elapsed time, including nights and weekends. The three working days is Tarnfield&rsquo;s own figure, and it is an average in working days, so the two are not exactly alike.</p>
        </Panel>

        <Panel className="@5xl:col-span-2" title="Open work">
          {!open ? <p>Nothing is open.</p> : (
            <Table label="Open submissions by stage" head={["Stage", "Submissions", <span key="bar" className="sr-only">Bar</span>, "Waiting longest, since received"]}>
              {stages.map((s) => <tr key={s.status}><th scope="row">{STATUS[s.status]}</th><td>{s.count || "None"}</td><td className="w-1/4"><div className="pt-1"><Bar value={s.count} max={open} /></div></td><td>{s.longest ? <><RecordLink id={s.longest.id}>{s.longest.insured}</RecordLink>, {since(s.longest.received_at, now)}</> : "None"}</td></tr>)}
            </Table>
          )}
        </Panel>

        <Panel title="Decisions">
          {!rulings.length ? <p>No decisions have been made yet.</p> : (
            <>
              <Table label="Decisions by outcome" width="min-w-[30rem]" head={["Outcome", "Decisions", <span key="bar" className="sr-only">Bar</span>]}>
                {decided.map((d) => <tr key={d.action}><th scope="row"><ActionTag action={d.action} /></th><td>{d.count ? share(d.count, rulings.length) : "None"}</td><td className="w-1/2"><div className="pt-1"><Bar value={d.count} max={rulings.length} /></div></td></tr>)}
              </Table>
              <FewCases count={rulings.length} what="decision" />
              <p className="mt-2 text-soft">A referral counts as a decision, so a submission that is referred and then quoted counts twice.</p>
            </>
          )}
        </Panel>

        <Panel title="Where underwriters disagreed with the agents">
          {!rulings.length ? <p>No decisions have been made yet.</p> : (
            <>
              <p>Underwriters disagreed in {disagreed ? share(disagreed, rulings.length) : `none of ${rulings.length}`} decision{rulings.length === 1 ? "" : "s"}.</p>
              {differed.length > 0 && (
                <div className="mt-3"><Table label="Disagreements by direction" head={["Agents recommended", "Underwriter decided", "Times", "Records"]}>
                  {differed.map((p) => <tr key={p.recommended + p.decided}><th scope="row">{ACTIONS[p.recommended]}</th><td>{ACTIONS[p.decided]}</td><td>{p.cases.length}</td><td><ul>{p.cases.map((c, i) => <li key={i}><RecordLink id={c.submission_id}>{c.insured}</RecordLink></li>)}</ul></td></tr>)}
                </Table></div>
              )}
              <FewCases count={rulings.length} what="decision" />
            </>
          )}
        </Panel>

        <Panel title="Facts people corrected">
          {!fixes ? <p>No submission has been checked and sent to an underwriter yet.</p> : (
            <>
              <p>People corrected {fixes.corrected ? share(fixes.corrected, fixes.facts) : `none of ${fixes.facts}`} facts the agents recorded, and {fixes.submissionsCorrected ? share(fixes.submissionsCorrected, fixes.submissions) : `none of ${fixes.submissions}`} submission{fixes.submissions === 1 ? "" : "s"} needed a correction.</p>
              <FewCases count={fixes.submissions} what="submission" />
              <p className="mt-2 text-soft">Counts only submissions an assistant has checked and sent to an underwriter.</p>
            </>
          )}
        </Panel>

        <Panel className="@5xl:col-span-2" title="Submissions by broker">
          {!brokers.length ? <p>There are no submissions yet.</p> : (
            <Table label="Submissions by broker with outcomes" head={["Broker", "Received", "Quoted", "Declined", "Still open"]}>
              {brokers.map((b) => <tr key={b.broker}><th scope="row">{b.broker}</th><td>{b.received}</td><td>{b.quoted || "None"}</td><td>{b.declined || "None"}</td><td>{b.open || "None"}</td></tr>)}
            </Table>
          )}
        </Panel>
      </div>
    </Shell>
  );
}
