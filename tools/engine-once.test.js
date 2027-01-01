// WORKED OUT ONCE, UNTIL SOMETHING CHANGES (worker/src/engine/once.ts, storage/do-d1.ts; docs/decisions/heavy-business.md). Pinned: nothing is ever shown that a write has overtaken, whoever wrote and whether it held; looked up alone and out of a list a thing gives the same answer; and the work no
// longer grows with the square of the business: twice the jobs is about twice the questions, not four times.
const kit = require('./engine-kit.js');

module.exports = kit.guard('worked out once', async ({ check }) => {
  const { once, oneOfMany, eventsAbout } = kit.bundle('engine/once.ts', 'once'), { DoD1Database, onlyReads } = kit.bundle('storage/do-d1.ts', 'once-db'), { DatabaseSync } = require('node:sqlite');
  const make = () => {
    const raw = new DatabaseSync(':memory:'), sql = { exec: (q, ...b) => { const s = raw.prepare(q), reads = /^\s*(select|with|pragma|values)\b/i.test(q) && !/insert/i.test(q) || /returning/i.test(q), rows = reads ? s.all(...b) : (s.run(...b), []); return { toArray: () => rows, rowsRead: 0, rowsWritten: 0 }; } };
    const tx = async (f) => { raw.exec('BEGIN'); try { const r = await f(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } };
    const db = new DoD1Database(sql, { transaction: tx, transactionSync: (f) => { raw.exec('BEGIN'); try { const r = f(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } } }); raw.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, n INTEGER)'); return { OFFICE_DB: db };
  };
  const env = make(), db = env.OFFICE_DB; let worked = 0;
  const sum = () => once(env, 'sum', async () => { worked++; return { n: Number((await db.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM t').first()).n), list: [1] }; });
  const add = (n) => db.prepare('INSERT INTO t (n) VALUES (?)').bind(n).run();
  await sum(); await sum(); check(worked === 1, 'the same question twice is worked out once');
  await add(5); check((await sum()).n === 5 && worked === 2, 'after a write it is worked out again');
  let seen = null; await db.transaction(async () => { await add(100); seen = (await sum()).n; throw new Error('undone'); }).catch(() => 0);
  check(seen === 105 && (await sum()).n === 5, `what a transaction saw is gone when it is undone (${seen}, ${(await sum()).n})`);
  await db.transaction(async () => { await add(1); }); check((await sum()).n === 6, 'and stands when it holds');
  let inBatch = null; await db.batch([db.prepare('INSERT INTO t (n) VALUES (50)'), db.prepare('INSERT INTO nowhere (n) VALUES (1)')]).catch(() => 0); inBatch = (await sum()).n; const v = db.version; await db.batch([db.prepare('SELECT 1 AS x')]).catch(() => 0);
  check(inBatch === 6 && db.version > v, 'a batch counts as a change whether or not it held');
  await db.prepare('WITH a AS (SELECT 7 AS n) INSERT INTO t (n) SELECT n FROM a').run(); check((await sum()).n === 13, 'a WITH that writes is a write');
  await db.exec('DELETE FROM t'); check((await sum()).n === 0, 'and so is everything else that is not a plain read');
  check(['SELECT 1', ' with a as (select 1) select * from a', 'PRAGMA table_info(t)', "SELECT replace(name, 'a', 'b') FROM t"].every(onlyReads) && ['INSERT INTO t VALUES (1)', 'CREATE TABLE x (a)', 'DROP TABLE t', 'PRAGMA foreign_keys = OFF', 'with a as (select 1) update t set n = 1', 'ALTER TABLE t ADD COLUMN z'].every((q) => !onlyReads(q)), 'reads and writes are told apart, and what is not known is a write');
  let tries = 0; const flaky = () => once(env, 'flaky', async () => { if (++tries === 1) throw new Error('no'); return tries; }); await flaky().catch(() => 0); check((await flaky().catch(() => 0)) === 2, 'a failure is not kept');
  const s = await sum(); let stopped = 0; for (const f of [() => { 'use strict'; s.n = 9; }, () => s.list.push(2)]) try { f(); } catch { stopped++; } check(stopped === 2 && (await sum()).n === 0, 'nobody can change what the next one reads');
  let slow; const early = once(env, 'slow', () => new Promise((r) => { slow = r; })); await add(3); slow('old'); await early; check((await once(env, 'slow', async () => 'new')) === 'new', 'an answer that was on its way when something changed is not kept');

  // a list and a single one
  for (let i = 1; i <= 40; i++) await add(i); const ask = { single: 0, all: 0 }, get = (id) => oneOfMany(env, 'row', id, async () => { ask.single++; return (await db.prepare('SELECT n FROM t WHERE id = ?').bind(id).first())?.n ?? null; }, async () => { ask.all++; return new Map((await db.prepare('SELECT id, n FROM t').all()).results.map((r) => [r.id, r.n])); }, null);
  const ids = (await db.prepare('SELECT id, n FROM t').all()).results; let right = 0; for (const r of [...ids, ...ids]) if (await get(r.id) === r.n) right++; check(right === ids.length * 2 && ask.all === 1 && ask.single <= 12 && (await get(99999)) === null, `a list being walked is one read of them all, each with its own answer, and what is not there is not there (${JSON.stringify(ask)})`);
  const plain = { OFFICE_DB: { prepare: () => null } }; let n = 0; await once(plain, 'x', async () => ++n); await once(plain, 'x', async () => ++n); check(n === 2 && (await oneOfMany(plain, 'x', 1, async () => 'one', async () => new Map(), null)) === 'one', 'a database that does not count its changes is asked every time, as before');

  // the real engine: the same answers one at a time and as a list, and work that grows with the business and not with its square
  const eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-once'), owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, CTX = { actorEmail: owner.email, contract: 'test', contractVersion: 1 };
  const business = async (count) => {
    const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); const today = eng.capabilities.businessToday(), who = (await facts.recordParty(w.env, { kind: 'person', name: 'Mrs Naidoo', roles: ['customer'] }, CTX)).id;
    for (let i = 0; i < count; i++) { const L = [{ description: 'Floor', quantityMilli: 1000, unit: 'm2', unitPriceMinor: 10000 + i, taxBp: 1500 }], id = (await facts.recordDocument(w.env, { kind: 'quotation', direction: 'sell', partyId: who, issuedOn: today, currency: 'ZAR', reference: null, lines: L }, CTX)).id; await facts.acceptQuotation(w.env, { quotationId: id }, CTX); await facts.createJob(w.env, { partyId: who, description: `Floor ${i}`, quotationId: id }, CTX); }
    const prepare = w.env.OFFICE_DB.prepare.bind(w.env.OFFICE_DB); let asked = 0; w.env.OFFICE_DB.prepare = (q) => { asked++; return prepare(q); };
    const counted = async (id, p) => { w.env.OFFICE_DB.changed(); asked = 0; const o = await eng.operations.invokeRead(w.env, owner, id, p); return { asked, result: o.result }; };
    return { w, attention: await counted('attention.find', {}), jobs: await counted('jobs.find', { status: 'any' }), alone: async (id) => (await counted('jobs.find', { id, status: 'any' })).result, order: (type) => eventsAbout(w.env, type, 'documentId', 1) };
  };
  const a = await business(20), b = await business(40);
  check(b.jobs.asked < a.jobs.asked * 2.2 && b.attention.asked < a.attention.asked * 2.2, `twice the business is at most twice the work (jobs ${a.jobs.asked} then ${b.jobs.asked}, what needs attention ${a.attention.asked} then ${b.attention.asked})`);
  const list = b.jobs.result.jobs; let same = 0; for (const j of list.slice(0, 5)) { const { orders, ...one } = (await b.alone(j.id)).jobs.find((x) => x.id === j.id);   // its orders are only looked up for one job
     if (JSON.stringify(one) === JSON.stringify(j)) same++; } check(list.length === 40 && same === 5 && new Set(list.map((j) => j.money.quotedMinor)).size === 40, `a job alone says what it says in the list (${list.length}, ${same})`);
});
if (require.main === module) kit.standalone(module.exports);
