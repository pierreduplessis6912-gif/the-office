// Sent twice, done once (docs/decisions/reliability.md): the real front door, a real business, and a connection that drops. And what broke, reported with nothing of the business in it.
const fs = require('fs'), path = require('path'), kit = require('./engine-kit.js');
const { objectState } = require('./front-door-world.js');

module.exports = kit.guard('sent once', async ({ check }) => {
  const app = kit.bundle('index.ts', 'sent-once'), P = kit.bundle('app-problems.ts', 'sent-once-problems'), shared = kit.makeWorld(), objects = new Map(), states = new Map(), B = 'sample-co';
  const env = { ...shared.env, BUSINESS_ID: undefined, BUSINESS_MODE: 'object', ENGINE_REHEARSAL: '1', SESSION_SECRET: 's'.repeat(40), ADMIN_KEY: 'k-admin', ADMIN_CONFIRM_KEY: 'k-confirm', ENVIRONMENT: 'staging', GIT_SHA: 'abcdef1234' };
  env.OFFICE_VAULT = { get: async () => null, put: async () => {}, head: async () => null, delete: async () => {}, list: async () => ({ objects: [], truncated: false }) };
  env.BUSINESS = { idFromName: (n) => n, get: (n) => { if (!objects.has(n)) { states.set(n, objectState(n.replace(/^business-/, ''))); objects.set(n, new app.BusinessObject(states.get(n), env)); } return objects.get(n); } };
  const later = [], ctx = { waitUntil: (p) => { later.push(Promise.resolve(p).catch(() => undefined)); }, passThroughOnException() {} };
  const call = (p, { method = 'GET', body, headers = {} } = {}) => app.default.fetch(new Request('https://office.example' + p, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }), env, ctx);
  const admin = { 'X-Admin-Key': 'k-admin', 'X-Admin-Confirm': 'k-confirm', 'X-Target-Business': B };
  await call('/admin/engine/provision-sample', { method: 'POST', headers: admin, body: { confirm: B } });
  for (const who of ['owner', 'second']) await call('/debug/create-membership', { method: 'POST', headers: admin, body: { google_email: `${who}@example.com`, role: 'owner' } });
  const auth = kit.bundle('auth.ts', 'sent-once-auth'), pass = async (who) => ({ Authorization: 'Bearer ' + await auth.signSession(env, `${who}@example.com`, B) }), me = await pass('owner'), other = await pass('second');
  const K = (n) => ({ 'X-Sent-Once': `key-${String(n).padStart(20, '0')}` });
  const send = async (p, body, headers, method = 'POST') => { const r = await call(p, { method, body, headers }); return { status: r.status, again: r.headers.has('X-Idempotent-Replay'), body: await r.json() }; };
  const party = (name) => ({ capability: 'party.create', payload: { name, kind: 'person', roles: ['customer'] }, transcript: `add ${name}` });
  const waiting = async () => ((await (await call('/actions/pending', { headers: me })).json()).pending || []).length;

  // ---- the same thing sent again ----
  const start = await waiting(), a = await send('/engine/proposals', party('Zwane'), { ...me, ...K(1) }), b = await send('/engine/proposals', party('Zwane'), { ...me, ...K(1) });
  check(a.status === 200 && a.body.status === 'held' && !a.again, `a change sent once is held (${JSON.stringify(a).slice(0, 160)})`);
  check(b.again && b.status === 200 && b.body.actionId === a.body.actionId && await waiting() === start + 1, `sent again after the connection dropped, it is the same card, not a second (${JSON.stringify(b.body)}, ${await waiting() - start} waiting)`);
  const c = await send('/engine/proposals', party('Zwane'), { ...me, ...K(2) });
  check(!c.again && c.body.actionId !== a.body.actionId, 'the same words sent on purpose a second time are a second request');
  const d = await send('/engine/proposals', party('Khoza'), { ...me, ...K(1) });
  check(!d.again && d.body.actionId !== a.body.actionId, 'corrected before it was sent again, it is a new request and not the old answer');
  const e = await send('/engine/proposals', party('Zwane'), { ...other, ...K(1) });
  check(!e.again && e.body.actionId !== a.body.actionId, "another person's session never gets the kept answer");
  const none = await send('/engine/proposals', party('Zwane'), { 'X-Sent-Once': K(1)['X-Sent-Once'] });
  check(none.status === 401, 'and without a session there is no answer at all');

  // ---- approving ----
  const id = a.body.actionId, yes = await send(`/actions/${id}/confirm`, {}, { ...me, ...K(3) }), yes2 = await send(`/actions/${id}/confirm`, {}, { ...me, ...K(3) });
  check(yes.status === 200 && yes2.status === 200 && yes2.again && JSON.stringify(yes2.body) === JSON.stringify(yes.body), `an approval whose answer was lost is told it went through (${yes2.status} ${JSON.stringify(yes2.body).slice(0, 120)})`);
  const people = (await (await call('/engine/parties', { headers: me })).json()), n = JSON.stringify(people).split('"Zwane"').length - 1;
  check(n === 1, `and it is recorded once (${n})`);

  // ---- a refusal is a refusal the second time too ----
  const bad = await send('/engine/proposals', { capability: 'party.create', payload: {}, transcript: 'x' }, { ...me, ...K(4) }), bad2 = await send('/engine/proposals', { capability: 'party.create', payload: {}, transcript: 'x' }, { ...me, ...K(4) });
  check(bad.status === 422 && bad2.status === 422 && bad2.again && !('__status' in bad2.body), `a refusal comes back as a refusal (${bad.status}, ${bad2.status})`);

  // ---- two at the same moment, a failure on our side, and a key that is none ----
  const once = kit.bundle('sent-once.ts', 'sent-once-unit'), w = kit.makeWorld(), req = (key = 'k'.repeat(20), type = 'application/json', p = '/engine/x') => new Request('https://o.example' + p, { method: 'POST', headers: { 'Content-Type': type, Authorization: 'Bearer t', 'X-Sent-Once': key }, body: '{"a":1}' });
  let ran = 0, release; const hold = new Promise((r) => { release = r; }), slow = async (r) => { ran++; await hold; return Response.json({ got: await r.json(), key: r.headers.get('X-Sent-Once') }); };
  const first = once.sentOnce(req(), w.env, slow); await new Promise((r) => setTimeout(r, 20));
  const mean = await Promise.race([once.sentOnce(req(), w.env, slow), new Promise((r) => setTimeout(() => r(Response.json({ status: 'ran as well' })), 500))]), said = await mean.json();
  release(); const done = await (await first).json(), after = await once.sentOnce(req(), w.env, slow);
  check(mean.status === 409 && said.status === 'still_processing' && ran === 1, `while the first is still being worked on, the second waits its turn (${mean.status}, ran ${ran})`);
  check(done.got.a === 1 && done.key === null && after.status === 200 && ran === 1, 'then it gets the first answer');
  let tries = 0; const flaky = async () => { tries++; if (tries === 1) throw new Error('boom'); if (tries === 2) return Response.json({}, { status: 503 }); return Response.json({ fine: true }); };
  let threw = false; try { await once.sentOnce(req('f'.repeat(20)), w.env, flaky); } catch { threw = true; }
  const second = await once.sentOnce(req('f'.repeat(20)), w.env, flaky), third = await once.sentOnce(req('f'.repeat(20)), w.env, flaky);
  check(threw && second.status === 503 && third.status === 200 && tries === 3, `a failure on our side is not kept: it may be tried again (${tries})`);
  check(await once.sentOnce(req('short'), w.env, flaky) === null && await once.sentOnce(req('g'.repeat(20), 'multipart/form-data'), w.env, flaky) === null && await once.sentOnce(req('g'.repeat(20), 'application/json', '/debug/x'), w.env, flaky) === null, 'a bad key, an upload or another door is left alone');
  w.db.exec("INSERT INTO idempotency_keys (key, status, created_at) VALUES ('once:old', 'completed', datetime('now', '-2 days')), ('photo-1', 'completed', datetime('now', '-2 days'))");
  for (let i = 0; i < 80; i++) await once.sentOnce(req('p'.repeat(18) + String(i).padStart(2, '0')), w.env, async () => Response.json({ i }));
  const left = w.db.prepare("SELECT key FROM idempotency_keys WHERE key IN ('once:old', 'photo-1')").all().map((r) => r.key);
  check(left.join() === 'photo-1', `answers over a day old are cleared, and only these (${left.join()})`);

  // ---- what broke ----
  const report = { what: '_TypeError', page: 'invoice', build: '12', frames: ['#0      InvoicePage.build (package:the_office/features/money/invoice.dart:12:3)', '#1  Mrs Naidoo owes R50,000', 'x'], message: 'Mrs Naidoo owes R50,000' };
  const r1 = await send('/engine/problem', report, me), r2 = await send('/engine/problem', report, me); await Promise.all(later);
  const seen = await (await call('/debug/app-problems', { headers: { 'X-Admin-Key': 'k-admin', 'X-Target-Business': B } })).json(), text = JSON.stringify(seen), row = seen.problems.find((x) => x.what === '_TypeError');
  check(r1.status === 200 && r2.status === 200 && row && row.times === 2 && row.page === 'invoice' && row.build === '12' && /InvoicePage\.build/.test(row.frames), `a broken screen is reported once, with how often (${text.slice(0, 200)})`);
  check(!/Naidoo|50,000/.test(text), 'and nothing of the business is in it, whatever the phone sent');
  check((await send('/engine/problem', { what: 'Mrs Naidoo: R50' }, me)).status === 422 && (await send('/engine/problem', report, {})).status === 401 && (await call('/debug/app-problems', { headers: { 'X-Target-Business': B } })).status !== 200, 'something that is no problem, a stranger, and a reader without the key are refused');
  check(P.shapeOf('/engine/records/invoice/54') === '/engine/records/invoice/:x' && P.shapeOf('/c/sample-floors-x1') === '/c/:x' && P.shapeOf('/d/invoice-56-k7mq2xp9wd/picture') === '/d/:x', 'an address is kept without what it is about');
  await P.serverFailed(env, 'POST', '/engine/records/invoice/54');
  check((await P.listProblems(env)).some((x) => x.kind === 'server' && x.what === 'POST /engine/records/invoice/:x'), 'a request this server failed on is in the same list');
  const idx = fs.readFileSync(path.join(__dirname, '..', 'worker/src/index.ts'), 'utf8');
  check(idx.indexOf('sentOnce(request') > idx.indexOf('if (modeGate) return modeGate') && /decision && !replayed/.test(idx) && /!replayed && decisionOf/.test(idx), 'a kept answer comes only after the gates, and is not decided a second time');
});

if (require.main === module) kit.standalone(module.exports);
