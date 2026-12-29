// A MADE-UP BUSINESS FOR THE TESTS AND PICTURES OF "HOW IS BUSINESS" (app/test/insight_test.dart, app/test_screens): two years of small work recorded through the engine, and the engine's own answers to the questions the page asks, written to app/test/fixtures/insight.json. Nothing in it is real. Run again after a change to what the engine answers: node tools/insight-fixture.js
const fs = require('fs'), path = require('path'), kit = require('./engine-kit.js');
(async () => {
  const T = '2026-12-29', eng = kit.loadEngine(), { facts } = eng, Q = kit.bundle('engine/insight.ts', 'fix-q'), S = kit.bundle('engine/insight-suppliers.ts', 'fix-s'), D = kit.bundle('engine/insight-dream.ts', 'fix-d'), F = kit.bundle('engine/findings.ts', 'fix-f');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }; let seed = 11; const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const party = async (name, role) => (await facts.recordParty(w.env, { kind: 'organisation', name, roles: [role] }, CTX)).id, who = {};
  for (const n of ['Dube and Daughters Interior Decorators', 'Palm Rentals', 'Mrs Naidoo', 'Lala Lodge']) who[n] = await party(n, 'customer');
  const men = [await party('Sipho Ndlela', 'installer'), await party('Themba Khoza', 'installer')], mill = await party('Mill Floors', 'supplier'), coast = await party('Coast Flooring', 'supplier'), names = Object.keys(who);
  const line = (d, q, unit, price, tax = 1500) => ({ description: d, quantityMilli: q * 1000, unit, unitPriceMinor: price, taxBp: tax });
  for (let k = 0; k < 24; k++) for (let i = 0; i < 5; i++) {
    const c = i < 2 ? names[0] : names[1 + rnd(3)]; if (c === names[0] && k >= 22) continue;
    const on = `${2025 + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}-${String(3 + i * 5).padStart(2, '0')}`, net = (c === names[0] ? 1800000 : 700000) + rnd(900) * 1000, big = net > 2200000;
    const q = (await facts.recordDocument(w.env, { kind: 'quotation', direction: 'sell', partyId: who[c], currency: 'ZAR', issuedOn: on, lines: [line('Floor', 1, 'job', net)] }, CTX)).id; if (rnd(100) >= (big && k > 18 ? 35 : 75)) continue; await facts.acceptQuotation(w.env, { quotationId: q }, CTX);
    const id = (await facts.createJob(w.env, { partyId: who[c], description: ['Lounge vinyl', 'Passage laminate', 'Bedroom carpet', 'Office floor', 'Stairs in walnut'][rnd(5)] + `, unit ${k * 5 + i + 1}`, assigneeId: men[rnd(3) ? 0 : 1] }, CTX)).jobId, inv = await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: who[c], currency: 'ZAR', issuedOn: on, lines: [line('Floor', 1, 'job', net)] }, CTX);
    await facts.linkToJob(w.env, { jobId: id, documentId: inv.id }, CTX); const cost = Math.round(net * ((k > 20 ? 0.56 : 0.47) + rnd(8) / 100) / 100) * 115;
    const e = await facts.recordExpense(w.env, { supplierId: mill, incurredOn: on, method: 'eft', category: 'materials', currency: 'ZAR', amountsIncludeTax: true, lines: [{ description: 'Goods', amountMinor: cost, taxBp: 1500 }], amountPaidMinor: cost, taxInvoiceHeld: true }, CTX); await facts.linkToJob(w.env, { jobId: id, documentId: e.documentId }, CTX);
    await facts.logJobTime(w.env, { jobId: id, workedOn: on, minutes: 300 + rnd(400), rateMinor: 25000 }, CTX); await facts.completeJob(w.env, { jobId: id }, CTX);
  }
  const wh = (await facts.createLocation(w.env, { name: 'Shop', kind: 'warehouse' }, CTX)).locationId;
  for (const [name, unit, sell, a, b, up] of [['Stick-down adhesive, 5 litre', 'tub', 69000, 39500, 43200, 1.17], ['Foam underlay, 3 mm', 'm2', 6200, 3400, 3800, 1.16], ['Aluminium trim, 2.7 m', 'length', 29500, 17200, 18100, 1.1]]) {
    const item = (await facts.createItem(w.env, { sku: name.slice(0, 5).toUpperCase(), name, unit }, CTX)).itemId;
    const recv = async (s, on, q, cost) => { const g = await facts.recordDocument(w.env, { kind: 'goods_receipt', direction: 'buy', partyId: s, currency: 'ZAR', issuedOn: on, lines: [line('x', q, unit, cost, 0)] }, CTX); await facts.receiveStock(w.env, { itemId: item, locationId: wh, quantityMilli: q * 1000, receivedOn: on, receipt: { documentId: g.id, lineNo: 1 } }, CTX); };
    await recv(mill, '2025-02-01', 60, a); await recv(coast, '2025-02-10', 40, b); await recv(mill, '2026-05-10', 20, Math.round(a * up)); await recv(coast, '2026-06-10', 20, b); await recv(mill, '2026-08-10', 10, Math.round(a * up * 1.02));
    await facts.recordDocument(w.env, { kind: 'invoice', direction: 'sell', partyId: who[names[1]], currency: 'ZAR', issuedOn: '2026-03-03', lines: [line(name, 40, unit, sell)], terms: { lineItems: [{ lineNo: 1, itemId: item }] } }, CTX);
  }
  const year = { from: '2026-01-01', to: T, against: 'before' }, ask = (q) => Q.insight(w.env, { look: 'kept', by: 'month', ...year, ...q }, T, true), both = { supplierId: mill, otherId: coast, from: '2025-01-01', to: T }, dream = (d) => D.dream(w.env, { from: year.from, to: T, ...d }, T);
  const stands = await F.worthKnowing(w.env, T, true), worth = { measure: 'insight_worth_knowing', says: stands.findings.map((f) => `${f.says} ${f.more}`).join(' '), ...stands };
  const out = {
    worth,
    year: await ask({}), november: await ask({ from: '2026-11-01', to: '2026-11-30' }), customers: await ask({ by: 'customer' }), installers: await ask({ look: 'margin', by: 'installer' }), quotes: await ask({ look: 'quotes_won', by: 'quote_size' }), sales: await ask({ look: 'sales' }), dube: await ask({ partyId: who[names[0]] }),
    suppliers: await S.compareSuppliers(w.env, both, T), dream: await dream({}), price: await dream({ pricePercent: 5 }), hire: await dream({ monthlyMinor: 1800000 }), goal: await dream({ goalMinor: 50000000, pricePercent: 5 }),
    parties: { parties: [...names.map((n) => ({ ref: { kind: 'party', id: who[n] }, id: who[n], name: n, roles: ['customer'] })), { ref: { kind: 'party', id: mill }, id: mill, name: 'Mill Floors', roles: ['supplier'] }, { ref: { kind: 'party', id: coast }, id: coast, name: 'Coast Flooring', roles: ['supplier'] }] },
  };
  fs.writeFileSync(path.join(__dirname, '..', 'app', 'test', 'fixtures', 'insight.json'), `${JSON.stringify(out, null, 1)}\n`);
  for (const [k, v] of Object.entries(out)) console.log(k, '|', v.says ?? '');
})().catch((e) => { console.error(e); process.exit(1); });
