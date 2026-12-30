// A JOB OVER SEVERAL DAYS, AND WHERE A PLANNED JOB GOES (docs/decisions/jobs-and-scheduling.md). Pinned: weekends between the first and last day are no working days unless said; it is on the calendar and in somebody's way on every one of its days and on no other; it is late only after its last day; moved, it keeps its
// length; a job made from a quote comes back when it has no days, when material is still on its way as it starts, and on its last day, also when no deposit was asked for.
const kit = require('./engine-kit.js');

module.exports = kit.guard('job days', async ({ check }) => {
  const D = kit.bundle('engine/job-days.ts', 'job-days'), eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-d'), contracts = kit.bundle('capability-contract.ts', 'contract-d'), cards = kit.bundle('engine/held-card.ts', 'held-d'), jobs = kit.bundle('engine/jobs.ts', 'jobs-d'), won = kit.bundle('engine/won.ts', 'won-d'), attention = kit.bundle('engine/attention.ts', 'attention-d');
  const J = JSON.stringify;
  // the same examples as app/test/job_days_test.dart
  check(D.endFor('2027-01-05', 3, false) === '2027-01-07' && D.endFor('2027-01-07', 3, false) === '2027-01-11' && D.endFor('2027-01-07', 3, true) === '2027-01-09' && D.endFor('2027-01-09', 2, false) === '2027-01-11' && D.endFor('2027-01-05', 1, false) === '2027-01-05', 'so many days of work end on the right day, over a weekend too');
  check(J(D.workDays({ scheduledOn: '2027-01-08', endsOn: '2027-01-12', weekends: false })) === '["2027-01-08","2027-01-11","2027-01-12"]' && D.workDays({ scheduledOn: '2027-01-08', endsOn: '2027-01-12', weekends: true }).length === 5 && D.workDays({ scheduledOn: '2027-01-09', endsOn: null, weekends: false }).length === 1 && D.workDays({ scheduledOn: null, endsOn: null, weekends: false }).length === 0, 'Saturday and Sunday in between are left out unless they are worked; a chosen Saturday counts');

  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first();
  const propose = (capability, p) => contracts.proposeCapability(w.env, { capability, payload: p, transcript: 't', member: owner });
  const act = async (id) => row('SELECT * FROM pending_actions WHERE id = ?', id), confirm = async (id) => { const a = await act(id); return contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); };
  const doIt = async (capability, p) => { const h = await propose(capability, p); if (h.status !== 'held') return h; const r = await confirm(h.actionId); return r.body.outcome ?? r.body; };
  const cardOf = async (id) => { const a = await act(id); return (await cards.withCards(w.env, [{ ...a, payload: JSON.parse(a.payload) }], owner.caps, owner.email))[0].card.lines.map((l) => `${l.label}: ${l.value}`).join('\n'); };
  const read = async (id, params = {}) => { const o = await eng.operations.invokeRead(w.env, owner, id, params); return o.status === 'ok' ? o.result : o; };
  const cust = (await facts.recordParty(w.env, { kind: 'person', name: 'Ward', roles: ['customer'] }, CTX)).id, sipho = (await facts.recordParty(w.env, { kind: 'person', name: 'Sipho', roles: ['installer'] }, CTX)).id;
  for (const [p, why] of [[{ endsOn: '2027-01-07' }, 'a last day with no first'], [{ scheduledOn: '2027-01-08', endsOn: '2027-01-07' }, 'ends before it begins'], [{ scheduledOn: '2027-01-05', endsOn: '2027-06-30' }, 'half a year'], [{ scheduledOn: '2027-01-05', endsOn: 'soon' }, 'no day'], [{ scheduledOn: '2027-01-05', endsOn: '2027-01-07', weekends: 'no' }, 'a broken answer']])
    check((await propose('job.create', { partyId: cust, description: 'x', ...p })).status === 'refused', `refused: ${why}`);
  const h = await propose('job.create', { partyId: cust, description: 'Lounge and passage', scheduledOn: '2027-01-07', endsOn: '2027-01-11', assigneeId: sipho }), text = await cardOf(h.actionId);
  check(/First day: 7 January 2027\nLast day: 11 January 2027/.test(text), `the card says the first and the last day (${text})`);
  const id = (await confirm(h.actionId)).body.outcome.jobId, one = async (today = '2027-01-01') => (await jobs.allJobs(w.env, { id, status: 'any' }, today))[0];
  check(J((await one()).days) === '["2027-01-07","2027-01-08","2027-01-11"]', 'three days of work');
  const C = kit.bundle('engine/calendar.ts', 'calendar-d'), viewer = { available: new Set(eng.capabilities.CAPABILITY_IDS), perms: kit.bundle('engine/permissions.ts', 'perms-d').permissionsFor(owner.caps), email: owner.email };
  const week = async (from, to) => (await C.calendarFor(w.env, viewer, from, to, '2027-01-01')).entries.filter((e) => e.kind === 'job').map((e) => [e.day, e.label]);
  check(J(await week('2027-01-04', '2027-01-10')) === J([['2027-01-07', 'Sipho, day 1 of 3'], ['2027-01-08', 'Sipho, day 2 of 3']]) && J(await week('2027-01-11', '2027-01-17')) === J([['2027-01-11', 'Sipho, day 3 of 3']]), `it is on every one of its days, also in the week after it began (${J([await week('2027-01-04', '2027-01-10'), await week('2027-01-11', '2027-01-17')])})`);
  const K = kit.bundle('engine/capacity.ts', 'capacity-d'), busy = async () => (await K.capacityFor(w.env, { from: '2027-01-04', to: '2027-01-15' }, '2027-01-01')).conflicts.map((c) => c.date);
  const other = (await doIt('job.create', { partyId: cust, description: 'Blinds', scheduledOn: '2027-01-08', assigneeId: sipho })).jobId; check(J(await busy()) === '["2027-01-08"]', 'another job on its second day is a clash');
  await doIt('job.schedule', { jobId: other, scheduledOn: '2027-01-09' }); check(J(await busy()) === '[]', 'one on the Saturday in between is not');
  check(!(await one('2027-01-11')).overdue && (await one('2027-01-12')).overdue, 'it is late only after its last day');
  check((await jobs.allJobs(w.env, { from: '2027-01-11', to: '2027-01-17' }, '2027-01-01')).some((j) => j.id === id), 'the jobs of a week hold the one that is still going on');
  // moved
  const m = await propose('job.schedule', { jobId: id, scheduledOn: '2027-01-14' }), mt = await cardOf(m.actionId); check(/First day: 14 January 2027/.test(mt) && /Last day: 18 January 2027/.test(mt), `moved, it keeps its three days, and the card says so (${mt})`);
  await confirm(m.actionId); check((await one()).endsOn === '2027-01-18' && (await propose('job.schedule', { jobId: id, scheduledOn: '2027-01-14' })).status === 'refused', 'the same days again change nothing');
  await doIt('job.schedule', { jobId: id, scheduledOn: '2027-01-14', endsOn: '2027-01-18', weekends: true }); check((await one()).days.length === 5, 'the weekend can be worked');
  await doIt('job.schedule', { jobId: id, scheduledOn: '2027-01-14', endsOn: null }); check((await one()).days.length === 1 && (await one()).endsOn === null, 'and it can be one day again');
  await doIt('job.schedule', { jobId: id, scheduledOn: null }); check((await one()).days.length === 0, 'or none');

  // ---- where a job made from a quote goes, day by day, with no deposit asked for
  const today = eng.capabilities.businessToday(), at = (n) => D.nextDay(today, n), quote = async (what) => { const q = (await doIt('quotation.create', { partyId: cust, issuedOn: today, currency: 'ZAR', lines: [{ description: what, quantityMilli: 1000, unit: 'm2', unitPriceMinor: 100000, taxBp: 1500 }] })).documentId; await doIt('quotation.accept', { quotationId: q }); return q; };
  const q = await quote('Oak floor'), job = (await doIt('job.create', { partyId: cust, description: 'Oak floor', quotationId: q })).jobId, on = async (day) => (await won.wonWaiting(w.env, day)).find((x) => x.id === q);
  check((await on(today)).what === 'days', 'planned with no days: it asks for them');
  await doIt('job.schedule', { jobId: job, scheduledOn: at(10), endsOn: at(12), weekends: true });
  const seen = []; for (const n of [0, 9, 10, 11, 12, 13, 72, 73]) seen.push((await on(at(n)))?.what ?? null);
  check(J(seen) === J(['planned', 'planned', 'planned', 'planned', 'finish', 'finish', 'finish', null]), `it rests until its last day, and then asks (${J(seen)})`);
  const withJob = async (day) => (await attention.attentionItems(w.env, viewer, day)).filter((a) => a.ref?.id === q && a.kind === 'quote_won').map((a) => a.jobId);
  const news = async (day) => (await attention.attentionItems(w.env, viewer, day)).filter((a) => (a.ref?.id === q || a.ref?.id === job) && ['quote_won', 'job_overdue'].includes(a.kind)).map((a) => [a.title, a.detail]);
  check(J(await withJob(at(20))) === J([job]), 'the question says which job it is about, so it is under Jobs too');
  check(J(await news(at(5))) === '[]' && (await news(at(12))).length === 1 && (await news(at(12)))[0][0] === 'Ward: is the work done?' && /^Today is its last day/.test((await news(at(12)))[0][1]) && (await news(at(20))).length === 1, `one line for one job, also when it is late (${J(await news(at(20)))})`);
  const listed = (await read('quotations.find')).quotations.find((x) => x.id === q); check(listed.next === null && listed.working.from === at(10) && listed.working.to === at(12), 'the list of quotes says when the work is');
  await doIt('job.complete', { jobId: job }); check((await on(today)).what === 'balance', 'done, with no deposit ever asked for: it is still to be invoiced');
  // material still on its way as the work starts
  const sup = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mill', roles: ['supplier'] }, CTX)).id, item = (await facts.createItem(w.env, { sku: 'O', name: 'Oak', unit: 'm2', preferredSupplierId: sup }, CTX)).itemId, store = (await facts.createLocation(w.env, { name: 'Store', kind: 'warehouse' }, CTX)).locationId;
  await facts.importSupplierPrices(w.env, { supplierId: sup, effectiveFrom: '2026-01-01', source: 'manual', currency: 'ZAR', rows: [{ itemId: item, unit: 'm2', costMinor: 20000 }] }, CTX);
  const q2 = (await doIt('quotation.create', { partyId: cust, issuedOn: today, currency: 'ZAR', lines: [{ description: 'Oak', quantityMilli: 5000, unit: 'm2', unitPriceMinor: 100000, taxBp: 1500 }], lineItems: [{ lineNo: 1, itemId: item }] })).documentId; await doIt('quotation.accept', { quotationId: q2 });
  const order = await doIt('quotation.order', { quotationId: q2, vat: true }); await doIt('job.create', { partyId: cust, description: 'Oak, bedroom', quotationId: q2, scheduledOn: at(10), endsOn: at(14) });
  const two = async (n) => (await won.wonWaiting(w.env, at(n))).find((x) => x.id === q2).what;
  check(await two(7) === 'planned' && await two(8) === 'arrive' && await two(11) === 'arrive', 'two days before it starts, material that is not here yet is mentioned');
  await doIt('delivery.arrive', { orderId: order.orders[0].documentId, receivedOn: today, locationId: store }); check(await two(8) === 'planned', 'and not when it is here');
});
if (require.main === module) kit.standalone(module.exports);
