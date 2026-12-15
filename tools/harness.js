// Race-window audit (architecture stage 2, 2026-10-12): every database statement and every outside call (the model, the notes store, memory search, file storage) is logged in order,
// with the function that made it, for each case. tools/race-windows.test.js looks for the dangerous pattern: a table READ, then an outside call that WAITS, then a WRITE of that table.
// Inside a Durable Object, database-only sections cannot interleave with other requests, but a wait on an outside call can; so each such window needs a written reason.
const RACE_LOG = [];
let RACE_CURRENT = null;
const raceEvent = (e) => { if (RACE_CURRENT) RACE_CURRENT.push(e); };
const raceCaller = () => {
  for (const line of String(new Error().stack).split('\n').slice(2)) {
    const m = line.match(/at (?:async )?([A-Za-z0-9_$.]+)/);
    if (!m || /harness|node:/.test(line)) continue;
    if (/^(Object|Proxy|new|__|Array|Promise|process|async|d1Shim|stmt|run|runSync|all|first|raw|exec|prepare|bind|batch|withRetry|Generator|eval|anonymous|DoStatement|DoD1Database|raceWrap)/.test(m[1])) continue;
    return m[1];
  }
  return '?';
};
const raceWrap = (obj, kind) => new Proxy(obj, { get(target, key) { const v = target[key]; if (typeof v !== 'function') return v; return (...a) => { raceEvent({ k: 'io', kind, fn: raceCaller() }); return v.apply(target, a); }; } });
// Characterization harness for processOneExtraction (rewrite Phase 2).
//
// Runs the REAL function, unmodified, against a REAL SQLite database built from the live baseline schema
// (worker/migrations/0001_baseline.sql, captured from the live database's own sqlite_master), with a scripted
// AI that fails loudly on any call nobody planned for. It records what the function RETURNS and exactly which
// rows it WROTE. The recordings are the equivalence matrix the rewritten handlers must later reproduce.
//
// The live code is not edited: the function is exposed by an in-memory esbuild transform of index.ts that
// appends one export. Needs node:sqlite (Node 22), which is why the pipeline now runs Node 22.
const fs = require('fs');
const os = require('os');
const path = require('path');

let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch (e) {
  throw new Error('characterization tests need node:sqlite (Node 22+); this is Node ' + process.version);
}

const plain = (row) => (row ? { ...row } : row);
const VOLATILE = /(^created_at$|^updated_at$|^resolved_at$|_at$)/;   // timestamps differ on every run

