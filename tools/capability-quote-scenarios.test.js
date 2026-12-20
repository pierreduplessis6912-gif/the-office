// QUOTING, piece C3a (docs/decisions/quote-cost.md section 10): scenarios on a finished quote. "Do the same but use stick-down vinyl": the quote is never touched; the swapped product and its companions come off, the new product is built from its own system, priced at the same margin as the part it replaces; everything else carries over. Recorded at once (a working copy), up to two options besides the original. Evidence: TEST of the engine over the real routes.
const kit = require('./engine-kit.js');

module.exports = kit.guard('quote scenarios', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'quotation.create', 'quotations.find', 'supplier_prices.import', 'item.system.set', 'quotes.compare', 'quotes.cost', 'quotation.take_option', 'quotation.accept', 'quotation.revise'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const seq = () => { let n = 0; const steps = []; const api = { steps, setN(k) { n = k; },
    do(cap, payload) { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: `(${cap})` } }); steps.push({ method: 'POST', path: `/actions/${n}/confirm`, role: 'accountant', body: {} }); return n; },
    act(path, payload, role = 'accountant') { steps.push({ method: 'POST', path, role, body: payload }); return api; } }; return api; };
  const post = (before, path, payload, role = 'accountant') => run({ before, method: 'POST', path, role, body: payload });
  const ql = (description, quantityMilli, unitPriceMinor, unit) => ({ description, quantityMilli, unit, unitPriceMinor, taxBp: 1500 });

  // suppliers: 2 FINFloor, 3 Azura. Items: 1 Azura laminate (m2, Box 2.4 m2, R480.00 a box = R200.00 a m2), 2 Underlay (Roll 15 m2, R300.00), 3 Stick-down vinyl (Box 2.292 m2, R550.00), 4 Adhesive (tub R350.00),
  // 5 Sealant (tube R60.00), 6 Budget laminate (m2, no system recorded, R150.00 a m2 as a box of 2 m2 at R300.00), 7 Skirting (length: a different measure), 8 Plain laminate (no list, no supplier)
  const w = seq();
  w.do('party.create', { kind: 'organisation', name: 'FINFloor', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  w.do('party.create', { kind: 'organisation', name: 'Azura', roles: ['supplier'], contact: { vatNumber: '4222222222' } });
  w.do('item.create', { sku: 'LAM-1', name: 'Azura laminate', unit: 'm2', units: [{ name: 'Box', factorMicro: 2400000 }], preferredSupplierId: 3 });
  w.do('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm2', units: [{ name: 'Roll', factorMicro: 15000000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'VIN-1', name: 'Stick-down vinyl', unit: 'm2', units: [{ name: 'Box', factorMicro: 2292000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'ADH-1', name: 'Adhesive', unit: 'tub', preferredSupplierId: 2 });
  w.do('item.create', { sku: 'SEA-1', name: 'Sealant', unit: 'tube', preferredSupplierId: 2 });
  w.do('item.create', { sku: 'BUD-1', name: 'Budget laminate', unit: 'm2', units: [{ name: 'Box', factorMicro: 2000000 }], preferredSupplierId: 2 });
  w.do('item.create', { sku: 'SKT-1', name: 'Skirting', unit: 'length', preferredSupplierId: 2 });
  w.do('item.create', { sku: 'PLN-1', name: 'Plain laminate', unit: 'm2' });
  w.do('supplier_prices.import', { supplierId: 3, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'Box', costMinor: 48000 }] });
  w.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 2, unit: 'Roll', costMinor: 30000 }, { itemId: 3, unit: 'Box', costMinor: 55000 }, { itemId: 4, costMinor: 35000 }, { itemId: 5, costMinor: 6000 }, { itemId: 6, unit: 'Box', costMinor: 30000 }] });
  w.do('item.system.set', { itemId: 1, wastagePercent: 10, companions: [{ itemId: 2, unit: 'Roll', rule: { kind: 'coverage', coverageMilli: 15000 } }, { itemId: 5, rule: { kind: 'per_job', quantityMilli: 1000 } }] });
  w.do('item.system.set', { itemId: 3, wastagePercent: 5, companions: [{ itemId: 4, rule: { kind: 'coverage', coverageMilli: 20000 } }] });
  // quote 1: the finished laminate job. Laminate 22 m2 at R320.00, underlay 2 rolls at R450.00, sealant 1 at R120.00, labour 20 m2 at R90.00 (no item)
  w.do('quotation.create', { partyId: 1, issuedOn: '2026-12-10', currency: 'ZAR', lines: [ql('Laminate', 22000, 32000, 'm2'), ql('Underlay', 2000, 45000, 'Roll'), ql('Sealant', 1000, 12000, 'tube'), ql('Fitting labour', 20000, 9000, 'm2')], lineItems: [{ lineNo: 1, itemId: 1 }, { lineNo: 2, itemId: 2 }, { lineNo: 3, itemId: 5 }] });
  // quote 2: a job on a laminate that has no listed cost
  w.do('quotation.create', { partyId: 1, issuedOn: '2026-12-11', currency: 'ZAR', lines: [ql('Plain laminate', 10000, 25000, 'm2'), ql('Fitting labour', 10000, 9000, 'm2')], lineItems: [{ lineNo: 1, itemId: 8 }] });
  const quotes = ((body(await run({ before: w.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || []);
  const Q1 = quotes[0] && quotes[0].id, Q2 = quotes[1] && quotes[1].id;
  const cmp = (before, q, role = 'accountant') => post(before, '/engine/quotes/compare', { quotationId: q }, role);
  const add = (before, payload, role = 'accountant') => post(before, '/engine/quotes/scenarios', payload, role);

  let r = await cmp(w.steps, Q1);
  check(status(r) === 200 && body(r).result.options.length === 1 && body(r).result.options[0].label === 'Original', 'a quote with no scenarios shows only the original');
  const o0 = body(r).result.options[0];
  check(o0.totals.netMinor === 986000 && o0.totals.costMinor === 506000 && o0.totals.unpricedLines === 0 && o0.totals.uncostedLines === 1, `the original: R9,860.00 sold, R5,060.00 cost, labour uncosted (${JSON.stringify(o0.totals)})`);

  // do the same, but with stick-down vinyl: instant, attributed, nothing held
  r = await add(w.steps, { quotationId: Q1, fromItemId: 1, toItemId: 3 });
  check(status(r) === 200 && body(r).status === 'ok' && Number.isInteger(body(r).result.scenarioId), `adding a scenario is recorded at once (${JSON.stringify(body(r)).slice(0, 120)})`);
  check(added(r, 'pending_actions') === 0 && added(r, 'eng_event') === 1, 'no approval is held for it and exactly one event is recorded: the scenario');
  const s1 = seq(); s1.steps.push(...w.steps); s1.act('/engine/quotes/scenarios', { quotationId: Q1, fromItemId: 1, toItemId: 3 });
  r = await cmp(s1.steps, Q1); const res = body(r).result || {}; const o1 = res.options[1] || {};
  const L = (o, id, role) => (o.lines || []).find((x) => x.itemId === id && (role === undefined || x.role === role)) || {};
  check(res.options.length === 2 && o1.label === 'Stick-down vinyl' && o1.scenarioId > 0 && o1.by === 'accountant@example.com', 'the option appears beside the original, named for the new product and attributed to who asked');
  check(!(o1.lines || []).some((x) => [1, 2, 5].includes(x.itemId)), 'laminate, its underlay and its sealant are all off the option: nothing is left over from the first product');
  check(L(o1, 4).quantityMilli === 2000 && L(o1, 4).costMinor === 70000 && !(o1.lines || []).some((x) => x.itemId === 2), 'vinyl brings its own adhesive (2 whole tubs) and no underlay');
  check(L(o1, 3).quantityMilli === 23100 && L(o1, 3).costMinor === 554319, `22 m2 of vinyl plus 5% wastage is 23.1 m2, costed at R239.97 a m2 from the box price (${L(o1, 3).quantityMilli}, ${L(o1, 3).costMinor})`);
  check(o1.marginPercent === 37.22 && /margin/i.test(o1.marginNote || 'margin'), 'the new lines keep the margin of the part they replace: 37.22% (what the laminate, underlay and sealant kept)');
  check(L(o1, 3).unitPriceMinor === 38223 && L(o1, 3).netMinor === 882951 && L(o1, 4).unitPriceMinor === 55750 && L(o1, 4).netMinor === 111500, `so vinyl is priced at R382.23 a m2 and adhesive at R557.50 a tub (${L(o1, 3).unitPriceMinor}, ${L(o1, 4).unitPriceMinor})`);
  const lab = (o1.lines || []).find((x) => x.description === 'Fitting labour') || {};
  check(lab.source === 'carried' && lab.netMinor === 180000 && lab.unitPriceMinor === 9000, 'labour carries over unchanged, with the same price');
  check(o1.totals.netMinor === 1174451 && o1.vsOriginal.netMinor === 188451 && o1.vsOriginal.netPercent === 19.1 && o1.vsOriginal.profitMinor === 70132, `against the original it sells R1,884.51 (19.1%) more and keeps R701.32 more (${JSON.stringify(o1.vsOriginal)})`);
  const o0b = res.options[0];
  check(o0b.totals.netMinor === 986000 && o0b.lines.length === 4, 'the original is exactly as it was: nothing about the quote changed');

  // a second option: a laminate with no system recorded
  const s2 = seq(); s2.steps.push(...s1.steps); s2.act('/engine/quotes/scenarios', { quotationId: Q1, fromItemId: 1, toItemId: 6, name: 'Budget option' });
  r = await cmp(s2.steps, Q1); const o2 = (body(r).result.options || [])[2] || {};
  check(body(r).result.options.length === 3 && o2.label === 'Budget option', 'a second option sits beside it, with the name that was given');
  check(o2.systemRecorded === false && /No system is recorded/.test(o2.note || '') && L(o2, 6).role === 'main' && (o2.lines || []).filter((x) => x.source === 'new').length === 1, 'a product with no system recorded is listed alone and the option says nothing is assumed about what goes with it');
  // a third is refused, a duplicate is refused
  r = await add(s2.steps, { quotationId: Q1, fromItemId: 1, toItemId: 3, unit: 'Box' });
  check(status(r) === 409 || status(r) === 422, `a third option is refused: drop one first (${status(r)} ${JSON.stringify(body(r)).slice(0, 100)})`);
  const dup = await add(s1.steps, { quotationId: Q1, fromItemId: 1, toItemId: 3 });
  check(status(dup) >= 400 && /already there/.test(JSON.stringify(body(dup))), 'asking for the same option twice is refused');
  // drop one, add another
  r = await post(s2.steps, '/engine/quotes/scenarios/drop', { scenarioId: o1.scenarioId });
  check(status(r) === 200 && added(r, 'pending_actions') === 0, 'dropping an option is recorded at once as well');
  const s3 = seq(); s3.steps.push(...s2.steps); s3.act('/engine/quotes/scenarios/drop', { scenarioId: o1.scenarioId });
  r = await cmp(s3.steps, Q1);
  check(body(r).result.options.length === 2 && body(r).result.options[1].label === 'Budget option', 'a dropped option is gone from the comparison and the other stays');
  r = await post(s3.steps, '/engine/quotes/scenarios/drop', { scenarioId: o1.scenarioId });
  check(status(r) === 404, 'dropping an option that is already gone is refused');
  s3.act('/engine/quotes/scenarios', { quotationId: Q1, fromItemId: 1, toItemId: 3 });
  r = await cmp(s3.steps, Q1); check(body(r).result.options.length === 3, 'with room again, a new option can be added');

  // a list that rises LATER does not move an option already made: it keeps the day whose lists it used
  const up = seq(); up.steps.push(...s1.steps); up.setN(s1.steps.filter((x) => x.path === '/engine/proposals').length); up.do('supplier_prices.import', { supplierId: 2, effectiveFrom: '2099-01-01', rows: [{ itemId: 3, unit: 'Box', costMinor: 99000 }] });
  r = await cmp(up.steps, Q1); const ou = (body(r).result.options || [])[1] || {};
  check(L(ou, 3).costMinor === 554319 && ou.listsAsOf === o1.listsAsOf, 'a price rise dated later does not change an option already made');

  // the swapped-out part has no listed cost: nothing to carry, nothing priced, and it says so
  const s4 = seq(); s4.steps.push(...w.steps); s4.act('/engine/quotes/scenarios', { quotationId: Q2, fromItemId: 8, toItemId: 3 });
  r = await cmp(s4.steps, Q2); const on = (body(r).result.options || [])[1] || {};
  check(on.marginPercent === null && /no listed cost/.test(on.marginNote || '') && L(on, 3).unitPriceMinor === null && L(on, 3).netMinor === null && L(on, 3).costMinor > 0, 'with no cost behind the part being replaced there is no margin to carry: the new lines show their cost and no price, and the option says why');
  check(on.totals.unpricedLines === 2, 'the unpriced lines are counted, so a total is never mistaken for a full price');

  // C3b: taking an option makes it the quotation, held for approval, through the ordinary revision
  const n1 = s1.steps.filter((x) => x.path === '/engine/proposals').length;
  const take = (before, scenarioId, role = 'accountant') => run({ before, method: 'POST', path: '/engine/proposals', role, body: { capability: 'quotation.take_option', payload: { scenarioId }, transcript: 't' } });
  r = await take(s1.steps, o1.scenarioId);
  const held = JSON.parse(((((r.writes || {}).pending_actions || {}).added || [])[0] || { payload: '{}' }).payload);
  check(status(r) === 200 && body(r).status === 'held' && added(r, 'eng_document') === 0, 'taking an option is held for approval, and nothing is revised until it is approved');
  check(held.quotationId === Q1 && held.lines.length === 3 && held.totals.netMinor === 1174451 && held.totals.taxMinor === 176168 && held.basedOn && held.basedOn.quotationVersion >= 0, `the approver sees the lines the option works out to and the totals: R11,744.51 before VAT (${JSON.stringify(held.totals)})`);
  check(held.lineItems.length === 2 && held.lineItems.some((x) => x.itemId === 3) && held.lineItems.some((x) => x.itemId === 4) && held.lines.some((x) => x.description === 'Fitting labour'), 'the products keep their stock links on the new lines, and labour is carried');
  const t1 = seq(); t1.steps.push(...s1.steps); t1.setN(n1); t1.do('quotation.take_option', { scenarioId: o1.scenarioId });
  const qs = ((body(await run({ before: t1.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || []);
  const oldQ = qs.find((x) => x.id === Q1) || {}, newQ = qs.find((x) => x.id !== Q1 && x.id !== Q2) || {};
  check(oldQ.status === 'superseded' && newQ.id > 0 && newQ.status === 'open', `the original is superseded and a new open revision stands in its place (${oldQ.status}, ${newQ.status})`);
  r = await cmp(t1.steps, newQ.id); check(status(r) === 200 && body(r).result.options.length === 1 && Math.round(body(r).result.options[0].totals.netMinor) === 1174451, 'the new quotation is the vinyl job: R11,744.51 before VAT');
  r = await cmp(t1.steps, Q1); check(body(r).result.options.length === 1, 'the option that was taken no longer shows beside the old quote');
  r = await add(t1.steps, { quotationId: Q1, fromItemId: 1, toItemId: 6 }); check(status(r) >= 400 && /replaced by a later revision/.test(JSON.stringify(body(r))), 'an option cannot be made on a quote that has been replaced');
  // an option that has an unpriced line cannot be taken
  r = await take(s4.steps, on.scenarioId); check(status(r) >= 400 && status(r) < 500 && /no price/.test(JSON.stringify(body(r))), 'an option with lines that have no price cannot be taken as a quotation');
  // the quote changed after the proposal: approving is refused and nothing is revised
  const t2 = seq(); t2.steps.push(...s1.steps); t2.setN(n1);
  t2.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.take_option', payload: { scenarioId: o1.scenarioId }, transcript: 't' } });
  t2.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.revise', payload: { quotationId: Q1, validUntil: '2027-01-31' }, transcript: 't' } }, { method: 'POST', path: `/actions/${n1 + 2}/confirm`, role: 'accountant', body: {} });
  r = await run({ before: t2.steps, method: 'POST', path: `/actions/${n1 + 1}/confirm`, role: 'accountant', body: {} });
  check(status(r) >= 400 && status(r) < 500, `approving an option after its quote has changed is refused (${status(r)})`);
  const qs2 = ((body(await run({ before: t2.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || []);
  check(qs2.length === 3, 'and nothing was revised from the stale option: only the other revision exists');
  // the option works out differently after it was proposed (the vinyl system was re-recorded): approving is refused
  const t3 = seq(); t3.steps.push(...s1.steps); t3.setN(n1);
  t3.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.take_option', payload: { scenarioId: o1.scenarioId }, transcript: 't' } });
  t3.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'item.system.set', payload: { itemId: 3, wastagePercent: 20, companions: [] }, transcript: 't' } }, { method: 'POST', path: `/actions/${n1 + 2}/confirm`, role: 'accountant', body: {} });
  r = await run({ before: t3.steps, method: 'POST', path: `/actions/${n1 + 1}/confirm`, role: 'accountant', body: {} });
  check(status(r) >= 400 && status(r) < 500, `an option that no longer works out to the lines the approver saw is refused (${status(r)})`);
  const qs3 = ((body(await run({ before: t3.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || []);
  check(qs3.length === 2, 'and nothing was revised from it');
  // an accepted quote cannot be revised, so its option cannot be taken
  const ac = seq(); ac.steps.push(...s1.steps); ac.setN(n1); ac.do('quotation.accept', { quotationId: Q1 });
  r = await take(ac.steps, o1.scenarioId); check(status(r) >= 400 && status(r) < 500, 'an accepted quotation cannot be replaced by an option');
  r = await take(s1.steps, 99999); check(status(r) === 404 || (status(r) >= 400 && status(r) < 500), 'an option that does not exist cannot be taken');
  r = await take(s1.steps, o1.scenarioId, 'installer'); check(status(r) === 403, 'field staff cannot take an option');

  // refusals
  const bad = async (payload, why, rx, role = 'accountant') => { const q = await add(w.steps, payload, role); check(status(q) >= 400 && status(q) < 500 && rx.test(JSON.stringify(body(q))), why); };
  await bad({ quotationId: 999, fromItemId: 1, toItemId: 3 }, 'a quote that does not exist is refused', /no such quotation/);
  await bad({ quotationId: Q1, fromItemId: 3, toItemId: 1 }, 'a product that is not on the quote cannot be swapped out', /no line for the product/);
  await bad({ quotationId: Q1, fromItemId: 1, toItemId: 1 }, 'swapping a product for itself is refused', /different one/);
  await bad({ quotationId: Q1, fromItemId: 1, toItemId: 7 }, 'a product measured another way (lengths for square metres) is refused', /cannot be swapped like for like/);
  await bad({ quotationId: Q1, fromItemId: 1, toItemId: 99 }, 'a product that does not exist is refused', /no such product to swap in/);
  await bad({ quotationId: Q1, fromItemId: 1, toItemId: 3, unit: 'Pallet' }, 'a unit the new product does not have is refused', /Pallet/);
  await bad({ quotationId: Q1, fromItemId: 1, toItemId: 3, extra: 1 }, 'a field that is not part of a scenario is refused', /not a field/);
  await bad({ quotationId: Q1, fromItemId: 1, toItemId: 3 }, 'field staff cannot make options', /./, 'installer');
  r = await cmp(w.steps, Q1, 'installer'); check(status(r) === 403, 'field staff cannot see the comparison');
  r = await post(s1.steps, '/engine/quotes/scenarios/drop', { scenarioId: o1.scenarioId }, 'installer'); check(status(r) === 403, 'field staff cannot drop an option');
  r = await cmp(w.steps, 999); check(status(r) === 404, 'comparing a quote that does not exist is refused');
  r = await post(w.steps, '/engine/quotes/compare', { quotationId: Q1, asOf: '2026-02-30' }); check(status(r) === 422, 'an impossible date is refused');
});

if (require.main === module) kit.standalone(module.exports);
