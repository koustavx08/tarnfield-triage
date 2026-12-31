import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-[1.75rem] leading-tight font-black tracking-tight">We could not find that page</h1>
      <p className="mt-2">The link may be wrong, or the submission may not exist.</p>
      <Link href="/" className={`${buttonClass("main")} mt-5`}>Go to the work queue</Link>
    </main>
  );
}
