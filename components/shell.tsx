import Link from "next/link";
import type { ReactNode } from "react";
import { leave } from "@/app/actions";
import { requireUser } from "@/lib/session";
import { NavLink } from "./nav-link";

/** The blue frame: a menu down the side, or across the top on a small screen. */
export const frame = "on-act bg-act text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-52 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:p-3 lg:pt-6";
export const Wordmark = () => (
  <span className="flex items-center gap-2.5 text-lg leading-[1.1] font-black tracking-tight">
    <svg viewBox="0 0 100 100" aria-hidden className="size-7 shrink-0 fill-current"><path d="M50 2 71 23 50 44 29 23ZM77 29 98 50 77 71 56 50ZM23 29 44 50 23 71 2 50ZM50 56 71 77 50 98 29 77Z" /></svg>
    <span>Tarnfield <span className="lg:block">Triage</span></span>
  </span>
);

/** The frame around every signed-in page. */
export async function Shell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const p = await requireUser();
  const links = [["/", "Work"], ...(p.role === "compliance" ? [] : [["/send", "Send a submission"]]), ["/records", "Records"], ["/overview", "Overview"], ["/guide", "Guide"]];
  return (
    <div className="lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-panel focus:p-3">Skip to content</a>
      <header className={frame}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 px-4 pt-2 lg:contents">
          <Link href="/" className="rounded lg:mx-2 lg:mb-6"><Wordmark /></Link>
          <form action={leave} className="flex w-full items-center justify-between gap-3 text-sm sm:w-auto lg:order-last lg:mx-2 lg:mt-auto lg:block lg:pt-6"><span className="leading-tight sm:text-right lg:block lg:text-left"><b className="sm:block">{p.name}</b> <span className="text-on-act">{p.title}</span></span><button className="min-h-10 rounded font-bold whitespace-nowrap underline decoration-on-act/60 underline-offset-4 hover:decoration-white">Switch person</button></form>
          <nav aria-label="Main" className="-mx-4 flex w-screen justify-between overflow-x-auto px-1 py-1.5 [scrollbar-width:none] sm:justify-start sm:gap-1 sm:px-2 lg:mx-0 lg:w-auto lg:flex-col lg:gap-1 lg:overflow-visible lg:p-0">{links.map(([href, name]) => <NavLink key={href} href={href}>{name}</NavLink>)}</nav>
        </div>
      </header>
      <main id="main" className="min-w-0 flex-1 px-4 py-6 lg:px-8 print:p-0"><div className={`@container mx-auto w-full ${wide ? "max-w-[1500px]" : "max-w-6xl"}`}>{children}</div></main>
    </div>
  );
}
