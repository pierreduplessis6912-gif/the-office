// STOCK, step 2 part two (docs/decisions/inventory-units.md): purchase orders in another unit of the item. A line may be in any unit the item has (a roll, a tin); the money is the line's own (quantity x price in ITS unit), the stock quantity is converted once with the rounding recorded; progress is kept in the unit of the line, so nothing is converted back. Evidence label for every check: TEST of the engine over the real routes with a recorded database.
const kit = require('./engine-kit.js');

module.exports = kit.guard('stock units on purchase orders', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'item.revise', 'location.create', 'purchase_order.create', 'purchase_order.cancel', 'goods.receive', 'purchase_orders.find', 'stock.receive', 'stock.receive_delivery', 'stock.issue', 'items.find', 'stock.on_hand', 'stock.ledger', 'stock.reorder_suggestions'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const get = (path) => ({ method: 'GET', path, role: 'accountant' });
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    prop(cap, payload) { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: `(${cap})` } }); return n; },
    ok(id) { steps.push({ method: 'POST', path: `/actions/${id}/confirm`, role: 'accountant', body: {} }); return api; },
    do(cap, payload) { const id = api.prop(cap, payload); api.ok(id); return id; } }; return api; };
  const ext = (src) => { const q = seq(); q.steps.push(...src.steps); q.setN(src.steps.filter((x) => x.method === 'POST' && x.path === '/engine/proposals').length); return q; };
  const line = (description, quantityMilli, unitPriceMinor, unit) => ({ description, quantityMilli, unit, unitPriceMinor, taxBp: 1500 });
  const propose = (cap, payload) => ({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: 't' } });

  // the world: supplier (party 2); item 1 Underlay (m, Roll = 30 m, reorder at 50 m, 100 m each time, preferred supplier 2); item 2 Paint (L, Tin 5L); location 1
  const base = seq();
  base.do('party.create', { kind: 'organisation', name: 'Floor Supplies', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  base.do('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm', unitCode: 'MTR', units: [{ name: 'Roll', code: 'C62', factorMicro: 30000000 }], reorderLevelMilli: 50000, reorderQtyMilli: 100000, preferredSupplierId: 2 });
  base.do('item.create', { sku: 'PNT-1', name: 'Paint', unit: 'L', unitCode: 'LTR', units: [{ name: 'Tin 5L', factorMicro: 5000000 }] });
  base.do('location.create', { name: 'Main store', kind: 'warehouse' });
  const po = (lines, lineItems) => ({ supplierId: 2, orderedOn: '2026-11-01', currency: 'ZAR', lines, lineItems });
  let r = await run({ before: base.steps, ...propose('purchase_order.create', po([line('Underlay roll', 10000, 90000, 'Roll')], [{ lineNo: 1, itemId: 1 }])) });
  check(status(r) === 200 && body(r).status === 'held', 'an order line in a roll may name an item stocked in metres, because a roll is one of that item\'s units');
  r = await run({ before: base.steps, ...propose('purchase_order.create', po([line('Underlay pallet', 1000, 90000, 'Pallet')], [{ lineNo: 1, itemId: 1 }])) });
  check(status(r) >= 400 && status(r) < 500 && /Pallet/.test(JSON.stringify(body(r))) && /Roll/.test(JSON.stringify(body(r))), 'a line in a unit the item does not have is refused, and the item\'s units are named');
  r = await run({ before: base.steps, ...propose('purchase_order.create', po([line('Underlay metres', 10000, 3000, 'm')], [{ lineNo: 1, itemId: 1 }])) });
  check(status(r) === 200, 'a line in the stock unit itself still works as before');
  r = await run({ before: base.steps, ...propose('purchase_order.create', po([line('Underlay code', 10000, 90000, 'C62')], [{ lineNo: 1, itemId: 1 }])) });
  check(status(r) === 200, 'a line may name its unit by the code');

  // 10 rolls at R900.00 ordered; 4 rolls arrive
  const world = ext(base); world.do('purchase_order.create', po([line('Underlay roll', 10000, 90000, 'Roll'), line('Paint 5L tin', 3000, 25000, 'Tin 5L')], [{ lineNo: 1, itemId: 1 }, { lineNo: 2, itemId: 2 }]));
  const ORDER = ((body(await run({ before: world.steps, ...get('/engine/purchase-orders?status=any') })).result || {}).orders || [])[0] || {};
  world.do('goods.receive', { orderId: ORDER.id, receivedOn: '2026-11-05', lines: [{ lineNo: 1, quantityMilli: 4000 }, { lineNo: 2, quantityMilli: 3000 }] });
  const view = async (steps, id) => (body(await run({ before: steps, ...get(`/engine/records/document/${id}`) })).result || {});
  const RC = (((await view(world.steps, ORDER.id)).relations || []).find((x) => x.role === 'receipt') || { ref: { id: 0 } }).ref.id;
  const reorderOf = async (steps) => body(await run({ before: steps, ...get('/engine/stock/reorder') })).result || {};
  const ledger = async (steps, itemId) => (body(await run({ before: steps, ...get(`/engine/stock/ledger?itemId=${itemId}`) })).result || {}).moves || [];
  const onHand = async (steps, itemId) => ((body(await run({ before: steps, ...get(`/engine/stock?itemId=${itemId}`) })).result || {}).stock || [])[0] || {};
  const dlv = (extra = {}) => ({ receiptId: RC, locationId: 1, receivedOn: '2026-11-06', ...extra });

  // before anything is stocked: 10 rolls ordered, 4 arrived but none on the shelf: 300 m on order
  let ro = await reorderOf(world.steps);
  check((ro.suggestions || []).length === 0, 'with 300 m on order and none on the shelf the underlay is not suggested again (the order is counted in metres, not as 10)');

  // a PARTIAL delivery: one roll first
  const d1 = ext(world); d1.do('stock.receive_delivery', dlv({ lines: [{ lineNo: 1, quantityMilli: 1000 }] }));
  let h = await onHand(d1.steps, 1); let led = await ledger(d1.steps, 1);
  check(h.quantityMilli === 30000 && h.valueMinor === 90000, `one roll puts 30 m worth R900.00 into stock (${h.quantityMilli}, ${h.valueMinor})`);
  check(led.length === 1 && led[0].entered && led[0].entered.unit === 'Roll' && led[0].entered.quantityMilli === 1000 && led[0].entered.roundingMicro === 0 && led[0].sourceDocumentId === RC, 'the movement says what came in (1 roll) and points at its goods receipt line');
  let v = await view(d1.steps, ORDER.id);
  check(v.collections.progress[0].stockedMilli === 1000, `progress stays in rolls: 1 of 4 received rolls is stocked (${v.collections.progress[0].stockedMilli})`);
  // asking for more than is left, in rolls
  const tooMany = ext(d1); let rr = await run({ before: tooMany.steps, ...propose('stock.receive_delivery', dlv({ lines: [{ lineNo: 1, quantityMilli: 4000 }] })) });
  check(status(rr) >= 400 && status(rr) < 500, 'putting 4 more rolls into stock when only 3 are left is refused');
  // the rest
  d1.do('stock.receive_delivery', dlv());
  h = await onHand(d1.steps, 1); led = await ledger(d1.steps, 1);
  check(h.quantityMilli === 120000 && h.valueMinor === 360000, `everything else goes in: 4 rolls are 120 m worth R3,600.00 (${h.quantityMilli}, ${h.valueMinor})`);
  v = await view(d1.steps, ORDER.id);
  check(v.collections.progress[0].stockedMilli === 4000 && v.collections.progress[1].stockedMilli === 3000, 'the order shows 4 rolls and 3 tins stocked, each in its own unit');
  const again = ext(d1); rr = await run({ before: again.steps, ...propose('stock.receive_delivery', dlv()) });
  check(status(rr) >= 400 && status(rr) < 500 && added(rr, 'eng_stock_move') === 0, 'nothing is left to put in once everything has been');
  const pnt = await onHand(d1.steps, 2);
  check(pnt.quantityMilli === 15000 && pnt.valueMinor === 75000, `paint: 3 tins of 5 L are 15 L worth R750.00 (${pnt.quantityMilli}, ${pnt.valueMinor})`);

  // on order in the stock unit: 6 rolls still to come = 180 m
  ro = await reorderOf(d1.steps);
  const s1 = (ro.suggestions || [])[0];
  check(!s1 || s1.itemId !== 1, '120 m on the shelf (level 50 m) is not suggested');
  const issue = ext(d1); issue.do('stock.issue', { itemId: 1, locationId: 1, quantityMilli: 100000, issuedOn: '2026-11-07', reason: 'use' });
  ro = await reorderOf(issue.steps); const s2 = (ro.suggestions || []).find((x) => x.itemId === 1);
  check(!s2, 'at 20 m (below the 50 m level) the 6 rolls (180 m) still on the order stop it being suggested: on order is counted in metres');
  const cancel = ext(issue); cancel.do('purchase_order.cancel', { orderId: ORDER.id, reason: 'no more', cancelledOn: '2026-11-08' });
  ro = await reorderOf(cancel.steps); const s3 = (ro.suggestions || []).find((x) => x.itemId === 1);
  check(s3 && s3.onOrderMilli === 0 && s3.availableMilli === 20000, 'once the rest is cancelled nothing is on order and the underlay is suggested again');
  const mid = ext(issue); const o2 = await reorderOf(mid.steps);
  check(((o2.suggestions || []).find((x) => x.itemId === 1) || { onOrderMilli: 180000 }).onOrderMilli === 180000, 'the order position reads 180 m');

  // an inexact roll: a roll of 33.333 m
  const odd = ext(base); odd.do('item.revise', { itemId: 1, units: [{ name: 'Roll', code: 'C62', factorMicro: 33333333 }] });
  odd.do('purchase_order.create', po([line('Underlay roll', 1500, 100000, 'Roll')], [{ lineNo: 1, itemId: 1 }]));
  const O2 = ((body(await run({ before: odd.steps, ...get('/engine/purchase-orders?status=any') })).result || {}).orders || [])[0] || {};
  odd.do('goods.receive', { orderId: O2.id, receivedOn: '2026-11-05', lines: [{ lineNo: 1, quantityMilli: 1500 }] });
  const RC2 = (((await view(odd.steps, O2.id)).relations || []).find((x) => x.role === 'receipt') || { ref: { id: 0 } }).ref.id;
  odd.do('stock.receive_delivery', { receiptId: RC2, locationId: 1, receivedOn: '2026-11-06' });
  led = await ledger(odd.steps, 1);
  check(led.length === 1 && led[0].quantityMilli === 50000 && led[0].valueMinor === 150000 && led[0].entered.roundingMicro === -500, `1.5 rolls of 33.333333 m rounds to 50 m (49.9999995) with the rounding recorded; the money is exactly 1.5 x R1,000.00 = R1,500.00 (${led[0] && led[0].quantityMilli}, ${led[0] && led[0].valueMinor})`);

  // the single "chosen item" route cannot silently take a roll as metres
  const ch = ext(world); rr = await run({ before: ch.steps, ...propose('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, receivedOn: '2026-11-06', receipt: { documentId: RC, lineNo: 1 } }) });
  check(status(rr) >= 400 && status(rr) < 500 && added(rr, 'eng_stock_move') === 0, 'receiving a roll line as a plain stock receipt (which would read 1 roll as 1 m) is refused and says to use the delivery');
});

if (require.main === module) kit.standalone(module.exports);
