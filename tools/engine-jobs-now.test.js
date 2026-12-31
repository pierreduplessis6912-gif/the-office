// THE JOBS THAT NEED SOMEBODY NOW (docs/decisions/jobs-now.md): to answer, late, today. Pinned: a job is in one of the three and never in two; a job just past its day is asked about, one long past it needs a day; what is worked on today is under today; a snag that waits for its material is quiet; a finished job with a snag is still asked about.
const kit = require('./engine-kit.js');

module.exports = kit.guard('jobs now', async ({ check }) => {
  const eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-jn'), contracts = kit.bundle('capability-contract.ts', 'contract-jn'), N = kit.bundle('engine/jobs-now.ts', 'jobs-now');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, J = JSON.stringify;
  const doIt = async (capability, payload) => { const h = await contracts.proposeCapability(w.env, { capability, payload, transcript: 't', member: owner }); if (h.status !== 'held') throw new Error(`${capability}: ${J(h)}`); const a = await w.env.OFFICE_DB.prepare('SELECT id, type, payload FROM pending_actions WHERE id = ?').bind(h.actionId).first(); const r = await contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); return r.body.outcome ?? r.body; };
  const T = '2027-03-10';   // a Wednesday, so that no weekend changes a job of several days
  const party = async (name, role = 'customer') => (await facts.recordParty(w.env, { kind: 'person', name, roles: [role] }, CTX)).id, sipho = await party('Sipho', 'installer');
  const job = async (name, on, endsOn, more = {}) => (await doIt('job.create', { partyId: await party(name), description: 'Floor', ...(on ? { scheduledOn: on } : {}), ...(endsOn ? { endsOn } : {}), ...more })).jobId;
  const none = await N.jobsNow(w.env, T); check(J(none) === J({ ask: [], late: [], today: [], counts: { ask: 0, late: 0, today: 0, week: 0, open: 0 } }), 'no jobs: nothing to answer');

  await job('Koos', '2027-03-09'); await job('Ward', '2027-03-01', '2027-03-04'); await job('Dlamini', '2027-02-01'); await job('Nkosi', '2027-02-20', undefined, { assigneeId: sipho }); await job('Naidoo', T); await job('James', '2027-03-09', '2027-03-11', { assigneeId: sipho }); await job('Bon', '2027-03-12'); await job('Adams'); await job('Later', '2027-05-01');
  const last = await job('Last', '2027-03-09', T), snag = await job('Snag', '2027-03-02'); await doIt('job.complete', { jobId: snag });
  let n = await N.jobsNow(w.env, T); const names = (l) => l.map((x) => `${x.customer}: ${x.badge}, ${x.act}`);
  check(J(names(n.ask)) === J(['Koos: 1 day over, finished', 'Ward: 6 days over, finished', 'Adams: No day yet, day']), `just past its day it is asked whether it is finished, and one with no day asks for one (${J(names(n.ask))})`);
  check(J(names(n.late)) === J(['Nkosi: 18 days late, day', 'Dlamini: 37 days late, day']) && n.late[0].who === 'Sipho', `long past its day it needs another one, the newest first (${J(names(n.late))})`);
  check(J(names(n.today).sort()) === J(['James: Day 2 of 3, open', 'Last: Last day, finished', 'Naidoo: Today, finished']), `what is worked on today says which day it is (${J(names(n.today))})`);
  const all = [...n.ask, ...n.late, ...n.today].map((x) => x.jobId); check(new Set(all).size === all.length && !names(n.ask).join().includes('Bon') && n.counts.week === 4 && n.counts.open === 10, `no job stands in two of them, and one that is planned is left in peace (${J(n.counts)})`);

  await doIt('job.snag_raise', { jobId: snag, note: 'Loose strip' }); n = await N.jobsNow(w.env, T);
  check(n.ask.some((x) => x.jobId === snag && x.what === 'Snag: Loose strip' && x.act === 'snag'), `a job that is done with something still to fix is asked about (${J(n.ask)})`);
  const sid = (await eng.operations.invokeRead(w.env, owner, 'jobs.find', { id: snag, status: 'any' })).result.jobs[0].snags[0].id, real = eng.capabilities.businessToday(), soon = new Date(Date.parse(`${real}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  await doIt('job.snag_change', { jobId: snag, snagId: sid, on: soon });
  check((await N.jobsNow(w.env, soon)).today.some((x) => x.jobId === snag && x.act === 'snag') && !(await N.jobsNow(w.env, real)).ask.some((x) => x.jobId === snag), 'on the day it is fixed it is among today, and until then it is quiet');
  await doIt('job.complete', { jobId: last }); check(!(await N.jobsNow(w.env, T)).today.some((x) => x.jobId === last), 'finished: gone from today');
  const o = await eng.operations.invokeRead(w.env, owner, 'jobs.now', {}); check(o.status === 'ok' && o.result.counts.open > 0 && auth.ROUTE_RULES.some((r) => r.method === 'GET' && r.path.test('/engine/jobs/now')), 'the read answers and the way to it is open');
});
if (require.main === module) kit.standalone(module.exports);
