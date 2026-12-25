// THE BUSINESS CARD (docs/decisions/business-card.md). Pinned: what a card may say; that it shares the name, logo, colour and numbers with the invoices; that nothing is public until the business switches it on and nothing after it switches it off; that a home address stays off it unless asked;
// that the page runs no script and escapes every word; that the address of a card opens that business's card and nothing else, as a stranger.
const kit = require('./engine-kit.js');

module.exports = kit.guard('business card', async ({ check }) => {
  const eng = kit.loadEngine(), C = eng.card, { facts } = eng, CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  if (!C) { check(false, 'the engine exposes card'); return; }
  const w = kit.makeWorld(); w.configure({ currency: 'ZAR' });
  const no = async (v) => { try { await facts.setCard(w.env, v, CTX); return null; } catch (e) { return e.message; } }, now = () => C.cardStatus(w.env);

  // ---- what may be on it ----
  check((await now()).live === false && (await C.publicCard(w.env)) === null, 'a new business has no card that anybody can open');
  check(/business name first/.test(await no({ live: true, phone: '035 789 1234' })), 'a card needs the business name');
  await facts.setBusinessProfile(w.env, { legalName: 'Naidoo Interiors (Pty) Ltd', tradingName: 'Naidoo <b>Interiors</b>', address: '12 Main Road, Empangeni' }, CTX);
  check(/phone number or an email first/.test(await no({ live: true })), 'and a way to reach somebody');
  for (const [v, why] of [[{ nonsense: 1 }, /not a field/], [{ headline: 'x'.repeat(81) }, /at most 80/], [{ services: Array.from({ length: 9 }, (_, i) => `S${i}`) }, /at most 8/], [{ services: ['x'.repeat(41)] }, /too long/], [{ services: 'Carpets' }, /list of words/], [{ design: 'neon' }, /clean, bold, dark/], [{ whatsapp: 'call me' }, /phone number/], [{ website: 'javascript:alert(1)' }, /website/], [{ accentColour: 'red' }, /colour like/], [{ live: 'yes' }, /true or false/], [{}, /say what to change/]]) check(why.test((await no(v)) || ''), `refused with a reason: ${JSON.stringify(v).slice(0, 40)}`);
  await facts.setCard(w.env, { live: true, design: 'bold', headline: 'Floors & blinds, "fitted"', services: ['Carpets', ' carpets ', 'Blinds'], area: 'Zululand', person: 'Priya Naidoo', role: 'Owner', phone: '035 789 1234', whatsapp: '082 111 2222', email: 'info@example.co.za', website: 'www.example.co.za', accentColour: '#F2C94C' }, CTX);
  const s = await now();
  check(s.live && s.card.services.join() === 'Carpets,Blinds' && s.card.name === 'Naidoo <b>Interiors</b>', 'it is on, with the trading name, and a service is not there twice');
  const brand = await eng.brand.currentBrand(w.env);
  check(brand.phone === '035 789 1234' && brand.accentColour === '#F2C94C' && s.card.accent === '#F2C94C', 'the phone and the colour are the ones on the invoices, changed in one go');
  check(s.card.address === null && s.hasAddress === true, 'the business address stays off the card until somebody asks for it: it is often a home');
  check(/change nothing/.test(await no({ headline: 'Floors & blinds, "fitted"' })), 'saving what is already there is refused in words');
  await facts.setBrand(w.env, { phone: '035 000 0000' }, CTX); check((await now()).card.phone === '035 000 0000', 'a new number on the invoices is the new number on the card');

  // ---- the page and the contact ----
  const P = kit.bundle('card-page.ts', 'card-page'), at = '/c/naidoo-abcdefghjk', card = (await C.publicCard(w.env)), html = P.cardHtml(card, at, 'https://x.example');
  check(!/<b>Interiors/.test(html) && /&#60;b&#62;Interiors/.test(html) && !/<script/i.test(html) && !/https?:\/\/(?!x\.example|wa\.me|www\.example\.co\.za)/.test(html), 'every word is escaped, there is no script, and nothing is loaded from anywhere else');
  check(/href="tel:\+27350000000"/.test(html) && /href="https:\/\/wa\.me\/27821112222"/.test(html) && /href="mailto:info@example\.co\.za"/.test(html) && /href="https:\/\/www\.example\.co\.za"/.test(html) && /contact\.vcf"/.test(html), 'call, WhatsApp, email, website and save, each to the right place');
  check(!/Main Road|Directions/.test(html) && /og:image/.test(html) && /og:title/.test(html), 'no address and no directions when it is not shown; words and a picture under the link');
  const vcf = P.cardContact(card, 'https://x.example' + at);
  check(vcf.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\n') && vcf.endsWith('END:VCARD\r\n') && vcf.includes('FN:Priya Naidoo (Naidoo <b>Interiors</b>)') && vcf.includes('TEL;TYPE=WORK,VOICE:+27350000000') && vcf.includes('TEL;TYPE=CELL:+27821112222') && vcf.includes('NOTE:Floors & blinds\\, "fitted"') && !vcf.includes('Main Road'), 'the contact a phone saves, with its commas kept');
  check(P.cardContact({ ...card, person: 'A\nTEL:123', headline: null }, 'x').split(/\r?\n/).filter((l) => l.startsWith('TEL')).length === 2, 'and nothing typed into a name can add a line to it');
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0), ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const c of ['#1F3A5F', '#0F6B4F', '#B3261E', '#F2C94C', '#FFFFFF', '#000000', '#8A8A8A', '#C2410C']) check(ratio(c, P.inkOn(c)) >= 4.4 && ratio(P.readable(c), '#ffffff') >= 4.4, `words can be read on ${c}, and in it on white (${ratio(c, P.inkOn(c)).toFixed(1)}, ${ratio(P.readable(c), '#ffffff').toFixed(1)})`);
  for (const d of C.DESIGNS) check(P.cardHtml({ ...card, design: d }, at, 'https://x.example').includes('</html>'), `the ${d} design draws`);
  check(P.international('+44 20 7946 0000') === '442079460000' && P.international('0027 35 1') === '27351' && P.international('035 789 1234') === '27357891234', 'numbers are made international');

  // ---- its address ----
  const L = kit.bundle('card-link.ts', 'card-link'), env = { ...w.env, BUSINESS_ID: 'acme-co', SESSION_SECRET: 'x'.repeat(40) };
  const path1 = await L.cardPath(env, 'Naidoo Interiors'), path2 = await L.cardPath(env, 'New Name'), other = await L.cardPath({ ...env, BUSINESS_ID: 'other-co' }, 'Naidoo Interiors');
  check(/^\/c\/naidoo-interiors-[a-hjkmnp-z2-9]{10}$/.test(path1) && path2.slice(-10) === path1.slice(-10) && other.slice(-10) !== path1.slice(-10), `one address for each business, and it outlives a change of name (${path1})`);
  const open = (p, init) => L.expandCard(new Request('https://x.example' + p, init), { ...env, BUSINESS_ID: undefined }), long = await open(path1, { headers: { Cookie: 'office_session=abc' } });
  const said = JSON.parse(Buffer.from(new URL(long.url).searchParams.get('sig').split('.')[0], 'base64url').toString());
  check(new URL(long.url).pathname === '/engine/card/page/pdf' && said.b === 'acme-co' && said.path === '/engine/card/page/pdf' && said.exp - Date.now() < 6 * 60000 && !long.headers.get('Cookie'), 'opening it is a request to that business, for that page, for a few minutes, as a stranger');
  check(new URL((await open(path2 + '/contact.vcf')).url).pathname === '/engine/card/contact/pdf', 'an old or a new name before the code opens the same card');
  for (const bad of ['/c/' + 'a'.repeat(10), '/c/', path1 + '/other', path1 + 'x', '/c/../auth/me']) check((await open(bad)) === null, `not a card: ${bad}`);
  check((await open(path1, { method: 'POST' })) === null && (await L.cardPath({ ...env, BUSINESS_ID: undefined }, 'x')) === null, 'it is only opened, never posted to');

  // ---- the doors ----
  const D = kit.bundle('engine-card.ts', 'engine-card'), door = async (part, e = w.env) => D.handlePublicCard(e, new URL(`https://x.example/engine/card/${part}/pdf?at=${encodeURIComponent(path1)}`));
  const page = await door('page'); check(page.status === 200 && /default-src 'none'/.test(page.headers.get('Content-Security-Policy')) && page.headers.get('X-Robots-Tag').includes('noindex'), 'the page opens, may load nothing but its own logo, and stays out of search engines');
  const saved = await door('contact'); check(saved.headers.get('Content-Type').startsWith('text/vcard') && /filename="Naidoo-b-Interiors-b\.vcf"/.test(saved.headers.get('Content-Disposition')), `the contact is a file a phone opens (${saved.headers.get('Content-Disposition')})`);
  check((await door('logo')).status === 404 && (await door('picture')).headers.get('Content-Type') === 'image/png' && (await D.handlePublicCard(w.env, new URL('https://x.example/engine/card/page/pdf?at=//evil.example'))).status === 404, 'with no logo the card is still drawn, and the address inside the page is never somebody else\'s');
  const { makePng } = require('./logo-prep.test.js'), png = new Uint8Array(makePng(300, 100, 6, (x) => (x > 50 && x < 250 ? [200, 40, 40, 255] : [0, 0, 0, 0])));
  await facts.setBrand(w.env, { logo: { key: 'logos/a/1.png', originalKey: null, format: 'png', width: 300, height: 100, bytes: 900, crop: null, quality: 'ok' } }, CTX);
  const files = { ...w.env, OFFICE_VAULT: { get: async (k) => (k.startsWith('previews/') ? null : { arrayBuffer: async () => png.slice().buffer }), put: async () => undefined } };
  check((await door('logo', files)).headers.get('Content-Type') === 'image/png' && (await door('picture', files)).status === 200 && /og:image" content="https:\/\/x\.example\/c\//.test((await (await door('page', files)).text()).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))), 'with a logo it is on the card, and under the link');
  const seenAs = async (caps) => D.handleCardDoor({ ...env }, new URL('https://x.example/engine/card'), { email: 'a@example.com', caps });
  const mine = await (await seenAs(['can_manage_settings'])).json();
  check(mine.status !== 'ok' || (mine.result.url.startsWith('https://x.example/c/') && mine.result.starters.length >= 8 && mine.result.designs.length === 3), `the member's door gives the address and the words to start from (${JSON.stringify(mine).slice(0, 160)})`);
  await facts.setCard(w.env, { live: false }, CTX);
  check((await C.publicCard(w.env)) === null && (await door('page')).status === 404 && (await door('contact')).status === 404 && (await door('logo', files)).status === 404, 'switched off, nothing of it opens any more');

  // ---- their own printed card ----
  const Rd = kit.bundle('engine/card-read.ts', 'card-read'), got = Rd.ownCardFields('Here: {"person":"Priya Naidoo","role":"Owner","phone":"035 789 1234","whatsapp":"ask me","email":"Priya@X.co.za","website":"www.x.co.za","services":["Tiles",7,"Blinds"],"headline":"","live":true,"accentColour":"#000000"}');
  check(JSON.stringify(got) === JSON.stringify({ person: 'Priya Naidoo', role: 'Owner', phone: '035 789 1234', email: 'priya@x.co.za', website: got.website, services: ['Tiles', 'Blinds'] }) && Rd.ownCardFields('sorry') === null, `what it says is held to the rules of typed words, and nothing else gets through (${JSON.stringify(got)})`);
  const photo = { key: 'cards/eng-a/1798155769162.jpg', width: 1680, height: 940 };
  check(/Photograph your printed card first/.test(await no({ design: 'own' })), 'the look of their own card needs the card');
  for (const bad of ['logos/eng-a/1798155769162.jpg', 'cards/eng-a/../x.jpg', 'cards/eng-a/1.png', 'https://evil.example/1798155769162.jpg']) check(C.checkCardInput({ picture: { ...photo, key: bad } }).ok === false, `not a photo of a card: ${bad}`);
  await facts.setCard(w.env, { live: true, design: 'own', picture: photo }, CTX);
  const printed = await (await door('page', files)).text(), shot = await door('photo', files);
  check(/<img class="own" src="&#47;|<img class="own" src="\/c\//.test(printed) && !/<h1>/.test(printed) && /tel:\+/.test(printed) && /og:image" content="https:\/\/x\.example\/c\/[^"]*picture\?v=/.test(printed) && (await door('picture', files)).headers.get('Content-Type') === 'image/jpeg' && shot.headers.get('Content-Type') === 'image/jpeg', 'their card is the top of the page and the picture under the link, with the buttons below it');
  check(new URL((await open(path1 + '/card.jpg')).url).pathname === '/engine/card/photo/pdf', 'and has its own address');
  await facts.setCard(w.env, { design: 'bold' }, CTX); check((await door('photo', files)).status === 404 && /<h1>/.test(await (await door('page', files)).text()), 'with another look the photo is not shown to anybody');

  // ---- the exact spot: where Directions go ----
  const M = kit.bundle('map-place.ts', 'map-place'), PIN = '-28.783112,32.037654', url3d = 'https://www.google.com/maps/place/Zulu/@-28.70,32.00,17z/data=!3m1!4b1!4m6!3m5!1s0x1!8m2!3d-28.783112!4d32.037654!16s';
  for (const t of ['-28.783112, 32.037654', '(-28.783112,32.037654)', url3d, 'https://www.google.com/maps/search/?api=1&query=-28.783112%2C32.037654', 'https://maps.google.com/?q=-28.783112,32.037654', 'https://www.google.com/maps/search/-28.783112,+32.037654?entry=tts']) check(M.spotIn(t) === PIN, `the spot is read from: ${t.slice(0, 70)}`);
  for (const t of ['https://www.google.com/maps/@-28.783112,32.037654,17z', '-28.78, 32.03', '12 Main Road', '-98.783112, 32.037654']) check(M.spotIn(t) === null, `not an exact spot: ${t}`);
  const asked = [], web = (map) => async (u) => { asked.push(u); return { headers: new Headers(map[u] ? { Location: map[u] } : {}) }; };
  check((await M.findSpot('Our shop https://maps.app.goo.gl/abc123?g_st=ac', web({ 'https://maps.app.goo.gl/abc123?g_st=ac': url3d }))) === PIN && asked.length === 1, 'a shared short link is followed to the place');
  asked.length = 0; check((await M.findSpot('https://evil.example/maps', web({}))) === null && (await M.findSpot('https://maps.app.goo.gl/x', web({ 'https://maps.app.goo.gl/x': 'http://169.254.169.254/latest' }))) === null && asked.length === 1, 'nothing but Google\'s map addresses is ever opened');
  check((await M.handlePlace(new URL('https://x.example/engine/business/place?text=' + encodeURIComponent('-28.783112, 32.037654')), { email: 'a@b.co', caps: [] })).status === 403, 'only whoever manages the business sets it');
  await facts.setBusinessProfile(w.env, { address: '12 Main Road, Empangeni', mapPin: PIN }, CTX); await facts.setCard(w.env, { live: true, showAddress: true }, CTX);
  let at2 = await (await door('page', files)).text(); check(/maps\/dir\/\?api=1&#38;destination=-28\.783112%2C32\.037654"/.test(at2) && !/maps\/search/.test(at2) && /GEO:-28\.783112;32\.037654/.test(await (await door('contact', files)).text()), 'Directions go to the spot itself, and the saved contact holds it');
  await facts.setCard(w.env, { showAddress: false }, CTX); at2 = await (await door('page', files)).text(); check(!/28\.783/.test(at2) && !/28\.783/.test(await (await door('contact', files)).text()), 'a business that does not show its address does not show the spot either');
  const set = kit.loadEngine().capabilities.ENGINE_CONTRACTS.find((c) => c.id === 'business.profile.set');
  check((await set.stamp(w.env, { address: '99 Other Road' })).mapPin === null && (await set.stamp(w.env, { address: '99 Other Road', mapPin: PIN })).mapPin === PIN && !('mapPin' in (await set.stamp(w.env, { address: '12 main road, empangeni' }))) && !('mapPin' in (await set.stamp(w.env, { legalName: 'X' }))), 'a new address takes the old spot off, unless the spot is said again');
  await facts.setBusinessProfile(w.env, { mapPin: null }, CTX); await facts.setCard(w.env, { showAddress: true }, CTX); check(/maps\/search\/\?api=1/.test(await (await door('page', files)).text()), 'with no spot the address is looked for, as before');

  // ---- through the real routes: held, approved, opened ----
  const ENV = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' }, P0 = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const put = (payload, role = 'owner') => ({ method: 'POST', path: '/engine/proposals', role, body: { capability: 'business.card.set', payload, transcript: 'the card' } }), yes = (n) => ({ method: 'POST', path: `/actions/${n}/confirm`, role: 'owner', body: {} });
  const name = { method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: 'business.profile.set', payload: { legalName: 'Zulu Interiors' }, transcript: 'x' } };
  const held = await kit.route({ env: ENV, before: [P0, name, yes(1)], ...put({ live: true, phone: '035 789 1234' }) });
  check(held.result.body.status === 'held' && !(held.writes || {}).eng_event, 'a change of the card is held, and records nothing by itself');
  const read = await kit.route({ env: ENV, before: [P0, name, yes(1), put({ live: true, phone: '035 789 1234' }), yes(2)], method: 'GET', path: '/engine/card', role: 'installer' });
  check(read.result.status === 200 && read.result.body.result.live === true && read.result.body.result.mayChange === false && /\/c\/zulu-interiors-/.test(read.result.body.result.url || ''), `approved, anybody in the business can send it, field staff too (${JSON.stringify(read.result.body).slice(0, 200)})`);
  check((await kit.route({ env: ENV, before: [P0, name, yes(1)], ...put({ live: true, phone: '035 789 1234' }, 'installer') })).result.status === 403, 'but only whoever manages the business changes it');
  // a photo is kept and read, and changes nothing; the file is made of plain bytes a form can carry
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 3, 0xac, 6, 0x90, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]), stored = new Map(), role = (caps) => ({ email: 'a@b.co', caps });
  const own = { ...w.env, BUSINESS_ID: 'eng-a', OFFICE_VAULT: { put: async (k, v) => { stored.set(k, v); }, get: async (k) => (stored.has(k) ? { arrayBuffer: async () => stored.get(k) } : null) } };
  const put1 = (bytes, caps = ['can_manage_settings']) => { const f = new FormData(); f.set('photo', new File([bytes], 'c.jpg', { type: 'image/jpeg' })); return D.handleCardPhoto(new Request('https://x.example/engine/card/photo', { method: 'POST', body: f }), own, role(caps)); };
  const events = () => w.db.prepare('SELECT COUNT(*) AS n FROM eng_event').get().n, was = events(), up = await put1(jpeg), pic = (await up.json()).result;
  check(up.status === 200 && pic.picture.width === 1680 && pic.picture.height === 940 && C.checkCardInput({ picture: pic.picture }).ok && stored.size === 1 && events() === was, `the photo is kept and measured, records nothing, and is one the card accepts (${JSON.stringify(pic)})`);
  check((await put1(new TextEncoder().encode('hello'))).status === 422 && (await put1(jpeg, [])).status === 403 && stored.size === 1, 'only a photo, and only from whoever manages the business');
  await facts.setCard(own, { design: 'own', picture: pic.picture }, CTX);
  check((await D.handleCardPhoto(new Request('https://x.example/engine/card/photo'), own, role([]))).status === 200, 'anybody in the business can see it, to send it');
  const spoken = await kit.route({ env: ENV, ai: [{ match: /./, reply: () => JSON.stringify({ capability: 'business.card.set', arguments: { area: 'Zululand' } }) }], before: [P0, name, yes(1)], method: 'POST', path: '/engine/interpret', role: 'owner', body: { text: 'Put on my business card that we work in Zululand' } });
  check(spoken.result.body.status === 'held', `it can be said (${JSON.stringify(spoken.result.body).slice(0, 160)})`);
});

if (require.main === module) kit.standalone(module.exports);
