// CORRECTING A WAITING ACTION ON ITS CARD (branch engine-phase1; docs/decisions/approval-cards.md, section 7). TEST of the engine on the test harness through the real routes (NOT staging, NOT production). Pinned: a correction approves nothing
// and makes no second action; everything The Office works out is worked out again; nobody approves something other than what they saw; what may not be changed (who, which item, worked out figures, a hidden cost) is refused; the same rules as a
// new request apply; what stood there before is kept.
const kit = require('./engine-kit.js');
const SAMPLES = require('./fixtures/held-payloads.json');

module.exports = kit.guard('correcting a card', async ({ check }) => {
  const eng = kit.loadEngine();
  if (!eng || !eng.cardEdit || !eng.heldEdit) { check(false, 'the engine exposes card editing'); return; }
  const { EDITABLE, editableFields, typedValue, writePath } = eng.cardEdit;
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'party.edit', 'purchase_order.create', 'goods.receive', 'expense.record', 'quotation.create', 'item.create', 'location.create', 'stock.receive', 'stock.adjust', 'supplier_prices.import'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const propose = (capability, payload, role = 'owner') => ({ method: 'POST', path: '/engine/proposals', role, body: { capability, payload, transcript: 'as said' } });
  const confirm = (id, body = {}, role = 'owner') => ({ method: 'POST', path: `/actions/${id}/confirm`, role, body });
  const edit = (id, seen, changes, role = 'owner') => ({ method: 'POST', path: `/actions/${id}/edit-field`, role, body: { seen, changes } });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status;
  const read = async (steps, id, role = 'owner') => (body(await run({ before: steps, method: 'GET', path: `/actions/pending?id=${id}`, role })).pending || [])[0];
  const text = (row) => (row && row.card ? row.card.lines.map((l) => `${l.label}: ${l.value}`).join('\n') : '');
  const fields = (row) => (row && row.card ? row.card.lines.flatMap((l) => l.edit || []) : []);
  const added = (r, t) => (((r.writes || {})[t] || {}).added || []);
  /** Propose, read the card, correct it. Gives the answer, the steps so far (the correction included) and the new card. */
  const fix = async (before, capability, payload, changes, id) => {
    const steps = [...before, propose(capability, payload)], row = await read(steps, id), step = edit(id, row && row.card.seen, changes);
    const r = await run({ before: steps, ...step });
    return { row, r, steps, after: [...steps, step], now: (body(r).pending || [])[0] };
  };

  // ---- 1. the list of what may be corrected ----
  const contracts = Object.fromEntries(eng.capabilities.ENGINE_CONTRACTS.map((c) => [c.heldType, c]));
  check(Object.keys(EDITABLE).every((t) => contracts[t]), 'every editable action exists');
  check(Object.entries(EDITABLE).filter(([t]) => t !== 'engine.delivery.arrive').flatMap(([, ps]) => ps).every((p) => !/Id$|currency|totals|valueMinor|basedOn|taxBp|roles|kind|method|category|direction/.test(p)), 'who or what a record is about, a choice from a list and a worked out figure are never editable (a delivery, whose card is its form, also offers its place and what happened to damaged goods)');
  for (const [type, samples] of Object.entries(SAMPLES)) if (!['engine.delivery.arrive', 'engine.paper.record'].includes(type)) for (const sample of samples) for (const f of editableFields(type, sample, false, (k) => k).filter((x) => x.kind !== 'choice')) {   // a choice is pinned where its answers are
    const next = JSON.parse(JSON.stringify(sample)), typed = typedValue(f, f.kind === 'date' ? '2026-12-24' : f.kind === 'text' ? 'corrected@example.com' : '3');
    if (typed.ok) writePath(next, f.path, typed.value);
    const v = contracts[type].validate(next);
    check(typed.ok && (v.ok || /phone|before|date|VAT|registration|digits|agree|totals/i.test(v.reason)), `${type}: ${f.path} is a field the engine takes back (${v.ok ? 'yes' : v.reason})`);
  }

  // ---- 2. what was typed ----
  const t = (kind, s) => { const v = typedValue({ path: 'x', label: 'It', kind, value: '' }, s); return v.ok ? v.value : null; };
  check(t('money', 'R1 500,50') === 150050 && t('money', '1,500.50') === 150050 && t('money', '1,500') === 150000 && t('money', '15') === 1500 && t('money', '0.5') === 50, 'money is read the ways people type it');
  check(t('money', '1.505') === null && t('money', '-5') === null && t('money', '1,50,0') === null && t('money', 'abc') === null && t('money', '') === null, 'and is never guessed');
  check(t('quantity', '2.5') === 2500 && t('quantity', '2,5') === 2500 && t('quantity', '1,500') === null && t('quantity', '12') === 12000, 'a quantity that could be read two ways is asked for again');
  check(t('date', '2026-02-30') === null && t('date', '2026-12-24') === '2026-12-24' && t('text', '   ') === null && t('number', '30') === 30 && t('number', '3.5') === null, 'a date must exist, words cannot be empty, days are whole');

  // ---- 3. a typo in a name ----
  const P = { kind: 'organisation', name: 'Dlamni Timber', roles: ['supplier'], contact: { phone: '0821234567' } };
  let f = await fix([], 'party.create', P, [{ path: 'name', value: '  Dlamini Timber ' }], 1);
  check(fields(f.row).some((x) => x.path === 'name' && x.kind === 'text' && x.value === 'Dlamni Timber') && fields(f.row).some((x) => x.path === 'contact.phone'), 'the card says which parts can be corrected and what they hold');
  check(f.row.card.lines.every((l) => l.at === undefined), 'and sends no bookkeeping of its own');
  check(status(f.r) === 200 && text(f.now).includes('Name: Dlamini Timber') && !text(f.now).includes('Dlamni') && f.now.id === 1, `a corrected name shows on the same card (${status(f.r)})`);
  check(added(f.r, 'pending_actions').length === 0 && added(f.r, 'eng_party').length === 0, 'correcting approves nothing and makes no second action');
  const kept = added(f.r, 'eng_event');
  check(kept.length === 1 && kept[0].type === 'proposal.edited' && kept[0].proposal_id === 1 && kept[0].actor_email === 'owner@example.com' && JSON.stringify(JSON.parse(kept[0].payload_json).changes) === JSON.stringify([{ path: 'name', from: 'Dlamni Timber', to: 'Dlamini Timber' }]), 'who corrected it, and what stood there before, is kept');
  let r = await run({ before: f.after, ...confirm(1, { seen: f.now.card.seen }) });
  check(status(r) === 200 && added(r, 'eng_party')[0].name === 'Dlamini Timber', 'approving then records the corrected name');
  r = await run({ before: f.after, ...confirm(1, { seen: f.row.card.seen }) });
  check(status(r) === 409 && body(r).error === 'stale' && added(r, 'eng_party').length === 0, 'approving the card as it was BEFORE the correction is refused');
  r = await run({ before: [...f.after, confirm(1, { seen: f.row.card.seen })], ...confirm(1, { seen: f.now.card.seen }) });
  check(status(r) === 200, 'and that refusal leaves it waiting');
  r = await run({ before: f.steps, ...confirm(1) });
  check(status(r) === 200, 'an approval that says nothing about what was seen works as before');
  r = await run({ before: f.after, ...edit(1, f.row.card.seen, [{ path: 'name', value: 'Other' }]) });
  check(status(r) === 409 && body(r).error === 'stale', 'two people correcting at once: the second is told to look again');
  r = await run({ before: [...f.steps, confirm(1)], ...edit(1, f.row.card.seen, [{ path: 'name', value: 'Late' }]) });
  check(status(r) === 409 && !((r.writes || {}).pending_actions), 'something already approved cannot be corrected on its card');
  r = await run({ before: f.steps, ...edit(1, f.row.card.seen, [{ path: 'name', value: 'Dlamni Timber' }]) });
  check(status(r) === 200 && body(r).changed === 0 && added(r, 'eng_event').length === 0, 'saving with nothing changed changes nothing');
  r = await run({ before: f.steps, ...edit(1, f.row.card.seen, [{ path: 'name', value: 'X Timber' }], 'installer') });
  check(status(r) === 403, 'someone who may not approve it may not correct it');
  const w = await kit.makeWorld({}); w.configure({ available: AV });
  const direct = (caps) => eng.heldEdit.editHeld(w.env, { id: 1, type: 'engine.party.create', payload: JSON.stringify(P) }, { email: 'x@example.com', caps }, { seen: 'old', changes: [{ path: 'name', value: 'X' }] });
  check((await direct(['can_know_materials'])).status === 403 && (await direct(['can_manage_invoices'])).body.error === 'stale', 'and the engine checks that itself, whatever the route let through');
  for (const path of ['roles', 'roles.0', 'kind', 'contact', 'nope', '__proto__.x']) { r = await run({ before: f.steps, ...edit(1, f.row.card.seen, [{ path, value: 'customer' }]) }); check(status(r) === 422 && !((r.writes || {}).pending_actions), `${path} cannot be changed on the card`); }
  f = await fix([propose('party.create', { ...P, name: 'Azura' }), confirm(1)], 'party.create', P, [{ path: 'name', value: 'Azura' }], 2);
  check(status(f.r) >= 400 && !((f.r.writes || {}).pending_actions), 'a correction meets the same rules as a new request (a name already taken)');

  // ---- 4. an order: totals ----
  const sup = [propose('party.create', { ...P, name: 'Azura' }), confirm(1)];
  const L = [{ description: 'Laminate', quantityMilli: 10000, unit: 'box', unitPriceMinor: 20000, taxBp: 1500 }, { description: 'Glue', quantityMilli: 1000, unit: 'tub', unitPriceMinor: 10000, taxBp: 1500 }];
  const PO = { supplierId: 2, orderedOn: '2026-11-01', currency: 'ZAR', lines: L };
  f = await fix(sup, 'purchase_order.create', PO, [{ path: 'lines.0.quantityMilli', value: '12' }, { path: 'lines.1.description', value: 'Adhesive' }], 2);
  check(status(f.r) === 200 && text(f.now).includes('Laminate: 12 box at R200.00') && text(f.now).includes('Adhesive: 1 tub') && text(f.now).endsWith('Total: R2,875.00'), 'correcting a quantity works the total out again');
  check((f.row.card.lines.find((l) => l.label === 'Laminate') || {}).edit.map((x) => x.path).join() === 'lines.0.description,lines.0.quantityMilli,lines.0.unitPriceMinor' && !(f.row.card.lines.find((l) => l.label === 'Total') || {}).edit, 'each line offers its own parts; a total offers none');
  r = await run({ before: f.after, ...confirm(2, { seen: f.now.card.seen }) });
  check(status(r) === 200 && added(r, 'eng_document_line')[0].quantity_milli === 12000, 'and the order is placed for the corrected quantity');
  r = await run({ before: f.steps, ...edit(2, f.row.card.seen, [{ path: 'lines.0.quantityMilli', value: '0' }]) });
  check(status(r) === 422 && !((r.writes || {}).pending_actions), 'a quantity of nothing is refused, and the card stands as it was');

  // ---- 5. a payment follows its invoices (invoice 1 owes R1,150.00, invoice 2 R230.00) ----
  const PAY = (amountMinor, allocations) => ({ partyId: 1, amountMinor, currency: 'ZAR', occurredOn: '2026-11-03', method: 'eft', allocations });
  f = await fix([], 'payment.record', PAY(11500, [{ documentId: 1, amountMinor: 11500 }]), [{ path: 'amountMinor', value: '1150' }], 1);
  check(status(f.r) === 200 && text(f.now).includes('Amount: R1,150.00') && text(f.now).includes('Invoice #1: R1,150.00') && !text(f.now).includes('Not put on'), 'a payment typed too small settles the same invoice at the right amount');
  f = await fix([], 'payment.record', PAY(115000, [{ documentId: 1, amountMinor: 115000 }]), [{ path: 'amountMinor', value: '1200' }], 1);
  check(text(f.now).includes('Invoice #1: R1,150.00') && text(f.now).includes('Not put on anything yet: R50.00'), 'never more than the invoice owes; the rest is said');
  f = await fix([], 'payment.record', PAY(138000, [{ documentId: 1, amountMinor: 115000 }, { documentId: 2, amountMinor: 23000 }]), [{ path: 'amountMinor', value: '1200' }], 1);
  check(text(f.now).includes('Invoice #1: R1,150.00') && text(f.now).includes('Invoice #2: R50.00'), 'a smaller payment lets go of the last invoice first');

  // ---- 6. an expense: what was paid follows the slip ----
  const EX = { supplierId: 2, incurredOn: '2026-11-02', method: 'card', category: 'materials', currency: 'ZAR', amountsIncludeTax: true, lines: [{ description: 'Screws', amountMinor: 11500, taxBp: 1500 }], amountPaidMinor: 11500, taxInvoiceHeld: true };
  f = await fix(sup, 'expense.record', EX, [{ path: 'lines.0.amountMinor', value: '230' }], 2);
  check(status(f.r) === 200 && text(f.now).includes('Amount paid: R230.00') && text(f.now).includes('VAT: R30.00') && text(f.now).endsWith('Total: R230.00'), `one amount corrected, and the VAT, total and amount paid follow (${JSON.stringify(body(f.r)).slice(0, 120)})`);

  // ---- 7. goods and stock ----
  const ordered = [...sup, propose('purchase_order.create', PO), confirm(2)];
  const first = await read([...ordered, propose('goods.receive', { orderId: 3, receivedOn: '2026-11-05', lines: [{ lineNo: 1, quantityMilli: 10000 }] })], 3);
  check(Boolean(first), 'control: a delivery waits');
  f = await fix(ordered, 'goods.receive', { orderId: 3, receivedOn: '2026-11-05', lines: [{ lineNo: 1, quantityMilli: 10000 }], note: 'one box damged' }, [{ path: 'lines.0.quantityMilli', value: '9' }, { path: 'note', value: 'One box damaged' }], 3);
  check(status(f.r) === 200 && text(f.now).includes('Laminate: 9 box') && text(f.now).includes('Note: One box damaged'), 'a delivery can be corrected to what really arrived');
  r = await run({ before: f.steps, ...edit(3, f.row.card.seen, [{ path: 'lines.0.quantityMilli', value: '11' }]) });
  check(status(r) === 422 && /only 10 remains/.test(body(r).message), 'and never to more than was ordered');
  r = await run({ before: [...f.steps, propose('goods.receive', { orderId: 3, receivedOn: '2026-11-05', lines: [{ lineNo: 1, quantityMilli: 1000 }] }), confirm(4)], ...edit(3, f.row.card.seen, [{ path: 'lines.0.quantityMilli', value: '5' }]) });
  check(status(r) === 409, 'a correction does not quietly bring an out of date request up to date');

  const stock = [propose('item.create', { sku: 'OAK', name: 'Oak', unit: 'm2' }), confirm(1), propose('location.create', { name: 'Store', kind: 'warehouse' }), confirm(2)];
  const IN = { itemId: 1, locationId: 1, quantityMilli: 10000, receivedOn: '2026-11-05', unitCostMinor: 5000 };
  f = await fix(stock, 'stock.receive', IN, [{ path: 'quantityMilli', value: '8' }], 3);
  check(status(f.r) === 200 && text(f.now).includes('Quantity: 8 m2') && text(f.now).includes('Value: R400.00'), 'stock is valued again at the corrected quantity');
  check(editableFields('engine.stock.receive', SAMPLES['engine.stock.receive'][1], true, (k) => k).every((x) => !/Minor/.test(x.path)) && editableFields('engine.stock.receive', SAMPLES['engine.stock.receive'][1], false, (k) => k).some((x) => x.path === 'unitCostMinor'), 'a cost someone may not see is not offered to them');
  check(editableFields('engine.stock.receive', SAMPLES['engine.stock.receive'][0], false, (k) => k).map((x) => x.path).join() === 'receivedOn', 'a quantity typed in another unit is not half changed');

  // ---- an address: the spot goes with it, or goes away with the old one (docs/decisions/on-the-map.md) ----
  const PIN = '-28.783112,32.037654', NEW = '-29.500001,31.200002', AT = { kind: 'person', name: 'Mrs Ward', roles: ['customer'], contact: { address: '3 Hill Street', mapPin: PIN } }, spots = (r) => JSON.stringify(((fields((body(r).pending || [])[0]).find((x) => x.path === 'contact.address')) || {}).pin);
  f = await fix([], 'party.create', AT, [{ path: 'contact.address', value: '9 New Street' }], 1);
  check(fields(f.row).find((x) => x.path === 'contact.address').pin === PIN && fields(f.row).filter((x) => x.pin !== undefined).length === 1, 'the card says which part is an address, and the spot beside it');
  check(status(f.r) === 200 && spots(f.r) === '""', `another address: the old spot is not there (${spots(f.r)})`);
  f = await fix([], 'party.create', AT, [{ path: 'contact.address', value: '9 New Street' }, { path: 'contact.mapPin', value: NEW }], 1); check(spots(f.r) === JSON.stringify(NEW), 'unless one comes with it');
  f = await fix([], 'party.create', AT, [{ path: 'contact.address', value: '9 New Street' }, { path: 'contact.mapPin', value: PIN }], 1); check(spots(f.r) === JSON.stringify(PIN), 'or the same one is said again');
  f = await fix([], 'party.create', AT, [{ path: 'contact.mapPin', value: '' }], 1); check(spots(f.r) === '""' && text(f.now).includes('3 Hill Street'), 'a spot can be taken off alone');
  f = await fix([], 'party.create', AT, [{ path: 'contact.mapPin', value: 'the back gate' }], 1); check(status(f.r) === 422, 'words are not a spot');
  f = await fix([], 'party.create', P, [{ path: 'contact.mapPin', value: PIN }], 1); check(status(f.r) === 422, 'a spot is only put beside an address that is on the card');
  { const at = editableFields('engine.paper.record', SAMPLES['engine.paper.record'].find((x) => x.what === 'card'), false, (k) => k).filter((x) => x.pin !== undefined); check(at.length === 1 && /address$/.test(at[0].path) && at[0].pin === null, 'a photographed card keeps only the words of an address'); }
  r = await run({ before: [], method: 'POST', path: '/actions/9/edit-field', role: 'owner', body: { seen: 'x', changes: [{ path: 'name', value: 'y' }] } });
  check(status(r) >= 400, 'a number that is not waiting is refused');
});

if (require.main === module) kit.standalone(module.exports);
