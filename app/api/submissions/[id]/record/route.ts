import { getRecord } from "@/components/records/data";
import { currentUser } from "@/lib/session";

/** The complete record of one submission, as a file. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const person = await currentUser();
  if (!person) return Response.json({ error: "Sign in first." }, { status: 401 });
  const record = await getRecord((await params).id);
  if (!record) return Response.json({ error: "Not found." }, { status: 404 });
  const { loaded_at, ...rest } = record;
  return new Response(JSON.stringify({ downloaded_at: loaded_at, downloaded_by: person.name, ...rest }, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${record.submission.id}-record.json"`, "cache-control": "no-store" },
  });
}
