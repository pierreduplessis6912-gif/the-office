// GOVERNED MEASURES (worker/src/engine/measures.ts). Pinned: aged receivables put each unpaid invoice in the bucket for its days past due on the chosen date (recorded due date, else issue + 30), take off what has been paid, and add up
// to the customer and grand totals; aged payables do the same for supplier bills (no due date counts as not yet due); a future-dated document is not counted yet; job profit is invoiced (before VAT) less expenses (before VAT)
// less stock issued at cost, with margin in whole percent and none when nothing was invoiced; a member who may not see stock values gets no cost or profit (never a half figure); cancelled jobs are left out; the measures list defines every measure.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine measures', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities } = eng;
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ currency: 'ZAR' });
  await facts.setBusinessProfile(w.env, { legalName: 'Test (Pty) Ltd', address: '5 Industrial Road', vatRegistered: true, vatNumber: '4123456789' }, CTX);
  const read = (id, perms, params) => capabilities.READS.find((q) => q.id === id).run(w.env, { perms: new Set(perms), available: new Set(kit.ALL_CAPABILITIES) }, params || {});
  const TODAY = '2026-11-30';
  const mokoena = (await facts.recordParty(w.env, { kind: 'person', name: 'Mokoena', roles: ['customer'] }, CTX)).id;
  const dlamini = (await facts.recordParty(w.env, { kind: 'person', name: 'Dlamini', roles: ['customer'] }, CTX)).id;
  const vendor = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Tile Co', roles: ['supplier'] }, CTX)).id;
  const lines = (price) => [{ description: 'Work', quantityMilli: 1000, unit: 'job', unitPriceMinor: price, taxBp: 1500 }];
  const inv = (party, on, price) => facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: party, currency: 'ZAR', issuedOn: on, lines: lines(price) }, CTX);

  // ---- aged receivables: grosses are 115000 each (100000 + 15% VAT)
  const i1 = await inv(mokoena, '2026-11-20', 100000);   // due 12-20: not due
  const i2 = await inv(mokoena, '2026-10-20', 100000);   // due 11-19: 11 days late
  const i3 = await inv(dlamini, '2026-09-01', 100000);   // due 10-01: 60 days late
  const i4 = await inv(dlamini, '2026-07-01', 100000);   // due 07-31: 122 days late
  await inv(dlamini, '2026-12-05', 100000);              // after the date: not counted
  await facts.recordPayment(w.env, { direction: 'in', partyId: mokoena, amountMinor: 15000, currency: 'ZAR', occurredOn: '2026-11-25', method: 'eft', allocations: [{ documentId: i2.id, amountMinor: 15000 }] }, CTX);
  const ar = await read('reports.aged_receivables', ['receivables.read'], { asOf: TODAY });
  check(ar.buckets.notDue === 115000 && ar.buckets.d1to30 === 100000 && ar.buckets.d31to60 === 115000 && ar.buckets.d61to90 === 0 && ar.buckets.over90 === 115000, `each invoice is in the bucket for its days past due, less what was paid (${JSON.stringify(ar.buckets)})`);
  check(ar.totalMinor === 445000 && ar.rows.length === 2 && ar.rows[0].partyName === 'Dlamini' && ar.rows[0].totalMinor === 230000 && ar.rows[1].totalMinor === 215000, 'totals add up per customer and overall, biggest debtor first');
  const row = ar.rows[1].items.find((x) => x.ref.id === i2.id);
  check(row && row.daysLate === 11 && row.dueRecorded === false && row.dueOn === '2026-11-19' && row.outstandingMinor === 100000, 'a row names its document, due date, days late and whether the date was recorded');
  check((await read('reports.aged_receivables', ['receivables.read'], { asOf: '2026-12-31' })).totalMinor === 560000, 'asking as at a later date counts the later invoice too');
  check(ar.rows.flatMap((r) => r.items).every((x) => x.ref.kind === 'document'), 'every row can be opened');

  // ---- aged payables
  const bill = (no, due) => facts.recordSupplierInvoice(w.env, { supplierId: vendor, invoicedOn: '2026-10-01', ...(due ? { dueOn: due } : {}), currency: 'ZAR', supplierInvoiceNumber: no, category: 'materials', taxInvoiceHeld: true, lines: [{ description: 'Boards', quantityMilli: 1000, unit: 'u', unitPriceMinor: 50000, taxBp: 1500 }] }, CTX);
  await bill('B1', '2026-11-10'); await bill('B2', '2026-12-10'); await bill('B3', null);
  const ap = await read('reports.aged_payables', ['bill.read'], { asOf: TODAY });
  check(ap.buckets.d1to30 === 57500 && ap.buckets.notDue === 115000 && ap.totalMinor === 172500 && ap.rows.length === 1 && ap.rows[0].partyName === 'Tile Co', `bills are aged the same way; no due date counts as not yet due (${JSON.stringify(ap.buckets)})`);

  // ---- job profit
  const job = (await facts.createJob(w.env, { partyId: mokoena, description: 'Lounge floor', reference: 'Lounge' }, CTX)).jobId;
  const idle = (await facts.createJob(w.env, { partyId: dlamini, description: 'Quote only' }, CTX)).jobId;
  const gone = (await facts.createJob(w.env, { partyId: dlamini, description: 'Called off' }, CTX)).jobId;
  const jinv = await inv(mokoena, '2026-11-25', 200000);   // net 200000
  const exp = await facts.recordExpense(w.env, { supplierId: vendor, incurredOn: '2026-11-26', method: 'eft', category: 'materials', currency: 'ZAR', amountsIncludeTax: true, lines: [{ description: 'Tiles', amountMinor: 23000, taxBp: 1500 }], amountPaidMinor: 23000, taxInvoiceHeld: true }, CTX);   // net 20000
  await facts.linkToJob(w.env, { jobId: job, documentId: jinv.id }, CTX); await facts.linkToJob(w.env, { jobId: job, documentId: exp.documentId }, CTX);
  const item = (await facts.createItem(w.env, { sku: 'VP', name: 'Vinyl', unit: 'm2' }, CTX)).itemId;
  const wh = (await facts.createLocation(w.env, { name: 'Warehouse', kind: 'warehouse' }, CTX)).locationId;
  await facts.receiveStock(w.env, { itemId: item, locationId: wh, quantityMilli: 100000, receivedOn: '2026-11-01', unitCostMinor: 10000 }, CTX);
  await facts.issueStock(w.env, { itemId: item, locationId: wh, quantityMilli: 5000, issuedOn: '2026-11-27', reason: 'job', jobId: job }, CTX);   // 5 m2 at 100.00 = 50000
  await facts.cancelJob(w.env, { jobId: gone, reason: 'customer changed mind' }, CTX);
  const full = await read('reports.job_profit', ['job.read', 'stock.value'], { asOf: TODAY });
  const r = full.rows.find((x) => x.jobId === job);
  check(r && r.incomeMinor === 200000 && r.expensesMinor === 20000 && r.stockCostMinor === 50000 && r.costMinor === 70000 && r.profitMinor === 130000 && r.marginPercent === 65, `job profit is invoiced before VAT less expenses before VAT less stock at cost (${JSON.stringify(r)})`);
  check(r.invoicedGrossMinor === 230000 && r.paidMinor === 0 && r.documents.length === 2, 'the row also carries the gross invoiced, what is paid and its documents');
  const q = full.rows.find((x) => x.jobId === idle);
  check(q && q.incomeMinor === 0 && q.profitMinor === 0 && q.marginPercent === null, 'a job with nothing invoiced has no margin');
  check(!full.rows.some((x) => x.jobId === gone), 'a cancelled job is left out');
  check(full.totals.incomeMinor === 200000 && full.totals.costMinor === 70000 && full.totals.profitMinor === 130000 && full.stockCostShown === true, 'the totals agree with the rows');
  const blind = await read('reports.job_profit', ['job.read'], { asOf: TODAY });
  const br = blind.rows.find((x) => x.jobId === job);
  check(br.incomeMinor === 200000 && br.stockCostMinor === null && br.costMinor === null && br.profitMinor === null && br.marginPercent === null && blind.totals.profitMinor === null && blind.stockCostShown === false, 'without permission to see stock values there is no cost, profit or margin, never a half figure');

  const m = await read('measures.list', []);
  check(m.measures.length === 6 && ['aged_receivables', 'aged_payables', 'job_income', 'job_cost', 'job_profit', 'job_margin'].every((id) => m.measures.some((x) => x.id === id && x.definition.length > 20)), 'every measure is defined in plain words');
  check(ar.measure === 'aged_receivables' && ap.measure === 'aged_payables' && full.measure === 'job_profit', 'each report names the measure it is');
});

if (require.main === module) kit.standalone(module.exports);
