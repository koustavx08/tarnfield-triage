"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname();
  const on = href === "/" ? path === "/" || path.startsWith("/submissions") : path.startsWith(href);
  return <Link href={href} aria-current={on ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-md px-1.5 pt-1 text-[13px] font-bold whitespace-nowrap transition-colors sm:px-2.5 sm:text-sm lg:text-[15px] ${on ? "bg-white text-act" : "text-on-act hover:bg-act-dark hover:text-white"}`}>{children}</Link>;
}
