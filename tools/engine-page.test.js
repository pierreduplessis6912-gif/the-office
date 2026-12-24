// THE ORB ON EVERY PAGE (branch engine-phase1; docs/decisions/orb-everywhere.md). TEST on the harness through the real routes, with a scripted model. Pinned: a question asked on a page goes to the conversation, which can see that page through the same
// reads and permissions as the page itself (an invoice, a customer, the bills still open, a list narrowed to some words); a page is a hint, never a fence; amounts are shown as rand; a person never sees through the orb what the page would not show them; and every
// page of the app has the orb and names a room the engine knows.
const fs = require('fs'), path = require('path');
const kit = require('./engine-kit.js');

module.exports = kit.guard('page', async ({ check }) => {
  const P = kit.bundle('engine/page-look.ts', 'page-look'), A = (kit.loadEngine() || {}).askDoor;
  if (!P || !A) { check(false, 'the engine exposes page-look and ask'); return; }
  const V = P.validScope;
  check(V({ kind: 'room', key: 'bills', open: true, text: ' Floornet ' }).text === 'Floornet' && V({ kind: 'room', key: 'bills' }).open === undefined && V({ kind: 'item', id: 3 }).id === 3 && V({ kind: 'room', key: 'a_room_not_known' }) !== null, 'a room, a list narrowed and a record are pages');
  for (const bad of [{ kind: 'room' }, { kind: 'room', key: 'Bills; drop' }, { kind: 'room', key: 'bills', open: 'yes' }, { kind: 'room', key: 'bills', text: 'x'.repeat(121) }, { kind: 'item', id: 0 }, { kind: 'item' }, { kind: 'spaceship', id: 1 }, null, 'bills']) check(V(bad) === null, `not a page: ${JSON.stringify(bad).slice(0, 60)}`);
  const room = { kind: 'room', id: 0, key: 'bills' }, quote = { kind: 'quotation', id: 3 };
  for (const t of ['Which is the biggest?', 'What is this about?', 'Who should I chase first?', 'What does Dube owe us?']) check(A.wayFor(t, [], room) === 'conversation', `on a page, so it can look: ${t}`);
  check(A.wayFor('Spent R50 on fuel', [], room) === 'quick' && A.wayFor('Remind me to call him tomorrow', [], room) === 'quick' && A.wayFor('Make it 35%', [{ role: 'person', text: 'x' }, { role: 'office', text: 'y.' }], quote) === 'quick', 'something to record, and the quick words of a quote, stay quick on any page');

  // ---- a small world, looked at from its pages ----
  const AV = [...kit.ALL_CAPABILITIES, 'records.find', 'records.get', 'party.create', 'supplier_invoice.record', 'item.create', 'location.create', 'stock.receive', 'reports.spend'].filter((x, i, l) => l.indexOf(x) === i);
  const seed = kit.seedReceivables(AV);
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' }, seed, ...spec });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status, W = []; let n = 0;
  const put = (capability, payload) => { n += 1; W.push({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability, payload, transcript: 'x' } }, { method: 'POST', path: `/actions/${n}/confirm`, role: 'owner', body: {} }); };
  put('party.create', { kind: 'organisation', name: 'Floornet', roles: ['supplier'], contact: {} }); put('party.create', { kind: 'organisation', name: 'Builders Warehouse', roles: ['supplier'], contact: {} });
  const bill = (supplierId, no, cents, what) => put('supplier_invoice.record', { supplierId, invoicedOn: '2026-10-01', currency: 'ZAR', supplierInvoiceNumber: no, category: 'materials', taxInvoiceHeld: true, lines: [{ description: what, quantityMilli: 1000, unit: null, unitPriceMinor: cents, taxBp: 1500 }] });
  const people = await run({ before: W.slice(0, -1), ...W[W.length - 1] }); check(status(people) === 200, `two suppliers (${status(people)})`);
  const who = (body(await run({ before: W, method: 'GET', path: '/engine/find?kind=people&role=supplier', role: 'owner' })).result || {}).records || [], id = (name) => (who.find((x) => x.title === name) || { ref: {} }).ref.id;
  bill(id('Floornet'), 'FN-1', 200000, 'Vinyl'); bill(id('Builders Warehouse'), 'BW-9', 50000, 'Cement');
  const built = await run({ before: W.slice(0, -1), ...W[W.length - 1] }); check(status(built) === 200, `and a bill from each (${status(built)} ${JSON.stringify(body(built)).slice(0, 160)})`);
  const seen = [];
  const talk = (steps) => ({ match: /You are the voice of a small[\s\S]*ZQ-P/, reply: (input) => { seen.push(input); const k = input.messages.filter((m) => m.role === 'assistant').length; return steps[Math.min(k, steps.length - 1)]; } });
  const tool = (t, args) => JSON.stringify({ tool: t, arguments: args || {} }), say = (t) => JSON.stringify({ answer: t });
  const on = async (scope, steps, role = 'owner', text = 'Which is the biggest here?') => { seen.length = 0; const r = await run({ before: W, ai: [talk(steps)], method: 'POST', path: '/engine/ask', role, body: { text: `${text} ZQ-P`, ...(scope ? { scope } : {}) } }); return { http: status(r), ...body(r), told: JSON.stringify(seen[seen.length - 1] || {}), wrote: r.writes || {} }; };
  const LOOK = [tool('page.look'), say('The biggest is Floornet at R2,300.')];

  let r = await on({ kind: 'room', key: 'bills', open: true }, LOOK);
  check(r.layer === 'conversation' && r.reply && /R2,300/.test(r.reply.text) && r.told.includes('Floornet') && r.told.includes('Builders Warehouse') && r.told.includes('R2,300') && !r.told.includes('230000'), `the bills page is seen as its owner sees it, in rand (${JSON.stringify([r.http, r.reply, r.told.slice(-400)])})`);
  check(/looking at the suppliers' bills, only the ones still open/.test(r.told) && /anything else in the business/.test(r.told), 'and the conversation is told where the owner is, and that the question may be about anything');
  r = await on({ kind: 'room', key: 'bills', text: 'Floornet' }, LOOK);
  check(r.told.includes('FN-1') || (r.told.includes('Floornet') && !r.told.includes('Builders Warehouse')), `a list narrowed to some words shows only those (${r.told.slice(-300)})`);
  r = await on({ kind: 'customer', id: id('Floornet') }, LOOK);
  check(r.told.includes('one customer or supplier') && r.told.includes('R2,300') && !r.told.includes('Builders Warehouse'), `one supplier's page is that supplier and their papers (${r.told.slice(-300)})`);
  const billId = (((body(await run({ before: W, method: 'GET', path: '/engine/find?kind=bills', role: 'owner' })).result || {}).records || []).find((x) => x.who === 'Floornet') || { ref: {} }).ref.id;
  r = await on({ kind: 'document', id: billId }, LOOK);
  check(r.told.includes('Vinyl') && !r.told.includes('Cement'), `one bill is that bill and its lines (${r.told.slice(-300)})`);
  r = await on({ kind: 'room', key: 'bills' }, [say('I am still here.')], 'owner', 'And something else entirely?');
  check(r.reply && r.reply.text === 'I am still here.', 'a question that is about something else is answered without looking at the page');
  r = await on({ kind: 'room', key: 'settings' }, [tool('page.look'), say('There is nothing to see on this page.')]);
  check(r.http === 200 && r.told.includes('cannot be read'), 'a page with nothing to read says so, and the talk goes on');
  r = await on({ kind: 'room', key: 'bills' }, [tool('page.look'), say('I cannot see that.')], 'installer');
  check(!r.told.includes('R2,300') && !r.told.includes('Floornet'), `the orb shows nobody what the page would not (${r.told.slice(-240)})`);
  r = await on(null, [tool('page.look'), say('Nothing.')], 'owner', 'Who should I chase first?');
  check(!r.told.includes('See what is on the page'), 'away from any page there is no page to look at');
  check(Object.keys(r.wrote).filter((t) => ((r.wrote[t] || {}).added || []).length > 0).every((t) => ['captures', 'eng_interpretation', 'eng_observation'].includes(t)), 'looking records no business fact');

  // ---- every page of the app ----
  const LIB = path.join(__dirname, '..', 'app', 'lib'), files = [], walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.dart')) files.push([path.relative(LIB, p), fs.readFileSync(p, 'utf8')]); } }; walk(LIB);
  const NOWHERE = ['message', 'import', 'page'];   // a record of its own, a form, and the pages behind Settings: nothing there to read
  const named = files.flatMap(([f, s]) => [...s.matchAll(/(?:RoomTab|PageTag\.room)\('([a-z_]+)'/g)].map((m) => [f, m[1]])), money = [...files.find(([f]) => f === 'features/money/money_page.dart')[1].matchAll(/^.*_kinds = .*$/gm)][0][0].match(/\('([a-z]+)',/g).map((x) => x.slice(2, -2)), kinds = [...files.find(([f]) => f === 'features/finding/find_page.dart')[1].matchAll(/\('([a-z]+)', '/g)].map((m) => (m[1] === 'messages' ? 'inbox' : m[1]));
  const lost = [...named, ...money.map((k) => ['money', k]), ...kinds.map((k) => ['find', k])].filter(([f, k]) => !P.ROOMS[k] && !NOWHERE.includes(k) && !f.includes('gallery'));
  check(named.length >= 20 && kinds.length >= 12 && lost.length === 0, `every room the app has is one the orb can look at (${named.length} named; ${lost.map((x) => x.join(':')).join(', ')})`);
  const O = kit.bundle('engine/page-open.ts', 'page-open'), doors = files.find(([f]) => f === 'live_home.dart')[1], noDoor = O ? Object.keys(O.OPENS).filter((k) => !new RegExp(`'${k}'(?: \\|\\| '[a-z_]+')*(?: when [^=]+)? =>`).test(doors)) : ['?'];
  check(noDoor.length === 0, `every page the orb can be asked to open, the app can open (${noDoor.join(', ')})`);
  const live = files.find(([f]) => f === 'live_main.dart')[1], home = files.find(([f]) => f === 'live_home.dart')[1];
  check(/OrbRoutes\(pages\)/.test(live) && /OrbOverlay\(pages: pages/.test(live) && /pages\.house = OrbHouse\(/.test(home) && /speech: _speech/.test(home), 'the live app puts the orb over every page, with its ears');
  check(files.every(([f, s]) => f === 'features/orb/orb_overlay.dart' || !/orb-button/.test(s)), 'and there is still only one');
});

if (require.main === module) kit.standalone(module.exports);
