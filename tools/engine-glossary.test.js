// THE GLOSSARY SCREEN'S DOOR (docs/decisions/orb-conversational-bi.md, "The business's glossary"): the owner writes, replaces and removes a word directly. It is the same fact the conversation makes (a memory), under the same limits,
// so the two are indistinguishable; a word that looks private is refused; a full glossary takes no new word; and the list is what the conversation reads.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine glossary', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, glossaryDoor, memory } = eng;
  const auth = kit.bundle('auth.ts', 'authgloss');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const installer = { email: 'inst@example.com', caps: auth.ROLE_CAPABILITIES.installer || [] };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const list = async (m = owner) => (await operations.invokeRead(w.env, m, 'memory.glossary', {}));
  const save = (term, meaning) => glossaryDoor.saveTerm(w.env, { term, meaning }, CTX);

  const empty = await list();
  check(empty.status === 'ok' && empty.result.terms.length === 0 && empty.result.max === 100, 'a new business has no words and the list says how many it can hold');

  const a = await save('the slate', 'he pays at the end of the month.');
  const l1 = (await list()).result.terms;
  check(a.memoryId > 0 && a.replaced === false && l1.length === 1 && l1[0].term === 'the slate' && l1[0].meaning === 'he pays at the end of the month', 'a word is saved as a memory, trimmed of its closing full stop, and listed');
  const mem = await memory.memoryById(w.env, a.memoryId);
  check(mem && mem.kind === 'decision' && mem.channel === 'glossary' && mem.text === 'the slate = he pays at the end of the month' && mem.author === 'owner@example.com', 'it is the same fact the conversation makes: a decision on the glossary channel, "term = meaning", with its author');

  const same = await save('The Slate', 'he pays at the end of the month');
  check(same.replaced === false && same.memoryId === a.memoryId && (await list()).result.terms.length === 1, 'saying the same thing again records nothing new');
  const b = await save('the slate', 'pay on the last Friday of the month');
  const l2 = (await list()).result.terms;
  check(b.replaced === true && l2.length === 1 && l2[0].meaning === 'pay on the last Friday of the month' && (await memory.memoryById(w.env, a.memoryId)).status === 'voided', 'a new meaning for the same word replaces it in the list (the old fact stays on record as what was once said)');

  check(await codeOf(() => save('', 'x')) === 'invalid_input' && await codeOf(() => save('big = small', 'a size')) === 'invalid_input' && await codeOf(() => save('word', '')) === 'invalid_input' && await codeOf(() => save('word', 'line one\nline two')) === 'invalid_input' && await codeOf(() => save('x'.repeat(61), 'x')) === 'invalid_input' && await codeOf(() => save('word', 'y'.repeat(301))) === 'invalid_input' && await codeOf(() => save('word', 'a {json} thing')) === 'invalid_input', 'a word must be short with no equals sign, a meaning one short line with no brackets');
  check(await codeOf(() => save('pin', 'the card number is 4111 1111 1111 1111')) === 'invalid_input' && (await list()).result.terms.length === 1, 'a meaning that looks private is refused and nothing is saved');

  // removing: the existing memory withdrawal; the word leaves the list at once
  await facts.voidMemory(w.env, { memoryId: l2[0].id, reason: 'removed from the glossary screen' }, CTX);
  check((await list()).result.terms.length === 0, 'a removed word is gone from the list');
  const again = await save('the slate', 'back again');
  check(again.replaced === false && (await list()).result.terms.length === 1, 'a removed word can be taught again');

  // full
  for (let i = 0; i < 99; i++) await save('word ' + i, 'meaning ' + i);
  check((await list()).result.terms.length === 100 && await codeOf(() => save('one too many', 'x')) === 'invalid_state', 'at 100 words a new word is refused, with a reason');
  check((await save('word 5', 'a changed meaning')).replaced === true, 'but a word already there can still be changed when the glossary is full');

  // who reads
  check((await list(installer)).status === 'ok', 'every member can read the list (the conversation uses it for everyone)');

  // the HTTP doors
  const ids = capabilities.CAPABILITY_IDS;
  const seed = (db) => { db.prepare("INSERT INTO eng_config (key, value_json) VALUES ('mode', '\"engine\"')").run(); db.prepare("INSERT INTO eng_config (key, value_json) VALUES ('available', ?)").run(JSON.stringify(ids)); };
  const ENV = { BUSINESS_ID: 'eng-g', ENGINE_REHEARSAL: '1' };
  const put = await kit.route({ env: ENV, seed, method: 'POST', path: '/engine/glossary', role: 'owner', body: { term: 'grippers', meaning: 'the smooth-edge strips at the wall' } });
  check(put.result && put.result.status === 200 && put.result.body.result.term === 'grippers', 'POST /engine/glossary saves a word for a member');
  const bad = await kit.route({ env: ENV, seed, method: 'POST', path: '/engine/glossary', role: 'owner', body: { term: 'a=b', meaning: 'x' } });
  check(bad.result && bad.result.status >= 400 && bad.result.status < 500, 'a word that is refused comes back as a plain refusal, not a crash');
  const got = await kit.route({ env: ENV, seed, before: [{ method: 'POST', path: '/engine/glossary', role: 'owner', body: { term: 'grippers', meaning: 'the smooth-edge strips at the wall' } }], method: 'GET', path: '/engine/glossary', role: 'sales' });
  check(got.result && got.result.status === 200 && got.result.body.result.terms.length === 1 && got.result.body.result.terms[0].term === 'grippers', 'GET /engine/glossary lists the words, for any member');
});

if (require.main === module) kit.standalone(module.exports);
