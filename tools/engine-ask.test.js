// WHAT A PERSON SAYS TO THE ORB (branch engine-phase1; docs/decisions/orb-ask.md). TEST on the harness through the real routes, with a scripted model. Pinned: the four reads behind Pierre's own examples give the right figures (what was spent at one shop
// this month, a statement whose balance is the ledger's, this year's vinyl against last year's ranked by margin, the story with a supplier and that it never makes up a reason); a customer is found by where they live; a plain question goes to the quick
// reader and an open one, a "why", a comparison or a turn that leans on the last one goes to the conversation; a quick lookup that finds nobody goes on to it; a refused change never does.
const kit = require('./engine-kit.js');

module.exports = kit.guard('ask', async ({ check }) => {
  const eng = kit.loadEngine(), A = eng && eng.askDoor, S = eng && eng.story;
  if (!A || !S) { check(false, 'the engine exposes ask and story'); return; }
  // ---- which layer: Pierre's own sentences and others like them ----
  const said = [{ role: 'person', text: 'What does Dube owe us?' }, { role: 'office', text: 'Dube owes R11 500.' }];
  const QUICK = ['What does Dube owe us?', 'Generate a statement for Bon Hotel', 'How much did we spend at Builders this month?', "What was the customer in the golf estate's name again?", 'who owes us money', 'Dube paid R500', 'Remind me to compare the vinyl quotes', 'Remember why we left Builders: always late', 'Is there oak laminate in the van?', 'Jobs for this week', 'What did we buy from Floornet last month?'];
  const OPEN = ['Why did we stop buying from Builders?', "Compare this year's vinyl sales to last year and list by top margin sellers", 'Who should I chase first?', 'What happened with Timber City?', 'Which jobs made money and who still owes us?', 'Should we drop the grey vinyl?', 'Is Bon Hotel worth keeping?', 'How come September was so quiet', 'How much is oak now versus last year'];
  const FOLLOW = ['And last month?', 'What about Bon Hotel?', 'Send him a statement', 'When did they last pay?', 'Is that including VAT?', 'yes'];
  for (const t of QUICK) check(A.wayFor(t, []) === 'quick', `plain, so quick: ${t}`);
  for (const t of OPEN) check(A.wayFor(t, []) === 'conversation', `open, so the conversation: ${t}`);
  for (const t of FOLLOW) check(A.wayFor(t, said) === 'conversation' && A.wayFor(t, []) === 'quick', `leans on what was just said: ${t}`);
  check(A.wayFor(`Record that ${'the tiles came and '.repeat(30)}`, []) === 'conversation', 'a long story goes to the conversation, which can take more than one thing out of it, however it starts');
  check(A.wayFor('What does Mokoena owe us?', said) === 'quick' && A.wayFor('Spent R50 on fuel and that was cash', said) === 'quick', 'a new plain question or a thing to record stays quick, whatever came before');
  check(A.wayFor('the tiles, I mean', [...said, { role: 'office', text: 'Which one do you mean?' }]) === 'conversation', 'the answer to a question The Office asked goes back to the conversation');

  // ---- the words for time ----
  const P = (w) => { const r = S.periodOf(w, '2026-10-03'); return r && `${r.from} ${r.to}`; };
  check(P('this_month') === '2026-10-01 2026-10-03' && P('last_month') === '2026-09-01 2026-09-30' && P('this_week') === '2026-09-28 2026-10-03' && P('last_week') === '2026-09-21 2026-09-27' && P('last_year') === '2025-01-01 2025-12-31' && P('last_three_months') === '2026-08-01 2026-10-03' && P('yesterday') === '2026-10-02 2026-10-02' && P('soon') === null, 'a period word is worked out from today and ends today when it is still running');
  const yb = S.yearBefore({ from: '2028-02-01', to: '2028-02-29' }); check(yb.from === '2027-02-01' && yb.to === '2027-02-28' && S.yearBefore({ from: '2026-01-01', to: '2026-10-03' }).to === '2025-10-03', 'and is held against the same days a year before, never against a whole year');

  // ---- a business with a history ----
  const NEW = ['reports.spend', 'party.statement', 'payment.reminder', 'page.open', 'reminders.find', 'reports.product_sales', 'party.story', 'records.find'];
  const AV = [...kit.ALL_CAPABILITIES, ...NEW, 'party.create', 'item.create', 'location.create', 'stock.receive', 'stock.issue', 'invoice.issue', 'payment.record', 'expense.record', 'expense.void', 'supplier_invoice.record', 'memory.note', 'memory.recall', 'parties.find', 'receivables.query', 'inbox.find', 'party.edit', 'credit_note.issue', 'jobs.find', 'job.create'];
  const line = (description, q, price, itemId) => ({ description, quantityMilli: q, unit: itemId ? 'm2' : 'job', unitPriceMinor: price, taxBp: 1500, ...(itemId ? { itemId } : {}) });
  const drafts = [[2, '2025-08-10', [line('Oak vinyl', 10000, 30000, 1)]], [2, '2026-08-12', [line('Oak vinyl', 20000, 35000, 1), line('Grey vinyl', 5000, 20000, 2)]], [3, '2026-09-01', [line('Oak vinyl', 10000, 35000, 1), line('Fitting', 1000, 100000)]], [2, '2025-12-20', [line('Oak vinyl', 1000, 30000, 1)]], [3, '2026-09-20', [line('Vinyl offcuts', 1000, 5000)]]];
  const seed = (db) => { kit.seedReceivables(AV)(db); db.exec('PRAGMA foreign_keys = OFF'); for (const [p, on, lines] of drafts) db.prepare("INSERT INTO eng_draft (kind, direction, party_id, payload_json, version) VALUES ('invoice', 'sell', ?, ?, 1)").run(p, JSON.stringify({ currency: 'ZAR', issuedOn: on, lines })); db.exec('PRAGMA foreign_keys = ON'); };
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' }, seed, ...spec });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status, W = []; let n = 0;
  const put = (cap, payload) => { n += 1; W.push({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: cap, payload, transcript: 'as said' } }, { method: 'POST', path: `/actions/${n}/confirm`, role: 'owner', body: {} }); };
  const person = (name, roles, contact) => put('party.create', { kind: 'organisation', name, roles, contact });
  person('Dube Interiors', ['customer'], {}); person('Bon Hotel', ['customer'], { address: '1 Marine Drive' }); person('Builders Warehouse', ['supplier'], {}); person('Floornet', ['supplier'], {}); person('Sipho Ndlela', ['customer'], { address: 'Unit 4, Zimbali Golf Estate, Ballito' }); person('Timber City', ['supplier'], {});
  put('item.create', { sku: 'OAK', name: 'Vinyl plank oak', unit: 'm2' }); put('item.create', { sku: 'GRY', name: 'Vinyl sheet grey', unit: 'm2' }); put('location.create', { name: 'Store', kind: 'warehouse' });
  put('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 100000, receivedOn: '2025-01-05', unitCostMinor: 20000 }); put('stock.receive', { itemId: 2, locationId: 1, quantityMilli: 50000, receivedOn: '2025-01-05', unitCostMinor: 5000 });
  const D = {}; drafts.forEach((d, i) => { D[i] = 3 + i; put('invoice.issue', { draftId: i + 1, expectedVersion: 1, stock: 'none' }); });
  const out = (documentId, lineNo, itemId, q, on) => put('stock.issue', { itemId, locationId: 1, quantityMilli: q, issuedOn: on, reason: 'sale', documentId, lineNo });
  out(D[0], 1, 1, 10000, '2025-08-11'); out(D[1], 1, 1, 20000, '2026-08-13'); out(D[1], 2, 2, 5000, '2026-08-13'); out(D[2], 1, 1, 10000, '2026-09-02');
  put('payment.record', { partyId: 2, amountMinor: 345000, currency: 'ZAR', occurredOn: '2026-08-20', allocate: 'oldest_first' });
  const spent = (supplierId, on, cents, what, category = 'materials') => put('expense.record', { supplierId, incurredOn: on, method: 'card', category, currency: 'ZAR', amountsIncludeTax: true, lines: [{ description: what, amountMinor: cents, taxBp: 1500 }], amountPaidMinor: cents, taxInvoiceHeld: false });
  spent(4, '2026-10-02', 23000, 'Drill bits'); spent(4, '2026-09-15', 99900, 'Ladder'); spent(4, '2026-10-01', 5000, 'Twice');
  put('supplier_invoice.record', { supplierId: 4, invoicedOn: '2026-10-01', currency: 'ZAR', supplierInvoiceNumber: 'BW-1', category: 'materials', taxInvoiceHeld: true, lines: [{ description: 'Cement', quantityMilli: 1000, unit: null, unitPriceMinor: 100000, taxBp: 1500 }] });
  for (const on of ['2026-01-10', '2026-02-09', '2026-03-11', '2026-04-10']) spent(7, on, 40000, 'Planks');
  const all = await run({ before: W.slice(0, -1), ...W[W.length - 1] }); check(status(all) === 200, `the world is built (${status(all)} ${JSON.stringify(body(all)).slice(0, 200)})`);



  // ---- asked in words, answered by the engine: the model only names the read and the words ----
  const quick = (capability, args) => ({ match: /You turn one sentence[\s\S]*ZQ-A/, reply: () => JSON.stringify({ capability, arguments: args }) });
  const talk = (steps, seen) => ({ match: /You are the voice of a small[\s\S]*ZQ-A/, reply: (input) => { if (seen) seen.push(input); const k = input.messages.filter((m) => m.role === 'assistant').length, s = steps[Math.min(k, steps.length - 1)], last = [...input.messages].reverse().find((m) => m.role === 'user' && /^Tool result/.test(m.content)); return typeof s === 'function' ? s(last ? last.content : '') : s; } });
  const put2 = []; const told = { match: /You put a business system's answer into plain words/, reply: (input) => { put2.push(JSON.stringify(input)); return 'Here it is.'; } };
  const tool = (id, args) => JSON.stringify({ tool: id, arguments: args || {} }), words = (t) => JSON.stringify({ answer: t });
  const ask = async (text, ai, o = {}) => { const r = await run({ ...(o.seed ? { seed: o.seed } : {}), before: o.before || W, ai: [told, ...ai], method: 'POST', path: '/engine/ask', role: o.role || 'owner', body: { text: `${text} ZQ-A`, ...(o.history ? { history: o.history } : {}), ...(o.body || {}) } }); return { http: status(r), ...body(r), wrote: r.writes || {} }; };

  let r = await ask('How much did we spend at Builders this month?', [quick('reports.spend', { supplier: 'Builders', period: 'this_month' })]);
  check(r.layer === 'quick' && r.result && r.result.totalMinor === 143000 && r.result.rows.length === 1 && r.result.rows[0].billsMinor === 115000 && r.result.rows[0].expensesMinor === 28000 && r.result.from === '2026-10-01' && r.result.supplier === 'Builders Warehouse', `what was spent at Builders this month is the bill and the slips together, and not last month's ladder (${JSON.stringify(r).slice(0, 400)})`);
  const voided = [...W, { method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: 'expense.void', payload: { expenseId: (r.result.rows[0].records.find((x) => x.totalMinor === 5000) || { ref: {} }).ref.id, reason: 'Twice', voidedOn: '2026-10-02' }, transcript: 'x' } }, { method: 'POST', path: `/actions/${n + 1}/confirm`, role: 'owner', body: {} }];
  r = await ask('How much did we spend at Builders this month?', [quick('reports.spend', { supplier: 'Builders', period: 'this_month' })], { before: voided });
  check(r.result && r.result.totalMinor === 138000, `a voided slip was not spent (${r.result && r.result.totalMinor})`);
  r = await ask('Where did our money go this year?', [quick('reports.spend', { period: 'this_year' })]);
  check(r.result && r.result.rows.map((x) => x.supplierName).join() === 'Builders Warehouse,Timber City' && r.result.rows[1].totalMinor === 160000 && r.result.rows[1].lastOn === '2026-04-10', 'with no shop named it is every supplier, biggest first');
  r = await ask('How much did we spend at Builders?', [quick('reports.spend', { supplier: 'Builders' })], { role: 'installer' });
  check(!r.result, 'field staff are not told what was spent');

  // ---- the statement ----
  r = await ask('Generate a statement for Dube', [quick('party.statement', { customer: 'Dube' })]);
  const st = r.result || {}, kinds = (st.lines || []).map((l) => l.what).join();
  check(st.customer === 'Dube Interiors' && st.from === '2026-08-01' && st.openingMinor === 379500 && kinds === 'invoice,payment' && st.lines[0].balanceMinor === st.openingMinor + st.lines[0].chargeMinor && st.closingMinor === st.lines[1].balanceMinor, `a statement brings forward what was owed before and carries the balance line by line (${JSON.stringify(st).slice(0, 500)})`);
  const owed = await ask('What does Dube owe us?', [quick('receivables.query', { customer: 'Dube' })]);
  check(put2.some((x) => x.includes('R9,545')) && !put2.some((x) => /Minor/.test(x)), 'the words of a quick answer are written from rand, never from cents');
  check(owed.layer === 'quick' && owed.result && owed.result.totalMinor === st.closingMinor && st.closingMinor === 379500 + 920000 - 345000, `and closes on exactly what the ledger says they owe (${JSON.stringify(owed).slice(0,300)} against ${st.closingMinor})`);
  const over = [...W, { method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: 'payment.record', payload: { partyId: 6, amountMinor: 50000, currency: 'ZAR', occurredOn: '2026-10-01', allocate: 'oldest_first' }, transcript: 'x' } }, { method: 'POST', path: `/actions/${n + 1}/confirm`, role: 'owner', body: {} }];
  r = await ask('Generate a statement for Sipho', [quick('party.statement', { customer: 'Sipho' })], { before: over });
  check(r.result && r.result.closingMinor === -50000, `money paid ahead is in their favour (${r.result && r.result.closingMinor})`);


  r = await ask('Generate a statement for Builders', [quick('party.statement', { customer: 'Builders' }), talk([words('Builders Warehouse is a supplier, so there is no statement to give them.')])]);
  check(r.layer === 'conversation' && /supplier/.test(r.reply.text), `a quick lookup that finds no such customer goes on to the conversation instead of stopping (${JSON.stringify(r).slice(0, 200)})`);

  r = await ask('Dube paid R500', [quick('payment.record', { customer: 'Dube', amountCents: 50000 })]);
  check(r.status === 'held', `and a payment said with the short name is held for the right customer (${JSON.stringify(r).slice(0, 160)})`);
  const two = [...W, { method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: 'party.create', payload: { kind: 'person', name: 'Thabo Dube', roles: ['customer'], contact: {} }, transcript: 'x' } }, { method: 'POST', path: `/actions/${n + 1}/confirm`, role: 'owner', body: {} }];
  r = await ask('What does Dube owe us?', [quick('receivables.query', { customer: 'Dube' })], { before: two });
  check(r.result && r.result.totalMinor === undefined && (r.result.parties || []).length === 2 && /^Which one do you mean: .*Dube.* or .*Dube/.test(r.told.text), `with two Dubes it asks which, and never picks one (${JSON.stringify(r).slice(0, 220)})`);

  // ---- somebody half remembered ----
  r = await ask("What was the customer in the golf estate's name again?", [quick('records.find', { words: 'golf estate' })]);
  check(r.layer === 'quick' && r.result && r.result.records.length === 1 && r.result.records[0].title === 'Sipho Ndlela' && /Golf Estate/.test(r.result.records[0].where), `a customer is found by where they live, and the address says why (${JSON.stringify(r.result).slice(0, 300)})`);
  r = await ask('What does Van der Merwe owe us?', [quick('records.find', { words: 'van der merwe' })]);
  check(r.result && r.result.records.length === 0, `a name nobody has finds nobody: "der" is not Builders (${JSON.stringify((r.result || {}).records).slice(0, 200)})`);
  r = await ask('Who is the lady with the blue house?', [quick('records.find', { words: 'lady house' })]);
  check(r.result && !r.result.records.some((x) => x.ref.kind === 'party'), 'nor is a house a Warehouse');
  r = await ask('Who was that customer in the golf village?', [quick('records.find', { words: 'golf village' })]);
  check(r.result && r.result.onlySomeWords === true && r.result.records.some((x) => x.title === 'Sipho Ndlela'), 'when nothing holds every word, what holds one of them is given and said to be only that');

  // ---- this year against last, by margin ----
  const seen = [];
  r = await ask("Compare this year's vinyl sales to last year and list by top margin sellers", [talk([tool('reports.product_sales', { product: 'vinyl', period: 'this_year', compare: 'year_before', sort: 'margin' }), (t) => words(`Vinyl is up. ${/"salesChangePercent":(-?[\d.]+)/.exec(t.slice(t.lastIndexOf('"salesChange"')))[1]} percent.`)], seen)]);
  const v = ((r.reads || [])[0] || {}).result || {};
  check(r.layer === 'conversation' && v.rows && v.rows.map((x) => x.name).join() === 'Vinyl plank oak,Vinyl sheet grey,Vinyl plank,Vinyl offcuts', `vinyl is everything called vinyl, the biggest earner first, those with no known cost last (${JSON.stringify((v.rows || []).map((x) => [x.name, x.marginMinor]))})`);
  check(v.rows && v.rows[0].netMinor === 1050000 && v.rows[0].marginMinor === 450000 && v.rows[0].marginPercent === 42.9 && v.rows[0].before.netMinor === 300000 && v.rows[0].before.marginMinor === 100000 && v.rows[1].marginPercent === 75 && v.rows[1].before.netMinor === 0 && v.rows[1].salesChangePercent === null, `sales and margin for both years, before VAT (${JSON.stringify((v.rows || [])[0])})`);
  check(v.compared && v.compared.to === '2025-10-03' && v.rows[0].before.quantityMilli === 10000, 'last year stops at the same day, so December does not flatter it');
  check(v.rows && v.rows[2].marginMinor === null && v.rows[2].ref === null && v.rows[3].ref === null && v.total.costNotKnownMinor === 105000 && v.notes.some((x) => /cost is not known/.test(x)), 'what was sold with no stock behind it is in the sales and left out of the margin, and that is said');
  check(r.reply && /percent/.test(r.reply.text) && !/reading them|tool/i.test(r.reply.text), `and the words come back (${JSON.stringify(r.reply)})`);
  r = await ask('How are vinyls doing?', [quick('reports.product_sales', { product: 'vinyls' })]); check(r.result && r.result.rows.length === 4, 'one or many is the same product');
  r = await ask('Which vinyl has the best margin?', [quick('reports.product_sales', { product: 'vinyl', sort: 'margin_percent' })]); check(r.result && r.result.rows[0].name === 'Vinyl sheet grey', 'ranked by percent, the small one with the better margin comes first');
  const blind = (db) => { seed(db); db.exec("CREATE TABLE IF NOT EXISTS role_capability_overrides (role TEXT NOT NULL, capability TEXT NOT NULL, granted INTEGER NOT NULL, updated_by TEXT, updated_at TEXT, PRIMARY KEY (role, capability))"); for (const c of ['can_know_material_prices']) db.prepare("INSERT INTO role_capability_overrides (role, capability, granted) VALUES ('sales', ?, 0)").run(c); db.prepare("INSERT INTO role_capability_overrides (role, capability, granted) VALUES ('sales', 'can_know_debtors', 1)").run(); };
  r = await ask('What are our top sellers?', [quick('reports.product_sales', { sort: 'margin' })], { role: 'sales', seed: blind });
  check(r.result && r.result.rows.length > 1 && r.result.rows.every((x) => x.marginMinor === null && x.marginPercent === null) && r.result.sortedBy === 'sales' && r.result.total.marginMinor === null, `somebody who may see sales and not costs is given no margin, and no order that would give it away (${JSON.stringify(r).slice(0, 200)})`);

  // ---- why, and never a made-up reason ----
  const why = async (before) => { const x = await ask('Why did we stop buying from Timber City?', [talk([tool('party.story', { who: 'Timber City' }), words('No reason was written down.')], seen)], { before }); return ((x.reads || [])[0] || {}).result || {}; };
  let tale = await why(W);
  check(tale.boughtFromThem && tale.boughtFromThem.latest.every((x) => x.totalMinor === 40000), `a slip counts as what was paid, to the cent (${JSON.stringify((tale.boughtFromThem || {}).latest)})`);
  check(tale.boughtFromThem && tale.boughtFromThem.lastOn === '2026-04-10' && tale.boughtFromThem.count === 4 && tale.boughtFromThem.usualDaysBetween === 30 && tale.boughtFromThem.goneQuiet === true && tale.boughtFromThem.byYear[0].totalMinor === 160000, `when it stopped and how it used to go (${JSON.stringify(tale.boughtFromThem).slice(0, 300)})`);
  check(tale.writtenDown && tale.writtenDown.notes.length === 0 && /no reason is on record/.test(tale.says[0]), 'and with nothing written down it says that no reason is on record');
  const noted = [...W, { method: 'POST', path: '/engine/memory', role: 'owner', body: { text: 'Timber always delivers late, we are done with them', kind: 'decision' } }];
  tale = await why(noted);
  check(tale.writtenDown && tale.writtenDown.notes.length === 1 && /always delivers late/.test(tale.writtenDown.notes[0].text), `a note that only uses their short name is still found (${JSON.stringify(tale.writtenDown)})`);
  const both = [...W, { method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: 'party.create', payload: { kind: 'organisation', name: 'Patel Builders', roles: ['customer'], contact: {} }, transcript: 'x' } }, { method: 'POST', path: `/actions/${n + 1}/confirm`, role: 'owner', body: {} }];
  const which = async (text) => { const x = await ask(text, [talk([tool('party.story', { who: 'Builders' }), words('Looked.')]), quick('party.story', { who: 'Builders' })], { before: both }); return ((x.reads || [])[0] || {}).result || x.result || {}; };
  check((await which('Why did we stop buying from Builders?')).name === 'Builders Warehouse' && (await which('Why did we stop invoicing Builders? They were a good customer')).name === 'Patel Builders' && ((await which('What happened with Builders?')).parties || []).length === 2, 'a short name that fits a customer and a supplier: the sentence says which, and when it does not the person is asked');
  const system = seen.length ? seen[seen.length - 1].messages[0].content : '';
  check(/Today is 2026-10-03/.test(system) && /never as the cause/.test(system), 'the conversation is told what day it is, and that what happened around then is not a cause');

  // ---- a reminder to a customer is not a to-do, and nothing waits for approval unless it does (Pierre on his phone, 2026-12-24) ----
  const added = (x, t) => (((x.wrote || {})[t] || {}).added || []).length;
  const duId = (((await ask('What does Dube owe us?', [quick('receivables.query', { customer: 'Dube' })])).result || {}).party || {}).id, invId = ((((await ask('What does Dube owe us?', [quick('receivables.query', { customer: 'Dube' })])).result || {}).documents || []).find((d) => d.outstandingMinor > 0) || { ref: {} }).ref.id;
  const invoicePage = { body: { scope: { kind: 'invoice', id: invId } } };
  r = await ask('lets send him a reminder', [talk([tool('reminder.add', { items: [{ what: 'send him a reminder' }] }), tool('payment.reminder', {}), words("I've sent him a reminder."), words('The reminder to Dube is ready to check and send.')])], invoicePage);
  const letter = ((r.reads || []).find((x) => x.capability === 'payment.reminder') || {}).result || {};
  check(r.layer === 'conversation' && added(r, 'eng_reminder') === 0 && letter.measure === 'payment_reminder' && letter.record === `document/${invId}` && new RegExp(`Hi ${letter.name}`).test(letter.message) && /friendly reminder that R[\d,]+/.test(letter.message) && !/Minor|undefined|null/.test(letter.message), `"send him a reminder" on an invoice writes to the customer and puts nothing on the person's own list (${JSON.stringify([added(r, 'eng_reminder'), letter])})`);
  check('email' in letter && /^Reminder: invoice #\d+/.test(letter.subject ?? ''), `a mail of it has an address when there is one, and says what it is about (${JSON.stringify([letter.email, letter.subject])})`);
  check(r.reply && r.reply.text === 'The reminder to Dube is ready to check and send.' && (r.held || []).length === 0, `and it is never said to be sent (${JSON.stringify(r.reply)})`);
  check(Object.keys(r.wrote).filter((t) => added(r, t) > 0).every((t) => ['captures', 'eng_interpretation', 'eng_observation'].includes(t)), 'writing the message records nothing');
  r = await ask('Send Dube a payment reminder', [quick('payment.reminder', { customer: 'Dube' })]);
  check(r.result && r.result.ref.id === duId && r.result.totalMinor > 0, `it can be asked for by name, from anywhere (${JSON.stringify(r.result).slice(0, 200)})`);
  r = await ask('Send Timber City a payment reminder', [quick('payment.reminder', { customer: 'Timber City' }), talk([words('Timber City is a supplier.')])]);
  check(!r.result, 'nobody who owes nothing is written to');
  r = await ask('Send a payment reminder for this', [talk([tool('payment.reminder', {}), words('That one is paid.')]), quick('payment.reminder', {})], { body: { scope: { kind: 'invoice', id: 3 } } });
  check((r.reads || []).length === 0 && !r.result && r.reply && r.reply.text === 'That one is paid.', `nor about an invoice that is paid (${JSON.stringify(r).slice(0, 200)})`);
  r = await ask('Remind me to send Dube a reminder', [quick('reminder.add', { items: [{ what: 'send Dube a reminder' }] })]);
  check(r.http === 200 && r.result && r.result.measure === 'reminders_added', `"remind me" is still a to-do (${JSON.stringify(r).slice(0, 200)})`);
  r = await ask('we need to order trims for this', [talk([tool('reminder.add', { items: [{ what: 'order trims' }] }), words('That is on your list, waiting for your approval.'), words('That is on your list now.')])], invoicePage);
  check(added(r, 'eng_reminder') === 1 && r.reply && r.reply.text === 'That is on your list now.', `a to-do is kept at once, so it is never said to wait for approval (${JSON.stringify(r.reply)})`);
  r = await ask('we need to order trims for this', [talk([tool('reminder.add', { items: [{ what: 'order trims' }] }), words('It is waiting for your approval.')])], invoicePage);
  check(r.reply === null, 'said twice, the words are dropped: the figures stand alone');

  // ---- "can we open the full debtors page" (Pierre on his phone, 2026-12-24) ----
  const A2 = kit.bundle('engine/ask.ts', 'ask-open');
  check(!A2 || ['can we open the full debtors page', 'Open Dube', 'take me to the bank', "let's open invoice 4"].every((t) => A2.wayFor(t, [], { kind: 'invoice', id: 4 }) === 'quick'), 'asking for a page goes the short way, also from a page');
  r = await ask('can we open the full debtors page', [quick('page.open', { page: 'debtors' })], invoicePage);
  check(r.result && r.result.measure === 'open_page' && r.result.room === 'debtors' && r.result.title === 'Who owes you', `the debtors page is opened (${JSON.stringify(r).slice(0, 260)})`);
  r = await ask('Open Dube', [quick('page.open', { who: 'Dube' })]);
  check(r.result && r.result.ref && r.result.ref.kind === 'party' && r.result.ref.id === duId, `a customer by name (${JSON.stringify(r.result)})`);
  r = await ask('Open invoice 4', [quick('page.open', { paper: 'invoice', number: 4 })]);
  check(r.result && r.result.ref && r.result.ref.kind === 'document' && r.result.ref.id === 4 && /#4$/.test(r.result.title), `a paper by its number (${JSON.stringify(r.result)})`);
  r = await ask('Open invoice 987654', [quick('page.open', { paper: 'invoice', number: 987654 }), talk([words('There is no such invoice.')])]);
  check(!r.result, 'and nothing is opened for a number that is not there');
  r = await ask('Who owes us?', [quick('page.open', { page: 'debtors' }), talk([words('Dube does.')])]);
  check(!r.result && r.reply && r.reply.text === 'Dube does.', 'a question is answered, never sent off to a page');
  r = await ask('compare them, then open the debtors page', [talk([tool('page.open', { page: 'debtors' }), words('must not be needed')])]);
  check(r.reply && r.reply.text === 'Opening Who owes you.' && r.reads[0].result.room === 'debtors', 'inside a longer talk it opens at once');
  const X0 = kit.bundle('engine/explain.ts', 'explain-fit'), long = { total: 'R9,200', rows: Array.from({ length: 300 }, (_, k) => ({ name: `Customer ${k}`, items: [1, 2, 3] })) }, cut = X0.fitted(long, 2000);
  check(cut.length <= 2000 && JSON.parse(cut).rows[0].name === 'Customer 0' && /already cover all of it/.test(cut) && !/cut short/.test(cut) && X0.fitted({ a: 1 }, 50) === '{"a":1}', 'a long list is shown by its first entries and stays whole, so nobody is told there may be others behind the biggest');

  // ---- a figure is said in rand or not at all (real run 51444862930 said 920000 for R9 200) ----
  const X = kit.bundle('engine/explain.ts', 'explain'), owes = { totalMinor: 920000, on: '2026-04-07', quantityMilli: 2500, documents: [{ number: 4, outstandingMinor: 920000 }] };
  check(X.grounded('Dube owes R9 200 on invoice 4, from 7 April 2026.', owes) && X.grounded('That is 2.5 m2.', owes), 'rand, a date said as people say it, and a quantity in its own unit are fine');
  check(!X.grounded('Dube owes 920000 ZAR.', owes) && !X.grounded('Dube owes 920,000.', owes) && !X.grounded('That is 2500 m2.', owes), 'the cents an amount is kept in are never a figure to say, nor thousandths');
  const shown = JSON.stringify(X.readable({ ...owes, creditMinor: -5050, marginPercent: 42.9 }));
  check(shown.includes('"total":"R9,200"') && shown.includes('"credit":"-R50.50"') && shown.includes('"quantity":2.5') && shown.includes('42.9') && !/Minor|Milli|920000/.test(shown), `and a model is never shown them (${shown})`);
  seen.length = 0; let tries = 0;
  r = await ask('And who else owes us?', [talk([tool('reports.aged_receivables'), () => { tries += 1; return words(tries === 1 ? 'They owe R123 456 789.' : 'Dube owes the most.'); }, () => words('Dube owes the most.')], seen)], { history: said });
  check(r.reply && r.reply.text === 'Dube owes the most.', `words with a figure nobody gave are asked for once more, not just dropped (${JSON.stringify(r.reply)})`);

  // ---- what is refused stays refused, and the thread is carried ----
  r = await ask('Record R500 from Nobody', [quick('payment.record', { customer: 'Nobody', amountCents: 50000 }), talk([words('This must not be said.')])]);
  check(r.layer === 'quick' && r.http !== 200 && !/must not/.test(JSON.stringify(r)), `a change that was refused is not tried again another way (${JSON.stringify(r).slice(0, 160)})`);
  seen.length = 0;
  r = await ask('And last month?', [talk([tool('reports.spend', { supplier: 'Builders', period: 'last_month' }), words('R999 there last month.')], seen)], { history: [{ role: 'person', text: 'How much did we spend at Builders this month?' }, { role: 'office', text: 'R1 430 at Builders Warehouse.' }] });
  check(r.layer === 'conversation' && r.reads[0].result.totalMinor === 99900 && seen[0].messages[1].content.includes('spend at Builders this month') && r.reply.text === 'R999 there last month.', `a follow-up is read with what was just said (${JSON.stringify([r.reads[0].result.totalMinor, seen[0] && seen[0].messages[1]])})`);
  check((await ask('hello', [], { body: { history: 'x' } })).http === 422 && (await ask('hello', [], { body: { scope: { kind: 'spaceship', id: 1 } } })).http === 422, 'a history or a page that is not one is refused');
  check(Object.keys(r.wrote).filter((t) => ((r.wrote[t] || {}).added || []).length > 0).every((t) => ['captures', 'eng_interpretation', 'eng_observation'].includes(t)), 'asking records no business fact');

  // ---- names as they are heard (names.ts; Pierre, 2026-12-24: "Pierre's plumbing is a challenge on voice") ----
  const N = eng.names, book = ["Pierre's Plumbing", 'Sipho Ndlela', 'Bon Hotel', 'Andre Botha', 'Juandre Lotriet', 'Builders Warehouse', 'Builders Merchant', 'Naidoo Interiors', 'Dhabi Trading', 'P4 Tiles'].map((name, id) => ({ id, name }));
  const sure = (t) => N.near(t, book).sure.map((p) => p.name).join(), maybe = (t) => N.near(t, book).maybe.map((p) => p.name).join();
  for (const t of ['Pierce plumbing', 'pierres plumbing', 'Pierre plumbing', 'peers plumbing', 'a plumbing store', 'the plumbing company']) check(sure(t) === "Pierre's Plumbing", `heard as "${t}": Pierre's Plumbing (${sure(t)})`);
  for (const [t, is] of [['Sipo', 'Sipho Ndlela'], ['Sepo', 'Sipho Ndlela'], ['Bonn hotel', 'Bon Hotel'], ['Naidu', 'Naidoo Interiors'], ['Andre', 'Andre Botha']]) check(sure(t) === is, `heard as "${t}": ${is} (${sure(t)})`);
  check(['Dube', 'Khumalo', 'P5 tiles', '', 'the shop'].every((t) => sure(t) === ''), 'a name that is only a little like one is nobody, and so is a name with another number in it');
  check(sure('Builders') === 'Builders Warehouse,Builders Merchant' && sure('peace plumbing') === '' && maybe('peace plumbing') === "Pierre's Plumbing" && maybe('Dube') === '', 'two that fit are both named, and one telling word is only a maybe');
  person("Pierre's Plumbing", ['customer'], {});
  const found = await run({ before: W, method: 'GET', path: '/engine/parties?name=plumbing', role: 'owner' }), plumbId = (((body(found).result || {}).parties || [])[0] || {}).id;
  const D0 = drafts.length, seedMore = (db) => { seed(db); db.exec('PRAGMA foreign_keys = OFF'); ['Tiles for the storeroom', 'Office blinds', 'Floor repair'].forEach((what) => db.prepare("INSERT INTO eng_draft (kind, direction, party_id, payload_json, version) VALUES ('invoice', 'sell', ?, ?, 1)").run(plumbId, JSON.stringify({ currency: 'ZAR', issuedOn: '2026-09-10', dueOn: null, lines: [line(what, 1000, 100000)] }))); db.exec('PRAGMA foreign_keys = ON'); };
  for (const k of [1, 2, 3]) put('invoice.issue', { draftId: D0 + k, expectedVersion: 1 });
  const more = { seed: seedMore };
  r = await ask('open Pierce plumbing', [quick('page.open', { who: 'Pierce plumbing' })], more);
  check(r.layer === 'quick' && r.result && r.result.title === "Pierre's Plumbing" && r.result.ref.id === plumbId, `his own words on his phone open the page (${JSON.stringify(r).slice(0, 200)})`);
  r = await ask('What does Pierce plumbing owe us?', [quick('receivables.query', { customer: 'Pierce plumbing' })], more);
  check(r.result && r.told && r.told.text.startsWith('I took "Pierce plumbing" as Pierre\'s Plumbing.') && r.told.text.endsWith('Here it is.'), `a question is answered, and says first who it was taken to be (${JSON.stringify(r).slice(0, 200)})`);
  r = await ask('Pierce plumbing paid R500', [quick('payment.record', { customer: 'Pierce plumbing', amountCents: 50000 })], more);
  check(!r.actionId && /There is no customer called Pierce plumbing\. Did you mean Pierre's Plumbing\?/.test(r.message || ''), `money is never put against a name on its sound: it asks (${JSON.stringify(r).slice(0, 200)})`);
  r = await ask('yes', [talk([tool('payment.record', { customer: "Pierre's Plumbing", amountCents: 50000 }), words("The R500 from Pierre's Plumbing waits for your approval.")])], { ...more, history: [{ role: 'person', text: 'Pierce plumbing paid R500' }, { role: 'office', text: "There is no customer called Pierce plumbing. Did you mean Pierre's Plumbing?" }] });
  check(r.layer === 'conversation' && (r.held || []).length === 1, `and "yes" makes the card, still to be approved (${JSON.stringify(r).slice(0, 260)})`);
  r = await ask('Remember that Pierce plumbing wants grey', [quick('memory.note', { text: 'wants grey', about: 'Pierce plumbing' }), talk([words('Did you mean them?')])], more);
  check(!(r.result && r.result.nameTakenAs), 'nor is a note kept against a name on its sound');
  r = await ask('show me invoices made out to a plumbing store', [quick('records.find', { words: 'plumbing store' })], more);
  check(r.result && r.result.everythingOf === "Pierre's Plumbing" && r.result.records.length === 3 && r.result.records.every((x) => /^Invoice/.test(x.title)), `all three of their invoices, not only the one with "storeroom" on a line (${JSON.stringify(r).slice(0, 260)})`);
  r = await ask('Who is in the golf estate?', [quick('records.find', { words: 'golf' })], more);
  check(r.result && /never say these are the only ones/.test(r.result.note || ''), `a search by words says it is only what holds them (${JSON.stringify(r).slice(0, 160)})`);
});

if (require.main === module) kit.standalone(module.exports);
