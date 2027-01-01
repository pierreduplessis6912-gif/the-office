// MARKETING (docs/decisions/marketing-page.md). Pinned: every finished job is there, whether anything was shown or not; the page behind a post shows only what the customer agreed to, and stops when they change their mind; a request from it is a held lead and never more; what a post brought in is followed to the money that came.
const kit = require('./engine-kit.js');

module.exports = kit.guard('marketing', async ({ check }) => {
  const J = JSON.stringify, eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'mk-a'), contracts = kit.bundle('capability-contract.ts', 'mk-c'), P = kit.bundle('engine-post.ts', 'mk-p'), L = kit.bundle('post-link.ts', 'mk-l'), S = kit.bundle('engine/sign-off.ts', 'mk-s'), integrity = kit.bundle('engine/integrity.ts', 'mk-i');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40); w.env.BUSINESS_ID = 'sample-co';
  const vault = new Map(); w.env.OFFICE_VAULT = { get: async (k) => (vault.has(k) ? { arrayBuffer: async () => new Uint8Array(vault.get(k)).slice().buffer } : null), put: async (k, v) => { vault.set(k, v); } };
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first(), all = async (sql) => (await w.env.OFFICE_DB.prepare(sql).all()).results;
  const confirm = async (id) => { const a = await row('SELECT id, type, payload FROM pending_actions WHERE id = ?', id), r = await contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); return r.body.outcome ?? r.body; };
  const doIt = async (capability, payload) => { const h = await contracts.proposeCapability(w.env, { capability, payload, transcript: 't', member: owner }); if (h.status !== 'held') throw new Error(`${capability}: ${J(h)}`); return confirm(h.actionId); };
  const today = eng.capabilities.businessToday(), cust = async (name) => (await facts.recordParty(w.env, { kind: 'person', name, roles: ['customer'] }, CTX)).id, job = async (who, description) => (await doIt('job.create', { partyId: who, description, scheduledOn: today })).jobId;
  const photo = async (jobId, of, n) => { const key = `engine-captures/evidence/${n}.jpg`; vault.set(key, [0xff, 0xd8, n]); const id = (await row("INSERT INTO captures (raw_text, r2_key) VALUES ('[photo]', ?) RETURNING id", key)).id; await facts.setJobPhoto(w.env, { jobId, photoId: id, of }, CTX); return id; };
  const list = async (m = owner) => { const r = await P.handleMarketing(w.env, m), b = await r.json(); return b.result ?? b; }, where = (l, id) => ['ready', 'waiting', 'shown'].flatMap((k) => l[k].filter((r) => r.jobId === id).map((r) => ({ ...r, k })));
  const stop = async () => (await eng.operations.invokeRead(w.env, owner, 'quotes.path', {})).result.stops.find((s) => s.stop === 'marketing');

  // ---- a job is there because it is done
  const koos = await cust('Koos Botha'), a = await job(koos, 'Oak vinyl for Koos in the lounge'), b = await job(await cust('Mrs Dube'), 'Blinds in the study');
  let l = await list(); check(J(l.counts) === J({ ready: 0, waiting: 0, shown: 0 }) && (await stop()).count === 0, 'while the work is going on it is not there');
  await doIt('job.complete', { jobId: a }); await doIt('job.complete', { jobId: b }); l = await list(); let me = where(l, a);
  check(l.counts.waiting === 2 && me.length === 1 && me[0].k === 'waiting' && me[0].badge === 'No photo of the finished work' && me[0].act === 'open' && me[0].on === today && me[0].customer === 'Koos Botha', `done, it is there at once, with nothing shown of it (${J(me)})`);
  let st = await stop(); check(st.count === 2 && st.waits === 0 && st.amountMinor === 0 && st.who.every((x) => x.jobId && x.act === null) && (await eng.operations.invokeRead(w.env, owner, 'quotes.path', {})).result.toComeMinor === 0, `and on the path, holding nothing up and with no money of its own (${J(st)})`);
  const link = (jobId, place = 'facebook', m = owner) => P.handlePostLink(w.env, new URL(`https://x.example/engine/marketing/link?jobId=${jobId}&where=${place}`), m);
  await photo(a, 'before', 1); await photo(a, 'during', 2); const after = await photo(a, 'after', 3);
  check(where(await list(), a)[0].badge === 'Not signed off yet' && (await link(a)).status === 409, 'without the customer\'s yes there is no address for a post');
  await S.actShow(w.env, { jobId: a, allowed: true }, 'owner@example.com').catch((e) => { throw e; }); l = await list(); me = where(l, a); st = await stop();
  check(me[0].k === 'ready' && me[0].act === 'post' && me[0].photoId === after && st.waits === 1 && st.who[0].jobId === a && st.who[0].act === 'Make a post', `their yes: it is ready, and first on the path (${J(me)})`);
  check((await link(a, 'myspace')).status === 422 && (await link(a, 'facebook', { email: 'f@example.com', caps: auth.ROLE_CAPABILITIES.installer ?? [] })).status === 403, 'only to a known place, and only by somebody who manages the jobs');

  // ---- the page behind the post
  const url = (await (await link(a)).json()).result.url, again = (await (await link(a)).json()).result.url, wa = (await (await link(a, 'whatsapp')).json()).result.url;
  check(/^https:\/\/x\.example\/p\/oak-vinyl-in-the-lounge-[a-hjkmnp-z2-9]{10}$/.test(url) && again === url && wa !== url, `one address for each place, without the customer's name (${url})`);
  const asks = [], PHONE = 'Mozilla/5.0 Chrome/126.0', visit = async (address, form, agent = PHONE) => { const r = await L.expandPost(new Request(address, form ? { method: 'POST', headers: { 'User-Agent': agent }, body: new URLSearchParams(form) } : { headers: { 'User-Agent': agent, Cookie: 'office_session=abc' } }), w.env); if (!r) return new Response('', { status: 404 }); const u = new URL(r.url); check(!r.headers.get('Cookie') && P.isPublicPost(u.pathname) && await auth.authGate(r.clone(), w.env, u) === null, 'handed on as a stranger, and let through for this page'); return P.handlePublicPost(r, w.env, u, (x, id) => asks.push([x.name, id])); };
  await doIt('business.profile.set', { legalName: 'Sample <b>Floors</b>' });
  const first = await visit(url), html = await first.text(), csp = first.headers.get('Content-Security-Policy');
  check(first.status === 200 && /<h1>Oak vinyl in the lounge<\/h1>/.test(html) && !/Koos|Botha/.test(html) && !/<b>Floors/.test(html) && /Would you like the same/.test(html) && /default-src 'none'/.test(csp) && !/(?:src|href)="https?:\/\/(?!x\.example)/.test(html), 'the work, the business and the question; never the customer, and nothing from elsewhere');
  const pic = async (n) => { const r = await visit(`${url}/${n}`); return r.status === 200 ? new Uint8Array(await r.arrayBuffer())[2] : r.status; }; check(await pic(0) === 1 && await pic(1) === 3 && await pic(2) === 404, 'before and after, and none from during the work');
  for (const bad of ['/p/aaaaaaaaaa', `${new URL(url).pathname}x`, `${new URL(url).pathname}/other`]) check((await visit(`https://x.example${bad}`)).status === 404, `not a post: ${bad}`);
  await visit(url, null, 'facebookexternalhit/1.1'); await visit(wa); l = await list(); check(l.total.looked === 2 && where(l, a)[0].brought.looked === 2, `people are counted, and the robot that draws the preview is not (${J(l.total)})`);

  // ---- somebody asks for a quote
  const bad = await visit(url, { name: 'Thandi', phone: '12', need: 'Two rooms' }), badly = await bad.text(); check(bad.status === 422 && /check your phone number/.test(badly) && /value="Thandi"/.test(badly) && /Two rooms<\/textarea>/.test(badly) && asks.length === 0, 'a number nobody can phone is asked again, and nothing typed is lost');
  check((await visit(url, { name: 'customer', phone: '082 555 0123' })).status === 422, 'a word that is no name is asked again');
  const robot = await visit(url, { name: 'Buy now', phone: '082 555 0199', site: 'http://x' }); check(robot.status === 303 && (await all("SELECT id FROM pending_actions WHERE type = 'engine.lead.create'")).length === 0, 'what fills in the hidden field is told thank you, and kept nowhere');
  const ok = await visit(url, { name: ' Thandi  Nkosi ', phone: '082 555 0123', need: 'Two bedrooms' }), held = await all("SELECT id, payload FROM pending_actions WHERE type = 'engine.lead.create' AND status = 'pending'");
  check(ok.status === 303 && ok.headers.get('Location').endsWith('/asked') && held.length === 1 && J(JSON.parse(held[0].payload)) === J({ name: 'Thandi Nkosi', phone: '082 555 0123', source: 'Post on Facebook: Oak vinyl in the lounge', description: 'Two bedrooms' }) && J(asks) === J([['Thandi Nkosi', a]]), `it waits as a new lead that says where it came from (${J(held)})`);
  check(/has your number and will phone you/.test(await (await visit(`${url}/asked`)).text()) && (await all('SELECT id FROM eng_lead')).length === 0, 'they are told so, and nothing is recorded before a person approves');
  await visit(url, { name: 'Thandi Nkosi', phone: '0825550123' }); check((await all("SELECT id FROM pending_actions WHERE type = 'engine.lead.create'")).length === 1, 'the same number twice is there once');
  check(!/Thandi|0825550123|082 555/.test((await all("SELECT payload_json FROM eng_event WHERE type = 'job.post_asked'")).map((r) => r.payload_json).join()), 'the record of it holds no name and no number');

  // ---- what it brought in
  l = await list(); check(l.total.asked === 1 && l.total.quotes === 0, 'asked once'); const leadId = (await confirm(held[0].id)).leadId, thandi = await cust('Thandi Nkosi'); await doIt('lead.win', { leadId, partyId: thandi });
  const q = (await doIt('quotation.create', { partyId: thandi, issuedOn: today, currency: 'ZAR', lines: [{ description: 'Oak vinyl', quantityMilli: 1000, unit: null, unitPriceMinor: 100000, taxBp: 1500 }] })).documentId; await doIt('quotation.accept', { quotationId: q });
  const inv = (await doIt('quotation.invoice', { quotationId: q, part: 'full' })).documentId; await doIt('payment.record', { partyId: thandi, amountMinor: 40000, currency: 'ZAR', occurredOn: today, method: 'eft', allocations: [{ documentId: inv, amountMinor: 40000 }] });
  l = await list(); check(J(where(l, a)[0].brought) === J({ looked: 2, asked: 1, quotes: 1, paidMinor: 40000 }), `followed from the post to the money that came in (${J(where(l, a)[0].brought)})`);
  const fitter = await list({ email: 'n@example.com', caps: ['can_make_quotes'] }); check(fitter.total?.asked === 1 && fitter.total.paidMinor === null && fitter.ready.every((r) => r.brought.paidMinor === null), `no money for who may not see it (${J(fitter.total ?? fitter)})`);

  // ---- shown, and their mind changed
  await S.actShow(w.env, { jobId: a, where: 'facebook', photoIds: [after] }, 'owner@example.com'); await S.actShow(w.env, { jobId: a, where: 'whatsapp', photoIds: [after] }, 'owner@example.com'); me = where(await list(), a); check(me.length === 1 && me[0].k === 'shown' && me[0].badge === 'On Facebook and WhatsApp' && me[0].words === 'Post again', 'posted, it says where');
  await S.actShow(w.env, { jobId: a, allowed: false }, 'owner@example.com'); const none = await (await visit(url)).text(); check(/no longer shown/.test(none) && !/Oak vinyl/.test(none) && await pic(1) === 404 && await pic(0) === 404 && /Ask for a quote/.test(none), 'when they change their mind the photos are gone from the page at once; who taps can still ask');
  for (let i = 0; i < 40; i++) await visit(url, { name: `Sam ${i}`, phone: `08255502${String(i).padStart(2, '0')}` }); const many = (await all("SELECT id FROM eng_event WHERE type = 'job.post_asked'")).length; check(many === 30, `${many}: nobody can fill the list of approvals`);
  check((await integrity.verifyIntegrity(w.env)).problems.length === 0 && auth.ROUTE_RULES.some((r) => r.method === 'GET' && r.path.test('/engine/marketing')) && auth.ROUTE_RULES.some((r) => r.method === 'GET' && r.path.test('/engine/marketing/link')), 'the books agree, and the ways to it are open');
});
if (require.main === module) kit.standalone(module.exports);
