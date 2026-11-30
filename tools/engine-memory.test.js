// THE BUSINESS'S MEMORY (worker/src/engine/memory.ts, facts.ts addMemory/voidMemory, migration 0012). Pinned: a note is a recorded fact with who said it and what it is about; recall finds it by the words said (plural, other forms and
// trade synonyms), needs EVERY word of the question, and never guesses; a memory about a customer or document is shown only to someone who may see that record, and a hidden one answers exactly like a missing one; pay and bank
// details are shown only to whoever manages the business; a memory with no subject is its author's (and the owner's); a mistake is withdrawn by a later event and a correction replaces the old one; nothing is edited; the books still verify.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine memory', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity, memory } = eng;
  const auth = kit.bundle('auth.ts', 'authmem');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const sales = { email: 'sales@example.com', caps: ['can_make_quotes'] };   // sees quotes and jobs; not customers' money, not documents of other kinds
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const read = async (m, cap, p) => operations.invokeRead(w.env, m, cap, p);
  const recall = async (m, q, about) => (await read(m, 'memory.recall', { question: q, ...(about ? { aboutKind: about.kind, aboutId: about.id } : {}) }));

  const cust = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mokoena Properties', roles: ['customer'] }, CTX)).id;
  const other = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Nkosi Properties', roles: ['customer'] }, CTX)).id;
  const inv = await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: cust, currency: 'ZAR', issuedOn: '2026-11-20', lines: [{ description: 'Vinyl', quantityMilli: 10000, unit: 'm2', unitPriceMinor: 38000, taxBp: 1500 }] }, CTX);

  // ---- words: tidy, reduced to a stem, filler dropped; the same for what is said and what is asked
  const t = memory.terms;
  check(t('The grey Grouts were chosen').join() === t('grey grout chosen').join() || (t('Grouts').join() === t('grout').join()), 'plural and plain forms reduce to the same word');
  check(t('Café déjà vu')[0] === 'cafe', 'accents are removed');
  check(!t('what did the customer say about the grout').includes('what') && t('what did the customer say about the grout').includes('grout'), 'filler words are dropped');
  check(memory.widen(memory.stem('quote')).includes(memory.stem('estimate')), 'a synonym widens a question word');

  // ---- remembering
  const a = await facts.addMemory(w.env, { text: 'Mr Mokoena wants the grey grout, not the white', subject: { kind: 'party', id: cust }, channel: 'voice' }, CTX);
  check(a.memoryId > 0 && a.eventId > 0 && a.words >= 4 && a.sensitive === false, 'a note is remembered with the event that made it');
  const info = (await read(owner, 'memory.about', { aboutKind: 'party', aboutId: cust })).result.memories[0];
  check(info.author === 'owner@example.com' && info.kind === 'note' && info.channel === 'voice' && info.status === 'active' && info.text.includes('grey grout'), 'it says who, what, how it came in, and its words');
  check(await codeOf(() => facts.addMemory(w.env, { text: '   ' }, CTX)) === 'invalid_input', 'an empty note is refused');
  check(await codeOf(() => facts.addMemory(w.env, { text: 'x'.repeat(2001) }, CTX)) === 'invalid_input', 'a very long note is refused with a clear limit');
  check(await codeOf(() => facts.addMemory(w.env, { text: 'hello there', kind: 'gossip' }, CTX)) === 'invalid_input', 'an unknown kind is refused');
  check(await codeOf(() => facts.addMemory(w.env, { text: 'about nobody', subject: { kind: 'party', id: 9999 } }, CTX)) === 'not_found', 'a note about a record that does not exist is refused');
  check(await codeOf(() => facts.addMemory(w.env, { text: 'about a thing', subject: { kind: 'job', id: 1 } }, CTX)) === 'invalid_input', 'a note can only be about a customer, supplier or document');
  await facts.addMemory(w.env, { text: 'Delivery to Ballito site is on Thursday', kind: 'promise', subject: { kind: 'document', id: inv.id } }, CTX);
  await facts.addMemory(w.env, { text: 'Measured the lounge at 14.2 m2', kind: 'measurement', subject: { kind: 'party', id: other } }, CTX);

  // ---- recall: by the words said, in other forms, and by synonyms; every word needed; nothing guessed
  const r1 = (await recall(owner, 'what did Mokoena say about the grout?')).result;
  check(r1.memories.length === 1 && r1.memories[0].id === a.memoryId, 'a question in other words finds the note');
  check((await recall(owner, 'grouting colour')).result.memories.length === 0, 'a word that was never said finds nothing (colour)');
  check((await recall(owner, 'grouts')).result.memories.length === 1, 'a plural finds the singular');
  check((await recall(owner, 'mokoena white grout')).result.memories.length === 1 && (await recall(owner, 'mokoena black grout')).result.memories.length === 0, 'every word of the question must be found');
  check((await recall(owner, 'size of the lounge')).result.memories.length === 1, 'a synonym finds it: "size" finds a note that says "measured"');
  check((await recall(owner, 'measurement lounge')).result.memories.length === 1, '"measurement" and "measured" meet');
  check((await recall(owner, 'the')).result.memories.length === 0, 'a question of filler words finds nothing, it does not return everything');
  check((await recall(owner, 'grout', { kind: 'party', id: other })).result.memories.length === 0, 'asking within one customer finds only that customer\'s notes');
  check((await read(owner, 'memory.recall', { question: 'grout', surprise: 1 })).status !== 'ok', 'a stray field is refused');

  // ---- who may see it: a hidden record answers exactly like a missing one
  check((await recall(sales, 'grout')).result.memories.length === 0, 'a member who may not see the customer finds none of its notes');
  const hid = await read(sales, 'memory.about', { aboutKind: 'party', aboutId: cust }); const miss = await read(sales, 'memory.about', { aboutKind: 'party', aboutId: 9999 });
  check(hid.status === miss.status && hid.code === miss.code && hid.message === miss.message, 'asking about a customer you may not see answers exactly like asking about one that does not exist');
  check((await recall(owner, 'ballito delivery')).result.memories.length === 1, 'the owner finds a note about a document');

  // ---- a note about nothing in particular belongs to its author (and the owner)
  await facts.addMemory(w.env, { text: 'Idea: offer a free skirting upgrade on large jobs', kind: 'idea' }, { ...CTX, actorEmail: 'sales@example.com' });
  check((await recall(sales, 'skirting upgrade')).result.memories.length === 1, 'its author finds it');
  check((await recall(owner, 'skirting upgrade')).result.memories.length === 1, 'the owner finds it');
  check((await recall({ email: 'else@example.com', caps: ['can_make_quotes'] }, 'skirting upgrade')).result.memories.length === 0, 'another member does not');

  // ---- pay and bank details are the owner's alone
  const pay = await facts.addMemory(w.env, { text: 'Sipho is on R600 per day, bank account 62012345678', subject: { kind: 'party', id: cust } }, CTX);
  check(pay.sensitive === true, 'pay and bank details are marked sensitive');
  check((await recall(owner, 'sipho')).result.memories.length === 1 && (await recall(sales, 'sipho')).result.memories.length === 0, 'only whoever manages the business finds it');
  const accountant = { email: 'acc@example.com', caps: ['can_know_debtors', 'can_manage_invoices'] };
  check((await recall(accountant, 'sipho')).result.memories.length === 0 && (await recall(accountant, 'grout')).result.memories.length === 1, 'an accountant who may see the customer still does not see pay details, but sees the ordinary note');

  // ---- withdrawing and correcting: nothing is edited
  check((await recall(owner, 'white')).result.memories.length === 1, 'before it is withdrawn the note is found');
  const fix = await facts.addMemory(w.env, { text: 'Mr Mokoena wants the charcoal grout, not the white', subject: { kind: 'party', id: cust }, replaces: a.memoryId }, CTX);
  const about = (await read(owner, 'memory.about', { aboutKind: 'party', aboutId: cust })).result.memories;
  check(!about.some((m) => m.id === a.memoryId) && about.some((m) => m.id === fix.memoryId && m.replaces === a.memoryId), 'a correction replaces the old note and says which one');
  check((await recall(owner, 'grey grout')).result.memories.length === 0 && (await recall(owner, 'charcoal grout')).result.memories.length === 1, 'the old words are no longer found, the new ones are');
  check(await codeOf(() => facts.addMemory(w.env, { text: 'replace it again', replaces: a.memoryId }, CTX)) === 'invalid_state', 'a withdrawn memory cannot be replaced again');
  await facts.voidMemory(w.env, { memoryId: fix.memoryId, reason: 'wrong customer' }, CTX);
  check((await recall(owner, 'charcoal')).result.memories.length === 0, 'a withdrawn memory is not found');
  check(await codeOf(() => facts.voidMemory(w.env, { memoryId: fix.memoryId }, CTX)) === 'invalid_state', 'withdrawing twice is refused');
  check(await codeOf(() => facts.voidMemory(w.env, { memoryId: 9999 }, CTX)) === 'not_found', 'withdrawing one that does not exist is refused');
  const kept = await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_memory').first();
  check(kept.n === 6, 'withdrawn memories stay on the books (nothing is deleted)');

  // ---- the document's history shows what was remembered about it
  const hist = (await read(owner, 'records.get', { kind: 'document', id: inv.id })).result.history;
  check(hist.some((h) => /memory/.test(JSON.stringify(h))), 'a document\'s history includes what was remembered about it');

  // ---- the books still verify
  const v = await verifyIntegrity(w.env);
  check(v.ok === true, 'the integrity check passes with memories in the books' + (v.ok ? '' : ': ' + JSON.stringify(v.problems || v).slice(0, 200)));
});

if (require.main === module) kit.standalone(module.exports);
