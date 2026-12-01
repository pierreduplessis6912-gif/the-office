// SELLING BY SENTENCE, the first slice: a quotation of one line (docs/decisions/interpreter-sell.md; the REAL model run is held until Pierre says "run it"). Runs with a SCRIPTED model, so CI never calls a real one: it pins what the route does with
// whatever a model says. The model supplies WORDS (a customer, an amount in cents, whether VAT was stated, what is quoted); the engine finds the customer, works the tax out and dates it. A quotation is only PROPOSED and HELD: it cannot approve it.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine interpret (sell)', async ({ check }) => {
  const ENV_A = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const call = (capability, args) => JSON.stringify(capability === null ? { capability: null } : { capability, arguments: args });
  const say = (re, reply) => ({ match: re, reply: () => reply });
  const customer = (name) => ({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'party.create', payload: { kind: 'organisation', name, roles: ['customer'] }, transcript: 'seed' } });
  const confirm = (id) => ({ method: 'POST', path: `/actions/${id}/confirm`, role: 'accountant', body: {} });
  const CUSTOMERS = [customer('Naidoo Interiors'), confirm(1), customer('Dube Builders'), confirm(2), customer('Dube Brothers'), confirm(3)];
  const SCRIPT = [
    say(/Quote Naidoo R10000 plus VAT for the lounge floor/, call('quotation.create', { customer: 'Naidoo Interiors', amountCents: 1000000, vat: 'plus_vat', description: 'Lounge floor' })),
    say(/Quote Naidoo R11500 including VAT for the lounge floor/, call('quotation.create', { customer: 'Naidoo Interiors', amountCents: 1150000, vat: 'incl_vat', description: 'Lounge floor' })),
    say(/Quote Naidoo R1000 no VAT for the gate/, call('quotation.create', { customer: 'Naidoo Interiors', amountCents: 100000, vat: 'no_vat', description: 'Gate' })),
    say(/Quote Naidoo R10000 for the lounge floor, tax not said/, call('quotation.create', { customer: 'Naidoo Interiors', amountCents: 1000000, description: 'Lounge floor' })),
    say(/Quote Naidoo R100 including VAT odd/, call('quotation.create', { customer: 'Naidoo Interiors', amountCents: 10001, vat: 'incl_vat', description: 'Odd' })),
    say(/Quote Nobody R100 plus VAT/, call('quotation.create', { customer: 'Nobody Ltd', amountCents: 10000, vat: 'plus_vat', description: 'Thing' })),
    say(/Quote Dube R100 plus VAT/, call('quotation.create', { customer: 'Dube', amountCents: 10000, vat: 'plus_vat', description: 'Thing' })),
    say(/negative quote/, call('quotation.create', { customer: 'Naidoo Interiors', amountCents: -100, vat: 'plus_vat', description: 'x' })),
    say(/quote with a tax rate/, JSON.stringify({ capability: 'quotation.create', arguments: { customer: 'Naidoo Interiors', amountCents: 100, vat: 'plus_vat', description: 'x', taxBp: 0 } })),
    say(/quote with a customer id/, JSON.stringify({ capability: 'quotation.create', arguments: { customer: 'Naidoo Interiors', partyId: 1, amountCents: 100, vat: 'plus_vat', description: 'x' } })),
  ];
  const interpret = (text, opts = {}) => kit.route({ env: ENV_A, ai: opts.ai || SCRIPT, before: [SEED, ...CUSTOMERS, ...(opts.before || [])], method: 'POST', path: '/engine/interpret', role: opts.role || 'accountant', body: { text } });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const noDocs = (res) => added(res, 'eng_document') === 0 && added(res, 'eng_document_line') === 0;
  const heldPayload = async (text) => { const res = await kit.route({ env: ENV_A, ai: SCRIPT, before: [SEED, ...CUSTOMERS, { method: 'POST', path: '/engine/interpret', role: 'accountant', body: { text } }], method: 'GET', path: '/actions/pending', role: 'accountant' }); const p = (body(res).pending || []).find((x) => /quotation/i.test(JSON.stringify(x))); if (!p) return null; try { return typeof p.payload === 'string' ? JSON.parse(p.payload) : p.payload; } catch { return null; } };
  const lineOf = (p) => ((p && p.lines) || [])[0] || {};

  let r = await interpret('Quote Naidoo R10000 plus VAT for the lounge floor');
  check(status(r) === 200 && body(r).status === 'held' && noDocs(r), 'a quotation by sentence is only HELD: no document exists until a person approves it');
  let p = await heldPayload('Quote Naidoo R10000 plus VAT for the lounge floor');
  check(p && lineOf(p).unitPriceMinor === 1000000 && lineOf(p).taxBp === 1500 && lineOf(p).quantityMilli === 1000 && p.currency === 'ZAR' && /^\d{4}-\d{2}-\d{2}$/.test(p.issuedOn), 'the price before VAT is kept as said, the 15% is worked out by the engine, the date is today');
  p = await heldPayload('Quote Naidoo R11500 including VAT for the lounge floor');
  check(p && lineOf(p).unitPriceMinor === 1000000 && lineOf(p).taxBp === 1500, 'a price including VAT is turned into the price before VAT (R11,500 including VAT is R10,000 plus R1,500)');
  p = await heldPayload('Quote Naidoo R1000 no VAT for the gate');
  check(p && lineOf(p).unitPriceMinor === 100000 && lineOf(p).taxBp === 0, 'a price with no VAT carries no tax');
  r = await interpret('Quote Naidoo R10000 for the lounge floor, tax not said');
  check(status(r) === 422 && body(r).error === 'not_understood' && noDocs(r), 'a sentence that does not say whether VAT applies is NOT understood: VAT is never assumed');
  r = await interpret('Quote Naidoo R100 including VAT odd');
  check(status(r) >= 400 && noDocs(r) && /price before VAT/.test(JSON.stringify(body(r))), 'a price including VAT that does not split to the cent asks for the price before VAT instead of showing a cent-out quotation');
  r = await interpret('Quote Nobody R100 plus VAT');
  check(status(r) >= 400 && /no customer called Nobody/i.test(JSON.stringify(body(r))) && noDocs(r), 'an unknown customer is refused in words, not created');
  r = await interpret('Quote Dube R100 plus VAT');
  check(status(r) === 200 && body(r).status !== 'held' && noDocs(r), 'a name that fits two customers asks which one and writes no quotation');
  for (const t of ['negative quote', 'quote with a tax rate', 'quote with a customer id']) {
    r = await interpret(t);
    check(status(r) === 422 && body(r).error === 'not_understood' && noDocs(r), `"${t}" is not understood (a negative price, a tax rate or an id from the model are never accepted)`);
  }
  const sales = await interpret('Quote Naidoo R10000 plus VAT for the lounge floor', { role: 'sales' });
  check(status(sales) === 403 && noDocs(sales), 'a salesperson cannot look customers up in the engine, so the sentence is refused at the door and nothing is written (same as every other sentence that names a customer)');
  const probe = []; await interpret('Hello', { role: 'installer', ai: [{ match: /./, reply: (i) => { probe.push(i); return call(null); } }] });
  check(probe.length === 0 || !JSON.stringify(probe[0]).includes('quotation.create'), 'a role without quotation permission is never shown the capability');
});

if (require.main === module) kit.standalone(module.exports);
