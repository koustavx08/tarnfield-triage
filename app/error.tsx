"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Button, buttonClass } from "@/components/ui";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-[1.75rem] leading-tight font-black tracking-tight">This page did not load</h1>
      <p className="mt-2" role="alert">Something went wrong on our side. Try again, or go back to the work queue.</p>
      <div className="mt-5 flex flex-wrap gap-3"><Button look="main" onClick={() => retry()}>Try again</Button><Link href="/" className={buttonClass()}>Go to the work queue</Link></div>
    </main>
  );
}
