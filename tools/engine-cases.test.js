// SERVICE CASES (worker/src/engine/cases.ts, facts.ts, migration 0015, docs/decisions/service-cases.md). Pinned: a case is a customer's report that needs attention, made by one event and never edited; it is only for a real
// customer, and the job it names must be that customer's; the same open report is not made twice; an installer (and only one) can be put on it or taken off; it is closed with what was done, and a closed case changes no more
// (one that comes back is a new case); open cases are shown longest-waiting first with their age; they appear in Needs attention; writes are held and need the job permission; a case is in no figure of the books.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine service cases', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity } = eng;
  const auth = kit.bundle('auth.ts', 'authcases');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const nobody = { email: 'nobody@example.com', caps: [] };
  const find = async (p = {}, who = owner) => operations.invokeRead(w.env, who, 'cases.find', p);
  const rows = async (p = {}) => (await find(p)).result.cases;

  const mok = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mokoena Properties', roles: ['customer'] }, CTX)).id;
  const dube = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Dube Flooring', roles: ['customer'] }, CTX)).id;
  const supplier = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Only A Supplier', roles: ['supplier'] }, CTX)).id;
  const fitter = (await facts.recordParty(w.env, { kind: 'person', name: 'Themba Fitter', roles: ['installer'] }, CTX)).id;
  const mokJob = (await facts.createJob(w.env, { partyId: mok, description: 'Lounge floor' }, CTX)).jobId;
  const dubeJob = (await facts.createJob(w.env, { partyId: dube, description: 'Showroom' }, CTX)).jobId;

  // ---- opening
  const a = await facts.openCase(w.env, { partyId: mok, description: 'Tile lifting by the door', siteAddress: '12 Palm Road', jobId: mokJob }, CTX);
  const b = await facts.openCase(w.env, { partyId: dube, description: 'Blind cord snapped' }, CTX);
  check(a.caseId === 1 && b.caseId === 2 && a.eventId > 0, 'a case is made by one event and gets a number');
  check(await codeOf(() => facts.openCase(w.env, { partyId: mok, description: 'tile lifting by the DOOR' }, CTX)) === 'duplicate', 'the same open report for the same customer (in any case) is not made twice');
  check(await codeOf(() => facts.openCase(w.env, { partyId: supplier, description: 'x' }, CTX)) === 'invalid_state' && await codeOf(() => facts.openCase(w.env, { partyId: 9999, description: 'x' }, CTX)) === 'not_found', 'a case is only for a customer who exists');
  check(await codeOf(() => facts.openCase(w.env, { partyId: mok, description: 'Other', jobId: dubeJob }, CTX)) === 'invalid_state' && await codeOf(() => facts.openCase(w.env, { partyId: mok, description: 'Other', jobId: 9999 }, CTX)) === 'not_found', 'the job a case names must exist and be that customer\'s');
  check(await codeOf(() => facts.openCase(w.env, { partyId: mok, description: '' }, CTX)) === 'invalid_input' && await codeOf(() => facts.openCase(w.env, { partyId: mok, description: 'x', priority: 'high' }, CTX)) === 'invalid_input', 'a case with no words, or with a field that is not one, is refused');

  // ---- finding
  let r = await find({}, owner);
  check(r.status === 'ok' && r.result.count === 2 && r.result.openCount === 2 && r.result.cases[0].id === 1 && r.result.cases[0].jobId === mokJob && r.result.cases[0].partyName === 'Mokoena Properties', 'open cases are found, the longest waiting first, with their customer and job');
  check((await rows({ partyId: dube })).length === 1 && (await rows({ q: 'palm road' })).length === 1 && (await rows({ q: 'blind mokoena' })).length === 0, 'cases are found by customer, and by words in the report, the site or the customer (every word must be present)');
  check((await find({ colour: 'red' })).status !== 'ok' && (await find({}, nobody)).status === 'refused', 'a field that is not one is refused, and someone who may not read jobs cannot read the cases');
  const aged = (await find({ asOf: '2099-01-10' })).result.cases[0];
  check(typeof aged.daysOpen === 'number' && aged.daysOpen > 1000, 'how long a case has been open is worked out from the business\'s own date');

  // ---- assigning
  check(await codeOf(() => facts.assignCase(w.env, { caseId: 1, assigneeId: supplier }, CTX)) === 'invalid_state' && await codeOf(() => facts.assignCase(w.env, { caseId: 1, assigneeId: 9999 }, CTX)) === 'not_found', 'only an installer can be put on a case');
  await facts.assignCase(w.env, { caseId: 1, assigneeId: fitter }, CTX);
  check((await rows({ assigneeId: fitter }))[0].assigneeName === 'Themba Fitter' && await codeOf(() => facts.assignCase(w.env, { caseId: 1, assigneeId: fitter }, CTX)) === 'invalid_state', 'the installer is shown on the case, and putting them on again changes nothing');
  await facts.assignCase(w.env, { caseId: 1, assigneeId: null }, CTX);
  check((await rows({ assigneeId: fitter })).length === 0 && await codeOf(() => facts.assignCase(w.env, { caseId: 1, assigneeId: null }, CTX)) === 'invalid_state', 'they can be taken off, and taking off nobody changes nothing');

  // ---- attention
  await facts.assignCase(w.env, { caseId: 2, assigneeId: fitter }, CTX);
  const att = await operations.invokeRead(w.env, owner, 'attention.find', {});
  const items = (att.result.items || []).filter((i) => i.kind === 'case_open');
  check(att.status === 'ok' && items.length === 2 && items.every((i) => i.ref && i.ref.kind === 'case') && /nobody is on it/.test(items.find((i) => i.ref.id === 1).detail) && /Themba Fitter is on it/.test(items.find((i) => i.ref.id === 2).detail), 'each open case is in Needs attention, saying whether anyone is on it');

  // ---- resolving
  check(await codeOf(() => facts.resolveCase(w.env, { caseId: 1, resolution: ' ' }, CTX)) === 'invalid_input' && await codeOf(() => facts.resolveCase(w.env, { caseId: 99, resolution: 'x' }, CTX)) === 'not_found', 'a case is not resolved without saying what was done, and it must exist');
  await facts.resolveCase(w.env, { caseId: 1, resolution: 'Re-glued four tiles' }, CTX);
  const done = (await rows({ status: 'resolved' }))[0];
  check(done.id === 1 && done.resolution === 'Re-glued four tiles' && done.daysOpen === null && (await rows()).every((c) => c.id !== 1) && (await find()).result.openCount === 1, 'a resolved case keeps what was done and leaves the open list');
  check(await codeOf(() => facts.resolveCase(w.env, { caseId: 1, resolution: 'again' }, CTX)) === 'invalid_state' && await codeOf(() => facts.assignCase(w.env, { caseId: 1, assigneeId: fitter }, CTX)) === 'invalid_state', 'a closed case changes no more');
  check(await codeOf(() => facts.openCase(w.env, { partyId: mok, description: 'Tile lifting by the door' }, CTX)) === null, 'one that comes back is a new case');
  check(((await operations.invokeRead(w.env, owner, 'attention.find', {})).result.items || []).filter((i) => i.kind === 'case_open').every((i) => i.ref.id !== 1), 'a resolved case leaves Needs attention');

  // ---- held, and who may
  const propose = (who, capability, payload) => operations.proposeCapabilityAs(w.env, who, { capability, payload, transcript: 'test' });
  const p1 = await propose(owner, 'case.open', { partyId: dube, description: 'Gap at skirting' });
  check(p1.status === 'held' && (await rows({ q: 'skirting' })).length === 0, 'a case made through a proposal is held: nothing is recorded until a person approves it');
  check((await propose(nobody, 'case.open', { partyId: dube, description: 'Nope' })).status !== 'held', 'someone without the job permission cannot even propose one');
  for (const id of ['case.open', 'case.assign', 'case.resolve']) check(capabilities.ENGINE_CONTRACTS.find((c) => c.id === id).permissions.join() === 'job.manage', `${id} needs the job permission`);

  // ---- nothing else moved
  const ev = await w.env.OFFICE_DB.prepare("SELECT type, COUNT(*) AS n FROM eng_event WHERE type LIKE 'case.%' GROUP BY type").all();
  const byType = Object.fromEntries((ev.results || []).map((x) => [x.type, x.n]));
  { // where a case is: like a job (docs/decisions/on-the-map.md)
    const C = kit.bundle('engine/cases.ts', 'case-place'), PIN = '-28.783112,32.037654';
    const all = (await C.allCases(w.env, { status: 'any', all: true }, '2026-12-30')).cases; check(all.length > 0 && all.every((c) => (c.siteAddress || c.mapPin ? c.place.address === c.siteAddress && c.place.theirs === false : c.place === null || c.place.theirs === true)), 'a case is at its own address, or else at its customer\'s');
    const o = C.checkCaseInput({ partyId: 1, description: 'x', mapPin: PIN }), e = C.checkCaseEditInput({ caseId: 1, mapPin: PIN }); check(o.ok && o.value.mapPin === PIN && e.ok && e.value.changes.mapPin === PIN && !C.checkCaseInput({ partyId: 1, description: 'x', mapPin: 'the gate' }).ok, 'an exact spot is taken, words are not');
  }
  check(byType['case.opened'] === 3 && byType['case.assigned'] === 3 && byType['case.resolved'] === 1, 'three cases, three assignments and one resolution were recorded, each as its own event');
  check((await w.env.OFFICE_DB.prepare("SELECT COUNT(*) AS n FROM eng_journal_entry").first()).n === 0, 'no entry in the books was made by any of it');
  check((await verifyIntegrity(w.env)).ok === true, 'the integrity verifier is clean');
});

if (require.main === module) kit.standalone(module.exports);
