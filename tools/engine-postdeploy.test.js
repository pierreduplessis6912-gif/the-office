// THE POST-DEPLOY CHECK (tools/engine-postdeploy-check.py, docs/decisions/post-deploy-gate.md): it must PASS on a healthy deployment and FAIL, naming the check, for each fault it exists to see.
// A local stand-in server plays the deployment; the script is run for real. This proves the script's logic, not a real deployment (that is the first run on staging, on Pierre's word).
const http = require('http'), path = require('path'), { execFile } = require('child_process');
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine post-deploy check', async ({ check }) => {
  const script = path.join(__dirname, 'engine-postdeploy-check.py');
  const state = {};
  const good = () => ({ health: [200, { status: 'ok', service: 'office-api', commit: 'abc1234def' }], me: [200, { email: 'owner@example.com', business: 'acme' }], attention: [200, { status: 'ok', result: { items: [] } }], receivables: [200, { status: 'ok', result: {} }], admin: [200, { business: 'acme', mode: 'engine', rows: 5, tables: { eng_event: 5, eng_party: 1 }, integrity: { ok: true, problems: [], warnings: [] } }] });
  const server = http.createServer((req, res) => {
    const m = { '/health': 'health', '/auth/me': 'me', '/engine/attention': 'attention', '/engine/reports/aged-receivables': 'receivables', '/admin/engine/status': 'admin' }[req.url];
    const memberOk = req.headers.authorization === 'Bearer member-token', adminOk = req.headers['x-admin-key'] === 'admin-secret' && req.headers['x-target-business'] === 'acme';
    if (!m) { res.writeHead(404); return res.end('{}'); }
    if ((m === 'me' || m === 'attention' || m === 'receivables') && !memberOk) { res.writeHead(401); return res.end('{}'); }
    if (m === 'admin' && !adminOk) { res.writeHead(403); return res.end('{}'); }
    const [code, body] = state.r[m]; res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const run = (tweak, env = {}) => new Promise((resolve) => {
    state.r = good(); if (tweak) tweak(state.r);
    execFile('python3', [script, base, 'acme'], { env: { ...process.env, SESSION_TOKEN: 'member-token', ADMIN_KEY: 'admin-secret', ...env } }, (err, stdout) => resolve({ code: err ? err.code : 0, out: String(stdout) }));
  });
  try {
    let r = await run();
    check(r.code === 0 && /all ok/.test(r.out) && !/FAIL/.test(r.out), 'a healthy deployment passes every check');
    r = await run(null, { EXPECT_COMMIT: 'abc1234' });
    check(r.code === 0, 'the commit that was deployed is accepted when it matches');
    r = await run(null, { EXPECT_COMMIT: 'ffffff0' });
    check(r.code === 1 && /running the commit that was deployed/.test(r.out), 'a deployment running another commit fails');
    r = await run((s) => { s.health = [500, {}]; });
    check(r.code === 1 && /answers \/health/.test(r.out), 'a service that does not answer /health fails');
    r = await run(null, { SESSION_TOKEN: 'someone-else' });
    check(r.code === 1 && /member's session is accepted/.test(r.out), 'a member session that is not accepted fails');
    r = await run((s) => { s.attention = [500, {}]; });
    check(r.code === 1 && /attention list/.test(r.out), 'an engine read that errors (an object-level failure /health cannot see) fails');
    r = await run((s) => { s.admin[1].mode = 'legacy'; });
    check(r.code === 1 && /engine mode is engine/.test(r.out), 'a business in the wrong mode fails');
    r = await run((s) => { s.admin[1].integrity = { ok: false, problems: [{ code: 'orphan' }], warnings: [] }; });
    check(r.code === 1 && /integrity verifier/.test(r.out), 'a business whose integrity verifier reports a problem fails');
    r = await run((s) => { s.admin[1].integrity.warnings = [{ code: 'event_type_not_modelled' }]; });
    check(r.code === 0 && /warn  integrity warning/.test(r.out), 'a warning is shown but does not fail the check');
    r = await run((s) => { s.admin[1].tables = { eng_event: 5, eng_party: null }; });
    check(r.code === 1 && /readable row count/.test(r.out), 'a table that cannot be counted fails');
    r = await run(null, { ADMIN_KEY: 'wrong' });
    check(r.code === 1 && /admin status/.test(r.out), 'a wrong admin key fails (and shows no data)');
  } finally { server.close(); }
});
if (require.main === module) kit.standalone(module.exports);
