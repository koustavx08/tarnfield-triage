"use client";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { Button, Notice } from "@/components/ui";
import { findQuote } from "./highlight";
import { reveal, type Shown, type ViewerDoc } from "./viewer";

// The legacy build is the same reader with support for browsers that are a year or two old.
pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();

type Drawn = { for: string; marks: CSSProperties[]; scan: boolean };

export default function Pdf({ doc, shown }: { doc: ViewerDoc; shown: Shown }) {
  const frame = useRef<HTMLDivElement>(null), holder = useRef<HTMLDivElement>(null), first = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [turned, setTurned] = useState({ n: -1, page: 1 });
  const [drawn, setDrawn] = useState<Drawn | null>(null);

  const cited = doc.pages.findIndex((p) => p.label.toLowerCase() === shown.locator.trim().toLowerCase()) + 1 || 1;
  const page = turned.n === shown.n ? turned.page : cited;
  const quote = page === cited ? shown.quote : "";
  const wanted = `${page}|${quote}`;

  useEffect(() => {
    const task = pdfjs.getDocument({ url: `/api/documents/${doc.id}` });
    let live = true;
    task.promise.then((d) => live && setPdf(d), () => live && setFailed(true));
    return () => { live = false; void task.destroy(); };
  }, [doc.id]);

  useEffect(() => {
    const seen = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    seen.observe(frame.current!);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!pdf || !width) return;
    let live = true, task: pdfjs.RenderTask | undefined;
    (async () => {
      const p = await pdf.getPage(page);
      if (!live) return;
      const size = p.getViewport({ scale: 1 });
      const css = width * zoom, ratio = Math.min(window.devicePixelRatio || 1, 3);
      const view = p.getViewport({ scale: (css * ratio) / size.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(view.width);
      canvas.height = Math.floor(view.height);
      canvas.className = "block w-full";
      task = p.render({ canvas, viewport: view });
      const [text] = await Promise.all([p.getTextContent(), task.promise]);
      if (!live) return;
      const items = text.items.filter((i) => "str" in i);
      const marks = findQuote(items.map((i) => i.str), quote).map(({ item, from, to }) => {
        const { str, transform: t, width: w } = items[item];
        const high = Math.hypot(t[2], t[3]), x = t[4], y = t[5];
        const [x1, y1] = size.convertToViewportPoint(x + (w * from) / str.length - 1, y - high * 0.25);
        const [x2, y2] = size.convertToViewportPoint(x + (w * to) / str.length + 1, y + high);
        const pct = (v: number, of: number) => `${(v / of) * 100}%`;
        return { left: pct(Math.min(x1, x2), size.width), top: pct(Math.min(y1, y2), size.height), width: pct(Math.abs(x2 - x1), size.width), height: pct(Math.abs(y2 - y1), size.height) };
      });
      holder.current?.replaceChildren(canvas);
      setDrawn({ for: wanted, marks, scan: !items.some((i) => i.str.trim()) });
    })().catch((e) => { if (live && !(e instanceof pdfjs.RenderingCancelledException)) setFailed(true); });
    return () => { live = false; task?.cancel(); };
  }, [pdf, page, quote, wanted, width, zoom]);

  const current = drawn?.for === wanted ? drawn : null;
  useEffect(() => { if (current?.marks.length) reveal(first.current); }, [current, shown.n]);

  const total = pdf?.numPages ?? doc.pages.length;
  const turn = (to: number) => setTurned({ n: shown.n, page: to });
  const text = doc.pages[page - 1]?.text.trim();
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Button onClick={() => turn(page - 1)} disabled={page <= 1}>Previous page</Button>
        <Button onClick={() => turn(page + 1)} disabled={page >= total}>Next page</Button>
        <span aria-live="polite">Page {page} of {total}</span>
        <span className="ml-auto flex gap-2"><Button onClick={() => setZoom(zoom - 0.5)} disabled={zoom <= 1}>Zoom out</Button><Button onClick={() => setZoom(zoom + 0.5)} disabled={zoom >= 3}>Zoom in</Button></span>
      </div>
      {failed && <Notice tone="decline" title="We could not show this document here.">Download the original to read it.</Notice>}
      {current && quote && !current.marks.length && <div className="mb-3"><Notice tone="ask">{current.scan ? "This page is a scan, so we cannot mark the place." : "We could not find the exact place on this page."} The agent read: “{quote}”</Notice></div>}
      <div ref={frame}>
        <div className="relative bg-white" style={{ width: `${zoom * 100}%`, minHeight: 200 }} aria-busy={!current && !failed}>
          <div ref={holder} aria-hidden />
          {current?.marks.map((style, i) => <div key={i} ref={i ? undefined : first} aria-hidden className="absolute rounded-sm bg-mark mix-blend-multiply" style={style} />)}
          <p className="sr-only">{text || "This page is a scanned image with no text."}</p>
        </div>
      </div>
    </div>
  );
}
