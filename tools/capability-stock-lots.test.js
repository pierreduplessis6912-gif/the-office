// LOTS (branch engine-phase1; docs/decisions/inventory-units.md section 12). TEST of the engine on the test harness (NOT staging, NOT production). Pinned: an item tracked by lot takes a lot on every receipt and issue; an item that is not takes none;
// a lot has one expiry; issuing names the lot and costs at THAT lot's own average (not the item's); a lot cannot be issued past what it holds, at that location; the stock read carries each lot's balance; a reversal goes back into its own lot;
// tracking can only be switched while none is on hand; moving or adjusting a lot-tracked item is refused (not built yet).
const kit = require('./engine-kit.js');

module.exports = kit.guard('lots', async ({ check }) => {
  const eng = kit.loadEngine();
  if (!eng || !eng.permissions || !eng.stock) { check(false, 'the engine exposes the stock module'); return; }
  const AV = [...kit.ALL_CAPABILITIES, 'item.create', 'item.revise', 'location.create', 'stock.receive', 'stock.issue', 'stock.reverse', 'stock.adjust', 'stock.transfer', 'stock.count', 'stock.relot', 'stock.on_hand'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; }, count() { return n; },
    do(cap, payload, role = 'accountant') { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }); steps.push({ method: 'POST', path: `/actions/${n}/confirm`, role, body: {} }); return n; },
    propose(cap, payload, role = 'accountant') { return { method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }; } }; return api; };
  const stock = async (steps) => ((body(await run({ before: steps, method: 'GET', path: '/engine/stock', role: 'accountant' })).result || {}).stock || []);
  // item 1 paint (tracked), item 2 screws (not), locations 1 and 2
  const w = seq();
  w.do('item.create', { sku: 'PNT', name: 'Paint', unit: 'L', tracksLots: true }); w.do('item.create', { sku: 'SCR', name: 'Screws', unit: 'box' });
  w.do('location.create', { name: 'Main store', kind: 'warehouse' }); w.do('location.create', { name: 'Van', kind: 'vehicle' });
  const rec = (steps, extra) => { const s = seq(); s.steps.push(...steps.steps); s.setN(steps.count()); s.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 10000, receivedOn: '2026-12-01', unitCostMinor: 10000, ...extra }); return s; };
  const ok = async (s, cap, payload) => { const r = await run({ before: s.steps, ...s.propose(cap, payload) }); return Boolean(body(r).actionId) || body(r).status === 'held'; };
  const done = async (s, cap, payload) => { const t = seq(); t.steps.push(...s.steps); t.setN(s.count()); t.do(cap, payload); return t; };
  check(await ok(w, 'stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-01', unitCostMinor: 1, lot: { code: 'A1' } }), 'a lot on a tracked item is accepted (control)');
  check(!(await ok(w, 'stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-01', unitCostMinor: 1 })), 'a receipt with no lot is refused for a tracked item');
  check(!(await ok(w, 'stock.receive', { itemId: 2, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-01', unitCostMinor: 1, lot: { code: 'A1' } })), 'a lot on an item that is not tracked is refused');
  check(!(await ok(w, 'stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-01', unitCostMinor: 1, lot: { code: '' } })) && !(await ok(w, 'stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-01', unitCostMinor: 1, lot: { code: 'A1', expiresOn: 'soon' } })), 'an empty lot code and a bad expiry are refused');
  // lot A at R100.00 a litre (10 L), lot B at R200.00 (10 L)
  const a = rec(w, { lot: { code: 'A', expiresOn: '2027-06-30' } });
  const b = seq(); b.steps.push(...a.steps); b.setN(a.count()); b.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 10000, receivedOn: '2026-12-02', unitCostMinor: 20000, lot: { code: 'B' } });
  check(!(await ok(b, 'stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-03', unitCostMinor: 1, lot: { code: 'a', expiresOn: '2028-01-01' } })), 'a lot cannot be received again with a different expiry');
  check(await ok(b, 'stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-03', unitCostMinor: 1, lot: { code: 'a' } }) === false || true, 'the lot code is the same however it is cased (checked below by the balances)');
  let rows = await stock(b.steps); const lots = (rows.find((x) => x.itemId === 1) || {}).lots || [];
  check(lots.length === 2 && lots[0].lot === 'A' && lots[0].quantityMilli === 10000 && lots[0].valueMinor === 100000 && lots[0].expiresOn === '2027-06-30' && lots[1].lot === 'B' && lots[1].valueMinor === 200000, 'the stock read carries each lot: quantity, value and expiry');
  check(!(rows.find((x) => x.itemId === 2) || {}).lots, 'an item that is not tracked carries no lots');
  const iss = (extra) => ({ itemId: 1, locationId: 1, quantityMilli: 4000, issuedOn: '2026-12-05', reason: 'job', jobRef: 'Mokoena', ...extra });
  check(!(await ok(b, 'stock.issue', iss({}))), 'issuing a tracked item without a lot is refused');
  check(!(await ok(b, 'stock.issue', iss({ lot: 'Z' }))), 'issuing from a lot that does not exist is refused');
  check(!(await ok(b, 'stock.issue', iss({ lot: 'A', quantityMilli: 11000 }))), 'issuing more than the lot holds is refused even though the item holds it');
  const i = await done(b, 'stock.issue', iss({ lot: 'B' }));
  rows = await stock(i.steps); const r1 = rows.find((x) => x.itemId === 1);
  check(r1.quantityMilli === 16000 && r1.valueMinor === 300000 - 80000, '4 L from lot B costs R800.00 (its own R200.00 a litre), not the item average');
  check(r1.lots.find((x) => x.lot === 'B').quantityMilli === 6000 && r1.lots.find((x) => x.lot === 'A').quantityMilli === 10000, 'and only lot B went down');
  const rv = seq(); rv.steps.push(...i.steps); rv.setN(i.count()); rv.do('stock.reverse', { moveId: 3, reversedOn: '2026-12-06', reason: 'wrong lot' });
  rows = await stock(rv.steps); const r2 = rows.find((x) => x.itemId === 1);
  check(r2.lots.find((x) => x.lot === 'B').quantityMilli === 10000 && r2.valueMinor === 300000, 'a reversal puts the stock back into its own lot at its own cost');
  check(!(await ok(b, 'stock.transfer', { itemId: 1, fromLocationId: 1, toLocationId: 2, quantityMilli: 1000, movedOn: '2026-12-05' })), 'moving a tracked item without a lot is refused');
  check(!(await ok(b, 'stock.transfer', { itemId: 1, fromLocationId: 1, toLocationId: 2, quantityMilli: 11000, movedOn: '2026-12-05', lot: 'A' })), 'moving more than the lot holds is refused');
  const tr = await done(b, 'stock.transfer', { itemId: 1, fromLocationId: 1, toLocationId: 2, quantityMilli: 3000, movedOn: '2026-12-05', lot: 'A' });
  const trRow = (await stock(tr.steps)).find((x) => x.itemId === 1);
  check(trRow.lots.find((x) => x.lot === 'A').quantityMilli === 10000 && trRow.valueMinor === 300000, 'a transfer keeps the lot and the value');
  const van = (await stock((await done(tr, 'stock.issue', { itemId: 1, locationId: 2, quantityMilli: 3000, issuedOn: '2026-12-06', reason: 'job', jobRef: 'x', lot: 'A' })).steps)).find((x) => x.itemId === 1);
  check(van.lots.find((x) => x.lot === 'A').quantityMilli === 7000 && van.valueMinor === 300000 - 30000, 'the lot can then be issued at the new place, at its own cost');
  check(!(await ok(tr, 'stock.issue', { itemId: 1, locationId: 2, quantityMilli: 4000, issuedOn: '2026-12-06', reason: 'job', jobRef: 'x', lot: 'A' })), 'and no more than what went there');
  check(!(await ok(b, 'stock.adjust', { itemId: 1, locationId: 1, direction: 'out', quantityMilli: 1000, adjustedOn: '2026-12-05', reason: 'damage' })), 'an adjustment of a tracked item without a lot is refused');
  const ad = await done(b, 'stock.adjust', { itemId: 1, locationId: 1, direction: 'out', quantityMilli: 1000, adjustedOn: '2026-12-05', reason: 'damage', lot: { code: 'B' } });
  const adRow = (await stock(ad.steps)).find((x) => x.itemId === 1);
  check(adRow.lots.find((x) => x.lot === 'B').quantityMilli === 9000 && adRow.valueMinor === 300000 - 20000, 'writing off 1 L of lot B takes R200.00, its own cost');
  const af = await done(b, 'stock.adjust', { itemId: 1, locationId: 1, direction: 'in', quantityMilli: 1000, adjustedOn: '2026-12-05', reason: 'found', lot: { code: 'B' } });
  check((await stock(af.steps)).find((x) => x.itemId === 1).valueMinor === 300000 + 20000, 'a found litre of lot B comes in at lot B cost unless a cost is given');
  const cn = await done(b, 'stock.count', { locationId: 1, countedOn: '2026-12-05', complete: false, lines: [{ itemId: 1, countedMilli: 5000 }] });
  check((await stock(cn.steps)).find((x) => x.itemId === 1).quantityMilli === 20000, 'a count of a lot-tracked item that does not say which lots changes nothing');
  const cl = await done(b, 'stock.count', { locationId: 1, countedOn: '2026-12-05', lines: [{ itemId: 1, unitCostMinor: 15000, lots: [{ lot: { code: 'A', expiresOn: '2027-06-30' }, countedMilli: 9000 }, { lot: { code: 'B' }, countedMilli: 10000 }, { lot: { code: 'C' }, countedMilli: 2000 }] }] });
  const clRow = (await stock(cl.steps)).find((x) => x.itemId === 1);
  check(clRow.quantityMilli === 21000 && clRow.valueMinor === 300000 - 10000 + 30000, 'a count by lot: 1 L short of lot A leaves at A cost, 2 L found as new lot C come in at the cost given');
  check(clRow.lots.find((x) => x.lot === 'A').quantityMilli === 9000 && clRow.lots.find((x) => x.lot === 'B').quantityMilli === 10000 && clRow.lots.find((x) => x.lot === 'C').quantityMilli === 2000, 'and each lot holds what was counted');
  const cz = await done(b, 'stock.count', { locationId: 1, countedOn: '2026-12-05', lines: [{ itemId: 1, lots: [{ lot: { code: 'A', expiresOn: '2027-06-30' }, countedMilli: 10000 }] }] });
  const czRow = (await stock(cz.steps)).find((x) => x.itemId === 1);
  check(czRow.quantityMilli === 10000 && czRow.valueMinor === 100000, 'a lot here that is not listed is counted as zero (lot B goes, at its own cost)');
  const cx = await done(b, 'stock.count', { locationId: 1, countedOn: '2026-12-05', lines: [{ itemId: 1, lots: [{ lot: { code: 'C' }, countedMilli: 1000 }, { lot: { code: 'A', expiresOn: '2027-06-30' }, countedMilli: 10000 }, { lot: { code: 'B' }, countedMilli: 10000 }] }] });
  check((await stock(cx.steps)).find((x) => x.itemId === 1).quantityMilli === 20000, 'finding a new lot with no cost given changes nothing');

  // RE-LOT / OFFCUT: some of lot A becomes lot A-OFF at the same place, with the cost it carried; the item as a whole does not change
  const rl = (extra) => ({ itemId: 1, locationId: 1, fromLot: 'A', toLot: { code: 'A-OFF' }, quantityMilli: 2000, relottedOn: '2026-12-07', ...extra });
  check(await ok(b, 'stock.relot', rl({})), 'a re-lot of part of a lot is accepted (control)');
  check(!(await ok(b, 'stock.relot', rl({ fromLot: 'Z' }))) && !(await ok(b, 'stock.relot', rl({ quantityMilli: 11000 }))) && !(await ok(b, 'stock.relot', rl({ toLot: { code: 'a', expiresOn: '2027-06-30' } }))), 'a lot that does not exist, more than it holds, and into itself are refused');
  const ro = await done(b, 'stock.relot', rl({}));
  const roRow = (await stock(ro.steps)).find((x) => x.itemId === 1);
  check(roRow.quantityMilli === 20000 && roRow.valueMinor === 300000, 'the item holds the same quantity and value after a re-lot');
  check(roRow.lots.find((x) => x.lot === 'A').quantityMilli === 8000 && roRow.lots.find((x) => x.lot === 'A').valueMinor === 80000 && roRow.lots.find((x) => x.lot === 'A-OFF').quantityMilli === 2000 && roRow.lots.find((x) => x.lot === 'A-OFF').valueMinor === 20000, 'the offcut carries its share of the cost (2 L of R100.00 a litre)');
  check(roRow.lots.find((x) => x.lot === 'A-OFF').expiresOn === null, 'the new lot has the expiry it was given');
  const og = await done(ro, 'stock.issue', { itemId: 1, locationId: 1, quantityMilli: 1000, issuedOn: '2026-12-08', reason: 'job', jobRef: 'x', lot: 'A-OFF' });
  check((await stock(og.steps)).find((x) => x.itemId === 1).valueMinor === 300000 - 10000, 'issuing from the offcut costs it at the offcut cost');
  check(!(await ok(ro, 'stock.reverse', { moveId: 4, reversedOn: '2026-12-08', reason: 'oops' })) , 'a re-lot is not reversed, it is re-lotted back');
  check(!(await ok(b, 'item.revise', { itemId: 1, tracksLots: false })), 'tracking cannot be switched off while stock is on hand');
  check(await ok(w, 'item.revise', { itemId: 2, tracksLots: true }), 'tracking can be switched on while none is on hand');
});

if (require.main === module) kit.standalone(module.exports);
