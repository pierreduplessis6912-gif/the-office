// WHAT A PERSON IS APPROVING (branch engine-phase1; docs/decisions/approval-cards.md). TEST of the engine on the test harness (NOT staging, NOT production). Pinned: every action that can wait for approval has a plain title; nothing in what
// waits is dropped quietly (checked on payloads the other suites really produced, tools/fixtures/held-payloads.json); a purchase order shows its lines and total, a delivery its goods, a count its differences; record numbers become names, but
// only for someone who may see them; a long list says how many more there are; a card that cannot be made is left off, never half drawn.
const kit = require('./engine-kit.js');
const SAMPLES = require('./fixtures/held-payloads.json');

const money = (n) => `R${(Math.abs(n) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
/** Every value in a payload that a person could care about, with the text that must be on the card for it. */
function facts(type, payload, engine) {
  const out = [], { INTERNAL, SHOWN_BY } = engine.heldCards;
  const walk = (v, key, path) => {
    if (INTERNAL.includes(key) || key === 'match' || key === 'listed') return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, key, path));
    if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) { if (path === '' && (SHOWN_BY[type] || {})[k] && payload[SHOWN_BY[type][k]] !== undefined) continue; if (key === 'variances' && (k === 'sku' || k === 'differenceMilli' || (k === 'valueMinor' && x === 0))) continue; if (key === 'entered' && k !== 'quantityMilli' && k !== 'unit') continue; walk(x, k, `${path}/${k}`); } return; }
    if (typeof v === 'number' && key.endsWith('Minor')) out.push([key, money(v)]);
    else if (typeof v === 'number' && key.endsWith('Milli')) out.push([key, String(v / 1000)]);
    else if (typeof v === 'number' && key === 'factorMicro') out.push([key, String(v / 1e6)]);
    else if (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)) out.push([key, v.slice(0, 4)]);
    else if (key === 'got') out.push([key, v.replace(/^(?:item|words):/, '')]);   // a need by its key: its name is on the card
    else if (typeof v === 'string' && !['direction', 'method', 'allocate', 'stock'].includes(key)) out.push([key, v.replace(/_/g, ' ')]);
  };
  walk(payload, '', '');
  return out;
}

module.exports = kit.guard('approval cards', async ({ check }) => {
  const eng = kit.loadEngine();
  if (!eng || !eng.heldCards) { check(false, 'the engine exposes the approval cards'); return; }
  const held = eng.capabilities.ENGINE_CONTRACTS.map((c) => c.heldType).filter(Boolean);
  check(held.length > 80 && held.every((t) => typeof eng.heldCards.TITLES[t] === 'string'), `every action that can wait has a plain title (missing: ${held.filter((t) => !eng.heldCards.TITLES[t]).join(' ') || 'none'})`);
  check(Object.keys(eng.heldCards.TITLES).every((t) => held.includes(t)), 'no title names an action that does not exist');
  check(held.every((t) => (SAMPLES[t] || []).length > 0), `every action has a sample payload to be drawn (missing: ${held.filter((t) => !SAMPLES[t]).join(' ') || 'none'})`);

  const ev = (db, t, p) => Number(db.prepare("INSERT INTO eng_event (type, actor_email, contract, contract_version, payload_json) VALUES (?, 'seed@example.com', 'seed', 1, ?) RETURNING id").get(t, JSON.stringify(p)).id);
  const world = (rows) => (db) => {
    kit.seedReceivables()(db);
    db.prepare("INSERT INTO eng_party (kind, name, event_id) VALUES ('organisation', 'Azura', ?)").run(ev(db, 'party.created', { name: 'Azura' }));
    for (const [s, n, u] of [['OAK', 'Oak laminate', 'm2'], ['UND', 'Underlay', 'roll']]) db.prepare('INSERT INTO eng_item (sku, name, unit, event_id) VALUES (?, ?, ?, ?)').run(s, n, u, ev(db, 'item.created', { sku: s, name: n, unit: u }));
    for (const n of ['Store', 'Van']) db.prepare("INSERT INTO eng_location (name, kind, event_id) VALUES (?, 'warehouse', ?)").run(n, ev(db, 'location.created', { name: n }));
    db.prepare("INSERT INTO eng_stock_move (item_id, location_id, kind, quantity_milli, value_minor, occurred_on, event_id) VALUES (1, 1, 'issue', 4000, 40000, '2026-11-02', ?)").run(ev(db, 'stock.issued', { itemId: 1 }));
    db.prepare("INSERT INTO eng_job (party_id, event_id) VALUES (1, ?)").run(ev(db, 'job.created', { partyId: 1, description: 'Lounge floor' }));
    for (const [t, p] of rows) db.prepare("INSERT INTO pending_actions (type, payload, source_transcript, status) VALUES (?, ?, '(test)', 'pending')").run(t, typeof p === 'string' ? p : JSON.stringify(p));
  };
  const cards = async (rows, role = 'owner') => { const r = await kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: world(rows), method: 'GET', path: '/actions/pending', role }); return (((r.result || {}).body || {}).pending || []).slice().sort((a, b) => a.id - b.id); };
  const text = (row) => (row && row.card ? row.card.lines.map((l) => `${l.label}: ${l.value}`).join('\n') : '');

  const all = Object.entries(SAMPLES).flatMap(([t, ps]) => ps.map((p) => [t, p]));
  const drawn = await cards(all);
  check(drawn.length === all.length && drawn.every((r) => r.card && r.card.title === (/"what": ?"card"/.test(JSON.stringify(JSON.parse(r.payload))) ? "Somebody's business card" : /"bankAccounts"/.test(r.payload) ? 'Change your bank details' : eng.heldCards.TITLES[r.type]) && r.card.lines.length > 0), 'every sample gets its card, with its own title');
  drawn.forEach((r, i) => {
    if (all[i][1].what === 'card') return;   // says no place and no money on purpose; pinned in capability-contact-card.test.js
    if (r.type === 'engine.invoice.issue') return;   // holds only the draft's number; pinned below
    const said = text(r).toLowerCase(), lost = facts(r.type, all[i][1], eng).filter(([k, want]) => !(k === 'unit' && want === 'm2' && said.includes('m²')) && !(/^engine\.(price_list\.load|item\.system)$/.test(r.type) && k === 'kind') && !said.includes(String(want).toLowerCase()));
    check(lost.length === 0, `${r.type}: nothing in it is dropped (${lost.map(([k, v]) => `${k}=${v}`).join(', ') || 'all there'})`);
  });
  check(drawn.every((r) => r.card.lines.every((l) => l.label && l.value && !/undefined|null|\[object|NaN/.test(`${l.label} ${l.value}`))), 'no card shows a raw or broken value');

  const PO = { supplierId: 2, orderedOn: '2026-12-22', currency: 'ZAR', lines: [{ description: 'Oak laminate 8 mm', quantityMilli: 40000, unit: 'm2', unitPriceMinor: 18900, taxBp: 1500 }, { description: 'Underlay', quantityMilli: 4000, unit: 'roll', unitPriceMinor: 24500, taxBp: 1500 }], totals: { netMinor: 854000, taxMinor: 128100, grossMinor: 982100 } };
  const [po, link, back, paid, moved] = await cards([['engine.purchase_order.create', PO], ['engine.quotation.link_lines', { quotationId: 1, links: [{ lineNo: 1, itemId: 2 }], lines: [] }], ['engine.stock.reverse', { moveId: 1, reason: 'wrong van', reversedOn: '2026-12-01' }],
    ['engine.payment.record', { partyId: 1, amountMinor: 150000, currency: 'ZAR', occurredOn: '2026-12-01', allocations: [{ documentId: 1, amountMinor: 115000 }] }], ['engine.stock.transfer', { itemId: 1, fromLocationId: 1, toLocationId: 2, quantityMilli: 2000, movedOn: '2026-12-01' }]]);
  check(po.card.title === 'Order from a supplier' && text(po).includes('Supplier: Azura') && text(po).includes('Oak laminate 8 mm: 40 m2 at R189.00') && text(po).endsWith('Total: R9,821.00'), 'an order shows who it is from, every line and the total last');
  check(text(link).includes('Vinyl plank: is Underlay'), 'linking a line says which line and which product');
  check(text(back).includes('Movement: 4 m2 of Oak laminate, out on 2 November 2026'), 'undoing a movement says what moved');
  check(text(paid).includes('Invoice #1: R1,150.00') && text(paid).includes('Not put on anything yet: R350.00'), 'a payment says what it settles and what is left over');
  check(text(moved).includes('From: Store') && text(moved).includes('To: Van') && text(moved).includes('Quantity: 2 m2'), 'a move names both places');
  const [exact] = await cards([['engine.payment.record', { partyId: 1, amountMinor: 115000, currency: 'ZAR', occurredOn: '2026-12-01', allocations: [{ documentId: 1, amountMinor: 115000 }] }]]);
  check(!text(exact).includes('Not put on anything'), 'a payment fully used says nothing is left over');

  const many = { role: 'customer', rows: Array.from({ length: 55 }, (_, i) => ({ kind: 'person', name: `Person ${i + 1}` })) };
  const [long] = await cards([['engine.parties.import', many]]);
  check(text(long).includes('Person 40:') && !text(long).includes('Person 41:') && text(long).includes('And: 15 more, not listed here (55 in all)'), 'a long list says how many more there are');

  // a draft invoice: the request holds only its number, the card shows the draft itself; a draft changed since is said so
  const D = { currency: 'ZAR', issuedOn: '2026-12-22', lines: [{ description: 'Lounge floor', quantityMilli: 1000, unit: 'job', unitPriceMinor: 500000, taxBp: 1500 }] };
  const drafting = (more) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(), before: [{ method: 'POST', path: '/engine/drafts', role: 'accountant', body: { kind: 'invoice', direction: 'sell', partyId: 1 } }, { method: 'PUT', path: '/engine/drafts/1', role: 'accountant', body: { expectedVersion: 1, payload: D } }, { method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'invoice.issue', payload: { draftId: 1, expectedVersion: 2 }, transcript: 'issue it' } }, ...more], method: 'GET', path: '/actions/pending', role: 'accountant' });
  const [inv] = (((await drafting([])).result || {}).body || {}).pending || [];
  check(text(inv).includes('Customer: Mokoena') && text(inv).includes('Lounge floor: 1 job at R5,000.00') && text(inv).endsWith('Total: R5,750.00') && !text(inv).includes('Changed'), 'issuing an invoice shows the draft: who, every line, the total');
  const [stale] = (((await drafting([{ method: 'PUT', path: '/engine/drafts/1', role: 'accountant', body: { expectedVersion: 2, payload: { ...D, issuedOn: '2026-12-23' } } }])).result || {}).body || {}).pending || [];
  check(text(stale).includes('Changed:'), 'a draft changed after the request is said to have changed');

  // who is looking
  const names = eng.heldCards;
  const seen = async (can) => { let out; const w = await kit.makeWorld({}); w.db.exec('PRAGMA foreign_keys=OFF'); w.db.prepare("INSERT INTO eng_party (kind, name, event_id) VALUES ('person', 'Mokoena', 1)").run(); out = await names.heldCard(w.env, 'engine.stock.issue', { partyId: 1, itemId: 1, quantityMilli: 1000, valueMinor: 90000 }, can); return out.lines.map((l) => `${l.label}: ${l.value}`).join('\n'); };
  const blind = await seen(() => false), open = await seen(() => true);
  check(open.includes('Mokoena') && open.includes('R900.00'), 'someone who may see names and values sees them (control)');
  check(!blind.includes('Mokoena') && blind.includes('Customer: #1'), 'a name the person may not see stays a number');
  check(!blind.includes('900.00') && blind.includes('Value: Not shown to you'), 'a stock value the person may not see is said to be hidden, not left out');

  // just one of them (approving on the spot): the same row, and only that row; one that is not waiting, or not this member's to approve, is not given
  const oneOf = async (id, role = 'owner') => { const r = await kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: world([['engine.purchase_order.create', PO], ['engine.stock.release', { reservationId: 9, reason: 'lapsed' }]]), method: 'GET', path: `/actions/pending?id=${id}`, role }); return ((r.result || {}).body || {}).pending || []; };
  const just = await oneOf(1);
  check(just.length === 1 && just[0].id === 1 && text(just[0]).endsWith('Total: R9,821.00'), 'one waiting action can be read by itself, with its whole card');
  check((await oneOf(99)).length === 0 && (await oneOf('1%20OR%201')).length === 0, 'a number that is not waiting gives nothing');
  check((await oneOf(1, 'installer')).length === 0, 'an action this member may not approve is not given by its number either');

  const odd = await cards([['engine.payment.record', 'not json'], ['log_visit', { client: 'Mokoena' }], ['engine.something.new', { brandNewField: 'keep me', deep: { innerThing: 7 } }]]);
  check(odd.length === 3 && odd[0].card === undefined, 'a payload that cannot be read gets no card rather than a half one');
  check(odd[1].card === undefined, 'an action of the earlier system is left as it was');
  check(text(odd[2]).includes('Brand new field: keep me') && text(odd[2]).includes('Inner thing: 7'), 'a field nobody has thought of is drawn from its own name');
});

if (require.main === module) kit.standalone(module.exports);
