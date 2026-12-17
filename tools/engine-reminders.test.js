// REMINDERS (worker/src/engine/reminders.ts, reminder-acts.ts, facts.ts addReminders/setReminderState, migration 0019). Pinned: a reminder is a recorded fact with who said it, their words and the sentence it came from; several from one sentence are all kept or none; it can be about a customer, document, job or page, or nothing;
// the same reminder shows on the record it is about and on the list of everything, and ticking it once ticks it everywhere; done, dropped, reopened and moved are LATER events and nothing is edited; a reminder is seen only by someone who may see what it is about, and a hidden record answers exactly like a missing one;
// a general reminder is its author's (and the owner's); a day is a real date; overdue is derived; ordering puts what is late first.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine reminders', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, reminderActs, verifyIntegrity } = eng;
  const auth = kit.bundle('auth.ts', 'authrem');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const sales = { email: 'sales@example.com', caps: ['can_make_quotes'] };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const find = async (m, p) => (await operations.invokeRead(w.env, m, 'reminders.find', { asOf: '2026-12-17', ...(p || {}) }));
  const list = async (m, p) => { const r = await find(m, p); return r.status === 'ok' ? r.result.reminders : []; };
  const add = (m, items, said) => reminderActs.remindFor(w.env, m, { items, said: said || null, channel: 'assistant' }, 'test');
  const act = (m, id, action, extra) => reminderActs.actOnReminder(w.env, m, { reminderId: id, action, ...(extra || {}) }, 'test');

  const naidoo = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Naidoo Interiors', roles: ['customer'] }, CTX)).id;
  const mkize = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mkize Projects', roles: ['customer'] }, CTX)).id;
  const job = (await facts.createJob(w.env, { partyId: naidoo, description: 'Lounge floor' }, CTX)).jobId ?? (await facts.createJob(w.env, { partyId: naidoo, description: 'Lounge floor two' }, CTX)).jobId;
  const jobs = (await operations.invokeRead(w.env, owner, 'jobs.find', { status: 'open' })).result;
  const jobId = (jobs.jobs || jobs)[0].id;
  const inv = await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: mkize, currency: 'ZAR', issuedOn: '2026-11-20', lines: [{ description: 'Blinds', quantityMilli: 1000, unit: null, unitPriceMinor: 100000, taxBp: 1500 }] }, CTX);

  // ---- several from one sentence: all kept, each with the sentence, none lost
  const said = 'I need to buy dog food and get silicone for Naidoo job';
  const made = await add(owner, [{ text: 'buy dog food' }, { text: 'get silicone', about: { kind: 'job', id: jobId } }], said);
  check(made.reminders.length === 2 && made.reminders.every((m) => m.reminderId > 0 && m.eventId > 0), 'two reminders from one sentence are both recorded');
  const all = await list(owner);
  check(all.length === 2 && all.every((r) => r.said === said && r.author === 'owner@example.com' && r.status === 'open'), 'each says who, and the sentence it came from');
  check(all.find((r) => r.text === 'buy dog food').about === null && all.find((r) => r.text === 'get silicone').about.kind === 'job', 'the general one is about nothing, the other is about the job');
  check(all.find((r) => r.text === 'get silicone').aboutLabel.includes('Naidoo'), 'the job is named for the person (customer and work)');

  // ---- all or none
  const before = (await list(owner)).length;
  check(await codeOf(() => add(owner, [{ text: 'fine one' }, { text: '   ' }])) === 'invalid_input', 'one empty reminder refuses the whole sentence');
  check(await codeOf(() => add(owner, [{ text: 'fine' }, { text: 'about a ghost', about: { kind: 'party', id: 9999 } }])) === 'not_found', 'a record that does not exist refuses the whole sentence');
  check((await list(owner)).length === before, 'a refused sentence leaves nothing behind');
  check(await codeOf(() => add(owner, [])) === 'invalid_input' && await codeOf(() => add(owner, Array.from({ length: 11 }, (_, i) => ({ text: 'thing ' + i })))) === 'invalid_input', 'none, or too many, are refused');
  check(await codeOf(() => add(owner, [{ text: 'x'.repeat(301) }])) === 'invalid_input', 'a very long reminder is refused with a clear limit');
  check(await codeOf(() => add(owner, [{ text: 'call him', dueOn: '2026-02-30' }])) === 'invalid_input', 'a day must be a real date');
  check(await codeOf(() => add(owner, [{ text: 'call him', about: { kind: 'planet', id: 1 } }])) === 'invalid_input', 'an unknown kind of record is refused');
  check(await codeOf(() => add(owner, [{ text: 'check it', about: { kind: 'page', key: 'Not A Key' } }])) === 'invalid_input', 'a page needs a plain key');

  // ---- on a page: an invoice and a report
  const trims = (await add(owner, [{ text: 'order trims', about: { kind: 'document', id: inv.id } }])).reminders[0].reminderId;
  const acct = (await add(owner, [{ text: 'query expenses with the accountant', about: { kind: 'page', key: 'profit_and_loss' } }])).reminders[0].reminderId;
  const onInvoice = await list(owner, { aboutKind: 'document', aboutId: inv.id });
  check(onInvoice.length === 1 && onInvoice[0].id === trims, 'the invoice shows only its own reminder');
  const onPage = await list(owner, { aboutKind: 'page', aboutKey: 'profit_and_loss' });
  check(onPage.length === 1 && onPage[0].id === acct && onPage[0].aboutLabel === 'Profit and loss', 'the profit and loss page shows only its own, named in words');
  check((await list(owner)).length === 4, 'the list of everything holds all four');
  check((await list(owner, { aboutKind: 'job', aboutId: jobId })).length === 1, 'the job shows the silicone');

  // ---- one record, several views: ticking it once ticks it everywhere
  await act(owner, trims, 'done');
  check((await list(owner, { aboutKind: 'document', aboutId: inv.id })).length === 0 && (await list(owner)).length === 3, 'done leaves the invoice and the list');
  check((await list(owner, { aboutKind: 'document', aboutId: inv.id, status: 'done' }))[0].closedBy === 'owner@example.com', 'it is found among the done, with who did it');
  check(await codeOf(() => act(owner, trims, 'done')) === 'invalid_state', 'doing it twice is refused');
  await act(owner, trims, 'reopened');
  check((await list(owner)).length === 4, 'reopened, it is back everywhere');
  await act(owner, trims, 'dropped', { reason: 'ordered by phone' });
  const dropped = (await list(owner, { status: 'dropped' }))[0];
  check(dropped.id === trims && dropped.reason === 'ordered by phone' && (await list(owner)).length === 3, 'dropped is its own state, with the reason, not the same as done');
  check(await codeOf(() => act(owner, 9999, 'done')) === 'not_found' && await codeOf(() => act(owner, trims, 'reopened').then(() => act(owner, trims, 'reopened'))) === 'invalid_state', 'a reminder that is not there, or one already open, is refused');

  // ---- days: moved is a later event, overdue is derived, late comes first
  const late = (await add(owner, [{ text: 'chase the tile order', dueOn: '2026-12-10' }])).reminders[0].reminderId;
  const soon = (await add(owner, [{ text: 'measure the Ballito flat', dueOn: '2026-12-20' }])).reminders[0].reminderId;
  const order = (await list(owner)).map((r) => r.id);
  check(order[0] === late && order[1] === soon, 'what is late comes first, then by day, then what has no day');
  check((await list(owner)).find((r) => r.id === late).overdue === true && (await list(owner)).find((r) => r.id === soon).overdue === false, 'overdue is worked out from the day, not stored');
  const c1 = (await find(owner)).result.counts;
  check(c1.dueNow === 1 && c1.undated === 4 && c1.open === 6, 'the counts: open, due now or late, and with no day ' + JSON.stringify(c1));
  await act(owner, late, 'moved', { dueOn: '2026-12-19' });
  check((await list(owner)).find((r) => r.id === late).dueOn === '2026-12-19' && (await list(owner)).find((r) => r.id === late).overdue === false, 'moving a day takes it out of overdue');
  await act(owner, late, 'moved', { dueOn: null });
  check((await list(owner)).find((r) => r.id === late).dueOn === null, 'a day can be taken away');
  check(await codeOf(() => act(owner, late, 'moved', { dueOn: 'next week' })) === 'invalid_input', 'a moved day must be a real date');
  // ---- a time of day: optional, only with a day, moved like the day, never edited
  await act(owner, late, 'moved', { dueOn: '2026-12-19', dueTime: '08:30' });
  const timed = (await list(owner)).find((r) => r.id === late);
  check(timed.dueOn === '2026-12-19' && timed.dueTime === '08:30', 'a reminder can be moved to a day AND a time');
  check(await codeOf(() => act(owner, late, 'moved', { dueOn: '2026-12-19', dueTime: '25:00' })) === 'invalid_input' && await codeOf(() => act(owner, late, 'moved', { dueOn: '2026-12-19', dueTime: '8am' })) === 'invalid_input', 'a time must be a real 24-hour HH:MM');
  check(await codeOf(() => act(owner, late, 'moved', { dueOn: null, dueTime: '08:30' })) === 'invalid_input', 'a time needs a day');
  await act(owner, late, 'moved', { dueOn: '2026-12-19' });
  check((await list(owner)).find((r) => r.id === late).dueTime === null, 'moving to a day alone makes it all-day again');
  await act(owner, late, 'moved', { dueOn: null });
  check((await list(owner)).find((r) => r.id === late).dueTime === null && (await list(owner)).find((r) => r.id === late).dueOn === null, 'taking the day away takes the time too');

  // ---- who may see: a hidden record answers like a missing one; a general reminder is its author's
  check(await codeOf(() => add(sales, [{ text: 'ring Mkize', about: { kind: 'party', id: mkize } }])) === 'not_found' && await codeOf(() => add(sales, [{ text: 'ring a ghost', about: { kind: 'party', id: 9999 } }])) === 'not_found', 'a member who may not see a customer cannot attach to it, and it answers like a customer that is not there');
  const general = async (m) => (await list(m)).filter((r) => r.about === null);
  check((await general(sales)).length === 0, 'a member sees none of the owner\'s general reminders');
  await add(sales, [{ text: 'wash the van' }]);
  check((await general(sales)).length === 1 && (await general(sales))[0].text === 'wash the van', 'a member sees their own general reminder');
  check((await list(owner)).some((r) => r.text === 'wash the van'), 'the owner sees it too');
  check((await general({ email: 'else@example.com', caps: ['can_make_quotes'] })).length === 0, 'another member does not');
  const vanId = (await general(sales))[0].id;
  check(await codeOf(() => act({ email: 'else@example.com', caps: ['can_make_quotes'] }, vanId, 'done')) === 'not_found', 'someone who cannot see it cannot tick it, and it answers like one that is not there');
  check((await list(sales, { aboutKind: 'job', aboutId: jobId })).length === 1, 'a member who may see jobs sees the job\'s reminders');
  check((await list(sales, { aboutKind: 'page', aboutKey: 'profit_and_loss' })).length === 0, 'the profit and loss page\'s reminders need the right to read the books');
  const hid = await find(sales, { aboutKind: 'party', aboutId: 9999 }); const hid2 = await find(sales, { aboutKind: 'party', aboutId: mkize });
  check(hid.status === 'ok' && hid2.status === 'ok' && hid.result.reminders.length === 0 && hid2.result.reminders.length === 0, 'asking about a customer you may not see lists nothing, exactly like one that is not there');

  // ---- the read refuses stray or half-given fields
  check((await find(owner, { surprise: 1 })).status !== 'ok' && (await find(owner, { aboutKind: 'document' })).status !== 'ok' && (await find(owner, { aboutId: 3 })).status !== 'ok' && (await find(owner, { status: 'later' })).status !== 'ok', 'stray, half-given or unknown fields are refused');

  // ---- nothing is edited
  const raw = (await w.env.OFFICE_DB.prepare("SELECT type, COUNT(*) AS n FROM eng_event WHERE type LIKE 'reminder.%' GROUP BY type").all()).results;
  const n = Object.fromEntries(raw.map((r) => [r.type, r.n]));
  check(n['reminder.added'] === 7 && n['reminder.done'] === 1 && n['reminder.dropped'] === 1 && n['reminder.reopened'] === 2 && n['reminder.moved'] === 5, 'every change is a later event: ' + JSON.stringify(n));

  // ---- what is due shows in "needs attention" (and so in the 06:00 phone summary); a reminder with no day does not
  const att = (await operations.invokeRead(w.env, owner, 'attention.find', { asOf: '2026-12-17' }));
  const dueItems = ((att.result || {}).items || []).filter((i) => i.kind === 'reminder_due');
  await act(owner, soon, 'moved', { dueOn: '2026-12-17' });
  const att2 = (await operations.invokeRead(w.env, owner, 'attention.find', { asOf: '2026-12-17' }));
  const dueItems2 = ((att2.result || {}).items || []).filter((i) => i.kind === 'reminder_due');
  check(att.status === 'ok' && dueItems.length === 0 && dueItems2.length === 1 && dueItems2[0].title === 'measure the Ballito flat' && /Due today/.test(dueItems2[0].detail) && dueItems2[0].ref.kind === 'reminder', 'a reminder due today is listed in the owner\'s needs-attention, in their own words, and one with no day is not');
  await act(owner, soon, 'moved', { dueOn: '2026-12-15' });
  const dueItems3 = (((await operations.invokeRead(w.env, owner, 'attention.find', { asOf: '2026-12-17' })).result || {}).items || []).filter((i) => i.kind === 'reminder_due');
  check(dueItems3.length === 1 && /2 days ago/.test(dueItems3[0].detail), 'a late one says how late');
  check((((await operations.invokeRead(w.env, sales, 'attention.find', { asOf: '2026-12-17' })).result || {}).items || []).every((i) => i.kind !== 'reminder_due'), 'a member who may not see what it is about is not told');
  const v = await verifyIntegrity(w.env);
  check(v.ok === true, 'the integrity check passes with reminders in the books' + (v.ok ? '' : ': ' + JSON.stringify(v.problems || v).slice(0, 200)));
});

if (require.main === module) kit.standalone(module.exports);
