import Link from "next/link";
import { differs, filterRecords, listRecords } from "@/components/records/data";
import { Table } from "@/components/records/table";
import { Shell } from "@/components/shell";
import { ActionTag, Button, buttonClass, Field, inputClass, PageHead, Panel, StatusTag } from "@/components/ui";
import { ACTIONS, dateTime } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Records" };

export default async function Records({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const query = await searchParams;
  const get = (k: string) => [query[k]].flat()[0] ?? "";
  const filters = { text: get("text"), decision: get("decision"), by: get("by"), disagreed: get("disagreed") === "1" };
  const all = await listRecords();
  const rows = filterRecords(all, filters);
  const deciders = [...new Map(all.flatMap((r) => r.decisions).map((d) => [d.user_id, d.user_name]))];

  return (
    <Shell wide>
      <PageHead title="Records">Every submission, newest first. Open one to see the information used, the recommendation, who decided and why.</PageHead>
      <form className="mb-5 grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]">
        <Field label="Insured, broker or ID"><input type="search" name="text" defaultValue={filters.text} className={inputClass} /></Field>
        <Field label="Decision">
          <select name="decision" defaultValue={filters.decision} className={inputClass}>
            <option value="">Any</option><option value="quote">Quote</option><option value="decline">Decline</option><option value="refer">Refer</option><option value="none">No decision yet</option>
          </select>
        </Field>
        <Field label="Decided by"><select name="by" defaultValue={filters.by} className={inputClass}><option value="">Anyone</option>{deciders.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <div className="flex gap-2"><Button type="submit" look="main">Show</Button><Link href="/records" className={buttonClass("quiet")}>Clear</Link></div>
        <label className="flex min-h-10 items-center gap-2 sm:col-span-full"><input type="checkbox" name="disagreed" value="1" defaultChecked={filters.disagreed} className="size-5 accent-act" />Only where the underwriter disagreed with the agents</label>
      </form>
      <Panel title={`${rows.length} of ${all.length} submissions`}>
        {!rows.length ? <p>{all.length ? "No submissions match. Change the filters or clear them." : "There are no submissions yet."}</p> : (
          <Table label="Submission records" width="min-w-[64rem]" head={["Insured", "Broker", "Received", "Agents recommended", "Decision", "Decided by", "Differed from the recommendation"]}>
            {rows.map((r) => {
              const last = r.decisions.at(-1), earlier = r.decisions.slice(0, -1), recommended = last?.recommended ?? r.action;
              return (
                <tr key={r.id}>
                  <th scope="row"><Link href={`/submissions/${r.id}/record`} className="font-semibold text-act underline">{r.insured}</Link><span className="block text-sm font-normal text-soft">{r.id}</span></th>
                  <td>{r.broker}</td>
                  <td>{dateTime(r.received_at)}</td>
                  <td>{recommended ? <ActionTag action={recommended} /> : "None yet"}</td>
                  <td>{last ? <ActionTag action={last.action} /> : <>No decision yet<span className="mt-1 block"><StatusTag status={r.status} /></span></>}</td>
                  <td>{last?.user_name ?? "No one yet"}{earlier.map((d) => <span key={d.id} className="block text-sm text-soft">Earlier: {ACTIONS[d.action].toLowerCase()}, {d.user_name}</span>)}</td>
                  <td>{!last ? "Not decided" : differs(last) ? <b>Yes</b> : earlier.some(differs) ? "Yes, in an earlier decision" : "No"}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>
    </Shell>
  );
}
