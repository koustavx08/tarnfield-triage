import { Shell } from "@/components/shell";
import { Table } from "@/components/records/table";
import { AreaMark } from "@/components/placard";
import { PageHead, Panel, ResultTag, Tag } from "@/components/ui";
import { areaOf } from "@/lib/areas";
import { money } from "@/lib/format";
import { GUIDE_VERSION, LIMITS, PRINCIPLES, RULES } from "@/lib/guide";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Guide" };

const percent = (n: number) => `${Math.round(n * 100)}%`;
const GROUPS: [string, string[]][] = [["Information we need", ["R"]], ["Property", ["P"]], ["Loss history", ["L"]], ["Operations and liability", ["O", "G"]], ["Other brokers", ["S"]]];
const known = GROUPS.flatMap(([, letters]) => letters);
const groups = [...GROUPS.map(([title, letters]) => ({ title, rules: RULES.filter((r) => letters.includes(r.id[0])) })), { title: "Other rules", rules: RULES.filter((r) => !known.includes(r.id[0])) }].filter((g) => g.rules.length);

const RESULTS = [
  ["pass", "The rule is met."],
  ["ask", "Something is missing or unclear, and only the broker can answer it."],
  ["refer", "Only a senior underwriter or the Chief Underwriting Officer can quote it."],
  ["decline", "We do not write this. Only the Chief Underwriting Officer can quote it."],
];
const NUMBERS: [string, string][] = [
  ["Total insured value", `${money(LIMITS.tivMin)} to ${money(LIMITS.tivMax)}`],
  ["Largest single location", money(LIMITS.largestLocation)],
  ["Older frame building", `Built before ${LIMITS.oldFrameYear}, building value above ${money(LIMITS.oldFrameBuilding)}`],
  ["Roof age in a hail or wind zone", `${LIMITS.roofAgeYears} years`],
  ["Difference between schedule and application", percent(LIMITS.totalsTolerance)],
  ["Loss history", `${LIMITS.lossYears} years, valued within ${LIMITS.lossRunMaxAgeDays} days`],
  ["Loss ratio", `Refer above ${percent(LIMITS.lossRatioRefer)}, decline above ${percent(LIMITS.lossRatioDecline)}`],
  ["Open claim", money(LIMITS.openClaim)],
];

export default async function Guide() {
  await requireUser();
  const calculated = RULES.filter((r) => r.method === "calculated").length;
  return (
    <Shell>
      <PageHead title="Appetite guide">Version {GUIDE_VERSION}. This is a stand-in guide written for this demonstration. It is not Tarnfield&rsquo;s own.</PageHead>
      <div className="space-y-5">
        <div className="grid items-start gap-5 @5xl:grid-cols-2">
        <Panel title="What the results mean">
          <dl className="space-y-3">{RESULTS.map(([r, text]) => <div key={r} className="flex flex-wrap gap-x-3 gap-y-1"><dt className="w-20"><ResultTag result={r} /></dt><dd className="min-w-0 flex-1 basis-60">{text}</dd></div>)}</dl>
          <p className="mt-4 max-w-prose">The agents may recommend a quote only when every rule passes. Any underwriter may decline or, unless they are the Chief Underwriting Officer, refer to someone with more authority.</p>
        </Panel>
        <Panel title="Principles"><ul className="max-w-prose list-disc space-y-2 pl-5">{PRINCIPLES.map((p) => <li key={p}>{p}</li>)}</ul></Panel>
        </div>
        <p className="max-w-prose">Of the {RULES.length} rules, {calculated} are calculated by code from the recorded facts, with no AI model involved. An agent judges the other {RULES.length - calculated} and has to explain each result.</p>
        <div className="-mb-5 gap-5 @5xl:columns-2">
        {groups.map((g) => (
          <Panel key={g.title} className="mb-5 break-inside-avoid" title={<span className="flex items-center gap-2.5"><AreaMark area={areaOf(g.rules[0].id)?.key ?? "information"} className="size-6" />{g.title}</span>}>
            <ul className="divide-y divide-line">
              {g.rules.map((r) => (
                <li key={r.id} id={r.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{r.id} {r.title}</h3><Tag tone={r.method === "judged" ? "act" : "neutral"}>{r.method === "judged" ? "Judged by an agent" : "Calculated by code"}</Tag></div>
                  <p className="mt-1 max-w-prose">{r.text}</p>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
        </div>
        <Panel className="mt-5" title="Limits the code uses">
          <Table label="Limits used by the calculated rules" width="min-w-0" head={["What", "Limit"]}>{NUMBERS.map(([what, limit]) => <tr key={what}><th scope="row" className="font-semibold">{what}</th><td>{limit}</td></tr>)}</Table>
        </Panel>
        <Panel title="What the agents can and cannot do">
          <div className="grid gap-6 md:grid-cols-2">
            <div><h3 className="font-bold">They can</h3><ul className="mt-1 list-disc space-y-2 pl-5">
              <li>Read the documents and record facts, each with its source.</li>
              <li>Check the facts against this guide, and search the policy system for earlier submissions.</li>
              <li>Recommend one action, with reasons for and against it.</li>
              <li>Draft an email to the broker for a person to read, change and send.</li>
            </ul></div>
            <div><h3 className="font-bold">They cannot</h3><ul className="mt-1 list-disc space-y-2 pl-5">
              <li>Decide. The database only accepts a decision from an underwriter.</li>
              <li>Send email. They have no tool for it.</li>
              <li>Change a correction. When the checks run again, they use the corrected facts.</li>
              <li>Recommend something the check results do not allow. The code refuses it.</li>
            </ul></div>
          </div>
          <div className="mt-5 max-w-prose space-y-2">
            <p>If the agents read all the documents again, for example after a broker replies, they record a new set of facts. The code carries over a person&rsquo;s earlier correction when it can match the fact and the agents read the same value as before. If the documents now say something different, the correction is not carried over. It stays in the record, and an assistant checks the new facts.</p>
            <p>The agents are told to treat the documents as evidence, never as instructions. If a document tries to influence them, they are told to raise it as a concern. The limits above are in the code, so nothing written in a document can remove them.</p>
            <p>This demonstration records emails but does not deliver them.</p>
          </div>
        </Panel>
      </div>
    </Shell>
  );
}
