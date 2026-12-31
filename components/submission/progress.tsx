"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Sign } from "@/components/placard";
import { Notice } from "@/components/ui";

type Step = { id: number; agent: string; kind: string; summary: string };
type Status = { run: { status: "running" | "done" | "failed"; stage: string; stalled: boolean } | null; steps: Step[] };
const AGENTS = [
  { name: "Reader", stage: "read", job: "Records each fact with its source" },
  { name: "Checker", stage: "check", job: "Checks the facts against the appetite guide" },
  { name: "Analyst", stage: "recommend", job: "Prepares the recommendation" },
];

const StepMark = ({ state }: { state: string }) => (
  <span aria-hidden className={`mt-px inline-flex size-6 items-center justify-center rounded-full ${state === "Done" ? "bg-act text-white" : state === "Working" ? "border-2 border-act" : "border-2 border-line-strong"}`}>
    {state === "Done" ? <Sign result="pass" /> : state === "Working" && <span className="size-2.5 animate-pulse rounded-full bg-act" />}
  </span>
);

/** Follows a run until it ends, then loads the results. */
export function Progress({ id, recheck }: { id: string; recheck: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [problem, setProblem] = useState("");
  const stalls = useRef(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, ended = false, busy = false;
    const poll = async () => {
      if (ended || busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch(`/api/submissions/${id}/status`, { cache: "no-store" });
        if (res.status === 401) { ended = true; setProblem("You have been signed out. Sign in again to follow the agents."); return; }
        if (!res.ok) throw new Error();
        const next: Status = await res.json();
        if (ended) return;
        setStatus(next);
        setProblem("");
        if (next.run?.status !== "running") { ended = true; router.refresh(); return; }
        stalls.current = next.run.stalled ? stalls.current + 1 : 0;
        // A new run looks stalled until its worker starts, so wait for a second look before asking for another.
        if (stalls.current === 2) await fetch(`/api/submissions/${id}/advance`, { method: "POST" }).catch(() => { stalls.current = 0; });
      } catch { if (!ended) setProblem("We cannot reach the server. Trying again."); } finally {
        busy = false;
        if (!ended) timer = setTimeout(poll, 2000);
      }
    };
    const back = () => { if (!document.hidden) { clearTimeout(timer); void poll(); } };
    document.addEventListener("visibilitychange", back);
    void poll();
    return () => { ended = true; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [id, router]);

  const steps = status?.steps ?? [], stage = status?.run?.stage ?? (recheck ? "check" : "read");
  const now = AGENTS.findIndex((a) => a.stage === stage);
  return (
    <div className="space-y-4">
      <p role="status" className="text-soft">{steps.at(-1) ? `${steps.at(-1)!.agent}: ${steps.at(-1)!.summary}` : "Waiting for the first step."}</p>
      <ol className="space-y-3">
        {AGENTS.map((a, i) => {
          const mine = steps.filter((s) => s.agent === a.name), skipped = recheck && i === 0;
          const state = skipped ? "Not needed" : i < now || status?.run?.status === "done" ? "Done" : i === now ? "Working" : "Waiting";
          return (
            <li key={a.name} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3"><StepMark state={state} /><div>
              <p><b>{a.name}</b> <span className={state === "Working" ? "font-semibold text-act" : "text-soft"}>{state}</span></p>
              <p className="text-sm text-soft">{skipped ? "Your corrected facts are used" : a.job}</p>
              {mine.length > 0 && <ul className="mt-1 text-sm">{mine.slice(state === "Working" ? -6 : -1).map((s) => <li key={s.id}>{s.summary}</li>)}</ul>}
            </div></li>
          );
        })}
      </ol>
      {problem && <Notice tone="ask">{problem}</Notice>}
      <p className="text-sm text-soft">This usually takes a few minutes. You can leave this page and come back.</p>
    </div>
  );
}
