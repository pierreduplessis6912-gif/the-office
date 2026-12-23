// ONE BILL OVER SEVERAL JOBS, AND A PAGE ADDED AFTER APPROVAL (branch engine-phase1; docs/decisions/papers.md, sections 9 and 10). TEST of the engine on the test harness through the real routes (NOT staging; the model's answers are written here).
// Pinned: each line says its job and approval waits until all have; a line can be divided; each job carries exactly its part, the parts are never more than the bill, and the whole bill is counted once; a voided bill leaves every job; a page added
// later is kept with the paper and changes no figure.
const kit = require('./engine-kit.js');

module.exports = kit.guard('paper jobs', async ({ check }) => {
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'job.create', 'job.link', 'jobs.find', 'supplier_invoice.record', 'supplier_invoice.void', 'expense.record', 'expense.void', 'paper.record', 'papers.find', 'reports.job_profit'];
  const seedAll = kit.seedReceivables(AV);
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: seedAll, ...spec });
  const propose = (capability, payload, role = 'owner') => ({ method: 'POST', path: '/engine/proposals', role, body: { capability, payload, transcript: 'as said' } });
  const confirm = (id, role = 'owner') => ({ method: 'POST', path: `/actions/${id}/confirm`, role, body: {} });
  const get = (path, role = 'owner') => ({ method: 'GET', path, role });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status;
  const added = (r, t) => (((r.writes || {})[t] || {}).added || []);
  const why = (r) => `${status(r)} ${JSON.stringify(body(r)).slice(0, 300)} ${r.threw || ''}`;
  const cardOf = (r) => ((body(r).pending || [])[0] || {}).card || { lines: [] };
  const value = (c, label) => (c.lines.find((l) => l.label === label) || {}).value, all = (c, label) => c.lines.filter((l) => l.label === label).map((l) => l.value), show = (c) => JSON.stringify(c.lines.map((l) => [l.label, l.value]));
  const edit = (id, seen, changes, role = 'owner') => ({ method: 'POST', path: `/actions/${id}/edit-field`, role, body: { seen, changes: Object.entries(changes).map(([path, v]) => ({ path, value: v })) } });
  const today = '2026-10-03', page = { name: 'p.jpg', type: 'image/jpeg', text: 'JPEG' };
  const model = (read) => [{ match: /business paper photographed/, raw: true, reply: { choices: [{ message: { content: JSON.stringify(read) } }] } }];
  const send = (extra = {}, role = 'owner') => ({ method: 'POST', path: '/engine/capture/paper', role, form: { page1: page, ...extra } });
  const W = [propose('party.create', { kind: 'organisation', name: 'Azura', roles: ['supplier'] }), confirm(1), propose('job.create', { partyId: 1, description: 'Kitchen floor' }), confirm(2), propose('job.create', { partyId: 1, description: 'Lounge blinds' }), confirm(3)], id = 4;
  const bill = { kind: 'bill', supplier: 'Azura', number: 'INV-1', date: today, vat: 'added', category: 'materials', taxInvoice: true, totalCents: 46000, lines: [{ description: 'Glue', quantity: 10, unit: 'tub', unitPriceCents: 3000, amountCents: 30000 }, { description: 'Brackets', quantity: 1, unitPriceCents: 10000, amountCents: 10000 }] }, M = model(bill);
  // carries out card corrections one after the other, each on the card the last one left
  const steps = async (start, list, ai = M) => { const s = [...start]; let c = cardOf(await run({ ai, before: s, ...get(`/actions/pending?id=${id}`) })), r = null; for (const ch of list) { const e = edit(id, c.seen, ch); r = await run({ ai, before: s, ...e }); if (status(r) !== 200) return { s, c, r }; c = cardOf(r); s.push(e); } return { s, c, r }; };
  const jobs = async (before, ai = M) => (((body(await run({ ai, before, ...get('/engine/jobs?status=any') })).result) || {}).jobs || []).sort((a, b) => a.id - b.id);

  // ---- 1. line by line ----
  const S = [...W, send()];
  let x = await steps(S, [{ place: 'split' }]);
  check(value(x.c, 'Where it belongs') === 'Several jobs, line by line' && all(x.c, 'Still to say').includes('Which job each line is for') && /a job not said yet/.test(value(x.c, 'Glue')), `the card asks which job each line is for (${show(x.c)})`);
  let r = await run({ ai: M, before: x.s, ...confirm(id) }); check(status(r) === 409 && added(r, 'eng_event').length === 0, `and cannot be approved before that (${why(r)})`);
  x = await steps(S, [{ place: 'split' }, { 'lines.0.forJob': 'job:1' }]); check(all(x.c, 'Still to say').length === 1, 'one line said is not enough');
  x = await steps(S, [{ place: 'split' }, { 'lines.0.forJob': 'job:1' }, { 'lines.1.forJob': 'job:2' }]);
  check(value(x.c, 'Counts on Kitchen floor') === 'R345.00' && value(x.c, 'Counts on Lounge blinds') === 'R115.00' && value(x.c, 'Total') === 'R460.00' && all(x.c, 'Still to say').length === 0, `each job's part is shown, VAT and all (${show(x.c)})`);
  r = await run({ ai: M, before: x.s, ...confirm(id) });
  const ev = JSON.parse((added(r, 'eng_event').find((e) => e.type === 'job.shared') || { payload_json: '{"shares":[]}' }).payload_json);
  check(status(r) === 200 && added(r, 'eng_document').length === 1 && added(r, 'eng_job_link').length === 0 && ev.shares.length === 2, `one approval records ONE bill and its two parts (${why(r)})`);
  const done = [...x.s, confirm(id)], D = ev.documentId; let j = await jobs(done);
  check(j[0].money.spentMinor === 34500 && j[1].money.spentMinor === 11500, `each job counts only its part (${JSON.stringify(j.map((q) => q.money))})`);
  check(j.every((q) => (q.documents || []).some((d) => d.id === D)), 'and both list the bill');
  const rows = ((body(await run({ ai: M, before: done, ...get('/engine/reports/job-profit?asOf=2026-10-03') })).result) || {}).rows || [];
  check(rows.length === 2 && rows.reduce((n, q) => n + q.expensesMinor, 0) === 40000 && rows.find((q) => q.jobId === 1).expensesMinor === 30000, `their profit too, before VAT, and the bill once in all (${JSON.stringify(rows.map((q) => [q.jobId, q.expensesMinor]))})`);
  const rec = (body(await run({ ai: M, before: done, ...get(`/engine/records/document/${D}`) })).result) || {};
  check(/Kitchen floor R345\.00, Lounge blinds R115\.00/.test(((rec.fields || []).find((f) => f.key === 'jobs') || {}).value || ''), `the bill says who shares it (${JSON.stringify(rec.fields || []).slice(0, 200)})`);
  const papers = async (before) => ((body(await run({ ai: M, before, ...get('/engine/papers') })).result) || {}).papers || [];
  let P = (await papers(done))[0]; check(JSON.stringify(P.jobIds) === '[1,2]', 'and the paper is listed for both');
  r = await run({ ai: M, before: [...done, propose('job.link', { jobId: 1, documentId: D })], ...confirm(id + 1) }); check(added(r, 'eng_job_link').length === 0, 'a shared bill cannot also be tied whole to a job');
  const undo = propose('supplier_invoice.void', { billId: D, reason: 'Wrong bill', voidedOn: today });
  r = await run({ ai: M, before: [...done, undo], ...confirm(id + 1) }); check(status(r) === 200, `control: the bill can be voided (${why(r)})`);
  j = await jobs([...done, undo, confirm(id + 1)]); check(j.every((q) => q.money.spentMinor === 0), `voided, it leaves every job (${JSON.stringify(j.map((q) => q.money.spentMinor))})`);

  // ---- 2. one line for two jobs ----
  x = await steps(S, [{ place: 'split' }, { 'lines.0.forJob': 'job:1', 'lines.0.apartMilli': '4' }]);
  check(all(x.c, 'Glue').length === 2 && /^6 tub at R30\.00, R180\.00, for Kitchen floor$/.test(all(x.c, 'Glue')[0]) && /^4 tub at R30\.00, R120\.00/.test(all(x.c, 'Glue')[1]), `part of a line gets a line of its own (${show(x.c)})`);
  x = await steps(x.s, [{ 'lines.1.forJob': 'job:2' }, { 'lines.2.forJob': 'none' }]);
  check(value(x.c, 'Counts on Kitchen floor') === 'R207.00' && value(x.c, 'Counts on Lounge blinds') === 'R138.00' && value(x.c, 'Total') === 'R460.00' && /for no job$/.test(value(x.c, 'Brackets')), `each part goes to its own job and a line may be for none (${show(x.c)})`);
  j = await jobs([...x.s, confirm(id)]); check(j[0].money.spentMinor === 20700 && j[1].money.spentMinor === 13800, 'and that is what the jobs carry');
  x = await steps(S, [{ place: 'split' }, { 'lines.0.apartMilli': '10' }]); check(status(x.r) === 422, `all of a line is not a part of it (${why(x.r)})`);
  x = await steps(S, [{ place: 'split' }, { 'lines.1.apartMinor': '100.00' }]); check(status(x.r) === 422, `nor is all of an amount (${why(x.r)})`);
  x = await steps(S, [{ place: 'split' }, { 'lines.1.apartMinor': '25.00' }]); check(all(x.c, 'Brackets').length === 2 && /R75\.00/.test(all(x.c, 'Brackets')[0]) && /R25\.00/.test(all(x.c, 'Brackets')[1]), `a line that is one amount is divided by amount (${show(x.c)})`);

  // ---- 3. to the cent, on a slip and on a bill whose prices include VAT ----
  for (const kind of ['slip', 'bill']) {
    const odd = { kind, supplier: 'Azura', number: 'N-1', date: today, vat: 'included', method: 'card', category: 'materials', totalCents: 20003, lines: [{ description: 'A', quantity: 1, amountCents: 10001 }, { description: 'B', quantity: 1, amountCents: 10002 }] }, O = model(odd);
    x = await steps(S, [{ place: 'split' }, { 'lines.0.forJob': 'job:1' }, { 'lines.1.forJob': 'job:2' }], O);
    r = await run({ ai: O, before: x.s, ...confirm(id) }); j = await jobs([...x.s, confirm(id)], O);
    const doc = (((body(await run({ ai: O, before: [...x.s, confirm(id)], ...get(`/engine/records/document/${(added(r, 'eng_document')[0] || {}).id}`) })).result) || {}).fields || []).find((f) => f.key === 'grossMinor');
    check(status(r) === 200 && doc && j[0].money.spentMinor + j[1].money.spentMinor === doc.value, `${kind}: the parts add up to exactly the whole (${j.map((q) => q.money.spentMinor)} of ${doc && doc.value})`);
  }

  // ---- 4. who may ----
  const NO = (db) => { seedAll(db); db.exec("CREATE TABLE IF NOT EXISTS role_capability_overrides (role TEXT NOT NULL, capability TEXT NOT NULL, granted INTEGER NOT NULL, updated_by TEXT, updated_at TEXT, PRIMARY KEY (role, capability)); INSERT INTO role_capability_overrides (role, capability, granted) VALUES ('accountant', 'can_make_quotes', 0)"); };
  x = await steps(S, [{ place: 'split' }, { 'lines.0.forJob': 'job:1' }, { 'lines.1.forJob': 'job:2' }]);
  r = await run({ seed: NO, ai: M, before: x.s, ...confirm(id, 'accountant') }); check(status(r) === 403 && added(r, 'eng_event').length === 0, `someone who may not work on jobs cannot approve it (${why(r)})`);
  const theirs = cardOf(await run({ seed: NO, ai: M, before: S, ...get(`/actions/pending?id=${id}`, 'accountant') })); check(!(((theirs.lines[1] || {}).edit || [])[0] || { options: [] }).options.some((o) => o.value === 'split'), 'nor is it offered to them');
  r = await run({ ai: M, before: W, ...propose('paper.record', { captureId: 1, what: 'bill', place: 'split', lines: [{ description: 'x', quantityMilli: 1000, unit: '', unitPriceMinor: 1, amountMinor: 1, forJob: 'job:1;' }] }) }); check(status(r) === 422, 'a job that is not a number is refused');

  // ---- 5. a page added after approval ----
  const plain = [...S, confirm(id)]; P = (await papers(plain))[0];
  const more = (extra = {}, role = 'owner') => send({ paper: String(P.id), ...extra }, role);
  r = await run({ ai: M, before: plain, ...more() });
  check(status(r) === 200 && body(r).status === 'kept' && added(r, 'eng_document').length === 0 && added(r, 'eng_money_movement').length === 0 && added(r, 'pending_actions').length === 0 && added(r, 'eng_event').length === 1, `a page is kept with a recorded paper and no figure moves (${why(r)})`);
  const extra = (body(r).captureIds || [])[0], after = [...plain, more()]; let Q = (await papers(after))[0];
  check(Q.pages === 2 && Q.photos.length === 2 && Q.photos[1] === extra, `it is the paper's next page (${JSON.stringify(Q)})`);
  const v = (body(await run({ ai: M, before: after, ...get(`/engine/records/document/${P.documentId}`) })).result) || {}; check(((v.collections || {}).photos || []).length === 2 && (v.history || []).some((h) => h.type === 'paper.page_added'), 'shown on the bill, with who added it in its history');
  r = await run({ ai: M, before: after, ...get(`/engine/evidence?photoId=${extra}`) }); check(status(r) === 200, 'and it opens');
  r = await run({ ai: M, before: [...after, propose('paper.record', { captureId: extra, what: 'other' })], ...confirm(id + 1) }); check(added(r, 'eng_event').length === 0, 'it is not filed again by itself');
  r = await run({ ai: M, before: plain, ...more({}, 'installer') }); check(status(r) === 403 && added(r, 'captures').length === 0, 'field staff cannot add to a recorded paper');
  r = await run({ ai: M, before: plain, ...send({ paper: '99999' }) }); check(status(r) === 404 && added(r, 'captures').length === 0, 'a paper that is not there is said');
  r = await run({ ai: M, before: plain, ...more(Object.fromEntries(Array.from({ length: 9 }, (_q, i) => [`page${i + 2}`, page]))) }); check(status(r) === 422 && added(r, 'captures').length === 0, `ten pages is still the most (${why(r)})`);
});

if (require.main === module) kit.standalone(module.exports);
