// LINKS YOU SENT (docs/decisions/platform-and-operations.md; worker/src/engine/sent-links.ts). Pinned: looking at the send screen makes no link; every link is in one list with its paper and who it is for, the working ones first; a member sees only links to papers they may see; a changed quotation's list still holds the links to
// the version it replaced; and stopping one stops only that one, stopping all stops the older ones too.
const kit = require('./engine-kit.js');

module.exports = kit.guard('links you sent', async ({ check }) => {
  const eng = kit.loadEngine(), { facts } = eng, outer = kit.bundle('engine-print.ts', 'engine-print-l'), door = kit.bundle('engine/print-door.ts', 'print-door-l'), auth = kit.bundle('auth.ts', 'auth-l');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const files = new Map(); w.env.OFFICE_VAULT = { get: async (k) => (files.has(k) ? { arrayBuffer: async () => files.get(k) } : null), put: async (k, v) => { files.set(k, v); } };
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, quoter = { email: 'q@example.com', caps: ['can_make_quotes'] };
  const cust = (await facts.recordParty(w.env, { kind: 'person', name: 'Mrs Naidoo', roles: ['customer'], contact: { phone: '082 555 0101', email: 'thandi@naidoo.co.za' } }, CTX)).id, lines = [{ description: 'Oak', quantityMilli: 1000, unit: 'm2', unitPriceMinor: 5000, taxBp: 0 }];
  const doc = async (kind) => (await facts.recordDocument(w.env, { kind, direction: 'sell', partyId: cust, currency: 'ZAR', issuedOn: '2026-12-01', lines }, CTX)).id, inv = await doc('invoice'), quote = await doc('quotation');
  const ask = async (id, look) => (await (await outer.handlePrintDoor(w.env, new URL(`https://x.example/engine/export/share?record=document/${id}${look ? '&look=1' : ''}`), owner)).json());
  const list = async (who, params = {}) => { const r = await eng.operations.invokeRead(w.env, who, 'document.shares', params); return r.status === 'ok' ? r.result.shares : r; };

  const seen = await ask(inv, true);
  check(seen.status === 'ok' && seen.result.to === 'Mrs Naidoo' && seen.result.phone === '082 555 0101' && /Invoice/.test(seen.result.title) && seen.result.expiresInSeconds === 5184000 && seen.result.url === undefined && (await list(owner)).length === 0, `looking says what goes to whom and makes no link (${JSON.stringify(seen)})`);
  check(seen.result.email === 'thandi@naidoo.co.za', 'and where a mail would go');
  const before = files.size, own = await outer.handlePrintDoor(w.env, new URL(`https://x.example/engine/export/link?format=pdf&record=document/${inv}`), owner), print = (await own.json()).result.url, pdf = await outer.handleSignedPrint(w.env, new URL(print));
  check(pdf.status === 200 && Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString() === '%PDF' && (await list(owner)).length === 0 && files.size === before, 'the PDF for a mail is the member\'s own print: no link is made for it, and nobody seems to have opened one');
  check([...files.keys()].some((k) => k.includes('previews/')), 'and has the picture ready for when it is sent');
  check((await ask(9999, true)).error !== undefined, 'a paper that is not there is refused');

  const a = (await ask(inv)).result, mailed = a.email;
  check(mailed === 'thandi@naidoo.co.za', 'the link comes with the address too'); const b = (await ask(quote)).result;
  const changed = (await facts.reviseQuotation(w.env, { quotationId: quote, reference: 'Again' }, CTX)).documentId, c = (await ask(changed)).result;
  let all = await list(owner);
  check(all.length === 3 && all.map((s) => s.shareId).join() === [c.shareId, b.shareId, a.shareId].join() && all.every((s) => s.to === 'Mrs Naidoo') && /^Invoice #\d+$/.test(all[2].title) && /^Quotation #\d+$/.test(all[0].title), `all of them in one list, newest first, each with its paper and who it is for (${JSON.stringify(all.map((s) => [s.title, s.to, s.replaced]))})`);
  check(all[0].replaced === false && all[1].replaced === true && all[2].replaced === false, 'and the one to a version that was replaced says so');
  check(JSON.stringify((await list(owner, { documentId: changed })).map((s) => s.documentId)) === JSON.stringify([changed, quote]) && (await list(owner, { documentId: quote })).length === 1 && (await list(owner, { documentId: inv })).length === 1, 'a changed quotation still shows the link the customer has');
  const his = await list(quoter); check(his.length === 2 && his.every((s) => s.kind === 'quotation'), `somebody who only makes quotes sees only the links to quotes (${JSON.stringify(his.map((s) => s.title))})`);
  check((await list(quoter, { documentId: inv })).status === 'refused' && (await list(owner, { documentId: 'x' })).status === 'refused', 'and cannot ask for the others');

  await door.revokeShares(w.env, owner, { documentId: inv, shareId: a.shareId }); all = await list(owner);
  check(all.length === 3 && all[2].shareId === a.shareId && all[2].status === 'revoked' && all.slice(0, 2).every((s) => s.status === 'active'), 'one stopped goes below the ones that still work');
  await ask(inv); all = await list(owner); check(all[0].documentId === inv && all[0].status === 'active' && all[3].status === 'revoked', 'a new one can be sent after');
  const stop = await door.revokeShares(w.env, owner, { documentId: changed }); all = await list(owner);
  check(stop.revoked === 2 && all.filter((s) => s.kind === 'quotation').every((s) => s.status === 'revoked') && all[0].status === 'active', 'stopping all of a quotation stops the link to the older version too, and no other paper\'s');
});
if (require.main === module) kit.standalone(module.exports);
