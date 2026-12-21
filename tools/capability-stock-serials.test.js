// SERIAL NUMBERS (branch engine-phase1; docs/decisions/inventory-units.md section 14). TEST of the engine on the test harness (NOT staging, NOT production). A serial number is a lot of exactly one unit. Pinned: tracking needs lots and can only be switched while none is on hand;
// a receipt names the serial numbers (one unit each, none twice, none ever received before); an issue names which ones go and costs each at its own cost; a unit that is not here cannot be issued; nothing else can bring a unit in or split one.
const kit = require('./engine-kit.js');

module.exports = kit.guard('serial numbers', async ({ check }) => {
  const eng = kit.loadEngine();
  if (!eng || !eng.permissions || !eng.stock) { check(false, 'the engine exposes the stock module'); return; }
  const AV = [...kit.ALL_CAPABILITIES, 'item.create', 'item.revise', 'location.create', 'stock.receive', 'stock.issue', 'stock.reverse', 'stock.adjust', 'stock.transfer', 'stock.relot', 'stock.count', 'stock.on_hand'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; }, count() { return n; },
    do(cap, payload, role = 'accountant') { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }); steps.push({ method: 'POST', path: `/actions/${n}/confirm`, role, body: {} }); return n; },
    propose(cap, payload, role = 'accountant') { return { method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }; } }; return api; };
  const stock = async (steps) => ((body(await run({ before: steps, method: 'GET', path: '/engine/stock', role: 'accountant' })).result || {}).stock || []);
  const ok = async (s, cap, payload) => { const r = await run({ before: s.steps, ...s.propose(cap, payload) }); return Boolean(body(r).actionId) || body(r).status === 'held'; };
  const done = async (s, cap, payload) => { const t = seq(); t.steps.push(...s.steps); t.setN(s.count()); t.do(cap, payload); return t; };
  const w = seq();
  w.do('item.create', { sku: 'DRL', name: 'Drill', unit: 'each', tracksLots: true, tracksSerials: true }); w.do('item.create', { sku: 'SAW', name: 'Saw', unit: 'each' });
  w.do('location.create', { name: 'Main store', kind: 'warehouse' }); w.do('location.create', { name: 'Van', kind: 'vehicle' });
  const rcv = (extra) => ({ itemId: 1, locationId: 1, quantityMilli: 3000, receivedOn: '2026-12-01', unitCostMinor: 150000, serials: ['D-001', 'D-002', 'D-003'], ...extra });
  check(await ok(w, 'stock.receive', rcv({})), 'three serial numbers for three units are accepted (control)');
  check(!(await ok(w, 'stock.receive', rcv({ quantityMilli: 2000 }))), 'the quantity must be one unit for each serial number');
  check(!(await ok(w, 'stock.receive', rcv({ serials: ['D-001', 'd-001', 'D-003'] }))), 'a serial number listed twice is refused, however it is cased');
  check(!(await ok(w, 'stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-01', unitCostMinor: 1 })), 'a tracked item received with no serial number is refused');
  check(!(await ok(w, 'stock.receive', { itemId: 2, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-01', unitCostMinor: 1, serials: ['S-1'] })), 'serial numbers on an item that is not tracked by them are refused');
  check(!(await ok(w, 'item.create', { sku: 'X', name: 'X', unit: 'each', tracksSerials: true })) , 'serial tracking without lot tracking is refused on a new item') ;
  const a = await done(w, 'stock.receive', rcv({}));
  let row = (await stock(a.steps)).find((x) => x.itemId === 1);
  check(row.quantityMilli === 3000 && row.valueMinor === 450000 && row.lots.length === 3 && row.lots.every((l) => l.quantityMilli === 1000 && l.valueMinor === 150000), 'each serial number is a lot of one unit at the cost received');
  check(!(await ok(a, 'stock.receive', rcv({ serials: ['D-003', 'D-004'], quantityMilli: 2000 }))), 'a serial number already received is refused');
  check(!(await ok(a, 'stock.issue', { itemId: 1, locationId: 1, quantityMilli: 1000, issuedOn: '2026-12-02', reason: 'job', jobRef: 'x' })), 'issuing a serial item without naming serial numbers is refused');
  const i = await done(a, 'stock.issue', { itemId: 1, locationId: 1, quantityMilli: 2000, issuedOn: '2026-12-02', reason: 'job', jobRef: 'x', serials: ['D-001', 'D-003'] });
  row = (await stock(i.steps)).find((x) => x.itemId === 1);
  check(row.quantityMilli === 1000 && row.valueMinor === 150000 && row.lots.length === 1 && row.lots[0].lot === 'D-002', 'issuing two serial numbers takes those two, leaving D-002');
  const bad = await done(a, 'stock.issue', { itemId: 1, locationId: 1, quantityMilli: 2000, issuedOn: '2026-12-02', reason: 'job', jobRef: 'x', serials: ['D-001', 'D-009'] });
  check((await stock(bad.steps)).find((x) => x.itemId === 1).quantityMilli === 3000, 'a serial number that is not here stops the whole issue: nothing goes');
  const tr = await done(a, 'stock.transfer', { itemId: 1, fromLocationId: 1, toLocationId: 2, quantityMilli: 1000, movedOn: '2026-12-03', lot: 'D-002' });
  const trRow = (await stock(tr.steps)).find((x) => x.itemId === 1);
  check(trRow.quantityMilli === 3000 && (trRow.locations || []).some((l) => l.locationId === 2 && l.quantityMilli === 1000), 'a unit can be moved by its serial number');
  const half = await done(a, 'stock.transfer', { itemId: 1, fromLocationId: 1, toLocationId: 2, quantityMilli: 500, movedOn: '2026-12-03', lot: 'D-002' });
  check(!((await stock(half.steps)).find((x) => x.itemId === 1).locations || []).some((l) => l.locationId === 2), 'half a unit cannot be moved: nothing moves');
  const rl = await done(a, 'stock.relot', { itemId: 1, locationId: 1, fromLot: 'D-001', toLot: { code: 'D-001B' }, quantityMilli: 1000, relottedOn: '2026-12-03' });
  check((await stock(rl.steps)).find((x) => x.itemId === 1).lots.some((l) => l.lot === 'D-001'), 'a serial number cannot be re-lotted into another');
  const af = await done(a, 'stock.adjust', { itemId: 1, locationId: 1, direction: 'in', quantityMilli: 1000, adjustedOn: '2026-12-03', reason: 'found', unitCostMinor: 1, lot: { code: 'D-777' } });
  check((await stock(af.steps)).find((x) => x.itemId === 1).quantityMilli === 3000, 'a unit cannot be adjusted in: it is received with its serial number');
  const ao = await done(a, 'stock.adjust', { itemId: 1, locationId: 1, direction: 'out', quantityMilli: 1000, adjustedOn: '2026-12-03', reason: 'loss', lot: { code: 'D-002' } });
  check((await stock(ao.steps)).find((x) => x.itemId === 1).quantityMilli === 2000, 'a unit lost is written off by its serial number');
  const ro = await done(a, 'item.revise', { itemId: 1, tracksSerials: false });
  check((await stock(ro.steps)).find((x) => x.itemId === 1).card.tracksSerials === true, 'tracking cannot be switched off while stock is on hand');
});

if (require.main === module) kit.standalone(module.exports);
