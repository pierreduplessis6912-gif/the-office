// THE STOCK CARD (branch engine-phase1). An item carries, besides its code, name and unit: a description, category, brand, barcode, the supplier's own code, a country of origin and up to six pack sizes
// (a named pack holding so many of the item's unit). Pinned: every field is optional and kept as typed; over-long or empty text is refused; a revision sets, changes or clears a field (null) and replaces or clears
// the packs ([]); a revision that touches nothing is refused; a barcode (the item's or a pack's) may identify only one item, even across items, but an item may keep its own on revision; two packs may not share a name;
// stray pack fields are refused; the card is read back on the stock and items reads; older items with no card read back as empty, not as errors.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine item card', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, stock } = eng;
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const w = kit.makeWorld(); w.configure({ currency: 'ZAR' });
  const chk = stock.checkItemInput, rev = stock.checkItemRevision;
  const base = { sku: 'VP-4', name: 'Vinyl plank 4mm', unit: 'm2' };

  check(chk(base).ok, 'an item with no card fields is still valid');
  check(!chk({ ...base, brand: '' }).ok && !chk({ ...base, description: 'x'.repeat(501) }).ok, 'empty or over-long card text is refused');
  check(!chk({ ...base, packs: [] }).ok && !chk({ ...base, packs: Array.from({ length: 7 }, (_, i) => ({ name: 'P' + i, unitsMilli: 1000 })) }).ok, 'a new item takes 1 to 6 packs');
  check(!chk({ ...base, packs: [{ name: 'Box', unitsMilli: 0 }] }).ok, 'a pack must hold at least a thousandth of the unit');
  check(!chk({ ...base, packs: [{ name: 'Box', unitsMilli: 1000, colour: 'red' }] }).ok, 'a stray pack field is refused');
  check(!chk({ ...base, packs: [{ name: 'Box', unitsMilli: 1000 }, { name: 'box', unitsMilli: 2000 }] }).ok, 'two packs may not share a name');
  check(!rev({ itemId: 1 }).ok, 'a revision that changes nothing is refused');
  check(rev({ itemId: 1, brand: null }).ok && rev({ itemId: 1, packs: [] }).ok, 'a revision may clear a field and the packs');
  check(!chk({ ...base, brand: null }).ok, 'a new item cannot be given null text');

  const full = { ...base, description: 'Click-lock vinyl plank, 4mm wear layer', category: 'Flooring', brand: 'Floorline', barcode: '6001234567890', supplierCode: 'FL-VP4-OAK', origin: 'South Africa', packs: [{ name: 'Box', unitsMilli: 2600, barcode: '6001234567891' }, { name: 'Pallet', unitsMilli: 78000 }] };
  const a = (await facts.createItem(w.env, full, CTX)).itemId;
  const stockRead = async () => (await capabilities.READS.find((q) => q.id === 'stock.on_hand').run(w.env, { caps: ['stock.read'], perms: new Set() }, {})).stock;
  const row = async (id) => (await stockRead()).find((r) => r.itemId === id);
  let r = await row(a);
  check(r.card.description === full.description && r.card.category === 'Flooring' && r.card.brand === 'Floorline' && r.card.barcode === '6001234567890' && r.card.supplierCode === 'FL-VP4-OAK' && r.card.origin === 'South Africa', 'the card reads back as it was typed');
  check(r.card.packs.length === 2 && r.card.packs[0].name === 'Box' && r.card.packs[0].unitsMilli === 2600 && r.card.packs[0].barcode === '6001234567891' && r.card.packs[1].barcode === undefined, 'the packs read back with their sizes and barcodes');

  check(await codeOf(() => facts.createItem(w.env, { sku: 'X-1', name: 'Other', unit: 'each', barcode: '6001234567890' }, CTX)) === 'duplicate', 'a second item may not take the first item\'s barcode');
  check(await codeOf(() => facts.createItem(w.env, { sku: 'X-1', name: 'Other', unit: 'each', packs: [{ name: 'Carton', unitsMilli: 6000, barcode: '6001234567891' }] }, CTX)) === 'duplicate', 'nor a barcode a pack of the first item already has');
  check(await codeOf(() => facts.createItem(w.env, { sku: 'X-1', name: 'Other', unit: 'each', barcode: 'ABC', packs: [{ name: 'Box', unitsMilli: 1000, barcode: 'abc' }] }, CTX)) === 'duplicate', 'one item may not use a barcode twice');
  const b = (await facts.createItem(w.env, { sku: 'ADH-5', name: 'Floor adhesive 5L', unit: 'each' }, CTX)).itemId;
  r = await row(b);
  check(r.card.description === null && r.card.packs.length === 0 && r.card.barcode === null, 'an item with no card reads back empty');
  check(await codeOf(() => facts.reviseItem(w.env, { itemId: b, barcode: '6001234567890' }, CTX)) === 'duplicate', 'a revision may not take a barcode that is on another item');

  await facts.reviseItem(w.env, { itemId: a, barcode: '6001234567890', brand: 'Floorline Pro', category: null }, CTX);
  r = await row(a);
  check(r.card.brand === 'Floorline Pro' && r.card.category === null && r.card.barcode === '6001234567890' && r.card.packs.length === 2, 'a revision changes one field, clears another, keeps its own barcode and leaves the packs');
  await facts.reviseItem(w.env, { itemId: a, packs: [{ name: 'Box', unitsMilli: 3000 }] }, CTX);
  r = await row(a);
  check(r.card.packs.length === 1 && r.card.packs[0].unitsMilli === 3000, 'new packs replace the old list');
  await facts.reviseItem(w.env, { itemId: b, barcode: '6001234567891' }, CTX);   // the old pack barcode was dropped, so it is free now
  check((await row(b)).card.barcode === '6001234567891', 'a barcode freed by dropping a pack can be used elsewhere');
  await facts.reviseItem(w.env, { itemId: a, packs: [] }, CTX);
  check((await row(a)).card.packs.length === 0, 'an empty list clears the packs');

  const items = (await capabilities.READS.find((q) => q.id === 'items.find').run(w.env, { caps: ['stock.read'], perms: new Set() }, {})).items;
  const ia = items.find((x) => x.id === a);
  check(ia && ia.brand === 'Floorline Pro' && Array.isArray(ia.packs) && ia.origin === 'South Africa', 'the items list carries the card too');

  // USUAL MARGIN: what the owner normally makes on a product (a margin, in tenths of a percent); it is only a marker on the quote dial
  check(chk({ ...base, usualMarginPercent: 35.5 }).ok && chk({ ...base, usualMarginPercent: 0 }).ok, 'a usual margin of 35.5 or 0 percent is accepted');
  check(!chk({ ...base, usualMarginPercent: 100 }).ok && !chk({ ...base, usualMarginPercent: -1 }).ok && !chk({ ...base, usualMarginPercent: 35.55 }).ok && !chk({ ...base, usualMarginPercent: '35' }).ok && !chk({ ...base, usualMarginPercent: null }).ok, '100 or more, below 0, finer than a tenth, text, and null on a new item are refused');
  check(rev({ itemId: 1, usualMarginPercent: null }).ok && rev({ itemId: 1, usualMarginPercent: 40 }).ok, 'a revision sets or clears it');
  await facts.reviseItem(w.env, { itemId: a, usualMarginPercent: 41.5 }, CTX);
  check((await row(a)).card.usualMarginPercent === 41.5 && (await row(b)).card.usualMarginPercent === null, 'it reads back on that item only');
  await facts.reviseItem(w.env, { itemId: a, usualMarginPercent: null }, CTX);
  check((await row(a)).card.usualMarginPercent === null, 'and clears');

  // SCANNING: a code, matched whole, finds the item, and a pack's code also says which pack was scanned
  const find = async (params) => capabilities.READS.find((q) => q.id === 'items.find').run(w.env, { caps: ['stock.read'], perms: new Set() }, params);
  await facts.reviseItem(w.env, { itemId: a, packs: [{ name: 'Box', unitsMilli: 2600, barcode: '6001234567899' }, { name: 'Pallet', unitsMilli: 90000 }] }, CTX);
  let sc = await find({ barcode: '6001234567890' });
  check(sc.items.length === 1 && sc.items[0].id === a && sc.items[0].scanned && sc.items[0].scanned.is === 'item', 'scanning an item\'s own code finds that item');
  sc = await find({ barcode: '6001234567899' });
  check(sc.items.length === 1 && sc.items[0].id === a && sc.items[0].scanned.is === 'pack' && sc.items[0].scanned.pack === 'Box' && sc.items[0].scanned.unitsMilli === 2600, 'scanning a box\'s code finds the item and says it was the Box (2.6 of the unit)');
  sc = await find({ barcode: '600123456789' });
  check(sc.items.length === 0, 'a code is matched whole, never in part');
  sc = await find({ barcode: '6001234567891' });
  check(sc.items.length === 1 && sc.items[0].id === b, 'another item\'s code finds the other item');
  sc = await find({ barcode: ' 6001234567890 ' });
  check(sc.items.length === 1 && sc.items[0].id === a, 'stray spaces round a scanned code do not matter');
  sc = await find({});
  check(sc.items.every((x) => x.scanned === undefined), 'a plain list says nothing about scanning');
  check(capabilities.READS.find((q) => q.id === 'items.find').validate({ barcode: '' }).ok === false && capabilities.READS.find((q) => q.id === 'items.find').validate({ barcode: 5 }).ok === false, 'an empty or non-text code is refused');
});

if (require.main === module) kit.standalone(module.exports);
