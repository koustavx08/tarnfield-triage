"use client";
import type { ReactNode } from "react";
import { useDesk } from "./workspace";

/** A value that shows where it came from. */
export function SourceButton({ factId, title, children }: { factId: string; title: string; children: ReactNode }) {
  const { factId: current, show } = useDesk();
  const on = current === factId;
  return <button type="button" title={title} aria-current={on || undefined} onClick={() => show(factId)} className={`rounded text-left font-semibold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-act ${on ? "bg-mark" : ""}`}>{children}<span className="sr-only">, show the source</span></button>;
}

/** Lets the mouse open the source from any cell. The keyboard uses the button in the first cell. */
export function SourceRow({ factId, children }: { factId: string; children: ReactNode }) {
  const { factId: current, show } = useDesk();
  return <tr onClick={(e) => { if (!(e.target as Element).closest("button")) show(factId); }} className={`cursor-pointer border-t border-line align-top hover:bg-wash ${current === factId ? "bg-act-wash" : ""}`}>{children}</tr>;
}

/** Goes to something on this page, opening the section it is in. */
export function jumpTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const details = el.closest("details");
  if (details) details.open = true;
  el.scrollIntoView({ block: "center" });
  el.focus({ preventScroll: true });
}

/** A small link to the fact, check or issue behind a statement. */
export function Ref({ target, factId, children }: { target?: string; factId?: string; children: ReactNode }) {
  const { show } = useDesk();
  const go = () => (factId ? show(factId) : jumpTo(target!));
  return <button type="button" onClick={go} className="min-h-6 rounded bg-act-wash px-2 pt-0.5 text-[13px] font-bold text-act transition-colors hover:bg-act hover:text-white">{children}</button>;
}
