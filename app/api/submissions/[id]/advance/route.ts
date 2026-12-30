import { after } from "next/server";
import { advance } from "@/lib/agents/pipeline";
import { one } from "@/lib/db";
import { currentUser } from "@/lib/session";

export const maxDuration = 300;

/** Picks up a run that stopped part way. Harmless if the run is healthy, because only one worker can hold it. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await currentUser();
  if (!p || p.role === "compliance") return Response.json({ error: "Not allowed." }, { status: 403 });
  const run = await one<{ id: string }>("select r.id from submissions s join runs r on r.id=s.current_run where s.id=$1 and r.status='running'", [(await params).id]);
  if (run) after(() => advance(run.id));
  return Response.json({ ok: true }, { status: 202 });
}
