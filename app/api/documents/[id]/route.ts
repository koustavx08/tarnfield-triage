import { one } from "@/lib/db";
import { currentUser } from "@/lib/session";

const TYPES = { pdf: "application/pdf", sheet: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", email: "text/plain; charset=utf-8" };

/** The original file, exactly as received. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response("Sign in first.", { status: 401 });
  const d = await one<{ name: string; kind: keyof typeof TYPES; bytes: Uint8Array; sha256: string }>("select name, kind, bytes, sha256 from documents where id=$1", [(await params).id]);
  if (!d) return new Response("Not found.", { status: 404 });
  return new Response(new Uint8Array(d.bytes), { headers: { "content-type": TYPES[d.kind], "content-disposition": `${d.kind === "pdf" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(d.name)}`, etag: `"${d.sha256}"`, "cache-control": "private, max-age=3600" } });
}
