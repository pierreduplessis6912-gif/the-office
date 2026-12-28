// A MADE-UP BUSINESS WITH YEARS OF WORK IN IT (docs/decisions/heavy-business.md), recorded through the engine's own contracts, so it is what a real one would be. node tools/heavy/world.js <size> [file]: size 1 is five years.
// Kept as a database file (VACUUM INTO), because building it takes minutes and looking at it should not. Nothing here is real and nothing here leaves this machine.
process.env.HARNESS_INDEXES = '1';   // as a real business has them
const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const kit = require('../engine-kit.js'), { lists, LABOUR } = require('./catalogue.js');

function open(file) {
  const w = kit.makeWorld({ businessId: 'heavy' });
  if (file) { w.db.exec('PRAGMA foreign_keys = OFF'); w.db.exec(`ATTACH '${file}' AS old`);
    for (const t of w.db.prepare("SELECT name, sql FROM old.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) { if (!w.db.prepare("SELECT 1 FROM main.sqlite_master WHERE type='table' AND name=?").get(t.name)) w.db.exec(t.sql); w.db.exec(`DELETE FROM main."${t.name}"`); w.db.exec(`INSERT INTO main."${t.name}" SELECT * FROM old."${t.name}"`); }
    w.db.exec("DELETE FROM main.sqlite_sequence"); w.db.exec('INSERT INTO main.sqlite_sequence SELECT * FROM old.sqlite_sequence'); w.db.exec('DETACH old'); w.db.exec('PRAGMA foreign_keys = ON'); }
  const eng = kit.loadEngine(), auth = kit.bundle('auth.ts', 'auth-heavy'), contracts = kit.bundle('capability-contract.ts', 'contract-heavy');
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, CTX = { actorEmail: owner.email, contract: 'test', contractVersion: 1 };
  if (!file) { w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40); }
  const row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first();
  const doIt = async (capability, payload) => {
    const h = await contracts.proposeCapability(w.env, { capability, payload, transcript: 't', member: owner }); if (h.status !== 'held') throw new Error(`${capability}: ${JSON.stringify(h).slice(0, 300)}`);
    const a = await row('SELECT id, type, payload FROM pending_actions WHERE id = ?', h.actionId), r = await contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner);
    if (r.status !== 200) throw new Error(`${capability}: ${JSON.stringify(r.body).slice(0, 300)}`); return r.body.outcome ?? r.body;
  };
  const read = async (id, params = {}) => { const o = await eng.operations.invokeRead(w.env, owner, id, params); if (o.status !== 'ok') throw new Error(`${id}: ${JSON.stringify(o).slice(0, 300)}`); return o.result; };
  return { ...w, eng, owner, CTX, doIt, read, row };
}

const FIRST = ['Thandi', 'Sipho', 'Johan', 'Priya', 'Lerato', 'Pieter', 'Nomsa', 'Ravi', 'Annelie', 'Bongani', 'Sarah', 'Kobus', 'Zanele', 'Imraan', 'Charmaine', 'Themba', 'Ilse', 'Yusuf', 'Precious', 'Grant'], LAST = ['Naidoo', 'Dlamini', 'Botha', 'Govender', 'Mokoena', 'van Wyk', 'Khumalo', 'Pillay', 'Smith', 'Zulu', 'Nel', 'Mthembu', 'Moodley', 'Fourie', 'Ngcobo', 'Reddy', 'Jacobs', 'Cele', 'Venter', 'Shabalala'];
let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };   // the same business every time
const day = (back) => new Date(Date.UTC(2026, 11, 20) - back * 86400000).toISOString().slice(0, 10);

