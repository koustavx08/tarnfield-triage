"use client";
import type { MouseEvent } from "react";
import { Placard, Sign, SOLID } from "@/components/placard";
import { AREAS, type AreaKey } from "@/lib/areas";
import type { Check } from "@/lib/checks";
import { jumpTo } from "./refs";

/** The large diamond. Each part goes to the check that decided its colour. */
export function AreaSummary({ worst }: { worst: Partial<Record<AreaKey, Check>> }) {
  const go = (key: AreaKey) => { const c = worst[key]; if (c) jumpTo(`check-${c.rule_id}`); };
  // The mouse can also use the diamond itself. The keyboard uses the list.
  const pick = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), x = e.clientX - box.left - box.width / 2, y = e.clientY - box.top - box.height / 2;
    go(Math.abs(x) > Math.abs(y) ? (x > 0 ? "property" : "losses") : y > 0 ? "operations" : "information");
  };
  return (
    <div className="flex items-center gap-5">
      <div onClick={pick} className="cursor-pointer"><Placard results={Object.fromEntries(Object.entries(worst).map(([k, c]) => [k, c.result]))} className="size-32" label={false} /></div>
      <ul aria-label="Guide checks by area" className="space-y-0.5">{AREAS.map((a) => {
        const c = worst[a.key];
        return <li key={a.key}>{c
          ? <button type="button" onClick={() => go(a.key)} className="group flex min-h-7 items-center gap-2 rounded text-left"><span className={`inline-flex size-5 items-center justify-center rounded-sm ${SOLID[c.result]}`}><Sign result={c.result} className="size-3" /></span><span className="pt-0.5 font-bold underline-offset-2 group-hover:underline">{a.name}</span><span className="sr-only">: {c.result}. Show the check</span></button>
          : <span className="flex min-h-7 items-center text-soft">{a.name}: not checked</span>}</li>;
      })}</ul>
    </div>
  );
}
