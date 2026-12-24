// SETTING THE BUSINESS UP (docs/decisions/engine-onboarding.md, O3a): what is left to set up is worked out from the records alone, one item is offered at a time in a fixed order, nothing is required, nothing is written by asking,
// and each item can be answered in one sentence that becomes a HELD proposal (never a record). A SCRIPTED model, so CI never calls a real one.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine setup', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities } = eng;
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ currency: 'ZAR' });
  const read = (perms) => capabilities.READS.find((q) => q.id === 'setup.status').run(w.env, { perms: new Set(perms || ['business.manage']), available: new Set(kit.ALL_CAPABILITIES) }, {});
  const events = async () => (await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first()).n;

  // an empty business: nothing is done, the first item is offered, all five are listed in a fixed order
  const s0 = await read();
  check(s0.items.map((i) => i.id).join() === 'profile,customers,suppliers,products,bank' && s0.items.every((i) => !i.done) && s0.next.id === 'profile' && s0.remaining === 5 && s0.allDone === false, 'an empty business: five items in a fixed order, none done, the business details first');
  check(s0.items.every((i) => i.title && i.ask && i.example && i.evidence), 'every item says what it is, how to answer it, an example, and what the records show');
  check(s0.firstRun === true, 'an empty business is on its first run');
  const before = await events();
  await read(); await read();
  check((await events()) === before, 'asking what is left records nothing');

  const w2 = kit.makeWorld(); w2.configure({ currency: 'ZAR' });
  await facts.recordParty(w2.env, { kind: 'person', name: 'First', roles: ['customer'] }, CTX);
  const sCust = await capabilities.READS.find((q) => q.id === 'setup.status').run(w2.env, { perms: new Set(['business.manage']), available: new Set(kit.ALL_CAPABILITIES) }, {});
  check(sCust.firstRun === false && sCust.items[0].done === false, 'any record at all ends the first run, even with the business still unnamed');

  // each item turns done from the records, and the next one is offered
  await facts.setBusinessProfile(w.env, { legalName: 'Zulu Interiors' }, CTX);
  const s1 = await read();
  check(!s1.items[0].done && /no address/.test(s1.items[0].evidence) && s1.next.id === 'profile', 'a name without an address is not done, and the evidence says what is missing');
  check(s1.firstRun === false, 'a business with a name is no longer on its first run');
  await facts.setBusinessProfile(w.env, { address: '12 Main Road, Empangeni' }, CTX);
  const s2 = await read();
  check(s2.items[0].done && s2.items.map((i) => i.id).join() === 'profile,card,customers,suppliers,products,bank' && s2.next.id === 'card' && s2.remaining === 5, 'a name and an address make the details done; the business card comes next, now that there is a name to put on it');
  await facts.recordParty(w.env, { kind: 'organisation', name: 'Tile Co', roles: ['supplier'] }, CTX);
  await facts.setCard(w.env, { live: true, phone: '035 789 1234' }, CTX);
  const s3 = await read();
  check(s3.items[1].done && s3.items[3].done && !s3.items[2].done && s3.next.id === 'customers', 'a supplier makes suppliers done and does not make customers done; the first undone item is still the one offered');
  await facts.recordParty(w.env, { kind: 'person', name: 'Naidoo', roles: ['customer'] }, CTX);
  await facts.createItem(w.env, { sku: 'PINE', name: 'Pine board', unit: 'm' }, CTX);
  const s4 = await read();
  check(s4.items[2].done && s4.items[4].done && s4.next.id === 'bank' && s4.remaining === 1, 'a customer and a product turn their items done; the bank account is what is left');
  await facts.addBankAccount(w.env, { name: 'FNB Business' }, CTX);
  const s5 = await read();
  check(s5.next.id === 'opening' && s5.remaining === 1 && s5.items.length === 7 && s5.allDone === false, 'once a bank account exists, "what you start with" (opening balances) is the last item offered');
  await facts.postJournal(w.env, { date: '2026-03-01', kind: 'opening', reason: 'Opening balances', lines: [{ account: '1000', debitMinor: 4200000 }, { account: '3000', creditMinor: 4200000 }] }, CTX);
  const s6 = await read();
  check(s6.allDone === true && s6.next === null && s6.remaining === 0 && s6.items.every((i) => i.done), 'with all seven on record nothing is left and no item is offered');

  // who may ask
  const cap = capabilities.READS.find((q) => q.id === 'setup.status');
  check(cap.permissions.length === 1 && cap.permissions[0] === 'business.manage' && cap.validate({}).ok && !cap.validate({ x: 1 }).ok, 'only someone who manages the business may ask, and the request takes nothing');

  // each setup item is one sentence that becomes a HELD proposal, through the real routes
  const ENV_A = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const ai = (re, reply) => ({ match: re, reply: () => reply });
  const ask = (text, script, role = 'owner') => kit.route({ env: ENV_A, ai: script, before: [SEED], method: 'POST', path: '/engine/interpret', role, body: { text } });
  const body = (r) => (r.result && r.result.body) || {};
  const heldOf = (r) => ((r.writes && r.writes.pending_actions && r.writes.pending_actions.added) || []);
  const payloadOf = (r) => { const a = heldOf(r)[0]; if (!a) return null; try { return JSON.parse(a.payload_json || a.payload || '{}'); } catch { return null; } };
  const cases = [
    ['My business is Zulu Interiors, 12 Main Road Empangeni, VAT number 4123456789', 'business.profile.set', { name: 'Zulu Interiors', address: '12 Main Road Empangeni', vatNumber: '4123456789' }, (p) => p.legalName === 'Zulu Interiors' && p.address === '12 Main Road Empangeni' && p.vatNumber === '4123456789' && p.vatRegistered === true],
    ['My business is Zulu Interiors, 12 Main Road Empangeni', 'business.profile.set', { name: 'Zulu Interiors', address: '12 Main Road Empangeni' }, (p) => p.legalName === 'Zulu Interiors' && p.vatRegistered === undefined && p.vatNumber === undefined],
    ['Add pine board, sold by the metre', 'item.create', { name: 'pine board', unit: 'metre' }, (p) => p.name === 'pine board' && p.unit === 'metre' && p.sku === 'PINE-BOARD'],
    ['Add a bank account called FNB Business', 'bank_account.add', { name: 'FNB Business' }, (p) => p.name === 'FNB Business'],
    ['Add Tile Co as a supplier', 'party.create', { name: 'Tile Co', role: 'supplier', kind: 'organisation' }, (p) => p.name === 'Tile Co' && p.roles.join() === 'supplier'],
  ];
  for (const [text, id, args, ok] of cases) {
    const r = await ask(text, [ai(/./, call(id, args))]);
    const p = payloadOf(r);
    check(body(r).status === 'held' && heldOf(r).length === 1 && p && ok(p), `"${text}" is taken as a held proposal for ${id} with only what was said (${JSON.stringify(p)})`);
    check(!((r.writes || {}).eng_event), `${id}: nothing is recorded until a person approves`);
  }
  const inv = await ask('Add a product', [ai(/./, call('item.create', { name: 'Pine board', unit: 'm' }))]);
  check(heldOf(inv).length === 0 && body(inv).status !== 'held', 'a name the person did not say is never proposed, whatever the model invents');
  const inv2 = await ask('Set up my business in Durban', [ai(/./, call('business.profile.set', { name: 'Invented Pty Ltd', address: '1 Nowhere Street' }))]);
  check(heldOf(inv2).length === 0 && body(inv2).status !== 'held', 'a business name and address the person did not say are never proposed');
  const q = await ask('What business details have I set?', [ai(/./, call('business.profile.set', { name: 'Zulu Interiors' }))]);
  check(heldOf(q).length === 0 && body(q).status !== 'held', 'a question is never taken as an instruction to set the business up');
  const none = await ask('Please set the business up', [ai(/./, call('business.profile.set', {}))]);
  check(heldOf(none).length === 0 && body(none).status !== 'held', 'a request with none of the person\'s words proposes nothing');
  const st = await ask('What is left to set up?', [ai(/./, call('setup.status', {}))]);
  check(body(st).result && Array.isArray(body(st).result.items) && body(st).result.items.length === 5 && heldOf(st).length === 0, 'the orb can answer "what is left to set up?" from the same read, and holds nothing');
  const sales = await ask('What is left to set up?', [ai(/./, call('setup.status', {}))], 'sales');
  check(sales.result && sales.result.status !== 200, 'a member who may not manage the business is not told');
});

if (require.main === module) kit.standalone(module.exports);
