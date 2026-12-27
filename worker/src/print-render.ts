// THE ONE RENDERER. It lives OUTSIDE the engine (the engine imports no package; it only makes the PrintModel, engine/print.ts). It draws any PrintModel as a PDF and knows nothing about what the page is: a header with the business and the title, who it is for, facts, tables that run over as many pages as they need, totals, notes, and a
// "Page n of m" footer. Text is wrapped, never clipped; a character the standard font cannot draw becomes "?" (so a page can never fail to render). A table wider than six columns is laid on a landscape page.
// DRESSING: the page takes the business's own stationery from model.brand (engine/brand.ts): one of three templates (classic, modern, minimal), its accent colour, a font (sans or serif), the spacing, and its logo, fitted by print-logo-fit.ts.
// Colours are made legible (a very pale accent is darkened where it is used as text or a line), a white logo is put on a coloured panel, and a logo that cannot be drawn is left out rather than failing the page.
import { PDFDocument, PDFFont, PDFPage, PDFString, StandardFonts, clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb } from "pdf-lib";
import type { PrintBrand, PrintColumn, PrintModel, PrintTable } from "./engine/print";
import { MADE_WITH } from "./made-with";
import { fitLogo, type FitBoxes } from "./print-logo-fit";

const INK = rgb(0.1, 0.1, 0.12), GREY = rgb(0.4, 0.4, 0.44), RULE = rgb(0.8, 0.8, 0.83), SHADE = rgb(0.94, 0.94, 0.96);
const MARGIN = 40;
const SPACE = { compact: 0.86, standard: 1, roomy: 1.22 } as const;

// ---- colour
const hex = (h: string): [number, number, number] => /^#[0-9A-Fa-f]{6}$/.test(h) ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number] : [0.12, 0.23, 0.37];
const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const mix = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const col = (c: number[]) => rgb(c[0], c[1], c[2]);
/** An accent that can be read as text or a line on white paper: a pale one is darkened until it can be. */
const legible = (c: [number, number, number]): [number, number, number] => { let o = c; for (let i = 0; i < 12 && lum(o) > 0.45; i++) o = mix(o, [0, 0, 0], 0.15); return o; };

// ---- templates: where the logo goes and how big, and how the page is dressed
const BOXES: Record<PrintBrand["template"], FitBoxes> = {
  classic: { banner: { w: 230, h: 52 }, wide: { w: 170, h: 58 }, mark: { w: 60, h: 60 }, tall: { w: 46, h: 70 } },
  modern: { banner: { w: 250, h: 52 }, wide: { w: 180, h: 60 }, mark: { w: 64, h: 64 }, tall: { w: 48, h: 72 } },
  minimal: { banner: { w: 180, h: 38 }, wide: { w: 130, h: 44 }, mark: { w: 48, h: 48 }, tall: { w: 36, h: 56 } },
};

