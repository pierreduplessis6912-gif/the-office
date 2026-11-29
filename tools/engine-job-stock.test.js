// STOCK TIED TO A JOB BY ITS RECORD (branch engine-phase1). An issue or a hold can name the job's record (jobId) and not only a typed name; the job then reads the stock it took (cost at the average at that moment) and the stock held for it.
// Pinned: a job id that is not a job is refused; an issue "for a job" names one (id or name) and only a job issue may name one; stock tied by id shows as tied "job", older stock that only named the job shows as tied "name", and another job
// with the same typed name does NOT take stock that was tied to a different job's id; a reversed issue stops counting; held stock shows what is still held; the ledger row carries the job id; a member who may not see money sees no cost.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine job stock', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities } = eng;
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const w = kit.makeWorld(); w.configure({ currency: 'ZAR' });
  const cust = (await facts.recordParty(w.env, { kind: 'person', name: 'Dlamini', roles: ['customer'] }, CTX)).id;
  const jobA = (await facts.createJob(w.env, { partyId: cust, description: 'Lounge floor', reference: 'Lounge' }, CTX)).jobId;
  const jobB = (await facts.createJob(w.env, { partyId: cust, description: 'Patio', reference: 'Lounge' }, CTX)).jobId;   // the SAME typed name on purpose
  const item = (await facts.createItem(w.env, { sku: 'VP-4', name: 'Vinyl plank', unit: 'm2' }, CTX)).itemId;
  const wh = (await facts.createLocation(w.env, { name: 'Warehouse', kind: 'warehouse' }, CTX)).locationId;
  await facts.receiveStock(w.env, { itemId: item, locationId: wh, quantityMilli: 100000, receivedOn: '2026-11-01', unitCostMinor: 28000 }, CTX);
  const jobs = async (caps) => (await capabilities.READS.find((q) => q.id === 'jobs.find').run(w.env, { caps: caps || ['job.read', 'stock.read', 'ledger.read'], perms: new Set(['stock.value']) }, { status: 'any', asOf: '2026-11-17' })).jobs;
  const stockOf = async (id) => (await jobs()).find((j) => j.id === id).stock;

  check(await codeOf(() => facts.issueStock(w.env, { itemId: item, locationId: wh, quantityMilli: 1000, issuedOn: '2026-11-10', reason: 'job', jobId: 999 }, CTX)) === 'not_found', 'an issue naming a job that does not exist is refused');
  check(await codeOf(() => facts.reserveStock(w.env, { itemId: item, quantityMilli: 1000, reservedOn: '2026-11-10', jobId: 999 }, CTX)) === 'not_found', 'a hold naming a job that does not exist is refused');
  const chk = eng.stock.checkIssueInput;
  check(!chk({ itemId: 1, locationId: 1, quantityMilli: 1000, issuedOn: '2026-11-10', reason: 'job' }).ok, 'an issue for a job that names no job is refused');
  check(!chk({ itemId: 1, locationId: 1, quantityMilli: 1000, issuedOn: '2026-11-10', reason: 'sale', jobId: 1 }).ok, 'only an issue whose reason is job may name a job');
  check(chk({ itemId: 1, locationId: 1, quantityMilli: 1000, issuedOn: '2026-11-10', reason: 'job', jobId: 1 }).ok, 'an issue for a job may name it by record number alone');

  const held = await facts.reserveStock(w.env, { itemId: item, quantityMilli: 40000, reservedOn: '2026-11-10', jobId: jobA }, CTX);
  const a1 = await facts.issueStock(w.env, { itemId: item, locationId: wh, quantityMilli: 10000, issuedOn: '2026-11-12', reason: 'job', jobId: jobA, reservationId: held.reservationId }, CTX);
  await facts.issueStock(w.env, { itemId: item, locationId: wh, quantityMilli: 5000, issuedOn: '2026-11-13', reason: 'job', jobRef: 'Lounge' }, CTX);   // older style: only a typed name
  const b1 = await facts.issueStock(w.env, { itemId: item, locationId: wh, quantityMilli: 3000, issuedOn: '2026-11-14', reason: 'job', jobId: jobB }, CTX);

  const a = await stockOf(jobA), b = await stockOf(jobB);
  const tiedA = a.issued.map((r) => `${r.tied}:${r.quantityMilli}`).join(','), tiedB = b.issued.map((r) => `${r.tied}:${r.quantityMilli}`).join(',');
  check(tiedA === 'job:10000,name:5000', `job A shows what was tied to it by id (10) and what only named it (5): ${tiedA}`);
  check(tiedB === 'name:5000,job:3000' || tiedB === 'job:3000,name:5000', `job B (the same typed name) shows its own id-tied stock and the name-only stock, but NOT job A's id-tied stock: ${tiedB}`);
  check(a.costMinor === 10 * 28000 + 5 * 28000 && b.costMinor === 5 * 28000 + 3 * 28000, `the cost of what a job took is the sum at the average cost of each issue (${a.costMinor}, ${b.costMinor})`);
  check(a.held.length === 1 && a.held[0].tied === 'job' && a.held[0].remainingMilli === 30000 && b.held.length === 0, `job A still has 30 held (40 held, 10 drawn); job B has none held (${JSON.stringify(a.held)})`);

  const ledger = (await capabilities.READS.find((q) => q.id === 'stock.ledger').run(w.env, { caps: ['stock.read'], perms: new Set(['stock.value']) }, { itemId: item })).moves;
  const row = ledger.find((m) => m.id === a1.moveId);
  check(row && row.jobId === jobA && row.jobRef === 'Lounge', `the ledger row of a job issue carries the job's record number and the name it goes by (${row && row.jobId}, ${row && row.jobRef})`);

  await facts.reverseStockMove(w.env, { moveId: b1.moveId, reason: 'issued to the wrong job', reversedOn: '2026-11-15' }, CTX);
  const b2 = await stockOf(jobB);
  check(b2.issued.every((r) => r.moveId !== b1.moveId) && b2.costMinor === 5 * 28000, `a reversed issue stops counting for the job (${b2.costMinor})`);

  const blind = (await capabilities.READS.find((q) => q.id === 'jobs.find').run(w.env, { caps: ['job.read'], perms: new Set() }, { status: 'any', asOf: '2026-11-17' })).jobs.find((j) => j.id === jobA).stock;
  check(blind.costMinor === null && blind.issued.every((r) => r.valueMinor === null) && blind.issued.length === 2, 'a member who may not see money sees what was issued but no cost');
});

if (require.main === module) kit.standalone(module.exports);
