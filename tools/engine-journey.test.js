// THE JOURNEY (docs/decisions/engine-onboarding.md, O6): ONE new, EMPTY engine business, walked from the first screen to a first payment through the REAL routes in order, each answer checked as it comes. Welcome (first run) -> business details -> a customer list and a supplier list
// imported as ONE held proposal each -> a first quotation -> an invoice drafted, issued and paid -> examples that grow with the records -> the books still balance -> one scoped orb question on the invoice. A SCRIPTED model, so CI never calls a real one (the real-model run is
// tools/engine-journey-story.py on staging). Nothing is a record until a person approves it: every step that records something is first HELD, then approved.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine journey', async ({ check }) => {
  const eng = kit.loadEngine();
  const ids = eng.capabilities.CAPABILITY_IDS;
  const ENV = { BUSINESS_ID: 'eng-j', ENGINE_REHEARSAL: '1' };
  const seed = (db) => { db.prepare("INSERT INTO eng_config (key, value_json) VALUES ('mode', '\"engine\"')").run(); db.prepare("INSERT INTO eng_config (key, value_json) VALUES ('available', ?)").run(JSON.stringify(ids)); };   // exactly what starting a new business leaves: engine mode, every capability on, no record
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const say = (re, reply) => ({ match: re, reply: () => reply });
  const SCRIPT = [
    say(/My business is Zulu Interiors/, call('business.profile.set', { name: 'Zulu Interiors', address: '12 Main Road Empangeni' })),
    say(/Quote Naidoo R10000 plus VAT for the lounge floor/, call('quotation.create', { customer: 'Naidoo Interiors', lines: [{ what: 'Lounge floor', priceCents: 1000000 }], vat: 'plus_vat' })),
    say(/Invoice Naidoo R10000 plus VAT for the lounge floor/, call('invoice.draft', { customer: 'Naidoo Interiors', amountCents: 1000000, vat: 'plus_vat', description: 'Lounge floor' })),
    say(/Issue Naidoo's invoice/, call('invoice.issue', { customer: 'Naidoo Interiors' })),
    say(/Naidoo paid R11500 by EFT/, call('payment.record', { customer: 'Naidoo Interiors', amountCents: 1150000 })),
  ];
  // the last question, asked on the invoice page: the model reads the margin through the engine's own read, scoped to THIS invoice, then answers in words
  const converse = { match: /ZQ-J/, reply: (input) => (input.messages.filter((m) => m.role === 'assistant').length === 0 ? JSON.stringify({ tool: 'reports.margin', arguments: {} }) : JSON.stringify({ answer: 'The margin on this invoice is shown above.' })) };
  SCRIPT.push(converse);
  const step = (method, path, body, then, role = 'owner') => ({ method, path, role, ...(body === undefined ? {} : { body }), then });
  const log = {};
  // each approval names its held action by number: they are numbered 1, 2, 3 in the order they are made
  const pair = (n, name, make) => [{ ...make, then: (r) => { log[name] = r; } }, { method: 'POST', path: `/actions/${n}/confirm`, role: 'owner', body: {}, then: (r) => { log[name + '.ok'] = r; } }];
  const propose = (capability, payload) => ({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability, payload, transcript: 'journey' } });
  const interpret = (text) => ({ method: 'POST', path: '/engine/interpret', role: 'owner', body: { text } });
  const rowsOf = (prev) => (((prev && prev.body && prev.body.result && prev.body.result.rows) || []).filter((r) => r.ok).map((r) => r.row));
  const CUSTOMERS = 'Name,Phone\nNaidoo Interiors,0821110000\nDube Builders,0832220000\n';
  const SUPPLIERS = 'Name\nTile Co\n';

  const steps = [
    step('GET', '/engine/setup', undefined, (r) => { log.setup0 = r; }),
    step('GET', '/engine/try-it', undefined, (r) => { log.try0 = r; }),
    ...pair(1, 'profile', interpret('My business is Zulu Interiors, 12 Main Road Empangeni')),
    step('GET', '/engine/setup', undefined, (r) => { log.setup1 = r; }),
    step('POST', '/engine/import/parties/preview', { role: 'customer', csv: CUSTOMERS }, (r) => { log.prevC = r; }),
    { method: 'POST', path: '/engine/proposals', role: 'owner', get body() { return { capability: 'parties.import', payload: { role: 'customer', rows: rowsOf(log.prevC) }, transcript: 'journey' }; }, then: (r) => { log.heldC = r; } },
    { method: 'POST', path: '/actions/2/confirm', role: 'owner', body: {}, then: (r) => { log.okC = r; } },
    step('POST', '/engine/import/parties/preview', { role: 'supplier', csv: SUPPLIERS }, (r) => { log.prevS = r; }),
    { method: 'POST', path: '/engine/proposals', role: 'owner', get body() { return { capability: 'parties.import', payload: { role: 'supplier', rows: rowsOf(log.prevS) }, transcript: 'journey' }; }, then: (r) => { log.heldS = r; } },
    { method: 'POST', path: '/actions/3/confirm', role: 'owner', body: {}, then: (r) => { log.okS = r; } },
    step('GET', '/engine/setup', undefined, (r) => { log.setup2 = r; }),
    step('GET', '/engine/try-it', undefined, (r) => { log.try1 = r; }),
    ...pair(4, 'quote', interpret('Quote Naidoo R10000 plus VAT for the lounge floor')),
    step('POST', '/engine/interpret', { text: 'Invoice Naidoo R10000 plus VAT for the lounge floor' }, (r) => { log.draft = r; }),
    ...pair(5, 'issue', interpret("Issue Naidoo's invoice")),
    step('GET', '/engine/try-it', undefined, (r) => { log.try2 = r; }),
    ...pair(6, 'paid', interpret('Naidoo paid R11500 by EFT')),
    step('GET', '/engine/receivables?party=Naidoo%20Interiors', undefined, (r) => { log.recv = r; }),
    step('GET', '/engine/ledger/trial-balance', undefined, (r) => { log.tb = r; }),
  ];
  const res = await kit.route({ env: ENV, ai: SCRIPT, seed, before: steps, method: 'POST', path: '/engine/converse', role: 'owner', body: { text: 'What is the margin on this? ZQ-J', scope: { kind: 'invoice', id: 2 } } });
  const b = (x) => (x && x.body) || {};
  const R = (x) => (b(x).result || {});

  check(R(log.setup0).firstRun === true && R(log.setup0).next && R(log.setup0).next.id === 'profile', 'a brand-new business is on its first run and is asked for its details first');
  check(Array.isArray(R(log.try0).items) && R(log.try0).items.length > 0 && R(log.try0).items.every((i) => !i.milestone), 'with nothing on record it is offered day-one examples only');
  check(b(log.profile).status === 'held' && b(log.profile.ok).status !== 'error' && log['profile.ok'].status === 200, 'the business details are HELD, then recorded when the owner approves');
  check(R(log.setup1).firstRun === false && R(log.setup1).items[0].done === true && R(log.setup1).next.id === 'card', 'once the details are approved the welcome is over and the business card comes next');
  check(R(log.prevC).accepted === 2 && R(log.prevC).refused === 0, 'the customer list is previewed first: both lines accepted');
  check(b(log.heldC).status === 'held' && log.okC.status === 200 && R(log.prevS).accepted === 1 && b(log.heldS).status === 'held' && log.okS.status === 200, 'the customers and the supplier each arrive as ONE held proposal and are recorded only when approved');
  check(R(log.setup2).items.find((i) => i.id === 'customers').done && R(log.setup2).items.find((i) => i.id === 'suppliers').done, 'the customers and suppliers now show as done, from the records');
  check(R(log.try1).items.some((i) => i.id === 'quotation.create') && !R(log.try1).items.some((i) => i.id === 'payment.record'), 'a first customer unlocks the quotation example; payment waits for an invoice');
  check(b(log.quote).status === 'held' && log['quote.ok'].status === 200, 'a first quotation is held, then approved');
  check(b(log.draft).status !== 'held' && log.draft.status === 200, 'an invoice is drafted as a working copy that is not a record');
  check(b(log.issue).status === 'held' && log['issue.ok'].status === 200, 'issuing the invoice is held, then approved');
  check(R(log.try2).items.some((i) => i.id === 'payment.record'), 'a first invoice unlocks the payment example');
  check(b(log.paid).status === 'held' && log['paid.ok'].status === 200, 'the payment is held, then approved');
  const doc = (R(log.recv).documents || [])[0] || {};
  check(log.recv.status === 200 && R(log.recv).totalMinor === 0 && doc.grossMinor === 1150000 && doc.outstandingMinor === 0, 'the customer owes nothing after the payment: R11,500.00 invoiced (R10,000 plus 15% VAT), R11,500.00 paid');
  check(log.tb.status === 200 && R(log.tb).balanced === true, 'the books check: the trial balance balances after the whole journey');
  if (process.env.JDEBUG) console.log(JSON.stringify({ paid: log.paid, ok: log['paid.ok'], recv: log.recv, tb: log.tb }).slice(0, 1800));
  const cb = (res.result && res.result.body) || {};
  check(res.result && res.result.status === 200 && cb.status !== 'held' && !((res.writes || {}).eng_event) && /margin/i.test(JSON.stringify(cb)), 'one scoped orb question on the invoice is answered from the engine\'s own read and records nothing');
  check(res.threw === null || res.threw === undefined, `the journey ran without an exception (${res.threw})`);
});

if (require.main === module) kit.standalone(module.exports);
