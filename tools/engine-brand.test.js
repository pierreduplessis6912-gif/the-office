// THE BUSINESS'S STATIONERY (worker/src/engine/brand.ts). Pinned: how documents look is kept as events and folded in order (history kept, nothing edited); the choices are curated (three templates, two fonts, three spacings, one accent colour);
// text is tidied and bounded; a contact detail must look like one; a logo is recorded as facts (where it is kept, its size, the box to crop to, how sharp it prints) and a bad key or a box outside the picture is refused; every field can be cleared with null;
// a change that changes nothing is refused; only a member who manages settings may read or set it; the books still verify with brand events in them.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine brand', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity } = eng;
  const brand = eng.brand;
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e && e.code ? e.code : 'threw:' + String(e && e.message).slice(0, 80); } };
  const now = () => brand.currentBrand(w.env);

  check(JSON.stringify(await now()) === '{}', 'a new business has no brand set');
  await facts.setBrand(w.env, { template: 'modern', accentColour: '#c0392b', spacing: 'roomy', bankDetails: '  FNB   Cheque\n 62012345678  \n\n Branch 250655 ', footerMessage: 'Thank you for your business' }, CTX);
  let b = await now();
  check(b.template === 'modern' && b.accentColour === '#C0392B' && b.spacing === 'roomy' && b.bankDetails === 'FNB Cheque\n62012345678\nBranch 250655', 'a brand is kept; the colour is upper-cased and the text tidied line by line');
  await facts.setBrand(w.env, { font: 'serif', footerMessage: null }, CTX);
  b = await now();
  check(b.font === 'serif' && b.footerMessage === undefined && b.template === 'modern', 'a later change is folded onto the earlier ones, and null clears a field');
  check(await codeOf(() => facts.setBrand(w.env, { font: 'serif' }, CTX)) === 'invalid_state', 'a change that changes nothing is refused');

  const bad = (c) => codeOf(() => facts.setBrand(w.env, c, CTX));
  check(await bad({ template: 'fancy' }) === 'invalid_input' && await bad({ font: 'comic' }) === 'invalid_input' && await bad({ spacing: 'huge' }) === 'invalid_input' && await bad({ accentColour: 'red' }) === 'invalid_input' && await bad({ accentColour: '#12345' }) === 'invalid_input', 'only the curated template, font, spacing and a #RRGGBB colour are accepted');
  check(await bad({ email: 'nope' }) === 'invalid_input' && await bad({ website: 'not a site' }) === 'invalid_input' && await bad({ phone: 'abc' }) === 'invalid_input' && await bad({ footerMessage: 'x'.repeat(201) }) === 'invalid_input' && await bad({ invoiceTerms: 'y'.repeat(801) }) === 'invalid_input', 'a contact detail must look like one, and text is bounded');
  check(await bad({}) === 'invalid_input' && await bad({ unknown: 'x' }) === 'invalid_input' && await bad('text') === 'invalid_input', 'an empty change, an unknown field and a non-object are refused');
  await facts.setBrand(w.env, { email: 'accounts@zululand.example', website: 'www.zululandflooring.co.za', phone: '+27 35 555 0101', invoiceTerms: 'Payment is due within 30 days.\nOwnership of goods passes on payment.' }, CTX);
  b = await now();
  check(b.email === 'accounts@zululand.example' && b.website === 'www.zululandflooring.co.za' && b.invoiceTerms.split('\n').length === 2, 'contact details and wording are kept');

  await facts.setBrand(w.env, { letterhead: true }, CTX);
  check((await now()).letterhead === true, 'pre-printed paper can be switched on');
  check(await bad({ letterhead: 'yes' }) === 'invalid_input' && await codeOf(() => facts.setBrand(w.env, { letterhead: true }, CTX)) === 'invalid_state', 'it is true or false, and switching on twice changes nothing');
  await facts.setBrand(w.env, { letterhead: false }, CTX);
  check((await now()).letterhead === undefined, 'false switches it off');

  // ---- the logo, as facts
  const logo = { key: 'logos/eng-a/1700000000000.png', originalKey: 'logos/eng-a/1700000000000-original.webp', format: 'png', width: 1200, height: 600, bytes: 48211, crop: { x: 100, y: 50, width: 1000, height: 500 }, quality: 'sharp' };
  await facts.setBrand(w.env, { logo }, CTX);
  b = await now();
  check(b.logo.key === logo.key && b.logo.crop.width === 1000 && b.logo.quality === 'sharp', 'a logo is recorded as facts about the stored picture');
  const badLogo = (patch) => bad({ logo: { ...logo, ...patch } });
  check(await badLogo({ key: '../secret' }) === 'invalid_input' && await badLogo({ key: 'other/x.png' }) === 'invalid_input' && await badLogo({ format: 'gif' }) === 'invalid_input' && await badLogo({ quality: 'great' }) === 'invalid_input' && await badLogo({ width: 0 }) === 'invalid_input' && await badLogo({ crop: { x: 900, y: 0, width: 500, height: 100 } }) === 'invalid_input' && await badLogo({ extra: 1 }) === 'invalid_input', 'a logo key must be a stored logo, the format and verdict must be known, and the crop must lie inside the picture');
  check(brand.brandGaps(b).includes('a footer message') && !brand.brandGaps(b).includes('a logo') && !brand.brandGaps(b).includes('bank details, so customers know where to pay'), 'what is still missing is listed (flags only)');
  await facts.setBrand(w.env, { logo: { ...logo, key: 'logos/eng-a/1700000000001.png', quality: 'soft' } }, CTX);
  check(brand.brandGaps(await now()).some((g) => /sharper logo/.test(g)), 'a soft logo is suggested for replacing');
  await facts.setBrand(w.env, { logo: null }, CTX);
  check((await now()).logo === undefined, 'the logo can be taken off');

  // ---- who may read and set it
  const read = (caps) => operations.invokeRead(w.env, { email: 'x@example.com', caps }, 'business.brand', {});
  const ok = await read(['can_manage_settings']);
  check(ok.status === 'ok' && ok.result.brand.template === 'modern' && ok.result.templates.length === 3 && ok.result.fonts.length === 2 && ok.result.spacings.length === 3 && ok.result.defaultAccent === '#1F3A5F', 'the owner reads the brand with the choices on offer');
  check((await read(['can_make_quotes'])).status === 'refused', 'a member who does not manage settings cannot read it');
  const propose = (caps, payload) => operations.proposeCapabilityAs(w.env, { email: 'x@example.com', caps }, { capability: 'business.brand.set', payload, transcript: 'test' });
  const held = await propose(['can_manage_settings'], { spacing: 'compact' });
  const denied = await propose(['can_make_quotes'], { spacing: 'compact' });
  check(held.status === 'held' && denied.status === 'refused' && denied.code === 'not_permitted', 'a change is held for approval, and refused for a member who may not make it');
  check((await verifyIntegrity(w.env)).ok === true, 'the books still verify with brand events in them');
});

if (require.main === module) kit.standalone(module.exports);
