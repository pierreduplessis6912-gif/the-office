// QUOTING, piece C4a (docs/decisions/quote-cost.md section 14): the margin on a what-if option. The dial (or a spoken "make it 30 percent") sets the margin an option is priced at; the engine works the price out, the app computes nothing. A preview prices an option at a margin without recording it; setting records it (a working copy: instant, attributed, never held); taking an option takes the price at that margin.
const kit = require('./engine-kit.js');

module.exports = kit.guard('quote option margin', async ({ check }) => {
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

  const s1 = seq(); s1.steps.push(...w.steps); s1.act('/engine/quotes/scenarios', { quotationId: Q1, fromItemId: 1, toItemId: 3 });
  let r = await cmp(s1.steps, Q1); const o1 = (body(r).result || {}).options[1] || {}; const SID = o1.scenarioId;
  const L = (o, id) => (o.lines || []).find((x) => x.itemId === id) || {};
  check(o1.marginPercent === 37.22 && o1.marginChosen === false && o1.carriedMarginPercent === 37.22, `an option starts at the margin it carries (${o1.marginPercent})`);
  const vinylNet0 = L(o1, 3).netMinor;
  // preview: priced at the asked margin, nothing recorded
  r = await post(s1.steps, '/engine/quotes/compare', { quotationId: Q1, preview: { scenarioId: SID, marginPercent: 30 } });
  let p1 = (body(r).result || {}).options[1] || {};
  check(status(r) === 200 && p1.marginPercent === 30 && p1.marginChosen === true && p1.carriedMarginPercent === 37.22, 'a preview prices the option at the margin asked and still says what it carried');
  check(L(p1, 3).netMinor < vinylNet0 && L(p1, 3).costMinor === L(o1, 3).costMinor, 'a lower margin lowers the price and leaves the cost alone');
  check(p1.totals.marginPercent !== null && Math.abs(p1.totals.marginPercent - 30) < 0.5, `the costed lines keep about 30 percent (${p1.totals.marginPercent})`);
  check(added(r, 'eng_event') === 0, 'a preview records nothing');
  r = await cmp(s1.steps, Q1); check(((body(r).result || {}).options[1] || {}).marginPercent === 37.22, 'and the option is still at its carried margin afterwards');
  // set: recorded at once, attributed, never held; the latest wins
  r = await post(s1.steps, '/engine/quotes/scenarios/margin', { scenarioId: SID, marginPercent: 30 });
  check(status(r) === 200 && body(r).status === 'ok' && added(r, 'eng_event') === 1 && added(r, 'pending_actions') === 0, 'setting a margin records one event and holds nothing');
  const s2 = seq(); s2.steps.push(...s1.steps); s2.act('/engine/quotes/scenarios/margin', { scenarioId: SID, marginPercent: 30 }); s2.act('/engine/quotes/scenarios/margin', { scenarioId: SID, marginPercent: 41.5 });
  r = await cmp(s2.steps, Q1); const o2 = (body(r).result || {}).options[1] || {};
  check(o2.marginPercent === 41.5 && o2.marginChosen === true && L(o2, 3).netMinor > vinylNet0, 'the latest margin set is the one the option is priced at');
  check(((body(r).result || {}).options[0] || {}).totals.netMinor === 986000, 'the original quote is untouched by it');
  // a preview wins over a set margin for that option only, and is not kept
  r = await post(s2.steps, '/engine/quotes/compare', { quotationId: Q1, preview: { scenarioId: SID, marginPercent: 20 } });
  check(((body(r).result || {}).options[1] || {}).marginPercent === 20, 'a preview beats the set margin while it is being looked at');
  // an option with no costed part had no margin to carry: choosing one prices it
  const nc = seq(); nc.steps.push(...w.steps); nc.act('/engine/quotes/scenarios', { quotationId: Q2, fromItemId: 8, toItemId: 3 });
  r = await cmp(nc.steps, Q2); const on = (body(r).result || {}).options[1] || {}; const NID = on.scenarioId;
  check(on.marginPercent === null && (on.lines || []).some((x) => x.unitPriceMinor === null), 'an option with nothing to carry a margin from is not priced');
  nc.act('/engine/quotes/scenarios/margin', { scenarioId: NID, marginPercent: 35 });
  r = await cmp(nc.steps, Q2); const on2 = (body(r).result || {}).options[1] || {};
  check(on2.marginPercent === 35 && (on2.lines || []).filter((x) => x.costMinor !== null).every((x) => x.unitPriceMinor !== null) && !on2.marginNote, 'choosing a margin prices it');
  // taking the option takes the price at the set margin: the approver sees it, and the new quotation carries it
  const take = (before, scenarioId) => run({ before, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.take_option', payload: { scenarioId }, transcript: 't' } });
  r = await take(s2.steps, SID);
  const held = JSON.parse(((((r.writes || {}).pending_actions || {}).added || [])[0] || { payload: '{}' }).payload);
  check(status(r) === 200 && body(r).status === 'held' && held.totals && held.totals.netMinor > 1174451, `taking an option held at 41.5 percent asks for more than the carried margin did (${JSON.stringify(held.totals)})`);
  const nProps = s2.steps.filter((x) => x.path === '/engine/proposals').length;
  const t1 = seq(); t1.steps.push(...s2.steps); t1.setN(nProps); t1.do('quotation.take_option', { scenarioId: SID });
  const qs = ((body(await run({ before: t1.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || []);
  const newQ = qs.find((x) => x.id !== Q1 && x.id !== Q2) || {};
  check(newQ.id > 0 && newQ.status === 'open', `the option was taken as a new open quotation (${newQ.status})`);
  // the margin changed after the proposal: approving is refused and nothing is revised
  const t2 = seq(); t2.steps.push(...s2.steps); t2.setN(nProps);
  t2.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.take_option', payload: { scenarioId: SID }, transcript: 't' } });
  t2.act('/engine/quotes/scenarios/margin', { scenarioId: SID, marginPercent: 25 });
  r = await run({ before: t2.steps, method: 'POST', path: `/actions/${nProps + 1}/confirm`, role: 'accountant', body: {} });
  check(status(r) >= 400 && status(r) < 500, `approving an option after its margin was changed is refused (${status(r)})`);
  const qs2 = ((body(await run({ before: t2.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || []);
  check(qs2.length === 2, 'and nothing was revised from the stale price');
  // refusals
  const bad = async (payload, why, rx, role = 'accountant') => { const q = await post(s1.steps, '/engine/quotes/scenarios/margin', payload, role); check(status(q) >= 400 && status(q) < 500 && rx.test(JSON.stringify(body(q))), why); };
  await bad({ scenarioId: 99999, marginPercent: 30 }, 'an option that does not exist is refused', /no such option/);
  await bad({ scenarioId: SID, marginPercent: 100 }, 'a margin of 100 percent is refused', /below|not including|from 0/);
  await bad({ scenarioId: SID, marginPercent: -1 }, 'a negative margin is refused', /from 0/);
  await bad({ scenarioId: SID, marginPercent: 30.25 }, 'a margin finer than a tenth of a percent is refused', /tenths/);
  await bad({ scenarioId: SID, marginPercent: '30' }, 'a margin that is not a number is refused', /from 0/);
  await bad({ scenarioId: SID, marginPercent: 30, extra: 1 }, 'a field that is not part of it is refused', /not a field/);
  await bad({ scenarioId: SID, marginPercent: 30 }, 'field staff cannot set an option margin', /./, 'installer');
  r = await post(s1.steps, '/engine/quotes/compare', { quotationId: Q1, preview: { scenarioId: SID, marginPercent: 150 } }); check(status(r) === 422, 'a preview with an impossible margin is refused');
  const dr = seq(); dr.steps.push(...s1.steps); dr.act('/engine/quotes/scenarios/drop', { scenarioId: SID });
  r = await post(dr.steps, '/engine/quotes/scenarios/margin', { scenarioId: SID, marginPercent: 30 }); check(status(r) >= 400 && status(r) < 500, 'a dropped option cannot be given a margin');
});

if (require.main === module) kit.standalone(module.exports);
