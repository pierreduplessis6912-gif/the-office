// The pages of a PDF, as they can be read (docs/decisions/papers.md, section 6): the words it holds, or, for a scanned page, the picture inside it. Outside the engine on purpose (it needs two packages). Never throws: a PDF that cannot be opened
// is one page nothing can be made of, and its card then asks the person.
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from "pdf-lib";
import { resolvePDFJS } from "pdfjs-serverless";
import type { PaperPage } from "./engine/paper-read";

export const MAX_PDF_PAGES = 30, MAX_SCANNED = 12;
const LEAST = 20;   // fewer letters than this on a page is a stamp or a page number, not its words
const toBase64 = (u: Uint8Array): string => { let bin = ""; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(bin); };

async function words(bytes: ArrayBuffer): Promise<string[] | null> {
  try {
    const { getDocument } = await resolvePDFJS(), doc = await getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise, out: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PDF_PAGES); i++) {
      const items = (await (await doc.getPage(i)).getTextContent()).items as Array<{ str?: string; hasEOL?: boolean }>;
      out.push(items.map((t) => `${t.str ?? ""}${t.hasEOL ? "\n" : " "}`).join("").replace(/[ \t]+/g, " ").trim());
    }
    return [...out, ...Array.from({ length: doc.numPages - out.length }, () => "")];
  } catch { return null; }
}
/** The largest photograph (JPEG) on each page; null where there is none. */
async function scans(bytes: ArrayBuffer): Promise<Array<Uint8Array | null>> {
  try {
    const doc = await PDFDocument.load(bytes.slice(0), { ignoreEncryption: true, updateMetadata: false });
    return doc.getPages().map((page) => {
      try {
        const x = page.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict); let best: Uint8Array | null = null, size = 0;
        for (const key of x?.keys() ?? []) {
          const s = x!.lookup(key); if (!(s instanceof PDFRawStream) || s.dict.get(PDFName.of("Subtype")) !== PDFName.of("Image")) continue;
          const c = s.contents, area = (["Width", "Height"] as const).reduce((n, k) => n * (s.dict.lookupMaybe(PDFName.of(k), PDFNumber)?.asNumber() ?? 0), 1);
          if (c[0] === 0xff && c[1] === 0xd8 && area > size) { best = c; size = area; }   // it is a JPEG by its own first bytes, whatever the file calls it
        }
        return best;
      } catch { return null; }
    });
  } catch { return []; }
}
export async function pdfPages(bytes: ArrayBuffer): Promise<PaperPage[]> {
  const text = await words(bytes), pictures = text === null || text.some((t) => t.length < LEAST) ? await scans(bytes) : [], count = Math.max(text?.length ?? 0, pictures.length);
  if (count === 0) return [null];
  let scanned = 0;
  return Array.from({ length: count }, (_x, i): PaperPage => {
    if (i >= MAX_PDF_PAGES) return null;
    const t = text?.[i] ?? ""; if (t.length >= LEAST) return { words: t.slice(0, 12_000) };
    const p = pictures[i]; if (p && ++scanned <= MAX_SCANNED) return { base64: toBase64(p), mime: "image/jpeg" };
    return null;
  });
}
