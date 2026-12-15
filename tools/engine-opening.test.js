// OPENING BALANCES (docs/decisions/engine-onboarding.md, "Opening balances"): what is in the bank and in cash when the books start, said in ONE sentence, HELD, and only on approval ONE opening journal against the owner's equity.
// Money owed by customers or to suppliers and stock are never opened this way. A SCRIPTED model, so CI never calls a real one.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine opening balances', async ({ check }) => {
  const eng = kit.loadEngine();
  const ids = eng.capabilities.CAPABILITY_IDS;
  const ENV = { BUSINESS_ID: 'eng-o', ENGINE_REHEARSAL: '1' };
  const seed = (db) => { db.prepare("INSERT INTO eng_config (key, value_json) VALUES ('mode', '\"engine\"')").run(); db.prepare("INSERT INTO eng_config (key, value_json) VALUES ('available', ?)").run(JSON.stringify(ids)); };
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const say = (re, reply) => ({ match: re, reply: () => reply });
  const SAY = 'We start with R42,000 in the bank and R1,500 cash';
  const SCRIPT = [
    say(/We start with R42,000/, call('opening.balances', { bankCents: 4200000, cashCents: 150000, date: '2026-03-01' })),
    say(/R9,999 in the bank/, call('opening.balances', { bankCents: 4200000 })),          // the model invents an amount the person never said
    say(/Do we start with R42,000 in the bank/, call('opening.balances', { bankCents: 4200000 })),       // a question
    say(/Customers owe us R8,000/, call('opening.balances', {})),                          // nothing the engine opens this way
  ];
  const ask = (text, before = [], role = 'owner') => kit.route({ env: ENV, ai: SCRIPT, seed, before, method: 'POST', path: '/engine/interpret', role, body: { text } });
  const body = (r) => (r.result && r.result.body) || {};
  const heldOf = (r) => ((r.writes && r.writes.pending_actions && r.writes.pending_actions.added) || []);
  const payloadOf = (r) => { const a = heldOf(r)[0]; if (!a) return null; try { return JSON.parse(a.payload_json || a.payload || '{}'); } catch { return null; } };

  const r1 = await ask(SAY);
  const p = payloadOf(r1);
  check(body(r1).status === 'held' && heldOf(r1).length === 1 && p && p.bankMinor === 4200000 && p.cashMinor === 150000 && p.date === '2026-03-01', `the sentence is HELD as one proposal with the bank and the cash (${JSON.stringify(p)})`);
  check(!((r1.writes || {}).eng_event) && !((r1.writes || {}).eng_journal_entry), 'nothing is recorded until a person approves');

  const bad = await ask('We start with R9,999 in the bank');
  check(heldOf(bad).length === 0 && body(bad).status !== 'held', 'an amount the person did not say is never proposed, whatever the model invents');
  const q = await ask('Do we start with R42,000 in the bank?');
  check(heldOf(q).length === 0 && body(q).status !== 'held', 'a question is never taken as an instruction');
  const none = await ask('Customers owe us R8,000');
  check(heldOf(none).length === 0 && body(none).status !== 'held', 'what customers owe is not an opening balance: nothing is proposed');

  // approved: ONE balanced opening journal; the trial balance shows it; the equity carries the other side
  let tb, ok2;
  const res = await kit.route({ env: ENV, ai: SCRIPT, seed, before: [{ method: 'POST', path: '/engine/interpret', role: 'owner', body: { text: SAY } }, { method: 'POST', path: '/actions/1/confirm', role: 'owner', body: {}, then: (r) => { ok2 = r; } }], method: 'GET', path: '/engine/ledger/trial-balance', role: 'owner' });
  tb = res.result;
  check(ok2 && ok2.status === 200, 'the owner approves the proposal');
  const rows = (tb && tb.body && tb.body.result && tb.body.result.rows) || [];
  const bal = (code) => { const x = rows.find((y) => y.code === code); return x ? (x.debitMinor || 0) - (x.creditMinor || 0) : 0; };
  check(bal('1000') === 4200000 && bal('1010') === 150000 && bal('3000') === -4350000, `the bank, the cash and the owner's equity carry the opening (bank ${bal('1000')}, cash ${bal('1010')}, equity ${bal('3000')})`);

  // the contract itself
  const c = eng.capabilities.ENGINE_CONTRACTS.find((k) => k.id === 'opening.balances');
  check(c && c.permissions.join() === 'journal.post', 'only someone who may post journals can approve the opening balances');
  check(c.validate({ date: '2026-03-01', bankMinor: 100 }).ok && !c.validate({ date: '2026-03-01' }).ok && !c.validate({ date: '2026-03-01', bankMinor: -5 }).ok && !c.validate({ date: '2026-03-01', bankMinor: 1.5 }).ok && !c.validate({ date: '2026-03-01', bankMinor: 100, receivablesMinor: 5 }).ok && !c.validate({ bankMinor: 100 }).ok, 'the payload is a date and whole cents for the bank and cash, and nothing else (no receivables, no stock)');
  const sales = await ask(SAY, [], 'sales');
  check(heldOf(sales).length === 0, 'a member who may not post journals proposes nothing');
});

if (require.main === module) kit.standalone(module.exports);
