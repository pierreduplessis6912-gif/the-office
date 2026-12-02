// THE INBOX (worker/src/engine/inbox.ts, facts.ts addMessage/matchMessage, migration 0013, docs/decisions/inbox.md). Pinned: what arrives on any channel is kept in the words it arrived in, as a fact with who recorded it; the engine matches ONLY on what is certain
// (the sender's own phone or email is exactly one customer's or supplier's; a job the message names that is theirs), a name alone is only a suggestion, an address two parties share is never guessed; a person can say where a message belongs and the newest decision wins
// with the old one kept in the history; a message is shown only to someone who may see the customer it belongs to, an unmatched one only to whoever manages the business, and a hidden one answers like a missing one; nothing is edited; the books are untouched.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine inbox', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity, inbox } = eng;
  const auth = kit.bundle('auth.ts', 'authinbox');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const sales = { email: 'sales@example.com', caps: ['can_make_quotes'] };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const find = async (m, p) => (await operations.invokeRead(w.env, m, 'inbox.find', p || {}));
  const rows = async (m, p) => ((await find(m, p)).result || {}).messages || [];

  const mok = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mokoena Properties', roles: ['customer'], contact: { email: 'Info@Mokoena.co.za', phone: '+27 82 123 4567' } }, CTX)).id;
  const nko = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Nkosi Properties', roles: ['customer'], contact: { phone: '082 999 0000' } }, CTX)).id;
  const twin1 = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Twin One', roles: ['customer'], contact: { phone: '031 555 0101' } }, CTX)).id;
  await facts.recordParty(w.env, { kind: 'organisation', name: 'Twin Two', roles: ['customer'], contact: { phone: '+27 31 555 0101' } }, CTX);
  const job = (await facts.createJob(w.env, { partyId: mok, description: 'Lounge floor' }, CTX)).jobId;
  const nkoJob = (await facts.createJob(w.env, { partyId: nko, description: 'Deck' }, CTX)).jobId;

  // ---- addresses meet however they are written
  check(inbox.phoneKey('+27 82 123 4567') === inbox.phoneKey('082 123 4567') && inbox.phoneKey('27821234567') === inbox.phoneKey('(082) 123-4567'), 'one phone number written four ways is one number');
  check(inbox.phoneKey('12') === null && inbox.emailKey('not an email') === null && inbox.emailKey(' A@B.co ') === 'a@b.co', 'a short number or a non-email is no address; an email is compared in lower case');

  // ---- what arrives is kept as it arrived
  const a = await facts.addMessage(w.env, { channel: 'whatsapp', fromName: 'Thandi', fromAddress: '0821234567', body: 'Hi, can you come Thursday to measure?\n\n  Thanks' }, CTX);
  check(a.messageId > 0 && a.eventId > 0 && a.matched && a.matched.partyId === mok && a.matched.jobId === null, 'a WhatsApp from a number on file is kept and matched to that customer');
  const kept = (await rows(owner))[0];
  check(kept.channel === 'whatsapp' && kept.direction === 'in' && kept.body === 'Hi, can you come Thursday to measure?\nThanks' && kept.recordedBy === 'owner@example.com' && kept.match.basis === 'contact', 'it says what channel, which way, its words (tidied of blank lines only), who recorded it and why it was matched');
  const b = await facts.addMessage(w.env, { channel: 'email', fromName: 'Mokoena accounts', fromAddress: 'INFO@mokoena.co.za', subject: 'Job #' + job + ' invoice query', body: 'About job #' + job + ': the invoice total looks high.' }, CTX);
  check(b.matched && b.matched.partyId === mok && b.matched.jobId === job, 'an email from the address on file that names the customer\'s own job is matched to the customer AND the job');
  const c = await facts.addMessage(w.env, { channel: 'email', fromAddress: 'info@mokoena.co.za', body: 'Please see job ' + nkoJob + ' for details' }, CTX);
  check(c.matched && c.matched.partyId === mok && c.matched.jobId === null, 'a job number that belongs to someone else is never attached');

  // ---- what is not certain waits for a person
  const d = await facts.addMessage(w.env, { channel: 'sms', fromName: 'Nkosi Properties', fromAddress: '0713334444', body: 'We have a new unit to quote' }, CTX);
  check(d.matched === null && d.suggestions.length === 1 && d.suggestions[0].partyId === nko && d.suggestions[0].why === 'name', 'a sender known only by name is a SUGGESTION, never a match');
  const e = await facts.addMessage(w.env, { channel: 'call', fromAddress: '0315550101', body: 'Rang about the quote' }, CTX);
  check(e.matched === null && twin1 > 0, 'a phone number two customers share is never guessed');
  const f = await facts.addMessage(w.env, { channel: 'photo', body: 'Photo of the cracked tile outside' }, CTX);
  check(f.matched === null && f.suggestions.length === 0, 'a photo with no sender and no name waits for a person');

  // ---- refusals
  for (const [why, input] of [['an unknown channel', { channel: 'carrier-pigeon', body: 'x' }], ['a direction that is neither', { channel: 'sms', direction: 'sideways', body: 'x' }], ['an empty body', { channel: 'sms', body: '  \n ' }], ['a missing body', { channel: 'sms' }], ['a huge body', { channel: 'sms', body: 'x'.repeat(8001) }], ['a time in the future', { channel: 'sms', body: 'x', receivedAt: '2099-01-01T00:00:00Z' }], ['a time that is not a time', { channel: 'sms', body: 'x', receivedAt: 'yesterday' }]]) {
    check(await codeOf(() => facts.addMessage(w.env, input, CTX)) === 'invalid_input', `${why} is refused`);
  }

  // ---- finding
  check((await rows(owner)).length === 6, 'the owner finds all six messages, newest first');
  check((await rows(owner))[0].id > (await rows(owner))[5].id, 'newest first');
  check((await rows(owner, { status: 'unmatched' })).length === 3 && (await rows(owner, { status: 'matched' })).length === 3, 'matched and unmatched are told apart');
  check((await rows(owner, { partyId: mok })).length === 3 && (await rows(owner, { jobId: job })).length === 1, 'by customer, and by job');
  check((await rows(owner, { channel: 'email' })).length === 2, 'by channel');
  check((await rows(owner, { q: 'tile cracked' })).length === 1 && (await rows(owner, { q: 'tile unicorn' })).length === 0, 'by words: every word must be there, anywhere in the body, any case');
  check((await find(owner)).result.unmatchedCount === 3, 'the count of messages still waiting for a person is part of every answer');
  check((await find(owner, { partyId: 9999 })).status === 'refused' && (await find(owner, { status: 'sideways' })).status === 'refused' && (await find(owner, { zzz: 1 })).status === 'refused', 'an unknown customer, status or field is refused');

  // ---- a person decides
  check(await codeOf(() => facts.matchMessage(w.env, { messageId: 9999, partyId: nko }, CTX)) === 'not_found' && await codeOf(() => facts.matchMessage(w.env, { messageId: d.messageId, partyId: 9999 }, CTX)) === 'not_found', 'matching an unknown message or customer is refused');
  check(await codeOf(() => facts.matchMessage(w.env, { messageId: d.messageId, partyId: nko, jobId: job }, CTX)) === 'invalid_input', 'a job that is not the customer\'s cannot be attached');
  await facts.matchMessage(w.env, { messageId: d.messageId, partyId: nko, jobId: nkoJob }, CTX);
  const decided = (await rows(owner, { partyId: nko }))[0];
  check(decided.id === d.messageId && decided.match.basis === 'person' && decided.match.jobId === nkoJob && decided.match.by === 'owner@example.com', 'a person\'s decision is recorded as theirs, with who said it');
  await facts.matchMessage(w.env, { messageId: d.messageId, partyId: mok }, { ...CTX, actorEmail: 'office@example.com' });
  check((await rows(owner, { partyId: nko })).length === 0 && (await rows(owner, { partyId: mok })).some((m) => m.id === d.messageId && m.match.by === 'office@example.com'), 'the newest decision is the current one');
  check((await w.env.OFFICE_DB.prepare("SELECT COUNT(*) AS n FROM eng_message_match WHERE message_id = ?").bind(d.messageId).first()).n === 2, 'and the earlier decision is kept, not edited');
  check((await find(owner)).result.unmatchedCount === 2, 'a message that has been matched leaves the waiting count');

  // ---- who may see what
  check((await rows(sales)).length === 0, 'someone who may not see the customers, and does not manage the business, sees no message (not even that there are some)');
  check((await operations.invokeRead(w.env, sales, 'inbox.find', { partyId: mok })).status === 'refused' || (await rows(sales, { partyId: mok })).length === 0, 'and asking about the customer finds nothing');
  const hist = (await operations.invokeRead(w.env, owner, 'receivables.query', { partyName: 'Mokoena Properties' })).status;
  check(hist === 'ok', 'the customer\'s own record still reads as before');
  const rec = await eng.records.recordView(w.env, { perms: new Set(auth.ROLE_CAPABILITIES.owner && eng.permissions.permissionsFor(auth.ROLE_CAPABILITIES.owner)), available: new Set(capabilities.CAPABILITY_IDS), email: 'owner@example.com' }, { kind: 'party', id: mok });
  check(rec && rec.history.some((h) => /message\.received/.test(h.type || h.what || JSON.stringify(h))) , 'a customer\'s history shows the messages that arrived from them');

  // ---- the owner is told what is still unmatched (Needs attention)
  await facts.addMessage(w.env, { channel: 'email', direction: 'out', fromName: 'Us', body: 'Our reply to nobody in particular' }, CTX);
  const waiting = (await find(owner, { status: 'unmatched' })).result.messages.filter((m) => m.direction === 'in');
  const att = await operations.invokeRead(w.env, owner, 'attention.find', {});
  const msgItems = (att.result.items || []).filter((i) => i.kind === 'message_unmatched');
  check(att.status === 'ok' && waiting.length >= 1 && msgItems.length === waiting.length && msgItems.every((i) => i.ref && i.ref.kind === 'message'), 'Needs attention lists each message that arrived and nobody has been matched to, one item each (not the ones we sent)');
  const salesAtt = await operations.invokeRead(w.env, sales, 'attention.find', {});
  check(salesAtt.status === 'ok' && !(salesAtt.result.items || []).some((i) => i.kind === 'message_unmatched'), 'and only the owner is told: someone who may not see unmatched messages is not (and the list still answers them)');
  const before = msgItems.length;
  await facts.matchMessage(w.env, { messageId: msgItems[0].ref.id, partyId: mok }, CTX);
  check((await operations.invokeRead(w.env, owner, 'attention.find', {})).result.items.filter((i) => i.kind === 'message_unmatched').length === before - 1, 'a message leaves the list when a person matches it');

  // ---- nothing else moved
  const ev = await w.env.OFFICE_DB.prepare("SELECT type, COUNT(*) AS n FROM eng_event WHERE type LIKE 'message.%' GROUP BY type").all();
  const byType = Object.fromEntries((ev.results || []).map((r) => [r.type, r.n]));
  check(byType['message.received'] === 7 && byType['message.matched'] === 6, 'seven messages arrived (one of them ours, going out); six matches were recorded (three by contact, three by a person)');
  const books = await w.env.OFFICE_DB.prepare("SELECT COUNT(*) AS n FROM eng_journal_entry").first();
  check(books.n === 0, 'no entry in the books was made by any of it');
  const v = await verifyIntegrity(w.env);
  check(v.ok === true, 'the integrity verifier is still clean');
});

if (require.main === module) kit.standalone(module.exports);
