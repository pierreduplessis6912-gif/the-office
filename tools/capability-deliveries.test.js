// A DELIVERY ARRIVED (branch engine-phase1; docs/decisions/deliveries.md). TEST of the engine on the test harness through the real routes (NOT staging, NOT production). Pinned: one approval receives the good goods and puts them into stock; what
// was damaged or wrong is neither received nor stocked, keeps its reason and photos, stays waiting on the order and is listed until it is put right; the card is the form; a photo is only ever a delivery's own; all of it is recorded or none.
const kit = require('./engine-kit.js');

module.exports = kit.guard('deliveries', async ({ check }) => {
  const eng = kit.loadEngine();
  if (!eng || !eng.deliveries) { check(false, 'the engine exposes deliveries'); return; }
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'location.create', 'purchase_order.create', 'purchase_order.cancel', 'purchase_orders.find', 'goods.receive', 'delivery.arrive', 'supplier_invoice.record', 'stock.receive_delivery', 'stock.receive', 'stock.on_hand', 'attention.find'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec });
  const propose = (capability, payload, role = 'accountant') => ({ method: 'POST', path: '/engine/proposals', role, body: { capability, payload, transcript: 'as said' } });
  const confirm = (id, body = {}, role = 'accountant') => ({ method: 'POST', path: `/actions/${id}/confirm`, role, body });
  const get = (path, role = 'accountant') => ({ method: 'GET', path, role });
  const body = (r) => ((r.result || {}).body) || {}, status = (r) => (r.result || {}).status;
  const added = (r, t) => (((r.writes || {})[t] || {}).added || []);
  const card = async (steps, id) => ((body(await run({ before: steps, ...get(`/actions/pending?id=${id}`) })).pending || [])[0] || {}).card || { lines: [] };
  const value = (c, label) => (c.lines.find((l) => l.label === label) || {}).value;
  const edit = (id, seen, changes) => ({ method: 'POST', path: `/actions/${id}/edit-field`, role: 'accountant', body: { seen, changes: Object.entries(changes).map(([path, v]) => ({ path, value: v })) } });
  const why = (r) => `${status(r)} ${JSON.stringify(body(r)).slice(0, 170)}`;

  // the world: Azura (party 2), laminate by the box, trims that are not a stock item, a stock-tracked-by-lot tile; two places; an order of 10 boxes, 4 trims and 6 tiles
  let n = 0; const W = []; const seed = (c, p) => { W.push(propose(c, p), confirm(++n)); };
  seed('party.create', { kind: 'organisation', name: 'Azura', roles: ['supplier'] });
  seed('item.create', { sku: 'LAM', name: 'Laminate', unit: 'm2', units: [{ name: 'Box', factorMicro: 2400000 }] });
  seed('item.create', { sku: 'TIL', name: 'Tile', unit: 'each', tracksLots: true });
  seed('location.create', { name: 'Store', kind: 'warehouse' });
  seed('location.create', { name: 'Van', kind: 'vehicle' });
  const L = (description, quantityMilli, unit, unitPriceMinor) => ({ description, quantityMilli, unit, unitPriceMinor, taxBp: 1500 });
  seed('purchase_order.create', { supplierId: 2, orderedOn: '2026-11-01', currency: 'ZAR', lines: [L('Laminate', 10000, 'Box', 48000), L('Trims', 4000, 'length', 5000), L('Tile', 6000, 'each', 1000)], lineItems: [{ lineNo: 1, itemId: 1 }, { lineNo: 3, itemId: 2 }] });
  const order = (((body(await run({ before: W, ...get('/engine/purchase-orders?status=any') })).result) || {}).orders || [])[0] || {}, O = order.id, id = n + 1;
  check(Boolean(O), 'control: the order is there');
  const view = async (steps, doc = O) => (body(await run({ before: steps, ...get(`/engine/records/document/${doc}`) })).result) || {};
  const attention = async (steps) => ((body(await run({ before: steps, ...get('/engine/attention?today=2026-11-10') })).result || {}).items || []).filter((i) => i.kind === 'delivery_problem');

  // ---- 1. one tap: everything still to come arrived ----
  const start = propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-05' });
  let r = await run({ before: W, ...start });
  check(status(r) === 200 && body(r).status === 'held' && added(r, 'eng_document').length === 0 && added(r, 'eng_stock_move').length === 0, `starting a delivery is held and records nothing (${why(r)})`);
  let c = await card([...W, start], id);
  check(c.title === 'A delivery arrived' && value(c, 'Laminate') === '10 Box arrived, into stock' && value(c, 'Trims') === '4 length arrived' && value(c, 'Goes into') === 'Store', `the card says what one approval will do (${JSON.stringify(c.lines.map((l) => l.value))})`);
  check(value(c, 'Tile') === '6 each arrived, not in stock yet: it needs its lot number', 'goods that need a lot number are received but said not to be in stock');
  check(Array.isArray(c.photos) && c.photos.length === 0, 'the card can take photos');
  r = await run({ before: [...W, start], ...confirm(id, { seen: c.seen }) });
  check(status(r) === 200 && added(r, 'eng_document').length === 1 && added(r, 'eng_stock_move').length === 1 && added(r, 'eng_stock_move')[0].quantity_milli === 24000, `one approval receives the goods and puts them into stock, in the stock's own unit (${why(r)})`);
  check(added(r, 'eng_event').filter((e) => e.type === 'delivery.arrived').length === 1, 'and keeps the delivery');
  check((await view([...W, start, confirm(id)])).fields.find((f) => f.key === 'status').value === 'received' && (await attention([...W, start, confirm(id)])).length === 0, 'the order is complete and nothing needs attention');

  // ---- 2. one box damaged, said on the card ----
  const line = c.lines.find((l) => l.label === 'Laminate');
  check(line.edit.map((e) => `${e.path}:${e.kind}`).join() === 'lines.0.arrivedMilli:quantity,lines.0.badMilli:quantity,lines.0.fate:choice,lines.0.note:text' && line.edit[2].options.map((o) => o.value).join() === ',sent_back,kept' && line.edit[3].optional === true, 'the line asks how much came, how much was damaged or wrong, what happened to it, and a note');
  const place = c.lines.find((l) => l.label === 'Goes into').edit[0];
  check(place.options.map((o) => o.label).join() === 'Store,Van' && place.value === String(place.options[0].value), 'and where it goes');
  r = await run({ before: [...W, start], ...edit(id, c.seen, { 'lines.0.badMilli': '1' }) });
  check(status(r) === 422 && /what happened/.test(body(r).message), 'damaged goods need an answer: sent back, or kept');
  r = await run({ before: [...W, start], ...edit(id, c.seen, { 'lines.0.badMilli': '11', 'lines.0.fate': 'kept' }) });
  check(status(r) === 422, 'more cannot be damaged than arrived');
  r = await run({ before: [...W, start], ...edit(id, c.seen, { 'lines.0.arrivedMilli': '12' }) });
  check(status(r) === 422 && /Only 10 Box/.test(body(r).message), 'more than was ordered is refused, with what to do');
  r = await run({ before: [...W, start], ...edit(id, c.seen, { 'lines.0.fate': 'eaten' }) });
  check(status(r) === 422, 'only the answers offered are taken');
  const said = edit(id, c.seen, { 'lines.0.arrivedMilli': '9', 'lines.0.badMilli': '1', 'lines.0.fate': 'kept', 'lines.0.note': 'corner crushed', locationId: place.options[1].value, note: 'Driver signed', deliveryNote: 'DN-7' });
  r = await run({ before: [...W, start], ...said });
  let now = ((body(r).pending || [])[0] || {}).card || { lines: [] };
  check(value(now, 'Laminate') === '9 Box arrived, 1 damaged or wrong, kept to claim (corner crushed), 8 into stock, 1 still to come', `the card says it back (${value(now, 'Laminate') || why(r)})`);
  check(value(now, 'Goes into') === 'Van' && value(now, 'Note') === 'Driver signed' && value(now, 'Delivery note number') === 'DN-7', 'with the place, the note and the delivery note number');
  const bad = [...W, start, said];
  r = await run({ before: bad, ...confirm(id, { seen: now.seen }) });
  const moves = added(r, 'eng_stock_move'), ev = JSON.parse((added(r, 'eng_event').find((e) => e.type === 'delivery.arrived') || { payload_json: '{}' }).payload_json);
  check(status(r) === 200 && moves.length === 1 && moves[0].quantity_milli === 19200 && moves[0].location_id === Number(place.options[1].value) && moves[0].value_minor === 384000, `only the good boxes go into stock, at their own cost (${why(r)})`);
  check(added(r, 'eng_document_line').find((l) => l.description === 'Laminate').quantity_milli === 8000 && ev.lines[0].badMilli === 1000 && ev.lines[0].note === 'corner crushed', 'only the good boxes are received; the damaged one is kept with its reason');
  const done = [...bad, confirm(id)];
  let v = await view(done);
  check(v.collections.progress[0].remainingMilli === 2000 && v.collections.problems.length === 1 && v.collections.problems[0].what === '1 Box of Laminate damaged or wrong' && v.collections.problems[0].now === 'kept to claim', 'the order still waits for the damaged and the missing box, and says what was wrong');
  let a = await attention(done);
  check(a.length === 1 && a[0].title === 'Azura still has to put right 1 Box of Laminate' && a[0].ref.id === O, 'and it is listed under what needs attention');
  const bill = (q) => propose('supplier_invoice.record', { supplierId: 2, invoicedOn: '2026-11-06', dueOn: '2026-12-06', currency: 'ZAR', supplierInvoiceNumber: 'V-1', orderId: O, category: 'materials', taxInvoiceHeld: true, lines: [{ orderLineNo: 1, description: 'Laminate', quantityMilli: q, unit: 'Box', unitPriceMinor: 48000, taxBp: 1500 }] });
  const payloadOf = (x) => String((added(x, 'pending_actions')[0] || {}).payload || '');
  check(/"status":"variance"/.test(payloadOf(await run({ before: done, ...bill(9000) }))) && /"status":"matched"/.test(payloadOf(await run({ before: done, ...bill(8000) }))), 'a bill that charges for the damaged box does not agree with the order; one for the good boxes does');

  // ---- 3. put right ----
  const replaced = [...done, propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-08', lines: [{ lineNo: 1, arrivedMilli: 2000 }] }), confirm(id + 1)];
  check((await attention(replaced)).length === 0 && (await view(replaced)).collections.problems.length === 1, 'when the replacement arrives it is no longer listed; the order keeps the story');
  const one = [...done, propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-08', lines: [{ lineNo: 1, arrivedMilli: 1000 }] }), confirm(id + 1)];
  check((await attention(one)).length === 1, 'the missing box arriving does not settle the damaged one');
  const only = (q, bad = 0) => propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-08', lines: [{ lineNo: 1, arrivedMilli: q, ...(bad ? { badMilli: bad, fate: 'sent_back' } : {}) }] });
  const openStill = [...W, only(10000, 1000), confirm(id)];
  check((await attention(openStill)).length === 1 && (await attention([...openStill, only(1000), confirm(id + 1)])).length === 0, 'a replacement settles it while the order still waits for other goods');
  const cancelled = [...done, propose('purchase_order.cancel', { orderId: O, reason: 'credited', cancelledOn: '2026-11-09' }), confirm(id + 1)];
  check((await attention(cancelled)).length === 0, 'cancelling the rest of the order settles it too');

  // ---- 4. nothing good came ----
  const none = [...W, propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-05', lines: [{ lineNo: 1, arrivedMilli: 10000, badMilli: 10000, fate: 'sent_back', note: 'wrong colour' }] })];
  r = await run({ before: none, ...confirm(id) });
  check(status(r) === 200 && added(r, 'eng_document').length === 0 && added(r, 'eng_stock_move').length === 0 && added(r, 'eng_event').some((e) => e.type === 'delivery.arrived'), `a delivery sent back whole is kept, with no receipt and no stock (${why(r)})`);
  a = await attention([...none, confirm(id)]);
  check(a.length === 1 && /sent back: wrong colour/.test(a[0].detail), 'and still has to be put right');
  r = await run({ before: W, ...propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-05', lines: [{ lineNo: 1, arrivedMilli: 0 }] }) });
  check(status(r) >= 400, 'a delivery on which nothing arrived is not one');

  // ---- 5. refusals ----
  for (const [p, what] of [[{ orderId: 999 }, 'an order that does not exist'], [{ receivedOn: '2026-10-01' }, 'a day before the order'], [{ locationId: 99 }, 'a place that does not exist'], [{ lines: [{ lineNo: 9, arrivedMilli: 1000 }] }, 'a line the order does not have'], [{ photos: [1] }, 'a photo that was not kept for a delivery'], [{ price: 1 }, 'a field nobody declared']]) {
    r = await run({ before: W, ...propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-05', ...p }) }); check(status(r) >= 400 && added(r, 'pending_actions').length === 0, `${what} is refused`);
  }
  r = await run({ before: W, ...propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-05' }, 'installer') });
  check(status(r) === 403, 'someone who may not put stock away cannot use the one card');
  r = await run({ before: [...W, start, propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-05', lines: [{ lineNo: 2, arrivedMilli: 1000 }] }), confirm(id + 1)], ...confirm(id) });
  check(status(r) === 409 && added(r, 'eng_document').length === 0, 'the same delivery cannot be taken in twice from two cards');

  r = await run({ before: [...W, only(10000), propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-08', lines: [{ lineNo: 2, arrivedMilli: 1000 }] }), confirm(id + 1)], ...confirm(id) });
  check(status(r) === 409 && body(r).error === 'stale', 'a card started before the order changed is started again, even for other goods');

  // ---- 6. photos ----
  const pic = { photo: { name: 'b.jpg', type: 'image/jpeg', text: 'JPEG' }, intent: 'evidence' };
  const shoot = (role = 'accountant', form = pic) => ({ method: 'POST', path: '/engine/capture/photo', role, form });
  r = await run({ before: [...W, start], ...shoot() });
  const P = body(r).captureId;
  check(status(r) === 200 && body(r).status === 'kept' && Number.isInteger(P) && r.aiCalls.length === 0 && String((added(r, 'captures')[0] || {}).r2_key).startsWith('engine-captures/evidence/'), `a photo is kept as it is, and no model looks at it (${why(r)})`);
  const shot = [...W, start, shoot()], put = edit(id, c.seen, { 'photos.add': String(P) });
  r = await run({ before: shot, ...put }); now = ((body(r).pending || [])[0] || {}).card || { lines: [] };
  check(status(r) === 200 && JSON.stringify(now.photos) === JSON.stringify([P]), `it goes on the card (${why(r)})`);
  r = await run({ before: [...shot, put], ...edit(id, now.seen, { 'photos.remove': String(P) }) });
  check(status(r) === 200 && (body(r).pending || [])[0].card.photos.length === 0, 'and can be taken off');
  v = await view([...shot, put, confirm(id)]);
  check(v.collections.photos && v.collections.photos[0].photoId === P, 'once approved, the order shows it');
  r = await run({ before: shot, ...get(`/engine/evidence?photoId=${P}`) });
  check(status(r) === 200, `someone who may see orders can look at it (${why(r)}, ${r.threw})`);
  r = await run({ before: shot, ...get(`/engine/evidence?photoId=${P}`, 'sales') });
  const sales = eng.permissions.permissionsFor(kit.bundle('auth.ts', 'auth').ROLE_CAPABILITIES.sales || []).has('purchase.read');
  check(status(r) === (sales ? 200 : 404), 'and nobody else');
  const other = [...W, start, shoot('accountant', { photo: pic.photo, caption: '' })];
  r = await run({ ai: [{ match: /Describe/, raw: true, reply: { choices: [{ message: { content: 'x' } }] } }], before: other, ...get(`/engine/evidence?photoId=${P}`) });
  check(status(r) === 404, 'a photo sent for something else is never given out here');
  r = await run({ before: [...W, start], ...edit(id, c.seen, { 'photos.add': '1' }) });
  check(status(r) >= 400 && !((r.writes || {}).pending_actions), 'and cannot be put on a delivery');

  // ---- 7. what a photo shows, and one added after the delivery was recorded ----
  {
  const c = await card([...W, start], id);
  check(JSON.stringify(c.photoKinds) === JSON.stringify([{ value: 'signed', label: 'Signed delivery note' }, { value: 'damage', label: 'Damage' }]), `the card asks for the signed note and for damage (${JSON.stringify(c.photoKinds)})`);
  const bad = edit(id, c.seen, { 'lines.0.badMilli': '1', 'lines.0.fate': 'kept' }), hurt = await card([...shot, bad], id); check((hurt.photoKinds || []).map((k) => k.label).join() === 'Signed delivery note,Damage: Laminate', `a line that is damaged is named (${JSON.stringify(hurt.photoKinds)})`);
  const tag = edit(id, hurt.seen, { 'photos.add': `${P}|damage:1` }), tagged = await card([...shot, bad, tag], id); check((tagged.photoLabels || {})[P] === 'Damage: Laminate' && !/photoOf/.test(JSON.stringify(tagged.lines)), `the photo says what it shows (${JSON.stringify(tagged.photoLabels)})`);
  r = await run({ before: shot, ...edit(id, c.seen, { 'photos.add': `${P}|a selfie` }) }); check(status(r) === 422, 'only what a photo of a delivery can show'); r = await run({ before: [...shot, bad, tag], ...edit(id, tagged.seen, { 'photos.remove': String(P) }) }); check(status(r) === 200 && Object.keys((body(r).pending || [])[0].card.photoLabels || {}).length === 0, 'taken off, its words go too');
  const done = [...shot, bad, tag, confirm(id, { seen: tagged.seen })]; v = await view(done); check(v.collections.photos[0].label === 'Damage: Laminate' && (v.collections.photoKinds || []).some((k) => k.value === 'signed'), `the order shows the photo with its words, and that more can be added (${JSON.stringify(v.collections.photos)})`);
  const again = shoot('accountant', { photo: { name: 'n.jpg', type: 'image/jpeg', text: 'NOTE' }, intent: 'evidence' }); r = await run({ before: done, ...again }); const N = body(r).captureId, later = (x = {}, role = 'accountant') => ({ method: 'POST', path: '/engine/deliveries/photo', role, body: { documentId: O, photoId: N, of: 'signed', ...x } });
  r = await run({ before: [...done, again], ...later() }); check(status(r) === 200 && added(r, 'eng_event').length === 1 && added(r, 'eng_event')[0].type === 'delivery.photo_added' && added(r, 'eng_stock_move').length === 0 && added(r, 'pending_actions').length === 0, `the signed note is kept at once, and changes no figure (${why(r)})`);
  v = await view([...done, again, later()]); check(v.collections.photos.map((x) => x.label).join() === 'Damage: Laminate,Signed delivery note', `both are on the order (${JSON.stringify(v.collections.photos)})`); const receipt = (await run({ before: done, ...get('/engine/purchase-orders?status=any') }), added(await run({ before: [...shot, bad, tag], ...confirm(id, { seen: tagged.seen }) }), 'eng_document')[0] || {}).id; v = await view([...done, again, later({ documentId: receipt })], receipt); check((v.collections.photos || []).length === 2, `and on the delivery's own page (${receipt}, ${JSON.stringify(v.collections.photos)})`);
  for (const [x, says, what] of [[{ photoId: 1 }, /not kept for a delivery/, 'a picture kept for something else'], [{ photoId: P }, /already/, 'the same photo twice'], [{ of: 'damage:9' }, /not on the order/, 'a line that is not there'], [{ of: 'note' }, /what it shows/, 'something nobody may say'], [{ extra: 1 }, /which delivery/, 'a field nobody declared']]) { r = await run({ before: [...done, again], ...later(x) }); check(status(r) >= 400 && says.test(body(r).message) && added(r, 'eng_event').length === 0, `refused: ${what} (${why(r)})`); }
  const E = body(await run({ before: W, ...shoot() })).captureId; r = await run({ before: [...W, shoot()], ...later({ photoId: E }) }); check(status(r) >= 400 && /Nothing has arrived/.test(body(r).message), `nothing has arrived yet: there is no delivery to keep it with (${why(r)})`); r = await run({ before: W, ...propose('delivery.arrive', { orderId: O, receivedOn: '2026-11-05', photoOf: { 99: 'signed' } }) }); check(status(r) === 200 && !/photoOf/.test(String((added(r, 'pending_actions')[0] || {}).payload)), 'words about a photo that is not there are not kept'); const field = shoot('installer', { photo: { name: 'f.jpg', type: 'image/jpeg', text: 'FIELD' }, intent: 'evidence' }); r = await run({ before: done, ...field }); const F = body(r).captureId; r = await run({ before: [...done, field], ...later({ photoId: F, of: 'damage:1' }, 'installer') }); check(status(r) === 200, `somebody in the field who may receive goods can add the damage they find (${why(r)})`);
  }
});

if (require.main === module) kit.standalone(module.exports);
