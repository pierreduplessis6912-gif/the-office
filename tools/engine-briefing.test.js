// THE BRIEFING, THE SHORT LIST AND WHAT SOMEBODY MEANS (docs/decisions/briefing.md). Pierre, 2026-12-28: "move sipho's job to two weeks from monday and if you dont understand you ask". With a scripted model. Pinned: the model is given the calendar, the open jobs and the people named, only what the person may see, within its limit however many jobs there
// are; it may ask, but not claim, nor name a day that does not exist; the job it points at must be the one the words point at, and one of two is asked; its days are held against the rules': the same goes on, two different ones are asked, words only it could place are said back, days nobody said are not taken; what it cannot place goes on as before.
const kit = require('./engine-kit.js');

module.exports = kit.guard('briefing', async ({ check }) => {
  const J = JSON.stringify, T = '2026-12-28', eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-b'), A = kit.bundle('engine/ask.ts', 'ask-b'), B = kit.bundle('engine/briefing.ts', 'brief-b'), U = kit.bundle('engine/understand.ts', 'under-b'), S = kit.bundle('engine/shortlist.ts', 'short-b'), I = kit.bundle('engine/interpret.ts', 'interpret-b'), R = kit.bundle('model-routes.ts', 'routes-b');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const party = async (name, role) => (await facts.recordParty(w.env, { kind: 'person', name, roles: [role] }, CTX)).id;
  const ward = await party('Ward', 'customer'), dube = await party('Dube Interiors', 'customer'), sipho = await party('Sipho Ndlela', 'installer');
  const job = async (partyId, description, more = {}) => (await facts.createJob(w.env, { partyId, description, ...more }, CTX)).jobId;
  const lounge = await job(ward, 'Lounge floor', { scheduledOn: '2027-01-05', endsOn: '2027-01-07', assigneeId: sipho }), kitchen = await job(dube, 'Kitchen floor', { scheduledOn: '2027-01-06' }), blinds = await job(dube, 'Bedroom blinds'), old = await job(ward, 'Old passage', { scheduledOn: '2026-06-01' });
  let sent = [], reply = () => ({ none: true }); w.env.AI = { run: async (id, input) => { sent.push({ id, text: input.messages.map((m) => m.content).join('\n') }); return { response: J(reply(sent.length)) }; } };
  const last = async () => { const a = await w.env.OFFICE_DB.prepare('SELECT * FROM pending_actions ORDER BY id DESC LIMIT 1').first(); return a ? JSON.parse(a.payload) : null; }, waiting = async () => (await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM pending_actions').first()).n;
  /** What came of it: the payload held, or the question asked, or what is left. */
  const say = async (text, answer, opts = {}) => {
    sent = []; reply = typeof answer === 'function' ? answer : (n) => (n === 1 ? answer : { capability: null, answer: 'I do not know.' }); const n = await waiting(), o = await A.ask(w.env, opts.as ?? owner, text, T, { history: opts.history ?? [], ...(opts.scope ? { scope: opts.scope } : {}) });
    const made = (await waiting()) > n ? await last() : null; return { held: made, note: o.quick?.kind === 'held' ? o.quick.message : null, asked: o.talk?.asked ? o.talk.text : null, calls: sent.length, first: sent[0], o };
  };
  const move = (jobId, more) => ({ action: 'job.schedule', arguments: { job: `J${jobId}`, ...more } }), SAID = "move sipho's job to two weeks from monday";

  // ---- his own sentence
  let r = await say(SAID, { ask: 'Do you mean Monday 11 January or Monday 18 January?' });
  check(r.asked === 'Do you mean Monday 11 January or Monday 18 January?' && r.held === null && r.calls === 1, `unsure, so it asks (${J([r.asked, r.held, r.calls])})`);
  check(/Today is Mon 28 Dec 2026/.test(r.first.text) && /Mon 18 Jan=2027-01-18/.test(r.first.text) && r.first.text.includes(`J${lounge} | Ward | Lounge floor | Tue 5 Jan 2027 to Thu 7 Jan 2027 (3 days of work) | Sipho Ndlela is on it`) && /P\d+ Sipho Ndlela \(installer\)/.test(r.first.text), 'it was told the date, the calendar, the job, its days, and who Sipho is');
  check(r.first.id.startsWith('@cf/') && R.RESTRICTED_ROUTES.includes('understand.sentence') && R.resolveRoute({ MODEL_ROUTES: J({ '*': 'kimi' }) }, 'understand.sentence').primary === 'deepseek' && R.resolveRoute({}, 'understand.sentence').fallback === null, 'the briefing goes to Cloudflare only, whatever the switch for everything says');
  const talk = [{ role: 'person', text: SAID }, { role: 'office', text: 'Do you mean Monday 11 January or Monday 18 January?' }];
  r = await say('the second one', move(lounge, { start: '2027-01-18' }), { history: talk });
  check(J(r.held) === J({ jobId: lounge, scheduledOn: '2027-01-18', endsOn: '2027-01-20' }) && /I took "two weeks from monday" as Monday 18 January to Wednesday 20 January/.test(r.note), `the answer is understood, his three days stay, and it is said back (${J([r.held, r.note, r.asked])})`);
  r = await say('the 18th', move(lounge, { start: '2027-01-18' }), { history: talk }); check(r.held?.scheduledOn === '2027-01-18' && !/I took/.test(r.note), 'said as a day, the rules read it too and nothing needs saying');
  r = await say(SAID, move(lounge, { start: '2027-01-18' })); check(r.held?.scheduledOn === '2027-01-18' && /I took "two weeks from monday" as Monday 18 January/.test(r.note), `sure of itself: held, and said back so a wrong one is caught (${r.note})`);

  // ---- the rules check the days
  r = await say("Move Ward's lounge to Monday", move(lounge, { start: '2027-01-04' })); check(J(r.held) === J({ jobId: lounge, scheduledOn: '2027-01-04', endsOn: '2027-01-06' }), `both read the same (${J([r.held, r.asked])})`);
  r = await say("Move Ward's lounge to Monday", move(lounge, { start: '2027-01-11' })); check(r.held === null && r.asked === 'Do you mean Monday 11 January to Wednesday 13 January, or Monday 4 January to Wednesday 6 January?', `two readings: asked, with both (${r.asked})`);
  r = await say("Make Ward's lounge four days", move(lounge, { days: 4 })); check(r.held?.endsOn === '2027-01-08', 'a length');
  r = await say("Ward's lounge needs another day", move(lounge, { days: 5 })); check(r.held === null && /^Do you mean/.test(r.asked), `a length it added up wrongly is caught (${r.asked})`);
  r = await say("Change the lounge job for Ward", move(lounge, { start: '2027-01-11' })); check(r.held === null && /Which days should it be\?$/.test(r.asked), `days nobody said are not taken (${r.asked})`);
  r = await say('Move the lounge job to next Friday', move(lounge, { start: '2027-01-01' })); check(r.held === null && r.asked === 'Do you mean Friday 1 January or Friday 8 January?', 'what the rules know can be two days is asked, however sure the model is');
  for (const [why, start] of [['no such day', '2027-02-30'], ['gone by', '2026-12-01'], ['years off', '2031-01-01'], ['no day', 'Monday']]) { r = await say("Move Ward's lounge to Monday", move(lounge, { start })); check(r.held?.scheduledOn !== start && r.calls > 1, `${why}: not taken, and it goes on as before`); }
  r = await say("Take Ward's lounge off the calendar", move(lounge, { off: true })); check(J(r.held) === J({ jobId: lounge, scheduledOn: null }), 'off the calendar');

  // ---- and which job
  r = await say("Move Dube's job to Monday", move(kitchen, { start: '2027-01-04' })); check(r.held === null && r.asked === 'Which one do you mean: Kitchen floor for Dube Interiors (Wednesday 6 January) or Bedroom blinds for Dube Interiors (no day yet)?', `two fit as well, however sure the model is (${r.asked})`);
  r = await say("Move Dube's blinds to Monday", move(blinds, { start: '2027-01-04' })); check(r.held?.jobId === blinds, 'said which');
  r = await say("Move Dube's blinds to Monday", move(kitchen, { start: '2027-01-04' })); check(r.held === null && r.asked !== null, 'another one than the words say is not taken');
  r = await say("Move Khumalo's job to Monday", move(lounge, { start: '2027-01-04' })); check(r.held === null && /^Whose job is that\?$/.test(r.asked), `a job nobody pointed at is not taken (${r.asked})`);
  r = await say('Make it four days', move(lounge, { days: 4 }), { scope: { kind: 'job', id: lounge } }); check(r.held?.endsOn === '2027-01-08', 'on its page nobody has to say');
  r = await say("Sipho's job is done", { action: 'job.complete', arguments: { job: `J${lounge}` } }); check(J(r.held) === J({ jobId: lounge }), 'the job somebody is on is found by their name');
  r = await say("Ward's lounge is not done yet", { action: 'job.complete', arguments: { job: `J${lounge}` } }); check(r.held === null, 'not done changes nothing, whatever the model makes of it');
  r = await say("Move Ward's lounge to Monday", move(9999, { start: '2027-01-04' })); check(r.held === null || r.calls > 1, 'a number that was not in the briefing is not taken');
  const party2 = await party('Sipho Dlamini', 'customer'), his = await job(party2, 'Stairs', { scheduledOn: '2027-01-12' });
  r = await say(SAID, move(lounge, { start: '2027-01-18' })); check(r.held === null && r.asked.includes('Stairs for Sipho Dlamini') && r.asked.includes('Lounge floor for Ward') && r.asked.includes('Sipho Ndlela'), `a customer and an installer of one name: asked which (${r.asked})`);
  await facts.completeJob(w.env, { jobId: his }, CTX);

  // ---- a new job
  r = await say('New job for Dube, patio, two weeks from Monday', { action: 'job.create', arguments: { customer: 'Dube', description: 'patio', start: '2027-01-18' } }); check(J(r.held) === J({ partyId: dube, description: 'patio', scheduledOn: '2027-01-18' }) && /I took/.test(r.note), `a day only the model could place (${J([r.held, r.note, r.asked])})`);
  r = await say('New job for Dube, garage', { action: 'job.create', arguments: { customer: 'Dube', description: 'garage', start: '2027-01-04' } }); check(J(r.held) === J({ partyId: dube, description: 'garage' }), `a day nobody said is left out (${J(r.held)})`);

  // ---- its questions
  for (const [q, why] of [['I have moved it to Monday, okay?', 'claims'], ['Do you mean Tuesday 18 January?', 'a day that is no Tuesday'], [`Is it J${lounge}?`, 'a number of its own'], ['Which one', 'no question'], ['x'.repeat(300) + '?', 'too long']]) check(U.goodQuestion(q, T) === null, `not asked in its words: ${why}`);
  check(U.goodQuestion('Is it Monday 18 January or Friday 1 January?', T) !== null, 'a good one is');
  // what the first real run showed (52405061434)
  check(U.goodQuestion('Which Dube job do you want to move: J2 Kitchen floor (Wed 6 Jan) or J3 (Bedroom blinds, no day yet)? And to which day?', T) === 'Which Dube job do you want to move: Kitchen floor (Wed 6 Jan) or Bedroom blinds, no day yet? And to which day?' && U.goodQuestion('Is it Tue 6 Jan or Wed 6 Jan?', T) === null, 'its own numbers are left out when what they stand for is said, and short days are checked too');
  r = await say('the lounge at ward is running over, give it another two days', move(lounge, { days: 5 })); check(r.held?.endsOn === '2027-01-11', `another two days is two more (${J([r.held, r.asked])})`);
  r = await say("ward can't do the lounge on 5 January, make it 6 January instead", move(lounge, { start: '2027-01-06' })); check(r.held?.scheduledOn === '2027-01-06' && /I took it as Wednesday 6 January/.test(r.note), `two days said: the one it means, said back (${J([r.held, r.note, r.asked])})`);
  r = await say("ward can't do the lounge on 5 January, make it 6 January instead", move(lounge, { start: '2027-01-12' })); check(r.held === null, 'and never a third one');
  r = await say('dube is happy, the kitchen is all done', { action: 'job.complete', arguments: { job: `J${kitchen}` } }); check(r.held?.jobId === kitchen, 'all done is done');
  r = await say('all the jobs are done', { action: 'job.complete', arguments: { job: `J${kitchen}` } }); check(r.held === null, 'all the jobs are done is not one job');
  r = await say(SAID, { ask: 'Do you mean Tuesday 18 January?' }); check(r.asked !== 'Do you mean Tuesday 18 January?' && r.calls > 1, 'a wrong day in its question: it goes on as before');
  r = await say(SAID, () => ({ none: true })); check(r.calls > 1, 'nothing on the list fits: the full list is tried');

  // ---- who sees what, how much, and what is not for it
  const brief = (role) => B.briefing(w.env, { email: 'x', caps: auth.ROLE_CAPABILITIES[role] }, "move sipho's job", T), sees = async (role) => (await brief(role)).text, can = (role) => kit.bundle('engine/permissions.ts', 'perms-b').permissionsFor(auth.ROLE_CAPABILITIES[role]);
  for (const role of Object.keys(auth.ROLE_CAPABILITIES)) { const t = await sees(role), p = can(role); check(/Lounge floor/.test(t) === p.has('job.read') && ((await brief(role)).jobs.length > 0) === p.has('job.read') && /P\d+ Sipho/.test(t) === p.has('party.read'), `${role}: only what they may see`); check(!/R\s?\d|minor|cost|margin|owes/i.test(t), `${role}: no money in it`); }
  check(!(await sees('owner')).includes('Old passage') && (await B.briefing(w.env, owner, "Ward's old passage", T)).text.includes('Old passage'), 'an old job nobody closed is only in it when its customer is named');
  for (let i = 0; i < 120; i++) await job(ward, `Room ${i} of the big block of flats on the corner`, { scheduledOn: eng.capabilities.businessToday() > '2027' ? '2027-02-01' : '2027-01-20' });
  const big = await B.briefing(w.env, owner, "Dube's kitchen", T); check(B.tokensOf(big.text) <= B.MOST_TOKENS && big.leftOut > 0 && /and \d+ more that are not listed/.test(big.text) && /Kitchen floor/.test(big.text), `with 120 more jobs it keeps to its limit, says what it leaves out, and has the one that was named (${B.tokensOf(big.text)} tokens)`);
  r = await say("Move Dube's kitchen to Monday", move(kitchen, { start: '2027-01-04' })); check(r.o.sent <= 4000 && r.held?.jobId === kitchen, `all that is sent stays under 4,000 tokens (${r.o.sent})`);
  const all = await I.usable(w.env, owner), short = S.shortlist(all, "move sipho's job", ['job.create', 'job.schedule', 'job.complete']); check(short.length <= S.MOST_ACTIONS && ['job.create', 'job.schedule', 'job.complete'].every((x) => short.some((e) => e.id === x)) && all.length > 80, 'the short list is short');
  for (const [t, id] of [['How much does Dube owe me?', 'receivables.query'], ['Dube paid R500', 'payment.record'], ['Used 3 boxes of screws', 'stock.issue'], ['Received 40 sheets from Floornet', 'goods.receive'], ['Quote Ward for 40 metres of vinyl', 'quotation.create'], ['Remind me to phone Ward', 'reminder.add'], ['Sipho is off on Friday', 'timeoff.record'], ['Who is Naidoo?', 'parties.find']]) check(S.shortlist(all, t).some((e) => e.id === id), `on the short list: ${t}`);
  for (const t of ['Remind me to move the van', 'Quote Ward for three days of work', 'When is Sipho busy?', 'Dube paid for the job', 'Sipho is off on Friday', 'How much stock do we have?']) check(!U.aboutJobs(t, []), `not for this reader yet: ${t}`);
});
if (require.main === module) kit.standalone(module.exports);
