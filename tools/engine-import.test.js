// IMPORTING LISTS (docs/decisions/engine-onboarding.md, O3b): a pasted list becomes ONE held proposal; the preview records nothing, shows which columns were taken for what and which rows will not be added and why; what is approved is what was shown;
// approving adds every row or none; nothing is added twice. A pure reader (no model).
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine import', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities } = eng;
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ currency: 'ZAR' });
  const perms = (...p) => ({ perms: new Set(p), available: new Set(kit.ALL_CAPABILITIES) });
  const run = (id, p, params) => capabilities.READS.find((q) => q.id === id).run(w.env, perms(...p), params);
  const pp = (csv, role = 'customer') => run('parties.import_preview', ['party.manage'], { role, csv });
  const ip = (csv) => run('items.import_preview', ['stock.manage'], { csv });
  const events = async () => (await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first()).n;

  // the reader: separators, quotes, blank lines, a byte-order mark
  const csv = eng.importModule.parseCsv;
  check(JSON.stringify(csv('Name,Phone\nNaidoo Interiors,0821234567\n')) === JSON.stringify([['Name', 'Phone'], ['Naidoo Interiors', '0821234567']]), 'a plain list is read');
  check(JSON.stringify(csv('Name;Phone\r\n"Smith, J";083\r\n\r\nDube;084')) === JSON.stringify([['Name', 'Phone'], ['Smith, J', '083'], ['Dube', '084']]), 'semicolons, quotes holding the separator, Windows line ends and blank lines are read');
  check(csv('﻿Name\n"He said ""hi"""')[1][0] === 'He said "hi"', 'a byte-order mark is dropped and a doubled quote is a quote');
  check(JSON.stringify(csv('Name\tPhone\nA\t1')) === JSON.stringify([['Name', 'Phone'], ['A', '1']]), 'tabs (a list copied from a sheet) are read');

  // header matching: what was taken for what is SHOWN, a column is used once, an unknown column is listed as not used
  const m = eng.importModule.matchHeaders('parties', ['Customer Name', 'Cell', 'E-mail', 'Notes', 'Name']);
  check(m[0].field === 'name' && m[1].field === 'phone' && m[2].field === 'email' && m[3].field === null && m[4].field === null, 'columns are matched by what they are called; the first name column wins and a second is not used');

  // the preview records nothing and says what it will and will not add
  const before = await events();
  await facts.recordParty(w.env, { kind: 'organisation', name: 'Naidoo Interiors', roles: ['customer'] }, CTX);
  const e1 = await events();
  const p = await pp('Customer,Mobile,Email,Notes\nNaidoo Interiors,0821234567,\nTile World (Pty) Ltd,0831112222,orders@tileworld.co.za,x\nJ Smith,,not-an-email\n,0845556666\nTile World (Pty) Ltd,0839999999\nDube,084 555 6666');
  check((await events()) === e1 && e1 === before + 1, 'previewing records nothing');
  check(p.headers.map((h) => h.field).join() === 'name,phone,email,' && p.unused.join() === 'Notes', 'the preview shows which column was taken for what, and which was not used');
  const okNames = p.rows.filter((r) => r.ok).map((r) => r.row.name).join('|');
  check(okNames === 'Tile World (Pty) Ltd|Dube' && p.accepted === 2 && p.refused === 4, `only the good rows are accepted (${okNames})`);
  const why = (line) => p.rows.find((r) => r.line === line).reason || '';
  check(/already on record/.test(why(2)) && /email/i.test(why(4)) && /no name/.test(why(5)) && /twice/.test(why(6)), 'every refused row says its line and why: on record already, a bad email, no name, in the list twice');
  check(p.rows.find((r) => r.line === 3).row.kind === 'organisation' && p.rows.find((r) => r.line === 7).row.kind === 'person' && p.rows.find((r) => r.line === 3).row.contact.email === 'orders@tileworld.co.za', 'a name ending in Pty Ltd is an organisation, any other a person, and the contact is carried');
  const sup = await pp('Name\nNaidoo Interiors', 'supplier');
  check(sup.accepted === 1, 'a name that is a customer may still be added as a supplier');
  const noName = await pp('Phone\n0821234567');
  check(noName.problem && /column for the name/.test(noName.problem) && noName.accepted === 0 && noName.rows.length === 0, 'a list with no name column says so and adds nothing');
  check((await pp('Name')).problem && (await pp('   ')).problem, 'a list with no rows, or nothing, says so');
  const big = await pp('Name\n' + Array.from({ length: 205 }, (_, i) => `Customer ${i}`).join('\n'));
  check(big.truncated === true && big.rows.length === 200 && big.accepted === 200, 'a list over 200 rows reads the first 200 and says it was cut');

  // products: the code is made from the name when the list has none; the unit is each when the list has none; a code already on record is refused
  await facts.createItem(w.env, { sku: 'PINE-BOARD', name: 'Pine board', unit: 'm' }, CTX);
  const i1 = await ip('Product,Code,Unit\nPine board,PINE-BOARD,m\nWood glue,,tube\nHinge 50mm\nWood glue,,\n,X1,box');
  const rowOf = (n) => i1.rows.find((r) => r.line === n);
  check(i1.accepted === 2 && rowOf(3).row.sku === 'WOOD-GLUE' && rowOf(3).row.unit === 'tube' && rowOf(4).row.unit === 'each' && rowOf(4).row.sku === 'HINGE-50MM', 'products get a code from their name and each as a unit when the list has none');
  check(/already on record/.test(rowOf(2).reason) && /twice/.test(rowOf(5).reason) && /no name/.test(rowOf(6).reason), 'a product code on record, a code twice and no name are refused with the reason');

  // who may ask
  const pcap = capabilities.READS.find((q) => q.id === 'parties.import_preview'), icap = capabilities.READS.find((q) => q.id === 'items.import_preview');
  check(pcap.permissions.join() === 'party.manage' && icap.permissions.join() === 'stock.manage' && !pcap.validate({ role: 'worker', csv: 'x' }).ok && !pcap.validate({ role: 'customer', csv: 'x', zzz: 1 }).ok && !icap.validate({ csv: 5 }).ok, 'customers need party.manage, products stock.manage; the role and the text are checked');

  // approving: one held proposal, every row or none, never twice
  const ENV_A = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const propose = (capability, payload, role = 'owner') => ({ method: 'POST', path: '/engine/proposals', role, body: { capability, payload, transcript: 'import' } });
  const confirm = (id, role = 'owner') => ({ method: 'POST', path: `/actions/${id}/confirm`, role, body: {} });
  const route = (steps, last) => kit.route({ env: ENV_A, before: [SEED, ...steps], ...last });
  const rows = [{ kind: 'organisation', name: 'Importers (Pty) Ltd', contact: { phone: '0821110000' } }, { kind: 'person', name: 'Zola Import' }];
  const held = await route([], propose('parties.import', { role: 'customer', rows }));
  const hb = held.result.body;
  check(held.result.status === 200 && hb.status === 'held' && !((held.writes || {}).eng_party), 'the whole list is ONE held proposal and adds no one yet');
  const done = await route([propose('parties.import', { role: 'customer', rows })], confirm(1) );
  const added = ((done.writes || {}).eng_party || {}).added || [];
  const roles = ((done.writes || {}).eng_party_role || {}).added || [];
  check(done.result.status === 200 && added.length === 2 && roles.length === 2 && roles.every((r) => r.role === 'customer'), `approving adds every row, each as a customer (${added.length} added)`);
  const ev = ((done.writes || {}).eng_event || {}).added || [];
  check(ev.filter((e) => e.type === 'party.created').length === 2, 'each row is the same fact a single customer is (party.created)');
  const twice = await route([propose('parties.import', { role: 'customer', rows }), confirm(1), propose('parties.import', { role: 'customer', rows })], confirm(2));
  check(twice.result.status >= 400 && (((twice.writes || {}).eng_party || {}).added || []).length === 0, `the same list approved a second time is refused and adds no one (${twice.result.status})`);
  const bad = [propose('parties.import', { role: 'customer', rows: [] }), propose('parties.import', { role: 'boss', rows }), propose('parties.import', { role: 'customer', rows: [{ kind: 'person', name: 'A', zzz: 1 }] }), propose('parties.import', { role: 'customer', rows: Array.from({ length: 201 }, (_, i) => ({ kind: 'person', name: `N${i}` })) })];
  for (const b of bad) { const r = await route([], b); check(r.result.status >= 400 && !r.result.body.actionId, 'a malformed list is refused before it is held: ' + JSON.stringify(b.body.payload).slice(0, 60)); }
  const itemsHeld = await route([], propose('items.import', { rows: [{ sku: 'IMP-1', name: 'Imported one', unit: 'each' }, { sku: 'IMP-2', name: 'Imported two', unit: 'm' }] }));
  check(itemsHeld.result.body.status === 'held', 'a list of products is one held proposal too');
  const itemsDone = await route([propose('items.import', { rows: [{ sku: 'IMP-1', name: 'Imported one', unit: 'each' }, { sku: 'IMP-2', name: 'Imported two', unit: 'm' }] })], confirm(1));
  check((((itemsDone.writes || {}).eng_item || {}).added || []).length === 2, 'approving adds every product');
  const dupItem = await route([propose('items.import', { rows: [{ sku: 'IMP-1', name: 'One', unit: 'each' }, { sku: 'IMP-1', name: 'One again', unit: 'each' }] })], { method: 'POST', path: '/actions/1/confirm', role: 'owner', body: {} });
  check((((dupItem.writes || {}).eng_item || {}).added || []).length === 0, 'a list with the same product code twice adds nothing, not even the first row');
  const salesHeld = await route([], propose('parties.import', { role: 'customer', rows }, 'installer'));
  check(!(salesHeld.result.body && salesHeld.result.body.status === 'held'), 'someone who may not manage customers cannot propose a list');
  const salesPreview = await route([], { method: 'POST', path: '/engine/import/parties/preview', role: 'installer', body: { role: 'customer', csv: 'Name\nA' } });
  check(salesPreview.result.status >= 400, 'someone who may not manage customers cannot preview a list');
  const ownerPreview = await route([], { method: 'POST', path: '/engine/import/parties/preview', role: 'owner', body: { role: 'customer', csv: 'Name\nA' } });
  check(ownerPreview.result.status === 200 && ownerPreview.result.body.result && ownerPreview.result.body.result.accepted === 1 && !((ownerPreview.writes || {}).eng_party), 'the owner can preview through the route, and it adds no one');
});

if (require.main === module) kit.standalone(module.exports);
