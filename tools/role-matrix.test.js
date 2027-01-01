const fs = require('fs');
const path = require('path');
const os = require('os');
const esbuild = require('esbuild');
const src = fs.readFileSync(process.env.SRC || path.join(__dirname, '..', 'worker', 'src', 'auth.ts'), 'utf8');

const roleCaps = src.match(/const ROLE_CAPABILITIES[^=]*=\s*\{[\s\S]*?\n\};/)[0];
const start = src.indexOf('const ENFORCE_CAPABILITIES');
const end = src.indexOf('// The signed-in member, or null.');
if (start < 0 || end < 0) throw new Error('could not extract the deployed decision code');
// The permission grid (the catalog, the guard rails and the loader the decision code now reads capabilities through).
const gridStart = src.indexOf('// The permission grid (2026-10-04');
const gridEnd = src.indexOf('// Real, new, per direct instruction — the first real item on');
if (gridStart < 0 || gridEnd < 0) throw new Error('could not extract the permission grid');
const code = roleCaps + '\n' + src.slice(gridStart, gridEnd) + '\n' + src.slice(start, end) + '\nmodule.exports = { authorizeRestrictedMember, INTENTS_THAT_ONLY_FIND_CUSTOMERS, INTENTS_THAT_ONLY_FIND_CHARACTERS, intentOnlyFindsCustomers, intentOnlyFindsCharacters, ENFORCE_CAPABILITIES, INTENT_RULES, intentCreationRefusal, intentKeepsOutOfNotes, canResolveActionType, ACTION_TYPE_CAPABILITY, ROLE_CAPABILITIES, getRoleCapabilities, applyOverrides, CAPABILITY_CATALOG, CAPABILITY_BY_KEY, EDITABLE_ROLES, isEditableCapability };';
const js = esbuild.transformSync(code, { loader: 'ts', format: 'cjs', target: 'es2022' }).code;
const compiled = path.join(os.tmpdir(), 'role-matrix-decision-under-test.js');
fs.writeFileSync(compiled, js);

// The permission tests only need a stand-in that records a status and a body. The route cases in the characterization suite
// need the REAL Response (they read the body back), so the original is kept and swapped in only while such a case runs.
global.__RealResponse = global.Response;
global.Response = class { static json(body, init) { const r = new this(); r.status = (init && init.status) || 200; r.body = body; return r; } };
const { authorizeRestrictedMember, ENFORCE_CAPABILITIES } = require(compiled);
if (ENFORCE_CAPABILITIES !== true) throw new Error('test is not running with the switch on');

const actionTypes = { 1:'job_scope_amendment', 2:'project_ambiguity', 3:'goods_received', 4:'ambiguous_person', 5:'customer_fact', 6:'identity_collision',
  7:'payment', 8:'invoice', 9:'quotation', 10:'expense', 11:'supplier_invoice', 12:'supplier_payment', 13:'variance_disposition', 14:'convert_quote',
  15:'character_fact', 16:'imported_invoice', 17:'schema_candidate', 18:'some_future_type', 19:'stock_add', 20:'cancel_order', 21:'reopen_order', 22:'link_order' };
// A stand-in database: pending actions by id for the confirm routes, and no permission-grid overrides (the defaults apply).
const env = { OFFICE_DB: { prepare: () => ({ run: async () => ({}), bind: (id) => ({ first: async () => actionTypes[id] ? { type: actionTypes[id] } : null, all: async () => ({ results: [] }), run: async () => ({}) }) }) } };

async function allowed(role, method, path) {
  const res = await authorizeRestrictedMember({ method }, env, new URL('https://x' + path), role);
  return res === null;
}
let fails = 0, total = 0;
async function expect(role, method, path, want) {
  total++;
  const got = await allowed(role, method, path);
  if (got !== want) { fails++; console.log(`FAIL  ${role.padEnd(10)} ${method.padEnd(6)} ${path}  ->  ${got ? 'ALLOWED' : 'denied'}, wanted ${want ? 'allowed' : 'denied'}`); }
}

