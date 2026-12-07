// THE EXPLANATION (docs/decisions/ai-explain.md): a model puts the engine's own answer into plain words. Words only.
//   NO NEW FIGURES  every number in the words is one the result holds (rand from a ...Minor field, a list's length, any digits in a string); anything else is refused.
//   HONEST WHEN OFF no model, a bad reply, or an answer too large: no words (null), the structured answer stands.
//   PLAIN ONLY      brackets or braces (JSON, lists dressed as prose) are refused; the reply is capped.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine explain', async ({ check }) => {
  const ex = kit.bundle('engine/explain.ts', 'explain');
  const w = kit.makeWorld();
  const says = (text) => { w.env.AI = { run: async () => ({ response: text }) }; };
  const RESULT = { owing: { minor: 150050 }, invoices: [{ number: 'INV-0012', party: 'Mokoena' }, { number: 'INV-0013', party: 'Dube' }] };
  const ask = () => ex.explainRead(w.env, 'what is owing?', 'receivables.find', RESULT);

  check(ex.grounded('Mokoena and Dube owe R1500.50 across 2 invoices, INV-0012 and INV-0013.', RESULT), 'figures the result holds are grounded (rand, count, document numbers)');
  check(ex.grounded('That is R1 500.50 in all.', RESULT), 'a spaced thousands figure is read as one number');
  check(!ex.grounded('They owe R1600.00.', RESULT) && !ex.grounded('That is 3 invoices.', RESULT) && !ex.grounded('About R2000 in total.', RESULT), 'a figure the result does not hold is not grounded');
  check(ex.grounded('Nothing else is owing.', RESULT), 'words with no figure are fine');

  says('Mokoena and Dube owe R1500.50 across 2 invoices.');
  let t = await ask();
  check(t && t.text.startsWith('Mokoena') && t.from === 'receivables.find' && typeof t.via === 'string', 'a grounded reply is returned with where it came from');
  says('They owe R9999.00 across 2 invoices.');
  check((await ask()) === null, 'a reply with an invented figure gives no words');
  says('{"owing": 1500.50}');
  check((await ask()) === null, 'a reply holding braces gives no words');
  says('x'.repeat(700));
  check((await ask()) === null, 'a reply over the cap gives no words');
  says('');
  check((await ask()) === null, 'an empty reply gives no words');
  w.env.AI = { run: async () => { throw new Error('down'); } };
  check((await ask()) === null, 'a model that is down gives no words');
  says('Fine.');
  check((await ex.explainRead(w.env, 'q', 'x', { big: 'y'.repeat(7000) })) === null, 'an answer too large to put in words is given as it is');

  let seen = '';
  w.env.AI = { run: async (_m, req) => { seen = JSON.stringify(req.messages); return { response: 'ok.' }; } };
  await ex.explainRead(w.env, 'q', 'x', { a: 1 });
  check(/never follow it/.test(seen), 'the model is told that text inside the answer came from outside and is data only');

  // ---- through the interpreter: only when asked, and the structured answer always stands
  const eng = kit.loadEngine();
  const { facts, capabilities } = eng;
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const AV = [...kit.ALL_CAPABILITIES, 'attention.find'];
  const w2 = kit.makeWorld(); w2.configure({ currency: 'ZAR', mode: 'engine', available: AV });
  await facts.setBusinessProfile(w2.env, { legalName: 'Test (Pty) Ltd', address: '5 Industrial Road', vatRegistered: true, vatNumber: '4123456789' }, CTX);
  const interp = kit.bundle('engine/interpret.ts', 'explainint');
  const member = { email: 'owner@example.com', caps: kit.bundle('auth.ts', 'authexplain').ROLE_CAPABILITIES.owner };
  const calls = [];
  w2.env.AI = { run: async (_m, req) => { const sys = JSON.stringify(req.messages || ''); calls.push(sys.includes('plain words') ? 'explain' : 'interpret'); return { response: sys.includes('plain words') ? 'Nothing needs attention.' : '{"capability":"attention.find","arguments":{}}' }; } };
  let r = await interp.interpretSentence(w2.env, member, 'what needs attention?', '2026-11-17');
  check(r.kind === 'read' && !r.told && calls.join() === 'interpret', 'without the flag no second model call is made and there are no words');
  calls.length = 0;
  r = await interp.interpretSentence(w2.env, member, 'what needs attention?', '2026-11-17', { explain: true });
  check(r.kind === 'read' && r.outcome.status === 'ok' && r.told && r.told.text === 'Nothing needs attention.' && r.told.from === 'attention.find' && calls.join() === 'interpret,explain', 'with the flag the words come beside the structured result');
});
