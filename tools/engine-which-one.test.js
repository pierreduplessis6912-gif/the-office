// "WHICH ONE DO YOU MEAN?", AND THEN GOING ON (docs/decisions/orb-ask.md, "Which one, and then?"; worker/src/engine/which-one.ts). Pierre, 2026-12-30: "do a quote for 50m2 laminate for nkosi" asked which Nkosi, "with no option for this is a new nkosi", and choosing one opened a page "and then nothing further happens to the quote". Through the real routes with a scripted model. Pinned: the question keeps the sentence; a tap, or the name said, finishes it with no model reading it again; somebody new is a choice where that can be; what comes back from the screen gives no rights and no other names; anything else that is said is an ordinary sentence.
const kit = require('./engine-kit.js');

module.exports = kit.guard('which one', async ({ check }) => {
  const J = JSON.stringify, AV = [...kit.ALL_CAPABILITIES, 'party.create', 'party.edit', 'parties.find', 'quotation.create', 'quotations.find', 'payment.record', 'receivables.query', 'items.find', 'item.create'], P = kit.bundle('engine/which-one.ts', 'wo-p');
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' }, seed: kit.seedReceivables(AV), ...spec }), body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status, added = (r, t) => (((r.writes || {})[t] || {}).added || []);
  const W = []; let n = 0; const put = (cap, payload) => { n += 1; W.push({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability: cap, payload, transcript: 'x' } }, { method: 'POST', path: `/actions/${n}/confirm`, role: 'owner', body: {} }); };
  for (const [name, kind] of [['Nkosi Properties', 'organisation'], ['Thandi Nkosi', 'person']]) put('party.create', { kind, name, roles: ['customer'], contact: {} });
  const SAID = 'do a quote for 50m² laminate for nkosi', ARGS = { customer: 'nkosi', lines: [{ what: 'laminate', quantity: 50, unit: 'm²' }] };
  const model = (capability, args) => [{ match: /You turn one sentence/, reply: () => J({ capability, arguments: args }) }], ask = async (text, o = {}) => { const r = await run({ before: W, ai: o.ai || [], method: 'POST', path: '/engine/ask', role: o.role || 'owner', body: { text, ...(o.opens === false ? {} : { opens: ['quote'] }), ...(o.more || {}) } }); return { http: status(r), ...body(r), wrote: (t) => added(r, t) }; };

  let r = await ask(SAID, { ai: model('quotation.create', ARGS) }); const which = r.which, ids = (r.result?.parties || []).map((p) => p.id), thandi = r.result?.parties?.find((p) => p.name === 'Thandi Nkosi')?.id;
  check(ids.length === 2 && which?.text === SAID && which.capability === 'quotation.create' && which.canBeNew === true && /^Which one do you mean: .*Nkosi.* or .*Nkosi.*, or somebody new\?$/.test(r.told.text), `it asks, keeps the sentence, and says that it may be somebody new (${J(r).slice(0, 300)})`);
  const pick = (more, o = {}) => ask(o.text || 'x', { ...o, more: { picking: { which, ...more } } }), who = (q) => (q.quote?.changes || []).find((c) => c.do === 'customer'), line = (q) => (q.quote?.changes || []).find((c) => c.do !== 'customer' && c.do !== 'vat');
  r = await pick({ id: thandi }); check(r.status === 'quote' && who(r)?.id === thandi && /laminate/i.test(J(line(r))) && /50000/.test(J(line(r))), `a tap goes on with the quote, for her, with the laminate on it (${J(r).slice(0, 400)})`);
  r = await pick({ id: thandi }, { opens: false }); check(r.status === 'held' && r.wrote('eng_document').length === 0, `on a screen without that page it is a card, and nothing is recorded (${J(r).slice(0, 200)})`);
  r = await pick({ newName: 'Sipho Nkosi' }); check(r.status === 'quote' && who(r)?.name === 'Sipho Nkosi' && who(r).id === undefined && !who(r).unsure, `somebody new, by the name that was given, not asked again (${J(who(r))})`);
  r = await pick({ newName: 'Thandi Nkosi' }); check(who(r)?.id === thandi, `a "new" one who is there already is that one (${J(who(r))})`);

  // answered in words
  for (const t of ['Thandi', "it's Thandi", 'the second one', 'Thandi Nkosi please']) { r = await pick({}, { text: t }); check(r.status === 'quote' && who(r)?.id === thandi, `"${t}" (${J(r).slice(0, 160)})`); }
  r = await pick({}, { text: "it's a new customer, Sipho Nkosi" }); check(who(r)?.name === 'Sipho Nkosi', `said to be new, with a name (${J(who(r))})`); r = await pick({}, { text: 'a new one' }); check(who(r)?.name === 'Nkosi' && who(r).id === undefined, `new, by the name there was (${J(who(r))})`);
  r = await pick({}, { text: 'who owes us money', ai: model('receivables.query', { customer: 'Thandi' }) }); check(r.status === 'ok' && !r.quote, 'something else that is said is an ordinary sentence');
  const among = [{ id: 1, name: 'Nkosi Properties' }, { id: 2, name: 'Thandi Nkosi' }], by = (t, x = {}) => P.pickedBy(t, { name: 'nkosi', canBeNew: true, ...x }, among); check(by("cancel Thandi's job") === null && by('nkosi') === null && by('no') === null && by('a new one', { canBeNew: false }) === null && by('the first')?.id === 1 && by('the last one')?.id === 2, 'only an answer is taken as one');

  // a question about somebody, and a payment
  r = await ask('what does Nkosi owe us', { ai: model('receivables.query', { customer: 'Nkosi' }) }); check(r.which?.canBeNew === false && !/somebody new/.test(r.told.text), 'nobody new owes anything'); r = await ask('x', { more: { picking: { which: r.which, id: thandi } } }); check(r.status === 'ok' && r.result.party?.id === thandi, `the question is answered for her (${J(r).slice(0, 200)})`);
  r = await ask('Nkosi paid R500', { ai: model('payment.record', { customer: 'Nkosi', amountCents: 50000 }) }); r = await ask('x', { more: { picking: { which: r.which, id: thandi } } }); check(r.status === 'held' && r.wrote('eng_event').every((e) => !/payment/.test(e.type)), `a payment is held for her (${J(r).slice(0, 200)})`);

  // what comes back gives no rights
  r = await pick({ id: 1 }); check(r.status !== 'quote' && r.status !== 'held', `somebody who does not fit the name is not taken (${J(r).slice(0, 160)})`); r = await pick({ id: thandi }, { role: 'installer' }); check(r.status !== 'quote' && r.status !== 'held', `nor by somebody who may not quote (${r.http})`);
  for (const bad of [{}, { which: { ...which, arguments: 'x' }, id: 1 }, { which, id: 'x' }, { which, newName: '' }, { which: { ...which, text: 'x'.repeat(13000) }, id: 1 }]) { r = await ask('x', { more: { picking: bad } }); check(r.http === 422, `refused: ${J(bad).slice(0, 60)} (${r.http})`); }
  r = await ask('x', { more: { picking: { which: { ...which, arguments: { ...ARGS, partyId: 1 } }, id: thandi } } }); check(r.http === 422 && r.error === 'not_understood', 'an argument that was never offered is not understood');
});
if (require.main === module) kit.standalone(module.exports);
