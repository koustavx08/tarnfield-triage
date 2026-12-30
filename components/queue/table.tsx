import Link from "next/link";
import type { ReactNode } from "react";
import type { Person } from "@/lib/checks";
import { date, shortMoney } from "@/lib/format";
import type { QueueItem } from "@/lib/submissions";
import { isLate, nextStep, waited } from "./queue";

const Cell = ({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) => (
  <td role="cell" className={`block lg:table-cell lg:px-3 lg:py-2.5 ${wide ? "col-span-2" : ""}`}><span className="block text-[13px] text-soft lg:hidden">{label}</span>{children}</td>
);

/** On narrow screens each row becomes a block. The roles keep it a table for screen readers. */
export function QueueTable({ items, person, caption, decided }: { items: QueueItem[]; person: Person; caption: string; decided?: boolean }) {
  const heads: [string, string][] = [["Insured and broker", "w-[21%]"], [decided ? "Decision" : "Needed now", "w-[21%]"], ["Agents' summary", ""], ["Insured value", "w-[9%]"], ["Start date", "w-[10%]"], [decided ? "First response after" : "Waiting", "w-[13%]"]];
  return (
    <table role="table" className="block w-full rounded-lg border border-line bg-panel text-left align-top lg:table lg:table-fixed">
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup" className="sr-only lg:not-sr-only lg:table-header-group">
        <tr role="row">{heads.map(([h, w]) => <th key={h} role="columnheader" scope="col" className={`px-3 py-2 text-[13px] font-semibold text-soft ${w}`}>{h}</th>)}</tr>
      </thead>
      <tbody role="rowgroup" className="block lg:table-row-group">
        {items.map((s) => {
          const step = nextStep(s, person);
          return (
            <tr key={s.id} role="row" className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line p-4 align-top first:border-t-0 hover:bg-page lg:table-row lg:p-0 lg:first:border-t">
              <th role="rowheader" scope="row" className="col-span-2 block font-normal lg:table-cell lg:px-3 lg:py-2.5">
                <Link href={`/submissions/${s.id}`} className="font-semibold text-act underline-offset-2 hover:underline">{s.insured}</Link>
                <span className="block text-sm text-soft">{s.broker}</span>
              </th>
              <Cell label={decided ? "Decision" : "Needed now"} wide><span className="font-semibold">{step.text}</span>{step.detail && <span className="block text-sm text-soft">{step.detail}</span>}</Cell>
              <Cell label="Agents' summary" wide><span className={`text-sm ${s.headline ? "" : "text-soft"}`}>{s.headline ?? "Not ready yet"}</span></Cell>
              <Cell label="Insured value">{s.tiv ? shortMoney(s.tiv) : <span className="text-soft">Not known</span>}</Cell>
              <Cell label="Start date">{s.effective_date ? date(s.effective_date) : <span className="text-soft">Not known</span>}</Cell>
              <Cell label={decided ? "First response after" : "Waiting"} wide>
                {waited(s)}
                {isLate(s) && <span className="block text-sm font-semibold text-decline">Over 24 hours, no first response</span>}
                {!decided && s.first_response_at && <span className="block text-sm text-soft">First response sent</span>}
              </Cell>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
