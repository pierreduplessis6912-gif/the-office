// QUOTING, piece C2 (docs/decisions/quote-cost.md section 8): product systems. What one main product needs around it, recorded once: wastage and companions with rules (per main unit, coverage, per job). Companions round UP to whole units; wastage is added before companions are worked out; a product with no system says so and nothing is assumed. Evidence: TEST of the engine over the real routes.
const kit = require('./engine-kit.js');

module.exports = kit.guard('product systems', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'supplier_prices.import', 'item.system.set', 'item_systems.find', 'item_systems.build'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const seq = () => { let n = 0; const steps = []; const api = { steps, n: () => n,
    do(cap, payload) { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: `(${cap})` } }); steps.push({ method: 'POST', path: `/actions/${n}/confirm`, role: 'accountant', body: {} }); return n; } }; return api; };
  const propose = (cap, payload, role = 'accountant') => ({ method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: 't' } });
  const build = (before, payload, role = 'accountant') => run({ before, method: 'POST', path: '/engine/item-systems/build', role, body: payload });
  const find = (before, q = '', role = 'accountant') => run({ before, method: 'GET', path: `/engine/item-systems${q}`, role });

  // supplier 2 (FINFloor). Items: 1 Laminate (m2, Box = 2.4 m2, R480.00 a box, preferred 2), 2 Underlay (m2, Roll = 15 m2, R300.00 a roll), 3 Stick-down vinyl (m2, Box = 2.292 m2, R550.00 a box),
  // 4 Adhesive (tub, R350.00 a tub), 5 Sealant (tube, R60.00), 6 Skirting (no list), 7 Retired (inactive is not tested here)
  const w = seq();
  w.do('party.create', { kind: 'organisation', name: 'FINFloor', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  w.do('item.create', { sku: 'LAM-1', name: 'Laminate', unit: 'm2', units: [{ name: 'Box', factorMicro: 2400000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm2', units: [{ name: 'Roll', factorMicro: 15000000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'VIN-1', name: 'Stick-down vinyl', unit: 'm2', units: [{ name: 'Box', factorMicro: 2292000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'ADH-1', name: 'Adhesive', unit: 'tub', preferredSupplierId: 2 });
  w.do('item.create', { sku: 'SEA-1', name: 'Sealant', unit: 'tube', preferredSupplierId: 2 });
  w.do('item.create', { sku: 'SKT-1', name: 'Skirting', unit: 'length' });
  w.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'Box', costMinor: 48000 }, { itemId: 2, unit: 'Roll', costMinor: 30000 }, { itemId: 3, unit: 'Box', costMinor: 55000 }, { itemId: 4, costMinor: 35000 }, { itemId: 5, costMinor: 6000 }] });

  // before any system is recorded: nothing is assumed
  let r = await find(w.steps, '?itemId=1');
  check(status(r) === 200 && (body(r).result.systems || []).length === 0 && /No system is recorded/.test(body(r).result.note || ''), 'a product with no system recorded says so, and assumes nothing');
  r = await build(w.steps, { itemId: 1, quantityMilli: 20000 });
  let b = body(r).result || {}; let L = (role, id) => (b.lines || []).find((x) => x.role === role && (id === undefined || x.itemId === id)) || {};
  check(status(r) === 200 && b.systemRecorded === false && b.lines.length === 1 && b.lines[0].role === 'main' && /nothing is assumed/.test(b.note || ''), 'building without a system lists only the product itself and says nothing is assumed');

  // laminate: 10% wastage; underlay: one roll covers 15 m2; sealant one tube a job. No adhesive.
  w.do('item.system.set', { itemId: 1, wastagePercent: 10, companions: [{ itemId: 2, unit: 'Roll', rule: { kind: 'coverage', coverageMilli: 15000 } }, { itemId: 5, rule: { kind: 'per_job', quantityMilli: 1000 } }] });
  // stick-down vinyl: 5% wastage; adhesive, one tub covers 20 m2 (rounded up to whole tubs). No underlay.
  w.do('item.system.set', { itemId: 3, wastagePercent: 5, companions: [{ itemId: 4, rule: { kind: 'coverage', coverageMilli: 20000 } }] });
  // skirting: a system with nothing around it, on purpose
  w.do('item.system.set', { itemId: 6, companions: [] });

  r = await find(w.steps, '?itemId=1');
  let sys = (body(r).result.systems || [])[0] || {};
  check(sys.recorded === true && sys.wastagePercent === 10 && sys.companions.length === 2 && sys.companions[0].itemName === 'Underlay' && sys.companions[0].unit === 'Roll', 'the laminate system is read back: 10% wastage, underlay in rolls and sealant, with names');
  check(!sys.companions.some((c) => c.itemName === 'Adhesive'), 'laminate has no adhesive');
  r = await find(w.steps);
  check((body(r).result.systems || []).length === 3, 'all three recorded systems are listed');
  r = await find(w.steps, '?itemId=6');
  check((body(r).result.systems || [])[0].companions.length === 0 && (body(r).result.systems || [])[0].recorded === true, 'a system with no companions on purpose is recorded, which is not the same as none recorded');

  // 20 m2 of laminate: +10% = 22 m2 = 9.1667 boxes -> 10 boxes (24 m2). Underlay: 24 m2 x 0.066667 per m2 ... rule is rolls per m2 of main: 24 m2 -> 1.600008 rolls -> 2 rolls. Sealant 1.
  r = await build(w.steps, { itemId: 1, quantityMilli: 20000, unit: 'Box' }); b = body(r).result || {};
  check(b.systemRecorded === true && b.wastagePercent === 10, 'the build reads the recorded system');
  // asked for in boxes: 20 BOXES + 10% = 22 boxes
  check(L('main').quantityMilli === 22000 && L('main').unit === 'Box', `20 boxes asked for plus 10% wastage is 22 whole boxes (${L('main').quantityMilli})`);
  r = await build(w.steps, { itemId: 1, quantityMilli: 20000 }); b = body(r).result || {};
  check(L('main').quantityMilli === 22000 && L('main').unit === 'm2', `20 m2 plus 10% is 22.000 m2, added exactly because it is asked for in m2 (${L('main').quantityMilli})`);
  r = await build(w.steps, { itemId: 1, quantityMilli: 15000, unit: 'Box' }); b = body(r).result || {};
  check(L('main').quantityMilli === 17000, `15 boxes plus 10% is 16.5, bought as 17 whole boxes (${L('main').quantityMilli})`);
  r = await build(w.steps, { itemId: 1, quantityMilli: 20000 }); b = body(r).result || {};
  const und = L('companion', 2), sea = L('companion', 5);
  check(und.quantityMilli === 2000 && und.unit === 'Roll', `22 m2 at 15 m2 a roll is 1.467 rolls, rounded UP to 2 whole rolls (${und.quantityMilli} ${und.unit})`);
  check(und.costed && und.costMinor === 60000 && und.supplierName === 'FINFloor', `2 rolls cost R600.00 at the listed R300.00 a roll (${und.costMinor})`);
  check(sea.quantityMilli === 1000 && sea.rule.kind === 'per_job' && sea.costMinor === 6000, 'one tube of sealant for the job');
  check(!(b.lines || []).some((x) => x.itemId === 4), 'no adhesive appears for laminate');
  check(L('main').costed && L('main').costMinor === 440000, `22 m2 of laminate at R480.00 a 2.4 m2 box (R200.00 a m2) costs R4,400.00 (${L('main').costMinor})`);

  // vinyl: the system swaps: adhesive instead of underlay. 30 m2 + 5% = 31.5 m2; coverage 20 m2 a tub -> 1.575 -> 2 tubs
  r = await build(w.steps, { itemId: 3, quantityMilli: 30000 }); b = body(r).result || {};
  check(L('main').quantityMilli === 31500 && b.lines.length === 2 && L('companion', 4).quantityMilli === 2000 && L('companion', 4).costMinor === 70000, `30 m2 of vinyl +5% is 31.5 m2 and needs 2 whole tubs of adhesive at R350.00 (${JSON.stringify(b.lines.map((x) => [x.itemName, x.quantityMilli]))})`);
  check(!(b.lines || []).some((x) => x.itemId === 2 || x.itemId === 5), 'no underlay and no sealant appear for stick-down vinyl: the companions swap with the product');
  // coverage that divides exactly is not rounded up a tub too far
  r = await build(w.steps, { itemId: 3, quantityMilli: 19047 }); b = body(r).result || {};
  check(L('main').quantityMilli === 20000 && L('companion', 4).quantityMilli === 1000, `19.047 m2 plus 5% is exactly 20 m2 on a 20 m2 coverage is exactly 1 tub, not 2 (${L('companion', 4).quantityMilli})`);

  // a wanted margin
  r = await build(w.steps, { itemId: 3, quantityMilli: 30000, marginPercent: 30 }); b = body(r).result || {};
  check(L('companion', 4).wanted && L('companion', 4).wanted.unitPriceMinor === 50000 && L('companion', 4).wanted.netMinor === 100000 && L('companion', 4).wanted.profitMinor === 30000, `to keep 30% a tub of adhesive is R500.00 (${JSON.stringify(L('companion', 4).wanted)})`);
  check(b.totals.wantedMarginPercent === 30 && b.totals.costedLines === 2, 'the whole job keeps the wanted 30%');

  // a companion with no listed cost is shown, uncosted
  const base = w.steps.filter((x) => x.path === '/engine/proposals').length;
  const e2 = (() => { const q = seq(); q.steps.push(...w.steps); return { steps: q.steps, add(cap, payload) { q.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: 't' } }, { method: 'POST', path: `/actions/${base + 1}/confirm`, role: 'accountant', body: {} }); } }; })();
  e2.add('item.system.set', { itemId: 1, wastagePercent: 10, companions: [{ itemId: 6, rule: { kind: 'per_main', perMainMilli: 400 } }] });
  r = await build(e2.steps, { itemId: 1, quantityMilli: 20000 }); b = body(r).result || {};
  check(L('companion', 6).costed === false && /no preferred supplier/.test(L('companion', 6).costWhy) && L('companion', 6).quantityMilli === 9000, `skirting with no list is shown, at 9 lengths, with no cost (${L('companion', 6).quantityMilli}, ${L('companion', 6).costWhy})`);
  check(b.totals.uncostedLines === 1 && /no listed cost/.test(b.note || ''), 'the totals say a line could not be costed');
  // the latest system stands: re-recording laminate with no companions replaces the old one
  check(!(b.lines || []).some((x) => x.itemId === 2 || x.itemId === 5), 're-recording a system replaces the earlier one entirely: the old underlay and sealant are gone');

  // proposals are held, and refused when wrong
  r = await run({ before: w.steps, ...propose('item.system.set', { itemId: 1, companions: [] }) });
  check(status(r) === 200 && body(r).status === 'held' && added(r, 'eng_event') === 0, 'recording a system is held for approval and nothing is recorded until it is approved');
  const bad = async (payload, why, rx) => { const q = await run({ before: w.steps, ...propose('item.system.set', payload) }); check(status(q) >= 400 && status(q) < 500 && rx.test(JSON.stringify(body(q))), why); };
  await bad({ itemId: 1, companions: [{ itemId: 1, rule: { kind: 'per_job', quantityMilli: 1000 } }] }, 'a product cannot be its own companion', /own companion/);
  await bad({ itemId: 1, companions: [{ itemId: 2, rule: { kind: 'per_job', quantityMilli: 1000 } }, { itemId: 2, rule: { kind: 'per_job', quantityMilli: 1000 } }] }, 'a companion listed twice is refused', /twice/);
  await bad({ itemId: 1, companions: [{ itemId: 2, unit: 'Pallet', rule: { kind: 'per_job', quantityMilli: 1000 } }] }, 'a unit the companion does not have is refused and its units named', /Pallet/);
  await bad({ itemId: 1, companions: [{ itemId: 99, rule: { kind: 'per_job', quantityMilli: 1000 } }] }, 'a companion that does not exist is refused', /no item 99/);
  await bad({ itemId: 99, companions: [] }, 'a product that does not exist is refused', /no such item/);
  await bad({ itemId: 1, wastagePercent: 101, companions: [] }, 'a wastage over 100% is refused', /wastagePercent/);
  await bad({ itemId: 1, companions: [{ itemId: 2, rule: { kind: 'per_main', perMainMilli: 0 } }] }, 'a rule that adds nothing is refused', /perMainMilli/);
  await bad({ itemId: 1, companions: [{ itemId: 2, rule: { kind: 'guess' } }] }, 'an unknown rule is refused', /per_main, coverage or per_job/);
  await bad({ itemId: 1, companions: 'underlay' }, 'companions must be a list', /list/);
  r = await build(w.steps, { itemId: 99, quantityMilli: 1000 }); check(status(r) === 404, 'building for an item that does not exist is refused');
  r = await build(w.steps, { itemId: 1, quantityMilli: 1000, unit: 'Pallet' }); check(status(r) >= 400 && status(r) < 500, 'building in a unit the product does not have is refused');
  r = await build(w.steps, { itemId: 1, quantityMilli: 0 }); check(status(r) === 422, 'a quantity of nothing is refused');
  r = await build(w.steps, { itemId: 1, quantityMilli: 1000 }, 'installer'); check(status(r) === 403, 'field staff cannot build what a job costs');
  r = await find(w.steps, '', 'installer'); check(status(r) === 403, 'field staff cannot read product systems');
});

if (require.main === module) kit.standalone(module.exports);
