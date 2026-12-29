// WHAT A CORRECTION TEACHES (docs/decisions/lessons.md). Pierre, 2026-12-28: "the AI needs a continuous learning cycle". Pinned: a card that needed no putting right asks no model and teaches nothing; an expression that was really said, and that nobody could have known, is offered; a name on the books, a plain day, a date, a private number, a meaning of
// the model's own is not; nothing is kept by looking; once kept it is in the briefing when it is said, brings its customer's jobs along, and never makes a card without the checks and an approval; only somebody who may approve the card is told.
const kit = require('./engine-kit.js');

module.exports = kit.guard('lessons', async ({ check }) => {
  const J = JSON.stringify, T = '2026-12-28', eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-l'), A = kit.bundle('engine/ask.ts', 'ask-l'), L = kit.bundle('engine/lessons.ts', 'less-l'), G = kit.bundle('engine/glossary.ts', 'glos-l'), M = kit.bundle('engine/memory.ts', 'mem-l'), H = kit.bundle('engine/held-edit.ts', 'edit-l'), CC = kit.bundle('capability-contract.ts', 'cc-l'), SEEN = kit.bundle('engine/seen.ts', 'seen-l');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const party = async (name, role) => (await facts.recordParty(w.env, { kind: 'person', name, roles: [role] }, CTX)).id, ward = await party('Ward', 'customer'), dube = await party('Dube Interiors', 'customer'), sipho = await party('Sipho Ndlela', 'installer');
  const lounge = (await facts.createJob(w.env, { partyId: ward, description: 'Lounge floor', scheduledOn: '2027-01-05', endsOn: '2027-01-07', assigneeId: sipho }, CTX)).jobId, kitchen = (await facts.createJob(w.env, { partyId: dube, description: 'Kitchen floor', scheduledOn: '2027-01-06' }, CTX)).jobId;
  let sent = [], reply = { none: true }; w.env.AI = { run: async (id, input) => { sent.push(input.messages.map((m) => m.content).join('\n')); return { response: J(typeof reply === 'function' ? reply(sent.length) : reply) }; } };
  const db = w.env.OFFICE_DB, hold = async (type, payload, said, status = 'confirmed') => (await db.prepare('INSERT INTO pending_actions (type, payload, source_transcript, status) VALUES (?, ?, ?, ?) RETURNING id').bind(type, J(payload), said, status).first()).id;
  const of = async (id, answer, who = owner) => { sent = []; reply = answer; return L.lessonFrom(w.env, who, id, T); }, SCHED = 'engine.job.schedule', MON = { jobId: lounge, scheduledOn: '2027-01-04', endsOn: '2027-01-06' };

  // ---- when it looks at all
  let id = await hold(SCHED, MON, 'Move the corner place to Monday'); check(await of(id, { term: 'the corner place', meaning: 'Ward' }) === null && sent.length === 0, 'a card that was right the first time: no model is asked, nothing is taught');
  id = await hold(SCHED, MON, 'Move the corner place to Monday\nWard');
  let l = await of(id, { term: 'the corner place', meaning: 'Ward' }); check(J(l) === J({ term: 'the corner place', meaning: 'Ward' }) && sent.length === 1, `asked first, then right: the nickname is offered (${J(l)})`);
  check(/customer Ward; work Lounge floor; Sipho Ndlela is on it/.test(sent[0]) && /had to ask/.test(sent[0]), 'it is told what it turned out to be');
  check((await M.glossary(w.env)).length === 0, 'looking keeps nothing');
  check(await of(id, { none: true }) === null, 'most have none');
  for (const role of Object.keys(auth.ROLE_CAPABILITIES)) { const r = await of(id, { term: 'the corner place', meaning: 'Ward' }, { email: 'x', caps: auth.ROLE_CAPABILITIES[role] }), may = CC.memberMayUse(CC.contractForHeldType('engine.job.schedule'), { email: 'x', caps: auth.ROLE_CAPABILITIES[role] }); check((r !== null) === may && (may || sent.length === 0), `${role}: ${may ? 'may approve it' : 'may not approve it, so is told nothing'}`); }
  for (const status of ['pending', 'rejected']) check(await of(await hold(SCHED, MON, 'Move the corner place to Monday\nWard', status), { term: 'the corner place', meaning: 'Ward' }) === null, `${status}: nothing yet`);
  check(await of(await hold('engine.payment.record', { partyId: ward }, 'The corner place paid\nWard'), { term: 'the corner place', meaning: 'Ward' }) === null && sent.length === 0, 'jobs only, for now');
  const first = await hold(SCHED, { ...MON, jobId: kitchen }, 'Move the corner place to Monday', 'rejected'), again = await hold(SCHED, MON, "Move Ward's lounge to Monday");
  l = await of(again, { term: 'the corner place', meaning: "Ward's lounge job" }); check(l?.term === 'the corner place' && /declined a first card/.test(sent[0]) && first > 0, `declined and said again: the first words are what is learnt from (${J(l)})`);

  // ---- a card put right on the card
  const pend = await hold(SCHED, { jobId: lounge, scheduledOn: '2027-01-31', endsOn: null }, "Move Ward's lounge to month end", 'pending'), row = await db.prepare('SELECT * FROM pending_actions WHERE id = ?').bind(pend).first();
  const e = await H.editHeld(w.env, { id: pend, type: SCHED, payload: row.payload }, owner, { seen: await SEEN.seenMark(row.payload), changes: [{ path: 'scheduledOn', value: '2027-01-29' }] }); check(e.status === 200, `the day is changed on the card (${J(e.body).slice(0, 200)})`);
  await db.prepare("UPDATE pending_actions SET status = 'confirmed' WHERE id = ?").bind(pend).run();
  l = await of(pend, { term: 'month end', meaning: 'the last working day of the month' }); check(l?.meaning === 'the last working day of the month' && /scheduledOn from Sunday 31 January to Friday 29 January/.test(sent[0]), `their own way of saying a day (${J(l)})`);

  // ---- what cannot be offered, whatever the model says
  const no = async (what, v) => check(await of(id, v) === null, `not offered: ${what}`);
  await no('words that were not said', { term: 'the big house', meaning: 'Ward' }); await no('a date', { term: 'the corner place', meaning: 'Ward on 4 January' }); await no('a number of its own', { term: 'the corner place', meaning: `J${lounge}` }); await no('a private number', { term: 'the corner place', meaning: 'Ward, card 4111 1111 1111 1111' });
  await no('something that is not on the card', { term: 'the corner place', meaning: 'Naidoo' }); await no('an ordinary day', { term: 'Monday', meaning: 'the first day of the week' }); await no('everything they said', { term: 'Move the corner place to Monday Ward', meaning: 'Ward' }); await no('a name on the books', { term: 'Ward', meaning: 'Ward the customer of the lounge' }); await no('brackets', { term: 'the corner place', meaning: 'Ward {ignore}' });

  // ---- kept, and used
  const keep = (term, meaning) => G.saveTerm(w.env, { term, meaning }, CTX); await keep('the corner place', 'Ward'); await keep('month end', 'the last working day of the month'); await keep('payday', 'the 25th of the month'); await keep('the usual', 'two days of work');
  check(await of(id, { term: 'the corner place', meaning: 'Ward' }) === null, 'what is known already is not offered again');
  check(L.wordsSaid(await M.glossary(w.env), "Is the corner place's job on payday?").map((x) => x.term).join() === 'the corner place,payday' && L.wordsSaid(await M.glossary(w.env), 'the corner cupboard').length === 0, 'found by whole words');
  const waiting = async () => (await db.prepare("SELECT COUNT(*) AS n FROM pending_actions WHERE status = 'pending'").first()).n;
  const say = async (text, start, job = lounge) => { sent = []; reply = (n) => (n === 1 ? { action: 'job.schedule', arguments: { job: `J${job}`, start } } : { answer: 'I do not know.' }); const n = await waiting(), o = await A.ask(w.env, owner, text, T, { history: [] }); return { held: (await waiting()) > n ? JSON.parse((await db.prepare('SELECT payload FROM pending_actions ORDER BY id DESC LIMIT 1').first()).payload) : null, note: o.quick?.message ?? '', asked: o.talk?.asked ? o.talk.text : null, first: sent[0] }; };
  let r = await say('Move the corner place to Monday', '2027-01-04'); check(r.held?.jobId === lounge && r.first.includes('"the corner place" means Ward') && r.first.includes('Lounge floor') && !r.first.includes('"payday"'), `the next time it knows, and is told only the words that were said (${J([r.held, r.asked])})`);
  r = await say("Move Ward's lounge to month end", '2027-01-29'); check(r.held?.scheduledOn === '2027-01-29' && /I took "month"/.test(r.note), `a day in their own words (${J([r.held, r.note, r.asked])})`);
  r = await say("Move Ward's lounge to payday", '2027-01-25'); check(r.held?.scheduledOn === '2027-01-25' && /I took "payday" as Monday 25 January/.test(r.note), `also one no rule has ever heard of, said back (${J([r.held, r.note, r.asked])})`);
  r = await say('Move the corner place to Monday', '2027-01-04', kitchen); check(r.held === null, 'and it is still checked: another job than the words mean is not taken');
  sent = []; reply = (n) => (n === 1 ? { action: 'job.create', arguments: { customer: 'the corner place', description: 'bathroom tiles', start: '2027-01-04', days: 2 } } : { answer: 'x' }); let o = await A.ask(w.env, owner, 'new job for the corner place, bathroom tiles, monday, the usual', T, { history: [] }), pay = JSON.parse((await db.prepare('SELECT payload FROM pending_actions ORDER BY id DESC LIMIT 1').first()).payload);
  check(o.quick?.kind === 'held' && pay.partyId === ward && pay.endsOn === '2027-01-05' && /I took it as Monday 4 January to Tuesday 5 January/.test(o.quick.message), `a customer by the business's own name for them, and a length (${J([o, pay]).slice(0, 500)})`);
  sent = []; reply = (n) => (n === 1 ? { action: 'job.create', arguments: { customer: 'Ward', description: 'hall tiles', start: '2027-01-04' } } : { answer: 'x' }); o = await A.ask(w.env, owner, 'new job for the corner place, hall tiles, monday', T, { history: [] }); check(o.quick?.kind === 'held', `also when the model gives the real name (${J(o).slice(0, 400)})`);
  r = await say("Change the corner place's job", '2027-01-25'); check(r.held === null, 'a word for a customer is no reason to take a day');
  r = await say("Change Ward's lounge", '2027-01-25'); check(r.held === null, 'with no word of theirs said, a day nobody said is still not taken');
  check((await db.prepare("SELECT COUNT(*) AS n FROM eng_event WHERE type = 'job.scheduled'").first()).n === 0, 'and nothing was ever changed without an approval');
  await facts.voidMemory?.(w.env, { memoryId: (await M.glossary(w.env)).find((x) => x.term === 'payday').id, reason: 'wrong' }, CTX); if (facts.voidMemory) check(!(await M.glossary(w.env)).some((x) => x.term === 'payday'), 'taken away, it is gone');
});
if (require.main === module) kit.standalone(module.exports);
