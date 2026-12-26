// A LIST SENT AS A FILE, AS ROWS AND COLUMNS (docs/decisions/price-list-load.md): an Excel workbook, a PDF with its words in it, or plain text (CSV). Outside the engine on purpose (it opens files and needs a package). It says only what stands where; what a
// column means is price-list.ts. A file that cannot be opened comes back as a plain reason, never as a guess.
import { resolvePDFJS } from "pdfjs-serverless";
import { parseCsv } from "./engine/import";
import { isHeading } from "./engine/price-list";

/** One sheet or one page: its rows, each cell in the column it stands in. */
export interface ListTable { page: number; rows: string[][] }
export type ListFile = { ok: true; tables: ListTable[] } | { ok: false; reason: string };
const MAX_PAGES = 60, MAX_ROWS = 3000, MAX_COLUMNS = 40, MAX_OPENED = 40 * 1024 * 1024;
const clean = (s: string): string => s.replace(/[\u00a0\u2007\u202f]/g, " ").replace(/[\u0000-\u001f\u200b]/g, " ").replace(/\s+/g, " ").trim();

// ---- Excel (.xlsx): a zip of small XML files ----
async function inflate(raw: Uint8Array): Promise<Uint8Array> {
  const reader = new Blob([raw as unknown as ArrayBuffer]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > MAX_OPENED) { await reader.cancel(); throw new Error("too big when opened"); } parts.push(value); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
async function unzip(b: Uint8Array, want: (name: string) => boolean): Promise<Map<string, string>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let end = b.length - 22; while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  const files = new Map<string, string>(), names = new TextDecoder(); let at = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0 && v.getUint32(at, true) === 0x02014b50; i--) {
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), nl = v.getUint16(at + 28, true), xl = v.getUint16(at + 30, true), cl = v.getUint16(at + 32, true), head = v.getUint32(at + 42, true), name = names.decode(b.subarray(at + 46, at + 46 + nl));
    if (want(name)) { const from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true), raw = b.subarray(from, from + size); files.set(name, new TextDecoder().decode(method === 0 ? raw : await inflate(raw))); }
    at += 46 + nl + xl + cl;
  }
  return files;
}
const unXml = (s: string): string => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(Number(d)) : { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[String(n).toLowerCase()]!));
const textsIn = (xml: string): string => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unXml(m[1])).join("");
const columnOf = (ref: string): number => [...ref.replace(/[^A-Z]/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
async function workbook(b: Uint8Array): Promise<ListTable[]> {
  const f = await unzip(b, (n) => /^xl\/(?:workbook\.xml|sharedStrings\.xml|worksheets\/[^/]+\.xml|_rels\/workbook\.xml\.rels)$/.test(n)), book = f.get("xl/workbook.xml"); if (!book) throw new Error("not a workbook");
  const shared = [...(f.get("xl/sharedStrings.xml") ?? "").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textsIn(m[1]));
  const paths = new Map([...(f.get("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b[^>]*>/g)].map((m) => [/\bId="([^"]*)"/.exec(m[0])?.[1] ?? "", (/\bTarget="([^"]*)"/.exec(m[0])?.[1] ?? "").replace(/^\/?(?:xl\/)?/, "xl/")]));
  const out: ListTable[] = [];
  for (const [i, s] of [...book.matchAll(/<sheet\b[^>]*>/g)].entries()) {
    if (/\bstate="(?:hidden|veryHidden)"/.test(s[0])) continue;   // what the supplier hid is not on the list
    const xml = f.get(paths.get(/\br:id="([^"]*)"/.exec(s[0])?.[1] ?? "") ?? ""); if (!xml) continue;
    const rows: string[][] = [];
    for (const r of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= MAX_ROWS) break; if (/\bhidden="(?:1|true)"/.test(r[1])) continue;
      const row: string[] = []; let next = 0;
      for (const c of r[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = /\br="([A-Z]+)\d+"/.exec(c[1]), col = at ? columnOf(at[1]) : next, type = /\bt="(\w+)"/.exec(c[1])?.[1], v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1]; next = col + 1; if (col >= MAX_COLUMNS) continue;
        const n = v !== undefined && (type === undefined || type === "n") ? Number(v) : NaN;
        row[col] = clean(type === "s" ? shared[Number(v)] ?? "" : type === "inlineStr" ? textsIn(c[2] ?? "") : type === "e" || type === "b" ? "" : Number.isFinite(n) ? String(Math.round(n * 1e6) / 1e6) : unXml(v ?? ""));
      }
      const full = Array.from(row, (x) => x ?? ""); if (full.some(Boolean)) rows.push(full);
    }
    if (rows.length) out.push({ page: i + 1, rows });
  }
  return out;
}

// ---- PDF: the words and where they stand on the page ----
interface Word { text: string; x: number; to: number; y: number; h: number }
/** Which column each heading stands over: in order, one column each, by whichever edge or middle lines up best (a heading is often on the left of figures that stand on the right). With as many headings as columns there is only one way to do it. */
export function placeHeadings(heads: Array<{ x: number; to: number }>, bands: Array<{ x: number; to: number }>): number[] {
  const far = (h: { x: number; to: number }, b: { x: number; to: number }) => Math.min(Math.abs(h.x - b.x), Math.abs(h.to - b.to), Math.abs((h.x + h.to - b.x - b.to) / 2)), SKIP = 500, H = heads.length, B = bands.length;
  const cost = Array.from({ length: H + 1 }, () => new Array<number>(B + 1).fill(0)); for (let h = 1; h <= H; h++) cost[h][0] = h * SKIP;
  for (let h = 1; h <= H; h++) for (let b = 1; b <= B; b++) cost[h][b] = Math.min(cost[h][b - 1], cost[h - 1][b] + SKIP, cost[h - 1][b - 1] + far(heads[h - 1], bands[b - 1]));
  const out = new Array<number>(H).fill(-1); let h = H, b = B;
  while (h > 0 && b > 0) { if (cost[h][b] === cost[h - 1][b - 1] + far(heads[h - 1], bands[b - 1])) { out[h - 1] = b - 1; h--; b--; } else if (cost[h][b] === cost[h][b - 1]) b--; else h--; }
  return out;
}
/** The rows and columns of one page. Words close together are one cell. Every table on the page has columns of its own, found where the cells of its priced rows stand, so a price cannot slide under another table's heading. */
export function tableOfWords(words: Word[]): string[][] {
  const lines: Word[][] = [];
  for (const w of [...words].filter((x) => x.text.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) { const l = lines.at(-1); if (l && Math.abs(l[0].y - w.y) <= Math.max(1.5, Math.min(l[0].h, w.h) * 0.45)) l.push(w); else lines.push([w]); }
  const cells = lines.map((l) => {
    const out: Word[] = [];
    for (const w of l.sort((a, b) => a.x - b.x)) { const p = out.at(-1), gap = p ? w.x - p.to : 0; if (p && gap < Math.max(p.h, w.h) * 0.85 && !(/^R?\s?[\d.,]+$/.test(w.text.trim()) && /[.,]\d{2}$/.test(p.text) && gap > p.h * 0.3)) { p.text += (gap > p.h * 0.12 ? " " : "") + w.text; p.to = Math.max(p.to, w.to); } else out.push({ ...w }); }
    return out;
  });
  const heads = cells.map((l) => isHeading(l.map((c) => c.text))), rows: string[][] = []; let from = 0;
  while (from < cells.length) {
    let to = from + 1; while (to < cells.length && !(heads[to] && !heads[to - 1])) to++;   // a table runs to the next line of headings
    const block = cells.slice(from, to), priced = block.filter((l, i) => !heads[from + i] && l.length > 1 && l.some((c) => /\d/.test(c.text))), bands: Array<{ x: number; to: number }> = [];
    for (const c of (priced.length ? priced : block).flat().sort((a, b) => a.to - a.x - (b.to - b.x))) {   // narrow cells first: a long name must not swallow the columns beside it
      const over = bands.filter((b) => Math.min(b.to, c.to) - Math.max(b.x, c.x) > 0);
      if (over.length === 0) bands.push({ x: c.x, to: c.to }); else if (over.length === 1) { over[0].x = Math.min(over[0].x, c.x); over[0].to = Math.max(over[0].to, c.to); }
    }
    bands.sort((a, b) => a.x - b.x);
    for (const [i, l] of block.entries()) {
      const row: string[] = bands.map(() => ""), put = (at: number, t: string) => { row[at] = clean(`${row[at]} ${t}`); };
      if (heads[from + i]) { const at = placeHeadings(l, bands); for (const [k, c] of l.entries()) if (at[k] >= 0) put(at[k], c.text); }
      else for (const c of l) { const mid = (c.x + c.to) / 2, best = bands.map((b, n) => ({ n, o: Math.min(b.to, c.to) - Math.max(b.x, c.x), d: Math.abs(mid - (b.x + b.to) / 2) })).sort((a, b) => (b.o > 0 || a.o > 0 ? b.o - a.o : a.d - b.d))[0]; if (best) put(best.n, c.text); }
      if (row.some(Boolean)) rows.push(row);
    }
    from = to;
  }
  return rows;
}
async function pdf(bytes: ArrayBuffer): Promise<ListTable[]> {
  const { getDocument } = await resolvePDFJS(), doc = await getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise, out: ListTable[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGES); i++) {
    const items = (await (await doc.getPage(i)).getTextContent()).items as Array<{ str?: string; transform?: number[]; width?: number; height?: number }>;
    const rows = tableOfWords(items.filter((t) => t.str?.trim() && t.transform).map((t) => { const h = t.height || Math.hypot(t.transform![2], t.transform![3]) || 10; return { text: t.str!, x: t.transform![4], to: t.transform![4] + (t.width ?? 0), y: t.transform![5], h }; }));
    if (rows.length) out.push({ page: i, rows });
  }
  return out;
}

export async function readListFile(bytes: ArrayBuffer): Promise<ListFile> {
  const b = new Uint8Array(bytes), starts = (...x: number[]) => x.every((n, i) => b[i] === n);
  try {
    if (starts(0x50, 0x4b)) { const t = await workbook(b); return t.length ? { ok: true, tables: t } : { ok: false, reason: "That workbook is empty." }; }
    if (starts(0x25, 0x50, 0x44, 0x46)) { const t = await pdf(bytes); return t.length ? { ok: true, tables: t } : { ok: false, reason: "That PDF is a picture of a list, with no words in it to read. Ask the supplier for the Excel file, or the PDF they made it from." }; }
    if (starts(0xd0, 0xcf, 0x11, 0xe0)) return { ok: false, reason: "That is an old kind of Excel file (.xls), or one with a password. Open it, save it as .xlsx, and choose it again." };
    if (b.subarray(0, 4000).some((x) => x === 0)) return { ok: false, reason: "That kind of file cannot be read. Choose an Excel file, a PDF or a CSV." };
    let text: string; try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(b); } catch { text = new TextDecoder("windows-1252").decode(b); }
    const rows = parseCsv(text).slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLUMNS).map(clean)); return rows.length ? { ok: true, tables: [{ page: 1, rows }] } : { ok: false, reason: "That file is empty." };
  } catch { return { ok: false, reason: "That file could not be opened. It may be damaged or have a password." }; }
}
