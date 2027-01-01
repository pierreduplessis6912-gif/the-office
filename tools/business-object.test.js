// A business's Durable Object (worker/src/business-object.ts), architecture stage 1. It runs the application's real request pipeline over its own SQLite. Here it is run against a
// stand-in for the object's storage: the schema exists before anything is served, a second wake does not redo it, tables created later get their indexes, two businesses cannot see each
// other, and there is exactly one copy of the pipeline (the Worker's own).
const path = require('path'), fs = require('fs'), os = require('os'), esbuild = require('esbuild');
const { DatabaseSync } = require('node:sqlite');

// The object answers a request that names no business, or the wrong one, with a real Response; the permission tests swap in a bare stand-in, so the real one is used for the duration.
module.exports = async function runBusinessObjectTests(context) {
  const standIn = global.Response;
  if (global.__RealResponse) global.Response = global.__RealResponse;
  try { await businessObjectTests(context); } finally { global.Response = standIn; }
};

async function businessObjectTests({ check, srcDir }) {
  const bundle = (entry) => { const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bo-')), 'm.js'); esbuild.buildSync({ entryPoints: [path.join(srcDir, entry)], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' }); return require(out); };
  const bo = bundle('business-object.ts');
  const baseline = bundle('baseline-sql.ts');
  const stepsGen = bundle('schema-steps.ts');
  const baselineTables = [...baseline.BASELINE_SQL.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map((m) => m[1]);
  const { INDEXES } = bundle('indexes.ts');
  const plain = (r) => (r ? { ...r } : r);

  // a stand-in for what a Durable Object gives its code: ctx.storage.sql (one statement per exec), transactionSync, blockConcurrencyWhile and waitUntil
  const makeState = (db) => {
    const waited = []; let alarmAt = null, alarmSets = 0;
    const sql = { exec(query, ...binds) { const s = db.prepare(query); if (/^\s*(select|with|pragma|values)\b/i.test(query) || /\breturning\b/i.test(query)) { const rows = s.all(...binds).map(plain); return { toArray: () => rows, rowsRead: rows.length, rowsWritten: 0 }; } const r = s.run(...binds); return { toArray: () => [], rowsRead: 0, rowsWritten: Number(r.changes) }; } };
    const storage = { sql, transactionSync(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }, getAlarm: async () => alarmAt, setAlarm: async (t) => { alarmAt = t; alarmSets++; } };
    return { state: { storage, blockConcurrencyWhile: (fn) => fn(), waitUntil: (p) => waited.push(p) }, waited, alarm: () => alarmAt, alarmSets: () => alarmSets };
  };
  const tableNames = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
  const indexNames = (db) => new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((r) => r.name));
  const seen = [];
  const serve = async (request, env, ctx) => { seen.push({ env, ctx, tablesAtServeTime: env.__peek ? env.__peek() : null }); return { status: 200, ok: true, request }; };
  const Business = bo.makeBusinessObject(serve);

  // ---- first wake: the schema exists before anything is served --------------------------------------------------------------------------
  const dbA = new DatabaseSync(':memory:'); const A = makeState(dbA);
  const workerEnv = { ADMIN_KEY: 'k', AI: 'the-ai-binding', OFFICE_DB: 'the-workers-own-d1', SESSION_SECRET: 's' };
  const objA = new Business(A.state, { ...workerEnv, __peek: () => tableNames(dbA).length });
  const named = (id) => ({ url: 'https://x/health', method: 'GET', headers: new Headers(id ? { 'X-Business-Id': id } : {}) });
  const reply = await objA.fetch(named('alpha-co'));
  check(reply.status === 200 && seen.length === 1, 'the object serves a request through the application\'s pipeline function');
  check(seen[0].tablesAtServeTime >= 42, `the tables already exist when the first request is served (tables: ${seen[0].tablesAtServeTime})`);
  check(tableNames(dbA).filter((t) => !t.startsWith('sqlite_')).length >= 43 && baselineTables.every((n) => tableNames(dbA).includes(n)) && dbA.prepare("SELECT value FROM object_meta WHERE key = 'schema_version'").get().value === String(stepsGen.SCHEMA_STEPS[stepsGen.SCHEMA_STEPS.length - 1].version) && dbA.prepare('SELECT name FROM schema_steps ORDER BY version').all().map((r) => r.name).join() === stepsGen.SCHEMA_STEPS.map((s) => s.name).join(), 'a new object creates the 41 baseline tables (and its own two small bookkeeping tables, and whatever later steps add) and records every step it applied, in order');
  const idx = indexNames(dbA);
  check(idx.has('idx_customers_name') && idx.has('idx_job_scopes_customer') && idx.has('idx_tasks_open') && !idx.has('idx_po_customers_customer'), 'and the indexes for the tables that exist (an index for a table created later waits for it)');

  // ---- what the pipeline is handed ---------------------------------------------------------------------------------------------------------
  const env = seen[0].env;
  check(env.OFFICE_DB !== 'the-workers-own-d1' && typeof env.OFFICE_DB.prepare === 'function' && env.OFFICE_DB.constructor.name === 'DoStatement' === false, 'the pipeline gets THIS object\'s database in place of the Worker\'s');
  await env.OFFICE_DB.prepare("INSERT INTO customers (name) VALUES (?)").bind('Jenny Smith').run();
  check(dbA.prepare('SELECT COUNT(*) AS n FROM customers').get().n === 1 && (await env.OFFICE_DB.prepare('SELECT name FROM customers').first('name')) === 'Jenny Smith', 'a write through it lands in this object\'s own storage');
  check(env.ADMIN_KEY === 'k' && env.AI === 'the-ai-binding' && env.SESSION_SECRET === 's', 'every other binding and secret is passed through unchanged (the model, the notes store, the keys)');
  const marker = Promise.resolve(1); seen[0].ctx.waitUntil(marker);
  check(A.waited.includes(marker) && typeof seen[0].ctx.passThroughOnException === 'function', 'background work the pipeline starts (timing, the admin audit) is kept alive by the object');

  // ---- an object belongs to exactly one business ----------------------------------------------------------------------------------------------
  check(env.BUSINESS_ID === 'alpha-co', 'the pipeline is told which business it is serving (BUSINESS_ID), taken from the Worker\'s header and never from a client');
  const before = seen.length;
  const none = await objA.fetch(named(null)); const bad = await objA.fetch(named('NOT a valid id!'));
  check(none.status === 400 && bad.status === 400 && seen.length === before, 'a request that names no business, or an invalid one, is refused and never reaches the pipeline');
  check(dbA.prepare("SELECT value FROM object_meta WHERE key = 'business_id'").get().value === 'alpha-co', 'the first business an object is named for is remembered in its own storage');
  const wrong = await objA.fetch(named('beta-co'));
  check(wrong.status === 403 && (await wrong.json()).error === 'this object belongs to another business' && seen.length === before, 'a request naming ANY OTHER business is refused with a 403 and never reaches the pipeline (so a routing mistake in the Worker cannot make this object serve the wrong business)');
  check((await objA.fetch(named('alpha-co'))).status === 200 && seen.length === before + 1, 'and its own business is served as before');
  const woken = new Business(A.state, workerEnv);
  check((await woken.fetch(named('beta-co'))).status === 403 && (await woken.fetch(named('alpha-co'))).status === 200, 'a fresh wake over the same storage still remembers which business it is');

  // ---- an object's OWN identity: the runtime tells it the name it was addressed by, and a claim that does not match is refused BEFORE anything is bound -------------------------------------------------
  // The finding (Task 3 misroute test): an UNUSED object bound itself to whichever business named it first, before any authentication, so a router fault could permanently give it to the wrong business and lock the real one out.
  // The router always addresses an object as objectNameFor(business) = "business-<id>", so an object that knows its own name can refuse any other claim, bound or not.
  const boundTo = (db) => db.prepare("SELECT value FROM object_meta WHERE key = 'business_id'").get()?.value ?? null;
  const dbG = new DatabaseSync(':memory:'); const G = makeState(dbG); G.state.id = { name: 'business-gamma-co' };
  const objG = new Business(G.state, workerEnv);
  const seenBefore = seen.length;
  const mis = await objG.fetch(named('alpha-co'));
  check(mis.status === 403 && (await mis.json()).error === 'this object belongs to another business' && seen.length === seenBefore, 'IDENTITY: an UNUSED object whose runtime name is business-gamma-co refuses a claim for alpha-co with a 403, and the request never reaches the pipeline');
  check(boundTo(dbG) === null, 'IDENTITY: and the refused claim bound NOTHING: the object is still unowned (before the fix it became alpha-co\'s and locked out its real owner)');
  const own = await objG.fetch(named('gamma-co'));
  check(own.status === 200 && boundTo(dbG) === 'gamma-co' && seen[seen.length - 1].env.OBJECT_NAME === 'business-gamma-co', 'IDENTITY: its own business is then served and bound, and the pipeline is told the object\'s name (OBJECT_NAME, shown in the health report)');
  const wokenG = new Business(G.state, workerEnv);
  check((await wokenG.fetch(named('alpha-co'))).status === 403 && (await wokenG.fetch(named('gamma-co'))).status === 200, 'IDENTITY: a fresh wake over the same storage behaves the same');
  const dbH = new DatabaseSync(':memory:'); const H = makeState(dbH);   // a runtime that exposes no name, and every stand-in that gives none
  const objH = new Business(H.state, workerEnv);
  check((await objH.fetch(named('alpha-co'))).status === 200 && boundTo(dbH) === 'alpha-co' && (await objH.fetch(named('beta-co'))).status === 403 && seen[seen.length - 1].env.OBJECT_NAME === undefined, 'KNOWN LIMITATION (fail-open, deliberate): where the runtime exposes NO object name the object cannot know its identity and keeps the first-claim binding; whether the production runtime exposes it is decided by reading /admin/health (object.identityVisible) on a real object, NOT by this test');
  const dbI = new DatabaseSync(':memory:'); const I = makeState(dbI); I.state.id = { name: 42 };
  check((await new Business(I.state, workerEnv).fetch(named('alpha-co'))).status === 200 && boundTo(dbI) === 'alpha-co', 'KNOWN LIMITATION: a name that is not a string is treated as not exposed (fail-open), never as a mismatch, so an unexpected runtime shape cannot lock a business out');

  // ---- the STATES the stored identity can be in (Task: pin the exact refusal behaviour; the review of 2026-11-03) ---------------------------------------------------------------------------------------------------------
  // Each is what the code does TODAY. Where today's behaviour is fail-closed it is pinned as an invariant; where it is not what the ownership principle wants (only authenticated provisioning should create ownership), it is labelled OBSERVATION: recorded, not endorsed.
  const sjobs = (ranBy, backups) => ({ consolidate: async (e) => { ranBy.push(e.BUSINESS_ID); }, backup: async (e) => { backups.push(e.BUSINESS_ID); } });
  const woke = async (name, jobsRan, backupsRan, db = new DatabaseSync(':memory:'), st = null) => {
    const state = st || makeState(db); if (name && !st) state.state.id = { name };
    const Cls = bo.makeBusinessObject(serve, sjobs(jobsRan, backupsRan)); const obj = new Cls(state.state, { ...workerEnv, BACKUPS: {} }); await obj.ready;
    return { db, state, Cls, obj, again: async () => { const o = new Cls(state.state, { ...workerEnv, BACKUPS: {} }); await o.ready; return o; } };
  };
  const bindingOf = (db) => db.prepare("SELECT value FROM object_meta WHERE key = 'business_id'").get()?.value ?? null;
  const unseen = () => seen.length;

  // MISSING: the row is gone from an object that holds a business
  { const ran = [], bk = []; const x = await woke(null, ran, bk); await x.obj.fetch(named('alpha-co')); x.db.exec("DELETE FROM object_meta WHERE key = 'business_id'");
    const o2 = await x.again(), r = await o2.fetch(named('beta-co'));
    check(r.status === 200 && bindingOf(x.db) === 'beta-co', 'OBSERVATION (recorded, NOT endorsed: only authenticated provisioning should create ownership): with no runtime name, an object whose binding row is gone is re-bound by the NEXT valid claim, whichever business that is (here alpha-co\'s object became beta-co\'s)'); }
  { const ran = [], bk = []; const x = await woke('business-alpha-co', ran, bk); await x.obj.fetch(named('alpha-co')); x.db.exec("DELETE FROM object_meta WHERE key = 'business_id'");
    const o2 = await x.again(), wrong = await o2.fetch(named('beta-co')), right = await o2.fetch(named('alpha-co'));
    check(wrong.status === 403 && right.status === 200 && bindingOf(x.db) === 'alpha-co', 'MISSING binding WITH a runtime name: a claim for another business is refused, and the object can only be re-bound to the business its own name says: the name constrains re-binding'); }

  // MALFORMED: a stored value that is not a business id (never validated on the way in, so it fails CLOSED: nobody is served and nothing is rewritten)
  for (const bad of ['', 'NOT A BUSINESS', 'Alpha-Co', ' alpha-co', 'a']) {
    const ran = [], bk = []; const x = await woke(null, ran, bk); await x.obj.ready;
    x.db.prepare("INSERT INTO object_meta (key, value) VALUES ('business_id', ?)").run(bad);
    const o2 = await x.again(), before = unseen(), r1 = await o2.fetch(named('alpha-co')), r2 = await o2.fetch(named('beta-co'));
    check(r1.status === 403 && r2.status === 403 && unseen() === before && bindingOf(x.db) === bad, `MALFORMED stored binding ${JSON.stringify(bad)}: EVERY valid claim is refused 403, nothing reaches the pipeline, and the row is left exactly as it was (fail-closed, not repaired)`);
    await o2.alarm();
    const skipped = x.db.prepare("SELECT value FROM object_meta WHERE key = 'backup_skipped'").get()?.value || '';
    check(ran.length === 0 && bk.length === 0 && /does not know its business/.test(skipped) && x.state.alarmSets() >= 1, `MALFORMED stored binding ${JSON.stringify(bad)}: the alarm runs NO job and NO backup, records WHY (the object does not know its business's name), and still arms the next alarm`);
  }

  // MISMATCHED: a stored binding that disagrees with the runtime name
  { const ran = [], bk = []; const x = await woke(null, ran, bk); await x.obj.fetch(named('alpha-co'));   // bound to alpha-co with no name known
    const named2 = makeState(x.db); named2.state.id = { name: 'business-beta-co' };               // the same storage, now woken under a name that does not match the binding
    const o2 = await woke('business-beta-co', ran, bk, x.db, named2).then((y) => y.obj);
    const a = await o2.fetch(named('alpha-co')), b = await o2.fetch(named('beta-co'));
    check(a.status === 403 && b.status === 403 && bindingOf(x.db) === 'alpha-co', 'MISMATCHED (bound to alpha-co, runtime name business-beta-co): a claim for alpha-co is refused by the NAME check, a claim for beta-co by the BINDING check, and the binding is untouched: the object serves nobody');
    const blind = await woke(null, ran, bk, x.db, makeState(x.db)); const c = await blind.obj.fetch(named('alpha-co'));
    check(c.status === 200 && bindingOf(x.db) === 'alpha-co', 'MISMATCHED, but the runtime exposes no name: the stored binding is the only authority and the object serves alpha-co (the name witness is absent, so there is nothing to disagree with)');
    ran.length = 0; await o2.alarm();
    check(ran.length === 1 && ran[0] === 'alpha-co', 'OBSERVATION (recorded, NOT endorsed): the hourly alarm checks only the STORED binding, never the runtime name, so an object whose name disagrees with its binding still runs its job for the stored business'); }

  // ---- a second wake ---------------------------------------------------------------------------------------------------------------------------
  const again = await bo.ensureObjectSchema(objA.db, workerEnv);
  check(again.appliedBaseline === false && again.indexes.created.length === 0 && dbA.prepare('SELECT COUNT(*) AS n FROM customers').get().n === 1, 'a second wake does not redo the baseline, creates no index twice, and keeps the data');
  dbA.exec('CREATE TABLE purchase_order_customers (purchase_order_id INTEGER, customer_id INTEGER, created_at TEXT)');
  const objA2 = new Business(A.state, workerEnv);
  await objA2.ready;
  check(indexNames(dbA).has('idx_po_customers_customer'), 'a table created on first use since the last wake gets its index on the next wake');

  // ---- two businesses -----------------------------------------------------------------------------------------------------------------------------
  const dbB = new DatabaseSync(':memory:'); const B = makeState(dbB);
  const objB = new Business(B.state, workerEnv);
  await objB.fetch(named('beta-co'));
  check(dbB.prepare('SELECT COUNT(*) AS n FROM customers').get().n === 0 && dbA.prepare('SELECT COUNT(*) AS n FROM customers').get().n === 1, 'two businesses are two separate databases: one cannot see the other\'s customer');

  // ---- the hourly job, inside the business's own object ---------------------------------------------------------------------------------------------------------------
  const ran = [];
  const upserts = [];
  const jobEnv = { ...workerEnv, MEMORY: { upsert: async (vs) => { upserts.push(...vs); return { mutationId: 'm1' }; } }, CUSTOMER_NOTES: { put: async () => {} } };
  const BusinessJ = bo.makeBusinessObject(serve, { consolidate: async (e) => { ran.push(e); await e.MEMORY.upsert([{ id: 'pmf-1', values: [1], metadata: {} }]); } });
  const dbJ = new DatabaseSync(':memory:'); const J = makeState(dbJ);
  const objJ = new BusinessJ(J.state, jobEnv);
  check(J.alarm() === null && J.alarmSets() === 0, 'an object nobody has used arms no alarm (nothing runs for a business that has no activity)');
  const t0 = Date.now(); await objJ.fetch(named('alpha-co')); await objJ.fetch(named('alpha-co')); await objJ.fetch(named('alpha-co'));
  check(J.alarmSets() === 1 && J.alarm() >= t0 + 60_000 && J.alarm() <= Date.now() + bo.jitterMs('alpha-co') + 61_000, 'once it is used and named, the object arms its OWN hourly alarm exactly once (not on every request), spread by its name');
  check(bo.jitterMs('alpha-co') === bo.jitterMs('alpha-co') && new Set(['a1', 'b2', 'zulu-co', 'alpha-co', 'beta-co', 'x9z'].map(bo.jitterMs)).size >= 4 && ['a1', 'zulu-co'].every((id) => bo.jitterMs(id) >= 0 && bo.jitterMs(id) < 3_000_000), 'the spread is deterministic per business and different between businesses (a thousand businesses do not wake in the same minute)');
  await objJ.alarm();
  check(ran.length === 1 && ran[0].BUSINESS_ID === 'alpha-co' && ran[0].OFFICE_DB.constructor.name !== 'String' && typeof ran[0].OFFICE_DB.prepare === 'function' && ran[0].OFFICE_DB !== workerEnv.OFFICE_DB, 'when the alarm fires the application\'s job runs with THIS business\'s database and its name');
  check(upserts.length === 1 && upserts[0].id === bundle('scoped-bindings.ts').vectorPrefix('alpha-co') + 'pmf-1' && upserts[0].namespace === 'alpha-co', 'and its memory writes are confined to the business (prefixed id, its own namespace): the job cannot touch another business\'s memories');
  check(J.alarmSets() === 2 && J.alarm() >= Date.now() + 3_599_000, 'afterwards the next hourly alarm is armed');
  const failing = bo.makeBusinessObject(serve, { consolidate: async () => { throw new Error('embedding failed'); } });
  const dbF = new DatabaseSync(':memory:'); const F = makeState(dbF); const objF = new failing(F.state, jobEnv);
  await objF.fetch(named('beta-co')); const alarmsBefore = F.alarmSets();
  const quiet = console.error; const logged = []; console.error = (m) => logged.push(m);
  try { await objF.alarm(); } finally { console.error = quiet; }
  check(F.alarmSets() === alarmsBefore + 1 && logged.length === 1 && /embedding failed/.test(logged[0]), 'if the job FAILS, the failure is logged and the next alarm is still armed (one bad hour cannot stop a business\'s memories for good, nor retry in a tight loop)');
  const dbU = new DatabaseSync(':memory:'); const U = makeState(dbU); const unnamed = new BusinessJ(U.state, jobEnv); const before2 = ran.length;
  await unnamed.alarm();
  check(ran.length === before2, 'an alarm in an object that was never named runs nothing');
  check(/async scheduled\([^)]*\)[^{]*\{\s*(\/\/[^\n]*\n\s*)*if \(env\.BUSINESS_MODE === "object"\) return;\s*ctx\.waitUntil\(runConsolidation\(env\)/.test(fs.readFileSync(path.join(srcDir, 'index.ts'), 'utf8')), 'the Worker\'s own hourly cron does nothing in object mode (each business\'s object runs its own), and runs exactly as before without objects');
  check(/makeBusinessObject\(serveRequest, \{ consolidate: runConsolidation, backup: \(env\) => takeSnapshot\(env\), watch: \(env\) => watch\(env\) \}\)/.test(fs.readFileSync(path.join(srcDir, 'index.ts'), 'utf8')), 'the entry module hands the object the application\'s own consolidation (the one the Worker\'s cron runs today)');

  // ---- the daily backup, run from the hourly alarm; and the restore lock ----------------------------------------------------------------------------------------------------------------
  const orderBk = [], backupEnvsBk = [];
  const BusinessBBk = bo.makeBusinessObject(serve, { consolidate: async () => { orderBk.push('consolidate'); }, backup: async (e) => { orderBk.push('backup'); backupEnvsBk.push(e); } });
  const bucketEnvBk = { ...jobEnv, BACKUPS: { marker: 'the-backup-bucket' } };
  const dbBBk = new DatabaseSync(':memory:'); const BsBk = makeState(dbBBk); const objBBk = new BusinessBBk(BsBk.state, bucketEnvBk);
  const bmetaBk = (k) => dbBBk.prepare('SELECT value FROM object_meta WHERE key = ?').get(k)?.value ?? null;
  await objBBk.fetch(named('alpha-co')); await objBBk.alarm();
  check(orderBk.join() === 'consolidate,backup' && backupEnvsBk[0].BUSINESS_ID === 'alpha-co' && backupEnvsBk[0].BACKUPS.marker === 'the-backup-bucket' && backupEnvsBk[0].OFFICE_DB !== workerEnv.OFFICE_DB, 'the first hourly alarm runs the hourly job and then the DAILY BACKUP, with this business\'s own database and the backup bucket');
  check(bmetaBk('last_backup_ok') === '1' && bmetaBk('last_backup_error') === '' && Number.isFinite(Date.parse(bmetaBk('last_backup_success_at'))), 'its success is recorded in the object, so it can be asked and an alert can see it');
  await objBBk.alarm();
  check(orderBk.join() === 'consolidate,backup,consolidate', 'the next hour it does NOT back up again (a backup is due only after about 20 hours)');
  dbBBk.prepare("UPDATE object_meta SET value = ? WHERE key = 'last_backup_success_at'").run(new Date(Date.now() - 21 * 3_600_000).toISOString());
  await objBBk.alarm();
  check(orderBk.join() === 'consolidate,backup,consolidate,consolidate,backup', 'and once 21 hours have passed it is due again');
  // THE RESTART. A deploy restarts every object, and the hourly alarm can fire before any member has made a request. The job always found the business's name from the object's OWN record; the backup used only the name held in
  // memory, so it was SKIPPED after every restart until someone happened to use the app (found 2026-10-14: production had ONE snapshot, 24.7 hours old, and no attempt since; every test named the business with a request first).
  const orderRs = [];
  const BusinessRs = bo.makeBusinessObject(serve, { consolidate: async () => { orderRs.push('consolidate'); }, backup: async (e) => { orderRs.push('backup:' + e.BUSINESS_ID); } });
  const dbRs = new DatabaseSync(':memory:'); const Rs = makeState(dbRs);
  const objRs1 = new BusinessRs(Rs.state, bucketEnvBk);
  await objRs1.fetch(named('alpha-co'));                 // the business is named once, and the object records that about itself
  const objRs2 = new BusinessRs(Rs.state, bucketEnvBk);  // the object RESTARTS: a new instance over the same storage, nothing in memory
  await objRs2.alarm();                                  // and the hourly alarm fires before anyone has made a request
  check(orderRs.join() === 'consolidate,backup:alpha-co', `an object that has just restarted still takes its daily backup when the alarm fires first (it ran: ${orderRs.join() || 'nothing'})`);
  check((dbRs.prepare("SELECT value FROM object_meta WHERE key = 'last_backup_ok'").get()?.value) === '1' && (dbRs.prepare("SELECT value FROM object_meta WHERE key = 'backup_skipped'").get()?.value ?? '') === '', 'and records it as done, with nothing marked as skipped');
  // a backup that CANNOT run is never silent: the reason is recorded where the health report can show it
  const orderNb = [];
  const BusinessNb = bo.makeBusinessObject(serve, { consolidate: async () => {}, backup: async () => { orderNb.push('backup'); } });
  const dbNb = new DatabaseSync(':memory:'); const Nb = makeState(dbNb); const objNb = new BusinessNb(Nb.state, jobEnv);
  await objNb.fetch(named('alpha-co')); await objNb.alarm();
  const skippedNb = JSON.parse(dbNb.prepare("SELECT value FROM object_meta WHERE key = 'backup_skipped'").get()?.value || 'null');
  check(orderNb.length === 0 && skippedNb && /no backup bucket is bound/.test(skippedNb.reason) && Number.isFinite(Date.parse(skippedNb.at)), 'a backup that cannot run (no backup bucket bound) is RECORDED as skipped with the reason and the time, never silent');
  const objNb2 = new BusinessNb(Nb.state, bucketEnvBk);   // the same object, now given its bucket: it backs up and the mark clears
  await objNb2.alarm();
  check(orderNb.join() === 'backup' && (dbNb.prepare("SELECT value FROM object_meta WHERE key = 'backup_skipped'").get()?.value ?? '') === '', 'once the bucket is there the backup runs and the "skipped" mark is cleared');
  // a failing backup
  const failOrderBk = [];
  const BusinessCBk = bo.makeBusinessObject(serve, { consolidate: async () => { failOrderBk.push('consolidate'); }, backup: async () => { failOrderBk.push('backup'); throw new Error('the backup bucket is unreachable'); } });
  const dbCBk = new DatabaseSync(':memory:'); const CsBk = makeState(dbCBk); const objCBk = new BusinessCBk(CsBk.state, bucketEnvBk);
  await objCBk.fetch(named('beta-co')); const setsBeforeBk = CsBk.alarmSets();
  const quiet2Bk = console.error; const logged2Bk = []; console.error = (m) => logged2Bk.push(m);
  try { await objCBk.alarm(); await objCBk.alarm(); } finally { console.error = quiet2Bk; }
  const cmetaBk = (k) => dbCBk.prepare('SELECT value FROM object_meta WHERE key = ?').get(k)?.value ?? null;
  check(failOrderBk.join() === 'consolidate,backup,consolidate,backup' && cmetaBk('last_backup_ok') === '0' && /unreachable/.test(cmetaBk('last_backup_error')) && cmetaBk('last_backup_success_at') === null, 'a FAILED backup is recorded (that it failed, why, and that there has been no success) and is tried again the next hour');
  check(CsBk.alarmSets() === setsBeforeBk + 2 && logged2Bk.length === 2 && /daily backup failed/.test(logged2Bk[0]), 'a failed backup is logged, and the next alarm is still armed');
  // WORK THAT IS CUT OFF (too much memory or time) never reaches the lines after it: the next hour must already be armed, and the copy that was cut off is written down
  {
    const db = new DatabaseSync(':memory:'), S = makeState(db); let cut = true; const watched = [], armed = [];
    const Cut = bo.makeBusinessObject(serve, { consolidate: async () => { armed.push(S.alarm()); }, backup: async () => { armed.push(S.alarm()); if (cut) await new Promise(() => {}); }, watch: async (e) => { watched.push(e.BUSINESS_ID); } });
    const first = new Cut(S.state, bucketEnvBk); await first.fetch(named('alpha-co')); const from = Date.now();
    await Promise.race([first.alarm(), new Promise((r) => setTimeout(r, 30))]);
    const m = (k) => db.prepare('SELECT value FROM object_meta WHERE key = ?').get(k)?.value ?? null;
    check(armed.length === 2 && armed.every((t) => t >= from + 3_599_000), 'the next hour is armed before any work begins');
    check(watched.length === 0 && m('last_backup_ok') === null && m('backup_started_at') !== '', 'a copy that was cut off leaves only the time it began');
    cut = false; const again = new Cut(S.state, bucketEnvBk); let seen = null; const b = S.state.storage; void b;
    await again.alarm(); seen = m('last_backup_ok');
    check(seen === '1' && m('backup_started_at') === '' && watched.join() === 'alpha-co', 'the next hour takes it again, and then the business looks after itself, by its own name');
  }
  const order2Bk = [];
  const BusinessDBk = bo.makeBusinessObject(serve, { consolidate: async () => { throw new Error('embedding failed'); }, backup: async () => { order2Bk.push('backup'); } });
  const dbDBk = new DatabaseSync(':memory:'); const DsBk = makeState(dbDBk); const objDBk = new BusinessDBk(DsBk.state, bucketEnvBk);
  await objDBk.fetch(named('gamma-co'));
  const quiet3Bk = console.error; console.error = () => {};
  try { await objDBk.alarm(); } finally { console.error = quiet3Bk; }
  check(order2Bk.join() === 'backup', 'a failing hourly job does NOT stop the daily backup (they cannot stop each other)');
  const order3Bk = [];
  const BusinessEBk = bo.makeBusinessObject(serve, { consolidate: async () => {}, backup: async () => { order3Bk.push('backup'); } });
  const dbEBk = new DatabaseSync(':memory:'); const EsBk = makeState(dbEBk); const objEBk = new BusinessEBk(EsBk.state, jobEnv);
  await objEBk.fetch(named('delta-co')); await objEBk.alarm();
  check(order3Bk.length === 0, 'with no backup bucket configured, no backup is attempted');
  // the restore lock
  dbBBk.prepare("INSERT INTO object_meta (key, value) VALUES ('restoring', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
  const adminReqBk = { url: 'https://x/admin/backup/status', method: 'GET', headers: new Headers({ 'X-Business-Id': 'alpha-co' }) };
  const seenBeforeLockBk = seen.length;
  const lockedBk = await objBBk.fetch(named('alpha-co')), lockedBodyBk = await lockedBk.json(), servedBeforeBk = seen.length;
  const adminGotBk = await objBBk.fetch(adminReqBk);
  check(lockedBk.status === 503 && lockedBk.headers.get('Retry-After') === '60' && lockedBodyBk.restoring === true && /being restored/.test(lockedBodyBk.error) && servedBeforeBk === seenBeforeLockBk, 'while a restore is running everyone but an administrator is turned away with a clear 503, and the request never reaches the application');
  check(adminGotBk.status === 200 && seen.length === servedBeforeBk + 1, 'an administrator is NOT lockedBk out (the restore itself, and unlock, are admin calls)');
  dbBBk.prepare("UPDATE object_meta SET value = '0' WHERE key = 'restoring'").run();
  check((await objBBk.fetch(named('alpha-co'))).status === 200, 'and once the restore finishes the business is served again');

  // ---- the hourly job's outcome is RECORDED in the object, so a job that fails or stops is visible ------------------------------------------------------------------------------------
  const BusinessHl = bo.makeBusinessObject(serve, { consolidate: async () => { await new Promise((r) => setTimeout(r, 5)); } });
  const dbHl = new DatabaseSync(':memory:'); const Hls = makeState(dbHl); const objHl = new BusinessHl(Hls.state, jobEnv);
  const hmeta = (k) => dbHl.prepare('SELECT value FROM object_meta WHERE key = ?').get(k)?.value ?? null;
  await objHl.fetch(named('alpha-co'));
  check(Date.parse(hmeta('next_alarm_at')) > Date.now() && hmeta('last_job_at') === null, 'when the object first arms its alarm it records WHEN it will run, and nothing has run yet');
  await objHl.alarm();
  check(hmeta('last_job_ok') === '1' && hmeta('last_job_error') === '' && Date.now() - Date.parse(hmeta('last_job_at')) < 5000 && Number(hmeta('last_job_ms')) >= 0, 'a successful hourly job records when it ran, that it succeeded, and how long it took');
  check(Date.parse(hmeta('next_alarm_at')) - Date.now() > 3_590_000 && Date.parse(hmeta('next_alarm_at')) - Date.now() <= 3_600_000, 'and when the next run is (an hour away)');
  const BusinessHf = bo.makeBusinessObject(serve, { consolidate: async () => { throw new Error('embedding failed: the model is unreachable'); } });
  const dbHf = new DatabaseSync(':memory:'); const Hfs = makeState(dbHf); const objHf = new BusinessHf(Hfs.state, jobEnv);
  const hfmeta = (k) => dbHf.prepare('SELECT value FROM object_meta WHERE key = ?').get(k)?.value ?? null;
  await objHf.fetch(named('beta-co'));
  const quietHl = console.error; console.error = () => {};
  try { await objHf.alarm(); } finally { console.error = quietHl; }
  check(hfmeta('last_job_ok') === '0' && /model is unreachable/.test(hfmeta('last_job_error')) && Number.isFinite(Date.parse(hfmeta('last_job_at'))), 'a FAILED hourly job is recorded as failed, with its error and when (so it is visible instead of silent)');
  check(Date.parse(hfmeta('next_alarm_at')) > Date.now() + 3_500_000 && Hfs.alarmSets() >= 2, 'and the next alarm is still armed and recorded');
  const dbHu = new DatabaseSync(':memory:'); const Hus = makeState(dbHu); const objHu = new BusinessHl(Hus.state, jobEnv);
  await objHu.alarm();
  check(dbHu.prepare("SELECT value FROM object_meta WHERE key = 'last_job_at'").get() === undefined, 'an object that was never named records no job (nothing ran)');

  // ---- a failed schema step: refuse everyone but admins, retry on demand, heal by itself --------------------------------------------------------------------------------------------------
  const envsSc = [], consolidatedSc = [];
  const serveSc = async (req, env) => { envsSc.push(env); return Response.json({ ok: true }); };
  const goodSc = [{ version: 1, name: '0001_a', sql: 'CREATE TABLE IF NOT EXISTS things (id INTEGER PRIMARY KEY, label TEXT);' }, { version: 2, name: '0002_b', sql: 'ALTER TABLE things ADD COLUMN extra TEXT;' }];
  const stepsSc = JSON.parse(JSON.stringify(goodSc)); stepsSc[1].sql = 'THIS IS NOT SQL;';
  const BusinessSc = bo.makeBusinessObject(serveSc, { consolidate: async () => { consolidatedSc.push(1); } }, { steps: stepsSc });
  const dbSc = new DatabaseSync(':memory:'); const Scs = makeState(dbSc);
  const quietSc = console.error; const loggedSc = []; console.error = (m) => loggedSc.push(m);
  let objSc; try { objSc = new BusinessSc(Scs.state, jobEnv); await objSc.ready; } finally { console.error = quietSc; }
  const metaSc = (k) => dbSc.prepare('SELECT value FROM object_meta WHERE key = ?').get(k)?.value ?? null;
  const adminSc = { url: 'https://x/admin/health', method: 'GET', headers: new Headers({ 'X-Business-Id': 'alpha-co' }) };
  check(loggedSc.length === 1 && /schema step failed/.test(loggedSc[0]) && /0002_b/.test(loggedSc[0]), 'a failed schema step is logged with its name when the object wakes');
  const refusedSc = await objSc.fetch(named('alpha-co')), refusedBodySc = await refusedSc.json();
  check(refusedSc.status === 503 && refusedSc.headers.get('Retry-After') === '60' && refusedBodySc.updating === true && /being updated/.test(refusedBodySc.error) && envsSc.length === 0, 'FAIL-CLOSED: while a step is failing everyone gets a clear 503 (being updated, try shortly) and the request never reaches the application: no half-migrated database is served');
  const adminReplySc = await objSc.fetch(adminSc);
  check(adminReplySc.status === 200 && envsSc.length === 1 && typeof envsSc[0].RETRY_SCHEMA === 'function', 'an ADMIN call is not refused (so the failure can be seen and retried) and its pipeline is handed the means to retry');
  const recorded = JSON.parse(metaSc('schema_error'));
  check(recorded.name === '0002_b' && /syntax error/i.test(recorded.message) && recorded.pending.join() === '0002_b' && Number.isFinite(Date.parse(recorded.at)), 'the failure is recorded in the object (the step, the database\'s message, what is pending, when) for the health report');
  const alarmsBeforeSc = Scs.alarmSets();
  await objSc.alarm();
  check(consolidatedSc.length === 0 && Scs.alarmSets() === alarmsBeforeSc + 1, 'while the step still fails the hourly alarm runs NO job against the half-migrated database, retries the step, and arms the next alarm');
  stepsSc[1].sql = goodSc[1].sql;   // the step is fixed (a new deploy)
  const retriedSc = await envsSc[0].RETRY_SCHEMA();
  check(retriedSc.error === null && retriedSc.applied.join() === '0002_b' && metaSc('schema_error') === '' && (await objSc.fetch(named('alpha-co'))).status === 200 && envsSc.length === 2, 'an admin retry after the fix applies the step, clears the failure, and the business is served again at once');
  // healing with nobody's help
  const stepsSh = JSON.parse(JSON.stringify(goodSc)); stepsSh[1].sql = 'THIS IS NOT SQL;';
  const doneSh = [];
  const BusinessSh = bo.makeBusinessObject(serveSc, { consolidate: async () => { doneSh.push(1); } }, { steps: stepsSh });
  const dbSh = new DatabaseSync(':memory:'); const Shs = makeState(dbSh);
  console.error = () => {};
  let objSh; try { objSh = new BusinessSh(Shs.state, jobEnv); await objSh.ready; await objSh.fetch(named('beta-co')); } finally { console.error = quietSc; }
  stepsSh[1].sql = goodSc[1].sql;
  await objSh.alarm();
  check(objSh.schemaError === null && doneSh.length === 1 && (await objSh.fetch(named('beta-co'))).status === 200, 'SELF-HEALING: once the step is fixed the next hourly alarm applies it by itself, and in that same alarm the hourly job runs and the business is served again');
  // an object from before the runner
  const dbLg = new DatabaseSync(':memory:'); const Lgs = makeState(dbLg);
  dbLg.exec("CREATE TABLE object_meta (key TEXT PRIMARY KEY, value TEXT); INSERT INTO object_meta VALUES ('schema_version', '1'); CREATE TABLE things (id INTEGER PRIMARY KEY, label TEXT); INSERT INTO things (label) VALUES ('kept')");
  const BusinessLg = bo.makeBusinessObject(serveSc, undefined, { steps: [{ version: 1, name: '0001_a', sql: 'CREATE TABLE things (id INTEGER PRIMARY KEY);' }, goodSc[1]] });
  const objLg = new BusinessLg(Lgs.state, jobEnv); await objLg.ready;
  check(objLg.schemaError === null && dbLg.prepare('SELECT name FROM schema_steps ORDER BY version').all().map((r) => r.name).join() === '0001_a,0002_b' && dbLg.prepare('SELECT label FROM things').get().label === 'kept' && (await objLg.fetch(named('gamma-co'))).status === 200, 'an object that already existed BEFORE the runner wakes on the new code, is recognised as having the baseline, gets only the new step, keeps its data, and is served');

  // an alarm that was armed BEFORE the next run time was recorded (an object that was already running when this was deployed)
  const BusinessPre = bo.makeBusinessObject(serve, { consolidate: async () => {} });
  const dbPre = new DatabaseSync(':memory:'); const Pre = makeState(dbPre); const objPre = new BusinessPre(Pre.state, jobEnv);
  const preTime = Date.now() + 1_800_000;
  await Pre.state.storage.setAlarm(preTime);
  const setsPre = Pre.alarmSets();
  await objPre.fetch(named('alpha-co'));
  check(dbPre.prepare("SELECT value FROM object_meta WHERE key = 'next_alarm_at'").get()?.value === new Date(preTime).toISOString() && Pre.alarmSets() === setsPre, 'an alarm armed BEFORE the next run time was recorded is recorded on first use, and is NOT re-armed (found on the first real staging run: the health report showed no next run for an object that was already running)');

  // ---- the schema source -----------------------------------------------------------------------------------------------------------------------
  const migration = fs.readFileSync(path.join(srcDir, '..', 'migrations', '0001_baseline.sql'), 'utf8');
  check(baseline.BASELINE_SQL === migration, 'the baseline an object creates is exactly the migration file (regenerate with node tools/gen-baseline.js)');
  const statements = bo.splitStatements(migration);
  check(statements.length === 41 && statements.every((s) => /^CREATE TABLE IF NOT EXISTS/i.test(s) && !s.includes(';')), 'the baseline splits into 41 CREATE TABLE IF NOT EXISTS statements, so applying it is safe to repeat');
  check(!/create trigger/i.test(migration) && !/'[^'\n]*;[^'\n]*'/.test(migration), 'and it has no trigger and no semicolon inside a string, the two things that would make splitting on ";" unsafe');

  // ---- one copy of the pipeline ------------------------------------------------------------------------------------------------------------------
  const indexSrc = fs.readFileSync(path.join(srcDir, 'index.ts'), 'utf8');
  const objectSrc = fs.readFileSync(path.join(srcDir, 'business-object.ts'), 'utf8').replace(/\/\/.*$/gm, '');
  check((indexSrc.match(/export async function serveRequest\(/g) || []).length === 1 && (indexSrc.match(/\brunGuarded\(/g) || []).length === 1 && /export const BusinessObject = makeBusinessObject\(serveRequest, \{ consolidate: runConsolidation, backup: \(env\) => takeSnapshot\(env\), watch: \(env\) => watch\(env\) \}\);/.test(indexSrc), 'the Worker and the object run the SAME pipeline function (serveRequest), handed to the object by the entry module');
  check(!/runGuarded|handleRequest|corsHeadersFor|recordTiming|instrumentEnv/.test(objectSrc), 'the business object contains no copy of any part of the pipeline: it only supplies the database and the schema');
  const entry = indexSrc.slice(indexSrc.indexOf('async function answerRequest('), indexSrc.indexOf('async scheduled('));
  check(/async fetch\(request: Request, env: Env, ctx: ExecutionContext\): Promise<Response> \{[\s\S]*?if \(isShortPath\(new URL\(request\.url\)\.pathname\)\) \{\s*const long = await expand\(request, env\), opened = long === null \? null : await answerRequest\(long, env, ctx\);\s*return answerShort\(request, env, opened\);\s*\}\s*if \(isCardPath\(new URL\(request\.url\)\.pathname\)\) \{\s*const card = await expandCard\(request, env\), opened = card === null \? null : await answerRequest\(card, env, ctx\);\s*return opened\?\.ok \? opened : cardOff\(env\);\s*\}\s*if \(isPostPath\(new URL\(request\.url\)\.pathname\)\) \{\s*const post = await expandPost\(request, env\), opened = post === null \? null : await answerRequest\(post, env, ctx\);\s*return opened && \(opened\.ok \|\| opened\.status === 303 \|\| opened\.status === 422\) \? opened : cardOff\(env\);\s*\}\s*return answerRequest\(request, env, ctx\);\s*\},/.test(entry), 'everything goes through the one front door; a short link, a business card and a post go through it as the long address they stand for, and as nothing else');
  check(/if \(env\.BUSINESS_MODE === "object" && env\.BUSINESS\) \{[\s\S]*?if \(request\.method === "OPTIONS"\) return new Response\(null, \{ status: 204, headers: corsHeadersFor\(request, env\) \}\);[\s\S]*?const route = await routeRequest\(request, env\);[\s\S]*?if \(route\.kind === "business"\) return forwardToBusiness\(request, env, route\.businessId\);[\s\S]*?\}\s*return serveRequest\(request, env, ctx\);/.test(entry), 'the Worker routes ONLY when the mode is "object" and the object exists, answers a preflight itself, forwards to a business only on a business route, and otherwise serves as it always did');
  const routingSrc = fs.readFileSync(path.join(srcDir, 'routing.ts'), 'utf8').replace(/\/\/.*$/gm, '');
  check(/headers\.delete\("X-Target-Business"\)/.test(routingSrc) && /headers\.set\("X-Business-Id", businessId\)/.test(routingSrc) && /idFromName\(objectNameFor\(businessId\)\)/.test(routingSrc) && /locationHint: "weur"/.test(routingSrc), 'forwarding overwrites any client-supplied business header, removes the admin targeting header, names the object from the business id, and places it in Western Europe');
  const cfgFile = path.join(srcDir, '..', 'wrangler.toml');
  if (fs.existsSync(cfgFile)) {
    const cfg = fs.readFileSync(cfgFile, 'utf8');
    check(/\[\[durable_objects\.bindings\]\]\s*\nname = "BUSINESS"\s*\nclass_name = "BusinessObject"/.test(cfg) && /tag = "business-v1"\s*\nnew_sqlite_classes = \["BusinessObject"\]/.test(cfg) && cfg.indexOf('tag = "trial-v1"') < cfg.indexOf('tag = "business-v1"'), 'production registers the business object with SQLite storage (a class cannot be switched to SQLite later), after the trial\'s migration');
    const live = cfg.replace(/^\s*#.*$/gm, '');
    check(/\[\[r2_buckets\]\]\s*\nbinding = "BACKUPS"\s*\nbucket_name = "office-backups"/.test(live) && /binding = "OFFICE_VAULT"\s*\nbucket_name = "office-vault"/.test(live), 'production binds a SEPARATE backup bucket (office-backups) beside the files bucket (office-vault)');
    check(/\[\[r2_buckets\]\]\s*\nbinding = "BACKUPS"\s*\nbucket_name = "office-backups"/.test(live) && /binding = "OFFICE_VAULT"\s*\nbucket_name = "office-vault"/.test(live), 'production binds a SEPARATE backup bucket (office-backups) beside the files bucket (office-vault)');
    check(/^BUSINESS_MODE = "object"$/m.test(live) && /^LEGACY_LINK_BUSINESS = "zululand-flooring-and-blinds"$/m.test(live), 'production is CUT OVER (2026-10-13): it serves the business from its object, and that one business honours the links customers already hold');
  }
};
