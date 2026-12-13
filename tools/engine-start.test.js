// Starting a NEW engine business (block O1 of docs/decisions/engine-onboarding.md). TESTS FIRST.
// Two doors, one meaning:
//   POST /debug/directory/start-engine-business  (Worker, tier PRIVILEGED): makes a business that is an engine business from its first moment: directory row, owner, name, then the engine switched on inside the object.
//   POST /admin/engine/start                     (the business's own object, tier PRIVILEGED): switches the engine on for an EMPTY business, once.
// Rules proved here: it exists on a deployment WITHOUT ENGINE_REHEARSAL (it is the production door, so it is only ever called on Pierre's word); a business that has anything in it, or that is already an engine business
// of another kind, is refused and left untouched; asking twice changes nothing; the new business starts with NO engine rows; one business cannot see another.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine start', async ({ check }) => {
  let admin; try { admin = kit.bundle('engine/admin.ts', 'enginestart'); } catch (e) { admin = null; }
  check(Boolean(admin && admin.engineAdminRoute), 'worker/src/engine/admin.ts exists and builds');
  if (!admin || !admin.engineAdminRoute) return;
  const emptiness = kit.bundle('emptiness.ts', 'startempty');
  const tiers = kit.bundle('admin-routes.ts', 'startroutes').ADMIN_ROUTE_TIERS;
  check(tiers['POST /admin/engine/start'] === 'privileged' && tiers['POST /debug/directory/start-engine-business'] === 'privileged', 'both doors are tier PRIVILEGED (both admin secrets)');

  // ---- the object's own door, on one business at a time ------------------------------------------------------------------------------------------------------------------------------------------------
  const call = async (env, body) => {
    const url = new URL('https://office.test/admin/engine/start');
    const res = await admin.engineAdminRoute(new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), env, url, { isEmpty: emptiness.businessIsEmpty });
    return { status: res.status, body: await res.json() };
  };
  const OWNER = 'owner@new.example';
  const signedUp = () => { const w = kit.makeWorld({ businessId: 'new-eng' }); w.db.prepare("INSERT INTO memberships (google_email, role, status) VALUES (?, 'owner', 'active')").run(OWNER); w.db.prepare("INSERT INTO business_profile (name) VALUES ('New Eng')").run(); return w; };

  const w = signedUp(); let before = JSON.stringify(w.counts());
  let r = await call(w.env, { confirm: 'wrong-id', ownerEmail: OWNER });
  check(r.status === 400 && JSON.stringify(w.counts()) === before, 'with the wrong business id as confirmation it is refused and nothing is written');
  r = await call(w.env, undefined);
  check(r.status === 400 && JSON.stringify(w.counts()) === before, 'with no body at all it is refused and nothing is written');
  r = await call(w.env, { confirm: 'new-eng' });
  check(r.status === 400 && JSON.stringify(w.counts()) === before, 'without the owner it is refused: it will not guess who the business belongs to');
  r = await call(w.env, { confirm: 'new-eng', ownerEmail: 'someone.else@x.example' });
  check(r.status === 409 && JSON.stringify(w.counts()) === before, 'with a person who is not the business\'s only owner it is refused, and nothing changes');

  r = await call(w.env, { confirm: 'new-eng', ownerEmail: OWNER });
  check(r.status === 200 && r.body.started === true && r.body.mode === 'engine' && Object.entries(r.body.tables).every(([t, n]) => t === 'eng_config' || n === 0) && r.body.tables.eng_config === 3 && r.body.integrity.ok === true, `an empty business with its owner is switched to the engine with NO engine facts (only its three configuration rows) and a clean integrity verdict (${r.status})`);
  const cfg = (k) => { const x = w.db.prepare('SELECT value_json FROM eng_config WHERE key = ?').get(k); return x ? JSON.parse(x.value_json) : undefined; };
  check(cfg('mode') === 'engine' && Array.isArray(cfg('available')) && cfg('available').length > 20 && cfg('started') && cfg('started').owner === OWNER, 'it is recorded that this business was STARTED on the engine (mode, the capabilities it has, and who started it)');
  const settled = JSON.stringify(w.counts());
  r = await call(w.env, { confirm: 'new-eng', ownerEmail: OWNER });
  check(r.status === 200 && r.body.started === false && JSON.stringify(w.counts()) === settled, 'asking again says it was already started and changes nothing');
  const flagless = { ...w.env }; delete flagless.ENGINE_REHEARSAL;
  check(w.env.ENGINE_REHEARSAL === undefined && (await call(flagless, { confirm: 'new-eng', ownerEmail: OWNER })).status === 200, 'it needs no rehearsal flag: it is the production door');

  // ---- what it refuses -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const refused = async (label, mutate, expect = 409) => {
    const x = signedUp(); mutate(x.db); const was = JSON.stringify(x.counts());
    const got = await call(x.env, { confirm: 'new-eng', ownerEmail: OWNER });
    check(got.status === expect && JSON.stringify(x.counts()) === was && x.db.prepare("SELECT 1 FROM eng_config WHERE key = 'mode'").get() === undefined, `${label}: refused (${got.status}), engine NOT switched on, nothing written`);
  };
  await refused('a business with a profile the owner has filled in (a VAT number)', (db) => db.prepare("UPDATE business_profile SET vat_no = '4123456789'").run());
  await refused('a business with a second member', (db) => db.prepare("INSERT INTO memberships (google_email, role, status) VALUES ('second@x.example', 'installer', 'active')").run());
  await refused('a business with no members at all', (db) => db.prepare('DELETE FROM memberships').run());
  await refused('a business that already holds legacy data (a customer)', (db) => { const cols = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = 'customers'").get(); if (cols) db.exec("INSERT INTO customers (name) VALUES ('Old Customer')"); else throw new Error('this schema has no customers table: pick another legacy table for this check'); });
  const sampled = kit.makeWorld({ businessId: 'new-eng' }); sampled.db.prepare("INSERT INTO memberships (google_email, role, status) VALUES (?, 'owner', 'active')").run(OWNER);
  const sampleBefore = JSON.stringify(sampled.counts());
  await call({ ...sampled.env, ENGINE_REHEARSAL: '1' }, undefined);
  sampled.db.prepare("INSERT INTO eng_config (key, value_json) VALUES ('mode', '\"engine\"')").run();
  const was2 = JSON.stringify(sampled.counts());
  const again = await call(sampled.env, { confirm: 'new-eng', ownerEmail: OWNER });
  check(again.status === 409 && JSON.stringify(sampled.counts()) === was2 && sampleBefore !== was2, 'a business that is ALREADY an engine business but was not started by this door (a rehearsal sample, say) is refused and left as it is');

  // ---- the whole way, through the real front door, into real objects ---------------------------------------------------------------------------------------------------------------------------------------
  const door = (f, p, body, keys = true) => f.front(p, { method: 'POST', headers: { ...(keys ? { 'X-Admin-Key': 'fleet-admin', 'X-Admin-Confirm': 'fleet-confirm' } : {}), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const f = await kit.makeFleet({ ids: [], directory: true, autoWake: true });
  const start = '/debug/directory/start-engine-business';
  const noKeys = await door(f, start, { id: 'fresh-co', name: 'Fresh Co', owner_email: 'owner@fresh.example' }, false);
  check(noKeys.status === 401 || noKeys.status === 403, `without the admin keys the door is shut (${noKeys.status}) and no business is made`);
  check(f.directoryRaw === null || (() => { try { return f.directoryRaw.prepare("SELECT 1 FROM businesses WHERE id = 'fresh-co'").get() === undefined; } catch { return true; } })(), 'and the directory has no row for it');

  const bad = await door(f, start, { id: 'x', name: 'Fresh Co', owner_email: 'owner@fresh.example' });
  check(bad.status === 400, `a business id that is not valid is refused (${bad.status})`);
  const noName = await door(f, start, { id: 'fresh-co', name: '   ', owner_email: 'owner@fresh.example' });
  check(noName.status === 400, `a business with no name is refused (${noName.status})`);
  const noOwner = await door(f, start, { id: 'fresh-co', name: 'Fresh Co', owner_email: 'not-an-email' });
  check(noOwner.status === 400, `an owner that is not an email address is refused (${noOwner.status})`);
  check(!f.directoryRaw.prepare("SELECT 1 FROM sqlite_master WHERE name = 'businesses'").get() || f.directoryRaw.prepare("SELECT 1 FROM businesses WHERE id = 'fresh-co'").get() === undefined, 'refusals so far made no directory row');

  const made = await door(f, start, { id: 'fresh-co', name: 'Fresh Co', owner_email: 'Owner@Fresh.example' });
  const mb = await made.json();
  check(made.status === 200 && mb.started === true && mb.business === 'fresh-co' && mb.mode === 'engine', `a new business is made, started on the engine from its first moment (${made.status})`);
  const raw = f.raws['fresh-co'];
  check(raw.prepare("SELECT value FROM object_meta WHERE key = 'business_id'").get()?.value === 'fresh-co', 'its object is bound to exactly that business');
  check(raw.prepare("SELECT role, status FROM memberships WHERE lower(google_email) = 'owner@fresh.example'").get()?.role === 'owner', 'the owner is its owner (the address is stored in lower case)');
  check(raw.prepare('SELECT name FROM business_profile').get()?.name === 'Fresh Co', 'the business\'s name is in its own profile');
  check(JSON.parse(raw.prepare("SELECT value_json FROM eng_config WHERE key = 'mode'").get().value_json) === 'engine', 'the engine is switched on inside it');
  check(['eng_event', 'eng_party', 'eng_document'].every((t) => { try { return Number(raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n) === 0; } catch { return true; } }), 'it starts with NO engine facts: nothing is invented for it');
  const dir = f.directoryRaw.prepare("SELECT status, source FROM businesses WHERE id = 'fresh-co'").get();
  check(dir && dir.status === 'active' && dir.source === 'engine-start', `the directory lists it as active, made by this door (${JSON.stringify(dir)})`);
  check(f.directoryRaw.prepare("SELECT business_id FROM directory_members WHERE email = 'owner@fresh.example'").get()?.business_id === 'fresh-co', 'the owner\'s email is in the directory against that business, in lower case');

  const calls = f.calls.filter((c) => c.name === 'business-fresh-co');
  check(calls.length > 0 && calls[0].directoryHasRow === true && calls.every((c) => c.adminKey), 'the directory row came BEFORE the object\'s first request, and every call into the object carried the admin keys');

  const repeat = await door(f, start, { id: 'fresh-co', name: 'Fresh Co', owner_email: 'owner@fresh.example' });
  const rb = await repeat.json();
  check(repeat.status === 200 && rb.started === false, `asking again for the same business is told it was already started (${repeat.status})`);

  // refusals through the front door: a business that exists some other way, and an owner who belongs elsewhere
  await door(f, '/debug/directory/create-business', { id: 'legacy-co', name: 'Legacy Co', owner_email: 'owner@legacy.example' });
  const clash = await door(f, start, { id: 'legacy-co', name: 'Legacy Co', owner_email: 'owner@legacy.example' });
  check(clash.status === 409 && JSON.stringify(f.raws['legacy-co'] && f.raws['legacy-co'].prepare("SELECT 1 FROM eng_config WHERE key = 'mode'").get() || null) === 'null', `a business that already exists and was not made by this door is refused (${clash.status}) and not switched to the engine`);
  const taken = await door(f, start, { id: 'other-co', name: 'Other Co', owner_email: 'owner@fresh.example' });
  check(taken.status === 409, `an owner who already belongs to another business is refused (${taken.status}); an email is never moved`);

  // a start that fails part way must leave the business PENDING (nobody can sign in) and must not register the owner
  await wakeHalf();
  async function wakeHalf() {
    const o = await f.wake('half-co');
    f.directoryRaw.prepare("INSERT INTO businesses (id, name, plan, status, source) VALUES ('half-co', 'Half Co', 'standard', 'pending', 'engine-start')").run();
    f.raws['half-co'].prepare("INSERT INTO customers (name) VALUES ('Old Customer')").run();
    return o;
  }
  const half = await door(f, start, { id: 'half-co', name: 'Half Co', owner_email: 'owner@half.example' });
  check(half.status === 409, `a business of this door's making that turns out to hold data is refused (${half.status})`);
  check(f.directoryRaw.prepare("SELECT status FROM businesses WHERE id = 'half-co'").get().status === 'pending' && f.directoryRaw.prepare("SELECT 1 FROM directory_members WHERE email = 'owner@half.example'").get() === undefined, 'and it stays pending with its owner NOT registered in the directory, so nobody can sign in to a half-made business');

  // a second engine business cannot see the first
  const second = await door(f, start, { id: 'second-co', name: 'Second Co', owner_email: 'owner@second.example' });
  check(second.status === 200 && f.raws['second-co'] !== f.raws['fresh-co'], 'a second engine business is its own object');
  const peek = await f.direct('second-co', '/health', { headers: { 'X-Business-Id': 'fresh-co' } });
  check(peek.status === 403, `a request into the second business that names the first is refused (${peek.status})`);
});

if (require.main === module) kit.standalone(module.exports);
