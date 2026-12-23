// FINDING ANY RECORD (branch engine-phase1; docs/decisions/finding.md). TEST of the engine on the test harness through the real routes. Pinned: one record of every kind is found by kind, by its words, by its number and by its amount, WHATEVER its
// state (paid, voided, received, won, resolved, cancelled); pages do not repeat or skip; nobody gets a row for a record they could not open. And the standing check: a kind of record that the engine writes and nobody can reach fails here.
const fs = require('fs'), path = require('path');
const kit = require('./engine-kit.js');

module.exports = kit.guard('finder', async ({ check }) => {
  const eng = kit.loadEngine();
  if (!eng || !eng.finder) { check(false, 'the engine exposes the finder'); return; }
  const AV = [...kit.ALL_CAPABILITIES, 'inbox.find', 'jobs.find', 'parties.find', 'party.create', 'item.create', 'location.create', 'job.create', 'job.cancel', 'purchase_order.create', 'goods.receive', 'supplier_invoice.record', 'supplier_payment.record', 'supplier_invoice.void', 'expense.record', 'expense.void', 'lead.create', 'lead.lose', 'case.open', 'case.resolve', 'asset.register', 'asset.create', 'asset.retire', 'invoice.issue', 'quotation.create', 'records.find'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const propose = (capability, payload, role = 'owner') => ({ method: 'POST', path: '/engine/proposals', role, body: { capability, payload, transcript: 'as said' } });
  const confirm = (id, role = 'owner') => ({ method: 'POST', path: `/actions/${id}/confirm`, role, body: {} });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status, day = '2026-10-03';
  const W = []; let n = 0;
  const seed = async (cap, payload) => { const p = propose(cap, payload); const r = await run({ before: [...W, p], ...confirm(n + 1) }); check(status(r) === 200, `control: ${cap} (${status(r)} ${JSON.stringify(body(r)).slice(0, 200)})`); if (status(r) === 200) { n += 1; W.push(p, confirm(n)); } return body(r); };
  const find = async (q, role = 'owner') => { const r = await run({ before: W, method: 'GET', path: `/engine/find?${new URLSearchParams(q)}`, role }); return status(r) === 200 ? (body(r).result || {}) : { status: status(r), records: [] }; };
  const titles = (f) => (f.records || []).map((x) => `${x.title}|${x.status}`);

  await seed('party.create', { kind: 'organisation', name: 'Floornet', roles: ['supplier'], contact: { phone: '0355501234' } });
  const S = 2;
  await seed('item.create', { sku: 'LAM', name: 'Oak laminate', unit: 'Box' });
  await seed('location.create', { name: 'Store', kind: 'warehouse' });
  await seed('job.create', { partyId: 1, description: 'Kitchen floor' });
  await seed('job.cancel', { jobId: 1, reason: 'Called off' });
  await seed('purchase_order.create', { supplierId: S, orderedOn: day, currency: 'ZAR', lines: [{ description: 'Oak laminate', quantityMilli: 10000, unit: 'Box', unitPriceMinor: 48000, taxBp: 1500 }] });
  const O = (await find({ kind: 'orders' })).records[0];
  check(O && O.status === 'Nothing arrived yet' && O.amountMinor === 552000 && O.who === 'Floornet', `an order is listed (${JSON.stringify(O)})`);
  await seed('goods.receive', { orderId: O.ref.id, receivedOn: day, lines: [{ lineNo: 1, quantityMilli: 10000 }] });
  check(titles(await find({ kind: 'orders' }))[0].endsWith('|All arrived') && (await find({ kind: 'orders', open: 1 })).records.length === 0 && (await find({ kind: 'deliveries' })).records.length === 1, 'and stays listed once everything arrived, beside its delivery');
  await seed('supplier_invoice.record', { supplierId: S, invoicedOn: day, currency: 'ZAR', supplierInvoiceNumber: 'FN-7731', category: 'materials', taxInvoiceHeld: true, lines: [{ description: 'Underlay rolls', quantityMilli: 1000, unit: null, unitPriceMinor: 30000, taxBp: 1500 }] });
  const B = (await find({ kind: 'bills' })).records[0];
  check(B && B.status === 'To pay' && (await find({ kind: 'bills' })).openMinor === 34500, `a bill, and what is owed in all (${JSON.stringify(B)})`);
  for (const [text, why] of [['floornet', 'its supplier'], ['fn-7731', "the supplier's own number"], ['underlay', 'a word on a line'], ['345', 'its amount'], ['R345.00', 'its exact amount'], ['0355501234', "the supplier's phone"], ['bill floornet', 'its kind and supplier'], [day, 'its date']]) {
    const f = await find({ text }); const has = f.records.some((x) => x.ref.id === B.ref.id && x.ref.kind === 'document');
    check(why === "the supplier's phone" ? f.records.some((x) => x.ref.kind === 'party' && x.ref.id === S) : has, `a bill is found by ${why} (${text}: ${titles(f).join('; ')})`);
  }
  check((await find({ text: '346' })).records.length === 0 && (await find({ text: 'floornet zebra' })).records.length === 0, 'every word has to fit');
  check((await find({ text: '#1', kind: 'bills' })).records.length <= 1 && (await find({ text: '#99999' })).records.length === 0, 'a number is only a number');
  await seed('supplier_payment.record', { supplierId: S, amountMinor: 34500, currency: 'ZAR', paidOn: day, method: 'eft', allocations: [{ billId: B.ref.id, amountMinor: 34500 }] });
  const paid = (await find({ kind: 'bills' })).records[0];
  check(paid.status === 'Paid' && (await find({ kind: 'bills', open: 1 })).records.length === 0, 'a PAID bill stays in the list, and only leaves the list of what is owed');
  check((await find({ kind: 'payments', text: 'floornet' })).records.some((x) => x.title.startsWith('Payment made')), 'the payment itself is listed');
  await seed('expense.record', { supplierId: S, incurredOn: day, method: 'cash', category: 'fuel', currency: 'ZAR', amountsIncludeTax: true, lines: [{ description: 'Diesel', amountMinor: 5000, taxBp: 0 }], amountPaidMinor: 5000, taxInvoiceHeld: false });
  const X = (await find({ kind: 'expenses' })).records[0];
  check(X && /^Expense #\d+$/.test(X.title), `an expense carries its number (${JSON.stringify(X)})`);
  check((await find({ text: 'fuel' })).records.some((x) => x.ref.id === X.ref.id && x.title === X.title), 'and is found by what was only said when it was recorded');
  await seed('expense.void', { expenseId: X.ref.id, reason: 'Twice', voidedOn: day });
  check((await find({ kind: 'expenses' })).records[0].status === 'Voided' && (await find({ text: 'diesel' })).records.length >= 1, 'and stays listed when it is voided');
  check((await find({ kind: 'jobs' })).records[0].status === 'Cancelled' && (await find({ text: 'kitchen' })).records[0].ref.kind === 'job', 'a cancelled job is listed');
  check((await find({ text: 'oak' })).records[0].ref.kind === 'item', 'a stock item comes before the papers that mention it');
  await seed('lead.create', { name: 'Thandi', phone: '0820001111' }); await seed('lead.lose', { leadId: 1, reason: 'Too dear' });
  check(titles(await find({ kind: 'leads' }))[0] === 'Thandi|Lead lost', `a lost lead is listed (${titles(await find({ kind: 'leads' }))})`);
  await seed('case.open', { partyId: 1, description: 'Squeaky plank' }); await seed('case.resolve', { caseId: 1, resolution: 'Refixed' });
  await seed('asset.register', { name: 'White bakkie', kind: 'vehicle', since: day }); await seed('asset.retire', { assetId: 1, reason: 'Sold' });
  check(titles(await find({ text: 'squeaky' }))[0] === 'Squeaky plank|Resolved service case' && titles(await find({ text: 'bakkie' }))[0] === 'White bakkie|Retired', 'so are a resolved service case and a retired vehicle');
  const people = await find({ kind: 'people' }); check(people.records.length >= 2 && people.records.some((p) => p.status === 'Supplier'), 'people are listed with what they are');

  // ---- one customer or supplier: everything of theirs, and nothing of anyone else's ----
  const theirs = await find({ party: S, limit: 100 }), whose = new Set(theirs.records.map((x) => x.who));
  check(['Order', 'Delivery', 'Bill', 'Payment made', 'Expense'].every((k) => theirs.records.some((x) => x.title.startsWith(k))) && whose.size === 1 && whose.has('Floornet'), `a supplier's page has their orders, deliveries, bills, expenses and payments (${titles(theirs).join('; ')})`);
  const hers = await find({ party: 1, limit: 100 });
  check(hers.records.some((x) => x.ref.kind === 'job') && hers.records.some((x) => x.ref.kind === 'case') && !hers.records.some((x) => x.who === 'Floornet' || ['item', 'asset', 'party', 'paper'].includes(x.ref.kind)), `a customer's page has their jobs and service cases too (${titles(hers).join('; ')})`);
  check((await find({ party: 1, kind: 'bills' })).openMinor === 0 && (await find({ party: 1, kind: 'invoices' })).openMinor > 0 && (await find({ party: S, kind: 'invoices' })).openMinor === 0 && (await find({ party: S, kind: 'payments' })).records.every((x) => x.who === 'Floornet'), 'what is owed is worked out for that one alone');
  const suppliers = await find({ kind: 'people', role: 'supplier' }), customers = await find({ kind: 'people', role: 'customer' });
  check(suppliers.records.length > 0 && suppliers.records.every((x) => x.status.includes('Supplier')) && customers.records.length > 0 && customers.records.every((x) => x.status.includes('Customer')), 'customers and suppliers can be listed apart');

  // ---- messages ----
  W.push({ method: 'POST', path: '/engine/inbox', role: 'owner', body: { channel: 'whatsapp', fromName: 'Floornet', fromAddress: '0355501234', body: 'Your underlay is on the truck' } }, { method: 'POST', path: '/engine/inbox', role: 'owner', body: { channel: 'sms', fromName: 'Stranger', fromAddress: '0829998888', body: 'Do you do vinyl?' } });
  const said = await find({ text: 'truck' }), M = said.records.find((x) => x.ref.kind === 'message'), stranger = (await find({ text: 'vinyl', kind: 'messages' })).records[0];
  check(M && M.who === 'Floornet' && stranger && stranger.status === 'Message, nobody matched yet', `a message is found by what it says (${JSON.stringify([M, stranger])})`);
  check((await find({ party: S, kind: 'messages' })).records.length === 1 && (await find({ kind: 'messages' })).records.length === 2 && (await find({ kind: 'messages' }, 'installer')).records.length === 0, "it is among its sender's, and not shown to field staff");
  const at = async (p) => { const r = await run({ before: W, method: 'GET', path: p, role: 'owner' }); return body(r).result || {}; };
  check((await at(`/engine/inbox?id=${M.ref.id}`)).messages.length === 1 && (await at('/engine/jobs?id=1&status=any')).jobs[0].status === 'cancelled' && (await at('/engine/jobs?id=99&status=any')).jobs.length === 0 && (await at(`/engine/parties?id=${S}`)).parties[0].name === 'Floornet' && (await at(`/engine/parties?id=${S}`)).parties.length === 1, 'one message, one job and one supplier can each be asked for by their number, whatever their state');
  for (const [q, why] of [[{ party: 'x' }, 'a party that is no number'], [{ role: 'customer' }, 'a role without people'], [{ kind: 'people', role: 'king' }, 'a role that is not one']]) check((await find(q)).status === 422, `${why} is refused`);

  // ---- pages ----
  const whole = (await find({ limit: 100 })).records.map((x) => `${x.ref.kind}${x.ref.id}`), parts = [];
  for (let at = 0, more = true; more && at < 100; at += 2) { const f = await find({ limit: 2, offset: at }); parts.push(...f.records.map((x) => `${x.ref.kind}${x.ref.id}`)); more = f.more; }
  check((await find({ limit: whole.length })).more === false && (await find({ limit: whole.length - 1 })).more === true, 'and it knows when that is all');
  check(whole.length > 5 && JSON.stringify(parts) === JSON.stringify(whole), `page by page is the same list, nothing twice and nothing skipped (${parts.length} of ${whole.length})`);
  for (const [q, why] of [[{ kind: 'spaceships' }, 'a kind that is not one'], [{ kind: 'expenses', open: 1 }, 'open where nothing is open'], [{ limit: 1000 }, 'too many at once'], [{ offset: 'x' }, 'an offset that is no number']]) check((await find(q)).status === 422, `${why} is refused`);
  check((await find({ text: "'; DROP TABLE eng_event; --" })).records.length === 0 && (await find({ kind: 'bills' })).records.length === 1, 'what is typed is only ever looked for');

  // ---- who sees what: no row without a page ----
  for (const role of ['accountant', 'installer', 'sales']) {
    const f = await find({ limit: 100 }, role), all = await find({ limit: 100, text: 'floornet' }, role); let bad = 0;
    for (const x of [...(f.records || []), ...(all.records || [])]) if (['document', 'party', 'movement'].includes(x.ref.kind)) { const r = await run({ before: W, method: 'GET', path: `/engine/records/${x.ref.kind}/${x.ref.id}`, role }); if (status(r) !== 200) bad += 1; }
    check(bad === 0, `${role}: every row shown can be opened (${(f.records || []).length} rows, ${bad} dead)`);
  }
  check(!(await find({ limit: 100 }, 'installer')).records.some((x) => /^(Bill|Invoice|Expense|Payment)/.test(x.title)), 'field staff are given no money records');

  check(!/map\(\(\) => "\?"\)/.test(fs.readFileSync(path.join(__dirname, '..', 'worker/src/engine/inbox.ts'), 'utf8')), 'the inbox never sends one parameter per message: the database takes at most 100, and a business has more messages than that');

  // ---- THE STANDING CHECK: everything the engine writes can be reached ----
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), finder = src('worker/src/engine/finder.ts'), door = src('app/lib/features/records/record_door.dart'), page = src('app/lib/features/finding/find_page.dart');
  const kinds = [...new Set([...src('worker/src/engine/facts.ts').matchAll(/recordDocument\(tx, \{ kind: "([a-z_]+)"/g)].map((m) => m[1]))];
  check(kinds.length >= 7 && kinds.every((k) => new RegExp(`\\b${k}: "`).test(finder)), `every kind of document the engine writes has a name in the finder (${kinds.join(', ')})`);
  // a kind of fact is either found by the finder, or it is part of a record that is, and says which
  const PART_OF = { allocation: 'the payment and the invoice it pays', reversal: 'the record it reverses', location: 'the stock item (where it is)', stock_move: "the stock item's history", job_link: 'the job and the document', timeoff: 'Who is off' };
  const facts = (/type FactKind = ([^;]+);/.exec(src('worker/src/engine/integrity.ts')) || ['', ''])[1].match(/[a-z_]+/g) || [], found = new Set([...finder.matchAll(/(?:kind: |row\()"([a-z]+)"/g)].map((m) => m[1]));
  check(facts.length > 8 && facts.every((f) => found.has(f) || PART_OF[f]), `every kind of record can be found or belongs to one that can: a new kind fails here until it has a way in (${facts.filter((f) => !found.has(f) && !PART_OF[f]).join(', ') || 'all reached'})`);
  check([...found].every((k) => door.includes(`'${k}'`)), `every kind that is found has a page in the app (${[...found].join(', ')})`);
  check(eng.finder.FIND_KINDS.every((k) => page.includes(`('${k}', `)), 'every kind can be chosen on the Find page');

  // ---- the app: every page that exists can be got to from the live app's own start ----
  const lib = path.join(__dirname, '..', 'app', 'lib'), dart = {};
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.dart')) dart[path.relative(lib, p)] = fs.readFileSync(p, 'utf8'); } };
  walk(lib);
  const own = (text) => text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const pages = {}; for (const [file, text] of Object.entries(dart)) for (const m of own(text).matchAll(/class ([A-Z]\w*(?:Room|Page|Home|Shell|Panel)) extends State(?:less|ful)Widget/g)) pages[m[1]] = file;
  const starts = ['live_main.dart'], seen = new Set(starts);
  while (starts.length) {
    const file = starts.pop(), code = own(dart[file]);
    for (const m of code.matchAll(/import '([^']+\.dart)'([^;]*);/g)) { if (m[1].startsWith('package:')) continue; const to = path.normalize(path.join(path.dirname(file), m[1])); if (dart[to] && !seen.has(to)) { seen.add(to); starts.push(to); } }
  }
  // the pages of the EARLIER app (main.dart, what production runs today) and the component gallery: replaced by a room, never offered in the live app
  const EARLIER = ['EngineLiveHome', 'EngineShell', 'AssistantPanel', 'PendingRoom', 'InvoicesRoom', 'BillsRoom', 'ExpensesRoom', 'PartiesRoom', 'StockRoom', 'GalleryPage', 'EngineDemoHome', 'OfficeHome'];
  const lost = Object.keys(pages).filter((p) => !(seen.has(pages[p]) && [...seen].some((f) => new RegExp(`(?<!class |const |State<)\\b${p}\\(`).test(own(dart[f]).replace(new RegExp(`const ${p}\\(\\{`, 'g'), '')))) && !EARLIER.includes(p));
  check(Object.keys(pages).length > 25 && lost.length === 0, `every page in the app can be reached from its start, or is of the earlier app (${lost.join(', ') || `${Object.keys(pages).length} pages`})`);
  check(!own(dart['live_home.dart']).includes('EngineLiveHome'), 'the earlier app is not behind the rooms any more');
});

if (require.main === module) kit.standalone(module.exports);
