// TWO OPTIONS AND PHOTOS ON ONE QUOTATION, AND THE CUSTOMER'S PAGE (docs/decisions/quote-page.md). Pinned: one approval makes both options and its card shows both with their own totals; the quotation still counts once; a change that does not speak of the second option or the photos leaves them; the PDF and the page show both;
// a customer can only say which one they would like, once, through their own link, and nothing is accepted until a person approves it; option two then IS the quotation, and what was not taken stays in the history; a photo of somebody's home is only ever shown with a yes, and taking it away takes it off every quote.
const kit = require('./engine-kit.js');

module.exports = kit.guard('two options, photos and the customer page', async ({ check }) => {
  const eng = kit.loadEngine(), { facts } = eng, print = kit.bundle('engine/print.ts', 'print-o'), door = kit.bundle('engine/print-door.ts', 'print-door-o'), outer = kit.bundle('engine-print.ts', 'engine-print-o'), S = kit.bundle('short-links.ts', 'short-links-o');
  const auth = kit.bundle('auth.ts', 'auth-o'), contracts = kit.bundle('capability-contract.ts', 'contract-o'), cards = kit.bundle('engine/held-card.ts', 'held-card-o'), re = kit.bundle('engine/quote-reopen.ts', 'quote-reopen-o'), ph = kit.bundle('engine/quote-photos.ts', 'quote-photos-o');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const files = new Map(); w.env.OFFICE_VAULT = { get: async (k) => (files.has(k) ? { arrayBuffer: async () => files.get(k) } : null), put: async (k, v) => { files.set(k, v); } };
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, BROWSER = 'Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile Safari/537.36';
  const row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first(), codeOf = async (f) => { try { await f(); return 'done'; } catch (e) { return e.code || String(e.message).slice(0, 60); } };
  await facts.setBusinessProfile(w.env, { legalName: 'Test & Sons <b>Floors</b>' }, CTX);
  const cust = (await facts.recordParty(w.env, { kind: 'person', name: 'Mrs <i>Naidoo</i>', roles: ['customer'], contact: { phone: '082 555 0101' } }, CTX)).id;
  const item = async (sku, name) => (await facts.createItem(w.env, { sku, name, unit: 'm2' }, CTX)).itemId, oak = await item('A', 'Oak vinyl'), ash = await item('B', 'Ash laminate');
  const photo = async (dir, name) => { const key = `engine-captures/${dir}/${name}.jpg`; files.set(key, new TextEncoder().encode(name).buffer); await w.env.OFFICE_DB.prepare("INSERT INTO captures (raw_text, source, r2_key) VALUES ('x', 'photo', ?)").bind(key).run(); return (await row('SELECT max(id) AS id FROM captures')).id; };

  // ---- the photos
  const sample = await photo('show', 'sample-oak'), sample2 = await photo('show', 'sample-ash'), home = await photo('show', 'a-lounge'), slip = await photo('paper', 'a-slip');
  check((await codeOf(() => facts.setPhoto(w.env, { do: 'sample', itemId: oak, photoId: slip }, CTX))) === 'not_found', 'a photographed slip can never become a photo to show');
  await facts.setPhoto(w.env, { do: 'sample', itemId: oak, photoId: sample }, CTX); await facts.setPhoto(w.env, { do: 'sample', itemId: ash, photoId: sample2 }, CTX);
  check((await ph.samplePhotos(w.env)).get(oak) === sample && JSON.stringify((await ph.sampleList(w.env)).map((s) => s.itemName)) === '["Oak vinyl","Ash laminate"]', 'each product has its sample');
  check(!ph.checkPhotoAct({ do: 'work', photoId: home, caption: 'Lounge' }).ok && /agreed/.test(ph.checkPhotoAct({ do: 'work', photoId: home, caption: 'Lounge', mayShow: false }).reason) && ph.checkPhotoAct({ do: 'work', photoId: home, caption: 'Lounge', mayShow: true }).ok, "a photo of somebody's place is refused without their yes");
  const lines = (name, price) => [{ description: `${name}, 4 mm`, quantityMilli: 44000, unit: 'm2', unitPriceMinor: price, taxBp: 1500 }, { description: 'Fitting', quantityMilli: 40000, unit: 'm2', unitPriceMinor: 9500, taxBp: 1500 }];
  const other = { lines: lines('Ash laminate', 25000), lineItems: [{ lineNo: 1, itemId: ash }], made: [{ lineNo: 1, askedMilli: 40000 }], photos: [{ photoId: sample2, kind: 'sample', caption: 'Ash laminate' }] };
  const payload = { partyId: cust, issuedOn: '2026-12-27', currency: 'ZAR', validUntil: '2099-01-20', lines: lines('Oak vinyl', 32000), lineItems: [{ lineNo: 1, itemId: oak }], made: [{ lineNo: 1, askedMilli: 40000 }], photos: [{ photoId: sample, kind: 'sample', caption: 'Oak vinyl' }, { photoId: home, kind: 'work', caption: 'Lounge, oak vinyl' }], other };
  const propose = (capability, p) => contracts.proposeCapability(w.env, { capability, payload: p, transcript: 't', member: owner });
  check((await propose('quotation.create', payload)).status === 'refused', 'finished work nobody said may be shown is not put on a quote');
  await facts.setPhoto(w.env, { do: 'work', photoId: home, caption: 'Lounge, oak vinyl', itemId: oak, mayShow: true }, CTX);

  // ---- made in one approval, whose card shows both
  const cardOf = async (id) => { const a = await row('SELECT * FROM pending_actions WHERE id = ?', id); return (await cards.withCards(w.env, [{ ...a, payload: JSON.parse(a.payload) }], owner.caps, owner.email))[0].card.lines; };
  const confirm = async (id) => { const a = await row('SELECT id, type, payload FROM pending_actions WHERE id = ?', id); return contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); };
  const held = await propose('quotation.create', payload), card = await cardOf(held.actionId), val = (l, c = card) => (c.find((x) => x.label === l) || {}).value;
  check(held.status === 'held' && val('Option 1') === 'Oak vinyl' && val('Option 2') === 'Ash laminate' && val('Total') === 'R20,562.00' && val('Option 2 total') === 'R17,020.00', `the card names both options and gives both totals (${JSON.stringify(card)})`);
  check(card.some((l) => /Photos/.test(l.label) && /2 samples, 1 of work/.test(l.value)), `and says which photos go with it (${JSON.stringify(card.slice(-3))})`);
  const docId = (await confirm(held.actionId)).body.outcome.documentId, read = async (id, params = {}, p) => (await eng.operations.invokeRead(w.env, owner, id, params, p)).result;
  const all = async () => (await read('quotations.find', { status: 'any' })).quotations;
  check((await all()).length === 1 && (await all())[0].grossMinor === 2056200, 'it is one quotation, counted once, at the first option');
  const offerOf = kit.bundle('engine/quote-other.ts', 'quote-other-o');
  let o = await re.reopenQuote(w.env, docId);
  check(o.lines[0].quantityMilli === 40000 || o.lines[0].exact === true, `the page opens it again (${JSON.stringify(o.lines[0])})`);
  check(o.other && o.other.length === 2 && o.other[0].itemId === ash && o.photos.length === 2 && o.otherPhotos.length === 1 && o.chosen === null, `with its second option and the photos of each (${JSON.stringify([o.other, o.photos, o.otherPhotos])})`);

  // ---- a change that does not speak of them leaves them
  const change = await propose('quotation.revise', { quotationId: docId, validUntil: '2099-02-01' }), kept = await cardOf(change.actionId);
  check(val('Option 2', kept) === 'Ash laminate: stays as it is', `a change of date says the second option stays (${JSON.stringify(kept)})`);
  const second = (await confirm(change.actionId)).body.outcome.documentId, now = await offerOf.offerOf(w.env, second);
  check(now.other.lines.length === 2 && now.photos.length === 2, 'and it does, with the photos');
  const off = await propose('quotation.revise', { quotationId: second, other: null });
  check(val('Option 2', await cardOf(off.actionId)) === 'Ash laminate: taken off', 'taking it off says so');
  check((await propose('quotation.revise', { quotationId: second, other: now.other })).status === 'refused', 'sending what already stands is no change');
  check((await propose('quotation.revise', { quotationId: second, other: { lines: [] } })).code === 'invalid_payload' && (await propose('quotation.accept', { quotationId: second, option: 3 })).code === 'invalid_payload', 'an empty second option and a third are refused');

  // ---- on paper
  const pr = await print.printRecord(w.env, owner, 'document', second), text = JSON.stringify(pr.model);
  check(pr.model.tables.length === 2 && /Option 1: Oak vinyl/.test(text) && /Option 2: Ash laminate/.test(text) && text.includes(print.rand(2056200)) && text.includes(print.rand(1702000)) && /Choose one/.test(text), 'the PDF has both, each with its own total, and says to choose one');

  const N = (first, second) => [offerOf.optionName({ lines: first.map((d) => ({ description: d })), made: [{ lineNo: 1, askedMilli: 1 }, { lineNo: 2, askedMilli: 1 }] }, { lines: second.map((d) => ({ description: d })) }), offerOf.optionName({ lines: second.map((d) => ({ description: d })) }, { lines: first.map((d) => ({ description: d })) })];
  check(JSON.stringify(N(['Fitting', 'Oak vinyl, 4 mm'], ['Fitting', 'Ash laminate, 8 mm'])) === '["Oak vinyl","Ash laminate"]', 'an option goes by what it has and the other has not, whatever comes first');

  // ---- the customer's page
  const minted = (await (await outer.handlePrintDoor(w.env, new URL(`https://x.example/engine/export/share?record=document/${second}`), owner)).json()).result, short = new URL(minted.url).pathname;
  check(minted.message.endsWith('There are two options:\n\nOption 1: Oak vinyl, R20,562\nOption 2: Ash laminate, R17,020\n\nOpen it to see both and choose the one you like.') && !/The total is/.test(minted.message), `the message says both options by name, and no one total (${JSON.stringify(minted.message)})`);
  const said = kit.bundle('engine/payment-reminder.ts', 'chat-amount').amount;
  check(said(1676134) === 'R16761.34' && said(667000) === 'R6,670' && said(23495655) === 'R234,956\u2060.55' && !/,\d{3}\.\d\d/.test(said(356286)), 'cents in a chat never look like a telephone number');
  const visit = async (path, init = {}) => { const r = await S.expand(new Request('https://x.example' + path, { ...init, headers: { 'User-Agent': BROWSER, ...(init.headers || {}) } }), w.env); return r ? outer.handleSharedPage(w.env, new URL(r.url), r.headers.get('User-Agent'), { method: r.method, short: r.headers.get('X-Short-Link') }) : null; };
  const opens = async () => (await eng.shares.sharesOf(w.env, second))[0].opens;
  let page = await visit(short), html = await page.text();
  check(page.status === 200 && /text\/html/.test(page.headers.get('Content-Type')) && /default-src 'none'/.test(page.headers.get('Content-Security-Policy')) && /no-store/.test(page.headers.get('Cache-Control')) && /noindex/.test(page.headers.get('X-Robots-Tag') || '') && !/<script/i.test(html), 'the link opens a page, with no script, that search engines are told to leave alone');
  check(/Option 1: Oak vinyl/.test(html) && /Option 2: Ash laminate/.test(html) && html.includes(print.rand(2056200)) && html.includes(print.rand(1702000)) && /Valid until 1 February 2099/.test(html) && (html.match(/I would like this one/g) || []).length === 2 && /Lounge, oak vinyl/.test(html), 'it shows both options, their totals, the photos and a button for each');
  check(!html.includes('<b>Floors') && !html.includes('<i>Naidoo') && /&#60;i&#62;Naidoo/.test(html), 'and whatever is written in a name is shown, never run');
  check(!/owner@example|photoId|"itemId|margin|cost/i.test(html.replace(/<style>[^]*<\/style>/, "")) && (html.match(/(?:href|src|action)="([^"]*)"/g) || []).every((l) => /="(#option-[12]|\/d\/[a-z0-9-]+\/(pdf|choose|photo\/\d))"/.test(l)), 'it says nothing of the inside of the business, and every address on it is its own');
  check((await opens()) === 1, 'opening it is counted');
  const got = async (p) => { const r = await visit(p); return [r.status, r.headers.get('Content-Type'), r.status === 200 ? new TextDecoder().decode(await r.arrayBuffer()) : '']; };
  check(JSON.stringify([await got(`${short}/photo/0`), await got(`${short}/photo/1`), await got(`${short}/photo/2`)].map((x) => x[2])) === '["sample-oak","a-lounge","sample-ash"]' && (await got(`${short}/photo/3`))[0] === 404 && (await got(`${short}/photo/0`))[1] === 'image/jpeg', 'its photos open, and only the ones on it');
  const pdf = await visit(`${short}/pdf`); check(pdf.headers.get('Content-Type') === 'application/pdf' && (await opens()) === 1, 'the PDF is one tap away, and neither it nor a photo counts as another open');
  check((await visit(short, { headers: { 'User-Agent': 'WhatsApp/2.24' } })).status === 200 && (await visit(`${short}/other`)) === null && (await visit(`${short}/choose`)) === null, 'a chat app still gets its preview, and nothing else opens');

  // ---- her choice
  const choose = (option) => visit(`${short}/choose`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `option=${option}` });
  const waiting = async () => ((await w.env.OFFICE_DB.prepare("SELECT id, payload FROM pending_actions WHERE type = 'engine.quotation.accept' AND status = 'pending'").all()).results);
  check((await choose('3')) === null && (await waiting()).length === 0, 'an option that is not there is not a choice');
  const first = await choose('2'), back = first && first.headers.get('Location');
  check(first && first.status === 303 && back === short && (await waiting()).length === 1 && (await all()).find((q) => q.id === second).status === 'open', 'her choice goes back to the page and waits for a person: nothing is accepted by itself');
  await choose('1'); await choose('2'); check((await waiting()).length === 1, 'pressing again, or changing her mind here, makes no second one');
  html = await (await visit(short)).text(); check(/You chose Option 2: Ash laminate/.test(html) && !/<form/.test(html), 'the page thanks her and the buttons are gone');
  o = await re.reopenQuote(w.env, second); check(o.chosen && o.chosen.option === 2 && o.chosen.actionId === (await waiting())[0].id, `the quote page knows what she chose and which approval waits (${JSON.stringify(o.chosen)})`);
  const ask = await cardOf((await waiting())[0].id); check(val('They chose', ask) === 'Option 2: Ash laminate' && val('Total', ask) === 'R17,020.00', `the approval says which one and what it comes to (${JSON.stringify(ask)})`);
  const taken = (await confirm((await waiting())[0].id)).body, final = taken.outcome.documentId, list = await all();
  check(final !== second && list.find((q) => q.id === final).status === 'accepted' && list.find((q) => q.id === final).grossMinor === 1702000 && list.filter((q) => q.status === 'accepted').length === 1 && list.find((q) => q.id === second).status === 'superseded', `approved, the second option is the quotation (${JSON.stringify(list.map((q) => [q.id, q.status, q.grossMinor]))})`);
  check((await offerOf.offerOf(w.env, final)).other === null && (await offerOf.offerOf(w.env, second)).other !== null, 'with nothing left to choose, and what was offered still on the one it replaced');
  html = await (await visit(short)).text(); check(!/Choose the one you like/.test(html) && /The two options/.test(html) && /class="tile taken"[^]*Option 2 \(your choice\)/.test(html) && !/Option 1 \(your/.test(html), 'once chosen it no longer asks, and marks the choice');
  check(/This quote is accepted: Option 2/.test(html) && !/<form/.test(html), 'her page says it is accepted');
  check((await eng.verifyIntegrity(w.env)).ok === true, 'the books verify with all of it in them');

  // ---- one option, a photo taken away, a last day gone by, a newer version
  const plain = async (more = {}) => { const { other: _o, ...p } = payload, h = await propose('quotation.create', { ...p, ...more }); return (await confirm(h.actionId)).body.outcome.documentId; };
  const linkTo = async (id) => new URL((await (await outer.handlePrintDoor(w.env, new URL(`https://x.example/engine/export/share?record=document/${id}`), owner)).json()).result.url).pathname;
  const one = await plain(), oneLink = await linkTo(one); html = await (await visit(oneLink)).text();
  check(/Yes, please go ahead/.test(html) && !/Option 1/.test(html) && (html.match(/<figure>/g) || []).length === 2, 'a quote with one option asks for a yes');
  await facts.setPhoto(w.env, { do: 'remove', photoId: home }, CTX);
  html = await (await visit(oneLink)).text();
  check(!/Lounge/.test(html) && (await visit(`${oneLink}/photo/1`)).status === 404 && (await ph.workPhotos(w.env)).length === 0, 'a photo that is taken away is gone from a quote already sent');
  await visit(`${oneLink}/choose`, { method: 'POST', body: 'option=1', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  const yes = JSON.parse((await waiting())[0].payload); check(yes.quotationId === one && yes.option === undefined, 'a yes to it waits the same way, and names no option');
  const lone = await propose('quotation.accept', { quotationId: one, option: 2 }); check(lone.status === 'refused', 'a second option that is not there cannot be accepted');
  const late = await plain({ validUntil: '2026-12-28', issuedOn: '2026-12-01', photos: [] }); await w.env.OFFICE_DB.prepare("SELECT 1").first();
  const model = (await print.printRecord(w.env, owner, 'document', late)).model, qd = kit.bundle('engine/quote-door.ts', 'quote-door-o'), realNow = Date.now;
  const RealDate = Date; global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : ['2027-02-01T10:00:00Z'])); } static now() { return new RealDate('2027-02-01T10:00:00Z').getTime(); } };
  let gone; try { gone = [(await qd.offerPage(w.env, late, model)).state, await qd.chooseOption(w.env, late, 'x', 1)]; } finally { global.Date = RealDate; void realNow; }
  check(JSON.stringify(gone) === '["over",false]', `past its last day it can be read and not taken (${JSON.stringify(gone)})`);
  const newer = await plain({ photos: [] }), newerLink = await linkTo(newer); await confirm((await propose('quotation.revise', { quotationId: newer, reference: 'Again' })).actionId);
  html = await (await visit(newerLink)).text(); check(/There is a newer version/.test(html) && !/<form/.test(html), 'an older version says there is a newer one');
  await visit(`${newerLink}/choose`, { method: 'POST', body: 'option=1', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }); check(!(await w.env.OFFICE_DB.prepare("SELECT id FROM eng_event WHERE type = 'quotation.chosen' AND json_extract(payload_json, '$.documentId') = ?").bind(newer).first()), 'and takes no choice');
  const invoice = await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: cust, currency: 'ZAR', issuedOn: '2026-12-27', lines: payload.lines }, CTX), inv = await linkTo(invoice.id);
  check((await visit(`${inv}/pdf`)).headers.get('Content-Type') === 'application/pdf' && !(await visit(`${inv}/choose`, { method: 'POST', body: 'option=1', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }))?.headers.get('Location'), 'an invoice link has its PDF, and takes no choice');
  check(!(await w.env.OFFICE_DB.prepare("SELECT id FROM eng_event WHERE type = 'invoice.paid_said'").first()), 'and a choice sent there is not taken for a payment');
});
if (require.main === module) kit.standalone(module.exports);
