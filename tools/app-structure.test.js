// THE ENGINE APP'S STRUCTURE RULES (docs/decisions/app-architecture.md, "Structure: three layers, feature-first"). Checked on every push, because the app has no local Flutter SDK here and CI is its only referee.
// The rules are a RATCHET: today's code is recorded in tools/app-structure-baseline.json and may only get better. A new problem fails; an old one that has been fixed must be taken out of the baseline (so it cannot come back).
//   R1  no Dart file over 400 lines, except the ones in the baseline, which may not grow
//   R2  `package:http` (and dart:io HttpClient) only inside lib/data/, plus the one file in the baseline that is still to move there
//   R3  a screen (a file that builds a Scaffold) never reaches the network itself
//   R4  one feature never imports another feature (they share through lib/core/ and lib/data/)
//   R6  an address is typed in one box only, WhereField (core/ui/where.dart), so streets, a pasted location, "I'm there now" and the map work everywhere alike (docs/decisions/on-the-map.md)
//   R5  no new file in the flat lib/engine/ folder: new code goes in lib/core/, lib/data/ or lib/features/<area>/
// Usage: node tools/app-structure.test.js   (add --write-baseline once, to record today's state)
const fs = require('fs');
const path = require('path');
const kit = require('./engine-kit.js');

const ROOT = path.join(__dirname, '..', 'app', 'lib');
const BASELINE = path.join(__dirname, 'app-structure-baseline.json');
const MAX_LINES = 400;

// The engine app is lib/engine_main.dart and the folders below; the legacy app (lib/main.dart and its neighbours) is not covered.
const SCOPE = ['engine', 'runtime', 'core', 'data', 'features'];
function listEngineApp(root) {
  const out = {};
  for (const d of SCOPE) listDart(path.join(root, d), root, out);
  if (fs.existsSync(path.join(root, 'engine_main.dart'))) out['engine_main.dart'] = fs.readFileSync(path.join(root, 'engine_main.dart'), 'utf8');
  return out;
}
function listDart(dir, base = dir, out = {}) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listDart(p, base, out);
    else if (e.name.endsWith('.dart')) out[path.relative(base, p).split(path.sep).join('/')] = fs.readFileSync(p, 'utf8');
  }
  return out;
}

