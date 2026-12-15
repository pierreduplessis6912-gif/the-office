// TRY IT NOW AND THE TIPS (docs/decisions/engine-onboarding.md, O4): one list of examples built from the examples declared in speech.ts; a member sees only what they may do; milestone examples appear only once the records show the milestone; asking records nothing.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine try it', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities } = eng;
  const speech = { SPEECH: eng.SPEECH };
  const ALL = new Set([...capabilities.READS, ...capabilities.ENGINE_CONTRACTS].flatMap((c) => c.permissions));
  const IDS = new Set(speech.SPEECH.map((x) => x.id));
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ currency: 'ZAR' });
  const run = (world, perms) => capabilities.READS.find((q) => q.id === 'help.try_it').run(world.env, { perms: new Set(perms || ALL), available: IDS }, {});
  const events = async (world) => (await world.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first()).n;

  const t0 = await run(w);
  check(t0.items.length > 0 && t0.items.every((i) => !i.milestone), 'an empty business is offered day-one examples only');
  check(t0.items.every((i) => i.say && (i.kind === 'ask' || i.kind === 'propose')), 'each example is a sentence and says whether it asks or proposes');
  const before = await events(w); await run(w); await run(w);
  check((await events(w)) === before, 'asking what can be said records nothing');

  await facts.recordParty(w.env, { kind: 'person', name: 'Naidoo', roles: ['customer'] }, CTX);
  const t1 = await run(w);
  check(t1.reached.includes('customer') && t1.items.some((i) => i.id === 'quotation.create') && !t1.items.some((i) => i.id === 'payment.record'), 'a first customer unlocks the quotation example and not the payment one');
  await facts.createItem(w.env, { sku: 'PINE', name: 'Pine board', unit: 'm' }, CTX);
  const t2 = await run(w);
  check(t2.items.some((i) => i.id === 'stock.on_hand'), 'a first product unlocks the stock example');

  check(!t2.reached.includes('invoice') && !t2.items.some((i) => i.id === 'payment.record'), 'with no invoice yet, the payment example is not offered');
  await w.env.OFFICE_DB.prepare("INSERT INTO eng_document (kind, direction, party_id, currency, issued_on, event_id) VALUES ('invoice', 'sell', 1, 'ZAR', '2026-12-01', (SELECT MAX(id) FROM eng_event))").run();
  const t3 = await run(w);
  check(t3.reached.includes('invoice') && t3.items.some((i) => i.id === 'payment.record' && i.milestone === 'invoice'), 'a first invoice unlocks the payment example');
  const sales = await run(w, ['quotation.read']);
  check(sales.items.every((i) => i.id !== 'expense.record' && i.id !== 'payment.record'), 'a member who may not do something is not shown an example of it');

  // every example is something the engine can really do: its entry exists, and a written example is not a question
  const known = new Set(speech.SPEECH.map((s) => s.id));
  const withExample = speech.SPEECH.filter((s) => s.tryIt);
  check(withExample.length >= 8 && withExample.every((s) => known.has(s.id)), 'examples sit beside real capabilities');
  check(withExample.filter((s) => s.write).every((s) => !(s.notWhen || []).some((re) => re.test(s.tryIt.say))), 'a written example is not refused as a question');
  check(withExample.every((s) => s.tryIt.say.length <= 90 && !/\bundefined\b/.test(s.tryIt.say)), 'examples are short and plain');
});

if (require.main === module) kit.standalone(module.exports);
