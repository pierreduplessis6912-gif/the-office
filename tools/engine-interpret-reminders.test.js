// REMINDERS BY SENTENCE (docs/decisions/reminders.md). A SCRIPTED model, so CI never calls a real one. One spoken sentence may hold several things to do and each becomes its own reminder, in the person's OWN words (every word must be in the sentence); a name, a job and a day are
// worked out by the engine and never by the model; one that cannot be resolved refuses the whole sentence so none is half-kept; on a page, what names nobody belongs to the page; a question is never a reminder; asking what is to be done reads the same records.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine interpret (reminders)', async ({ check }) => {
  const ENV_A = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const say = (re, reply) => ({ match: re, reply: () => reply });
  const job = (partyId, description, id) => [{ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: 'job.create', payload: { partyId, description }, transcript: 'seed' } }, { method: 'POST', path: `/actions/${id}/confirm`, role: 'owner', body: {} }];
  const JOBS = [...job(1, 'Lounge floor', 1), ...job(2, 'Shopfront', 2), ...job(2, 'Warehouse', 3)];
  const SCRIPT = [
    say(/dog food and get silicone for Mokoena/, call('reminder.add', { items: [{ what: 'buy dog food' }, { what: 'get silicone', about: 'Mokoena', onJob: true }] })),
    say(/measure for Patel Builders job/, call('reminder.add', { items: [{ what: 'measure', about: 'Patel Builders', onJob: true }] })),
    say(/accountant tomorrow at 8am/, call('reminder.add', { items: [{ what: 'call the accountant', when: 'tomorrow', at: '8am' }] })),
    say(/bank tomorrow at 2:30 pm/, call('reminder.add', { items: [{ what: 'call the bank', when: 'tomorrow', at: '2:30pm' }] })),
    say(/plumber at 8am/, call('reminder.add', { items: [{ what: 'call the plumber', at: '8am' }] })),
    say(/plumber at 11:59pm/, call('reminder.add', { items: [{ what: 'call the plumber', at: '11:59pm' }] })),
    say(/glazier at 12:01am/, call('reminder.add', { items: [{ what: 'call the glazier', when: 'today', at: '12:01am' }] })),   // the model adds a "today" the person did not say
    say(/electrician tomorrow at half past nine/, call('reminder.add', { items: [{ what: 'call the electrician', when: 'tomorrow', at: '9:30' }] })),
    say(/glazier tomorrow at 8/, call('reminder.add', { items: [{ what: 'call the glazier', when: 'tomorrow', at: '8' }] })),
    say(/pet nourishment/, call('reminder.add', { items: [{ what: 'buy pet nourishment' }] })),
    say(/phone Mokoena tomorrow/, call('reminder.add', { items: [{ what: 'phone Mokoena', about: 'Mokoena', when: 'tomorrow' }] })),
    say(/phone Mokoena sometime/, call('reminder.add', { items: [{ what: 'phone Mokoena', about: 'Mokoena', when: 'friday' }] })),
    say(/Do I need to buy dog food\?/, call('reminder.add', { items: [{ what: 'buy dog food' }] })),
    say(/order trims/, call('reminder.add', { items: [{ what: 'order trims' }] })),
    say(/query expenses with the accountant/, call('reminder.add', { items: [{ what: 'query expenses with the accountant' }] })),
    say(/ring Nobody/, call('reminder.add', { items: [{ what: 'ring Nobody', about: 'Nobody' }, { what: 'buy glue' }] })),
    say(/Remember that Mokoena wants grey grout/, call('reminder.add', { items: [{ what: 'Mokoena wants grey grout' }] })),
    say(/call the bank and buy glue with ids/, call('reminder.add', { items: [{ what: 'call the bank', id: 7 }] })),
    say(/What do I need to do\?/, call('reminders.find', {})),
    say(/What do I need for Mokoena\?/, call('reminders.find', { about: 'Mokoena' })),
  ];
  const ask = (text, opts = {}) => kit.route({ env: ENV_A, ai: SCRIPT, before: [SEED, ...JOBS, ...(opts.before || [])], method: 'POST', path: '/engine/interpret', role: opts.role || 'owner', body: { text, ...(opts.scope ? { scope: opts.scope } : {}) } });
  const body = (r) => (r.result && r.result.body) || {};
  const status = (r) => r.result && r.result.status;
  const added = (r, t) => ((r.writes && r.writes[t] && r.writes[t].added) || []).length;
  const said = (text, opts) => ({ method: 'POST', path: '/engine/interpret', role: 'owner', body: { text, ...(opts && opts.scope ? { scope: opts.scope } : {}) } });

  // ---- one sentence, two reminders: the second is on Mokoena's job
  let r = await ask("Remind me to buy dog food and get silicone for Mokoena's job");
  check(status(r) === 200 && body(r).status === 'ok' && added(r, 'eng_reminder') === 2, 'one sentence makes two reminders: ' + JSON.stringify(body(r)).slice(0, 200));
  const res = (body(r).result || {});
  const dog = (res.reminders || []).find((x) => /dog food/.test(x.text)), sil = (res.reminders || []).find((x) => /silicone/.test(x.text));
  check(dog && dog.about === null && dog.text === 'buy dog food', 'the general one is about nothing, in the person\'s own words');
  check(sil && sil.about && sil.about.kind === 'job' && /Mokoena/.test(sil.aboutLabel || ''), 'the other is on the customer\'s job, and the answer names it');
  check(sil && sil.said && /silicone/.test(sil.said), 'each remembers the sentence it came from');

  // ---- a job that cannot be told is asked about; nothing is half-kept
  r = await ask('I need to measure for Patel Builders job');
  check(added(r, 'eng_reminder') === 0 && status(r) >= 400 && /Which job for Patel Builders\?/.test(JSON.stringify(body(r))), 'two open jobs: the engine asks which, and nothing is recorded: ' + JSON.stringify(body(r)).slice(0, 160));

  // ---- the person's own words, a real day, a real name
  r = await ask('Remind me to buy dog food and get silicone for Mokoena and pet nourishment');
  check(added(r, 'eng_reminder') === 0 && body(r).error === 'not_understood', 'words the person did not say are never kept (a model\'s paraphrase)');
  r = await ask('Remind me to phone Mokoena tomorrow');
  const day = ((body(r).result || {}).reminders || [])[0];
  check(added(r, 'eng_reminder') === 1 && day && /^\d{4}-\d{2}-\d{2}$/.test(day.dueOn) && day.about && day.about.kind === 'party', 'a day the sentence says is worked out by the engine, and a name without "job" stays on the customer');
  r = await ask('Remind me to phone Mokoena sometime');
  const t0 = ((body(r).result || {}).reminders || [])[0];
  check(added(r, 'eng_reminder') === 1 && t0 && t0.dueOn === null, 'a day the sentence did not say is never invented by the model: it is dropped and the reminder has no day');
  r = await ask('I need to ring Nobody and buy glue');
  check(added(r, 'eng_reminder') === 0 && status(r) >= 400 && /no customer or supplier called Nobody/i.test(JSON.stringify(body(r))), 'a name that is nobody refuses the WHOLE sentence: the glue is not kept either');
  r = await ask('Remind me to call the bank and buy glue with ids');
  check(added(r, 'eng_reminder') === 0 && body(r).error === 'not_understood', 'a field the entry does not have (an id) is not understood');

  // ---- a time: only the engine reads it, only as the sentence says it, only with a day
  r = await ask('Remind me to call the accountant tomorrow at 8am');
  const t1 = ((body(r).result || {}).reminders || [])[0];
  check(added(r, 'eng_reminder') === 1 && t1 && t1.dueTime === '08:00' && /^\d{4}-\d{2}-\d{2}$/.test(t1.dueOn), 'a time the sentence says (8am) is kept as 08:00 on the day');
  r = await ask('Remind me to call the bank tomorrow at 2:30 pm');
  const t2 = ((body(r).result || {}).reminders || [])[0];
  check(t2 && t2.dueTime === '14:30', 'pm is read by the engine (2:30 pm is 14:30), spaces and all');
  // a time with no day is today, or tomorrow when that minute has already gone by (the business clock is SAST)
  const dayAfter = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const sastDay = (plus) => dayAfter(t1.dueOn, plus - 1);   // the engine's own today, from the 'tomorrow' above
  r = await ask('Remind me to call the plumber at 11:59pm');
  const t3 = ((body(r).result || {}).reminders || [])[0];
  check(added(r, 'eng_reminder') === 1 && t3 && t3.dueTime === '23:59' && t3.dueOn === sastDay(0), 'a time with no day is today');
  r = await ask('Remind me to call the glazier at 12:01am');
  const t4 = ((body(r).result || {}).reminders || [])[0];
  check(added(r, 'eng_reminder') === 1 && t4 && t4.dueTime === '00:01' && t4.dueOn === sastDay(1), 'a time already gone by today means tomorrow');
  r = await ask('Remind me to call the electrician tomorrow at half past nine');
  check(added(r, 'eng_reminder') === 0 && body(r).error === 'not_understood', 'a time the sentence did not say in that form is never invented');
  r = await ask('Remind me to call the glazier tomorrow at 8');
  check(added(r, 'eng_reminder') === 0 && body(r).error === 'not_understood', 'a bare 8 (morning or evening?) is not guessed');

  // ---- questions and plain remembering are not reminders
  r = await ask('Do I need to buy dog food?');
  check(added(r, 'eng_reminder') === 0 && body(r).error === 'not_understood', 'a question is never a reminder, even when the model chose one');
  r = await ask('Remember that Mokoena wants grey grout');
  check(added(r, 'eng_reminder') === 0 && body(r).error === 'not_understood', 'a sentence that only asks to remember something is not a reminder');

  // ---- on a page
  r = await ask('Remind me to order trims', { scope: { kind: 'invoice', id: 1 } });
  const onInv = ((body(r).result || {}).reminders || [])[0];
  check(added(r, 'eng_reminder') === 1 && onInv && onInv.about.kind === 'document' && onInv.about.id === 1, 'on an invoice, what names nobody belongs to that invoice');
  r = await ask('Remind me to order trims');
  check(((body(r).result || {}).reminders || [])[0].about === null, 'off a page the same sentence is a general reminder');
  r = await ask('I need to query expenses with the accountant', { scope: { kind: 'report', key: 'profit_and_loss' } });
  const onPage = ((body(r).result || {}).reminders || [])[0];
  check(added(r, 'eng_reminder') === 1 && onPage.about.kind === 'page' && onPage.about.key === 'profit_and_loss' && onPage.aboutLabel === 'Profit and loss', 'on the profit and loss page it belongs to that page, named in words');
  r = await ask('Remind me to order trims', { scope: { kind: 'payment', id: 1 } });
  check(added(r, 'eng_reminder') === 0 && body(r).error === 'needs_page', 'a payment cannot hold a reminder: the person is told to ask from its invoice');
  for (const bad of [{ kind: 'report' }, { kind: 'report', key: 'Not A Key' }, { kind: 'report', id: 3, key: 7 }]) {
    r = await ask('Remind me to order trims', { scope: bad });
    check(status(r) === 422 && added(r, 'eng_reminder') === 0, 'a report page without a plain key is refused: ' + JSON.stringify(bad));
  }

  // ---- asking what is to be done
  const MADE = [said("Remind me to buy dog food and get silicone for Mokoena's job"), said('Remind me to order trims', { scope: { kind: 'invoice', id: 1 } })];
  r = await ask('What do I need to do?', { before: MADE });
  check(status(r) === 200 && (body(r).result || {}).measure === 'reminders' && (body(r).result.reminders || []).length === 3, 'asking what is to be done lists them all (the same records the app shows)');
  r = await ask('What do I need for Mokoena?', { before: MADE });
  const mine = ((body(r).result || {}).reminders || []);
  check(mine.length === 2 && mine.some((x) => /silicone/.test(x.text)) && mine.some((x) => /trims/.test(x.text)), 'asking about a customer lists what is on the customer, its jobs and its invoices (Mokoena\'s invoice holds the trims)');

  // ---- the model is shown the entries and no business data
  const probe = []; await kit.route({ env: ENV_A, ai: [{ match: /./, reply: (i) => { probe.push(i); return JSON.stringify({ capability: null }); } }], before: [SEED, ...JOBS], method: 'POST', path: '/engine/interpret', role: 'owner', body: { text: 'Hello' } });
  const sys = ((probe[0] || { messages: [] }).messages.find((m) => m.role === 'system') || {}).content || '';
  check(sys.includes('reminder.add') && sys.includes('reminders.find') && !/Mokoena|Patel|Lounge floor/.test(JSON.stringify(probe[0])), 'the model is offered the two entries and shown no business data');
});

if (require.main === module) kit.standalone(module.exports);
