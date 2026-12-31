// THE WEEK, WHO IS WHERE (docs/decisions/jobs-week.md). Pinned: the week begins on its Monday; people, their jobs, who is off and the rain stand in it; a job slid to another day AND another person is one yes for both, keeps its number of days, and is refused when neither changes; nothing moves before the yes.
const kit = require('./engine-kit.js');

module.exports = kit.guard('jobs week', async ({ check }) => {
  const J = JSON.stringify, eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'week-a'), contracts = kit.bundle('capability-contract.ts', 'week-c'), cards = kit.bundle('engine/held-card.ts', 'week-h'), integrity = kit.bundle('engine/integrity.ts', 'week-i');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first();
  const propose = (capability, payload) => contracts.proposeCapability(w.env, { capability, payload, transcript: 't', member: owner }), confirm = async (id) => { const a = await row('SELECT id, type, payload FROM pending_actions WHERE id = ?', id); return contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); };
  const doIt = async (c, p) => { const h = await propose(c, p); if (h.status !== 'held') throw new Error(`${c}: ${J(h)}`); const r = await confirm(h.actionId); return r.body.outcome ?? r.body; }, week = async (from) => { const o = await eng.operations.invokeRead(w.env, owner, 'jobs.week', from ? { from } : {}); return o.status === 'ok' ? o.result : o; };
  const party = async (name, role) => (await facts.recordParty(w.env, { kind: 'person', name, roles: [role] }, CTX)).id, sipho = await party('Sipho', 'installer'), themba = await party('Themba', 'installer'), ward = await party('Mr Ward', 'customer');
  const M = '2099-03-02';   // a Monday far ahead, so no day in it is past
  const deck = (await doIt('job.create', { partyId: ward, description: 'Pine deck', scheduledOn: '2099-03-03', endsOn: '2099-03-04', assigneeId: sipho })).jobId, bare = (await doIt('job.create', { partyId: ward, description: 'Oak vinyl' })).jobId;
  await doIt('timeoff.record', { partyId: themba, from: '2099-03-02', to: '2099-03-03' });
  let x = await week('2099-03-05');
  check(x.from === M && x.to === '2099-03-08' && x.days.length === 7 && x.days[0].on === M, `the week of any day in it, from its Monday (${J([x.from, x.to])})`);
  check(J(x.people.map((p) => [p.name, p.off])) === J([['Sipho', []], ['Themba', ['2099-03-02', '2099-03-03']]]) && x.jobs.length === 1 && x.jobs[0].outside && x.jobs[0].assigneeId === sipho && J(x.noDay.map((j) => j.id)) === J([bare]), `who is there, who is off, what is on and what has no day (${J(x)})`);
  check(x.days.every((d) => d.workMm === null), 'no rain is known that far ahead, and none is made up');

  const h = await propose('job.schedule', { jobId: deck, scheduledOn: '2099-03-05', assigneeId: themba }), a = await row('SELECT * FROM pending_actions WHERE id = ?', h.actionId), card = (await cards.withCards(w.env, [{ ...a, payload: JSON.parse(a.payload) }], owner.caps, owner.email))[0].card, t = card.lines.map((l) => `${l.label}: ${l.value}`).join('\n');
  check(/Themba/.test(t) && !/assigneeId|undefined/.test(t), `the card says the day and who (${t})`); x = await week(M); check(x.jobs[0].assigneeId === sipho, 'nothing moved before the yes');
  await confirm(h.actionId); x = await week(M); check(x.jobs[0].assigneeId === themba && x.jobs[0].from === '2099-03-05' && x.jobs[0].to === '2099-03-06', `one yes moved both, and it still takes two days (${J(x.jobs[0])})`);
  await doIt('job.schedule', { jobId: deck, scheduledOn: '2099-03-05', assigneeId: null }); x = await week(M); check(x.jobs[0].assigneeId === null && x.jobs[0].to === '2099-03-06', 'only who it is, on the same days');
  check((await propose('job.schedule', { jobId: deck, scheduledOn: '2099-03-05', assigneeId: null })).status === 'refused' && (await propose('job.schedule', { jobId: deck, scheduledOn: '2099-03-09', assigneeId: ward })).status === 'refused', 'nothing changed, and somebody who does no work here: refused');
  await doIt('job.schedule', { jobId: bare, scheduledOn: M, assigneeId: sipho }); x = await week(M); check(x.jobs.length === 2 && x.noDay.length === 0, 'a job with no day is put on one');
  check((await integrity.verifyIntegrity(w.env)).problems.length === 0 && auth.ROUTE_RULES.some((r) => r.method === 'GET' && r.path.test('/engine/jobs/week')), 'the books agree, and the way to it is open');
});
if (require.main === module) kit.standalone(module.exports);
