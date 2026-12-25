// A QUOTE FROM ONE SENTENCE (docs/decisions/one-sentence-quote.md; worker/src/engine/spoken-quote.ts). TEST through the real routes with a SCRIPTED model, so no real one is called. Pinned: a new customer and several lines from one sentence; a quantity keeps its rate; what was not said is asked on the
// card and stops the approval; one approval makes both the customer and the quote, or neither; no number, name or VAT comes from the model when the sentence does not hold it.
const kit = require('./engine-kit.js');

module.exports = kit.guard('spoken quote', async ({ check }) => {
  const eng = kit.loadEngine(); if (!eng || !eng.capabilities) { check(false, 'the engine loads'); return; }
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'party.edit', 'parties.find', 'quotation.create', 'quotations.find', 'business.profile.set'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' }, seed: kit.seedReceivables(AV), ...spec });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status, added = (r, t) => (((r.writes || {})[t] || {}).added || []);
  const why = (r) => `${status(r)} ${JSON.stringify(body(r)).slice(0, 300)} ${r.threw || ''}`;
  const propose = (capability, payload) => ({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability, payload, transcript: 'as said' } }), confirm = (id) => ({ method: 'POST', path: `/actions/${id}/confirm`, role: 'owner', body: {} });
  const model = (args) => [{ match: /./, reply: () => JSON.stringify({ capability: 'quotation.create', arguments: args }) }];
  const say = (text, role = 'owner') => ({ method: 'POST', path: '/engine/interpret', role, body: { text } }), get = (id) => ({ method: 'GET', path: `/actions/pending?id=${id}`, role: 'owner' });
  const edit = (id, seen, changes) => ({ method: 'POST', path: `/actions/${id}/edit-field`, role: 'owner', body: { seen, changes: Object.entries(changes).map(([path, value]) => ({ path, value })) } });
  const cardOf = (r) => ((body(r).pending || [])[0] || {}).card || { lines: [] }, value = (c, label) => (c.lines.find((l) => l.label === label) || {}).value;
  const fields = (c) => c.lines.flatMap((l) => l.edit || []), field = (c, path) => fields(c).find((f) => f.path === path) || {};
  const SENTENCE = 'Quote Mrs Naidoo for forty square metres of vinyl at R385 a metre plus fitting at R95 a metre';
  const LINES = [{ what: 'vinyl', quantity: 40, unit: 'square metres', priceCents: 38500, priceIs: 'each' }, { what: 'fitting', quantity: 40, unit: 'm2', priceCents: 9500, priceIs: 'each' }];
  const ARGS = { customer: 'Mrs Naidoo', lines: LINES };
  const waiting = async (args, text, steps = [], id = 1) => cardOf(await run({ ai: model(args), before: [...steps, say(text)], ...get(id) }));

  // ---- 1. one sentence, nobody we know ----
  let r = await run({ ai: model(ARGS), ...say(SENTENCE) });
  check(status(r) === 200 && body(r).status === 'held' && added(r, 'eng_party').length === 0 && added(r, 'eng_document').length === 0, `one sentence makes one waiting card, and nobody is added yet (${why(r)})`);
  let c = await waiting(ARGS, SENTENCE);
  check(value(c, 'Customer') === 'Mrs Naidoo, new on your books' && value(c, 'Vinyl') === '40 m² at R385.00' && value(c, 'Fitting') === '40 m² at R95.00', `the new customer and both lines are on it, each quantity with its rate (${JSON.stringify(c.lines)})`);
  check(value(c, 'The prices') === 'Not said yet' && value(c, 'Total') === undefined && value(c, 'Still to say') === 'Whether the prices include VAT', 'VAT was not said: it is asked, and no total is shown as if it were known');
  r = await run({ ai: model(ARGS), before: [say(SENTENCE)], ...confirm(1) });
  check(status(r) >= 400 && /whether the prices include VAT/.test(JSON.stringify(body(r))) && added(r, 'eng_party').length === 0 && added(r, 'eng_document').length === 0, `it cannot be approved before that is said, and nobody is added by trying (${why(r)})`);
  const vat = edit(1, c.seen, { pricesAre: 'plus_vat', 'newCustomer.phone': '082 555 0101' });
  r = await run({ ai: model(ARGS), before: [say(SENTENCE)], ...vat }); c = cardOf(r);
  check(status(r) === 200 && value(c, 'Before VAT') === 'R19,200.00' && value(c, 'VAT') === 'R2,880.00' && value(c, 'Total') === 'R22,080.00' && value(c, 'Phone') === '082 555 0101' && value(c, 'Still to say') === undefined, `one tap answers it and the totals appear (${why(r)})`);
  check(!field(c, 'pricesAre').options.some((o) => o.value === ''), 'an answer can be changed, not taken back to unsaid');
  r = await run({ ai: model(ARGS), before: [say(SENTENCE), vat], ...confirm(1) });
  const party = JSON.parse((added(r, 'eng_event').find((e) => e.type === 'party.created') || { payload_json: '{}' }).payload_json), lines = added(r, 'eng_document_line');
  check(status(r) === 200 && added(r, 'eng_party').length === 1 && party.name === 'Mrs Naidoo' && party.kind === 'person' && JSON.stringify(party.roles) === '["customer"]' && party.contact.phone === '082 555 0101', `one approval adds the customer (${why(r)})`);
  check(added(r, 'eng_document').length === 1 && added(r, 'eng_document')[0].party_id === added(r, 'eng_party')[0].id && lines.length === 2 && lines[0].quantity_milli === 40000 && lines[0].unit === 'm²' && lines[0].unit_price_minor === 38500 && lines[0].tax_bp === 1500, 'and makes the quote for them, with 40 m² at R385 and not one of something');

  // ---- 2. how the prices were meant ----
  const inc = 'Quote Mrs Naidoo for 40 square metres of vinyl at R385 a metre including VAT', incArgs = { customer: 'Mrs Naidoo', lines: [LINES[0]], vat: 'incl_vat' };
  c = await waiting(incArgs, inc);
  check(value(c, 'Before VAT') === 'R13,391.20' && value(c, 'Total') === 'R15,399.88' && /R15,400\.00.*R0\.12 less/.test(value(c, 'Rounding') || ''), `a price with VAT in it is turned into one before VAT, and the cents that rounding costs are said (${JSON.stringify(c.lines)})`);
  r = await run({ ai: model(incArgs), before: [say(inc)], ...confirm(1) }); check(added(r, 'eng_document_line')[0]?.unit_price_minor === 33478, 'what is made is what the card showed');
  c = await waiting({ ...ARGS, vat: 'plus_vat' }, SENTENCE); check(value(c, 'The prices') === 'Not said yet', 'VAT the sentence never spoke of is not taken from the model');
  const notRegistered = [propose('business.profile.set', { legalName: 'Sample Floors', vatRegistered: false }), confirm(1)];
  c = await waiting(ARGS, SENTENCE, notRegistered, 2); check(value(c, 'The prices') === 'No VAT on this quote' && value(c, 'Total') === 'R19,200.00', `a business that is not registered for VAT is not asked (${JSON.stringify(c.lines)})`);

  // ---- 3. what the model may not make up ----
  c = await waiting({ customer: 'Mrs Naidoo', lines: [LINES[0], { what: 'fitting', quantity: 40, unit: 'm2', priceCents: 12000 }] }, 'Quote Mrs Naidoo for 40 square metres of vinyl at R385 plus fitting');
  check(value(c, 'Fitting') === '40 m², price not said yet' && /The price of Fitting/.test(value(c, 'Still to say')), 'a price that was not said is asked for, never filled in');
  r = await run({ ai: model({ customer: 'Mrs Naidoo', lines: [{ ...LINES[0], quantity: 55 }] }), ...say('Quote Mrs Naidoo for some vinyl at R385 a metre') });
  check(status(r) >= 400 && /How much vinyl is it/.test(JSON.stringify(body(r))) && added(r, 'eng_document').length === 0, `a quantity that was not said is asked for (${why(r)})`);
  r = await run({ ai: model({ customer: 'Thandi Mkhize', lines: LINES }), ...say(SENTENCE) }); check(status(r) >= 400 && added(r, 'eng_party').length === 0, 'a name the sentence does not hold never becomes a customer');
  for (const [name, bad] of [['no lines', []], ['a tax rate on a line', [{ ...LINES[0], taxBp: 0 }]], ['a minus quantity', [{ ...LINES[0], quantity: -40 }]], ['words for a price', [{ ...LINES[0], priceCents: 'R385' }]]]) {
    r = await run({ ai: model({ customer: 'Mrs Naidoo', lines: bad }), ...say(SENTENCE) }); check(status(r) === 422 && body(r).error === 'not_understood', `${name} is not understood`);
  }

  // ---- 4. somebody who may be there already ----
  const have = [propose('party.create', { kind: 'organisation', name: 'Naidoo Interiors', roles: ['customer'] }), confirm(1)];
  c = await waiting(ARGS, SENTENCE, have, 2);
  check(/new, or somebody you have\?/.test(value(c, 'Customer')) && field(c, 'newCustomer.on').options.some((o) => o.label === 'Naidoo Interiors, on your books') && /Whether Mrs Naidoo is new/.test(value(c, 'Still to say')), `a name close to one on the books is asked about, never taken (${JSON.stringify(c.lines)})`);
  const them = field(c, 'newCustomer.on').options.find((o) => /Naidoo Interiors/.test(o.label)), choose = edit(2, c.seen, { 'newCustomer.on': them && them.value, pricesAre: 'no_vat' });
  r = await run({ ai: model(ARGS), before: [...have, say(SENTENCE), choose], ...confirm(2) });
  check(status(r) === 200 && added(r, 'eng_party').length === 0 && `party:${added(r, 'eng_document')[0].party_id}` === them.value, `chosen, the quote is theirs and nobody is added (${why(r)})`);
  const supplier = [propose('party.create', { kind: 'organisation', name: 'Mrs Naidoo', roles: ['supplier'] }), confirm(1)];
  c = await waiting(ARGS, SENTENCE, supplier, 2); check(value(c, 'Customer') === 'Mrs Naidoo, on your books', 'a supplier of that very name is the same one');
  r = await run({ ai: model(ARGS), before: [...supplier, say(SENTENCE), edit(2, c.seen, { pricesAre: 'no_vat' })], ...confirm(2) });
  check(status(r) === 200 && added(r, 'eng_party').length === 0 && added(r, 'eng_event').some((e) => e.type === 'party.revised' && /customer/.test(e.payload_json)), `and becomes a customer too (${why(r)})`);
  const twin = [say(SENTENCE), propose('party.create', { kind: 'person', name: 'Mrs Naidoo', roles: ['customer'] }), confirm(2)];
  r = await run({ ai: model(ARGS), before: twin, ...confirm(1) }); check(status(r) >= 400 && added(r, 'eng_party').length === 0 && /already on your books/.test(JSON.stringify(body(r))), `somebody added while it waited is not added twice (${why(r)})`);
  c = await waiting({ customer: 'Mokoena', lines: LINES }, SENTENCE.replace('Mrs Naidoo', 'Mokoena')); check(/Mokoena/.test(value(c, 'Customer')) && field(c, 'newCustomer.on').path === undefined, 'a customer on the books is simply theirs');

  for (const [said, kept] of [['Johan van Wyk', 'Johan van Wyk'], ['johan van wyk', 'Johan van Wyk'], ['mrs botha', 'Mrs Botha']]) {
    c = await waiting({ customer: said, lines: [{ what: 'labour', quantity: 8, unit: 'hours', priceCents: 35000 }, { what: 'doors', quantity: 3, unit: 'each', priceCents: 120000 }] }, `Quote ${said} for 8 hours of labour at R350 and 3 doors at R1 200 each`);
    check(value(c, 'Customer') === `${kept}, new on your books` && value(c, 'Labour') === '8 hours at R350.00' && value(c, 'Doors') === '3 at R1,200.00', `"${said}" is written ${kept}, and quantities read as a person says them (${JSON.stringify(c.lines)})`);
  }

  // ---- 5. who may, and the numbers in a sentence ----
  r = await run({ ai: model(ARGS), ...say(SENTENCE, 'installer') }); check(status(r) >= 400 && added(r, 'eng_party').length === 0, 'an installer can do neither');
  r = await run(propose('quotation.create', { partyId: 1, newCustomer: { on: 'new', name: 'X' }, issuedOn: '2026-12-10', currency: 'ZAR', pricesAre: '', lines: [{ description: 'x', quantityMilli: 1000, unitPriceMinor: 1 }] })); check(status(r) === 422, 'a quote is for one customer, not two');
  const total = await waiting({ customer: 'Mrs Naidoo', lines: [{ ...LINES[0], priceCents: 1540000, priceIs: 'total' }] }, 'Quote Mrs Naidoo 40 square metres of vinyl for R15 400 all in');
  check(value(total, 'Vinyl') === '40 m² at R385.00', `a price for all of it is shown as its rate when it divides (${JSON.stringify(total.lines)})`);
  const odd = await waiting({ customer: 'Mrs Naidoo', lines: [{ ...LINES[0], quantity: 3, priceCents: 10000, priceIs: 'total' }] }, 'Quote Mrs Naidoo 3 square metres of vinyl for R100');
  check(value(odd, 'Vinyl, 3 m²') === 'R100.00', `and stays one price when it does not (${JSON.stringify(odd.lines)})`);
  const { says } = eng.saidNumbers;
  for (const [t, n] of [['forty square metres', 40], ['two hundred and thirty two metres', 232], ['R12 500', 12500], ['R12,500.50', 12500.5], ['385,50', 385.5], ['15k', 15000], ['two and a half metres', 2.5], ['one thousand five hundred', 1500], ['a hundred', 100], ['forty-two', 42]]) check(says(t, n), `"${t}" says ${n}`);
  for (const [t, n] of [['some vinyl', 1], ['R385', 40], ['forty two', 40]]) check(!says(t, n), `"${t}" does not say ${n}`);
});

if (require.main === module) kit.standalone(module.exports);
