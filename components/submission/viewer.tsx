"use client";
import dynamic from "next/dynamic";
import { type KeyboardEvent, useEffect, useRef } from "react";
import type { Page } from "@/lib/documents";
import { cellAt, columnName, findQuote, readRange } from "./highlight";

export type ViewerDoc = { id: string; name: string; kind: "email" | "pdf" | "sheet"; pages: Page[] };
/** What to show. `n` goes up with every request, so asking for the same place twice scrolls back to it. */
export type Shown = { docId: string; locator: string; quote: string; n: number };

const Pdf = dynamic(() => import("./pdf"), { ssr: false, loading: () => <p className="text-soft">Opening the document…</p> });

/** Scrolls the viewer, and only the viewer, to a highlight. */
export function reveal(el: Element | null | undefined) {
  const box = el?.closest("[data-scroll]");
  if (!el || !box) return;
  const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
  box.scrollBy({ top: a.top - b.top - b.height / 3, left: a.left - b.left - 60 });
}

export function Viewer({ docs, shown, onChoose }: { docs: ViewerDoc[]; shown: Shown; onChoose: (id: string) => void }) {
  const doc = docs.find((d) => d.id === shown.docId);
  if (!doc) return <p className="p-4 text-soft">There are no documents.</p>;
  const arrows = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = (docs.indexOf(doc) + step + docs.length) % docs.length;
    onChoose(docs[i].id);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };
  return (
    <div className="flex h-full flex-col">
      <div role="tablist" aria-label="Documents" onKeyDown={arrows} className="flex flex-wrap gap-1 border-b border-line p-2">
        {docs.map((d) => <button key={d.id} type="button" role="tab" id={`tab-${d.id}`} aria-selected={d === doc} aria-controls="document" tabIndex={d === doc ? 0 : -1} onClick={() => onChoose(d.id)} className={`min-h-9 rounded-md px-3 text-left text-sm font-semibold ${d === doc ? "bg-act-wash text-act" : "text-soft hover:bg-wash hover:text-ink"}`}>{d.name}</button>)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line px-4 py-2 text-sm">
        <p className="text-soft">{shown.quote ? <>Source: <b className="text-ink">{shown.locator}</b></> : "Choose a fact to see where it came from."}</p>
        <a href={`/api/documents/${doc.id}`} download={doc.kind === "email" ? `${doc.name}.txt` : doc.name} className="font-semibold text-act underline">Download the original</a>
      </div>
      <div role="tabpanel" id="document" aria-labelledby={`tab-${doc.id}`} tabIndex={0} data-scroll className="relative min-h-0 flex-1 overflow-auto overscroll-contain bg-wash p-4 [scrollbar-gutter:stable]">
        {doc.kind === "pdf" ? <Pdf key={doc.id} doc={doc} shown={shown} /> : doc.kind === "sheet" ? <Sheets doc={doc} shown={shown} /> : <Email text={doc.pages[0]?.text ?? ""} shown={shown} />}
      </div>
    </div>
  );
}

function Email({ text, shown }: { text: string; shown: Shown }) {
  const mark = useRef<HTMLElement>(null);
  useEffect(() => reveal(mark.current), [shown.n]);
  const [span] = findQuote([text], shown.quote);
  return <div className="rounded border border-line bg-panel p-4 break-words whitespace-pre-wrap">{span ? <>{text.slice(0, span.from)}<mark ref={mark} className="bg-mark text-ink">{text.slice(span.from, span.to)}</mark>{text.slice(span.to)}</> : text}</div>;
}

function Sheets({ doc, shown }: { doc: ViewerDoc; shown: Shown }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => reveal(box.current?.querySelector("[data-cited]")), [shown.n]);
  const range = readRange(shown.locator);
  return (
    <div ref={box} className="space-y-6">
      {doc.pages.map((p) => {
        const cells = new Map((p.rows ?? []).flat().map((c) => [c.ref, c.value]));
        const width = Math.max(1, ...[...cells.keys()].map((ref) => cellAt(ref).x));
        const columns = Array.from({ length: width }, (_, i) => i + 1);
        const here = range?.sheet.toLowerCase() === p.label.toLowerCase() ? range : null;
        const cited = (x: number, y: number) => !!here && x >= here.from.x && x <= here.to.x && y >= here.from.y && y <= here.to.y;
        return (
          <table key={p.label} className="border-collapse bg-panel text-sm">
            <caption className="pb-1 text-left font-bold">{p.label}</caption>
            <thead><tr><td className="border border-line bg-wash" />{columns.map((x) => <th key={x} scope="col" className="border border-line bg-wash px-2 py-1 font-semibold text-soft">{columnName(x)}</th>)}</tr></thead>
            <tbody>{(p.rows ?? []).map((_, i) => (
              <tr key={i}>
                <th scope="row" className="border border-line bg-wash px-2 py-1 font-semibold text-soft">{i + 1}</th>
                {columns.map((x) => <td key={x} data-cited={cited(x, i + 1) || undefined} className={`max-w-72 min-w-16 border border-line px-2 py-1 align-top ${cited(x, i + 1) ? "bg-mark" : ""}`}>{cells.get(`${columnName(x)}${i + 1}`)}</td>)}
              </tr>
            ))}</tbody>
          </table>
        );
      })}
    </div>
  );
}
