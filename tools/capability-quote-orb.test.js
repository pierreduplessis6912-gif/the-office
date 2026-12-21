// THE ORB ON A QUOTE (docs/decisions/quote-cost.md section 19). Nothing here is special to the orb: the page says it is a quotation and the quote's own capabilities say what can be asked or done about one. Pinned: every line carries the engine's reason for being there, an option says how it came about and what came off; from a quotation page "why is that there" reads the quote, "make this quote 30 percent" is HELD (quotation.reprice), "make the vinyl option 30 percent" is an INSTANT working-copy act; the model supplies words only (never a record, never a margin the sentence did not say). The model is SCRIPTED here.
const kit = require('./engine-kit.js');

module.exports = kit.guard('quote orb', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'quotation.create', 'quotations.find', 'supplier_prices.import', 'item.system.set', 'quotes.compare', 'item.revise', 'items.find', 'quotes.cost', 'quotation.reprice', 'quotes.option_margin', 'quotation.accept', 'quotation.revise'];
  const ENV = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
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
  const res = (r) => body(r).result || {};
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const SCRIPT = [
    { match: /ZQ-WHY/, reply: call('quotes.compare', {}) },
    { match: /ZQ-REPRICE/, reply: call('quotation.reprice', { margin: 30 }) },
    { match: /ZQ-STEPDOWN/, reply: call('quotation.reprice', { by: 3, direction: 'down' }) },
    { match: /ZQ-SNEAKY/, reply: call('quotation.reprice', { margin: 30, quotationId: 2 }) },
    { match: /ZQ-UNSAID/, reply: call('quotation.reprice', { margin: 30 }) },
    { match: /ZQ-HUNDRED/, reply: call('quotation.reprice', { margin: 100 }) },
    { match: /ZQ-OPTNAMED/, reply: call('quotes.option_margin', { margin: 30, option: 'vinyl' }) },
    { match: /ZQ-OPTWRONG/, reply: call('quotes.option_margin', { margin: 30, option: 'skirting' }) },
    { match: /ZQ-OPT100/, reply: call('quotes.option_margin', { margin: 100 }) },
    { match: /ZQ-OPT/, reply: call('quotes.option_margin', { margin: 30 }) },
  ];
  const ask = (before, text, scope, role = 'accountant') => run({ before, ai: SCRIPT, method: 'POST', path: '/engine/interpret', role, body: { text, ...(scope === undefined ? {} : { scope }) } });
  const eventsOf = (r, type) => (((r.writes || {}).eng_event || {}).added || []).filter((e) => e.type === type).length;
  const QS = { kind: 'quotation', id: Q1 };

  // ---- the quote explains itself: every line says why it is there; an option says how it came about and what came off
  const base = seq(); base.steps.push(...w.steps);
  let r = await cmp(base.steps, Q1); let orig = (res(r).options || [])[0] || {};
  const byDesc = (o, d) => (o.lines || []).find((x) => x.description === d) || {};
  check(/costed at Azura/.test(byDesc(orig, 'Laminate').reason || ''), `a costed line says whose list it was costed at (${byDesc(orig, 'Laminate').reason})`);
  check(/names no stock item/.test(byDesc(orig, 'Fitting labour').reason || ''), `a line with no stock item says so (${byDesc(orig, 'Fitting labour').reason})`);
  const sc = seq(); sc.steps.push(...base.steps); sc.act('/engine/quotes/scenarios', { quotationId: Q1, fromItemId: 1, toItemId: 3 });
  r = await cmp(sc.steps, Q1); const opt = (res(r).options || [])[1] || {};
  check(/Stick-down vinyl's system calls for it \(one tub covers 20 of Stick-down vinyl\)/.test(byDesc(opt, 'Adhesive').reason || ''), `a line added by the swap says which system calls for it and by what rule (${byDesc(opt, 'Adhesive').reason})`);
  check(/swapped in for Azura laminate/.test(byDesc(opt, 'Stick-down vinyl').reason || ''), `the product swapped in says what it replaced (${byDesc(opt, 'Stick-down vinyl').reason})`);
  check(/names no stock item, so the swap cannot tell whether it belongs with Azura laminate/.test(byDesc(opt, 'Fitting labour').reason || ''), `a carried line with no stock item says the swap could not tell where it belongs (${byDesc(opt, 'Fitting labour').reason})`);
  const rm = opt.removed || [];
  check(rm.length === 3 && rm.some((x) => x.description === 'Laminate' && /Swapped out for Stick-down vinyl/.test(x.reason)) && rm.some((x) => x.description === 'Underlay' && /companion of Azura laminate's system \(one Roll covers 15 of Azura laminate\)/.test(x.reason)) && rm.some((x) => x.description === 'Sealant' && /1 tube for the job/.test(x.reason)), `what came off says why (${JSON.stringify(rm).slice(0, 300)})`);
  check(/Azura laminate was swapped for Stick-down vinyl.* priced at 37.22%, the margin the part it replaced kept/.test(opt.story || ''), `the option tells its own story (${opt.story})`);
  const ch = seq(); ch.steps.push(...sc.steps); ch.act('/engine/quotes/scenarios/margin', { scenarioId: opt.scenarioId, marginPercent: 41.5 });
  r = await cmp(ch.steps, Q1); check(/priced at the margin chosen, 41.5%/.test(((res(r).options || [])[1] || {}).story || ''), 'and says when the margin was chosen rather than carried');

  // ---- what the owner normally makes on the product swapped in rides along as a second marker for the dial (never applied)
  const us = seq(); us.steps.push(...sc.steps); us.setN(sc.steps.filter((x) => x.method === 'POST' && x.path === '/engine/proposals').length); us.do('item.revise', { itemId: 3, usualMarginPercent: 41.5 });
  r = await cmp(us.steps, Q1); check(((res(r).options || [])[1] || {}).usualMarginPercent === 41.5 && ((res(r).options || [])[1] || {}).marginPercent === opt.marginPercent && (res(r).options || [])[0].usualMarginPercent === undefined, 'the option carries the usual margin of its product, beside the margin it is priced at');
  r = await cmp(sc.steps, Q1); check(((res(r).options || [])[1] || {}).usualMarginPercent === null, 'a product with no usual margin says null');

  // ---- from the quotation page the orb reads the quote (the page fills the record; the model never names one)
  r = await ask(sc.steps, 'ZQ-WHY why is there adhesive on this?', QS);
  check(status(r) === 200 && body(r).status === 'ok' && body(r).understood.capability === 'quotes.compare' && body(r).understood.interpreter === 'model', `from a quotation page the quote is read (${JSON.stringify(body(r)).slice(0, 160)})`);
  const read = res(r); check(read.quotationId === Q1 && (read.options || []).length === 2 && (read.options[1].lines || []).every((l) => typeof l.reason === 'string' && l.reason.length > 0), 'for THAT quote, every line of every option with its reason');
  check(eventsOf(r, 'scenario.margin_set') === 0 && !(((r.writes || {}).pending_actions || {}).added || []).length, 'asking records nothing and holds nothing');
  r = await ask(sc.steps, 'ZQ-WHY why is there adhesive?'); check(status(r) === 409 && body(r).error === 'needs_page', 'with no page it asks the person to open the quotation');
  r = await ask(sc.steps, 'ZQ-WHY why is there adhesive?', { kind: 'invoice', id: 1 }); check(status(r) === 409 && body(r).error === 'needs_page', 'from an invoice page it is not about a quotation');
  r = await ask(sc.steps, 'ZQ-WHY why is there adhesive?', QS, 'installer'); check(status(r) !== 200 || body(r).status !== 'ok', 'field staff, who may not see cost and margin, are not offered it');

  // ---- "make this quote 30 percent" is HELD: the person approves it, the model never supplies the quote or a margin the sentence did not say
  r = await ask(sc.steps, 'ZQ-REPRICE make this quote 30 percent', QS);
  const heldOf = (x) => JSON.parse(((((x.writes || {}).pending_actions || {}).added || [])[0] || { payload: '{}' }).payload);
  check(status(r) === 200 && body(r).status === 'held' && body(r).understood.capability === 'quotation.reprice', `it is held for approval (${JSON.stringify(body(r)).slice(0, 160)})`);
  check(heldOf(r).quotationId === Q1 && heldOf(r).marginPercent === 30 && heldOf(r).totals && heldOf(r).totals.netMinor === 902847, `for the quote on the page at 30 percent, with the totals the approver sees (${JSON.stringify(heldOf(r).totals)})`);
  check(eventsOf(r, 'quotation.revised') === 0, 'and nothing is revised until it is approved');
  r = await ask(sc.steps, 'ZQ-STEPDOWN take it down 3', QS);
  check(status(r) === 200 && body(r).status === 'held' && heldOf(r).marginPercent === 34.2, `"take it down 3" is worked out from the margin the quote is at (37.2 less 3 is ${heldOf(r).marginPercent})`);
  r = await ask(sc.steps, 'ZQ-SNEAKY make this quote 30 percent', QS); check(status(r) !== 200 || body(r).status !== 'held', 'a model that names a quote of its own is not believed');
  r = await ask(sc.steps, 'ZQ-UNSAID make this quote better', QS); check(status(r) !== 200 || body(r).status !== 'held', 'a margin the sentence did not say is not accepted');
  r = await ask(sc.steps, 'ZQ-HUNDRED make this quote 100 percent', QS); check((status(r) >= 400 || body(r).status !== 'held') && !(((r.writes || {}).pending_actions || {}).added || []).length, 'a margin of 100 percent is refused and nothing is held');
  r = await ask(sc.steps, 'ZQ-REPRICE make this quote 30 percent'); check(status(r) === 409 && body(r).error === 'needs_page', 'off a quotation page it asks to open one');
  r = await ask(sc.steps, 'ZQ-REPRICE make this quote 30 percent', QS, 'installer'); check(status(r) !== 200 || body(r).status !== 'held', 'field staff cannot propose it');

  // ---- "make the vinyl option 30 percent" is an INSTANT working-copy act (decided with Pierre: instant), attributed, never held
  r = await ask(sc.steps, 'ZQ-OPT make the option 30 percent', QS);
  check(status(r) === 200 && body(r).status === 'ok' && body(r).understood.capability === 'quotes.option_margin' && res(r).marginPercent === 30 && /working copy/.test(res(r).message || ''), `it is done at once and said in words (${JSON.stringify(body(r)).slice(0, 200)})`);
  check(eventsOf(r, 'scenario.margin_set') === 1 && !(((r.writes || {}).pending_actions || {}).added || []).length, 'one margin event, nothing held');
  check(typeof res(r).netMinor === 'number' && res(r).netMinor < opt.totals.netMinor, 'and it answers with the engine\'s new price for the option, lower than at 37.2');
  const after = seq(); after.steps.push(...sc.steps); after.act('/engine/quotes/scenarios/margin', { scenarioId: opt.scenarioId, marginPercent: 30 });
  r = await cmp(after.steps, Q1); check(((res(r).options || [])[1] || {}).marginPercent === 30 && ((res(r).options || [])[0] || {}).totals.netMinor === 986000, 'the option is at 30 and the quote itself is untouched');
  r = await ask(sc.steps, 'ZQ-OPTNAMED make the vinyl option 30 percent', QS); check(status(r) === 200 && body(r).status === 'ok' && res(r).marginPercent === 30, 'an option can be named by the product it swaps in ' + JSON.stringify(body(r)).slice(0, 300));
  r = await ask(sc.steps, 'ZQ-OPTWRONG make the skirting option 30 percent', QS); check(status(r) >= 400 && eventsOf(r, 'scenario.margin_set') === 0, `an option that does not exist is not guessed (${status(r)})`);
  r = await ask(sc.steps, 'ZQ-OPT100 make the option 100 percent', QS); check(status(r) >= 400 && eventsOf(r, 'scenario.margin_set') === 0, 'an impossible margin records nothing');
  const two = seq(); two.steps.push(...sc.steps); two.act('/engine/quotes/scenarios', { quotationId: Q1, fromItemId: 1, toItemId: 6 });
  r = await ask(two.steps, 'ZQ-OPT make the option 30 percent', QS); check(status(r) >= 400 && /Which option/.test(JSON.stringify(body(r))) && eventsOf(r, 'scenario.margin_set') === 0, `with two options it asks which, and records nothing (${JSON.stringify(body(r)).slice(0, 120)})`);
  r = await ask(two.steps, 'ZQ-OPTNAMED make the vinyl option 30 percent', QS); check(status(r) === 200 && body(r).status === 'ok' && /Stick-down vinyl/.test(res(r).option || ''), 'and naming the product picks the right one');
  r = await ask(w.steps, 'ZQ-OPT make the option 30 percent', { kind: 'quotation', id: Q2 }); check(status(r) >= 400 && /no what-if options/.test(JSON.stringify(body(r))) && eventsOf(r, 'scenario.margin_set') === 0, 'a quote with no options says so');
  r = await ask(sc.steps, 'ZQ-OPT make the option 30 percent', QS, 'installer'); check(status(r) !== 200 || body(r).status !== 'ok', 'field staff cannot set an option margin by voice either');
  r = await ask(sc.steps, 'ZQ-OPT make the option 30 percent'); check(status(r) === 409 && body(r).error === 'needs_page', 'off a quotation page it asks to open one');
});

if (require.main === module) kit.standalone(module.exports);
