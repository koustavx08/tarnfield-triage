import { createHash } from "node:crypto";

export type Cell = { ref: string; value: string };
export type Page = { label: string; text: string; rows?: Cell[][] };
export type Doc = { id: string; name: string; kind: "email" | "pdf" | "sheet"; sha256: string; pages: Page[]; bytes: Uint8Array; added_at?: Date };

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const column = (i: number): string => (i >= 26 ? column(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

export async function readPages(name: string, bytes: Uint8Array): Promise<{ kind: Doc["kind"]; pages: Page[] }> {
  if (/\.pdf$/i.test(name)) {
    if (Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-") throw new Error(`${name} is not a readable PDF.`);
    const { extractText, getDocumentProxy } = await import("unpdf");
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false });
    if (text.length > 60) throw new Error(`${name} has ${text.length} pages. The limit is 60.`);
    return { kind: "pdf", pages: text.map((t, i) => ({ label: `Page ${i + 1}`, text: t.replaceAll("\0", "") })) };
  }
  if (/\.xlsx$/i.test(name)) {
    const { default: read } = await import("read-excel-file/node");
    const sheets = (await read(Buffer.from(bytes))) as unknown as { sheet: string; data: unknown[][] }[];
    const pages = sheets.map(({ sheet, data }) => {
      if (data.slice(500).flat().some((v) => v != null)) throw new Error(`${name} has more than 500 rows on ${sheet}. The limit is 500.`);
      const rows = data.slice(0, 500).map((r, y) =>
        r.map((v, x) => ({ ref: `${column(x)}${y + 1}`, value: v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v) })).filter((c) => c.value !== ""));
      return { label: sheet, rows, text: rows.filter((r) => r.length).map((r) => r.map((c) => `${c.ref}: ${c.value}`).join(" | ")).join("\n") };
    });
    return { kind: "sheet", pages };
  }
  if (/\.(txt|eml)$/i.test(name) && bytes.includes(0)) throw new Error(`${name} is not a readable text file.`);
  if (/\.(txt|eml)$/i.test(name)) return { kind: "email", pages: [{ label: "Email", text: Buffer.from(bytes).toString("utf8") }] };
  throw new Error(`${name} is not a file type we can read. Send PDF, XLSX or TXT.`);
}

/** A page with no readable text is a scanned picture. */
export const isScan = (p: Page) => p.text.trim().length < 20;

export async function pageImage(doc: Doc, page: number): Promise<string> {
  const [{ createCanvas, loadImage }, { renderPageAsImage }] = await Promise.all([import("@napi-rs/canvas"), import("unpdf")]);
  const png = await renderPageAsImage(new Uint8Array(doc.bytes), page, { canvasImport: () => import("@napi-rs/canvas"), scale: 2 });
  const picture = await loadImage(Buffer.from(png));
  const canvas = createCanvas(picture.width, picture.height);
  canvas.getContext("2d").drawImage(picture, 0, 0);
  return canvas.toBuffer("image/jpeg", 85).toString("base64");
}

const squash = (s: string) => s.toLowerCase().replace(/[\s\u00a0]+/g, "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-");

export type Source = { ok: true; quote: string; verified: boolean } | { ok: false; why: string };

/** One fact can need two places: a schedule row, and the broker's reply that fills its gap. */
export const alsoIn = (quote: string, more: { document: string; location: string; quote: string }[]) => [quote, ...more.map((m) => `${m.document}, ${m.location}: ${m.quote}`)].join("\nAlso in ");

/** Confirms that a source the agent cites really is in the document. */
export function checkSource(doc: Doc | undefined, locator: string, quote: string): Source {
  if (!doc) return { ok: false, why: "There is no document with that id." };
  if (doc.kind === "sheet") {
    const m = /^(.+)!([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(locator.trim());
    if (!m) return { ok: false, why: "For a spreadsheet, give a location like Schedule!A4:O4." };
    const page = doc.pages.find((p) => p.label.toLowerCase() === m[1].replace(/^'|'$/g, "").toLowerCase());
    if (!page) return { ok: false, why: `There is no sheet called ${m[1]}. Sheets: ${doc.pages.map((p) => p.label).join(", ")}.` };
    const cells = cellsIn(page, locator);
    return cells.length ? { ok: true, verified: true, quote: cells.map((c) => c.value).join(" | ") } : { ok: false, why: "Those cells are empty." };
  }
  const page = doc.pages.find((p) => p.label.toLowerCase() === locator.trim().toLowerCase()) ?? (doc.pages.length === 1 ? doc.pages[0] : undefined);
  if (!page) return { ok: false, why: `Give a location from this document: ${doc.pages.map((p) => p.label).join(", ")}.` };
  if (isScan(page)) return { ok: true, verified: false, quote }; // a scanned image: a person must check it
  if (squash(quote).length < 2) return { ok: false, why: "Quote the exact words from the document." };
  return squash(page.text).includes(squash(quote)) ? { ok: true, verified: true, quote } : { ok: false, why: `Those exact words are not on ${page.label}. Copy a shorter run of text exactly as printed.` };
}

export function cellsIn(page: Page, locator: string): Cell[] {
  const m = /!([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(locator.trim());
  if (!m) return [];
  const n = (c: string) => [...c].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
  const [x1, y1, x2, y2] = [n(m[1]), +m[2], n(m[3] ?? m[1]), +(m[4] ?? m[2])];
  return (page.rows ?? []).flat().filter((c) => {
    const [, col, row] = /^([A-Z]+)(\d+)$/.exec(c.ref)!;
    return n(col) >= x1 && n(col) <= x2 && +row >= y1 && +row <= y2;
  });
}

/** Every number recorded must appear in the words cited for it. Returns the ones that do not. */
export function unsupportedNumbers(data: Record<string, unknown>, quote: string): string[] {
  const found = new Set((quote.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((s) => Number(s.replace(/,/g, ""))));
  return Object.entries(data).filter(([, v]) => typeof v === "number" && !found.has(v)).map(([k, v]) => `${k} ${v}`);
}