async function loadFunctions(workerDir) {
  const esbuild = require('esbuild');
  const expose = {
    name: 'expose-processOneExtraction',
    setup(b) {
      b.onLoad({ filter: /src[\\/]index\.ts$/ }, (a) => ({
        contents: fs.readFileSync(a.path, 'utf8') + '\nexport { processOneExtraction as __poe, processTranscript as __pt, handleRequest as __hr, serveRequest as __sr };\n',
        loader: 'ts',
      }));
    },
  };
  const out = path.join(os.tmpdir(), `rm-poe-${process.pid}.js`);
  await esbuild.build({ entryPoints: [path.join(workerDir, 'src', 'index.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent', plugins: [expose] });
  const mod = require(out);
  // auth.ts is bundled on its own for the real session signer and the real role table; its tokens verify against the
  // copy inside the index bundle because both use the same HMAC with the same secret.
  const authOut = path.join(os.tmpdir(), `rm-auth-${process.pid}.js`);
  await esbuild.build({ entryPoints: [path.join(workerDir, 'src', 'auth.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: authOut, logLevel: 'silent' });
  return { processOne: mod.__poe, processTranscript: mod.__pt, handleRequest: mod.__hr, serveRequest: mod.__sr, auth: require(authOut) };
}

// Kept for the cases that only need the single-segment function.
async function loadProcessor(workerDir) {
  return (await loadFunctions(workerDir)).processOne;
}

function newDatabase(workerDir) {
  const db = new DatabaseSync(':memory:');
  // A real Durable Object ENFORCES foreign keys, and so does Node's built-in SQLite BY DEFAULT (checked 2026-10-14: PRAGMA foreign_keys is 1 on a new database), so this world always did. Set explicitly anyway, so the test database
  // never depends on a default. (The 2026-10-14 production restore failure got through because the test DATA had no row pointing at a customer, not because enforcement was off.)
  db.exec('PRAGMA foreign_keys = ON');
  // EVERY migration, in order: the schema an object really has (the baseline, then each later step), not just the first.
  for (const file of fs.readdirSync(path.join(workerDir, 'migrations')).filter((f) => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(path.join(workerDir, 'migrations', file), 'utf8'));
  applyIndexesSync(db);
  return db;
}

// A D1-shaped wrapper. Deliberately as strict as D1: binding undefined or a boolean throws, as it does there.
// HARNESS_BACKEND=do runs the WHOLE suite against the Durable Object adapter (worker/src/storage/do-d1.ts) instead of the D1 emulation below, on top of a stand-in for
// the Durable Object's SQL storage. If every recording still passes, the adapter behaves like D1 for everything the application does (architecture trial, 2026-10-12).
// HARNESS_INDEXES=1 applies the application's indexes (worker/src/indexes.ts) to every test database, and again each time a table is created, so the WHOLE suite can prove that
// adding the indexes changes no answer (pre-staging audit, 2026-10-12).
let indexModule = null;
function applyIndexesSync(db) {
  if (process.env.HARNESS_INDEXES !== '1') return;
  if (!indexModule) {
    const out = path.join(os.tmpdir(), 'harness-indexes.js');
    require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '..', 'worker', 'src', 'indexes.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
    indexModule = require(out);
  }
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
  const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((r) => r.name));
  for (const ix of indexModule.INDEXES) if (tables.has(ix.table) && !have.has(ix.name)) { try { db.exec(indexModule.createIndexSql(ix)); } catch (e) { throw new Error('index ' + ix.name + ' could not be created: ' + e.message); } }
}
function afterDdl(db, sql) { if (/^\s*create\s+table/i.test(sql)) applyIndexesSync(db); }
function d1(db) {
  if (process.env.HARNESS_BACKEND === 'do') return doBackend(db);
  return d1Shim(db);
}
let doAdapter = null;
function doBackend(db) {
  if (!doAdapter) {
    const out = path.join(os.tmpdir(), 'harness-do-d1.js');
    require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '..', 'worker', 'src', 'storage', 'do-d1.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
    doAdapter = require(out);
  }
  // A stand-in for ctx.storage.sql: exec() runs ONE statement and returns a cursor with toArray(), rowsRead and rowsWritten.
  const sql = {
    exec(query, ...binds) {
      raceEvent({ k: 'sql', s: query, fn: raceCaller() });
      const stmt = db.prepare(query);
      if (/^\s*(select|with|pragma|values)\b/i.test(query) || /\breturning\b/i.test(query)) {
        const rows = stmt.all(...binds).map(plain);
        return { toArray: () => rows, rowsRead: rows.length, rowsWritten: 0 };
      }
      const r = stmt.run(...binds);
      afterDdl(db, query);
      return { toArray: () => [], rowsRead: 0, rowsWritten: Number(r.changes) };
    },
  };
  // transactionSync AND the async transaction(), as a real SQLite-backed Durable Object offers them (measured 2026-10-14): a nested one is a SAVEPOINT, so an inner failure undoes only the inner part.
  let txDepth = 0, savepoints = 0;
  const open = () => { if (txDepth === 0) { db.exec('BEGIN'); return null; } const sp = 'sp' + (++savepoints); db.exec('SAVEPOINT ' + sp); return sp; };
  const close = (sp) => { if (sp === null) db.exec('COMMIT'); else db.exec('RELEASE ' + sp); };
  const undo = (sp) => { if (sp === null) db.exec('ROLLBACK'); else { db.exec('ROLLBACK TO ' + sp); db.exec('RELEASE ' + sp); } };
  const storage = {
    transactionSync(fn) { const sp = open(); txDepth++; try { const r = fn(); txDepth--; close(sp); return r; } catch (e) { txDepth--; undo(sp); throw e; } },
    async transaction(fn) { const sp = open(); txDepth++; try { const r = await fn(); txDepth--; close(sp); return r; } catch (e) { txDepth--; undo(sp); throw e; } },
  };
  return new doAdapter.DoD1Database(sql, storage);
}
function d1Shim(db) {
  const stmt = (sql, binds = []) => ({
    bind: (...b) => stmt(sql, b),
    first: async (col) => { raceEvent({ k: 'sql', s: sql, fn: raceCaller() }); const row = plain(db.prepare(sql).get(...binds)) ?? null; return col && row ? row[col] : row; },
    all: async () => { raceEvent({ k: 'sql', s: sql, fn: raceCaller() }); return { results: db.prepare(sql).all(...binds).map(plain), success: true, meta: {} }; },
    run: async () => { raceEvent({ k: 'sql', s: sql, fn: raceCaller() }); const r = db.prepare(sql).run(...binds); afterDdl(db, sql); return { success: true, meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
    raw: async () => db.prepare(sql).all(...binds).map((r) => Object.values(r)),
  });
  return {
    prepare: (sql) => stmt(sql),
    exec: async (sql) => { db.exec(sql); return { count: 1 }; },
    batch: async (stmts) => { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
  };
}

// In-memory stand-ins for the other bindings the real code uses: the notes store (KV), the file store (R2) and the
// vector index. Everything they receive is logged, because a note written by a dictation is part of what it does.
function fakeKv(log, seed) {
  const m = new Map(Object.entries(seed || {}));
  return {
    get: async (k) => (m.has(k) ? m.get(k) : null),
    put: async (k, v) => { m.set(k, v); log.push({ kv: 'put', key: k, value: v }); },
    delete: async (k) => { m.delete(k); log.push({ kv: 'delete', key: k }); },
    list: async () => ({ keys: [...m.keys()].map((name) => ({ name })) }),
  };
}
function fakeR2(log) {
  const m = new Map();
  return {
    put: async (k, v) => { m.set(k, v); log.push({ r2: 'put', key: k }); },
    get: async (k) => (m.has(k) ? { body: m.get(k), arrayBuffer: async () => m.get(k) } : null),
    head: async (k) => (m.has(k) ? { key: k } : null),
    list: async () => ({ objects: [...m.keys()].map((key) => ({ key })) }),
    delete: async (k) => { m.delete(k); log.push({ r2: 'delete', key: k }); },
  };
}
function fakeVectorize(log) {
  return {
    upsert: async (v) => { log.push({ vectorize: 'upsert', count: v.length, metadata: v.map((x) => x.metadata) }); },
    query: async () => ({ matches: [] }),
    describe: async () => ({ dimensions: 768, vectorCount: 0 }),
  };
}

// Scripted AI. Each script entry: { match: RegExp tested against the system prompt + input, reply: object or fn }.
// An AI call with no matching entry throws, so a case can never silently depend on a model nobody scripted.
function scriptedAi(script) {
  const calls = [];
  const inputs = [];
  return {
    calls,
    inputs,
    run: async (model, input) => {
      const system = (input && input.messages && input.messages.find((m) => m.role === 'system') || {}).content || '';
      const hay = `${model}\n${system}\n${JSON.stringify(input)}`;   // the model name too, so a script can match on it
      if (/bge/.test(String(model))) { calls.push('(embedding)'); return { data: [new Array(8).fill(0)] }; }
      calls.push(system.slice(0, 70).replace(/\s+/g, ' '));
      inputs.push(JSON.stringify(input));
      const hit = (script || []).find((s) => s.match.test(hay));
      if (!hit) throw new Error('unscripted AI call: ' + system.slice(0, 120).replace(/\s+/g, ' '));
      const reply = typeof hit.reply === 'function' ? hit.reply(input) : hit.reply;
      if (hit.raw) return reply;   // some models (speech to text) do not answer in the chat-completion shape
      return { choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }] };
    },
  };
}

function snapshot(db) {
  const out = {};
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
    out[name] = db.prepare(`SELECT * FROM "${name}"`).all().map((r) => {
      const o = plain(r);
      for (const k of Object.keys(o)) if (VOLATILE.test(k)) delete o[k];
      return o;
    });
  }
  return out;
}

// Rows added, changed and removed, per table, keyed by id where there is one.
function diff(before, after) {
  const out = {};
  for (const table of Object.keys(after)) {
    const key = (r) => (r.id !== undefined ? 'id:' + r.id : JSON.stringify(r));
    // A table created during the case (the permission-grid tables are created the first time they are needed) was empty before.
    const b = new Map((before[table] || []).map((r) => [key(r), r])), a = new Map(after[table].map((r) => [key(r), r]));
    const added = [...a].filter(([k]) => !b.has(k)).map(([, r]) => r);
    const removed = [...b].filter(([k]) => !a.has(k)).map(([, r]) => r);
    const changed = [...a].filter(([k, r]) => b.has(k) && JSON.stringify(b.get(k)) !== JSON.stringify(r)).map(([k, r]) => ({ before: b.get(k), after: r }));
    if (added.length || removed.length || changed.length) out[table] = { ...(added.length ? { added } : {}), ...(changed.length ? { changed } : {}), ...(removed.length ? { removed } : {}) };
  }
  return out;
}

const EXTRACTION_DEFAULTS = { customer_name: null, character_name: null, character_relationship: null, intent: 'other', amount: null, fact_key: null, fact_value: null, personal_note: null, query_scope: null, deposit_percent: null, scope_document_type: null, due_date_raw: null };

// The function stamps times into notes and builds today's date into a note's key, so a recording made today would
// not match tomorrow's run. The clock is frozen for the duration of each case instead of masking times in the output.
const FROZEN_NOW = Date.parse('2026-10-03T12:00:00.000Z');
async function withFrozenClock(fn) {
  // The upload handlers put crypto.randomUUID() in a storage key, which is echoed in the response, so a recording would
  // differ on every run. Within a case it returns a counter instead (the same sequence each time).
  const realUuid = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
  let uuidCounter = 0;
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: () => `00000000-0000-4000-8000-${String(++uuidCounter).padStart(12, '0')}`, configurable: true, writable: true });
  const RealDate = globalThis.Date;
  class FrozenDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(FROZEN_NOW); else super(...a); }
    static now() { return FROZEN_NOW; }
  }
  globalThis.Date = FrozenDate;
  try { return await fn(); } finally {
    globalThis.Date = RealDate;
    if (realUuid) Object.defineProperty(globalThis.crypto, 'randomUUID', realUuid); else delete globalThis.crypto.randomUUID;
  }
}

// A real PDF with a text layer, built with the same library the product uses, so the upload handler's text extraction
// is exercised for real. No lines gives a blank page: a scanned document with no text layer.
async function makePdf(lines) {
  const { PDFDocument, StandardFonts } = require('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  (lines || []).forEach((line, i) => page.drawText(line, { x: 50, y: 780 - i * 22, size: 12, font }));
  return doc.save();
}

// A multipart body: { document: { name, type, pdfLines | text | base64 }, caption: '...', idempotency_key: '...' }.
async function buildForm(spec) {
  const form = new FormData();
  for (const [key, value] of Object.entries(spec)) {
    if (value && typeof value === 'object') {
      const bytes = value.pdfLines !== undefined ? await makePdf(value.pdfLines) : value.base64 ? Buffer.from(value.base64, 'base64') : Buffer.from(value.text || '');
      form.append(key, new File([bytes], value.name, { type: value.type }));
    } else if (value !== undefined && value !== null) {
      form.append(key, value);
    }
  }
  return form;
}

async function __runCase(processOne, workerDir, spec) {
  const db = newDatabase(workerDir);
  if (spec.seed) spec.seed(db);
  db.prepare("INSERT INTO captures (raw_text, source) VALUES (?, 'text')").run(spec.transcript);
  const captureId = Number(db.prepare('SELECT MAX(id) AS m FROM captures').get().m);
  const before = snapshot(db);
  const ai = scriptedAi(spec.ai);
  const pendingWork = [], backgroundErrors = [];
  const ctx = { waitUntil: (p) => pendingWork.push(Promise.resolve(p).catch((e) => backgroundErrors.push(String(e && e.message || e)))), passThroughOnException() {} };
  const effects = [];
  const env = { OFFICE_DB: d1(db), AI: raceWrap(ai, 'ai'), CUSTOMER_NOTES: raceWrap(fakeKv(effects, spec.kvSeed), 'kv'), OFFICE_VAULT: raceWrap(fakeR2(effects), 'r2'), MEMORY: raceWrap(fakeVectorize(effects), 'vec') };
  const extraction = spec.extraction === null ? null : { ...EXTRACTION_DEFAULTS, ...spec.extraction };
  let result = null, threw = null;
  await withFrozenClock(async () => {
    try {
      result = await processOne(env, spec.transcript, extraction, spec.history || [], ctx, captureId, spec.capabilities, spec.email === undefined ? 'owner@example.com' : spec.email);
    } catch (e) {
      threw = String(e && e.message || e);
    }
    await Promise.all(pendingWork);
  });
  const after = snapshot(db);
  const writes = diff(before, after);
  return { result, threw, aiCalls: ai.calls, aiInputs: ai.inputs, backgroundErrors, writes, effects };
}

// Runs the caller of processOneExtraction: it logs the capture, asks a model to split the message into topics, runs each
// topic through processOneExtraction, attaches a new job scope to the customer's open project, and joins the replies.
// Unlike runCase, no capture is pre-inserted (logCapture does it) and no extraction is passed in (a model reads each topic).
async function __runTranscriptCase(processTranscript, workerDir, spec) {
  const db = newDatabase(workerDir);
  if (spec.seed) spec.seed(db);
  const before = snapshot(db);
  const ai = scriptedAi(spec.ai);
  const pendingWork = [], backgroundErrors = [];
  const ctx = { waitUntil: (p) => pendingWork.push(Promise.resolve(p).catch((e) => backgroundErrors.push(String(e && e.message || e)))), passThroughOnException() {} };
  const effects = [];
  const env = { OFFICE_DB: d1(db), AI: raceWrap(ai, 'ai'), CUSTOMER_NOTES: raceWrap(fakeKv(effects, spec.kvSeed), 'kv'), OFFICE_VAULT: raceWrap(fakeR2(effects), 'r2'), MEMORY: raceWrap(fakeVectorize(effects), 'vec') };
  let result = null, threw = null;
  await withFrozenClock(async () => {
    try {
      result = await processTranscript(env, spec.transcript, ctx, spec.history || [], spec.source || 'text', spec.r2Key === undefined ? null : spec.r2Key, spec.capabilities, spec.email === undefined ? 'owner@example.com' : spec.email);
    } catch (e) {
      threw = String(e && e.message || e);
    }
    await Promise.all(pendingWork);
  });
  const after = snapshot(db);
  return { result, threw, aiCalls: ai.calls, aiInputs: ai.inputs, backgroundErrors, writes: diff(before, after), effects };
}

// Drives a ROUTE through the real request handler and the real authentication gate: a real signed session cookie, a real
// membership row, the real role table. Used for the confirm and reject routes, where a held action finally becomes a record.
// A case may begin with `before` steps: { say: true, transcript, extraction, role } runs the real dictation (so the held
// action's payload is exactly what the code writes, not a hand-copied guess) and { route: true, method, path, body, role }
// makes an earlier request. The recorded writes are only those of the final request.
async function __runRouteCase(fns, workerDir, spec) {
  const { processOne, handleRequest, auth } = fns;
  const db = newDatabase(workerDir);
  if (spec.seed) spec.seed(db);
  for (const role of ['owner', 'accountant', 'installer', 'sales', 'admin']) db.prepare("INSERT INTO memberships (google_email, role, status) VALUES (?, ?, 'active')").run(`${role}@example.com`, role);
  const ai = scriptedAi(spec.ai);
  const pendingWork = [], backgroundErrors = [];
  const ctx = { waitUntil: (p) => pendingWork.push(Promise.resolve(p).catch((e) => backgroundErrors.push(String(e && e.message || e)))), passThroughOnException() {} };
  const effects = [];
  const env = { OFFICE_DB: d1(db), AI: raceWrap(ai, 'ai'), CUSTOMER_NOTES: raceWrap(fakeKv(effects, spec.kvSeed), 'kv'), OFFICE_VAULT: raceWrap(fakeR2(effects), 'r2'), MEMORY: raceWrap(fakeVectorize(effects), 'vec'), SESSION_SECRET: 'harness-session-secret', ADMIN_CONFIRM_KEY: 'test-confirm-key', ADMIN_KEY: 'harness-admin-key', GOOGLE_CLIENT_ID: 'harness-client-id' };
  Object.assign(env, spec.env || {});   // a case may add environment (for example BUSINESS_ID, as inside a business's own object)
  const call = async (step) => {
    const headers = step.form ? {} : { 'content-type': 'application/json' };   // a form sets its own boundary
    if (step.headers) Object.assign(headers, step.headers);   // extra request headers, for a route with its own credential (the MCP endpoint's bearer key)
    if (step.admin) headers['X-Admin-Key'] = env.ADMIN_KEY;
    if (step.admin && !step.adminNoConfirm && env.ADMIN_CONFIRM_KEY) headers['X-Admin-Confirm'] = env.ADMIN_CONFIRM_KEY;   // privileged admin routes also need the second secret   // /debug and /admin routes are opened by the admin key, never by a session
    else if (!step.noSession) headers.cookie = `office_session=${await auth.signSession(env, `${step.role || 'owner'}@example.com`)}`;
    const payload = step.form ? await buildForm(step.form) : step.body === undefined ? undefined : JSON.stringify(step.body);
    const request = new Request('https://office.test' + step.path, { method: step.method || 'POST', headers, body: payload });
    const response = step.frontDoor ? await fns.serveRequest(request, env, ctx) : await handleRequest(request, env, ctx, 'req-1');   // frontDoor: the real entry point (serveRequest), for what only it does
    const text = await response.text();
    let body = text;
    try { body = JSON.parse(text); } catch (e) { /* not JSON: keep the text */ }
    return { status: response.status, body };
  };
  const logLines = [];
  const realLog = console.log, realError = console.error;
  const standIn = globalThis.Response;
  if (globalThis.__RealResponse) globalThis.Response = globalThis.__RealResponse;   // see role-matrix.test.js
  console.log = (l) => logLines.push(String(l));
  console.error = (l) => logLines.push(String(l));
  let result = null, threw = null, before = null, writeCount = 0;
  try {
    await withFrozenClock(async () => {
      try {
        for (const step of spec.before || []) {
          if (step.say) {
            db.prepare("INSERT INTO captures (raw_text, source) VALUES (?, 'text')").run(step.transcript);
            const captureId = Number(db.prepare('SELECT MAX(id) AS m FROM captures').get().m);
            const role = step.role || 'owner';
            await processOne(env, step.transcript, { ...EXTRACTION_DEFAULTS, ...step.extraction }, [], ctx, captureId, auth.ROLE_CAPABILITIES[role] || [], `${role}@example.com`);
          } else {
            const got = await call(step);
            if (step.then) await step.then(got, db);   // a journey checks each answer as it comes (tools/engine-journey.test.js)
          }
          await Promise.all(pendingWork.splice(0));
        }
        before = snapshot(db);
        // Fault injection (tools/atomic.test.js): spec.failAtWrite = 0 only COUNTS the write statements the request makes; = N makes the Nth of them throw, as a real failure part-way would.
        if (spec.failAtWrite !== undefined) {
          const realPrepare = db.prepare.bind(db);
          db.prepare = (q) => { if (/^\s*(insert|update|delete)\b/i.test(q)) { writeCount++; if (spec.failAtWrite && writeCount === spec.failAtWrite) throw new Error('injected failure at write ' + writeCount); } return realPrepare(q); };
        }
        result = await call(spec);
        await Promise.all(pendingWork.splice(0));
      } catch (e) {
        threw = String(e && e.stack ? e.message : e);
      }
    });
  } finally {
    console.log = realLog; console.error = realError;
    globalThis.Response = standIn;
  }
  if (before === null) before = snapshot(db);
  const errorLogs = logLines.map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter((l) => l && l.level === 'error').map((l) => ({ message: l.message, detail: l.detail, actionId: l.actionId }));
  return { result, threw, aiCalls: ai.calls, aiInputs: ai.inputs, backgroundErrors, writes: diff(before, snapshot(db)), effects, errorLogs, writeCount };
}

module.exports = { loadFunctions, loadProcessor, get runCase() { return runCase; }, get runTranscriptCase() { return runTranscriptCase; }, get runRouteCase() { return runRouteCase; }, newDatabase, d1, EXTRACTION_DEFAULTS, raceLog };

// Each case's events are kept for the race-window test (tools/race-windows.test.js).
const recordCase = (name, kind, run) => async (...a) => { RACE_CURRENT = []; try { return await run(...a); } finally { RACE_LOG.push({ n: a[2].name, kind: name, ev: RACE_CURRENT }); RACE_CURRENT = null; } };
const runCase = recordCase('runCase', null, __runCase);
const runTranscriptCase = recordCase('runTranscriptCase', null, __runTranscriptCase);
const runRouteCase = recordCase('runRouteCase', null, __runRouteCase);
function raceLog() { return RACE_LOG; }   // a declaration, so it exists when module.exports (above) is evaluated
