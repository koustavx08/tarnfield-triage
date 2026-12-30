"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname();
  const on = href === "/" ? path === "/" || path.startsWith("/submissions") : path.startsWith(href);
  return <Link href={href} aria-current={on ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-md px-3 font-semibold whitespace-nowrap ${on ? "bg-act-wash text-act" : "text-soft hover:bg-wash hover:text-ink"}`}>{children}</Link>;
}
