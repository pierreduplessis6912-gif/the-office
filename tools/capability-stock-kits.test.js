// KITS (branch engine-phase1; docs/decisions/inventory-units.md section 11). TEST of the engine on the test harness (NOT staging, NOT production). Pierre's decision: a kit is a stock item made of components. What this pins: the list of parts is
// validated (existing, active, ordinary items; not itself; no kit inside a kit; no duplicates); issuing the kit takes every part out of stock at its own average cost (quantity times what one kit takes) and the kit's own stock never moves;
// if any part is short nothing is issued; clearing the parts makes it an ordinary item again.
const kit = require('./engine-kit.js');

module.exports = kit.guard('kits', async ({ check }) => {
  const eng = kit.loadEngine();
  if (!eng || !eng.permissions || !eng.stock) { check(false, 'the engine exposes the stock module'); return; }
  const AV = [...kit.ALL_CAPABILITIES, 'item.create', 'item.revise', 'location.create', 'stock.receive', 'stock.issue', 'stock.on_hand', 'items.find'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    do(cap, payload, role = 'accountant') { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }); steps.push({ method: 'POST', path: `/actions/${n}/confirm`, role, body: {} }); return n; },
    propose(cap, payload, role = 'accountant') { return { method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }; } }; return api; };
  // items: 1 sheet of board (R100.00), 2 box of screws (R50.00), 3 a bracket not in stock; 4 the kit "Shelf kit" = 2 sheets + 1 box of screws
  const w = seq();
  w.do('item.create', { sku: 'BRD', name: 'Board', unit: 'sheet' }); w.do('item.create', { sku: 'SCR', name: 'Screws', unit: 'box' }); w.do('item.create', { sku: 'BRK', name: 'Bracket', unit: 'each' });
  w.do('location.create', { name: 'Main store', kind: 'warehouse' });
  w.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 10000, receivedOn: '2026-12-01', unitCostMinor: 10000 });
  w.do('stock.receive', { itemId: 2, locationId: 1, quantityMilli: 5000, receivedOn: '2026-12-01', unitCostMinor: 5000 });
  const parts = [{ itemId: 1, quantityMilli: 2000 }, { itemId: 2, quantityMilli: 1000 }];
  const okKit = (extra = {}) => ({ sku: 'SHELF', name: 'Shelf kit', unit: 'kit', components: parts, ...extra });
  const held = (r) => Boolean(body(r).actionId) || body(r).status === 'held' || body(r).status === 'ok';
  const attempt = async (steps, cap, payload) => { const r = await run({ before: steps, ...w.propose(cap, payload) }); return held(r); };
  check(await attempt(w.steps, 'item.create', okKit()), 'a kit of two real parts is accepted (control for the refusals below)');
  check(!(await attempt(w.steps, 'item.create', okKit({ components: [{ itemId: 99, quantityMilli: 1000 }] }))), 'a part that does not exist is refused');
  check(!(await attempt(w.steps, 'item.create', okKit({ components: [{ itemId: 1, quantityMilli: 1000 }, { itemId: 1, quantityMilli: 1000 }] }))), 'a part listed twice is refused');
  check(!(await attempt(w.steps, 'item.create', okKit({ components: [{ itemId: 1, quantityMilli: 0 }] }))), 'a part with no quantity is refused');
  check(!(await attempt(w.steps, 'item.create', okKit({ components: [] }))), 'an empty parts list on a new item is refused');
  const k = seq(); k.steps.push(...w.steps); k.setN(6); k.do('item.create', okKit());   // item 4
  check(!(await attempt(k.steps, 'item.create', { sku: 'BIG', name: 'Big kit', unit: 'kit', components: [{ itemId: 4, quantityMilli: 1000 }] })), 'a kit inside a kit is refused');
  check(!(await attempt(k.steps, 'item.revise', { itemId: 3, components: [{ itemId: 3, quantityMilli: 1000 }] })), 'a kit made of itself is refused');
  check(!(await attempt(k.steps, 'item.revise', { itemId: 1, components: [{ itemId: 3, quantityMilli: 1000 }] })), 'an item already used as a part cannot become a kit');
  const stock = async (steps) => ((body(await run({ before: steps, method: 'GET', path: '/engine/stock', role: 'accountant' })).result || {}).stock || []);
  const row = (rows, id) => rows.find((r) => r.itemId === id) || {};
  const i1 = seq(); i1.steps.push(...k.steps); i1.setN(7); i1.do('stock.issue', { itemId: 4, locationId: 1, quantityMilli: 3000, issuedOn: '2026-12-02', reason: 'job', jobRef: 'Mokoena' });   // 3 kits
  const after = await stock(i1.steps);
  check(row(after, 1).quantityMilli === 4000 && row(after, 1).valueMinor === 40000, 'three kits take six boards out of stock at their own cost');
  check(row(after, 2).quantityMilli === 2000 && row(after, 2).valueMinor === 10000, 'and three boxes of screws');
  check((row(after, 4).quantityMilli || 0) === 0, 'the kit itself never holds stock');
  const short = seq(); short.steps.push(...k.steps); short.setN(7); short.do('stock.issue', { itemId: 4, locationId: 1, quantityMilli: 6000, issuedOn: '2026-12-02', reason: 'job', jobRef: 'Mokoena' });   // 6 kits: 12 boards, only 10
  const sa = await stock(short.steps);
  check(row(sa, 1).quantityMilli === 10000 && row(sa, 2).quantityMilli === 5000, 'a kit with a short part issues nothing at all');
  const clr = seq(); clr.steps.push(...k.steps); clr.setN(7); clr.do('item.revise', { itemId: 4, components: [] }); clr.do('stock.issue', { itemId: 4, locationId: 1, quantityMilli: 1000, issuedOn: '2026-12-02', reason: 'job', jobRef: 'x' });
  check(row(await stock(clr.steps), 1).quantityMilli === 10000, 'with its parts cleared it is an ordinary item again (and has none on hand to issue)');
  // THE COST OF A KIT ON A QUOTE: the sum of its parts at their preferred supplier's listed cost
  const AVQ = [...AV, 'party.create', 'quotation.create', 'quotes.cost', 'quotations.find', 'supplier_prices.import'];
  const runQ = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AVQ), ...spec });
  const q = seq();
  q.do('party.create', { kind: 'organisation', name: 'Supplier', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  q.do('item.create', { sku: 'BRD', name: 'Board', unit: 'sheet', preferredSupplierId: 2 }); q.do('item.create', { sku: 'SCR', name: 'Screws', unit: 'box', preferredSupplierId: 2 });
  q.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'sheet', costMinor: 10000 }, { itemId: 2, unit: 'box', costMinor: 5000 }] });
  q.do('item.create', { sku: 'SHELF', name: 'Shelf kit', unit: 'kit', components: parts });   // item 3
  q.do('quotation.create', { partyId: 1, issuedOn: '2026-12-10', currency: 'ZAR', lines: [{ description: 'Shelf kit', quantityMilli: 3000, unit: 'kit', unitPriceMinor: 40000, taxBp: 1500 }], lineItems: [{ lineNo: 1, itemId: 3 }] });
  const QID = ((body(await runQ({ before: q.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || []).slice(-1)[0]?.id;
  const qc = body(await runQ({ before: q.steps, method: 'POST', path: '/engine/quotes/cost', role: 'accountant', body: { quotationId: QID } })).result || {};
  const ln = (qc.lines || [])[0] || {};
  check(ln.costed === true && ln.costMinor === 75000, 'three kits (two boards at R100.00 and a box of screws at R50.00 each) cost R750.00 on a quote: ' + JSON.stringify(ln).slice(0, 200));
});

if (require.main === module) kit.standalone(module.exports);
