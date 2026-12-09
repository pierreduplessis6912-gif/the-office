// Runs the router suite (tools/routing.test.js, which is part of the role-matrix run) on its own, so the breakage runner can aim a mutation at it.
const path = require('path');
let n = 0, bad = 0;
const check = (ok, name) => { n++; if (!ok) { bad++; console.log('FAIL  ' + String(name).slice(0, 200)); } };
require('./routing.test.js')({ check, srcDir: path.join(__dirname, '..', 'worker', 'src') }).then(() => { console.log(`${n - bad}/${n} correct, ${bad} failing`); process.exit(bad ? 1 : 0); }).catch((e) => { console.log('CRASHED ' + e.message); process.exit(2); });
