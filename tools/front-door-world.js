// A business's own object as Cloudflare gives it, on a real SQLite in memory: for suites that go through the whole front door.
const { DatabaseSync } = require('node:sqlite');

const objectState = (id) => {
  const db = new DatabaseSync(':memory:'), plain = (r) => ({ ...r }); let alarm = null;
  const sql = { exec(q, ...b) { const s = db.prepare(q); const rows = /^\s*(select|with|pragma|values)\b/i.test(q) || /\breturning\b/i.test(q) ? s.all(...b).map(plain) : (s.run(...b), []); return { toArray: () => rows, rowsRead: rows.length, rowsWritten: 0, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } };
  const storage = { sql, transactionSync(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }, getAlarm: async () => alarm, setAlarm: async (t) => { alarm = t; } };
  return { id: { name: `business-${id}` }, storage, blockConcurrencyWhile: (fn) => fn(), waitUntil: (p) => { Promise.resolve(p).catch(() => undefined); } };
};

module.exports = { objectState };
