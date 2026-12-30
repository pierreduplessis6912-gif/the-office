// ORDERING WHAT AN ACCEPTED QUOTE NEEDS (docs/decisions/order-from-quote.md). Pinned: what is needed is what the quote says, in whole boxes; what is in stock and promised to nobody is kept for it and only the rest is ordered, one order for each supplier at their price; nothing is ordered twice; what arrives is kept
// for the job, no more than it needs; the job can take what was kept for it and nobody else can; who supplies it and VAT are asked, never guessed.
const kit = require('./engine-kit.js');

module.exports = kit.guard('order from quote', async ({ check }) => {
  const eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-o'), contracts = kit.bundle('capability-contract.ts', 'contract-o'), cards = kit.bundle('engine/held-card.ts', 'held-card-o'), integrity = kit.bundle('engine/integrity.ts', 'integrity-o'), print = kit.bundle('engine/print.ts', 'print-o');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first();
  const propose = (capability, p, member = owner) => contracts.proposeCapability(w.env, { capability, payload: p, transcript: 't', member });
  const confirm = async (id) => { const a = await row('SELECT id, type, payload FROM pending_actions WHERE id = ?', id); return contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); };
  const cardOf = async (id) => { const a = await row('SELECT * FROM pending_actions WHERE id = ?', id); return (await cards.withCards(w.env, [{ ...a, payload: JSON.parse(a.payload) }], owner.caps, owner.email))[0].card; };
  const doIt = async (capability, p) => { const h = await propose(capability, p); if (h.status !== 'held') return h; const r = await confirm(h.actionId); return r.body.outcome ?? r.body; };
  const read = async (id, params = {}, member = owner) => { const o = await eng.operations.invokeRead(w.env, member, id, params); return o.status === 'ok' ? o.result : o; };
  const today = eng.capabilities.businessToday(), J = JSON.stringify;
  const party = async (name, role) => (await facts.recordParty(w.env, { kind: 'organisation', name, roles: [role] }, CTX)).id;
  const cust = await party('Mrs Naidoo', 'customer'), mill = await party('Mill Floors', 'supplier'), glueCo = await party('Glue Co', 'supplier'), cheap = await party('Cheap Glue', 'supplier');
  const item = async (o) => (await facts.createItem(w.env, o, CTX)).itemId, store = (await facts.createLocation(w.env, { name: 'Store', kind: 'warehouse' }, CTX)).locationId;
  const list = (supplierId, rows) => facts.importSupplierPrices(w.env, { supplierId, effectiveFrom: '2026-01-01', source: 'manual', currency: 'ZAR', rows }, CTX);
  const oak = await item({ sku: 'OAK', name: 'Oak vinyl', unit: 'm2', units: [{ name: 'Box', factorMicro: 2215000 }], preferredSupplierId: mill }), lay = await item({ sku: 'UND', name: 'Underlay', unit: 'm2', units: [{ name: 'Roll', factorMicro: 15000000 }] }), glue = await item({ sku: 'GLU', name: 'Glue', unit: 'tub' });
  const trim = await item({ sku: 'TRM', name: 'Trim', unit: 'm' }), nail = await item({ sku: 'NAI', name: 'Clips', unit: 'pack' }), set = await item({ sku: 'KIT', name: 'Trim set', unit: 'set', components: [{ itemId: trim, quantityMilli: 3000 }, { itemId: nail, quantityMilli: 1000 }] }), lab = await item({ sku: 'LAB', name: 'Fitting', unit: 'm2' });
  await list(mill, [{ itemId: oak, unit: 'm2', costMinor: 20000 }, { itemId: lay, unit: 'Roll', costMinor: 45000 }, { itemId: trim, unit: 'm', costMinor: 3000 }]); await list(glueCo, [{ itemId: glue, unit: 'tub', costMinor: 18000 }, { itemId: nail, unit: 'pack', costMinor: 5000 }]); await list(cheap, [{ itemId: glue, unit: 'tub', costMinor: 15000 }]);
  const recv = (itemId, q) => facts.receiveStock(w.env, { itemId, locationId: store, quantityMilli: q, receivedOn: '2026-01-05', unitCostMinor: 100 }, CTX);
  await recv(oak, 8860); await facts.reserveStock(w.env, { itemId: oak, quantityMilli: 2000, reservedOn: '2026-01-06', forRef: 'Somebody else' }, CTX);   // four boxes, of which 2 m2 is another's

  const lines = [['Oak vinyl', 44300, 'm2', 32000, oak], ['Underlay', 40000, 'm2', 5000, lay], ['Glue', 3000, 'tub', 30000, glue], ['Trim set', 2000, 'set', 20000, set], ['Fitting', 40000, 'm2', 9500, lab], ['Move furniture', 1000, null, 50000, 0]];
  const quoteOf = async () => (await doIt('quotation.create', { partyId: cust, issuedOn: today, currency: 'ZAR', lines: lines.map(([description, quantityMilli, unit, unitPriceMinor]) => ({ description, quantityMilli, unit, unitPriceMinor, taxBp: 1500 })), lineItems: lines.map((l, i) => ({ lineNo: i + 1, itemId: l[4] })).filter((l) => l.itemId) })).documentId;
  const q = await quoteOf();
  check(/not accepted/.test(J(await read('quotes.material', { quotationId: q }))) && /not accepted/.test(J(await propose('quotation.order', { quotationId: q, vat: true, choose: [{ itemId: glue, supplierId: glueCo }] }))), 'nothing is ordered before the yes');
  await doIt('quotation.accept', { quotationId: q });
  let m = await read('quotes.material', { quotationId: q }); const of = (id) => m.rows.find((r) => r.itemId === id);
  check(J(m.rows.map((r) => r.itemId)) === J([oak, lay, glue, trim, nail]) && J(m.notStock) === '["Move furniture","Fitting"]', `every product, a kit by its parts, and what is no product said apart (${J([m.rows.map((r) => r.name), m.notStock])})`);
  check(of(oak).freeMilli === 6860 && of(oak).keepMilli === 6860 && of(oak).toBuyMilli === 37440 && of(oak).buy.pack.count === 17 && of(oak).buy.quantityMilli === 37655, `stock promised to another is not counted, and the rest comes in whole boxes (${J(of(oak))})`);
  check(of(lay).buy.unit === 'Roll' && of(lay).buy.quantityMilli === 3000 && of(lay).buy.netMinor === 135000, `sold by the roll: whole rolls (${J(of(lay).buy)})`);
  check(of(glue).asks === 'who' && of(glue).buy === null && J(of(glue).from.map((f) => [f.supplier, f.netMinor])) === '[["Cheap Glue",45000],["Glue Co",54000]]', `two suppliers and none chosen: it is asked, cheapest first (${J(of(glue))})`);
  check(of(trim).neededMilli === 6000 && of(trim).buy.supplierId === mill && of(nail).buy.supplierId === glueCo, 'the only supplier that lists it is used');
  check(m.vat === null && m.may === true && m.ready === false && m.made.length === 0, 'whether VAT comes on top was never said, so it is not known');
  const no = async (p, why, says) => { const r = await propose('quotation.order', { quotationId: q, ...p }); check(r.status === 'refused' && says.test(J(r)), `refused: ${why} (${J(r).slice(0, 200)})`); };
  const pick = [{ itemId: glue, supplierId: glueCo }];
  await no({ vat: true }, 'nobody said who the glue comes from', /More than one supplier/); await no({ choose: pick }, 'VAT not said', /VAT/); await no({ vat: true, choose: [{ itemId: glue, supplierId: mill }] }, 'that supplier does not list it', /does not list/); await no({ vat: true, choose: [{ itemId: 9999 }] }, 'not on the quote', /not on that quotation/);
  await no({ vat: true, choose: [{ itemId: glue, supplierId: 1.5 }] }, 'a broken choice', /supplierId/); await no({ vat: 'yes' }, 'a broken answer', /vat/);

  const h = await propose('quotation.order', { quotationId: q, vat: true, choose: pick }), card = await cardOf(h.actionId), text = card.lines.map((l) => `${l.label}: ${l.value}`).join('\n');
  check(h.status === 'held' && /Order the material/.test(card.title) && /Kept from your stock: Oak vinyl, 6\.86 m²/.test(text) && /Order from: Mill Floors/.test(text) && /Oak vinyl \(17 boxes\): 37\.655/.test(text) && /Glue Co comes to: .*VAT/.test(text) && !/undefined|NaN|\bvat:|choose/i.test(text), `the card says all of it (${text})`);
  const twice = await propose('quotation.order', { quotationId: q, vat: true, choose: pick }), sales = { email: 's@example.com', caps: ['can_make_quotes'] };
  check((await propose('quotation.order', { quotationId: q, vat: true, choose: pick }, sales)).status === 'refused' && (await read('quotes.material', { quotationId: q }, sales)).rows === undefined, 'somebody who only quotes sees no costs and orders nothing');
  const done = (await confirm(h.actionId)).body.outcome; check(done.orders.length === 2 && done.number === done.orders[0].number, `one order for each supplier (${J(done)})`);
  check((await confirm(twice.actionId)).status !== 200, 'the same request approved again orders nothing');
  m = await read('quotes.material', { quotationId: q });
  check(m.rows.every((r) => r.toBuyMilli === 0 && r.keepMilli === 0) && m.ready && m.waits && m.made.length === 2 && m.vat === true && of(oak).keptMilli === 6860 && of(oak).comingMilli === 37655, `nothing is left to order, and VAT is known from now on (${J(of(oak))})`);
  check((await propose('quotation.order', { quotationId: q })).status === 'refused', 'nothing left: nothing to propose');
  const po = done.orders[0].documentId, view = await read('records.get', { kind: 'document', id: po });
  check(J(view).includes('Quotation #1') && (await row('SELECT COUNT(*) AS n FROM eng_document_line WHERE document_id = ? AND tax_bp = 1500', po)).n === 3, 'the order says which quotation it is for');

  const pr = (await print.printRecord(w.env, owner, 'document', po)).model; check(!/forQuotation|undefined/.test(J(pr)) && /Quotation #1/.test(J(pr)), `its PDF says so too, and nothing odd (${J(pr).slice(0, 900)})`);
  const gate = (path) => auth.ROUTE_RULES.filter((r) => r.method === 'POST' && r.path.test(path)).flatMap((r) => r.anyOf);
  check(gate('/engine/quotes/next').includes('can_make_quotes') && J(gate('/engine/quotes/material')) === '["can_manage_invoices"]', 'the page after a yes opens for whoever quotes, the costs only for whoever may buy');

  // ---- the job is made after it, half of the order comes, then the rest
  const jobId = (await doIt('job.create', { partyId: cust, description: 'Floor', quotationId: q })).jobId, kept = async (id) => (await read('quotes.material', { quotationId: q })).rows.find((r) => r.itemId === id);
  await doIt('delivery.arrive', { orderId: po, receivedOn: today, locationId: store, lines: [{ lineNo: 1, arrivedMilli: 20000 }] });
  let o = await kept(oak); check(o.keptMilli === 26860 && o.comingMilli === 17655 && o.toBuyMilli === 0 && o.keepMilli === 0, `all that came is kept for it, also while the rest is still to come (${J(o)})`);
  await doIt('delivery.arrive', { orderId: po, receivedOn: today, locationId: store });
  o = await kept(oak); check(o.keptMilli === 44300 && o.comingMilli === 0 && o.freeMilli === 215, `kept up to what it needs; what the last box holds beyond that is free (${J(o)})`);
  check((await kept(lay)).keptMilli === 40000 && (await kept(lay)).freeMilli === 5000, 'rolls are kept by the metre');

  // ---- the job takes it, and only this job
  const other = (await doIt('job.create', { partyId: cust, description: 'Another' })).jobId, issue = (job, itemId, n) => propose('stock.issue', { itemId, locationId: store, quantityMilli: n, issuedOn: today, reason: 'job', jobId: job });
  check((await issue(other, oak, 1000)).status === 'refused', 'another job cannot take what was kept for this one');
  const t = await issue(jobId, oak, 30000); check(t.status === 'held' && (await confirm(t.actionId)).status === 200, `the job takes what was kept for it without being told which (${J(t)})`);
  o = await kept(oak); check(o.usedMilli === 30000 && o.keptMilli === 14300 && o.toBuyMilli === 0 && o.keepMilli === 0, `it is used, not needed again (${J(o)})`);
  const too = await issue(jobId, oak, 14516); check(too.status === 'refused', 'no more than was kept and is free'); const all = await issue(jobId, oak, 14515); check(all.status === 'held' && (await confirm(all.actionId)).status === 200, 'all that was kept and the free rest');
  o = await kept(oak); check(o.keptMilli === 0 && o.usedMilli === 44515, `(${J(o)})`);
  const ok = await integrity.verifyIntegrity(w.env); check((ok.problems ?? ok).length === 0, `the books agree with themselves (${J(ok.problems ?? ok).slice(0, 300)})`);

  // ---- a second one: left out, more than needed, an order cancelled
  const q2 = await quoteOf(); await doIt('quotation.accept', { quotationId: q2 }); const say = (choose, vat) => read('quotes.material', { quotationId: q2, choose, ...(vat === undefined ? {} : { vat }) });
  m = await say([{ itemId: glue, off: true }, { itemId: oak, quantityMilli: 60000 }, { itemId: lay, off: true }]);
  check(of(glue).off && of(glue).asks === null && of(oak).buy.pack.count === 28 && of(oak).buy.quantityMilli === 62020 && m.orders.every((x) => x.taxMinor > 0), `left out is left out, and more is still whole boxes (${J([of(glue), of(oak).buy])})`);
  m = await say([{ itemId: glue, off: true }], false); check(m.orders.every((x) => x.taxMinor === 0), 'no VAT on top when that is what was said');
  const d2 = await doIt('quotation.order', { quotationId: q2, choose: [{ itemId: glue, off: true }] }); check(d2.orders.length === 2, `(${J(d2)})`);
  m = await say(); check(of(glue).asks === 'who' && of(glue).toBuyMilli === 3000 && of(oak).toBuyMilli === 0, 'what was left out is still to be ordered, the rest is not');
  const before = of(oak).comingMilli; await doIt('purchase_order.cancel', { orderId: d2.orders[0].documentId, reason: 'Out of stock', cancelledOn: today }); m = await say();
  check(before > 0 && of(oak).comingMilli === 0 && of(oak).toBuyMilli > 0, `an order that was cancelled has to be made again (${J(of(oak))})`);
  // ---- the whole path of one quote, left after every step: it is always mentioned with the next one
  const q4 = await quoteOf(); await doIt('quotation.accept', { quotationId: q4 });
  const mention = async () => { const a = (await read('attention.find')).items.find((x) => ['quote_won', 'balance_to_invoice'].includes(x.kind) && x.ref.id === q4), n = (await read('quotations.find')).quotations.find((x) => x.id === q4).next; return `${a ? a.title : '-'} | ${n}`; }, path = [await mention()];
  const dep = (await doIt('quotation.invoice', { quotationId: q4, part: 'deposit', percent: 80 })).documentId; path.push(await mention());
  const owed = (await read('quotes.next', { quotationId: q4 })).invoices[0].outstandingMinor; await doIt('payment.record', { partyId: cust, amountMinor: owed, currency: 'ZAR', occurredOn: today, method: 'eft', allocations: [{ documentId: dep, amountMinor: owed }] }); path.push(await mention());
  await doIt('quotation.order', { quotationId: q4, choose: pick }); path.push(await mention());
  const job4 = (await doIt('job.create', { partyId: cust, description: 'Floor, the fourth', quotationId: q4 })).jobId; path.push(await mention());
  await doIt('job.complete', { jobId: job4, without: (await eng.operations.invokeRead(w.env, owner, 'stock.line', { jobId: job4 })).result.unsaid.map((x) => x.itemId) }); path.push(await mention()); await doIt('quotation.invoice', { quotationId: q4, part: 'balance' }); path.push(await mention());
  check(/said yes, and nothing/.test(path[0]) && path[1] === 'Mrs Naidoo: plan the job | Plan the job' && path[2] === 'Mrs Naidoo: order the material | Order the material' && path[3] === path[1] && path[4] === 'Mrs Naidoo: choose the days for the job | Choose the days' && / \| Invoice the balance$/.test(path[5]) && path[6] === '- | null', `it never falls out of sight before it is finished (${J(path)})`);
  // the job was planned before the money came: the material is mentioned when it does; planned after it, somebody passed it by
  const late = async (jobFirst) => { const id = await quoteOf(); await doIt('quotation.accept', { quotationId: id }); const d = (await doIt('quotation.invoice', { quotationId: id, part: 'deposit', percent: 50 })).documentId, plan = () => doIt('job.create', { partyId: cust, description: `Floor ${id}`, quotationId: id }); if (jobFirst) await plan(); const n = (await read('quotes.next', { quotationId: id })).invoices[0].outstandingMinor; await doIt('payment.record', { partyId: cust, amountMinor: n, currency: 'ZAR', occurredOn: today, method: 'eft', allocations: [{ documentId: d, amountMinor: n }] }); if (!jobFirst) await plan(); return (await read('quotations.find')).quotations.find((x) => x.id === id).next; };
  check(await late(true) === 'Order the material' && await late(false) === 'Choose the days', 'planned before the money came: ordering is mentioned once it does; planned after it: it was passed by');
  // a price that changes while it waits
  const wait = await propose('quotation.order', { quotationId: q2, choose: pick }); await facts.importSupplierPrices(w.env, { supplierId: glueCo, effectiveFrom: today, source: 'manual', currency: 'ZAR', rows: [{ itemId: glue, unit: 'tub', costMinor: 25000 }] }, CTX);
  const stale = await confirm(wait.actionId); check(stale.status !== 200 && (await read('quotes.material', { quotationId: q2 })).made.length === 1, `a price that changed is shown again first (${J(stale.body)})`);
});
if (require.main === module) kit.standalone(module.exports);
