// BEST CUSTOMERS (worker/src/engine/measures.ts customerSales, reports.customer_sales, docs/decisions/questions-layer.md, block 5). Pinned: what each customer was invoiced in a period (VAT included), invoices still in force
// and issued inside the period only, biggest first; beside it what is paid and owing; each row names its invoices; shares and the total are worked out from the same rows; the default period is this year so far; it is limited
// to the top N and says when there are more; it needs the money permission; it moves nothing.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine best customers', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity } = eng;
  const auth = kit.bundle('auth.ts', 'authsales');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  await facts.setBusinessProfile(w.env, { legalName: 'Test (Pty) Ltd', address: '5 Industrial Road', vatRegistered: true, vatNumber: '4123456789' }, CTX);
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const sales = { email: 'sales@example.com', caps: auth.ROLE_CAPABILITIES.sales };
  const best = async (p = {}, who = owner) => operations.invokeRead(w.env, who, 'reports.customer_sales', p.from !== undefined ? p : { asOf: '2026-11-17', ...p });
  const lines = (price) => [{ description: 'Floor', quantityMilli: 1000, unit: 'job', unitPriceMinor: price, taxBp: 1500 }];
  const party = async (name) => (await facts.recordParty(w.env, { kind: 'organisation', name, roles: ['customer'] }, CTX)).id;
  const inv = (partyId, issuedOn, price) => facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId, currency: 'ZAR', issuedOn, lines: lines(price) }, CTX);

  check((await best()).result.rows.length === 0 && (await best()).result.totalMinor === 0, 'a business that has invoiced nobody has no best customers');

  const dube = await party('Dube Flooring'), mok = await party('Mokoena Properties'), zulu = await party('Zulu Blinds'), quiet = await party('Quiet Customer');
  const d1 = await inv(dube, '2026-03-01', 200000), d2 = await inv(dube, '2026-10-01', 100000);       // gross 230000 + 115000 = 345000
  const m1 = await inv(mok, '2026-05-01', 400000);                                                   // 460000
  const z1 = await inv(zulu, '2026-06-01', 50000);                                                   // 57500
  const old = await inv(zulu, '2025-12-31', 900000);                                                 // last year: not in this year so far
  await facts.recordDocument(w.env, { kind: 'quotation', direction: 'sell', partyId: quiet, currency: 'ZAR', issuedOn: '2026-05-05', lines: lines(777700) }, CTX);   // a quotation is not an invoice
  await facts.recordPayment(w.env, { direction: 'in', partyId: dube, amountMinor: 230000, currency: 'ZAR', occurredOn: '2026-03-20', allocations: [{ documentId: d1.id, amountMinor: 230000 }] }, CTX);

  let r = (await best()).result;
  check(r.from === '2026-01-01' && r.to === '2026-11-17' && r.customerCount === 3, 'by default it is this year so far, and only customers invoiced in it are counted');
  check(r.rows.map((x) => x.partyName).join() === 'Mokoena Properties,Dube Flooring,Zulu Blinds', 'the biggest customer is first');
  const dubeRow = r.rows.find((x) => x.partyId === dube);
  check(dubeRow.invoicedMinor === 345000 && dubeRow.paidMinor === 230000 && dubeRow.owingMinor === 115000 && dubeRow.invoiceCount === 2, 'a customer\'s figure is the VAT-included total of their invoices in the period, with what is paid and owing');
  check(r.totalMinor === 460000 + 345000 + 57500 && r.rows.reduce((t, x) => t + x.sharePercent, 0) >= 99 && r.rows.reduce((t, x) => t + x.sharePercent, 0) <= 101 && r.rows[0].sharePercent === 53, 'the total adds up the rows, and each share is of that total');
  check(!r.rows.some((x) => x.partyId === quiet) && !JSON.stringify(r).includes('777700') && !JSON.stringify(r).includes('900000') && !JSON.stringify(r).includes('1035000'), 'a quotation, and an invoice from before the period, are not in it');

  // traceable: every row's invoices add up to its figure, and each one is the real document
  let ok = true;
  for (const row of r.rows) {
    let s = 0;
    for (const i of row.invoices) { const rec = await operations.invokeRead(w.env, owner, 'records.get', i.ref); if (rec.status !== 'ok') ok = false; s += i.grossMinor; }
    if (s !== row.invoicedMinor || row.invoices.length !== row.invoiceCount) ok = false;
  }
  check(ok, 'every row names its invoices, each opens, and they add up to the row\'s figure');
  check(r.rows.find((x) => x.partyId === dube).invoices.some((i) => i.ref.id === d1.id && i.outstandingMinor === 0) && r.rows.find((x) => x.partyId === zulu).invoices.every((i) => i.ref.id !== old.id), 'a settled invoice shows nothing outstanding, and last year\'s is not listed');

  // periods, limits, refusals
  const spring = (await best({ from: '2026-09-01', to: '2026-11-30' })).result;
  check(spring.rows.length === 1 && spring.rows[0].partyId === dube && spring.totalMinor === 115000, 'a chosen period counts only invoices issued inside it, edges included');
  const last = (await best({ from: '2025-01-01', to: '2025-12-31' })).result;
  check(last.rows.length === 1 && last.rows[0].partyId === zulu && last.totalMinor === 1035000, 'last year can be asked for (VAT included)');
  const top = (await best({ limit: 1 })).result;
  check(top.rows.length === 1 && top.truncated === true && top.customerCount === 3 && top.totalMinor === r.totalMinor, 'a limit shows only the top rows, says there are more, and keeps the real total');
  check((await best({ from: '2026-01-01' })).status !== 'ok' && (await best({ from: '2026-05-01', to: '2026-04-01' })).status !== 'ok' && (await best({ limit: 0 })).status !== 'ok' && (await best({ limit: 51 })).status !== 'ok' && (await best({ from: '2026-01-01', to: '2026-02-01', asOf: '2026-03-01' })).status !== 'ok' && (await best({ colour: 'red' })).status !== 'ok', 'half a period, a backwards one, a limit outside 1 to 50, both a period and asOf, or a field that is not one is refused');
  check((await best({}, sales)).status === 'refused', 'someone who may not read money cannot read the best customers');

  const before = await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first();
  await best(); await best({ limit: 1 });
  check((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first()).n === before.n && (await verifyIntegrity(w.env)).ok === true, 'asking records nothing and the integrity verifier stays clean');
});

if (require.main === module) kit.standalone(module.exports);
