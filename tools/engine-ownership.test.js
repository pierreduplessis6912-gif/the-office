// Engine OWNERSHIP BOUNDARY, Task 3 (branch engine-phase1). A STATIC test: it reads the source (with TypeScript's own parser, so comments never count) and pins who may touch what.
// WHAT THIS PROVES: an ARCHITECTURAL boundary in the source as it stands. WHAT IT DOES NOT PROVE: runtime isolation (tools/engine-isolation.test.js is the executable proof), and it CANNOT see SQL built at run time, access reached
// indirectly through a function the engine calls (the two legacy modules it may import are pinned by name below, but their own behaviour is not analysed here), or what backup, restore and migration do, which treat every table generically
// and name none. Static inspection is a tripwire for coupling, not a security boundary.
// THE RULES, each independent and each with an allowlist that is INTENTIONAL: a new engine dependency or a new legacy-to-engine coupling FAILS here until a person adds it, with a reason, in this file.
//   R1  engine SQL names only engine tables (the 13 migration 0004 creates) plus ONE infrastructure table, captures, in named files; never a legacy domain table.
//   R2  engine code references only the environment fields it needs, per file; no shared binding (SHARED_DB, the notes, vault, memory index, backups, AI, the object namespace, ...).
//   R3  engine code imports from outside its folder only ../types, ../atomic and ../capability-contract, and from those only the names pinned here; no package, no other module.
//   R4  outside the engine, only capability-contract.ts names an eng_ table (the operation.executed event); the generated schema steps are the other, excluded as generated.
//   R5  every legacy file that imports the engine, and exactly what it imports, is pinned (the integration points).
//   R6  who WRITES each engine table is pinned: fact tables are INSERT-ONLY everywhere in the source (no UPDATE, no DELETE), written only by engine/facts.ts, plus the ONE operation.executed insert in capability-contract.ts.
// The tests that prove these checks can fail are in tools/engine-breakage.js (add a shared binding, a legacy table, a stray write, an unpinned import: each must fail the rule that owns it).
const fs = require('fs'), path = require('path');
const kit = require('./engine-kit.js');
const ts = require(require.resolve('typescript', { paths: [kit.workerDir, path.join(kit.workerDir, 'node_modules')] }));

