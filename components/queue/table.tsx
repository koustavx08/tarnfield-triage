import Link from "next/link";
import type { ReactNode } from "react";
import { Placard } from "@/components/placard";
import type { Person } from "@/lib/checks";
import { date, shortMoney } from "@/lib/format";
import type { QueueItem } from "@/lib/submissions";
import { isLate, nextStep, waited } from "./queue";

const Cell = ({ label, wide, full, children }: { label: string; wide?: boolean; full?: boolean; children: ReactNode }) => (
  <td role="cell" className={`block @4xl:table-cell @4xl:px-3 @4xl:py-3 ${full ? "col-span-full" : wide ? "col-span-2" : ""}`}><span className="block text-[13px] text-soft @4xl:hidden">{label}</span>{children}</td>
);

/** On narrow screens each row becomes a block. The roles keep it a table for screen readers. */
export function QueueTable({ items, person, caption, decided }: { items: QueueItem[]; person: Person; caption: string; decided?: boolean }) {
  const heads: [string, string][] = [["Checks", "w-[5.5rem]"], ["Insured and broker", "w-[20%]"], [decided ? "Decision" : "Needed now", "w-[18%]"], ["Agents' summary", ""], ["Insured value", "w-[6rem]"], ["Start date", "w-[7.5rem]"], [decided ? "First response after" : "Waiting", "w-[8.5rem]"]];
  return (
    <table role="table" className="block w-full rounded-lg bg-panel text-left align-top @4xl:table @4xl:table-fixed">
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup" className="sr-only @4xl:not-sr-only @4xl:table-header-group">
        <tr role="row">{heads.map(([h, w]) => <th key={h} role="columnheader" scope="col" className={`px-3 pt-3 pb-2 align-bottom text-[13px] font-bold text-soft ${w}`}>{h}</th>)}</tr>
      </thead>
      <tbody role="rowgroup" className="block @4xl:table-row-group">
        {items.map((s) => {
          const step = nextStep(s, person);
          return (
            <tr key={s.id} role="row" className="relative grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line p-4 pl-24 align-top transition-colors first:border-t-0 hover:bg-act-wash @xl:grid-cols-4 @4xl:table-row @4xl:p-0 @4xl:first:border-t">
              <td role="cell" className="absolute top-4 left-4 block @4xl:static @4xl:table-cell @4xl:px-3 @4xl:py-3"><Placard results={s.areas} /></td>
              <th role="rowheader" scope="row" className="col-span-2 block font-normal @4xl:table-cell @4xl:px-3 @4xl:py-3">
                <Link href={`/submissions/${s.id}`} className="font-bold text-act underline-offset-2 hover:underline">{s.insured}</Link>
                <span className="block text-sm text-soft">{s.broker}</span>
              </th>
              <Cell label={decided ? "Decision" : "Needed now"} wide><span className="font-bold">{step.text}</span>{step.detail && <span className="block text-sm text-soft">{step.detail}</span>}</Cell>
              <Cell label="Agents' summary" full><span className={`text-sm ${s.headline ? "" : "text-soft"}`}>{s.headline ?? "Not ready yet"}</span></Cell>
              <Cell label="Insured value">{s.tiv ? shortMoney(s.tiv) : <span className="text-soft">Not known</span>}</Cell>
              <Cell label="Start date">{s.effective_date ? date(s.effective_date) : <span className="text-soft">Not known</span>}</Cell>
              <Cell label={decided ? "First response after" : "Waiting"} wide>
                {waited(s)}
                {isLate(s) && <span className="block text-sm font-bold text-decline">Over 24 hours, no first response</span>}
                {!decided && s.first_response_at && <span className="block text-sm text-soft">First response sent</span>}
              </Cell>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
