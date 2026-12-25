// A link a customer opens, from the address in the message to the page, through the REAL front door (worker/src/index.ts, its default export): the short address, the register of businesses, the business's own object and its database.
// Every other suite tests one of those steps. Nothing tested them together, and on 2026-12-25 every such link on the staging phone business was dead: the business worked in the app and was in no register, so the door refused it.
const { DatabaseSync } = require('node:sqlite');
const kit = require('./engine-kit.js');

const objectState = (id) => {
  const db = new DatabaseSync(':memory:'), plain = (r) => ({ ...r }); let alarm = null;
  const sql = { exec(q, ...b) { const s = db.prepare(q); const rows = /^\s*(select|with|pragma|values)\b/i.test(q) || /\breturning\b/i.test(q) ? s.all(...b).map(plain) : (s.run(...b), []); return { toArray: () => rows, rowsRead: rows.length, rowsWritten: 0, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } };
  const storage = { sql, transactionSync(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }, getAlarm: async () => alarm, setAlarm: async (t) => { alarm = t; } };
  return { id: { name: `business-${id}` }, storage, blockConcurrencyWhile: (fn) => fn(), waitUntil: (p) => { Promise.resolve(p).catch(() => undefined); } };
};

module.exports = kit.guard('front door links', async ({ check }) => {
  const app = kit.bundle('index.ts', 'front-door'), shared = kit.makeWorld(), objects = new Map(), B = 'sample-co';
  const env = { ...shared.env, BUSINESS_ID: undefined, BUSINESS_MODE: 'object', ENGINE_REHEARSAL: '1', SESSION_SECRET: 's'.repeat(40), ADMIN_KEY: 'k-admin', ADMIN_CONFIRM_KEY: 'k-confirm', ENVIRONMENT: 'staging' };
  const vault = new Map(), reads = [], copy = (v) => new Uint8Array(v).slice().buffer;
  env.OFFICE_VAULT = { get: async (k) => { reads.push(k); return vault.has(k) ? { arrayBuffer: async () => copy(vault.get(k)) } : null; }, put: async (k, v) => { vault.set(k, copy(v)); }, head: async () => null, delete: async (k) => { vault.delete(k); }, list: async () => ({ objects: [], truncated: false }) };
  env.BUSINESS = { idFromName: (n) => n, get: (n) => { if (!objects.has(n)) objects.set(n, new app.BusinessObject(objectState(n.replace(/^business-/, '')), env)); return objects.get(n); } };
  const ctx = { waitUntil: (p) => { Promise.resolve(p).catch(() => undefined); }, passThroughOnException() {} };
  const call = (path, { method = 'GET', body, headers = {} } = {}) => app.default.fetch(new Request('https://office.example' + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }), env, ctx);
  const admin = { 'X-Admin-Key': 'k-admin', 'X-Admin-Confirm': 'k-confirm', 'X-Target-Business': B };
  const json = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return { text: t.slice(0, 200) }; } };

  // ---- the staging business, made exactly as the staging run makes it ----
  const made = await call('/admin/engine/provision-sample', { method: 'POST', headers: admin, body: { confirm: B } });
  check(made.status === 200, `the sample business is made (${made.status} ${made.status === 200 ? '' : JSON.stringify(await json(made)).slice(0, 200)})`);
  await call('/debug/create-membership', { method: 'POST', headers: admin, body: { google_email: 'owner@example.com', role: 'owner' } });
  const token = await kit.bundle('auth.ts', 'front-door-auth').signSession(env, 'owner@example.com', B), me = { Authorization: 'Bearer ' + token };
  const propose = async (capability, payload) => { const held = await json(await call('/engine/proposals', { method: 'POST', headers: me, body: { capability, payload, transcript: 'x' } })); const id = held.actionId ?? held.pendingActionId ?? held.id; const done = await call(`/actions/${id}/confirm`, { method: 'POST', headers: me, body: {} }); check(done.ok, `${capability} is approved (${JSON.stringify(held).slice(0, 160)} ${done.status})`); };
  await propose('business.profile.set', { legalName: 'Sample Floors and Blinds' });
  await propose('business.card.set', { live: true, phone: '035 789 1234' });

  // ---- the business card ----
  const card = (await json(await call('/engine/card', { headers: me }))).result, path = new URL(card.url, 'https://office.example').pathname;
  check(card.live === true && /^\/c\/sample-floors-and-blinds-/.test(path), `the app is given the card's address (${path})`);
  const page = await call(path), html = await page.text();
  check(page.status === 200 && /Sample Floors and Blinds/.test(html) && /og:title/.test(html), `a stranger opens the card (${page.status})`);
  const contact = await call(path + '/contact.vcf'); check(contact.status === 200 && /BEGIN:VCARD/.test(await contact.text()), `and saves it as a contact (${contact.status})`);

  const face = await call(path + '/picture?v=1'); check(face.status === 200 && face.headers.get('Content-Type') === 'image/png' && face.headers.get('Cache-Control').includes('public'), `a chat app fetches the card itself, to show under the link (${face.status})`);

  // ---- an invoice link ----
  const doc = await json(await call('/engine/export/share?record=document/1', { headers: me })), found = JSON.stringify(doc).match(/\/d\/[a-z0-9-]+/);
  if (found) { const inv = await call(found[0]); check(inv.status === 200, `a customer opens an invoice from its short link (${inv.status})`); } else check(false, `no short invoice link: ${JSON.stringify(doc).slice(0, 300)}`);

  // ---- the picture under it, as a chat app fetches it: ready before anybody asks (2026-12-25: an invoice reached WhatsApp without one) ----
  const robot = { headers: { 'User-Agent': 'WhatsApp/2.24.25 A' } }, kept = () => [...vault.keys()].filter((k) => k.includes('previews/')), before = kept();
  check(before.length === 2, `the card's picture and the invoice's are kept before either is sent (${JSON.stringify(before)})`);
  const page1 = await (await call(found[0], robot)).text(), img = ((page1.match(/og:image" content="([^"]+)"/) || [])[1] || '').replace(/&#38;/g, '&').replace('https://office.example', '');
  reads.length = 0; const shot = await call(img, robot), size = (await shot.arrayBuffer()).byteLength;
  check(shot.status === 200 && shot.headers.get('Content-Type') === 'image/png' && size > 10000 && JSON.stringify(kept()) === JSON.stringify(before) && !reads.some((k) => k.includes('logos/')), `it is handed over, not drawn again (${shot.status} ${size})`);
  check((await call(found[0] + '/picture')).headers.get('Content-Type') === 'image/png', 'and it has a short address of its own');
  await propose('business.profile.set', { legalName: 'Renamed Floors' }); await call(img, robot); check(kept().length === 3, 'when what is on it changes, a new one is drawn');

  // ---- the register ----
  const rows = () => shared.db.prepare('SELECT id, name, status FROM businesses').all();
  check(rows().length === 1 && rows()[0].id === B, `the business is in the register, once (${JSON.stringify(rows())})`);
  shared.db.exec("DELETE FROM businesses");
  check((await call(path)).status === 404, 'a business the register does not hold wakes nothing: its links stay shut');
  await call('/admin/engine/refresh-available', { method: 'POST', headers: admin, body: { confirm: B } });
  check(rows().length === 1 && (await call(path)).status === 200, 'an older sample business is registered by its next refresh, and the link already sent opens');
  shared.db.exec("UPDATE businesses SET name = 'Kept'"); await call('/admin/engine/refresh-available', { method: 'POST', headers: admin, body: { confirm: B } });
  check(rows().length === 1 && rows()[0].name === 'Kept', 'one already there is left as it is');
  shared.db.exec('DELETE FROM businesses'); env.ENGINE_REHEARSAL = '0'; objects.clear();
  await call('/admin/engine/refresh-available', { method: 'POST', headers: admin, body: { confirm: B } });
  check(rows().length === 0, 'and on a deployment that is not a rehearsal nothing is put in the register this way');
});

if (require.main === module) kit.standalone(module.exports);
