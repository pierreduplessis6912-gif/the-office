// CAPTURE TO INBOX: a voice note or photo the PERSON says "came in" (intent=inbox) is filed as an inbox message linked to its capture (docs/decisions/capture-to-inbox.md).
//   NEVER ACTED ON  what is said or shown is data: it is never given to the interpreter, so "Record R500 from Mokoena" in a note or a picture makes no held action.
//   ONLY WHAT A PERSON SAYS  a customer/job match happens only when the form names them; otherwise the message waits unmatched. Bad ids are refused before anything is stored.
//   KEPT  the file and capture row exist first; an unheard note or unread photo is still filed, honestly labelled.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine capture inbox', async ({ check }) => {
  const ENV_A = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const SPEECH = { match: /whisper/, raw: true, reply: (input) => ({ text: Buffer.from(input.audio, 'base64').toString('utf8') }) };
  const seen = (text) => ({ match: /Describe exactly what is shown/, raw: true, reply: { choices: [{ message: { content: text } }] } });
  const MODEL = { match: /Record R500 from Mokoena/, reply: call('payment.record', { customer: 'Mokoena', amountCents: 50000 }) };
  const note = (text, extra = {}) => ({ audio: { name: 'n.m4a', type: 'audio/m4a', text }, intent: 'inbox', ...extra });
  const pic = (extra = {}) => ({ photo: { name: 'p.jpg', type: 'image/jpeg', text: 'JPEGBYTES' }, intent: 'inbox', ...extra });
  const send = (path, form, opts = {}) => kit.route({ env: ENV_A, ai: opts.ai || [SPEECH, seen('A note: Record R500 from Mokoena.'), MODEL], before: [SEED], method: 'POST', path, form, role: opts.role || 'accountant' });
  const status = (r) => r.result && r.result.status, body = (r) => (r.result && r.result.body) || {};
  const added = (r, t) => ((r.writes && r.writes[t] && r.writes[t].added) || []);
  const tables = (r) => Object.keys(r.writes || {}).filter((t) => added(r, t).length > 0).sort();
  const puts = (r) => (r.effects || []).filter((e) => e.r2 === 'put');

  // voice, unmatched
  let r = await send('/engine/capture/audio', note('Record R500 from Mokoena.'));
  const msgs = added(r, 'eng_message');
  check(status(r) === 200 && body(r).status === 'filed' && body(r).transcript === 'Record R500 from Mokoena.' && typeof body(r).messageId === 'number' && body(r).matched === null && body(r).matchRefused === undefined && added(r, 'eng_message_match').length === 0, `voice: filed unmatched (got ${status(r)} ${JSON.stringify(body(r)).slice(0, 160)})`);
  check(msgs.length === 1 && msgs[0].channel === 'voice' && msgs[0].direction === 'in' && String(msgs[0].body).includes('Mokoena'), 'voice: one inbound message, channel voice, the words kept');
  check(tables(r).join() === 'captures,eng_event,eng_message' || tables(r).every((t) => ['captures', 'eng_event', 'eng_message'].includes(t)), `voice: nothing but the capture, the message and its event is written, NO held action (got ${tables(r).join(', ')})`);
  check(puts(r).length === 1, 'voice: the file was stored once');

  // photo, unmatched
  r = await send('/engine/capture/photo', pic());
  check(status(r) === 200 && body(r).status === 'filed' && added(r, 'eng_message').length === 1 && added(r, 'eng_message')[0].channel === 'photo' && tables(r).every((t) => ['captures', 'eng_event', 'eng_message'].includes(t)), `photo: filed, nothing acted on (got ${status(r)} ${tables(r).join(', ')})`);

  // an unheard note and an unread photo are still filed
  r = await send('/engine/capture/audio', note('   '));
  check(status(r) === 200 && body(r).status === 'filed' && added(r, 'eng_message').length === 1 && /could not be heard/.test(String(added(r, 'eng_message')[0].body)), 'voice: unheard note still filed, said so');

  // refusals before anything is stored
  for (const [p, f, why] of [['/engine/capture/audio', note('x', { intent: 'bogus' }), 'unknown intent'], ['/engine/capture/audio', note('x', { jobId: '5' }), 'job without customer'], ['/engine/capture/photo', pic({ partyId: '1.5' }), 'non-whole customer'], ['/engine/capture/document', { document: { name: 'd.png', type: 'image/png', text: 'x' }, intent: 'inbox' }, 'document cannot be filed']]) {
    r = await send(p, f);
    check(status(r) === 422 && tables(r).length === 0 && puts(r).length === 0, `${why}: refused, nothing stored (got ${status(r)})`);
  }

  // a person-named customer that does not exist: kept, unmatched, said so
  r = await send('/engine/capture/audio', note('hello', { partyId: '999999' }));
  check(status(r) === 200 && body(r).status === 'filed' && body(r).matched === null && typeof body(r).matchRefused === 'string' && added(r, 'eng_message').length === 1, `unknown customer: filed unmatched with the reason (got ${JSON.stringify(body(r)).slice(0, 160)})`);

  // a person-named customer that exists: matched by that person
  r = await send('/engine/capture/audio', note('Gate is stuck', { partyId: '1' }));
  check(status(r) === 200 && body(r).matched && body(r).matched.partyId === 1 && added(r, 'eng_message_match').length === 1, `named customer: matched (got ${JSON.stringify(body(r)).slice(0, 160)})`);

  // read-only member cannot file
  r = await send('/engine/capture/audio', note('hello'), { role: 'viewer' });
  check(status(r) >= 400 && added(r, 'eng_message').length === 0, `a member without permission files nothing (got ${status(r)})`);

  // THE KEPT FILE SERVED BACK (GET /engine/inbox/file): the same file, only for a member who may see the message; a hidden message answers like a missing one
  const KEPT = { route: true, method: 'POST', path: '/engine/capture/photo', form: pic(), role: 'accountant' };
  const getFile = (qs, role) => kit.route({ env: ENV_A, ai: [SPEECH, seen('A photo.')], before: [SEED, KEPT], method: 'GET', path: `/engine/inbox/file${qs}`, role });
  r = await getFile('?messageId=1', 'owner');
  check(r.result && r.result.status === 200 && String(typeof r.result.body === 'string' ? r.result.body : JSON.stringify(r.result.body)).includes('JPEGBYTES'), `the kept photo is served back to whoever manages the business (got ${r.result && r.result.status})`);
  check(Object.keys(r.writes || {}).filter((t) => added(r, t).length > 0).length === 0, 'serving a file writes nothing');
  for (const who of ['accountant', 'installer']) {
    r = await getFile('?messageId=1', who);
    check(r.result && r.result.status === 404, `${who}: an unmatched message is not theirs to see, so its file answers like a missing one (got ${r.result && r.result.status})`);
  }
  r = await getFile('?messageId=999', 'owner');
  check(r.result && r.result.status === 404, 'a message that does not exist: not found');
  r = await getFile('?messageId=abc', 'owner');
  check(r.result && r.result.status === 422, 'a bad message number is refused');
});
if (require.main === module) kit.standalone(module.exports);
