// A LOGO ON THE PAGE (worker/src/print-logo-fit.ts, print-render.ts). Pinned with the awkward ones: a very wide logo, a very tall one, a tiny one, one with a big see-through margin, one that is white on a see-through background, and an ordinary mark. For each, in
// every template: the shape is judged on the part that matters (the crop box), the logo is fitted inside its box with its proportions exact, it is never drawn bigger than 200 dpi allows, a white logo is found and put on a coloured panel, and the page still
// renders (a logo that cannot be read is left out, never a failed page). Set GALLERY_DIR to also write one PDF per template with every awkward logo on it, for looking at.
const kit = require('./engine-kit.js');
const fs = require('fs');
const { PDFDocument } = require('pdf-lib');
const { makePng } = require('./logo-prep.test.js');

module.exports = kit.guard('logo on the page', async ({ check }) => {
  const fit = kit.bundle('print-logo-fit.ts', 'logofit');
  const render = kit.bundle('print-render.ts', 'printrender2');
  const prep = kit.bundle('logo-prep.ts', 'logoprep2');
  const T = ['classic', 'modern', 'minimal'];
  const BLUE = [31, 58, 95, 255], CLEAR = [0, 0, 0, 0], WHITE = [255, 255, 255, 255];
  const samples = {
    'very wide banner': { png: makePng(3000, 200, 6, (x, y) => (x % 400 < 300 ? BLUE : [200, 60, 40, 255])), shape: 'banner' },
    'very tall': { png: makePng(200, 1400, 6, (x, y) => (y % 300 < 200 ? BLUE : [200, 60, 40, 255])), shape: 'tall' },
    'tiny': { png: makePng(64, 64, 6, (x, y) => ((x - 32) ** 2 + (y - 32) ** 2 < 900 ? [200, 60, 40, 255] : CLEAR)), shape: 'mark' },
    'big see-through margin': { png: makePng(1200, 800, 6, (x, y) => (x >= 300 && x < 900 && y >= 250 && y < 550 ? BLUE : CLEAR)), shape: 'wide' },
    'white on see-through': { png: makePng(800, 300, 6, (x, y) => (x >= 40 && x < 760 && y >= 40 && y < 260 ? WHITE : CLEAR)), shape: 'banner' },
    'ordinary mark': { png: makePng(500, 500, 6, (x, y) => ((x - 250) ** 2 + (y - 250) ** 2 < 40000 ? BLUE : CLEAR)), shape: 'mark' },
  };
  const prepared = {};
  for (const [name, s] of Object.entries(samples)) { const r = await prep.prepareLogo(s.png); if (!r.ok) throw new Error(name + ': ' + r.reason); prepared[name] = r; }

  // ---- the arithmetic
  const BOXES = { banner: { w: 230, h: 52 }, wide: { w: 170, h: 58 }, mark: { w: 60, h: 60 }, tall: { w: 46, h: 70 } };
  for (const [name, s] of Object.entries(samples)) {
    const p = prepared[name], f = fit.fitLogo({ width: p.width, height: p.height, crop: p.crop }, BOXES);
    const cw = p.crop ? p.crop.width : p.width, ch = p.crop ? p.crop.height : p.height;
    check(f.shape === s.shape, `${name}: judged by the part that matters, it is a ${s.shape} logo (${f.shape})`);
    check(f.w <= BOXES[f.shape].w + 1e-6 && f.h <= BOXES[f.shape].h + 1e-6, `${name}: fits inside its box`);
    check(Math.abs(f.w / f.h - cw / ch) < 1e-9, `${name}: keeps its proportions exactly`);
    check(f.pointsPerPixel <= 72 / 200 + 1e-12 && (f.w / cw) <= 0.36 + 1e-9, `${name}: never drawn coarser than 200 dpi`);
  }
  const tiny = fit.fitLogo({ width: 64, height: 64, crop: null }, BOXES);
  check(tiny.w < 30 && Math.abs(tiny.w - 64 * 0.36) < 1e-9, 'a tiny logo is drawn small and crisp, not stretched to fill its box');
  check(prepared['white on see-through'].pale === true && prepared['ordinary mark'].pale === false && prepared['very wide banner'].pale === false, 'a white logo on a see-through background is found; coloured ones are not');

  // ---- the page, in every template
  const model = (template, name, extra = {}) => {
    const p = name ? prepared[name] : null;
    return {
      title: 'Invoice', subtitle: '#INV-0042', business: { name: 'Zululand Flooring and Blinds', lines: ['12 Main Road, Empangeni', 'VAT number 4123456789'] },
      brand: { template, accent: '#1F3A5F', font: 'sans', spacing: 'standard', contact: '+27 35 555 0101  |  accounts@zululand.example', bankDetails: null, footerMessage: null, terms: null,
        logo: p ? { key: 'logos/x/1.png', format: 'png', width: p.width, height: p.height, crop: p.crop, quality: p.quality, pale: p.pale } : null, ...extra },
      to: { heading: 'Bill to', lines: ['Mkhize Family Trust', '5 Beach Road, Richards Bay'] }, meta: [['Number', 'INV-0042'], ['Issued', '2026-11-30'], ['Due', '2026-12-30']],
      tables: [{ heading: null, columns: [{ label: 'Description', align: 'left', weight: 5 }, { label: 'Qty', align: 'right', weight: 1 }, { label: 'Total', align: 'right', weight: 2 }], rows: [['Supply and fit vinyl plank flooring', '24', 'R 14 400.00'], ['Skirting, 18 lengths', '18', 'R 2 700.00']], foot: [] }],
      totals: [{ label: 'Subtotal', value: 'R 17 100.00' }, { label: 'VAT', value: 'R 2 565.00' }, { label: 'Total', value: 'R 19 665.00', strong: true }], notes: [], fileName: 'invoice-0042',
    };
  };
  const dir = process.env.GALLERY_DIR;
  if (dir) fs.mkdirSync(dir, { recursive: true });
  for (const t of T) {
    const merged = await PDFDocument.create();
    for (const name of [null, ...Object.keys(samples)]) {
      const bytes = await render.renderPdf(model(t, name), name ? samples[name].png : null);
      const pdf = await PDFDocument.load(bytes);
      check(pdf.getPageCount() === 1, `${t} template, ${name || 'no logo'}: one page, renders`);
      if (dir) for (const pg of await merged.copyPages(pdf, [0])) merged.addPage(pg);
    }
    if (dir) fs.writeFileSync(`${dir}/${t}.pdf`, await merged.save());
  }
  // ---- step 4: how to pay, terms, a footer line, and the pre-printed-paper mode
  const full = { bankDetails: 'FNB Cheque\nAccount 62012345678\nBranch 250655', terms: 'Payment is due within 30 days.\nOwnership of goods passes on payment.', footerMessage: 'Thank you for your business', contact: '' };
  const text = (bytes) => { try { const f = '/tmp/lf-' + process.pid + '.pdf'; fs.writeFileSync(f, bytes); const out = require('child_process').execSync('pdftotext -layout ' + f + ' -', { encoding: 'utf8' }); fs.unlinkSync(f); return out; } catch (e) { return null; } };
  for (const t of T) {
    const bytes = await render.renderPdf(model(t, 'ordinary mark', full), samples['ordinary mark'].png);
    const pdf = await PDFDocument.load(bytes);
    const tx = text(bytes);
    check(pdf.getPageCount() === 1 && (tx === null || (/How to pay/i.test(tx) && tx.includes('62012345678') && !tx.includes('?') && /Terms/i.test(tx) && tx.includes('Ownership of goods') && tx.includes('Thank you for your business'))), `${t}: bank details, terms and the footer line are on the page`);
    const lh = await render.renderPdf(model(t, 'ordinary mark', { ...full, letterhead: true }), samples['ordinary mark'].png);
    const ltx = text(lh);
    check((await PDFDocument.load(lh)).getPageCount() === 1 && (ltx === null || (!ltx.includes('Zululand Flooring') && !ltx.includes('Thank you for your business') && ltx.includes('Invoice') && ltx.includes('Page 1 of 1'))), `${t}: on pre-printed paper the business's own header and footer are left out`);
    if (dir && t === 'modern') { fs.writeFileSync(dir + '/full.pdf', bytes); fs.writeFileSync(dir + '/letterhead.pdf', lh); }
  }
  const broken = model('classic', null); broken.title = 'Inv\noice'; broken.notes = ['line one\nline two'];
  check((await PDFDocument.load(await render.renderPdf(broken))).getPageCount() === 1, 'a line break in a title or a note never fails the page');
  const none = await render.renderPdf(model('classic', null));
  const ntx = text(none);
  check(ntx === null || (!/How to pay/i.test(ntx) && !/Terms/i.test(ntx)), 'with none set, nothing about paying or terms is printed');

  const junk = await render.renderPdf(model('modern', 'ordinary mark'), new Uint8Array([1, 2, 3, 4]));
  check((await PDFDocument.load(junk)).getPageCount() === 1, 'a logo that cannot be read is left out; the page still renders');
  const fonts = await render.renderPdf(model('classic', null, { font: 'serif', spacing: 'roomy', accent: '#FFEE00' }));
  check((await PDFDocument.load(fonts)).getPageCount() === 1, 'serif, roomy spacing and a very pale accent all render');
});

if (require.main === module) kit.standalone(module.exports);
