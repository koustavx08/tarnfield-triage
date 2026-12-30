// Stand-ins for the client's systems and data services. Each has one small function,
// so the real service can replace it without touching the agents.
import { q } from "./db";

export type Hazard = { zip: string; wind: "none" | "tier 1 coastal"; hail: boolean; flood: "low" | "moderate" | "high" | "unknown"; source: string };
const HAZARDS: Record<string, Partial<Hazard>> = {
  "77550": { wind: "tier 1 coastal", flood: "high" }, "77802": { hail: true }, "64111": { hail: true }, "64114": { hail: true }, "66202": { hail: true },
  "64801": { hail: true }, "64836": { hail: true }, "58103": { hail: true, flood: "moderate" }, "56560": { hail: true, flood: "moderate" },
};
const KNOWN = ["45402", "45424", "47374", "28602", "28613", "93706", "93725", "43612", "83706", "83704", ...Object.keys(HAZARDS)];

export function lookUpHazard(zip: string): Hazard {
  const z = zip.slice(0, 5);
  return { zip: z, wind: "none", hail: false, flood: KNOWN.includes(z) ? "low" : "unknown", source: "Hazard lookup (stand-in)", ...HAZARDS[z] };
}

export type Account = { ref: string; insured: string; tax_id: string | null; broker: string; submitted_on: Date | string; status: string };
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["inc", "llc", "company", "corp", "the", "group", "ltd"].includes(w));

export async function searchPolicySystem(name: string, taxId: string | null): Promise<Account[]> {
  const all = await q<Account>("select * from policy_accounts order by submitted_on desc");
  const want = words(name);
  return all.filter((a) => (taxId && a.tax_id === taxId) || (want.length > 0 && words(a.insured).filter((w) => want.includes(w)).length >= Math.min(2, want.length))).slice(0, 10);
}
