import type { Metadata } from "next";
import Link from "next/link";
import { OwnSubmission } from "@/components/send/own";
import { Samples } from "@/components/send/samples";
import { Shell } from "@/components/shell";
import { Notice, PageHead, Panel } from "@/components/ui";
import { samples } from "@/lib/seed";
import { requireUser } from "@/lib/session";
import { listSubmissions } from "@/lib/submissions";

export const metadata: Metadata = { title: "Send a submission" };
export const maxDuration = 300; // the agents keep running after this page's actions reply

const FIRST = "larkspur-medical";
const ABOUT: Record<string, string> = {
  "larkspur-medical": "Owns two medical office buildings in Boise, Idaho.",
  "harrow-creek": "Distributes cardboard boxes from Dayton, Ohio.",
  bellweather: "Wholesale furniture distributor in Hickory, North Carolina.",
  "pelican-bay": "Runs two hotels in Texas.",
  northgate: "Runs two refrigerated warehouses near Fargo, North Dakota.",
  "summit-seasonal": "Supplies holiday and seasonal goods to shops in the Midwest.",
  "midtown-retail": "Owns three shopping centers in the Kansas City area.",
  "alder-valley": "Makes snack foods in Fresno, California.",
  "kestrel-auto": "Makes stamped metal brackets for cars in Toledo, Ohio.",
};

export default async function Send() {
  const person = await requireUser();
  if (person.role === "compliance") return (
    <Shell>
      <PageHead title="Send a submission">Compliance can read submissions but not send them in. Go to the <Link href="/" className="font-semibold text-act underline underline-offset-2">work queue</Link> to see what has arrived.</PageHead>
    </Shell>
  );
  const received = new Set((await listSubmissions()).map((s) => s.sample_key));
  const rows = samples()
    .sort((a, b) => Number(b.key === FIRST) - Number(a.key === FIRST))
    .map(({ key, insured, broker, files }) => ({ key, insured, broker, files, about: ABOUT[key] ?? "", received: received.has(key) }));
  return (
    <Shell>
      <PageHead title="Send a submission">This page stands in for the shared inbox that brokers email. When you send one, the agents start reading it straight away.</PageHead>
      <div className="space-y-6">
        <Panel title="Send a sample">
          <p className="mb-4 text-soft">These are made up. Sending one that was already received creates a second copy.</p>
          <Samples samples={rows} />
        </Panel>
        <Panel title="Send your own files">
          <div className="mb-4"><Notice tone="ask" title="Do not upload real customer data">Everyone using this link can open what you send, and the agents will read it. The free AI services behind this demonstration may keep it and train on it.</Notice></div>
          <OwnSubmission />
        </Panel>
      </div>
    </Shell>
  );
}