/** The lists alone: what a product is picked from. */
async function shelves(h) {
  const suppliers = [];
  for (const l of lists()) {
    const s = (await h.doIt('party.create', { kind: 'organisation', name: l.supplier, roles: ['supplier'] })).partyId; suppliers.push(s);
    await h.doIt('price_list.load', { supplierId: s, effectiveFrom: '2026-01-01', listName: `${l.supplier} 2026`, lines: l.lines });
  }
  for (const [name, unit, price] of LABOUR) { const id = (await h.doIt('item.create', { sku: name.toUpperCase().replace(/\W+/g, '-'), name, unit })).itemId; await h.doIt('item.price', { itemId: id, unitPriceMinor: price, currency: 'ZAR', effectiveFrom: '2026-01-01' }); }
  return suppliers;
}
/** The years of work: [days] of it, newest last. Every quote is for products off the lists; most are won, most of those are paid, and what was sold is ordered, delivered, billed and used. */
async function work(h, suppliers, days, perDay, tell = () => {}) {
  const items = h.db.prepare("SELECT id, name, unit FROM eng_item").all(), floors = items.filter((i) => i.unit === 'm2' && !/fitting|floor$|Screeding|underlay|membrane/i.test(i.name)), fit = items.find((i) => i.name === 'Laminate fitting');
  const from = new Map(); for (const e of h.db.prepare("SELECT payload_json p FROM eng_event WHERE type = 'supplier.priced'").all()) { const p = JSON.parse(e.p); from.set(p.itemId, { s: p.supplierId, c: p.costMinor }); }
  const place = (await h.doIt('location.create', { name: 'Shop', kind: 'warehouse' })).locationId, people = [], fitters = [];
  for (const n of ['Sipho Zulu', 'Kobus Nel', 'Themba Cele']) fitters.push((await h.doIt('party.create', { kind: 'person', name: n, roles: ['installer'] })).partyId);
  let made = 0; const t0 = Date.now();
  for (let back = days; back >= 0; back--) for (let k = 0; k < perDay; k++) {
    const on = day(back);
    if (!people.length || rnd(100) < 40) { const n = people.length; people.push((await h.doIt('party.create', { kind: 'person', name: `${FIRST[rnd(20)]} ${LAST[rnd(20)]} ${n + 1}`, roles: ['customer'], contact: { phone: `08255${String(10000 + n).slice(-5)}` } })).partyId); }
    const who = people[rnd(100) < 60 ? people.length - 1 : rnd(people.length)], f = floors[rnd(floors.length)], q = (10 + rnd(60)) * 1000, cost = from.get(f.id);
    const lines = [{ description: f.name, quantityMilli: q, unit: 'm2', unitPriceMinor: Math.round(cost.c * 1.5), taxBp: 1500 }, { description: fit.name, quantityMilli: q, unit: 'm2', unitPriceMinor: 8500, taxBp: 1500 }];
    const quote = (await h.doIt('quotation.create', { partyId: who, issuedOn: on, currency: 'ZAR', lines, lineItems: [{ lineNo: 1, itemId: f.id }, { lineNo: 2, itemId: fit.id }] })).documentId; made++;
    if (rnd(100) < 60) {
      await h.doIt('quotation.accept', { quotationId: quote });
      const job = (await h.doIt('job.create', { partyId: who, description: `${f.name} (${quote})`, scheduledOn: day(Math.max(0, back - 7)), assigneeId: fitters[rnd(3)], quotationId: quote })).jobId;
      await h.doIt('quotation.invoice', { quotationId: quote, part: 'deposit', percent: 80, issuedOn: on });
      const open = back < 20;
      if (!open || rnd(100) < 60) await h.doIt('payment.record', { partyId: who, amountMinor: Math.round(lines.reduce((a, l) => a + Math.round(l.quantityMilli * l.unitPriceMinor / 1000), 0) * 1.15 * 0.8), currency: 'ZAR', occurredOn: on, allocate: 'oldest_first' });
      const order = (await h.doIt('purchase_order.create', { supplierId: cost.s, orderedOn: on, currency: 'ZAR', lines: [{ description: f.name, quantityMilli: q, unit: 'm2', unitPriceMinor: cost.c, taxBp: 1500 }], lineItems: [{ lineNo: 1, itemId: f.id }] })).documentId;
      if (!open || rnd(100) < 50) {
        const later = day(Math.max(0, back - 5)); await h.doIt('delivery.arrive', { orderId: order, receivedOn: later, locationId: place });
        await h.doIt('supplier_invoice.record', { supplierId: cost.s, invoicedOn: later, currency: 'ZAR', supplierInvoiceNumber: `INV${order}`, orderId: order, category: 'materials', taxInvoiceHeld: true, lines: [{ orderLineNo: 1, description: f.name, quantityMilli: q, unitPriceMinor: cost.c, taxBp: 1500 }] });
        await h.doIt('stock.issue', { itemId: f.id, locationId: place, quantityMilli: q, issuedOn: later, reason: 'job', jobId: job });
        if (!open) { await h.doIt('quotation.invoice', { quotationId: quote, part: 'balance', issuedOn: later }); if (rnd(100) < 92) await h.doIt('payment.record', { partyId: who, amountMinor: Math.round(lines.reduce((a, l) => a + Math.round(l.quantityMilli * l.unitPriceMinor / 1000), 0) * 1.15 * 0.2), currency: 'ZAR', occurredOn: later, allocate: 'oldest_first' }).catch(() => 0); }
      }
    }
    if (made % 100 === 0) tell(made, Date.now() - t0);
  }
  return { people: people.length, quotes: made };
}
module.exports = { open, shelves, work, rnd, day, FIRST, LAST };
if (require.main === module) (async () => {
  const days = Number(process.argv[2] ?? 60), per = Number(process.argv[3] ?? 1), file = process.argv[4] ?? '/tmp/heavy.db', h = open(), s = await shelves(h);
  console.log(await work(h, s, days, per, (n, ms) => console.log(n, 'quotes', Math.round(ms / 1000), 's', h.count('eng_event'), 'events')));
  if (fs.existsSync(file)) fs.unlinkSync(file); h.db.exec(`VACUUM INTO '${file}'`); console.log('kept in', path.basename(file), h.counts());
})().catch((e) => { console.error(e); process.exit(1); });
