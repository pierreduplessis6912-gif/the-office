// THE OFFICE WATCHES ITSELF (worker/src/watch.ts, docs/decisions/reliability.md "It tells you when something stops"). A failed backup used to be known only to GitHub. The properties: it is told once when it starts, again only after a
// day, once more when it is over, never to nobody; a business that is new is not told it was never copied; the page says the same; and nothing but plain words leaves for a phone.
const kit = require('./engine-kit.js');
module.exports = async function watchTests(context) {
  const standIn = global.Response; if (global.__RealResponse) global.Response = global.__RealResponse;   // the umbrella stubs it
  try { await suite(context); } finally { global.Response = standIn; }
};
async function suite({ check }) {
  const W = kit.bundle('watch.ts', 'watch'), H = 3_600_000, T0 = Date.parse('2027-01-02T03:00:00Z'), iso = (t) => new Date(t).toISOString();
  const world = () => {
    const w = kit.makeWorld({ backups: true, businessId: 'eng-a' }), sent = []; let reach = 2;
    w.db.exec("CREATE TABLE IF NOT EXISTS request_timings (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, status INTEGER NOT NULL)");
    const meta = (k, v) => w.db.prepare('INSERT INTO object_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v);
    const go = async (t) => { sent.length = 0; const said = await W.watch(w.env, t, async (_e, n) => { sent.push(n); return reach; }); return { said: said.join(), sent: [...sent] }; };
    return { w, meta, go, reach: (n) => { reach = n; } };
  };
  {
    const x = world(); let r = await x.go(T0); check(r.said === '' && r.sent.length === 0, 'a business an hour old is not told that it was never copied');
    r = await x.go(T0 + 29 * H); check(r.said === '', 'nor after a day');
    x.meta('last_backup_ok', '0'); x.meta('last_backup_error', 'R2 said: eng-a/tables/eng_party.jsonl.gz boom');
    r = await x.go(T0 + 31 * H); check(r.said === 'copy' && /was not copied/.test(r.sent[0].title) && r.sent[0].open === 'backup' && !/boom|eng_party|R2/.test(JSON.stringify(r.sent)), 'a day without a copy is told, in plain words, without the error');
    r = await x.go(T0 + 32 * H); check(r.sent.length === 0, 'and not again the next hour');
    r = await x.go(T0 + 55.5 * H); check(r.said === 'copy', 'a day later it is said once more');
    x.meta('last_backup_success_at', iso(T0 + 56 * H)); r = await x.go(T0 + 56.1 * H); check(r.said === 'copied' && /copied again/.test(r.sent[0].title), 'and when it works again, that is said');
    r = await x.go(T0 + 57 * H); check(r.sent.length === 0, 'once');
  }
  {
    const x = world(); await x.go(T0); x.reach(0); let r = await x.go(T0 + 31 * H); check(r.said === '' && r.sent.length === 1, 'no phone was reached'); x.reach(1); r = await x.go(T0 + 32 * H); check(r.said === 'copy', 'so it is tried again the next hour');
  }
  {
    const x = world(); x.meta('last_backup_success_at', iso(T0)); x.meta('last_job_ok', '0'); let r = await x.go(T0); check(r.said === '', 'one bad hour of the hourly work is not news');
    r = await x.go(T0 + 7 * H); check(r.said === 'work', 'seven hours of it are'); x.meta('last_job_ok', '1'); r = await x.go(T0 + 8 * H); check(r.sent.length === 0, 'when it works again nothing more is said');
    x.meta('last_job_ok', '0'); r = await x.go(T0 + 9 * H); check(r.said === '', 'and the count starts again');
  }
  {
    const x = world(), at = (t) => iso(t).slice(0, 19).replace('T', ' '); x.meta('last_backup_success_at', iso(T0)); const bad = (t, s = 500) => x.w.db.prepare('INSERT INTO request_timings (created_at, status) VALUES (?, ?)').run(at(t), s);
    bad(T0 - 2 * H); bad(T0 - 2 * H); bad(T0 - 2 * H); bad(T0 - 600_000); bad(T0 - 600_000); bad(T0 - 600_000, 422); let r = await x.go(T0); check(r.said === '', 'two failures this hour, older ones and refusals are not news');
    bad(T0 - 60_000); r = await x.go(T0); check(r.said === 'errors' && /^3 times/.test(r.sent[0].body), 'three in an hour are, with what to do about it'); r = await x.go(T0 + 0.5 * H); check(r.sent.length === 0, 'and told once');
  }
  {
    const x = world(); x.w.env.BUSINESS_ID = 'eng-a'; x.meta('last_backup_success_at', iso(T0)); for (const n of ['20261220T030500Z', '20270102T030000Z', '20261225T030000Z-pre-restore']) await x.w.env.BACKUPS.put(`eng-a/${n}/manifest.json`, '{}');
    const answer = await W.handleBackupDoor(x.w.env, { caps: ['can_manage_settings'] }, T0 + H), r = (await answer.json()).result;
    check(r && r.lastAt === iso(T0) && r.kept === 2 && r.oldestAt === '2026-12-20T03:05:00Z' && r.wrong.length === 0, `the page says when, how many copies and how far back (${JSON.stringify(r)})`);
    check((await W.handleBackupDoor(x.w.env, { caps: [] }, T0)).status === 403, 'and only to whoever runs the business');
  }
}
if (require.main === module) { let n = 0, f = 0; module.exports({ check: (ok, m) => { n++; if (!ok) { f++; console.log('FAIL', String(m).slice(0, 300)); } } }).then(() => { console.log(`\n${n - f}/${n} correct, ${f} failing`); process.exit(f ? 1 : 0); }).catch((e) => { console.log('crash', e.stack); process.exit(1); }); }
