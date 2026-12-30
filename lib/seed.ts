import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { databaseUrl, one, q, schema } from "./db";
import { createSubmission, type Upload } from "./submissions";

export type SampleInfo = { key: string; broker: string; contact: string; email: string; insured: string; subject: string; body: string; files: string[] };
const dir = () => join(process.cwd(), "samples");
export const samples = (): SampleInfo[] => readdirSync(dir(), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => JSON.parse(readFileSync(join(dir(), d.name, "submission.json"), "utf8")));
export const loadFiles = (key: string, files: string[], sub = ""): Upload[] => files.map((name) => ({ name, bytes: new Uint8Array(readFileSync(join(dir(), key, sub, name))) }));
export function sampleReply(key: string | null): { body: string; files: Upload[] } | null {
  try { const r = JSON.parse(readFileSync(join(dir(), key ?? "", "reply", "reply.json"), "utf8")); return { body: r.body, files: loadFiles(key!, r.files, "reply") }; } catch { return null; }
}

const USERS = [
  ["maya", "Maya Torres", "Underwriting assistant", "assistant", 0, false, false],
  ["owen", "Owen Blake", "Underwriting assistant", "assistant", 0, false, false],
  ["priya", "Priya Nair", "Underwriter", "underwriter", 30e6, false, false],
  ["james", "James Whitlock", "Senior underwriter", "underwriter", 75e6, true, false],
  ["helen", "Helen Marsh", "Chief Underwriting Officer", "underwriter", 150e6, true, true],
  ["robert", "Robert Adeyemi", "Compliance lead", "compliance", 0, false, false],
] as const;
// Hours each sample has already been waiting. Larkspur is kept back so it can arrive live.
const WAITING: Record<string, number> = { "harrow-creek": 27, bellweather: 25, "pelican-bay": 22, northgate: 20, "summit-seasonal": 6, "midtown-retail": 5, "alder-valley": 3, "kestrel-auto": 1 };

export async function seed() {
  for (const u of USERS) await q("insert into users (id,name,title,role,authority,senior,chief) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing", [...u]);
  await q(`insert into policy_accounts (ref,insured,tax_id,broker,submitted_on,status) values
    ('PS-20418','Midtown Retail Partners LLC','48-5550173','Beacon Street Brokers',current_date - 18,'Submission received, not yet quoted'),
    ('PS-18807','Harrow Creek Farms LLC','31-5550990','Lakeline Risk Partners',current_date - 400,'Declined, crop risk'),
    ('PS-19950','Summit Roofing Supply Co','43-5550777','Ozark Agency',current_date - 150,'Policy in force') on conflict do nothing`);
  if (await one("select 1 from submissions limit 1")) return;
  for (const s of samples()) if (s.key in WAITING) await createSubmission({ ...s, sampleKey: s.key, files: loadFiles(s.key, s.files), receivedAt: new Date(Date.now() - WAITING[s.key] * 3600_000) });
}
export async function setup() {
  // Hosted databases get their tables from "npm run setup". The embedded one creates them when it opens.
  if (databaseUrl()) for (const s of splitSql(schema())) await q(s);
  await seed();
}
export const splitSql = (sql: string) => sql.replace(/^\s*--.*$/gm, "").split(/;\s*$/m).map((s) => s.trim()).filter(Boolean);

const store = globalThis as unknown as { __ready?: Promise<void> };
/** The embedded database fills itself with samples the first time it is used. */
export const ready = () => (store.__ready ??= (databaseUrl() ? Promise.resolve() : seed()).catch((e) => { store.__ready = undefined; throw e; }));
