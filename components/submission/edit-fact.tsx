"use client";
import { type SubmitEvent, useState } from "react";
import { saveCorrection } from "@/app/actions";
import { Button, Field, inputClass } from "@/components/ui";
import { Problem } from "./forms";
import { useWork } from "./use-work";
import { useDesk } from "./workspace";

export type Editable = { field: string; label: string; value: string };

export function EditButton({ factId, name }: { factId: string; name: string }) {
  const { editing, edit } = useDesk();
  return <button type="button" id={`edit-${factId}`} aria-expanded={editing === factId} onClick={() => edit(editing === factId ? null : factId)} className="min-h-6 rounded font-bold text-act hover:underline">Correct<span className="sr-only"> {name}</span></button>;
}

/** Opens under the fact, so the original stays in view beside it. Give `columns` when it sits in a table. */
export function EditFact({ id, factId, name, fields, columns }: { id: string; factId: string; name: string; fields: Editable[]; columns?: number }) {
  const { editing } = useDesk();
  if (editing !== factId) return null;
  const form = <EditForm id={id} factId={factId} name={name} fields={fields} />;
  return columns ? <tr><td colSpan={columns} className="p-0"><div className="sticky left-0 w-[min(28rem,80vw)]">{form}</div></td></tr> : form;
}

function EditForm({ id, factId, name, fields }: { id: string; factId: string; name: string; fields: Editable[] }) {
  const { edit, show } = useDesk();
  const { pending, error, run } = useWork();
  const [field, setField] = useState(fields[0]);
  const close = () => { edit(null); document.getElementById(`edit-${factId}`)?.focus(); };
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(() => saveCorrection(id, { factId, field: field.field, value: String(f.get("value")), reason: String(f.get("reason")) }), close);
  };
  return (
    <form aria-label={`Correct ${name}`} onSubmit={submit} onKeyDown={(e) => { if (e.key === "Escape" && !pending) close(); }} className="space-y-3 bg-wash p-3">
      {fields.length > 1 && <Field label="Detail to correct"><select autoFocus value={field.field} onChange={(e) => setField(fields.find((x) => x.field === e.target.value)!)} className={inputClass}>{fields.map((x) => <option key={x.field} value={x.field}>{x.label}</option>)}</select></Field>}
      <Field label={field.label} hint={field.field === "sprinklered" ? "yes, no or partial" : /date|valued_on/i.test(field.field + field.label) ? "Year-month-day, like 2027-03-01" : undefined}><input key={field.field} name="value" autoFocus={fields.length === 1} defaultValue={field.value} className={inputClass} /></Field>
      <Field label="Why are you changing this?"><input name="reason" required minLength={5} className={inputClass} /></Field>
      <Problem>{error}</Problem>
      <div className="flex flex-wrap gap-2"><Button type="submit" look="main" disabled={pending}>{pending ? "Saving…" : "Save correction"}</Button><Button onClick={() => show(factId)}>Show the source</Button><Button look="quiet" disabled={pending} onClick={close}>Cancel</Button></div>
    </form>
  );
}
