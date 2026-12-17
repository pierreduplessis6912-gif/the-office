// THE CALENDAR (worker/src/engine/calendar.ts, calendar.find): LOOK ONLY. Pinned: reminders (with their time) and open jobs appear on their day inside the range and never outside it; the same day sorts by the clock, all-day first; a viewer without job.read sees the reminders but no jobs and the answer does not hint that jobs exist;
// a reminder about something the viewer may not see is not shown; a range must be real and at most 62 days; and reading the calendar writes nothing (no event is added).
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine calendar', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, reminderActs } = eng;
  const auth = kit.bundle('auth.ts', 'authcal');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const sales = { email: 'inst@example.com', caps: auth.ROLE_CAPABILITIES.installer };
  const cal = (m, p) => operations.invokeRead(w.env, m, 'calendar.find', { asOf: '2026-12-17', ...p });
  const add = (m, items) => reminderActs.remindFor(w.env, m, { items, said: null, channel: 'assistant' }, 'test');
  const events = () => w.db.prepare('SELECT COUNT(*) AS n FROM eng_event').get().n;

  const naidoo = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Naidoo Interiors', roles: ['customer'] }, CTX)).id;
  await facts.createJob(w.env, { partyId: naidoo, description: 'Lounge floor', scheduledOn: '2026-12-18' }, CTX);
  await facts.createJob(w.env, { partyId: naidoo, description: 'Far away', scheduledOn: '2027-03-01' }, CTX);
  await add(owner, [
    { text: 'call the accountant', dueOn: '2026-12-18', dueTime: '08:00' },
    { text: 'buy dog food', dueOn: '2026-12-18' },
    { text: 'chase the tile order', dueOn: '2026-12-10' },
    { text: 'something with no day' },
    { text: 'order trims', dueOn: '2026-12-30' },
  ]);
  const before = events();

  const r = await cal(owner, { from: '2026-12-14', to: '2026-12-20' });
  const e = (r.result || {}).entries || [];
  const titles = e.map((x) => x.title);
  check(r.status === 'ok' && r.result.measure === 'calendar' && r.result.from === '2026-12-14' && r.result.to === '2026-12-20', 'the calendar answers for the range asked');
  check(titles.includes('call the accountant') && titles.includes('buy dog food') && titles.some((t) => /Lounge floor/.test(t)), 'reminders and the open job show on their day');
  check(!titles.includes('order trims') && !titles.some((t) => /Far away/.test(t)) && !titles.includes('something with no day'), 'nothing outside the range, and a reminder with no day is not on the calendar');
  const on18 = e.filter((x) => x.day === '2026-12-18');
  check(on18[0].title === 'buy dog food' && /Lounge floor/.test(on18[1].title) && on18[2].title === 'call the accountant' && on18[2].time === '08:00' && on18[0].time === null, 'the same day: all-day first, then by the clock: ' + on18.map((x) => x.title).join(' | '));
  const wide = (await cal(owner, { from: '2026-12-01', to: '2026-12-31' })).result.entries;
  check(wide.find((x) => x.title === 'chase the tile order').late === true && wide.find((x) => x.title === 'order trims').late === false, 'late is worked out from today, not stored');
  check(events() === before, 'reading the calendar writes nothing');

  const s = await cal(sales, { from: '2026-12-14', to: '2026-12-20' });
  check(s.status === 'ok' && !JSON.stringify(s.result).includes('Lounge floor') && !(s.result.kinds || []).includes('job'), 'a viewer who may not read jobs sees no job, and no mention that jobs exist: ' + JSON.stringify(s.result).slice(0, 300));
  check((await cal(owner, { from: '2026-12-20', to: '2026-12-14' })).status !== 'ok' && (await cal(owner, { from: '2026-12-01', to: '2027-03-31' })).status !== 'ok' && (await cal(owner, { from: 'soon', to: '2026-12-14' })).status !== 'ok', 'a range must be real, in order and at most 62 days');
  check((await cal(owner, { from: '2026-12-14', to: '2026-12-20', extra: 1 })).status !== 'ok', 'a field the read does not have is refused');
});

if (require.main === module) kit.standalone(module.exports);
