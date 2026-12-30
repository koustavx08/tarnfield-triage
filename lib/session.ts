import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Person } from "./checks";
import { one } from "./db";
import { ready } from "./seed";

const COOKIE = "tarnfield_person";
function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not set");
  return s ?? "local-development";
}
const sign = (id: string) => createHmac("sha256", secret()).update(id).digest("base64url");

/** Stand-in for single sign-on: the person picks who they are, and the choice is signed so it cannot be edited. */
export async function signIn(id: string) {
  await ready();
  if (!(await one("select 1 from users where id=$1", [id]))) throw new Error("That person does not exist.");
  (await cookies()).set(COOKIE, `${id}.${sign(id)}`, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 14 });
}
export const signOut = async () => (await cookies()).delete(COOKIE);

export async function currentUser(): Promise<Person | null> {
  const raw = (await cookies()).get(COOKIE)?.value ?? "";
  const at = raw.lastIndexOf(".");
  if (at < 1) return null;
  const id = raw.slice(0, at), given = Buffer.from(raw.slice(at + 1)), want = Buffer.from(sign(id));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  await ready();
  return (await one<Person>("select * from users where id=$1", [id])) ?? null;
}
/** For pages: sends anyone who has not signed in to the sign-in page. */
export async function requireUser(): Promise<Person> {
  return (await currentUser()) ?? redirect("/sign-in");
}
