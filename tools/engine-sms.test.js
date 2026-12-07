// THE SMS DOOR (worker/src/engine/sms.ts, docs/decisions/sms-adapter.md). Pinned: nothing is accepted unless the three settings are there AND the call carries the provider's signature over the public address and the sorted fields;
// a text for another number is answered and ignored; a text sent twice is kept ONCE; a sender whose own number is on file is matched; a picture is a line saying so, never pretended kept; nothing is written for a refused call.
const kit = require('./engine-kit.js');
const crypto = require('crypto');

module.exports = kit.guard('engine sms door', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations } = eng;
  const sms = kit.bundle('engine/sms.ts', 'smsdoor');
  const auth = kit.bundle('auth.ts', 'authsms');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const TOKEN = 'auth-token-123', NUMBER = '+27315550100', URL_ = 'https://office.example/channels/sms';
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const env = { ...w.env, SMS_AUTH_TOKEN: TOKEN, SMS_NUMBER: NUMBER, SMS_WEBHOOK_URL: URL_ };
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const mok = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mokoena Properties', roles: ['customer'], contact: { phone: '082 123 4567' } }, CTX)).id;
  const sign = (fields, token = TOKEN, url = URL_) => crypto.createHmac('sha1', token).update(url + Object.keys(fields).sort().map((k) => k + fields[k]).join('')).digest('base64');
  const post = async (fields, { sig, e = env, method = 'POST' } = {}) => {
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    if (sig !== null) headers['X-Twilio-Signature'] = sig === undefined ? sign(fields) : sig;
    const r = await sms.handleSms(new Request(URL_, { method, headers, ...(method === 'POST' ? { body: new URLSearchParams(fields).toString() } : {}) }), e);
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const msgs = async () => ((await operations.invokeRead(w.env, owner, 'inbox.find', { limit: 50 })).result || {}).messages || [];
  const count = async () => Number((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_message').first()).n);
  const text = (sid, from, body, extra = {}) => ({ MessageSid: sid, From: from, To: NUMBER, Body: body, NumMedia: '0', ...extra });

  check((await post(text('SM0', '+27821234567', 'hi'), { e: { ...w.env } })).status === 503, 'without the three settings the door answers "not set up" and keeps nothing');
  check((await post(text('SM0', '+27821234567', 'hi'), { e: { ...env, SMS_AUTH_TOKEN: '' } })).status === 503, 'a missing token is the same, never an open door');
  const c0 = await count();
  check((await post(text('SM1', '+27821234567', 'hi'), { sig: null })).status === 403, 'a call with no signature is refused');
  check((await post(text('SM1', '+27821234567', 'hi'), { sig: sign(text('SM1', '+27821234567', 'hi'), 'other-token') })).status === 403, 'a call signed with another token is refused');
  const f = text('SM1', '+27821234567', 'hi');
  check((await post({ ...f, Body: 'changed' }, { sig: sign(f) })).status === 403, 'a call changed after signing is refused');
  check((await post(f, { sig: sign(f, TOKEN, 'https://elsewhere.example/channels/sms') })).status === 403, 'a signature made for another address is refused');
  check((await post(f, { method: 'GET' })).status === 405 && (await count()) === c0, 'only a POST is accepted, and nothing was written for the refused calls');

  let r = await post(text('SM2', '+27821234567', 'Please quote the gate, 2m wide'));
  check(r.status === 200 && r.body.kept === 1, 'a signed text for this number is kept');
  const m = (await msgs()).find((x) => x.body.startsWith('Please quote'));
  check(m && m.channel === 'sms' && m.direction === 'in' && m.fromAddress === '+27821234567' && m.match && m.match.partyId === mok, 'it is kept as an sms, matched on the sender\'s own number on file');
  r = await post(text('SM2', '+27821234567', 'Please quote the gate, 2m wide'));
  check(r.status === 200 && r.body.repeats === 1 && (await count()) === c0 + 1, 'the same text sent again is kept once');
  r = await post(text('SM3', '0731112222', 'who is this'));
  check(r.status === 400, 'a sender that is not a full international number (+...) is refused, never guessed at');
  r = await post(text('SM4', '+27739998888', 'a stranger'));
  const s = (await msgs()).find((x) => x.body === 'a stranger');
  check(s && !s.match, 'a stranger is kept and waits for a person');
  r = await post(text('SM5', '+27821234567', 'for someone else', { To: '+27319990000' }));
  check(r.status === 200 && r.body.kept === 0 && !(await msgs()).some((x) => x.body === 'for someone else'), 'a text for another number is answered and ignored');
  r = await post(text('SM6', '+27821234567', 'the damage', { NumMedia: '2' }));
  check((await msgs()).some((x) => /the damage \[2 pictures came with this text, not kept yet\]/.test(x.body)), 'pictures are a line saying so, not pretended kept');
  r = await post(text('SM7', '+27821234567', '   '));
  check(r.status === 200 && r.body.kept === 0, 'an empty text keeps nothing');
});
if (require.main === module) kit.standalone(module.exports);
