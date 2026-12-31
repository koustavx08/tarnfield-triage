import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Shell } from "@/components/shell";
import { buttonClass, PageHead, StatusTag } from "@/components/ui";
import { FactsPanel } from "@/components/submission/facts";
import { ChecksPanel, IssuesPanel, RecommendationPanel } from "@/components/submission/findings";
import { AreaSummary } from "@/components/submission/areas";
import { NextStep } from "@/components/submission/next-step";
import { Workspace } from "@/components/submission/workspace";
import type { Person } from "@/lib/checks";
import { q } from "@/lib/db";
import { worstByArea } from "@/lib/areas";
import { value } from "@/lib/facts";
import { date, dateTime, money, since } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getSubmission } from "@/lib/submissions";

export const maxDuration = 300; // actions on this page start the agents, which carry on after the response

type Props = { params: Promise<{ id: string }> };
const load = cache(async (id: string) => { const user = await requireUser(); return { user, view: await getSubmission(id) }; });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await load((await params).id)).view?.submission.insured ?? "Submission not found" };
}

export default async function SubmissionPage({ params }: Props) {
  const { user, view } = await load((await params).id);
  if (!view) notFound();
  const { submission: s, documents, run, assigned, tiv } = view;
  const people = await q<Person>("select * from users");
  const effective = run && value(run.facts, "effective_date");
  const deciding = user.role === "underwriter" && ["underwriter", "referred"].includes(s.status);
  const next = <NextStep view={view} user={user} people={people} />;
  // While the documents are being read the facts are incomplete, so they stay hidden until that is done.
  const facts = run && !(run.run.stage === "read" && run.run.status !== "done") ? run : null;
  const recommendation = run && <RecommendationPanel id={s.id} run={run} canRecheck={s.status === "check" && user.role !== "compliance"} />;
  const details: [string, string][] = [
    ["Broker", `${s.contact}, ${s.broker}`], ["Received", `${dateTime(s.received_at)} (${since(s.received_at)} ago)`], ["Total insured value", tiv ? money(tiv) : "Not known yet"],
    ["Effective date", effective ? date(String(effective)) : "Not known yet"], ["Assigned to", assigned?.name ?? "No one yet"], ["Policy system", s.policy_ref ?? "Not entered yet"],
  ];
  return (
    <Shell wide>
      <PageHead title={s.insured} aside={<Link href={`/submissions/${s.id}/record`} className={buttonClass()}>Full record</Link>} />
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-5 rounded-lg bg-panel p-5">
        {facts?.recommendation && <AreaSummary worst={worstByArea(facts.checks)} />}
        <div className="min-w-0 flex-1 basis-96">
          <p className="mb-3 flex items-center gap-2 font-bold">{s.id} <StatusTag status={s.status} /></p>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @2xl:grid-cols-3">{details.map(([name, text]) => <div key={name}><dt className="text-sm text-soft">{name}</dt><dd className="leading-snug font-bold break-words">{text}</dd></div>)}</dl>
        </div>
      </div>
      <Workspace docs={documents.map(({ id, name, kind, pages }) => ({ id, name, kind, pages }))} sources={Object.fromEntries((facts?.facts ?? []).map((f) => [f.id, { docId: f.doc_id, locator: f.locator, quote: f.quote }]))}>
        {deciding ? <>{recommendation}{next}</> : <>{next}{recommendation}</>}
        {facts && <>
          <IssuesPanel run={facts} />
          <ChecksPanel run={facts} />
          <FactsPanel id={s.id} run={facts} people={Object.fromEntries(people.map((p) => [p.id, p.name]))} docs={Object.fromEntries(documents.map((d) => [d.id, d.name]))} canEdit={s.status === "check" && user.role !== "compliance"} />
        </>}
      </Workspace>
    </Shell>
  );
}
