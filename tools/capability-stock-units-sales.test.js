// STOCK, step 2 part two (docs/decisions/inventory-units.md): invoice lines and the price list in another unit of the item. An invoice line may be in a roll for an item stocked in metres; stock is issued against that line in rolls, so what was issued counts against the line in the line's own unit; the price list keeps one price per item (per stock unit) and shows the price per other unit as a derived figure with its rounding. Evidence label for every check: TEST of the engine over the real routes with a recorded database.
const kit = require('./engine-kit.js');

module.exports = kit.guard('stock units on invoices and the price list', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const u = kit.bundle('engine/units.ts', 'units');
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'item.revise', 'location.create', 'stock.receive', 'stock.issue', 'stock.reverse', 'items.find', 'stock.on_hand', 'stock.ledger', 'invoice.issue', 'item.price', 'prices.find', 'stock.fulfilment', 'sales.margin'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const draftLine = (description, quantityMilli, unit, unitPriceMinor, itemId) => ({ description, quantityMilli, unit, unitPriceMinor, taxBp: 1500, ...(itemId ? { itemId } : {}) });
  const seedWith = (db) => {
    kit.seedReceivables(AV)(db);
    const ins = db.prepare("INSERT INTO eng_draft (kind, direction, party_id, payload_json, version) VALUES ('invoice', 'sell', 1, ?, 1)");
    ins.run(JSON.stringify({ currency: 'ZAR', issuedOn: '2026-11-08', lines: [draftLine('Underlay rolls', 2000, 'Roll', 120000, 1)] }));
    ins.run(JSON.stringify({ currency: 'ZAR', issuedOn: '2026-11-08', lines: [draftLine('Underlay by the metre', 10000, 'm', 4500, 1)] }));
    ins.run(JSON.stringify({ currency: 'ZAR', issuedOn: '2026-11-08', lines: [draftLine('Underlay pallets', 1000, 'Pallet', 900000, 1)] }));
  };
  const run = (spec) => kit.route({ env: ENV, seed: seedWith, ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const get = (path) => ({ method: 'GET', path, role: 'accountant' });
  const propose = (cap, payload) => ({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: 't' } });
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    prop(cap, payload) { n += 1; steps.push(propose(cap, payload)); return n; },
    ok(id) { steps.push({ method: 'POST', path: `/actions/${id}/confirm`, role: 'accountant', body: {} }); return api; },
    do(cap, payload) { const id = api.prop(cap, payload); api.ok(id); return id; } }; return api; };
  const ext = (src) => { const q = seq(); q.steps.push(...src.steps); q.setN(src.steps.filter((x) => x.method === 'POST' && x.path === '/engine/proposals').length); return q; };

  // item 1 Underlay (m; Roll = 30 m); 120 m on hand at R30.00 a metre; the sale price is R45.00 a metre
  const base = seq();
  base.do('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm', unitCode: 'MTR', units: [{ name: 'Roll', code: 'C62', factorMicro: 30000000 }] });
  base.do('location.create', { name: 'Main store', kind: 'warehouse' });
  base.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 120000, receivedOn: '2026-11-06', unitCostMinor: 3000 });
  const INV = 3;
  const led = async (steps) => (body(await run({ before: steps, ...get('/engine/stock/ledger?itemId=1') })).result || {}).moves || [];
  const fulfil = async (steps) => (body(await run({ before: steps, ...get('/engine/stock/fulfilment') })).result || {}).lines || [];
  const view = async (steps) => body(await run({ before: steps, ...get(`/engine/records/document/${INV}`) })).result || {};

  let r = await run({ before: base.steps, ...propose('invoice.issue', { draftId: 1, expectedVersion: 1 }) });
  check(status(r) === 200 && body(r).status === 'held', 'an invoice line in rolls may name the item stocked in metres');
  r = await run({ before: base.steps, ...propose('invoice.issue', { draftId: 3, expectedVersion: 1 }) });
  check(status(r) >= 400 && status(r) < 500, 'an invoice line in a unit the item does not have (a pallet) is refused');
  const withInv = ext(base); const issId = withInv.do('invoice.issue', { draftId: 1, expectedVersion: 1, stock: 'none' });
  let f = await fulfil(withInv.steps);
  check(f.length === 1 && f[0].invoicedMilli === 2000 && f[0].unfulfilledMilli === 2000 && f[0].availableMilli === 120000 && f[0].shortMilli === 0, 'the line to fulfil is 2 rolls; 120 m is available, so none is short');
  const iss = (extra = {}) => ({ itemId: 1, locationId: 1, quantityMilli: 1000, inUnit: 'Roll', issuedOn: '2026-11-09', reason: 'sale', documentId: INV, lineNo: 1, ...extra });
  r = await run({ before: withInv.steps, ...propose('stock.issue', iss({ inUnit: undefined, quantityMilli: 30000 })) });
  check(status(r) >= 400 && status(r) < 500 && /Roll/.test(JSON.stringify(body(r))) && added(r, 'eng_stock_move') === 0, 'issuing metres against a line in rolls is refused, and says to issue in rolls (so the line can be counted)');
  const a = ext(withInv); a.do('stock.issue', iss());
  let m = await led(a.steps); f = await fulfil(a.steps);
  check(m.some((x) => x.kind === 'issue' && x.quantityMilli === 30000 && x.valueMinor === 90000 && x.entered && x.entered.unit === 'Roll' && x.entered.quantityMilli === 1000), 'one roll issued takes 30 m off at the average cost of R30.00 a metre (R900.00)');
  check(f.length === 1 && f[0].issuedMilli === 1000 && f[0].unfulfilledMilli === 1000, 'the line shows 1 of 2 rolls issued, counted in rolls');
  let v = await view(a.steps);
  check(v.collections.fulfilment[0].issuedMilli === 1000 && v.collections.fulfilment[0].unfulfilledMilli === 1000, 'the invoice record shows the same, in rolls');
  r = await run({ before: a.steps, ...propose('stock.issue', iss({ quantityMilli: 1500 })) });
  check(status(r) >= 400 && status(r) < 500, 'issuing 1.5 more rolls against the one roll left is refused as too much');
  a.do('stock.issue', iss());
  f = await fulfil(a.steps);
  check(f.length === 0, 'with both rolls issued nothing is left to fulfil');
  const mg = (body(await run({ before: a.steps, ...get('/engine/margin') })).result || {}).lines || [];
  check(mg.length === 1 && mg[0].issuedMilli === 2000 && mg[0].costMinor === 180000 && mg[0].netMinor === 240000 && mg[0].marginMinor === 60000, `margin on 2 rolls: R2,400.00 sold, R1,800.00 cost, R600.00 margin (${mg[0] && mg[0].netMinor}, ${mg[0] && mg[0].costMinor}, ${mg[0] && mg[0].marginMinor})`);
  // a reversal gives the roll back on the line
  const rv = ext(a); const mv = (await led(a.steps)).filter((x) => x.kind === 'issue')[0];
  rv.do('stock.reverse', { moveId: mv.id, reason: 'wrong roll', reversedOn: '2026-11-10' });
  f = await fulfil(rv.steps);
  check(f.length === 1 && f[0].issuedMilli === 1000 && f[0].unfulfilledMilli === 1000, 'reversing one issue puts that roll back on the line (1 of 2 issued)');

  // a line in the stock unit works exactly as before, and a roll issue against it is refused
  const alt = ext(base); alt.do('invoice.issue', { draftId: 2, expectedVersion: 1, stock: 'none' });
  r = await run({ before: alt.steps, ...propose('stock.issue', iss({ quantityMilli: 4000, inUnit: undefined })) });
  check(status(r) === 200 && body(r).status === 'held', 'metres against a line in metres are accepted as before');
  r = await run({ before: alt.steps, ...propose('stock.issue', iss({ quantityMilli: 1000 })) });
  check(status(r) >= 400 && status(r) < 500, 'a roll issued against a line in metres is refused: issue it in metres');

  // short stock is judged in metres
  const short = ext(base); short.do('stock.issue', { itemId: 1, locationId: 1, quantityMilli: 100000, issuedOn: '2026-11-07', reason: 'use' }); short.do('invoice.issue', { draftId: 1, expectedVersion: 1, stock: 'none' });
  f = await fulfil(short.steps);
  check(f.length === 1 && f[0].availableMilli === 20000 && f[0].shortMilli === 40000, `2 rolls (60 m) wanted with 20 m on hand: 40 m short (${f[0] && f[0].shortMilli})`);

  // the price list: one price per item, others derived
  const pr = ext(base); pr.do('item.price', { itemId: 1, unitPriceMinor: 4500, currency: 'ZAR', effectiveFrom: '2026-11-01' });
  const rows = (body(await run({ before: pr.steps, ...get('/engine/prices?itemId=1') })).result || {}).prices || (body(await run({ before: pr.steps, ...get('/engine/prices?itemId=1') })).result || {}).items || [];
  const row = rows[0] || {};
  check(row.latestPriceMinor === 4500 && row.perUnit && row.perUnit.length === 1 && row.perUnit[0].unit === 'Roll' && row.perUnit[0].priceMinor === 135000 && row.perUnit[0].priceRoundingMicro === 0, `R45.00 a metre is R1,350.00 a roll, shown as derived (${JSON.stringify(row.perUnit)})`);
  const q = u.priceInUnit(1, 333333);
  check(q.priceMinor === 0 && q.priceRoundingMicro === 333333, 'a price that rounds shows its rounding (1c a metre over a third of a metre)');
  const q2 = u.priceInUnit(4500, 33333333);
  check(q2.priceMinor === 150000 && q2.priceRoundingMicro === 4500 * 33333333 - 150000 * 1_000_000, 'a roll of 33.333333 m at R45.00 is R1,500.00 with the rounding left over recorded');
  check(!row.perUnit || row.perUnit.every((x) => typeof x.priceMinor === 'number'), 'every derived price is a whole number of cents');
});

if (require.main === module) kit.standalone(module.exports);
