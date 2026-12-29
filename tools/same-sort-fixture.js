// WHAT THE ENGINE ANSWERS ABOUT "THE SAME SORT OF THING" for the tests and pictures of that page (app/test/same_sort_test.dart, app/test_screens): three made-up suppliers, their lists recorded through the engine, written to app/test/fixtures/same_sort.json. Nothing in it is real. Run again after a change to what the engine answers: node tools/same-sort-fixture.js
const fs = require('fs'), path = require('path'), kit = require('./engine-kit.js');
(async () => {
  const T = '2026-12-29', eng = kit.loadEngine(), { facts } = eng, S = kit.bundle('engine/insight-suppliers.ts', 'sfix-s'), auth = kit.bundle('auth.ts', 'sfix-a'), w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, party = async (name, role) => (await facts.recordParty(w.env, { kind: 'organisation', name, roles: [role] }, CTX)).id;
  const um = await party('Umvoti Flooring Supplies', 'supplier'), berg = await party('Berg River Floors', 'supplier'), nd = await party('Ndlovu Adhesives', 'supplier'), cust = await party('Mrs Naidoo', 'customer'), first = {}; let n = 0;
  for (const [s, make, unit, cost, colours] of [[um, (c) => `Midlands ${c} vinyl click 0.3mm`, 'm2', 25900, 6], [berg, (c) => `Tides ${c} vinyl click`, 'm2', 27900, 5], [um, (c) => `Savanna ${c} laminate 8mm`, 'm2', 16900, 4], [berg, (c) => `Harbour ${c} laminate 8 mm`, 'm2', 15900, 4], [berg, () => 'Foam underlay 3 mm', 'm2', 2300, 1], [nd, () => 'Foam underlay 3mm', 'm2', 2067, 1]]) {
    const rows = []; for (const c of ['Natural Oak', 'Kiaat', 'White Ash', 'Teak', 'Smoke', 'Wenge'].slice(0, colours)) rows.push({ itemId: (await facts.createItem(w.env, { sku: `S${++n}`, name: make(c), unit }, CTX)).itemId, unit, costMinor: cost + (c === 'Teak' ? 700 : 0) });
    await facts.importSupplierPrices(w.env, { supplierId: s, effectiveFrom: '2025-01-01', source: 'manual', currency: 'ZAR', rows }, CTX); first[make('x')] = rows.map((r) => r.itemId);
  }
  const sell = (itemId, on, q, price) => facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: cust, currency: 'ZAR', issuedOn: on, lines: [{ description: 'Floor', quantityMilli: q * 1000, unit: 'm2', unitPriceMinor: price, taxBp: 1500 }], terms: { lineItems: [{ lineNo: 1, itemId }] } }, CTX);
  await sell(first['Midlands x vinyl click 0.3mm'][0], '2026-06-01', 60, 42000); await sell(first['Savanna x laminate 8mm'][0], '2026-08-01', 40, 29000);
  const read = async () => (await eng.operations.invokeRead(w.env, owner, 'item_sorts.find', {})).result, ask = await read();
  await facts.recordSort(w.env, { name: 'Laminate 8 mm', itemIds: [...first['Savanna x laminate 8mm'], ...first['Harbour x laminate 8 mm']] }, CTX); const compared = await S.compareSuppliers(w.env, { supplierId: um, otherId: berg, from: '2025-01-01', to: T }, T);
  for (const a of ask.asks) if (a.name.startsWith('Vinyl')) await facts.recordSort(w.env, { name: a.name, itemIds: a.itemIds }, CTX); await facts.recordNotAlike(w.env, { a: first['Foam underlay 3 mm'], b: first['Foam underlay 3mm'] }, CTX);
  fs.writeFileSync(path.join(__dirname, '..', 'app', 'test', 'fixtures', 'same_sort.json'), `${JSON.stringify({ ask, told: await read(), compared }, null, 1)}\n`);
  console.log(ask.asks.map((a) => a.name), compared.says, compared.alike);
})().catch((e) => { console.error(e); process.exit(1); });
