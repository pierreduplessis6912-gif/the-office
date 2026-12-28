// How long every read takes on a heavy business. node tools/heavy/time.js <file> [only]: slowest first, with how many questions it asks of the database and how many rows it reads (the machine's milliseconds are not a phone's; the counts are the same everywhere).
process.env.HARNESS_INDEXES = '1';   // as a real business has them
const W = require('./world.js');
const last = (h, sql) => Object.values(h.db.prepare(sql).get() ?? { x: 1 })[0];
function asks(h) {
  const inv = last(h, "SELECT MAX(id) FROM eng_document WHERE kind='invoice'"), quote = last(h, "SELECT MAX(id) FROM eng_document WHERE kind='quotation'"), order = last(h, "SELECT MAX(id) FROM eng_document WHERE kind='purchase_order'"), cust = last(h, "SELECT party_id FROM eng_party_role WHERE role='customer' ORDER BY party_id DESC LIMIT 1"), sup = last(h, "SELECT party_id FROM eng_party_role WHERE role='supplier' LIMIT 1"), item = last(h, "SELECT item_id FROM eng_stock_move ORDER BY id DESC LIMIT 1"), job = last(h, 'SELECT MAX(id) FROM eng_job');
  return { 'records.get invoice': ['records.get', { kind: 'document', id: inv }], 'records.get quote': ['records.get', { kind: 'document', id: quote }], 'records.get order': ['records.get', { kind: 'document', id: order }], 'records.get customer': ['records.get', { kind: 'party', id: cust }], 'records.get supplier': ['records.get', { kind: 'party', id: sup }], 'records.get item': ['records.get', { kind: 'item', id: item }], 'records.get job': ['records.get', { kind: 'job', id: job }],
    'quotes.products oak': ['quotes.products', { text: 'oak' }], 'quotes.products none': ['quotes.products', { text: 'smoked oak cork' }], 'quotes.products all': ['quotes.products', { text: '' }], 'quotes.draft': ['quotes.draft', { lines: [{ key: 'a', itemId: item, quantityMilli: 40000 }] }], 'quotes.next': ['quotes.next', { quotationId: quote }], 'party.overview': ['party.overview', { partyId: cust }], 'records.find naidoo': ['records.find', { text: 'naidoo' }], 'jobs.find any': ['jobs.find', { status: 'any' }], 'quotations.find any': ['quotations.find', { status: 'any' }], 'purchase_orders.find any': ['purchase_orders.find', { status: 'any' }] };
}
async function times(h, only) {
  const out = [], list = { ...Object.fromEntries(h.eng.capabilities.CAPABILITY_IDS.map((id) => [id, [id, {}]])), ...asks(h) }, prepare = h.env.OFFICE_DB.prepare.bind(h.env.OFFICE_DB); let n = 0; h.env.OFFICE_DB.prepare = (q) => { n++; return prepare(q); };
  for (const [name, [id, params]] of Object.entries(list)) {
    if (only && !name.includes(only)) continue; n = 0; h.env.OFFICE_DB.changed?.(); const t = process.hrtime.bigint(); let o; try { o = await h.eng.operations.invokeRead(h.env, h.owner, id, params); } catch (e) { o = { status: String(e.message).slice(0, 60) }; }
    const ms = Number(process.hrtime.bigint() - t) / 1e6; if (o.status === 'ok') out.push({ name, ms, asked: n, bytes: JSON.stringify(o.result).length }); else out.push({ name, ms, asked: n, bytes: 0, not: `${o.status} ${o.message ?? o.reason ?? ''}`.slice(0, 80) });
  }
  h.env.OFFICE_DB.prepare = prepare; return out.sort((a, b) => b.ms - a.ms);
}
module.exports = { times };
if (require.main === module) (async () => { const h = W.open(process.argv[2]); const r = await times(h, process.argv[3]); for (const x of r.filter((y) => !y.not)) console.log(`${x.ms.toFixed(0).padStart(7)} ms ${String(x.asked).padStart(7)} asked ${String(Math.round(x.bytes / 1024)).padStart(6)} KB  ${x.name}`); if (process.argv.includes('-v')) for (const x of r.filter((y) => y.not)) console.log('  not:', x.name, x.not); })().catch((e) => { console.error(e); process.exit(1); });
