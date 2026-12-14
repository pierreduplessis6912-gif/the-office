// Runs the REAL engine in this process (the same handler and fake bindings the test suites use) and answers HTTP on a local port, so a staging story written in Python can be tried before it ever goes to staging:
//   NODE_PATH=worker/node_modules node tools/local-engine-shim.js 8799 &   then   python3 tools/<story>.py http://127.0.0.1:8799 any-token staging-local
// Everything is as the owner, over a fresh sample business, and nothing leaves this machine. POST /__end stops it. It exists to catch a wrong payload in a story in seconds instead of in a staging run; it proves nothing about staging itself.
const { Worker, isMainThread, workerData } = require('node:worker_threads');
const path = require('node:path');

const PORT = Number(process.argv[2] || 8799), SIZE = 8 * 1024 * 1024;
if (isMainThread) {
  const ctrl = new Int32Array(new SharedArrayBuffer(8)), data = new Uint8Array(new SharedArrayBuffer(SIZE));   // ctrl[0]: 0 idle, 1 request waiting, 2 response waiting
  const kit = require('./engine-kit.js'), harness = require('./harness.js');
  const put = (obj) => { const b = Buffer.from(JSON.stringify(obj)); data.set(b, 0); ctrl[1] = b.length; };
  const take = () => JSON.parse(Buffer.from(data.slice(0, ctrl[1])).toString());
  (async () => {
    const fns = await kit.buildHandler();
    let live = false;
    const wrapped = { ...fns, handleRequest: async (req, env, ctx, id) => {
      const res = await fns.handleRequest(req, env, ctx, id);
      if (live) { const text = await res.clone().text(); put({ status: res.status, text }); Atomics.store(ctrl, 0, 2); Atomics.notify(ctrl, 0); live = false; }
      return res;
    } };
    const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'staging-local' } };
    const before = { *[Symbol.iterator]() {
      yield SEED;
      for (;;) {
        while (Atomics.load(ctrl, 0) !== 1) Atomics.wait(ctrl, 0, Atomics.load(ctrl, 0), 50);   // blocks this thread until the HTTP thread has a request (state 1)
        const r = take();
        if (r.end) { put({ status: 200, text: '{}' }); Atomics.store(ctrl, 0, 2); Atomics.notify(ctrl, 0); return; }
        live = true; if (process.env.SHIM_DEBUG) console.log(r.method, r.path, JSON.stringify(r.body).slice(0, 120));
        yield { method: r.method, path: r.path, body: r.body, role: 'owner' };
      }
    } };
    new Worker(__filename, { workerData: { ctrl, data, PORT } });
    console.log(`local engine on http://127.0.0.1:${PORT} (a fresh sample business; POST /__end to stop)`);
    const done = await harness.runRouteCase(wrapped, kit.workerDir, { env: { BUSINESS_ID: 'staging-local', ENGINE_REHEARSAL: '1' }, method: 'GET', path: '/engine/items', role: 'owner', before });
    if (done.threw) console.log('the engine run stopped: ' + done.threw);
    process.exit(0);
  })();
} else {
  const http = require('node:http');
  const { ctrl, data, PORT: port } = workerData;
  let busy = Promise.resolve();
  http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      busy = busy.then(async () => {
        const raw = Buffer.concat(chunks).toString();
        const ended = req.url === '/__end';
        let body; try { body = raw ? JSON.parse(raw) : undefined; } catch (e) { body = undefined; }
        const b = Buffer.from(JSON.stringify(ended ? { end: true } : { method: req.method, path: req.url, body })); data.set(b, 0); ctrl[1] = b.length;
        Atomics.store(ctrl, 0, 1); Atomics.notify(ctrl, 0);
        while (Atomics.load(ctrl, 0) !== 2) await new Promise((r) => setTimeout(r, 2));
        const out = JSON.parse(Buffer.from(data.slice(0, ctrl[1])).toString());
        Atomics.store(ctrl, 0, 0);
        res.writeHead(out.status, { 'content-type': 'application/json' }); res.end(out.text);
      });
    });
  }).listen(port, '127.0.0.1');
}
