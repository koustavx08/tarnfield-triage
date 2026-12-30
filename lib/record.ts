import { createHash } from "node:crypto";
import { type Db, json, q, tx } from "./db";

export type ActorKind = "person" | "agent" | "system" | "broker";
export type Event = {
  submission_id: string; seq: number; at: Date | string; actor_kind: ActorKind; actor: string;
  type: string; text: string; detail: unknown; prev_hash: string; hash: string;
};

// Same bytes for the same content, whatever order the database returns keys in.
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

export function hashEvent(e: Omit<Event, "hash">): string {
  const at = new Date(e.at).toISOString();
  return createHash("sha256").update(stable([e.submission_id, e.seq, at, e.actor_kind, e.actor, e.type, e.text, e.detail, e.prev_hash])).digest("hex");
}

export type NewEvent = { actorKind: ActorKind; actor: string; type: string; text: string; detail?: unknown };

/** Adds an entry to a submission's permanent record, inside the caller's transaction. */
export async function append(db: Db, submissionId: string, e: NewEvent) {
  await db.query("select pg_advisory_xact_lock(hashtext($1))", [submissionId]);
  const last = (await db.query<Event>("select seq, hash from events where submission_id=$1 order by seq desc limit 1", [submissionId])).rows[0];
  const body = {
    submission_id: submissionId, seq: (last?.seq ?? 0) + 1, at: new Date().toISOString(), actor_kind: e.actorKind, actor: e.actor,
    type: e.type, text: e.text, detail: JSON.parse(json(e.detail ?? {})), prev_hash: last?.hash ?? "start",
  };
  await db.query(
    "insert into events (submission_id,seq,at,actor_kind,actor,type,text,detail,prev_hash,hash) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    [body.submission_id, body.seq, body.at, body.actor_kind, body.actor, body.type, body.text, json(body.detail), body.prev_hash, hashEvent(body)],
  );
}
export const log = (submissionId: string, e: NewEvent) => tx((db) => append(db, submissionId, e));

export const events = (submissionId: string) => q<Event>("select * from events where submission_id=$1 order by seq", [submissionId]);

/** Recalculates every hash. Returns the first entry that does not match, if any. */
export function verify(list: Event[]): { ok: boolean; brokenAt?: number } {
  let prev = "start";
  for (const [i, e] of list.entries()) {
    if (e.seq !== i + 1 || e.prev_hash !== prev || hashEvent(e) !== e.hash) return { ok: false, brokenAt: i + 1 };
    prev = e.hash;
  }
  return { ok: true };
}
