"use client";
import { useState } from "react";
import { sendSample } from "@/app/actions";
import { Button } from "@/components/ui";
import { useSend } from "./use-send";

export type SampleRow = { key: string; insured: string; broker: string; about: string; files: string[]; received: boolean };

export function Samples({ samples }: { samples: SampleRow[] }) {
  const { pending, error, send } = useSend();
  const [chosen, setChosen] = useState("");
  return (
    <ul className="divide-y divide-line">
      {samples.map((s) => (
        <li key={s.key} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1 basis-80">
            <h3 className="font-semibold">{s.insured}</h3>
            <p>{s.about} <span className="text-soft">Sent by {s.broker}.</span></p>
            <p className="text-sm break-words text-soft">{s.files.join(", ")}</p>
          </div>
          <div className="max-w-xs sm:text-right">
            <Button look={s.received ? "plain" : "main"} disabled={pending} onClick={() => { setChosen(s.key); send(() => sendSample(s.key)); }}>
              {pending && chosen === s.key ? "Sending…" : "Send"}<span className="sr-only"> {s.insured}</span>
            </Button>
            <p className="mt-1 text-sm text-soft">{s.received ? "Already received" : "Not received yet"}</p>
            <p aria-live="assertive" className="text-sm font-semibold text-decline">{chosen === s.key && error}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
