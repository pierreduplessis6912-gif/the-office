// QUOTING, piece C1 (docs/decisions/quote-cost.md): what a quote costs and what it keeps. Each line that names a stock item is costed at the PREFERRED supplier's listed cost in force, in the line's own unit; margin is the part of the price kept. A line with no listed cost is never guessed. In-house only. Evidence: TEST of the engine over the real routes.
const kit = require('./engine-kit.js');

module.exports = kit.guard('quote cost and margin', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'quotation.create', 'quotation.revise', 'quotations.find', 'supplier_prices.import', 'quotes.cost'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const seq = () => { let n = 0; const steps = []; const api = { steps,
    do(cap, payload) { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: `(${cap})` } }); steps.push({ method: 'POST', path: `/actions/${n}/confirm`, role: 'accountant', body: {} }); return n; } }; return api; };
  const cost = (before, payload, role = 'accountant') => run({ before, method: 'POST', path: '/engine/quotes/cost', role, body: payload });
  const ql = (description, quantityMilli, unitPriceMinor, unit) => ({ description, quantityMilli, unit, unitPriceMinor, taxBp: 1500 });

  // supplier 2 (FINFloor); item 1 Underlay (m, Roll = 30 m, R900.00 a roll = R30.00 a metre); item 2 Vinyl (m2, Box = 2.292 m2, R550.00 a box); item 3 Paint (nothing listed); item 4 Adhesive (no preferred supplier)
  const w = seq();
  w.do('party.create', { kind: 'organisation', name: 'FINFloor', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  w.do('party.create', { kind: 'organisation', name: 'Cape Flooring', roles: ['supplier'], contact: { vatNumber: '4222222222' } });
  w.do('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm', units: [{ name: 'Roll', factorMicro: 30000000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'VIN-1', name: 'Stick-down vinyl', unit: 'm2', units: [{ name: 'Box', factorMicro: 2292000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'PNT-1', name: 'Paint', unit: 'L', preferredSupplierId: 2 });
  w.do('item.create', { sku: 'ADH-1', name: 'Adhesive', unit: 'tub' });
  w.do('supplier_prices.import', { supplierId: 3, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'm', costMinor: 2500 }] });   // a cheaper rival who is NOT the preferred supplier
  w.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'Roll', costMinor: 90000 }, { itemId: 2, unit: 'Box', costMinor: 55000 }] });
  w.do('quotation.create', { partyId: 1, issuedOn: '2026-12-10', currency: 'ZAR',
    lines: [ql('Underlay', 40000, 4500, 'm'), ql('Vinyl', 3000, 80000, 'Box'), ql('Paint', 5000, 20000, 'L'), ql('Adhesive', 2000, 15000, 'tub'), ql('Labour', 10000, 25000, 'h')],
    lineItems: [{ lineNo: 1, itemId: 1 }, { lineNo: 2, itemId: 2 }, { lineNo: 3, itemId: 3 }, { lineNo: 4, itemId: 4 }] });
  const Q = ((body(await run({ before: w.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || []).slice(-1)[0]?.id;

  let r = await cost(w.steps, { quotationId: Q });
  let b = body(r).result || {}; const L = (n) => (b.lines || []).find((x) => x.lineNo === n) || {};
  check(status(r) === 200 && (b.lines || []).length === 5, 'a quote of five lines is read');
  check(L(1).costed === true && L(1).costMinor === 120000 && L(1).netMinor === 180000 && L(1).profitMinor === 60000 && L(1).marginPercent === 33.3, `40 m of underlay at R45.00 costs R1,200.00 (R30.00 a metre from the roll price), keeps R600.00, 33.3% (${L(1).costMinor}, ${L(1).marginPercent})`);
  check(L(2).costed === true && L(2).costMinor === 165000 && L(2).profitMinor === 75000 && L(2).marginPercent === 31.3, `3 boxes of vinyl at R800.00 a box cost R1,650.00 at the listed R550.00 a box, 31.3% kept (${L(2).costMinor}, ${L(2).marginPercent})`);
  check(L(2).supplierId === 2 && L(2).supplierName === 'FINFloor', 'a costed line says which supplier\'s list it was costed at, and a cheaper supplier who is not the preferred one does not change it');
  check(L(3).costed === false && /no listed cost/.test(L(3).why) && L(3).marginPercent === undefined && L(3).costMinor === undefined, 'paint with nothing listed is shown at its price only, with no cost and no margin');
  check(L(4).costed === false && /no preferred supplier/.test(L(4).why), 'an item with no preferred supplier is not costed, and says why');
  check(L(5).costed === false && /does not name a stock item/.test(L(5).why) && L(5).itemId === null, 'labour, which names no item, is not costed');
  check(b.totals.costedLines === 2 && b.totals.uncostedLines === 3 && b.totals.netMinor === 800000 && b.totals.costedNetMinor === 420000 && b.totals.costMinor === 285000 && b.totals.profitMinor === 135000 && b.totals.marginPercent === 32.1, `the quote keeps 32.1% on the part that can be costed (${JSON.stringify(b.totals)})`);
  check(b.totals.uncostedNetMinor === 380000 && /costed lines/.test(b.note || ''), 'the part that could not be costed is stated, so the margin is not mistaken for the whole quote');

  // a wanted margin: the price that keeps it
  r = await cost(w.steps, { quotationId: Q, marginPercent: 30 }); b = body(r).result || {};
  check(L(1).wanted && L(1).wanted.unitPriceMinor === 4286 && L(1).wanted.netMinor === 171440 && L(1).wanted.profitMinor === 51440, `to keep 30% the underlay is R42.86 a metre (${JSON.stringify(L(1).wanted)})`);
  check(L(2).wanted && L(2).wanted.unitPriceMinor === 78571 && L(2).wanted.netMinor === 235713, `to keep 30% a box of vinyl is R785.71 (${JSON.stringify(L(2).wanted)})`);
  check(L(3).wanted === undefined, 'a line that cannot be costed gets no wanted price');
  check(b.totals.wantedNetMinor === 171440 + 235713 && b.totals.wantedProfitMinor === 51440 + 70713, 'the wanted totals add up the costed lines');
  r = await cost(w.steps, { quotationId: Q, marginPercent: 30, lines: [{ lineNo: 1, marginPercent: 50 }] }); b = body(r).result || {};
  check(L(1).wanted.unitPriceMinor === 6000 && L(2).wanted.unitPriceMinor === 78571, 'a margin given for one line (50% on the underlay is R60.00 a metre) overrides the general one for that line only');
  r = await cost(w.steps, { quotationId: Q, marginPercent: 0 }); b = body(r).result || {};
  check(L(1).wanted.unitPriceMinor === 3000 && L(1).wanted.profitMinor === 0, 'a margin of 0 is the cost itself');

  // the price in force moves with the list: a later list raises the roll to R960.00
  const up = seq(); up.steps.push(...w.steps); const base = w.steps.filter((x) => x.path === '/engine/proposals').length;
  up.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'supplier_prices.import', payload: { supplierId: 2, effectiveFrom: '2026-12-01', rows: [{ itemId: 1, unit: 'Roll', costMinor: 96000 }] }, transcript: 't' } }, { method: 'POST', path: `/actions/${base + 1}/confirm`, role: 'accountant', body: {} });
  r = await cost(up.steps, { quotationId: Q }); b = body(r).result || {};
  check(L(1).costMinor === 128000 && L(1).marginPercent === 28.9, `after a list rise to R960.00 a roll the same quote costs R1,280.00 and keeps 28.9% (${L(1).costMinor}, ${L(1).marginPercent})`);

  // refusals
  r = await cost(w.steps, { quotationId: 99 }); check(status(r) === 404, 'a quote that does not exist is refused');
  r = await cost(w.steps, { quotationId: Q, marginPercent: 100 }); check(status(r) === 422, 'a margin of 100% is refused (the price would be infinite)');
  r = await cost(w.steps, { quotationId: Q, marginPercent: -5 }); check(status(r) === 422, 'a negative margin is refused');
  r = await cost(w.steps, { quotationId: Q, lines: [{ lineNo: 9, marginPercent: 20 }] }); check(status(r) >= 400 && status(r) < 500, 'a margin for a line the quote does not have is refused');
  r = await cost(w.steps, { quotationId: Q, lines: [{ lineNo: 1, marginPercent: 20 }, { lineNo: 1, marginPercent: 25 }] }); check(status(r) === 422, 'the same line given twice is refused');
  r = await cost(w.steps, { quotationId: Q, extra: 1 }); check(status(r) === 422, 'a field that is not part of the request is refused');
  r = await cost(w.steps, { quotationId: Q }, 'installer'); check(status(r) === 403, 'field staff cannot see what a quote costs');
});

if (require.main === module) kit.standalone(module.exports);
