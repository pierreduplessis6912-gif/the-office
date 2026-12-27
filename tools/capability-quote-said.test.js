// SPEAKING ONTO THE QUOTE PAGE (docs/decisions/quote-page.md; worker/src/engine/quote-said.ts), with a SCRIPTED model. Pinned: a sentence that makes a quote comes to the page as changes and holds nothing; a thing that is one product becomes it, one that could be several is asked with its choices, and one that is on nobody's
// shelf stays in the person's words; a price that was said is kept; on an open page a sentence changes what it names and nothing else; a number that was not said is never used; and what is not about the quote is left for the orb.
const kit = require('./engine-kit.js');

module.exports = kit.guard('speaking onto the quote page', async ({ check }) => {
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'parties.find', 'item.create', 'item.price', 'quotation.create', 'quotations.find', 'item.system.set', 'quotes.draft', 'quotes.products', 'supplier_prices.import', 'business.profile.set'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' }, seed: kit.seedReceivables(AV), ...spec }), body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status, added = (r, t) => (((r.writes || {})[t] || {}).added || []);
  const base = []; let n = 0;
  const go = (capability, payload) => { n += 1; base.push({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability, payload, transcript: 'x' } }, { method: 'POST', path: `/actions/${n}/confirm`, role: 'owner' }); };
  go('party.create', { kind: 'person', name: 'Mrs Naidoo', roles: ['customer'], contact: { phone: '082 555 0101' } });
  for (const [sku, name, unit, units] of [['V1', 'Oak vinyl click', 'm2', [{ name: 'Box', factorMicro: 2400000 }]], ['V2', 'Ash vinyl stick-down', 'm2'], ['L1', 'Oak laminate', 'm2'], ['F1', 'Fitting', 'm2'], ['S1', 'Sealant', 'tube'], ['U1', 'Underlay', 'm2', [{ name: 'Roll', factorMicro: 15000000 }]]]) go('item.create', { sku, name, unit, ...(units ? { units } : {}) });
  go('item.price', { itemId: 4, unitPriceMinor: 9000, currency: 'ZAR', effectiveFrom: '2026-01-01' });
  go('item.system.set', { itemId: 3, wastagePercent: 10, companions: [{ itemId: 6, unit: 'Roll', rule: { kind: 'coverage', coverageMilli: 15000 } }] });
  const quoting = (args) => [{ match: /./, reply: () => JSON.stringify({ capability: 'quotation.create', arguments: args }) }], changing = (changes) => [{ match: /./, reply: () => JSON.stringify({ changes }) }];
  const first = (text, args, more = { opens: ['quote'] }, path = '/engine/interpret') => run({ before: base, ai: quoting(args), method: 'POST', path, role: 'owner', body: { text, ...more } });

  // ---- the first sentence ----
  const T = 'Quote Mrs Naidoo for 40 square metres of oak laminate at R385, fitting at R95 and moving the piano for R450', A = { customer: 'Mrs Naidoo', lines: [{ what: 'oak laminate', quantity: 40, unit: 'm2', priceCents: 38500, priceIs: 'each' }, { what: 'fitting', quantity: 40, unit: 'm2', priceCents: 9500, priceIs: 'each' }, { what: 'moving the piano', priceCents: 45000, priceIs: 'total' }] };
  let r = await first(T, A), q = body(r).quote || {}, ch = q.changes || [];
  check(status(r) === 200 && body(r).status === 'quote' && added(r, 'pending_actions').length === 0 && added(r, 'eng_document').length === 0, `the page gets it to work on and nothing is held (${status(r)} ${JSON.stringify(body(r)).slice(0, 300)} ${r.threw || ''})`);
  check(JSON.stringify(ch) === JSON.stringify([{ do: 'customer', id: ch[0] && ch[0].id, name: 'Mrs Naidoo' }, { do: 'add', itemId: 3, name: 'Oak laminate', quantityMilli: 40000, unitPriceMinor: 38500 }, { do: 'add', itemId: 4, name: 'Fitting', quantityMilli: 40000, unitPriceMinor: 9500 }, { do: 'add', name: 'Moving the piano', quantityMilli: 1000, unitPriceMinor: 45000 }]) && ch[0].id > 0, `the customer, both products at the prices said, and the piano in his words (${JSON.stringify(ch)})`);
  check(body(await first(T, A, {})).status === 'held', 'an app that does not say it has the page still gets the approval card');
  check(body(await first(T, A, { opens: ['quote'], history: [] }, '/engine/ask')).status === 'quote', 'the orb gets it the same way');
  r = await first('Quote Mrs Naidoo for 40 square metres of vinyl at R385 including VAT', { customer: 'Mrs Naidoo', vat: 'incl_vat', lines: [{ what: 'vinyl', quantity: 40, unit: 'square metres', priceCents: 38500, priceIs: 'each' }] }); ch = (body(r).quote || {}).changes || [];
  const v = ch.find((c) => c.do === 'add') || {};
  check(JSON.stringify((v.which || []).map((w) => w.name).sort()) === '["Ash vinyl stick-down","Oak vinyl click"]' && v.itemId === undefined && v.name === 'Vinyl' && v.unit === 'm²' && v.unitPriceMinor === 33478 && ch.some((c) => c.do === 'vat' && c.on === true), `a vinyl that could be two is asked, at the price said before VAT (${JSON.stringify(ch)})`);
  ch = (body(await first('Quote Mr Botha for oak laminate', { customer: 'Mr Botha', lines: [{ what: 'oak laminate' }] })).quote || {}).changes || [];
  check(ch[0] && ch[0].do === 'customer' && ch[0].id === undefined && ch[0].name === 'Mr Botha' && ch[1].do === 'amount' && ch[1].product.itemId === 3 && ch[1].product.unit === 'm2', `somebody new, and a floor nobody said the size of: the page asks how much (${JSON.stringify(ch).slice(0, 400)})`);
  ch = (body(await first('Quote Mrs Naidu for 3 boxes of oak vinyl click', { customer: 'Mrs Naidu', lines: [{ what: 'oak vinyl click', quantity: 3, unit: 'boxes' }] })).quote || {}).changes || [];
  check(ch[0] && ch[0].unsure === true && ch[1].itemId === 1 && ch[1].unit === 'Box' && ch[1].quantityMilli === 3000, `a name that sounds like hers is asked, and boxes are boxes (${JSON.stringify(ch)})`);

  // ---- on the open page ----
  const L = [{ key: 'a', itemId: 3, quantityMilli: 40000, unitPriceMinor: 38500 }, { key: 'b', itemId: 4, quantityMilli: 40000 }, { key: 'c', description: 'Move the piano', quantityMilli: 1000, unitPriceMinor: 45000 }];
  const say = async (text, changes, more = {}, role = 'owner') => { const x = await run({ before: base, ai: changing(changes), method: 'POST', path: '/engine/quotes/said', role, body: { text, lines: L, ...more } }); return { status: status(x), ...(body(x).result || {}), threw: x.threw, writes: Object.keys(x.writes || {}) }; };
  const same = (x, want) => JSON.stringify(x.changes) === JSON.stringify(want);
  let s = await say('make the fitting 95 and leave out the piano', [{ do: 'price', line: 'the fitting', priceCents: 9500 }, { do: 'remove', line: 'piano' }]);
  check(s.status === 200 && same(s, [{ do: 'price', key: 'b', unitPriceMinor: 9500 }, { do: 'remove', key: 'c' }]) && s.ask === null && s.writes.length === 0, `each change lands on the line it names, and nothing is written (${JSON.stringify(s)})`);
  s = await say('the room is 45 square metres', [{ do: 'quantity', line: 'it', quantity: 45 }], { open: 'a' }); check(same(s, [{ do: 'quantity', key: 'a', quantityMilli: 45000 }]), `"it" is the line that is open (${JSON.stringify(s)})`);
  s = await say('make it 45', [{ do: 'quantity', line: 'it', quantity: 45 }]); check(same(s, []) && /Which line/.test(s.ask), 'with none open and several there, it asks');
  s = await say('leave out the underlay', [{ do: 'remove', line: 'underlay' }]); check(same(s, [{ do: 'remove', key: 'a-6' }]), `what came along with a floor can be left out (${JSON.stringify(s)})`);
  s = await say('keep 30 percent on it', [{ do: 'margin', percent: 30 }]); check(same(s, [{ do: 'margin', marginPercent: 30 }]), 'a margin with no line is the whole quote');
  s = await say('make the fitting cheaper', [{ do: 'price', line: 'fitting', priceCents: 8000 }]); check(same(s, []) && /did not catch the price/.test(s.ask), 'a price nobody said is never taken from the model');
  s = await say('add 2 tubes of sealant', [{ do: 'add', what: 'sealant', quantity: 2, unit: 'tubes' }]); check(same(s, [{ do: 'add', itemId: 5, name: 'Sealant', quantityMilli: 2000 }]), `one more thing (${JSON.stringify(s)})`);
  s = await say('show her the oak vinyl click as well', [{ do: 'compare', to: 'oak vinyl click' }]); check(same(s, [{ do: 'compare', key: 'a', itemId: 1, name: 'Oak vinyl click' }]), `another floor beside it (${JSON.stringify(s)})`);
  s = await say('use vinyl instead', [{ do: 'swap', line: 'laminate', to: 'vinyl' }]); check(same(s, []) && /Which one: .*Ash vinyl/.test(s.ask), 'one that could be two is asked');
  s = await say('no VAT, and it is for Mrs Naidoo', [{ do: 'vat', vat: 'no_vat' }, { do: 'customer', name: 'Mrs Naidoo' }]); check(s.changes.length === 2 && s.changes[0].on === false && s.changes[1].id > 0, 'VAT and who it is for');
  s = await say('make the fitting 95 including VAT', [{ do: 'price', line: 'fitting', priceCents: 9500 }, { do: 'vat', vat: 'incl_vat' }]); check(same(s, [{ do: 'price', key: 'b', unitPriceMinor: 8261 }]), 'a price said with VAT is kept before VAT, and the quote stays as it was');
  s = await say('take off VAT', [{ do: 'vat', vat: 'no_vat' }, { do: 'remove', line: 'carpet' }]); check(s.changes.length === 1 && /There is no carpet on this quote/.test(s.ask), 'what is not there is said, and the rest still happens');
  s = await say('who owes me money', []); check(same(s, []) && s.ask === null, 'what is not about the quote is left for the orb');
  check((await say('make it 45', [{ do: 'quantity', line: 'fitting', quantity: 45 }], {}, 'installer')).status === 403 && (await say('', [])).status === 422 && (await say('x', [], { lines: 'no' })).status === 422, 'only somebody who may quote, and only a sentence about lines');
});
if (require.main === module) kit.standalone(module.exports);
