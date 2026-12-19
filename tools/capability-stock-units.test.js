// STOCK, step 2 of docs/decisions/inventory-standards.md: units of measure and conversions (docs/decisions/inventory-units.md). Evidence label for every check: TEST of the engine over the real routes with a recorded database. One stock unit per item; another unit is converted ONCE at the door, rounded half up to a thousandth, and the rounding is recorded so every converted figure can be rebuilt from its own record.
const kit = require('./engine-kit.js');

module.exports = kit.guard('stock units of measure', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const u = kit.bundle('engine/units.ts', 'units');
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'item.revise', 'location.create', 'stock.receive', 'stock.issue', 'stock.adjust', 'stock.transfer', 'stock.reserve', 'stock.count', 'stock.on_hand', 'stock.ledger', 'items.find'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    prop(cap, payload, role = 'accountant') { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }); return n; },
    ok(id, role = 'accountant') { steps.push({ method: 'POST', path: `/actions/${id}/confirm`, role, body: {} }); return api; },
    do(cap, payload, role = 'accountant') { const id = api.prop(cap, payload, role); api.ok(id, role); return id; } }; return api; };
  const ext = (src) => { const q = seq(); q.steps.push(...src.steps); q.setN(src.steps.filter((x) => x.path === '/engine/proposals').length); return q; };
  const ledger = (steps, itemId) => run({ before: steps, method: 'GET', path: `/engine/stock/ledger?itemId=${itemId}`, role: 'accountant' });
  const rowsOf = (res) => (body(res).result || {}).moves || [];

  // ---- 1. THE PURE RULES -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  let c = u.convertQuantity(2000, 30000000);
  check(c.ok && c.value.stockMilli === 60000 && c.value.roundingMicro === 0, 'an exact conversion (2 rolls of 30 m is 60 m) is exact and leaves no rounding');
  c = u.convertQuantity(1000, 333333);
  check(c.ok && c.value.stockMilli === 333 && c.value.roundingMicro === 333000, 'an inexact one rounds to the thousandth and records what was left over');
  c = u.convertQuantity(1000, 333500);
  check(c.ok && c.value.stockMilli === 334 && c.value.roundingMicro === -500000, 'half rounds UP, and the residue is negative when rounding added');
  const back = (e, f, r) => (e * f - r) / 1_000_000;
  c = u.convertQuantity(7000, 123457);
  check(c.ok && back(7000, 123457, c.value.roundingMicro) === c.value.stockMilli, 'the record rebuilds the converted figure exactly: entered x factor minus residue, over a million');
  c = u.convertQuantity(1, 400000);
  check(!c.ok, 'a quantity that rounds to less than one thousandth of the stock unit is refused, never recorded as nothing');
  c = u.convertQuantity(1_000_000_000_000, 1_000_000_000_000);
  check(!c.ok, 'a result beyond the engine limit is refused');
  c = u.convertQuantity(999_999, 1_000_000_000);
  check(c.ok && c.value.stockMilli === 999_999_000, 'large exact conversions are exact (no float drift)');
  const k = u.convertCost(10000, 30000000);
  check(k.stockCostMinor === 333 && k.costRoundingMicro === 10000 * 1_000_000 - 333 * 30000000, 'a cost per roll becomes a cost per metre, with its residue recorded the same way');
  check(u.checkUnitCode('MTR', 'x').ok && u.checkUnitCode('KGM', 'x').ok && !u.checkUnitCode('metre', 'x').ok && !u.checkUnitCode('XYZ', 'x').ok, 'only published Recommendation 20 codes are accepted');
  const card = {}; let why = u.readUnitCard({ units: [{ name: 'Roll', factorMicro: 30000000 }, { name: 'roll', factorMicro: 1 }] }, card, false, 'm');
  check(why && /two units/.test(why), 'two units with the same name (any case) are refused');
  why = u.readUnitCard({ units: [{ name: 'M', factorMicro: 1000000 }] }, {}, false, 'm');
  check(why && /stock unit itself/.test(why), 'a unit equal to the stock unit is refused');
  why = u.readUnitCard({ units: [{ name: 'Roll', factorMicro: 0 }] }, {}, false, 'm');
  check(why !== null, 'a factor of zero is refused');
  why = u.readUnitCard({ units: Array.from({ length: 9 }, (_, i) => ({ name: `u${i}`, factorMicro: 1 })) }, {}, false, 'm');
  check(why !== null, 'more than 8 units are refused');
  why = u.readUnitCard({ units: [{ name: 'Roll', factorMicro: 5, colour: 'red' }] }, {}, false, 'm');
  check(why && /not a field/.test(why), 'an unknown field on a unit is refused');
  check(u.readUnitInput({ inUnit: 'Roll', entered: { unit: 'Roll', quantityMilli: 1, factorMicro: 1, roundingMicro: 0 } }).ok === false, 'naming a unit and giving a made-up record together is refused');

  // ---- 2. THE WORLD: flooring underlay sold by the metre, bought by the 30 m roll; paint in litres, bought by the 5 L tin ----------------------------------------------------------------------------------
  const world = seq();
  world.do('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm', unitCode: 'MTR', units: [{ name: 'Roll', code: 'C62', factorMicro: 30000000 }, { name: 'Piece 1/3 m', factorMicro: 333333 }] });
  world.do('item.create', { sku: 'PNT-1', name: 'Paint', unit: 'L', unitCode: 'LTR', units: [{ name: 'Tin 5L', factorMicro: 5000000 }, { name: 'Tin 20L', factorMicro: 20000000 }, { name: 'ml', code: 'MLT', factorMicro: 1000 }] });
  world.do('item.create', { sku: 'PLM-1', name: 'Pipe 15mm', unit: 'm', unitCode: 'MTR', units: [{ name: 'Length 3m', factorMicro: 3000000 }] });
  world.do('location.create', { name: 'Main store', kind: 'warehouse' });
  world.do('location.create', { name: 'Bakkie 1', kind: 'vehicle' });
  let r = await run({ before: world.steps, method: 'GET', path: '/engine/items?active=true', role: 'accountant' });
  const items = (body(r).result || {}).items || [];
  const und = items.find((x) => x.sku === 'UND-1');
  check(und && und.unitCode === 'MTR' && und.units.length === 2 && und.units[0].name === 'Roll' && und.units[0].code === 'C62' && und.units[0].factorMicro === 30000000, 'an item carries its Recommendation 20 code and its other units, readable from the item list');
  const plain = await kit.route({ env: ENV, seed: kit.seedReceivables(AV), before: [], method: 'GET', path: '/engine/items', role: 'accountant' });
  check(status(plain) === 200, 'a business with no items still answers');
  let bad = ext(world); bad.prop('item.create', { sku: 'BAD-1', name: 'Bad', unit: 'm', unitCode: 'metre' });
  r = await run({ before: world.steps, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'item.create', payload: { sku: 'BAD-1', name: 'Bad', unit: 'm', unitCode: 'metre' }, transcript: 't' } });
  check(status(r) >= 400 && status(r) < 500 && added(r, 'eng_item') === 0, 'an item with a code that is not on the published list is refused');
  r = await run({ before: world.steps, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'item.create', payload: { sku: 'BAD-2', name: 'Bad', unit: 'm', units: [{ name: 'M', factorMicro: 1000000 }] }, transcript: 't' } });
  check(status(r) >= 400 && status(r) < 500, 'an item whose other unit is its own stock unit is refused');

  // ---- 3. RECEIVING IN ANOTHER UNIT ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const a = ext(world);
  a.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 2000, inUnit: 'Roll', receivedOn: '2026-12-19', unitCostMinor: 90000 });
  r = await ledger(a.steps, 1); let rows = rowsOf(r);
  check(rows.length === 1 && rows[0].quantityMilli === 60000, `2 rolls become 60 m on the ledger (${rows.length}, ${rows[0] && rows[0].quantityMilli})`);
  check(rows[0].valueMinor === 180000, `the money is the money: 2 rolls at R900.00 are R1,800.00 whatever the unit (${rows[0] && rows[0].valueMinor})`);
  check(rows[0].entered && rows[0].entered.unit === 'Roll' && rows[0].entered.quantityMilli === 2000 && rows[0].entered.factorMicro === 30000000 && rows[0].entered.roundingMicro === 0, 'the row says what was entered: 2 rolls, the factor, no rounding');
  const b = ext(a);
  b.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, inUnit: 'Piece 1/3 m', receivedOn: '2026-12-19', unitCostMinor: 100 });
  r = await ledger(b.steps, 1); rows = rowsOf(r);
  const last = rows.find((x) => x.quantityMilli === 333);
  check(last && last.entered && last.entered.roundingMicro === 333000 && back(1000, 333333, last.entered.roundingMicro) === 333, 'an inexact receipt is accepted, rounded to 0.333 m, with the rounding recorded and reproducible');
  const byCode = ext(world); byCode.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 1000, inUnit: 'C62', receivedOn: '2026-12-19', unitCostMinor: 90000 });
  r = await ledger(byCode.steps, 1); rows = rowsOf(r);
  check(rows.length === 1 && rows[0].quantityMilli === 30000, 'a unit can be named by its code as well as its name');
  const own = ext(world); own.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 5000, inUnit: 'm', receivedOn: '2026-12-19', unitCostMinor: 3000 });
  r = await ledger(own.steps, 1); rows = rowsOf(r);
  check(rows.length === 1 && rows[0].quantityMilli === 5000 && rows[0].entered === null, 'naming the stock unit itself changes nothing and records no conversion');
  r = await run({ before: world.steps, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'stock.receive', payload: { itemId: 1, locationId: 1, quantityMilli: 1000, inUnit: 'Pallet', receivedOn: '2026-12-19', unitCostMinor: 1 }, transcript: 't' } });
  check(status(r) >= 400 && status(r) < 500 && added(r, 'eng_stock_move') === 0, 'a unit the item does not have is refused, and its list is given');
  r = await run({ before: world.steps, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'stock.receive', payload: { itemId: 1, locationId: 1, quantityMilli: 1, inUnit: 'Piece 1/3 m', receivedOn: '2026-12-19', unitCostMinor: 1 }, transcript: 't' } });
  check(status(r) >= 400 && status(r) < 500, 'a quantity that rounds to nothing is refused, not recorded as zero');
  r = await run({ before: world.steps, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'stock.receive', payload: { itemId: 1, locationId: 1, quantityMilli: 1000, receivedOn: '2026-12-19', unitCostMinor: 1, entered: { unit: 'Roll', quantityMilli: 1000, factorMicro: 30000000, roundingMicro: 0 } }, transcript: 't' } });
  check(status(r) >= 400 && status(r) < 500 && added(r, 'eng_stock_move') === 0, 'a made-up record of a conversion on a plain quantity is refused (the quantity does not agree with it)');

  // ---- 4. THE OTHER MOVES ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const m = ext(a);
  m.do('stock.issue', { itemId: 1, locationId: 1, quantityMilli: 1000, inUnit: 'Roll', issuedOn: '2026-12-19', reason: 'use' });
  r = await ledger(m.steps, 1); rows = rowsOf(r);
  check(rows.some((x) => x.kind === 'issue' && x.quantityMilli === 30000 && x.entered && x.entered.unit === 'Roll'), 'issuing one roll takes 30 m off, recorded as a roll');
  m.do('stock.transfer', { itemId: 1, fromLocationId: 1, toLocationId: 2, quantityMilli: 500, inUnit: 'Roll', movedOn: '2026-12-19' });
  r = await ledger(m.steps, 1); rows = rowsOf(r);
  check(rows.filter((x) => x.kind.startsWith('transfer')).every((x) => x.quantityMilli === 15000 && x.entered && x.entered.quantityMilli === 500), 'half a roll moved between locations is 15 m out and 15 m in, both rows recording what was entered');
  m.do('stock.adjust', { itemId: 1, locationId: 1, direction: 'out', quantityMilli: 1000, inUnit: 'Piece 1/3 m', adjustedOn: '2026-12-19', reason: 'damage' });
  r = await ledger(m.steps, 1); rows = rowsOf(r);
  check(rows.some((x) => x.kind === 'adjust_out' && x.quantityMilli === 333 && x.entered && x.entered.roundingMicro === 333000), 'a write-off in another unit is converted and its rounding recorded');
  const rs = ext(a);
  rs.do('stock.reserve', { itemId: 1, quantityMilli: 1000, inUnit: 'Roll', reservedOn: '2026-12-19', forRef: 'Smith lounge' });
  r = await run({ before: rs.steps, method: 'GET', path: '/engine/stock?itemId=1', role: 'accountant' });
  const oh = ((body(r).result || {}).stock || [])[0];
  check(oh && oh.quantityMilli === 60000 && oh.reservedMilli === 30000, `holding a roll holds 30 m of 60 m (${oh && oh.reservedMilli})`);
  const cn = ext(a);
  cn.do('stock.count', { locationId: 1, countedOn: '2026-12-19', lines: [{ itemId: 1, countedMilli: 1500, inUnit: 'Roll' }] });
  r = await ledger(cn.steps, 1); rows = rowsOf(r);
  check(rows.length === 2 && rows[1].kind === 'adjust_out' && rows[1].quantityMilli === 15000, 'a count of 1.5 rolls against 60 m on the books writes off 15 m');
  const tooMuch = ext(world);
  r = await run({ before: tooMuch.steps, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'stock.issue', payload: { itemId: 1, locationId: 1, quantityMilli: 1000, inUnit: 'Roll', issuedOn: '2026-12-19', reason: 'use' }, transcript: 't' } });
  check(status(r) >= 400 && status(r) < 500 && added(r, 'eng_stock_move') === 0, 'issuing a roll that is not there is refused exactly as in the stock unit');

  // ---- 5. OTHER TRADES, ONE MECHANISM -----------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const t = ext(world);
  t.do('stock.receive', { itemId: 2, locationId: 1, quantityMilli: 3000, inUnit: 'Tin 20L', receivedOn: '2026-12-19', unitCostMinor: 150000 });
  t.do('stock.issue', { itemId: 2, locationId: 1, quantityMilli: 2500, inUnit: 'Tin 5L', issuedOn: '2026-12-19', reason: 'use' });
  t.do('stock.issue', { itemId: 2, locationId: 1, quantityMilli: 250000, inUnit: 'ml', issuedOn: '2026-12-19', reason: 'use' });
  r = await ledger(t.steps, 2); rows = rowsOf(r);
  check(rows[0].quantityMilli === 60000 && rows[1].quantityMilli === 12500 && rows[2].quantityMilli === 250, 'painting: 3 tins of 20 L is 60 L; 2.5 tins of 5 L is 12.5 L; 250 ml is 0.25 L');
  check(rows[0].valueMinor === 450000, 'the receipt value is 3 x R1,500.00 = R4,500.00, not changed by the unit');
  const p = ext(world);
  p.do('stock.receive', { itemId: 3, locationId: 1, quantityMilli: 10000, inUnit: 'Length 3m', receivedOn: '2026-12-19', unitCostMinor: 12000 });
  r = await ledger(p.steps, 3); rows = rowsOf(r);
  check(rows.length === 1 && rows[0].quantityMilli === 30000 && rows[0].valueMinor === 120000, 'plumbing: ten 3 m lengths are 30 m at R1,200.00');

  // ---- 6. A CHANGE BETWEEN PROPOSING AND APPROVING IS STALE, NEVER APPROVED AT A DIFFERENT QUANTITY -------------------------------------------------------------------------------------------------------
  const s = ext(world);
  const id = s.prop('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 2000, inUnit: 'Roll', receivedOn: '2026-12-19', unitCostMinor: 90000 });
  s.do('item.revise', { itemId: 1, units: [{ name: 'Roll', code: 'C62', factorMicro: 25000000 }] });
  s.ok(id);
  r = await run({ before: s.steps.slice(0, -1), method: 'POST', path: `/actions/${id}/confirm`, role: 'accountant', body: {} });
  check(status(r) === 409 && body(r).error === 'stale' && added(r, 'eng_stock_move') === 0, `a roll resized after the receipt was proposed is refused as STALE (${status(r)} ${body(r).error})`);
  const fresh = ext(world);
  fresh.do('item.revise', { itemId: 1, units: [{ name: 'Roll', code: 'C62', factorMicro: 25000000 }] });
  fresh.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 2000, inUnit: 'Roll', receivedOn: '2026-12-19', unitCostMinor: 90000 });
  r = await ledger(fresh.steps, 1); rows = rowsOf(r);
  check(rows.length === 1 && rows[0].quantityMilli === 50000, 'after the revision a new roll receipt uses the new size (2 x 25 m)');
  r = await run({ before: world.steps, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'item.revise', payload: { itemId: 1, units: [{ name: 'M', factorMicro: 1000000 }] }, transcript: 't' } });
  check(status(r) >= 400 && status(r) < 500, 'a revision cannot list the stock unit as another unit');
  const old = ext(a);
  old.do('item.revise', { itemId: 1, units: [{ name: 'Roll', code: 'C62', factorMicro: 25000000 }] });
  r = await ledger(old.steps, 1); rows = rowsOf(r);
  check(rows.length === 1 && rows[0].quantityMilli === 60000 && rows[0].entered.factorMicro === 30000000, 'a past receipt keeps the size it was made with: history does not move when a unit is resized');
});

if (require.main === module) kit.standalone(module.exports);