module.exports = kit.guard('engine ownership', async ({ check }) => {
  const SRC = path.join(kit.workerDir, 'src');
  const listTs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listTs(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));
  const rel = (p) => path.relative(SRC, p).split(path.sep).join('/');
  const GENERATED = new Set(['schema-steps.ts', 'baseline-sql.ts']);   // built from the migration files, not written by hand
  const facts = {};   // file -> { strings, identifiers, imports: { module: [names] } }
  for (const file of listTs(SRC)) {
    const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const f = { strings: [], identifiers: new Set(), imports: {}, dynamic: 0 };
    const visit = (n) => {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) f.strings.push(n.text);
      if (ts.isRegularExpressionLiteral(n)) f.strings.push(n.text);   // a regex that names an eng_ table is a coupling as much as a string is
      if (ts.isIdentifier(n)) f.identifiers.add(n.text);
      if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
        const mod = n.moduleSpecifier.text, names = (f.imports[mod] = f.imports[mod] || []);
        const clause = ts.isImportDeclaration(n) ? n.importClause : n.exportClause;
        if (!clause) names.push('(side effect)');
        else {
          if (clause.name) names.push('default');
          const bindings = clause.namedBindings || (ts.isNamedExports && ts.isNamedExports(clause) ? clause : null);
          if (bindings && ts.isNamespaceImport(bindings)) names.push('*');
          else if (bindings && bindings.elements) for (const el of bindings.elements) names.push((el.propertyName || el.name).text);
        }
      }
      if (ts.isCallExpression(n) && ((n.expression.kind === ts.SyntaxKind.ImportKeyword) || (ts.isIdentifier(n.expression) && n.expression.text === 'require'))) f.dynamic++;
      ts.forEachChild(n, visit);
    };
    visit(sf);
    facts[rel(file)] = f;
  }
  const engineFiles = Object.keys(facts).filter((k) => k.startsWith('engine/'));
  const nonEngine = Object.keys(facts).filter((k) => !k.startsWith('engine/') && !GENERATED.has(k));
  const mig = ['0004_engine_foundation.sql', '0005_engine_stock.sql', '0006_engine_ledger.sql', '0007_engine_bank.sql', '0008_engine_bank_match.sql', '0009_engine_bank_accounts.sql', '0010_engine_jobs.sql', '0011_engine_job_links.sql', '0012_engine_memory.sql', '0013_engine_inbox.sql', '0014_engine_leads.sql', '0015_engine_cases.sql', '0016_engine_assets.sql', '0017_engine_timeoff.sql', '0018_engine_message_source.sql', '0019_engine_reminders.sql'].map((f) => fs.readFileSync(path.join(kit.workerDir, 'migrations', f), 'utf8')).join('\n');   // 0005 (stock) added 2026-11-11 with Pierre's waiver of the restore-drill gate for additive engine tables
  const ENGINE_TABLES = new Set([...mig.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(eng_[a-z_]+)/g)].map((m) => m[1]));
  check(engineFiles.length >= 14 && ENGINE_TABLES.size === 35, `FIXTURE: ${engineFiles.length} engine files scanned, ${nonEngine.length} other source files, migrations 0004 to 0019 create ${ENGINE_TABLES.size} tables`);
  const FACT = new Set(['eng_reminder', 'eng_timeoff', 'eng_asset', 'eng_case', 'eng_lead', 'eng_event', 'eng_party', 'eng_party_role', 'eng_document', 'eng_document_line', 'eng_document_number', 'eng_money_movement', 'eng_allocation', 'eng_reversal', 'eng_interpretation', 'eng_item', 'eng_location', 'eng_stock_move', 'eng_account', 'eng_account_role', 'eng_journal_entry', 'eng_journal_line', 'eng_bank_statement', 'eng_bank_line', 'eng_bank_match', 'eng_bank_account', 'eng_job', 'eng_job_link', 'eng_memory', 'eng_memory_term', 'eng_message', 'eng_message_match']);
  const MUTABLE = new Set(['eng_config', 'eng_draft', 'eng_observation']);
  check([...FACT, ...MUTABLE].length === 35 && [...FACT, ...MUTABLE].every((t) => ENGINE_TABLES.has(t)), 'FIXTURE: the thirty-two fact tables and three mutable tables named here are exactly the thirty-five the migrations create');
  const canon = (o) => JSON.stringify(o, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
  const sqlTables = (strings) => { const out = new Set(); for (const s of strings) for (const m of s.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE|REFERENCES)\s+([a-z_][a-z0-9_]*)/g)) out.add(m[1]); return out; };

  // ---- R1: engine SQL names only engine tables, plus captures in named files ------------------------------------------------------------------------------------------------------------------------------------------
  const INFRA = { captures: ['engine/admin.ts', 'engine/availability.ts', 'engine/deliveries.ts', 'engine/quote-photos.ts'] };   // quote-photos.ts (reviewed 2026-12-27) only READS whether a photo was kept to be shown. // deliveries.ts (reviewed 2026-12-22, 2026-12-23) only READS whether a kept photo was kept for a delivery or as a paper
  //   // the engine records the capture of a request and links an observation to it; only these may name it
  const r1bad = [];
  for (const file of engineFiles) for (const t of sqlTables(facts[file].strings)) { if (ENGINE_TABLES.has(t)) continue; if (INFRA[t] && INFRA[t].includes(file)) continue; if (['json_each', 'json_extract'].includes(t)) continue; r1bad.push(`${file}: ${t}`); }
  const r1stale = Object.entries(INFRA).flatMap(([t, fs_]) => fs_.filter((file) => !sqlTables(facts[file] ? facts[file].strings : []).has(t)).map((file) => `${file} no longer names ${t}`));
  check(r1stale.length === 0, `R1: every allowance is still needed (an allowlist entry that no file uses would silently widen the rule)${r1stale.length ? ' [STALE: ' + r1stale.join('; ') + ']' : ''}`);
  check(r1bad.length === 0, `R1: engine SQL names only engine tables, plus captures where allowed; never a legacy domain table${r1bad.length ? ' [VIOLATIONS: ' + r1bad.join('; ') + ']' : ''}`);

  // ---- R7: no compound SELECT in the engine's SQL --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  // Found 2026-11-09 on the real staging-two object: every member read of a customer answered "too many terms in compound SELECT", because the engine's version query chained NINE selects with UNION ALL and a real Durable Object's SQLite allows only a few terms in one compound SELECT
  // (the harness's SQLite allows 500, so no test could see it). The engine's SQL therefore uses no compound SELECT at all: where several values are needed, each is its own small query.
  const r7bad = engineFiles.filter((file) => facts[file].strings.some((str) => /\bUNION\b/.test(str)));
  check(r7bad.length === 0, `R7: the engine's SQL contains no compound SELECT (UNION), because a real Durable Object's SQLite allows only a few terms${r7bad.length ? ' [VIOLATIONS: ' + r7bad.join('; ') + ']' : ''}`);

  // ---- R2: environment fields, per file -----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const typesSf = ts.createSourceFile('types.ts', fs.readFileSync(path.join(SRC, 'types.ts'), 'utf8'), ts.ScriptTarget.Latest, true);
  let ENV_FIELDS = []; typesSf.forEachChild((n) => { if (ts.isInterfaceDeclaration(n) && n.name.text === 'Env') ENV_FIELDS = n.members.map((m) => m.name && m.name.text).filter(Boolean); });
  const ENV_SEEN = [...ENV_FIELDS, 'CAPABILITY_CONFIG'];   // CAPABILITY_CONFIG is read through a cast type in availability.ts, not declared in Env
  // __atomic is the transaction helper's boolean re-entry flag (atomic.ts: a wrapped function re-enters itself inside a transaction and checks it); it carries no data and is no binding. Inside that transaction atomic.ts also THROWS if code touches
  // AI, MEMORY, CUSTOMER_NOTES, OFFICE_VAULT, BACKUPS or SHARED_DB (atomic.ts:14), a runtime reinforcement of this rule for every engine write that runs atomically.
  // interpret.ts reaches a model ONLY through the router (model-routes.ts), so it reads no environment field itself: not AI, not the Moonshot key.
  const R2_ALLOWED = { 'engine/admin.ts': ['OFFICE_DB', 'BUSINESS_ID', 'ENGINE_REHEARSAL'], 'engine/availability.ts': ['BUSINESS_ID', 'CAPABILITY_CONFIG'], 'engine/facts.ts': ['__atomic'], 'engine/drafts.ts': ['__atomic'], 'engine/won.ts': ['__atomic'], 'engine/quote-order.ts': ['__atomic'], 'engine/interpret.ts': [], 'engine/routes.ts': ['ENGINE_REHEARSAL'], 'engine/whatsapp.ts': ['WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'], 'engine/sms.ts': ['SMS_AUTH_TOKEN', 'SMS_NUMBER', 'SMS_WEBHOOK_URL'], 'engine/email.ts': ['EMAIL_INBOX_ADDRESS', 'EMAIL_ALLOWED_SENDERS'] };   // routes.ts reads ENGINE_REHEARSAL only to say WHAT FAILED on a rehearsal (staging) deployment, never in production (2026-11-09)   // interpret.ts is the ONE engine file that may use the model binding (a model as one more interpreter, approved 2026-11-09): it passes the model a catalogue and a sentence and nothing else, and it never runs inside a transaction (atomic.ts would throw)
   // everything else: OFFICE_DB only (the business's OWN database)
  const r2bad = [];
  for (const file of engineFiles) {
    const used = ENV_SEEN.filter((n) => facts[file].identifiers.has(n)), allowed = new Set(['OFFICE_DB', ...(R2_ALLOWED[file] || [])]);
    for (const n of used) if (!allowed.has(n)) r2bad.push(`${file}: ${n}`);
  }
  check(ENV_FIELDS.length >= 40 && ENV_FIELDS.includes('SHARED_DB') && r2bad.length === 0, `R2: no engine file references any environment field outside its allowance (${ENV_FIELDS.length} fields exist, including SHARED_DB, the notes, vault, memory index, backups, AI and the object namespace)${r2bad.length ? ' [VIOLATIONS: ' + r2bad.join('; ') + ']' : ''}`);

  // ---- R3: imports leaving the engine ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const R3_ALLOWED = { '../types': null, '../atomic': null, '../capability-contract': null, '../model-routes': null, '../still-waiting': null };   // ../still-waiting (2026-12-28): whether a held action still waits; it imports only ../types   // ../model-routes (2026-11-27): the ONE door to a model; it imports only ../types, and only the interpreter may use it (pinned below)   // null = names are pinned below
  const r3bad = [], outside = {};
  for (const file of engineFiles) {
    if (facts[file].dynamic) r3bad.push(`${file}: dynamic import or require`);
    for (const [mod, names] of Object.entries(facts[file].imports)) {
      if (mod.startsWith('./')) continue;
      if (!(mod in R3_ALLOWED)) { r3bad.push(`${file}: ${mod}`); continue; }
      (outside[mod] = outside[mod] || new Set()); for (const n of names) outside[mod].add(n);
    }
  }
  check(r3bad.length === 0, `R3: engine files import from outside the engine only ../types, ../atomic, ../capability-contract, ../still-waiting and ../model-routes, never a package or any other module${r3bad.length ? ' [VIOLATIONS: ' + r3bad.join('; ') + ']' : ''}`);
  const PINNED_OUT = { '../atomic': ['atomically'], '../capability-contract': ['CapabilityContract', 'CapabilityRequest', 'CapabilityResult', 'ConfirmedAction'], '../model-routes': ['chat'], '../types': ['Env'], '../still-waiting': ['declinedJustBefore', 'heldAction', 'stillWaiting'] };
  const got = Object.fromEntries(Object.entries(outside).map(([m, s]) => [m, [...s].sort()]));
  check(JSON.stringify(Object.keys(got).sort()) === JSON.stringify(Object.keys(PINNED_OUT).sort()), `R3: the legacy modules the engine depends on are exactly ${Object.keys(PINNED_OUT).join(', ')} [seen: ${JSON.stringify(got)}]`);

  // ---- R4: outside the engine, only capability-contract.ts names an eng_ table ----------------------------------------------------------------------------------------------------------------------------------------
  const r4 = {}; for (const file of nonEngine) { const n = facts[file].strings.filter((s) => /\beng_[a-z_]+/.test(s)).length; if (n) r4[file] = n; }
  check(JSON.stringify(r4) === JSON.stringify({ 'capability-contract.ts': 2 }), `R4: outside the engine folder only capability-contract.ts names an eng_ table, twice (the operation.executed insert and the matching UNIQUE-violation message); no backup, auth, finance or route file does [seen: ${JSON.stringify(r4)}]`);

  // ---- R5: the integration points, pinned ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  // REVIEWED 2026-11-30 (engine-print.ts also makes, opens and stops the customer's long-lived link: names from print-door only; signing stays outside the engine). // REVIEWED 2026-11-30 (print-render now also takes the PrintBrand type, the business's stationery: still only a neutral type). REVIEWED 2026-11-29: a printed page. The engine only makes a neutral page (engine/print.ts, engine/print-door.ts: no package, no auth); engine-print.ts signs the link and answers, print-render.ts draws the PDF with pdf-lib. Both are outside the engine on purpose
  // (R3 keeps every package and ../auth out of it), and each names only the pure engine functions listed here.
  // REVIEWED 2026-12-22 (docs/decisions/approval-cards.md, section 7): the shared edit route hands an engine action to editHeld, and the confirm route compares the reading the person saw (seenMark). The waiting row itself is still only written outside the engine (replaceHeld in capability-contract.ts).
  // REVIEWED 2026-12-23 (docs/decisions/papers.md): the paper door (engine-paper.ts, with paper-pdf.ts for PDFs) has a paper read (readPaper), makes its first card (firstPaper), adds pages to one that waits (editHeld) or was approved (planPages, addPaperPages: a direct act that changes no figure) and takes a message's file (invokeRead); the card itself goes through the ordinary door. engine-capture.ts asks who may open a paper's photo (mayOpenPaper).
  // REVIEWED 2026-12-26 (docs/decisions/price-list-load.md): the price list door (engine-list.ts, with list-file.ts that opens the file) reads a supplier's list and answers with what stands in it; it writes nothing and keeps nothing.
  // REVIEWED 2026-11-10 (docs/decisions/engine-mcp.md): the outside-assistant door for an engine business is one engine file (mcp-engine.ts), reached through one name (engineMcpTools)
  // REVIEWED 2026-12-27 (push.ts: who may be told, and the words of a customer's yes; names only, nothing written).
  // REVIEWED 2026-12-30 (docs/decisions/job-photos.md, on-the-map.md): engine-capture.ts asks whether a kept photo belongs to a job (isJobPhoto); the street search (map-suggest.ts) checks a spot, and index.ts tells it roughly where the business is (businessProfile). Reads only.
  // REVIEWED 2027-01-01 (the page of finished work: engine-work.ts opens it behind the customer's link, work-page.ts draws it, push.ts tells the owner; what may be said and seen is decided in engine/sign-off.ts).
  // REVIEWED 2027-01-01 (docs/decisions/marketing-page.md, section 6): index.ts lets a business on a rehearsal deployment take on what new code can do (keepUpToDate). It writes only the list of abilities, never on production.
  const R5 = { 'watch.ts': { './engine/permissions': ['permissionsFor'] }, 'engine-work.ts': { './engine/print': ['PrintModel'], './engine/sign-off': ['Said', 'owedWords', 'readSaid', 'seenPhotos', 'signOffOf', 'workBehind', 'workPage', 'workPhoto'], './engine/sign-off-door': ['sayWork'] }, 'work-page.ts': { './engine/sign-off': ['MOST_NAME', 'MOST_NOTE', 'MOST_PROBLEMS', 'WorkPage', 'whatToShow'] }, 'map-suggest.ts': { './engine/map-pin': ['mapPin'] }, 'engine-post.ts': { './engine/card': ['cardStatus'], './engine/deliveries': ['keptPhotoFile'], './engine/errors': ['EngineError'], './engine/jobs': ['jobOrThrow'], './engine/marketing': ['mayPost'], './engine/operations': ['Member', 'invokeRead'], './engine/parties': ['partyProfile'], './engine/permissions': ['permissionsFor'], './engine/post-ask': ['PostAsk', 'askFromPost', 'readAsk'], './engine/shares': ['looksLikePreview'], './engine/sign-off': ['seenPhotos', 'signOffOf', 'whatToShow'] }, 'push.ts': { './engine/post-ask': ['PostAsk', 'askNews'], './engine/permissions': ['EnginePermission', 'permissionsFor'], './engine/quote-door': ['saidYes'], './engine/pay-claims': ['paidNews'], './engine/sign-off': ['Said', 'workNews'] }, 'pay-page.ts': { './engine/pay-door': ['PayPage'] }, 'mcp.ts': { './engine/boundary': ['isEngineMode'], './engine/mcp-engine': ['engineMcpTools'] }, 'index.ts': { './engine/admin': ['keepUpToDate'], './engine/business': ['businessProfile'], './engine/boundary': ['actionModeRefusal', 'engineModeGate', 'isEngineMode'], './engine/routes': ['handleEngineRoute'], './engine/held-card': ['withCards'], './engine/held-edit': ['editHeld'], './engine/seen': ['CHANGED_SINCE', 'seenMark'], './engine/whatsapp': ['handleWhatsapp'], './engine/sms': ['handleSms'], './engine/email': ['handleEmail'] }, 'debug.ts': { './engine/admin': ['engineAdminRoute'] }, 'engine-capture.ts': { './engine/job-photos': ['isJobPhoto'], './engine/interpret': ['interpretSentence'], './engine/routes': ['interpretAnswer'], './engine/facts': ['addMessage', 'matchMessage'], './engine/errors': ['EngineError'], './engine/permissions': ['permissionsFor'], './engine/operations': ['invokeRead', 'Member'], './engine/papers': ['mayOpenPaper'], './engine/quote-photos': ['SHOW_PREFIX'] }, 'quote-page.ts': { './engine/quote-door': ['OfferOption', 'OfferPage'] }, 'engine-paper.ts': { './engine/capabilities': ['businessToday'], './engine/availability': ['withEngineAvailability'], './engine/held-edit': ['editHeld'], './engine/operations': ['Member', 'invokeRead'], './engine/paper-read': ['PaperPage', 'readPaper'], './engine/errors': ['EngineError'], './engine/facts': ['addPaperPages'], './engine/papers': ['MAX_PAGES', 'firstPaper', 'planPages'], './engine/permissions': ['permissionsFor'], './engine/seen': ['CHANGED_SINCE', 'seenMark'] }, 'paper-pdf.ts': { './engine/paper-read': ['PaperPage'] }, 'engine-list.ts': { './engine/operations': ['Member'], './engine/permissions': ['permissionsFor'], './engine/price-list': ['readPriceList'] }, 'list-file.ts': { './engine/import': ['parseCsv'], './engine/price-list': ['isHeading'] }, 'engine-brand.ts': { './engine/operations': ['Member', 'invokeRead', 'proposeCapabilityAs'] }, 'card-page.ts': { './engine/card': ['BusinessCard'] }, 'preview-picture.ts': { './engine/card': ['BusinessCard'], './engine/print': ['PrintModel'] }, 'map-place.ts': { './engine/map-pin': ['mapPin'], './engine/operations': ['Member'], './engine/permissions': ['permissionsFor'] }, 'engine-card.ts': { './engine/card': ['BusinessCard', 'CardPhoto', 'currentCard', 'publicCard'], './engine/card-read': ['readOwnCard'], './engine/permissions': ['permissionsFor'], './engine/operations': ['Member', 'invokeRead'] }, 'engine-print.ts': { './engine/sign-off': ['Said', 'workBehind'], './engine/operations': ['Member'], './engine/print': ['PrintModel'], './engine/print-door': ['PRINT_LINK_TTL_MS', 'openPrintLink', 'lookAtShare', 'makeShare', 'openShareLink', 'parsePrintAsk', 'printAsked', 'printLinkPath', 'revokeShares'], './engine/shares': ['looksLikePreview'], './engine/quote-door': ['chooseOption', 'offerPage', 'offerPhoto'], './engine/pay-door': ['maySayPaid', 'payPage', 'sayPaid'], './engine/pay-to': ['warningFor'] }, 'print-render.ts': { './engine/print': ['PrintBrand', 'PrintColumn', 'PrintModel', 'PrintTable'] }, 'capability-contract.ts': { './engine/errors': ['EngineError', 'EngineErrorCode'], './engine/permissions': ['EnginePermission', 'permissionsFor'], './engine/availability': ['observe', 'withEngineAvailability'], './engine/capabilities': ['ENGINE_CONTRACTS'] } };
  const r5 = {}; for (const file of nonEngine) { const m = {}; for (const [mod, names] of Object.entries(facts[file].imports)) if (/^\.\/engine(\/|$)/.test(mod)) m[mod] = [...new Set(names)].sort(); if (Object.keys(m).length) r5[file] = m; if (facts[file].dynamic && /engine/.test(JSON.stringify(facts[file].strings))) r5[file + ' (dynamic)'] = 1; }
  const want = Object.fromEntries(Object.entries(R5).map(([f, m]) => [f, Object.fromEntries(Object.entries(m).map(([k, v]) => [k, [...v].sort()]))]));
  check(canon(r5) === canon(want), `R5: exactly these legacy files import the engine, and exactly these names: a new coupling fails until reviewed [seen: ${JSON.stringify(r5).slice(0, 400)}]`);

  // ---- R6: who writes each engine table ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  const writers = {};
  for (const file of Object.keys(facts).filter((k) => !GENERATED.has(k))) for (const s of facts[file].strings) for (const m of s.matchAll(/\b(INSERT(?: OR [A-Z]+)? INTO|UPDATE|DELETE FROM)\s+(eng_[a-z_]+)/g)) { const verb = m[1].startsWith('INSERT') ? 'INSERT' : m[1] === 'UPDATE' ? 'UPDATE' : 'DELETE'; (writers[m[2]] = writers[m[2]] || new Set()).add(`${file} ${verb}`); }
  const W = Object.fromEntries(Object.entries(writers).map(([t, s]) => [t, [...s].sort()]));
  const EXPECT = {
    eng_event: ['capability-contract.ts INSERT', 'engine/facts.ts INSERT'],   // facts.ts for every fact; capability-contract.ts for the single operation.executed record
    eng_party: ['engine/facts.ts INSERT'], eng_party_role: ['engine/facts.ts INSERT'], eng_document: ['engine/facts.ts INSERT'], eng_document_line: ['engine/facts.ts INSERT'], eng_document_number: ['engine/facts.ts INSERT'],
    eng_money_movement: ['engine/facts.ts INSERT'], eng_allocation: ['engine/facts.ts INSERT'], eng_reversal: ['engine/facts.ts INSERT'], eng_interpretation: ['engine/facts.ts INSERT'],
    eng_item: ['engine/facts.ts INSERT'], eng_location: ['engine/facts.ts INSERT'], eng_stock_move: ['engine/facts.ts INSERT'],   // stock (0005): inserted only by the fact layer
    eng_memory: ['engine/facts.ts INSERT'], eng_reminder: ['engine/facts.ts INSERT'], eng_timeoff: ['engine/facts.ts INSERT'], eng_asset: ['engine/facts.ts INSERT'], eng_case: ['engine/facts.ts INSERT'], eng_lead: ['engine/facts.ts INSERT'], eng_message: ['engine/facts.ts INSERT'], eng_message_match: ['engine/facts.ts INSERT'], eng_memory_term: ['engine/facts.ts INSERT'], eng_account: ['engine/facts.ts INSERT'], eng_account_role: ['engine/facts.ts INSERT'], eng_journal_entry: ['engine/facts.ts INSERT'], eng_journal_line: ['engine/facts.ts INSERT'], eng_bank_statement: ['engine/facts.ts INSERT'], eng_bank_line: ['engine/facts.ts INSERT'], eng_bank_match: ['engine/facts.ts INSERT'], eng_bank_account: ['engine/facts.ts INSERT'], eng_job: ['engine/facts.ts INSERT'], eng_job_link: ['engine/facts.ts INSERT'],   // the general ledger (0006): inserted only by the fact layer
    eng_config: ['engine/admin.ts INSERT', 'engine/boundary.ts DELETE', 'engine/boundary.ts INSERT'], eng_draft: ['engine/drafts.ts INSERT', 'engine/drafts.ts UPDATE'], eng_observation: ['engine/admin.ts INSERT', 'engine/availability.ts INSERT'],
  };
  const factVerbs = Object.entries(W).filter(([t]) => FACT.has(t)).flatMap(([t, v]) => v.filter((x) => !x.endsWith(' INSERT')).map((x) => `${t}: ${x}`));
  check(factVerbs.length === 0, `R6: the thirteen FACT tables are INSERT-ONLY everywhere in the source: there is no UPDATE and no DELETE of any of them${factVerbs.length ? ' [VIOLATIONS: ' + factVerbs.join('; ') + ']' : ''}`);
  const factWriters = Object.entries(W).filter(([t]) => FACT.has(t)).flatMap(([t, v]) => v.map((x) => `${t}: ${x}`)).filter((x) => !x.includes('engine/facts.ts') && !x.startsWith('eng_event: capability-contract.ts'));
  check(factWriters.length === 0, `R6: fact rows are written only by engine/facts.ts, with the one exception of capability-contract.ts recording operation.executed in eng_event${factWriters.length ? ' [VIOLATIONS: ' + factWriters.join('; ') + ']' : ''}`);
  check(JSON.stringify(W.eng_interpretation) === JSON.stringify(['engine/facts.ts INSERT']), 'R6: eng_interpretation has exactly one writer, engine/facts.ts, and it only inserts (the door records what was understood from a capture)');
  check(canon(W) === canon(Object.fromEntries(Object.entries(EXPECT).map(([t, v]) => [t, [...v].sort()]))), `R6: the full map of who writes which engine table is exactly the pinned one, so a new writer anywhere fails until reviewed [seen: ${canon(W).slice(0, 700)}]`);
});

if (require.main === module) kit.standalone(module.exports);
