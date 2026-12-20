// LINKING A QUOTE LINE TO ITS PRODUCT (docs/decisions/quote-cost.md section 20). A line that names no stock item cannot be costed and a swap cannot tell what it belongs with. The engine lists those lines with the items their words point at and NEVER links one itself; a person approves each link (quotation.link_lines, held). A link changes no word and no price on the quote; it is a new revision that replaces the current one. Spoken: quotation.link_lines from a quotation page. The model is SCRIPTED here.
const kit = require('./engine-kit.js');

module.exports = kit.guard('quote link lines', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'quotation.create', 'quotations.find', 'supplier_prices.import', 'item.system.set', 'quotes.compare', 'items.find', 'quotes.cost', 'quotation.reprice', 'quotation.link_lines', 'quotes.option_margin', 'quotation.accept', 'quotation.revise'];
  const ENV = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    do(cap, payload) { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: `(${cap})` } }); steps.push({ method: 'POST', path: `/actions/${n}/confirm`, role: 'accountant', body: {} }); return n; },
    act(path, payload, role = 'accountant') { steps.push({ method: 'POST', path, role, body: payload }); return api; } }; return api; };
  const post = (before, path, payload, role = 'accountant') => run({ before, method: 'POST', path, role, body: payload });
  const ql = (description, quantityMilli, unitPriceMinor, unit) => ({ description, quantityMilli, unit, unitPriceMinor, taxBp: 1500 });

  // suppliers: 2 FINFloor, 3 Azura. Items: 1 Azura laminate (m2, Box 2.4 m2, R480.00 a box = R200.00 a m2), 2 Underlay (Roll 15 m2, R300.00), 3 Stick-down vinyl (Box 2.292 m2, R550.00), 4 Adhesive (tub R350.00),
  // 5 Sealant (tube R60.00), 6 Budget laminate (m2, no system recorded, R150.00 a m2 as a box of 2 m2 at R300.00), 7 Skirting (length: a different measure), 8 Plain laminate (no list, no supplier)
  const w = seq();
  w.do('party.create', { kind: 'organisation', name: 'FINFloor', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  w.do('party.create', { kind: 'organisation', name: 'Azura', roles: ['supplier'], contact: { vatNumber: '4222222222' } });
  w.do('item.create', { sku: 'LAM-1', name: 'Azura laminate', unit: 'm2', units: [{ name: 'Box', factorMicro: 2400000 }], preferredSupplierId: 3 });
  w.do('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm2', units: [{ name: 'Roll', factorMicro: 15000000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'VIN-1', name: 'Stick-down vinyl', unit: 'm2', units: [{ name: 'Box', factorMicro: 2292000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'ADH-1', name: 'Adhesive', unit: 'tub', preferredSupplierId: 2 });
  w.do('item.create', { sku: 'SEA-1', name: 'Sealant', unit: 'tube', preferredSupplierId: 2 });
  w.do('item.create', { sku: 'BUD-1', name: 'Budget laminate', unit: 'm2', units: [{ name: 'Box', factorMicro: 2000000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'SKT-1', name: 'Skirting', unit: 'length', preferredSupplierId: 2 });
  w.do('item.create', { sku: 'PLN-1', name: 'Plain laminate', unit: 'm2' });
  w.do('supplier_prices.import', { supplierId: 3, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'Box', costMinor: 48000 }] });
  w.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 2, unit: 'Roll', costMinor: 30000 }, { itemId: 3, unit: 'Box', costMinor: 55000 }, { itemId: 4, costMinor: 35000 }, { itemId: 5, costMinor: 6000 }, { itemId: 6, unit: 'Box', costMinor: 30000 }] });
  w.do('item.system.set', { itemId: 1, wastagePercent: 10, companions: [{ itemId: 2, unit: 'Roll', rule: { kind: 'coverage', coverageMilli: 15000 } }, { itemId: 5, rule: { kind: 'per_job', quantityMilli: 1000 } }] });
  w.do('item.system.set', { itemId: 3, wastagePercent: 5, companions: [{ itemId: 4, rule: { kind: 'coverage', coverageMilli: 20000 } }] });
  w.do('quotation.create', { partyId: 1, issuedOn: '2026-12-10', currency: 'ZAR', lines: [ql('Stick-down vinyl', 18000, 41000, 'm2'), ql('Adhesive', 1000, 52000, 'tub'), ql('Sealant', 1000, 12000, 'tube'), ql('Fitting labour', 10000, 9000, 'm2')], lineItems: [{ lineNo: 1, itemId: 3 }] });
  const quotes = ((body(await run({ before: w.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || []);
  const Q3 = quotes[0] && quotes[0].id;
  const cmp = (before, q, role = 'accountant') => post(before, '/engine/quotes/compare', { quotationId: q }, role);
  const res = (r) => body(r).result || {};
  const propose = (before, payload, role = 'accountant') => run({ before, method: 'POST', path: '/engine/proposals', role, body: { capability: 'quotation.link_lines', payload, transcript: '(link)' } });
  const refused = (r) => status(r) >= 400 || body(r).status === 'refused' || body(r).error;

  // ---- the quote lists what it cannot place, and what each might be; it links nothing itself
  let r = await cmp(w.steps, Q3); const un = res(r).unlinked || [];
  check(un.length === 3 && un.map((x) => x.description).join('|') === 'Adhesive|Sealant|Fitting labour', `the lines with no product are listed (${JSON.stringify(un.map((x) => x.description))})`);
  const cand = (d) => ((un.find((x) => x.description === d) || {}).candidates || []).map((c) => c.itemId);
  check(JSON.stringify(cand('Adhesive')) === '[4]' && JSON.stringify(cand('Sealant')) === '[5]' && cand('Fitting labour').length === 0, `each with the product its words point at, and none where nothing fits (${JSON.stringify(un)})`);
  check(un.every((x) => x.lineNo > 1) && !('itemId' in un[0]), 'a line that already names a product is not listed, and nothing is decided for the person');

  // ---- linking is held, changes no word or price, and nothing moves until it is approved
  const link = { quotationId: Q3, links: [{ lineNo: 2, itemId: 4 }] };
  r = await propose(w.steps, link); const held = (((r.writes || {}).pending_actions || {}).added || [])[0] || { payload: '{}' }; const hp = JSON.parse(held.payload || '{}');
  check(status(r) === 200 && body(r).status === 'held', `it is held for approval (${JSON.stringify(body(r)).slice(0, 140)})`);
  check(hp.quotationId === Q3 && hp.lines && hp.lines.length === 4 && hp.lines[1].description === 'Adhesive' && hp.lines[1].unitPriceMinor === 52000 && JSON.stringify(hp.lineItems) === JSON.stringify([{ lineNo: 1, itemId: 3 }, { lineNo: 2, itemId: 4 }]), `the held change is the same four lines with the link added (${JSON.stringify(hp.lineItems)})`);
  r = await cmp(w.steps, Q3); check((res(r).unlinked || []).length === 3, 'and until it is approved the quote still shows three lines without a product');

  const ok = seq(); ok.steps.push(...w.steps); ok.setN(w.steps.length / 2 + 0); 
  // count the confirmed actions so far to number the next one
  const doneN = w.steps.filter((s) => /\/confirm$/.test(s.path)).length; ok.setN(doneN);
  const first = ok.do('quotation.link_lines', link);
  r = await run({ before: ok.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' });
  const qs = (body(r).result || {}).quotations || []; const cur = qs.find((q) => q.status !== 'superseded' && q.id !== Q3 && q.partyId === 1 && q.id > Q3);
  check(qs.find((q) => q.id === Q3 && q.status === 'superseded') && cur, `approving it replaces the quote with a new revision (${JSON.stringify(qs.map((q) => [q.id, q.status]))})`);
  const NEW = cur && cur.id;
  r = await cmp(ok.steps, NEW); const after = res(r);
  check((after.unlinked || []).map((x) => x.description).join('|') === 'Sealant|Fitting labour', `the revision has the adhesive linked and two lines left (${JSON.stringify((after.unlinked || []).map((x) => x.description))})`);
  r = await cmp(w.steps, Q3); const beforeTotals = res(r).options[0].totals;
  check(JSON.stringify(after.options[0].totals.netMinor) !== undefined && after.options[0].lines.length === 4 && after.options[0].lines.find((l) => l.description === 'Adhesive').unitPriceMinor === 52000, 'no word or price changed on the quote');
  check(typeof beforeTotals.netMinor === 'number' && Math.abs((after.options[0].totals.netMinor) - beforeTotals.netMinor) === 0, 'the quote totals are exactly what they were');
  const sw = seq(); sw.steps.push(...ok.steps); sw.act('/engine/quotes/scenarios', { quotationId: NEW, fromItemId: 3, toItemId: 1 });
  r = await cmp(sw.steps, NEW); const opt = (res(r).options || [])[1] || {};
  check((opt.removed || []).some((x) => x.description === 'Adhesive' && /companion of Stick-down vinyl's system/.test(x.reason)), `now a swap takes the adhesive off with the vinyl (${JSON.stringify((opt.removed || []).map((x) => x.description))})`);
  const sw0 = seq(); sw0.steps.push(...w.steps); sw0.act('/engine/quotes/scenarios', { quotationId: Q3, fromItemId: 3, toItemId: 1 });
  r = await cmp(sw0.steps, Q3); const opt0 = (res(r).options || [])[1] || {};
  check((opt0.lines || []).some((l) => l.description === 'Adhesive') && !(opt0.removed || []).some((x) => x.description === 'Adhesive'), 'whereas before the link the adhesive was carried over unchanged');

  // ---- what is refused
  r = await propose(w.steps, { quotationId: Q3, links: [{ lineNo: 1, itemId: 3 }] }); check(refused(r), 'a line that already names a product is not linked again');
  r = await propose(w.steps, { quotationId: Q3, links: [{ lineNo: 9, itemId: 4 }] }); check(refused(r), 'a line the quote does not have is refused');
  r = await propose(w.steps, { quotationId: Q3, links: [{ lineNo: 2, itemId: 99 }] }); check(refused(r), 'a product that does not exist is refused');
  r = await propose(w.steps, { quotationId: Q3, links: [{ lineNo: 2, itemId: 7 }] }); check(refused(r), 'a product whose units cannot be what the line is sold in is refused');
  r = await propose(w.steps, { quotationId: Q3, links: [{ lineNo: 2, itemId: 4 }, { lineNo: 2, itemId: 5 }] }); check(refused(r), 'the same line twice is refused');
  r = await propose(w.steps, { quotationId: Q3, links: [] }); check(refused(r), 'saying nothing is refused');
  r = await propose(w.steps, { quotationId: Q3, links: [{ lineNo: 2, itemId: 4 }], itemId: 4 }); check(refused(r), 'a field the request does not have is refused');
  r = await propose(w.steps, link, 'installer'); check(refused(r) || body(r).status !== 'held', 'field staff cannot propose it');
  r = await propose(ok.steps, link); check(refused(r), 'a quote that has been replaced cannot be linked');
  const late = seq(); late.steps.push(...w.steps); late.setN(doneN);
  late.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.link_lines', payload: link, transcript: '(link)' } });
  late.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.revise', payload: { quotationId: Q3, lines: [ql('Stick-down vinyl', 18000, 41000, 'm2'), ql('Adhesive', 1000, 53000, 'tub'), ql('Sealant', 1000, 12000, 'tube'), ql('Fitting labour', 10000, 9000, 'm2')] }, transcript: '(revise)' } });
  late.steps.push({ method: 'POST', path: `/actions/${doneN + 2}/confirm`, role: 'accountant', body: {} });
  r = await run({ before: late.steps, method: 'POST', path: `/actions/${doneN + 1}/confirm`, role: 'accountant', body: {} }); check(status(r) >= 400 || body(r).error, `a quote revised after the proposal makes the proposal stale (${status(r)})`);

  // ---- spoken from the quote's page
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const SCRIPT = [
    { match: /ZQ-LINKAMB/, reply: call('quotation.link_lines', { line: 'a', item: 'Adhesive' }) },
    { match: /ZQ-LINKNO/, reply: call('quotation.link_lines', { line: 'skirting', item: 'Adhesive' }) },
    { match: /ZQ-LINKNOWORD/, reply: call('quotation.link_lines', { line: 'carpet', item: 'Adhesive' }) },
    { match: /ZQ-LINK/, reply: call('quotation.link_lines', { line: 'adhesive', item: 'Adhesive' }) },
  ];
  const ask = (before, text, scope, role = 'accountant') => run({ before, ai: SCRIPT, method: 'POST', path: '/engine/interpret', role, body: { text, ...(scope === undefined ? {} : { scope }) } });
  const pend = (x) => (((x.writes || {}).pending_actions || {}).added || []).length;
  const QS = { kind: 'quotation', id: Q3 };
  r = await ask(w.steps, 'ZQ-LINK the adhesive line is the Adhesive we stock', QS); const sp = JSON.parse((((r.writes || {}).pending_actions || {}).added || [{ payload: '{}' }])[0].payload || '{}');
  check(status(r) === 200 && body(r).status === 'held' && body(r).understood.capability === 'quotation.link_lines' && sp.quotationId === Q3 && JSON.stringify(sp.links) === '[{"lineNo":2,"itemId":4}]', `"the adhesive line is the Adhesive" is held for THIS quote's line 2 and item 4 (${JSON.stringify(body(r)).slice(0, 160)} ${JSON.stringify(sp.links)})`);
  r = await ask(w.steps, 'ZQ-LINKAMB link a line to the adhesive', QS); check(status(r) >= 400 && /Which line/.test(JSON.stringify(body(r))) && pend(r) === 0, 'two lines match: it asks which and holds nothing');
  r = await ask(w.steps, 'ZQ-LINKNO the skirting line is the adhesive', QS); check(status(r) >= 400 && pend(r) === 0, 'a line that is not on the quote holds nothing');
  r = await ask(w.steps, 'ZQ-LINK the adhesive line is the Adhesive'); check(status(r) === 409 && body(r).error === 'needs_page' && pend(r) === 0, 'off a quotation page it asks to open one');
  r = await ask(ok.steps, 'ZQ-LINK the adhesive line is the Adhesive', { kind: 'quotation', id: NEW }); check(status(r) >= 400 && pend(r) === 0, 'a line already linked cannot be linked by voice either');
  r = await ask(w.steps, 'ZQ-LINK the adhesive line is the Adhesive', { kind: 'invoice', id: 1 }); check(status(r) === 409 && body(r).error === 'needs_page' && pend(r) === 0, 'from an invoice page it is not about a quote');
  r = await ask(w.steps, 'ZQ-LINK the adhesive line is the Adhesive', QS, 'installer'); check(status(r) !== 200 || body(r).status !== 'held', 'field staff cannot link by voice');
});

if (require.main === module) kit.standalone(module.exports);