// files: { 'engine/x.dart': 'source' } relative to app/lib. baseline: { long: {file: lines}, http: [files], flat: [files] }
function checkStructure(files, baseline) {
  const problems = [];
  const lines = (src) => src.split('\n').length - (src.endsWith('\n') ? 1 : 0);
  const touchesNetwork = (src) => /import\s+['"]package:http\//.test(src) || /\bHttpClient\s*\(/.test(src) || /import\s+['"]dart:io['"][^;]*;/.test(src) && /\bHttpClient\b/.test(src);
  const long = baseline.long || {}, httpOk = new Set(baseline.http || []), flat = new Set(baseline.flat || []);
  for (const [f, src] of Object.entries(files)) {
    const n = lines(src);
    if (n > MAX_LINES) {
      if (!(f in long)) problems.push(`R1 ${f} is ${n} lines (the limit is ${MAX_LINES}); split it`);
      else if (n > long[f]) problems.push(`R1 ${f} grew from ${long[f]} to ${n} lines; a long file may not get longer`);
    }
    if (touchesNetwork(src) && !f.startsWith('data/') && !httpOk.has(f)) problems.push(`R2 ${f} reaches the network outside lib/data/`);
    if (/\bScaffold\s*\(/.test(src) && touchesNetwork(src)) problems.push(`R3 ${f} builds a screen and reaches the network itself`);
    if (f !== 'core/ui/where.dart' && f !== 'main.dart') for (const m of src.matchAll(/\b(?:TextField|TextFormField|_field|_box)\(/g)) {
      const near = src.slice(m.index, m.index + 420).split(/;\n|\n\s*\n|\),\n/)[0], label = near.match(/'[^'\n]*\b(address|site|where)\b[^'\n]*'/i);
      if (label && !/e-?mail|find|search|where they/i.test(near)) problems.push(`R6 ${f} types an address in a plain box (${label[0]}); use WhereField`);
    }
    if (/fromLTRB\([^()]*, (?:8\d|9\d|1[01]\d)\)/.test(src) && f !== 'main.dart') problems.push(`R7 ${f} leaves an empty strip at the bottom of a page; the bar has its own room (AboveBar), so 24 is enough`);
    const feature = (f.match(/^features\/([^/]+)\//) || [])[1];
    if (feature) for (const m of src.matchAll(/import\s+['"]([^'"]+)['"]/g)) {
      const target = m[1].replace(/^package:[^/]+\//, '');
      const other = (target.match(/^(?:\.\.\/)*features\/([^/]+)\//) || target.match(/^\.\.\/([^/.][^/]*)\//) || [])[1];
      if (other && other !== feature && (m[1].includes('features/') || m[1].startsWith('../'))) {
        if (/^\.\.\/(core|data)\//.test(m[1])) continue;
        problems.push(`R4 ${f} imports another feature (${m[1]})`);
      }
    }
    if (/^engine\/[^/]+\.dart$/.test(f) && !flat.has(f)) problems.push(`R5 ${f} is a new file in the flat lib/engine/ folder; put new code in lib/core/, lib/data/ or lib/features/<area>/`);
  }
  // an old problem that has been fixed or removed must leave the baseline, so the ratchet only tightens
  for (const [f, n] of Object.entries(long)) { if (!(f in files)) problems.push(`BASELINE ${f} no longer exists; remove it from the baseline`); else if (lines(files[f]) <= MAX_LINES) problems.push(`BASELINE ${f} is now ${lines(files[f])} lines, under the limit; remove it from the baseline`); }
  for (const f of httpOk) if (!(f in files) || !touchesNetwork(files[f])) problems.push(`BASELINE ${f} no longer reaches the network outside lib/data/; remove it from the baseline`);
  for (const f of flat) if (!(f in files)) problems.push(`BASELINE ${f} no longer exists; remove it from the flat list`);
  return problems;
}

function currentBaseline(files) {
  const lines = (src) => src.split('\n').length - (src.endsWith('\n') ? 1 : 0);
  const long = {}, http = [], flat = [];
  for (const [f, src] of Object.entries(files)) {
    if (lines(src) > MAX_LINES) long[f] = lines(src);
    if ((/import\s+['"]package:http\//.test(src) || /\bHttpClient\s*\(/.test(src)) && !f.startsWith('data/')) http.push(f);
    if (/^engine\/[^/]+\.dart$/.test(f)) flat.push(f);
  }
  return { long, http: http.sort(), flat: flat.sort() };
}

module.exports = kit.guard('app structure', async ({ check }) => {
  const files = listEngineApp(ROOT);
  if (process.argv.includes('--write-baseline')) { fs.writeFileSync(BASELINE, JSON.stringify(currentBaseline(files), null, 1) + '\n'); console.log('baseline written: ' + Object.keys(files).length + ' files'); return; }
  const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  check(Object.keys(files).length > 50, `the app's Dart files are found (${Object.keys(files).length})`);
  const real = checkStructure(files, baseline);
  check(real.length === 0, `the app obeys the structure rules (${real.length} problem(s)) ${real.slice(0, 3).join(' | ')}`);

  // the rules themselves, on invented files, so a rule that stops biting is noticed
  const b = { long: { 'engine/big.dart': 450 }, http: ['engine/api.dart'], flat: ['engine/big.dart', 'engine/api.dart', 'engine/ok.dart'] };
  const dart = (n) => 'x\n'.repeat(n);
  const base = { 'engine/big.dart': dart(450), 'engine/api.dart': "import 'package:http/http.dart' as http;\n", 'engine/ok.dart': dart(10) };
  const has = (files2, rule) => checkStructure(files2, b).some((p) => p.startsWith(rule));
  check(checkStructure(base, b).length === 0, 'the invented baseline files themselves pass');
  check(has({ ...base, 'features/a/new.dart': dart(401) }, 'R1'), 'R1: a new file over 400 lines is refused');
  check(has({ ...base, 'engine/big.dart': dart(451) }, 'R1'), 'R1: a baseline file that grows is refused');
  check(has({ ...base, 'engine/big.dart': dart(399) }, 'BASELINE'), 'R1: a baseline file that is fixed must leave the baseline');
  check(has({ ...base, 'features/a/x.dart': "import 'package:http/http.dart';\n" }, 'R2'), 'R2: http outside lib/data/ is refused');
  check(!has({ ...base, 'data/x.dart': "import 'package:http/http.dart';\n" }, 'R2'), 'R2: http inside lib/data/ is allowed');
  check(has({ ...base, 'data/s.dart': "import 'package:http/http.dart';\nclass S { Widget build() => Scaffold(body: x); }\n" }, 'R3'), 'R3: a screen that reaches the network is refused, even inside data/');
  check(has({ ...base, 'features/a/x.dart': "import '../b/y.dart';\n", 'features/b/y.dart': dart(1) }, 'R4') || has({ ...base, 'features/a/x.dart': "import '../../features/b/y.dart';\n" }, 'R4'), 'R4: one feature importing another is refused');
  check(!has({ ...base, 'features/a/x.dart': "import '../../core/theme.dart';\nimport '../../data/repo.dart';\n" }, 'R4'), 'R4: a feature may use core and data');
  check(has({ ...base, 'engine/another_room.dart': dart(5) }, 'R5'), 'R5: a new file in the flat engine folder is refused');
  check(has({ ...base, 'features/a/x.dart': 'x(EdgeInsets.fromLTRB(20, 12, 20, 88))\n' }, 'R7') && !has({ ...base, 'features/a/x.dart': 'x(EdgeInsets.fromLTRB(20, 12, 20, 24))\n' }, 'R7'), 'R7: room for the bar is not made twice');
  check(has({ 'engine/big.dart': dart(450), 'engine/ok.dart': dart(10) }, 'BASELINE'), 'a baseline entry for a file that is gone must be removed');
});

module.exports.checkStructure = checkStructure;
if (require.main === module) kit.standalone(module.exports);
