import type { Metadata } from "next";
import { connection } from "next/server";
import { chooseUser } from "@/app/actions";
import { Wordmark } from "@/components/shell";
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
    <main className="min-h-dvh lg:grid lg:grid-cols-[minmax(20rem,2fr)_3fr]">
      <div className="bg-act px-6 py-8 text-white lg:sticky lg:top-0 lg:h-dvh lg:p-12">
        <Wordmark />
        <p className="mt-4 max-w-[26ch] text-xl leading-snug font-bold text-balance lg:mt-16 lg:text-[1.75rem] lg:leading-tight lg:font-black">Agents prepare each insurance submission, and an underwriter makes every decision.</p>
      </div>
      <div className="w-full max-w-2xl px-4 py-8 lg:px-12 lg:py-12">
      <h1 className="text-[1.75rem] leading-tight font-black tracking-tight">Choose who you are</h1>
      {GROUPS.map(([role, name]) => (
        <section key={role} aria-labelledby={role} className="mt-5">
          <h2 id={role} className="mb-2 text-lg font-extrabold">{name}</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-lg bg-panel">
            {people.filter((p) => p.role === role).map((p) => (
              <li key={p.id}>
                <form action={chooseUser}>
                  <input type="hidden" name="user" value={p.id} />
                  <button className="block w-full px-4 py-3 text-left -outline-offset-2 transition-colors hover:bg-act-wash">
                    <span className="font-bold text-act">{p.name}</span><span className="text-soft">, {p.title}</span>
                    <span className="block text-sm">{does(p)}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-6 text-sm text-soft">This page stands in for Tarnfield&apos;s single sign-on. All the data is made up, and everyone using this link sees and changes the same data.</p>
      </div>
    </main>
  );
}
