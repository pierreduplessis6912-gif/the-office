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
    say(/Quote Naidoo R10000 plus VAT for the lounge floor/, call('quotation.create', { customer: 'Naidoo Interiors', lines: [{ what: 'Lounge floor', priceCents: 1000000 }], vat: 'plus_vat' })),
    say(/Quote Naidoo R11500 including VAT for the lounge floor/, call('quotation.create', { customer: 'Naidoo Interiors', lines: [{ what: 'Lounge floor', priceCents: 1150000 }], vat: 'incl_vat' })),
    say(/Quote Naidoo R1000 no VAT for the gate/, call('quotation.create', { customer: 'Naidoo Interiors', lines: [{ what: 'Gate', priceCents: 100000 }], vat: 'no_vat' })),
    say(/Quote Naidoo R10000 for the lounge floor, tax not said/, call('quotation.create', { customer: 'Naidoo Interiors', lines: [{ what: 'Lounge floor', priceCents: 1000000 }] })),
    say(/Quote Naidoo R100 including VAT odd/, call('quotation.create', { customer: 'Naidoo Interiors', lines: [{ what: 'Odd', priceCents: 10001 }], vat: 'incl_vat' })),
    say(/Quote Nobody R100 plus VAT/, call('quotation.create', { customer: 'Nobody Ltd', lines: [{ what: 'Thing', priceCents: 10000 }], vat: 'plus_vat' })),
    say(/Quote Dube R100 plus VAT/, call('quotation.create', { customer: 'Dube', lines: [{ what: 'Thing', priceCents: 10000 }], vat: 'plus_vat' })),
    say(/Issue Naidoo's invoice/, call('invoice.issue', { customer: 'Naidoo Interiors' })),
    say(/Issue Nobody's invoice/, call('invoice.issue', { customer: 'Nobody Ltd' })),
    say(/Issue invoice with a draft id/, JSON.stringify({ capability: 'invoice.issue', arguments: { customer: 'Naidoo Interiors', draftId: 1 } })),
    say(/Who is Naidoo\?/, call('parties.find', { name: 'Naidoo' })),
    say(/Who is Dube Builders\?/, call('parties.find', { name: 'Dube Builders' })),
    say(/Invoice Naidoo R10000 plus VAT for the lounge floor/, call('invoice.draft', { customer: 'Naidoo Interiors', amountCents: 1000000, vat: 'plus_vat', description: 'lounge floor' })),
    say(/Invoice Naidoo R11500 including VAT for the kitchen/, call('invoice.draft', { customer: 'Naidoo Interiors', amountCents: 1150000, vat: 'incl_vat', description: 'kitchen floor' })),
    say(/Invoice Naidoo R10000, tax not said/, call('invoice.draft', { customer: 'Naidoo Interiors', amountCents: 1000000, description: 'Floor' })),
    say(/Invoice Nobody R100 plus VAT/, call('invoice.draft', { customer: 'Nobody Ltd', amountCents: 10000, vat: 'plus_vat', description: 'Thing' })),
    say(/Invoice Dube R100 plus VAT/, call('invoice.draft', { customer: 'Dube', amountCents: 10000, vat: 'plus_vat', description: 'Thing' })),
    say(/Quote with a lower case description/, call('quotation.create', { customer: 'Naidoo Interiors', lines: [{ what: 'lounge floor', priceCents: 10000 }], vat: 'plus_vat' })),
    say(/negative quote/, call('quotation.create', { customer: 'Naidoo Interiors', lines: [{ what: 'x', priceCents: -100 }], vat: 'plus_vat' })),
    say(/quote with a tax rate/, JSON.stringify({ capability: 'quotation.create', arguments: { customer: 'Naidoo Interiors', lines: [{ what: 'x', priceCents: 100 }], vat: 'plus_vat', taxBp: 0 } })),
    say(/quote with a customer id/, JSON.stringify({ capability: 'quotation.create', arguments: { customer: 'Naidoo Interiors', lines: [{ what: 'x', priceCents: 100 }], partyId: 1, vat: 'plus_vat' } })),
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
  check(p && lineOf(p).unitPriceMinor === 1000000 && p.pricesAre === 'plus_vat' && p.totals.taxMinor === 150000 && lineOf(p).quantityMilli === 1000 && p.currency === 'ZAR' && /^\d{4}-\d{2}-\d{2}$/.test(p.issuedOn), 'the price before VAT is kept as said, the 15% is worked out by the engine, the date is today');
  p = await heldPayload('Quote Naidoo R11500 including VAT for the lounge floor');
  check(p && lineOf(p).unitPriceMinor === 1150000 && p.pricesAre === 'incl_vat' && p.totals.netMinor === 1000000 && p.totals.taxMinor === 150000, 'a price including VAT is kept as said and turned into the price before VAT (R11,500 including VAT is R10,000 plus R1,500)');
  p = await heldPayload('Quote Naidoo R1000 no VAT for the gate');
  check(p && lineOf(p).unitPriceMinor === 100000 && p.pricesAre === 'no_vat' && p.totals.taxMinor === 0, 'a price with no VAT carries no tax');
  r = await interpret('Quote Naidoo R10000 for the lounge floor, tax not said');
  p = await heldPayload('Quote Naidoo R10000 for the lounge floor, tax not said');
  check(status(r) === 200 && body(r).status === 'held' && noDocs(r) && p.pricesAre === '' && p.totals === undefined, 'a sentence that does not say whether VAT applies is held with that question on its card and no total: VAT is never assumed');
  r = await interpret('Quote Naidoo R100 including VAT odd');
  p = await heldPayload('Quote Naidoo R100 including VAT odd');
  check(status(r) === 200 && noDocs(r) && lineOf(p).unitPriceMinor === 0 && p.totals === undefined, 'a price the sentence does not hold (R100.01 from R100) is not taken from the model: the card asks for it');
  r = await interpret('Quote Nobody R100 plus VAT');
  p = await heldPayload('Quote Nobody R100 plus VAT');
  check(status(r) >= 400 && /no customer called Nobody/i.test(JSON.stringify(body(r))) && noDocs(r) && !p, 'a customer the sentence does not name (Nobody Ltd from Nobody) is refused in words, not created');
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

  // ---- issuing an invoice by sentence: the sentence names a CUSTOMER; the engine finds the one ready draft, and never picks between several ----
  const idOf = async (who) => { const res = await interpret(`Who is ${who}?`); return (((body(res).result || {}).parties || [])[0] || {}).id; };
  const NAIDOO = await idOf('Naidoo'), DUBE = await idOf('Dube Builders');
  check(Number.isInteger(NAIDOO) && Number.isInteger(DUBE), 'set-up: the customer records are read from the engine');
  const D = body(await kit.route({ env: ENV_A, ai: SCRIPT, before: [SEED, ...CUSTOMERS], method: 'POST', path: '/engine/drafts', role: 'accountant', body: { kind: 'invoice', direction: 'sell', partyId: NAIDOO } })).id;
  check(Number.isInteger(D), 'set-up: the first draft number is read from the engine, not assumed');
  const GOOD = { currency: 'ZAR', issuedOn: '2026-10-01', lines: [{ description: 'Floor', quantityMilli: 1000, unit: null, unitPriceMinor: 100000, taxBp: 1500 }] };
  const open = (partyId) => ({ method: 'POST', path: '/engine/drafts', role: 'accountant', body: { kind: 'invoice', direction: 'sell', partyId } });
  const save = (id, payload) => ({ method: 'PUT', path: `/engine/drafts/${id}`, role: 'accountant', body: { expectedVersion: 1, payload } });
  const pendingOf = async (before, text) => { const res = await kit.route({ env: ENV_A, ai: SCRIPT, before: [SEED, ...CUSTOMERS, ...before, { method: 'POST', path: '/engine/interpret', role: 'accountant', body: { text } }], method: 'GET', path: '/actions/pending', role: 'accountant' }); return (body(res).pending || []).filter((x) => /invoice\.issue/.test(x.type)); };
  r = await interpret("Issue Naidoo's invoice", { before: [open(NAIDOO), save(D, GOOD)] });
  check(status(r) === 200 && body(r).status === 'held' && noDocs(r), 'a customer with one ready draft: issuing it is only HELD, no invoice exists until a person approves');
  let pend = await pendingOf([open(NAIDOO), save(D, GOOD)], "Issue Naidoo's invoice");
  const pl = pend[0] ? JSON.parse(pend[0].payload) : {};
  check(pend.length === 1 && pl.draftId === D && pl.expectedVersion === 2, 'the held request names that draft at the version the engine read (the model never supplies a draft id)');
  r = await interpret("Issue Naidoo's invoice", { before: [open(NAIDOO)] });
  check(status(r) >= 400 && /no draft invoice that is ready/.test(JSON.stringify(body(r))) && noDocs(r), 'a draft that is not ready (or no draft) is not issued: the person is told there is none ready');
  r = await interpret("Issue Naidoo's invoice", { before: [open(NAIDOO), save(D, GOOD), open(NAIDOO), save(D + 1, GOOD)] });
  check(status(r) >= 400 && /2 draft invoices ready/.test(JSON.stringify(body(r))) && noDocs(r) && (await pendingOf([open(NAIDOO), save(D, GOOD), open(NAIDOO), save(D + 1, GOOD)], "Issue Naidoo's invoice")).length === 0, 'two ready drafts: the engine never picks one; it says how many and writes nothing');
  r = await interpret("Issue Naidoo's invoice", { before: [open(DUBE), save(D, GOOD)] });
  check(status(r) >= 400 && /no draft invoice that is ready/.test(JSON.stringify(body(r))), "another customer's draft is never issued for this customer");
  r = await interpret("Issue Nobody's invoice");
  check(status(r) >= 400 && /no customer called Nobody/i.test(JSON.stringify(body(r))) && noDocs(r), 'an unknown customer is refused in words');
  r = await interpret('Issue invoice with a draft id', { before: [open(NAIDOO), save(D, GOOD)] });
  check(status(r) === 422 && body(r).error === 'not_understood' || (status(r) === 200 && body(r).status === 'held' && (await pendingOf([open(NAIDOO), save(D, GOOD)], 'Issue invoice with a draft id')).every((x) => JSON.parse(x.payload).draftId === D)), 'a draft id from the model is never used: the engine finds the draft itself');
  r = await interpret("Issue Naidoo's invoice", { before: [open(NAIDOO), save(D, GOOD)], role: 'sales' });
  check(status(r) >= 400 && noDocs(r) , 'a salesperson (who may not issue invoices) is never offered the capability: the sentence is refused and nothing is written');
  // ---- a draft invoice by sentence: the engine's working copy, never a sale; issuing it is a separate held request ----
  const drafts = (res) => ((res.writes && res.writes.eng_draft && res.writes.eng_draft.added) || []).length;
  r = await interpret('Invoice Naidoo R10000 plus VAT for the lounge floor');
  check(status(r) === 200 && body(r).status === 'ok' && Number.isInteger((body(r).result || {}).draftId) && /R11,500\.00 in total/.test((body(r).result || {}).message || '') && /Nothing is issued yet/.test((body(r).result || {}).message || '') && drafts(r) === 1 && noDocs(r) && added(r, 'eng_event') === 0, 'a draft invoice by sentence makes ONE working copy (the engine\'s total in its words) and records no document and no business fact');
  r = await interpret('Invoice Naidoo R11500 including VAT for the kitchen');
  check(status(r) === 200 && /R11,500\.00 in total/.test((body(r).result || {}).message || '') && drafts(r) === 1, 'a price including VAT is split by the engine as for a quotation');
  for (const t of ['Invoice Naidoo R10000, tax not said', 'Invoice Nobody R100 plus VAT', 'Invoice Dube R100 plus VAT']) {
    r = await interpret(t);
    check(drafts(r) === 0 && noDocs(r) && (status(r) === 422 || status(r) >= 400 || body(r).status !== 'ok' || !(body(r).result || {}).draftId), `"${t}": no draft is made (VAT unsaid, an unknown customer or two matching customers)`);
  }
  const sale = await kit.route({ env: ENV_A, ai: SCRIPT, before: [SEED, ...CUSTOMERS, { method: 'POST', path: '/engine/interpret', role: 'accountant', body: { text: 'Invoice Naidoo R10000 plus VAT for the lounge floor' } }], method: 'POST', path: '/engine/interpret', role: 'accountant', body: { text: "Issue Naidoo's invoice" } });
  check(status(sale) === 200 && body(sale).status === 'held' && added(sale, 'eng_document') === 0, 'the whole sentence path: a draft by sentence, then "Issue Naidoo\'s invoice" is only HELD, no invoice until a person approves');
  const lower = await heldPayload('Quote with a lower case description');
  check(lower && lineOf(lower).description === 'Lounge floor', 'the first letter of a quoted line is capitalised for the person\'s eyes ("lounge floor" is held as "Lounge floor")');
  const salesDraft = await interpret('Invoice Naidoo R10000 plus VAT for the lounge floor', { role: 'sales' });
  check(drafts(salesDraft) === 0 && noDocs(salesDraft), 'a role that may not work on drafts makes none');
});

if (require.main === module) kit.standalone(module.exports);
