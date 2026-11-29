// THE ONE RENDERER. It lives OUTSIDE the engine (the engine imports no package; it only makes the PrintModel, engine/print.ts). It draws any PrintModel as a PDF and knows nothing about what the page is: a header with the business and the title, who it is for, facts, tables that run over as many pages as they need, totals, notes, and a
// "Page n of m" footer. Text is wrapped, never clipped; a character the standard font cannot draw becomes "?" (so a page can never fail to render). A table wider than six columns is laid on a landscape page.
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import type { PrintColumn, PrintModel, PrintTable } from "./engine/print";

const INK = rgb(0.1, 0.1, 0.12), GREY = rgb(0.4, 0.4, 0.44), RULE = rgb(0.8, 0.8, 0.83), SHADE = rgb(0.94, 0.94, 0.96);
const MARGIN = 40;

const clean = (s: string): string => s.replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7e\xa0-\xff]/g, "?");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of clean(text).split(/\r?\n/)) {
    let line = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (font.widthOfTextAtSize(word, size) > width) {   // a word wider than the column is split rather than run off the page
        let cut = word.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut--;
        if (line) { out.push(line); line = ""; }
        out.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) line = next;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out.length ? out : [""];
}

export async function renderPdf(model: PrintModel): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const wide = model.tables.some((t) => t.columns.length > 6);
  const W = wide ? 841.89 : 595.28, H = wide ? 595.28 : 841.89;
  const inner = W - 2 * MARGIN;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - MARGIN;
  const bottom = MARGIN + 24;
  const fresh = () => { page = doc.addPage([W, H]); y = H - MARGIN; };
  const room = (h: number) => { if (y - h < bottom) fresh(); };
  const draw = (t: string, x: number, yy: number, size: number, f = font, color = INK) => page.drawText(clean(t), { x, y: yy, size, font: f, color });
  const right = (t: string, xr: number, yy: number, size: number, f = font, color = INK) => draw(t, xr - f.widthOfTextAtSize(clean(t), size), yy, size, f, color);

  // header: the business on the left, what this page is on the right
  let hy = y - 14;
  if (model.business.name) { draw(model.business.name, MARGIN, hy, 15, bold); hy -= 15; }
  for (const l of model.business.lines) for (const part of wrap(l, font, 9, inner * 0.5)) { draw(part, MARGIN, hy, 9, font, GREY); hy -= 11; }
  right(model.title, W - MARGIN, y - 18, 20, bold);
  if (model.subtitle) right(model.subtitle, W - MARGIN, y - 36, 11, font, GREY);
  y = Math.min(hy, y - 50) - 8;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: W - MARGIN, y }, thickness: 0.8, color: RULE });
  y -= 18;

  // who it is for (left) and the facts (right)
  const toLines = model.to ? model.to.lines.flatMap((l) => wrap(l, font, 10, inner * 0.5)) : [];
  let ly = y, ry = y;
  if (model.to) { draw(model.to.heading.toUpperCase(), MARGIN, ly, 8, bold, GREY); ly -= 13; toLines.forEach((l, i) => { draw(l, MARGIN, ly, 10, i === 0 ? bold : font); ly -= 12.5; }); }
  for (const [label, value] of model.meta) { draw(label, W - MARGIN - inner * 0.38, ry, 9, font, GREY); right(value, W - MARGIN, ry, 9.5, bold); ry -= 13; }
  y = Math.min(ly, ry) - 10;

  const drawTable = (t: PrintTable) => {
    const weightSum = t.columns.reduce((s, c) => s + c.weight, 0);
    const widths = t.columns.map((c) => (c.weight / weightSum) * inner);
    const xs: number[] = []; widths.reduce((x, w) => { xs.push(x); return x + w; }, MARGIN);
    const PAD = 4, SIZE = 9, LEAD = 11.5;
    const hasHeader = t.columns.some((c) => c.label);
    const header = () => {
      if (!hasHeader) return;
      room(22 + 14);
      page.drawRectangle({ x: MARGIN, y: y - 16, width: inner, height: 18, color: SHADE });
      t.columns.forEach((c, i) => (c.align === "right" ? right(c.label, xs[i] + widths[i] - PAD, y - 11, 8.5, bold, GREY) : draw(c.label, xs[i] + PAD, y - 11, 8.5, bold, GREY)));
      y -= 20;
    };
    if (t.heading) { room(30); draw(t.heading, MARGIN, y - 10, 11, bold); y -= 20; }
    header();
    const row = (cells: string[], strong: boolean) => {
      const f = strong ? bold : font;
      const cellLines = cells.map((c, i) => wrap(c, f, SIZE, widths[i] - 2 * PAD));
      const h = Math.max(...cellLines.map((l) => l.length)) * LEAD + 5;
      if (y - h < bottom) { fresh(); header(); }
      cellLines.forEach((lines, i) => lines.forEach((l, k) => (t.columns[i].align === "right" ? right(l, xs[i] + widths[i] - PAD, y - 10 - k * LEAD, SIZE, f) : draw(l, xs[i] + PAD, y - 10 - k * LEAD, SIZE, f))));
      y -= h;
      page.drawLine({ start: { x: MARGIN, y: y + 1 }, end: { x: W - MARGIN, y: y + 1 }, thickness: 0.4, color: RULE });
    };
    for (const r of t.rows) row(r, false);
    if (t.rows.length === 0) { room(16); draw("Nothing to show.", MARGIN + PAD, y - 10, 9, font, GREY); y -= 18; }
    for (const r of t.foot) row(r, true);
    y -= 12;
  };
  for (const t of model.tables) drawTable(t);

  // totals, right-aligned
  if (model.totals.length) {
    room(model.totals.length * 16 + 8);
    const lx = W - MARGIN - 230;
    for (const tt of model.totals) {
      if (tt.strong) page.drawLine({ start: { x: lx, y: y + 3 }, end: { x: W - MARGIN, y: y + 3 }, thickness: 0.8, color: INK });
      draw(tt.label, lx, y - 9, tt.strong ? 11 : 9.5, tt.strong ? bold : font, tt.strong ? INK : GREY);
      right(tt.value, W - MARGIN, y - 9, tt.strong ? 11 : 9.5, tt.strong ? bold : font);
      y -= tt.strong ? 18 : 15;
    }
    y -= 8;
  }
  // notes
  for (const n of model.notes) { for (const part of wrap(n, font, 8.5, inner)) { room(12); draw(part, MARGIN, y - 9, 8.5, font, GREY); y -= 11; } y -= 3; }

  // footer on every page
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `Page ${i + 1} of ${pages.length}`;
    p.drawText(clean(model.business.name), { x: MARGIN, y: MARGIN - 6, size: 8, font, color: GREY });
    p.drawText(label, { x: W - MARGIN - font.widthOfTextAtSize(label, 8), y: MARGIN - 6, size: 8, font, color: GREY });
  });
  doc.setTitle(clean(model.subtitle ? `${model.title} ${model.subtitle}` : model.title));
  return await doc.save();
}
export type { PrintColumn };