(async () => {
  // Every route the app and server actually use, by role.
  const both = [ ['POST','/messages/text'],['POST','/files/audio'],['POST','/files/photo'],['POST','/files/document'],
                 ['GET','/actions/pending'],['GET','/embers/pending'],['GET','/business-profile/logo'],['GET','/stock'],['GET','/customers'],
                 ['GET','/debug/characters-list'] ];
  const jobs = [ ['GET','/projects'],['GET','/snags'],['POST','/snags/5/resolve'],['POST','/tasks/3/done'],['GET','/embers/tasks'],['GET','/embers/scheduler'],
                 ['GET','/debug/schedule'],['GET','/debug/tasks-list'] ];
  const money = [ ['GET','/customers/1/profitability'],['PATCH','/invoices/3'],['PATCH','/quotations/3'],['PATCH','/customers/3'],
                  ['GET','/suppliers/2/discrepancies'],['POST','/suppliers/discrepancies/4/resolve'],['GET','/delivery-exceptions'],
                  ['GET','/embers/finance'],['GET','/embers/expenses'],['GET','/embers/suppliers'],
                  ['GET','/debug/financial-snapshot'],['GET','/debug/suppliers-list'],['GET','/debug/finance-list'] ];
  const ownerOnly = [ ['GET','/leads'],['POST','/leads/1/mark-lost'],['POST','/business-profile/logo'],
                      ['POST','/files/customers-csv-import'],['POST','/files/invoices-csv-import'],['GET','/some/brand/new/route'],['POST','/actions/999/confirm'],
                      ['GET','/debug/captures'] ];  // owner-only by direct instruction, unfiltered dictation history
  const jobActions = [1,2,4,5,6], moneyActions = [7,8,9,10,11,12,13,14], ownerActions = [15,16,17,18];

  for (const [m,p] of both)      { await expect('installer',m,p,true);  await expect('accountant',m,p,true); }
  for (const [m,p] of jobs)      { await expect('installer',m,p,true);  await expect('accountant',m,p,false); }
  for (const [m,p] of money)     { await expect('installer',m,p,false); await expect('accountant',m,p,true); }
  for (const [m,p] of ownerOnly) { await expect('installer',m,p,false); await expect('accountant',m,p,false); }
  for (const id of jobActions)   for (const act of ['confirm','reject','edit-field']) { await expect('installer','POST',`/actions/${id}/${act}`,true); }
  for (const id of [1,2])        for (const act of ['confirm','reject']) { await expect('accountant','POST',`/actions/${id}/${act}`,false); }
  for (const id of [4,5,6])      { await expect('accountant','POST',`/actions/${id}/confirm`,true); }
  await expect('installer','POST','/actions/3/confirm',true);   // goods received: installers take deliveries
  for (const r of ['installer','accountant']) for (const act of ['confirm','reject']) await expect(r,'POST',`/actions/19/${act}`,true);   // "add this delivery to stock?": anyone who may know materials
  await expect('stranger','POST','/actions/19/confirm',false);
  await expect('accountant','POST','/actions/3/confirm',true);
  for (const id of moneyActions.filter(i => i !== 3)) { await expect('installer','POST',`/actions/${id}/confirm`,false); await expect('accountant','POST',`/actions/${id}/confirm`,true); }
  for (const id of ownerActions) for (const r of ['installer','accountant']) await expect(r,'POST',`/actions/${id}/confirm`,false);
  // The owner is never restricted, including by a capability the owner's own list lacks.
  for (const [m,p] of [...both,...jobs,...money,...ownerOnly]) await expect('owner',m,p,true);
  await expect('owner','POST','/actions/15/confirm',true);
  // An unknown role gets nothing beyond the open routes.
  await expect('stranger','GET','/customers',false);
  await expect('stranger','POST','/messages/text',true);

  // ---- Creation-time rules (INTENT_RULES) --------------------------------
  // The 165 cases above only ever covered CONFIRM-time and REST decisions.
  // Creation-time gating lived in index.ts and had no coverage at all, which
  // is how five financial intents went ungated while this suite stayed green.
  const { INTENT_RULES, intentCreationRefusal, ACTION_TYPE_CAPABILITY, ROLE_CAPABILITIES: RC } = require(compiled);
  const srcDir = path.dirname(process.env.SRC || path.join(__dirname, '..', 'worker', 'src', 'auth.ts'));
  const typesSrc = fs.readFileSync(path.join(srcDir, 'types.ts'), 'utf8');
  const indexSrc = fs.readFileSync(path.join(srcDir, 'index.ts'), 'utf8');
  // Rewrite Phase 3, step 1: the supplier-document decision that used to exist twice in index.ts (once per upload handler) lives in one place.
  const sharedSrc = fs.readFileSync(path.join(srcDir, 'intents', 'supplier-document.ts'), 'utf8');
  // Rewrite Phase 3, step 6: dictation (purchase order, goods received, supplier invoice, variance disposition) lives in intents/procurement.ts.
  const procurementSrc = fs.readFileSync(path.join(srcDir, 'intents', 'procurement.ts'), 'utf8');
  // Rewrite Phase 3, step 13: what the person is told (the whole reply chain) lives in intents/reply.ts.
  const replySrc = fs.readFileSync(path.join(srcDir, 'intents', 'reply.ts'), 'utf8');
  // Rewrite Phase 3, step 12: money said out loud (a customer paid, an expense, a payment to a supplier) lives in intents/payments.ts.
  const paymentsSrc = fs.readFileSync(path.join(srcDir, 'intents', 'payments.ts'), 'utf8');
  // Rewrite Phase 3, step 11: facts, notes and reminders live in intents/facts-notes.ts.
  const factsNotesSrc = fs.readFileSync(path.join(srcDir, 'intents', 'facts-notes.ts'), 'utf8');
  // Rewrite Phase 3, step 10: answering a question (every lookup scope) lives in intents/lookup.ts.
  const lookupSrc = fs.readFileSync(path.join(srcDir, 'intents', 'lookup.ts'), 'utf8');
  const unionIntents = typesSrc.match(/intent:\s*((?:"[a-z_]+"\s*\|?\s*)+);/)[1].match(/"([a-z_]+)"/g).map((x) => x.replace(/"/g, ''));
  const check = (cond, msg) => { total++; if (!cond) { fails++; console.log('FAIL  ' + msg); } };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // (a) Exhaustive both ways: every intent has a row, and no row is an orphan.
  check(unionIntents.length >= 20, `could not read the intent union from types.ts (got ${unionIntents.length})`);
  for (const i of unionIntents) check(has(INTENT_RULES, i), `intent "${i}" has no row in INTENT_RULES`);
  for (const i of Object.keys(INTENT_RULES)) check(unionIntents.includes(i), `INTENT_RULES has a row "${i}" that is not in the intent union`);

  // (b) Every held action type an intent produces is one the confirm side knows about.
  const ownerOnlyTypes = ['character_fact', 'imported_invoice', 'schema_candidate'];
  for (const [i, r] of Object.entries(INTENT_RULES))
    for (const t of r.produces) check(has(ACTION_TYPE_CAPABILITY, t) || ownerOnlyTypes.includes(t), `"${i}" produces "${t}", which ACTION_TYPE_CAPABILITY does not know`);

  // (c)+(d) Any create-vs-confirm disagreement must be a recorded decision (a reason), never an accident.
  const canConfirm = (type, role) => role === 'owner' || (ACTION_TYPE_CAPABILITY[type] || []).some((c) => (RC[role] || []).includes(c));
  for (const [i, r] of Object.entries(INTENT_RULES)) {
    if (r.produces.length === 0) continue;
    for (const role of ['accountant', 'installer']) {
      const create = intentCreationRefusal(i, RC[role]) === null;
      const confirm = r.produces.some((t) => canConfirm(t, role));
      if (create !== confirm) check(Boolean(r.reason), `"${i}": ${role} can ${create ? 'create but never confirm' : 'confirm but not create'} it, and the row carries no reason`);
    }
  }

  // The old hand-kept list must not come back as a second source of truth.
  check(!/FINANCIAL_WRITE_INTENTS/.test(indexSrc), 'index.ts still defines or uses FINANCIAL_WRITE_INTENTS; creation gating belongs in INTENT_RULES only');

  // Equivalence with the logic INTENT_RULES replaced (Phase 0a: no behaviour change).
  // DECIDED_DIFFERENCES lists, by name, every case where behaviour was changed ON PURPOSE
  // since; anything not listed there must still match the old logic exactly.
  const OLD_FINANCIAL = ['payment', 'expense', 'invoice', 'quotation', 'price_scope', 'convert_quote', 'supplier_invoice', 'supplier_payment', 'goods_received', 'purchase_order', 'variance_disposition'];
  const oldAllows = (intent, caps) => OLD_FINANCIAL.includes(intent ?? '') ? caps.includes('can_manage_invoices') : intent === 'lose_lead' ? caps.includes('can_manage_settings') : true;
  const DECIDED_DIFFERENCES = new Set([
    // Decision 1 (2026-10-02): installers may dictate goods received.
    'installer:goods_received',
    // Decision 2 (2026-10-02): money and stock are gated at creation. Stock now needs
    // can_know_materials, which every real role holds, so only a role with no capabilities changes.
    'stranger:register_stock_item', 'stranger:stock_usage', 'stranger:stocktake',
    // Decision 2, upload path (2026-10-02): a supplier statement returns the real balance owed to
    // a supplier, so it is money and needs can_manage_invoices. (A spoken one records nothing.)
    'installer:supplier_statement', 'stranger:supplier_statement',
    // Decision 9 (2026-10-04): a spoken order cancellation is money-gated like placing the order (the old logic allowed
    // any intent it did not know).
    'installer:cancel_order', 'stranger:cancel_order',
    // Decision 32 (2026-10-04): reopening a cancelled order is gated exactly like cancelling it.
    'installer:reopen_order', 'stranger:reopen_order',
    // Decision 54 (2026-10-04): linking an order to a customer is gated like cancelling it.
    'installer:link_order', 'stranger:link_order',
    // Decision 16 (2026-10-04): setting a unit conversion is gated like the rest of stock (materials access), so a role with no
    // permissions is refused; the installer, who holds materials access, is allowed, as before.
    'stranger:set_unit_conversion',
    // Decision 18 (2026-10-04): forgetting a saved conversion is gated the same way.
    'stranger:forget_unit_conversion',
  ]);
  const probes = [...unionIntents, null, undefined, '', 'some_future_intent', 'constructor', '__proto__', 'toString'];
  for (const role of ['owner', 'accountant', 'installer', 'stranger'])
    for (const intent of probes) {
      const caps = RC[role] || [];
      if (DECIDED_DIFFERENCES.has(`${role}:${intent}`)) continue;
      check((intentCreationRefusal(intent, caps) === null) === oldAllows(intent, caps), `creation decision changed for ${role} / ${String(intent)} (old logic ${oldAllows(intent, caps) ? 'allowed' : 'refused'})`);
    }
  // Decision 3 (2026-10-02): the permission check must run before ANYTHING that can write for a
  // name. reconcileCustomer/reconcileCharacter insert rows, and the identity checks hold actions.
  // Asserted on source order inside processOneExtraction, so a later edit cannot quietly reorder it.
  // Rewrite Phase 3, step 9: the opening step (the creation gate, who the sentence is about, the selection) lives in intents/opening.ts, and
  // processOneExtraction enters it first. "The gate runs before anything is written" now has two halves, both checked: the gate comes before every
  // writer inside the opening step, and the opening step is called before any writer in the function that follows it.
  const openingSrc = fs.readFileSync(path.join(srcDir, 'intents', 'opening.ts'), 'utf8');
  const fnStart = indexSrc.indexOf('async function processOneExtraction(');
  const fnBody = indexSrc.slice(fnStart);
  const gateAt = openingSrc.indexOf('intentCreationRefusal(extraction?.intent, capabilities)');
  check(fnStart > 0 && gateAt > 0, 'could not find the creation gate inside the opening step');
  const openingCallAt = fnBody.indexOf('handleOpeningStep(env, ctx,');
  check(openingCallAt > 0, 'processOneExtraction must enter the opening step');
  for (const writer of ['await reconcileCustomer(', 'await reconcileCharacter(', 'holdForConfirmation(', 'ctx.waitUntil(setSelection(', 'ctx.waitUntil(updateCaptureHint(']) {
    const at = openingSrc.indexOf(writer);
    check(at < 0 || gateAt < at, `the creation gate must run before "${writer}" inside the opening step, but it comes after`);
    const at2 = fnBody.indexOf(writer);
    check(at2 < 0 || openingCallAt < at2, `the opening step (and its creation gate) must run before "${writer}" inside processOneExtraction, but it comes after`);
  }

  // ---- Which intents only FIND a customer or supplier, never create one (rewrite Phase 3, step 3) -------------------------------
  const sameList = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const { INTENTS_THAT_ONLY_FIND_CUSTOMERS: FIND_C, INTENTS_THAT_ONLY_FIND_CHARACTERS: FIND_S, intentOnlyFindsCustomers, intentOnlyFindsCharacters } = require(compiled);
  check(sameList([...FIND_C].sort(), ['cancel_order', 'forget_unit_conversion', 'link_order', 'lookup', 'purchase_order', 'reopen_order', 'set_unit_conversion', 'supplier_statement']), 'the intents that may only FIND a customer must be exactly: lookup, cancel, reopen, link, the two unit conversions, a supplier statement, and an order');
  check(sameList([...FIND_S].sort(), ['cancel_order', 'forget_unit_conversion', 'link_order', 'lookup', 'reopen_order', 'set_unit_conversion', 'supplier_statement']), 'the intents that may only FIND a supplier must be exactly the same, without an order (an order may create a new supplier)');
  check(sameList([...FIND_C].filter((i) => !FIND_S.has(i)), ['purchase_order']) && [...FIND_S].every((i) => FIND_C.has(i)), 'the two lists differ by exactly one intent: purchase_order');
  check([...FIND_C].every((i) => Object.prototype.hasOwnProperty.call(INTENT_RULES, i)), 'every intent named in the find-only lists must be a real intent');
  check(intentOnlyFindsCustomers('purchase_order') === true && intentOnlyFindsCharacters('purchase_order') === false, 'an order may create a new supplier but never a customer');
  check(['invoice', 'payment', 'note', 'quotation', 'goods_received', 'raise_snag', 'stocktake'].every((i) => !intentOnlyFindsCustomers(i) && !intentOnlyFindsCharacters(i)), 'ordinary recording intents are not find-only');
  check(!intentOnlyFindsCustomers(null) && !intentOnlyFindsCustomers(undefined) && !intentOnlyFindsCustomers('not_an_intent') && !intentOnlyFindsCharacters(''), 'a missing or unknown intent is not find-only (it is handled as before)');
  check((openingSrc.match(/intentOnlyFindsCustomers\(extraction\.intent\)/g) || []).length === 1 && (openingSrc.match(/intentOnlyFindsCharacters\(extraction\.intent\)/g) || []).length === 1 && !/intentOnlyFinds/.test(indexSrc), 'the opening step must ask the table, once for customers and once for suppliers (and nothing else in index.ts may)');
  check(!/extraction\.intent === "lookup" \|\| extraction\.intent === "cancel_order"/.test(indexSrc), 'index.ts must not carry its own hand-written list of find-only intents');

  // The decided differences themselves, asserted explicitly so they cannot drift silently.
  check(intentCreationRefusal('goods_received', RC.installer) === null, 'decision 1: an installer must be able to dictate goods received');
  check(intentCreationRefusal('goods_received', RC.accountant) === null && intentCreationRefusal('goods_received', RC.owner) === null, 'goods_received must stay allowed for accountant and owner');
  check(intentCreationRefusal('goods_received', RC.stranger || []) !== null, 'goods_received must stay refused for a role with no capabilities');
  for (const i of ['register_stock_item', 'stock_usage', 'stocktake']) {
    for (const role of ['owner', 'accountant', 'installer']) check(intentCreationRefusal(i, RC[role]) === null, `${role} must still be able to dictate ${i}`);
    check(/Recording stock isn't available/.test(intentCreationRefusal(i, []) || ''), `${i} must be refused, with the stock wording, for a role with no capabilities`);
  }
  check(intentCreationRefusal('purchase_order', RC.installer) !== null, 'purchase_order (a direct write; this gate is its only gate) must stay refused for installers');
  // ---- Upload path (decision 2, 2026-10-02) ---------------------------------
  // /files/document and /files/photo decide by the supplier an upload resolves to, not by a spoken
  // intent, so they ask the same table using three keys: supplier_invoice (a held money action),
  // goods_received (a direct stock write) and supplier_statement (a money read).
  const uploadOutputs = { supplier_invoice: { owner: true, accountant: true, installer: false },
                          goods_received: { owner: true, accountant: true, installer: true },
                          supplier_statement: { owner: true, accountant: true, installer: false } };
  for (const [out, byRole] of Object.entries(uploadOutputs))
    for (const [role, want] of Object.entries(byRole))
      check((intentCreationRefusal(out, RC[role]) === null) === want, `upload output "${out}" for ${role}: expected ${want ? 'allowed' : 'refused'}`);
  check(/Checking supplier statements isn't available/.test(intentCreationRefusal('supplier_statement', RC.installer) || ''), 'statement refusal wording changed');
  // Rewrite Phase 3, step 2: order management (cancel, reopen, link an existing order; a supplier's statement; a unit conversion) lives in
  // intents/order-admin.ts. Nothing may grow back in index.ts, and index.ts must really call it, in the original order.
  const orderAdminSrc = fs.readFileSync(path.join(srcDir, 'intents', 'order-admin.ts'), 'utf8');
  check((indexSrc.match(/handleOrderHolds\(env,/g) || []).length === 1 && (indexSrc.match(/handleOrderRecords\(env,/g) || []).length === 1, 'index.ts must call handleOrderHolds and handleOrderRecords exactly once each');
  check(indexSrc.indexOf('handleOrderHolds(env,') > 0 && indexSrc.indexOf('handleOrderHolds(env,') < indexSrc.indexOf('handleOrderRecords(env,'), 'the held order actions must still be decided before the two that write immediately (the order of database writes must not change)');
  check(/orderHoldsResult\.pendingActionId !== null/.test(indexSrc) && /pendingActionId = orderHoldsResult\.pendingActionId/.test(indexSrc) && /pendingActionType = orderHoldsResult\.pendingActionType/.test(indexSrc), 'the held action\'s number and type must be handed back to the caller');
  check(/else if \(orderHoldsResult\) \{\s*message = orderHoldsResult\.message;/.test(replySrc) && /else if \(orderRecordsResult\) \{\s*message = orderRecordsResult\.message;/.test(replySrc), 'the order handlers\' replies must be used as the message');
  for (const gone of ['cancelOrderHold', 'reopenOrderHold', 'linkOrderHold', 'supplierStatementReply', 'unitConversionMessage', 'holdForConfirmation(env, "cancel_order"', 'holdForConfirmation(env, "reopen_order"', 'holdForConfirmation(env,\n          "link_order"', 'recordSupplierStatement(', 'setUnitConversion(', 'forgetUnitConversions(']) check(!indexSrc.includes(gone), `index.ts must not carry its own copy of order management (found: ${gone.replace(/\n\s*/g, ' ')})`);
  for (const must of ['holdForConfirmation(env, "cancel_order"', 'holdForConfirmation(env, "reopen_order"', '"link_order"', 'recordSupplierStatement(', 'setUnitConversion(', 'forgetUnitConversions(']) check(orderAdminSrc.includes(must), `intents/order-admin.ts must hold or record: ${must}`);
  // Rewrite Phase 3, step 4: stock (register an item, usage, stocktake) lives in intents/stock.ts. Nothing may grow back in index.ts.
  const stockSrc = fs.readFileSync(path.join(srcDir, 'intents', 'stock.ts'), 'utf8');
  check((indexSrc.match(/handleStock\(env,/g) || []).length === 1, 'index.ts must call handleStock exactly once');
  check(/else if \(stockResult\) \{\s*message = stockResult\.message;/.test(replySrc), 'the stock handler\'s reply must be used as the message');
  for (const gone of ['registerStockItem(', 'recordStockUsage(', 'recordStocktake(', 'extractStockUsage(', 'extractStocktake(', 'extractStockItemRegistration(', 'stockRegistrationResult', 'stockUsageResult', 'stocktakeResult', 'stockUnitQuestion']) check(!indexSrc.includes(gone), `index.ts must not carry its own copy of the stock logic (found: ${gone})`);
  for (const must of ['registerStockItem(', 'recordStockUsage(', 'recordStocktake(', 'checkStockUnit(', 'getTrackedStockItems(']) check(stockSrc.includes(must), `intents/stock.ts must do: ${must}`);
  // Rewrite Phase 3, step 5: snags and leads live in intents/snags-leads.ts. Nothing may grow back in index.ts.
  const snagsLeadsSrc = fs.readFileSync(path.join(srcDir, 'intents', 'snags-leads.ts'), 'utf8');
  check((indexSrc.match(/handleSnagsAndLeads\(env,/g) || []).length === 1, 'index.ts must call handleSnagsAndLeads exactly once');
  check(/else if \(snagsLeadsResult\) \{\s*message = snagsLeadsResult\.message;/.test(replySrc), 'the snags-and-leads reply must be used as the message');
  // The plain REST routes (resolve a snag, mark a lead lost) legitimately use resolveSnag and markLeadLost themselves, so this guard reads only the big function.
  const poeStart = indexSrc.indexOf('async function processOneExtraction(');
  const poeSrc = indexSrc.slice(poeStart, indexSrc.indexOf('\n}\n', poeStart));
  check(poeStart > 0 && poeSrc.length > 5000, 'could not isolate processOneExtraction');
  for (const gone of ['recordSnag(', 'resolveSnag(', 'recordLead(', 'markLeadLost(', 'extractSnag(', 'extractSnagResolution(', 'extractLead(', 'extractLeadLost(', 'getOpenSnagsForCustomer(', 'getOpenLeads(', 'snagResult', 'snagResolutionResult', 'leadResult', 'leadLostResult', 'snagNoCustomer']) check(!poeSrc.includes(gone), `processOneExtraction must not carry its own copy of the snag and lead logic (found: ${gone})`);
  for (const must of ['recordSnag(', 'resolveSnag(', 'recordLead(', 'markLeadLost(', 'getOpenSnagsForCustomer(', 'getOpenLeads(']) check(snagsLeadsSrc.includes(must), `intents/snags-leads.ts must do: ${must}`);
  check(openingSrc.includes('extraction.intent === "raise_lead" || extraction.intent === "lose_lead"'), 'the opening step must still keep a lead\'s name from being matched as a customer');
  // Rewrite Phase 3, step 6: procurement by dictation lives in intents/procurement.ts. Nothing may grow back in the big function, and a held
  // action must never be lost: the handler hands back its number and type even when no reply branch matched, and the reply is used only when there is one.
  check((indexSrc.match(/handleProcurement\(env,/g) || []).length === 1, 'index.ts must call handleProcurement exactly once');
  check(/procurementResult\.pendingActionId !== null/.test(indexSrc) && /pendingActionId = procurementResult\.pendingActionId/.test(indexSrc) && /pendingActionType = procurementResult\.pendingActionType/.test(indexSrc), 'the procurement handler\'s held action (number and type) must be handed back to the caller');
  check(/else if \(procurementResult && procurementResult\.message !== null\) \{\s*message = procurementResult\.message;/.test(replySrc), 'the procurement reply must be used only when there is one (a held action must never be lost to a missing reply)');
  check(/return \{ message, pendingActionId, pendingActionType \};/.test(procurementSrc) && !/if \(message === null\) return null;/.test(procurementSrc), 'the procurement handler must return the held action even when no reply matched');
  const poeStart6 = indexSrc.indexOf('async function processOneExtraction(');
  const poeSrc6 = indexSrc.slice(poeStart6, indexSrc.indexOf('\n}\n', poeStart6));
  for (const gone of ['purchaseOrderResult', 'purchaseOrderNoItems', 'purchaseOrderNoSupplier', 'goodsReceivedMessage', 'goodsReceivedNoItems', 'goodsReceivedNoSupplier', 'supplierInvoiceDuplicate', 'supplierInvoiceNoOpenPo', 'supplierInvoiceConverted', 'dispositionResult', 'dispositionNoSupplier', 'dispositionNoOpenDiscrepancy', 'extractPurchaseOrder(', 'extractGoodsReceived(', 'extractSupplierInvoice(', 'recordPurchaseOrder(', 'planDelivery(']) check(!poeSrc6.includes(gone), `processOneExtraction must not carry its own copy of the procurement logic (found: ${gone})`);
  for (const must of ['recordPurchaseOrder(', 'extractGoodsReceived(', 'planDelivery(', 'holdForConfirmation(', 'extractSupplierInvoice(', 'findDuplicateSupplierInvoice(']) check(procurementSrc.includes(must), `intents/procurement.ts must do: ${must}`);
  // Rewrite Phase 3, step 8: job pricing by dictation lives in intents/job-pricing.ts as a STATE BAG: it can finish the whole result early (`terminal`),
  // find a customer, hold an action, and hand back ten values the reply code reads. Every one of those hand-backs is a place something can be lost.
  const jobPricingSrc = fs.readFileSync(path.join(srcDir, 'intents', 'job-pricing.ts'), 'utf8');
  check((indexSrc.match(/handleJobPricing\(env,/g) || []).length === 1, 'index.ts must call handleJobPricing exactly once');
  check(/if \(jobPricing\.terminal\) return jobPricing\.terminal;/.test(indexSrc), 'a finished result from the job-pricing handler (the "update that job?" question) must be returned at once');
  check(/customer = jobPricing\.customer;/.test(indexSrc) && /pendingActionId = jobPricing\.pendingActionId;/.test(indexSrc) && /pendingActionType = jobPricing\.pendingActionType;/.test(indexSrc), 'the customer the handler found and the action it held must be handed back to the caller');
  const jpStateKeys = (jobPricingSrc.match(/export interface JobPricingState \{([\s\S]*?)\n\}/)[1].match(/^\s{2}(\w+):/gm) || []).map((s) => s.trim().replace(':', '')).sort();
  check(jpStateKeys.length === 10 && /const jobState = jobPricing\.state!;/.test(indexSrc) && /jobPricing: jobState,/.test(indexSrc) && /jobState\.workObservationResult\?\.jobScopeId \?\? jobState\.jobScopeIdForPricing/.test(indexSrc), `all ten job-pricing values (${jpStateKeys.join(', ')}) must travel together as one object to the reply and the final return`);
  check(new RegExp('state: \\{ ' + jpStateKeys.join(', ') + ' \\}').test(jobPricingSrc), 'the handler\'s final return must hand back every one of the ten values');
  check((jobPricingSrc.match(/return \{ terminal: jobAmendmentReturn\(/g) || []).length === 2 && (jobPricingSrc.match(/state: null \};/g) || []).length === 2 && (jobPricingSrc.match(/return \{ terminal: null,/g) || []).length === 1, 'the handler must have exactly two early returns (state null: later variables do not exist yet) and one final return');
  const poeStart8 = indexSrc.indexOf('async function processOneExtraction(');
  const poeSrc8 = indexSrc.slice(poeStart8, indexSrc.indexOf('\n}\n', poeStart8));
  for (const gone of ['extractWorkObservation(', 'recordWorkObservation(', 'checkForJobScopeAmendment(', 'findOpenJobWithSameWork(', 'extractScopePricing(', 'attachToSiblingJobScope(', 'findSiblingCustomer(', 'holdForConfirmation(env,\n        "invoice"', 'transcriptMentionsPricing', 'buildQuotationLineItems', 'jobScopeIdForPricing =', 'invoiceMatchedJob =']) check(!poeSrc8.includes(gone), `processOneExtraction must not carry its own copy of the job-pricing logic (found: ${gone.replace(/\n\s*/g, ' ')})`);
  for (const must of ['extractWorkObservation(', 'recordWorkObservation(', 'checkForJobScopeAmendment(', 'findOpenJobWithSameWork(', 'extractScopePricing(', 'attachToSiblingJobScope(', 'findSiblingCustomer(', 'buildQuotationLineItems(', 'transcriptMentionsPricing(']) check(jobPricingSrc.includes(must), `intents/job-pricing.ts must do: ${must}`);
  // Rewrite Phase 3, step 9: the opening step lives in intents/opening.ts. It returns EITHER a finished result OR a small state object.
  check((indexSrc.match(/handleOpeningStep\(env, ctx,/g) || []).length === 1, 'index.ts must call handleOpeningStep exactly once');
  check(/if \(!\("opening" in opening\)\) return opening;/.test(indexSrc), 'a finished result from the opening step (a refusal, an identity question, forget-last) must be returned at once');
  check(/extraction = opening\.extraction;/.test(indexSrc) && /let \{ customer, character, pendingActionId, pendingActionType, canManageInvoicesForWrites \} = opening;/.test(indexSrc), 'the extraction (which the opening step may update) and the five values the rest of the function needs must come back');
  const openingStateKeys = (openingSrc.match(/export interface OpeningState \{([\s\S]*?)\n\}/)[1].match(/^\s{2}(\w+):/gm) || []).map((s) => s.trim().replace(':', '')).filter((k) => k !== 'opening' && k !== 'extraction').sort();
  const openingDestructured = ((indexSrc.match(/let \{ ([\w, ]+) \} = opening;/) || [,''])[1]).split(',').map((s) => s.trim()).sort();
  check(JSON.stringify(openingStateKeys) === JSON.stringify(openingDestructured) && openingStateKeys.length === 5, `the five values the function needs must all come back under their original names (state: ${openingStateKeys.join(', ')}; destructured: ${openingDestructured.join(', ')})`);
  check(/return \{ opening: true, extraction, customer, character, pendingActionId, pendingActionType, canManageInvoicesForWrites \};/.test(openingSrc), 'the opening step\'s final return must hand back the extraction and all five values');
  const poeStart9 = indexSrc.indexOf('async function processOneExtraction(');
  const poeSrc9 = indexSrc.slice(poeStart9, indexSrc.indexOf('\n}\n', poeStart9));
  for (const gone of ['await reconcileCustomer(', 'await reconcileCharacter(', 'reconcilePerson(', 'intentCreationRefusal(extraction?.intent', 'findExistingCustomerByName(', 'findExistingCharacterByName(', 'ctx.waitUntil(setSelection(', 'ctx.waitUntil(updateCaptureHint(', 'logInteractionEdge(', 'canResolveActionType(']) check(!poeSrc9.includes(gone), `processOneExtraction must not carry its own copy of the opening step (found: ${gone}); a lookup may still check a permission with intentCreationRefusal, but the gate on the sentence's own intent belongs to the opening step`);
  for (const must of ['await reconcileCustomer(', 'await reconcileCharacter(', 'reconcilePerson(', 'intentCreationRefusal(', 'ctx.waitUntil(setSelection(', 'ctx.waitUntil(updateCaptureHint(', 'canResolveActionType(']) check(openingSrc.includes(must), `intents/opening.ts must do: ${must}`);
  // Rewrite Phase 3, step 10: answering a question (every lookup scope) lives in intents/lookup.ts. The branch CONDITION stays in the reply chain.
  check((replySrc.match(/answerLookup\(env,/g) || []).length === 1 && !/answerLookup\(/.test(indexSrc.replace(/^import[^\n]*\n/gm, '')), 'the reply (intents/reply.ts) must call answerLookup exactly once, and the orchestrator not at all');
  check(/else if \(extraction\?\.intent === "lookup"\) \{\s*(\/\/[^\n]*\n\s*)*message = await answerLookup\(env, \{ extraction, transcript, history, capabilities, customer, character, refusals: input\.refusals \}\);/.test(replySrc), 'the lookup branch must stay in the reply chain, and its answer must be the message');
  const poeStart10 = indexSrc.indexOf('async function processOneExtraction(');
  const poeSrc10 = indexSrc.slice(poeStart10, indexSrc.indexOf('\n}\n', poeStart10));
  for (const gone of ['answerFromMemory(', 'deliveryExceptionAnswer(', 'asksAboutDeliveryExceptions(', 'openOrdersAnswer(', 'supplierStatementsAnswer(', '__OPEN_DASHBOARD__', 'query_scope === "business"', 'query_scope === "open_orders"']) check(!poeSrc10.includes(gone), `processOneExtraction must not carry its own copy of the lookup logic (found: ${gone})`);
  for (const must of ['answerFromMemory(', 'deliveryExceptionAnswer(', 'openOrdersAnswer(', 'supplierStatementsAnswer(', '__OPEN_DASHBOARD__', 'restricted for your role']) check(lookupSrc.includes(must), `intents/lookup.ts must do: ${must}`);
  // A question must never change anything. Comments are removed first, so only real code is read.
  const lookupCode = lookupSrc.replace(/\/\/.*$/gm, '');
  for (const writer of ['holdForConfirmation(', 'INSERT INTO', 'UPDATE ', 'DELETE FROM', '.run(', 'recordPayment(', 'recordExpense(', 'recordSnag(', 'recordLead(', 'registerStockItem(', 'ctx.waitUntil']) check(!lookupCode.includes(writer), `a lookup must never write anything (found: ${writer})`);
  // Rewrite Phase 3, step 11: facts, notes and reminders (what a sentence leaves behind besides its main effect) live in intents/facts-notes.ts.
  check((indexSrc.match(/handleFactsAndNotes\(env, ctx,/g) || []).length === 1, 'index.ts must call handleFactsAndNotes exactly once');
  const fnReturn = (factsNotesSrc.match(/return \{ ([\w, ]+) \};\n\}\n/) || [, ''])[1].split(',').map((s) => s.trim()).sort();
  const fnDestructured = ((indexSrc.match(/const \{ ([\w, ]+) \} = await handleFactsAndNotes\(/) || [, ''])[1]).split(',').map((s) => s.trim()).sort();
  check(fnReturn.length === 4 && JSON.stringify(fnReturn) === JSON.stringify(fnDestructured), `the four values the reply code reads must all come back under their original names (returned: ${fnReturn.join(', ')}; destructured: ${fnDestructured.join(', ')})`);
  const poeStart11 = indexSrc.indexOf('async function processOneExtraction(');
  const poeSrc11 = indexSrc.slice(poeStart11, indexSrc.indexOf('\n}\n', poeStart11));
  for (const gone of ['appendLifeEvent(', 'appendCustomerNote(', 'appendCharacterNote(', 'createTask(', 'looksLikePayOrBankDetail(', 'sensitiveFactKind(', 'mayHandleSensitiveFact(', '"customer_fact"', '"character_fact"', 'personalNoteIsSensitive']) check(!poeSrc11.includes(gone), `processOneExtraction must not carry its own copy of the facts-and-notes step (found: ${gone})`);
  for (const must of ['holdForConfirmation(', '"customer_fact"', '"character_fact"', 'appendLifeEvent(', 'appendCustomerNote(', 'appendCharacterNote(', 'createTask(', 'looksLikePayOrBankDetail(', 'mayHandleSensitiveFact(']) check(factsNotesSrc.includes(must), `intents/facts-notes.ts must do: ${must}`);
  check(factsNotesSrc.indexOf('const sensitiveFactRefused') > 0 && factsNotesSrc.indexOf('const sensitiveFactRefused') < factsNotesSrc.indexOf('"character_fact"'), 'a supplier fact must be checked for pay or bank details BEFORE it can be held (the refusal precedes the hold)');
  check(factsNotesSrc.indexOf('const sensitiveNoteKeptOut') > 0 && factsNotesSrc.indexOf('const sensitiveNoteKeptOut') < factsNotesSrc.indexOf('appendCustomerNote(') && /!sensitiveNoteKeptOut\)/.test(factsNotesSrc), 'a sentence holding a pay or bank detail must be kept out of the notes: the decision comes before any note is written');
  // Rewrite Phase 3, step 12: money said out loud lives in intents/payments.ts. It may only HOLD money for confirmation, never write it.
  check((indexSrc.match(/handlePayments\(env,/g) || []).length === 1, 'index.ts must call handlePayments exactly once');
  check(/pendingActionId = payments\.pendingActionId;/.test(indexSrc) && /pendingActionType = payments\.pendingActionType;/.test(indexSrc) && /const \{ supplierPaymentNoSupplier \} = payments;/.test(indexSrc), 'the held payment\'s number and type, and whether a supplier payment named no supplier, must be handed back to the caller');
  check(/return \{ pendingActionId, pendingActionType, supplierPaymentNoSupplier \};/.test(paymentsSrc), 'the payments handler must hand back both the held action and the flag');
  const poeStart12 = indexSrc.indexOf('async function processOneExtraction(');
  const poeSrc12 = indexSrc.slice(poeStart12, indexSrc.indexOf('\n}\n', poeStart12));
  check(!poeSrc12.includes('holdForConfirmation('), 'processOneExtraction must create no held action itself any more: every one is made by a handler');
  check(!poeSrc12.includes('supplierPaymentNoSupplier =') && !/intent === "(payment|expense|supplier_payment)"\) \{/.test(poeSrc12), 'processOneExtraction must not carry its own copy of the payment blocks');
  const paymentsCode = paymentsSrc.replace(/\/\/.*$/gm, '');
  for (const [name, type] of [['payment', 'payment'], ['expense', 'expense'], ['supplier_payment', 'supplier_payment']]) {
    check(new RegExp('holdForConfirmation\\(\\s*env,\\s*"' + name + '",').test(paymentsCode) && new RegExp('pendingActionType = "' + type + '";').test(paymentsCode), `intents/payments.ts must HOLD a ${name}, and report its type`);
  }
  for (const writer of ['recordPayment(', 'recordExpense(', 'recordSupplierPayment(', 'INSERT INTO', 'UPDATE ', 'DELETE FROM', '.run(', 'ctx.waitUntil']) check(!paymentsCode.includes(writer), `money said out loud must only be HELD for confirmation, never written (found: ${writer})`);
  // Rewrite Phase 3, step 13: what the person is told lives in intents/reply.ts, and processOneExtraction is only an orchestrator.
  check((indexSrc.match(/composeReply\(env, \{/g) || []).length === 1, 'index.ts must call composeReply exactly once');
  const replyCall = (indexSrc.match(/const message = await composeReply\(env, \{([\s\S]*?)\n  \}\);/) || [, ''])[1];
  const callKeys = replyCall.replace(/facts: \{[^}]*\}/, 'facts').replace(/jobPricing: jobState/, 'jobPricing').split(',').map((s) => s.trim()).filter(Boolean).sort();
  const replyKeys = (replySrc.match(/export interface ReplyInput \{([\s\S]*?)\n\}/)[1].match(/^\s{2}(\w+):/gm) || []).map((s) => s.trim().replace(':', '')).sort();
  check(callKeys.length === 17 && JSON.stringify(callKeys) === JSON.stringify(replyKeys), `everything the reply reads must be passed to it, and nothing else (passed: ${callKeys.join(', ')}; read: ${replyKeys.join(', ')})`);
  check(/facts: \{ factPendingActionId, sensitiveKind, sensitiveFactRefused, sensitiveNoteKeptOut \},/.test(indexSrc), 'the four facts-and-notes values must all be passed to the reply');
  const poeStart13 = indexSrc.indexOf('async function processOneExtraction(');
  const poeSrc13 = indexSrc.slice(poeStart13, indexSrc.indexOf('\n}\n', poeStart13));
  check((poeSrc13.match(/\bmessage\s*\+?=[^=]/g) || []).length === 1 && /const message = await composeReply\(/.test(poeSrc13), 'the orchestrator must build no message itself: its only assignment to the message is the one that asks the reply module');
  check(!/\bcompleteTask\(|\bgetOpenTasks\(|\banswerFromMemory\(|needs your confirmation|restricted for your role/.test(poeSrc13), 'processOneExtraction must carry none of the reply\'s wording or the task completion');
  // Closing the gap a breakage exposed (an assignment to a variable NOT named `message` slipped past the check above): the orchestrator may build no text
  // under ANY name. Read with comments removed, it may contain no template string, no `+=` and no string literal longer than 25 characters.
  const poeCode13 = poeSrc13.replace(/\/\/.*$/gm, '');
  check(!poeCode13.includes('`') && !poeCode13.includes('+=') && (poeCode13.match(/"([^"\n]{26,})"/g) || []).length === 0, 'the orchestrator must build no text at all, under any name: no template string, no +=, no long string literal (all wording belongs to the reply)');
  const replyCode = replySrc.replace(/\/\/.*$/gm, '');
  const replyAwaits = [...new Set((replyCode.match(/await (\w+)\(/g) || []).map((s) => s.replace(/await |\(/g, '')))].sort();
  check(JSON.stringify(replyAwaits) === JSON.stringify(['answerLookup', 'completeTask', 'getOpenTasks']), `the reply may only read, ask a lookup, and complete a task: nothing else is awaited (found: ${replyAwaits.join(', ')})`);
  for (const writer of ['holdForConfirmation(', 'INSERT INTO', 'UPDATE ', 'DELETE FROM', '.run(', 'ctx.waitUntil', 'recordPayment(', 'recordExpense(', 'recordSnag(', 'recordLead(']) check(!replyCode.includes(writer), `the reply must never write anything but a completed task (found: ${writer})`);
  for (const must of ['completeTask(', 'getOpenTasks(', 'answerLookup(', 'needs your confirmation', 'handleOrderHolds', 'handleProcurement']) check(replySrc.includes(must), `intents/reply.ts must contain: ${must}`);
  // Source-pattern guards: both handlers must keep every guard. Crude on purpose, and mutation-checked.
  const handlerSlice = (marker) => { const a = indexSrc.indexOf(marker); const b = indexSrc.indexOf('if (url.pathname === "', a + marker.length); return indexSrc.slice(a, b); };
  for (const [name, marker, respVar] of [['/files/document', 'if (url.pathname === "/files/document"', 'docResponseBody'], ['/files/photo', 'if (url.pathname === "/files/photo"', 'photoResponseBody']]) {
    // What a handler runs is its own code plus the shared decision it calls, so every guard below reads both; and each handler must really call it.
    const own = handlerSlice(marker);
    const h = own + '\n' + sharedSrc;
    check(own.length > 500, `could not isolate the ${name} handler`);
    check(own.includes('decideSupplierDocument(request, env,') && own.includes(`"${name === '/files/document' ? 'document' : 'photo'}");`), `${name}: must call the shared supplier-document decision with its own source word`);
    check(!own.includes('inferDocumentSupplier(') && !own.includes('holdForConfirmation('), `${name}: must not carry its own copy of the supplier-document decision`);
    // Rewrite Phase 3, step 1b: the caption logic (who a file is for, under the same permission check as dictation) is shared too.
    const captionLabel = name === '/files/document' ? 'Document' : 'Photo description';
    check(own.includes('resolveUploadCaption(request, env,') && own.includes(`label: "${captionLabel}"`), `${name}: must call the shared caption logic with its own label ("${captionLabel}")`);
    check(!own.includes('extractIntent(env, captionText)') && !own.includes('reconcileCustomer(') && !own.includes('reconcileCharacter('), `${name}: must not carry its own copy of the caption logic`);
    check(h.includes('resolveCapabilities(request, env)'), `${name}: must read the caller's capabilities`);
    // A held supplier invoice (money): its refusal branch must come before the hold that creates it.
    const siHold = h.search(/holdForConfirmation\(\s*env,\s*"supplier_invoice"/);
    check(h.includes('&& supplierInvoiceRefusal) {') && siHold > 0 && h.indexOf('&& supplierInvoiceRefusal) {') < siHold, `${name}: the supplier-invoice refusal branch must come before the hold it guards`);
    // A statement reconciliation (a money read): its refusal branch must come before the balance is read.
    check(h.includes('&& statementRefusal) {') && h.indexOf('&& statementRefusal) {') < h.indexOf('getOutstandingBalanceForSupplier('), `${name}: the statement refusal branch must come before the balance is read`);
    // Goods received: the permission flows into the plan, and a refused plan is handled before anything is held or recorded.
    check(h.includes('planDelivery(classified, { mustHold: inferredFromDocument, refused: Boolean(goodsReceivedRefusal) })'), `${name}: the delivery plan must carry both the permission and the inferred-supplier flag`);
    const iRefuse = h.indexOf('plan.action === "refuse"'), iHold = h.indexOf('plan.action === "hold"'), iRecord = h.indexOf('plan.action === "record"');
    check(iRefuse > 0 && iRefuse < iHold && iHold < iRecord && iRecord < h.indexOf('recordDelivery(env, supplierId'), `${name}: a delivery must be refused, then held, then recorded, in that order of checks`);
    check(new RegExp(respVar + ' = JSON\\.stringify\\(\\{ status: "stored", refusal: uploadRefusal').test(h), `${name}: the response must carry the refusal`);
  }

  // ---- Document-first identification (2026-10-03) -----------------------------------
  // A supplier document says what it is and who issued it, so an upload no longer needs a caption.
  // The AI only READS the printed kind and issuer; whether that is one of OUR suppliers is decided
  // by plain code, tested here, and an inferred match is held for confirmation, never recorded directly.
  const bundleTo = (entry, name) => { const out = path.join(os.tmpdir(), name); esbuild.buildSync({ entryPoints: [path.join(srcDir, entry)], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' }); return require(out); };
  const { matchIssuerToSuppliers, businessNameWords, withArticle } = bundleTo('identity.ts', 'rm-identity.js');
  const docsMod = bundleTo('documents.ts', 'rm-documents.js');
  const S = (id, name) => ({ id, name });
  const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // The matcher: deterministic, existing suppliers only, never guesses between two.
  let m = matchIssuerToSuppliers([S(1, 'Floornet')], 'FLOORNET (PTY) LTD');
  check(m.kind === 'one' && m.supplier.id === 1 && m.strength === 'exact', 'issuer "FLOORNET (PTY) LTD" must match supplier "Floornet" exactly');
  m = matchIssuerToSuppliers([S(1, 'Floornet (Pty) Ltd')], 'floornet');
  check(m.kind === 'one' && m.strength === 'exact', 'legal suffixes and case must not matter, in either direction');
  m = matchIssuerToSuppliers([S(1, 'Floornet')], 'Floornet Durban Branch');
  check(m.kind === 'one' && m.strength === 'partial', 'a longer printed name that contains the supplier is a partial match');
  m = matchIssuerToSuppliers([S(1, 'Floornet'), S(2, 'floornet')], 'Floornet');
  check(m.kind === 'many' && m.suppliers.length === 2, 'two suppliers at the same level must be reported as ambiguous, never picked between');
  m = matchIssuerToSuppliers([S(1, 'Floornet'), S(2, 'Floornet Durban')], 'Floornet');
  check(m.kind === 'one' && m.supplier.id === 1 && m.strength === 'exact', 'an exact match must beat a partial one');
  check(matchIssuerToSuppliers([S(1, 'Floornet')], 'Acme Adhesives').kind === 'none', 'an unrelated issuer matches nothing');
  check(matchIssuerToSuppliers([S(1, 'Floornet')], 'Floor').kind === 'none', 'no substring matching: "Floor" must not match "Floornet"');
  check(matchIssuerToSuppliers([S(1, 'Floornet')], '').kind === 'none' && matchIssuerToSuppliers([S(1, 'Floornet')], 'Pty Ltd').kind === 'none', 'an issuer with no real words matches nothing');
  check(matchIssuerToSuppliers([S(1, 'The Company')], 'Floornet').kind === 'none', 'a supplier whose name is only noise words is never matched');
  check(matchIssuerToSuppliers([], 'Floornet').kind === 'none', 'no suppliers, no match');
  check(sameJson(businessNameWords('Floornet (Pty) Ltd.'), ['floornet']), 'name normalisation should reduce "Floornet (Pty) Ltd." to "floornet"');
  check(sameJson(businessNameWords('Café Ünïcode & Sons'), ['cafe', 'unicode', 'sons']), 'accents and "&" should normalise');

  // The inference helper, with a fake AI and a fake database.
  const mkEnv = ({ reply, throws, suppliers }) => { const calls = { db: [] }; return { calls, env: {
    AI: { run: async () => { if (throws) throw new Error('model unavailable'); return { choices: [{ message: { content: reply } }] }; } },
    OFFICE_DB: { prepare: (sql) => ({ all: async () => { calls.db.push(sql); return { results: suppliers || [] }; } }) } } }; };
  const infer = async (cfg) => { const { env, calls } = mkEnv(cfg); return { r: await docsMod.inferDocumentSupplier(env, 'document text'), calls }; };
  let o = await infer({ reply: '{"document_type":"delivery_note","issuer_name":"Floornet (Pty) Ltd"}', suppliers: [S(7, 'Floornet')] });
  check(o.r.kind === 'delivery_note' && o.r.match && o.r.match.kind === 'one' && o.r.match.supplier.id === 7, 'a delivery note from a known supplier must be recognised');
  o = await infer({ reply: '```json\n{"document_type":"supplier_invoice","issuer_name":"Floornet"}\n```', suppliers: [S(7, 'Floornet')] });
  check(o.r.kind === 'supplier_invoice' && o.r.match && o.r.match.kind === 'one', 'a code-fenced model reply must still parse');
  o = await infer({ reply: '{"document_type":"other","issuer_name":null}', suppliers: [S(7, 'Floornet')] });
  check(o.r.kind === 'other' && o.r.match === null && o.calls.db.length === 0, 'a site photo or anything else must do nothing, and never touch the supplier list');
  o = await infer({ reply: '{"document_type":"other","issuer_name":"Floornet"}', suppliers: [S(7, 'Floornet')] });
  check(o.r.kind === 'other' && o.r.issuer === null && o.calls.db.length === 0, 'an issuer given for an "other" document must be dropped');
  o = await infer({ reply: '{"document_type":"receipt","issuer_name":"Floornet"}', suppliers: [S(7, 'Floornet')] });
  check(o.r.kind === 'other', 'an unknown document type must become "other", never be trusted');
  o = await infer({ reply: 'not json at all', suppliers: [S(7, 'Floornet')] });
  check(o.r.kind === 'other' && o.calls.db.length === 0, 'an unparseable model reply must do nothing');
  o = await infer({ throws: true, suppliers: [S(7, 'Floornet')] });
  check(o.r.kind === 'other' && o.calls.db.length === 0, 'a failing model call must do nothing, not throw');
  o = await infer({ reply: '{"document_type":"delivery_note","issuer_name":null}', suppliers: [S(7, 'Floornet')] });
  check(o.r.kind === 'delivery_note' && o.r.issuer === null && o.r.match === null && o.calls.db.length === 0, 'a delivery note with no readable issuer must say so, without guessing');
  o = await infer({ reply: JSON.stringify({ document_type: 'delivery_note', issuer_name: 'x'.repeat(200) }), suppliers: [S(7, 'Floornet')] });
  check(o.r.issuer === null, 'an implausibly long issuer must be rejected');
  o = await infer({ reply: '{"document_type":"delivery_note","issuer_name":"Acme Adhesives"}', suppliers: [S(7, 'Floornet')] });
  check(o.r.match && o.r.match.kind === 'none', 'an issuer that is not one of our suppliers must match nothing, and must not create one');
  o = await infer({ reply: '{"document_type":"supplier_statement","issuer_name":"Floornet"}', suppliers: [S(7, 'Floornet'), S(8, 'Floornet')] });
  check(o.r.match && o.r.match.kind === 'many', 'two equally good suppliers must be reported as ambiguous');
  const supplierSql = o.calls.db[0] || '';
  check(/merged_into_character_id IS NULL/.test(supplierSql) && /purchase_orders/.test(supplierSql) && /supplier/i.test(supplierSql) && /^\s*SELECT/i.test(supplierSql), 'the supplier lookup must be a read-only SELECT that excludes merged duplicates and covers suppliers we have ordered from');

  // The extractor on its own (not only through the helper, which would mask a regression here).
  const aiMod = bundleTo('ai.ts', 'rm-ai.js');
  const extract = async (reply) => aiMod.extractDocumentIdentity({ AI: { run: async () => ({ choices: [{ message: { content: reply } }] }) } }, 'text');
  let e = await extract('{"document_type":"other","issuer_name":"Floornet"}');
  check(e.document_type === 'other' && e.issuer_name === null, 'extractor: an "other" document must never carry an issuer');
  e = await extract('{"document_type":"delivery_note","issuer_name":"  Floornet (Pty) Ltd  "}');
  check(e.document_type === 'delivery_note' && e.issuer_name === 'Floornet (Pty) Ltd', 'extractor: the issuer is trimmed and otherwise kept as printed');
  e = await extract('{"document_type":"delivery_note","issuer_name":42}');
  check(e.document_type === 'delivery_note' && e.issuer_name === null, 'extractor: a non-text issuer must become null');
  e = await extract('{"document_type":"DELIVERY_NOTE","issuer_name":"Floornet"}');
  check(e.document_type === 'other', 'extractor: document types are matched exactly, never loosely');

  // The handlers: both must use document-first only when nothing was stated, and an inferred delivery must be HELD.
  for (const [name, marker] of [['/files/document', 'if (url.pathname === "/files/document"'], ['/files/photo', 'if (url.pathname === "/files/photo"']]) {
    const h = handlerSlice(marker) + '\n' + sharedSrc;   // the handler's own code plus the shared decision it calls (rewrite Phase 3, step 1)
    const gate = h.indexOf('if (!subjectCharacterId && !subjectCustomerId) {');
    const call = h.indexOf('inferDocumentSupplier(env, description)');
    check(gate > 0 && call > gate, `${name}: document-first must run only when no subject was stated (caption wins)`);
    check(h.includes('lineItems: plan.lines') && /allocate: true,\s*lineItems: plan\.lines/.test(h), `${name}: a held delivery must carry exactly the planned lines and be placed against the outstanding orders when confirmed`);
    check(h.includes('candidateOrderLines(outstanding)') && h.includes('recordDelivery(env, supplierId, rawText, plan.lines)'), `${name}: a delivery is matched against, and recorded against, every outstanding order of the supplier, not just the latest`);
    check(h.includes('mustHold: inferredFromDocument'), `${name}: a delivery whose supplier was read from the document must be held`);
    const holdAt = h.indexOf('plan.action === "hold"');
    check(/holdForConfirmation\(\s*env,\s*"goods_received"/.test(h.slice(holdAt, holdAt + 600)), `${name}: the held delivery must be a goods_received confirmation`);
    check((h.match(/await reconcileDelivery\(subjectCharacterId\)/g) || []).length === 2, `${name}: a delivery must be reconciled both when the supplier has an order and, for a delivery note, when it has none`);
    check(h.includes('extractDocumentIdentity(env, description)') && h.includes('getOutstandingOrderLines(env, supplierId)'), `${name}: a delivery note with no open order must still be received, and only a delivery note`);
    check(/if \(isDeliveryNote\) \{\s*await reconcileDelivery\(subjectCharacterId\)/.test(h), `${name}: with no open order, only a document that is a delivery note may be received (an invoice or statement must not be logged as a delivery)`);
    check(h.includes('? documentKind === "delivery_note"') , `${name}: for a supplier read from the document, the delivery-note decision must come from the document's own kind`);
    check(/message: uploadRefusal \?\? uploadMessage, pendingActionId: uploadHeldActionId/.test(h), `${name}: the response must carry the message and the held action id`);
    check(h.includes("there's no open order for them") && h.includes("couldn't make out any items"), `${name}: the "nothing recorded" cases must explain themselves`);
  }
  // Goods received (decided 2026-10-03, Pierre): a delivery of items that were never ordered is RECEIVED
  // and reported as a delivery exception, not refused. History: such a line was once recorded as the
  // literal text "unmatched item", its real name lost.
  const finMod = bundleTo('finance.ts', 'rm-finance.js');
  const { classifyGoodsReceivedLines, getDeliveryExceptions, recordGoodsReceived } = finMod;
  const PO = [{ description: 'Vinyl' }, { description: 'Underlay' }];
  const L = (m, q, d, u) => ({ matched_description: m, quantity_received: q, item_description: d === undefined ? m : d, unit: u || null });
  let cl = classifyGoodsReceivedLines([L(null, 2, 'MARBLE CHARCOAL 011 5m2', 'Box')], PO);
  check(cl.matched.length === 0 && cl.exceptions.length === 1 && cl.exceptions[0].item_description === 'MARBLE CHARCOAL 011 5m2', 'an item that matches nothing, but is named on the delivery, is an exception that keeps its real name');
  cl = classifyGoodsReceivedLines([L('Vinyl', 50), L('Underlay', 40)], PO);
  check(cl.matched.length === 2 && cl.exceptions.length === 0, 'lines that match the order stay matched');
  cl = classifyGoodsReceivedLines([L('Vinyl', 50), L(null, 5, 'grout', 'bag')], PO);
  check(cl.matched.length === 1 && cl.exceptions.length === 1 && cl.dropped.length === 0, 'a mixed delivery is split into matched lines and exceptions');
  cl = classifyGoodsReceivedLines([L('MARBLE CHARCOAL', 2, 'marble charcoal tiles')], PO);
  check(cl.matched.length === 0 && cl.exceptions.length === 1, 'a name the model supplied that is not on the order is an exception, never a match');
  cl = classifyGoodsReceivedLines([L('Some Made Up Item', 2, null)], PO);
  check(cl.exceptions.length === 1 && cl.exceptions[0].item_description === 'Some Made Up Item', 'with no item name on the delivery, the model\'s own wording is used rather than losing the line');
  cl = classifyGoodsReceivedLines([L(null, 2, null)], PO);
  check(cl.matched.length === 0 && cl.exceptions.length === 0 && cl.dropped.length === 1, 'a line with no name at all is dropped, never recorded as an anonymous item');
  cl = classifyGoodsReceivedLines([L(null, 0, 'grout'), L(null, -3, 'grout'), L(null, NaN, 'grout')], PO);
  check(cl.exceptions.length === 0 && cl.dropped.length === 3, 'an exception needs a real positive quantity');
  cl = classifyGoodsReceivedLines([L('Vinyl', 0)], PO);
  check(cl.matched.length === 1, 'a matched line with quantity 0 is a real shortage and stays matched');
  cl = classifyGoodsReceivedLines([L('vinyl', 5)], PO);
  check(cl.matched.length === 1, 'matching is case-insensitive, exactly as recording does it');
  cl = classifyGoodsReceivedLines([L('Vinyl', 5), L(null, 1, 'trim')], []);
  check(cl.matched.length === 0 && cl.exceptions.length === 2, 'with no order at all, every named item is an exception');

  // The plan (pure): what is done, and by whom it must be confirmed.
  const { planDelivery, deliveryHeldMessage } = docsMod;
  const cls = (m, e) => ({ matched: new Array(m).fill(1), exceptions: new Array(e).fill(2) });
  check(planDelivery(cls(0, 0), { mustHold: false, refused: false }).action === 'none', 'nothing usable: nothing is done');
  check(planDelivery(cls(0, 0), { mustHold: false, refused: true }).action === 'none', 'nothing usable and refused: still just nothing');
  check(planDelivery(cls(1, 0), { mustHold: false, refused: false }).action === 'record', 'a stated supplier with matched lines is recorded directly');
  check(planDelivery(cls(1, 1), { mustHold: true, refused: false }).action === 'hold', 'a supplier that was read or heard is held for confirmation');
  check(planDelivery(cls(0, 2), { mustHold: false, refused: false }).action === 'record', 'a delivery of only unordered items is received too');
  check(planDelivery(cls(0, 2), { mustHold: true, refused: false }).action === 'hold', 'and held when the supplier was read');
  check(planDelivery(cls(2, 0), { mustHold: true, refused: true }).action === 'refuse', 'a role that may not record deliveries is refused, before anything is held');
  const pl = planDelivery(cls(2, 3), { mustHold: false, refused: false });
  check(pl.lines.length === 5 && pl.matchedCount === 2 && pl.exceptionCount === 3, 'the plan carries every line and the counts');
  check(/#12/.test(deliveryHeldMessage({ matchedCount: 1, exceptionCount: 0 }, 'Floornet', true, 12, true)) && /read from the document/.test(deliveryHeldMessage({ matchedCount: 1, exceptionCount: 0 }, 'Floornet', true, 12, true)), 'a held delivery says what it is, that it was read, and its action number');
  check(!/read from the document/.test(deliveryHeldMessage({ matchedCount: 1, exceptionCount: 0 }, 'Floornet', false, 12, true)), 'a spoken delivery does not claim to have been read from a document');
  check(/1 item\(s\) aren't on the order/.test(deliveryHeldMessage({ matchedCount: 2, exceptionCount: 1 }, 'Floornet', false, 5, true)), 'a mixed delivery says how many items are not on the order');
  check(/nothing that's on their open order/.test(deliveryHeldMessage({ matchedCount: 0, exceptionCount: 2 }, 'Floornet', false, 5, true)) && /delivery exception/.test(deliveryHeldMessage({ matchedCount: 0, exceptionCount: 2 }, 'Floornet', false, 5, true)), 'a delivery with nothing on the order says so and that it will be logged as an exception');
  check(/no open order/.test(deliveryHeldMessage({ matchedCount: 0, exceptionCount: 2 }, 'Floornet', false, 5, false)), 'a delivery from a supplier with no open order says that');

  // recordGoodsReceived against a fake database (the real SQL is checked separately, on a real database).
  // This caught nothing before it existed: the first version crashed on exactly this input, because an
  // exception line has an ordered quantity of 0 (not null) but no order line to read a name from.
  const mkGrnDb = ({ poLines = [], stock = [] }) => { const log = { header: [], lines: [], stockUpdates: [] }; let lineId = 100;
    const stmt = (sql, binds = []) => ({ bind: (...b) => stmt(sql, b),
      first: async () => { if (/INSERT INTO goods_received_notes/.test(sql)) { log.header.push(binds); return { id: 8 }; }
        if (/INSERT INTO grn_line_items/.test(sql)) { log.lines.push({ po: binds[1], description: binds[2], received: binds[3], ordered: binds[4], variance: binds[5] }); return { id: ++lineId }; }
        if (/FROM stock_items WHERE name/.test(sql)) { const hit = stock.find((s) => s.name.toLowerCase() === String(binds[0]).toLowerCase()); return hit ? { id: hit.id } : null; }
        return null; },
      all: async () => (/FROM po_line_items/.test(sql) ? { results: poLines } : { results: [] }),
      run: async () => { if (/UPDATE stock_items/.test(sql)) log.stockUpdates.push(binds); return {}; } });
    return { env: { OFFICE_DB: { prepare: (sql) => stmt(sql) } }, log }; };
  const POLINES = [{ id: 1, description: 'Vinyl', quantity_ordered: 50, unit: 'sqm', unit_price_expected: null, product_id: null }];
  let g = mkGrnDb({ poLines: POLINES, stock: [{ id: 3, name: 'Grout' }] });
  let rg = await recordGoodsReceived(g.env, 9, 11, 'src', [L('Vinyl', 50, 'vinyl'), L(null, 5, 'Grout', 'bag')], 'p@x.com');
  check(g.log.lines.length === 2 && g.log.lines[0].description === 'Vinyl' && g.log.lines[0].variance === 0, 'the matched line is recorded against its order line');
  check(g.log.lines[1].description === 'Grout [bag]' && g.log.lines[1].ordered === 0 && g.log.lines[1].variance === 5 && g.log.lines[1].po === null, 'an unordered item is recorded under its real name with an ordered quantity of 0, so its variance is what arrived');
  check(rg.exceptions.length === 1 && rg.exceptions[0].grnLineItemId === 102 && rg.exceptions[0].description === 'Grout', 'the exception is returned, with its line id');
  check(rg.variances.length === 2 && rg.variances[1].description === 'Grout [bag]', 'the exception also appears among the variances, under the recorded name');
  check(g.log.stockUpdates.length === 1 && g.log.stockUpdates[0][0] === 5, 'an unordered item that is a registered stock item still adds to stock, by exact name');
  g = mkGrnDb({ poLines: [] });
  rg = await recordGoodsReceived(g.env, 0, 14, 'src', [L(null, 3, 'Hercules 550 carpet', 'roll')]);
  check(g.log.header[0][0] === 0 && rg.exceptions.length === 1 && g.log.lines[0].description === 'Hercules 550 carpet [roll]', 'a delivery against no order at all is recorded with order id 0 and its exception line');
  g = mkGrnDb({ poLines: POLINES });
  rg = await recordGoodsReceived(g.env, 9, 11, 'older held action', [{ matched_description: null, quantity_received: 1 }]);
  check(rg.exceptions.length === 0 && g.log.lines[0].description === 'unmatched item' && g.log.lines[0].ordered === null && g.log.lines[0].variance === null, 'a line from an older held action, with no name, is still recorded the old way and is not an exception');

  // The report: statuses, and the exception signature must not drift.
  let reportBinds = null;
  const reportRows = [
    { grn_line_item_id: 1, grn_id: 8, supplier_id: 11, supplier_name: 'Floornet', description: 'Grout [bag]', quantity_received: 5, quantity_ordered: 0, variance: 5, po_line_item_id: null, purchase_order_id: 9, recorded_by: 'p@x.com', created_at: '2026-10-03', disposition_id: null, reason: null, resolution: null },
    { grn_line_item_id: 2, grn_id: 9, supplier_id: 14, supplier_name: 'Belgotex', description: 'Carpet [roll]', quantity_received: 3, quantity_ordered: 0, variance: 3, po_line_item_id: null, purchase_order_id: 0, recorded_by: null, created_at: '2026-10-02', disposition_id: 4, reason: 'extra', resolution: 'accepted' },
    { grn_line_item_id: 3, grn_id: 10, supplier_id: 11, supplier_name: 'Floornet', description: 'Grout', quantity_received: 15, quantity_ordered: 20, variance: -5, po_line_item_id: 7, purchase_order_id: 1, recorded_by: 'p@x.com', created_at: '2026-10-01', disposition_id: null, reason: null, resolution: null },
    { grn_line_item_id: 4, grn_id: 11, supplier_id: 11, supplier_name: 'Floornet', description: 'Underlay', quantity_received: 12, quantity_ordered: 10, variance: 2, po_line_item_id: 8, purchase_order_id: 4, recorded_by: null, created_at: '2026-10-01', disposition_id: null, reason: null, resolution: null } ];
  let reportSql = '';
  const reportEnv = { OFFICE_DB: { prepare: (sql) => ({ bind: (...b) => { reportBinds = b; reportSql = sql; return { all: async () => ({ results: reportRows }) }; } }) } };
  const rep1 = await getDeliveryExceptions(reportEnv, 'all');
  check(rep1[0].kind === 'unordered' && rep1[0].status === 'open' && rep1[0].hadOpenOrder === true && rep1[1].status === 'resolved' && rep1[1].hadOpenOrder === false && rep1[1].resolution === 'accepted', 'the report marks open and resolved correctly, and whether there was an open order');
  check(rep1[2].kind === 'short' && rep1[2].variance === -5 && rep1[2].expected === 20 && rep1[3].kind === 'over' && rep1[3].variance === 2 && rep1[3].expected === 10, 'the report distinguishes short and over deliveries and says what the line expected');
  check(rep1[0].expected === 0 && rep1[0].variance === 5, 'an unordered item expected nothing, and its variance is what arrived');
  check(reportBinds[0] === 'all', 'the report passes its status filter as a bound parameter');
  check(/po_line_item_id IS NULL AND gli\.quantity_ordered = 0/.test(reportSql) && /gli\.variance != 0/.test(reportSql) && /SELECT/i.test(reportSql) && !/INSERT|UPDATE|DELETE/i.test(reportSql), 'the report covers unordered items AND quantity differences on ordered lines, and is read-only');
  await getDeliveryExceptions(reportEnv);
  check(reportBinds[0] === 'open', 'the report defaults to open exceptions only');

  // ---- Receiving against ALL outstanding orders (decided 2026-10-03, Pierre) ---------------------------
  // Before: a delivery was matched to the supplier's single most recent order and compared with the FULL
  // ordered quantity (20 ordered; 15 then 5 arriving flagged a shortage of 5, then a false one of 15).
  const { allocateDelivery, candidateOrderLines, getOutstandingOrderLines, orderDeliveryStatus, recordDelivery } = finMod;
  const OL = (poId, poLineId, description, ordered, received, unit) => ({ poId, poLineId, description, ordered, received, outstanding: Math.round((ordered - received) * 10000) / 10000, unit: unit || null });
  const M = (d, q) => ({ matched_description: d, quantity_received: q });
  const slim = (as) => as.map((a) => [a.poId, a.poLineId, a.quantity, a.expected, a.variance].join(':'));
  // one line, short, then the rest arrives
  check(sameJson(slim(allocateDelivery([M('Grout', 15)], [OL(1, 10, 'Grout', 20, 0)])), ['1:10:15:20:-5']), 'allocation: 15 of 20 is short by 5');
  check(sameJson(slim(allocateDelivery([M('Grout', 5)], [OL(1, 10, 'Grout', 20, 15)])), ['1:10:5:5:0']), 'allocation: the remaining 5 of 20 is NOT a second shortage (measured against what is outstanding)');
  check(sameJson(slim(allocateDelivery([M('Grout', 25)], [OL(1, 10, 'Grout', 20, 0)])), ['1:10:25:20:5']), 'allocation: more than outstanding is over by the difference');
  // the same item on two orders: oldest first, only the last can be short
  const two = [OL(2, 20, 'Vinyl', 10, 0), OL(3, 30, 'Vinyl', 10, 0)];
  check(sameJson(slim(allocateDelivery([M('Vinyl', 15)], two)), ['2:20:10:10:0', '3:30:5:10:-5']), 'allocation: 15 against two orders of 10 fills the oldest, puts 5 on the next, short by 5');
  check(sameJson(slim(allocateDelivery([M('Vinyl', 10)], two)), ['2:20:10:10:0']), 'allocation: exactly the oldest order\'s quantity touches only that order');
  check(sameJson(slim(allocateDelivery([M('Vinyl', 25)], two)), ['2:20:10:10:0', '3:30:15:10:5']), 'allocation: beyond both orders is over on the last one');
  check(sameJson(slim(allocateDelivery([M('Vinyl', 0)], two)), ['2:20:0:10:-10']), 'allocation: a matched line of 0 is a real shortage against the first line still expecting something');
  check(sameJson(slim(allocateDelivery([M('vinyl', 4)], [OL(2, 20, 'Vinyl', 10, 0)])), ['2:20:4:10:-6']), 'allocation: item names match case-insensitively');
  check(sameJson(slim(allocateDelivery([M('Vinyl', 10), M('Vinyl', 4)], [OL(2, 20, 'Vinyl', 10, 0)])), ['2:20:10:10:0', '2:20:4:0:4']), 'allocation: the same item twice in one delivery cannot fill a line twice; the second is over');
  check(allocateDelivery([M('Nothing like it', 3)], two).length === 0, 'allocation: a name that is not outstanding allocates nothing (the classifier makes it an exception)');
  check(sameJson(slim(allocateDelivery([M('Grout', 3), M('Vinyl', 12)], [OL(1, 10, 'Grout', 20, 0), ...two])), ['1:10:3:20:-17', '2:20:10:10:0', '3:30:2:10:-8']), 'allocation: different items in one delivery are independent');
  const fl = allocateDelivery([M('Cement', 0.1 + 0.2)], [OL(1, 10, 'Cement', 0.3, 0)]);
  check(fl.length === 1 && fl[0].variance === 0 && fl[0].quantity === 0.3, 'allocation: 0.1 + 0.2 arriving against 0.3 outstanding is exact, not a false over-delivery of 0.00000000000000005');
  // candidates and status
  const cands = candidateOrderLines([OL(2, 20, 'Vinyl', 10, 0, 'sqm'), OL(3, 30, 'vinyl', 10, 4, 'sqm'), OL(1, 10, 'Grout', 20, 15, 'bag')]);
  check(cands.length === 2 && cands[0].description === 'Vinyl' && cands[0].quantity_ordered === 16 && cands[1].quantity_ordered === 5, 'candidates: one entry per distinct item, showing the total still outstanding across orders');
  check(orderDeliveryStatus([]) === 'awaiting delivery' && orderDeliveryStatus([{ ordered: 5, received: 0 }]) === 'awaiting delivery', 'status: nothing received yet is awaiting delivery');
  check(orderDeliveryStatus([{ ordered: 20, received: 15 }, { ordered: 5, received: 5 }]) === 'partially delivered', 'status: one line short makes the order partially delivered');
  check(orderDeliveryStatus([{ ordered: 20, received: 20 }, { ordered: 5, received: 9 }]) === 'fully delivered', 'status: every line complete (or over) is fully delivered');
  // the outstanding query, against a fake: only lines with something left, oldest order first, sums read from the database
  const outRows = [ { po_line_id: 1, po_id: 1, description: 'Grout', ordered: 20, unit: 'bag', received: 20 }, { po_line_id: 2, po_id: 2, description: 'Vinyl', ordered: 10, unit: 'sqm', received: 4 }, { po_line_id: 3, po_id: 3, description: 'Vinyl', ordered: 10, unit: 'sqm', received: 0 } ];
  let outSql = '', outBind = null;
  const outEnv = { OFFICE_DB: { prepare: (sql) => ({ run: async () => ({}), bind: (...b) => { outSql = sql; outBind = b; return { all: async () => ({ results: outRows }) }; } }) } };
  const outstandingNow = await getOutstandingOrderLines(outEnv, 11);
  check(outstandingNow.length === 2 && outstandingNow[0].poLineId === 2 && outstandingNow[0].outstanding === 6 && outstandingNow[1].outstanding === 10, 'outstanding: a complete line drops out, a part-delivered one shows what remains, oldest order first');
  check(outBind[0] === 11 && /ORDER BY po\.created_at ASC/.test(outSql) && /SUM\(g\.quantity_received\)/.test(outSql) && !/INSERT|UPDATE|DELETE/i.test(outSql), 'outstanding: read-only, per supplier, oldest first, received summed across every delivery');
  // A shortfall the supplier has formally CREDITED is not coming, so it stops counting as outstanding;
  // a back order, or a reason with no resolution, stays outstanding. Only an explicit credit closes the remainder.
  const woRows = [ { po_line_id: 1, po_id: 1, description: 'Grout', ordered: 20, unit: 'bag', received: 15, written_off: 5 }, { po_line_id: 2, po_id: 2, description: 'Underlay', ordered: 100, unit: 'roll', received: 50, written_off: 0 }, { po_line_id: 3, po_id: 3, description: 'Skirting', ordered: 10, unit: 'length', received: 8 } ];
  let woSql = '';
  const woEnv = { OFFICE_DB: { prepare: (sql) => ({ run: async () => ({}), bind: () => { woSql = sql; return { all: async () => ({ results: woRows }) }; } }) } };
  const woOut = await getOutstandingOrderLines(woEnv, 11);
  check(!woOut.some((l) => l.description === 'Grout'), 'outstanding: a credited shortfall (15 of 20 received, 5 credited) is no longer outstanding');
  check(woOut.find((l) => l.description === 'Underlay').outstanding === 50 && woOut.find((l) => l.description === 'Skirting').outstanding === 2, 'outstanding: an uncredited shortfall stays outstanding, and a missing write-off figure counts as none');
  check(/vd\.resolution = 'credit'/.test(woSql) && /EXISTS \(SELECT 1 FROM variance_dispositions vd/.test(woSql) && /g\.variance < 0/.test(woSql), 'outstanding: only an explicit credit on a shortfall closes it, and a line resolved twice is not written off twice');
  check(orderDeliveryStatus([{ ordered: 20, received: 15, writtenOff: 5 }]) === 'fully delivered', 'status: a credited remainder completes the order');
  check(orderDeliveryStatus([{ ordered: 20, received: 15, writtenOff: 0 }]) === 'partially delivered' && orderDeliveryStatus([{ ordered: 20, received: 0, writtenOff: 0 }]) === 'awaiting delivery', 'status: without a credit the order is still partial or awaiting');
  const dbgWo = fs.readFileSync(path.join(srcDir, 'debug.ts'), 'utf8');
  check((dbgWo.match(/vd\.resolution = 'credit'/g) || []).length === 2 && (dbgWo.match(/writtenOff: l\.quantity_written_off/g) || []).length === 2, 'both purchase-order views must count credited shortfalls, so they agree with how deliveries are matched');
  // recordDelivery against a fake database
  const mkRecvDb = ({ outstandingRows = [], stock = [] }) => { const log = { headers: [], lines: [], stockUpdates: [] }; let hid = 40, lid = 200;
    const stmt = (sql, binds = []) => ({ bind: (...b) => stmt(sql, b),
      first: async () => { if (/INSERT INTO goods_received_notes/.test(sql)) { log.headers.push({ po: binds[0], supplier: binds[1] }); return { id: ++hid }; }
        if (/INSERT INTO grn_line_items/.test(sql)) { log.lines.push({ grn: binds[0], po_line: binds[1], description: binds[2], received: binds[3], ordered: binds[4], variance: binds[5] }); return { id: ++lid }; }
        if (/FROM stock_items WHERE name/.test(sql)) { const hit = stock.find((s) => s.name.toLowerCase() === String(binds[0]).toLowerCase()); return hit ? { id: hit.id } : null; }
        return null; },
      all: async () => (/FROM po_line_items pl/.test(sql) ? { results: outstandingRows } : { results: [] }),
      run: async () => { if (/UPDATE stock_items/.test(sql)) log.stockUpdates.push(binds); return {}; } });
    return { env: { OFFICE_DB: { prepare: (sql) => stmt(sql) } }, log }; };
  const LN = (m, q, d, u) => ({ matched_description: m, quantity_received: q, item_description: d === undefined ? m : d, unit: u || null });
  let rd = mkRecvDb({ outstandingRows: [ { po_line_id: 10, po_id: 1, description: 'Grout', ordered: 20, unit: 'bag', received: 15 } ] });
  let dres = await recordDelivery(rd.env, 11, 'src', [LN('Grout', 5)], 'p@x.com');
  check(rd.log.headers.length === 1 && rd.log.lines.length === 1 && rd.log.lines[0].variance === 0 && rd.log.lines[0].ordered === 20 && rd.log.lines[0].received === 5, 'recordDelivery: the last 5 of 20 is recorded with variance 0 and the line\'s full ordered quantity');
  check(dres.shortCount === 0 && dres.overCount === 0 && dres.exceptions.length === 0 && dres.grnIds.length === 1, 'recordDelivery: nothing to flag when the rest of an order arrives');
  rd = mkRecvDb({ outstandingRows: [ { po_line_id: 20, po_id: 2, description: 'Vinyl', ordered: 10, unit: 'sqm', received: 0 }, { po_line_id: 30, po_id: 3, description: 'Vinyl', ordered: 10, unit: 'sqm', received: 0 } ] });
  dres = await recordDelivery(rd.env, 14, 'src', [LN('Vinyl', 15)]);
  check(rd.log.headers.length === 2 && rd.log.headers[0].po === 2 && rd.log.headers[1].po === 3 && dres.grnIds.length === 2, 'recordDelivery: a delivery spanning two orders makes one goods-received note per order, oldest first');
  check(dres.shortCount === 1 && rd.log.lines[1].variance === -5 && rd.log.lines[1].grn === rd.log.lines[1].grn && rd.log.lines[0].variance === 0, 'recordDelivery: only the last order touched is short');
  rd = mkRecvDb({ outstandingRows: [ { po_line_id: 40, po_id: 4, description: 'Underlay', ordered: 10, unit: 'roll', received: 0 } ], stock: [{ id: 5, name: 'Tile trim' }] });
  dres = await recordDelivery(rd.env, 11, 'src', [LN('Underlay', 12), LN(null, 4, 'Tile trim', 'box')]);
  check(dres.overCount === 1 && dres.exceptions.length === 1 && rd.log.headers.length === 1 && rd.log.headers[0].po === 4, 'recordDelivery: an unordered item rides on the order it arrived with, and an over-delivery is counted');
  check(rd.log.lines[1].description === 'Tile trim [box]' && rd.log.lines[1].ordered === 0 && rd.log.lines[1].variance === 4 && rd.log.lines[1].po_line === null, 'recordDelivery: the unordered line keeps its name and is recorded with an ordered quantity of 0');
  check(rd.log.stockUpdates.length === 1 && rd.log.stockUpdates[0][0] === 4, 'recordDelivery: only a registered stock item gains stock, by exact name (Underlay is not registered, Tile trim is)');
  rd = mkRecvDb({ outstandingRows: [] });
  dres = await recordDelivery(rd.env, 11, 'src', [LN('Grout', 3, 'Grout', 'bag')]);
  check(rd.log.headers.length === 1 && rd.log.headers[0].po === 0 && dres.exceptions.length === 1, 'recordDelivery: with nothing outstanding the whole delivery is an exception on order 0');
  rd = mkRecvDb({ outstandingRows: [ { po_line_id: 10, po_id: 1, description: 'Grout', ordered: 20, unit: 'bag', received: 20 } ] });
  dres = await recordDelivery(rd.env, 11, 'src', [LN('Grout', 2, 'Grout', 'bag')]);
  check(dres.exceptions.length === 1 && dres.variances.length === 0, 'recordDelivery: a held line whose order was completed in the meantime is recorded as an exception, not lost and not forced onto a complete order');
  rd = mkRecvDb({ outstandingRows: [ { po_line_id: 10, po_id: 1, description: 'Grout', ordered: 20, unit: 'bag', received: 0 } ] });
  dres = await recordDelivery(rd.env, 11, 'src', [LN(null, 0, null)]);
  check(rd.log.headers.length === 0 && rd.log.lines.length === 0 && dres.grnId === 0, 'recordDelivery: nothing usable creates nothing, not even an empty note');
  const { deliveryRecordedMessage, deliveryHadExceptions } = docsMod;
  check(/GRNs #8, #9/.test(deliveryRecordedMessage({ grnIds: [8, 9], exceptions: [], shortCount: 1, overCount: 0 })) && /came in short/.test(deliveryRecordedMessage({ grnIds: [8, 9], exceptions: [], shortCount: 1, overCount: 0 })), 'the recorded message names every note and says what was short');
  check(/came in over/.test(deliveryRecordedMessage({ grnIds: [8], exceptions: [], shortCount: 0, overCount: 2 })) && /weren't on any order/.test(deliveryRecordedMessage({ grnIds: [8], exceptions: [1], shortCount: 0, overCount: 0 })), 'the recorded message says what was over and what was on no order');
  check(deliveryHadExceptions({ exceptions: [], shortCount: 0, overCount: 0 }) === false && deliveryHadExceptions({ exceptions: [], shortCount: 1, overCount: 0 }) === true, 'a clean delivery has no exceptions to report');
  // Every hold says it allocates when confirmed, and confirming uses the new routine for those.
  check((indexSrc.match(/allocate: true,/g) || []).length === 0 && (procurementSrc.match(/allocate: true,/g) || []).length === 1 && (sharedSrc.match(/allocate: true,/g) || []).length === 1, 'both holds (the shared document-and-photo decision, and dictation in intents/procurement.ts) must carry allocate: true');
  check(/payload\.allocate && payload\.supplierId != null/.test(indexSrc) && /recordDelivery\(env, payload\.supplierId, action\.source_transcript/.test(indexSrc), 'confirming a delivery held since this change must place it against the outstanding orders');
  const dbgForStatus = fs.readFileSync(path.join(srcDir, 'debug.ts'), 'utf8');
  check(/orderDeliveryStatus\(/.test(dbgForStatus) && (dbgForStatus.match(/return \{ \.\.\.order, documentStatus, (?:cancelledOn, )?deliveryStatus,/g) || []).length === 2, 'both purchase-order views must return the order\'s delivery status, not just compute it');
  check((dbgForStatus.match(/FROM purchase_order_cancellations WHERE purchase_order_id = \?/g) || []).length === 2 && (dbgForStatus.match(/\? "cancelled"/g) || []).length === 2, 'both purchase-order views must also know about cancellations (found by the first real phone test: the Suppliers screen showed a cancelled order as awaiting delivery)');

  // ---- Asking for the delivery exception report in words (decided 2026-10-03) -----------------------
  const { asksAboutDeliveryExceptions, deliveryExceptionAnswer } = docsMod;
  for (const q of ['any delivery exceptions?', 'Delivery exceptions', 'are there any exceptions', 'what discrepancies do we have', 'any short deliveries', 'show me the short-deliveries', 'did we get any over deliveries', 'anything unordered come in', 'shortages on the supplier orders', 'short shipped anything lately'])
    check(asksAboutDeliveryExceptions(q) === true, `the question "${q}" must ask for the exception report`);
  for (const q of ['who owes me money', 'what do I need to do today', 'invoice Jenny R500', 'how is Sipho doing', 'what did we order from Floornet', 'except for Friday I am free', 'there is a material shortage on site', 'schedule the install for tomorrow', 'last price paid for vinyl'])
    check(asksAboutDeliveryExceptions(q) === false, `"${q}" must not be mistaken for a request for the exception report`);
  const X = (kind, supplier, description, received, expected, variance, hadOpenOrder, day) => ({ kind, supplierName: supplier, description, quantityReceived: received, expected, variance, hadOpenOrder, receivedAt: `${day} 10:00:00` });
  check(deliveryExceptionAnswer([]) === 'There are no open delivery exceptions.', 'with nothing open, say so plainly');
  const ans = deliveryExceptionAnswer([ X('short', 'Floornet', 'Grout', 15, 20, -5, true, '2026-10-03'), X('over', 'Floornet', 'Underlay', 12, 10, 2, true, '2026-10-02'), X('unordered', 'Belgotex', 'Hercules carpet [roll]', 3, 0, 3, false, '2026-10-01') ]);
  check(/^3 open delivery exceptions: 1 not on any order, 1 short, 1 over\./.test(ans), 'the answer starts with the count and the kinds');
  check(ans.includes('- Floornet: Grout, 15 received against 20 expected, short by 5 (2026-10-03)') && ans.includes('- Floornet: Underlay, 12 received against 10 expected, over by 2 (2026-10-02)'), 'short and over lines say what arrived, what was expected and by how much');
  check(ans.includes('- Belgotex: Hercules carpet [roll], 3 received that was not on any order (no outstanding order) (2026-10-01)'), 'an unordered line says so, and when the supplier had no outstanding order');
  check(/^1 open delivery exception:/.test(deliveryExceptionAnswer([X('short', null, 'Grout', 1, 2, -1, true, '2026-10-03')])) && deliveryExceptionAnswer([X('short', null, 'Grout', 1, 2, -1, true, '2026-10-03')]).includes('Unknown supplier'), 'a single exception is singular, and a missing supplier name is handled');
  const many = deliveryExceptionAnswer(new Array(25).fill(0).map((_, i) => X('short', 'S' + i, 'Item', 1, 2, -1, true, '2026-10-03')));
  check(many.split('\n').filter((l) => l.startsWith('- ')).length === 20 && /\.\.\.and 5 more\./.test(many), 'a long list is cut at 20 lines and says how many more there are');
  // The branch itself: ahead of the general business branch, gated by the same permission as the report route, and never paraphrased by a model.
  // Rewrite Phase 3, step 10: the lookup scopes live in intents/lookup.ts, so the order of these two branches is read there.
  const exBranch = lookupSrc.indexOf('} else if (!customer && !character && asksAboutDeliveryExceptions(transcript)) {');
  const bizBranch = lookupSrc.indexOf('} else if (extraction?.query_scope === "business") {');
  check(exBranch > 0 && bizBranch > exBranch, 'the exception question must be handled before the general business branch');
  const exBody = lookupSrc.slice(exBranch, bizBranch);
  check(/capabilities\.includes\("can_manage_invoices"\)\s*\?\s*deliveryExceptionAnswer\(await getDeliveryExceptions\(env, "open"\)\)/.test(exBody) && /restricted for your role/.test(exBody), 'the report may only be read by a role that can manage invoices, exactly as the report route');
  check(!/answerFromMemory|classifyBusinessTopic|classifyDashboardIntent/.test(exBody), 'the exception answer is built in code, with no model call');
  check(/"any delivery exceptions\?"/.test(fs.readFileSync(path.join(srcDir, 'ai.ts'), 'utf8')), 'the question classifier must have an example of this question');

  // ---- "Add this delivery to stock?" (decided 2026-10-03, Pierre: ask on delivery) -----------------
  const { proposeStockAdditions, addDeliveredItemsToStock } = finMod;
  // recordDelivery reports what arrived but is not stock; a registered stock item still updates by itself.
  let sd = mkRecvDb({ outstandingRows: [ { po_line_id: 1, po_id: 9, description: 'Marble charcoal carpet tile', ordered: 2, unit: 'box', received: 0 }, { po_line_id: 2, po_id: 9, description: 'Screed', ordered: 20, unit: 'bag', received: 0 } ], stock: [{ id: 3, name: 'Screed' }] });
  let sres = await recordDelivery(sd.env, 11, 'src', [LN('Marble charcoal carpet tile', 2), LN('Screed', 5), LN(null, 4, 'Grout', 'bag'), LN(null, 3, 'grout', 'bag')]);
  check(sd.log.stockUpdates.length === 1 && sd.log.stockUpdates[0][0] === 5, 'a registered stock item still gains stock by itself');
  const nis = sres.notInStock.map((x) => `${x.name}:${x.quantity}:${x.unit}`).sort();
  check(sameJson(nis, ['Grout:7:bag', 'Marble charcoal carpet tile:2:box']), 'items that are not stock are reported with their unit, and the same item twice in one delivery is totalled');
  check(!sres.notInStock.some((x) => x.name === 'Screed'), 'a registered stock item is never asked about');
  sd = mkRecvDb({ outstandingRows: [] });
  sres = await recordDelivery(sd.env, 11, 'src', [LN(null, 0, 'Nothing', 'x')]);
  check(sres.notInStock.length === 0, 'an item that did not actually arrive is never asked about');
  // The question itself, against a fake database.
  const mkAskDb = ({ seen = [] }) => { const log = { holds: [], seenSql: '' };
    const stmt = (sql, b = []) => ({ bind: (...x) => stmt(sql, x), first: async () => {
      if (/FROM pending_actions pa, json_each/.test(sql)) { log.seenSql = sql; return seen.some((n) => n.toLowerCase() === String(b[0]).toLowerCase()) ? { hit: 1 } : null; }
      if (/INSERT INTO pending_actions/.test(sql)) { log.holds.push({ type: b[0], payload: JSON.parse(b[1]), source: b[2] }); return { id: 70 + log.holds.length }; }
      return null; } });
    return { env: { OFFICE_DB: { prepare: (sql) => stmt(sql) } }, log }; };
  const IT = (name, quantity, unit) => ({ name, quantity, unit: unit || null });
  let ak = mkAskDb({});
  let aq = await proposeStockAdditions(ak.env, [IT('Marble charcoal carpet tile', 2, 'box'), IT('Grout', 7, 'bag')], 'Floornet');
  check(aq && aq.id === 71 && aq.message === 'Add to stock? Marble charcoal carpet tile (2 box), Grout (7 bag) (action #71).', 'one question covers every item that arrived and is not stock');
  check(ak.log.holds.length === 1 && ak.log.holds[0].type === 'stock_add' && ak.log.holds[0].payload.items.length === 2 && ak.log.holds[0].payload.supplierName === 'Floornet', 'the question is held as a stock_add action carrying the items and the supplier');
  check(ak.log.holds[0].source === 'Add to stock? Marble charcoal carpet tile (2 box), Grout (7 bag)', 'the question itself is the stored text, because that is what the Pending room shows');
  check(/pa\.type = 'stock_add'/.test(ak.log.seenSql) && /pa\.status IN \('pending', 'rejected'\)/.test(ak.log.seenSql) && /lower\(json_extract\(je\.value, '\$\.name'\)\) = lower\(\?\)/.test(ak.log.seenSql) && !/INSERT|UPDATE|DELETE/i.test(ak.log.seenSql), 'an item is skipped while a question about it waits AND once it has been declined, compared without regard to case; the check is read-only');
  ak = mkAskDb({ seen: ['grout'] });
  aq = await proposeStockAdditions(ak.env, [IT('Marble charcoal carpet tile', 2, 'box'), IT('Grout', 7, 'bag')], null);
  check(aq && !/Grout/.test(aq.message) && ak.log.holds[0].payload.items.length === 1, 'a declined or already-asked item is left out of the question, whatever its capitalisation');
  ak = mkAskDb({ seen: ['grout'] });
  check((await proposeStockAdditions(ak.env, [IT('Grout', 7, 'bag')], null)) === null && ak.log.holds.length === 0, 'when every item was already asked about, nothing is asked and nothing is held');
  ak = mkAskDb({});
  check((await proposeStockAdditions(ak.env, [IT('  ', 1), IT('Zero', 0), IT('Negative', -1)], null)) === null && ak.log.holds.length === 0, 'blank, zero and negative items are never asked about');
  // Confirming it.
  const mkStockDb = (existing = []) => { const log = { registered: [], updates: [] }; let id = 50;
    const stmt = (sql, b = []) => ({ bind: (...x) => stmt(sql, x), first: async () => {
      if (/SELECT id FROM stock_items WHERE name/.test(sql)) { const hit = existing.find((e) => e.name.toLowerCase() === String(b[0]).toLowerCase()); return hit ? { id: hit.id } : null; }
      if (/INSERT INTO stock_items/.test(sql)) { log.registered.push({ name: b[0], unit: b[1] }); return { id: ++id }; }
      return null; },
      run: async () => { if (/UPDATE stock_items/.test(sql)) log.updates.push({ qty: b[0], id: b[1] }); return {}; } });
    return { env: { OFFICE_DB: { prepare: (sql) => stmt(sql) } }, log }; };
  let sk = mkStockDb([{ id: 7, name: 'Screed' }]);
  let added = await addDeliveredItemsToStock(sk.env, [IT('Marble charcoal carpet tile', 2, 'box'), IT('screed', 5, 'bag')]);
  check(sk.log.registered.length === 1 && sk.log.registered[0].name === 'Marble charcoal carpet tile' && sk.log.registered[0].unit === 'box', 'confirming registers an item that is not yet stock, under the name it arrived with');
  check(sk.log.updates.length === 2 && sk.log.updates[0].qty === 2 && sk.log.updates[0].id === 51 && sk.log.updates[1].qty === 5 && sk.log.updates[1].id === 7, 'confirming adds what arrived, to the new item and to one registered in the meantime (once each)');
  check(added.length === 2, 'confirming reports what was added');
  sk = mkStockDb();
  added = await addDeliveredItemsToStock(sk.env, [IT('', 3), IT('Nails', -2), IT('Nails', NaN), IT('Brads', 1, 'x'.repeat(60))]);
  check(added.length === 1 && added[0].name === 'Brads' && added[0].unit.length === 20 && sk.log.registered.length === 1, 'a payload is not trusted: blank, negative and non-numeric entries are ignored and units are bounded');
  // Wiring: both the confirm step and the direct-record path ask, safely; the answer is a confirm branch of its own.
  const confirmDelivery = indexSrc.slice(indexSrc.indexOf('if (payload.allocate && payload.supplierId != null) {'), indexSrc.indexOf('const recorded = await recordGoodsReceived('));
  check(/try \{\s*stockAsk = await proposeStockAdditions\(env, delivered\.notInStock, payload\.supplierName \?\? null\);\s*\} catch/.test(confirmDelivery), 'confirming a delivery asks about stock only after recording it, and a failed question can never undo the delivery');
  check(confirmDelivery.indexOf("UPDATE pending_actions SET status = 'confirmed'") < confirmDelivery.indexOf('proposeStockAdditions('), 'the delivery is marked confirmed before the question is raised');
  check(/pendingActionId: stockAsk \? stockAsk\.id : null,\s*pendingActionType: stockAsk \? "stock_add" : null,/.test(confirmDelivery) && /\$\{deliveryRecordedMessage\(delivered\)\} \$\{stockAsk\.message\}/.test(confirmDelivery), 'the confirm response names the question and carries its id so the app can show buttons');
  for (const [name, marker] of [['/files/document', 'if (url.pathname === "/files/document"'], ['/files/photo', 'if (url.pathname === "/files/photo"']]) {
    const h = handlerSlice(marker) + '\n' + sharedSrc;   // the handler's own code plus the shared decision it calls (rewrite Phase 3, step 1)
    check(/try \{\s*stockAsk = await proposeStockAdditions\(env, recorded\.notInStock, subjectHint\);\s*\} catch/.test(h) && /uploadHeldActionId = stockAsk\.id;/.test(h), `${name}: a delivery recorded straight away also asks about stock, safely, and the app is given the question to show`);
  }
  const stockAddBranch = indexSrc.slice(indexSrc.indexOf('if (action.type === "stock_add") {'), indexSrc.indexOf('if (action.type === "goods_received") {'));
  check(stockAddBranch.length > 200 && /addDeliveredItemsToStock\(env,/.test(stockAddBranch) && /status = 'confirmed'/.test(stockAddBranch), 'confirming the question has its own branch that adds to stock and marks it confirmed');
  check(ACTION_TYPE_CAPABILITY.stock_add && sameJson(ACTION_TYPE_CAPABILITY.stock_add, ['can_know_materials']), 'the stock question is answered by anyone who may know materials');
  const dartSrc = fs.readFileSync(path.join(srcDir, '..', '..', 'app', 'lib', 'main.dart'), 'utf8');
  check(/_extractPendingItems\(followUpData\)/.test(dartSrc) && /_updateMessage\(followUpId, text: realMessage, pendingItems: followUp\)/.test(dartSrc) && /confirmData = data;/.test(dartSrc), 'the app gives a follow-up question raised by a confirm its own Confirm/Reject buttons');
  // The extractor now carries the item's name and unit, sanitised.
  const extractGR = async (reply) => aiMod.extractGoodsReceived({ AI: { run: async () => ({ choices: [{ message: { content: reply } }] }) } }, 'text', []);
  let xg = await extractGR('{"supplier_name":"Floornet","line_items":[{"matched_description":null,"item_description":"  MARBLE CHARCOAL 011  ","unit":" Box ","quantity_received":2}]}');
  check(xg.line_items[0].item_description === 'MARBLE CHARCOAL 011' && xg.line_items[0].unit === 'Box' && xg.line_items[0].quantity_received === 2, 'extractor: the item name and unit are kept, trimmed');
  xg = await extractGR('{"supplier_name":null,"line_items":[{"matched_description":"   ","item_description":42,"unit":{},"quantity_received":"7"}]}');
  check(xg.line_items[0].matched_description === null && xg.line_items[0].item_description === null && xg.line_items[0].unit === null && xg.line_items[0].quantity_received === 7, 'extractor: blank or non-text fields become null and a numeric string becomes a number');
  xg = await extractGR('{"supplier_name":null,"line_items":"none"}');
  check(Array.isArray(xg.line_items) && xg.line_items.length === 0, 'extractor: a line_items that is not a list becomes an empty list');
  xg = await extractGR('{"supplier_name":null,"line_items":[{"matched_description":null,"item_description":"' + 'x'.repeat(400) + '","unit":"' + 'u'.repeat(90) + '","quantity_received":1}]}');
  check(xg.line_items[0].item_description.length === 160 && xg.line_items[0].unit.length === 20, 'extractor: over-long text is bounded');

  // Every path hands the extraction's lines to the classifier, and nothing else ever builds a hold or a record from raw lines.
  const bothSrc = indexSrc + '\n' + sharedSrc + '\n' + procurementSrc;   // dictation lives in intents/procurement.ts; document and photo share one decision
  const rawUses = (bothSrc.match(/grnExtraction\.line_items/g) || []).length;
  // The path is now: the extraction's lines -> the unit check (a delivery in another unit is converted, or the person is asked) ->
  // the classifier. Each of the three paths must do both steps, in that order, and nothing may skip the unit check.
  const checkUses = (bothSrc.match(/checkDeliveryUnits\(env, outstanding, grnExtraction\.line_items\)/g) || []).length;
  const classUses = (bothSrc.match(/classifyGoodsReceivedLines\(unitCheck\.lines, candidates\)/g) || []).length;
  check(rawUses === 2 && checkUses === 2 && classUses === 2, `every goods-received path (the shared document-and-photo decision, and dictation) must unit-check then classify; raw uses ${rawUses}, unit-checked ${checkUses}, classified ${classUses}`);
  check(!/lineItems: grnExtraction\.line_items/.test(bothSrc) && !/splitGoodsReceivedLines/.test(bothSrc), 'a hold must never be built from unclassified goods-received lines');
  const finSrc = fs.readFileSync(path.join(srcDir, 'finance.ts'), 'utf8');
  check(!/last_insert_rowid/.test(finSrc), 'finance.ts must read new ids with RETURNING id, not last_insert_rowid(), which D1 does not guarantee across statements');
  const dictStart = procurementSrc.indexOf('if (extraction?.intent === "goods_received") {');
  const dictBody = procurementSrc.slice(dictStart, procurementSrc.indexOf('Supplier Invoices, the third and final', dictStart));
  check(dictStart > 0 && dictBody.length > 500, 'could not isolate the dictation goods-received block in intents/procurement.ts');
  check(dictBody.includes('mustHold: true') && dictBody.indexOf('grnPlan.action === "hold"') > 0 && dictBody.indexOf('grnPlan.action === "hold"') < dictBody.indexOf('holdForConfirmation('), 'dictation: a spoken delivery is always held, and only when the plan says to');
  check(/goods_received" && goodsReceivedNoItems\) \{/.test(procurementSrc) && !/goodsReceivedNoOpenPo|goodsReceivedNoMatchOnOrder/.test(bothSrc), 'dictation: a delivery with nothing readable gets its own honest reply, and having no open order no longer ends the delivery');
  const confirmAt = indexSrc.indexOf('if (action.type === "goods_received") {');
  check(/logged as delivery exceptions/.test(indexSrc.slice(confirmAt, confirmAt + 6000)) && /logged as delivery exceptions/.test(fs.readFileSync(path.join(srcDir, 'documents.ts'), 'utf8')), 'confirming a delivery says in words when items were logged as exceptions, on both the current and the older held-action path');
  check(/url\.pathname === "\/delivery-exceptions" && request\.method === "GET"/.test(indexSrc), 'the delivery exception report route must exist');

  // The two inspection routes must stay admin-key only (not in the app's own route list).
  const appDebug = src.match(/const APP_DEBUG_ROUTES = new Set\(\[([\s\S]*?)\]\);/)[1];
  check(!/recent-captures|pending-action/.test(appDebug), 'the inspection routes must not be added to the app route list, which would put them behind a session instead of the admin key');
  const dbgSrc = fs.readFileSync(path.join(srcDir, 'debug.ts'), 'utf8');
  const routeBody = (needle) => { const a = dbgSrc.indexOf(needle); return dbgSrc.slice(a, dbgSrc.indexOf('\nif (url.pathname', a + 10)); };
  for (const needle of ['url.pathname === "/debug/recent-captures"', 'url.pathname === "/debug/pending-action"']) {
    const body = routeBody(needle);
    check(body.length > 100 && !/INSERT|UPDATE|DELETE|DROP|ALTER/i.test(body), `${needle}: an inspection route must be read-only`);
  }

  // ---- Money intents must never also leave their transcript in a free-text note (found 2026-10-03) -----
  // Notes bypass every capability gate and are read back to anyone who looks that person up. The old rule was a
  // hand-kept list of six intents; supplier payments, supplier invoices, purchase orders, credits, quote
  // conversions and deliveries were never added, and an installer's lookup of a supplier was built from
  // "paid Floornet R10000" (reproduced with the characterization harness). The rule is now derived from INTENT_RULES.
  const { intentKeepsOutOfNotes } = require(compiled);
  const MONEY_AND_STRUCTURED = ['payment', 'expense', 'invoice', 'quotation', 'price_scope', 'convert_quote', 'supplier_invoice', 'supplier_payment', 'variance_disposition', 'purchase_order', 'goods_received', 'supplier_statement', 'work_observation', 'register_stock_item', 'stock_usage', 'stocktake', 'raise_snag', 'resolve_snag', 'raise_lead', 'lose_lead', 'cancel_order', 'reopen_order', 'link_order', 'set_unit_conversion', 'forget_unit_conversion'];   // the last seven: stock, snags and leads, decided by Pierre 2026-10-04   // supplier_statement is money-gated (it returns the real balance owed), so its words stay out of ungated notes too
  for (const i of unionIntents) check(intentKeepsOutOfNotes(i) === MONEY_AND_STRUCTURED.includes(i), `intent "${i}": ${MONEY_AND_STRUCTURED.includes(i) ? 'must keep its transcript out of notes (it has structured, gated storage)' : 'is narrative and may still be noted'}`);
  check([null, undefined, '', 'some_future_intent', 'constructor', '__proto__'].every((x) => intentKeepsOutOfNotes(x) === false), 'a value that is not an intent is never treated as having structured storage');
  for (const [i, r] of Object.entries(INTENT_RULES)) if (Array.isArray(r.create) && r.create.includes('can_manage_invoices')) check(intentKeepsOutOfNotes(i) === true, `"${i}" needs can_manage_invoices to create, so it is money and must be kept out of notes (a new gated money intent is covered automatically)`);
  check(!/hasStructuredHomeAlready\s*=\s*\[/.test(indexSrc + factsNotesSrc) && /hasStructuredHomeAlready = intentKeepsOutOfNotes\(extraction\?\.intent\)/.test(factsNotesSrc) && !/intentKeepsOutOfNotes/.test(indexSrc.replace(/^import[^\n]*\n/gm, '')), 'the notes step (intents/facts-notes.ts) must ask intentKeepsOutOfNotes, never carry its own list of intents again');

  // ---- "Forget that" may only abandon what the caller could resolve (found 2026-10-03) ---------------------
  // It used to abandon the newest pending action whoever it belonged to, so an installer, or a role with no permissions,
  // could abandon the owner's pending invoice, which the confirm and reject routes would have refused them. The rule is
  // now the routes' own rule, and this proves the two agree for every role and every action type the suite knows.
  const { canResolveActionType } = require(compiled);
  for (const [id, type] of Object.entries(actionTypes)) {
    check(canResolveActionType(type, RC.owner) === true, `the owner may resolve a pending "${type}"`);
    for (const r of ['accountant', 'installer', 'stranger']) {
      const viaRoute = await allowed(r, 'POST', `/actions/${id}/confirm`);
      check(canResolveActionType(type, RC[r] || []) === viaRoute, `"forget that" and the confirm route must agree for ${r} on a pending "${type}" (route says ${viaRoute ? 'allowed' : 'denied'})`);
    }
  }
  check(canResolveActionType('a_type_nobody_has_heard_of', RC.owner) === true && canResolveActionType('a_type_nobody_has_heard_of', RC.accountant) === false && canResolveActionType('a_type_nobody_has_heard_of', []) === false, 'a type with no entry is owner-only');
  check(/canResolveActionType\(p\.type, capabilities\)/.test(openingSrc) && !/SELECT id FROM pending_actions WHERE status = 'pending' ORDER BY created_at DESC LIMIT 1/.test(openingSrc + indexSrc), 'forget_last must choose among the actions the caller may resolve, never "the newest of anyone\'s"');
  check(withArticle('installer') === 'an installer' && withArticle('supplier') === 'a supplier' && withArticle('contact') === 'a contact' && withArticle(' Electrician ') === 'an Electrician', 'the right article goes before a role named in a question');
  check(!/is already on file as a \$\{collision\.existingRole\}/.test(indexSrc), 'a collision question must name the real relationship, not the system\'s word "character"');

  // The permission grid: the catalog, the guard rails, and the owner-only routes that edit it.
  await require('./permissions.test.js')({ check, compiled, srcDir, fs, path, sameJson });
  for (const [method, p] of [['GET', '/settings/permissions'], ['PATCH', '/settings/permissions'], ['POST', '/settings/permissions/reset'], ['GET', '/settings/permissions/audit']]) {
    for (const role of ['accountant', 'installer', 'stranger']) await expect(role, method, p, false);
  }

  // Matching a supplier invoice across all the supplier's open orders: the allocation, the pool, and the notes.
  await require('./invoicepool.test.js')({ check, bundleTo, srcDir, path, sameJson });

  // The date reader: an ordinal word means exactly its digit form.
  await require('./dates.test.js')({ check, bundleTo });
  // The customer name guard: a near-match is asked (the existing ambiguous_person hold) before any write, with a third way out: neither, correct it (name-guard.test.js)
  await require('./name-guard.test.js')({ check, srcDir });
  // The conversation front door (converse-moonshot.ts): a Kimi model called directly at Moonshot decides to talk or hand the message to the engine; scripted fetch, off unless switched on
  await require('./converse-moonshot.test.js')({ check, srcDir });
  // The read layer: the owner's read questions (date, schedule, quotes, stock, a customer's jobs) answered in words from the MCP's own data functions, no model, owner only, with judgment (read-layer.ts)
  await require('./read-layer.test.js')({ check, srcDir });

  // Linking an existing order to a customer, and moving the costs already recorded for it.
  await require('./linkorder.test.js')({ check, bundleTo, srcDir, path, sameJson });

  // Per-request timing (where does the time go?): it must only ever observe.
  await require('./timing.test.js')({ check, bundleTo, srcDir, path, fs });
  // The Worker's front door: nothing that goes wrong inside a request may escape as a bare failure.
  await require('./frontdoor.test.js')({ check, bundleTo, srcDir, path, fs });
  // The admin gate: tiers for every admin route, a second secret for privileged ones, throttled wrong guesses, a record of every call.
  await require('./admin-gate.test.js')({ check, bundleTo, srcDir, path, fs });
  // The signed links sent to customers: tied to one document, expiring, unforgeable.
  await require('./signed-links.test.js')({ check, bundleTo, srcDir, path, fs });
  // The route policy: every non-admin route, what each kind of caller may do, checked against the real gate.
  await require('./route-policy.test.js')({ check, srcDir, path, fs });
  // The deploy pipeline's safety: a smoke test of the live Worker, and an automatic rollback.
  // The Durable Object adapter: the same answers as the real Durable Object runtime.
  await require('./do-adapter.test.js')({ check });
  // The database's indexes: valid on the real schema, safe to repeat, and the statements they fix use them.
  await require('./indexes.test.js')({ check, srcDir });
  await require('./smoke.test.js')({ check, path, fs });
  await require('./pipeline.test.js')({ check, path, fs });
  // The staging workflow: it creates real resources, so its safety must not be removable by accident.
  await require('./staging.test.js')({ check, path, fs });
  // A business's Durable Object: the application's real pipeline over the object's own SQLite.
  await require('./business-object.test.js')({ check, srcDir });
  // The Worker's router and the shared directory (architecture stage 2b).
  await require('./routing.test.js')({ check, srcDir });
  await require('./business-session.test.js')({ check, srcDir });
  await require('./directory.test.js')({ check, srcDir });
  // Starting a business from the app: the signed proof, the page, the provisioning and its retries, the caps, the trial's end.
  await require('./signup.test.js')({ check, srcDir });
  // An owner managing their own team from the app.
  await require('./team.test.js')({ check, srcDir });
  // The roles an owner may give: the definitions, the one role-name branch that matters, and an audit of every role-name comparison.
  await require('./roles.test.js')({ check, srcDir });
  // Is a business verifiably empty? (the empty-business handover)
  await require('./emptiness.test.js')({ check, srcDir });
  // Quoting as its own capability (sales can quote without money)
  await require('./quotes.test.js')({ check, srcDir });
  // A person for every login: names, linking, and the profile
  await require('./team-people.test.js')({ check, srcDir });
  // PayFast: signing, notification checks, amounts (billing slice 1)
  await require('./payfast.test.js')({ check, srcDir });
  // The plan catalogue, seats and per-seat limits (billing slice 1)
  await require('./plans.test.js')({ check, srcDir });
  // The payment flow: orders, the signed checkout, and the notification handler (billing slice 2)
  await require('./billing.test.js')({ check, srcDir });
  // When a business stops paying its access ends: the date rule, sign-in, and the gate on every request
  await require('./access.test.js')({ check, srcDir });
  // A customer starts a payment on their own: the plans page, the order, and how the owner gets there
  await require('./plans-page.test.js')({ check, srcDir });
  // PayFast's subscription API: signing, what is sent, what is shown, and the operator routes
  await require('./payfast-api.test.js')({ check, srcDir });
  // The reply envelope: additive, four explicit parts, nothing invented, never an authorization mechanism
  await require('./experience.test.js')({ check, srcDir });
  // The same envelope as a contract with the app: one shared fixture, proven on both sides (the app's half is app/test/envelope_contract_test.dart)
  await require('./experience-contract.test.js')({ check, srcDir });
  await require('./refusal-coverage.test.js')({ check, srcDir });
  // The analysis layer: why a figure changed, from the report's own numbers, with the records behind it and no invented causes
  await require('./analysis.test.js')({ check, srcDir });
  // Why revenue changed, by customer: the same invoices and date filter as the report, with each driver's invoices
  await require('./analysis-revenue.test.js')({ check, srcDir });
  // A customer's receivables: the drill-down from the aged debtors report to that customer's outstanding invoices (calculated, payments applied oldest first)
  await require('./customer-receivables.test.js')({ check, srcDir });
  // Spoken follow-ups on an open analysis: the recorded-phrase gate, and the behaviour against real SQL (permissions, never guessing a customer, never writing)
  await require('./followup.test.js')({ check, srcDir });
  // The conversational layer, Phase 1: a reply for what the pipeline found nothing to act on, never for an instruction, never able to write (CONVERSATIONAL_LAYER.md)
  await require('./converse.test.js')({ check, srcDir });
  // Lookup hardening: the no-answer and failure paths of answerFromMemory return a fixed sentence, never an unrelated fact
  await require('./lookup-hardening.test.js')({ check, srcDir });
  // The read-only MCP adapter, slice A: the credential core (issue, list, revoke, authenticate). Security-sensitive: each guard is also proven by tools/mcp-keys-breakage.js
  await require('./mcp-keys.test.js')({ check, srcDir });
  await require('./mcp-tags.test.js')({ check, srcDir });
  await require('./mcp-undo.test.js')({ check, srcDir });
  await require('./mcp-created-routes.test.js')({ check, srcDir });
  await require('./mcp-changes.test.js')({ check, srcDir });
  await require('./mcp-pending.test.js')({ check, srcDir });
  await require('./mcp-pending-routes.test.js')({ check, srcDir });
  await require('./mcp-effects.test.js')({ check, srcDir });
  await require('./docs-state.test.js')({ check, srcDir });
  await require('./mcp-act.test.js')({ check, srcDir });
  await require('./mcp-upload.test.js')({ check, srcDir });
  await require('./mcp-upload-routes.test.js')({ check, srcDir });
  await require('./identity-titles.test.js')({ check, srcDir });
  await require('./customer-contact.test.js')({ check, srcDir });
  await require('./customer-contact-routes.test.js')({ check, srcDir });
  await require('./pdf-contact.test.js')({ check, srcDir });
  // The read-only MCP adapter, slice B: the owner-only routes to issue, list and revoke keys, through the real pipeline as each role
  await require('./mcp-keys-routes.test.js')({ check, srcDir });
  // The read-only MCP adapter, slice C: the /mcp endpoint and its five read-only tools: the first place a key READS data, so every guard is also proven by tools/mcp-endpoint-breakage.js
  await require('./mcp-endpoint.test.js')({ check, srcDir });
  // OAuth for assistants that cannot send a static key (worker/src/mcp-oauth.ts): the pure core, before any route uses it.
  await require('./mcp-oauth.test.js')({ check, srcDir });
  // The OAuth routes themselves (register, authorize, the Google hook, consent, token) and the business's single-use issue, through the real pipeline.
  await require('./mcp-oauth-routes.test.js')({ check, srcDir });
  // The history and audit record: heard, interpreted, proposed, decided, replied, and the records written
  await require('./history.test.js')({ check, srcDir });
  // Workspace context: an untrusted, validated hint recorded with the turn; never a permission, not yet used to interpret speech
  await require('./context.test.js')({ check, srcDir });
  // Operations: the billing health check (money that may be stuck) and its scheduled alert
  await require('./billing-health.test.js')({ check, srcDir });
  // Reports as data: the PDFs' figures as JSON, with a period and a comparison, authorised exactly like the PDFs
  await require('./reports-data.test.js')({ check, srcDir });
  // The notes store, the file storage and the memory index are shared by every business: each business sees only its own.
  await require('./scoped-bindings.test.js')({ check, srcDir });
  // Moving a business's data in, and proving it arrived.
  await require('./migration.test.js')({ check, srcDir });
  await require('./migrate-runner.test.js')({ check, srcDir });
  // The synthetic business a rehearsal migrates.
  await require('./seed-synthetic.test.js')({ check, srcDir });
  // The model probe that measures what prompt size and prompt caching do to latency.
  await require('./trial.test.js')({ check, srcDir });
  await require('./model-routes-hotfix.test.js')({ check, srcDir });
  await require('./cors-origins.test.js')({ check, bundleTo, srcDir });
  await require('./codemagic-structure.test.js')({ check });
  // A read-only freeze for the final copy of a migration.
  await require('./freeze.test.js')({ check, srcDir });
  // A read-only inventory that sizes real data before a migration.
  await require('./inventory.test.js')({ check, srcDir });
  // The workflow that runs the inventory against PRODUCTION: provably read-only.
  await require('./prod-inventory.test.js')({ check, path, fs });
  // The two production workflows that prepare the real migration.
  await require('./prod-migration.test.js')({ check, path, fs });
  // Backup and restore of a business's data.
  await require('./backup.test.js')({ check, srcDir });
  await require('./watch.test.js')({ check });
  // The production workflows for the backups: the bucket, and the daily alert.
  await require('./prod-backup.test.js')({ check, path, fs });
  // Per-business model cost metering and the health report.
  await require('./usage.test.js')({ check, srcDir });
  // Cost caps: plans as data, checked before the model, warn or enforce, never blocking because it is broken.
  await require('./limits.test.js')({ check, srcDir });
  // The app shows the server's own explanation of a usage-limit refusal.
  await require('./app-limits.test.js')({ check, path, fs, srcDir });
  // Schema steps: ordered, once each, atomic, additive.
  await require('./schema.test.js')({ check, srcDir });
  // The staging gate: a migration must pass staging before production is deployed.
  await require('./gate.test.js')({ check, path, fs });
  // Atomic writes: fault injection at every write position of the real operations.
  await require('./atomic.test.js')({ check, srcDir });
  // Where a business's object runs: asked daily, kept in its metadata, shown in the health report.
  await require('./location.test.js')({ check, srcDir });
  // The production restore: its guard (what may be restored, and every way it must refuse) and its workflow.
  await require('./restore-guard.test.js')({ check, path, fs });
  // Creating a customer's business with its owner: its guard (every way it must refuse) and its workflow.
  await require('./new-business-guard.test.js')({ check, path, fs });
  // Adding a person to an existing business: its guard (every way it must refuse, and the owner rule) and its workflow (the email never in the environment).
  await require('./add-member-guard.test.js')({ check, path, fs });
  // The read-only production probe of the signup front door.
  await require('./prod-signup-check.test.js')({ check, path, fs });
  // Converting a trial business to a paid plan, or extending its trial: the guard (every way it must refuse) and the workflow.
  await require('./trial-guard.test.js')({ check, path, fs });
  // The two tools that read a run's logs from inside GitHub.
  await require('./log-tools.test.js')({ check, path, fs });
  // The read-only production directory listing.
  await require('./prod-directory.test.js')({ check, path, fs });
  // The deploy decision: what is production RUNNING, and what changed since (found 2026-10-17).
  await require('./deploy-base.test.js')({ check, path, fs });
  // The owner's first-run journey: progress derived from data, owner-only, resumable, safe to retry.
  await require('./onboarding.test.js')({ check, srcDir });
  // Importing a new business's data from any export: columns by name, money never guessed, safe to retry, all or nothing.
  await require('./imports.test.js')({ check, srcDir });
  // The load test: its judge, its safety, its mechanics against a fake server, and its workflow.
  await require('./load.test.js')({ check, path, fs });
  // The production health alert: its judging script is run against every unhealthy case.
  await require('./prod-health.test.js')({ check, path, fs });
  // The rehearsal workflow creates real resources, so its safety must not be removable by accident.
  await require('./rehearsal.test.js')({ check, path, fs });

  // The same work said twice makes no new job.
  await require('./samework.test.js')({ check, bundleTo, srcDir, path, sameJson });

  // An order placed FOR a customer: who a cost is for, and what the job's costing shows.
  await require('./orderlinks.test.js')({ check, bundleTo, srcDir, fs, path, sameJson });

  // "What open orders do we have?": which orders count as open, and how they read.
  await require('./openorders.test.js')({ check, bundleTo, srcDir, path, sameJson });

  // A scheduling continuation ("...and schedule for the 17th"): found by the first real phone test.
  await require('./continuation.test.js')({ check, bundleTo });

  // Reopening a cancelled order: what comes back, and what does not.
  await require('./reopen.test.js')({ check, bundleTo, srcDir, path, sameJson });

  // Sensitive person details (payroll and banking) and one selection per person.
  await require('./details.test.js')({ check, bundleTo, srcDir, path, sameJson });
  await require('./selections.test.js')({ check, bundleTo, srcDir, fs, path, sameJson });

  // Supplier statements have a home: recording, the difference sentence, and the history.
  await require('./statements.test.js')({ check, bundleTo, srcDir, fs, path, sameJson });

  // Per-item unit conversion: the normaliser, the store and its maths against a real database, and the delivery check.
  await require('./units.test.js')({ check, bundleTo, srcDir, fs, path, sameJson });

  // The rewrite scaffold (Phase 1): contract, adapters and the guards that stop it drifting from the live function.
  await require('./intents.test.js')({ check, bundleTo, srcDir, fs, path, indexSrc, sameJson });

  // Characterization (rewrite Phase 2): the REAL processOneExtraction, against a real database, compared with recordings.
  await require('./characterization.test.js')({ check, bundleTo, srcDir, fs, path, sameJson });

  // Restore memory (branch claim/restore-1): a restore must not hold every table at once; it reads each part once, before anything is deleted, and one table at a time after.
  await require('./restore-memory.test.js')({ check, bundleTo, srcDir });

  // Engine foundation (branch engine-phase1): the schema the database itself enforces, and the ledger (money, the one insert-only write path, derivations, corrections, atomicity, integrity).
  await require('./engine-schema.test.js')({ check, bundleTo, srcDir });
  await require('./engine-ledger.test.js')({ check, bundleTo, srcDir });
  await require('./engine-integrity.test.js')({ check, bundleTo, srcDir });
  await require('./engine-gl.test.js')({ check, bundleTo, srcDir });
  await require('./engine-gl-purchases.test.js')({ check, bundleTo, srcDir });
  await require('./engine-gl-stock.test.js')({ check, bundleTo, srcDir });
  await require('./engine-gl-books.test.js')({ check, bundleTo, srcDir });
  await require('./engine-bank.test.js')({ check, bundleTo, srcDir });
  await require('./engine-bank-accounts.test.js')({ check, bundleTo, srcDir });
  await require('./engine-bank-accounts-statements.test.js')({ check, bundleTo, srcDir });
  await require('./engine-bank-accounts-transfer.test.js')({ check, bundleTo, srcDir });
  await require('./engine-refund-account.test.js')({ check, bundleTo, srcDir });
  await require('./engine-jobs.test.js')({ check, bundleTo, srcDir });
  await require('./engine-job-money.test.js')({ check, bundleTo, srcDir });
  await require('./engine-job-stock.test.js')({ check, bundleTo, srcDir });
  await require('./engine-item-card.test.js')({ check, bundleTo, srcDir });
  await require('./engine-measures.test.js')({ check, bundleTo, srcDir });
  await require('./engine-setup.test.js')({ check, bundleTo, srcDir });
  await require('./engine-opening.test.js')({ check, bundleTo, srcDir });
  await require('./engine-glossary.test.js')({ check, bundleTo, srcDir });
  await require('./engine-tryit.test.js')({ check, bundleTo, srcDir });
  await require('./engine-journey.test.js')({ check, bundleTo, srcDir });
  await require('./engine-import.test.js')({ check, bundleTo, srcDir });
  await require('./engine-worker-rate.test.js')({ check, bundleTo, srcDir });
  await require('./engine-print.test.js')({ check, bundleTo, srcDir });
  await require('./engine-brand.test.js')({ check, bundleTo, srcDir });
  await require('./engine-memory.test.js')({ check, bundleTo, srcDir });
  await require('./engine-reminders.test.js')({ check, bundleTo, srcDir });
  await require('./engine-calendar.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-reminders.test.js')({ check, bundleTo, srcDir });
  await require('./logo-prep.test.js')({ check, bundleTo, srcDir });
  await require('./logo-fit.test.js')({ check, bundleTo, srcDir });
  await require('./engine-job-done.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-jobs.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-pack.test.js')({ check, bundleTo, srcDir });
  await require('./engine-whatsapp.test.js')({ check, bundleTo, srcDir });
  await require('./engine-email.test.js')({ check, bundleTo, srcDir });
  await require('./engine-edits.test.js')({ check, bundleTo, srcDir });
  await require('./engine-history.test.js')({ check, bundleTo, srcDir });
  await require('./engine-attention.test.js')({ check, bundleTo, srcDir });
  await require('./engine-invoice-due.test.js')({ check, bundleTo, srcDir });
  await require('./engine-payment-terms.test.js')({ check, bundleTo, srcDir });
  await require('./engine-bank-match.test.js')({ check, bundleTo, srcDir });
  await require('./engine-bank-reports.test.js')({ check, bundleTo, srcDir });
  await require('./engine-years.test.js')({ check, bundleTo, srcDir });
  await require('./engine-year-close.test.js')({ check, bundleTo, srcDir });
  await require('./engine-cash-indirect.test.js')({ check, bundleTo, srcDir });
  await require('./engine-invoices-find.test.js')({ check, bundleTo, srcDir });
  await require('./engine-form-payloads.test.js')({ check, bundleTo, srcDir });
  await require('./engine-gl-reports.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-books.test.js')({ check, bundleTo, srcDir });
  await require('./engine-isolation.test.js')({ check, bundleTo, srcDir });
  await require('./engine-ownership.test.js')({ check, bundleTo, srcDir });
  await require('./staging-identity.test.js')({ check, bundleTo, srcDir });
  await require('./backup-manifest.test.js')({ check, bundleTo, srcDir });
  await require('./restore-proof.test.js')({ check, bundleTo, srcDir });
  await require('./breakage-runner.test.js')({ check, bundleTo, srcDir });
  await require('./object-binding.test.js')({ check, bundleTo, srcDir });
  await require('./engine-boundary.test.js')({ check, bundleTo, srcDir });
  await require('./engine-mode-read.test.js')({ check, bundleTo, srcDir });
  await require('./engine-capture-voice.test.js')({ check, bundleTo, srcDir });
  await require('./engine-capture-inbox.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-procurement.test.js')({ check, bundleTo, srcDir });
  await require('./capability-engine-gaps.test.js')({ check, bundleTo, srcDir });
  await require('./engine-capture-image.test.js')({ check, bundleTo, srcDir });
  await require('./engine-capture-receipt.test.js')({ check, bundleTo, srcDir });
  await require('./engine-capture-bill.test.js')({ check, bundleTo, srcDir });
  await require('./engine-capture-bill-order.test.js')({ check, bundleTo, srcDir });
  await require('./engine-operations.test.js')({ check, bundleTo, srcDir });
  await require('./engine-restore.test.js')({ check, bundleTo, srcDir });
  await require('./engine-fit.test.js')({ check, bundleTo, srcDir });
  await require('./engine-fit-domains.test.js')({ check, bundleTo, srcDir });
  await require('./slice-mokoena.test.js')({ check, bundleTo, srcDir });
  await require('./capability-parties.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quotations.test.js')({ check, bundleTo, srcDir });
  await require('./capability-credit-notes.test.js')({ check, bundleTo, srcDir });
  await require('./capability-tax-documents.test.js')({ check, bundleTo, srcDir });
  await require('./capability-credit-actions.test.js')({ check, bundleTo, srcDir });
  await require('./capability-credit-undo-vat.test.js')({ check, bundleTo, srcDir });
  await require('./capability-expenses.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-stack.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-scope.test.js')({ check, bundleTo, srcDir });
  await require('./engine-converse.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-sell.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-memory.test.js')({ check, bundleTo, srcDir });
  await require('./engine-speech-safety.test.js')({ check, bundleTo, srcDir });
  await require('./engine-inbox.test.js')({ check, bundleTo, srcDir });
  await require('./engine-leads.test.js')({ check, bundleTo, srcDir });
  await require('./engine-cases.test.js')({ check, bundleTo, srcDir });
  await require('./engine-assets.test.js')({ check, bundleTo, srcDir });
  await require('./engine-capacity.test.js')({ check, bundleTo, srcDir });
  await require('./engine-pack.test.js')({ check, bundleTo, srcDir });
  await require('./engine-overview.test.js')({ check, bundleTo, srcDir });
  await require('./engine-customer-sales.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret-stock.test.js')({ check, bundleTo, srcDir });
  await require('./engine-mcp.test.js')({ check, bundleTo, srcDir });
  await require('./engine-restore-stack.test.js')({ check, bundleTo, srcDir });
  await require('./capability-purchase-orders.test.js')({ check, bundleTo, srcDir });
  await require('./capability-supplier-invoices.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-ledger.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-control.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-count-plan.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-units.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-units-purchasing.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-units-sales.test.js')({ check, bundleTo, srcDir });
  await require('./capability-supplier-prices.test.js')({ check, bundleTo, srcDir });
  await require('./capability-supplier-prices-ordering.test.js')({ check, bundleTo, srcDir });
  await require('./capability-supplier-prices-delivery.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-cost.test.js')({ check, bundleTo, srcDir });
  await require('./capability-product-systems.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-scenarios.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-margin.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-reprice.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-orb.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-link.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-procurement.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-sales.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-valuation.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-landed.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-kits.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-lots.test.js')({ check, bundleTo, srcDir });
  await require('./capability-stock-serials.test.js')({ check, bundleTo, srcDir });
  await require('./capability-contact-card.test.js')({ check, bundleTo, srcDir });
  await require('./capability-spoken-quote.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-draft.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-reopen.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-options.test.js')({ check, bundleTo, srcDir });
  await require('./capability-quote-said.test.js')({ check, bundleTo, srcDir });
  await require('./engine-sent-links.test.js')({ check, bundleTo, srcDir });
  await require('./engine-made-with.test.js')({ check, bundleTo, srcDir });
  await require('./capability-after-yes.test.js')({ check, bundleTo, srcDir });
  await require('./engine-quote-path.test.js')({ check, bundleTo, srcDir });
  await require('./engine-jobs-now.test.js')({ check, bundleTo, srcDir });
  await require('./engine-weather.test.js')({ check, bundleTo, srcDir });
  await require('./engine-jobs-week.test.js')({ check, bundleTo, srcDir });
  await require('./engine-sign-off.test.js')({ check, bundleTo, srcDir });
  await require('./engine-marketing.test.js')({ check, bundleTo, srcDir });
  await require('./capability-order-from-quote.test.js')({ check, bundleTo, srcDir });
  await require('./capability-paying.test.js')({ check, bundleTo, srcDir });
  await require('./engine-job-days.test.js')({ check, bundleTo, srcDir });
  await require('./engine-jobs-by-voice.test.js')({ check, bundleTo, srcDir });
  await require('./engine-briefing.test.js')({ check, bundleTo, srcDir });
  await require('./engine-lessons.test.js')({ check, bundleTo, srcDir });
  await require('./engine-path-by-voice.test.js')({ check, bundleTo, srcDir });
  await require('./engine-insight.test.js')({ check, bundleTo, srcDir });
  await require('./engine-same-sort.test.js')({ check, bundleTo, srcDir });
  await require('./engine-findings.test.js')({ check, bundleTo, srcDir });
  await require('./engine-on-the-map.test.js')({ check, bundleTo, srcDir });
  await require('./engine-stock-line.test.js')({ check, bundleTo, srcDir });
  await require('./engine-sale-stock.test.js')({ check, bundleTo, srcDir });
  await require('./engine-job-day.test.js')({ check, bundleTo, srcDir });
  await require('./engine-snag-needs.test.js')({ check, bundleTo, srcDir });
  await require('./engine-job-photos.test.js')({ check, bundleTo, srcDir });
  await require('./engine-which-one.test.js')({ check, bundleTo, srcDir });
  await require('./capability-price-list.test.js')({ check, bundleTo, srcDir });
  await require('./capability-held-cards.test.js')({ check, bundleTo, srcDir });
  await require('./capability-held-edit.test.js')({ check, bundleTo, srcDir });
  await require('./capability-deliveries.test.js')({ check, bundleTo, srcDir });
  await require('./engine-finder.test.js')({ check, bundleTo, srcDir });
  await require('./engine-ask.test.js')({ check, bundleTo, srcDir });
  await require('./engine-card.test.js')({ check, bundleTo, srcDir });
  await require('./front-door-links.test.js')({ check, bundleTo, srcDir });
  await require('./push.test.js')({ check, bundleTo, srcDir });
  await require('./engine-once.test.js')({ check, bundleTo, srcDir });
  await require('./engine-shelf.test.js')({ check, bundleTo, srcDir });
  await require('./sent-once.test.js')({ check, bundleTo, srcDir });
  await require('./engine-moments.test.js')({ check, bundleTo, srcDir });
  await require('./engine-page.test.js')({ check, bundleTo, srcDir });
  await require('./capability-papers.test.js')({ check, bundleTo, srcDir });
  await require('./capability-paper-pages.test.js')({ check, bundleTo, srcDir });
  await require('./capability-paper-jobs.test.js')({ check, bundleTo, srcDir });
  await require('./engine-admin.test.js')({ check, bundleTo, srcDir });
  await require('./engine-start.test.js')({ check, bundleTo, srcDir });
  await require('./app-structure.test.js')({ check, bundleTo, srcDir });
  await require('./engine-interpret.test.js')({ check, bundleTo, srcDir });
  await require('./model-routes.test.js')({ check, bundleTo, srcDir });
  await require('./extract-probe.test.js')({ check, bundleTo, srcDir });
  await require('./model-run-judge.test.js')({ check, bundleTo, srcDir });
  await require('./restore-added-column.test.js')({ check, bundleTo, srcDir });

  // Capability contract proof (branch claim/proof-1): what a declared capability contract must enforce, and that the old declarations cannot get round it.
  await require('./capability-contract.test.js')({ check, bundleTo, srcDir });

  // And the refusal wording that people actually see is unchanged.
  check(/payments, invoices, quotations, or supplier transactions/.test(intentCreationRefusal('payment', RC.installer) || ''), 'money refusal wording changed');
  check(/Managing leads isn't available/.test(intentCreationRefusal('lose_lead', RC.accountant) || ''), 'leads refusal wording changed');

  // Race windows: every read, outside call and write recorded across the cases above is examined (it must run AFTER them).
  require('./race-windows.test.js')({ check });

  console.log(`\n${total - fails}/${total} decisions correct` + (fails ? `  —  ${fails} WRONG` : '  —  all correct'));
  process.exit(fails ? 1 : 0);
})();
