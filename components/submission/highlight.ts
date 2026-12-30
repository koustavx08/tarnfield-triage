/** Part of one piece of text: characters `from` up to `to` of texts[item]. */
export type Span = { item: number; from: number; to: number };

const plain = (c: string) => c.toLowerCase().replace(/[\s\u00a0]/g, "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-");
const joins = (a = " ", b = " ") => /[a-z0-9]/i.test(a) && /[a-z0-9]/i.test(b);

/** Finds a quote that may be split across several pieces of text, ignoring spaces and case. */
export function findQuote(texts: string[], quote: string): Span[] {
  const chars: { c: string; item: number; at: number }[] = [];
  texts.forEach((t, item) => { for (let at = 0; at < t.length; at++) for (const c of plain(t[at])) chars.push({ c, item, at }); });
  const all = chars.map((x) => x.c).join(""), want = [...quote].map(plain).join("");
  if (want.length < 2) return [];
  // Prefer a match that is not part of a longer word or number, so "12" does not mark "$120,000".
  const whole = (i: number) => {
    const a = chars[i], z = chars[i + want.length - 1];
    return !joins(texts[a.item][a.at - 1], a.c) && !joins(z.c, texts[z.item][z.at + 1]);
  };
  const first = all.indexOf(want);
  let start = first;
  while (start >= 0 && !whole(start)) start = all.indexOf(want, start + 1);
  if (start < 0) start = first;
  if (start < 0) return [];
  const spans: Span[] = [];
  for (const { item, at } of chars.slice(start, start + want.length)) {
    const last = spans.at(-1);
    if (last?.item === item) last.to = at + 1; else spans.push({ item, from: at, to: at + 1 });
  }
  return spans;
}

const number = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
export const columnName = (n: number): string => (n > 26 ? columnName(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));
export const cellAt = (ref: string) => { const [, col, row] = /^([A-Z]+)(\d+)$/.exec(ref) ?? []; return { x: number(col ?? ""), y: Number(row) }; };

/** Reads a location such as Schedule!A4:O4. */
export function readRange(locator: string) {
  const m = /^(.+)!([A-Z]+\d+)(?::([A-Z]+\d+))?$/.exec(locator.trim());
  return m && { sheet: m[1].replace(/^'|'$/g, ""), from: cellAt(m[2]), to: cellAt(m[3] ?? m[2]) };
}
