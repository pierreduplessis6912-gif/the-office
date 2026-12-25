// SOMEBODY ELSE'S BUSINESS CARD (docs/decisions/papers.md, section 12; worker/src/engine/contact-card.ts). TEST through the real routes, no model is called: the reading is written here. Pinned: one photo makes one card; nobody is added before it is approved; whoever is already on the books is found and only
// what the books do not have is added; a detail on the books is never replaced by a photo; what the card does not say is asked; the photo stays with them.
const kit = require('./engine-kit.js');

module.exports = kit.guard('contact card', async ({ check }) => {
  const eng = kit.loadEngine(); if (!eng || !eng.papers) { check(false, 'the engine exposes papers'); return; }
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'party.edit', 'parties.find', 'paper.record', 'papers.find'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status, added = (r, t) => (((r.writes || {})[t] || {}).added || []);
  const why = (r) => `${status(r)} ${JSON.stringify(body(r)).slice(0, 300)} ${r.threw || ''}`;
  const propose = (capability, payload) => ({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability, payload, transcript: 'as said' } }), confirm = (id, b = {}) => ({ method: 'POST', path: `/actions/${id}/confirm`, role: 'owner', body: b });
  const get = (path, role = 'owner') => ({ method: 'GET', path, role }), edit = (id, seen, changes) => ({ method: 'POST', path: `/actions/${id}/edit-field`, role: 'owner', body: { seen, changes: Object.entries(changes).map(([path, value]) => ({ path, value })) } });
  const model = (read) => [{ match: /business paper photographed/, raw: true, reply: { choices: [{ message: { content: typeof read === 'string' ? read : JSON.stringify(read) } }] } }];
  const shoot = (extra = {}, role = 'owner') => ({ method: 'POST', path: '/engine/capture/paper', role, form: { page1: { name: 'b.jpg', type: 'image/jpeg', text: 'JPEG' }, ...extra } });
  const cardOf = (r) => ((body(r).pending || [])[0] || {}).card || { lines: [] }, value = (c, label) => (c.lines.find((l) => l.label === label) || {}).value, all = (c, label) => c.lines.filter((l) => l.label === label).map((l) => l.value);
  const field = (c, label) => ((c.lines.find((l) => l.label === label) || {}).edit || [])[0] || {};
  const waiting = async (steps, read, id) => cardOf(await run({ ai: model(read), before: steps, ...get(`/actions/pending?id=${id}`) }));
  const read = { kind: 'card', supplier: 'Azura Tiles (Pty) Ltd', person: 'Thandi Mkhize', phone: '+27 (0)82 111 2222', email: 'Thandi@Azura.example', address: '4 Main Road, Eshowe', totalCents: 500, lines: [{ description: 'Tiles' }] };
  const event = (r, type) => added(r, 'eng_event').filter((e) => e.type === type).map((e) => JSON.parse(e.payload_json));

  // ---- 1. nobody we know ----
  let r = await run({ ai: model(read), ...shoot() });
  check(status(r) === 200 && body(r).status === 'held' && added(r, 'eng_party').length === 0, `a photo of a card makes one waiting card and adds nobody (${why(r)})`);
  let S = [shoot()], c = await waiting(S, read, 1);
  check(c.title === "Somebody's business card" && value(c, 'What it is') === 'Business card, add who it is' && value(c, 'Business') === 'Azura Tiles (Pty) Ltd' && value(c, 'Person') === 'Thandi Mkhize' && value(c, 'Phone') === '+27 82 111 2222' && value(c, 'Email') === 'thandi@azura.example' && value(c, 'Address') === '4 Main Road, Eshowe' && value(c, 'On your books') === 'New, will be added', `it says who they are and how to reach them (${JSON.stringify(c.lines.map((l) => [l.label, l.value]))})`);
  check(!c.lines.some((l) => /Where it belongs|VAT|Total|Date/.test(l.label)) && c.paper > 0, 'and nothing about money, with the photo above it');
  check(JSON.stringify(all(c, 'Still to say')) === '["Whether they are a customer or a supplier"]' && field(c, 'They are').options.length === 4, 'what the card cannot say is asked');
  r = await run({ ai: model(read), before: S, ...confirm(1) }); check(status(r) >= 400 && added(r, 'eng_party').length === 0, `and must be said before it can be approved (${why(r)})`);
  const said = edit(1, c.seen, { 'who.as': 'supplier', 'who.phone': '082 111 3333' }); r = await run({ ai: model(read), before: S, ...said }); c = cardOf(r);
  check(status(r) === 200 && value(c, 'They are') === 'A supplier' && value(c, 'Phone') === '082 111 3333' && all(c, 'Still to say').length === 0 && r.aiCalls.length === 1, `both are said on the card, and the photo is not read again (${why(r)})`);
  r = await run({ ai: model(read), before: [...S, said], ...confirm(1) }); const made = event(r, 'party.created')[0] || {}, kept = event(r, 'paper.recorded')[0] || {};
  check(status(r) === 200 && added(r, 'eng_party').length === 1 && made.kind === 'organisation' && made.name === 'Azura Tiles (Pty) Ltd' && JSON.stringify(made.roles) === '["supplier"]' && JSON.stringify(made.contact) === JSON.stringify({ contactPerson: 'Thandi Mkhize', email: 'thandi@azura.example', phone: '082 111 3333', address: '4 Main Road, Eshowe' }), `one approval adds them with everything on it (${why(r)} ${JSON.stringify(made)})`);
  check(kept.partyId === added(r, 'eng_party')[0].id && kept.documentId === null && added(r, 'eng_document').length === 0, 'the photo is tied to them, and no money is recorded');
  const done = [...S, said, confirm(1)]; r = await run({ ai: model(read), before: done, ...get('/engine/records/party/2') }); const rec = body(r).result || {};
  check(((rec.collections || {}).photos || []).length === 1 && (rec.fields || []).some((f) => f.key === 'contactPerson' && f.value === 'Thandi Mkhize'), `their page shows the photo and who to ask for (${why(r)})`);
  r = await run({ ai: model(read), before: done, ...get('/engine/papers') }); check((((body(r).result || {}).papers || [])[0] || {}).title === 'Business card, Azura Tiles (Pty) Ltd' && body(r).result.papers[0].partyId === 2, `and it is among the papers (${why(r)})`);

  // ---- 2. from the list of customers, and a card with only a person on it ----
  r = await run({ ai: model({ kind: 'card', person: 'Sipho Dube', phone: '083 555 1234' }), before: [shoot({ place: 'people:customer' })], ...confirm(1) }); const p = event(r, 'party.created')[0] || {};
  check(status(r) === 200 && p.kind === 'person' && p.name === 'Sipho Dube' && JSON.stringify(p.roles) === '["customer"]' && JSON.stringify(p.contact) === '{"phone":"083 555 1234"}', `taken among the customers it is a customer, and a person stays a person (${why(r)} ${JSON.stringify(p)})`);
  c = await waiting([shoot({ place: 'people:any' })], 'nothing I can read', 1); check(value(c, 'What it is') === 'Business card, add who it is' && all(c, 'Still to say').includes('Their name'), 'one that cannot be read is still a business card to fill in there');
  c = await waiting([shoot({ place: 'people:any' })], { kind: 'slip', supplier: 'Build It' }, 1); check(value(c, 'What it is') === 'Shop slip, already paid', 'but a slip is a slip wherever it is taken');
  check(status(await run({ ai: model(read), ...shoot({ place: 'people:worker' }) })) === 422, 'and there are no other lists');

  // ---- 3. already on the books ----
  const have = [propose('party.create', { kind: 'organisation', name: 'Azura Tiles', roles: ['customer'], contact: { phone: '035 474 0000' } }), confirm(1)];
  c = await waiting([...have, shoot({ place: 'people:supplier' })], read, 2);
  check(value(c, 'On your books') === 'Azura Tiles, already there' && value(c, 'They are') === 'Both, a customer and a supplier' && all(c, 'Look at this').some((x) => /have 035 474 0000 as their phone\. That stays/.test(x)), `somebody already there is found, and what the books have is said (${JSON.stringify(c.lines.map((l) => [l.label, l.value]))})`);
  r = await run({ ai: model(read), before: [...have, shoot({ place: 'people:supplier' })], ...confirm(2) }); const rev = event(r, 'party.revised')[0] || {};
  check(status(r) === 200 && added(r, 'eng_party').length === 0 && JSON.stringify(rev.addRoles) === '["supplier"]' && rev.contact.phone === undefined && rev.contact.email === 'thandi@azura.example' && rev.contact.contactPerson === 'Thandi Mkhize', `only what was missing is added, and the number stays (${why(r)} ${JSON.stringify(rev)})`);
  c = await waiting([...have, shoot()], { kind: 'card', supplier: 'Quite Another Name', phone: '+27 35 474 0000' }, 2); check(value(c, 'On your books') === 'Azura Tiles, already there', 'the same number finds them under another name');
  const apart = edit(2, c.seen, { 'who.on': 'new' }); r = await run({ ai: model({ kind: 'card', supplier: 'Quite Another Name', phone: '+27 35 474 0000' }), before: [...have, shoot()], ...apart }); c = cardOf(r);
  check(value(c, 'On your books') === 'New, will be added' && all(c, 'Look at this').some((x) => /Azura Tiles is already on your books/.test(x)), `and it can be said that it is somebody else (${why(r)})`);
  c = await waiting([...have, shoot()], { kind: 'card', supplier: 'azura tiles', phone: '035 474 0000' }, 2); check(all(c, 'Look at this').some((x) => /already have all of this/.test(x)), 'a card that says nothing new says so');
  r = await run({ ai: model({ kind: 'card', supplier: 'azura tiles', phone: '035 474 0000' }), before: [...have, shoot()], ...confirm(2) }); check(status(r) === 200 && event(r, 'party.revised').length === 0 && event(r, 'paper.recorded').length === 1, `and only the photo is kept (${why(r)})`);
  const twin = edit(2, c.seen, { 'who.on': 'new', 'who.as': 'supplier' }); r = await run({ ai: model({ kind: 'card', supplier: 'azura tiles', phone: '035 474 0000' }), before: [...have, shoot(), twin], ...confirm(2) }); check(status(r) >= 400 && added(r, 'eng_party').length === 0, `the same name is never added twice (${why(r)})`);

  // ---- 4. both sides, changing what it is, and what a reading may not do ----
  c = await waiting([shoot()], { kind: 'other', supplier: 'Azura' }, 1); r = await run({ ai: model({ kind: 'other', supplier: 'Azura' }), before: [shoot()], ...edit(1, c.seen, { what: 'card' }) }); c = cardOf(r);
  check(status(r) === 200 && value(c, 'Business') === 'Azura' && field(c, 'Phone').kind === 'text' && field(c, 'Phone').optional === true, `something else can be made a business card, with its empty places to fill (${why(r)})`);
  c = await waiting([shoot()], { ...read, phone: 'call me maybe', email: 'not an address' }, 1); check(value(c, 'Phone') === 'Not said' && value(c, 'Email') === 'Not said', 'what cannot be a number or an address is left for the person');
  r = await run({ ai: model(read), before: [shoot()], ...edit(1, (await waiting([shoot()], read, 1)).seen, { 'who.phone': 'abc' }) }); check(all(cardOf(r), 'Look at this').some((x) => /phone number/.test(x)), `a number typed wrong is said on the card (${why(r)})`);
  const W = kit.bundle('engine/contact-card.ts', 'contactcard'), j = W.joinWho({ person: '', phone: '1', email: '', address: '', as: '', on: 'new' }, { person: 'T', phone: '2', email: '', address: 'x', as: '', on: 'new' });
  check(j.person === 'T' && j.phone === '1' && j.address === 'x', 'the back of a card fills in what the front does not say');
});
if (require.main === module) kit.standalone(module.exports);
