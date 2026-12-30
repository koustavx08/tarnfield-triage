import Link from "next/link";
import type { ReactNode } from "react";
import { leave } from "@/app/actions";
import { requireUser } from "@/lib/session";
import { NavLink } from "./nav-link";

/** The frame around every signed-in page. */
export async function Shell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const p = await requireUser();
  const links = [["/", "Work"], ...(p.role === "compliance" ? [] : [["/send", "Send a submission"]]), ["/records", "Records"], ["/overview", "Overview"], ["/guide", "Guide"]];
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-panel focus:p-3">Skip to content</a>
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2">
          <Link href="/" className="text-lg font-extrabold tracking-tight text-act">Tarnfield Triage</Link>
          <nav aria-label="Main" className="order-last flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">{links.map(([href, name]) => <NavLink key={href} href={href}>{name}</NavLink>)}</nav>
          <form action={leave} className="ml-auto flex items-center gap-3 text-sm"><span className="text-right leading-tight"><b className="block">{p.name}</b><span className="text-soft">{p.title}</span></span><button className="min-h-10 font-semibold text-act hover:underline">Switch person</button></form>
        </div>
      </header>
      <main id="main" className={`mx-auto w-full px-4 py-6 ${wide ? "max-w-[1500px]" : "max-w-6xl"}`}>{children}</main>
    </>
  );
}
