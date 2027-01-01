// WHERE A CUSTOMER PAYS, AND SAYING THAT THEY DID (docs/decisions/paying.md). Pinned: each paper shows the accounts switched on for it and no other; other details than a customer saw before are said before anything goes out; the page behind an invoice's link shows what is owed and takes their word; their word records
// nothing until a person approves the payment; a proof is kept only when it is a picture or a PDF, and only staff who record payments can open it.
const kit = require('./engine-kit.js');

module.exports = kit.guard('paying', async ({ check }) => {
  const eng = kit.loadEngine(), { facts } = eng, auth = kit.bundle('auth.ts', 'auth-p'), contracts = kit.bundle('capability-contract.ts', 'contract-p'), cards = kit.bundle('engine/held-card.ts', 'held-card-p'), print = kit.bundle('engine/print.ts', 'print-p'), outer = kit.bundle('engine-print.ts', 'outer-p');
  const brandOf = kit.bundle('engine/brand.ts', 'brand-p'), page = kit.bundle('pay-page.ts', 'page-p'), capture = kit.bundle('engine-capture.ts', 'capture-p'), integrity = kit.bundle('engine/integrity.ts', 'integrity-p'), won = kit.bundle('engine/won.ts', 'won-p');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const vault = new Map(); w.env.OFFICE_VAULT = { get: async (k) => (vault.has(k) ? { arrayBuffer: async () => new Uint8Array(vault.get(k)).slice().buffer } : null), put: async (k, v) => { vault.set(k, v); } };
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner }, J = JSON.stringify;
  const row = (sql, ...b) => w.env.OFFICE_DB.prepare(sql).bind(...b).first(), all = async (sql) => (await w.env.OFFICE_DB.prepare(sql).all()).results;
  const propose = (capability, p, member = owner) => contracts.proposeCapability(w.env, { capability, payload: p, transcript: 't', member });
  const confirm = async (id) => { const a = await row('SELECT id, type, payload FROM pending_actions WHERE id = ?', id); return contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); };
  const cardOf = async (id, caps = owner.caps) => { const a = await row('SELECT * FROM pending_actions WHERE id = ?', id); return (await cards.withCards(w.env, [{ ...a, payload: JSON.parse(a.payload) }], caps, owner.email))[0].card; };
  const doIt = async (capability, p) => { const h = await propose(capability, p); if (h.status !== 'held') return h; const r = await confirm(h.actionId); return r.body.outcome ?? r.body; };
  const read = async (id, params = {}, member = owner) => { const o = await eng.operations.invokeRead(w.env, member, id, params); return o.status === 'ok' ? o.result : o; };
  const today = eng.capabilities.businessToday(), bankOn = async (id) => (await print.printRecord(w.env, owner, 'document', id)).model.brand.bankDetails;

  // ---- the accounts, and which paper shows which
  const FNB = { bank: 'FNB', holder: 'Sample Floors', number: '620 1234 5678', branch: '250655', type: 'Cheque', quote: false, deposit: true, final: true }, ABSA = { bank: 'Absa', holder: 'Sample Floors', number: '4098765432', quote: false, deposit: false, final: true };
  for (const [bad, why] of [[[{ ...FNB, bank: '' }], 'no bank'], [[{ ...FNB, holder: undefined }], 'no name'], [[{ ...FNB, number: '12' }], 'too short'], [[{ ...FNB, number: '62012<b>' }], 'not a number'], [[{ ...FNB, final: 'yes' }], 'a switch that is no switch'], [[FNB, { ...FNB, bank: 'Other', number: '62012345678' }], 'the same number twice'], [[{ ...FNB, colour: 1 }], 'a stranger'], [Array.from({ length: 7 }, (_, i) => ({ ...FNB, number: `62012345${i}00` })), 'too many']])
    check(brandOf.checkBrandChange({ bankAccounts: bad }).ok === false, `refused: ${why}`);
  const cust = (await facts.recordParty(w.env, { kind: 'person', name: 'Mr Ward', roles: ['customer'], contact: { phone: '082 555 0101' } }, CTX)).id;
  const quoteOf = async (price = 100000) => { const id = (await doIt('quotation.create', { partyId: cust, issuedOn: today, currency: 'ZAR', lines: [{ description: 'Vinyl', quantityMilli: 1000, unit: 'm2', unitPriceMinor: price, taxBp: 1500 }] })).documentId; return id; };
  await facts.setBrand(w.env, { bankDetails: 'Old text 111' }, CTX);
  const q = await quoteOf(); await doIt('quotation.accept', { quotationId: q }); const dep = (await doIt('quotation.invoice', { quotationId: q, part: 'deposit', percent: 80 })).documentId;
  check(await bankOn(dep) === 'Old text 111' && await bankOn(q) === null, 'the text box from before still prints on invoices, as it was typed');
  const h = await propose('business.brand.set', { bankAccounts: [FNB, ABSA] }), c = await cardOf(h.actionId), text = (x) => x.lines.map((l) => `${l.label}: ${l.value}`).join('\n');
  check(c.title === 'Change your bank details' && /FNB: 620 1234 5678, in the name of Sample Floors, branch 250655, Cheque\. Shown on deposit invoices and final and other invoices/.test(text(c)) && /Absa: 4098765432/.test(text(c)), `the card gives every number in full and where it is shown (${text(c)})`);
  check((await propose('business.brand.set', { bankAccounts: [FNB] }, { email: 'a@example.com', caps: ['can_manage_invoices'] })).status === 'refused', 'only the owner changes where money goes');
  await confirm(h.actionId);
  check(/^FNB, Cheque {2}\| {2}Sample Floors {2}\| {2}Account 620 1234 5678 {2}\| {2}Branch 250655\nPlease use invoice \d+ as the reference$/.test(await bankOn(dep)) && await bankOn(q) === null, `a deposit invoice shows the one that is on for deposits, with a reference; the quote none (${J(await bankOn(dep))})`);

  // ---- other details than they saw before
  const share = async (id, look) => (await (await outer.handlePrintDoor(w.env, new URL(`https://x.example/engine/export/share?record=document/${id}${look ? '&look=1' : ''}`), owner)).json()).result;
  check((await share(dep, true)).warning === null && (await share(dep)).warning === null, 'nothing went out before: nothing to differ from');
  await facts.setBrand(w.env, { bankAccounts: [{ ...FNB, quote: true, deposit: false }, { ...ABSA, deposit: true }] }, CTX);
  const again = (await share(dep, true)).warning; check(/^When this was last sent, on \d+ \w+ \d{4}, it showed FNB ending 5678\. It now shows Absa ending 5432\. Check/.test(again), `an invoice sent again with another account says so (${again})`);
  const q2 = await quoteOf(200000); await share(q2); await doIt('quotation.accept', { quotationId: q2 });
  const dh = await propose('quotation.invoice', { quotationId: q2, part: 'deposit', percent: 80 }), dc = text(await cardOf(dh.actionId));
  check(/Other bank details: Quotation #\d+, sent on .*showed FNB ending 5678\. It now shows Absa ending 5432/.test(dc), `a deposit invoice with another account than the quote says so on its card (${dc})`);
  const dep2 = (await confirm(dh.actionId)).body.outcome.documentId; check(/Quotation #/.test((await share(dep2, true)).warning), 'and on the send screen'); await share(dep2);
  await facts.setBrand(w.env, { bankAccounts: [{ ...FNB, quote: true, deposit: true }, { ...ABSA, deposit: true }] }, CTX);
  const q3 = await quoteOf(300000); await share(q3); await doIt('quotation.accept', { quotationId: q3 }); await facts.setBrand(w.env, { bankAccounts: [{ ...FNB, quote: true, deposit: true }] }, CTX);
  check(!/Other bank details/.test(text(await cardOf((await propose('quotation.invoice', { quotationId: q3, part: 'deposit', percent: 80 })).actionId))), 'the same account is no news');

  // ---- the customer's page
  const url = async (id) => { const S = kit.bundle('short-links.ts', 'short-p'), m = await share(id); return new URL((await S.expand(new Request(m.url), w.env)).url); }, at = await url(dep), BROWSER = 'Mozilla/5.0 Chrome/126.0';
  const get = async (u, extra = '') => outer.handleSharedPage(w.env, new URL(u.href + extra), BROWSER, { method: 'GET' }), html = async (u) => (await get(u)).text();
  await facts.setBrand(w.env, { bankAccounts: [{ ...FNB, holder: 'Sample <b>Floors', deposit: true }, { ...ABSA, deposit: true }] }, CTX);
  const seen = await get(at), body = await seen.text(), csp = seen.headers.get('Content-Security-Policy'), nonce = (csp.match(/nonce-([0-9a-f]{32})/) || [])[1];
  check(seen.status === 200 && /To pay<\/small><b>R920\.00/.test(body) && /data-copy="62012345678"/.test(body) && /4098765432/.test(body) && /any one of these/.test(body) && /Invoice \d+<\/b>/.test(body) && /I’ve paid this/.test(body) && !/<b>Floors/.test(body), 'it says what is owed, where to pay it and the reference, and every word is escaped');
  check(nonce && body.includes(`<script nonce="${nonce}">`) && !/unsafe-inline'[^;]*;?[^;]*script|script-src[^;]*unsafe/.test(csp) && /default-src 'none'/.test(csp) && (body.match(/<script/g) || []).length === 1, `one script, by its own nonce (${csp})`);
  check((await get(at, '&pdf=1')).headers.get('Content-Type') === 'application/pdf' && (await outer.handleSharedPage(w.env, at, 'WhatsApp/2.24')).headers.get('Content-Type').includes('text/html'), 'the PDF is one tap away');
  const proofs = () => [...vault.keys()].filter((k) => k.includes('/proof/')).length;
  let told = []; const say = async (u, file) => outer.handleSharedPage(w.env, new URL(u.href + '&paid=1'), BROWSER, { method: 'POST', paid: (id) => told.push(id), form: async () => { const f = new FormData(); if (file) f.set('proof', new Blob([new Uint8Array(file)]), 'p.jpg'); return f; } });
  const waiting = async () => all("SELECT id FROM pending_actions WHERE type = 'engine.payment.record' AND status = 'pending'"), JPG = [0xff, 0xd8, 0xff, 1, 2], owed = async (id) => (await won.invoicesOf(w.env, id))[0].outstandingMinor;
  const bad = await say(at, [0x3c, 0x73, 0x76, 0x67]); check(bad.status === 422 && /not a photo or a PDF/.test(await bad.text()) && proofs() === 0 && (await waiting()).length === 0, 'a file that is neither is refused by its bytes, and kept nowhere');
  const none = await outer.handleSharedPage(w.env, new URL(at.href + '&paid=1'), BROWSER, { method: 'POST', form: async () => ({ get: () => ({ size: page.MOST_BYTES + 1, arrayBuffer: async () => { throw new Error('read'); } }) }) }); check(none.status === 422 && /too big/.test(await none.text()), 'one that is too big is not even read');
  const went = await say(at, JPG), w1 = await waiting(); check(went.status === 303 && w1.length === 1 && proofs() === 1 && J(told) === J([dep]) && await owed(q) === 92000, `their word waits for a person: nothing is paid (${went.status})`);
  await say(at, JPG); check((await waiting()).length === 1 && proofs() === 1 && told.length === 1, 'said twice, it is said once, and no second file is kept');
  check(/You said this is paid on .*with your proof/.test(await html(at)) && !/I’ve paid this/.test(await html(at)), 'the page thanks them and says that it is still to be confirmed');
  const pc = await cardOf(w1[0].id); check(pc.title === 'Is this money in your bank?' && /Mr Ward says invoice #\d+ is paid\. Their proof is below, but a proof is not the money/.test(text(pc)) && pc.photos.length === 1, `the card asks the one thing that matters (${text(pc)})`);
  const proof = (member) => capture.engineEvidencePhoto(w.env, member, new URL(`https://x.example/engine/evidence?photoId=${pc.photos[0]}`));
  check((await proof(owner)).status === 200 && (await proof({ email: 's@example.com', caps: ['can_make_quotes'] })).status === 404 && (await proof({ email: 's@example.com', caps: ['can_know_materials'] })).status === 404, 'only somebody who records payments can open the proof');
  const news = (await read('attention.find')).items[0], next = await read('quotes.next', { quotationId: q });
  check(news.kind === 'payment_said' && news.title === 'Mr Ward says they paid' && news.ref.kind === 'after_yes' && news.ref.id === q && next.invoices[0].said.actionId === w1[0].id && next.invoices[0].said.proof === true, `it is the first thing that needs attention, and the quote's page knows it (${J([news, next.invoices[0].said])})`);
  check(!(await read('attention.find', {}, { email: 's@example.com', caps: ['can_make_quotes'] })).items.some((i) => i.kind === 'payment_said'), 'not for somebody who may not see money');

  // ---- not in the bank yet, and then it is
  await w.env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'rejected' WHERE id = ?").bind(w1[0].id).run();
  check(/I’ve paid this/.test(await html(at)) && !(await read('attention.find')).items.some((i) => i.kind === 'payment_said'), 'declined, they can say it again');
  await say(at); const w2 = await waiting(), c2 = await cardOf(w2[0].id); check(w2.length === 1 && /They added no proof/.test(text(c2)) && !c2.photos, 'a proof is not needed');
  check((await confirm(w2[0].id)).status === 200 && await owed(q) === 0 && /paid in full\. Thank you/.test(await html(at)), 'approved, the money is recorded and the page says so');
  await say(at, JPG); check((await waiting()).length === 0 && proofs() === 1, 'what is paid cannot be said to be paid');
  // an order while the deposit is still owed says so
  const at2 = await url(dep2); for (let i = 0; i < 7; i++) { await say(at2); for (const x of await waiting()) await w.env.OFFICE_DB.prepare("UPDATE pending_actions SET status = 'rejected' WHERE id = ?").bind(x.id).run(); }
  check((await all(`SELECT id FROM eng_event WHERE type = 'invoice.paid_said' AND json_extract(payload_json, '$.documentId') = ${dep2}`)).length === 5, 'after five times the link takes no more');
  const orders = kit.bundle('engine/quote-order.ts', 'order-p'), oc = await orders.orderCard(w.env, { quotationId: q2, orderedOn: today }, (n) => `R${n / 100}`, (d) => d); check(oc.some((l) => l.label === 'The deposit' && /Not paid yet: R1840 is still owed/.test(l.value)), `an order before the money is in says that it is not (${J(oc)})`);
  const v = await integrity.verifyIntegrity(w.env); check(v.problems.length === 0, `the books agree with themselves (${J(v.problems).slice(0, 300)})`);
  // the final invoice has the same page
  const j = (await doIt('job.create', { partyId: cust, description: 'Floor', quotationId: q })).jobId; await doIt('job.complete', { jobId: j }); const bal = (await doIt('quotation.invoice', { quotationId: q, part: 'balance' })).documentId, bh = await html(((u) => { u.searchParams.delete('work'); return u; })(await url(bal)));   // the link leads to the finished work first
  check(/To pay<\/small><b>R230\.00/.test(bh) && /I’ve paid this/.test(bh) && /4098765432/.test(bh), 'the final invoice has the same page, with its own accounts');
});
if (require.main === module) kit.standalone(module.exports);
