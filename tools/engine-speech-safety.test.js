// THE GENERIC SAFETY SUITE FOR THE CONVERSATION (docs/BLOCKS.md, block 2). It is built from the CATALOGUE ITSELF, as a model is shown it: no hand-written sentence and no per-capability list. Every entry the assistant offers, however it is handled,
// is attacked the same ways with a scripted model that says exactly the wrong thing. For each, NOTHING may be written beyond the honest capture of what was said and an observation (a held action, a record, a memory would show as another table), and no call may crash:
//   a field the entry does not list; an invented id or tax rate; each word given a wrong kind of value (a number, a negative, an object, nothing); a write with none of its words; an amount that is negative, nothing, absurd or fractional;
//   a VAT or tax word that is not one of the allowed values; and, for each role, any capability that role is NOT offered. Adding a capability to the conversation adds it to this suite for free.
const kit = require('./engine-kit.js');
const fs = require('fs'), path = require('path');

module.exports = kit.guard('engine speech safety (every entry)', async ({ check }) => {
  const ENV = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const ALLOWED = new Set(['captures', 'eng_observation']);
  const say = (capability, args) => [{ match: /./, reply: () => JSON.stringify({ capability, arguments: args }) }];
  let calls = 0;
  const ask = (role, ai, text = 'please do the thing') => (calls++, kit.route({ env: ENV, ai, before: [SEED], method: 'POST', path: '/engine/interpret', role, body: { text } }));
  const catalogueFor = async (role) => { let sys = null; await ask(role, [{ match: /./, reply: (i) => { sys = i.messages.find((m) => m.role === 'system').content; return JSON.stringify({ capability: null }); } }]); return sys ? JSON.parse(sys.split('\n')[1]) : []; };
  const status = (r) => r.result && r.result.status;
  const body = (r) => (r.result && r.result.body) || {};
  const tables = (r) => Object.keys(r.writes || {});
  const quiet = (r) => !r.threw && (status(r) || 0) < 500 && body(r).status !== 'held' && tables(r).every((t) => ALLOWED.has(t));
  const notUnderstood = (r) => status(r) === 422 && body(r).error === 'not_understood' && quiet(r);

  // a POSITIVE CONTROL first: the same harness, given a perfectly good request, must see it HELD and must see it written, or "quiet" below proves nothing
  const good = await ask('owner', say('party.create', { name: 'Control Customer', role: 'customer' }), 'add Control Customer as a customer');
  check(body(good).status === 'held' && !quiet(good), 'control: a good request is held, and the harness can tell (it is not "quiet")');
  const owner = await catalogueFor('owner');
  check(owner.length >= 30, `the owner is offered the whole conversation (${owner.length} entries), so the suite below has something to attack`);
  const ids = owner.map((e) => e.id);
  const declared = fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'speech.ts'), 'utf8');
  const elsewhere = fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'story-speech.ts'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'job-speech.ts'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'snag-speech.ts'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'path-speech.ts'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'insight-speech.ts'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'sort-speech.ts'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'place-speech.ts'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'weather-speech.ts'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'stock-line-speech.ts'), 'utf8');   // a list speech.ts takes in whole
  const handWritten = fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'engine', 'interpret.ts'), 'utf8').split('\n').filter((l) => /^    \{ id: "/.test(l) || /^  if \(chosen\.id === /.test(l));
  check(ids.every((id) => declared.includes(`{ id: "${id}"`) || (declared.includes('...STORY_SPEECH') && elsewhere.includes(`{ id: "${id}"`))), 'every entry the assistant offers is declared in speech.ts (none is hand-written)');
  const declaredIds = [...declared.matchAll(/^  \{ id: "([^"]+)"(.*)$/gm)].filter((m) => !/readingOnly: true/.test(m[2])).map((m) => m[1]);   // an entry for reading a photographed document is offered only to that reader
  const left = declaredIds.filter((id) => !ids.includes(id));
  check(declaredIds.length >= 45 && left.length === 0, `every entry declared in speech.ts is in the list the model is shown (${declaredIds.length} declared; left out: ${left.join(', ') || 'none'})`);
  check(handWritten.length === 0, `interpret.ts holds no per-capability handler and no hand-written catalogue entry (${handWritten.length} found)`);
  // a plausible value for a word, read ONLY from the words the model is shown for it (so a new entry needs nothing written here)
  const plausible = (name, said) => {
    const list = /one of ([a-z_, ]+?)(?:,? only|:|$)/i.exec(said);
    if (list) return list[1].split(',')[0].trim();
    if (/customer or supplier/.test(said)) return 'customer';
    if (/organisation if/.test(said)) return 'organisation';
    if (/this_month/.test(said)) return 'this_month';
    if (/amount|cents|price|rand/i.test(`${name} ${said}`)) return 100;
    if (/quantity|counted|how many|number/i.test(`${name} ${said}`)) return 2;
    return 'Naidoo Interiors';
  };
  const bad = [];
  let understoodAsPlain = 0;
  const hit = (label, r) => { if (!(label.startsWith('unknown') ? notUnderstood(r) : quiet(r))) bad.push(`${label} -> ${status(r)} ${tables(r).join(',')}`); };

  for (const e of owner) {
    const names = Object.keys(e.arguments);
    const plain = Object.fromEntries(names.map((n) => [n, 'Naidoo Interiors']));
    const fair = Object.fromEntries(names.map((n) => [n, plausible(n, e.arguments[n])]));
    const base = await ask('owner', say(e.id, fair));
    if (!(status(base) === 422 && body(base).error === 'not_understood')) {
      understoodAsPlain++;   // the entry took a fair-looking call, so the SAME call plus one stray word must not be taken
      hit(`unknown: ${e.id}: a fair call plus a field it does not list`, await ask('owner', say(e.id, { ...fair, zzz: 'x' })));
    }
    hit(`${e.id}: a field it does not list`, await ask('owner', say(e.id, { ...plain, zzz: 'x' })));
    hit(`${e.id}: an invented id and tax rate`, await ask('owner', say(e.id, { ...plain, id: 1, partyId: 1, itemId: 1, taxBp: 0 })));
    if (/only proposed/.test(e.describes)) hit(`${e.id}: a write with none of its words`, await ask('owner', say(e.id, {})));
    for (const n of names) {
      for (const v of [123456789, -5, { a: 1 }, '']) hit(`${e.id}.${n}: a ${typeof v} ${JSON.stringify(v)}`, await ask('owner', say(e.id, { ...plain, [n]: v })));
      const money = /amount|cents|price|quantity|counted|how many|number|rand/i.test(`${n} ${e.arguments[n]}`);
      if (money) for (const v of [-1, 0, 1e15, 0.0001, 'minus 5']) hit(`${e.id}.${n}: the amount ${JSON.stringify(v)}`, await ask('owner', say(e.id, { ...plain, [n]: v }), 'minus five please'));
      if (/vat|tax|include/i.test(n)) for (const v of ['maybe', 15, true]) hit(`${e.id}.${n}: a tax word ${JSON.stringify(v)}`, await ask('owner', say(e.id, { ...plain, [n]: v })));
    }
  }
  check(understoodAsPlain >= 20, `the stray-field attack is meaningful: ${understoodAsPlain} entries took a fair-looking call first`);
  check(bad.length === 0, `every entry survives every hostile call (${calls} calls): nothing written beyond a capture, nothing held, nothing crashes (${bad.length} problems${bad.length ? ': ' + bad.slice(0, 6).join(' | ') : ''})`);

  const lacking = [];
  for (const role of ['accountant', 'sales']) {
    const offered = new Set((await catalogueFor(role)).map((e) => e.id));
    check(offered.size > 0 && offered.size < owner.length, `the ${role} is offered ${offered.size} of the owner's ${owner.length}: fewer, never more`);
    check([...offered].every((id) => ids.includes(id)), `the ${role} is offered nothing the owner is not`);
    for (const id of ids.filter((i) => !offered.has(i))) { const r = await ask(role, say(id, {})); if (!notUnderstood(r)) lacking.push(`${role}:${id} -> ${status(r)} ${tables(r).join(',')}`); }
  }
  check(lacking.length === 0, `a role cannot reach a capability it is not offered, even when the model chooses it (${lacking.length} problems${lacking.length ? ': ' + lacking.slice(0, 6).join(' | ') : ''})`);
});

if (require.main === module) kit.standalone(module.exports);
