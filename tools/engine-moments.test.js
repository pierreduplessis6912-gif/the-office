// SAID IN THE MOMENT (branch engine-phase1; docs/decisions/orb-moments.md). TEST on the harness through the real routes, with a scripted model. Pinned: a rant is heard and OFFERED to be kept, never kept by itself; a yes keeps the person's own words exactly
// and nothing a model wrote; a no keeps nothing; nobody else ever sees them, not even another owner; they come back on the next order's card and when asked why, beside what has happened since; and nothing says how anybody felt.
const kit = require('./engine-kit.js');

module.exports = kit.guard('moments', async ({ check }) => {
  const eng = kit.loadEngine(), M = eng && eng.moments, A = eng && eng.askDoor;
  if (!M || !A) { check(false, 'the engine exposes moments'); return; }
  const RANT = 'can you believe builders didnt order that item we needed. Its the second time, I wont let them cost me money a third time.';
  for (const t of [RANT, 'Timber City messed me around again', "I'm sick of Dube paying late", 'Never again with those guys', 'We are done with Mica']) check(A.wayFor(t, []) === 'conversation', `let off steam, so it is heard by the conversation: ${t}`);
  for (const t of ['What does Dube owe us?', 'When was the last time we bought from Mica?', 'Spent R50 on fuel', 'Remember never again to use Mica']) check(A.wayFor(t, []) === 'quick', `not a rant: ${t}`);

  const AV = [...kit.ALL_CAPABILITIES, 'party.story', 'records.find', 'party.create', 'purchase_order.create', 'expense.record', 'parties.find', 'memory.note', 'memory.recall', 'memory.about', 'quotation.create'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' }, seed: kit.seedReceivables(AV), ...spec });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status, W = []; let n = 0;
  const put = (cap, payload) => { n += 1; W.push({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: cap, payload, transcript: 'x' } }, { method: 'POST', path: `/actions/${n}/confirm`, role: 'owner', body: {} }); };
  put('party.create', { kind: 'organisation', name: 'Builders Warehouse', roles: ['supplier'], contact: {} }); put('party.create', { kind: 'organisation', name: 'Patel Builders', roles: ['customer'], contact: {} }); put('party.create', { kind: 'organisation', name: 'Builders Depot', roles: ['supplier'], contact: {} });
  const spent = (on) => put('expense.record', { supplierId: 2, incurredOn: on, method: 'card', category: 'materials', currency: 'ZAR', amountsIncludeTax: true, lines: [{ description: 'Bits', amountMinor: 11500, taxBp: 1500 }], amountPaidMinor: 11500, taxInvoiceHeld: false });
  const last = await run({ before: W.slice(0, -1), ...W[W.length - 1] }); check(status(last) === 200, `the world is built (${JSON.stringify(body(last)).slice(0, 160)})`);
  const say = (steps) => ({ match: /You are the voice of a small/, reply: (input) => { const k = input.messages.filter((m) => m.role === 'assistant').length, s = steps[Math.min(k, steps.length - 1)]; return s; } });
  const offer = (args) => JSON.stringify({ tool: 'words.offer', arguments: args });
  const ask = (text, steps, o = {}) => ({ method: 'POST', path: '/engine/ask', role: o.role || 'owner', body: { text, history: o.history || [] }, ai: [say(steps), { match: /./, reply: () => '{"capability":null}' }] });
  const added = (r, t) => ((r.writes || {})[t] || { added: [] }).added || [];

  // ---- heard, and offered ----
  let r = await run({ before: W, ...ask(RANT, [offer({ who: 'Builders Warehouse', side: 'supplier', reply: "That's twice they have left you short." })]) }), b = body(r);
  check(b.reply && b.reply.text === "That's twice they have left you short. Only you would see it. Shall I keep that against Builders Warehouse, in your own words?" && b.asked === true, `it is heard, and keeping it is offered (${JSON.stringify(b.reply)})`);
  check(added(r, 'eng_memory').length === 0 && (b.held || []).length === 0, 'and nothing is kept, or done, on the strength of a rant');
  const OFFERED = b.reply.text, H = [{ role: 'person', text: RANT }, { role: 'office', text: OFFERED }];
  r = await run({ before: W, ...ask(RANT, [offer({ who: 'builders', side: 'supplier', reply: 'x' })]) });
  check(/^Which one is that: Builders (Warehouse|Depot) or Builders (Warehouse|Depot)\?$/.test(body(r).reply.text), `two suppliers fit, so it asks which, and the customer of nearly the same name is not one of them (${body(r).reply.text})`);
  for (const [reply, why] of [['You sound really angry about this.', 'a word about how they feel'], ['They have cost you R9000 already.', 'a figure nobody gave'], ['Why not drop them?', 'a question or advice']]) { r = await run({ before: W, ...ask(RANT, [offer({ who: 'Builders Warehouse', side: 'supplier', reply })]) }); check(/^I hear you\. Only you/.test(body(r).reply.text), `${why} is not said (${body(r).reply.text.slice(0, 60)})`); }
  r = await run({ before: W, ...ask(RANT, [offer({ who: 'Mokoena', side: 'customer', reply: 'x' }), JSON.stringify({ answer: 'That is twice too many.' })]) });
  check(!/Mokoena|keep that/.test(body(r).reply.text), 'a name the person never said is never offered');

  // ---- yes and no ----
  const YES = { method: 'POST', path: '/engine/ask', role: 'owner', body: { text: 'yes please', history: H } };
  r = await run({ before: W, ...YES }); const kept = added(r, 'eng_memory');
  check(body(r).kept > 0 && kept.length === 1 && /Kept against Builders Warehouse, for your eyes only/.test(body(r).reply.text), `a yes keeps it, with no model asked (${JSON.stringify(body(r)).slice(0, 200)})`);
  for (const [text, why] of [['no leave it', 'a no'], ['nah', 'a nah']]) { r = await run({ before: W, ...YES, body: { text, history: H } }); check(added(r, 'eng_memory').length === 0 && /nothing was kept/.test(body(r).reply.text), `${why} keeps nothing`); }
  r = await run({ before: W, ...ask('what do they cost us a month', [JSON.stringify({ answer: 'Let me look.' })], { history: H }) }); check(added(r, 'eng_memory').length === 0, 'and anything else is just the next thing said');
  const which = [{ role: 'person', text: RANT }, { role: 'office', text: 'Which one is that: Builders Warehouse or Builders Depot?' }, { role: 'person', text: 'the warehouse' }, { role: 'office', text: OFFERED }];
  const about = async (steps, role = 'owner') => ((body(await run({ before: steps, method: 'GET', path: '/engine/memory?about=party:2', role })).result || {}).memories) || [];
  let mine = await about([...W, { ...YES, body: { text: 'yes', history: which } }]);
  check(mine.length === 1 && mine[0].text === RANT, `when it first had to ask which one, what is kept is still the rant (${JSON.stringify(mine.map((m) => m.text))})`);

  // ---- only theirs ----
  const K = [...W, YES]; mine = await about(K);
  check(mine.length === 1 && mine[0].text === RANT && mine[0].author === 'owner@example.com', 'the words are the person\'s own, to the letter');
  check((await about(K, 'admin')).length === 0 && (await about(K, 'accountant')).length === 0, 'nobody else sees them, not even somebody who runs the business too');
  const recall = async (role) => ((body(await run({ before: K, method: 'GET', path: '/engine/memory?q=third', role })).result || {}).memories) || [];
  check((await recall('owner')).length === 1 && (await recall('admin')).length === 0, 'nor by searching for the words');
  r = await run({ before: K, method: 'POST', path: '/engine/memory/void', role: 'admin', body: { memoryId: mine[0].id } }); check(status(r) === 404, `nor can anybody else take them away (${status(r)})`);
  r = await run({ before: K, method: 'POST', path: '/engine/memory/void', role: 'owner', body: { memoryId: mine[0].id } }); check(status(r) === 200, 'the person can, whenever they like');

  // ---- when it matters again ----
  const today = M.dayOf(mine[0].at), nextDay = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10), month = new Date(today).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });   // the database stamps with the real clock
  check(M.dayOf('2026-12-23T22:30:00.000Z') === '2026-12-24' && M.dayOf('2026-12-23 21:59:00') === '2026-12-23', 'said just after midnight here is said today');
  const order = (supplierId, role = 'owner') => ({ method: 'POST', path: '/engine/proposals', role, body: { capability: 'purchase_order.create', payload: { supplierId, orderedOn: '2026-10-03', currency: 'ZAR', lines: [{ description: 'Cement', quantityMilli: 1000, unit: null, unitPriceMinor: 10000, taxBp: 1500 }] }, transcript: 'x' } });
  const card = async (steps, role = 'owner') => { const p = (body(await run({ before: steps, method: 'GET', path: '/actions/pending', role })).pending || []); return (p[p.length - 1] || {}).card || {}; };
  let c = await card([...K, order(2)]);
  check(c.said && c.said[0] === `On ${Number(today.slice(8))} ${month} you said: “${RANT}”` && /^Since then: /.test(c.said[1]), `the next order's card has their own words on it, and what has happened since (${JSON.stringify(c.said)})`);
  check(!(await card([...K, order(2)], 'admin')).said && !(await card([...K, order(4)])).said && !(await card([...W, order(2)])).said, 'and only theirs: not on somebody else\'s card, not for another supplier, not when nothing was kept');
  spent(nextDay); const since = W.slice(-2);
  c = await card([...K, ...since, order(2)]); check(c.said && /one purchase from them, no bad deliveries still open/.test(c.said[1]), `what was bought after that day is counted (${c.said && c.said[1]})`);
  const tale = await run({ before: [...K, ...since], ...ask('Why am I off Builders Warehouse as a supplier?', [JSON.stringify({ tool: 'party.story', arguments: { who: 'Builders Warehouse' } }), JSON.stringify({ answer: 'You said they left you short twice.' })]) });
  // asked in a NEW conversation, in words the rant never used (the first real run with rants could not find it, 51458048430)
  const quick = (args) => ({ match: /You turn one sentence/, reply: () => JSON.stringify({ capability: 'memory.recall', arguments: args }) }), told = { match: /You put a business system's answer/, reply: () => 'You said it.' };
  const again = async (ai, role = 'owner') => body(await run({ before: K, method: 'POST', path: '/engine/ask', role, ai: [told, ...ai], body: { text: "what's my problem with builders warehouse again?" } }));
  let x = await again([quick({ question: 'problem', about: 'Builders Warehouse' })]);
  check(x.result && x.result.memories.length === 1 && x.result.memories[0].text === RANT && x.result.everythingAboutThem === true, `asked about them by name, what was said is found though it never held the word problem (${JSON.stringify(x).slice(0, 220)})`);
  x = await again([quick({ question: 'problem builders warehouse' }), say([JSON.stringify({ tool: 'party.story', arguments: { who: 'Builders Warehouse' } }), JSON.stringify({ answer: 'You said they left you short twice.' })])]);
  check(x.layer === 'conversation' && x.reads[0].result.writtenDown.notes[0].text === RANT, `and when the quick reader finds nothing it does not say so: the conversation looks further (${JSON.stringify(x).slice(0, 160)})`);
  x = await again([quick({ question: 'problem', about: 'Builders Warehouse' }), say([JSON.stringify({ answer: 'Nothing that I can see.' })])], 'admin');
  check(!JSON.stringify(x).includes('third time'), 'and somebody else asking the same is told nothing of it');
  const note = ((((body(tale).reads || [])[0] || {}).result || {}).writtenDown || { notes: [] }).notes[0];
  check(note && note.text === RANT && note.inTheMoment === true && note.sinceThen.boughtFromThemTimes === 1, `asked why, the story has the words and the facts since, marked as said in the moment (${JSON.stringify(note)})`);
  check(!/angry|emotion|mood|sentiment/i.test(JSON.stringify([c, note, mine])), 'and nothing anywhere says how anybody felt');
});

if (require.main === module) kit.standalone(module.exports);
