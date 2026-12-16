// The Codemagic config stays small and boring (Pierre, 2026-12-16: "I dont want a bloated mess of codemagic code again"). A workflow may only CALL the scripts in tools/build/; the build logic lives there, once.
// This test fails when someone writes build logic into codemagic.yaml, lets the file grow, copies a workflow's steps instead of sharing a script, or points a workflow at a script that is missing.
const fs = require('fs');
const path = require('path');
const kit = require('./engine-kit.js');

module.exports = kit.guard('codemagic structure', async ({ check }) => {
  const root = path.join(__dirname, '..');
  const text = fs.readFileSync(path.join(root, 'codemagic.yaml'), 'utf8');
  const lines = text.split('\n');
  check(lines.length <= 70, `codemagic.yaml stays under 70 lines (now ${lines.length}); a bigger one means logic has crept back in`);
  const scripts = [...text.matchAll(/^\s+script:\s*(.*)$/gm)].map((m) => m[1].trim());
  check(scripts.length >= 6, `the workflows have their steps (${scripts.length} script lines)`);
  check(scripts.every((s) => /^bash tools\/build\/[a-z_]+\.sh( [\w./-]+)?$/.test(s)), 'every script line is ONE call to a script in tools/build/ (no inline commands, no pipes, no multi-line blocks)');
  check(!/script:\s*[|>]/.test(text) && !/flutter (create|build|pub)|python3|cp |sed |curl /.test(text.replace(/^\s*#.*$/gm, '')), 'no build command is written in the yaml itself');
  const missing = [...new Set(scripts.map((s) => s.split(' ')[1]))].filter((p) => !fs.existsSync(path.join(root, p)));
  check(missing.length === 0, `every script a workflow calls exists${missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''}`);
  const unused = fs.readdirSync(path.join(root, 'tools/build')).filter((f) => f.endsWith('.sh') && !text.includes(`tools/build/${f}`));
  check(unused.length === 0, `no script in tools/build/ sits unused by Codemagic${unused.length ? ' (' + unused.join(', ') + ')' : ''}`);
  const bodies = [...text.matchAll(/^  ([a-z-]+):\n(?:(?!^  [a-z-]+:\n)[\s\S])*?^    scripts:\n([\s\S]*?)(?=^    artifacts:)/gm)].map((m) => [m[1], m[2].replace(/- name: [^\n]*\n/g, '').replace(/\s+/g, ' ').trim()]);
  const seen = new Map();
  for (const [name, body] of bodies) { if (seen.has(body)) check(false, `workflows ${seen.get(body)} and ${name} have identical steps: share a script instead`); seen.set(body, name); }
  check(bodies.length >= 3 && new Set(bodies.map((b) => b[1])).size === bodies.length, `${bodies.length} workflows, each building something different`);
  for (const f of fs.readdirSync(path.join(root, 'tools/build')).filter((x) => x.endsWith('.sh'))) {
    const body = fs.readFileSync(path.join(root, 'tools/build', f), 'utf8');
    check(body.startsWith('#!/usr/bin/env bash\n') && /\nset -euo pipefail\n/.test(body) && body.split('\n').length <= 40 && (fs.statSync(path.join(root, 'tools/build', f)).mode & 0o111) !== 0, `tools/build/${f} is a short, strict, executable script (under 40 lines, set -euo pipefail)`);
  }
});
