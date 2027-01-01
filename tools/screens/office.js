// A LIFELIKE OFFICE FOR THE PICTURES (docs/decisions/screens.md): the real engine behind the real front door, on this machine only, with a made-up business that has something of everything, and names and amounts that are long on
// purpose. The app's own screens are then drawn against it (app/test_screens/screens_test.dart). Nothing here is a real person, and nothing leaves the machine.
// Usage: node tools/screens/office.js [port]   writes {base, token, today, ids} to $SCREENS_OUT (default /tmp/screens-office.json) once it is ready, and keeps serving.
const fs = require('fs'), http = require('http'), path = require('path');
process.env.HARNESS_BACKEND = 'do'; process.env.HARNESS_INDEXES = '1';
const kit = require('../engine-kit.js'), { objectState } = require('../front-door-world.js');
const port = Number(process.argv[2] || 8790), OUT = process.env.SCREENS_OUT || '/tmp/screens-office.json', B = 'sample-co', BASE = `http://localhost:${port}`;
console.log = () => {};   // the pipeline logs every request

const day = (n) => new Date(Date.now() + 2 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
// a made-up sky instead of the real one: dry today, rain tomorrow, then dry again. Everything else stays on this machine.
const outside = global.fetch, sky = () => { const steps = []; for (let d = 0; d < 8; d++) for (let h = 0; h < 24; h += 6) steps.push({ time: new Date(Date.parse(`${day(d)}T00:00:00Z`) + (h - 2) * 3600e3).toISOString(), data: { instant: { details: { air_temperature: 19 + (h === 12 ? 8 - d % 3 : 0) } }, next_6_hours: { summary: { symbol_code: d === 1 && h === 12 ? 'rain' : d === 3 ? 'cloudy' : 'clearsky_day' }, details: { precipitation_amount: d === 1 && h === 12 ? 14.2 : 0 } } } }); return { properties: { meta: { updated_at: `${day(0)}T06:10:00Z` }, timeseries: steps } }; };
global.fetch = async (url, init) => (String(url).startsWith('https://api.met.no/') ? new Response(JSON.stringify(sky()), { status: 200 }) : outside(url, init));
const line = (description, q, unit, rand) => ({ description, quantityMilli: Math.round(q * 1000), unit, unitPriceMinor: Math.round(rand * 100), taxBp: 1500 });

async function main() {
  const app = kit.bundle('index.ts', 'screens'), auth = kit.bundle('auth.ts', 'screens-auth'), shared = kit.makeWorld(), objects = new Map(), vault = new Map();
  const env = { ...shared.env, BUSINESS_ID: undefined, BUSINESS_MODE: 'object', ENGINE_REHEARSAL: '1', SESSION_SECRET: 's'.repeat(40), ADMIN_KEY: 'k-admin', ADMIN_CONFIRM_KEY: 'k-confirm', ENVIRONMENT: 'staging', METER_USAGE: '0' };
  const copy = (v) => (typeof v === 'string' ? new TextEncoder().encode(v) : new Uint8Array(v)).slice().buffer;
  env.OFFICE_VAULT = { get: async (k) => (vault.has(k) ? { arrayBuffer: async () => copy(vault.get(k).v), httpMetadata: vault.get(k).m } : null), put: async (k, v, o) => { vault.set(k, { v: copy(v), m: (o && o.httpMetadata) || {} }); }, head: async (k) => (vault.has(k) ? {} : null), delete: async (k) => { vault.delete(k); }, list: async () => ({ objects: [], truncated: false }) };
  env.AI = { run: async () => ({ response: JSON.stringify(script(env.SAID || '')) }) };
  env.BUSINESS = { idFromName: (n) => n, get: (n) => { if (!objects.has(n)) objects.set(n, new app.BusinessObject(objectState(n.replace(/^business-/, '')), env)); return objects.get(n); } };
  const ctx = { waitUntil: (p) => { Promise.resolve(p).catch(() => undefined); }, passThroughOnException() {} };
  const fetchIt = (p, init) => app.default.fetch(new Request(BASE + p, init), env, ctx);
  const admin = { 'X-Admin-Key': 'k-admin', 'X-Admin-Confirm': 'k-confirm', 'X-Target-Business': B, 'Content-Type': 'application/json' };
  await fetchIt('/admin/engine/provision-sample', { method: 'POST', headers: admin, body: JSON.stringify({ confirm: B }) });
  await fetchIt('/debug/create-membership', { method: 'POST', headers: admin, body: JSON.stringify({ google_email: 'owner@example.com', role: 'owner' }) });
  const token = await auth.signSession(env, 'owner@example.com', B), me = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const call = async (method, p, body) => { const r = await fetchIt(p, { method, headers: me, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const t = await r.text(); try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t.slice(0, 200) }; } };
  const ids = {}, missed = [];
  const find = (o, keys) => { if (!o || typeof o !== 'object') return null; for (const k of keys) if (Number.isInteger(o[k])) return o[k]; for (const v of Object.values(o)) { const f = find(v, keys); if (f !== null) return f; } return null; };
  const hold = async (what, capability, payload) => { const r = await call('POST', '/engine/proposals', { capability, payload, transcript: what }); if (r.status !== 200) { missed.push(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 220)}`); return null; } return r.body.actionId; };
  const step = async (what, capability, payload, keys = ['id']) => { const id = await hold(what, capability, payload); if (id === null) return null; const c = await call('POST', `/actions/${id}/confirm`, {}); if (c.status !== 200) { missed.push(`${what}, approval: ${c.status} ${JSON.stringify(c.body).slice(0, 220)}`); return null; } return find(c.body, keys); };

  await step('name', 'business.profile.set', { legalName: 'Sample Floors and Blinds (Pty) Ltd', tradingName: 'Sample Floors and Blinds', address: '1 Example Street, Meerensee, Richards Bay, 3900', mapPin: '-28.783112,32.037654', vatRegistered: true, vatNumber: '4000000000' });
  await step('card', 'business.card.set', { live: true, headline: 'Floors and blinds, measured and fitted', services: ['Carpets', 'Vinyl', 'Blinds'], area: 'Zululand', phone: '035 789 1234' });
  const person = (name, roles, contact = {}, kind = 'organisation') => step(name, 'party.create', { kind, name, roles, contact }, ['partyId', 'id']);
  const dube = ids.customer = await person('Dube and Daughters Interior Decorators (Pty) Ltd', ['customer'], { phone: '082 555 0101', email: 'accounts.department@dubeanddaughters.example', address: 'Unit 14, The Marina Business Park, 212 Old Main Road, Meerensee, Richards Bay, 3901' });
  const naidoo = await person('Mrs Naidoo', ['customer'], { phone: '083 555 0144' }, 'person');
  const floornet = ids.supplier = await person('Floornet Distributors KwaZulu-Natal', ['supplier'], { phone: '031 555 0190', email: 'orders@floornet.example' });
  const buildit = await person('Build It Empangeni', ['supplier']);
  const item = (sku, name, unit, more = {}) => step(name, 'item.create', { sku, name, unit, ...more }, ['itemId', 'id']);
  const vinyl = ids.item = await item('VNL-OAK-5', 'Click vinyl plank, natural weathered oak, 5 mm', 'm2', { reorderLevelMilli: 60000, reorderQtyMilli: 120000, preferredSupplierId: floornet });
  const under = await item('UND-1', 'Underlay', 'm2', { reorderLevelMilli: 50000, reorderQtyMilli: 100000, preferredSupplierId: floornet });
  const store = await step('store', 'location.create', { name: 'Main store', kind: 'warehouse' }, ['locationId', 'id']);
  if (vinyl && store) { await step('stock', 'stock.receive', { itemId: vinyl, locationId: store, quantityMilli: 84500, receivedOn: day(-20), unitCostMinor: 24350 }); await step('stock', 'stock.receive', { itemId: under, locationId: store, quantityMilli: 12000, receivedOn: day(-20), unitCostMinor: 3100 }); }
  await step('prices', 'item.price', { itemId: vinyl, unitPriceMinor: 38500, currency: 'ZAR', effectiveFrom: day(-60) });

  const roll = await item('UND-ROLL', 'Foam underlay, 3 mm', 'roll', { preferredSupplierId: floornet }), fitting = await item('FIT-1', 'Fitting labour', 'm2');
  await step('supplier list', 'supplier_prices.import', { supplierId: floornet, effectiveFrom: day(-30), rows: [{ itemId: vinyl, unit: 'm2', costMinor: 24350 }, { itemId: under, unit: 'm2', costMinor: 3100 }, { itemId: roll, unit: 'roll', costMinor: 46500 }] });
  await step('prices', 'item.price', { itemId: fitting, unitPriceMinor: 9500, currency: 'ZAR', effectiveFrom: day(-60) });
  const ash = await item('VNL-ASH-5', 'Loose-lay vinyl plank, grey ash, 5 mm', 'm2', { preferredSupplierId: floornet });
  await step('supplier list', 'supplier_prices.import', { supplierId: floornet, effectiveFrom: day(-29), rows: [{ itemId: ash, unit: 'm2', costMinor: 28100 }] });
  // the samples of both floors, and one that was laid: each kept through the same door as from a phone
  const photo = async (file, act) => {
    const form = new FormData(); form.set('photo', new Blob([fs.readFileSync(require('path').join(__dirname, file))], { type: 'image/jpeg' }), file); form.set('intent', 'show');
    const kept = await fetchIt('/engine/capture/photo', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
    const r = await call('POST', '/engine/quotes/photos', { ...act, photoId: kept.captureId }); if (r.status !== 200) missed.push(`photo ${file}: ${JSON.stringify([kept, r.body]).slice(0, 200)}`);
  };
  await photo('oak.jpg', { do: 'sample', itemId: vinyl }); await photo('ash.jpg', { do: 'sample', itemId: ash }); await photo('oak.jpg', { do: 'work', caption: 'Lounge, click vinyl plank', itemId: vinyl, mayShow: true });
  await step('what goes with it', 'item.system.set', { itemId: vinyl, wastagePercent: 10, companions: [{ itemId: roll, unit: 'roll', rule: { kind: 'coverage', coverageMilli: 15000 } }] });

  const job = (what, party, on, address) => step(what, 'job.create', { partyId: party, description: what, ...(address ? { siteAddress: address } : {}), ...(on ? { scheduledOn: on } : {}) }, ['jobId', 'id']);
  const showroom = ids.job = await job('Vinyl floor in the showroom and the passage behind the reception', dube, day(0), 'Unit 14, The Marina Business Park, Richards Bay');
  const blinds = await job('Block-out blinds, main bedroom', naidoo, day(3), '8 Pelican Crescent, Meerensee');
  await job('Measure the upstairs passage', dube, null);
  const late = await job('Laminate in the front office', dube, day(-4));
  await step('snag', 'job.snag_raise', { jobId: late, note: 'The edge strip at the back door is lifting again and somebody could trip over it' });

  const invoice = async (what, party, on, due, lines) => { const d = await call('POST', '/engine/drafts', { kind: 'invoice', direction: 'sell', partyId: party }); const s = await call('PUT', `/engine/drafts/${d.body.id}`, { expectedVersion: d.body.version, partyId: party, payload: { currency: 'ZAR', issuedOn: on, reference: what, terms: { dueOn: due }, lines } }); return step(what, 'invoice.issue', { draftId: d.body.id, expectedVersion: s.body.version }, ['documentId']); };
  const big = ids.invoice = await invoice('Showroom floor', dube, day(-76), day(-46), [line('Click vinyl plank, natural weathered oak, 5 mm, supplied', 232, 'm2', 385), line('Fitting labour, including moving the display cabinets', 232, 'm2', 95), line('Skirting', 128, 'm', 65)]);
  const part = await invoice('Front office floor', dube, day(-50), day(-20), [line('Laminate, supplied', 45, 'm2', 320), line('Fitting labour', 45, 'm2', 90)]);
  await invoice('Bedroom blinds', naidoo, day(-9), day(21), [line('Roller blinds, block-out', 4, 'each', 1450)]);
  await step('half', 'payment.record', { partyId: dube, amountMinor: 1000000, currency: 'ZAR', occurredOn: day(-22), method: 'eft', allocations: [{ documentId: part, amountMinor: 1000000 }] });
  await step('link', 'job.link', { jobId: showroom, documentId: big });
  ids.credit = await step('credit', 'credit_note.issue', { invoiceId: big, reason: 'Three square metres were not needed', issuedOn: day(-30), lines: [{ invoiceLineNo: 1, quantityMilli: 3000, unitPriceMinor: 38500 }] }, ['creditNoteId', 'documentId']);
  ids.quote = await step('quote', 'quotation.create', { partyId: dube, issuedOn: day(-4), currency: 'ZAR', lines: [line('Click vinyl plank, natural weathered oak, 5 mm', 22, 'm2', 385), line('Fitting labour', 22, 'm2', 95), line('Stair nosing', 6, 'each', 240)] }, ['quotationId', 'documentId', 'id']);
  await step('quote', 'quotation.create', { partyId: naidoo, issuedOn: day(-40), currency: 'ZAR', lines: [line('Laminate cladding', 9, 'm2', 410)] });

  await step('quote', 'quotation.create', { partyId: naidoo, issuedOn: day(-3), currency: 'ZAR', lines: [line('Click vinyl plank, natural weathered oak, 5 mm', 14, 'm2', 385), line('Fitting labour', 14, 'm2', 95)] });   // the scene that compares changes the first open quote, once for each of the three phones
  // two quotes the customer said yes to: one with nothing done about it, one with its deposit asked for and its job planned
  const yes = async (what, metres) => { const id = await step(what, 'quotation.create', { partyId: naidoo, issuedOn: day(-2), currency: 'ZAR', lines: [line(what, metres, 'm2', 385), line('Fitting labour', metres, 'm2', 95)] }, ['quotationId', 'documentId', 'id']); await step(`${what}, accepted`, 'quotation.accept', { quotationId: id }); return id; };
  ids.won = await yes('Stick-down vinyl, natural weathered oak', 31.5); ids.wonLater = await yes('Laminate for the passage', 12);
  await job('Pine deck behind the house', naidoo, day(1));
  await step('deposit', 'quotation.invoice', { quotationId: ids.wonLater, part: 'deposit', percent: 80 }); await step('its job', 'job.create', { partyId: naidoo, description: 'Laminate for the passage', quotationId: ids.wonLater, scheduledOn: day(4), endsOn: day(8) });

  // and one whose deposit is paid: its material is partly in stock, partly to order, and two suppliers have the adhesive
  const tub = await item('ADH-15', 'Pressure-sensitive adhesive, 15 litre', 'tub');
  for (const [supplierId, costMinor] of [[floornet, 118000], [buildit, 124500]]) await step('supplier list', 'supplier_prices.import', { supplierId, effectiveFrom: day(-28), rows: [{ itemId: tub, unit: 'tub', costMinor }] });
  ids.wonPaid = await step('a paid one', 'quotation.create', { partyId: naidoo, issuedOn: day(-3), currency: 'ZAR', lines: [line('Click vinyl plank, natural weathered oak, 5 mm', 132, 'm2', 385), line('Foam underlay, 3 mm', 9, 'roll', 690), line('Pressure-sensitive adhesive, 15 litre', 3, 'tub', 1650), line('Fitting labour', 120, 'm2', 95)], lineItems: [vinyl, roll, tub, fitting].map((itemId, i) => ({ lineNo: i + 1, itemId })) }, ['quotationId', 'documentId', 'id']);
  await step('its yes', 'quotation.accept', { quotationId: ids.wonPaid }); const paid = await step('its deposit', 'quotation.invoice', { quotationId: ids.wonPaid, part: 'deposit', amountMinor: 5000000 }, ['documentId']);
  await step('paid', 'payment.record', { partyId: naidoo, amountMinor: 5000000, currency: 'ZAR', occurredOn: day(-1), method: 'eft', allocations: [{ documentId: paid, amountMinor: 5000000 }] });

  // two accounts, one of them on the quote too; and a customer who says on their page that the deposit is paid, with a proof
  await step('accounts', 'business.brand.set', { bankAccounts: [{ bank: 'First National Bank', holder: 'Sample Floors and Blinds (Pty) Ltd', number: '620 1234 5678', branch: '250655', type: 'Cheque', quote: true, deposit: true, final: true }, { bank: 'Absa', holder: 'Sample Floors and Blinds (Pty) Ltd', number: '4098765432', quote: false, deposit: false, final: true }] });
  ids.wonSaid = await yes('Stick-down vinyl for the study', 14); const asked = await step('a deposit they say is paid', 'quotation.invoice', { quotationId: ids.wonSaid, part: 'deposit', percent: 80 }, ['documentId']);
  const theirs = (await call('GET', `/engine/export/share?record=document/${asked}`)).body.result?.url, proof = new FormData(); proof.set('proof', new Blob([fs.readFileSync(require('path').join(__dirname, 'ash.jpg'))], { type: 'image/jpeg' }), 'proof.jpg');
  if (theirs) { const u = new URL(theirs), r = await fetchIt(u.pathname.startsWith('/d/') ? `${u.pathname}/paid` : `${u.pathname}${u.search}&paid=1`, { method: 'POST', body: proof, redirect: 'manual' }); if (![200, 303].includes(r.status)) missed.push(`their word that it is paid: ${r.status}`); } else missed.push('the link of the deposit');

  // a finished job with photos from before and after, its invoice, and a customer who signed it off and may be shown
  ids.finished = await job('Oak vinyl in the main bedroom', naidoo, day(-2)); await step('the work is done', 'job.complete', { jobId: ids.finished });
  for (const [file, of] of [['ash.jpg', 'before'], ['oak.jpg', 'after']]) {
    const form = new FormData(); form.set('photo', new Blob([fs.readFileSync(path.join(__dirname, file))], { type: 'image/jpeg' }), file); form.set('intent', 'evidence');
    const kept = await fetchIt('/engine/capture/photo', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form }).then((r) => r.json()).catch((e) => ({ error: String(e) })), r = await call('POST', '/engine/jobs/photo', { jobId: ids.finished, photoId: kept.captureId, of }); if (r.status !== 200) missed.push(`job photo ${file}: ${JSON.stringify([kept, r.body]).slice(0, 200)}`);
  }
  // she gets it with the invoice, signs it off on her page and says that it may be shown
  ids.finishedInvoice = await step('its invoice', 'quotation.create', { partyId: naidoo, issuedOn: day(0), currency: 'ZAR', lines: [line('Oak vinyl, fitted', 21, 'm2', 420)] }, ['documentId']); await step('tied to the job', 'job.link', { jobId: ids.finished, documentId: ids.finishedInvoice });
  await step('what the customer finds after the work', 'business.profile.set', { reviewLink: 'https://g.page/r/sample/review', careText: 'Sweep, then a damp cloth.\nNo steam mop.\nFelt under the chairs.', warrantyText: 'One year on our fitting, from the day it was done.\nThe maker guarantees the vinyl itself for ten years.' });
  const hers = (await call('GET', `/engine/export/share?record=document/${ids.finishedInvoice}`)).body.result?.url;
  for (const said of [{ say: 'happy', name: 'Mrs Naidoo' }, { say: 'show', allowed: 'yes' }]) if (hers) { const u = new URL(hers), f = new FormData(); for (const [k, v] of Object.entries(said)) f.set(k, v); const r = await fetchIt(u.pathname.startsWith('/d/') ? `${u.pathname.replace(/\/work$/, "")}/work` : `${u.pathname}${u.search}&work=1`, { method: 'POST', body: f, redirect: 'manual' }); if (![200, 303].includes(r.status)) missed.push(`her word on the work: ${r.status}`); } else missed.push('the link of the finished work');

  // one that was posted, looked at and asked about, and one with nothing shown of it: both are on the Marketing page
  ids.posted = await job('Grey laminate in the passage', ids.customer, day(-9)); await step('that work is done', 'job.complete', { jobId: ids.posted }); ids.plain = await job('Blinds for the bathroom', naidoo, day(-4)); await step('and that', 'job.complete', { jobId: ids.plain });
  { const form = new FormData(); form.set('photo', new Blob([fs.readFileSync(path.join(__dirname, 'ash.jpg'))], { type: 'image/jpeg' }), 'ash.jpg'); form.set('intent', 'evidence'); const kept = await fetchIt('/engine/capture/photo', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form }).then((r) => r.json()).catch(() => ({}));
    await call('POST', '/engine/jobs/photo', { jobId: ids.posted, photoId: kept.captureId, of: 'after' }); await call('POST', '/engine/jobs/show', { jobId: ids.posted, allowed: true }); await call('POST', '/engine/jobs/show', { jobId: ids.posted, where: 'facebook', photoIds: [kept.captureId] });
    const to = (await call('GET', `/engine/marketing/link?jobId=${ids.posted}&where=facebook`)).body.result?.url, at = to && new URL(to).pathname, UA = { 'User-Agent': 'Mozilla/5.0 Chrome/126.0' }; ids.post = at;
    if (at) { for (let i = 0; i < 14; i++) await fetchIt(at, { headers: UA }); const r = await fetchIt(at, { method: 'POST', headers: UA, body: new URLSearchParams({ name: 'Thandi Nkosi', phone: '082 555 0123', need: 'Two bedrooms, about 30 square metres' }), redirect: 'manual' }); if (r.status !== 303) missed.push(`asked from a post: ${r.status}`); } else missed.push('the address of a post'); }

  ids.order = await step('order', 'purchase_order.create', { supplierId: floornet, orderedOn: day(-6), currency: 'ZAR', lines: [line('Click vinyl plank, natural weathered oak, 5 mm', 120, 'm2', 243.5), line('Adhesive', 6, 'tub', 350)] }, ['orderId', 'documentId', 'id']);
  ids.bill = await step('bill', 'supplier_invoice.record', { supplierId: floornet, invoicedOn: day(-40), dueOn: day(-10), currency: 'ZAR', supplierInvoiceNumber: 'INV-2026/00418-KZN', category: 'materials', taxInvoiceHeld: true, lines: [{ description: 'Underlay, 10 rolls', quantityMilli: 10000, unit: 'roll', unitPriceMinor: 93000, taxBp: 1500 }] }, ['billId', 'documentId', 'id']);
  ids.expense = await step('expense', 'expense.record', { supplierId: buildit, incurredOn: day(-2), method: 'card', category: 'materials', currency: 'ZAR', amountsIncludeTax: true, taxInvoiceHeld: true, amountPaidMinor: 48650, lines: [{ description: 'Screws, masking tape and two tubes of silicone', amountMinor: 48650, taxBp: 1500 }] }, ['expenseId', 'documentId', 'id']);
  ids.lead = await step('lead', 'lead.create', { name: 'Ngcobo Hardware', description: 'Shop floor, about 180 square metres, wants it done over a weekend', phone: '082 555 0177' }, ['leadId', 'id']);
  ids.kase = await step('case', 'case.open', { partyId: naidoo, description: 'One of the old blinds sticks halfway' }, ['caseId', 'id']);
  await step('bakkie', 'asset.register', { name: 'Hilux bakkie', kind: 'vehicle', serviceEveryDays: 180, since: day(-200) });
  await call('POST', '/engine/memory', { text: 'Dube pays faster after a WhatsApp than after an email', kind: 'note', aboutKind: 'party', aboutId: dube });
  await call('POST', '/engine/reminders', { items: [{ text: 'Call Mrs Naidoo about the colour of the bedroom blinds before the order goes in', dueOn: day(0) }, { text: 'Get a price for the upstairs passage', dueOn: day(2) }, { text: 'Bakkie licence', dueOn: day(-1) }] });

  // two links sent, one of them opened and one stopped again
  for (const id of [big, ids.quote, part, part, part]) await call('GET', `/engine/export/share?record=document/${id}`);
  const sent = (await call('GET', '/engine/shares')).body.result?.shares ?? []; if (sent.length < 2) missed.push('links sent');
  await call('GET', `/engine/export/share?record=document/${big}`); await call('POST', '/engine/shares/revoke', { documentId: big, shareId: (sent.find((s) => s.documentId === big) ?? {}).shareId });

  // waiting for a yes
  ids.heldPayment = await hold('Dube paid R25,000 this morning', 'payment.record', { partyId: dube, amountMinor: 2500000, currency: 'ZAR', occurredOn: day(0), method: 'eft', allocations: [{ documentId: big, amountMinor: 2500000 }] });
  ids.heldQuote = await hold('Quote Mrs Naidoo for the lounge', 'quotation.create', { partyId: naidoo, issuedOn: day(0), currency: 'ZAR', lines: [line('Click vinyl plank, natural weathered oak, 5 mm', 38.5, 'm2', 385), line('Fitting labour', 38.5, 'm2', 95), line('Skirting', 26, 'm', 65)] });

  const server = http.createServer(async (q, s) => {
    const parts = []; for await (const c of q) parts.push(c);
    const body = Buffer.concat(parts);
    if (q.url === '/engine/quotes/said') { try { env.SAID = `page: ${JSON.parse(body.toString()).text}`; } catch { env.SAID = ''; } }
    if (q.url === '/engine/ask') { try { env.SAID = JSON.parse(body.toString()).text; } catch { env.SAID = ''; } }
    try {
      const r = await fetchIt(q.url, { method: q.method, headers: q.headers, ...(body.length ? { body } : {}) });
      const out = Buffer.from(await r.arrayBuffer());
      s.writeHead(r.status, Object.fromEntries([...r.headers].filter(([k]) => k !== 'content-length'))); s.end(out);
    } catch (e) { s.writeHead(500); s.end(String(e && e.stack)); }
  });
  server.listen(port, '127.0.0.1', () => { fs.writeFileSync(OUT, JSON.stringify({ base: BASE, token, today: day(0), ids, missed }, null, 1)); });
}

/** What the reading model would have said to the sentence: the engine does the rest itself. */
function script(said) {
  if (/^page: .*piano/i.test(said)) return { changes: [{ do: 'add', what: 'moving the piano', priceCents: 45000, priceIs: 'total' }, { do: 'price', line: 'fitting', priceCents: 11000 }] };
  if (/^page: /.test(said)) return { changes: [] };
  if (/owe/i.test(said)) return { capability: 'reports.aged_receivables', arguments: {} };
  if (/quote/i.test(said)) return { capability: 'quotation.create', arguments: { customer: 'Mrs Botha', lines: [{ what: /click/i.test(said) ? 'click vinyl plank' : 'vinyl plank', quantity: 40, unit: 'm2', priceCents: 38500, priceIs: 'each' }, { what: 'fitting', quantity: 40, unit: 'm2', priceCents: 9500, priceIs: 'each' }] } };
  if (/remind/i.test(said)) return { capability: 'reminder.add', arguments: { text: said } };
  return { capability: null };
}

main().catch((e) => { process.stderr.write(String(e && e.stack) + '\n'); process.exit(1); });
