// A QUOTE WHILE IT IS BEING MADE (docs/decisions/quote-page.md): what must be bought, what goes with it, the listed cost, the price a margin gives and the totals, all worked out by the engine and nothing kept; and finding the product to put on it.
const kit = require('./engine-kit.js');

module.exports = kit.guard('a quote while it is being made', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'item.price', 'item.revise', 'quotation.create', 'quotations.find', 'supplier_prices.import', 'item.system.set', 'quotes.cost', 'quotes.draft', 'quotes.products', 'business.profile.set'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const body = (r) => (r.result && r.result.body) || {}, status = (r) => r.result && r.result.status;
  const steps = []; let n = 0;
  const go = (cap, payload) => { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: `(${cap})` } }, { method: 'POST', path: `/actions/${n}/confirm`, role: 'accountant' }); };
  const post = (path, payload, role = 'accountant', before = steps) => run({ before, method: 'POST', path, role, body: payload });
  const draft = async (lines, more = {}, role, before) => { const r = await post('/engine/quotes/draft', { lines, ...more }, role, before); return { status: status(r), message: body(r).message, ...(body(r).result || {}) }; };
  const L = (d, key) => (d.lines || []).find((x) => x.key === key) || {};

  // suppliers 2 Azura, 3 FINFloor. 1 laminate (Box 2.4 m2 at R480.00 = R200.00 a m2, 10% wastage, underlay), 2 underlay (Roll 15 m2 at R300.00), 3 stick-down vinyl (R212.00 a m2, on a Roll of 60 m2, adhesive), 4 adhesive (tub R650.00), 5 fitting (R95.00 a m2 on the price list, no supplier),
  // 6 skirting (listed by ONE supplier, none preferred), 7 sealant (listed by two, none preferred), 8 trim (cost, usual margin 40%), 9 retired
  go('party.create', { kind: 'organisation', name: 'Azura', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  go('party.create', { kind: 'organisation', name: 'FINFloor', roles: ['supplier'], contact: { vatNumber: '4222222222' } });
  go('item.create', { sku: 'LAM-1', name: 'Oak laminate', unit: 'm2', units: [{ name: 'Box', factorMicro: 2400000 }], preferredSupplierId: 2 });
  go('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm2', units: [{ name: 'Roll', factorMicro: 15000000 }], preferredSupplierId: 2 });
  go('item.create', { sku: 'VIN-1', name: 'Stick-down vinyl', unit: 'm2', units: [{ name: 'Roll', factorMicro: 60000000 }], preferredSupplierId: 3 });
  go('item.create', { sku: 'ADH-1', name: 'Adhesive', unit: 'tub', preferredSupplierId: 3 });
  go('item.create', { sku: 'FIT-1', name: 'Fitting', unit: 'm2' });
  go('item.create', { sku: 'SKI-1', name: 'Skirting', unit: 'length' });
  go('item.create', { sku: 'SEA-1', name: 'Sealant', unit: 'tube' });
  go('item.create', { sku: 'TRI-1', name: 'Door trim', unit: 'each', preferredSupplierId: 3, usualMarginPercent: 40 });
  go('item.create', { sku: 'OLD-1', name: 'Old laminate', unit: 'm2', preferredSupplierId: 2 });
  go('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'Box', costMinor: 48000 }, { itemId: 2, unit: 'Roll', costMinor: 30000 }, { itemId: 6, unit: 'length', costMinor: 6800 }, { itemId: 7, unit: 'tube', costMinor: 5000 }] });
  go('supplier_prices.import', { supplierId: 3, effectiveFrom: '2026-07-01', rows: [{ itemId: 3, unit: 'm2', costMinor: 21200 }, { itemId: 4, unit: 'tub', costMinor: 65000 }, { itemId: 7, unit: 'tube', costMinor: 4500 }, { itemId: 8, unit: 'each', costMinor: 6000 }] });
  go('item.price', { itemId: 5, unitPriceMinor: 9500, currency: 'ZAR', effectiveFrom: '2026-01-01' });
  go('item.system.set', { itemId: 1, wastagePercent: 10, companions: [{ itemId: 2, unit: 'Roll', rule: { kind: 'coverage', coverageMilli: 15000 } }] });
  go('item.system.set', { itemId: 3, wastagePercent: 5, companions: [{ itemId: 4, unit: 'tub', rule: { kind: 'coverage', coverageMilli: 20000 } }] });
  go('item.revise', { itemId: 9, active: false });

  // what must be bought, and what goes with it
  let d = await draft([{ key: 'a', itemId: 1, quantityMilli: 40000, marginPercent: 35 }, { key: 'b', itemId: 5, quantityMilli: 40000 }]);
  check(d.status === 200 && (d.lines || []).map((x) => x.key).join() === 'a,a-2,b', `laminate brings its underlay by itself, under it, before the next line (${d.status} ${d.message} ${(d.lines || []).map((x) => x.key)})`);
  check(L(d, 'a').quantityMilli === 45600 && L(d, 'a').askedMilli === 40000 && JSON.stringify(L(d, 'a').packs) === '{"unit":"Box","count":19,"whole":true}', `40 m2 with 10% wastage is 44, bought as 19 whole boxes: 45.6 m2 (${JSON.stringify(L(d, 'a'))})`);
  check(L(d, 'a').unitPriceMinor === 30769 && L(d, 'a').netMinor === 1403066 && L(d, 'a').costMinor === 912000 && L(d, 'a').marginPercent === 35 && L(d, 'a').supplierName === 'Azura' && L(d, 'a').costEachMinor === 20000, 'at 35% it sells at R307.69 a m2 against Azura\'s R200.00');
  check(L(d, 'a-2').of === 'a' && L(d, 'a-2').quantityMilli === 4000 && L(d, 'a-2').unit === 'Roll' && L(d, 'a-2').unitPriceMinor === 46154, `45.6 m2 takes 4 rolls of underlay, at the margin of the laminate it goes with (${JSON.stringify(L(d, 'a-2'))})`);
  check(L(d, 'b').priceFrom === 'list' && L(d, 'b').unitPriceMinor === 9500 && L(d, 'b').netMinor === 380000 && L(d, 'b').costed === false && L(d, 'b').marginPercent === undefined, 'fitting takes its price from the price list, and says it has no cost');
  const net = 1403066 + 184616 + 380000, cost = 912000 + 120000;
  check(d.totals && d.totals.netMinor === net && d.totals.costMinor === cost && d.totals.profitMinor === net - 380000 - cost && d.totals.uncostedNetMinor === 380000 && d.totals.marginPercent === 35, `the totals add up, and what is kept leaves out the part with no cost (${JSON.stringify(d.totals)})`);
  check(d.pricesAre === '' && d.totals.grossMinor === null && d.vatRegistered === null, 'whether VAT is charged is not assumed while the business has not said');

  // vinyl is on a roll that may be cut
  d = await draft([{ key: 'a', itemId: 3, quantityMilli: 40000, marginPercent: 30 }]);
  check(L(d, 'a').quantityMilli === 42000 && L(d, 'a').packs.whole === false && L(d, 'a-4').quantityMilli === 3000 && (d.lines || []).length === 2, `vinyl is cut from its roll, so 42 m2 and not a whole roll, with 3 tubs of adhesive and no underlay (${JSON.stringify(d.lines)})`);
  d = await draft([{ key: 'a', itemId: 3, quantityMilli: 40000, marginPercent: 30, wholePacks: true }]);
  check(L(d, 'a').quantityMilli === 60000, 'unless the person says whole rolls');
  d = await draft([{ key: 'a', itemId: 1, quantityMilli: 40000, marginPercent: 30, wholePacks: false }]);
  check(L(d, 'a').quantityMilli === 44000 && L(d, 'a').packs.count === 19, 'and laminate is charged by the metre when they say so, still saying how many boxes that is');
  d = await draft([{ key: 'a', itemId: 1, unit: 'Box', quantityMilli: 3000, marginPercent: 30 }]);
  check(L(d, 'a').quantityMilli === 4000 && L(d, 'a').unit === 'Box' && L(d, 'a').costMinor === 192000, 'asked for by the box: whole boxes, wastage included');

  // the person's own say over what goes with it
  d = await draft([{ key: 'a', itemId: 1, quantityMilli: 40000, marginPercent: 35, companions: [{ itemId: 2, off: true }] }]);
  check((d.lines || []).length === 1, 'what goes with it can be left off');
  d = await draft([{ key: 'a', itemId: 1, quantityMilli: 40000, marginPercent: 35, companions: [{ itemId: 2, quantityMilli: 3000, unitPriceMinor: 50000 }] }]);
  check(L(d, 'a-2').quantityMilli === 3000 && L(d, 'a-2').askedMilli === 4000 && L(d, 'a-2').priceFrom === 'typed' && L(d, 'a-2').marginPercent === 40, 'or changed: 3 rolls at R500.00 keep 40%');

  // where a price comes from when nobody said one
  d = await draft([{ key: 'a', itemId: 1, quantityMilli: 1000 }, { key: 't', itemId: 8, quantityMilli: 1000 }]);
  check(L(d, 'a').unitPriceMinor === null && L(d, 'a').priceFrom === 'none' && d.totals.unpricedLines === 2, 'a product with a cost and no margin said has no price: it is never sold at cost by itself');
  check(L(d, 't').unitPriceMinor === 10000 && L(d, 't').priceFrom === 'usual', 'the usual margin of a product gives its price');
  d = await draft([{ key: 'a', itemId: 1, quantityMilli: 1000 }], { marginPercent: 20 });
  check(L(d, 'a').unitPriceMinor === 25000 && L(d, 'a').priceFrom === 'margin', 'and otherwise the margin the quote is at');
  d = await draft([{ key: 's', itemId: 6, quantityMilli: 2000, marginPercent: 32 }, { key: 'x', itemId: 7, quantityMilli: 1000, unitPriceMinor: 9000 }]);
  check(L(d, 's').costed === true && L(d, 's').supplierName === 'Azura' && L(d, 's').unitPriceMinor === 10000, 'a product only one supplier lists is costed at that list, though none was chosen as preferred');
  check(L(d, 'x').costed === false && L(d, 'x').costMinor === undefined && /more than one/.test(L(d, 'x').costWhy), 'with two suppliers and none preferred the cost is not guessed');
  d = await draft([{ key: 'w', description: 'Move the piano', quantityMilli: 1000, unitPriceMinor: 45000 }, { key: 'y', description: 'Something', quantityMilli: 1000 }]);
  check(L(d, 'w').netMinor === 45000 && L(d, 'w').costed === false && L(d, 'y').priceFrom === 'none' && d.totals.unpricedLines === 1 && d.totals.marginPercent === null, 'a line in the person\'s own words is allowed, priced or still to price');

  // below cost
  d = await draft([{ key: 'a', itemId: 1, quantityMilli: 40000, unitPriceMinor: 15000 }]);
  check(L(d, 'a').profitMinor < 0 && L(d, 'a').marginPercent === -33.3 && d.totals.profitMinor < 0, `a price below cost shows what it loses (${L(d, 'a').marginPercent})`);

  // VAT
  d = await draft([{ key: 'w', description: 'Work', quantityMilli: 1000, unitPriceMinor: 10000 }], { pricesAre: 'plus_vat' });
  check(d.totals.taxMinor === 1500 && d.totals.grossMinor === 11500, 'VAT is added when the person says so');
  const reg = [...steps]; reg.push({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: 'business.profile.set', payload: { legalName: 'X', vatRegistered: true, vatNumber: '4333333333' }, transcript: '(p)' } }, { method: 'POST', path: `/actions/${n + 1}/confirm`, role: 'owner' });
  d = await draft([{ key: 'w', description: 'Work', quantityMilli: 1000, unitPriceMinor: 10000 }], {}, undefined, reg);
  check(d.pricesAre === 'plus_vat' && d.totals.grossMinor === 11500, 'a business that is registered for VAT charges it without being asked each time');

  // the wheel: every half percent worked out beforehand, and each the same as asking for it
  const two = [{ key: 'a', itemId: 1, quantityMilli: 40000, marginPercent: 35 }, { key: 't', itemId: 8, quantityMilli: 3000 }, { key: 'b', itemId: 5, quantityMilli: 40000 }];
  d = await draft(two, { wheel: 'all', pricesAre: 'plus_vat' });
  let at = await draft(two.map((l) => (l.itemId === 5 ? l : { ...l, marginPercent: 27.5 })), { pricesAre: 'plus_vat' });
  check(d.wheel && d.wheel.netMinor.length === 121 && d.wheel.keys.join() === 'a,a-2,t' && d.wheel.grossMinor[55] === at.totals.grossMinor && d.wheel.profitMinor[55] === at.totals.profitMinor && d.wheel.unitPriceMinor['a-2'][55] === L(at, 'a-2').unitPriceMinor && d.wheel.marginPercent[55] === at.totals.marginPercent, `turning the whole quote to 27.5% shows what the engine says of 27.5% (${d.wheel && d.wheel.grossMinor[55]}, ${at.totals && at.totals.grossMinor})`);
  d = await draft(two, { wheel: 'a', pricesAre: 'plus_vat' }); at = await draft([{ ...two[0], marginPercent: 50 }, two[1], two[2]], { pricesAre: 'plus_vat' });
  check(d.wheel && d.wheel.keys.join() === 'a,a-2' && d.wheel.grossMinor[100] === at.totals.grossMinor, 'turning one product takes what goes with it along, and leaves the rest');
  d = await draft([{ ...two[0], companions: [{ itemId: 2, unitPriceMinor: 50000 }] }], { wheel: 'a' });
  check(d.wheel && d.wheel.keys.join() === 'a' && d.wheel.grossMinor === null, 'but not a companion that was given a price of its own');
  check((await draft(two, { wheel: 'b' })).wheel === undefined, 'a line with no cost has no wheel');

  // the quote that is made from it is the same money
  d = await draft([{ key: 'a', itemId: 1, quantityMilli: 40000, marginPercent: 35 }, { key: 'b', itemId: 5, quantityMilli: 40000 }], { pricesAre: 'plus_vat' });
  const made = { partyId: 1, issuedOn: '2026-12-26', currency: 'ZAR', pricesAre: 'plus_vat', lines: d.lines.map((x) => ({ description: x.description, quantityMilli: x.quantityMilli, unit: x.unit, unitPriceMinor: x.unitPriceMinor })), lineItems: d.lines.map((x, i) => ({ lineNo: i + 1, itemId: x.itemId })) };
  const after = [...steps, { method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.create', payload: made, transcript: '(q)' } }, { method: 'POST', path: `/actions/${n + 1}/confirm`, role: 'accountant' }];
  const quotes = (body(await run({ before: after, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || [], q = quotes[quotes.length - 1] || {};
  check(q.grossMinor === d.totals.grossMinor, `the quote made from the page has the total the page showed (${q.grossMinor}, ${d.totals.grossMinor})`);
  const qc = (body(await post('/engine/quotes/cost', { quotationId: q.id }, 'accountant', after)).result || {}).totals || {};
  check(qc.costMinor === d.totals.costMinor && qc.marginPercent === d.totals.marginPercent, 'and the same cost and margin behind it');
  const quiet = body(await run({ before: [...steps, { method: 'POST', path: '/engine/quotes/draft', role: 'accountant', body: { lines: [{ key: 'a', itemId: 1, quantityMilli: 1000 }] } }], method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {};
  check((quiet.quotations || []).length === 0, 'working it out keeps nothing');

  // finding a product
  const find = async (text, more = {}, role) => { const r = await post('/engine/quotes/products', { text, ...more }, role); return (body(r).result || {}).products || []; };
  let f = await find('lam');
  check(f.length === 1 && f[0].name === 'Oak laminate' && f[0].costMinor === 20000 && f[0].unitPriceMinor === null && f[0].supplierName === 'Azura' && f[0].goesWith.join() === 'Underlay', `a few letters find the product, its cost and what goes with it; a retired one is not offered (${JSON.stringify(f)})`);
  f = await find('lam', { marginPercent: 35 }); check(f[0] && f[0].unitPriceMinor === 30769, 'with the margin the quote is at, it shows the price it would go on at');
  f = await find('azura'); check(f.map((x) => x.name).join() === 'Oak laminate,Sealant,Skirting,Underlay', `a supplier's name finds what is on their list (${f.map((x) => x.name)})`);
  f = await find('VIN-1'); check(f.length === 1 && f[0].itemId === 3, 'and so does a code');
  f = await find('oak piano'); check(f.length === 0, 'every word has to fit');
  f = await find('unit'); check(f.length === 0, 'the names of the engine\'s own fields find nothing');
  f = await find(''); check(f.length === 8, `with nothing typed it shows products to pick from (${f.length})`);

  // refusals and who may see what
  for (const [bad, why] of [[[{ key: 'a', itemId: 1, quantityMilli: 0 }], 'no quantity'], [[{ key: 'a', itemId: 1, quantityMilli: 1, marginPercent: 100 }], 'a margin of 100%'], [[{ key: 'a', itemId: 1, quantityMilli: 1, marginPercent: 10, unitPriceMinor: 5 }], 'a price and a margin'], [[{ key: 'a', quantityMilli: 1 }], 'no product and no words'], [[{ key: 'a', description: 'x', quantityMilli: 1, marginPercent: 10 }], 'a margin with no product'], [[{ key: 'a', itemId: 1, quantityMilli: 1 }, { key: 'a', itemId: 1, quantityMilli: 1 }], 'one key twice'], [[{ key: 'a', itemId: 1, quantityMilli: 1, cost: 1 }], 'a cost sent by the page']]) check((await draft(bad)).status === 422, `${why} is refused`);
  check((await draft([{ key: 'a', itemId: 99, quantityMilli: 1000 }])).status === 404, 'a product that does not exist is refused');
  check((await draft([{ key: 'a', itemId: 1, unit: 'tub', quantityMilli: 1000 }])).status === 422, 'a unit the product does not have is refused');
  check((await draft([{ key: 'a', itemId: 1, quantityMilli: 1000 }], {}, 'installer')).status === 403, 'field staff do not make quotes');
  const { quoteDraft, quoteProducts } = kit.bundle('engine/quote-draft.ts', 'quote-draft'), w = kit.makeWorld();
  const none = await quoteDraft(w.env, { lines: [{ key: 'w', description: 'Work', quantityMilli: 1000, unitPriceMinor: 5000 }] }, false);
  check(none.costShown === false && !/cost(?!Shown)|profit|margin|supplier/i.test(JSON.stringify(none)), `somebody who may not see costs gets none of it (${JSON.stringify(none)})`);
  let refused = false; try { await quoteDraft(w.env, { lines: [{ key: 'w', itemId: 1, quantityMilli: 1000, marginPercent: 0 }] }, false); } catch (e) { refused = /margin needs permission/.test(e.message); }
  check(refused, 'and cannot work the cost out by asking for a margin of nothing');
  void quoteProducts;
});
if (require.main === module) kit.standalone(module.exports);
