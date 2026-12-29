// THE SAME SORT OF THING (docs/decisions/same-sort.md). Pinned: a price list in many colours is read as a few ranges, for any trade; only ranges that could be one thing are asked about; nothing counts as the same until a person approved it; a no is never asked again; suppliers are then held against each other on the whole sort,
// on what was sold; the order page says when another supplier has the same sort for less and changes nothing; it can be said, and where the words leave a choice it is asked.
const kit = require('./engine-kit.js');

module.exports = kit.guard('same sort', async ({ check }) => {
  const J = JSON.stringify, eng = kit.loadEngine(), { facts } = eng, R = kit.bundle('engine/ranges.ts', 'sort-r'), SO = kit.bundle('engine/sorts.ts', 'sort-s'), S = kit.bundle('engine/insight-suppliers.ts', 'sort-i'), I = kit.bundle('engine/interpret.ts', 'sort-int'), SP = kit.bundle('engine/speech.ts', 'sort-sp'), auth = kit.bundle('auth.ts', 'sort-a'), contracts = kit.bundle('capability-contract.ts', 'sort-c'), cards = kit.bundle('engine/held-card.ts', 'sort-h'), integrity = kit.bundle('engine/integrity.ts', 'sort-v');

  // ---- eight made-up lists, 950 products: floors, blinds, trims, glue, turf, decking
  const lists = require('./heavy/catalogue.js').lists, L = Array.isArray(lists) ? lists : lists(); let n = 0;
  const big = L.flatMap((s, i) => (s.products || s.lines || s.rows || s.items).map((p) => ({ itemId: ++n, name: p.name, unit: p.unit, supplierId: i, costMinor: p.pricedPer ? p.costMinor / (p.pack.factorMicro / 1e6) : p.costMinor }))), br = R.rangesOf(big), named = (t) => br.find((r) => r.label === t);
  check(big.length > 900 && br.length < 130 && br.reduce((t, r) => t + r.offers.length, 0) === big.length && new Set(br.flatMap((r) => r.offers.map((o) => o.itemId))).size === big.length, `${big.length} products are ${br.length} ranges, and every product is in one`);
  check(named('Savanna laminate 8mm AC4')?.offers.length === 20 && named('Blockout roller blind')?.offers.length === 16 && named('Translucent roller blind')?.offers.length === 16, 'one board in twenty colours is one range, and two kinds of blind are two');
  check(named('Vinyl adhesive 5L')?.offers.length === 1 && named('Carpet adhesive 5L')?.offers.length === 1, 'two adhesives are not one adhesive in two colours');
  const ba = R.alike(br), pairs = ba.map((x) => [x.a.label, x.b.label].sort().join(' = '));
  check(ba.length > 0 && ba.length <= 12 && pairs.includes('Midlands vinyl click 0.3mm = Tides vinyl click') && ba.every((x) => /click/.test(x.a.label) === /click/.test(x.b.label)), `only a handful is worth asking, and click is never put beside stick-down (${J(pairs)})`);
  const of = (name, unit, supplierId, costMinor) => ({ itemId: ++n, name, unit, supplierId, costMinor }), two = (a, b) => R.alike(R.rangesOf([a, b, of('Something else', 'each', 1, 5), of('Another thing', 'each', 2, 9)])).length;
  check(two(of('Click oak 5 mm', 'm2', 1, 20000), of('Natural oak SPC 5.0', 'm2', 2, 23000)) === 1, '5 mm and 5.0 are one size');
  check(two(of('Foam underlay 3mm', 'm2', 1, 2000), of('Foam underlay 5 mm', 'm2', 2, 2100)) === 0 && two(of('PVC pipe 110mm', 'm', 1, 9000), of('PVC pipe 110mm', 'length', 2, 9000)) === 0 && two(of('Wall paint white', 'litre', 1, 9000), of('Wall paint white', 'litre', 2, 30000)) === 0, 'another size, another unit, or three times the price is not asked');
  check(two(of('Copper pipe 15mm', 'm', 1, 9000), of('Pipe copper 15 mm', 'm', 2, 8000)) === 1, 'a plumber, with the words the other way round');

  // ---- a small business
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, T = eng.capabilities.businessToday(), row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first();
  const propose = (p, member = owner, capability = 'item.sort.set') => contracts.proposeCapability(w.env, { capability, payload: p, transcript: 't', member }), confirm = async (id) => { const a = await row('SELECT id, type, payload FROM pending_actions WHERE id = ?', id); return contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); };
  const cardOf = async (id) => { const a = await row('SELECT * FROM pending_actions WHERE id = ?', id); return (await cards.withCards(w.env, [{ ...a, payload: JSON.parse(a.payload) }], owner.caps, owner.email))[0].card; }, doIt = async (p, c) => { const h = await propose(p, owner, c); if (h.status !== 'held') return h; const r = await confirm(h.actionId); return r.body.outcome ?? r.body; };
  const party = async (name, role) => (await facts.recordParty(w.env, { kind: 'organisation', name, roles: [role] }, CTX)).id, cust = await party('Mrs Naidoo', 'customer'), um = await party('Umvoti Supplies', 'supplier'), berg = await party('Berg River Floors', 'supplier');
  const item = async (sku, name, unit, preferredSupplierId) => (await facts.createItem(w.env, { sku, name, unit, ...(preferredSupplierId ? { preferredSupplierId } : {}) }, CTX)).itemId, list = (supplierId, on, rows) => facts.importSupplierPrices(w.env, { supplierId, effectiveFrom: on, source: 'manual', currency: 'ZAR', rows }, CTX);
  const cols = ['Kiaat', 'Teak', 'Smoke', 'Natural'], mid = [], tide = []; for (const c of cols) { mid.push(await item(`M-${c}`, `Midlands ${c} vinyl click 5mm`, 'm2', um)); tide.push(await item(`T-${c}`, `Tides ${c} vinyl click 5mm`, 'm2', berg)); }
  const foamA = await item('FA', 'Foam underlay 2mm', 'm2', um), foamB = await item('FB', 'Underlay foam 2mm', 'm2', berg), tubA = await item('GA', 'Vinyl glue 5L', 'tub', um), tubB = await item('GB', 'Vinyl glue 20L', 'tub', berg);
  await list(um, '2025-01-01', [...mid.map((itemId) => ({ itemId, unit: 'm2', costMinor: 20000 })), { itemId: foamA, unit: 'm2', costMinor: 2000 }, { itemId: tubA, unit: 'tub', costMinor: 20000 }]); await list(berg, '2025-01-01', [...tide.map((itemId) => ({ itemId, unit: 'm2', costMinor: 24000 })), { itemId: foamB, unit: 'm2', costMinor: 2200 }, { itemId: tubB, unit: 'tub', costMinor: 30000 }]);
  const day = (back) => new Date(Date.parse(`${T}T00:00:00Z`) - back * 86400000).toISOString().slice(0, 10), sell = (itemId, name, q, price) => facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: cust, currency: 'ZAR', issuedOn: day(90), lines: [{ description: name, quantityMilli: q * 1000, unit: 'm2', unitPriceMinor: price, taxBp: 1500 }], terms: { lineItems: [{ lineNo: 1, itemId }] } }, CTX);
  await sell(mid[0], 'Midlands Kiaat', 10, 40000); await sell(tide[1], 'Tides Teak', 30, 40000);
  const span = { supplierId: um, otherId: berg, from: day(700), to: T };
  let c = await S.compareSuppliers(w.env, span, T); check(c.rows.length === 0 && c.alike === 2 && /2 things look alike under other names: say whether they are the same sort/.test(c.says), `before anybody said so nothing is compared, and it says why (${c.says})`);
  let asks = await SO.sortAsks(w.env, T); check(asks.length === 2 && asks[0].name === 'Vinyl click 5mm' && J(asks[0].itemIds.slice().sort((a, b) => a - b)) === J([...mid, ...tide].sort((a, b) => a - b)) && asks[0].worthMinor === 1600000 && asks[1].worthMinor === 0, `what sells is asked first, all colours in one question; a 5 litre tub is not a 20 litre one (${J(asks.map((a) => [a.name, a.itemIds.length, a.worthMinor]))})`);
  const events = async () => (await row('SELECT COUNT(*) AS n FROM eng_event')).n, e0 = await events(); await SO.sortAsks(w.env, T); check(await events() === e0 && (await SO.allSorts(w.env)).length === 0, 'asking records nothing');

  // ---- refused
  const no = async (p, says, why, m) => { const r = await propose(p, m); check(r.status === 'refused' && says.test(J(r)), `refused: ${why} (${J(r).slice(0, 220)})`); };
  await no({ name: 'Glue', itemIds: [tubA, tubB] }, /not the same size, so a price for one tub/, 'tubs of two sizes'); await no({ name: 'Mixed', itemIds: [mid[0], tubA] }, /cannot be held against each other/, 'two units'); await no({ name: 'One', itemIds: [mid[0]] }, /2 to 400/, 'one product'); await no({ name: '', itemIds: mid }, /name/, 'no name'); await no({ sortId: 99, off: true }, /no such sort/, 'a sort that is not there');
  await no({ name: 'x', itemIds: [mid[0], 9999] }, /not on the books/, 'a product that is not there'); await no({ name: 'x', itemIds: mid }, /./, 'somebody who may not', { email: 's@example.com', caps: ['can_make_quotes'] });

  // ---- told once
  const h = await propose({ name: 'Vinyl click 5mm', itemIds: asks[0].itemIds }), text = (await cardOf(h.actionId)).lines.map((l) => `${l.label}: ${l.value}`).join('\n');
  check(/Umvoti Supplies: Midlands Kiaat vinyl click 5mm; .*; and 1 more/.test(text) && /They charge: R200.00 for one m², before VAT/.test(text) && /Berg River Floors: Tides/.test(text) && !/undefined|NaN|itemIds/.test(text), `the card shows whose products they are and what they cost (${text})`);
  check((await SO.allSorts(w.env)).length === 0, 'and nothing counts before the yes'); const made = (await confirm(h.actionId)).body.outcome; check(made.sortId > 0 && (await SO.allSorts(w.env))[0].itemIds.length === 8, 'after it, it is remembered');
  c = await S.compareSuppliers(w.env, span, T);
  // 40 m2 sold for R16 000: at Umvoti's R200 it cost R8 000, at Berg River's R240 it cost R9 600
  check(c.rows.length === 1 && c.rows[0].name === 'Vinyl click 5mm' && J([c.rows[0].soldForMinor, c.rows[0].costMinor, c.percent, c.rows[0].sort.products]) === J([1600000, [800000, 960000], [50, 40], [4, 4]]) && c.alike === 1, `held together on all that was sold, whoever it came from (${J([c.rows, c.percent])})`);
  check(/one sort \(Vinyl click 5mm\) you can get from both/.test(c.says) && c.notes.some((x) => /because you said it is the same sort: 4 from Umvoti Supplies and 4 from Berg River Floors/.test(x)) && c.notes.some((x) => /One more thing looks alike/.test(x)), `and it says so (${c.says} ${J(c.notes)})`);
  await list(um, day(30), mid.map((itemId) => ({ itemId, unit: 'm2', costMinor: 30000 }))); c = await S.compareSuppliers(w.env, span, T); check(c.better === 1 && c.now[1] === 40 && c.over[0].percent[0] === 50 && /^Berg River Floors leaves you 40c/.test(c.says), `a price that went up since is seen on the sort too (${c.says})`);
  await no({ name: 'Another', itemIds: [mid[0], foamA] }, /already in \\"Vinyl click 5mm\\"/, 'a product in two sorts'); await no({ name: 'vinyl click 5MM', itemIds: [foamA, foamB] }, /already a sort called/, 'one name twice');

  // ---- a no is kept
  const foam = (await SO.sortAsks(w.env, T))[0];
  await facts.recordNotAlike(w.env, { a: foam.sides[0].items.map((x) => x.id), b: foam.sides[1].items.map((x) => x.id) }, CTX); check(foam.name === 'Foam underlay 2mm' && (await SO.sortAsks(w.env, T)).length === 0, 'said once that it is not the same, it is not asked again');
  check(SO.checkNotAlike({ a: [1], b: [1] }).ok === false && SO.checkNotAlike({ a: [], b: [1] }).ok === false && SO.checkNotAlike({ a: [1], b: [2], c: 1 }).ok === false, 'a broken no is refused');
  const gate = (m, path) => auth.ROUTE_RULES.filter((r) => r.method === m && r.path.test(path)).flatMap((r) => r.anyOf); check(J([gate('GET', '/engine/sorts'), gate('POST', '/engine/sorts/no')]) === '[["can_manage_invoices"],["can_manage_invoices"]]', 'only whoever may buy sees or answers it');

  // ---- a new colour, a third supplier, and the order
  const extra = []; for (const x of ['Kiaat', 'Teak', 'Ash']) extra.push(await item(`H-${x}`, `Harbour ${x} vinyl click 5mm`, 'm2')); const har = await party('Harbour Trading', 'supplier'); await list(har, '2025-01-01', extra.map((itemId) => ({ itemId, unit: 'm2', costMinor: 22000 })));
  asks = await SO.sortAsks(w.env, T); check(asks.length >= 1 && asks.every((a) => a.into?.id === made.sortId && a.itemIds.length === 11 && a.name === 'Vinyl click 5mm'), `a third supplier is asked for the sort that is there (${J(asks.map((a) => [a.name, a.into, a.itemIds.length]))})`);
  const quote = (await doIt({ partyId: cust, issuedOn: T, currency: 'ZAR', lines: [{ description: 'Midlands Teak', quantityMilli: 20000, unit: 'm2', unitPriceMinor: 45000, taxBp: 1500 }], lineItems: [{ lineNo: 1, itemId: mid[1] }] }, 'quotation.create')).documentId; await doIt({ quotationId: quote }, 'quotation.accept');
  const mat = async () => (await eng.operations.invokeRead(w.env, owner, 'quotes.material', { quotationId: quote })).result.rows[0]; let m = await mat();
  check(m.alike?.name === 'Tides Teak vinyl click 5mm' && m.alike.supplier === 'Berg River Floors' && m.alike.percent === 20 && m.buy.supplierId === um, `ordering says who has the same sort for less, in the same colour, and changes nothing (${J(m.alike)})`);
  await list(berg, T, tide.map((itemId) => ({ itemId, unit: 'm2', costMinor: 29500 }))); m = await mat(); check(m.alike === null, 'a difference too small to matter is not said');

  // ---- changed and ended
  const ch = await propose({ sortId: made.sortId, name: 'Click vinyl', itemIds: [...mid, ...tide.slice(1), extra[0]] }), ct = (await cardOf(ch.actionId)).lines.map((l) => `${l.label}: ${l.value}`).join('\n'); check(/It was called: Vinyl click 5mm/.test(ct) && /Added: 1 product/.test(ct) && /Taken out: 1 product/.test(ct), `what changes is on the card (${ct})`); await confirm(ch.actionId); check((await SO.allSorts(w.env)).length === 1 && (await SO.allSorts(w.env))[0].name === 'Click vinyl', 'it is the same sort under its new name');
  const seen = (await eng.operations.invokeRead(w.env, owner, 'item_sorts.find', {})).result; check(seen.sorts[0].from.length === 3 && seen.sorts[0].from.every((f) => f.supplier && f.items.length) && typeof seen.askCount === 'number', `the page reads both what is remembered and what to ask (${J(seen.sorts[0].from.map((f) => [f.supplier, f.items.length]))})`);
  await doIt({ sortId: made.sortId, off: true }); check((await SO.allSorts(w.env)).length === 0 && (await S.compareSuppliers(w.env, span, T)).rows.length === 0, 'ended, they are different things again');

  // ---- said
  const hear = async (one, other, said, name) => { const o = await I.runSpeech(w.env, owner, SP.speechFor('item.sort.set'), { one, other, ...(name ? { name } : {}) }, said, T, { capability: 'item.sort.set', interpreter: 'model' }, undefined, true), id = o.actionId ?? o.outcome?.actionId; return { o, held: id ? JSON.parse((await row('SELECT payload FROM pending_actions WHERE id = ?', id)).payload) : null, says: o.message ?? o.outcome?.message ?? '' }; };
  let s = await hear('Midlands click from Umvoti', 'Tides click from Berg River', 'Midlands click from Umvoti is the same sort of thing as Tides click from Berg River'); check(s.held?.itemIds.length === 8 && s.held.name === 'Vinyl click 5mm', `two ranges, by a part of their names (${J(s).slice(0, 300)})`);
  s = await hear('Midlands click', 'the click vinyl', 'Midlands click is the same as the click vinyl'); check(!s.held && /^Which do you mean by "the click vinyl": .*Tides.*or/.test(s.says), `a name that fits several is asked (${s.says})`);
  s = await hear('Midlands click', 'Zanzibar planks', 'Midlands click is the same as Zanzibar planks'); check(!s.held && /No supplier has anything called "Zanzibar planks"/.test(s.says), `a name nobody has is said (${s.says})`);
  for (const t of ['Midlands click is not the same as Tides click', 'is Midlands click the same as Tides click?', 'Midlands click and Tides click']) { s = await hear('Midlands click', 'Tides click', t); check(!s.held, `"${t}" holds nothing`); }
  s = await hear('Midlands click', 'Tides click', 'Midlands click and Tides click are the same, call it budget click', 'budget click'); check(s.held?.name === 'budget click', 'with a name of their own');
  const v = await integrity.verifyIntegrity(w.env); check(v.ok !== false && !(v.problems ?? v.violations ?? []).length, `the books still add up (${J(v).slice(0, 200)})`);
});
if (require.main === module) kit.standalone(module.exports);
