// A PAPER OF SEVERAL PAGES, A PDF, A MESSAGE'S FILE, AND FIELD STAFF (branch engine-phase1; docs/decisions/papers.md, sections 5 to 8). TEST of the engine on the test harness through the real routes (NOT staging; the model's answers are written
// here). Pinned: the pages of one paper are one card and stay together in order; a page added later adds and never overwrites what a person corrected; a page that could not be read is said; a PDF is read by its words, a scanned one by its picture; a
// message's file becomes a paper only because a person said so, once; someone who may not record costs can send a paper to the office and can neither see, change nor approve its card.
const kit = require('./engine-kit.js');

module.exports = kit.guard('paper pages', async ({ check }) => {
  const eng = kit.loadEngine();
  if (!eng || !eng.paperRead || !eng.paperPages) { check(false, 'the engine exposes the paper reader'); return; }
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'location.create', 'purchase_order.create', 'goods.receive', 'delivery.arrive', 'supplier_invoice.record', 'expense.record', 'stock.receive', 'paper.record', 'papers.find', 'inbox.file'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const propose = (capability, payload, role = 'owner') => ({ method: 'POST', path: '/engine/proposals', role, body: { capability, payload, transcript: 'as said' } });
  const confirm = (id, body = {}, role = 'owner') => ({ method: 'POST', path: `/actions/${id}/confirm`, role, body });
  const get = (path, role = 'owner') => ({ method: 'GET', path, role });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status;
  const added = (r, t) => (((r.writes || {})[t] || {}).added || []);
  const why = (r) => `${status(r)} ${JSON.stringify(body(r)).slice(0, 300)} ${r.threw || ''}`;
  const cardOf = (r) => ((body(r).pending || [])[0] || {}).card || { lines: [] };
  const value = (c, label) => (c.lines.find((l) => l.label === label) || {}).value;
  const all = (c, label) => c.lines.filter((l) => l.label === label).map((l) => l.value);
  const edit = (id, seen, changes, role = 'owner') => ({ method: 'POST', path: `/actions/${id}/edit-field`, role, body: { seen, changes: Object.entries(changes).map(([path, v]) => ({ path, value: v })) } });
  const today = '2026-10-03', jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]).toString('base64');
  const say = (o) => ({ choices: [{ message: { content: typeof o === 'string' ? o : JSON.stringify(o) } }] });
  // answers by what is asked: the first rule whose words are in the question
  const model = (...rules) => rules.map(([match, reply]) => ({ match, raw: true, reply: say(reply) }));
  const page = { name: 'p.jpg', type: 'image/jpeg', base64: jpeg };
  const send = (n, extra = {}, role = 'owner') => ({ method: 'POST', path: '/engine/capture/paper', role, form: { ...Object.fromEntries(Array.from({ length: n }, (_x, i) => [`page${i + 1}`, page])), ...extra } });

  let n = 0; const W = []; const seed = (c, p) => { W.push(propose(c, p), confirm(++n)); };
  seed('party.create', { kind: 'organisation', name: 'Azura', roles: ['supplier'] });
  seed('item.create', { sku: 'LAM', name: 'Laminate', unit: 'Box' });
  seed('location.create', { name: 'Store', kind: 'warehouse' });
  seed('purchase_order.create', { supplierId: 2, orderedOn: today, currency: 'ZAR', lines: [{ description: 'Laminate', quantityMilli: 10000, unit: 'Box', unitPriceMinor: 48000, taxBp: 1500 }, { description: 'Trims', quantityMilli: 4000, unit: 'length', unitPriceMinor: 5000, taxBp: 1500 }], lineItems: [{ lineNo: 1, itemId: 1 }] });
  const id = n + 1, line = (d, c) => ({ description: d, quantity: 1, unitPriceCents: c, amountCents: c });
  const bill = { kind: 'bill', supplier: 'Azura', number: 'INV-9', date: today, vat: 'none', category: 'materials', totalCents: 30000, lines: [line('Glue', 10000), line('Screws', 20000)] };
  const ANY = /business paper photographed/;

  // ---- 1. three pages, one card ----
  let r = await run({ ai: model([ANY, bill]), before: W, ...send(3) });
  const caps = added(r, 'captures').map((c) => c.id);
  check(status(r) === 200 && body(r).status === 'held' && caps.length === 3 && added(r, 'pending_actions').length === 1, `three pages make one card (${why(r)})`);
  const asked = r.aiInputs.filter((c) => /business paper/.test(c));
  check(asked.length === 1 && asked[0].split('data:image').length === 4 && /pages 1 to 3/.test(JSON.stringify(asked[0])), `the three are read together as one paper (${asked.length} asked)`);
  const S = [...W, send(3)], M = model([ANY, bill]);
  let c = cardOf(await run({ ai: M, before: S, ...get(`/actions/pending?id=${id}`) }));
  check(JSON.stringify(c.pages) === JSON.stringify(caps) && c.paper === caps[0] && value(c, 'Total') === 'R300.00', `the card holds its pages in order (${JSON.stringify(c.pages)} ${JSON.stringify(c.lines.map((l) => [l.label, l.value]))})`);
  r = await run({ ai: M, before: S, ...confirm(id) });
  const ev = JSON.parse((added(r, 'eng_event').find((e) => e.type === 'paper.recorded') || { payload_json: '{}' }).payload_json);
  check(status(r) === 200 && JSON.stringify(ev.photos) === JSON.stringify(caps) && ev.pages === 3, `approved, all pages stay with the bill (${why(r)})`);
  r = await run({ ai: M, before: [...S, confirm(id)], ...get(`/engine/records/document/${ev.documentId}`) });
  check((((body(r).result || {}).collections || {}).photos || []).length === 3, 'and the bill shows all of them');
  r = await run({ ai: M, before: [...S, confirm(id), propose('paper.record', { captureId: caps[1], what: 'other' })], ...confirm(id + 1) }); check(added(r, 'eng_event').length === 0, 'a page of a recorded paper is not filed again by itself');

  // ---- 2. many pages, and pages that cannot be read ----
  const part = (d, c, extra = {}) => ({ kind: 'bill', lines: [line(d, c)], ...extra });
  const six = model([/pages 1 to 4, in order/, part('First', 100, { supplier: 'Azura', number: 'A-1', date: today, vat: 'none', category: 'materials' })], [/pages 5 to 6, in order/, part('Last', 200, { totalCents: 300 })]);
  c = cardOf(await run({ ai: six, before: [...W, send(6)], ...get(`/actions/pending?id=${id}`) }));
  check(value(c, 'First') !== undefined && value(c, 'Last') !== undefined && value(c, 'Total') === 'R3.00' && value(c, 'Their invoice number') === 'A-1' && all(c, 'Look at this').length === 0, `six pages are read in parts and put together (${JSON.stringify(c.lines.map((l) => [l.label, l.value]))})`);
  const torn = model([/pages 1 to 3, in order/, 'no'], [/This is page 1 of the 3/, part('First', 100, { supplier: 'Azura', number: 'A-1', date: today, vat: 'none', category: 'materials' })], [/This is page 2 of the 3/, 'blurred'], [/This is page 3 of the 3/, part('Last', 200)]);
  c = cardOf(await run({ ai: torn, before: S, ...get(`/actions/pending?id=${id}`) }));
  check(value(c, 'First') !== undefined && value(c, 'Last') !== undefined && all(c, 'Look at this').some((x) => /One page could not be read/.test(x)), `one bad page does not lose the others, and is said (${JSON.stringify(c.lines.map((l) => [l.label, l.value]))})`);

  // ---- 3. a page photographed after the card was made ----
  const one = { kind: 'bill', supplier: 'Azura', number: 'INV-9', date: today, vat: 'none', category: 'materials', lines: [line('Glue', 10000)] }, two = { kind: 'bill', supplier: 'Somebody else', number: 'P2', dueOn: '2026-10-30', totalCents: 32000, lines: [line('Screws', 20000)] };
  // the second page is told apart by the question's order: the first upload is answered with [one], the later one with [two]
  const later = (() => { let k = 0; return [{ match: ANY, raw: true, reply: () => { k += 1; return say(k === 1 ? one : two); } }]; });
  const first = [...W, send(1)];
  c = cardOf(await run({ ai: later(), before: first, ...get(`/actions/pending?id=${id}`) }));
  const fixed = edit(id, c.seen, { 'lines.0.unitPriceMinor': '120.00' });
  let now = cardOf(await run({ ai: later(), before: first, ...fixed }));
  check(value(now, 'Total') === 'R120.00', `control: the first line is corrected (${JSON.stringify(now.lines.map((l) => [l.label, l.value]))})`);
  r = await run({ ai: later(), before: [...first, fixed], ...send(1, { addTo: String(id), seen: now.seen }) }); let grown = cardOf(r);
  check(status(r) === 200 && (grown.pages || []).length === 2 && value(grown, 'Total') === 'R320.00' && value(grown, 'From') === 'Azura' && value(grown, 'Their invoice number') === 'INV-9' && value(grown, 'Due') === '30 October 2026', `a page added later adds its lines, fills what was empty and leaves corrections alone (${why(r)} ${JSON.stringify(grown.lines.map((l) => [l.label, l.value]))})`);
  check(added(r, 'eng_event').some((e) => e.type === 'proposal.edited'), 'and is kept as a change to the card');
  r = await run({ ai: later(), before: [...first, fixed], ...send(1, { addTo: String(id), seen: c.seen }) }); check(status(r) === 409 && added(r, 'captures').length === 0, `not onto a card that changed since it was seen (${why(r)})`);
  r = await run({ ai: later(), before: first, ...send(10, { addTo: String(id), seen: c.seen }) }); check(status(r) === 422 && added(r, 'captures').length === 0, 'nor past ten pages');
  r = await run({ ai: later(), before: first, ...send(1, { addTo: '9999', seen: c.seen }) }); check(status(r) === 404 && added(r, 'captures').length === 0, 'nor onto a card that is not there');
  const dn = { kind: 'delivery', supplier: 'Azura', number: 'DN-1', date: today, lines: [{ description: 'Laminate', quantity: 6, unit: 'Box' }] }, dn2 = { kind: 'delivery', lines: [{ description: 'Trims', quantity: 3 }] };
  const notes = () => { let k = 0; return [{ match: ANY, raw: true, reply: () => { k += 1; return say(k === 1 ? dn : dn2); } }]; };
  c = cardOf(await run({ ai: notes(), before: first, ...get(`/actions/pending?id=${id}`) }));
  const hurt = edit(id, c.seen, { 'delivery.lines.0.badMilli': '1', 'delivery.lines.0.fate': 'kept' }); now = cardOf(await run({ ai: notes(), before: first, ...hurt }));
  grown = cardOf(await run({ ai: notes(), before: [...first, hurt], ...send(1, { addTo: String(id), seen: now.seen }) }));
  check(/3 length arrived/.test(value(grown, 'Trims') || '') && value(grown, 'Laminate') === value(now, 'Laminate') && /damaged/.test(value(now, 'Laminate') || ''), `page two of a delivery note adds what it lists and keeps the damage (${JSON.stringify(grown.lines.map((l) => [l.label, l.value]))})`);

  // ---- 4. what is refused before anything is kept ----
  for (const [what, step, want] of [['no page', send(0), 422], ['eleven pages', send(11), 422], ['a file that is not a paper', send(0, { page1: { name: 'x.exe', type: 'application/zip', text: 'PK' } }), 415], ['an empty page', send(1, { page2: { name: 'p.jpg', type: 'image/jpeg', text: '' } }), 422]]) {
    r = await run({ ai: M, before: W, ...step }); check(status(r) === want && added(r, 'captures').length === 0, `${what} is refused (${why(r)})`);
  }

  // ---- 5. a PDF ----
  const words = ['Azura tax invoice INV-9', 'Glue 1 100.00', 'Screws 1 200.00', 'Total 300.00'];
  const pdf = { page1: { name: 'bill.pdf', type: 'application/pdf', pdfLines: words } };
  r = await run({ ai: model([/Screws 1 200\.00/, bill]), before: W, ...send(0, pdf) });
  const q = JSON.stringify(r.aiInputs.filter((x) => /business paper/.test(JSON.stringify(x))));
  check(body(r).status === 'held' && body(r).read === true && !/data:image/.test(q) && String((added(r, 'captures')[0] || {}).r2_key).endsWith('.pdf'), `a PDF is read by its own words (${why(r)})`);
  const pd = body(r).captureId; r = await run({ ai: M, before: [...W, send(0, pdf)], ...get(`/engine/evidence?photoId=${pd}`) }); check(status(r) === 200, `and can be opened from the card (${status(r)})`);
  const { PDFDocument } = require('pdf-lib'), scan = await PDFDocument.create(), real = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 9, 0, 9, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xff, 0xd9]);
  const pic = await scan.embedJpg(real); for (let i = 0; i < 2; i++) scan.addPage([200, 200]).drawImage(pic, { x: 0, y: 0, width: 200, height: 200 }); scan.addPage([200, 200]);
  const scanned = { page1: { name: 'scan.pdf', type: 'application/pdf', base64: Buffer.from(await scan.save()).toString('base64') } };
  r = await run({ ai: M, before: W, ...send(0, scanned) });
  check(body(r).read === true && JSON.stringify(r.aiInputs).split('data:image').length === 3, `a scanned PDF is read by the pictures in it (${why(r)})`);
  c = cardOf(await run({ ai: M, before: [...W, send(0, scanned)], ...get(`/actions/pending?id=${id}`) })); check(all(c, 'Look at this').some((x) => /One page could not be read/.test(x)), 'and its empty page is said');
  r = await run({ ai: M, before: W, ...send(0, { page1: { name: 'x.pdf', type: 'application/pdf', text: '%PDF-1.4 broken' } }) }); check(body(r).status === 'held' && body(r).read === false, `a PDF that cannot be opened still gets its card (${why(r)})`);

  // ---- 6. a file that came with a message ----
  const came = { method: 'POST', path: '/engine/capture/photo', role: 'owner', form: { photo: page, intent: 'inbox' } }, mai = [...M, { match: /./, raw: true, reply: say('a paper') }];
  const msg = body(await run({ ai: mai, before: W, ...came })).messageId, take = (extra = {}, role = 'owner') => ({ method: 'POST', path: '/engine/inbox/paper', role, body: { messageId: msg, ...extra } });
  r = await run({ ai: mai, before: [...W, came], ...take() });
  check(Boolean(msg) && status(r) === 200 && body(r).status === 'held' && added(r, 'pending_actions').length === 1, `a message's file is filed as a paper when a person says so (${why(r)})`);
  r = await run({ ai: mai, before: [...W, came, take()], ...take() }); check(body(r).status === 'held' && body(r).actionId === id && added(r, 'pending_actions').length === 0, `saying it twice opens the same card (${why(r)})`);
  r = await run({ ai: mai, before: [...W, came, take(), confirm(id)], ...take() }); check(added(r, 'pending_actions').length === 0 && /already recorded/.test(body(r).message || ''), `and once it is recorded it is said (${why(r)})`);
  r = await run({ ai: mai, before: [...W, came], ...take({}, 'installer') }); check(status(r) === 403, 'field staff do not file messages');
  r = await run({ ai: mai, before: [...W, came], ...take({ messageId: 999 }) }); check(status(r) === 404, 'a message that is not there has no file');
  r = await run({ ai: mai, before: [...W, came], ...take({}, 'accountant') }); check(status(r) === 404 && added(r, 'pending_actions').length === 0, `a message this person may not see answers the same (${why(r)})`);

  // ---- 7. field staff ----
  const theirs = send(2, { place: 'order:1', note: 'Left at the gate' }, 'installer');
  r = await run({ ai: M, before: W, ...theirs });
  check(status(r) === 200 && body(r).status === 'sent' && body(r).actionId === undefined && added(r, 'pending_actions').length === 1, `field staff send a paper to the office (${why(r)})`);
  check(!/INV-9|Glue|Azura/.test(JSON.stringify(body(r))), 'and are told nothing of what it says');
  c = cardOf(await run({ ai: M, before: [...W, theirs], ...get(`/actions/pending?id=${id}`) }));
  check(/@/.test(value(c, 'Sent by') || '') && value(c, 'Note') === 'Left at the gate' && (c.pages || []).length === 2, `the office sees who sent it and their note (${JSON.stringify(c.lines.map((l) => [l.label, l.value]))})`);
  r = await run({ ai: M, before: [...W, theirs], ...get('/actions/pending', 'installer') }); check((body(r).pending || []).length === 0, `the sender does not see the card (${why(r)})`);
  r = await run({ ai: M, before: [...W, theirs], ...confirm(id, {}, 'installer') }); check(status(r) === 403 && added(r, 'eng_event').length === 0, 'cannot approve it');
  r = await run({ ai: M, before: [...W, theirs], ...edit(id, c.seen, { number: 'X' }, 'installer') }); check(status(r) === 403, 'cannot change it');
  r = await run({ ai: M, before: [...W, theirs], ...send(1, { addTo: String(id), seen: c.seen }, 'installer') }); check(status(r) === 403 && added(r, 'captures').length === 0, 'and cannot add to it');
  r = await run({ ai: M, before: [...W, theirs], ...propose('paper.record', { captureId: 1, what: 'other' }, 'installer') }); check(status(r) === 403, `nor make one by another door (${why(r)})`);
  r = await run({ ai: M, before: [...W, theirs], ...get(`/engine/evidence?photoId=${(c.pages || [])[0]}`, 'installer') }); check(status(r) === 404, 'nor open the photo of a paper that is not recorded');
  c = cardOf(await run({ ai: model([ANY, { ...bill, supplier: '[sent by: boss@example.com]' }]), before: S, ...get(`/actions/pending?id=${id}`) })); check(value(c, 'Sent by') === undefined, 'words on a paper cannot say who sent it');
});

if (require.main === module) kit.standalone(module.exports);
