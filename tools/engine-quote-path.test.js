// FROM QUOTE TO PAID, EVERYBODY ON ONE LINE (docs/decisions/quote-to-paid.md). One customer is walked past every stop, and after each step the whole line is read: they stand in ONE place, with what is still to come of their money, and the button is there only when it waits for somebody.
const kit = require('./engine-kit.js');

module.exports = kit.guard('quote to paid', async ({ check }) => {
  const eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-qp'), contracts = kit.bundle('capability-contract.ts', 'contract-qp'), money = kit.bundle('engine/money.ts', 'money-qp');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const doIt = async (capability, payload) => { const h = await contracts.proposeCapability(w.env, { capability, payload, transcript: 't', member: owner }); if (h.status !== 'held') throw new Error(`${capability}: ${JSON.stringify(h)}`); const a = await w.env.OFFICE_DB.prepare('SELECT id, type, payload FROM pending_actions WHERE id = ?').bind(h.actionId).first(); const r = await contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); return r.body.outcome ?? r.body; };
  const read = async (member = owner) => { const o = await eng.operations.invokeRead(w.env, member, 'quotes.path', {}); return o.status === 'ok' ? o.result : o; };
  const today = eng.capabilities.businessToday(), day = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const cust = async (name) => (await facts.recordParty(w.env, { kind: 'person', name, roles: ['customer'] }, CTX)).id, lines = (minor) => [{ description: 'Floor fitted', quantityMilli: 1000, unit: null, unitPriceMinor: minor, taxBp: 1500 }], gross = (minor) => money.documentTotals(lines(minor)).grossMinor;
  const quote = async (who, minor, on = today, more = {}) => (await doIt('quotation.create', { partyId: who, issuedOn: on, currency: 'ZAR', lines: lines(minor), ...more })).documentId;
  const at = (p, name) => p.stops.filter((s) => s.stop !== 'marketing').flatMap((s) => s.who.filter((x) => x.customer === name).map((x) => ({ ...x, where: s.stop })));

  check(JSON.stringify((await read()).stops.map((s) => [s.stop, s.count])) === '[["yes",0],["deposit",0],["material",0],["work",0],["last",0],["paid",0],["marketing",0]]', 'with no quotes the seven stops stand empty, Marketing too');
  const ward = await cust('Mr Ward'), q = await quote(ward, 1000000), whole = gross(1000000);
  await quote(await cust('Dube'), 500000, day(-12)); await quote(await cust('Old one'), 900000, day(-70)); await quote(await cust('Ran out'), 300000, day(-20), { validUntil: day(-3) }); await quote(await cust('Long over'), 700000, day(-40), { validUntil: day(-20) });
  let p = await read(), me = at(p, 'Mr Ward');
  check(p.toComeMinor === 0 && p.ifAllYesMinor === whole + gross(500000) + gross(300000) && me.length === 1 && me[0].where === 'yes' && me[0].act === null && me[0].says === 'Today', `money nobody said yes to is only "if they all say yes" (${JSON.stringify(p)})`);
  check(at(p, 'Dube')[0].act === 'Nudge' && at(p, 'Dube')[0].says === '12 days quiet' && at(p, 'Ran out')[0].says === 'The quote ran out' && p.stops[0].waits === 2 && p.stops[0].who[0].act !== null, 'a quote that went quiet or ran out asks for a word, and stands first');
  check(!at(p, 'Old one').length && !at(p, 'Long over').length, 'one that nobody spoke of for two months, or that ran out long ago, is not on its way');

  const next = async (id) => { const o = await eng.operations.invokeRead(w.env, owner, 'quotes.next', { quotationId: id }); return o.result; };
  let n = await next(q); check(n.quotation.status === 'open' && JSON.stringify(n.asked) === JSON.stringify({ on: today, sent: false, opened: false, saidYes: false, options: 1, over: false, mayAccept: true }), `before the yes the page says how the quote stands with them (${JSON.stringify(n.asked)})`);

  // ---- one customer, step by step
  const now = async (where, act, left, why) => { p = await read(); me = at(p, 'Mr Ward'); check(me.length === 1 && me[0].where === where && me[0].act === act && me[0].amountMinor === left && p.toComeMinor === (where === 'paid' ? 0 : left), `${why} (${JSON.stringify(me)}, ${p.toComeMinor})`); };
  await doIt('quotation.accept', { quotationId: q }); check((await next(q)).asked === undefined, 'after the yes there is nothing to ask of it'); await now('deposit', 'Ask for it', whole, 'a yes: the deposit is to be asked for');
  const dep = (await doIt('quotation.invoice', { quotationId: q, part: 'deposit', percent: 80 })).documentId, one = Math.round(whole * 0.8);
  await now('deposit', null, whole, 'asked for today: it waits for the customer, not for us');
  const pay = (id, amountMinor) => doIt('payment.record', { partyId: ward, amountMinor, currency: 'ZAR', occurredOn: today, method: 'eft', allocations: [{ documentId: id, amountMinor }] });
  await pay(dep, one); await now('work', 'Plan it', whole - one, 'the deposit is in: only the rest is still to come');
  const jobId = (await doIt('job.create', { partyId: ward, description: 'Floor', quotationId: q })).jobId; await now('work', 'Choose days', whole - one, 'a job with no day waits for one');
  await doIt('job.schedule', { jobId, scheduledOn: day(4) }); await now('work', null, whole - one, 'planned: nobody has to do anything'); check(me[0].says === `From ${day(4)}`, 'and it says from when');
  await doIt('job.schedule', { jobId, scheduledOn: today }); await now('work', 'Finished?', whole - one, 'its last day is here');
  await doIt('job.complete', { jobId }); await now('last', 'Invoice it', whole - one, 'the work is done and the rest was never asked for');
  const bal = (await doIt('quotation.invoice', { quotationId: q, part: 'balance' })).documentId; await now('last', null, whole - one, 'the last invoice went out');
  await pay(bal, whole - one); await now('paid', null, whole, 'all of it is in: paid this month, with what came in');

  // ---- money that is slow, no deposit at all, and what somebody may see
  const slow = await cust('Nkosi'), s = await quote(slow, 400000, day(-15)); await doIt('quotation.accept', { quotationId: s }); await doIt('quotation.invoice', { quotationId: s, part: 'deposit', percent: 50, issuedOn: day(-10) });
  me = at(await read(), 'Nkosi'); check(me.length === 1 && me[0].where === 'deposit' && me[0].act === 'Remind' && me[0].says === 'Asked 10 days ago', `a deposit that does not come asks for a reminder (${JSON.stringify(me)})`);
  const none = await quote(await cust('Naidoo'), 200000, today, { depositPercent: 0 }); await doIt('quotation.accept', { quotationId: none });
  me = at(await read(), 'Naidoo'); check(me[0].where === 'work' && me[0].act === 'Plan it', 'with no deposit asked it goes straight to the work');
  const revised = await quote(await cust('Twice'), 100000); await doIt('quotation.revise', { quotationId: revised, lines: lines(120000) }); me = at(await read(), 'Twice'); check(me.length === 1 && me[0].amountMinor === gross(120000), 'a quote that was changed is there once, as it stands');
  check(auth.ROUTE_RULES.some((r) => r.method === 'GET' && r.path.test('/engine/quotes/path')), 'the way to it is open');
  check((await read({ email: 's@example.com', caps: ['can_make_quotes'] })).stops === undefined, 'somebody who may not see money does not see the line');
});
if (require.main === module) kit.standalone(module.exports);
