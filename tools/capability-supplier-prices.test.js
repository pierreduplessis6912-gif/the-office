// SUPPLIER PRICES, piece A (docs/decisions/supplier-prices.md), proved on the real FINFloor July 2026 list (nett and retail per m2, boxes of 2.292 m2 and so on): a list is read into rows, previewed against the items, and recorded as ONE approval; a price holds until a later one replaces it; nothing is recorded without approval. Evidence label for every check: TEST of the engine over the real routes with a recorded database.
const kit = require('./engine-kit.js');

module.exports = kit.guard('supplier prices', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'item.revise', 'supplier_prices.import', 'supplier_prices.preview', 'supplier_prices.find', 'items.find'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const get = (path, role = 'accountant') => ({ method: 'GET', path, role });
  const post = (path, payload, role = 'accountant') => ({ method: 'POST', path, role, body: payload });
  const propose = (cap, payload, role = 'accountant') => post('/engine/proposals', { capability: cap, payload, transcript: 't' }, role);
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    prop(cap, payload) { n += 1; steps.push(propose(cap, payload)); return n; },
    ok(id) { steps.push(post(`/actions/${id}/confirm`, {})); return api; },
    do(cap, payload) { const id = api.prop(cap, payload); api.ok(id); return id; } }; return api; };
  const ext = (src) => { const q = seq(); q.steps.push(...src.steps); q.setN(src.steps.filter((x) => x.method === 'POST' && x.path === '/engine/proposals').length); return q; };

  // the world: FINFloor (party 2, a supplier); ranges stocked in m2 with a box of the stated size
  const base = seq();
  base.do('party.create', { kind: 'organisation', name: 'FINFloor SA', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  base.do('item.create', { sku: 'AGT-BELLA', name: 'AGT Bella Neo', unit: 'm2', unitCode: 'MTK', units: [{ name: 'Box', factorMicro: 2292000 }] });
  base.do('item.create', { sku: 'AGT-NATURA', name: 'AGT Natura Line', unit: 'm2', unitCode: 'MTK', units: [{ name: 'Box', factorMicro: 1830000 }] });
  base.do('item.create', { sku: 'HDPE-50', name: 'HDPE 80 micron sheeting', unit: 'm2', unitCode: 'MTK', units: [{ name: 'Roll', factorMicro: 50000000 }] });
  base.do('item.create', { sku: 'PRF-STAIR', name: 'Stairnosing profile', unit: 'm' });
  const SUP = 2, BELLA = 1, NATURA = 2, HDPE = 3;
  const list1 = { supplierId: SUP, effectiveFrom: '2026-07-01', source: 'list', listName: 'FINFloor retail and nett pricelist July 2026', rows: [
    { itemId: BELLA, costMinor: 18500, retailMinor: 26429, supplierCode: 'BELLA NEO' },
    { itemId: NATURA, costMinor: 21000, retailMinor: 30000 },
    { itemId: HDPE, unit: 'Roll', costMinor: 44000, retailMinor: 62857 } ] };

  // the preview before anything exists
  const rows1 = [{ name: 'AGT Bella Neo', costMinor: 18500, retailMinor: 26429 }, { name: 'AGT NATURA LINE', costMinor: 21000 }, { sku: 'HDPE-50', unit: 'Roll', costMinor: 44000 }, { name: 'AGT Armonia Large', costMinor: 22500 }, { name: 'AGT Natura', unit: 'Pallet', costMinor: 1 }, { name: 'Nothing priced' }];
  let r = await run({ before: base.steps, ...post('/engine/supplier-prices/preview', { supplierId: SUP, rows: rows1 }) });
  let pv = body(r).result || {}; const st = (i) => (pv.rows || [])[i] || {};
  check(status(r) === 200 && pv.summary && pv.summary.new === 3 && pv.summary.unmatched === 2 && pv.summary.invalid === 1, `first preview: 3 new, 2 not matched, 1 invalid (${JSON.stringify(pv.summary)})`);
  check(st(0).matchedBy === 'name' && st(1).matchedBy === 'name' && st(2).matchedBy === 'sku' && st(2).unit === 'Roll', 'items are matched by exact name (any capitals) or by code, and a unit is read as the item\'s own');
  check(st(3).status === 'unmatched' && st(3).itemId === undefined, 'a product the business does not stock is "not matched", never guessed');
  check(st(4).status === 'unmatched' && st(4).itemId === undefined, 'a name that is only close ("AGT Natura") is never silently taken as an item');
  check(st(5).status === 'invalid' && /no price/.test(st(5).reason), 'a line with no price is invalid');
  r = await run({ before: base.steps, ...post('/engine/supplier-prices/preview', { supplierId: SUP, rows: [{ name: 'AGT Natura', costMinor: 1 }] }) });
  const sg = ((body(r).result || {}).rows || [])[0] || {};
  check(sg.status === 'unmatched' && (sg.suggestions || []).some((x) => x.itemId === NATURA), 'a close name comes back with suggestions for a person to choose from');
  r = await run({ before: base.steps, ...post('/engine/supplier-prices/preview', { supplierId: 1, rows: rows1.slice(0, 1) }) });
  check(status(r) >= 400 && status(r) < 500, 'a preview for someone who is not a supplier is refused');
  r = await run({ before: base.steps, ...post('/engine/supplier-prices/preview', { supplierId: SUP, rows: rows1.slice(0, 1) }, 'installer') });
  check(status(r) === 403, 'field staff cannot see what suppliers charge');

  // recording needs an approval and records nothing before it
  r = await run({ before: base.steps, ...propose('supplier_prices.import', list1) });
  check(status(r) === 200 && body(r).status === 'held' && added(r, 'eng_event') === 0, 'a list is held for approval and no price is recorded until it is approved');
  r = await run({ before: base.steps, ...propose('supplier_prices.import', { ...list1, supplierId: 1 }) });
  check(status(r) >= 400 && status(r) < 500, 'a list for someone who is not a supplier is refused');
  r = await run({ before: base.steps, ...propose('supplier_prices.import', { ...list1, rows: [...list1.rows, list1.rows[0]] }) });
  check(status(r) >= 400 && status(r) < 500, 'an item twice in one list (same unit) is refused');
  r = await run({ before: base.steps, ...propose('supplier_prices.import', { ...list1, rows: [{ itemId: BELLA, unit: 'Pallet', costMinor: 1 }] }) });
  check(status(r) >= 400 && status(r) < 500 && /Box/.test(JSON.stringify(body(r))), 'a unit the item does not have is refused and its units are named');
  r = await run({ before: base.steps, ...propose('supplier_prices.import', { ...list1, rows: [{ itemId: BELLA }] }) });
  check(status(r) >= 400 && status(r) < 500, 'a row with no price at all is refused');
  r = await run({ before: base.steps, ...propose('supplier_prices.import', { ...list1, rows: [{ itemId: 99, costMinor: 1 }] }) });
  check(status(r) >= 400 && status(r) < 500, 'a price for an item that does not exist is refused');
  r = await run({ before: base.steps, ...propose('supplier_prices.import', list1, 'installer') });
  check(status(r) === 403, 'field staff cannot propose a supplier price list');

  const a = ext(base); a.do('supplier_prices.import', list1);
  r = await run({ before: a.steps, ...get('/engine/supplier-prices') });
  let prices = (body(r).result || {}).prices || [];
  const pr = (id, unit) => prices.find((x) => x.itemId === id && (unit === undefined || x.unit === unit)) || {};
  check(prices.length === 3 && pr(BELLA).costMinor === 18500 && pr(BELLA).retailMinor === 26429 && pr(BELLA).unit === 'm2' && pr(BELLA).effectiveFrom === '2026-07-01' && pr(BELLA).itemName === 'AGT Bella Neo', 'approving the list records 3 prices, each with cost, retail, unit and date');
  check(pr(HDPE).unit === 'Roll' && pr(HDPE).costMinor === 44000 && pr(HDPE).listName === 'FINFloor retail and nett pricelist July 2026', 'a price per roll stays a price per roll, with the list it came from');
  check(pr(BELLA).supplierCode === 'BELLA NEO', 'the supplier\'s own code is kept');

  // the code is remembered: a later list matches by code alone
  r = await run({ before: a.steps, ...post('/engine/supplier-prices/preview', { supplierId: SUP, rows: [{ supplierCode: 'Bella Neo', costMinor: 19600, retailMinor: 28000 }, { name: 'AGT Natura Line', costMinor: 21000, retailMinor: 30000 }, { name: 'AGT Natura Line', costMinor: 21000 }, { sku: 'HDPE-50', unit: 'Roll', costMinor: 55000 }] }) });
  pv = body(r).result || {};
  check(st(0).matchedBy === 'supplier_code' && st(0).status === 'changed' && st(0).oldCostMinor === 18500 && st(0).costChangePercent === 5.9 && !st(0).bigJump, `a remembered code matches; cost 185.00 to 196.00 is shown as +5.9% (${st(0).costChangePercent})`);
  check(st(1).status === 'unchanged' && st(2).status === 'unchanged', 'an unchanged price is shown as unchanged (with or without the retail price)');
  check(st(3).status === 'changed' && st(3).costChangePercent === 25 && st(3).bigJump === true && pv.summary.bigJumps === 1, 'a +25% jump is marked as a big jump');

  // a later list: prices hold until replaced; history is kept; a cost-only line keeps the retail price
  const b = ext(a); b.do('supplier_prices.import', { supplierId: SUP, effectiveFrom: '2026-12-01', source: 'list', listName: 'December increase', rows: [{ itemId: BELLA, costMinor: 19600 }] });
  r = await run({ before: b.steps, ...get('/engine/supplier-prices?itemId=1&history=true') });
  const res = body(r).result || {};
  check((res.prices || []).length === 1 && res.prices[0].costMinor === 19600 && res.prices[0].retailMinor === 26429 && res.prices[0].effectiveFrom === '2026-12-01', 'the December cost replaces July\'s; the retail price carries forward until the supplier changes it');
  check((res.history || []).length === 2 && res.history[0].costMinor === 18500, 'July\'s price is still on record');
  r = await run({ before: b.steps, ...get('/engine/supplier-prices?itemId=1&asOf=2026-09-15') });
  check(((body(r).result || {}).prices || [])[0].costMinor === 18500, 'as at 15 September the price in force was still the July one');
  r = await run({ before: b.steps, ...get('/engine/supplier-prices?itemId=1&asOf=2027-06-01') });
  check(((body(r).result || {}).prices || [])[0].costMinor === 19600, 'a price does not expire: a year later it still holds');
  r = await run({ before: b.steps, ...get('/engine/supplier-prices?supplierId=1') });
  check(((body(r).result || {}).prices || []).length === 0, 'asking for a customer\'s prices finds none');
  // the same date, a later decision wins
  const c = ext(a); c.do('supplier_prices.import', { supplierId: SUP, effectiveFrom: '2026-07-01', source: 'typed', rows: [{ itemId: NATURA, costMinor: 20500 }] });
  r = await run({ before: c.steps, ...get('/engine/supplier-prices?itemId=2') });
  check(((body(r).result || {}).prices || [])[0].costMinor === 20500 && ((body(r).result || {}).prices || [])[0].retailMinor === 30000, 'for the same date the later decision wins');
  r = await run({ before: base.steps, ...get('/engine/supplier-prices') });
  check(status(r) === 200 && ((body(r).result || {}).prices || []).length === 0, 'with nothing recorded the answer is an empty list, not an error');
  r = await run({ before: a.steps, ...get('/engine/supplier-prices', 'installer') });
  check(status(r) === 403, 'field staff cannot read supplier prices');
});

if (require.main === module) kit.standalone(module.exports);
