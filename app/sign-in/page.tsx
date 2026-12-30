import type { Metadata } from "next";
import { connection } from "next/server";
import { chooseUser } from "@/app/actions";
import type { Person } from "@/lib/checks";
import { q } from "@/lib/db";
import { money } from "@/lib/format";
import { ready } from "@/lib/seed";

export const metadata: Metadata = { title: "Choose who you are" };

const GROUPS: [Person["role"], string][] = [["assistant", "Underwriting assistants"], ["underwriter", "Underwriters"], ["compliance", "Compliance"]];
function does(p: Person) {
  if (p.role === "assistant") return "Checks the facts, emails brokers and passes submissions to an underwriter.";
  if (p.role === "compliance") return "Reads every submission and its record. Cannot change anything.";
  return `${p.chief ? "Decides anything referred by the other underwriters" : p.senior ? "Decides submissions, including those a check refers" : "Decides submissions, or refers them"}. Authority up to ${money(p.authority)}.`;
}

export default async function SignIn() {
  await connection();
  await ready();
  const people = await q<Person>("select * from users order by authority, name");
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <p className="text-lg font-extrabold tracking-tight text-act">Tarnfield Triage</p>
      <p className="mt-1">Agents prepare each insurance submission, and an underwriter makes every decision.</p>
      <h1 className="mt-8 text-2xl font-bold tracking-tight">Choose who you are</h1>
      {GROUPS.map(([role, name]) => (
        <section key={role} aria-labelledby={role} className="mt-5">
          <h2 id={role} className="mb-2 font-bold">{name}</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {people.filter((p) => p.role === role).map((p) => (
              <li key={p.id}>
                <form action={chooseUser}>
                  <input type="hidden" name="user" value={p.id} />
                  <button className="block w-full px-4 py-3 text-left -outline-offset-2 hover:bg-act-wash">
                    <span className="font-semibold text-act">{p.name}</span><span className="text-soft">, {p.title}</span>
                    <span className="block text-sm">{does(p)}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-6 text-sm text-soft">This page stands in for Tarnfield&apos;s single sign-on. All the data is made up, and everyone using this link sees and changes the same data.</p>
    </main>
  );
}
