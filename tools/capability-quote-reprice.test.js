// QUOTING, piece 2 of the quote workspace (docs/decisions/quote-cost.md section 18): the dial on the quote itself. A what-if prices the quote at a margin (each line with a listed cost priced to keep it, every other line left as it is) and records NOTHING; applying it is the held proposal quotation.reprice, which makes an ordinary revision of the quote and is refused if the quote, a supplier price or the margin's result changed after it was shown.
const kit = require('./engine-kit.js');

module.exports = kit.guard('quote reprice at a margin', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'quotation.create', 'quotations.find', 'supplier_prices.import', 'item.system.set', 'quotes.compare', 'quotes.cost', 'quotation.reprice', 'quotation.accept', 'quotation.revise'];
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
  const cmp = (before, q, extra = {}, role = 'accountant') => post(before, '/engine/quotes/compare', { quotationId: q, ...extra }, role);
  const res = (r) => body(r).result || {};
  const base = seq(); base.steps.push(...w.steps);

  // the what-if: priced at the margin, nothing recorded
  let r = await cmp(base.steps, Q1, { reprice: { marginPercent: 30 } });
  const rp = res(r).repriced || {};
  const lab = (rp.lines || []).find((x) => x.description === 'Fitting labour') || {};
  check(status(r) === 200 && rp.marginPercent === 30 && rp.repricedLines === 3 && rp.leftAsIs === 1, `three costed lines are repriced and the labour is left (${rp.repricedLines}/${rp.leftAsIs})`);
  check(lab.netMinor === 180000 && lab.unitPriceMinor === 9000, 'a line with no listed cost keeps its own price');
  check(rp.totals && Math.abs(rp.totals.marginPercent - 30) < 0.5, `the costed lines keep about 30 percent (${rp.totals && rp.totals.marginPercent})`);
  check(rp.vsOriginal && rp.vsOriginal.netMinor < 0 && rp.vsOriginal.profitMinor < 0, `a lower margin lowers the price and the profit against the original (${JSON.stringify(rp.vsOriginal)})`);
  check(rp.totals && rp.totals.netMinor === 902847, `the repriced quote works out to R9,028.47 before tax (${rp.totals && rp.totals.netMinor})`);
  check(((res(r).options || [])[0] || {}).totals.netMinor === 986000, 'the original column is untouched');
  check(added(r, 'eng_event') === 0 && added(r, 'pending_actions') === 0, 'the what-if records nothing');
  r = await cmp(base.steps, Q1, { reprice: { marginPercent: 50 } });
  check(((res(r).repriced || {}).totals || {}).netMinor > rp.totals.netMinor, 'and a higher margin gives a higher price than a lower one');
  r = await cmp(base.steps, Q1); check(res(r).repriced === undefined, 'without a margin asked there is no repriced figure');
  const bad = async (extra, why) => { const q = await cmp(base.steps, Q1, extra); check(status(q) >= 400 && status(q) < 500, `${why} (${status(q)})`); };
  await bad({ reprice: { marginPercent: 100 } }, 'a margin of 100 percent is refused');
  await bad({ reprice: { marginPercent: -5 } }, 'a negative margin is refused');
  await bad({ reprice: { marginPercent: 30.25 } }, 'a margin finer than a tenth of a percent is refused');
  await bad({ reprice: { marginPercent: 30, extra: 1 } }, 'a field that is not part of it is refused');
  await bad({ reprice: 30 }, 'a margin that is not an object is refused');
  r = await cmp(base.steps, Q1, { reprice: { marginPercent: 30 } }, 'installer'); check(status(r) >= 400, 'field staff cannot see cost and margin');
  r = await cmp(base.steps, Q2, { reprice: { marginPercent: 30 } }); const none = res(r).repriced || {};
  check(none.repricedLines === 0 && /nothing to price/.test(none.note || ''), 'a quote with no listed cost says there is nothing to price');

  // applying it: a held proposal, the approver sees the lines and totals, approving makes an ordinary revision
  const propose = (before, payload, role = 'accountant') => run({ before, method: 'POST', path: '/engine/proposals', role, body: { capability: 'quotation.reprice', payload, transcript: 't' } });
  r = await propose(base.steps, { quotationId: Q1, marginPercent: 30 });
  const held = JSON.parse(((((r.writes || {}).pending_actions || {}).added || [])[0] || { payload: '{}' }).payload);
  check(status(r) === 200 && body(r).status === 'held' && added(r, 'pending_actions') === 1, 'applying a margin is held for approval');
  check(held.lines && held.lines.length === 4 && held.totals && held.totals.netMinor === 902847 && held.marginPercent === 30 && held.basedOn, `the approver sees the lines, the totals and what they are based on (${JSON.stringify(held.totals)})`);
  check(added(r, 'eng_event') === 0, 'and nothing is recorded as a business fact until it is approved');
  const nProps = base.steps.filter((x) => x.path === '/engine/proposals').length;
  const t1 = seq(); t1.steps.push(...base.steps); t1.setN(nProps); t1.do('quotation.reprice', { quotationId: Q1, marginPercent: 30 });
  const qs = res(await run({ before: t1.steps, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).quotations || [];
  const newQ = qs.find((x) => x.id !== Q1 && x.id !== Q2) || {};
  check(newQ.id > 0 && newQ.status === 'open', `approving it made a new open quotation (${newQ.status})`);
  r = await cmp(t1.steps, newQ.id); const nq = (res(r).options || [])[0] || {};
  check(nq.totals && nq.totals.netMinor === 902847 && Math.abs(nq.totals.marginPercent - 30) < 0.5, `the new quotation is at the repriced total and margin (${nq.totals && nq.totals.netMinor})`);
  check((nq.lines || []).filter((x) => x.itemId !== null).length === 3, 'and its lines still name their stock items');
  const old = qs.find((x) => x.id === Q1);
  check(!old || old.status !== 'open', 'the old quotation is replaced, not left open beside it');

  // refused: the quote changed, a supplier price changed, the quote was accepted, no costed line, no permission
  const s1 = seq(); s1.steps.push(...base.steps); s1.setN(nProps);
  s1.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.reprice', payload: { quotationId: Q1, marginPercent: 30 }, transcript: 't' } });
  const s2 = seq(); s2.steps.push(...s1.steps); s2.setN(nProps + 1);
  s2.steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.revise', payload: { quotationId: Q1, lines: [ql('Laminate', 22000, 33000, 'm2')] }, transcript: 't' } });
  s2.steps.push({ method: 'POST', path: `/actions/${nProps + 2}/confirm`, role: 'accountant', body: {} });
  r = await run({ before: s2.steps, method: 'POST', path: `/actions/${nProps + 1}/confirm`, role: 'accountant', body: {} });
  check(status(r) >= 400 && status(r) < 500 && /changed after|replaced|superseded|proposed again|no longer/.test(JSON.stringify(body(r))), `approving after the quote was revised is refused (${status(r)} ${JSON.stringify(body(r)).slice(0, 120)})`);
  const pr = seq(); pr.steps.push(...s1.steps);
  pr.setN(nProps + 1); pr.do('supplier_prices.import', { supplierId: 3, effectiveFrom: '2026-07-02', rows: [{ itemId: 1, unit: 'Box', costMinor: 52000 }] });
  r = await run({ before: pr.steps, method: 'POST', path: `/actions/${nProps + 1}/confirm`, role: 'accountant', body: {} });
  check(status(r) >= 400 && status(r) < 500 && /no longer works out|proposed again/.test(JSON.stringify(body(r))), `approving after a supplier price changed is refused (${status(r)})`);
  const ac = seq(); ac.steps.push(...base.steps); ac.setN(nProps); ac.do('quotation.accept', { quotationId: Q1 });
  r = await propose(ac.steps, { quotationId: Q1, marginPercent: 30 }); check(status(r) >= 400 && status(r) < 500 && added(r, 'pending_actions') === 0, 'an accepted quotation cannot be repriced');
  r = await propose(base.steps, { quotationId: Q2, marginPercent: 30 }); check(status(r) >= 400 && status(r) < 500 && added(r, 'pending_actions') === 0 && /nothing to price|no listed cost/.test(JSON.stringify(body(r))), `a quotation with no listed cost cannot be repriced, and says why (${JSON.stringify(body(r)).slice(0, 100)})`);
  r = await propose(base.steps, { quotationId: Q1, marginPercent: 100 }); check(status(r) >= 400 && status(r) < 500, 'a margin of 100 percent is refused at the door');
  r = await propose(base.steps, { quotationId: Q1, marginPercent: 30, lines: [ql('x', 1000, 1, 'm2')], lineItems: [{ lineNo: 5, itemId: 1 }] }); check(status(r) >= 400 && status(r) < 500, 'lines that do not match the line items are refused');
  r = await propose(base.steps, { quotationId: 99999, marginPercent: 30 }); check(status(r) >= 400 && status(r) < 500, 'a quotation that does not exist is refused');
  r = await propose(base.steps, { quotationId: Q1, marginPercent: 30 }, 'installer'); check(status(r) >= 400 && status(r) < 500, 'field staff cannot propose it');
});

if (require.main === module) kit.standalone(module.exports);
