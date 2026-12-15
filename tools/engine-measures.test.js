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


  // ---- labour on a job, and the double-count warning
  const lbl = (jobId) => capabilities.READS.find((q) => q.id === 'jobs.find').run(w.env, { perms: new Set(['job.read', 'stock.value']), available: new Set(kit.ALL_CAPABILITIES), caps: ['job.read', 'stock.read', 'ledger.read'] }, { status: 'any', asOf: TODAY }).then((x) => x.jobs.find((j) => j.id === jobId));
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  check(!eng.jobs.checkTimeLogInput({ jobId: job, workedOn: '2026-11-27', minutes: 0, rateMinor: 5000 }).ok && !eng.jobs.checkTimeLogInput({ jobId: job, workedOn: '2026-11-27', minutes: 1441, rateMinor: 5000 }).ok && !eng.jobs.checkTimeLogInput({ jobId: job, workedOn: '2026-11-27', minutes: 60, rateMinor: -1 }).ok, 'minutes must be 1 to 1440 and the rate cannot be negative');
  const t1 = await facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-27', minutes: 150, rateMinor: 12000, note: 'Laying' }, CTX);   // 2.5 h at R120.00 = R300.00
  await facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-28', minutes: 90, rateMinor: 12000 }, CTX);   // 1.5 h = R180.00
  check(await codeOf(() => facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-27', minutes: 150, rateMinor: 12000, note: 'Laying' }, CTX)) === 'duplicate', 'the same time cannot be logged twice');
  check(await codeOf(() => facts.logJobTime(w.env, { jobId: gone, workedOn: '2026-11-27', minutes: 60, rateMinor: 12000 }, CTX)) === 'invalid_state', 'time cannot be logged on a cancelled job');
  check(await codeOf(() => facts.logJobTime(w.env, { jobId: job, workedOn: '2026-11-27', minutes: 60, rateMinor: 12000, workerId: 99999 }, CTX)) === 'not_found', 'a person who does not exist cannot be named');
  let lab = (await lbl(job)).labour;
  check(lab.minutes === 240 && lab.costMinor === 48000 && lab.entries.length === 2 && lab.entries[0].costMinor === 30000, `a job reads its time and what it cost (${JSON.stringify(lab)})`);
  const withLabour = (await read('reports.job_profit', ['job.read', 'stock.value'], { asOf: TODAY })).rows.find((x) => x.jobId === job);
  check(withLabour.labourMinor === 48000 && withLabour.labourMinutes === 240 && withLabour.costMinor === 118000 && withLabour.profitMinor === 82000 && withLabour.marginPercent === 41, `labour is part of job cost and so of profit (${JSON.stringify(withLabour)})`);
  const noValue = (await read('reports.job_profit', ['job.read'], { asOf: TODAY })).rows.find((x) => x.jobId === job);
  check(noValue.labourMinor === null && noValue.labourMinutes === 240 && (await capabilities.READS.find((q) => q.id === 'jobs.find').run(w.env, { perms: new Set(['job.read']), available: new Set(kit.ALL_CAPABILITIES), caps: ['job.read'] }, { status: 'any', asOf: TODAY })).jobs.find((j) => j.id === job).labour.entries.every((e) => e.rateMinor === null && e.costMinor === null), 'hours are visible to a job reader but rates and labour cost are not');
  await facts.voidJobTime(w.env, { jobId: job, timeId: t1.timeId }, CTX);
  lab = (await lbl(job)).labour;
  check(lab.minutes === 90 && lab.costMinor === 18000 && lab.entries.length === 1, 'a removed time entry stops counting');
  check(await codeOf(() => facts.voidJobTime(w.env, { jobId: job, timeId: t1.timeId }, CTX)) === 'invalid_state' && await codeOf(() => facts.voidJobTime(w.env, { jobId: job, timeId: 424242 }, CTX)) === 'not_found', 'removing an entry twice, or one that does not exist, is refused');
  check(withLabour.warnings.length === 1 && (await read('reports.job_profit', ['job.read', 'stock.value'], { asOf: TODAY })).rows.find((x) => x.jobId === idle).warnings.length === 0, 'the job with materials expenses and stock issued is warned, a job with neither is not');
  const mat = await facts.recordExpense(w.env, { supplierId: vendor, incurredOn: '2026-11-26', method: 'eft', category: 'materials', currency: 'ZAR', amountsIncludeTax: true, lines: [{ description: 'Boards', amountMinor: 11500, taxBp: 1500 }], amountPaidMinor: 11500, taxInvoiceHeld: true }, CTX);
  await facts.linkToJob(w.env, { jobId: job, documentId: mat.documentId }, CTX);
  const warned = (await read('reports.job_profit', ['job.read', 'stock.value'], { asOf: TODAY })).rows.find((x) => x.jobId === job);
  check(warned.warnings.length === 1 && warned.warnings[0].kind === 'materials_and_stock' && /counted twice/.test(warned.warnings[0].text) && warned.expensesMinor === 30000, `materials bought for the job and stock issued to it raise a double-count warning, and both still count (${JSON.stringify(warned.warnings)})`);

  // ---- margin on a sale (reports.margin): one invoice, its job, materials only and with labour
  const mg = (perms, params) => read('reports.margin', perms, params);
  const FULL = ['job.read', 'stock.value'];
  const m1 = await mg(FULL, { documentId: jinv.id });
  check(m1.found && m1.jobId === job && m1.incomeMinor === warned.incomeMinor && m1.materialsOnly.costMinor === warned.expensesMinor + warned.stockCostMinor && m1.materialsOnly.expensesMinor === warned.expensesMinor && m1.materialsOnly.stockMinor === warned.stockCostMinor, `an invoice resolves to its job and shows materials only (${JSON.stringify(m1.materialsOnly)})`);
  check(m1.labourLogged && m1.withLabour && m1.withLabour.costMinor === warned.costMinor && m1.withLabour.profitMinor === warned.profitMinor && m1.withLabour.marginPercent === warned.marginPercent && m1.withLabour.labourMinutes === 90 && m1.notFactored.length === 0, 'with labour agrees with job profit, and nothing is left out when time is logged');
  check(m1.materialsOnly.marginPercent === Math.round(((m1.incomeMinor - m1.materialsOnly.costMinor) * 100) / m1.incomeMinor) && m1.materialsOnly.profitMinor > m1.withLabour.profitMinor, 'materials only is the higher margin, worked from the same income');
  check(m1.sources.time.length === 1 && m1.sources.time[0].costMinor === 18000 && m1.sources.stock.length === 1 && m1.sources.stock[0].valueMinor === 50000 && m1.documents.some((d) => d.id === jinv.id), 'every figure names the records behind it (time entries, stock issued, documents)');
  check(JSON.stringify(await mg(FULL, { jobId: job })) === JSON.stringify(m1), 'asking by the job gives the same answer as asking by its invoice');
  const nolab = (await facts.createJob(w.env, { partyId: dlamini, description: 'No time logged' }, CTX)).jobId;
  const ninv = await inv(dlamini, '2026-11-25', 100000);
  await facts.linkToJob(w.env, { jobId: nolab, documentId: ninv.id }, CTX);
  const nexp = await facts.recordExpense(w.env, { supplierId: vendor, incurredOn: '2026-11-26', method: 'eft', category: 'materials', currency: 'ZAR', amountsIncludeTax: true, lines: [{ description: 'Glue', amountMinor: 11500, taxBp: 1500 }], amountPaidMinor: 11500, taxInvoiceHeld: true }, CTX);
  await facts.linkToJob(w.env, { jobId: nolab, documentId: nexp.documentId }, CTX);
  const m2 = await mg(FULL, { documentId: ninv.id });
  check(m2.found && m2.labourLogged === false && m2.withLabour === null && m2.notFactored.length === 1 && m2.notFactored[0] === 'labour' && m2.materialsOnly.costMinor === 10000 && m2.materialsOnly.marginPercent === 90, `with no time logged there is no with-labour figure and labour is named as not factored (${JSON.stringify(m2)})`);
  const loose = await inv(mokoena, '2026-11-25', 100000);
  const m3 = await mg(FULL, { documentId: loose.id });
  check(m3.found === false && m3.reason === 'not_tied_to_a_job', 'an invoice that is not tied to a job has no margin, and says why');
  check((await mg(FULL, { jobId: gone })).found === false && (await mg(FULL, { jobId: 424242 })).found === false, 'a cancelled or missing job has no margin');
  const m4 = await mg(['job.read'], { documentId: jinv.id });
  check(m4.found && m4.costShown === false && m4.materialsOnly === null && m4.withLabour === null && m4.withheld.length === 1 && m4.incomeMinor === m1.incomeMinor && !/\b(50000|18000|12000)\b/.test(JSON.stringify(m4)), 'a member who may not see stock values gets the income, is told the costs were left out, and no cost figure leaks');
  const marginRead = capabilities.READS.find((q) => q.id === 'reports.margin');
  check(!marginRead.validate({}).ok && !marginRead.validate({ jobId: 1, documentId: 2 }).ok && !marginRead.validate({ jobId: 0 }).ok && !marginRead.validate({ jobId: 1, x: 1 }).ok && marginRead.validate({ documentId: 5 }).ok, 'the request must name the job or the invoice, one of them, as a record number');

  // ---- time: a period against the one before, and month by month
  const ch = await read('reports.change', ['ledger.read'], { from: '2026-11-01', to: '2026-11-30' });
  check(ch.previous.from === '2026-10-02' && ch.previous.to === '2026-10-31' && ch.current.from === '2026-11-01', 'the comparison period is the same length straight before');
  check(ch.change.income.amountMinor === ch.current.totals.incomeMinor - ch.previous.totals.incomeMinor && ch.change.income.percent === (ch.previous.totals.incomeMinor === 0 ? null : Math.round((ch.change.income.amountMinor * 100) / Math.abs(ch.previous.totals.incomeMinor))) && ch.change.income.direction === (ch.change.income.amountMinor > 0 ? 'up' : ch.change.income.amountMinor < 0 ? 'down' : 'unchanged'), 'a change is the difference with its percent of the earlier figure');
  check(ch.findings.every((f) => f.certainty === 'calculated' && f.basis.length > 0) && ch.notEstablished.some((x) => /why any figure changed/i.test(x)) && !ch.findings.some((f) => /because|caused|due to/i.test(f.statement)), 'findings are calculated, name their basis, and never give a cause');
  check(Array.isArray(ch.accounts) && ch.accounts.every((a) => a.changeMinor !== 0 && a.changeMinor === a.currentMinor - a.previousMinor), 'the accounts that moved are listed with their difference');
  const tr = await read('reports.monthly', ['ledger.read'], { asOf: '2026-11-30', months: 3 });
  check(tr.months.length === 3 && tr.months[0].month === '2026-09' && tr.months[2].month === '2026-11' && tr.months[2].from === '2026-11-01' && tr.months[2].to === '2026-11-30' && tr.months.every((m) => m.profitMinor === m.incomeMinor - m.costOfSalesMinor - m.expensesMinor), 'months run oldest first, each a whole calendar month, and profit is income less costs');
  check(!capabilities.READS.find((q) => q.id === 'reports.monthly').validate({ months: 1 }).ok && !capabilities.READS.find((q) => q.id === 'reports.change').validate({ from: '2026-11-01' }).ok, 'a trend needs 2 to 12 months and a comparison needs both dates or neither');

  const m = await read('measures.list', []);
  check(m.measures.length === 14 && ['aged_receivables', 'customer_sales', 'aged_payables', 'job_income', 'job_cost', 'job_profit', 'job_margin', 'job_margin_views', 'job_margin_history', 'supplier_price_change', 'margin_suggestions', 'morning_note', 'period_change', 'monthly_trend'].every((id) => m.measures.some((x) => x.id === id && x.definition.length > 20)), 'every measure is defined in plain words');
  check(ar.measure === 'aged_receivables' && ap.measure === 'aged_payables' && full.measure === 'job_profit', 'each report names the measure it is');

  // ---- margin against the business's own history (reports.margin_history): by product, finished jobs only
  const hist = (perms, params) => read('reports.margin_history', perms, params);
  const finished = async (party, label, price, m2, minutes, finish = true, itemId = item) => {
    const j = (await facts.createJob(w.env, { partyId: party, description: label, reference: label }, CTX)).jobId;
    const i = await inv(party, '2026-11-20', price); await facts.linkToJob(w.env, { jobId: j, documentId: i.id }, CTX);
    await facts.issueStock(w.env, { itemId, locationId: wh, quantityMilli: m2 * 1000, issuedOn: '2026-11-21', reason: 'job', jobId: j }, CTX);   // 100.00 a m2
    if (minutes) await facts.logJobTime(w.env, { jobId: j, workedOn: '2026-11-22', minutes, rateMinor: 12000 }, CTX);
    if (finish) await facts.completeJob(w.env, { jobId: j }, CTX);
    return j;
  };
  const hB = await finished(dlamini, 'Hist B', 100000, 2, 0);
  const hC = await finished(mokoena, 'Hist C', 200000, 5, 60);
  const hD = await finished(dlamini, 'Hist D', 100000, 1, 120);
  const other = (await facts.createItem(w.env, { sku: 'GL', name: 'Glue', unit: 'each' }, CTX)).itemId;
  await facts.receiveStock(w.env, { itemId: other, locationId: wh, quantityMilli: 50000, receivedOn: '2026-11-01', unitCostMinor: 5000 }, CTX);
  await finished(mokoena, 'Hist E other product', 100000, 1, 0, true, other);
  await finished(mokoena, 'Hist F still open', 100000, 1, 0, false);
  const h1 = await hist(FULL, { documentId: jinv.id });
  const p1 = h1.products.find((p) => p.name === 'Vinyl');
  check(h1.found && h1.jobId === job && h1.products.length === 1 && p1 && p1.count === 3 && p1.otherJobs.map((o) => o.jobId).sort().join() === [hB, hC, hD].sort().join(), `only FINISHED jobs that used the same product are compared (${JSON.stringify(h1.products.map((p) => [p.name, p.count]))})`);
  check(p1.otherJobs.find((o) => o.jobId === hB).materialsOnlyPercent === 80 && p1.otherJobs.find((o) => o.jobId === hB).withLabourPercent === null && p1.otherJobs.find((o) => o.jobId === hC).withLabourPercent === 69 && p1.otherJobs.find((o) => o.jobId === hD).materialsOnlyPercent === 90, 'each earlier job shows its own margin, and a job with no time logged has no with-labour figure');
  check(p1.overallMaterialsOnlyPercent === 80 && p1.overallWithLabourPercent === 68 && p1.labourJobs === 2 && p1.note === null, `the overall figure is total profit over total income, and the with-labour one only over jobs that logged time (${p1.overallMaterialsOnlyPercent}/${p1.overallWithLabourPercent})`);
  check(h1.thisJob.materialsOnlyPercent === m1.materialsOnly.marginPercent && h1.thisJob.withLabourPercent === m1.withLabour.marginPercent, 'this job is shown with the same figures as its own margin answer');
  const hj = await hist(FULL, { jobId: hB });
  check(hj.products[0].count === 2 && hj.products[0].otherJobs.every((o) => o.jobId !== hB), 'a job is never compared with itself');
  const lone = await finished(dlamini, 'Hist G alone', 100000, 1, 0, false, other);
  const hl = await hist(FULL, { jobId: lone });
  check(hl.products[0].name === 'Glue' && hl.products[0].count === 1 && hl.products[0].overallMaterialsOnlyPercent === null && /only one other finished job/i.test(hl.products[0].note), 'with one earlier job there is no overall figure and the answer says it is one comparison, not a pattern');
  await finished(dlamini, 'Hist I glue with time', 100000, 1, 60, true, other);
  const hl2 = (await hist(FULL, { jobId: lone })).products[0];
  check(hl2.count === 2 && hl2.overallMaterialsOnlyPercent !== null && hl2.overallWithLabourPercent === null && hl2.labourJobs === 1, 'two earlier jobs give an overall materials figure, but with labour needs two of them to have logged time');
  const none = await finished(mokoena, 'Hist H nothing before', 100000, 1, 0, false, (await facts.createItem(w.env, { sku: 'NW', name: 'New thing', unit: 'each' }, CTX)).itemId).catch(() => null);
  const hn = await hist(FULL, { documentId: loose.id });
  check(hn.found === false && hn.reason === 'not_tied_to_a_job', 'an invoice with no job has no history to compare');
  const hw = await hist(['job.read'], { documentId: jinv.id });
  check(hw.found && hw.costShown === false && hw.products.length === 0 && hw.thisJob === null && hw.withheld.length === 1 && !/\b(80|69|68)\b/.test(JSON.stringify(hw)), 'a member who may not see stock values gets none of the comparison, and is told why');
  const hv = capabilities.READS.find((q) => q.id === 'reports.margin_history');
  check(!hv.validate({}).ok && !hv.validate({ jobId: 1, documentId: 2 }).ok && hv.validate({ jobId: 5 }).ok, 'the request must name the job or the invoice, one of them');

  // ---- supplier price change (reports.price_change): per product and supplier, never mixing two suppliers
  const pc = (perms, params) => read('reports.price_change', perms, params);
  const pine = (await facts.createItem(w.env, { sku: 'PN', name: 'Pine board', unit: 'each' }, CTX)).itemId;
  const vendorB = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Timberland', roles: ['supplier'] }, CTX)).id;
  const came = async (supplier, on, unitMinor, qty = 10) => {
    const g = await facts.recordDocument(w.env, { kind: 'goods_receipt', direction: 'buy', partyId: supplier, currency: 'ZAR', issuedOn: on, lines: [{ description: 'Pine board', quantityMilli: qty * 1000, unit: 'each', unitPriceMinor: unitMinor, taxBp: 0 }] }, CTX);
    return (await facts.receiveStock(w.env, { itemId: pine, locationId: wh, quantityMilli: qty * 1000, receivedOn: on, receipt: { documentId: g.id, lineNo: 1 } }, CTX));
  };
  await came(vendor, '2026-08-10', 10000);
  await came(vendorB, '2026-09-01', 9000);
  const upMove = await came(vendor, '2026-11-10', 10600);
  await facts.receiveStock(w.env, { itemId: pine, locationId: wh, quantityMilli: 4000, receivedOn: '2026-07-01', unitCostMinor: 8000 }, CTX);
  await facts.receiveStock(w.env, { itemId: pine, locationId: wh, quantityMilli: 4000, receivedOn: '2026-12-01', unitCostMinor: 8000 }, CTX);
  const bad = await came(vendor, '2026-12-05', 20000);
  await facts.reverseStockMove(w.env, { moveId: bad.moveId, reason: 'wrong delivery', reversedOn: '2026-12-06' }, CTX);
  const c1 = await pc(FULL, { itemId: pine });
  const rowA = c1.rows.find((r) => r.supplierId === vendor), rowB = c1.rows.find((r) => r.supplierId === vendorB), rowH = c1.rows.find((r) => r.supplierId === null);
  check(c1.rows.length === 3 && c1.costShown === true, `one row per product and supplier, the suppliers not mixed (${c1.rows.map((r) => r.supplierName)})`);
  check(rowA.latest.unitCostMinor === 10600 && rowA.baseline.unitCostMinor === 10000 && rowA.changeMinor === 600 && rowA.changePercent === 6 && rowA.direction === 'up' && rowA.latest.moveId === upMove.moveId && rowA.latest.documentId > 0 && rowA.receipts === 2, `the supplier's latest price against its earlier one, with the records behind both (${JSON.stringify([rowA.latest, rowA.baseline])})`);
  check(rowA.latest.on === '2026-11-10', 'a reversed receipt is ignored: the later wrong delivery is not the latest price');
  check(rowB.baseline === null && rowB.changePercent === null && rowB.direction === null && /only one receipt/i.test(rowB.note), 'one receipt from a supplier has no change figure and says why');
  check(rowH.supplierName === null && rowH.direction === 'same' && rowH.changeMinor === 0 && rowH.changePercent === 0, 'receipts with no supplier are their own group, and an unchanged price is "same"');
  check(c1.rows[0].supplierId === vendor, 'the biggest change comes first');
  const c2 = await pc(FULL, { itemId: pine, since: '2026-09-30' });
  const a2 = c2.rows.find((r) => r.supplierId === vendor), b2 = c2.rows.find((r) => r.supplierId === vendorB);
  check(a2.baseline.on === '2026-08-10' && a2.changePercent === 6 && b2.baseline === null && /on or before 2026-09-30/.test(b2.note) === false && b2.note !== null, `with "since", the baseline is the last receipt on or before that date (${JSON.stringify(b2.note)})`);
  const c3 = await pc(['job.read', 'stock.read'], { itemId: pine });
  check(c3.costShown === false && c3.rows.length === 0 && c3.withheld.length === 1 && !/\b(10000|10600|9000|8000)\b/.test(JSON.stringify(c3)), 'a member who may not see stock values gets no prices, and is told why');
  const vendorC = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Oakridge', roles: ['supplier'] }, CTX)).id;
  await came(vendorC, '2026-08-01', 5000); await came(vendorC, '2026-10-01', 5500); await came(vendorC, '2026-12-01', 6000);
  const rowC = (await pc(FULL, { itemId: pine })).rows.find((r) => r.supplierId === vendorC), rowC2 = (await pc(FULL, { itemId: pine, since: '2026-09-15' })).rows.find((r) => r.supplierId === vendorC);
  check(rowC.baseline.unitCostMinor === 5500 && rowC.changePercent === 9.1 && rowC.receipts === 3 && rowC2.baseline.unitCostMinor === 5000 && rowC2.changePercent === 20 && rowC2.baseline.on === '2026-08-01', `by default the change is against the receipt before the latest; with "since" it is against the last one on or before that date (${rowC.changePercent}% then ${rowC2.changePercent}%)`);
  const cv = capabilities.READS.find((q) => q.id === 'reports.price_change');
  check(cv.validate({}).ok && !cv.validate({ itemId: 0 }).ok && !cv.validate({ since: 'soon' }).ok && !cv.validate({ x: 1 }).ok, 'the request is checked: a record number, a real date, nothing extra');

  // ---- suggestions from named rules (reports.margin_suggestions): each names its rule and carries its evidence
  const sg = (perms, params) => read('reports.margin_suggestions', perms, params);
  const low = await finished(mokoena, 'Sugg low', 100000, 8, 0, false);
  const heavy = await finished(dlamini, 'Sugg heavy labour', 100000, 1, 600, false);
  const rose = await finished(mokoena, 'Sugg pine', 100000, 2, 30, false, pine);
  const okj = await finished(dlamini, 'Sugg in line', 100000, 2, 5, false);
  const s1 = await sg(FULL, { jobId: low });
  const ru = (r, id) => r.suggestions.filter((x) => x.rule === id);
  check(s1.found && ru(s1, 'below_own_average').length === 1 && ru(s1, 'below_own_average')[0].kind === 'suggestion' && /20% on materials only, 60 points under the 80%/.test(ru(s1, 'below_own_average')[0].text), `a job well under its own history is told so, in figures the history holds (${ru(s1, 'below_own_average')[0] && ru(s1, 'below_own_average')[0].text})`);
  check(ru(s1, 'labour_not_logged').length === 1 && /labour is not in its margin/.test(ru(s1, 'labour_not_logged')[0].text), 'a job with no hours logged is told its margin has no labour in it');
  check(s1.suggestions.every((x) => x.evidence.length >= 1 && x.rule && x.text), 'every suggestion names its rule and carries evidence; one with none is never shown');
  const e1 = ru(s1, 'below_own_average')[0].evidence;
  check(e1.some((e) => e.jobId === low && e.percent === 20) && [hB, hC, hD].every((id) => e1.some((e) => e.jobId === id)), 'the evidence is this job and each earlier job it was compared with');
  const s2 = await sg(FULL, { jobId: heavy });
  check(ru(s2, 'labour_heavier_than_usual').length === 1 && ru(s2, 'better_than_usual').length === 1 && ru(s2, 'better_than_usual')[0].kind === 'observation' && ru(s2, 'below_own_average').length === 0, 'heavy labour is flagged, and a good materials result is an observation, not advice');
  const s3 = await sg(FULL, { jobId: rose });
  const up = ru(s3, 'supplier_price_rose');
  check(up.length === 2 && up.some((x) => /Oakridge's price for Pine board has gone up 9\.1%, from R55\.00 to R60\.00/.test(x.text)) && up.some((x) => /gone up 6%, from R100\.00 to R106\.00/.test(x.text)) && up.every((x) => x.evidence.length === 2 && x.evidence.every((e) => e.moveId > 0)), `a supplier price that rose is named with both receipts behind it (${up.map((x) => x.text)})`);
  const s4 = await sg(FULL, { jobId: okj });
  check(s4.suggestions.length === 0 && typeof s4.noneBecause === 'string' && /No rule applies/.test(s4.noneBecause), 'when no rule applies the answer says so instead of inventing advice');
  const s5 = await sg(['job.read'], { jobId: low });
  check(s5.found && s5.costShown === false && s5.suggestions.length === 0 && s5.withheld.length === 1 && !/\b(20%|60 points|80%)\b/.test(JSON.stringify(s5)), 'a member who may not see stock values gets no suggestions and is told why');
  check((await sg(FULL, { documentId: loose.id })).reason === 'not_tied_to_a_job', 'an invoice with no job has nothing to suggest');
  const evCount = async () => (await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first()).n;
  const before = await evCount();
  await sg(FULL, { jobId: low });
  check((await evCount()) === before, 'asking for suggestions records nothing');
  const sgv = capabilities.READS.find((q) => q.id === 'reports.margin_suggestions');
  check(!sgv.validate({}).ok && !sgv.validate({ jobId: 1, documentId: 2 }).ok && sgv.validate({ documentId: 5 }).ok, 'the request must name the job or the invoice, one of them');
  // ---- the morning note (reports.morning_note): the same rules, unprompted, over recently finished jobs and recent price rises; quiet when nothing qualifies
  const mn = (perms, params) => read('reports.morning_note', perms, params);
  await finished(mokoena, 'Morning pine', 100000, 2, 30, true, pine);   // a finished job that used a product whose price rose: its own rule must not repeat the business-wide price rise
  const n1 = await mn(FULL, { asOf: '2026-11-22' });
  check(n1.measure === 'morning_note' && n1.count === n1.items.length && n1.count >= 1 && n1.count <= 4 && n1.quiet === false && n1.items.every((x) => x.rule && x.text && x.evidence.length >= 1), `the note carries at most four items, each with its rule and evidence (${n1.count})`);
  check(n1.items.every((x) => x.rule === 'supplier_price_rose' || (x.jobId > 0 && x.text.includes(x.jobDescription) && x.text.includes(x.partyName))), 'a job item says which job and customer it is about, because it is read out of context');
  check(n1.items.filter((x) => x.rule === 'supplier_price_rose').every((x, i, a) => x.jobId === undefined && a.findIndex((y) => y.text === x.text) === i), 'a price rise is said once for the business, not once for each job');
  const order = ['below_own_average', 'labour_heavier_than_usual', 'supplier_price_rose', 'labour_not_logged', 'better_than_usual'];
  check(n1.items.every((x, i, a) => i === 0 || order.indexOf(a[i - 1].rule) <= order.indexOf(x.rule)), 'what matters most comes first');
  check(n1.items.filter((x) => x.rule === 'supplier_price_rose').length === 2 && n1.notes.some((t) => /more items were left out/.test(t)), 'recent supplier price rises are in the note, and the cap says how many items it left out');
  const nWide = await mn(FULL, { asOf: '2026-11-22' });
  check(JSON.stringify(nWide.items) === JSON.stringify(n1.items), 'asked twice the same day the note is the same');
  const nOld = await mn(FULL, { asOf: '2026-12-30' });
  check(nOld.quiet === true && nOld.count === 0 && nOld.items.length === 0 && nOld.lookedAt.jobs === 0, 'when no job finished lately and no price rose lately, the note is empty and says it is quiet');
  const nEarly = await mn(FULL, { asOf: '2026-11-10' });
  check(nEarly.lookedAt.jobs === 0, 'a job is not looked at before its invoice was issued');
  const nHid = await mn(['job.read'], { asOf: '2026-11-22' });
  check(nHid.quiet === true && nHid.items.length === 0 && nHid.withheld.length === 1 && !/\d+%/.test(JSON.stringify(nHid)), 'a member who may not see stock values gets nothing and is told why');
  const beforeN = await evCount();
  await mn(FULL, { asOf: '2026-11-22' });
  check((await evCount()) === beforeN, 'the morning note records nothing');
  const mnv = capabilities.READS.find((q) => q.id === 'reports.morning_note');
  check(mnv.validate({}).ok && mnv.validate({ asOf: '2026-11-22' }).ok && !mnv.validate({ asOf: 'soon' }).ok && !mnv.validate({ jobId: 1 }).ok, 'the request is checked: only a real date, nothing else');
});

if (require.main === module) kit.standalone(module.exports);
