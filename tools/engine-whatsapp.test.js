// THE WHATSAPP DOOR (worker/src/engine/whatsapp.ts, migration 0018, docs/decisions/whatsapp-adapter.md). Pinned: nothing is accepted unless the three settings are there AND the call is signed by Meta over the exact bytes; Meta's one-off check
// is answered only with the shared word; a message for another number is ignored; a message Meta sends twice is kept ONCE; a sender whose own number is on file is matched (basis contact), anyone else waits for a person; a photo, a voice note
// and a document are kept as a line saying so (never dropped, never pretended kept); status updates and reactions are not messages; nothing is written for a refused call; the books are untouched.
const kit = require('./engine-kit.js');
const crypto = require('crypto');

module.exports = kit.guard('engine whatsapp door', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity, inbox, whatsapp } = eng;
  const auth = kit.bundle('auth.ts', 'authwhatsapp');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const SECRET = 'app-secret-123', VERIFY = 'verify-word', NUMBER = '1055551234';
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const env = { ...w.env, WHATSAPP_APP_SECRET: SECRET, WHATSAPP_VERIFY_TOKEN: VERIFY, WHATSAPP_PHONE_NUMBER_ID: NUMBER };
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const mok = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mokoena Properties', roles: ['customer'], contact: { phone: '082 123 4567' } }, CTX)).id;
  const sign = (raw, secret = SECRET) => 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const hook = (messages, extra = {}, number = NUMBER, contacts = []) => ({ object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '27790000000', phone_number_id: number }, contacts, messages, ...extra } }] }] });
  const post = async (payload, { sig, e = env, raw } = {}) => { const body = raw !== undefined ? raw : JSON.stringify(payload); const headers = { 'Content-Type': 'application/json' }; if (sig !== null) headers['X-Hub-Signature-256'] = sig === undefined ? sign(body) : sig; const r = await whatsapp.handleWhatsapp(new Request('https://office.example/channels/whatsapp', { method: 'POST', headers, body }), e); let j = {}; try { j = await r.json(); } catch (x) {} return { status: r.status, body: j }; };
  const get = async (q, e = env) => { const r = await whatsapp.handleWhatsapp(new Request('https://office.example/channels/whatsapp?' + q), e); return { status: r.status, text: await r.text() }; };
  const msgs = async () => ((await operations.invokeRead(w.env, owner, 'inbox.find', { limit: 50 })).result || {}).messages || [];
  const count = async () => Number((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_message').first()).n);
  const text = (id, from, body, extra = {}) => ({ id, from, timestamp: String(Math.floor(Date.now() / 1000) - 60), type: 'text', text: { body }, ...extra });

  // ---- not set up, and Meta's one-off check
  check((await post(hook([text('wamid.0', '27821234567', 'hi')]), { e: { ...w.env } })).status === 503, 'without the three settings the door answers "not set up" and keeps nothing');
  check((await post(hook([text('wamid.0', '27821234567', 'hi')]), { e: { ...env, WHATSAPP_APP_SECRET: '' } })).status === 503, 'a missing secret is the same, never an open door');
  let g = await get(`hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=12345`);
  check(g.status === 200 && g.text === '12345', "Meta's one-off check is answered with its own number back when the word is right");
  check((await get(`hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345`)).status === 403 && (await get(`hub.mode=unsubscribe&hub.verify_token=${VERIFY}&hub.challenge=1`)).status === 403 && (await get(`hub.mode=subscribe&hub.verify_token=${VERIFY}`)).status === 403, 'a wrong word, a wrong mode or no challenge is refused');

  // ---- the signature
  const good = hook([text('wamid.1', '27821234567', 'Is the floor still on for Monday?')], {}, NUMBER, [{ wa_id: '27821234567', profile: { name: 'Mokoena' } }]);
  check((await post(good, { sig: null })).status === 403 && (await post(good, { sig: 'sha256=' + '0'.repeat(64) })).status === 403 && (await post(good, { sig: sign(JSON.stringify(good), 'other-secret') })).status === 403, 'no signature, a wrong signature, or one made with another secret is refused');
  check((await post(good, { sig: sign('{"something":"else"}') })).status === 403 && (await post(good, { sig: 'sha256=zz' })).status === 403 && (await post(good, { sig: sign(JSON.stringify(good)).slice(7) })).status === 403, "a signature for other bytes, malformed hex, or without its prefix is refused");
  check(await count() === 0, 'nothing was written for any refused call');

  // ---- a message from a customer's own number
  let r = await post(good);
  check(r.status === 200 && r.body.kept === 1 && r.body.repeats === 0, 'a signed message is kept');
  let m = await msgs();
  check(m.length === 1 && m[0].channel === 'whatsapp' && m[0].direction === 'in' && m[0].body === 'Is the floor still on for Monday?' && m[0].fromName === 'Mokoena' && m[0].fromAddress === '+27821234567', 'it is kept in the words it arrived in, with the name and number it came from');
  check(m[0].match && m[0].match.partyId === mok && m[0].match.basis === 'contact', "the sender's own number is on file, so it belongs to that customer (basis contact)");
  const ev = await w.env.OFFICE_DB.prepare("SELECT actor_email, contract, payload_json FROM eng_event WHERE type = 'message.received'").first();
  check(ev.actor_email === 'whatsapp@channel' && ev.contract === 'whatsapp.webhook' && JSON.parse(ev.payload_json).externalId === 'wamid.1', "the event says it came through the WhatsApp door and keeps Meta's own message number");

  // ---- the same message again
  r = await post(good);
  check(r.status === 200 && r.body.kept === 0 && r.body.repeats === 1 && await count() === 1, 'the same message sent again is recognised and kept once');
  const byPerson = await facts.addMessage(w.env, { channel: 'whatsapp', fromAddress: '+27821234567', body: 'typed by hand' }, CTX);
  const byPerson2 = await facts.addMessage(w.env, { channel: 'whatsapp', fromAddress: '+27821234567', body: 'typed by hand' }, CTX);
  check(byPerson.messageId !== byPerson2.messageId && !byPerson.duplicate, 'two messages entered by a person with the same words are two messages: only a channel number makes a repeat');

  // ---- a stranger, other numbers, other kinds
  const before = await count();
  r = await post(hook([text('wamid.2', '27839999999', 'Hi, quote for 40m2 vinyl please')], {}, NUMBER, [{ wa_id: '27839999999', profile: { name: 'Zandile Ngcobo' } }]));
  m = (await msgs()).find((x) => x.body.startsWith('Hi, quote'));
  check(r.body.kept === 1 && m && m.match === null && m.fromName === 'Zandile Ngcobo', 'a stranger is kept with the name WhatsApp gave and waits for a person (nothing is guessed)');
  check((await post(hook([text('wamid.3', '27821234567', 'for another number')], {}, '9999999999'))).body.kept === 0 && await count() === before + 1, 'a message for a different number of Meta\'s is ignored');
  r = await post(hook([{ id: 'wamid.4', from: '27821234567', timestamp: String(Math.floor(Date.now() / 1000)), type: 'image', image: { id: 'm1', caption: 'the crack at the door', mime_type: 'image/jpeg' } }, { id: 'wamid.5', from: '27821234567', timestamp: String(Math.floor(Date.now() / 1000)), type: 'audio', audio: { id: 'm2' } }, { id: 'wamid.6', from: '27821234567', timestamp: String(Math.floor(Date.now() / 1000)), type: 'document', document: { id: 'm3', filename: 'quote.pdf' } }, { id: 'wamid.7', from: '27821234567', timestamp: String(Math.floor(Date.now() / 1000)), type: 'reaction', reaction: { emoji: 'x' } }]));
  const all = await msgs();
  const photo = all.find((x) => x.channel === 'photo'), voice = all.find((x) => x.channel === 'voice'), doc = all.find((x) => /quote\.pdf/.test(x.body));
  check(r.body.kept === 3 && photo && /not kept yet/.test(photo.body) && /the crack at the door/.test(photo.body) && voice && /voice note/.test(voice.body) && doc && /not kept yet/.test(doc.body), 'a photo, a voice note and a document are kept as a line saying so (caption and file name too); a reaction is not a message');
  const statusOnly = { object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field: 'messages', value: { metadata: { phone_number_id: NUMBER }, statuses: [{ id: 'wamid.x', status: 'delivered' }] } }] }] };
  check((await post(statusOnly)).body.kept === 0, 'a delivered or read notice is not a message');
  check((await post({}, { raw: '{}' })).body.kept === 0 && (await post(null, { raw: 'not json' })).status === 400, 'an empty call keeps nothing and a call that is not JSON is refused');
  check((await post(hook([text('wamid.8', '27821234567', 'x'.repeat(5000))]))).body.kept === 1, 'a long message is kept (cut at the limit of the inbox, not refused)');
  check((await post(hook([{ id: 'wamid.9', from: 'not-a-number', timestamp: '1', type: 'text', text: { body: 'hi' } }]))).body.kept === 0, 'a sender that is not a phone number is not kept');

  // ---- another kind of business, the books, the facts
  const w2 = kit.makeWorld();
  check((await post(good, { e: { ...w2.env, WHATSAPP_APP_SECRET: SECRET, WHATSAPP_VERIFY_TOKEN: VERIFY, WHATSAPP_PHONE_NUMBER_ID: NUMBER } })).status === 409, 'a business that does not use the engine keeps nothing');
  const v = await verifyIntegrity(w.env);
  check(v.ok === true, 'the integrity verifier is clean after all of it');
  const jr = Number((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_journal_entry').first()).n);
  check(jr === 0, 'a message never touches the books');
});
if (require.main === module) kit.standalone(module.exports);
