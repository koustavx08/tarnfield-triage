"use client";
import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from "react";
import { addBrokerReply, addSampleReply, emailBroker, passToUnderwriter, sendBack, startAgents } from "@/app/actions";
import { Button, Field, inputClass } from "@/components/ui";
import { useWork } from "./use-work";

export const Problem = ({ children }: { children: string }) => <p role="alert" className="font-semibold text-decline empty:hidden">{children}</p>;
export const Outbox = () => <p className="text-sm text-soft">Demonstration: no real email leaves this system.</p>;
const on = (fn: (form: FormData) => void) => (e: SubmitEvent<HTMLFormElement>) => { e.preventDefault(); fn(new FormData(e.currentTarget)); };

/** The heading of the next step. When an action replaces the panel, focus comes here instead of being lost. */
export function StepTitle({ step, children }: { step: string; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null), last = useRef(step);
  useEffect(() => {
    if (last.current !== step && document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
    last.current = step;
  }, [step]);
  return <h2 ref={ref} tabIndex={-1} className="text-xl leading-snug font-extrabold">{children}</h2>;
}

export function StartAgents({ id, kind, look = "main", children }: { id: string; kind: "full" | "recheck"; look?: "main" | "plain"; children: ReactNode }) {
  const { pending, error, run } = useWork();
  return <div className="space-y-2"><Button look={look} disabled={pending} onClick={() => run(() => startAgents(id, kind))}>{pending ? "Starting…" : children}</Button><Problem>{error}</Problem></div>;
}

export function EmailBroker({ id, to, subject, message, main }: { id: string; to: string; subject: string; message: string; main?: boolean }) {
  const { pending, error, run } = useWork();
  return (
    <form className="space-y-3" onSubmit={on((f) => run(() => emailBroker(id, String(f.get("subject")), String(f.get("body")))))}>
      <p>To <b className="break-words">{to}</b></p>
      <Field label="Subject"><input name="subject" required defaultValue={subject} className={inputClass} /></Field>
      <Field label="Email"><textarea name="body" required rows={message ? 10 : 5} defaultValue={message} className={inputClass} /></Field>
      <Outbox />
      <Problem>{error}</Problem>
      <Button type="submit" look={main ? "main" : "plain"} disabled={pending}>{pending ? "Sending…" : "Email the broker"}</Button>
    </form>
  );
}

export function SendToUnderwriter({ id, scanned, main }: { id: string; scanned: number; main?: boolean }) {
  const { pending, error, run } = useWork();
  return (
    <form className="space-y-3" onSubmit={on((f) => run(() => passToUnderwriter(id, f.has("compared"))))}>
      {scanned > 0 && <label className="flex items-start gap-2"><input type="checkbox" name="compared" required className="mt-0.5 size-4 shrink-0 accent-act" />I compared the {scanned} fact{scanned === 1 ? "" : "s"} read from a scan with the original.</label>}
      <Problem>{error}</Problem>
      <Button type="submit" look={main ? "main" : "plain"} disabled={pending}>{pending ? "Sending…" : "Send to underwriter"}</Button>
    </form>
  );
}

export function BrokerReply({ id, prepared }: { id: string; prepared: boolean }) {
  const { pending, error, setError, run } = useWork();
  const [using, setUsing] = useState(false);
  const send = (f: FormData) => {
    const size = f.getAll("files").reduce((n, x) => n + (x instanceof File ? x.size : 0), 0);
    if (size > 4_000_000) return setError("The files add up to more than 4 MB. Send smaller files.");
    setUsing(false);
    run(() => addBrokerReply(id, f));
  };
  return (
    <form className="space-y-3" onSubmit={on(send)}>
      {prepared && <div className="space-y-1"><Button disabled={pending} onClick={() => { setUsing(true); run(() => addSampleReply(id)); }}>{pending && using ? "Adding…" : "Use the prepared reply"}</Button><p className="text-sm text-soft">This sample comes with a reply from the broker. Or add your own below.</p></div>}
      <Field label="Broker’s reply" hint="Paste the text of their email."><textarea name="body" required minLength={10} rows={5} className={inputClass} /></Field>
      <Field label="Files" hint="PDF, XLSX or TXT. Up to 8 files and 4 MB in all."><input type="file" name="files" multiple accept=".pdf,.xlsx,.txt,.eml" className={inputClass} /></Field>
      <Problem>{error}</Problem>
      <Button type="submit" look="main" disabled={pending}>{pending && !using ? "Adding…" : "Add the reply and start the agents"}</Button>
    </form>
  );
}

export function SendBack({ id }: { id: string }) {
  const { pending, error, run } = useWork();
  return (
    <form className="mt-3 space-y-3" onSubmit={on((f) => run(() => sendBack(id, String(f.get("note")))))}>
      <Field label="What should the assistants do?"><textarea name="note" required minLength={10} rows={3} className={inputClass} /></Field>
      <Problem>{error}</Problem>
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send back to the assistants"}</Button>
    </form>
  );
}
