// AFTER THE YES (docs/decisions/after-the-yes.md): a deposit, the job and the balance from a quotation the customer accepted. Pinned: the parts of a quotation come to the quotation to the cent, for every percentage and for lines whose VAT was rounded one by one; nothing is invoiced before the yes, twice, or past the
// whole; a credited invoice can be made again; what each product sold stays known though the invoice only says "Deposit"; the job made from the quotation carries it and its invoices, and a deposit that is paid does not mark the work done; the customer is told the number they know.
const kit = require('./engine-kit.js');

module.exports = kit.guard('after the yes', async ({ check }) => {
  const eng = kit.loadEngine(), { facts } = eng, print = kit.bundle('engine/print.ts', 'print-y'), won = kit.bundle('engine/won.ts', 'won-y'), money = kit.bundle('engine/money.ts', 'money-y'), split = kit.bundle('engine/deposit.ts', 'deposit-y'), story = kit.bundle('engine/story.ts', 'story-y'), outer = kit.bundle('engine-print.ts', 'engine-print-y');
  const auth = kit.bundle('auth.ts', 'auth-y'), contracts = kit.bundle('capability-contract.ts', 'contract-y'), cards = kit.bundle('engine/held-card.ts', 'held-card-y');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first(), rand = print.rand;
  const propose = (capability, p, member = owner) => contracts.proposeCapability(w.env, { capability, payload: p, transcript: 't', member });
  const confirm = async (id) => { const a = await row('SELECT id, type, payload FROM pending_actions WHERE id = ?', id); return contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); };
  const cardOf = async (id) => { const a = await row('SELECT * FROM pending_actions WHERE id = ?', id); return (await cards.withCards(w.env, [{ ...a, payload: JSON.parse(a.payload) }], owner.caps, owner.email))[0].card.lines; };
  const doIt = async (capability, p) => { const h = await propose(capability, p); if (h.status !== 'held') return h; const r = await confirm(h.actionId); return r.body.outcome ?? r.body; };
  const read = async (id, params = {}, member = owner) => { const o = await eng.operations.invokeRead(w.env, member, id, params); return o.status === 'ok' ? o.result : o; };
  const today = eng.capabilities.businessToday();

  // ---- the split, on its own: whatever the lines, whatever the part, the two come to the whole
  const lineOf = (n, bp) => ({ quantityMilli: 1000, unitPriceMinor: n, taxBp: bp });
  let worst = 0, tried = 0, uneven = 0;
  for (let k = 0; k < 400; k++) {
    const bp = k % 5 === 0 ? 0 : 1500, lines = Array.from({ length: 1 + (k % 6) }, (_, i) => lineOf(101 + ((k * 7919 + i * 104729) % 900000), bp)), t = money.documentTotals(lines), all = t.grossMinor;
    for (const pc of [1, 10, 33, 50, 67, 80, 99]) {
      const n = split.splitGroup({ taxBp: bp, netMinor: t.netMinor, taxMinor: t.taxMinor }, Math.round(all * pc / 100)), g = n + money.lineTaxMinor(n, bp), rest = split.restOf({ taxBp: bp, netMinor: t.netMinor - n, taxMinor: all - g - (t.netMinor - n) }); tried++;
      if (g + rest.netMinor + money.lineTaxMinor(rest.netMinor, bp) + rest.roundingMinor !== all) worst++;
      const named = split.splitGroup({ taxBp: bp, netMinor: t.netMinor, taxMinor: t.taxMinor }, 100000 + k * 100, true), ng = named + money.lineTaxMinor(named, bp); if (all > 200000 && Math.abs(ng - 100000 - k * 100) > 1) worst++;
      if (Math.abs(g - all * pc / 100) > 35) worst++;
      if (rest.roundingMinor || rest.netMinor !== t.netMinor - n || money.lineTaxMinor(n, bp) + money.lineTaxMinor(rest.netMinor, bp) !== t.taxMinor) uneven++;
    }
  }
  check(worst === 0 && tried === 2800, `a deposit and its balance always come to the whole, and the deposit is the part that was asked for (${worst} of ${tried} did not)`);

  check(uneven === 0, `and for a percentage the two carry the very VAT of the whole, with no cent of rounding (${uneven} did not)`);

  // ---- a quotation with two options, the second taken
  const cust = (await facts.recordParty(w.env, { kind: 'person', name: 'Mrs Naidoo', roles: ['customer'], contact: { phone: '082 555 0101', address: '12 Palm Road' } }, CTX)).id, fitter = (await facts.recordParty(w.env, { kind: 'person', name: 'Sipho', roles: ['installer'] }, CTX)).id;
  const item = async (sku, name) => (await facts.createItem(w.env, { sku, name, unit: 'm2' }, CTX)).itemId, oak = await item('A', 'Oak vinyl'), ash = await item('B', 'Ash laminate');
  const L = (name, price) => [{ description: `${name}, 4 mm`, quantityMilli: 44300, unit: 'm2', unitPriceMinor: price, taxBp: 1500 }, { description: 'Fitting', quantityMilli: 40100, unit: 'm2', unitPriceMinor: 9533, taxBp: 1500 }];
  const quote = { partyId: cust, issuedOn: today, currency: 'ZAR', lines: L('Oak vinyl', 32000), lineItems: [{ lineNo: 1, itemId: oak }], made: [{ lineNo: 1, askedMilli: 40000 }], other: { lines: L('Ash laminate', 25033), lineItems: [{ lineNo: 1, itemId: ash }], made: [{ lineNo: 1, askedMilli: 40000 }] } };
  const q1 = (await doIt('quotation.create', quote)).documentId;
  check((await propose('quotation.invoice', { quotationId: q1, part: 'deposit', percent: 80 })).status === 'refused' && (await propose('job.create', { partyId: cust, description: 'Floor', quotationId: q1 })).status === 'refused', 'before the yes there is no invoice and no job from it');
  const q = (await doIt('quotation.accept', { quotationId: q1, option: 2 })).documentId, whole = money.documentTotals(quote.other.lines).grossMinor;
  let attention = (await read('attention.find')).items || (await read('attention.find')).rows || [];
  check(attention.some((a) => a.kind === 'quote_won' && a.ref.id === q && /Mrs Naidoo said yes/.test(a.title) && /quotation #1 /.test(a.detail)), `a yes with nothing done about it is mentioned (${JSON.stringify(attention)})`);
  let n = await read('quotes.next', { quotationId: q1 });
  check(n.quotation.id === q && n.quotation.number === 1 && n.quotation.what === 'Ash laminate' && n.percent === 80 && n.deposit.grossMinor + n.deposit.restMinor === whole && Math.abs(n.deposit.grossMinor - whole * 0.8) < 35 && n.started === false && n.job === null && n.may.invoice && n.may.job, `asked by the version the customer saw, it is the one they took, with the usual 80% (${JSON.stringify(n)})`);
  check(JSON.stringify(n.people.map((p) => p.name)) === '["Sipho"]' && n.suggested.siteAddress === '12 Palm Road' && n.suggested.description === 'Ash laminate (quotation #1)', 'the job is filled in, and who may be put on it is there');
  check((await read('quotes.next', { quotationId: q, amountMinor: 1000000 })).deposit.grossMinor === 1000000, 'an amount can be asked for instead');
  const sales = { email: 's@example.com', caps: ['can_make_quotes'] }, seen = await read('quotes.next', { quotationId: q }, sales);
  check(seen.invoices === null && seen.may.invoice === false && (await propose('quotation.invoice', { quotationId: q, part: 'full' }, sales)).status === 'refused', 'somebody who only quotes sees no invoices and makes none');
  for (const [bad, why] of [[{ part: 'deposit' }, 'no amount'], [{ part: 'deposit', percent: 100 }, 'all of it'], [{ part: 'deposit', percent: 50.5 }, 'half a percent'], [{ part: 'deposit', percent: 50, amountMinor: 5 }, 'both'], [{ part: 'full', percent: 50 }, 'a percentage of all of it'], [{ part: 'deposit', amountMinor: whole }, 'an amount that is all of it'], [{ part: 'balance' }, 'a balance of nothing'], [{ part: 'deposit', percent: 80, issuedOn: '2026-12-27', dueOn: '2026-12-01' }, 'due before it is made']])
    check((await propose('quotation.invoice', { quotationId: q, ...bad })).status === 'refused', `refused: ${why}`);

  // ---- the deposit
  const held = await propose('quotation.invoice', { quotationId: q, part: 'deposit', percent: 80 }), card = await cardOf(held.actionId), val = (l, c = card) => (c.find((x) => x.label === l) || {}).value;
  check(held.status === 'held' && val('Customer') === 'Mrs Naidoo' && val('This is') === 'The deposit, 80% of it' && val('Total').replace(/[, ]/g, '') === rand(n.deposit.grossMinor).replace(/ /g, '') && /R/.test(val('The whole quotation')) && !card.some((l) => /undefined|share|part/i.test(l.label)), `the card says which part, what it comes to and what the whole is (${JSON.stringify(card)})`);
  const twice = await propose('quotation.invoice', { quotationId: q, part: 'deposit', percent: 50 });
  const dep = (await confirm(held.actionId)).body.outcome.documentId, late = await confirm(twice.actionId);
  check(late.status !== 200 && (await won.invoicesOf(w.env, q)).length === 1, 'a second deposit that was already waiting cannot go through as well');
  const view = await read('records.get', { kind: 'document', id: dep }), f = (k) => (view.fields.find((x) => x.key === k) || {}).value;
  check(f('grossMinor') === n.deposit.grossMinor && f('dueOn') === today && view.collections.lines[0].description === 'Deposit of 80% on quotation #1: Ash laminate' && view.relations.some((r) => r.role === 'from_quotation' && r.ref.id === q), `the invoice says it by the number the customer knows, is due today, and leads back to the quotation (${JSON.stringify(view.collections.lines)})`);
  const pr = (await print.printRecord(w.env, owner, 'document', dep)).model;
  check(pr.tables.length === 2 && pr.tables[1].rows.length === 2 && pr.tables[1].rows[0][0] === 'Ash laminate, 4 mm' && pr.tables[1].rows[0][1] === '44.3' && pr.notes[0] === `Quotation #1 came to ${rand(whole)}. The balance of ${rand(whole - n.deposit.grossMinor)} is invoiced later.`, `its PDF says what the work is, what the whole came to and what is still to come (${JSON.stringify([pr.notes, pr.tables[1]])})`);
  const sh = (await (await outer.handlePrintDoor(w.env, new URL(`https://x.example/engine/export/share?record=document/${dep}`), owner)).json()).result.message;
  check(/^Hi Mrs Naidoo\n\nThank you for choosing Ash laminate\.\n\nHere is invoice #1 for the 80% deposit\. R/.test(sh), `the message thanks them and says what it is for (${JSON.stringify(sh)})`);
  check((await propose('quotation.invoice', { quotationId: q, part: 'full' })).status === 'refused' && (await propose('quotation.invoice', { quotationId: q, part: 'deposit', percent: 10 })).status === 'refused', 'with a deposit made, only the balance is left');

  // ---- the deposit is asked for and the page is left: it must not fall out of sight (a real quote did, 2026-12-28)
  const news1 = (await read('attention.find')).items.find((a) => a.kind === 'quote_won' && a.ref.id === q), nextOf = async (id) => (await read('quotations.find')).quotations.find((x) => x.id === id)?.next;
  check(news1 && news1.title === 'Mrs Naidoo: plan the job' && /not paid yet/.test(news1.detail) && await nextOf(q) === 'Plan the job', `with the deposit asked for, the job is still to be planned and it says so (${JSON.stringify([news1, await nextOf(q)])})`);
  check((await read('quotes.next', { quotationId: q })).may.pay === true && (await read('quotes.next', { quotationId: q }, sales)).may.pay === false, 'who may record a payment can say there that it came in');

  // ---- the job
  const jobHeld = await propose('job.create', { partyId: cust, description: n.suggested.description, siteAddress: '12 Palm Road', scheduledOn: '2099-01-05', assigneeId: fitter, quotationId: q }), jc = await cardOf(jobHeld.actionId);
  check(/Quotation #/.test(val('Quotation', jc) || ''), `the job's card names the quotation (${JSON.stringify(jc)})`);
  const jobId = (await confirm(jobHeld.actionId)).body.outcome.jobId, job = async () => (await read('jobs.find', { status: 'any' })).jobs.find((j) => j.id === jobId);
  let j = await job(); check(j.money.quotedMinor === whole && j.money.invoicedMinor === n.deposit.grossMinor && j.money.linked === 2, `the job has the quotation and the deposit on it (${JSON.stringify(j.money)})`);
  check((await propose('job.create', { partyId: cust, description: 'Again', quotationId: q })).status === 'refused', 'a quotation gets one job');
  await facts.recordPayment(w.env, { direction: 'in', partyId: cust, amountMinor: n.deposit.grossMinor, currency: 'ZAR', occurredOn: today, method: 'eft', allocations: [{ documentId: dep, amountMinor: n.deposit.grossMinor }] }, CTX);
  j = await job(); check(j.status === 'open' && j.money.paidMinor === n.deposit.grossMinor, `the deposit is paid and the work is still to be done (${j.status})`);
  n = await read('quotes.next', { quotationId: q });
  check(n.started && n.deposit === null && n.leftMinor === whole - j.money.invoicedMinor && n.invoices[0].outstandingMinor === 0 && n.invoices[0].sent === true && n.job.scheduledOn === '2099-01-05' && n.job.who === 'Sipho' && n.job.done === false, `the page knows all of it (${JSON.stringify([n.invoices, n.job, n.leftMinor])})`);

  // ---- what sold
  const sold = async () => (await story.productSales(w.env, { from: today, to: today, words: '', sort: 'sales' }, true)).rows.map((r) => [r.name, r.netMinor, r.quantityMilli]);
  const part = await sold(); check(part.length === 2 && part[0][0] === 'Ash laminate' && part.reduce((t, r) => t + r[1], 0) === f('netMinor') && Math.abs(part[0][2] - 44300 * 0.8) < 40, `sales by product know what the deposit was for (${JSON.stringify(part)})`);

  // ---- the balance
  await doIt('job.complete', { jobId }); attention = (await read('attention.find')).items;
  check(attention.some((a) => a.kind === 'balance_to_invoice' && a.ref.id === q) && !attention.some((a) => a.kind === 'quote_won'), 'work that is done with money still to be invoiced is mentioned');
  const bal = (await doIt('quotation.invoice', { quotationId: q, part: 'balance' })).documentId, both = await won.invoicesOf(w.env, q);
  check(both.length === 2 && both[0].grossMinor + both[1].grossMinor === whole && both[1].part === 'balance', `the two invoices come to the quotation to the cent (${JSON.stringify(both)}, ${whole})`);
  check((await job()).money.invoicedMinor === whole && !(await read('attention.find')).items.some((a) => a.kind === 'balance_to_invoice') && (await propose('quotation.invoice', { quotationId: q, part: 'balance' })).status === 'refused', 'it is on the job too, and there is nothing left to invoice');
  const bp = (await print.printRecord(w.env, owner, 'document', bal)).model; check(bp.notes[0] === `Quotation #1 came to ${rand(whole)}. Invoiced before on invoice #1: ${rand(both[0].grossMinor)}.`, `the balance says what came before (${bp.notes[0]})`);
  const total = await sold(); check(Math.abs(total[0][2] - 44300) <= 2 && total.reduce((t, r) => t + r[1], 0) === both.reduce((t, i) => t + i.grossMinor, 0) - (await Promise.all([dep, bal].map(async (id) => (await read('records.get', { kind: 'document', id })).fields.find((x) => x.key === 'taxMinor').value))).reduce((a, b) => a + b, 0), `and the whole of what was sold is there (${JSON.stringify(total)})`);

  // ---- credited, so asked for again; all at once; the percentage is remembered
  const bl = (await read('records.get', { kind: 'document', id: bal })).collections.lines[0];
  await doIt('credit_note.issue', { invoiceId: bal, reason: 'Wrong date', issuedOn: today, lines: [{ invoiceLineNo: 1, quantityMilli: 1000, unitPriceMinor: bl.unitPriceMinor }] });
  n = await read('quotes.next', { quotationId: q }); check(n.leftMinor === both[1].grossMinor && n.invoices[1].credited === true && (await propose('quotation.invoice', { quotationId: q, part: 'balance' })).status === 'held', 'a balance that was credited can be invoiced again');
  const p1 = (await doIt('quotation.create', { partyId: cust, issuedOn: today, currency: 'ZAR', lines: L('Oak vinyl', 32000), lineItems: [{ lineNo: 1, itemId: oak }] })).documentId; await doIt('quotation.accept', { quotationId: p1 });
  const fullId = (await doIt('quotation.invoice', { quotationId: p1, part: 'full' })).documentId, fv = await read('records.get', { kind: 'document', id: fullId });
  check(fv.collections.lines.length === 2 && fv.collections.fulfilment && fv.collections.fulfilment[0].itemId === oak && fv.collections.lines[0].quantityMilli === 44300, 'all of it at once is the quotation line for line, with its products');
  const mixed = [{ description: 'Floor', quantityMilli: 1000, unit: null, unitPriceMinor: 123457, taxBp: 1500 }, { description: 'Old stock, no VAT', quantityMilli: 1000, unit: null, unitPriceMinor: 76543, taxBp: 0 }], p2 = (await doIt('quotation.create', { partyId: cust, issuedOn: today, currency: 'ZAR', lines: mixed })).documentId; await doIt('quotation.accept', { quotationId: p2 });
  const d2 = (await doIt('quotation.invoice', { quotationId: p2, part: 'deposit', percent: 35 })).documentId, dl = (await read('records.get', { kind: 'document', id: d2 })).collections.lines; await doIt('quotation.invoice', { quotationId: p2, part: 'balance' });
  const parts = await won.invoicesOf(w.env, p2); check(dl.length === 2 && /part with 15% VAT/.test(dl[0].description) && /part without VAT/.test(dl[1].description) && parts[0].grossMinor + parts[1].grossMinor === money.documentTotals(mixed).grossMinor, `two VAT rates stay apart and still come to the whole (${JSON.stringify(dl.map((l) => l.description))})`);
  let odd = 0; for (const cents of [100000, 100001, 100009, 100010]) {   // named amounts: the balance still comes to the rest, with a cent of rounding when it must
    const x = (await doIt('quotation.create', { partyId: cust, issuedOn: today, currency: 'ZAR', lines: [{ description: 'Floor', quantityMilli: 1000, unit: null, unitPriceMinor: 200001, taxBp: 1500 }] })).documentId; await doIt('quotation.accept', { quotationId: x });
    await doIt('quotation.invoice', { quotationId: x, part: 'deposit', amountMinor: cents }); const b = (await doIt('quotation.invoice', { quotationId: x, part: 'balance' })).documentId, two = await won.invoicesOf(w.env, x);
    if (two[0].grossMinor + two[1].grossMinor !== 230001 || Math.abs(two[0].grossMinor - cents) > 1) odd += 100; if ((await read('records.get', { kind: 'document', id: b })).collections.lines.some((l) => l.description === 'Rounding')) odd++;
  }
  check(odd === 2, `an amount a person names is what is asked for, and the two still come to the whole (${odd} of 4 needed a cent of rounding)`);
  const p3 = (await doIt('quotation.create', { partyId: cust, issuedOn: today, currency: 'ZAR', lines: mixed })).documentId; await doIt('quotation.accept', { quotationId: p3 });
  check((await read('quotes.next', { quotationId: p3 })).percent === 35, 'the percentage used last is the one it starts with');

  // ---- the deposit said on the quote: every place gives the same amount, and that is what is invoiced
  const Dr = kit.bundle('engine/quote-draft.ts', 'draft-y'), Sh = kit.bundle('short-links.ts', 'short-y'), Re = kit.bundle('engine/quote-reopen.ts', 'reopen-y'), draft = (more = {}) => Dr.quoteDraft(w.env, { lines: [{ key: 'a', description: 'Floor', quantityMilli: 33333, unitPriceMinor: 38517 }], pricesAre: 'plus_vat', ...more }, false);
  let d0 = await draft(); check(d0.depositPercent === null && d0.deposit === null && d0.suggestDeposit === 35, `nobody ever asked for one on a quote, so none is put on (${JSON.stringify([d0.depositPercent, d0.deposit, d0.suggestDeposit])})`);
  const said = { partyId: cust, issuedOn: today, currency: 'ZAR', lines: L('Oak vinyl', 32000), other: { lines: L('Ash laminate', 25033) } };
  for (const bad of [100, -1, 50.5, '80']) check((await propose('quotation.create', { ...said, depositPercent: bad })).code === 'invalid_payload', `a deposit of ${JSON.stringify(bad)} is refused`);
  const h1 = await propose('quotation.create', { ...said, depositPercent: 80 }); check(val('Deposit', await cardOf(h1.actionId)) === '80% to start', 'the card says the deposit');
  const s1 = (await confirm(h1.actionId)).body.outcome.documentId; d0 = await draft(); check(d0.depositPercent === 80 && d0.deposit.grossMinor + d0.deposit.restMinor === d0.totals.grossMinor && (await draft({ depositPercent: 0 })).deposit === null, 'the next quote starts with it, and none can be said');
  const of1 = split.depositOf(said.lines, 80), of2 = split.depositOf(said.other.lines, 80), pm = (await print.printRecord(w.env, owner, 'document', s1)).model;
  check(pm.tables[0].foot.some((r) => r[0] === 'Deposit to start (80%)' && r[5] === rand(of1.grossMinor)) && pm.tables[1].foot.some((r) => r[5] === rand(of2.grossMinor)), `the PDF says it for each option (${JSON.stringify(pm.tables.map((t) => t.foot))})`);
  const mint = (await (await outer.handlePrintDoor(w.env, new URL(`https://x.example/engine/export/share?record=document/${s1}`), owner)).json()).result, link = new URL(mint.url).pathname; check(/A deposit of 80% starts the work\./.test(mint.message), `and the message (${JSON.stringify(mint.message)})`);
  const visit = async (path, init = {}) => { const r = await Sh.expand(new Request('https://x.example' + path, { ...init, headers: { 'User-Agent': 'Mozilla/5.0 Chrome/126.0', ...(init.headers || {}) } }), w.env); return outer.handleSharedPage(w.env, new URL(r.url), r.headers.get('User-Agent'), { method: r.method, short: r.headers.get('X-Short-Link') }); };
  let html = await (await visit(link)).text(); check(html.includes(rand(of1.grossMinor)) && html.includes(rand(of2.restMinor)) && (html.match(/Deposit to start \(80%\)/g) || []).length === 2 && !/WhatsApp/.test(html), 'the customer sees it on both before saying yes');

  // ---- their yes, before anybody approved it
  await facts.setBrand(w.env, { phone: '082 555 0199' }, CTX);
  await visit(`${link}/choose`, { method: 'POST', body: 'option=2', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }); html = await (await visit(link)).text();
  check(/href="https:\/\/wa\.me\/27825550199\?text=Hi%2C%20I%20said%20yes%20to%20quotation[^"]*option%202[^"]*" rel="noopener">Tell them on WhatsApp too/.test(html), 'after choosing they can also tell the business on WhatsApp');
  let news = (await read('attention.find')).items; check(news[0].kind === 'quote_chosen' && news[0].ref.id === s1 && news[0].title === 'Mrs Naidoo said yes to Ash laminate' && news[0].amountMinor === money.documentTotals(said.other.lines).grossMinor, `it is the first thing that needs attention (${JSON.stringify(news[0])})`);
  check((await read('quotations.find')).quotations.filter((x) => x.saidYes).map((x) => x.id).join() === String(s1), 'and the list of quotes marks it');
  const waits = await row("SELECT id FROM pending_actions WHERE type = 'engine.quotation.accept' AND status = 'pending' ORDER BY id DESC LIMIT 1"), s2 = (await confirm(waits.id)).body.outcome.documentId; news = (await read('attention.find')).items;
  check(!news.some((a) => a.kind === 'quote_chosen') && news.some((a) => a.kind === 'quote_won' && a.ref.id === s2) && !(await read('quotations.find')).quotations.some((x) => x.saidYes), 'approved, it is a yes with nothing planned');
  n = await read('quotes.next', { quotationId: s1 }); check(n.percent === 80 && n.noDeposit === false && n.deposit.grossMinor === of2.grossMinor, `and the deposit asked for is the one the quote said (${JSON.stringify([n.percent, n.deposit, of2])})`);
  check((await doIt('quotation.invoice', { quotationId: s2, part: 'deposit', percent: 80 })).documentId && (await won.invoicesOf(w.env, s2))[0].grossMinor === of2.grossMinor, 'to the cent');
  const s3 = (await doIt('quotation.create', { partyId: cust, issuedOn: today, currency: 'ZAR', lines: L('Oak vinyl', 32000), depositPercent: 80 })).documentId, s4 = (await doIt('quotation.revise', { quotationId: s3, reference: 'Lounge' })).documentId;
  check((await Re.reopenQuote(w.env, s4)).quotation.depositPercent === 80 && (await propose('quotation.revise', { quotationId: s4, depositPercent: 80 })).status === 'refused', 'a change that does not speak of it leaves it');
  const s5 = (await doIt('quotation.revise', { quotationId: s4, depositPercent: 0 })).documentId; await doIt('quotation.accept', { quotationId: s5 }); n = await read('quotes.next', { quotationId: s5 });
  check(n.noDeposit === true && !(await print.printRecord(w.env, owner, 'document', s5)).model.totals.some((t) => /Deposit/.test(t.label)) && (await draft()).depositPercent === 0, 'no deposit is remembered as none, and the customer is not told of one');
  check((await eng.verifyIntegrity(w.env)).ok === true, 'the books verify with all of it in them');

  // ---- the list of jobs (2026-12-29: a job from a quote was number 57 of 76, behind every overdue one)
  {
    const v = kit.makeWorld(); v.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); v.env.SESSION_SECRET = 's'.repeat(40); const who = (await facts.recordParty(v.env, { kind: 'person', name: 'Mrs Early', roles: ['customer'] }, CTX)).id, day = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    const jobs = async (p = {}) => (await eng.operations.invokeRead(v.env, owner, 'jobs.find', p)).result, make = async (description, scheduledOn) => (await facts.createJob(v.env, { partyId: who, description, ...(scheduledOn ? { scheduledOn } : {}) }, CTX)).jobId;
    const paid = async (jobId) => { const d = (await facts.recordDocument(v.env, { kind: 'invoice', direction: 'sell', partyId: who, currency: 'ZAR', issuedOn: today, lines: [{ description: 'Floor', quantityMilli: 1000, unitPriceMinor: 100000, taxBp: 0 }] }, CTX)).id; await facts.linkToJob(v.env, { jobId, documentId: d }, CTX); await facts.recordPayment(v.env, { direction: 'in', partyId: who, amountMinor: 100000, currency: 'ZAR', occurredOn: today, method: 'eft', allocations: [{ documentId: d, amountMinor: 100000 }] }, CTX); };
    const soon = await make('Floor next week', day(7)), past = await make('Floor last week', day(-7)); await paid(soon); await paid(past);
    const open = (await jobs()).jobs.map((x) => x.id), done = (await jobs({ status: 'done' })).jobs.map((x) => x.id); check(open.includes(soon) && !done.includes(soon) && done.includes(past), `all of it paid in advance: the job stays until its days are over (${JSON.stringify([open, done])})`);
    await facts.completeJob(v.env, { jobId: soon }, CTX); check((await jobs({ status: 'done' })).jobs[0].id === soon, 'marked done it is done, and the finished ones come newest first');
    for (let k = 0; k < 110; k++) await make(`Old ${k}`, day(-200 + k)); const now = await make('Today', today), none = await make('No day yet'), l = await jobs();
    check(l.count === 112 && l.truncated && l.jobs.length === 100 && [now, none].every((x) => l.jobs.some((j2) => j2.id === x)) && !l.jobs.some((j2) => j2.description === 'Old 0') && l.jobs.some((j2) => j2.description === 'Old 109'), `a list that is too long loses the oldest overdue ones, never what is still to be done (${l.jobs.length} of ${l.count})`);
    // 2026-12-30: "You search for Koos, it's not there": words are looked for over every job, before the list is cut
    const find = async (text, p = {}) => (await jobs({ text, ...p })).jobs.map((x) => x.description);
    check(JSON.stringify(await find('old 0')).includes('"Old 0"') && (await find('EARLY today')).join() === 'Today' && (await find('zanzibar')).length === 0, 'a job that the list had no room for is found by its words, in any order');
    check((await find('next week')).length === 0 && (await find('next week', { status: 'any' })).join() === 'Floor next week', 'a finished one too, when every job is asked for');
    const att = async (p) => (await eng.operations.invokeRead(v.env, owner, 'attention.find', p)).result, short = await att({}), whole = await att({ limit: 1000 });
    check(short.items.length === 50 && short.truncated && whole.items.length === whole.count && !whole.truncated && whole.count >= 110, `the app is given all that needs attention, a sentence the first fifty (${short.items.length}, ${whole.items.length} of ${whole.count})`);
    for (let k = 0; k < 60; k++) await facts.recordParty(v.env, { kind: 'person', name: `Client ${k}`, roles: ['customer'] }, CTX);
    const ppl = async (p) => (await eng.operations.invokeRead(v.env, owner, 'parties.find', p)).result; check((await ppl({})).parties.length === 50 && (await ppl({ limit: 5000 })).parties.length === 61, 'and all of the customers');
  }
});
if (require.main === module) kit.standalone(module.exports);
