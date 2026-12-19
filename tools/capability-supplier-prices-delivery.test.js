// SUPPLIER PRICES, closing the loop at delivery (docs/decisions/supplier-prices.md section 11): what a supplier bills, and what is put into stock from a goods receipt, is compared with the supplier's own list. Above the list is advice shown to the approver; it never stops a bill being paid or stock being received. Evidence: TEST of the engine over the real routes.
const kit = require('./engine-kit.js');

module.exports = kit.guard('supplier prices at delivery and bill', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'location.create', 'purchase_order.create', 'goods.receive', 'purchase_orders.find', 'stock.receive_delivery', 'supplier_invoice.record', 'supplier_invoices.find', 'stock.ledger', 'supplier_prices.import', 'items.find', 'stock.on_hand'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const get = (path) => ({ method: 'GET', path, role: 'accountant' });
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    prop(cap, payload) { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: `(${cap})` } }); return n; },
    ok(id) { steps.push({ method: 'POST', path: `/actions/${id}/confirm`, role: 'accountant', body: {} }); return api; },
    do(cap, payload) { const id = api.prop(cap, payload); api.ok(id); return id; } }; return api; };
  const ext = (src) => { const q = seq(); q.steps.push(...src.steps); q.setN(src.steps.filter((x) => x.method === 'POST' && x.path === '/engine/proposals').length); return q; };
  const line = (description, quantityMilli, unitPriceMinor, unit) => ({ description, quantityMilli, unit, unitPriceMinor, taxBp: 1500 });
  const propose = (cap, payload) => ({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: 't' } });

  // supplier 2; Underlay (m, Roll = 30 m) listed at R900.00 a roll; Paint with nothing listed; ordered at R990.00 a roll (10% above list), paint at R200.00
  const base = seq();
  base.do('party.create', { kind: 'organisation', name: 'Floor Supplies', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  base.do('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm', units: [{ name: 'Roll', factorMicro: 30000000 }] });
  base.do('item.create', { sku: 'PNT-1', name: 'Paint', unit: 'L' });
  base.do('location.create', { name: 'Main store', kind: 'warehouse' });
  base.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'Roll', costMinor: 90000 }] });
  const world = ext(base);
  world.do('purchase_order.create', { supplierId: 2, orderedOn: '2026-12-01', currency: 'ZAR', lines: [line('Underlay roll', 10000, 99000, 'Roll'), line('Paint', 5000, 20000, 'L')], lineItems: [{ lineNo: 1, itemId: 1 }, { lineNo: 2, itemId: 2 }] });
  const ORDER = ((body(await run({ before: world.steps, ...get('/engine/purchase-orders?status=any') })).result || {}).orders || [])[0] || {};
  world.do('goods.receive', { orderId: ORDER.id, receivedOn: '2026-12-03', lines: [{ lineNo: 1, quantityMilli: 4000 }, { lineNo: 2, quantityMilli: 5000 }] });
  const view = async (steps, id) => (body(await run({ before: steps, ...get(`/engine/records/document/${id}`) })).result || {});
  const RC = (((await view(world.steps, ORDER.id)).relations || []).find((x) => x.role === 'receipt') || { ref: { id: 0 } }).ref.id;

  // goods received: the approver sees the line above list
  let r = await run({ before: world.steps, ...propose('stock.receive_delivery', { receiptId: RC, locationId: 1, receivedOn: '2026-12-04' }) });
  const held = JSON.parse(((((r.writes || {}).pending_actions || {}).added || [])[0] || { payload: '{}' }).payload);
  const l1 = (held.plan || []).find((x) => x.lineNo === 1) || {}, l2 = (held.plan || []).find((x) => x.lineNo === 2) || {};
  check(status(r) === 200 && body(r).status === 'held', 'putting the delivery into stock is held for approval, as before');
  check(l1.aboveList && l1.aboveList.listedCostMinor === 90000 && l1.aboveList.vsListPercent === 10, 'the approver sees the underlay arrived at R990.00 a roll, 10% above the supplier\'s list of R900.00');
  check(l2.aboveList === undefined, 'a line with nothing listed shows no comparison');
  const rec = ext(world); rec.do('stock.receive_delivery', { receiptId: RC, locationId: 1, receivedOn: '2026-12-04' });
  const led = (body(await run({ before: rec.steps, ...get('/engine/stock/ledger?itemId=1') })).result || {}).moves || [];
  check(led.length === 1 && led[0].quantityMilli === 120000, 'being above the list does not stop the stock being received: 4 rolls are 120 m on the shelf');

  // the supplier's bill: at the order price (matches the order, still above the list) / above the order / at the list / for an item with no list
  const bill = (price, paintPrice = 20000) => ({ supplierId: 2, invoicedOn: '2026-12-05', currency: 'ZAR', supplierInvoiceNumber: `INV-${price}`, orderId: ORDER.id, category: 'materials', taxInvoiceHeld: true, lines: [{ orderLineNo: 1, description: 'Underlay roll', quantityMilli: 4000, unit: 'Roll', unitPriceMinor: price, taxBp: 1500 }, { orderLineNo: 2, description: 'Paint', quantityMilli: 5000, unit: 'L', unitPriceMinor: paintPrice, taxBp: 1500 }] });
  const matchOf = async (price) => { const q = await run({ before: world.steps, ...propose('supplier_invoice.record', bill(price)) }); return (JSON.parse(((((q.writes || {}).pending_actions || {}).added || [])[0] || { payload: '{}' }).payload).match || { lines: [] }); };
  let m = await matchOf(99000);
  check(m.status === 'matched' && m.lines[0].aboveList && m.lines[0].aboveList.vsListPercent === 10, 'a bill at the order price is a clean match with the order, and still says it is 10% above the supplier\'s list');
  check(m.lines[1].aboveList === undefined, 'the paint, with nothing listed, is not compared');
  m = await matchOf(105000);
  check(m.status === 'variance' && m.lines[0].variances.includes('price') && m.lines[0].aboveList.vsListPercent === 16.7, 'a bill above the order is a price variance as before, and says it is 16.7% above the list');
  m = await matchOf(90000);
  check(m.lines[0].variances.includes('price') && m.lines[0].aboveList === undefined, 'a bill at the list price is not above the list (it is below the order, so still a price variance with the order)');

  // recorded: the flag stays on the bill, which can be paid when it matches the order
  const rb = ext(world); rb.do('supplier_invoice.record', bill(99000));
  const BILL = ((body(await run({ before: rb.steps, ...get('/engine/supplier-invoices?status=any') })).result || {}).bills || [])[0] || {};
  const bv = await view(rb.steps, BILL.id);
  const bm = (bv.collections || {}).billMatch || [];
  check(bm.length === 2 && bm[0].aboveList && bm[0].aboveList.listedCostMinor === 90000 && bm[1].aboveList === undefined, 'the recorded bill keeps its above-list advice on the line');
  check(BILL.payable === true && BILL.matchStatus === 'matched', 'advice does not make the bill unpayable: it matches the order');
});

if (require.main === module) kit.standalone(module.exports);
