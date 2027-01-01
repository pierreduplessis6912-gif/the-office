// A link a customer opens, from the address in the message to the page, through the REAL front door (worker/src/index.ts, its default export): the short address, the register of businesses, the business's own object and its database.
// Every other suite tests one of those steps. Nothing tested them together, and on 2026-12-25 every such link on the staging phone business was dead: the business worked in the app and was in no register, so the door refused it.
const kit = require('./engine-kit.js');
const { objectState } = require('./front-door-world.js');

module.exports = kit.guard('front door links', async ({ check }) => {
  const app = kit.bundle('index.ts', 'front-door'), shared = kit.makeWorld(), objects = new Map(), B = 'sample-co';
  const env = { ...shared.env, BUSINESS_ID: undefined, BUSINESS_MODE: 'object', ENGINE_REHEARSAL: '1', SESSION_SECRET: 's'.repeat(40), ADMIN_KEY: 'k-admin', ADMIN_CONFIRM_KEY: 'k-confirm', ENVIRONMENT: 'staging' };
  const vault = new Map(), reads = [], copy = (v) => new Uint8Array(v).slice().buffer;
  env.OFFICE_VAULT = { get: async (k) => { reads.push(k); return vault.has(k) ? { arrayBuffer: async () => copy(vault.get(k)) } : null; }, put: async (k, v) => { vault.set(k, copy(v)); }, head: async () => null, delete: async (k) => { vault.delete(k); }, list: async () => ({ objects: [], truncated: false }) };
  env.BUSINESS = { idFromName: (n) => n, get: (n) => { if (!objects.has(n)) objects.set(n, new app.BusinessObject(states[n] = objectState(n.replace(/^business-/, '')), env)); const o = objects.get(n); return { fetch: async (r) => { if (broken && new URL(r.url).pathname.startsWith('/engine/share/')) return new Response('{}', { status: 500 }); const a = await o.fetch(r), to = a.headers.get('Location'); return to && a.status >= 300 && a.status < 400 && r.redirect !== 'manual' ? o.fetch(new Request(new URL(to, r.url), { headers: r.headers })) : a; } }; } };   // Cloudflare follows a redirect from an object by itself unless told not to (checked on its own runtime, 2026-12-29)
  let broken = false; const states = {};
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

  const pagesOf = (r) => (r.status === 303 ? r.headers.get('Location') : null), waitingPays = async () => ((await json(await call('/actions/pending', { headers: me }))).pending || []).filter((a) => a.type === 'engine.payment.record').length;
  // ---- "I've paid this", with a proof, as a browser sends it ----
  const proof = new FormData(); proof.set('proof', new Blob([new Uint8Array([255, 216, 255, 9])], { type: 'image/jpeg' }), 'pop.jpg');
  const said = await app.default.fetch(new Request(`https://office.example${found[0]}/paid`, { method: 'POST', headers: { 'User-Agent': 'Mozilla/5.0 Chrome/126.0' }, body: proof }), env, ctx), after = await (await call(found[0])).text();
  const payWaits = ((await json(await call('/actions/pending', { headers: me }))).pending || []).find((a) => a.type === 'engine.payment.record');
  check(said.status === 303 && said.headers.get('Location') === found[0] && /You said this is paid/.test(after) && payWaits?.card.title === 'Is this money in your bank?' && payWaits.card.photos?.length === 1 && (await call(`/engine/evidence?photoId=${payWaits.card.photos[0]}`, { headers: me })).status === 200 && (await call(`/engine/evidence?photoId=${payWaits.card.photos[0]}`)).status === 401, `their word and their proof come all the way through and wait for the owner (${said.status} ${JSON.stringify(payWaits && payWaits.card.lines)})`);
  check((await call(`${found[0]}/pdf`)).headers.get('Content-Type') === 'application/pdf' && pagesOf(await call(`${found[0]}/paid`)) === found[0] && (await waitingPays()) === 1, 'the PDF has its own address; the address an answer goes to, opened again, is the page and says nothing');

  // ---- the picture under it, as a chat app fetches it: ready before anybody asks (2026-12-25: an invoice reached WhatsApp without one) ----
  const robot = { headers: { 'User-Agent': 'WhatsApp/2.24.25 A' } }, kept = () => [...vault.keys()].filter((k) => k.includes('previews/')), before = kept();
  check(before.length === 2, `the card's picture and the invoice's are kept before either is sent (${JSON.stringify(before)})`);
  const page1 = await (await call(found[0], robot)).text(), img = ((page1.match(/og:image" content="([^"]+)"/) || [])[1] || '').replace(/&#38;/g, '&').replace('https://office.example', '');
  reads.length = 0; const shot = await call(img, robot), size = (await shot.arrayBuffer()).byteLength;
  check(shot.status === 200 && shot.headers.get('Content-Type') === 'image/png' && size > 10000 && JSON.stringify(kept()) === JSON.stringify(before) && !reads.some((k) => k.includes('logos/')), `it is handed over, not drawn again (${shot.status} ${size})`);
  check((await call(found[0] + '/picture')).headers.get('Content-Type') === 'image/png', 'and it has a short address of its own');
  await propose('business.profile.set', { legalName: 'Renamed Floors' }); await call(img, robot); check(kept().length === 3, 'when what is on it changes, a new one is drawn');

  // ---- the page behind a post of finished work: opened and answered by a stranger ----
  await propose('job.create', { partyId: 1, description: 'Vinyl in the lounge' }); const done = ((await json(await call('/engine/jobs?status=any', { headers: me }))).result?.jobs ?? []).find((x) => x.description === 'Vinyl in the lounge'); await propose('job.complete', { jobId: done.id });
  const shotForm = new FormData(); shotForm.set('photo', new Blob([new Uint8Array([255, 216, 255, 7])], { type: 'image/jpeg' }), 'after.jpg'); shotForm.set('intent', 'evidence');
  const keptShot = await json(await app.default.fetch(new Request('https://office.example/engine/capture/photo', { method: 'POST', headers: me, body: shotForm }), env, ctx)); await call('/engine/jobs/photo', { method: 'POST', headers: me, body: { jobId: done.id, photoId: keptShot.captureId, of: 'after' } });
  await call('/engine/jobs/show', { method: 'POST', headers: me, body: { jobId: done.id, allowed: true } });
  const post = (await json(await call(`/engine/marketing/link?jobId=${done.id}&where=facebook`, { headers: me }))).result?.url ?? '', postAt = post ? new URL(post).pathname : '/p/none', seenPost = await call(postAt), postSays = await seenPost.text();
  check(seenPost.status === 200 && /Ask for a quote/.test(postSays) && (await call(`${postAt}/1`)).headers.get('Content-Type') === 'image/jpeg' && (await call(`${postAt}/0`)).status === 404, `a stranger opens the page of a post, with its photo (${seenPost.status} ${postAt})`);
  const wants = await app.default.fetch(new Request(`https://office.example${postAt}`, { method: 'POST', headers: { 'User-Agent': 'Mozilla/5.0 Chrome/126.0' }, body: new URLSearchParams({ name: 'Thandi', phone: '082 555 0123', need: 'A bedroom' }) }), env, ctx), leads = ((await json(await call('/actions/pending', { headers: me }))).pending || []).filter((a) => a.type === 'engine.lead.create');
  check(wants.status === 303 && wants.headers.get('Location') === `${postAt}/asked` && (await call(`${postAt}/asked`)).status === 200 && leads.length === 1 && /Post on Facebook/.test(JSON.stringify(leads[0])), `what they ask waits for approval and says which post (${wants.status} ${leads.length})`);
  const market = (await json(await call('/engine/marketing', { headers: me }))).result; check(market?.total.looked === 1 && market.total.asked === 1 && (await call('/engine/marketing')).status === 401 && (await call(`/engine/post/${done.id}/facebook/pdf?at=${postAt}`)).status === 403, `counted in the app, and closed to a stranger without the address (${JSON.stringify(market?.total)})`);

  // ---- a fault, reported by a person (docs/decisions/reliability.md, section 4): theirs and the owner's to read, in the private vault, and nobody else's ----
  await call('/debug/create-membership', { method: 'POST', headers: admin, body: { google_email: 'sales@example.com', role: 'sales' } });
  const seller = { Authorization: 'Bearer ' + await kit.bundle('auth.ts', 'front-door-auth').signSession(env, 'sales@example.com', B) }, png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2, 3]).toString('base64'), fault = (who, body) => call('/engine/faults', { method: 'POST', headers: who, body }), faults = async (who) => (await json(await call('/engine/faults', { headers: who }))).result;
  const f1 = await fault(me, { words: 'The page is empty', page: 'Marketing', build: '1', steps: ['16:01 Today', '16:02 Marketing'], refused: ['16:02 GET /engine/marketing: 403, not switched on'], picture: png, more: 'x' }), f2 = await fault(seller, { words: 'The button does nothing' });
  const own = await faults(me), hers2 = await faults(seller); check(f1.status === 200 && f2.status === 200 && own.reports.length === 2 && own.mayChange === true && own.reports[1].facts.refused[0].includes('not switched on') && own.reports[1].picture === true && hers2.reports.length === 1 && hers2.mayChange === false, `a fault is kept with what the app knew; somebody on the team sees only their own (${JSON.stringify([own, hers2])})`);
  const shotOf = (id, who) => call(`/engine/faults/picture?id=${id}`, { headers: who }); check((await json(await shotOf(own.reports[1].id, me))).result?.picture === png && (await shotOf(own.reports[1].id, seller)).status === 404 && (await call('/engine/faults')).status === 401 && [...vault.keys()].some((k) => k.startsWith(`b/${B}/faults/`)), `its picture is for those who may read it (${JSON.stringify([await json(await shotOf(own.reports[1].id, me)), (await shotOf(own.reports[1].id, seller)).status, (await call('/engine/faults')).status, [...vault.keys()].filter((k) => k.includes('faults'))])})`);
  check((await fault(me, { words: ' ' })).status === 422 && (await fault(me, { words: 'x', picture: Buffer.from('<svg>').toString('base64') })).status === 422, 'nothing said, or no picture at all, is no report');
  const mark = (who, state) => call('/engine/faults/state', { method: 'POST', headers: who, body: { id: own.reports[0].id, state } }); check((await mark(seller, 'fixed')).status === 403 && (await mark(me, 'gone')).status === 422 && (await mark(me, 'fixed')).status === 200 && (await faults(seller)).reports[0].state === 'fixed', 'the owner says it is fixed, and whoever reported it sees that');

  // ---- what new code can do, on a business made by the code before it (2027-01-01: the staging run asked too early, was told "nothing new", and the Marketing page stayed refused on the phone) ----
  const sql = Object.values(states)[0].storage.sql, before26 = () => { const have = JSON.parse([...sql.exec("SELECT value_json FROM eng_config WHERE key = 'available'")][0].value_json); sql.exec("UPDATE eng_config SET value_json = ? WHERE key = 'available'", JSON.stringify(have.filter((c) => c !== 'marketing.list'))); objects.forEach((o, n) => objects.set(n, new app.BusinessObject(states[n], env))); };
  before26(); const caught = await call('/engine/marketing', { headers: me });
  check(caught.status === 200 && Array.isArray((await json(caught)).result?.ready), `new code switches on what it brings, at the first request it answers (${caught.status})`);
  env.ENGINE_REHEARSAL = '0'; before26(); const live = await call('/engine/marketing', { headers: me }), livesays = await json(live); env.ENGINE_REHEARSAL = '1';
  check(live.status !== 200 && !!livesays.message, `and only on a rehearsal: elsewhere a person switches it on, and the refusal says why (${live.status} ${livesays.message})`);

  // ---- a quotation: her page, its photo and her choice, all the way through the front door ----
  const form = new FormData(); form.set('photo', new Blob([new Uint8Array([255, 216, 255, 1])], { type: 'image/jpeg' }), 'a.jpg'); form.set('intent', 'show');
  const up = await json(await app.default.fetch(new Request('https://office.example/engine/capture/photo', { method: 'POST', headers: me, body: form }), env, ctx)), photoId = up.captureId;
  const refused = await call('/engine/quotes/photos', { method: 'POST', headers: me, body: { do: 'work', photoId, caption: 'Lounge' } });
  const may = await call('/engine/quotes/photos', { method: 'POST', headers: me, body: { do: 'work', photoId, caption: 'Lounge', mayShow: true } }), kept2 = (await json(await call('/engine/quotes/photos', { headers: me }))).result;
  check(up.status === 'kept' && refused.status === 422 && may.status === 200 && kept2.work.length === 1 && kept2.work[0].photoId === photoId, `a photo is kept to show, only with a yes (${JSON.stringify([up, refused.status, may.status, kept2])})`);
  check((await call(`/engine/evidence?photoId=${photoId}`, { headers: me })).status === 200 && (await call('/engine/quotes/photos')).status === 401 && (await call(`/engine/evidence?photoId=${photoId}`)).status === 401, 'the app can show it, a stranger cannot ask for it');
  const line = (d, p) => ({ description: d, quantityMilli: 1000, unit: 'm2', unitPriceMinor: p, taxBp: 0 });
  await propose('quotation.create', { partyId: 1, issuedOn: '2026-12-27', currency: 'ZAR', lines: [line('Oak', 5000)], photos: [{ photoId, kind: 'work', caption: 'Lounge' }], other: { lines: [line('Ash', 4000)] } });
  const quotes = (await json(await call('/engine/quotations?status=open', { headers: me }))).result.quotations, qid = quotes[quotes.length - 1].id;
  const link = JSON.stringify(await json(await call(`/engine/export/share?record=document/${qid}`, { headers: me }))).match(/\/d\/[a-z0-9-]+/)[0], seen = await call(link), offer = await seen.text();
  check(seen.status === 200 && /Option 2: Ash/.test(offer) && offer.includes(`${link}/photo/0`) && !/href="\/engine/.test(offer), `she opens her quotation from its short link (${seen.status})`);
  check((await call(`${link}/photo/0`)).headers.get('Content-Type') === 'image/jpeg' && (await call(`${link}/pdf`)).headers.get('Content-Type') === 'application/pdf', 'with its photo and the PDF');
  const pick = await app.default.fetch(new Request(`https://office.example${link}/choose`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Mozilla/5.0 Chrome/126.0' }, body: 'option=2' }), env, ctx);
  const waits = await json(await call('/actions/pending', { headers: me })), hers = (waits.pending || []).find((a) => a.type === 'engine.quotation.accept');
  check(pick.status === 303 && pick.headers.get('Location') === link && /You chose Option 2: Ash/.test(await (await call(link)).text()) && !!hers && hers.card.lines.some((l) => l.value === 'Option 2: Ash'), `her choice comes back to her page and waits for the owner (${pick.status} ${JSON.stringify(hers && hers.card.lines)})`);
  const direct = new URL(await (async () => { const S2 = kit.bundle('short-links.ts', 'front-door-short'); return (await S2.expand(new Request('https://office.example' + link), env)).url; })());
  check((await call(direct.pathname + '?sig=wrong&choose=1', { method: 'POST' })).status === 403, 'a link with a wrong signature takes no choice');

  // ---- what the customer reads after a tap that went wrong, or one of ours that did ----
  await propose('party.create', { kind: 'person', name: 'Mrs Late', roles: ['customer'] }); const late = (await json(await call('/engine/parties?name=Mrs%20Late', { headers: me }))).result.parties[0].id;
  await propose('quotation.create', { partyId: late, issuedOn: '2026-12-20', currency: 'ZAR', lines: [{ description: 'Work', quantityMilli: 1000, unitPriceMinor: 50000, taxBp: 0 }] }); const asked = (await json(await call(`/engine/quotations?partyId=${late}`, { headers: me }))).result.quotations[0].id;
  await propose('quotation.accept', { quotationId: asked }); await propose('quotation.invoice', { quotationId: asked, part: 'full' }); const theirs = (await json(await call(`/engine/invoices?partyId=${late}`, { headers: me }))).result.invoices[0].id;
  const other = JSON.stringify(await json(await call(`/engine/export/share?record=document/${theirs}`, { headers: me }))).match(/\/d\/[a-z0-9-]+/)[0], notes = new FormData(); notes.set('proof', new Blob(['just words'], { type: 'text/plain' }), 'note.txt');
  const wrong = await app.default.fetch(new Request(`https://office.example${other}/paid`, { method: 'POST', headers: { 'User-Agent': 'Mozilla/5.0 Chrome/126.0' }, body: notes }), env, ctx), words = await wrong.text();
  check(wrong.status === 422 && /not a photo or a PDF/.test(words) && !/no longer works/.test(words) && (await waitingPays()) === 1, `a proof that cannot be used says why, on the page (${wrong.status})`);
  broken = true; const down = await call(other), sorry = await down.text(); broken = false;
  check(down.status === 503 && /open it again/.test(sorry) && !/no longer works/.test(sorry), `trouble on our side is not called a dead link (${down.status})`);
  check(/no longer works/.test(await (await call('/d/invoice-1-aaaaaaaaaa')).text()) && /no longer works/.test(await (await call(`${other}/other`)).text()), 'and a link that is not there still is');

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
