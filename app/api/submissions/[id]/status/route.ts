import { one, q } from "@/lib/db";
import { currentUser } from "@/lib/session";

/** What the agents are doing now. Pages poll this while a run is active. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  const run = await one("select r.id, r.status, r.stage, r.error, r.started_at, (r.status='running' and coalesce(r.lease_until, r.started_at + interval '20 seconds') < now()) stalled from submissions s join runs r on r.id=s.current_run where s.id=$1", [id]);
  if (!run) return Response.json({ run: null, steps: [] });
  const steps = await q("select id::int id, agent, kind, summary, at from steps where run_id=$1 order by id", [run.id]);
  return Response.json({ run, steps }, { headers: { "cache-control": "no-store" } });
}
