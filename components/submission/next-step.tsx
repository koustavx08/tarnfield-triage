import { Fragment, type ReactNode } from "react";
import { Notice } from "@/components/ui";
import type { Person } from "@/lib/checks";
import { ACTIONS, dateTime, shortMoney } from "@/lib/format";
import { sampleReply } from "@/lib/seed";
import { cannotDecide, type Decision, type SubmissionView } from "@/lib/submissions";
import { type Choice, DecisionForm } from "./decision-form";
import { BrokerReply, EmailBroker, SendBack, SendToUnderwriter, StartAgents, StepTitle } from "./forms";
import { Progress } from "./progress";

type Props = { view: SubmissionView; user: Person; people: Person[] };
const CHOICES = [["quote", "Quote", "Offer terms to the broker."], ["decline", "Decline", "Tell the broker we will not write this."], ["refer", "Refer", "Send it to someone with more authority."]] as const;
const DONE = { quote: "decided to quote", decline: "decided to decline", refer: "referred this" };

/** The one thing to do now, for this person and this stage. */
export function NextStep(p: Props) {
  const { title, body } = content(p), { submission: s, run } = p.view;
  return <section aria-label="Next step" className="overflow-hidden rounded-lg bg-panel"><div className="on-act bg-act px-5 py-3 text-white"><StepTitle step={`${s.status} ${s.assigned_to} ${run?.run.id} ${run?.run.status}`}>{title}</StepTitle></div><div className="space-y-4 p-5">{body}</div></section>;
}

function content({ view, user, people }: Props): { title: string; body: ReactNode } {
  const { submission: s, run, decisions, messages, assigned, returned, tiv } = view;
  const canWork = user.role !== "compliance", reply = `Re: ${s.subject}`, r = run?.recommendation;

  if (s.status === "reading") {
    if (!run) return { title: "The agents have not started", body: canWork ? <><p>They will read the documents, check them against the guide and prepare a recommendation.</p><StartAgents id={s.id} kind="full">Start the agents</StartAgents></> : <p>An assistant needs to start them.</p> };
    if (run.run.status === "failed") return { title: "The agents could not finish", body: <><Notice tone="decline">{run.run.error}</Notice>{canWork && <StartAgents id={s.id} kind="full">Try again</StartAgents>}</> };
    return { title: "The agents are working", body: <Progress key={run.run.id} id={s.id} recheck={run.run.kind === "recheck"} /> };
  }

  if (s.status === "check") {
    if (user.role !== "assistant") return { title: "With the assistants", body: <p>An assistant is checking the facts. They will email the broker or send it to an underwriter.</p> };
    const note = returned && <Notice tone="ask" title={`${returned.actor} sent this back`}>{returned.note}</Notice>;
    if (!run || !r || run.outdated) return { title: "Run the checks again", body: <>{note}<p>{run?.outdated ? "You corrected facts after the recommendation was prepared. When you have finished correcting, run the checks again. Then you can email the broker or send this on." : "There is no recommendation yet."}</p><StartAgents id={s.id} kind={run?.outdated ? "recheck" : "full"}>Run the checks again</StartAgents></> };
    const ask = r.action === "ask";
    const send = <SendToUnderwriter id={s.id} scanned={run.facts.filter((f) => !f.verified).length} main={!ask} />;
    const email = <EmailBroker key={run.run.id} id={s.id} to={`${s.contact}, ${s.email}`} subject={reply} message={ask ? r.message ?? "" : ""} main={ask} />;
    return ask
      ? { title: "Check the facts, then email the broker", body: <>{note}<p>The agents drafted this email. Change anything you need to.</p>{email}<div className="border-t border-line pt-4"><p className="mb-2">If an underwriter can decide without the broker’s answer:</p>{send}</div></> }
      : { title: "Check the facts, then send it to an underwriter", body: <>{note}<p>Compare the facts below with the original documents and correct anything that is wrong.</p>{send}<details><summary className="w-fit rounded py-0.5 font-bold text-act hover:underline">Email the broker instead</summary><div className="mt-3">{email}</div></details></> };
  }

  if (s.status === "broker") {
    const sent = <Messages list={messages.slice(-1)} open />;
    return user.role === "assistant"
      ? { title: "Waiting for the broker", body: <>{sent}<div className="border-t border-line pt-4"><h3 className="mb-3 font-bold">When they reply</h3><BrokerReply id={s.id} prepared={!!sampleReply(s.sample_key)} /></div></> }
      : { title: "Waiting for the broker", body: <><p>An assistant will add the reply when it arrives.</p>{sent}</> };
  }

  const history = <Decisions list={decisions} />;
  if (s.status === "quoted" || s.status === "declined") return { title: s.status === "quoted" ? "Decided: quote" : "Decided: decline", body: <>{history}<Messages list={messages} /></> };

  const whose = assigned?.name ?? "an underwriter";
  if (user.role !== "underwriter" || !run || !r) return { title: `With ${whose}`, body: <><p>{whose} needs to decide this submission.</p>{history}</> };
  const choices: Choice[] = CHOICES.map(([action, name, about]) => ({ action, name, about, blocked: cannotDecide(user, s, action, tiv, run.checks) }));
  if (choices.every((c) => c.blocked)) return { title: `With ${whose}`, body: <><p>{choices[0].blocked}</p>{history}</> };
  const above = people.filter((p) => p.role === "underwriter" && p.authority > user.authority).sort((a, b) => a.authority - b.authority);
  return {
    title: "Your decision",
    body: <>
      {assigned && assigned.id !== user.id && <p>This is assigned to {assigned.name}. You can still decide it.</p>}
      {history}
      <DecisionForm key={run.run.id} id={s.id} runId={run.run.id} choices={choices} recommended={r.action} recommendedName={ACTIONS[r.action].toLowerCase()} to={`${s.contact}, ${s.email}`} subject={reply} message={r.action === "decline" ? r.message : null}
        people={above.map((p) => ({ id: p.id, name: p.name, label: `${p.name}, ${p.title}, up to ${shortMoney(p.authority)}` }))} />
      <details className="border-t border-line pt-3"><summary className="w-fit rounded py-0.5 font-bold text-act hover:underline">Send back to the assistants</summary><SendBack id={s.id} /></details>
    </>,
  };
}

const Decisions = ({ list }: { list: Decision[] }) => list.length > 0 && (
  <ol className="space-y-4">{list.map((d) => (
    <li key={d.id}>
      <p><b>{d.user_name}</b> {DONE[d.action]}{d.referred_name && <> to <b>{d.referred_name}</b></>}, {dateTime(d.at)}</p>
      <dl className="mt-1 grid gap-x-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <dt className="text-soft">Reason</dt><dd className="break-words">{d.reason}</dd>
        <dt className="text-soft">Agents recommended</dt><dd>{ACTIONS[d.recommended]}{d.difference ? "" : ", the same"}</dd>
        {d.difference && <Fragment><dt className="text-soft">Why it differed</dt><dd className="break-words">{d.difference}</dd></Fragment>}
      </dl>
    </li>
  ))}</ol>
);

const Messages = ({ list, open }: { list: SubmissionView["messages"]; open?: boolean }) => list.map((m) => (
  <details key={m.id} open={open}>
    <summary className="font-semibold">Emailed to {m.to_email} by {m.user_name}, {dateTime(m.at)}</summary>
    <div className="mt-2 rounded-md bg-wash p-3"><p className="font-semibold">{m.subject}</p><p className="mt-2 break-words whitespace-pre-wrap">{m.body}</p></div>
  </details>
));
