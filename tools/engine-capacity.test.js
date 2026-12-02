// FIELD CAPACITY (worker/src/engine/capacity.ts, facts.ts, migration 0017, docs/decisions/field-capacity.md). Pinned: time off is days an installer is not available, made by one event and never edited, only for an installer,
// never overlapping that person's other time off, withdrawn (with a reason) by a later event; who is off, free, booked or double-booked on each day is DERIVED from the open jobs and the time off; a job with a date and no
// installer is listed; a clash (booked on a day off, or two jobs one day) is SHOWN and raised in Needs attention, never refused or moved; a done or cancelled job is nobody's day; writes are held and need the job permission.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine field capacity', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity } = eng;
  const auth = kit.bundle('auth.ts', 'authcapacity');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const nobody = { email: 'nobody@example.com', caps: [] };
  const cap = async (p = {}, who = owner) => operations.invokeRead(w.env, who, 'capacity.find', { asOf: '2026-06-10', ...p });
  const att = async (asOf) => ((await operations.invokeRead(w.env, owner, 'attention.find', { asOf })).result.items || []).filter((i) => i.kind === 'capacity_clash');

  const cust = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mokoena Properties', roles: ['customer'] }, CTX)).id;
  const themba = (await facts.recordParty(w.env, { kind: 'person', name: 'Themba Fitter', roles: ['installer'] }, CTX)).id;
  const lerato = (await facts.recordParty(w.env, { kind: 'person', name: 'Lerato Fitter', roles: ['installer'] }, CTX)).id;
  const supplier = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Only A Supplier', roles: ['supplier'] }, CTX)).id;
  const job = async (description, scheduledOn, assigneeId) => (await facts.createJob(w.env, { partyId: cust, description, ...(scheduledOn ? { scheduledOn } : {}), ...(assigneeId ? { assigneeId } : {}) }, CTX)).jobId;
  const j1 = await job('Lounge', '2026-06-12', themba);
  const j2 = await job('Kitchen', '2026-06-12', themba);
  const j3 = await job('Bedroom', '2026-06-13', lerato);
  const j4 = await job('Stairs', '2026-06-14', null);
  await job('Not dated yet', null, themba);

  // ---- time off
  const t1 = await facts.recordTimeOff(w.env, { partyId: lerato, from: '2026-06-13', to: '2026-06-15', note: 'Family funeral' }, CTX);
  check(t1.timeOffId === 1 && t1.eventId > 0, 'time off is made by one event and gets a number');
  check(await codeOf(() => facts.recordTimeOff(w.env, { partyId: supplier, from: '2026-06-20', to: '2026-06-21' }, CTX)) === 'invalid_state' && await codeOf(() => facts.recordTimeOff(w.env, { partyId: 9999, from: '2026-06-20', to: '2026-06-21' }, CTX)) === 'not_found', 'time off is only for an installer who exists');
  check(await codeOf(() => facts.recordTimeOff(w.env, { partyId: lerato, from: '2026-06-15', to: '2026-06-17' }, CTX)) === 'duplicate' && await codeOf(() => facts.recordTimeOff(w.env, { partyId: lerato, from: '2026-06-01', to: '2026-06-13' }, CTX)) === 'duplicate', 'it cannot overlap that person\'s other time off, by even one day');
  check(await codeOf(() => facts.recordTimeOff(w.env, { partyId: themba, from: '2026-06-16', to: '2026-06-15' }, CTX)) === 'invalid_input' && await codeOf(() => facts.recordTimeOff(w.env, { partyId: themba, from: '2026-06-01', to: '2026-12-01' }, CTX)) === 'invalid_input' && await codeOf(() => facts.recordTimeOff(w.env, { partyId: themba, from: '2026-06-01', to: '2026-06-02', paid: true }, CTX)) === 'invalid_input', 'a last day before the first, more than 90 days, or a field that is not one is refused');
  check(await codeOf(() => facts.recordTimeOff(w.env, { partyId: themba, from: '2026-06-16', to: '2026-06-16' }, CTX)) === null, 'a single day is allowed, and another person can be off on the same days');

  // ---- the view
  let r = await cap({ from: '2026-06-10', to: '2026-06-16' });
  check(r.status === 'ok' && r.result.installers.length === 2 && r.result.installers.every((i) => i.days.length === 7), 'every installer has every day of the range');
  const th = r.result.installers.find((i) => i.id === themba), le = r.result.installers.find((i) => i.id === lerato);
  const day = (who, d) => who.days.find((x) => x.date === d);
  check(day(th, '2026-06-10').state === 'free' && day(th, '2026-06-12').state === 'double_booked' && day(th, '2026-06-12').jobs.length === 2 && day(le, '2026-06-13').state === 'off' && day(th, '2026-06-16').state === 'off', 'each day is free, booked, double-booked or off, with the jobs on it');
  check(r.result.unassigned.length === 1 && r.result.unassigned[0].id === j4 && r.result.unassigned[0].date === '2026-06-14', 'a job with a date and nobody on it is listed, and one with no date is nobody\'s day');
  const kinds = r.result.conflicts.map((c) => `${c.installerId}:${c.date}:${c.kind}`).sort();
  check(kinds.join() === [`${themba}:2026-06-12:double_booked`, `${lerato}:2026-06-13:off_but_booked`].sort().join(), 'a clash is shown: two jobs on one day, and a job on a day off');
  check((await cap({ from: '2026-06-10', to: '2026-06-16', assigneeId: lerato })).result.installers.length === 1 && (await cap({ from: '2026-06-10', to: '2026-06-16', assigneeId: lerato })).result.unassigned.length === 0, 'one installer can be asked about');
  check((await cap()).result.to === '2026-06-23' && (await cap()).result.installers[0].days.length === 14, 'with no dates it is the next fourteen days');
  check((await cap({ from: '2026-06-10', to: '2026-12-31' })).status !== 'ok' && (await cap({ from: '2026-06-10', to: '2026-06-01' })).status !== 'ok' && (await cap({ colour: 'red' })).status !== 'ok' && (await cap({}, nobody)).status === 'refused', 'a range that is too long or runs backwards, a field that is not one, or someone who may not read jobs, is refused');

  // ---- attention
  const items = await att('2026-06-10');
  check(items.length === 2 && items.every((i) => i.ref.kind === 'installer') && items.some((i) => /time off/.test(i.title) && i.dueOn === '2026-06-13') && items.some((i) => /more than one job/.test(i.title) && i.dueOn === '2026-06-12'), 'clashes in the next fortnight are in Needs attention, saying nothing was moved');
  check((await att('2026-06-14')).length === 0 && (await att('2026-05-01')).length === 0, 'clashes already past, or more than a fortnight away, are not');

  // ---- done and cancelled jobs are nobody's day; withdrawing time off
  await facts.cancelJob(w.env, { jobId: j2, reason: 'Customer postponed' }, CTX);
  await facts.completeJob(w.env, { jobId: j3 }, CTX);
  r = await cap({ from: '2026-06-10', to: '2026-06-16' });
  check(day(r.result.installers.find((i) => i.id === themba), '2026-06-12').state === 'booked' && r.result.conflicts.every((c) => c.kind !== 'double_booked') && day(r.result.installers.find((i) => i.id === lerato), '2026-06-13').state === 'off' && r.result.conflicts.length === 0, 'a cancelled job is no longer on the day, and a done job is nobody\'s day, so those clashes clear');
  check(await codeOf(() => facts.cancelTimeOff(w.env, { timeOffId: 1, reason: ' ' }, CTX)) === 'invalid_input' && await codeOf(() => facts.cancelTimeOff(w.env, { timeOffId: 99, reason: 'x' }, CTX)) === 'not_found', 'time off is not withdrawn without a reason, and it must exist');
  await facts.cancelTimeOff(w.env, { timeOffId: 1, reason: 'Funeral moved' }, CTX);
  r = await cap({ from: '2026-06-10', to: '2026-06-16' });
  check(day(r.result.installers.find((i) => i.id === lerato), '2026-06-14').state === 'free' && r.result.installers.find((i) => i.id === lerato).timeOff.length === 0 && await codeOf(() => facts.cancelTimeOff(w.env, { timeOffId: 1, reason: 'again' }, CTX)) === 'invalid_state', 'withdrawn time off frees the days, and cannot be withdrawn twice');
  check(await codeOf(() => facts.recordTimeOff(w.env, { partyId: lerato, from: '2026-06-13', to: '2026-06-15' }, CTX)) === null, 'and its days can be taken again');

  // ---- held, and who may
  const propose = (who, capability, payload) => operations.proposeCapabilityAs(w.env, who, { capability, payload, transcript: 'test' });
  const p1 = await propose(owner, 'timeoff.record', { partyId: themba, from: '2026-07-01', to: '2026-07-03' });
  check(p1.status === 'held' && (await cap({ from: '2026-07-01', to: '2026-07-03' })).result.installers.find((i) => i.id === themba).timeOff.length === 0, 'time off made through a proposal is held: nothing is recorded until a person approves it');
  check((await propose(nobody, 'timeoff.record', { partyId: themba, from: '2026-07-01', to: '2026-07-03' })).status !== 'held', 'someone without the job permission cannot even propose it');
  for (const id of ['timeoff.record', 'timeoff.cancel']) check(capabilities.ENGINE_CONTRACTS.find((c) => c.id === id).permissions.join() === 'job.manage', `${id} needs the job permission`);

  // ---- nothing else moved
  const ev = await w.env.OFFICE_DB.prepare("SELECT type, COUNT(*) AS n FROM eng_event WHERE type IN ('job.scheduled','job.assigned','job.created') GROUP BY type").all();
  const byType = Object.fromEntries((ev.results || []).map((x) => [x.type, x.n]));
  check(byType['job.created'] === 5 && !byType['job.scheduled'] && !byType['job.assigned'], 'no job was moved or reassigned by any of it: a clash is only shown');
  check((await w.env.OFFICE_DB.prepare("SELECT COUNT(*) AS n FROM eng_journal_entry").first()).n === 0, 'no entry in the books was made by any of it');
  check((await verifyIntegrity(w.env)).ok === true, 'the integrity verifier is clean');
});

if (require.main === module) kit.standalone(module.exports);
