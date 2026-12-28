// WHICH PRODUCT SOMEBODY MEANS (worker/src/engine/shelf.ts, docs/decisions/heavy-business.md), against eight full supplier lists of made-up products (tools/heavy/catalogue.js), with 122 things people say (tools/heavy/phrases.js). The rule that matters: it may ask and it may find nothing, but it NEVER puts a product on a
// quote that was not meant. No model is used here: this is the engine's own finding, after the words were taken from the sentence.
const kit = require('./engine-kit.js'), W = require('./heavy/world.js'), { score } = require('./heavy/pick.js'), { FIRST, LATER, LAST } = require('./heavy/phrases.js');

module.exports = kit.guard('which product is meant', async ({ check }) => {
  const h = W.open(); await W.shelves(h); const n = h.count('eng_item'); check(n > 900, `the lists are on the books (${n})`);
  const r = await score(h, [...FIRST, ...LATER, ...LAST]), of = (is) => r.filter((x) => x.is === is), tell = (l) => l.map((x) => `"${x.said}" -> ${x.got ?? x.which.slice(0, 3).join(' | ')}`).join('; ');
  check(of('WRONG').length === 0, `never a product that was not meant (${tell(of('WRONG'))})`);
  check(of('GUESSED').length === 0, `never picked when several fit (${tell(of('GUESSED'))})`);
  check(of('asks badly').length === 0, `when it asks, what was meant is among what it offers (${tell(of('asks badly'))})`);
  check(of('right').length >= 111 && of('missed').length <= 3, `and most are simply right (${of('right').length} right, ${of('asks').length} asked, missed: ${tell(of('missed'))})`);
  const find = async (text, spoken) => (await h.read('quotes.products', { text, ...(spoken ? { spoken: true } : {}) })).products.map((p) => p.name);
  check((await find('5mm')).every((x) => !/25mm/.test(x)) && (await find('8mm savanna')).every((x) => / 8mm /.test(x)), 'a size is that size and not the end of a longer one');
  check((await find('Savanna smoked oak 8 mm')).join() === (await find('savanna SMOKED oak 8mm')).join() && (await find('Savanna smoked oak 8 mm')).length === 1, 'typed or spoken, a size is written either way');
  check((await find('savanna smoked piano')).length === 0 && (await find('cosy twist charcoal piano')).length === 0 && (await find('cosy twist charcoal piano', true)).length === 1, 'every word that was typed counts; of a sentence one word may be strange, and then it is asked');
  const wingy = await h.read('quotes.products', { text: 'tides wingy vinyl click', spoken: true }); check(wingy.sure === false && wingy.products[0].name === 'Tides Wenge vinyl click' && (await find('cosy twist charcoal xqzt')).length === 0, 'what only sounds like it is offered as a guess, and a typed word nobody knows finds nothing');
  const id = h.db.prepare("SELECT id FROM eng_item WHERE name LIKE 'Savanna Smoked Oak laminate 8mm%'").get().id; await h.doIt('item.revise', { itemId: id, name: 'Savanna Fired Oak laminate 8mm AC4' });
  check((await find('savanna fired oak')).length === 1 && (await find('savanna smoked oak 8mm')).length === 0, 'a product that was given another name is found by that one, at once');
});
if (require.main === module) kit.standalone(module.exports);
