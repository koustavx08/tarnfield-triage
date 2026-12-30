"use client";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import type { Result } from "@/app/actions";

export function useSend() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const send = (call: () => Promise<Result>) => start(async () => {
    setError("");
    try {
      const r = await call();
      if (r && !r.ok) setError(r.error);
    } catch (e) {
      unstable_rethrow(e);
      setError("We could not reach the server. Check the work queue before you send it again.");
    }
  });
  return { pending, error, setError, send };
}
