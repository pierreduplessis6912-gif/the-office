// CORRECTING A LEAD, A SERVICE CASE, A VEHICLE OR TOOL (lead.edit, case.edit, asset.edit; docs/decisions/edits.md). Pinned: a correction is one event naming ONLY the fields that change, each checked exactly as when the record is made;
// the record's current details are derived by folding (the earlier details stay in the history); nothing is cleared; a closed record (won, lost, resolved, retired) cannot be changed; a name cannot be changed to another open record's name;
// a field that is not editable (a case's customer, an asset's first-on-the-books date) is refused; the writes are held and need the job permission; the integrity verifier stays clean; the books are untouched.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine edits', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity } = eng;
  const auth = kit.bundle('auth.ts', 'authedits');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const read = async (cap, p = {}) => (await operations.invokeRead(w.env, owner, cap, p)).result;
  const mok = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mokoena Properties', roles: ['customer'] }, CTX)).id;

  // ---- leads
  const a = (await facts.createLead(w.env, { name: 'Dlamini Guesthouse', phone: '082 555 0101', description: 'Vinyl in 6 rooms', estimateMinor: 4500000 }, CTX)).leadId;
  const b = (await facts.createLead(w.env, { name: 'Sithole Salon' }, CTX)).leadId;
  await facts.editLead(w.env, { leadId: a, phone: '083 111 2222', estimateMinor: 5000000 }, CTX);
  let l = (await read('leads.find')).leads.find((x) => x.id === a);
  check(l.phone === '083 111 2222' && l.estimateMinor === 5000000 && l.name === 'Dlamini Guesthouse' && l.description === 'Vinyl in 6 rooms', `a lead is corrected: only the named fields change (got ${JSON.stringify(l).slice(0, 200)})`);
  const evs = await w.env.OFFICE_DB.prepare("SELECT payload_json FROM eng_event WHERE type = 'lead.edited'").all();
  check(evs.results.length === 1 && JSON.parse(evs.results[0].payload_json).changes.phone === '083 111 2222' && JSON.parse(evs.results[0].payload_json).changes.name === undefined, 'the event names only what changed; the earlier details stay in the history');
  const code = (v) => codeOf(() => facts.editLead(w.env, v, CTX));
  check(await code({ leadId: a }) === 'invalid_input' && await code({ leadId: a, stage: 'won' }) === 'invalid_input' && await code({ leadId: a, email: 'nope' }) === 'invalid_input' && await code({ leadId: a, name: 'New lead' }) === 'invalid_input' && await code({ leadId: a, estimateMinor: -1 }) === 'invalid_input' && await code({ leadId: 'x', name: 'Q' }) === 'invalid_input', 'nothing to change, a stray field, a bad email, a generic name or a bad amount are refused');
  check(await code({ leadId: a, name: 'sithole salon' }) === 'duplicate' && await code({ leadId: 99, name: 'Whoever' }) === 'not_found', 'a name another open lead has, and a lead that does not exist, are refused');
  check(await code({ leadId: a, name: 'Dlamini Lodge' }) === null && (await read('leads.find')).leads.some((x) => x.name === 'Dlamini Lodge'), 'a lead can be renamed');
  await facts.loseLead(w.env, { leadId: b, reason: 'went elsewhere' }, CTX);
  check(await code({ leadId: b, phone: '1' }) === 'invalid_state', 'a closed lead is not changed');

  // ---- cases
  const c = (await facts.openCase(w.env, { partyId: mok, description: 'Squeaky boards' }, CTX)).caseId;
  await facts.editCase(w.env, { caseId: c, description: 'Squeaky boards in the hall', siteAddress: '12 Marine Drive' }, CTX);
  let k = (await read('cases.find', { status: 'open' })).cases.find((x) => x.id === c);
  check(k.description === 'Squeaky boards in the hall' && k.siteAddress === '12 Marine Drive' && k.partyId === mok, 'a case is corrected');
  const ccode = (v) => codeOf(() => facts.editCase(w.env, v, CTX));
  check(await ccode({ caseId: c }) === 'invalid_input' && await ccode({ caseId: c, partyId: 5 }) === 'invalid_input' && await ccode({ caseId: c, jobId: 1 }) === 'invalid_input' && await ccode({ caseId: c, description: '' }) === 'invalid_input', 'a case\'s customer and job cannot be changed here, and nothing empty is accepted');
  await facts.resolveCase(w.env, { caseId: c, resolution: 'Re-fixed' }, CTX);
  check(await ccode({ caseId: c, description: 'x' }) === 'invalid_state', 'a resolved case is not changed');

  // ---- assets
  const s = (await facts.registerAsset(w.env, { name: 'The Hilux', kind: 'vehicle', serviceEveryDays: 180, since: '2026-06-01' }, CTX)).assetId;
  const s2 = (await facts.registerAsset(w.env, { name: 'Nissan Van', kind: 'vehicle' }, CTX)).assetId;
  await facts.editAsset(w.env, { assetId: s, identifier: 'ND 123-456', serviceEveryDays: 90 }, CTX);
  let v = (await read('assets.find', { status: 'active' })).assets.find((x) => x.id === s);
  check(v.identifier === 'ND 123-456' && v.serviceEveryDays === 90 && v.name === 'The Hilux' && v.since === '2026-06-01', `an asset is corrected, its start date kept (got ${JSON.stringify(v).slice(0, 200)})`);
  const acode = (x) => codeOf(() => facts.editAsset(w.env, x, CTX));
  check(await acode({ assetId: s }) === 'invalid_input' && await acode({ assetId: s, since: '2026-01-01' }) === 'invalid_input' && await acode({ assetId: s, kind: 'boat' }) === 'invalid_input' && await acode({ assetId: s, serviceEveryDays: 0 }) === 'invalid_input' && await acode({ assetId: s, name: 'nissan van' }) === 'duplicate', 'nothing to change, the start date, a wrong kind, a bad interval and another asset\'s name are refused');
  await facts.retireAsset(w.env, { assetId: s2, reason: 'sold' }, CTX);
  check(await acode({ assetId: s2, name: 'X' }) === 'invalid_state', 'a retired asset is not changed');

  // ---- held, permission, integrity, books
  const nobody = { email: 'nobody@example.com', caps: [] };
  for (const [cap, payload] of [['lead.edit', { leadId: a, source: 'referral' }], ['case.edit', { caseId: c, description: 'y' }], ['asset.edit', { assetId: s, name: 'Hilux 2' }]]) {
    const refused = await operations.proposeCapabilityAs(w.env, nobody, { capability: cap, payload, transcript: 'test' });
    check(refused.status !== 'held', `${cap}: a member without the job permission cannot propose it (got ${refused.status})`);
  }
  const held = await operations.proposeCapabilityAs(w.env, owner, { capability: 'lead.edit', payload: { leadId: a, source: 'referral' }, transcript: 'test' });
  check(held.status === 'held', `lead.edit is held for approval, not done (got ${held.status})`);
  check((await read('leads.find')).leads.find((x) => x.id === a).source !== 'referral', 'nothing changed until approval');
  const report = await verifyIntegrity(w.env);
  check(report.ok === true || (report.problems || []).length === 0, `the integrity verifier stays clean (got ${JSON.stringify(report).slice(0, 200)})`);
});
if (require.main === module) kit.standalone(module.exports);
