// ASSETS AND MAINTENANCE (worker/src/engine/assets.ts, facts.ts, migration 0016, docs/decisions/assets.md). Pinned: an asset is something the business owns and keeps going; made by one event, never edited; the same active
// name is not registered twice; a service is recorded on a real date that is not before the day it was got nor before the last service; when the next service is due is DERIVED (last service, or the day it was got, plus how
// often); due or overdue assets are in Needs attention; a retired asset is closed and out of every list of what is due; writes are held and need the job permission; an asset is in no figure of the books.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine assets', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity } = eng;
  const auth = kit.bundle('auth.ts', 'authassets');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const nobody = { email: 'nobody@example.com', caps: [] };
  const find = async (p = {}, who = owner) => operations.invokeRead(w.env, who, 'assets.find', { asOf: '2026-06-10', ...p }, );
  const rows = async (p = {}) => (await find(p)).result.assets;
  const att = async (asOf) => ((await operations.invokeRead(w.env, owner, 'attention.find', { asOf })).result.items || []).filter((i) => i.kind === 'asset_service_due');

  // ---- registering
  const hilux = await facts.registerAsset(w.env, { name: 'Hilux', kind: 'vehicle', identifier: 'ND 123-456', serviceEveryDays: 180, since: '2026-01-02' }, CTX);
  const saw = await facts.registerAsset(w.env, { name: 'Table saw', kind: 'machine', serviceEveryDays: 365, since: '2026-05-01' }, CTX);
  const laser = await facts.registerAsset(w.env, { name: 'Laser measure', kind: 'tool', since: '2026-03-01' }, CTX);
  check(hilux.assetId === 1 && saw.assetId === 2 && laser.assetId === 3 && hilux.eventId > 0, 'an asset is made by one event and gets a number');
  check(await codeOf(() => facts.registerAsset(w.env, { name: 'hilux', kind: 'vehicle' }, CTX)) === 'duplicate', 'the same active name (in any case) is not registered twice');
  check(await codeOf(() => facts.registerAsset(w.env, { name: 'X', kind: 'spaceship' }, CTX)) === 'invalid_input' && await codeOf(() => facts.registerAsset(w.env, { name: '', kind: 'tool' }, CTX)) === 'invalid_input' && await codeOf(() => facts.registerAsset(w.env, { name: 'X', kind: 'tool', costMinor: 5 }, CTX)) === 'invalid_input', 'no name, a kind that is not one, or a field that is not one (such as a cost) is refused');
  check(await codeOf(() => facts.registerAsset(w.env, { name: 'Y', kind: 'tool', serviceEveryDays: 0 }, CTX)) === 'invalid_input' && await codeOf(() => facts.registerAsset(w.env, { name: 'Y', kind: 'tool', since: '2026-02-30' }, CTX)) === 'invalid_input', 'a service interval of no days, or a date that is not a real date, is refused');

  // ---- what is due, derived
  let r = (await find()).result;
  const byName = Object.fromEntries(r.assets.map((a) => [a.name, a]));
  check(byName['Hilux'].nextServiceDue === '2026-07-01' && byName['Hilux'].serviceState === 'ok' && byName['Hilux'].daysToService === 21 && byName['Table saw'].nextServiceDue === '2027-05-01' && byName['Laser measure'].serviceState === 'not_scheduled' && byName['Laser measure'].nextServiceDue === null, 'the next service is worked out from the day it was got and how often it is serviced; no interval means none is scheduled');
  check(r.assets[0].name === 'Hilux' && r.serviceDueCount === 0, 'the soonest service is first');
  check((await rows({ q: 'nd 123' })).length === 1 && (await rows({ q: 'machine' })).length === 1 && (await rows({ dueBy: '2026-07-01' })).length === 1 && (await rows({ dueBy: '2026-06-30' })).length === 0, 'assets are found by words in the name, kind or identifier, and by what is due by a date');
  check((await find({ colour: 'red' })).status !== 'ok' && (await find({}, nobody)).status === 'refused', 'a field that is not one is refused, and someone who may not read jobs cannot read the assets');
  check((await att('2026-06-10')).length === 0, 'nothing is in Needs attention while every service is more than a week away');
  const soon = await att('2026-06-25');
  check(soon.length === 1 && soon[0].ref.kind === 'asset' && soon[0].ref.id === 1 && /soon/.test(soon[0].title) && soon[0].dueOn === '2026-07-01', 'a service due within a week is in Needs attention');
  const late = await att('2026-07-11');
  check(late.length === 1 && /overdue/.test(late[0].title) && /10 days ago/.test(late[0].detail), 'one past its date is overdue, and says by how long');

  const justLate = await att('2026-07-03');
  check(justLate.length === 1 && /overdue/.test(justLate[0].title) && /2 days ago/.test(justLate[0].detail) && (await att('2026-07-01'))[0].title.includes('soon'), 'a day past its date is overdue, and on the day itself it is still only due soon');

  // ---- servicing
  check(await codeOf(() => facts.serviceAsset(w.env, { assetId: 1, on: '2025-12-31' }, CTX)) === 'invalid_state' && await codeOf(() => facts.serviceAsset(w.env, { assetId: 99, on: '2026-06-01' }, CTX)) === 'not_found' && await codeOf(() => facts.serviceAsset(w.env, { assetId: 1, on: 'yesterday' }, CTX)) === 'invalid_input', 'a service cannot be before the day it was got, on an asset that does not exist, or on a date that is not one');
  await facts.serviceAsset(w.env, { assetId: 1, on: '2026-07-05', note: 'Oil and filters' }, CTX);
  check((await rows())[0].lastServicedOn === '2026-07-05' || (await rows()).find((a) => a.id === 1).lastServicedOn === '2026-07-05', 'the service is recorded');
  check((await rows()).find((a) => a.id === 1).nextServiceDue === '2027-01-01' && (await att('2026-07-11')).length === 0, 'the next service moves on from the last one, and it leaves Needs attention');
  check(await codeOf(() => facts.serviceAsset(w.env, { assetId: 1, on: '2026-07-05' }, CTX)) === 'invalid_state' && await codeOf(() => facts.serviceAsset(w.env, { assetId: 1, on: '2026-06-01' }, CTX)) === 'invalid_state', 'a new service must be later than the last');

  // ---- retiring
  check(await codeOf(() => facts.retireAsset(w.env, { assetId: 2, reason: ' ' }, CTX)) === 'invalid_input', 'an asset is not retired without a reason');
  await facts.retireAsset(w.env, { assetId: 2, reason: 'Sold' }, CTX);
  const gone = (await rows({ status: 'retired' }))[0];
  check(gone.id === 2 && gone.retiredBecause === 'Sold' && gone.nextServiceDue === null && (await rows()).every((a) => a.id !== 2) && (await att('2030-01-01')).every((i) => i.ref.id !== 2), 'a retired asset keeps its reason, leaves the active list and is never due');
  check(await codeOf(() => facts.serviceAsset(w.env, { assetId: 2, on: '2026-08-01' }, CTX)) === 'invalid_state' && await codeOf(() => facts.retireAsset(w.env, { assetId: 2, reason: 'again' }, CTX)) === 'invalid_state', 'a retired asset changes no more');
  check(await codeOf(() => facts.registerAsset(w.env, { name: 'Table saw', kind: 'machine' }, CTX)) === null, 'a name whose asset is retired may be used again');

  // ---- held, and who may
  const propose = (who, capability, payload) => operations.proposeCapabilityAs(w.env, who, { capability, payload, transcript: 'test' });
  const p1 = await propose(owner, 'asset.register', { name: 'Trailer', kind: 'vehicle' });
  check(p1.status === 'held' && (await rows({ q: 'trailer' })).length === 0, 'an asset made through a proposal is held: nothing is recorded until a person approves it');
  check((await propose(nobody, 'asset.register', { name: 'Nope', kind: 'tool' })).status !== 'held', 'someone without the job permission cannot even propose one');
  for (const id of ['asset.register', 'asset.service', 'asset.retire']) check(capabilities.ENGINE_CONTRACTS.find((c) => c.id === id).permissions.join() === 'job.manage', `${id} needs the job permission`);

  // ---- nothing else moved
  const ev = await w.env.OFFICE_DB.prepare("SELECT type, COUNT(*) AS n FROM eng_event WHERE type LIKE 'asset.%' GROUP BY type").all();
  const byType = Object.fromEntries((ev.results || []).map((x) => [x.type, x.n]));
  check(byType['asset.registered'] === 4 && byType['asset.serviced'] === 1 && byType['asset.retired'] === 1, 'four assets, one service and one retirement were recorded, each as its own event');
  check((await w.env.OFFICE_DB.prepare("SELECT COUNT(*) AS n FROM eng_journal_entry").first()).n === 0, 'no entry in the books was made by any of it');
  check((await verifyIntegrity(w.env)).ok === true, 'the integrity verifier is clean');
});

if (require.main === module) kit.standalone(module.exports);
