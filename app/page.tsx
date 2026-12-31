import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/queue/auto-refresh";
import { byUrgency, isDecided, isRunning } from "@/components/queue/queue";
import { QueueTable } from "@/components/queue/table";
import { PlacardKey } from "@/components/placard";
import { Shell } from "@/components/shell";
import { Button, inputClass, PageHead } from "@/components/ui";
import type { Person } from "@/lib/checks";
import { requireUser } from "@/lib/session";
import { isFor, listSubmissions } from "@/lib/submissions";

export const metadata: Metadata = { title: "Work queue | Tarnfield Triage" };
const SHOWN = 20;
const link = "font-semibold text-act underline underline-offset-2";

function NothingToDo({ person, others }: { person: Person; others: boolean }) {
  return (
    <div className="rounded-lg bg-panel p-5">
      <p className="font-semibold">Nothing is waiting for you.</p>
      {person.role === "assistant"
        ? <p>New submissions appear here as they arrive. To add one now, <Link href="/send" className={link}>send a submission</Link>.</p>
        : <p>A submission appears here when an assistant has checked the facts and passed it to you, or when another underwriter refers it to you.{others && " You can open the other work below at any time."}</p>}
    </div>
  );
}

export default async function Work({ searchParams }: PageProps<"/">) {
  const person = await requireUser();
  const { q: raw } = await searchParams;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").trim();
  const all = await listSubmissions();
  const found = all.filter((s) => `${s.insured}\n${s.broker}`.toLowerCase().includes(q.toLowerCase()));
  const open = found.filter((s) => !isDecided(s)).sort(byUrgency);
  const mine = open.filter((s) => isFor(person, s));
  const others = open.filter((s) => !isFor(person, s));
  const decided = found.filter(isDecided).reverse();
  const compliance = person.role === "compliance";

  return (
    <Shell wide>
      {all.some(isRunning) && <AutoRefresh />}
      <PageHead title="Work queue" aside={
        <form role="search" className="flex flex-wrap items-end gap-2">
          <label className="text-sm font-bold">Find by insured or broker<input key={q} type="search" name="q" defaultValue={q} className={`${inputClass} mt-1 font-normal`} /></label>
          <Button type="submit">Find</Button>
          {q && <Link href="/" className="inline-flex min-h-10 items-center px-2 font-semibold text-act hover:underline">Clear</Link>}
        </form>
      }>
        {compliance ? <>You can open any submission but not change it. To see who decided what and why, go to <Link href="/records" className={link}>Records</Link>.</>
          : "Late first responses come first, then the soonest start date, then the longest wait. Anything waiting on a broker is last."}
      </PageHead>

      {found.some((s) => s.areas) && <PlacardKey />}
      {q && <p className="mb-4" role="status">{found.length} {found.length === 1 ? "submission matches" : "submissions match"} “{q}”.</p>}

      <div className="space-y-8">
        {!compliance && (mine.length > 0 || !q) && (
          <section aria-labelledby="mine">
            <h2 id="mine" className="mb-2 text-lg font-extrabold">Your work ({mine.length})</h2>
            {mine.length ? <QueueTable items={mine} person={person} caption="Your work" /> : <NothingToDo person={person} others={others.length > 0} />}
          </section>
        )}
        {(others.length > 0 || (compliance && !q)) && (
          <section aria-labelledby="others">
            <h2 id="others" className="mb-2 text-lg font-extrabold">{compliance ? "Open submissions" : "Other open work"} ({others.length})</h2>
            {others.length ? <QueueTable items={others} person={person} caption={compliance ? "Open submissions" : "Other open work"} />
              : <p className="rounded-lg bg-panel p-5">No submissions are open. Decided ones are in <Link href="/records" className={link}>Records</Link>.</p>}
          </section>
        )}
        {decided.length > 0 && (
          <details open={!!q}>
            <summary className="mb-2 w-fit py-2 text-lg font-extrabold">Recently decided ({decided.length})</summary>
            <QueueTable items={decided.slice(0, SHOWN)} person={person} caption="Recently decided" decided />
            {decided.length > SHOWN && <p className="mt-2 text-soft">Showing the {SHOWN} most recently received. <Link href="/records" className={link}>Records</Link> has the rest.</p>}
          </details>
        )}
      </div>
    </Shell>
  );
}
