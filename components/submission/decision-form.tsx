"use client";
import { type SubmitEvent, useState } from "react";
import { recordDecision } from "@/app/actions";
import { Button, Field, inputClass } from "@/components/ui";
import { Outbox, Problem } from "./forms";
import { useWork } from "./use-work";

export type Choice = { action: "quote" | "decline" | "refer"; name: string; about: string; blocked: string | null };
type Props = { id: string; runId: string; choices: Choice[]; recommended: string; recommendedName: string; people: { id: string; label: string; name: string }[]; to: string; subject: string; message: string | null };

export function DecisionForm({ id, runId, choices, recommended, recommendedName, people, to, subject, message }: Props) {
  const { pending, error, run } = useWork();
  const [action, setAction] = useState<Choice["action"] | null>(null);
  const [person, setPerson] = useState("");
  const [email, setEmail] = useState(!!message);
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!action) return;
    const f = new FormData(e.currentTarget), get = (k: string) => String(f.get(k) ?? "");
    run(() => recordDecision(id, {
      runId, action, reason: get("reason"), difference: get("difference") || undefined, referTo: person || undefined,
      email: action === "decline" && email ? { subject: get("subject"), body: get("body") } : undefined,
    }));
  };
  const button = action === "quote" ? "Record decision to quote" : action === "decline" ? (email ? "Decline and email the broker" : "Record decision to decline") : action === "refer" ? `Refer to ${people.find((p) => p.id === person)?.name ?? "someone else"}` : "Record decision";
  return (
    <form className="space-y-4" onSubmit={submit}>
      <fieldset>
        <legend className="mb-1 font-semibold">Your decision</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {choices.map((c) => (
            <div key={c.action}>
              <label className={`flex h-full items-start gap-2 rounded-md border p-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-act ${c.blocked ? "border-line bg-wash" : "cursor-pointer border-field transition-colors hover:border-act has-checked:border-act has-checked:bg-act-wash"}`}>
                <input type="radio" name="action" required disabled={!!c.blocked} checked={action === c.action} onChange={() => setAction(c.action)} aria-describedby={`about-${c.action}`} className="mt-0.5 size-4 shrink-0 accent-act" />
                <span><span className="block font-bold">{c.name}</span><span id={`about-${c.action}`} className="block text-sm text-soft">{c.blocked ? `Not available. ${c.blocked}` : c.about}</span></span>
              </label>
            </div>
          ))}
        </div>
      </fieldset>
      {action === "refer" && (
        <Field label="Refer to">
          <select required value={person} onChange={(e) => setPerson(e.target.value)} className={inputClass}><option value="">Choose a person</option>{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
        </Field>
      )}
      <Field label="Reason" hint="This is kept in the permanent record."><textarea name="reason" required minLength={10} rows={3} className={inputClass} /></Field>
      {action && action !== recommended && <Field label="Why do you disagree with the recommendation?" hint={`The agents recommended: ${recommendedName}.`}><textarea name="difference" required minLength={10} rows={2} className={inputClass} /></Field>}
      {action === "decline" && (
        <div className="space-y-3">
          <label className="flex items-start gap-2"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-act" />Email the broker about this decision</label>
          {email && <>
            <p>To <b className="break-words">{to}</b></p>
            <Field label="Subject"><input name="subject" required defaultValue={subject} className={inputClass} /></Field>
            <Field label="Email"><textarea name="body" required rows={8} defaultValue={message ?? ""} className={inputClass} /></Field>
            <Outbox />
          </>}
        </div>
      )}
      <Problem>{error}</Problem>
      <Button type="submit" look="main" disabled={pending}>{pending ? "Saving…" : button}</Button>
    </form>
  );
}
