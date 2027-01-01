// NEWS TO A CLOSED APP (worker/src/push.ts, docs/decisions/notifications.md), through the real front door: a phone gives its address, a customer presses yes on her page, and that phone, and no other, is told. Google is
// a stand-in that checks the signature as Google would. What cannot be proven here: that Google delivers it, and what a real phone does with it.
const nodeCrypto = require('crypto');
const kit = require('./engine-kit.js');
const { objectState } = require('./front-door-world.js');

module.exports = kit.guard('push', async ({ check }) => {
  const app = kit.bundle('index.ts', 'push-door'), auth = kit.bundle('auth.ts', 'push-auth'), shared = kit.makeWorld(), objects = new Map(), B = 'sample-co', late = [];
  const env = { ...shared.env, BUSINESS_ID: undefined, BUSINESS_MODE: 'object', ENGINE_REHEARSAL: '1', SESSION_SECRET: 's'.repeat(40), ADMIN_KEY: 'k-admin', ADMIN_CONFIRM_KEY: 'k-confirm', ENVIRONMENT: 'staging' };
  env.OFFICE_VAULT = { get: async () => null, put: async () => {}, head: async () => null, delete: async () => {} };
  env.BUSINESS = { idFromName: (n) => n, get: (n) => { if (!objects.has(n)) { const s = objectState(n.replace(/^business-/, '')); s.waitUntil = (p) => { late.push(p); }; objects.set(n, new app.BusinessObject(s, env)); } return objects.get(n); } };
  const ctx = { waitUntil: (p) => { late.push(p); }, passThroughOnException() {} };
  const call = (path, { method = 'GET', body, headers = {} } = {}) => app.default.fetch(new Request('https://office.example' + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, ctx);
  const json = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return { text: t.slice(0, 200) }; } }, settle = async () => { while (late.length) await late.shift(); };
  const admin = { 'X-Admin-Key': 'k-admin', 'X-Admin-Confirm': 'k-confirm', 'X-Target-Business': B };

  // ---- Google, as a stand-in ----
  const pair = nodeCrypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), pem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const sent = [], passes = [], answers = new Map(), real = globalThis.fetch, wait = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms, ...a) => wait(f, ms > 50 ? 0 : ms, ...a);
  globalThis.fetch = async (to, o = {}) => {
    const url = String(to.url ?? to);
    if (url === 'https://oauth2.googleapis.com/token') {
      const [h, p, s] = new URLSearchParams(o.body).get('assertion').split('.'), ok = nodeCrypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), pair.publicKey, Buffer.from(s, 'base64url'));
      passes.push({ ok, ...JSON.parse(Buffer.from(p, 'base64url')) });
      return ok ? Response.json({ access_token: `pass-${passes.length}`, expires_in: 3600 }) : new Response('{}', { status: 400 });
    }
    if (url === 'https://fcm.googleapis.com/v1/projects/office-test/messages:send') {
      const m = JSON.parse(o.body).message, queue = answers.get(m.token) ?? [], next = queue.shift(); sent.push({ ...m, by: o.headers.Authorization });
      return next ? new Response(next.body ?? '{}', { status: next.status }) : Response.json({ name: 'projects/office-test/messages/1' });
    }
    throw new Error('no such place in this test: ' + url);
  };
  try {
    await call('/admin/engine/provision-sample', { method: 'POST', headers: admin, body: { confirm: B } });
    const person = async (email, role) => { await call('/debug/create-membership', { method: 'POST', headers: admin, body: { google_email: email, role } }); return { Authorization: 'Bearer ' + await auth.signSession(env, email, B) }; };
    const owner = await person('owner@example.com', 'owner'), fitter = await person('fitter@example.com', 'installer');
    const again = async (email) => ({ Authorization: 'Bearer ' + await auth.signSession(env, email, B) });
    const door = async (who, path = '', body = {}) => { const r = await call(`/auth/push${path}`, { method: 'POST', headers: who, body }); return { http: r.status, ...(await json(r)) }; }, look = async (who) => json(await call('/auth/push', { headers: who }));

    // ---- without keys ----
    const PHONE = 'owner-phone:APA91b' + 'x'.repeat(60), TABLET = 'owner-tablet:APA91b' + 'y'.repeat(60), FITTER = 'fitter-phone:APA91b' + 'z'.repeat(60);
    let l = await look(owner);
    check(l.available === false && l.config === null && (await door(owner, '', { token: PHONE })).http === 409 && (await door(owner, '/test')).http === 409, `without keys it says it is not set up, and takes nothing (${JSON.stringify(l)})`);
    check((await call('/auth/push')).status === 401 && (await call('/auth/push', { method: 'POST', body: { token: PHONE } })).status === 401, 'nobody without a sign-in is given anything');

    const file = (project) => JSON.stringify({ project_info: { project_number: '1234567890', project_id: project }, client: [{ client_info: { mobilesdk_app_id: '1:1234567890:android:abc' }, api_key: [{ current_key: 'AIza-test' }] }] });
    env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ type: 'service_account', project_id: 'office-test', client_email: 'push@office-test.iam.gserviceaccount.com', private_key: pem });
    env.FIREBASE_APP_CONFIG = file('another-project'); check((await look(owner)).available === false, 'two halves of different projects count as not set up');
    env.FIREBASE_APP_CONFIG = file('office-test'); l = await look(owner);
    check(l.available === true && l.on === false && JSON.stringify(l.config) === '{"apiKey":"AIza-test","appId":"1:1234567890:android:abc","senderId":"1234567890","projectId":"office-test"}', `the app is given what it needs (${JSON.stringify(l)})`);
    {   // the rehearsal app and the real one stand in one file: each deployment gives out its own
      const was = [env.FIREBASE_APP_CONFIG, env.ENVIRONMENT], two = JSON.parse(was[0]), app = (name, id) => ({ client_info: { mobilesdk_app_id: id, android_client_info: { package_name: name } }, api_key: [{ current_key: 'AIza-test' }] });
      const P = 'za.co.websitehub.the_office_live'; const idFor = async (where, apps) => { env.FIREBASE_APP_CONFIG = JSON.stringify({ ...two, client: apps }); env.ENVIRONMENT = where; return (await look(owner)).config?.appId ?? null; };
      const both = [app(`${P}_staging`, 'rehearsal'), app(P, 'real')];
      const got = [await idFor('production', both), await idFor('staging', both), await idFor('production', [both[0]]), await idFor('staging', [...both].reverse())]; [env.FIREBASE_APP_CONFIG, env.ENVIRONMENT] = was; if (was[1] === undefined) delete env.ENVIRONMENT;
      check(JSON.stringify(got) === '["real","rehearsal",null,"rehearsal"]', `one file for both apps: each deployment takes its own by name, and none when its own is missing (${JSON.stringify(got)})`);
    }
    check(!JSON.stringify(l).includes('PRIVATE') && !JSON.stringify(l).includes('gserviceaccount'), 'and never the key');

    // ---- phones ----
    check((await door(owner, '', { token: 'short' })).http === 400 && (await door(owner, '', { token: PHONE })).status === 'on' && (await look(owner)).on === true, 'a phone gives its address');
    const tablet = await again('owner@example.com'); await door(tablet, '', { token: TABLET }); await door(fitter, '', { token: FITTER });

    // ---- a yes ----
    const propose = async (capability, payload) => { const held = await json(await call('/engine/proposals', { method: 'POST', headers: owner, body: { capability, payload, transcript: 'x' } })), id = held.actionId ?? held.result?.actionId; return json(await call(`/actions/${id}/confirm`, { method: 'POST', headers: owner, body: {} })); };
    const line = (d, p) => ({ description: d, quantityMilli: 1000, unit: 'm2', unitPriceMinor: p, taxBp: 0 });
    const quote = async (extra = {}) => {
      await propose('quotation.create', { partyId: 1, issuedOn: new Date().toISOString().slice(0, 10), currency: 'ZAR', lines: [line('Oak', 5000)], ...extra });
      const all = (await json(await call('/engine/quotations?status=open', { headers: owner }))).result.quotations, id = Math.max(...all.map((q) => q.id));
      return { id, link: JSON.stringify(await json(await call(`/engine/export/share?record=document/${id}`, { headers: owner }))).match(/\/d\/[a-z0-9-]+/)[0] };
    };
    const yes = async (q, choose = 1) => { const r = await app.default.fetch(new Request(`https://office.example${q.link}/choose`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Mozilla/5.0 Chrome/126.0' }, body: `option=${choose}` }), env, ctx); await settle(); return r.status; };
    const one = await quote({ other: { lines: [line('Ash', 4000)] } }); await settle(); sent.length = 0;
    await (await call(one.link)).text(); await settle();
    check(sent.length === 0, 'opening the page tells nobody anything');
    const went = await yes(one, 2), who = sent.map((m) => m.token).sort(), m = sent[0] ?? {};
    check(went === 303 && JSON.stringify(who) === JSON.stringify([PHONE, TABLET].sort()), `her yes reaches both the owner's phones, and not the fitter's (${went}, ${who.length} told)`);
    check(/ said yes to Ash$/.test(m.notification?.title) && /^Quotation #\d+\. Tap to approve it\.$/.test(m.notification?.body) && m.data?.open === 'quote' && m.data?.id === String(one.id), `it says who and to what, and opens that quotation (${JSON.stringify([m.notification, m.data])})`);
    check(!/\bR ?\d|\d{3} \d{4}|40[.,]00/.test(JSON.stringify([m.notification, m.data])), 'no amount and no phone number leaves');
    check(m.android?.priority === 'HIGH' && m.android?.notification?.channel_id === 'customers' && m.android?.notification?.tag === `quote-${one.id}`, 'it is sent as urgent, to its own channel, once per quotation');
    check(passes.length >= 1 && passes.every((p) => p.ok && p.scope === 'https://www.googleapis.com/auth/firebase.messaging' && p.aud === 'https://oauth2.googleapis.com/token' && p.exp - p.iat === 3600) && m.by === 'Bearer pass-1', 'the key signs for its pass as Google asks');
    sent.length = 0; await yes(one, 1); check(sent.length === 0, 'pressing again tells nobody twice');

    // ---- she says she paid, and the bank details change ----
    const inv = JSON.stringify(await json(await call('/engine/export/share?record=document/1', { headers: owner }))).match(/\/d\/[a-z0-9-]+/)[0], paidForm = () => { const f = new FormData(); f.set('proof', ''); return f; };
    sent.length = 0; const saidPaid = await app.default.fetch(new Request(`https://office.example${inv}/paid`, { method: 'POST', headers: { 'User-Agent': 'Mozilla/5.0 Chrome/126.0' }, body: paidForm() }), env, ctx); await settle();
    check(saidPaid.status === 303 && sent.length === 2 && sent.every((x) => / says they paid$/.test(x.notification.title) && /^Invoice #\d+\. Look in your bank before you approve it\.$/.test(x.notification.body) && x.data.open === 'approve') && !sent.some((x) => x.token === FITTER), `the owner's phones hear that somebody says they paid, without an amount (${JSON.stringify(sent.map((x) => [x.notification, x.data]))})`);
    sent.length = 0; await propose('business.brand.set', { bankAccounts: [{ bank: 'FNB', holder: 'S', number: '62012345678', final: true }] }); await settle();
    check(sent.length === 2 && sent[0].notification.title === 'Your bank details were changed' && sent[0].data.open === 'bank_accounts' && !/62012345678|5678/.test(JSON.stringify(sent)), 'a change of bank details is told to every phone of the owner, without the number');
    sent.length = 0; await propose('business.brand.set', { footerMessage: 'Thank you' }); await settle(); check(sent.length === 0, 'another change of the stationery is not');

    // ---- when it goes wrong ----
    answers.set(PHONE, [{ status: 404, body: '{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}' }]); answers.set(TABLET, [{ status: 503 }]);
    const two = await quote(); sent.length = 0; const at = passes.length; await yes(two);
    check(sent.filter((x) => x.token === TABLET).length === 2 && sent.filter((x) => x.token === PHONE).length === 1 && passes.length === at, 'a busy Google is asked once more; the same pass is used');
    check((await look(owner)).on === false && (await look(tablet)).on === true && / said yes$/.test(sent[0].notification.title), 'a phone where the app was removed is forgotten, the other kept');
    answers.set(TABLET, [{ status: 400 }]); const three = await quote(); sent.length = 0; check((await yes(three)) === 303 && sent.length === 1 && (await look(tablet)).on === true, 'a refusal is not repeated, forgets nothing, and the customer sees none of it');
    env.FIREBASE_SERVICE_ACCOUNT = env.FIREBASE_SERVICE_ACCOUNT.replace('push@', 'other@').replace('MII', 'MIX'); const bad = await quote(); sent.length = 0;
    check((await yes(bad)) === 303 && sent.length === 0, 'a broken key never reaches the customer either');
    env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'office-test', client_email: 'push@office-test.iam.gserviceaccount.com', private_key: pem });

    // ---- the rehearsal app: signed in when it was built, by staging.yml, with no number of its own (found right after the staging run of 2026-12-27) ----
    const plain = Buffer.from(JSON.stringify({ email: 'owner@example.com', exp: Date.now() + 86400000, b: B })).toString('base64url'), built = { Authorization: `Bearer ${plain}.${nodeCrypto.createHmac('sha256', env.SESSION_SECRET).update(plain).digest('base64url')}` };
    const BUILT = 'built-phone:APA91b' + 'b'.repeat(60), first = await look(built), took = await door(built, '', { token: BUILT }); sent.length = 0; await door(built, '/test'); await settle();
    check(first.available === true && took.status === 'on' && (await look(built)).on === true && sent.length === 1 && sent[0].token === BUILT, `on staging it gets the news like any other phone (${JSON.stringify([first.available, took])})`);
    await door(built, '/off'); env.ENVIRONMENT = 'production';
    check((await look(built)).available === false && (await door(built, '', { token: BUILT })).http === 409, 'and nowhere else does such a sign-in');
    env.ENVIRONMENT = 'staging';

    // ---- the test, off, and signing out ----
    sent.length = 0; const t = await door(tablet, '/test'), before = sent.length; await settle();
    check(t.status === 'coming' && t.seconds === 10 && before === 0 && sent.length === 1 && sent[0].token === TABLET && sent[0].data.open === 'test', 'the test comes after the answer, to this phone only');
    const next = await again('fitter@example.com'); await door(next, '', { token: TABLET });
    check((await look(tablet)).on === false && (await look(next)).on === true, 'a phone somebody else signs in on goes with them');
    await door(tablet, '', { token: TABLET }); await door(tablet, '/off'); check((await look(tablet)).on === false && (await door(tablet, '/test')).http === 409, 'off is off');
    await door(owner, '', { token: PHONE }); const mine = (await json(await call('/auth/devices', { headers: owner }))).devices, own = mine.find((d) => d.thisDevice);
    await call('/auth/devices/revoke', { method: 'POST', headers: tablet, body: { id: own.id } });
    check((await call('/auth/push', { headers: owner })).status === 401, 'a phone signed out from the list is out');
    Object.assign(owner, await again('owner@example.com')); await door(owner, '', { token: 'new-phone:APA91b' + 'n'.repeat(60) });
    const last = await quote(); sent.length = 0; await yes(last);
    check(sent.length === 1 && sent[0].token.startsWith('new-phone'), `and is told nothing any more (${sent.map((x) => x.token.slice(0, 12))})`);
  } finally { globalThis.fetch = real; globalThis.setTimeout = wait; }
});

if (require.main === module) kit.standalone(module.exports);
