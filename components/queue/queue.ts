import type { Person } from "@/lib/checks";
import { since } from "@/lib/format";
import { isFor, type QueueItem } from "@/lib/submissions";

const DAY = 86_400_000;
const SUGGEST: Record<string, string> = { quote: "agents suggest quoting", decline: "agents suggest declining", refer: "agents suggest referring", ask: "agents suggest asking the broker" };
const READING: Record<string, string> = { read: "Agents are reading", check: "Agents are checking the guide", recommend: "Agents are writing their recommendation" };

export const isDecided = (s: QueueItem) => s.status === "quoted" || s.status === "declined";
export const isRunning = (s: QueueItem) => s.status === "reading" && s.run_status === "running";
export const isLate = (s: QueueItem) => !isDecided(s) && !s.first_response_at && Date.now() - +new Date(s.received_at) > DAY;
export const waited = (s: QueueItem) => since(s.received_at, isDecided(s) ? s.first_response_at ?? undefined : undefined);

/** Late first responses, then the soonest start, then the longest wait. Work that is with the broker goes last. */
export function byUrgency(a: QueueItem, b: QueueItem) {
  return Number(a.status === "broker") - Number(b.status === "broker")
    || Number(isLate(b)) - Number(isLate(a))
    || (a.effective_date ?? "9999").localeCompare(b.effective_date ?? "9999")
    || +new Date(a.received_at) - +new Date(b.received_at);
}

export function nextStep(s: QueueItem, p: Person): { text: string; detail?: string } {
  const suggestion = s.action ? SUGGEST[s.action] : null;
  const mine = isFor(p, s);
  switch (s.status) {
    case "reading":
      if (!s.run_status) return { text: "Not started" };
      if (s.stalled || s.run_status === "failed") return { text: p.role === "compliance" ? "Agents stopped" : "Agents stopped. Open to try again" };
      return { text: READING[s.run_stage ?? "read"] };
    case "check":
      return { text: s.action === "ask" ? "Check facts, then email the broker" : "Check facts, then send to an underwriter" };
    case "broker":
      return { text: "Waiting on broker" };
    case "underwriter":
      if (!mine) return { text: `With ${s.assigned_name} to decide`, detail: suggestion ? `The ${suggestion}` : undefined };
      return { text: suggestion ? `Decide: ${suggestion}` : "Decide", detail: s.assigned_to === p.id ? undefined : `Assigned to ${s.assigned_name}` };
    case "referred":
      return { text: `Referred to ${s.assigned_to === p.id ? "you" : s.assigned_name} by ${s.decided_by}`, detail: suggestion ? `${mine ? "Decide: " : "The "}${suggestion}` : undefined };
    default:
      return { text: `${s.status === "quoted" ? "Quoted" : "Declined"} by ${s.decided_by}`, detail: s.differed ? "Different from what the agents suggested" : undefined };
  }
}
