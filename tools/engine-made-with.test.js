// "POWERED BY THE OFFICE" (worker/src/made-with.ts). Pinned: the line is on every printed page, on the page of a quotation, the card's page and a link that has ended; it leads to the one address in the settings, and is words only when there is none or it is not a plain https address; a long
// business name keeps clear of it; the business's own footer message, terms and details stay as they were.
const kit = require('./engine-kit.js');
const { PDFDocument, PDFName, StandardFonts } = require('pdf-lib');
module.exports = kit.guard('made with', async ({ check }) => {
  const M = kit.bundle('made-with.ts', 'made-with'), R = kit.bundle('print-render.ts', 'made-render'), Q = kit.bundle('quote-page.ts', 'made-quote'), C = kit.bundle('card-page.ts', 'made-card'), S = kit.bundle('short-links.ts', 'made-short'), L = kit.bundle('card-link.ts', 'made-link');
  const helv = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica), widthOf = (t) => helv.widthOfTextAtSize(t, 8);
  const SITE = 'https://site.example/';
  check(M.officeSite({ OFFICE_SITE: ' https://site.example ' }) === SITE && M.officeSite({}) === null && M.officeSite(undefined) === null, 'the address is the one in the settings, or none');
  check(['http://site.example', 'javascript:alert(1)', 'site.example', 'https://a:b@site.example', 'https://localhost', '  '].every((x) => M.officeSite({ OFFICE_SITE: x }) === null), 'anything but a plain https address is no address');

  // ---- a printed page: what is written, where, and what can be tapped
  const brand = { template: 'classic', accent: '#1F3A5F', font: 'sans', spacing: 'standard', contact: '', letterhead: false, bankDetails: null, footerMessage: 'Thank you for your business', terms: null, logo: null };
  const model = (more = {}, name = 'Naidoo Flooring') => ({ title: 'Invoice', subtitle: '#1', kind: 'invoice', business: { name, lines: [] }, brand: { ...brand, ...more }, to: null, meta: [], tables: [{ heading: null, columns: [{ label: 'What', align: 'left', weight: 1 }], rows: Array.from({ length: 80 }, (_, i) => [`Line ${i}`]), foot: [] }], totals: [], notes: [], fileName: 'invoice-1' });
  const read = async (m, site) => {
    const doc = await PDFDocument.load(await R.renderPdf(m, null, site)), zlib = require('zlib');
    return doc.getPages().map((p) => {
      const c = doc.context.lookup(p.node.get(PDFName.of('Contents'))), parts = c.asArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
      const ops = parts.map((s) => { const b = Buffer.from(s.getContents()); try { return zlib.inflateSync(b).toString('latin1'); } catch { return b.toString('latin1'); } }).join('\n');
      const words = [...ops.matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)].map((x) => ({ x: Number(x[1]), y: Number(x[2]), text: Buffer.from(x[3], 'hex').toString('latin1') }));
      const links = (p.node.Annots()?.asArray() ?? []).map((r) => doc.context.lookup(r)).map((a) => ({ uri: a.lookup(PDFName.of('A')).lookup(PDFName.of('URI')).asString(), rect: a.lookup(PDFName.of('Rect')).asArray().map((n) => n.asNumber()) }));
      return { words, links };
    });
  };
  for (const [t, m] of [['classic', model()], ['modern', model({ template: 'modern' })], ['minimal serif', model({ template: 'minimal', font: 'serif' })], ['pre-printed paper', model({ letterhead: true })]]) {
    const pages = await read(m, SITE);
    check(pages.length > 1 && pages.every((p) => { const w = p.words.filter((x) => x.text === M.MADE_WITH); return w.length === 1 && p.links.length === 1 && p.links[0].uri === SITE && p.links[0].rect[0] < w[0].x && p.links[0].rect[1] < w[0].y && p.links[0].rect[3] > w[0].y; }), `${t}: every page says it once, and a tap on it opens the website`);
  }
  const plain = await read(model(), null);
  check(plain.every((p) => p.words.some((x) => x.text === M.MADE_WITH) && p.links.length === 0), 'with no website the words stand, and nothing can be tapped');
  check(plain.every((p) => p.words.some((x) => x.text === 'Naidoo Flooring' && x.y < 40) && p.words.some((x) => x.text === 'Thank you for your business')), 'the business\'s own name and message are still at the foot');
  const foot = (await read(model({}, 'The Very Long Name Of A Flooring And Blinds And Carpet Company (Pty) Ltd trading as Something')))[0].words.filter((x) => x.y < 40), own = foot.find((x) => x.x < 45);
  check(own && own.text.endsWith('...') && widthOf(own.text) + own.x < 250, `a long name is cut before the line in the middle (${own && own.text})`);

  // ---- the pages behind a link
  const offer = { title: 'Quotation #1', from: 'Naidoo', to: 'Jenny', accent: '#1F3A5F', meta: [], options: [], state: 'open', chosen: null, terms: 'Half now.', contact: '031 000 0000' };
  const card = { name: 'Naidoo', accent: '#1F3A5F', design: 'light', services: [] };
  const ended = await S.linkEnded({ OFFICE_SITE: SITE }).text(), off = await L.cardOff({ OFFICE_SITE: SITE }).text();
  for (const [what, html] of [['a quotation', Q.quoteHtml(offer, (p) => p, SITE)], ['the business card', C.cardHtml(card, '/c/a', 'https://x.example', SITE)], ['a link that ended', ended], ['a card that is off', off]])
    check((html.match(/href="https:\/\/site\.example\/" rel="noopener">Powered by The Office<\/a>/g) || []).length === 1 && html.indexOf('Powered by') > html.lastIndexOf('<p>'), `${what}: the line is there once, last, and opens the website`);
  const opt = (name, photos) => ({ name, lines: [], net: '', tax: null, total: 'R1.00', photos }), pic = [{ n: 0, kind: 'sample', caption: '' }], duo = (a, b) => /class="duo rows"/.test(Q.quoteHtml({ ...offer, options: [opt('Oak', a), opt('Ash', b)] }, (p) => p));
  check(duo(pic, []) && duo([], pic) && !duo(pic, pic) && !duo([], []), 'a photo for only one of two options puts them one under the other, so neither has a hole in it');
  const bare = Q.quoteHtml(offer, (p) => p); check(/Powered by The Office<\/div>/.test(bare) && !/class="office"[^>]*href/.test(bare) && bare.indexOf('Powered by') > bare.indexOf('031 000 0000'), 'with no website a quotation says it without a link, under the business\'s own details');
  check(!C.cardContact(card, 'https://x.example/c/a').includes('Powered'), 'the contact a phone saves is the business\'s alone');
});
if (require.main === module) kit.standalone(module.exports);
