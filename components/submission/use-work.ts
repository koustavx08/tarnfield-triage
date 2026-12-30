"use client";
import { useState, useTransition } from "react";
import type { Result } from "@/app/actions";

/** Runs one action at a time and keeps its error, so it can be shown beside the button. */
export function useWork() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const run = (action: () => Promise<Result>, done?: () => void) => start(async () => {
    setError("");
    const r = await action().catch(() => ({ ok: false as const, error: "We could not reach the server. Reload the page to see whether this was saved." }));
    if (r.ok) done?.(); else setError(r.error);
  });
  return { pending, error, setError, run };
}
