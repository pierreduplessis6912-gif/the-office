// STOCK, increment 6: the daily count plan (branch engine-phase1; docs/decisions/inventory.md "Increment 6"). TESTS FIRST. Evidence label for every check: TEST of the engine over the real routes with a recorded database, no network. What this pins: stock.count_plan is a READ that records nothing; it lists the (item, location) pairs worth counting on a day; items are in value classes A, B, C from the books (A the top 80% of value, B the next 15%, C the rest, no value is C); a class has its own interval (30, 90, 180 days); an item never counted is due at once; an item whose last count found a difference is due again after 14 days; the list is ordered by class, then days overdue, and cut to a limit with the total due and the number already counted that day reported; the expected quantity and any money are never shown; the permission is stock.read; bad input is refused; and a business without the capability is told so.
const kit = require('./engine-kit.js');

module.exports = kit.guard('stock count plan', async ({ check }) => {
  const eng = kit.loadEngine();
  check(Boolean(eng && eng.permissions && eng.capabilities), 'the engine exposes permissions and capabilities');
  if (!eng || !eng.permissions) return;
  const auth = kit.bundle('auth.ts', 'auth');
  const plan = kit.bundle('engine/stock-count-plan.ts', 'scp');
  const member = (role) => ({ email: `${role}@example.com`, caps: auth.ROLE_CAPABILITIES[role] || [] });
  const has = (role, p) => eng.permissions.permissionsFor(member(role).caps).has(p);
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'location.create', 'stock.receive', 'stock.transfer', 'stock.count', 'stock.on_hand', 'stock.count_plan'];
  const ENV = { BUSINESS_ID: 'eng-a' };
  const run = (spec) => kit.route({ env: ENV, seed: kit.seedReceivables(AV), ...spec });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const seq = (from = []) => { const steps = [...from]; const api = { steps,
    do(cap, payload, role = 'accountant') { const n = steps.filter((x) => x.method === 'POST' && x.path === '/engine/proposals').length + 1; steps.push({ method: 'POST', path: '/engine/proposals', role, body: { capability: cap, payload, transcript: `(${cap})` } }); steps.push({ method: 'POST', path: `/actions/${n}/confirm`, role, body: {} }); return n; } }; return api; };
  const ext = (src) => seq(src.steps);
  const ON = '2026-12-19';
  const planOf = async (steps, q = '', role = 'accountant') => run({ before: steps, method: 'GET', path: `/engine/stock/count-plan${q}`, role });
  const rowsOf = (res) => (body(res).result || {}).items || [];

  // the world: items 1 plywood (10 sheets at R200.00, value R2,000.00), 2 screws (20 boxes at R10.00, R200.00), 3 trims (1 box at R5.00): classes A, B, C. Locations 1 Main store, 2 Bakkie 1.
  const world = seq();
  world.do('item.create', { sku: 'PLY-18', name: 'Plywood 18mm sheet', unit: 'sheet' });
  world.do('item.create', { sku: 'SCR-50', name: 'Screws 50mm box', unit: 'box' });
  world.do('item.create', { sku: 'TRM-1', name: 'Trim strip box', unit: 'box' });
  world.do('location.create', { name: 'Main store', kind: 'warehouse' });
  world.do('location.create', { name: 'Bakkie 1', kind: 'vehicle' });
  world.do('stock.receive', { itemId: 1, locationId: 1, quantityMilli: 10000, receivedOn: '2026-11-06', unitCostMinor: 20000 });
  world.do('stock.receive', { itemId: 2, locationId: 1, quantityMilli: 20000, receivedOn: '2026-11-06', unitCostMinor: 1000 });
  world.do('stock.receive', { itemId: 3, locationId: 1, quantityMilli: 1000, receivedOn: '2026-11-06', unitCostMinor: 500 });
  const count = (src, countedOn, lines, locationId = 1) => { const q = ext(src); q.do('stock.count', { locationId, countedOn, lines }); return q; };

  // ---- 1. THE PURE RULES -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const cls = plan.valueClasses(new Map([[1, 200000], [2, 20000], [3, 500]]));
  check(cls.get(1) === 'A' && cls.get(2) === 'B' && cls.get(3) === 'C', 'by value: the top item is A, the next B, the smallest C');
  check(plan.valueClasses(new Map()).size === 0, 'no items, no classes');
  check(plan.valueClasses(new Map([[1, 0], [2, 0]])).get(1) === 'C', 'an item with no value is C');
  const tie = plan.valueClasses(new Map([[8, 100], [7, 100], [6, 100], [5, 100], [4, 100]]));
  check([4, 5, 6, 7].every((i) => tie.get(i) === 'A') && tie.get(8) === 'B', 'equal values rank by item number, so the same books always give the same classes');
  check(plan.valueClasses(new Map([[1, 100]])).get(1) === 'A', 'a single item is A');
  check(plan.dueFor('A', undefined, ON).reason === 'never_counted', 'never counted is due');
  check(plan.dueFor('A', { countedOn: '2026-11-20', difference: false }, ON) === null, 'A counted 29 days ago is not yet due');
  const aDue = plan.dueFor('A', { countedOn: '2026-11-19', difference: false }, ON);
  check(aDue && aDue.reason === 'due' && aDue.overdueDays === 0 && aDue.daysSinceCount === 30, 'A counted 30 days ago is due on the day, and not late');
  check(plan.dueFor('B', { countedOn: '2026-09-20', difference: false }, ON).reason === 'due' && plan.dueFor('B', { countedOn: '2026-09-21', difference: false }, ON) === null, 'B is due after 90 days, not before');
  check(plan.dueFor('C', { countedOn: '2026-06-22', difference: false }, ON).reason === 'due' && plan.dueFor('C', { countedOn: '2026-06-23', difference: false }, ON) === null, 'C is due after 180 days, not before');
  const rc = plan.dueFor('C', { countedOn: '2026-12-05', difference: true }, ON);
  check(rc && rc.reason === 'recount' && rc.overdueDays === 0 && plan.dueFor('C', { countedOn: '2026-12-06', difference: true }, ON) === null, 'a count that found a difference is due again after 14 days, whatever the class');
  check(plan.dueFor('A', { countedOn: '2026-12-20', difference: false }, ON) === null, 'a count dated after the day asked about is never due');

  // ---- 2. A FRESH BUSINESS: everything is due, in class order, and nothing is shown that should not be -------------------------------------------------------------------------------------------------------
  let r = await planOf(world.steps, `?on=${ON}`);
  let rows = rowsOf(r);
  check(status(r) === 200 && rows.length === 3, `three items at Main store are all due (${status(r)}, ${rows.length})`);
  check(rows.map((x) => x.itemId).join() === '1,2,3' && rows.map((x) => x.valueClass).join() === 'A,B,C', 'in class order: plywood A, screws B, trims C');
  check(rows.every((x) => x.reason === 'never_counted' && x.lastCountedOn === null && x.daysSinceCount === null && x.locationId === 1 && x.locationName === 'Main store'), 'every row says never counted, with the location named');
  check(rows[0].sku === 'PLY-18' && rows[0].name === 'Plywood 18mm sheet' && rows[0].unit === 'sheet', 'a row names the item, its code and its unit');
  const keys = new Set(rows.flatMap((x) => Object.keys(x)));
  check(!['quantityMilli', 'bookMilli', 'onHandMilli', 'valueMinor', 'averageCostMinor', 'reservedMilli', 'availableMilli'].some((k) => keys.has(k)), 'the expected quantity and every money figure are left out');
  check((body(r).result || {}).dueTotal === 3 && (body(r).result || {}).countedToday === 0 && (body(r).result || {}).size === 10 && (body(r).result || {}).count === 3, 'the answer says 3 due, 0 counted today, a list size of 10');
  check(added(r, 'eng_event') === 0 && ['eng_stock_move', 'eng_item', 'eng_location'].every((t) => added(r, t) === 0), 'asking records nothing at all');

  // ---- 3. COUNTING MOVES AN ITEM OFF THE LIST -------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const today = count(world, ON, [{ itemId: 1, countedMilli: 10000 }, { itemId: 2, countedMilli: 20000 }]);
  r = await planOf(today.steps, `?on=${ON}`); rows = rowsOf(r);
  check(rows.length === 1 && rows[0].itemId === 3 && (body(r).result || {}).countedToday === 2 && (body(r).result || {}).dueTotal === 1, 'two items counted today leave one due, and the answer says two were counted today');
  r = await planOf(today.steps, '?on=2027-01-17'); rows = rowsOf(r);
  check(rows.some((x) => x.itemId === 1 && x.reason === 'due' && x.lastCountedOn === ON && x.daysSinceCount === 29) === false, 'plywood counted on 2026-12-19 is not due 29 days later');
  r = await planOf(today.steps, '?on=2027-01-18'); rows = rowsOf(r);
  const ply = rows.find((x) => x.itemId === 1);
  check(ply && ply.reason === 'due' && ply.daysSinceCount === 30 && ply.overdueDays === 0 && ply.lastCountedOn === ON, 'on the 30th day plywood (A) is due, not late');
  r = await planOf(today.steps, '?on=2027-01-23'); rows = rowsOf(r);
  check((rows.find((x) => x.itemId === 1) || {}).overdueDays === 5, 'five days after that it is five days overdue');

  // ---- 4. A DIFFERENCE BRINGS AN ITEM BACK SOONER -------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const diff = count(world, '2026-12-01', [{ itemId: 1, countedMilli: 9000 }, { itemId: 2, countedMilli: 20000 }, { itemId: 3, countedMilli: 1000 }]);
  r = await planOf(diff.steps, '?on=2026-12-14');
  check(rowsOf(r).length === 0, 'thirteen days after a count that found a difference, nothing is due yet');
  r = await planOf(diff.steps, '?on=2026-12-15'); rows = rowsOf(r);
  check(rows.length === 1 && rows[0].itemId === 1 && rows[0].reason === 'recount' && rows[0].overdueDays === 0, 'fourteen days after, the one with a difference is due again (recount); those that matched are not');

  // ---- 5. LIMIT, ORDER AND LOCATIONS -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  r = await planOf(world.steps, `?on=${ON}&limit=2`);
  check(rowsOf(r).length === 2 && (body(r).result || {}).dueTotal === 3 && (body(r).result || {}).size === 2 && rowsOf(r)[0].itemId === 1, 'a limit of 2 gives the first two and still says 3 are due in all');
  const moved = ext(world); moved.do('stock.transfer', { itemId: 1, fromLocationId: 1, toLocationId: 2, quantityMilli: 4000, movedOn: '2026-12-10' });
  r = await planOf(moved.steps, `?on=${ON}`); rows = rowsOf(r);
  check(rows.length === 4 && rows.filter((x) => x.itemId === 1).map((x) => x.locationId).join() === '1,2', 'an item held at two places is listed once for each place, because a count is of one place');
  r = await planOf(moved.steps, `?on=${ON}&locationId=2`); rows = rowsOf(r);
  check(rows.length === 1 && rows[0].itemId === 1 && rows[0].locationName === 'Bakkie 1', 'asking for one location gives only what is there');
  const oneBakkie = count(moved, ON, [{ itemId: 1, countedMilli: 4000 }], 2);
  r = await planOf(oneBakkie.steps, `?on=${ON}&locationId=1`);
  check(rowsOf(r).some((x) => x.itemId === 1 && x.locationId === 1), 'counting an item at one location does not count it at the other');
  r = await planOf(oneBakkie.steps, `?on=${ON}&locationId=2`);
  check(rowsOf(r).length === 0, 'and at that location it is no longer due');

  // ---- 6. REFUSALS, PERMISSIONS, AVAILABILITY -------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  for (const [q, why] of [['?limit=0', 'a limit of zero'], ['?limit=51', 'a limit over 50'], ['?limit=abc', 'a limit that is not a number'], ['?on=soon', 'a day that is not a date'], ['?on=2026-02-30', 'a day that does not exist'], ['?locationId=x', 'a location that is not a number']]) {
    r = await planOf(world.steps, q); check(status(r) >= 400 && status(r) < 500 && added(r, 'eng_event') === 0, `${why} is refused (${status(r)})`);
  }
  const cap = (eng.capabilities.READS || []).find((c) => c.id === 'stock.count_plan');
  check(cap && cap.permissions.length === 1 && cap.permissions[0] === 'stock.read', 'the capability itself asks for stock.read, so a viewer without it is refused whatever the route says');
  r = await planOf(world.steps, '?locationId=99'); check(status(r) === 404, 'a location that does not exist is not found');
  check(['owner', 'accountant', 'admin'].every((x) => has(x, 'stock.read')), 'money roles may read the plan');
  for (const role of ['sales', 'installer']) { r = await planOf(world.steps, `?on=${ON}`, role); check(has(role, 'stock.read') ? status(r) === 200 : status(r) === 403, `${role} may read the plan only with the materials capability`); }
  r = await kit.route({ env: ENV, seed: kit.seedReceivables(kit.ALL_CAPABILITIES), method: 'GET', path: '/engine/stock/count-plan', role: 'accountant' });
  check(status(r) === 409 && body(r).error === 'capability_unavailable', 'a business without the capability is told so');
  r = await run({ before: world.steps, method: 'POST', path: '/engine/stock/count-plan', role: 'accountant', body: {} });
  check(status(r) !== 200, 'the plan cannot be written to');
});

if (require.main === module) kit.standalone(module.exports);
