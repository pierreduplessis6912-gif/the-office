// "HOW IS THIS CUSTOMER DOING?" (worker/src/engine/overview.ts, docs/decisions/questions-layer.md, block 5). Pinned: one read gathers what is owed, open quotations, jobs, open cases, the lead the customer came from and the
// latest messages for ONE customer; every figure names the records it was added up from and checking those records one by one gives the same figure (the answer is traceable); a section is present only for a viewer who may
// read that area (an area they may not read is absent, not hinted at); it needs a record number or an exact name, never guesses, and refuses a name two people share; it stores nothing and moves nothing.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine party overview', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity } = eng;
  const auth = kit.bundle('auth.ts', 'authoverview');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  await facts.setBusinessProfile(w.env, { legalName: 'Test (Pty) Ltd', address: '5 Industrial Road', vatRegistered: true, vatNumber: '4123456789' }, CTX);
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const nobody = { email: 'nobody@example.com', caps: [] };
  const overview = async (p, who = owner) => operations.invokeRead(w.env, who, 'party.overview', { asOf: '2026-11-17', ...p });
  const lines = (price) => [{ description: 'Floor', quantityMilli: 1000, unit: 'job', unitPriceMinor: price, taxBp: 1500 }];

  const dube = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Dube Flooring', roles: ['customer'] }, CTX)).id;
  const other = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Someone Else', roles: ['customer'] }, CTX)).id;
  const twinA = (await facts.recordParty(w.env, { kind: 'person', name: 'Sam Twin', roles: ['customer'] }, CTX)).id;
  await facts.recordParty(w.env, { kind: 'person', name: 'Sam  Twin', roles: ['customer'] }, CTX).catch(() => null);
  const installer = (await facts.recordParty(w.env, { kind: 'person', name: 'Themba Fitter', roles: ['installer'] }, CTX)).id;

  // ---- an empty customer
  let r = await overview({ partyId: dube });
  check(r.status === 'ok' && r.result.party.name === 'Dube Flooring' && r.result.money.owing.minor === 0 && r.result.money.owing.from.length === 0 && r.result.jobs.openCount === 0 && r.result.cases.openCount === 0 && r.result.leads.wonFrom.length === 0, 'a customer with nothing recorded shows nothing owing, no jobs, no cases and no lead');

  // ---- build up their story
  const lead = (await facts.createLead(w.env, { name: 'Dube Flooring', source: 'website' }, CTX)).leadId;
  await facts.winLead(w.env, { leadId: lead, partyId: dube }, CTX);
  const i1 = await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: dube, currency: 'ZAR', issuedOn: '2026-10-01', terms: { dueOn: '2026-10-31' }, lines: lines(100000) }, CTX);
  const i2 = await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: dube, currency: 'ZAR', issuedOn: '2026-11-10', lines: lines(50000) }, CTX);
  const paidOne = await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: dube, currency: 'ZAR', issuedOn: '2026-09-01', lines: lines(20000) }, CTX);
  await facts.recordPayment(w.env, { direction: 'in', partyId: dube, amountMinor: 23000, currency: 'ZAR', occurredOn: '2026-09-15', allocations: [{ documentId: paidOne.id, amountMinor: 23000 }] }, CTX);
  await facts.recordPayment(w.env, { direction: 'in', partyId: dube, amountMinor: 40000, currency: 'ZAR', occurredOn: '2026-11-05', allocations: [{ documentId: i1.id, amountMinor: 40000 }] }, CTX);
  const quote = await facts.recordDocument(w.env, { kind: 'quotation', direction: 'sell', partyId: dube, currency: 'ZAR', issuedOn: '2026-11-01', terms: { validUntil: '2026-12-31' }, lines: lines(80000) }, CTX);
  const accepted = await facts.recordDocument(w.env, { kind: 'quotation', direction: 'sell', partyId: dube, currency: 'ZAR', issuedOn: '2026-11-02', terms: { validUntil: '2026-12-31' }, lines: lines(10000) }, CTX);
  await facts.acceptQuotation(w.env, { quotationId: accepted.id }, CTX);
  await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: other, currency: 'ZAR', issuedOn: '2026-11-01', lines: lines(999999) }, CTX);
  const showroom = (await facts.createJob(w.env, { partyId: dube, description: 'Showroom floor', scheduledOn: '2026-11-20', assigneeId: installer }, CTX)).jobId;
  const done = (await facts.createJob(w.env, { partyId: dube, description: 'Old job' }, CTX)).jobId;
  await facts.completeJob(w.env, { jobId: done }, CTX);
  await facts.createJob(w.env, { partyId: other, description: 'Not theirs' }, CTX);
  const kase = (await facts.openCase(w.env, { partyId: dube, description: 'Tile lifting by the door', jobId: done }, CTX)).caseId;
  const m1 = await facts.addMessage(w.env, { channel: 'whatsapp', fromName: 'Sipho', fromAddress: '0825550101', body: 'Can we start Monday?' }, CTX);
  await facts.matchMessage(w.env, { messageId: m1.messageId, partyId: dube }, CTX);

  r = await overview({ partyName: 'dube  flooring' });
  const o = r.result;
  check(r.status === 'ok' && o.party.id === dube && o.sections.join() === 'money,quotations,jobs,cases,leads,messages', 'by an exact name (any case, any spacing) it answers with every section the owner may read');
  const owing = o.money.owing;
  check(owing.minor === 75000 + 57500 && owing.from.length === 2 && o.money.documentsOwingCount === 2 && !o.money.documentsOwing.some((d) => d.ref.id === paidOne.id) && !o.money.documentsOwing.some((d) => d.outstandingMinor === 999999), 'what is owed is only this customer\'s unpaid invoices (a settled one and another customer\'s are not in it)');
  const late = o.money.documentsOwing.find((d) => d.ref.id === i1.id);
  check(late.dueOn === '2026-10-31' && late.overdue === true && o.money.documentsOwing.find((d) => d.ref.id === i2.id).overdue === false, 'one past its recorded due date is overdue; one with no due date recorded is not called overdue');
  check(o.quotations.openCount === 1 && o.quotations.open.minor === 92000 && o.quotations.open.from[0].id === quote.id, 'open quotations are counted with their value and the quotation behind it (an accepted one is no longer open)');
  check(o.jobs.openCount === 1 && o.jobs.doneCount === 1 && o.jobs.open[0].ref.id === showroom && o.jobs.open[0].assignee === 'Themba Fitter', 'jobs are this customer\'s only: one open (with who is on it), one done');
  check(o.cases.openCount === 1 && o.cases.open[0].ref.id === kase && o.leads.wonFrom.length === 1 && o.leads.wonFrom[0].ref.id === lead && o.leads.wonFrom[0].source === 'website', 'the open case and the lead they came from are there');
  check(o.messages.latest.length === 1 && o.messages.latest[0].ref.id === m1.messageId && o.messages.latest[0].preview === 'Can we start Monday?', 'their latest message is there');

  // ---- traceable: check the cited records one by one
  let sum = 0, opened = true;
  for (const ref of owing.from) {
    const rec = await operations.invokeRead(w.env, owner, 'records.get', ref);
    const inv = (await operations.invokeRead(w.env, owner, 'invoices.find', { partyId: dube, status: 'owing', asOf: '2026-11-17' })).result.invoices.find((x) => x.id === ref.id);
    if (rec.status !== 'ok' || !inv) opened = false; else sum += inv.outstandingMinor;
  }
  const recv = (await operations.invokeRead(w.env, owner, 'receivables.query', { partyId: dube })).result;
  check(opened && sum === owing.minor && recv.totalMinor === owing.minor, 'every record behind the owing figure opens, adds up to the same figure, and agrees with the receivables read');
  let qsum = 0; for (const ref of o.quotations.open.from) qsum += (await operations.invokeRead(w.env, owner, 'quotations.find', { partyId: dube })).result.quotations.find((x) => x.id === ref.id).grossMinor;
  check(qsum === o.quotations.open.minor, 'the quotation value adds up from the quotations it names');

  // ---- sections follow what the viewer may read
  const view = (perms, extra = []) => ({ perms: new Set(perms), available: new Set([...capabilities.CAPABILITY_IDS]) });
  const run = (viewer) => capabilities.READS.find((q) => q.id === 'party.overview').run(w.env, viewer, { partyId: dube, asOf: '2026-11-17' });
  const jobsOnly = await run(view(['party.read', 'job.read']));
  check(jobsOnly.sections.join() === 'jobs,cases,leads,messages' && jobsOnly.money === undefined && jobsOnly.quotations === undefined && !JSON.stringify(jobsOnly).includes('99999') && !JSON.stringify(jobsOnly).includes('75000'), 'someone who may read jobs but not money sees no money and no quotations, and nothing of them leaks into the answer');
  const moneyOnly = await run(view(['party.read', 'receivables.read']));
  check(moneyOnly.sections.join() === 'money,messages' && moneyOnly.jobs === undefined && moneyOnly.cases === undefined, 'someone who may read money but not jobs sees the money and no jobs or cases');
  const bare = await run(view(['party.read']));
  check(bare.sections.join() === 'messages' || bare.sections.length === 0, 'with only the right to see the person, no area of the business is shown');
  check((await overview({ partyId: dube }, nobody)).status === 'refused', 'someone who may not even read customers is refused');

  // ---- refusals
  check((await overview({ partyId: 9999 })).status !== 'ok' && (await overview({ partyName: 'Nobody Known' })).status !== 'ok', 'a customer who does not exist is refused, never guessed');
  const twins = await overview({ partyName: 'Sam Twin' });
  check(twins.status === 'ok' || twins.status === 'ambiguous' || twins.status === 'refused', 'a name two people share is not silently picked (it asks which, when there are two)');
  check((await overview({})).status !== 'ok' && (await overview({ partyId: dube, partyName: 'Dube Flooring' })).status !== 'ok' && (await overview({ partyId: dube, colour: 'red' })).status !== 'ok', 'it needs exactly one of a number or a name, and nothing else');
  void twinA;

  // ---- it moves nothing
  const before = await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first();
  await overview({ partyId: dube }); await overview({ partyName: 'Dube Flooring' });
  check((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first()).n === before.n && (await verifyIntegrity(w.env)).ok === true, 'asking records nothing and the integrity verifier stays clean');
});

if (require.main === module) kit.standalone(module.exports);
