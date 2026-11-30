// ONE ROUTE TO A PAGE (worker/src/engine/print.ts, print-render.ts). Pinned: a record and a report are turned into the same neutral print model by reading through the SAME capability the screen uses; every printed figure equals the figure
// the view or report holds (the printed total IS the view's total); a customer's name and details are on an invoice; a member who may not see a record cannot print it, and a cost the screen hides prints as a dash; the renderer makes a real PDF,
// runs a long table over several pages, lays a wide table on a landscape page, and never fails on a character the font cannot draw; an unknown report is refused with the list of printable ones; a kind with no mapping of its own still prints.
const kit = require('./engine-kit.js');
const { PDFDocument } = require('pdf-lib');

module.exports = kit.guard('engine print', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts } = eng;
  const print = kit.bundle('engine/print.ts', 'print');
  const render = kit.bundle('print-render.ts', 'printrender');
  const outer = kit.bundle('engine-print.ts', 'engineprint');
  const auth = kit.bundle('auth.ts', 'auth');
  const door = kit.bundle('engine/print-door.ts', 'printdoor');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  await facts.setBusinessProfile(w.env, { legalName: 'Zululand Flooring (Pty) Ltd', address: '5 Industrial Road, Empangeni', vatRegistered: true, vatNumber: '4123456789' }, CTX);
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const blind = { email: 'x@example.com', caps: ['can_make_quotes'] };   // may see quotes and jobs; not invoices, not costs
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };

  const cust = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Nkosi Properties', roles: ['customer'], contact: { address: '2 Anchor Street, Richards Bay', vatNumber: '4999111222' } }, CTX)).id;
  const lines = [{ description: 'Vinyl plank 4mm supplied and fitted to the lobby floor, including all trims', quantityMilli: 24500, unit: 'm2', unitPriceMinor: 38000, taxBp: 1500 }, { description: 'Skirting – 2.4m lengths “painted”', quantityMilli: 12000, unit: 'each', unitPriceMinor: 9500, taxBp: 1500 }];
  const inv = await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: cust, currency: 'ZAR', issuedOn: '2026-11-20', lines }, CTX);
  await facts.recordPayment(w.env, { direction: 'in', partyId: cust, amountMinor: 200000, currency: 'ZAR', occurredOn: '2026-11-25', method: 'eft', allocations: [{ documentId: inv.id, amountMinor: 200000 }] }, CTX);

  // ---- a record: the figures printed are the figures the view holds
  const view = (await eng.operations.invokeRead(w.env, owner, 'records.get', { kind: 'document', id: inv.id })).result;
  const f = (k) => view.fields.find((x) => x.key === k).value;
  const o = await print.printRecord(w.env, owner, 'document', inv.id);
  check(o.status === 'ok' && o.model.title === 'Invoice' && o.model.business.name === 'Zululand Flooring (Pty) Ltd' && o.model.business.lines.some((l) => l.includes('4123456789')), 'an invoice prints with the business details');
  check(o.model.to && o.model.to.lines[0] === 'Nkosi Properties' && o.model.to.lines.some((l) => l.includes('Anchor Street')) && o.model.to.lines.some((l) => l.includes('4999111222')), 'the customer\'s name, address and VAT number are on it');
  const tot = (label) => (o.model.totals.find((t) => t.label === label) || {}).value;
  check(tot('Subtotal') === print.rand(f('netMinor')) && tot('VAT') === print.rand(f('taxMinor')) && tot('Total') === print.rand(f('grossMinor')) && tot('Paid') === print.rand(f('allocatedMinor')) && tot('Balance due') === print.rand(f('outstandingMinor')), 'every printed total is the view\'s own figure');
  const rows = o.model.tables[0].rows;
  check(rows.length === 2 && rows[0][1] === '24.5' && rows[0][5] === print.rand(Math.round(24500 * 38000 / 1000)) && rows[1][4] === '15%', 'lines print their quantity, VAT rate and the engine\'s own line total');

  // ---- the page itself
  const bytes = await render.renderPdf(o.model);
  const pdf = await PDFDocument.load(bytes);
  check(Buffer.from(bytes.slice(0, 5)).toString() === '%PDF-' && pdf.getPageCount() === 1 && Math.round(pdf.getPage(0).getWidth()) === 595, 'the renderer makes a real one-page A4 PDF (characters the font cannot draw do not break it)');
  const long = { ...o.model, tables: [{ ...o.model.tables[0], rows: Array.from({ length: 90 }, (_, i) => [`Line ${i + 1} `.repeat(8), '1', 'each', 'R1.00', '15%', 'R1.00']) }] };
  const longPdf = await PDFDocument.load(await render.renderPdf(long));
  check(longPdf.getPageCount() >= 3, `a long table runs over several pages (${longPdf.getPageCount()})`);

  // ---- what a member may not see cannot be printed
  const hidden = await print.printRecord(w.env, blind, 'document', inv.id);
  check(hidden.status !== 'ok', 'a member who may not see the invoice cannot print it');
  const none = await print.printRecord(w.env, owner, 'document', 99999);
  check(none.status !== 'ok', 'a record that does not exist is not printed');

  // ---- a record with no mapping of its own still prints
  const party = await print.printRecord(w.env, owner, 'party', cust);
  check(party.status === 'ok' && party.model.tables[0].rows.some((r) => r[1] === 'Nkosi Properties'), 'a kind with no print mapping prints its facts as a list');

  // ---- reports
  const ar = (await eng.operations.invokeRead(w.env, owner, 'reports.aged_receivables', { asOf: '2026-12-31' })).result;
  const pa = await print.printReport(w.env, owner, 'aged_receivables', { asOf: '2026-12-31' });
  check(pa.status === 'ok' && pa.model.tables[0].foot[0].at(-1) === print.rand(ar.totalMinor) && pa.model.tables[0].rows.length === ar.rows.length && pa.model.subtitle === 'as at 2026-12-31', 'the aged report prints the report\'s own total, as at its date');
  const widePdf = await PDFDocument.load(await render.renderPdf(pa.model));
  check(Math.round(widePdf.getPage(0).getWidth()) === 842, 'a wide table is laid on a landscape page');
  const job = await facts.createJob(w.env, { partyId: cust, description: 'Lobby floor' }, CTX);
  const full = await print.printReport(w.env, owner, 'job_profit', {});
  const part = await print.printReport(w.env, blind, 'job_profit', {});
  check(full.status === 'ok' && part.status === 'ok' && part.model.tables[0].rows.every((r) => r[4] === '-' && r[5] === '-' && r[6] === '-'), 'a member who may not see costs prints a dash where the cost and profit would be');
  for (const r of ['change', 'monthly']) {
    const p = await print.printReport(w.env, owner, r, {});
    check(p.status === 'ok' && (await PDFDocument.load(await render.renderPdf(p.model))).getPageCount() >= 1, `the ${r} report prints`);
  }
  const unknown = await print.printReport(w.env, owner, 'nonsense', {});
  check(unknown.status === 'refused' && unknown.code === 'not_found' && unknown.message.includes('aged_receivables'), 'an unknown report is refused with the list of printable ones');
  // ---- the doors: what is asked for, and a link that carries who it was made for
  const ask = (q) => door.parsePrintAsk(new URL('https://x.example/engine/export?' + q));
  check(ask('format=pdf&record=document/5').record === 'document/5' && ask('format=pdf&report=aged_receivables&asOf=2026-12-31').params.asOf === '2026-12-31', 'a record or a report (with its own parameters) is asked for in one way');
  check(ask('record=document/5').error && ask('format=pdf').error && ask('format=pdf&record=document/5&report=monthly').error && ask('format=pdf&record=../etc').error, 'a request that does not say what to print, or says two things, or is malformed, is refused');
  const linkPath = door.printLinkPath({ record: 'document/' + inv.id }, owner);
  const opened = await door.openPrintLink(w.env, linkPath);
  check(/^\/engine\/print\/[A-Za-z0-9_-]+\/pdf$/.test(linkPath) && opened.status === 'ok' && opened.model.title === 'Invoice' && opened.model.totals.some((t) => t.label === 'Total' && t.value === print.rand(f('grossMinor'))), 'a link opens the same page, from what it carries');
  const weak = await door.openPrintLink(w.env, door.printLinkPath({ record: 'document/' + inv.id }, blind));
  check(weak.status !== 'ok', 'a link made by a member who may not see the invoice opens nothing');
  check((await door.openPrintLink(w.env, '/engine/print/not-json/pdf')).status !== 'ok' && (await door.openPrintLink(w.env, '/engine/print/' + Buffer.from('{}').toString('base64url') + '/pdf')).status !== 'ok', 'a garbled link opens nothing');
  const res = await outer.pdfResponse(o.model);
  check(res.headers.get('Content-Type') === 'application/pdf' && res.headers.get('Cache-Control').includes('no-store') && res.headers.get('Content-Disposition').includes('invoice-'), 'the page is answered as a PDF that is never stored');

  // ---- the stationery on the page, and a preview of unsaved choices
  check(o.model.brand.template === 'classic' && o.model.brand.accent === '#1F3A5F' && o.model.brand.logo === null && o.model.brand.terms === null, 'a business with no stationery set prints in the default look');
  await facts.setBrand(w.env, { template: 'modern', bankDetails: 'FNB 62012345678', invoiceTerms: 'Pay within 30 days.', quotationTerms: 'Valid for 14 days.' }, CTX);
  const dressed = await print.printRecord(w.env, owner, 'document', inv.id);
  check(dressed.model.brand.template === 'modern' && dressed.model.brand.bankDetails === 'FNB 62012345678' && dressed.model.brand.terms === 'Pay within 30 days.', 'an invoice carries the recorded template, its bank details and its own terms');
  const rpt = await print.printReport(w.env, owner, 'aged_receivables', {});
  check(rpt.model.brand.template === 'modern' && rpt.model.brand.bankDetails === null && rpt.model.brand.terms === null, 'a report carries the look but never bank details or terms');
  const before = await eng.brand.currentBrand(w.env);
  const pv = await print.printRecord(w.env, owner, 'document', inv.id, { template: 'minimal', accentColour: '#C0392B', font: 'serif' });
  check(pv.model.brand.template === 'minimal' && pv.model.brand.accent === '#C0392B' && pv.model.brand.font === 'serif' && pv.model.brand.bankDetails === 'FNB 62012345678', 'a preview lays unsaved choices over the recorded brand');
  check(JSON.stringify(await eng.brand.currentBrand(w.env)) === JSON.stringify(before), 'a preview records nothing');
  const askOf = (q) => door.parsePrintAsk(new URL('https://x.example/engine/export/link?format=pdf&record=document/' + inv.id + q));
  const good = askOf('&preview=' + encodeURIComponent(JSON.stringify({ template: 'minimal' })));
  check(good.record && good.preview && good.preview.template === 'minimal', 'a preview is read from the request');
  check(askOf('&preview=' + encodeURIComponent(JSON.stringify({ template: 'fancy' }))).error && askOf('&preview=not-json').error, 'a bad preview is refused in words');
  check((await door.printAsked(w.env, owner, good)).status === 'ok', 'the owner may preview');
  check((await door.printAsked(w.env, { email: 'x@example.com', caps: ['can_make_quotes', 'can_know_jobs'] }, good)).status === 'refused', 'a member who cannot set the stationery cannot preview it');
  const pvOpened = await door.openPrintLink(w.env, door.printLinkPath(good, owner));
  check(pvOpened.status === 'ok' && pvOpened.model.brand.template === 'minimal', 'a signed link carries the preview (it is part of what is signed)');

  // ---- the customer's link: one document, no member, only kinds meant for outsiders
  const sup = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Timber Supplies', roles: ['supplier'] }, CTX)).id;
  const bill = await facts.recordDocument(w.env, { kind: 'supplier_invoice', direction: 'buy', partyId: sup, currency: 'ZAR', issuedOn: '2026-11-21', supplierInvoiceNumber: 'TS-9', lines: [{ description: 'Pine', quantityMilli: 1000, unit: 'ea', unitPriceMinor: 10000, taxBp: 1500 }] }, CTX);
  const quote = await facts.recordDocument(w.env, { kind: 'quotation', direction: 'sell', partyId: cust, currency: 'ZAR', issuedOn: '2026-11-22', validUntil: '2026-12-22', lines }, CTX);
  const shared = await door.shareAsked(w.env, owner, 'document/' + inv.id);
  check(shared.status === 'ok' && shared.id === inv.id && /Invoice/.test(shared.title) && shared.businessName === 'Zululand Flooring (Pty) Ltd' && shared.fileName.endsWith('.pdf'), 'the owner can make a link for an invoice');
  const sharePath = door.shareLinkPath(inv.id);
  check(/^\/engine\/share\/[A-Za-z0-9_-]+\/pdf$/.test(sharePath) && Buffer.from(sharePath.split('/')[3], 'base64url').toString() === JSON.stringify({ d: inv.id }), 'the link names the one document and nothing else: no member, no permission, no choices');
  const theirs = await door.openShareLink(w.env, sharePath);
  check(theirs.status === 'ok' && theirs.model.kind === 'invoice' && theirs.model.totals.some((t) => t.label === 'Total' && t.value === print.rand(f('grossMinor'))), 'the customer sees the invoice with no sign-in');
  check(theirs.model.brand.template === 'modern' && theirs.model.brand.bankDetails === 'FNB 62012345678', 'it is dressed in the business\'s stationery, with its bank details');
  check((await door.openShareLink(w.env, door.shareLinkPath(quote.id))).status === 'ok', 'a quotation can be shared too');
  check((await door.shareAsked(w.env, owner, 'document/' + bill.id)).status === 'refused' && (await door.openShareLink(w.env, door.shareLinkPath(bill.id))).status === 'refused', 'a supplier\'s bill is the business\'s own paperwork: it cannot be shared, and a link made for it opens nothing');
  check((await door.openShareLink(w.env, door.shareLinkPath(99999))).status === 'refused' && (await door.shareAsked(w.env, owner, 'document/99999')).status === 'refused', 'a document that does not exist cannot be shared or opened');
  check((await door.shareAsked(w.env, blind, 'document/' + inv.id)).status === 'refused', 'a member who may not see the invoice cannot make a link for it');
  check((await door.shareAsked(w.env, owner, 'party/' + cust)).status === 'refused' && (await door.shareAsked(w.env, owner, null)).status === 'refused', 'only a document can be shared');
  const opens = async (p) => (await door.openShareLink(w.env, p)).status;
  check(await opens('/engine/share/not-json/pdf') === 'refused' && await opens('/engine/share/' + Buffer.from('{"d":"7"}').toString('base64url') + '/pdf') === 'refused' && await opens('/engine/share/' + Buffer.from('{"d":-1}').toString('base64url') + '/pdf') === 'refused' && await opens('/engine/print/x/pdf') === 'refused', 'a damaged link opens nothing');
  const page = await outer.handleSharedPage(w.env, new URL('https://x.example' + sharePath));
  check(page.status === 200 && page.headers.get('Content-Type') === 'application/pdf' && page.headers.get('X-Robots-Tag').includes('noindex') && page.headers.get('Cache-Control').includes('no-store'), 'the customer\'s page is a PDF that search engines are told to leave alone');
  const gone = await outer.handleSharedPage(w.env, new URL('https://x.example' + door.shareLinkPath(99999)));
  check(gone.status === 404, 'a link to nothing is a plain not found');
  w.env.SESSION_SECRET = 'test-secret-for-links';
  const mint = await outer.handlePrintDoor(w.env, new URL('https://x.example/engine/export/share?record=document/' + inv.id), owner);
  const minted = await mint.json();
  check(mint.status === 200 && minted.result.url.startsWith('https://x.example' + sharePath + '?sig=') && minted.result.expiresInSeconds === 60 * 24 * 3600 && /Invoice/.test(minted.result.title), 'the door answers with a link good for sixty days');
  void job;
});

if (require.main === module) kit.standalone(module.exports);
