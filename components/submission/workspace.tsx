"use client";
import { createContext, type ReactNode, use, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui";
import { type Shown, Viewer, type ViewerDoc } from "./viewer";

export type Source = { docId: string; locator: string; quote: string };
type Desk = { factId: string | null; show: (factId: string) => void; editing: string | null; edit: (factId: string | null) => void };
const DeskContext = createContext<Desk | null>(null);
export const useDesk = () => use(DeskContext)!;

const query = "(min-width: 1180px)";
const watchWidth = (changed: () => void) => { const m = matchMedia(query); m.addEventListener("change", changed); return () => m.removeEventListener("change", changed); };

/** The work on the left and the original documents on the right. On a small screen the documents open over the page. */
export function Workspace({ docs, sources, children }: { docs: ViewerDoc[]; sources: Record<string, Source>; children: ReactNode }) {
  const wide = useSyncExternalStore(watchWidth, () => matchMedia(query).matches, () => true);
  const [shown, setShown] = useState<Shown>({ docId: docs[0]?.id, locator: "", quote: "", n: 0 });
  const [factId, setFactId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, edit] = useState<string | null>(null);
  const show = (id: string) => {
    if (!sources[id]) return;
    setShown((s) => ({ ...sources[id], n: s.n + 1 }));
    setFactId(id);
    setOpen(true);
  };
  const choose = (docId: string) => { setShown((s) => ({ docId, locator: "", quote: "", n: s.n + 1 })); setFactId(null); };
  const viewer = <Viewer docs={docs} shown={shown} onChoose={choose} />;
  const name = docs.find((d) => d.id === shown.docId)?.name;
  return (
    <DeskContext value={{ factId, show, editing, edit }}>
      <div className="grid items-start gap-5 desk:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Button className="w-full desk:hidden" onClick={() => setOpen(true)}>Open the original documents</Button>
          {children}
        </div>
        {wide && <aside aria-label="Original documents" className="sticky top-4 hidden h-[calc(100dvh-2rem)] overflow-hidden rounded-lg bg-panel desk:block">{viewer}</aside>}
      </div>
      {!wide && open && <Sheet onClose={() => setOpen(false)}>{viewer}</Sheet>}
      <p role="status" className="sr-only">{factId && `Showing the source: ${name}, ${shown.locator}`}</p>
    </DeskContext>
  );
}

function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Original documents" className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(46rem,100vw)] max-w-none bg-panel text-ink backdrop:bg-ink/60">
      <div className="flex h-full flex-col">
        <div className="flex justify-end border-b border-line p-2"><Button onClick={() => ref.current!.close()}>Close documents</Button></div>
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    </dialog>
  );
}
