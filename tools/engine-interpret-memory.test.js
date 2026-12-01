// MEMORY BY SENTENCE (docs/decisions/memory.md, M3 first slice). A SCRIPTED model, so CI never calls a real one. A note is the PERSON'S OWN WORDS (never a model's paraphrase); the model only says which kind it is and whose. Only a sentence
// that asks to remember is remembered, whatever a model chose. Recall is the engine's plain-code recall, scoped to what the asker may see.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine interpret (memory)', async ({ check }) => {
  const ENV_A = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const say = (re, reply) => ({ match: re, reply: () => reply });
  const customer = (name) => ({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'party.create', payload: { kind: 'organisation', name, roles: ['customer'] }, transcript: 'seed' } });
  const confirm = (id) => ({ method: 'POST', path: `/actions/${id}/confirm`, role: 'accountant', body: {} });
  const CUSTOMERS = [customer('Naidoo Interiors'), confirm(1)];
  const SCRIPT = [
    say(/Remember that Naidoo wants the gate in matt black/, call('memory.note', { kind: 'note', about: 'Naidoo Interiors' })),
    say(/Remember we should quote the lounge floor in oak/, call('memory.note', { kind: 'idea' })),
    say(/Remember that Nobody wants a deck/, call('memory.note', { kind: 'note', about: 'Nobody Ltd' })),
    say(/Naidoo wants a pergola/, call('memory.note', { kind: 'note', about: 'Naidoo Interiors' })),
    say(/Remember something odd/, call('memory.note', { kind: 'gossip' })),
    say(/Remember that text from the model/, JSON.stringify({ capability: 'memory.note', arguments: { kind: 'note', text: 'an invented paraphrase' } })),
    say(/What do we know about the gate\?/, call('memory.recall', { question: 'gate', about: 'Naidoo Interiors' })),
    say(/What do we know about oak\?/, call('memory.recall', { question: 'oak' })),
    say(/What do we know about unicorns\?/, call('memory.recall', { question: 'unicorns' })),
  ];
  const interpret = (text, opts = {}) => kit.route({ env: ENV_A, ai: opts.ai || SCRIPT, before: [SEED, ...CUSTOMERS, ...(opts.before || [])], method: 'POST', path: '/engine/interpret', role: opts.role || 'accountant', body: { text } });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const note = (text) => ({ method: 'POST', path: '/engine/interpret', role: 'accountant', body: { text } });
  const memories = (res) => ((body(res).result || {}).memories || []);

  let r = await interpret('Remember that Naidoo wants the gate in matt black');
  check(status(r) === 200 && body(r).status === 'ok' && added(r, 'eng_memory') === 1 && added(r, 'eng_memory_term') > 0 && /Remembered/.test((body(r).result || {}).message || ''), 'a sentence that says to remember is remembered, against the named customer');
  r = await interpret('What do we know about the gate?', { before: [note('Remember that Naidoo wants the gate in matt black')] });
  check(status(r) === 200 && memories(r).length === 1 && memories(r)[0].text === 'Remember that Naidoo wants the gate in matt black' && memories(r)[0].kind === 'note', 'recall finds it, and what was kept is the PERSON\'S OWN WORDS exactly');
  r = await interpret('Remember we should quote the lounge floor in oak');
  check(added(r, 'eng_memory') === 1, 'a note with no name is remembered without a subject');
  r = await interpret('What do we know about oak?', { before: [note('Remember we should quote the lounge floor in oak')] });
  check(memories(r).length === 1 && memories(r)[0].kind === 'idea', 'and found by a word in it, with the kind the model named');
  r = await interpret('What do we know about unicorns?', { before: [note('Remember that Naidoo wants the gate in matt black')] });
  check(status(r) === 200 && memories(r).length === 0, 'nothing remembered about a word means an empty answer, not an invention');
  r = await interpret('Naidoo wants a pergola');
  check(added(r, 'eng_memory') === 0 && status(r) === 422 && body(r).error === 'not_understood', 'a sentence that does not ask to remember is NOT remembered even when a model chose to (the engine reads the sentence too)');
  r = await interpret('Remember that Nobody wants a deck');
  check(added(r, 'eng_memory') === 0 && status(r) >= 400 && /no customer or supplier called Nobody/i.test(JSON.stringify(body(r))), 'a name that is not a customer or supplier is refused in words and nothing is kept');
  r = await interpret('Remember something odd');
  check(added(r, 'eng_memory') === 0 && status(r) === 422, 'a kind that is not one of the engine\'s kinds is not understood');
  r = await interpret('Remember that text from the model');
  check(status(r) === 422 && body(r).error === 'not_understood' && added(r, 'eng_memory') === 0, 'a call carrying a field the entry does not have (a model-supplied text) is not understood, and nothing is kept');
  const kept = await kit.route({ env: ENV_A, ai: SCRIPT, before: [SEED, ...CUSTOMERS, note('Remember that text from the model')], method: 'GET', path: '/engine/memory?q=model', role: 'accountant' });
  const items = ((body(kept).result || {}).memories || []);
  check(items.every((m) => !/invented/.test(m.text)), 'and the model\'s invented text is never kept');
  const probe = []; await interpret('Hello', { ai: [{ match: /./, reply: (i) => { probe.push(i); return JSON.stringify({ capability: null }); } }] });
  const sys = ((probe[0] || { messages: [] }).messages.find((m) => m.role === 'system') || {}).content || '';
  check(sys.includes('memory.recall') && sys.includes('memory.note') && !/Naidoo|matt black/.test(JSON.stringify(probe[0])), 'the model is offered the two memory entries and shown no business data');
});

if (require.main === module) kit.standalone(module.exports);
