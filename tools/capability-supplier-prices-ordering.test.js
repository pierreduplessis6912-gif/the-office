// SUPPLIER PRICES, piece B (docs/decisions/supplier-prices.md): the listed price steers ordering. A reorder suggestion carries the preferred supplier's listed cost and what the order would cost; another trusted supplier is mentioned only when cheaper by the margin (5%) and only as a suggestion; a price typed on an order line is compared with the list. Evidence label for every check: TEST of the engine over the real routes with a recorded database.
const kit = require('./engine-kit.js');

module.exports = kit.guard('supplier prices steer ordering', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'item.revise', 'location.create', 'purchase_order.create', 'purchase_orders.find', 'supplier_prices.import', 'supplier_prices.preview', 'supplier_prices.find', 'supplier_prices.compare', 'stock.reorder_suggestions', 'items.find'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const get = (path, role = 'accountant') => ({ method: 'GET', path, role });
  const post = (path, payload, role = 'accountant') => ({ method: 'POST', path, role, body: payload });
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    prop(cap, payload) { n += 1; steps.push(post('/engine/proposals', { capability: cap, payload, transcript: 't' })); return n; },
    ok(id) { steps.push(post(`/actions/${id}/confirm`, {})); return api; },
    do(cap, payload) { const id = api.prop(cap, payload); api.ok(id); return id; } }; return api; };
  const ext = (src) => { const q = seq(); q.steps.push(...src.steps); q.setN(src.steps.filter((x) => x.method === 'POST' && x.path === '/engine/proposals').length); return q; };
  const line = (description, quantityMilli, unitPriceMinor, unit) => ({ description, quantityMilli, unit, unitPriceMinor, taxBp: 1500 });

  // suppliers: FINFloor (2, preferred), Cape Flooring (3, 8% cheaper per metre), Budget Supplies (4, only 3% cheaper). Item 1 Underlay: m, Roll = 30 m, level 50 m, reorder 100 m. Item 2 Paint: no price listed.
  const base = seq();
  for (const name of ['FINFloor SA', 'Cape Flooring', 'Budget Supplies']) base.do('party.create', { kind: 'organisation', name, roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  base.do('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm', unitCode: 'MTR', units: [{ name: 'Roll', code: 'C62', factorMicro: 30000000 }], reorderLevelMilli: 50000, reorderQtyMilli: 100000, preferredSupplierId: 2 });
  base.do('item.create', { sku: 'PNT-1', name: 'Paint', unit: 'L', reorderLevelMilli: 10000, reorderQtyMilli: 20000, preferredSupplierId: 2 });
  base.do('item.create', { sku: 'UND-2', name: 'Thin underlay', unit: 'm', reorderLevelMilli: 10000, reorderQtyMilli: 45000, preferredSupplierId: 2 });
  base.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 3, costMinor: 1000 }] });
  base.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'Roll', costMinor: 90000, retailMinor: 120000 }] });   // R30.00 a metre
  base.do('supplier_prices.import', { supplierId: 3, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'm', costMinor: 2750 }] });                           // R27.50 a metre: 8.3% cheaper
  base.do('supplier_prices.import', { supplierId: 4, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'm', costMinor: 2910 }] });                           // R29.10 a metre: 3% cheaper

  // the comparison, per stock unit, whatever unit each sells in
  let r = await run({ before: base.steps, ...get('/engine/supplier-prices/compare?itemId=1') });
  let cmp = body(r).result || {}; const row = (sid) => (cmp.prices || []).find((x) => x.supplierId === sid) || {};
  check(status(r) === 200 && (cmp.prices || []).length === 3 && cmp.prices[0].supplierId === 3, 'three suppliers compared, cheapest first (Cape Flooring at R27.50 a metre)');
  check(row(2).costPerStockMilliMinor === 3000000 && row(2).preferred === true && row(2).unit === 'Roll', 'FINFloor\'s R900.00 a roll is R30.00 a metre (3,000,000 thousandths of a cent), and it is the preferred supplier');
  check(row(3).percentVsPreferred === -8.3 && row(3).cheaperByMargin === true, 'Cape Flooring is 8.3% cheaper than the preferred supplier: worth a mention');
  check(row(4).percentVsPreferred === -3 && row(4).cheaperByMargin === false, 'Budget Supplies is only 3% cheaper: not worth a mention');
  check(cmp.marginPercent === 5, 'the margin is 5% until set otherwise');
  r = await run({ before: base.steps, ...get('/engine/supplier-prices/compare?itemId=2') });
  check(status(r) === 200 && ((body(r).result || {}).prices || []).length === 0 && /no listed cost/.test((body(r).result || {}).note || ''), 'an item with no listed price says so rather than showing nothing');
  r = await run({ before: base.steps, ...get('/engine/supplier-prices/compare?itemId=99') });
  check(status(r) === 404, 'comparing an item that does not exist is refused');
  r = await run({ before: base.steps, ...get('/engine/supplier-prices/compare?itemId=1', 'installer') });
  check(status(r) === 403, 'field staff cannot compare supplier costs');

  // the reorder suggestion carries the price
  r = await run({ before: base.steps, ...get('/engine/stock/reorder') });
  const sug = ((body(r).result || {}).suggestions || []);
  const s1 = sug.find((x) => x.itemId === 1) || {}, s2 = sug.find((x) => x.itemId === 2) || {};
  check(s1.listed && s1.listed.supplierId === 2 && s1.listed.unit === 'Roll' && s1.listed.costMinor === 90000, 'the underlay suggestion carries the preferred supplier\'s listed price per roll');
  check(s1.orderValueMinor === 300000, `100 m at R30.00 a metre is an order of R3,000.00 (${s1.orderValueMinor})`);
  check((s1.cheaperElsewhere || []).length === 1 && s1.cheaperElsewhere[0].supplierId === 3 && s1.cheaperElsewhere[0].percentCheaper === 8.3, 'only the supplier cheaper by the margin is mentioned, and as a suggestion');
  const s4 = sug.find((x) => x.itemId === 3) || {};
  check(s4.orderValueMinor === 45000, `45 m at R10.00 a metre is R450.00, so the value follows the quantity (${s4.orderValueMinor})`);
  check(s1.preferredSupplierId === 2, 'the preferred supplier is not switched');
  check(s2.listed === null && s2.orderValueMinor === null && !s2.cheaperElsewhere, 'an item with no listed price still gets its suggestion, with no price and no value');

  // a price that moves
  const up = ext(base); up.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-12-01', rows: [{ itemId: 1, unit: 'Roll', costMinor: 96000 }] });
  r = await run({ before: up.steps, ...get('/engine/stock/reorder') });
  const s3 = (((body(r).result || {}).suggestions) || []).find((x) => x.itemId === 1) || {};
  check(s3.listed.costMinor === 96000 && s3.orderValueMinor === 320000 && (s3.cheaperElsewhere || []).length === 2, 'after a rise to R960.00 a roll the order is R3,200.00 and both cheaper suppliers are now worth a mention');

  // an order line compared with the list
  const po = (unitPriceMinor) => ({ supplierId: 2, orderedOn: '2026-12-02', currency: 'ZAR', lines: [line('Underlay roll', 10000, unitPriceMinor, 'Roll'), line('Paint', 5000, 20000, 'L')], lineItems: [{ lineNo: 1, itemId: 1 }, { lineNo: 2, itemId: 2 }] });
  const o = ext(base); o.do('purchase_order.create', po(99000));
  const list = ((body(await run({ before: o.steps, ...get('/engine/purchase-orders?status=any') })).result || {}).orders || [])[0] || {};
  const ov = (body(await run({ before: o.steps, ...get(`/engine/records/document/${list.id}`) })).result || {});
  const pl = ((ov.collections || {}).progress || []);
  check(pl[0] && pl[0].unitPriceMinor === 99000 && pl[0].listedCostMinor === 90000 && pl[0].vsListPercent === 10 && pl[0].aboveList === true, 'a roll ordered at R990.00 against a list of R900.00 is shown as 10% above the list');
  check(pl[1] && pl[1].listedCostMinor === undefined && pl[1].aboveList === undefined, 'a line with nothing listed shows no comparison');
  const o2 = ext(base); o2.do('purchase_order.create', po(90000));
  const l2 = ((body(await run({ before: o2.steps, ...get('/engine/purchase-orders?status=any') })).result || {}).orders || [])[0] || {};
  const pl2 = (((body(await run({ before: o2.steps, ...get(`/engine/records/document/${l2.id}`) })).result || {}).collections || {}).progress || []);
  check(pl2[0] && pl2[0].vsListPercent === 0 && pl2[0].aboveList === false, 'a line at the listed price is not flagged');
  check(pl2[0].itemId === 1, 'the order line still belongs to its item');

  // an order line that starts at the listed price (the rest of piece B): the engine fills the price in from the list in force and shows what it took
  const pol = (lines, lineItems, listedPrice, supplierId = 2) => ({ supplierId, orderedOn: '2026-12-02', currency: 'ZAR', lines, lineItems, ...(listedPrice ? { listedPrice } : {}) });
  const noPrice = (description, quantityMilli, unit) => ({ description, quantityMilli, unit, taxBp: 1500 });
  const heldOf = (res) => JSON.parse(((((res.writes || {}).pending_actions || {}).added || [])[0] || { payload: '{}' }).payload || '{}');
  const propose = (before, payload, role = 'accountant') => run({ before, ...post('/engine/proposals', { capability: 'purchase_order.create', payload, transcript: 't' }, role) });
  const refused = (res) => status(res) >= 400 || body(res).error || body(res).status === 'refused';
  r = await propose(base.steps, pol([noPrice('Underlay roll', 10000, 'Roll'), line('Paint', 5000, 20000, 'L')], [{ lineNo: 1, itemId: 1 }, { lineNo: 2, itemId: 2 }], [1]));
  const hp = heldOf(r);
  check(status(r) === 200 && body(r).status === 'held' && hp.lines && hp.lines[0].unitPriceMinor === 90000 && hp.lines[1].unitPriceMinor === 20000, `a line that asks for the list starts at R900.00 a roll and the other keeps its own price (${JSON.stringify((hp.lines || []).map((l) => l.unitPriceMinor))})`);
  check(JSON.stringify(hp.listed) === JSON.stringify([{ lineNo: 1, costMinor: 90000, unit: 'Roll', effectiveFrom: '2026-07-01' }]), `the approver is shown what was taken and from when (${JSON.stringify(hp.listed)})`);
  check(hp.totals && hp.totals.netMinor === 10 * 90000 + 5 * 20000, `the totals are worked from the price taken (${JSON.stringify(hp.totals)})`);
  const lo = ext(base); lo.do('purchase_order.create', pol([noPrice('Underlay roll', 10000, 'Roll'), line('Paint', 5000, 20000, 'L')], [{ lineNo: 1, itemId: 1 }, { lineNo: 2, itemId: 2 }], [1]));
  const lord = ((body(await run({ before: lo.steps, ...get('/engine/purchase-orders?status=any') })).result || {}).orders || [])[0] || {};
  const lov = (((body(await run({ before: lo.steps, ...get(`/engine/records/document/${lord.id}`) })).result || {}).collections || {}).progress || []);
  check(lov[0] && lov[0].unitPriceMinor === 90000 && lov[0].aboveList === false, 'once approved the order carries that price, and it is not above the list');
  r = await propose(up.steps, pol([noPrice('Underlay roll', 10000, 'Roll')], [{ lineNo: 1, itemId: 1 }], [1]));
  check(heldOf(r).lines && heldOf(r).lines[0].unitPriceMinor === 96000, 'after the supplier raised its price, a new order starts at the new price');
  r = await propose(base.steps, pol([noPrice('Thin underlay', 4000, null)], [{ lineNo: 1, itemId: 3 }], [1], 2)); check(heldOf(r).lines && heldOf(r).lines[0].unitPriceMinor === 1000, 'a line with no unit starts at the list per stock unit');
  r = await propose(base.steps, pol([noPrice('Underlay metre', 40000, null)], [{ lineNo: 1, itemId: 1 }], [1], 3)); check(heldOf(r).lines && heldOf(r).lines[0].unitPriceMinor === 2750, 'another supplier\'s list is used for an order to that supplier');
  r = await propose(base.steps, pol([noPrice('Underlay roll', 10000, 'Roll')], [{ lineNo: 1, itemId: 1 }], [1], 3)); check(refused(r), 'a supplier that lists the item only by the metre has no price for a roll: refused, never converted');
  r = await propose(base.steps, pol([noPrice('Paint', 5000, 'L')], [{ lineNo: 1, itemId: 2 }], [1])); check(refused(r) && /no listed price/.test(JSON.stringify(body(r))), 'an item the supplier has no listed price for is refused with a plain message');
  r = await propose(base.steps, pol([noPrice('Underlay roll', 10000, 'Roll')], undefined, [1])); check(refused(r) && /names no stock item/.test(JSON.stringify(body(r))), 'a line that names no stock item has no list to start from');
  r = await propose(base.steps, pol([{ ...line('Underlay roll', 10000, 99000, 'Roll') }], [{ lineNo: 1, itemId: 1 }], [1])); check(refused(r), 'a line cannot give a price and ask for the list too');
  r = await propose(base.steps, pol([noPrice('Underlay roll', 10000, 'Roll')], [{ lineNo: 1, itemId: 1 }], [2])); check(refused(r), 'asking for the list on a line the order does not have is refused');
  r = await propose(base.steps, pol([noPrice('Underlay roll', 10000, 'Roll')], [{ lineNo: 1, itemId: 1 }], [1, 1])); check(refused(r), 'the same line twice is refused');
  r = await propose(base.steps, pol([noPrice('Underlay roll', 10000, 'Roll')], [{ lineNo: 1, itemId: 1 }], [1]), 'installer'); check(refused(r) || body(r).status !== 'held', 'field staff cannot place an order');
  r = await propose(base.steps, { ...pol([noPrice('Underlay roll', 10000, 'Roll')], [{ lineNo: 1, itemId: 1 }], [1]), listed: [{ lineNo: 1, costMinor: 1, unit: 'Roll', effectiveFrom: '2026-07-01' }] });
  check(status(r) !== 200 || body(r).status !== 'held' || heldOf(r).lines[0].unitPriceMinor === 90000, 'a person cannot supply their own record of the list price: the engine takes it itself');
  const usd = ext(base); usd.do('supplier_prices.import', { supplierId: 4, effectiveFrom: '2026-07-02', currency: 'USD', rows: [{ itemId: 1, unit: 'm', costMinor: 1500 }] });
  r = await propose(usd.steps, pol([noPrice('Underlay metre', 40000, null)], [{ lineNo: 1, itemId: 1 }], [1], 4)); check(refused(r) && /USD/.test(JSON.stringify(body(r))), 'a list in another currency is not taken as the price of a rand order');
  // the list moves between the proposal and the approval: the approver is not asked to approve a price that is no longer the list
  const st = ext(base); const stId = st.prop('purchase_order.create', pol([noPrice('Underlay roll', 10000, 'Roll')], [{ lineNo: 1, itemId: 1 }], [1]));
  st.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-12-01', rows: [{ itemId: 1, unit: 'Roll', costMinor: 96000 }] });
  r = await run({ before: st.steps, ...post(`/actions/${stId}/confirm`, {}) }); check(status(r) >= 400 || body(r).error, `a list that changed after the proposal makes it stale (${status(r)})`);
});

if (require.main === module) kit.standalone(module.exports);
