"use server";
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { advance } from "@/lib/agents/pipeline";
import type { Person } from "@/lib/checks";
import { loadFiles, sampleReply, samples } from "@/lib/seed";
import { currentUser, signIn, signOut } from "@/lib/session";
import * as work from "@/lib/submissions";

export type Result = { ok: true } | { ok: false; error: string };

/** Every action checks who is asking, then turns known problems into plain messages. */
async function as(fn: (p: Person) => Promise<unknown>): Promise<Result> {
  const p = await currentUser();
  if (!p) return { ok: false, error: "You have been signed out. Sign in again." };
  try { await fn(p); } catch (e) {
    if (e instanceof work.Refused) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong and nothing was saved. Try again." };
  }
  refresh();
  return { ok: true };
}
const begin = (runId: string) => after(() => advance(runId));

export async function chooseUser(form: FormData) { await signIn(String(form.get("user"))); redirect("/"); }
export async function leave() { await signOut(); redirect("/sign-in"); }

export const startAgents = async (id: string, kind: "full" | "recheck") => as(async (p) => begin(await work.runAgents(id, p, kind)));
export const saveCorrection = async (id: string, c: { factId: string; field: string; value: string; reason: string }) => as((p) => work.correctFact(id, p, c));
export const emailBroker = async (id: string, subject: string, body: string) => as((p) => work.askBroker(id, p, subject, body));
export const passToUnderwriter = async (id: string, confirmed: boolean) => as((p) => work.sendToUnderwriter(id, p, confirmed));
export const sendBack = async (id: string, note: string) => as((p) => work.returnToAssistant(id, p, note));
export const recordDecision = async (id: string, d: work.DecisionInput) => as((p) => work.decide(id, p, d));

async function uploads(form: FormData): Promise<work.Upload[]> {
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  return Promise.all(files.map(async (f) => ({ name: f.name.slice(0, 120), bytes: new Uint8Array(await f.arrayBuffer()) })));
}
/** Form fields: body, files[]. */
export const addBrokerReply = async (id: string, form: FormData) => as(async (p) => begin(await work.brokerReplied(id, String(form.get("body") ?? ""), await uploads(form), p.name)));
/** Uses the prepared reply that comes with a sample. */
export const addSampleReply = async (id: string) => as(async (p) => {
  const s = await work.getSubmission(id);
  const r = sampleReply(s?.submission.sample_key ?? null);
  if (!r) throw new work.Refused("There is no prepared reply for this sample.");
  begin(await work.brokerReplied(id, r.body, r.files, p.name));
});

async function arrive(make: () => Promise<string>, p: Person) {
  if (p.role === "compliance") throw new work.Refused("Compliance can view submissions but not send them in.");
  const id = await make();
  begin(await work.runAgents(id, p, "full").catch((e) => { throw e instanceof work.Refused ? new work.Refused(`The submission was received, but the agents could not start. ${e.message}`) : e; }));
  return id;
}
async function send(make: () => Promise<string>): Promise<Result> {
  let id = "";
  const r = await as(async (p) => { id = await arrive(make, p); });
  if (!r.ok) return r;
  revalidatePath("/");
  redirect(`/submissions/${id}`);
}
/** Sends in one of the samples as a broker would, then opens it. */
export async function sendSample(key: string): Promise<Result> {
  return send(async () => {
    const s = samples().find((x) => x.key === key);
    if (!s) throw new work.Refused("That sample does not exist.");
    return work.createSubmission({ ...s, sampleKey: s.key, files: loadFiles(s.key, s.files) });
  });
}
/** Form fields: insured, broker, contact, email, body, files[]. */
export async function sendOwn(form: FormData): Promise<Result> {
  const get = (k: string, name: string) => { const v = String(form.get(k) ?? "").trim().slice(0, k === "body" ? 10_000 : 160); if (!v) throw new work.Refused(`Fill in ${name}.`); return v; };
  return send(async () => {
    const files = await uploads(form);
    if (!files.length) throw new work.Refused("Attach at least one file.");
    const insured = get("insured", "the insured's name"), email = get("email", "the broker's email");
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new work.Refused("Enter a full email address.");
    return work.createSubmission({ insured, broker: get("broker", "the brokerage"), contact: get("contact", "the broker's name"), email, subject: `New submission: ${insured}`, body: get("body", "the covering email"), files });
  });
}
