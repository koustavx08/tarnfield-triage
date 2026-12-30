"use client";
import { type FormEvent, useState } from "react";
import { sendOwn } from "@/app/actions";
import { Button, Field, inputClass } from "@/components/ui";
import { useSend } from "./use-send";

const MAX_FILES = 8, MAX_BYTES = 4_000_000;
const size = (n: number) => (n < 1e6 ? `${Math.ceil(n / 1000)} KB` : `${(n / 1e6).toFixed(2)} MB`);

function problem(files: File[]) {
  if (files.length > MAX_FILES) return `You chose ${files.length} files. Send up to ${MAX_FILES}.`;
  const other = files.find((f) => !/\.(pdf|xlsx)$/i.test(f.name));
  if (other) return `${other.name} is not a PDF or XLSX file.`;
  const total = files.reduce((n, f) => n + f.size, 0);
  return total > MAX_BYTES ? `The files add up to ${size(total)}. The limit is 4 MB.` : "";
}

export function OwnSubmission() {
  const { pending, error, setError, send } = useSend();
  const [files, setFiles] = useState<File[]>([]);
  const text = { required: true, maxLength: 160, autoComplete: "off", className: inputClass };

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const wrong = problem(files);
    if (wrong) return setError(wrong);
    const form = new FormData(e.currentTarget);
    send(() => sendOwn(form));
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Insured"><input name="insured" {...text} /></Field>
        <Field label="Brokerage"><input name="broker" {...text} /></Field>
        <Field label="Broker's name"><input name="contact" {...text} /></Field>
        <Field label="Broker's email"><input name="email" type="email" {...text} /></Field>
      </div>
      <Field label="Covering email"><textarea name="body" required rows={6} maxLength={10_000} className={inputClass} /></Field>
      <Field label="Files" hint="PDF or XLSX, up to 8 files and 4 MB in total">
        <input name="files" type="file" required multiple accept=".pdf,.xlsx" className={inputClass} onChange={(e) => { const chosen = [...(e.target.files ?? [])]; setFiles(chosen); setError(problem(chosen)); }} />
      </Field>
      {files.length > 0 && <ul className="text-sm text-soft">{files.map((f, i) => <li key={i} className="break-words">{f.name}, {size(f.size)}</li>)}</ul>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" look="main" disabled={pending}>{pending ? "Sending…" : "Send submission"}</Button>
        <p aria-live="assertive" className="font-semibold text-decline">{error}</p>
      </div>
    </form>
  );
}
