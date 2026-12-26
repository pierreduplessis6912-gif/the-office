// A MADE QUOTE, OPENED AGAIN TO WORK ON (docs/decisions/quote-page.md): the page gets back what the person said (40 m2 measured, underlay along with it) and not only what came of it, at the prices the customer was quoted; it is changed by the ordinary held
// revision, with VAT on or off for the whole quote; and where the note beside the lines no longer tells the truth, a line stands exactly as it was quoted.
const kit = require('./engine-kit.js');

module.exports = kit.guard('a made quote, opened again', async ({ check }) => {
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'item.price', 'item.revise', 'quotation.create', 'quotation.revise', 'quotation.accept', 'quotation.reprice', 'quotations.find', 'supplier_prices.import', 'item.system.set', 'quotes.cost', 'quotes.draft', 'quotes.reopen', 'business.profile.set'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const body = (r) => (r.result && r.result.body) || {}, status = (r) => r.result && r.result.status;
  const base = []; let n = 0;
  const pair = (no, cap, payload) => [{ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: `(${cap})` } }, { method: 'POST', path: `/actions/${no}/confirm`, role: 'accountant' }];
  const go = (cap, payload) => { n += 1; base.push(...pair(n, cap, payload)); };
  go('party.create', { kind: 'organisation', name: 'Azura', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  go('item.create', { sku: 'LAM-1', name: 'Oak laminate', unit: 'm2', units: [{ name: 'Box', factorMicro: 2400000 }], preferredSupplierId: 2 });
  go('item.create', { sku: 'UND-1', name: 'Underlay', unit: 'm2', units: [{ name: 'Roll', factorMicro: 15000000 }], preferredSupplierId: 2 });
  go('item.create', { sku: 'SEA-1', name: 'Sealant', unit: 'tube', preferredSupplierId: 2 });
  go('item.create', { sku: 'FIT-1', name: 'Fitting', unit: 'm2' });
  go('supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-07-01', rows: [{ itemId: 1, unit: 'Box', costMinor: 48000 }, { itemId: 2, unit: 'Roll', costMinor: 30000 }, { itemId: 3, unit: 'tube', costMinor: 5000 }] });
  go('item.price', { itemId: 4, unitPriceMinor: 9500, currency: 'ZAR', effectiveFrom: '2026-01-01' });
  go('item.system.set', { itemId: 1, wastagePercent: 10, companions: [{ itemId: 2, unit: 'Roll', rule: { kind: 'coverage', coverageMilli: 15000 } }, { itemId: 3, unit: 'tube', rule: { kind: 'per_job', quantityMilli: 1000 } }] });

  const post = (before, path, payload, role = 'accountant') => run({ before, method: 'POST', path, role, body: payload });
  const work = async (before, lines, more = {}) => body(await post(before, '/engine/quotes/draft', { lines, ...more })).result || {};
  const reopen = async (before, id, role) => { const r = await post(before, '/engine/quotes/reopen', { quotationId: id }, role); return { status: status(r), message: body(r).message, ...(body(r).result || {}) }; };
  // what the page sends: the engine's own rows, with the note of what was asked for
  const send = (d) => { const at = (k) => d.lines.findIndex((r) => r.key === k) + 1; return {
    pricesAre: d.pricesAre, lines: d.lines.map((r) => ({ description: r.description, quantityMilli: r.quantityMilli, unit: r.unit, unitPriceMinor: r.unitPriceMinor })), lineItems: d.lines.flatMap((r, i) => (r.itemId ? [{ lineNo: i + 1, itemId: r.itemId }] : [])),
    made: d.lines.flatMap((r, i) => (r.itemId ? [{ lineNo: i + 1, askedMilli: r.askedMilli, ...(r.of ? { of: at(r.of) } : {}), ...(r.packs ? { wholePacks: r.packs.whole } : {}) }] : [])) }; };
  const said = [{ key: 'a', itemId: 1, quantityMilli: 40000, marginPercent: 35, companions: [{ itemId: 3, off: true }] }, { key: 'b', itemId: 4, quantityMilli: 40000 }, { key: 'c', description: 'Move the piano', quantityMilli: 1000, unitPriceMinor: 45000 }];
  const first = await work(base, said, { pricesAre: 'plus_vat' });
  const quote = { partyId: 1, issuedOn: '2026-12-26', currency: 'ZAR', validUntil: '2027-01-20', reference: 'Lounge', ...send(first) };
  const made = [...base, ...pair(n + 1, 'quotation.create', quote)], listOf = async (before) => (body(await run({ before, method: 'GET', path: '/engine/quotations?status=any', role: 'accountant' })).result || {}).quotations || [];
  const q1 = (await listOf(made))[0] || {};
  check(q1.grossMinor === first.totals.grossMinor, `the quote is made with its note (${q1.grossMinor} ${first.totals && first.totals.grossMinor})`);

  // opened again
  let o = await reopen(made, q1.id), a = (o.lines || [])[0] || {};
  check(o.status === 200 && o.lines.length === 3 && a.itemId === 1 && a.quantityMilli === 40000 && a.wholePacks === true && a.exact === undefined, `the laminate comes back as the 40 m2 that was measured (${o.status} ${o.message} ${JSON.stringify(a)})`);
  check(JSON.stringify(a.companions) === JSON.stringify([{ itemId: 2, unitPriceMinor: first.lines[1].unitPriceMinor }, { itemId: 3, off: true }]), `with its underlay, following its size, and the sealant still left off (${JSON.stringify(a.companions)})`);
  check(o.pricesAre === 'plus_vat' && o.quotation.customerId === 1 && o.quotation.customer && o.quotation.validUntil === '2027-01-20' && o.quotation.reference === 'Lounge' && o.quotation.status === 'open' && o.sent === null && o.earlierSent === false, `and who it is for, its dates and its VAT (${JSON.stringify(o.quotation)})`);
  let again = await work(made, o.lines, { pricesAre: o.pricesAre });
  const plain = (d) => JSON.stringify(d.lines.map((r) => [r.description, r.quantityMilli, r.unit, r.unitPriceMinor, r.netMinor]));
  check(plain(again) === plain(first) && again.totals.grossMinor === first.totals.grossMinor && again.totals.marginPercent === first.totals.marginPercent, `worked out again it is the same quote, line for line, with the same margin (${plain(again)})`);

  // a dearer list since: the customer's price does not move
  const dearer = [...made, ...pair(n + 2, 'supplier_prices.import', { supplierId: 2, effectiveFrom: '2026-08-01', rows: [{ itemId: 1, unit: 'Box', costMinor: 60000 }] })];
  o = await reopen(dearer, q1.id); again = await work(dearer, o.lines, { pricesAre: o.pricesAre });
  check(again.totals.grossMinor === first.totals.grossMinor && again.totals.costMinor > first.totals.costMinor, 'when a supplier becomes dearer the quoted price stays and only what is kept goes down');

  // a bigger room, VAT off
  o = await reopen(made, q1.id); o.lines[0].quantityMilli = 60000;
  const bigger = await work(made, o.lines, { pricesAre: 'no_vat' });
  check(bigger.lines[1].quantityMilli === 5000 && bigger.lines[0].quantityMilli === 67200, `a bigger room takes its underlay along (${plain(bigger)})`);
  const change = { quotationId: q1.id, ...send(bigger) };
  let r = await run({ before: made, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.revise', payload: change, transcript: '(r)' } });
  const card = body(await run({ before: [...made, { method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'quotation.revise', payload: change, transcript: '(r)' } }], method: 'GET', path: '/actions/pending', role: 'accountant' }));
  const shown = ((card.pending || []).slice(-1)[0] || {}).card || { lines: [] }, val = (l) => (shown.lines.find((x) => x.label === l) || {}).value;
  check(status(r) === 200 && val('Total') && val('The total was') && val('Total') !== val('The total was') && !shown.lines.some((l) => /made|asked/i.test(`${l.label} ${l.value}`)), `the change says the new total and what it was, and nothing of the note (${status(r)} ${JSON.stringify(body(r)).slice(0, 200)} ${JSON.stringify(shown.lines)})`);
  check(val('Oak laminate') === '67.2 m² at R307.69' && val('Underlay') === '5 rolls at R461.54', `and its lines as people write them (${val('Oak laminate')}, ${val('Underlay')})`);
  // a registered business that leaves VAT off is told what it costs, and only on its own card
  const reg = (no) => [{ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: 'business.profile.set', payload: { legalName: 'X', vatRegistered: true, vatNumber: '4333333333' }, transcript: '(p)' } }, { method: 'POST', path: `/actions/${no}/confirm`, role: 'owner' }];
  const cardOf = async (before, cap, payload) => (((body(await run({ before: [...before, { method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: '(c)' } }], method: 'GET', path: '/actions/pending', role: 'accountant' })).pending || []).slice(-1)[0] || {}).card || { lines: [] }).lines;
  const tells = (lines) => (lines.find((x) => x.label === 'Only you see this') || {}).value || '';
  const inside = Math.round(bigger.totals.grossMinor * 15 / 115), rand = (c) => `R${(c / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  check(tells(await cardOf([...made, ...reg(n + 2)], 'quotation.revise', change)).includes(rand(inside)) && tells(await cardOf([...base, ...reg(n + 1)], 'quotation.create', { ...quote, pricesAre: 'no_vat' })).includes('SARS'), 'registered and no VAT on the quote: the card says what SARS still counts');
  check(tells(shown.lines) === '' && tells(await cardOf([...base, ...reg(n + 1)], 'quotation.create', quote)) === '', 'and says nothing where VAT is on it, or the business is not registered');

  const changed = [...made, ...pair(n + 2, 'quotation.revise', change)], all = await listOf(changed), q2 = all[all.length - 1] || {};
  check(q2.id !== q1.id && q2.grossMinor === bigger.totals.grossMinor && q2.taxMinor === 0, `the changed quote has the total the page showed, with no VAT (${JSON.stringify(q2)})`);
  o = await reopen(changed, q2.id);
  check(o.pricesAre === 'no_vat' && o.lines[0].quantityMilli === 60000 && o.lines[0].companions[0].quantityMilli === undefined, 'and opens again as it was left');
  check(((await reopen(changed, q1.id)).quotation || {}).id === q2.id, 'asked for by the number it replaced, the quote as it stands now is opened');

  // sent, and changed after
  const link = { method: 'GET', path: `/engine/export/share?record=${encodeURIComponent(`document/${q1.id}`)}`, role: 'accountant' };
  o = await reopen([...made, link], q1.id);
  check(o.sent && o.sent.opens === 0 && o.earlierSent === false, `a quote a link was made for says so (${JSON.stringify(o.sent)})`);
  o = await reopen([...made, link, ...pair(n + 2, 'quotation.revise', change)], q2.id);
  check(o.sent === null && o.earlierSent === true, `changed after that, the new one is not sent and the customer still has the old one (${JSON.stringify([o.status, o.message, o.sent, o.earlierSent])})`);

  // only new prices: the note is carried
  const dearerLines = quote.lines.map((l) => ({ ...l, unitPriceMinor: l.unitPriceMinor + 100, taxBp: 1500 })), priced = [...made, ...pair(n + 2, 'quotation.revise', { quotationId: q1.id, lines: dearerLines, lineItems: quote.lineItems })];
  o = await reopen(priced, q2.id);
  check(o.lines && o.lines.length === 3 && o.lines[0].quantityMilli === 40000 && o.lines[0].unitPriceMinor === quote.lines[0].unitPriceMinor + 100, 'a change of prices alone, from anywhere, keeps what was measured');

  // where the note no longer tells the truth, a line stands as quoted
  const asIs = async (before, id, why) => { const x = await reopen(before, id), w = await work(before, x.lines || [], { pricesAre: x.pricesAre }), was = (await listOf(before)).find((y) => y.id === id) || {}; check(x.status === 200 && x.lines[0].exact === true && x.lines[0].quantityMilli === 45600 && w.totals.grossMinor === was.grossMinor, `${why}: the line stands exactly as it was quoted (${x.status} ${JSON.stringify((x.lines || [])[0])} ${w.totals && w.totals.grossMinor} ${was.grossMinor})`); return x; };
  o = await asIs([...base, ...pair(n + 1, 'quotation.create', { ...quote, made: undefined })], q1.id, 'a quote with no note');
  check(o.lines.length === 4 && o.lines[1].itemId === 2 && o.lines[1].exact === true && o.lines[1].unit === 'Roll', 'and its underlay is a line of its own');
  await asIs([...made, ...pair(n + 2, 'item.system.set', { itemId: 1, wastagePercent: 25, companions: [{ itemId: 2, unit: 'Roll', rule: { kind: 'coverage', coverageMilli: 15000 } }] })], q1.id, 'the product now needs more for cutting');
  await asIs([...made, ...pair(n + 2, 'item.system.set', { itemId: 1, wastagePercent: 10, companions: [] })], q1.id, 'the underlay no longer goes with it');
  const odd = await work(made, [{ key: 'a', itemId: 1, quantityMilli: 45000, exact: true, unitPriceMinor: 30000 }]);
  check(odd.lines.length === 1 && odd.lines[0].quantityMilli === 45000 && odd.lines[0].netMinor === 1350000, `as it was quoted means no whole boxes either (${plain(odd)})`);
  // an amount of underlay the person changed stays theirs
  const three = await work(base, [{ ...said[0], companions: [{ itemId: 2, quantityMilli: 3000 }, { itemId: 3, off: true }] }], { pricesAre: 'plus_vat' });
  o = await reopen([...base, ...pair(n + 1, 'quotation.create', { ...quote, ...send(three) })], q1.id);
  check(o.lines[0].companions[0].quantityMilli === 3000, 'three rolls where four were needed stays three');

  // refusals
  check((await reopen([...made, ...pair(n + 2, 'quotation.accept', { quotationId: q1.id })], q1.id)).quotation.status === 'accepted', 'an accepted quote says it is accepted');
  const mixed = quote.lines.map((l, i) => ({ ...l, taxBp: i ? 1500 : 0 }));
  check((await reopen([...base, ...pair(n + 1, 'quotation.create', { partyId: 1, issuedOn: '2026-12-26', currency: 'ZAR', lines: mixed })], q1.id)).status === 409, 'lines with different VAT cannot be changed here, and it says so');
  check((await reopen(made, 9999)).status === 404 && (await reopen(made, 'x')).status === 422, 'a quote that is not there is refused');
  check((await reopen(made, q1.id, 'installer')).status === 403, 'field staff do not open quotes to change');
  const bad = async (more, cap = 'quotation.revise') => status(await run({ before: made, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload: cap === 'quotation.revise' ? { ...change, ...more } : { ...quote, ...more }, transcript: '(x)' } }));
  check((await bad({ pricesAre: 'incl_vat' })) === 422 && (await bad({ lines: change.lines.map((l) => ({ ...l, taxBp: 0 })) })) === 422 && (await bad({ made: [{ lineNo: 9, askedMilli: 1 }] })) === 422 && (await bad({ made: [{ lineNo: 1, askedMilli: 1, of: 2 }] })) === 422 && (await bad({ made: [{ lineNo: 1, askedMilli: 1, x: 1 }] }, 'quotation.create')) === 422, 'a note or a VAT that makes no sense is refused');
  check((await post(made, '/engine/quotes/draft', { lines: [{ key: 'a', itemId: 1, quantityMilli: 1000, exact: true, wholePacks: true }] })).result.status === 422, 'exact stands alone');
});
if (require.main === module) kit.standalone(module.exports);
