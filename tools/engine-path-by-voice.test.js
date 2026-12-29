// FROM THE YES TO THE MONEY, BY VOICE (docs/decisions/path-by-voice.md). Pierre, 2026-12-28: "talking is the niche". With a scripted model that only says which step it is. Pinned: which quote, how much, which option, who and from whom come from the records and the sentence, never from the model; of two it is asked, and the answer finishes it; what is not so yet,
// a question, an amount that is not theirs and a wrong pointer make no card; the briefing holds how far each quote is and never an amount, only for who may see it. Each step is approved here, so the whole way is walked by voice.
const kit = require('./engine-kit.js');

module.exports = kit.guard('path by voice', async ({ check }) => {
  const J = JSON.stringify, eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-pv'), A = kit.bundle('engine/ask.ts', 'ask-pv'), B = kit.bundle('engine/briefing.ts', 'brief-pv'), U = kit.bundle('engine/understand.ts', 'under-pv'), P = kit.bundle('engine/said-amount.ts', 'amount-pv'), contracts = kit.bundle('capability-contract.ts', 'contract-pv');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, today = eng.capabilities.businessToday();
  const row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first();
  const confirm = async (id) => { const a = await row('SELECT id, type, payload FROM pending_actions WHERE id = ?', id); const r = await contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); return r.body.outcome ?? r.body; };
  const doIt = async (capability, payload) => { const h = await contracts.proposeCapability(w.env, { capability, payload, transcript: 't', member: owner }); if (h.status !== 'held') throw new Error(J(h)); return confirm(h.actionId); };
  const party = async (name, role, kind = 'person') => (await facts.recordParty(w.env, { kind, name, roles: [role] }, CTX)).id;
  const ward = await party('Mr Ward', 'customer'), dube = await party('Dube Interiors', 'customer', 'organisation'), naidoo = await party('Mrs Naidoo', 'customer'), sipho = await party('Sipho Ndlela', 'installer'), themba = await party('Themba Khoza', 'installer');
  const mill = await party('Mill Floors', 'supplier', 'organisation'), glueCo = await party('Glue Co', 'supplier', 'organisation'), cheap = await party('Cheap Adhesives', 'supplier', 'organisation');
  const item = async (sku, name, unit) => (await facts.createItem(w.env, { sku, name, unit }, CTX)).itemId, oak = await item('OAK', 'Oak vinyl', 'm2'), glue = await item('GLU', 'Floor glue', 'tub'), trim = await item('TRM', 'Brass trim', 'm');
  const list = (supplierId, rows) => facts.importSupplierPrices(w.env, { supplierId, effectiveFrom: '2026-01-01', source: 'manual', currency: 'ZAR', rows }, CTX);
  await list(mill, [{ itemId: oak, unit: 'm2', costMinor: 20000 }]); await list(glueCo, [{ itemId: glue, unit: 'tub', costMinor: 18000 }]); await list(cheap, [{ itemId: glue, unit: 'tub', costMinor: 15000 }]);
  const L = (description, itemId, minor = 100000, unit = 'm2') => ({ line: { description, quantityMilli: 10000, unit, unitPriceMinor: minor, taxBp: 1500 }, itemId });
  const quote = async (partyId, lines, more = {}) => (await doIt('quotation.create', { partyId, issuedOn: today, currency: 'ZAR', lines: lines.map((l) => l.line), ...(lines.some((l) => l.itemId) ? { lineItems: lines.map((l, i) => ({ lineNo: i + 1, itemId: l.itemId })).filter((l) => l.itemId) } : {}), ...more })).documentId;
  const lounge = await quote(ward, [L('Lounge in oak vinyl', oak), L('Glue', glue, 20000, 'tub')], { depositPercent: 80 });
  let sent = [], reply = () => ({ none: true }); w.env.AI = { run: async (id, input) => { sent.push({ id, text: input.messages.map((m) => m.content).join('\n') }); return { response: J(reply(sent.length)) }; } };
  const count = async () => (await row('SELECT COUNT(*) AS n FROM pending_actions')).n;
  const say = async (text, answer, opts = {}) => {
    sent = []; reply = (n) => (n === 1 && answer ? answer : { capability: null, answer: 'I do not know.' }); const n = await count(), o = await A.ask(w.env, opts.as ?? owner, text, today, { history: opts.history ?? [], ...(opts.scope ? { scope: opts.scope } : {}) });
    const a = (await count()) > n ? await row('SELECT * FROM pending_actions ORDER BY id DESC LIMIT 1') : null;
    return { id: a?.id, type: a?.type.replace('engine.', ''), held: a ? JSON.parse(a.payload) : null, said: o.quick?.message ?? o.talk?.text ?? '', first: sent[0], calls: sent.length };
  };
  const step = (action, args = {}) => ({ action, arguments: args }), after = (first, asked) => [{ role: 'person', text: first }, { role: 'office', text: asked }];
  const is = (what, r, type, want) => check(r.type === type && Object.entries(want).every(([k, v]) => J(r.held?.[k]) === J(v)), `${what} (${J([r.type, r.held, r.said]).slice(0, 260)})`);
  const asks = (what, r, says) => check(r.held === null && says.test(r.said), `${what} (${J([r.held, r.said]).slice(0, 260)})`);
  const YES = step('quotation.accept'), INV = step('quotation.invoice'), PAID = step('quote.paid'), ORDER = step('quotation.order');

  // ---- the whole way, each step said and approved
  let r = await say('Invoice the deposit for Ward', INV); asks('nothing is invoiced before the yes', r, /no accepted quote/);
  r = await say('Ward said yes', YES); is('the yes', r, 'quotation.accept', { quotationId: lounge });
  check(/Q\d+ \| Mr Ward \| .*waiting for their answer/.test(r.first.text) && !/100[ ,]?000|11[ ,]?500|\bR ?\d|13800/.test(r.first.text.split('BRIEFING')[1]), 'the briefing says how far the quote is, and no amount');
  check(r.first.id.startsWith('@cf/'), 'and it goes to Cloudflare only'); await confirm(r.id);
  r = await say('Ward said yes', YES); asks('said twice', r, /no quote that is waiting/);
  r = await say('Ask Ward for the deposit', INV); is('the deposit is what the quote says', r, 'quotation.invoice', { quotationId: lounge, part: 'deposit', percent: 80 }); check(/80%, as the quote says/.test(r.said), `and it is said back (${r.said})`);
  const far = (await B.briefing(w.env, owner, 'Ask Ward for the deposit', today, undefined, [], true)).text.split('\n').find((l) => /^Q\d+ \| Mr Ward/.test(l)); check(/they said yes, nothing invoiced yet$/.test(far) && !/R ?\d/.test(far), `how far it is, and still no amount (${far})`);
  r = await say('Ask Ward for a fifty percent deposit', INV); is('or what was said', r, 'quotation.invoice', { part: 'deposit', percent: 50 });
  r = await say('Ask Ward for half up front', INV); is('half', r, 'quotation.invoice', { part: 'deposit', percent: 50 });
  r = await say('Ask Ward for a deposit of R5 000', INV); is('an amount', r, 'quotation.invoice', { part: 'deposit', amountMinor: 500000 });
  r = await say('Ask Ward for a deposit of R5 000 or 50%', INV); asks('both an amount and a percentage', r, /that percentage, or that amount/);
  r = await say('Bill Ward on that quote', INV); asks('nobody said which part', r, /deposit, or invoice all of it\?$/);
  r = await say('all of it', INV, { history: after('Bill Ward on that quote', r.said) }); is('and the answer finishes it', r, 'quotation.invoice', { part: 'full' });
  r = await say("Don't ask Ward for the deposit yet", INV); check(r.held === null, 'told not to, it does not');
  r = await say('Did we ask Ward for the deposit?', INV); check(r.held === null, 'a question makes nothing');
  r = await say('Ask him for the 80% deposit', INV, { history: [{ role: 'person', text: 'Ward said yes' }, { role: 'office', text: 'That is held.' }] }); is('him: who was just spoken of', r, 'quotation.invoice', { quotationId: lounge, percent: 80 }); const dep = await confirm(r.id);
  r = await say('Ward paid the deposit', PAID); asks('how he paid is never a guess', r, /EFT, cash or card\?$/);
  r = await say('EFT', PAID, { history: after('Ward paid the deposit', r.said) }); const gross = (await row("SELECT COUNT(*) AS n FROM eng_document WHERE kind = 'invoice'")).n; is('the amount is the invoice\'s own', r, 'payment.record', { partyId: ward, amountMinor: 1104000, method: 'eft', allocations: [{ documentId: dep.documentId, amountMinor: 1104000 }] }); check(gross === 1, 'one invoice so far');
  const paid = r.id; r = await say('Ward will pay the deposit tomorrow', PAID); check(r.held === null, 'not paid yet is not paid'); r = await say('Ward hasn\'t paid the deposit', PAID); check(r.held === null, 'nor is hasn\'t');
  r = await say('Ward paid the balance by EFT', PAID); asks('a balance that was never invoiced', r, /no unpaid invoice for the balance/); await confirm(paid);
  r = await say('Ward paid the deposit by EFT', PAID); asks('and it is not paid twice', r, /no unpaid invoice/);

  // ---- the material
  r = await say('Order the material for Ward', ORDER); asks('two suppliers have the glue', r, /Glue comes from .*Cheap Adhesives.*Glue Co|glue comes from (?:Cheap Adhesives or Glue Co|Glue Co or Cheap Adhesives)/i);
  const h1 = after('Order the material for Ward', r.said); r = await say('Glue Co', ORDER, { history: h1 }); asks('then the VAT', r, /with VAT, or no VAT\?$/);
  r = await say('with VAT', ORDER, { history: [...h1, ...after('Glue Co', r.said)] }); is('and then it is ordered', r, 'quotation.order', { quotationId: lounge, vat: true, choose: [{ itemId: glue, supplierId: glueCo }] });
  await confirm(r.id); r = await say('Order the material for Ward', ORDER); asks('and not twice', r, /no accepted quote with material still to order/);

  // ---- who goes, and off again
  const job = (await facts.createJob(w.env, { partyId: ward, description: 'Lounge floor', scheduledOn: today }, CTX)).jobId, other = (await facts.createJob(w.env, { partyId: dube, description: 'Office carpet', scheduledOn: today, assigneeId: themba }, CTX)).jobId;
  r = await say("Put Sipho on Ward's job", step('job.assign', { job: `J${job}`, who: 'Sipho' })); is('who goes', r, 'job.assign', { jobId: job, assigneeId: sipho });
  r = await say("Put Themba on Ward's job", step('job.assign', { job: `J${job}`, who: 'Themba' })); is('he is elsewhere that day', r, 'job.assign', { jobId: job, assigneeId: themba }); check(/also on Office carpet for Dube Interiors/.test(r.said), `and it says so (${r.said})`);
  r = await say("Put Sipho on Ward's job", step('job.assign', { job: `J${other}`, who: 'Sipho' })); check(r.held === null, `the model points at another job: no card for it (${r.said})`);
  r = await say("Put Sipho on Ward's job", step('job.assign', { job: `J${job}`, who: 'Themba' })); is('the model says another name: the one in the sentence goes', r, 'job.assign', { assigneeId: sipho });
  r = await say("Put somebody on Ward's job", step('job.assign', { job: `J${job}` })); asks('nobody named', r, /Who should go on that job: .*Sipho Ndlela/);
  r = await say('Put Sipho on it', step('job.assign', { job: `J${job}`, who: 'Sipho' }), { scope: { kind: 'job', id: job } }); is('on its page', r, 'job.assign', { jobId: job, assigneeId: sipho });
  r = await say("Take Themba off Dube's job", step('job.assign', { job: `J${other}` })); is('off it', r, 'job.assign', { jobId: other, assigneeId: null });
  r = await say("Cancel Dube's job", step('job.cancel', { job: `J${other}`, reason: 'They changed their minds' })); asks('a reason nobody gave is not taken from the model', r, /^Why is Office carpet for Dube Interiors cancelled\?$/);
  r = await say('they went with somebody else', step('job.cancel', { job: `J${other}` }), { history: after("Cancel Dube's job", r.said) }); is('and the answer is the reason', r, 'job.cancel', { jobId: other, reason: 'They went with somebody else' });
  r = await say("Cancel Dube's job because they are moving", step('job.cancel', { job: `J${other}` })); is('or said at once', r, 'job.cancel', { jobId: other, reason: 'They are moving' });
  for (const [t, a] of [["Don't put Sipho on Ward's job", step('job.assign', { job: `J${job}`, who: 'Sipho' })], ["Please don\u2019t send Sipho to Ward's job", step('job.assign', { job: `J${job}`, who: 'Sipho' })], ["Do not move Ward's job to Friday", step('job.schedule', { job: `J${job}` })], ["Don't mark Ward's job as done", step('job.complete', { job: `J${job}` })], ["Don't make a new job for Ward", step('job.create', { customer: 'Ward', description: 'Floor' })], ["Don't order the material for Ward", ORDER]]) { r = await say(t, a); check(r.held === null, `told not to: "${t}" (${J(r.held)})`); }
  r = await say("Dube's job, they called it off because there is no money", step('job.cancel', { job: `J${other}` })); is('called it off', r, 'job.cancel', { jobId: other, reason: 'There is no money' });
  r = await say("Don't cancel Dube's job", step('job.cancel', { job: `J${other}`, reason: 'x' })); check(r.held === null, 'told not to cancel');

  // ---- the rest of it
  r = await say('Invoice the balance for Ward', INV); is('the balance', r, 'quotation.invoice', { quotationId: lounge, part: 'balance' }); const bal = r.id;
  r = await say('Invoice Ward R500 on that quote', INV); check(r.held === null, `an amount that is nothing of theirs is not the balance (${r.said})`); r = await say('Invoice the balance of R9 000 for Ward', INV); asks('nor a balance that is another amount', r, /not that amount/); await confirm(bal);
  r = await say('Ward settled the balance in cash', PAID); is('and it is paid', r, 'payment.record', { partyId: ward, amountMinor: 276000, method: 'cash' }); await confirm(r.id);
  r = await say('Invoice the balance for Ward', INV); asks('nothing is left', r, /anything left to invoice/);

  // ---- two of them, and two options
  const kitchen = await quote(dube, [L('Kitchen in brass trim', trim, 100000, 'm')]), office = await quote(dube, [L('Office carpet tiles', 0)]);
  r = await say('Dube said yes', YES); asks('two quotes: which', r, /Dube Interiors has 2 quotes.*#\d+ \(.*#\d+ \(/); const which = after('Dube said yes', r.said);
  r = await say('the kitchen one', YES, { history: which }); is('by its work', r, 'quotation.accept', { quotationId: kitchen }); const no2 = /#(\d+) \(Office/.exec(which[1].text)[1];
  r = await say(no2, YES, { history: which }); is('or by its bare number', r, 'quotation.accept', { quotationId: office }); r = await say(`Quote ${no2} for Ward was accepted`, YES); asks('a number that is not theirs', r, /is for Dube Interiors, not Mr Ward/);
  r = await say('Quote 9999 was accepted', YES); asks('a number that does not exist', r, /no quote #9999/);
  r = await say('The kitchen people said yes', step('quotation.accept', { quote: `Q${no2}` })); check(r.held === null || r.held.quotationId === kitchen, `pointed at the wrong one, the words win (${J(r.held)})`);
  r = await say('Somebody said yes', step('quotation.accept', { quote: `Q${no2}` })); asks('nobody named, whatever it points at', r, /^Who said yes\?$/);
  r = await say('They said yes', YES, { scope: { kind: 'quotation', id: office } }); is('on the quote itself nobody has to be named', r, 'quotation.accept', { quotationId: office });
  const two = await quote(naidoo, [L('Bedroom in oak vinyl', oak)], { other: { lines: [L('Bedroom in wool carpet', 0).line] } });
  r = await say('Mrs Naidoo said yes', YES); asks('two options: which', r, /option 1, Bedroom in oak vinyl, or option 2, Bedroom in wool carpet\?$/);
  r = await say('the carpet', YES, { history: after('Mrs Naidoo said yes', r.said) }); is('by its name', r, 'quotation.accept', { quotationId: two, option: 2 }); r = await say('Naidoo took option one', YES); is('or its number', r, 'quotation.accept', { quotationId: two, option: 1 });
  for (const t of ['Naidoo might say yes', "Naidoo hasn't said yes", 'Naidoo will say yes tomorrow', 'If Naidoo says yes order the vinyl', 'Has Naidoo said yes?', 'Naidoo said no']) { r = await say(t, YES); check(r.held === null, `"${t}" accepts nothing`); }

  // ---- as people talk (the sentences of tools/path-voice-model-run.py): when the model picks the right step, the rules let it through
  const botha = await party('Botha', 'customer'), peters = await party('Peters', 'customer'), smit = await party('Mrs Smit', 'customer'), W = await quote(ward, [L('Study floor in oak', 0)], { depositPercent: 80 }), stairs = await quote(botha, [L('Stairs in walnut', 0, 300000)]), passage = await quote(peters, [L('Passage laminate', 0, 80000)]), beds = await quote(smit, [L('Bedroom in oak', 0)], { other: { lines: [L('Bedroom in wool carpet', 0).line] } });
  await doIt('quotation.accept', { quotationId: stairs }); await doIt('quotation.accept', { quotationId: passage }); await doIt('quotation.invoice', { quotationId: passage, part: 'deposit', percent: 50 });
  const N = async (t, answer, type, want, opts) => is(`"${t}"`, await say(t, answer, opts), type, want), A2 = step('job.assign', { job: `J${job}`, who: 'Sipho' });
  await N('great news, ward gave us the go ahead on the study', YES, 'quotation.accept', { quotationId: W }); await N('the carpet tiles for the office, dube is happy, they said yes', YES, 'quotation.accept', { quotationId: office }); await N("ward wants the study done, he's accepted", YES, 'quotation.accept', { quotationId: W });
  await N('Ask Botha for a 60% deposit', INV, 'quotation.invoice', { quotationId: stairs, percent: 60 }); await N('get half up front from botha', INV, 'quotation.invoice', { quotationId: stairs, percent: 50 }); await N('botha must pay the deposit first, send him the invoice for it', INV, 'quotation.invoice', { quotationId: stairs, part: 'deposit' }); await N('Ask Botha for a deposit of R10 000', INV, 'quotation.invoice', { quotationId: stairs, amountMinor: 1000000 });
  await N("peters' deposit came in, eft", PAID, 'payment.record', { partyId: peters, method: 'eft' }); await N('send the other half of the bill to peters', INV, 'quotation.invoice', { quotationId: passage, part: 'balance' });
  await N("Give Themba's job to Sipho", step('job.assign', { job: `J${other}` }), 'job.assign', { jobId: other, assigneeId: sipho });
  await N("themba can't make it, give ward's job to sipho", A2, 'job.assign', { jobId: job, assigneeId: sipho }); await N('she liked the oak better', YES, 'quotation.accept', { quotationId: beds, option: 1 }, { history: after('smit wants to go ahead', 'Which did Mrs Smit take: option 1, Bedroom in oak, or option 2, Bedroom in wool carpet?') });
  r = await say("dube's carpet is off, they called it off, no money", step('job.cancel', { job: `J${other}` })); check(r.held === null || r.held.jobId === other, `called off: asked why, or taken with the reason (${J([r.held, r.said])})`);

  // ---- who may, and what goes there at all
  const fitter = { email: 'f@example.com', caps: auth.ROLE_CAPABILITIES.installer ?? [] }; r = await say('Naidoo took option one', YES, { as: fitter }); check(r.held === null && !/Bedroom/.test(r.first?.text ?? ''), 'an installer accepts nothing and no quote is in what goes to the model');
  const his = await B.briefing(w.env, fitter, 'Dube said yes', today, undefined, [], true); check(his.quotes.length === 0 && !/Quotes under way|Kitchen in brass/.test(his.text), 'and no quote is in a briefing for him, whatever the sentence');
  const quiet = await B.briefing(w.env, owner, "Move Ward's job to Monday", today); check(quiet.quotes.length === 0 && !/Quotes under way/.test(quiet.text), 'a sentence about days carries no quotes');
  for (let i = 0; i < 40; i++) await quote(dube, [L(`Room ${i} ${'with a very long description '.repeat(4)}`, 0)]);
  const big = await B.briefing(w.env, owner, 'Dube said yes', today, undefined, [], true); check(big.quotes.length === 14 && B.tokensOf(big.text) <= B.MOST_TOKENS, `forty quotes still fit (${big.quotes.length}, ${B.tokensOf(big.text)})`);
  for (const t of ['Ward said yes', 'Dube accepted the quote', 'Mrs Naidoo wants to go ahead', 'Naidoo took option two', 'ask him for the 80% deposit', 'Invoice the balance', 'Ward paid the deposit', 'Order the material for Ward', 'put Sipho on it', 'Give the job to Themba', "cancel Dube's job", 'Send Sipho to the kitchen job']) check(U.aboutPath(t, []), `it goes to the reader: "${t}"`);
  for (const t of ['Ward paid R8,000 by EFT', 'Remind me to ask Ward for the deposit', 'How much deposit did Ward pay?', 'Order 10 rolls of underlay from Mill Floors', 'Cancel the invoice for Dube', 'New customer John Smith', 'Quote Ward for 20 square metres', 'I bought fuel for R500', 'What does Dube owe me?', 'Sipho is off on Friday', 'Put it on my list']) check(!U.aboutPath(t, []), `it goes on as before: "${t}"`);
  check(P.percentSaid('eighty per cent') === 80 && P.percentSaid('thirty five percent') === 35 && P.percentSaid('the deposit') === null && P.amountSaid('R12,500.50') === 1250050 && P.amountSaid('5k') === null && P.amountSaid('R5k') === 500000 && P.amountSaid('5000 rand') === 500000 && P.amountSaid('eighty percent') === null, 'amounts and percentages as they are said');
});
if (require.main === module) kit.standalone(module.exports);
