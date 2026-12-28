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
  const stmt = await print.printReport(w.env, owner, 'statement', { partyId: String(cust), from: '2020-01-01', to: '2030-12-31' });
  const owedNow = (await eng.operations.invokeRead(w.env, owner, 'receivables.query', { partyId: cust })).result;
  check(stmt.status === 'ok' && stmt.model.to.lines[0] === owedNow.party.name && stmt.model.totals[0].value === print.rand(owedNow.totalMinor - owedNow.unappliedCreditMinor) && stmt.model.tables[0].rows[0][1] === 'Balance brought forward', `a customer's statement prints with the balance the ledger gives (${JSON.stringify(stmt.model ? stmt.model.totals : stmt)})`);
  const stmtPdf = await render.renderPdf(stmt.model); check((await PDFDocument.load(stmtPdf)).getPageCount() >= 1, 'and draws as a page'); if (process.env.KEEP_PDF) require('fs').writeFileSync(process.env.KEEP_PDF, stmtPdf);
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

  // ---- the customer's link: one document and one recorded share; only kinds meant for outsiders; opens are noted; it can be stopped
  const sup = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Timber Supplies', roles: ['supplier'] }, CTX)).id;
  const bill = await facts.recordDocument(w.env, { kind: 'supplier_invoice', direction: 'buy', partyId: sup, currency: 'ZAR', issuedOn: '2026-11-21', supplierInvoiceNumber: 'TS-9', lines: [{ description: 'Pine', quantityMilli: 1000, unit: 'ea', unitPriceMinor: 10000, taxBp: 1500 }] }, CTX);
  const quote = await facts.recordDocument(w.env, { kind: 'quotation', direction: 'sell', partyId: cust, currency: 'ZAR', issuedOn: '2026-11-22', validUntil: '2026-12-22', lines }, CTX);
  const TTL = 60 * 24 * 3600 * 1000;
  const BROWSER = 'Mozilla/5.0 (Linux; Android 14; SM-S926B) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';
  const shares = eng.shares;
  const made = await door.makeShare(w.env, owner, 'document/' + inv.id, TTL);
  check(made.status === 'ok' && /^[0-9a-f]{16}$/.test(made.shareId) && /Invoice/.test(made.title) && made.businessName === 'Zululand Flooring (Pty) Ltd' && made.fileName.endsWith('.pdf'), 'the owner can make a link for an invoice');
  const decoded = JSON.parse(Buffer.from(made.path.split('/')[3], 'base64url').toString());
  check(/^\/engine\/share\/[A-Za-z0-9_-]+\/pdf$/.test(made.path) && JSON.stringify(Object.keys(decoded).sort()) === '["d","s"]' && decoded.d === inv.id && decoded.s === made.shareId, 'the link names the one document and its share, and nothing else: no member, no permission, no choices');
  let list = await shares.sharesOf(w.env, inv.id);
  check(list.length === 1 && list[0].status === 'active' && list[0].opens === 0 && list[0].createdBy === 'owner@example.com' && Date.parse(list[0].expiresAt) > Date.now() + TTL - 60000, 'making the link is recorded: who made it, and when it stops');
  const theirs = await door.openShareLink(w.env, made.path, { userAgent: BROWSER });
  check(theirs.status === 'ok' && theirs.model.kind === 'invoice' && theirs.model.totals.some((t) => t.label === 'Total' && t.value === print.rand(f('grossMinor'))), 'the customer sees the invoice with no sign-in');
  check(theirs.model.brand.template === 'modern' && theirs.model.brand.bankDetails === 'FNB 62012345678', 'it is dressed in the business\'s stationery, with its bank details');
  list = await shares.sharesOf(w.env, inv.id);
  check(list[0].opens === 1 && list[0].firstOpenedAt && list[0].lastOpenedAt, 'the first open is recorded');
  await door.openShareLink(w.env, made.path, { userAgent: BROWSER });
  check((await shares.sharesOf(w.env, inv.id))[0].opens === 1, 'opening it again straight away is not recorded again');
  for (const bot of ['WhatsApp/2.24.3.77 A', 'facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; Googlebot/2.1)', 'curl/8.4.0', '', null]) await door.openShareLink(w.env, made.path, { userAgent: bot });
  check((await shares.sharesOf(w.env, inv.id))[0].opens === 1, 'a link-preview robot, a crawler or an unknown visitor is not counted as the customer opening it');
  check(shares.looksLikeRobot('WhatsApp/2.24') && shares.looksLikeRobot(null) && !shares.looksLikeRobot(BROWSER) && !shares.looksLikeRobot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'), 'robots are told from browsers');
  const hist = (await eng.operations.invokeRead(w.env, owner, 'records.get', { kind: 'document', id: inv.id })).result.history.map((h) => h.type);
  check(hist.includes('document.shared') && hist.includes('document.share_opened'), 'the document\'s own history shows the link being made and opened');
  const quoteShare = await door.makeShare(w.env, owner, 'document/' + quote.id, TTL);
  check(quoteShare.status === 'ok' && (await door.openShareLink(w.env, quoteShare.path, { userAgent: BROWSER })).status === 'ok', 'a quotation can be shared too');
  const billTry = await door.makeShare(w.env, owner, 'document/' + bill.id, TTL);
  check(billTry.status === 'refused' && (await shares.sharesOf(w.env, bill.id)).length === 0, 'a supplier\'s bill is the business\'s own paperwork: it cannot be shared, and nothing is recorded');
  const forged = '/engine/share/' + Buffer.from(JSON.stringify({ d: bill.id, s: made.shareId })).toString('base64url') + '/pdf';
  check((await door.openShareLink(w.env, forged, { userAgent: BROWSER })).status === 'refused', 'a link that pairs a real share with another document opens nothing');
  check((await door.makeShare(w.env, owner, 'document/99999', TTL)).status === 'refused' && (await door.makeShare(w.env, blind, 'document/' + inv.id, TTL)).status === 'refused', 'a document that does not exist, or one the member cannot see, cannot be shared');
  check((await door.makeShare(w.env, owner, 'party/' + cust, TTL)).status === 'refused' && (await door.makeShare(w.env, owner, null, TTL)).status === 'refused', 'only a document can be shared');
  const opens = async (p) => (await door.openShareLink(w.env, p, { userAgent: BROWSER })).status;
  const enc = (o) => '/engine/share/' + Buffer.from(JSON.stringify(o)).toString('base64url') + '/pdf';
  check(await opens('/engine/share/not-json/pdf') === 'refused' && await opens(enc({ d: inv.id })) === 'refused' && await opens(enc({ d: inv.id, s: 'ffffffffffffffff' })) === 'refused' && await opens(enc({ d: '7', s: made.shareId })) === 'refused' && await opens('/engine/print/x/pdf') === 'refused', 'a damaged link, an old link with no share, or a share that never existed opens nothing');
  check((await door.openShareLink(w.env, made.path, { userAgent: BROWSER, now: Date.now() + TTL + 1000 })).status === 'refused', 'a link past its end date opens nothing');
  check((await shares.sharesOf(w.env, inv.id, Date.now() + TTL + 1000))[0].status === 'expired', 'and is shown as expired');

  // stopping a link
  const second = await door.makeShare(w.env, owner, 'document/' + inv.id, TTL);
  check((await door.revokeShares(w.env, blind, { documentId: inv.id, shareId: made.shareId })).status === 'refused' && (await shares.sharesOf(w.env, inv.id)).every((s) => s.status === 'active'), 'a member who cannot see the document cannot stop its links');
  const stop = await door.revokeShares(w.env, owner, { documentId: inv.id, shareId: made.shareId, reason: 'sent to the wrong person' });
  check(stop.status === 'ok' && stop.revoked === 1, 'the owner stops one link');
  check(await opens(made.path) === 'refused' && await opens(second.path) === 'ok', 'the stopped link opens nothing; the other still opens');
  const after = await shares.sharesOf(w.env, inv.id);
  const stopped = after.find((s) => s.shareId === made.shareId);
  check(stopped.status === 'revoked' && stopped.revokedBy === 'owner@example.com' && stopped.reason === 'sent to the wrong person' && stopped.opens === 1, 'what was recorded stays: who stopped it, why, and the open that happened before');
  check((await door.revokeShares(w.env, owner, { documentId: inv.id, shareId: made.shareId })).status === 'refused', 'stopping a stopped link says so');
  check((await door.revokeShares(w.env, owner, { documentId: inv.id, shareId: 'ffffffffffffffff' })).status === 'refused' && (await door.revokeShares(w.env, owner, { shareId: made.shareId })).status === 'refused', 'an unknown link or a missing document is refused');
  const all = await door.revokeShares(w.env, owner, { documentId: inv.id });
  check(all.status === 'ok' && all.revoked === 1 && await opens(second.path) === 'refused', 'with no link named, every active link of the document is stopped');
  check((await door.revokeShares(w.env, owner, { documentId: inv.id })).revoked === 0, 'and with none active nothing is changed');

  // the read the app uses
  const rd = await eng.operations.invokeRead(w.env, owner, 'document.shares', { documentId: inv.id });
  check(rd.status === 'ok' && rd.result.shares.length === 2 && rd.result.shares.every((x) => x.status === 'revoked'), 'whoever can see the document can list its links');
  check((await eng.operations.invokeRead(w.env, blind, 'document.shares', { documentId: inv.id })).status === 'refused' && (await eng.operations.invokeRead(w.env, owner, 'document.shares', { documentId: 'x' })).status === 'refused', 'and nobody else can, and the request is checked');

  // the cap on recorded opens
  const capped = await door.makeShare(w.env, owner, 'document/' + quote.id, TTL);
  for (let i = 0; i < 45; i++) await facts.noteShareOpened(w.env, { documentId: quote.id, shareId: capped.shareId, userAgent: BROWSER }, { actorEmail: null }).catch(() => false);
  const nowOpens = (await shares.sharesOf(w.env, quote.id)).find((x) => x.shareId === capped.shareId).opens;
  check(nowOpens <= 1, 'repeats within half an hour never pile up in the books');
  const base = { shareId: 'a', documentId: 1, createdAt: '', createdBy: null, expiresAt: '', status: 'active', revokedAt: null, revokedBy: null, reason: null, opens: 0, firstOpenedAt: null, lastOpenedAt: null };
  const later = '2026-11-30 10:00:00', t = Date.parse('2026-11-30T10:00:00Z');
  check(shares.shouldRecordOpen(base, BROWSER, t) && !shares.shouldRecordOpen({ ...base, opens: 40 }, BROWSER, t) && !shares.shouldRecordOpen({ ...base, opens: 1, lastOpenedAt: later }, BROWSER, t + 29 * 60000) && shares.shouldRecordOpen({ ...base, opens: 1, lastOpenedAt: later }, BROWSER, t + 31 * 60000) && !shares.shouldRecordOpen({ ...base, status: 'revoked' }, BROWSER, t), 'an open is recorded unless it is a robot, within half an hour of the last, past the cap of forty, or on a stopped link');
  check((await eng.verifyIntegrity(w.env)).ok === true, 'the books still verify with share events in them');

  const page = await outer.handleSharedPage(w.env, new URL('https://x.example' + quoteShare.path + '?pdf=1'), BROWSER);   // the page itself: capability-quote-options.test.js
  check(page.status === 200 && page.headers.get('Content-Type') === 'application/pdf' && page.headers.get('X-Robots-Tag').includes('noindex') && page.headers.get('Cache-Control').includes('no-store'), 'the customer\'s page is a PDF that search engines are told to leave alone');
  const gone = await outer.handleSharedPage(w.env, new URL('https://x.example' + made.path), BROWSER);
  check(gone.status === 404, 'a stopped link is a plain not found');
  w.env.SESSION_SECRET = 'test-secret-for-links';
  const mint = await outer.handlePrintDoor(w.env, new URL('https://x.example/engine/export/share?record=document/' + inv.id), owner);
  const minted = await mint.json();
  check(mint.status === 200 && minted.result.url.includes('/d/invoice-') && /^[0-9a-f]{16}$/.test(minted.result.shareId) && minted.result.expiresInSeconds === 60 * 24 * 3600 && /Invoice/.test(minted.result.title), 'the door answers with a link good for sixty days');
  const rv = await outer.handleShareRevoke(new Request('https://x.example/engine/shares/revoke', { method: 'POST', body: JSON.stringify({ documentId: inv.id, shareId: minted.result.shareId }) }), w.env, owner);
  check(rv.status === 200 && (await rv.json()).result.revoked === 1, 'the stop door stops it');
  check((await outer.handleShareRevoke(new Request('https://x.example/engine/shares/revoke', { method: 'POST', body: 'nope' }), w.env, owner)).status === 422 && (await outer.handleShareRevoke(new Request('https://x.example/engine/shares/revoke', { method: 'GET' }), w.env, owner)).status === 405, 'a bad request to it is refused in words');
  // ---- a link a customer will trust, to the customer (Pierre, 2026-12-24: "it doesnt open to the customers number, it sends a massive suspicious looking link") ----
  const S = kit.bundle('short-links.ts', 'short-links');
  const inv2 = await (await outer.handlePrintDoor(w.env, new URL('https://x.example/engine/export/share?record=document/' + inv.id), owner)).json(), sh = inv2.result;
  check(/^https:\/\/x\.example\/d\/invoice-[0-9]+-[a-hjkmnp-z2-9]{10}$/.test(sh.url) && sh.url.length < 60, `the link is short and says what it is (${sh.url})`);
  check(typeof sh.to === 'string' && sh.message.startsWith(`Hi ${sh.to}\n\nHere is invoice #`) && /from Zululand Flooring/.test(sh.message) && /(still to be paid|paid in full)/.test(sh.message) && !/undefined|null|Minor/.test(sh.message), `the message is to the customer, by name, and says what is owed (${JSON.stringify(sh.message)})`);
  const longOne = await S.expand(new Request(sh.url, { headers: { 'User-Agent': BROWSER, Cookie: 'office_session=abc' } }), w.env);
  check(longOne && new URL(longOne.url).pathname.startsWith('/engine/share/') && new URL(longOne.url).searchParams.get('sig') && !longOne.headers.get('Cookie') && longOne.headers.get('User-Agent') === BROWSER, 'opening it is opening the long signed link, as a stranger, whoever is signed in');
  const real = await outer.handleSharedPage(w.env, new URL(longOne.url + '&pdf=1'), BROWSER);
  check(real.status === 200 && real.headers.get('Content-Type') === 'application/pdf', 'and it is the document');
  const card = await outer.handleSharedPage(w.env, new URL(longOne.url), 'WhatsApp/2.24'), html = await card.text();
  check(card.headers.get('Content-Type').includes('text/html') && /og:title" content="[^"]*Invoice/i.test(html) && /From Zululand Flooring/.test(html) && !/R[0-9]/.test(html.replace(/https?:[^"]+/g, '')) && !html.includes(sh.to), 'the card WhatsApp draws says what it is and who from, never an amount or who it is for');
  // ---- the business's logo on that card (Pierre, 2026-12-24: "is there a way that we can have a business logo or card link") ----
  check(/og:image" content="/.test(html) && /summary_large_image/.test(html), 'and has a picture, logo or not');
  const { makePng } = require('./logo-prep.test.js'), P = kit.bundle('preview-picture.ts', 'preview-picture'), prep = kit.bundle('logo-prep.ts', 'logo-prep'), files = new Map();
  files.set('logos/eng-a/1.png', new Uint8Array(makePng(600, 200, 6, (x, y) => (x >= 100 && x < 500 && y >= 50 && y < 150 ? [200, 40, 40, 255] : [0, 0, 0, 0]))));
  await eng.facts.setBrand(w.env, { logo: { key: 'logos/eng-a/1.png', originalKey: 'logos/eng-a/1-original.png', format: 'png', width: 600, height: 200, bytes: 900, crop: null, quality: 'ok' } }, CTX);
  const withFiles = { ...w.env, OFFICE_VAULT: { get: async (k) => (files.has(k) ? { arrayBuffer: async () => files.get(k).slice().buffer } : null) } };
  const openedNow = async () => (await eng.shares.sharesOf(w.env, inv.id)).map((x) => x.opens).join(), opensBefore = await openedNow();
  const card2 = await (await outer.handleSharedPage(withFiles, new URL(longOne.url), 'WhatsApp/2.24')).text(), at = ((card2.match(/og:image" content="([^"]+)"/) || [])[1] || '').replace(/&#38;/g, '&');
  check(at.startsWith('https://x.example/engine/share/') && /og:site_name" content="Zululand/.test(card2), `with a logo the card names a picture and the business (${at.slice(0, 60)})`);
  const pic = await outer.handleSharedPage(withFiles, new URL(at), BROWSER), dots = await prep.decodePng(new Uint8Array(await pic.arrayBuffer()));
  const reds = () => { let n = 0; for (let y = 56; y < 260; y += 4) for (let x = 56; x < 420; x += 4) if (dots.px(x, y).slice(0, 3).join() === '200,40,40') n++; return n; };
  check(pic.status === 200 && pic.headers.get('Content-Type') === 'image/png' && dots.width === P.CARD.width && dots.height === P.CARD.height && reds() > 100, `the logo is on it (${reds()})`);
  const inked = (d, x0, x1, y0, y1) => { let n = 0; for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) if (d.px(x, y)[0] < 90) n++; return n; };
  check(inked(dots, 640, 1150, 60, 150) > 300 && inked(dots, 640, 1150, 230, 320) > 100, 'with what it is and its dates written large');
  check((await openedNow()) === opensBefore, 'and fetching it is not the customer opening the invoice');
  // a link nobody has opened yet: only the picture is fetched, by something that looks like a phone
  const fresh = (await (await outer.handlePrintDoor(w.env, new URL('https://x.example/engine/export/share?record=document/' + inv.id), owner)).json()).result, freshLong = await S.expand(new Request(fresh.url), w.env);
  await outer.handleSharedPage(withFiles, new URL(freshLong.url + '&picture=1'), BROWSER);
  check((await eng.shares.sharesOf(w.env, inv.id)).find((x) => x.shareId === fresh.shareId).opens === 0, 'even when nobody has opened that link before');
  // ---- when to pay, and how long a price stands (Pierre, 2026-12-25: the message said the due date, the invoice did not) ----
  const metaOf = async (extra) => { const d = await facts.recordDocument(w.env, { direction: 'sell', partyId: cust, currency: 'ZAR', issuedOn: '2026-11-22', lines, ...extra }, CTX); return Object.fromEntries((await print.printRecord(w.env, owner, 'document', d.id)).model.meta); };
  const dueMeta = await metaOf({ kind: 'invoice', terms: { dueOn: '2027-01-14' } }), validMeta = await metaOf({ kind: 'quotation', terms: { validUntil: '2026-12-22' } }), bareMeta = await metaOf({ kind: 'invoice' });
  check(dueMeta.Due === '2027-01-14' && dueMeta.Issued === '2026-11-22' && validMeta['Valid until'] === '2026-12-22', `an invoice says when it is due and a quotation until when it stands (${JSON.stringify([dueMeta, validMeta])})`);
  check(!('Due' in bareMeta), 'and no due date is made up where none was given');
  const M = { title: 'Quotation', subtitle: '#12', business: { name: 'Dube & Sons', lines: [] }, brand: { accent: '#1F3A5F' }, meta: [['Issued', '2026-12-15'], ['Reference', 'For Mrs Naidoo'], ['Valid until', '2027-01-14']] }, asDots = async (b) => prep.decodePng(b), white = makePng(300, 100, 6, (x) => (x > 50 && x < 250 ? [255, 255, 255, 255] : [0, 0, 0, 0]));
  const d1 = await asDots(await P.documentPicture(M, null)), d2 = await asDots(await P.documentPicture(M, { bytes: new Uint8Array(white), format: 'png', pale: true })), d3 = await asDots(await P.documentPicture(M, { bytes: new Uint8Array([1, 2, 3]), format: 'png', pale: false }));
  check(d1.px(5, 5).slice(0, 3).join() === '31,58,95' && d1.px(130, 80).slice(0, 3).join() === '255,255,255' && d2.px(120, 100).slice(0, 3).join() === '255,255,255' && d2.px(50, 50).slice(0, 3).join() === '31,58,95', 'the business\'s colour is on it, and a white logo lies on that colour');
  check(JSON.stringify([d3.px(130, 80), d3.px(130, 130)]) === JSON.stringify([d1.px(130, 80), d1.px(130, 130)]), 'a logo that cannot be read leaves the first letters');
  const same = async (m) => Buffer.from(await P.documentPicture(m, null)).toString('base64'), plain = await same(M);
  check((await same({ ...M, meta: M.meta.filter(([k]) => k !== 'Reference') })) === plain && (await same({ ...M, to: { heading: 'Bill to', lines: ['Naidoo'] }, totals: [{ label: 'Total', value: 'R6 670.00' }], notes: ['secret'] })) === plain && (await same({ ...M, subtitle: '#13' })) !== plain, 'nothing but what it is and its dates is on it: no amount, no customer, no reference');
  check((await P.documentPicture({ ...M, business: { name: '\u4e2d\u6587', lines: [] } }, null)) === null, 'a name it cannot write is left to the words under the picture');
  await outer.handleShareRevoke(new Request('https://x.example/engine/shares/revoke', { method: 'POST', body: JSON.stringify({ documentId: inv.id }) }), w.env, owner);
  check((await outer.handleSharedPage(w.env, new URL(longOne.url), BROWSER)).status === 404, 'stopping it stops the short link too');
  check((await outer.handleSharedPage(withFiles, new URL(at), 'WhatsApp/2.24')).status === 404, 'and the picture with it');
  const code = sh.url.slice(-10);
  for (const bad of ['/d/' + 'a'.repeat(10), '/d/invoice-1', '/d/', '/d/../auth/me', `/d/${code}x`]) check((await S.expand(new Request('https://x.example' + bad), w.env)) === null, `not a link: ${bad}`);
  check((await S.expand(new Request(sh.url, { method: 'POST' }), w.env)) === null && (await S.expand(new Request(sh.url), w.env, Date.now() + TTL + 1000)) === null, 'only opened, never posted to; and it ends when the long one does');
  check((await S.shorten(w.env, '/auth/me?sig=x', 'x', TTL)) === null && (await S.shorten({ OFFICE_DB: { prepare() { throw new Error('down'); } } }, '/engine/share/abc/pdf?sig=x', 'x', TTL)) === null, 'nothing but a customer document is given a short name; and when it cannot be kept, the long link still goes');
  check(new Set(Array.from({ length: 500 }, () => S.newCode())).size === 500 && S.slug('Credit note #4 / A&B') === 'credit-note-4-a-b' && S.slug('###') === 'document', 'codes do not repeat, and the readable part is plain');
  const end = S.linkEnded(); check(end.status === 404 && /no longer works/.test(await end.text()), 'a link that ended says so in plain words');
  void job;
});

if (require.main === module) kit.standalone(module.exports);