const cleanKeepingBreaks = (s: string): string => s.replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7e\xa0-\xff\r\n]/g, "?");
/** One line of text for drawing: a line break can never reach the font (it cannot draw one), so it becomes a space. */
const clean = (s: string): string => cleanKeepingBreaks(s).replace(/\s*[\r\n]+\s*/g, " ");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of cleanKeepingBreaks(text).split(/\r?\n/)) {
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

export async function renderPdf(model: PrintModel, logoBytes?: Uint8Array | null, site: string | null = null): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const brand = model.brand;
  const LH = brand.letterhead;              // pre-printed paper: the top and bottom are left blank for the business's own printing
  const SP = SPACE[brand.spacing];
  const font = await doc.embedFont(brand.font === "serif" ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const bold = await doc.embedFont(brand.font === "serif" ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold);
  const rawAccent = hex(brand.accent), accent = legible(rawAccent), ACCENT = col(accent);
  const T = brand.template;
  let image: Awaited<ReturnType<PDFDocument["embedPng"]>> | null = null;
  if (!LH && brand.logo && logoBytes && logoBytes.length) { try { image = brand.logo.format === "jpeg" ? await doc.embedJpg(logoBytes) : await doc.embedPng(logoBytes); } catch { image = null; } }
  const wide = model.tables.some((t) => t.columns.length > 6);
  const W = wide ? 841.89 : 595.28, H = wide ? 595.28 : 841.89;
  const inner = W - 2 * MARGIN;
  let page: PDFPage = doc.addPage([W, H]);
  const TOP = LH ? 100 : T === "modern" ? 10 : 0;     // the modern page has a colour band across the top
  let y = H - MARGIN - TOP;
  const msgLines = !LH && brand.footerMessage ? wrap(brand.footerMessage, font, 8, inner).slice(0, 2) : [];
  const bottom = LH ? 74 : MARGIN + 24 + 10 * msgLines.length;
  const fresh = () => { page = doc.addPage([W, H]); y = H - MARGIN - TOP; };
  const room = (h: number) => { if (y - h < bottom) fresh(); };
  const draw = (t: string, x: number, yy: number, size: number, f = font, color = INK) => page.drawText(clean(t), { x, y: yy, size, font: f, color });
  const right = (t: string, xr: number, yy: number, size: number, f = font, color = INK) => draw(t, xr - f.widthOfTextAtSize(clean(t), size), yy, size, f, color);

  // header: the logo and the business on the left, what this page is on the right
  const top = y;
  const contactLines = brand.contact ? wrap(brand.contact, font, 9, inner * 0.5) : [];
  const detail = [...model.business.lines.flatMap((l) => wrap(l, font, 9, inner * 0.5)), ...contactLines];
  let leftBottom = top;
  const fitted = image && brand.logo ? fitLogo(brand.logo, BOXES[T]) : null;
  const pale = !!(brand.logo && brand.logo.pale);
  const PAD = pale ? 6 : 0;
  const plate = lum(rawAccent) < 0.7 ? col(rawAccent) : rgb(0.2, 0.2, 0.22);
  const drawLogo = (x: number, yTop: number) => {
    if (!image || !fitted) return;
    const bx = x + PAD, by = yTop - PAD - fitted.h, c = fitted.crop, s = fitted.pointsPerPixel;
    if (pale) page.drawRectangle({ x, y: yTop - fitted.h - 2 * PAD, width: fitted.w + 2 * PAD, height: fitted.h + 2 * PAD, color: plate });
    page.pushOperators(pushGraphicsState(), rectangle(bx, by, fitted.w, fitted.h), clip(), endPath());
    page.drawImage(image, { x: bx - c.x * s, y: by - (image.height - c.y - c.height) * s, width: image.width * s, height: image.height * s });
    page.pushOperators(popGraphicsState());
  };
  if (LH) {
    leftBottom = top;
  } else if (fitted && (fitted.shape === "mark" || fitted.shape === "tall")) {
    // a mark: the name sits beside it
    drawLogo(MARGIN, top);
    const tx = MARGIN + fitted.w + 2 * PAD + 12;
    let ty = top - 13;
    if (model.business.name) { draw(model.business.name, tx, ty, 14, bold); ty -= 14 * SP; }
    for (const l of detail) { draw(l, tx, ty, 9, font, GREY); ty -= 11 * SP; }
    leftBottom = Math.min(top - fitted.h - 2 * PAD, ty + 8);
  } else if (fitted) {
    // a wide logo: the name goes under it, smaller, since the logo is the heading
    drawLogo(MARGIN, top);
    let ty = top - fitted.h - 2 * PAD - 13;
    if (model.business.name) { draw(model.business.name, MARGIN, ty, 10.5, bold); ty -= 12 * SP; }
    for (const l of detail) { draw(l, MARGIN, ty, 9, font, GREY); ty -= 11 * SP; }
    leftBottom = ty + 8;
  } else {
    let hy = top - 14;
    if (model.business.name) { draw(model.business.name, MARGIN, hy, 15, bold); hy -= 15 * SP; }
    for (const l of detail) { draw(l, MARGIN, hy, 9, font, GREY); hy -= 11 * SP; }
    leftBottom = hy;
  }
  const titleSize = T === "minimal" ? 15 : 20;
  right(model.title, W - MARGIN, top - 18, titleSize, bold, T === "modern" ? ACCENT : INK);
  if (model.subtitle) right(model.subtitle, W - MARGIN, top - 18 - (T === "minimal" ? 15 : 18), 11, font, GREY);
  y = Math.min(leftBottom, top - 50) - 8 * SP;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: W - MARGIN, y }, thickness: T === "classic" ? 1.4 : T === "modern" ? 0.8 : 0.4, color: T === "classic" ? ACCENT : T === "modern" ? RULE : RULE });
  y -= 18 * SP;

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
    const PAD = 4, SIZE = 9, LEAD = 11.5 * SP;
    const hasHeader = t.columns.some((c) => c.label);
    const header = () => {
      if (!hasHeader) return;
      room(22 + 14);
      const onAccent = T === "modern";
      if (T === "modern") page.drawRectangle({ x: MARGIN, y: y - 16, width: inner, height: 18, color: col(rawAccent) });
      else if (T === "classic") page.drawRectangle({ x: MARGIN, y: y - 16, width: inner, height: 18, color: col(mix(accent, [1, 1, 1], 0.9)) });
      else page.drawLine({ start: { x: MARGIN, y: y - 17 }, end: { x: W - MARGIN, y: y - 17 }, thickness: 0.6, color: ACCENT });
      const headInk = onAccent ? (lum(rawAccent) > 0.6 ? INK : rgb(1, 1, 1)) : T === "classic" ? ACCENT : GREY;
      t.columns.forEach((c, i) => (c.align === "right" ? right(c.label, xs[i] + widths[i] - PAD, y - 11, 8.5, bold, headInk) : draw(c.label, xs[i] + PAD, y - 11, 8.5, bold, headInk)));
      y -= 20;
    };
    if (t.heading) { room(30); draw(t.heading, MARGIN, y - 10, 11, bold); y -= 20; }
    header();
    const row = (cells: string[], strong: boolean) => {
      const f = strong ? bold : font;
      const cellLines = cells.map((c, i) => wrap(c, f, SIZE, widths[i] - 2 * PAD));
      const h = Math.max(...cellLines.map((l) => l.length)) * LEAD + 5 * SP;
      if (y - h < bottom) { fresh(); header(); }
      cellLines.forEach((lines, i) => lines.forEach((l, k) => (t.columns[i].align === "right" ? right(l, xs[i] + widths[i] - PAD, y - 10 - k * LEAD, SIZE, f) : draw(l, xs[i] + PAD, y - 10 - k * LEAD, SIZE, f))));
      y -= h;
      page.drawLine({ start: { x: MARGIN, y: y + 1 }, end: { x: W - MARGIN, y: y + 1 }, thickness: 0.4, color: RULE });
    };
    for (const r of t.rows) row(r, false);
    if (t.rows.length === 0) { room(16); draw("Nothing to show.", MARGIN + PAD, y - 10, 9, font, GREY); y -= 18; }
    for (const r of t.foot) row(r, true);
    y -= 12 * SP;
  };
  for (const t of model.tables) drawTable(t);

  // totals, right-aligned
  if (model.totals.length) {
    room(model.totals.length * 16 + 8);
    const lx = W - MARGIN - 230;
    for (const tt of model.totals) {
      if (tt.strong) page.drawLine({ start: { x: lx, y: y + 3 }, end: { x: W - MARGIN, y: y + 3 }, thickness: T === "classic" ? 0.8 : 1.2, color: T === "classic" ? INK : ACCENT });
      draw(tt.label, lx, y - 9, tt.strong ? 11 : 9.5, tt.strong ? bold : font, tt.strong ? INK : GREY);
      right(tt.value, W - MARGIN, y - 9, tt.strong ? 11 : 9.5, tt.strong ? bold : font);
      y -= (tt.strong ? 18 : 15) * SP;
    }
    y -= 8;
  }
  // notes
  for (const n of model.notes) { for (const part of wrap(n, font, 8.5, inner)) { room(12); draw(part, MARGIN, y - 9, 8.5, font, GREY); y -= 11; } y -= 3; }

  // how to pay and the terms (only the kinds of page that carry them: the engine leaves them off the rest)
  const block = (heading: string, body: string) => {
    const lines = wrap(body, font, 8.5, inner);
    room(15 + lines.length * 11);
    y -= 4 * SP;
    draw(heading.toUpperCase(), MARGIN, y - 9, 8, bold, T === "classic" ? GREY : ACCENT);
    y -= 14;
    for (const l of lines) { draw(l, MARGIN, y - 9, 8.5); y -= 11; }
    y -= 6 * SP;
  };
  if (brand.bankDetails) block("How to pay", brand.bankDetails);
  if (brand.terms) block("Terms", brand.terms);

  // footer on every page
  const pages = doc.getPages();
  const madeW = font.widthOfTextAtSize(MADE_WITH, 8), madeX = (W - madeW) / 2;
  let own = clean(model.business.name);   // the business's name keeps clear of the line in the middle
  if (font.widthOfTextAtSize(own, 8) > madeX - MARGIN - 12) { while (own && font.widthOfTextAtSize(`${own}...`, 8) > madeX - MARGIN - 12) own = own.slice(0, -1); own = `${own.trimEnd()}...`; }
  pages.forEach((p, i) => {
    if (T === "modern" && !LH) p.drawRectangle({ x: 0, y: p.getHeight() - 10, width: p.getWidth(), height: 10, color: col(rawAccent) });
    const label = `Page ${i + 1} of ${pages.length}`;
    const fy = LH ? 62 : MARGIN - 6;
    if (!LH) p.drawText(own, { x: MARGIN, y: fy, size: 8, font, color: GREY });
    p.drawText(label, { x: W - MARGIN - font.widthOfTextAtSize(label, 8), y: fy, size: 8, font, color: GREY });
    p.drawText(MADE_WITH, { x: madeX, y: fy, size: 8, font, color: GREY });
    if (site) p.node.addAnnot(doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [madeX - 6, fy - 7, madeX + madeW + 6, fy + 13], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(site) } })));
    msgLines.forEach((l, k) => p.drawText(clean(l), { x: (W - font.widthOfTextAtSize(clean(l), 8)) / 2, y: MARGIN + 6 + (msgLines.length - 1 - k) * 10, size: 8, font, color: GREY }));
  });
  doc.setTitle(clean(model.subtitle ? `${model.title} ${model.subtitle}` : model.title));
  return await doc.save();
}
export type { PrintColumn };
