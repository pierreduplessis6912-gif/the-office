// THE HISTORY OF ONE RECORD (record.history, worker/src/engine/history.ts, docs/decisions/history.md). Pinned: a lead, case, or vehicle or tool's history is every event recorded about THAT record and no other, in order, in plain words,
// with who recorded it; a correction shows next to what it corrected; an unknown kind, an id that is not a record and a record that does not exist are refused; it needs the job-read permission; it writes nothing.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine history', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations } = eng;
  const auth = kit.bundle('auth.ts', 'authhistory');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const nobody = { email: 'nobody@example.com', caps: [] };
  const hist = async (p, who = owner) => operations.invokeRead(w.env, who, 'record.history', p);
  const mok = (await facts.recordParty(w.env, { kind: 'organisation', name: 'Mokoena Properties', roles: ['customer'] }, CTX)).id;
  const sepo = (await facts.recordParty(w.env, { kind: 'person', name: 'Sepo', roles: ['installer'] }, CTX)).id;

  const a = (await facts.createLead(w.env, { name: 'Dlamini Guesthouse', description: 'Vinyl in 6 rooms' }, CTX)).leadId;
  const b = (await facts.createLead(w.env, { name: 'Sithole Salon' }, CTX)).leadId;
  await facts.advanceLead(w.env, { leadId: a, stage: 'contacted' }, CTX);
  await facts.editLead(w.env, { leadId: a, phone: '083 111 2222', estimateMinor: 5000000 }, { ...CTX, actorEmail: 'clerk@example.com' });
  await facts.advanceLead(w.env, { leadId: b, stage: 'quoted' }, CTX);
  await facts.winLead(w.env, { leadId: a, partyId: mok }, CTX);
  let r = await hist({ kind: 'lead', id: a });
  const e = r.result.entries;
  check(r.status === 'ok' && e.length === 4 && e[0].text === 'Noted as a lead: Dlamini Guesthouse (Vinyl in 6 rooms)' && e[1].text === 'Moved along to contacted' && e[2].text === 'Details corrected: phone, rough value' && e[3].text === 'Became a customer: Mokoena Properties', `a lead's history, in order, in plain words (got ${JSON.stringify(e.map((x) => x.text))})`);
  check(e[2].by === 'clerk@example.com' && e[0].by === 'owner@example.com' && e.every((x) => typeof x.at === 'string' && x.at.length > 0), 'each entry says who recorded it and when');
  check((await hist({ kind: 'lead', id: b })).result.entries.map((x) => x.text).join('|') === 'Noted as a lead: Sithole Salon|Moved along to quoted', "another lead's events are not in this history");

  const c = (await facts.openCase(w.env, { partyId: mok, description: 'Squeaky boards' }, CTX)).caseId;
  await facts.assignCase(w.env, { caseId: c, assigneeId: sepo }, CTX);
  await facts.resolveCase(w.env, { caseId: c, resolution: 'Re-fixed the boards' }, CTX);
  r = await hist({ kind: 'case', id: c });
  check(r.result.entries.map((x) => x.text).join('|') === 'Opened: Squeaky boards|Sepo was put on it|Resolved: Re-fixed the boards', `a case's history (got ${JSON.stringify(r.result.entries.map((x) => x.text))})`);

  const s = (await facts.registerAsset(w.env, { name: 'The Hilux', kind: 'vehicle', serviceEveryDays: 180, since: '2026-06-01' }, CTX)).assetId;
  await facts.serviceAsset(w.env, { assetId: s, on: '2026-11-30', note: 'oil and filters' }, CTX);
  await facts.retireAsset(w.env, { assetId: s, reason: 'sold' }, CTX);
  r = await hist({ kind: 'asset', id: s });
  check(r.result.entries.map((x) => x.text).join('|') === 'Registered: The Hilux (vehicle)|Serviced on 2026-11-30: oil and filters|Retired: sold', `a vehicle's history (got ${JSON.stringify(r.result.entries.map((x) => x.text))})`);

  check((await hist({ kind: 'lead', id: 999 })).status !== 'ok' && (await hist({ kind: 'invoice', id: 1 })).status !== 'ok' && (await hist({ kind: 'lead', id: 'x' })).status !== 'ok' && (await hist({ kind: 'lead' })).status !== 'ok' && (await hist({ kind: 'lead', id: 1, extra: 1 })).status !== 'ok', 'a record that does not exist, an unknown kind, a bad id, a missing id and a stray field are refused');
  check((await hist({ kind: 'lead', id: a }, nobody)).status !== 'ok', 'a member without the read permission is refused');
  const before = Number((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first()).n);
  await hist({ kind: 'lead', id: a });
  check(Number((await w.env.OFFICE_DB.prepare('SELECT COUNT(*) AS n FROM eng_event').first()).n) === before, 'reading a history writes nothing');
});
if (require.main === module) kit.standalone(module.exports);
