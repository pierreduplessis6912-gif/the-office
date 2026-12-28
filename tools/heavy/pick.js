// Which product is picked for what was said (phrases.js), against the full lists. node tools/heavy/pick.js [-v]. No model is used: this is the engine's own finding, after the words have been taken from the sentence.
process.env.HARNESS_INDEXES = '1';   // as a real business has them
const kit = require('../engine-kit.js'), W = require('./world.js'), { FIRST, LATER, LAST } = require('./phrases.js');
async function score(h, phrases) {
  const said = kit.bundle('engine/quote-said.ts', 'said-heavy'), out = [], names = h.db.prepare('SELECT name FROM eng_item').all().map((r) => r.name);
  for (const p of phrases) {
    const t = process.hrtime.bigint(), r = await said.placeLines(h.env, h.owner, [{ description: p.said, quantityMilli: 12000, unit: p.unit, unitPriceMinor: 0 }], ''), ms = Number(process.hrtime.bigint() - t) / 1e6, c = r.changes[0] ?? {};
    const got = c.product?.name ?? (c.itemId ? c.name : null), which = (c.which ?? []).map((x) => x.name), right = p.want ? names.filter((n) => p.want.test(n)) : [];
    let is;
    if (p.kind === 'none') is = got ? 'WRONG' : which.length ? 'asks' : 'right';
    else if (p.kind === 'ask') is = got ? (p.want.test(got) ? 'GUESSED' : 'WRONG') : !which.length ? 'missed' : which.every((n) => p.want.test(n)) ? 'right' : 'asks badly';
    else is = got ? (p.want.test(got) ? 'right' : 'WRONG') : !which.length ? 'missed' : which.some((n) => p.want.test(n)) ? 'asks' : 'asks badly';
    out.push({ ...p, is, got, which, of: right.length, ms });
  }
  return out;
}
module.exports = { score };
if (require.main === module) (async () => {
  const h = W.open(); await W.shelves(h); const r = await score(h, process.argv.includes('last') ? LAST : process.argv.includes('later') ? LATER : FIRST), kinds = [...new Set(r.map((x) => x.kind))], tell = {};
  for (const x of r) if (process.argv.includes('-v') ? true : x.is !== 'right') console.log(`${x.is.padEnd(10)} ${x.kind.padEnd(6)} "${x.said}" -> ${x.got ?? (x.which.length ? '? ' + x.which.slice(0, 3).join(' | ') : 'nothing')}`);
  for (const k of kinds) { tell[k] = {}; for (const x of r.filter((y) => y.kind === k)) tell[k][x.is] = (tell[k][x.is] ?? 0) + 1; }
  console.log(JSON.stringify(tell), 'right', r.filter((x) => x.is === 'right').length, 'of', r.length, 'slowest', Math.max(...r.map((x) => x.ms)).toFixed(0), 'ms');
})().catch((e) => { console.error(e); process.exit(1); });
