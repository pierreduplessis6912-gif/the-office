// LOADING A SUPPLIER'S PRICE LIST (docs/decisions/price-list-load.md): a file read into lines and prices, set beside the books, and loaded with one approval: new products with their boxes and their supplier, and every price.
const fs = require('fs'), path = require('path');
const kit = require('./engine-kit.js');
const FILES = path.join(__dirname, 'fixtures/price-lists');

module.exports = kit.guard('loading a price list', async ({ check }) => {
  const { readListFile, placeHeadings } = kit.bundle('list-file.ts', 'list-file'), { readPriceList, amountOf, unitOf, dateIn, beforeVat } = kit.bundle('engine/price-list.ts', 'price-list');
  const quiet = console.log; const open = async (name, text) => { const b = text !== undefined ? Buffer.from(text) : fs.readFileSync(path.join(FILES, name)); console.log = () => {}; try { return await readListFile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); } finally { console.log = quiet; } };
  const list = async (name, text) => { const f = await open(name, text); return f.ok ? readPriceList(f.tables) : { lines: [], priceNames: [], reason: f.reason }; };
  const named = (l, n) => l.lines.find((x) => x.name === n) || { prices: {} }, is = (l, n) => (l.priceNames.find((p) => p.name === n) || {}).is;

  // Excel
  let l = await list('columns.xlsx');
  check(l.lines.length === 5 && named(l, 'Natural Oak 8mm AC4').prices['Dealer price'] === 18600 && named(l, 'Natural Oak 8mm AC4').code === 'ZL-801' && named(l, 'Natural Oak 8mm AC4').unit === 'm2' && named(l, 'Natural Oak 8mm AC4').packMicro === 2400000, `an Excel list is read under its own headings (${JSON.stringify(l.lines[0])})`);
  check(is(l, 'Dealer price') === 'cost' && is(l, 'Recommended Retail') === 'retail', 'and knows the dealer price is what is paid and the recommended retail is not');
  check(l.date === '2026-12-01' && l.vat === 'excluded', `its date is read day first, and that VAT is not in it (${l.date}, ${l.vat})`);
  check(!l.lines.some((x) => /secret|Discontinued/.test(x.name)), 'a hidden sheet is not read, and a line with no price is no product');
  check(named(l, 'Winter Pine 8mm AC4').prices['Dealer price'] === 118651, 'an odd half cent is rounded');

  // PDF: two tables on one page with different columns
  l = await list('two-tables.pdf');
  check(l.lines.length === 6 && named(l, 'Natura Line 8mm').prices.Nett === 18500 && named(l, 'Natura Line 8mm').prices.Retail === 26429 && named(l, 'Natura Line 8mm').packMicro === 2292000, `a PDF keeps each price under its own heading (${JSON.stringify(named(l, 'Natura Line 8mm'))})`);
  check(named(l, 'Bella Neo 10mm AC5 water resistant').prices.Nett === 123000, 'thousands with a space are one amount');
  check(named(l, 'MDF skirting 80mm x 2.8m').prices.Nett === 9000 && named(l, 'MDF skirting 80mm x 2.8m').unit === 'length' && named(l, 'Stick-down adhesive 20kg').unit === 'tin', 'the second table on the page has columns and units of its own');
  check(l.priceNames.length === 2 && is(l, 'Nett') === 'cost' && is(l, 'Retail') === 'retail' && l.date === '2026-07-01' && l.unit === 'm2', `"Nett per m²" and "Nett" are one price (${JSON.stringify(l.priceNames)})`);
  check(!l.lines.some((x) => /Delivery/.test(x.name)), 'a sentence with an amount in it is no product');
  l = await list('no-headings.pdf');
  check(l.lines.length === 3 && l.priceNames.length === 2 && l.priceNames.every((p) => p.is === null) && l.date === '2026-11-03' && l.unit === null, 'with no headings it does not guess which price is paid, nor what it is for');
  l = await list('picture.pdf'); check(/picture of a list/.test(l.reason), 'a PDF with no words in it is said to be a picture');
  l = await list('', 'Product;Per;Cost incl VAT\n"Paint, white 20L";tin;1 150,00\nRoller;ea;57,50\n');
  check(named(l, 'Paint, white 20L').prices['Cost incl VAT'] === 115000 && named(l, 'Roller').unit === 'each' && l.vat === 'included', 'a text list with commas for cents is read');
  l = await list('', 'Range,Size,Trade\nBella,,\n,8mm,R 100.00\n,10mm,R 120.00\nNova,,\n,8mm,R 130.00\n'); check(l.lines.map((x) => x.name).join() === 'Bella 8mm,Bella 10mm,Nova 8mm', `sizes under a range take the name of the range (${l.lines.map((x) => x.name)})`);
  l = await list('', 'Item,Trade A,Trade B\nOak,R 100.00,R 90.00\n'); check(l.priceNames.filter((p) => p.is === 'cost').length === 1, 'two prices on one line are never both taken as paid');
  l = await list('', 'nothing,here\nat,all\n'); check(l.lines.length === 0 && l.problem, 'a file with no prices says so');
  check(!(await open('', 'PK\u0003\u0004 broken')).ok && !(await open('', '%PDF-1.4 broken')).ok, 'a damaged file is a plain reason, not a crash');
  check([['R 1 234,50', 123450], ['1,234.50', 123450], ['1.234,50', 123450], ['1,234', 123400], ['189', 18900], ['R189.5', 18950], ['abc', null], ['2.4 m', null]].every(([a, b]) => amountOf(a) === b), 'amounts are read however they are written');
  check(unitOf('per m²') === 'm2' && unitOf('Lin. m') === 'm' && unitOf('Boxes') === 'box' && unitOf('Oak') === null && dateIn('Effective: 1 March 2027') === '2027-03-01' && dateIn('Code 12/11/2026') === null, 'and so are units and dates');
  check(placeHeadings([{ x: 0, to: 40 }, { x: 100, to: 140 }, { x: 200, to: 240 }], [{ x: 0, to: 80 }, { x: 160, to: 190 }, { x: 260, to: 290 }]).join() === '0,1,2', 'headings on the left stand over figures on the right of the same column');

  // beside the books
  const AV = [...kit.ALL_CAPABILITIES, 'party.create', 'item.create', 'items.find', 'price_list.load', 'price_list.check', 'supplier_prices.find', 'quotes.products', 'quotes.draft'];
  const run = (spec) => kit.route({ env: { BUSINESS_ID: 'eng-a' }, seed: kit.seedReceivables(AV), ...spec }), body = (r) => (r.result && r.result.body) || {}, status = (r) => r.result && r.result.status;
  const steps = []; let n = 0; const go = (cap, payload) => { n += 1; steps.push({ method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: cap, payload, transcript: `(${cap})` } }, { method: 'POST', path: `/actions/${n}/confirm`, role: 'accountant' }); };
  go('party.create', { kind: 'organisation', name: 'Azura', roles: ['supplier'], contact: { vatNumber: '4111111111' } });
  go('item.create', { sku: 'OAK', name: 'Oak laminate 8mm', unit: 'm2' });
  go('item.create', { sku: 'GREY', name: 'Grey laminate', unit: 'm2', units: [{ name: 'Box', factorMicro: 2400000 }] });
  const before = [...steps], ask = async (lines, more = {}, role = 'accountant', b = steps) => { const r = await run({ before: b, method: 'POST', path: '/engine/price-lists/check', role, body: { supplierId: 2, vatIncluded: false, unit: 'm2', lines, ...more } }); return { status: status(r), message: body(r).message, ...(body(r).result || {}) }; };
  let c = await ask([{ name: 'Oak Laminate 8MM', costMinor: 18600, retailMinor: 26500 }, { name: 'Grey laminate 8mm', costMinor: 17200 }, { name: 'Foam underlay', unit: 'roll', packMicro: 15000000, packOf: 'm2', costMinor: 30000 }, { name: 'Natura line', packMicro: 2292000, packOf: 'm2', costMinor: 18500, code: 'NL-8' }, { name: 'Free gift', retailMinor: 100 }, { name: 'natura line', costMinor: 99 }]);
  check(c.status === 200 && c.lines.map((x) => x.status).join() === 'known,similar,new,new,problem,problem', `each line is known, close to one, new, or no use (${c.status} ${c.message} ${JSON.stringify((c.lines || []).map((x) => [x.status, x.why]))})`);
  check(c.lines[0].line.itemId === 1 && c.lines[1].suggestions[0].itemId === 2 && c.lines[1].line.name === 'Grey laminate 8mm', 'a close one is asked about, never taken');
  check(JSON.stringify(c.lines[2].line) === JSON.stringify({ name: 'Foam underlay', unit: 'm2', pack: { name: 'Roll', factorMicro: 15000000 }, pricedPer: 'Roll', costMinor: 30000 }), `a roll of 15 m² priced by the roll is kept in square metres (${JSON.stringify(c.lines[2].line)})`);
  check(c.lines[3].line.unit === 'm2' && c.lines[3].line.pack.name === 'Box' && c.lines[3].line.pricedPer === undefined, 'and one priced by the metre but sold in a box knows its box');
  const told = await ask([{ name: 'Grey laminate 8mm', itemId: 2, costMinor: 17200 }]); check(told.lines[0].status === 'known' && told.lines[0].line.itemId === 2, 'told which product it is, it is that one');
  const inc = await ask([{ name: 'Oak laminate 8mm', costMinor: 11500, retailMinor: 9000 }], { vatIncluded: true }); check(inc.lines[0].line.costMinor === 10000 && beforeVat(11500) === 10000 && inc.summary.costAboveRetail === 1, 'VAT inside the prices is taken out, and paying more than it sells for is counted so the page can warn');
  check((await ask([{ name: 'x', costMinor: 1 }], { vatIncluded: undefined })).status === 422, 'whether VAT is in the prices has to be said');
  check((await ask([{ name: 'x', costMinor: 1 }], {}, 'installer')).status === 403, 'field staff do not load prices');
  check((await ask([{ name: 'x', costMinor: 1 }], { supplierId: 1 })).status >= 400, 'a list belongs to a supplier');

  // loading it
  const take = c.lines.filter((x) => x.line && x.status !== 'similar').map((x) => x.line).concat([{ itemId: 2, unit: 'm2', costMinor: 17200 }]);
  const load = (payload, b = before) => run({ before: b, method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'price_list.load', payload: { supplierId: 2, effectiveFrom: '2026-07-01', listName: 'July', ...payload }, transcript: '(list)' } });
  const held = await load({ lines: take }); check(body(held).status === 'held', `the whole list waits as one approval (${JSON.stringify(body(held)).slice(0, 200)})`);
  const wait = [...before, { method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'price_list.load', payload: { supplierId: 2, effectiveFrom: '2026-07-01', listName: 'July', lines: take }, transcript: '(w)' } }];
  const card = (((body(await run({ before: wait, method: 'GET', path: '/actions/pending?id=4', role: 'accountant' })).pending || [])[0] || {}).card || {}).lines || [], says = (label) => (card.find((x) => x.label === label) || {}).value;
  check(says('New products') === '2' && says('Products you have') === '2' && says('Foam underlay') === 'R300.00 a roll of 15 m², new' && says('Natura line') === 'R185.00 a m², 2.292 m² in a box, new, code NL-8' && says('Oak laminate 8mm') === 'R186.00 a m², first price, they suggest R265.00', `the card says it in plain words (${JSON.stringify(card)})`);
  go('price_list.load', { supplierId: 2, effectiveFrom: '2026-07-01', listName: 'July', lines: take });
  const find = async (text) => ((body(await run({ before: steps, method: 'POST', path: '/engine/quotes/products', role: 'accountant', body: { text, marginPercent: 35 } })).result || {}).products || []);
  let f = await find('azura'); check(f.map((x) => x.name).join() === 'Foam underlay,Grey laminate,Natura line,Oak laminate 8mm', `everything on the list can now be quoted, new or not (${f.map((x) => x.name)})`);
  f = await find('natura'); check(f[0] && f[0].costMinor === 18500 && f[0].supplierName === 'Azura' && f[0].unitPriceMinor === 28462 && f[0].units.join() === 'm2,Box', `with its cost and a price at the margin (${JSON.stringify(f[0])})`);
  f = await find('foam'); check(f[0] && f[0].costMinor === 2000 && f[0].unit === 'm2', 'a roll at R300.00 costs R20.00 a square metre');
  const d = body(await run({ before: steps, method: 'POST', path: '/engine/quotes/draft', role: 'accountant', body: { lines: [{ key: 'a', itemId: 4, quantityMilli: 40000, marginPercent: 35 }] } })).result || {};
  check(d.lines && d.lines[0].packs && d.lines[0].packs.count === 18 && d.lines[0].quantityMilli === 41256, `and it is quoted in whole boxes (${JSON.stringify(d.lines && d.lines[0])})`);
  c = await ask([{ name: 'Oak laminate 8mm', costMinor: 22000 }, { name: 'Natura line', costMinor: 18500 }, { name: 'something else', code: 'NL-8', costMinor: 19000 }]);
  check(c.lines[0].status === 'known' && c.lines[0].changePercent === 18.3 && c.lines[0].bigJump === true && c.lines[1].status === 'same', `the next list shows what went up, and what stayed (${JSON.stringify(c.lines[0])})`);
  c = await ask([{ name: 'something else', code: 'NL-8', costMinor: 19000 }]); check(c.lines[0].status === 'known' && c.lines[0].itemName === 'Natura line', "their code is remembered when they change the name");

  const { systemCard } = kit.bundle('engine/product-cards.ts', 'product-cards'), w = kit.makeWorld();
  const sys = (await systemCard(w.env, { itemId: 1, wastagePercent: 10, companions: [{ itemId: 2, unit: 'Roll', rule: { kind: 'coverage', coverageMilli: 15000 } }, { itemId: 3, unit: 'kg', rule: { kind: 'per_main', perMainMilli: 400 } }, { itemId: 4, unit: 'Box', rule: { kind: 'per_job', quantityMilli: 2000 } }] })).map((x) => x.value).slice(1).join(' | ');
  check(sys === '10% | 1 roll for every 15 each | 0.4 kg for every one | 2 boxes on every job', `what goes with a product is said in plain words too (${sys})`);

  // all or nothing, and what is refused
  const bad = await load({ lines: [{ name: 'Brand new', unit: 'm2', costMinor: 100 }, { itemId: 99, unit: 'm2', costMinor: 100 }] }); check(status(bad) >= 400, 'a product that does not exist stops the list before it is held');
  check(status(await load({ lines: [{ name: 'A', unit: 'm2', costMinor: 100 }, { name: 'a', unit: 'm2', costMinor: 100 }] })) >= 400, 'one product twice is refused');
  check(status(await load({ lines: [{ name: 'A', unit: 'm2', costMinor: 0 }] })) >= 400 && status(await load({ lines: [{ unit: 'm2', costMinor: 5 }] })) >= 400 && status(await load({ lines: [{ name: 'A', itemId: 1, unit: 'm2', costMinor: 5 }] })) >= 400, 'and so are a price of nothing, a line with no product, and one that is both new and known');
  const twin = [...before, { method: 'POST', path: '/engine/proposals', role: 'accountant', body: { capability: 'price_list.load', payload: { supplierId: 2, effectiveFrom: '2026-07-01', lines: [{ name: 'Grey', unit: 'm2', costMinor: 100 }, { name: 'Grey!', unit: 'm2', costMinor: 200 }] }, transcript: '(t)' } }, { method: 'POST', path: '/actions/4/confirm', role: 'accountant' }];
  const items = ((body(await run({ before: twin, method: 'GET', path: '/engine/items?active=true', role: 'accountant' })).result || {}).items || []); check(items.filter((x) => /^Grey/.test(x.name) && x.preferredSupplierId === 2).length === 2, 'a new product knows who it is bought from'); const codes = items.map((x) => x.sku); check(codes.includes('GREY-2') && codes.includes('GREY-3'), `every new product gets a code nobody has (${codes})`);
});
if (require.main === module) kit.standalone(module.exports);
