// A SENTENCE ASKED FROM A PAGE (docs/decisions/orb-conversational-bi.md, decisions 5 and 6): POST /engine/interpret takes an optional scope {kind, id}. The page is a HINT, never a fence: an entry that works from a page
// (speech.ts `scope`) takes its record from the page, never from the model; a sentence asked from nowhere still gets every read that needs no page; a page of the wrong kind or no page gets an honest "open the invoice or the job" answer. The model is SCRIPTED here.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine interpret scope', async ({ check }) => {
  const ENV_A = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const SCRIPT = [
    { match: /ZQ-MARGIN/, reply: call('reports.margin', {}) },
    { match: /ZQ-SNEAKY/, reply: call('reports.margin', { documentId: 2 }) },
    { match: /ZQ-PRICE/, reply: call('reports.price_change', {}) },
  ];
  const ask = (text, scope, role) => kit.route({ env: ENV_A, ai: SCRIPT, before: [SEED], method: 'POST', path: '/engine/interpret', role: role || 'owner', body: scope === undefined ? { text } : { text, scope } });
  const body = (r) => (r.result && r.result.body) || {};
  const status = (r) => r.result && r.result.status;
  const added = (r) => Object.keys(r.writes || {}).filter((t) => ((r.writes[t] || {}).added || []).length > 0).sort();

  let r = await ask('ZQ-MARGIN', { kind: 'invoice', id: 1 });
  check(status(r) === 200 && body(r).status === 'ok' && body(r).understood.capability === 'reports.margin' && body(r).understood.interpreter === 'model', 'from an invoice page, "the margin on this" runs the margin read: ' + JSON.stringify(body(r)).slice(0, 200));
  check(body(r).result && body(r).result.reason === 'not_tied_to_a_job', 'it is read for THAT invoice (the sample invoice is tied to no job), so the page number reached the document parameter');
  check(added(r).every((t) => ['captures', 'eng_interpretation', 'eng_observation'].includes(t)), 'asking records no business fact: ' + added(r).join(','));
  r = await ask('ZQ-MARGIN', { kind: 'job', id: 1 });
  check(body(r).result && body(r).result.reason === 'no_such_job', 'from a job page the same sentence reaches the JOB parameter instead');

  r = await ask('ZQ-SNEAKY', { kind: 'invoice', id: 1 });
  check(status(r) !== 200 || body(r).status !== 'ok', 'a model that names a record of its own is not believed: arguments are refused (' + status(r) + ')');

  r = await ask('ZQ-MARGIN');
  check(status(r) === 409 && body(r).error === 'needs_page', 'with no page, a question that needs one is asked to open it: ' + JSON.stringify(body(r)).slice(0, 160));
  r = await ask('ZQ-MARGIN', { kind: 'customer', id: 1 });
  check(status(r) === 409 && body(r).error === 'needs_page', 'from a customer page it is not about an invoice or job either');

  r = await ask('ZQ-PRICE');
  check(status(r) === 200 && body(r).understood && body(r).understood.capability === 'reports.price_change', 'a read that needs no page works from anywhere');
  r = await ask('ZQ-PRICE', { kind: 'invoice', id: 1 });
  check(status(r) === 200 && body(r).understood && body(r).understood.capability === 'reports.price_change', 'and from a page too: the page is a hint, never a fence');

  for (const bad of [{ kind: 'wizard', id: 1 }, { kind: 'invoice', id: 0 }, { kind: 'invoice', id: 1.5 }, { kind: 'invoice' }, 'invoice']) {
    r = await ask('ZQ-MARGIN', bad);
    check(status(r) === 422, 'a malformed scope is refused: ' + JSON.stringify(bad) + ' ' + status(r));
  }
});

if (require.main === module) kit.standalone(module.exports);
