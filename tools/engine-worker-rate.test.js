// WORKERS AND THEIR HOURLY RATE. Pinned: a person can be a worker and carry an hourly rate (whole cents) on their card; time logged with only the person's name takes that rate and copies it into the entry, so a
// later change of rate never rewrites time already logged; a person with no rate on file cannot be logged without a rate; an explicit rate on an entry wins; with neither person nor rate the request is refused;
// a bad rate is refused; and a member who may not see costs never sees anyone's rate.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine worker rate', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities } = eng;
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ currency: 'ZAR' });
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const cust = (await facts.recordParty(w.env, { kind: 'person', name: 'Mokoena', roles: ['customer'] }, CTX)).id;
  const sipho = (await facts.recordParty(w.env, { kind: 'person', name: 'Sipho', roles: ['worker'], contact: { hourlyRateMinor: '9500' } }, CTX)).id;
  const thabo = (await facts.recordParty(w.env, { kind: 'person', name: 'Thabo', roles: ['worker'] }, CTX)).id;
  const job = (await facts.createJob(w.env, { partyId: cust, description: 'Bathroom floor' }, CTX)).jobId;
  const labour = async () => (await capabilities.READS.find((q) => q.id === 'jobs.find').run(w.env, { perms: new Set(['job.read', 'stock.value']), available: new Set(kit.ALL_CAPABILITIES) }, { id: job })).jobs[0].labour;

  const t1 = await facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-27', minutes: 120, workerId: sipho }, CTX);   // 2 h at his R95.00 = R190.00
  let l = await labour();
  check(l.entries.length === 1 && l.entries[0].rateMinor === 9500 && l.costMinor === 19000, 'time logged by name takes the rate on the person\'s card');
  await facts.reviseParty(w.env, { partyId: sipho, contact: { hourlyRateMinor: '11000' } }, CTX);
  l = await labour();
  check(l.entries[0].rateMinor === 9500 && l.costMinor === 19000, 'changing a rate later does not rewrite time already logged');
  await facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-28', minutes: 60, workerId: sipho }, CTX);
  l = await labour();
  check(l.entries.some((e) => e.rateMinor === 11000) && l.costMinor === 19000 + 11000, 'new time takes the new rate');
  await facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-29', minutes: 60, workerId: sipho, rateMinor: 20000 }, CTX);
  l = await labour();
  check(l.entries.some((e) => e.rateMinor === 20000), 'a rate given on the entry wins over the card');
  check(await codeOf(() => facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-27', minutes: 30, workerId: thabo }, CTX)) === 'invalid_state', 'a person with no rate on file cannot be logged without one');
  await facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-27', minutes: 30, workerId: thabo, rateMinor: 8000 }, CTX);
  check(!eng.jobs.checkTimeLogInput({ jobId: job, workedOn: '2026-11-27', minutes: 30 }).ok, 'neither a person nor a rate is refused');
  check(await codeOf(() => facts.reviseParty(w.env, { partyId: sipho, contact: { hourlyRateMinor: '-5' } }, CTX)) === 'invalid_input' && await codeOf(() => facts.recordParty(w.env, { kind: 'person', name: 'Zed', roles: ['worker'], contact: { hourlyRateMinor: '12.5' } }, CTX)) === 'invalid_input', 'a rate must be whole cents');

  check(await codeOf(() => facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-27', minutes: 30, workerId: cust, rateMinor: 8000 }, CTX)) === 'invalid_state', 'time cannot be logged for someone who is not on staff');

  const find = (perms) => capabilities.READS.find((q) => q.id === 'parties.find').run(w.env, { perms: new Set(perms), available: new Set(kit.ALL_CAPABILITIES) }, { role: 'worker' });
  const seen = (await find(['party.read', 'stock.value'])).parties.find((p) => p.id === sipho);
  const hidden = (await find(['party.read'])).parties.find((p) => p.id === sipho);
  check(seen.contact.hourlyRateMinor === '11000' && hidden.contact.hourlyRateMinor === undefined, 'only a member who may see costs sees anyone\'s rate');
  check((await find(['party.read'])).parties.length === 2 && (await find(['party.read'])).parties.every((p) => p.roles.includes('worker')), 'workers can be listed by role');
});

if (require.main === module) kit.standalone(module.exports);
