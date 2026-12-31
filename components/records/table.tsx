import type { ReactNode } from "react";

/** A real table that scrolls sideways on small screens and can be scrolled with the keyboard. */
export const Table = ({ label, head, children, width = "min-w-[44rem]" }: { label: string; head: ReactNode[]; children: ReactNode; width?: string }) => (
  <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto [scrollbar-width:thin] print:overflow-visible">
    <table className={`w-full border-collapse text-left align-top ${width} print:min-w-0`}>
      <caption className="sr-only">{label}</caption>
      <thead><tr className="border-b border-line text-sm text-soft">{head.map((h, i) => <th key={i} scope="col" className="py-2 pr-4 align-bottom font-bold">{h}</th>)}</tr></thead>
      <tbody className="[&>tr]:border-b [&>tr]:border-line [&>tr]:break-inside-avoid [&>tr:last-child]:border-0 [&_td]:py-2.5 [&_td]:pr-4 [&_td]:align-top [&_th]:py-2.5 [&_th]:pr-4 [&_th]:text-left [&_th]:align-top">{children}</tbody>
    </table>
  </div>
);
