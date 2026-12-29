// JOBS BY VOICE (docs/decisions/jobs-by-voice.md). Pierre, 2026-12-28: "why it cant tell the days yet". Pinned: the engine reads the days from the sentence itself, whatever the model says about them; what it cannot place it asks, and the answer is read together with what was said before, so nothing is dropped; other days for a job, or
// done, finds the job or asks which; a question changes nothing; everything is only held.
const kit = require('./engine-kit.js');

module.exports = kit.guard('jobs by voice', async ({ check }) => {
  const S = kit.bundle('engine/spoken-days.ts', 'said-days'), J = JSON.stringify, T = '2026-12-28';   // a Monday
  const reads = (t, want, move) => { const r = S.readDays(t, T, { move: !!move }); check(J(r.days) === J(want) && r.ask === null, `"${t}" (${J(r.days)} ${r.ask})`); };
  for (const [t, want, move] of [
    ['lounge floor, Friday', { on: '2027-01-01' }], ['Friday for three days', { count: 3, on: '2027-01-01' }], ['on 5 January', { on: '2027-01-05' }], ['5 to 7 January', { on: '2027-01-05', endsOn: '2027-01-07' }], ['the 5th to the 7th of January', { on: '2027-01-05', endsOn: '2027-01-07' }],
    ['January 5th to 7th', { on: '2027-01-05', endsOn: '2027-01-07' }], ['Monday to Wednesday', { on: '2027-01-04', endsOn: '2027-01-06' }], ['from Thursday until Monday and work the weekend', { weekends: true, on: '2026-12-31', endsOn: '2027-01-04' }], ['Tuesday 5 January for 4 days, no weekends', { weekends: false, count: 4, on: '2027-01-05' }],
    ['starting tomorrow for a week', { count: 5, on: '2026-12-29' }], ['starting Monday, takes two weeks', { count: 10, on: '2027-01-04' }], ['three day job starting Monday', { count: 3, on: '2027-01-04' }], ['Tuesday next week', { on: '2027-01-05' }], ['a week on Monday', { on: '2027-01-11' }], ['30 December to 4 January', { on: '2026-12-30', endsOn: '2027-01-04' }],
    ['in three days', { on: '2026-12-31' }], ['until Thursday', { endsOn: '2026-12-31' }], ['move it to Monday', { on: '2027-01-04' }, 1], ['push it out by two days', { shift: { n: 2, unit: 'day' } }, 1], ['bring it forward by a week', { shift: { n: -1, unit: 'week' } }, 1], ['two days later', { shift: { n: 2, unit: 'day' } }, 1], ['postpone it till Friday', { on: '2027-01-01' }, 1],
    ['make it four days', { count: 4 }, 1], ['it needs two more days', { more: 2 }, 1], ['make it a day shorter', { more: -1 }, 1], ['work the weekend too', { weekends: true }, 1], ['take it off the calendar', { none: true }, 1],
    ['the first floor bedroom at 12 Palm Road', {}], ['2nd floor offices, 15.5 m2', {}], ['decking for the wedding venue, money box, monitor stand, on the same weekday', {}], ['kitchen may need sealing, 40 square metres', {}],
  ]) reads(t, want, move);
  for (const [t, move] of [['next Friday'], ['next week'], ['12/03'], ['3 December'], ['31 February'], ['Wednesday 5 January'], ['a couple of days from Monday'], ['two and a half days from Monday'], ['this weekend'], ['done by Friday'], ['Monday and Wednesday'], ['end of January'], ['early next year'], ['Friday to Tuesday for three days'], ['move it back two days', 1], ['a week from Monday']]) { const r = S.readDays(t, T, { move: !!move }); check(r.ask !== null && r.ask.endsWith('?'), `asked, never guessed or dropped: "${t}" (${r.ask})`); }
  for (const [a, b, want] of [['next Friday for three days', 'the second one', { count: 3, on: '2027-01-08' }], ['next week for four days', 'Tuesday', { count: 4, on: '2027-01-05' }], ['a few days from Monday', 'three', { on: '2027-01-04', count: 3 }], ['three days', 'Monday', { count: 3, on: '2027-01-04' }], ['Friday to Tuesday for three days', 'the last day', { on: '2027-01-01', endsOn: '2027-01-05' }]])
    { const r = S.answered(S.readDays(a, T), b, T); check(J(r.days) === J(want) && r.ask === null, `"${a}", then "${b}" (${J(r.days)} ${r.ask})`); }
  check(S.answered(S.readDays('next Friday', T), 'the lounge', T).ask !== null, 'an answer that says no day is asked again');

  // ---- through the runner: the model says whose and what, and nothing it says about days counts
  const eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-v'), I = kit.bundle('engine/interpret.ts', 'interpret-v'), C = kit.bundle('engine/converse.ts', 'converse-v'), SP = kit.bundle('engine/speech.ts', 'speech-v'), A = kit.bundle('engine/ask.ts', 'ask-v'), cards = kit.bundle('engine/held-card.ts', 'held-v');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const ward = (await facts.recordParty(w.env, { kind: 'person', name: 'Ward', roles: ['customer'] }, CTX)).id, friday = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Friday Motors', roles: ['customer'] }, CTX)).id, dube = (await facts.recordParty(w.env, { kind: 'person', name: 'Dube', roles: ['customer'] }, CTX)).id;
  const job = async (partyId, description, scheduledOn, endsOn) => (await facts.createJob(w.env, { partyId, description, ...(scheduledOn ? { scheduledOn } : {}), ...(endsOn ? { endsOn } : {}) }, CTX)).jobId;
  const say = async (id, args, text, more = {}) => {
    const o = await I.runSpeech(w.env, owner, SP.speechFor(id), args, text, T, { capability: id, interpreter: 'model' }, more.scope, true, more.answering);
    if (o.kind !== 'held') return o.kind === 'refused' ? o.message : o.kind;
    const a = await w.env.OFFICE_DB.prepare('SELECT * FROM pending_actions WHERE id = ?').bind(o.actionId).first(); return JSON.parse(a.payload);
  };
  const is = async (what, id, args, text, want, more) => { const got = await say(id, args, text, more); check(want instanceof RegExp ? want.test(got) : J(got) === J(want), `${what} (${J(got)})`); };
  const N = { customer: 'Ward', description: 'lounge floor' };
  await is('three days from Friday, and the model said nothing about them', 'job.create', N, 'New job for Ward, lounge floor, Friday for three days', { partyId: ward, description: 'lounge floor', scheduledOn: '2027-01-01', endsOn: '2027-01-05' });
  await is('the weekend worked', 'job.create', { ...N, when: 'Friday for three days and work the weekend' }, 'New job for Ward, lounge floor, Friday for three days and work the weekend', { partyId: ward, description: 'lounge floor', scheduledOn: '2027-01-01', endsOn: '2027-01-03', weekends: true });
  await is('no weekend in it, so nothing is said about weekends', 'job.create', N, 'New job for Ward, lounge floor, 5 to 7 January, weekends included', { partyId: ward, description: 'lounge floor', scheduledOn: '2027-01-05', endsOn: '2027-01-07' });
  await is('days the model left in the work are taken out, and a time is kept there', 'job.create', { customer: 'Ward', description: 'lounge floor for two days' }, 'New job for Ward, lounge floor for two days, tomorrow at 8am', { partyId: ward, description: 'Lounge floor (8am)', scheduledOn: '2026-12-29', endsOn: '2026-12-30' });
  await is('a customer called Friday is no day', 'job.create', { customer: 'Friday Motors', description: 'Showroom' }, 'New job for Friday Motors, showroom', { partyId: friday, description: 'Showroom' });
  await is('days that are not in the sentence are the model\'s own', 'job.create', { ...N, when: 'Friday' }, 'New job for Ward, lounge floor', /not_understood/);
  await is('how long, but not from when', 'job.create', N, 'New job for Ward, lounge floor, three days', /^Which day does it start\?$/);
  const before = { answering: { before: ['New job for Ward, lounge floor, three days'], asked: 'Which day does it start?' } };
  await is('and the answer keeps the three days', 'job.create', N, 'Monday', { partyId: ward, description: 'lounge floor', scheduledOn: '2027-01-04', endsOn: '2027-01-06' }, before);
  // the real model put the answer and what was said before into one phrase of its own (run 52375626974, T1 and T3): the engine reads the sentences, not that phrase
  await is('also when the model puts the two together in its own words', 'job.create', { ...N, when: 'starting Monday for 3 days' }, 'Monday', { partyId: ward, description: 'lounge floor', scheduledOn: '2027-01-04', endsOn: '2027-01-06' }, before);
  await is('a day only the model understood is asked about', 'job.create', { ...N, when: "Valentine's day" }, "New job for Ward, lounge floor, on Valentine's day", /\?$/);
  await is('and words about a day that the engine does not know as such', 'job.create', { ...N, when: 'at Easter' }, 'New job for Ward, lounge floor, at Easter', /^Which day do you mean by "at Easter"\?$/);

  // told not to: nothing of any kind is held, whatever the model made of it; as the answer to a question it is an answer
  const PAY = { customer: 'Ward', amountCents: 50000 }; await is("don't", 'payment.record', PAY, "Don't record R500 from Ward", /not_understood/); await is('do not, with a please', 'payment.record', PAY, 'Please do not record R500 from Ward', /not_understood/);
  check(!/not_understood/.test(J(await say('payment.record', PAY, 'Record R500 from Ward'))), 'the same without the word is taken up'); check(!/not_understood/.test(J(await say('payment.record', PAY, "Don't forget to record R500 from Ward"))), "and don't forget is a yes"); check(!/not_understood/.test(J(await say('payment.record', PAY, "don't know", { answering: { before: ['Record R500 from Ward'], asked: 'How was it paid?' } }))), 'an answer is read as one');
  const lounge = await job(ward, 'Lounge floor', '2027-01-05', '2027-01-07'), M = { customer: 'Ward' };
  await is('moved: the engine keeps its length', 'job.schedule', M, "Move Ward's job to Monday", { jobId: lounge, scheduledOn: '2027-01-04', endsOn: '2027-01-06' });
  await is('longer', 'job.schedule', M, "Make Ward's job four days", { jobId: lounge, scheduledOn: '2027-01-05', endsOn: '2027-01-08' });
  await is('two more days go over the weekend', 'job.schedule', M, "Ward's job needs two more days", { jobId: lounge, scheduledOn: '2027-01-05', endsOn: '2027-01-11' });
  await is('two days later', 'job.schedule', M, "Push Ward's job out by two days", { jobId: lounge, scheduledOn: '2027-01-07', endsOn: '2027-01-11' });
  await is('another last day', 'job.schedule', M, "Ward's job ends on Friday 8 January", { jobId: lounge, scheduledOn: '2027-01-05', endsOn: '2027-01-08' });
  await is('from the day it starts on to another is a move', 'job.schedule', M, "Move Ward's job from Tuesday 5 January to Monday 11 January", { jobId: lounge, scheduledOn: '2027-01-11', endsOn: '2027-01-13' });
  const timed = await I.runSpeech(w.env, owner, SP.speechFor('job.schedule'), M, "Move Ward's job to Monday at 8am", T, { capability: 'job.schedule', interpreter: 'model' }, undefined, true); check(timed.kind === 'held' && /no times, so "8am" is not on it/.test(timed.message), `a time that cannot be kept is said (${timed.message})`);
  await is('off the calendar', 'job.schedule', M, "Take Ward's job off the calendar", { jobId: lounge, scheduledOn: null });
  await is('no days said', 'job.schedule', M, "Change Ward's job", /Which days should it be\?$/);
  await is('nobody said whose', 'job.schedule', {}, 'Make it four days', /^Whose job is that\?$/);
  await is('on its page nobody has to', 'job.schedule', {}, 'Make it four days', { jobId: lounge, scheduledOn: '2027-01-05', endsOn: '2027-01-08' }, { scope: { kind: 'job', id: lounge } });
  await is('somebody with no job', 'job.schedule', { customer: 'Dube' }, "Move Dube's job to Monday", /^Dube has no open job/);
  await is('done now', 'job.complete', { ...M, when: 'now' }, "Ward's job is done now", { jobId: lounge });
  await is('done', 'job.complete', M, "Ward's job is done", { jobId: lounge });
  for (const t of ["Ward's job is not done", "Is Ward's job done?", "Ward's job will be done by Friday", 'All the jobs are done']) await is(`changes nothing: ${t}`, 'job.complete', M, t, /not_understood/);
  await is('a question moves nothing', 'job.schedule', M, "When is Ward's job on Monday?", /not_understood/);

  const blinds = await job(ward, 'Blinds'), which = /^Ward has 2 open jobs: Lounge floor \(Tuesday 5 January to Thursday 7 January\) and Blinds \(no day yet\)\. Which one do you mean\?$/;
  await is('two jobs: asked which', 'job.schedule', M, "Move Ward's job to Monday", which);
  await is('said which', 'job.schedule', { ...M, job: 'the blinds' }, "Move Ward's blinds to Monday", { jobId: blinds, scheduledOn: '2027-01-04' });
  const asked = { answering: { before: ["Move Ward's job to Monday"], asked: 'Ward has 2 open jobs: a and b. Which one do you mean?' } };
  await is('the answer says which, and the Monday is still there', 'job.schedule', { ...M, job: 'blinds' }, 'the blinds', { jobId: blinds, scheduledOn: '2027-01-04' }, asked);
  await is('also by its day', 'job.schedule', M, 'the one on the 5th of January', { jobId: lounge, scheduledOn: '2027-01-04', endsOn: '2027-01-06' }, asked);
  await is('by the weekday it is on', 'job.complete', { }, "Wednesday's job is done", { jobId: lounge });
  check((await w.env.OFFICE_DB.prepare("SELECT COUNT(*) AS n FROM eng_event WHERE type IN ('job.scheduled', 'job.completed')").first()).n === 0, 'nothing was changed: every one of them waits for a person');
  const last = (await w.env.OFFICE_DB.prepare('SELECT * FROM pending_actions ORDER BY id DESC LIMIT 1').first()), card = (await cards.withCards(w.env, [{ ...last, payload: JSON.parse(last.payload) }], owner.caps, owner.email))[0].card.lines.map((l) => `${l.label}: ${l.value}`);
  check(card.includes('Job: Lounge floor, Ward'), `the card says whose job it is (${J(card)})`);

  // ---- through the conversation: the engine asks in its own words, and reads the answer with what was said
  check(A.wayFor('Friday 8 January', [{ role: 'person', text: 'x' }, { role: 'office', text: 'Which day does it start?' }]) === 'conversation', 'an answer goes on with the talk');
  let calls = 0; w.env.AI = { run: async () => { calls++; return { response: J({ tool: 'job.create', arguments: { customer: 'Dube', description: 'Patio' } }) }; } };
  let t = await C.converse(w.env, owner, 'New job for Dube, patio, next Friday for three days', T); check(t.kind === 'conversed' && t.text === 'Do you mean Friday 1 January or Friday 8 January?' && t.asked && t.held.length === 0 && calls === 1, `asked at once (${J(t)})`);
  const n = (await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM pending_actions').first()).n; calls = 0;
  w.env.AI = { run: async () => { calls++; return { response: calls === 1 ? J({ tool: 'job.create', arguments: { customer: 'Dube', description: 'Patio' } }) : J({ answer: 'It is waiting for your approval.' }) }; } };
  t = await C.converse(w.env, owner, 'the second one', T, { history: [{ role: 'person', text: 'New job for Dube, patio, next Friday for three days' }, { role: 'office', text: t.text }] });
  const made = JSON.parse((await w.env.OFFICE_DB.prepare('SELECT payload FROM pending_actions ORDER BY id DESC LIMIT 1').first()).payload);
  check(t.held?.length === 1 && (await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM pending_actions').first()).n === n + 1 && J(made) === J({ partyId: dube, description: 'Patio', scheduledOn: '2027-01-08', endsOn: '2027-01-12' }), `and the answer makes the card with its three days (${J(made)})`);
});
if (require.main === module) kit.standalone(module.exports);
