// LEADS (worker/src/engine/leads.ts, facts.ts, migration 0014, docs/decisions/leads.md). Pinned: a lead is someone who asked about work and is not yet a customer; it is made by one event and never edited; its stage only
// moves forward (new, contacted, quoted); it is closed by being won (naming a customer who really is one) or lost (with a reason), and a closed lead changes no more; the same open name is not made twice; the pipeline
// (how many open leads at each stage and their rough value) is derived; a lead is in no figure of the books; writes are held for approval and need the job permission; the integrity verifier stays clean.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine leads', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity } = eng;
  const auth = kit.bundle('auth.ts', 'authleads');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const nobody = { email: 'nobody@example.com', caps: [] };
  const find = async (p = {}, who = owner) => operations.invokeRead(w.env, who, 'leads.find', p);
  const rows = async (p = {}) => (await find(p)).result.leads;

  // ---- making a lead
  const a = await facts.createLead(w.env, { name: 'Dlamini Guesthouse', phone: '082 555 0101', email: 'info@dlamini.example.com', source: 'referral', description: 'Vinyl plank in 6 rooms', estimateMinor: 4500000 }, CTX);
  const b = await facts.createLead(w.env, { name: 'Sithole Salon', description: 'Blinds for the front window' }, CTX);
  check(a.leadId === 1 && b.leadId === 2 && a.eventId > 0, 'a lead is made by one event and gets a number');
  check(await codeOf(() => facts.createLead(w.env, { name: 'New lead' }, CTX)) === 'invalid_input' && await codeOf(() => facts.createLead(w.env, { name: 'a customer' }, CTX)) === 'invalid_input', 'a name made only of the words for a lead is not a name');
  check(await codeOf(() => facts.createLead(w.env, { name: 'dlamini guesthouse' }, CTX)) === 'duplicate', 'the same open name (in any case) is not made twice');
  check(await codeOf(() => facts.createLead(w.env, { name: '' }, CTX)) === 'invalid_input' && await codeOf(() => facts.createLead(w.env, { name: 'X', stage: 'won' }, CTX)) === 'invalid_input', 'a lead with no name, or with a field that is not one, is refused');
  check(await codeOf(() => facts.createLead(w.env, { name: 'Y', email: 'not an email' }, CTX)) === 'invalid_input' && await codeOf(() => facts.createLead(w.env, { name: 'Z', estimateMinor: -5 }, CTX)) === 'invalid_input' && await codeOf(() => facts.createLead(w.env, { name: 'Z', estimateMinor: 12.5 }, CTX)) === 'invalid_input', 'a bad email, a negative value and a fractional cent are refused');

  // ---- finding and the pipeline
  let r = await find();
  check(r.status === 'ok' && r.result.count === 2 && r.result.leads[0].id === 2 && r.result.leads.every((l) => l.stage === 'new' && l.status === 'open'), 'open leads are found newest first, all at the first stage');
  check(r.result.pipeline.new.count === 2 && r.result.pipeline.new.estimateMinor === 4500000 && r.result.pipeline.quoted.count === 0, 'the pipeline counts open leads by stage and adds their rough value');
  check((await rows({ q: 'vinyl plank' })).length === 1 && (await rows({ q: 'dlamini 0101' })).length === 1 && (await rows({ q: 'nothing like this' })).length === 0, 'leads are found by words in their name, contact, source or description (every word must be present)');
  check((await find({ colour: 'red' })).status === 'refused' || (await find({ colour: 'red' })).status === 'invalid', 'a field that is not one is refused');
  check((await find({}, nobody)).status === 'refused', 'someone who may not read jobs and sales cannot read the leads');

  // ---- moving along
  await facts.advanceLead(w.env, { leadId: 1, stage: 'contacted' }, CTX);
  await facts.advanceLead(w.env, { leadId: 1, stage: 'quoted' }, CTX);
  check((await rows({ stage: 'quoted' })).length === 1 && (await find()).result.pipeline.quoted.estimateMinor === 4500000 && (await find()).result.pipeline.new.count === 1, 'a lead moves forward and the pipeline follows');
  check(await codeOf(() => facts.advanceLead(w.env, { leadId: 1, stage: 'contacted' }, CTX)) === 'invalid_state' && await codeOf(() => facts.advanceLead(w.env, { leadId: 1, stage: 'quoted' }, CTX)) === 'invalid_state', 'a lead never moves backwards or to where it already is');
  check(await codeOf(() => facts.advanceLead(w.env, { leadId: 99, stage: 'contacted' }, CTX)) === 'not_found' && await codeOf(() => facts.advanceLead(w.env, { leadId: 2, stage: 'won' }, CTX)) === 'invalid_input', 'a lead that does not exist, or a stage that is not one, is refused');

  // ---- won
  const supplier = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Only A Supplier', roles: ['supplier'] }, CTX)).id;
  const cust = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Dlamini Guesthouse (Pty) Ltd', roles: ['customer'] }, CTX)).id;
  check(await codeOf(() => facts.winLead(w.env, { leadId: 1, partyId: supplier }, CTX)) === 'invalid_state' && await codeOf(() => facts.winLead(w.env, { leadId: 1, partyId: 9999 }, CTX)) === 'not_found', 'a lead can only become a customer who really is one');
  await facts.winLead(w.env, { leadId: 1, partyId: cust }, CTX);
  const won = (await rows({ status: 'won' }))[0];
  check(won.id === 1 && won.partyId === cust && won.partyName === 'Dlamini Guesthouse (Pty) Ltd' && (await rows()).every((l) => l.id !== 1), 'a won lead names the customer it became and leaves the open list');
  check((await find()).result.pipeline.quoted.count === 0, 'and it leaves the pipeline');
  check(await codeOf(() => facts.loseLead(w.env, { leadId: 1, reason: 'changed mind' }, CTX)) === 'invalid_state' && await codeOf(() => facts.advanceLead(w.env, { leadId: 1, stage: 'quoted' }, CTX)) === 'invalid_state' && await codeOf(() => facts.winLead(w.env, { leadId: 1, partyId: cust }, CTX)) === 'invalid_state', 'a closed lead changes no more');

  // ---- lost
  check(await codeOf(() => facts.loseLead(w.env, { leadId: 2, reason: '  ' }, CTX)) === 'invalid_input', 'a lead is not lost without a reason');
  await facts.loseLead(w.env, { leadId: 2, reason: 'Went with a cheaper quote' }, CTX);
  const lost = (await rows({ status: 'lost' }))[0];
  check(lost.id === 2 && lost.lostReason === 'Went with a cheaper quote' && (await find({ status: 'any' })).result.count === 2 && (await find()).result.count === 0, 'a lost lead keeps its reason, and "any" shows both closed ones');
  check(await codeOf(() => facts.createLead(w.env, { name: 'Sithole Salon' }, CTX)) === null, 'a name whose lead is closed may be taken up again');

  // ---- held, and who may
  const propose = (who, capability, payload) => operations.proposeCapabilityAs(w.env, who, { capability, payload, transcript: 'test' });
  const p1 = await propose(owner, 'lead.create', { name: 'Ngcobo Hardware', description: 'Shop floor' });
  check(p1.status === 'held' && (await rows({ q: 'ngcobo' })).length === 0, 'a lead made through a proposal is held: nothing is recorded until a person approves it');
  const p2 = await propose(nobody, 'lead.create', { name: 'Nope' });
  check(p2.status !== 'held', 'someone without the job permission cannot even propose one');
  for (const id of ['lead.create', 'lead.advance', 'lead.win', 'lead.lose']) check(capabilities.ENGINE_CONTRACTS.find((c) => c.id === id).permissions.join() === 'job.manage', `${id} needs the job permission`);

  // ---- nothing else moved
  const ev = await w.env.OFFICE_DB.prepare("SELECT type, COUNT(*) AS n FROM eng_event WHERE type LIKE 'lead.%' GROUP BY type").all();
  const byType = Object.fromEntries((ev.results || []).map((x) => [x.type, x.n]));
  check(byType['lead.created'] === 3 && byType['lead.advanced'] === 2 && byType['lead.won'] === 1 && byType['lead.lost'] === 1, 'three leads, two moves, one won and one lost were recorded, each as its own event');
  check((await w.env.OFFICE_DB.prepare("SELECT COUNT(*) AS n FROM eng_journal_entry").first()).n === 0, 'no entry in the books was made by any of it');
  check((await verifyIntegrity(w.env)).ok === true, 'the integrity verifier is clean');
});

if (require.main === module) kit.standalone(module.exports);
