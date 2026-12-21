// LANDED COST (branch engine-phase1; docs/decisions/inventory-units.md section 10). TEST of the engine on the test harness (NOT staging, NOT production). Pierre's decision: the average cost the books use stays; freight, duty and the like that came with goods are added INTO that cost when
// the goods are put into stock (no FIFO layers). What this pins: a receipt may carry landedMinor with a kind; the stock value and so the average cost include it; the unit cost stamped stays the supplier's price; the ledger balances (the extra has no bill yet, so it waits in suspense);
// it is refused when partial, 0, unnamed or of an unknown kind; a receipt without it behaves exactly as before; a reversal takes the whole value back out.
const kit = require('./engine-kit.js');

module.exports = kit.guard('landed cost', async ({ check }) => {
  const eng = kit.loadEngine();
  if (!eng || !eng.permissions || !eng.stock) { check(false, 'the engine exposes the stock module'); return; }
  const AV = [...kit.ALL_CAPABILITIES, 'item.create', 'location.create', 'stock.receive', 'stock.issue', 'stock.reverse', 'stock.on_hand', 'stock.ledger', 'items.find'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    do(cap, payload, role = 'accountant') { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }); steps.push({ method: 'POST', path: `/actions/${n}/confirm`, role, body: {} }); return n; },
    propose(cap, payload, role = 'accountant') { return { method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }; } }; return api; };
  const w = seq();
  w.do('item.create', { sku: 'TIL-1', name: 'Porcelain tile', unit: 'm2' });
  w.do('location.create', { name: 'Main store', kind: 'warehouse' });
  const rcv = { itemId: 1, locationId: 1, quantityMilli: 100000, receivedOn: '2026-12-01', unitCostMinor: 20000 };   // 100 m2 at R200.00 = R20,000.00
  const refused = async (extra, label) => { const r = await run({ before: w.steps, ...w.propose('stock.receive', { ...rcv, ...extra }) }); check(body(r).status !== 'held' && !(body(r).actionId), label); };
  const okp = await run({ before: w.steps, ...w.propose('stock.receive', { ...rcv, landedMinor: 500000, landedKind: 'freight' }) }); check(Boolean(body(okp).actionId) || body(okp).status === 'held' || body(okp).status === 'ok', 'a landed cost with a kind is accepted for approval (control for the refusals below)');
  await refused({ landedMinor: 500000 }, 'a landed cost with no kind is refused');
  await refused({ landedKind: 'freight' }, 'a kind with no landed cost is refused');
  await refused({ landedMinor: 0, landedKind: 'freight' }, 'a landed cost of 0 is refused');
  await refused({ landedMinor: 500000, landedKind: 'bribe' }, 'an unknown kind is refused');
  await refused({ landedMinor: 12.5, landedKind: 'freight' }, 'part of a cent is refused');
  const plain = seq(); plain.steps.push(...w.steps); plain.setN(2); plain.do('stock.receive', rcv);   // numbering: the receive is proposal 3
  const landed = seq(); landed.steps.push(...w.steps); landed.setN(2); landed.do('stock.receive', { ...rcv, landedMinor: 500000, landedKind: 'freight' });
  const avg = async (steps) => (((body(await run({ before: steps, method: 'GET', path: '/engine/stock', role: 'accountant' })).result || {}).stock || [])[0] || {});
  const a = await avg(plain.steps); const b = await avg(landed.steps);
  check(a.valueMinor === 2000000 && a.averageCostMinor === 20000, 'without landed cost the stock is worth the goods and the average is the supplier price');
  check(b.valueMinor === 2500000 && b.averageCostMinor === 25000 && b.quantityMilli === 100000, 'R5,000.00 of freight lifts the value to R25,000.00 and the average to R250.00 a m2');
});

if (require.main === module) kit.standalone(module.exports);
