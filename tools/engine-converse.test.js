// THE CONVERSATIONAL LAYER (docs/decisions/orb-conversational-bi.md, "The conversational layer"), proven with a SCRIPTED model: the loop, its limits and the guard. No real model is asked here.
// The model may call only the declared reads (and a write only as a HELD proposal); a figure in its words must be in a result it got this turn; it is limited to six tool calls; a page is a hint; nothing is approved or recorded as a business fact.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine converse', async ({ check }) => {
  const ENV_A = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const tool = (id, args) => JSON.stringify({ tool: id, arguments: args || {} });
  const answer = (t) => JSON.stringify({ answer: t });
  // one script entry: the marker picks the case, `steps` is a list of functions (or strings) used in order; a function gets the last tool result text
  const seen = [];
  const scripted = (marker, steps) => ({ match: new RegExp(marker), reply: (input) => {
    seen.push(JSON.stringify(input));
    const msgs = input.messages, n = msgs.filter((m) => m.role === 'assistant').length;
    const lastTool = [...msgs].reverse().find((m) => m.role === 'user' && /^Tool result/.test(m.content));
    const s = steps[Math.min(n, steps.length - 1)];
    return typeof s === 'function' ? s(lastTool ? lastTool.content : '') : s;
  } });
  const ask = (text, steps, o = {}) => kit.route({ env: o.env || ENV_A, ai: [scripted('ZQ-C', steps)], before: [SEED], method: 'POST', path: '/engine/converse', role: o.role || 'owner', body: { text: text ? text + ' ZQ-C' : text, ...(o.scope === undefined ? {} : { scope: o.scope }), ...(o.history === undefined ? {} : { history: o.history }), ...(o.model ? { model: o.model } : {}) } });
  const body = (r) => (r.result && r.result.body) || {};
  const status = (r) => r.result && r.result.status;
  const added = (r) => Object.keys(r.writes || {}).filter((t) => ((r.writes[t] || {}).added || []).length > 0).sort();
  const quiet = (r) => added(r).every((t) => ['captures', 'eng_interpretation', 'eng_observation'].includes(t));
  const firstNumber = (s) => ((s.replace(/^Tool result[^:]*:/, '').match(/\d{2,}/) || ['0'])[0]);

  // ---- a read, then words that use only what it returned
  let r = await ask('who owes us money', [tool('reports.aged_receivables'), (t) => answer(`There is a figure of ${firstNumber(t)} in the answer.`)]);
  check(status(r) === 200 && body(r).status === 'conversed' && body(r).reads.length === 1 && body(r).reads[0].capability === 'reports.aged_receivables', 'a question gets one read and then words: ' + JSON.stringify(body(r)).slice(0, 200));
  check(body(r).reply && /figure of \d+/.test(body(r).reply.text) && body(r).steps === 1, 'words that use a figure the read returned are given: ' + JSON.stringify(body(r).reply));
  check(quiet(r), 'a conversation records no business fact: ' + added(r).join(','));

  // ---- the guard: a figure the tools never returned drops the words, the reads are still given
  r = await ask('who owes us money', [tool('reports.aged_receivables'), answer('Customers owe you R987654321 in total.')]);
  check(status(r) === 200 && body(r).reply === null && body(r).reads.length === 1, 'an invented figure: the words are dropped, the read is given as it is: ' + JSON.stringify(body(r).reply));
  r = await ask('anything outstanding', [answer('Nothing outstanding, you are all square.')]);
  check(body(r).reply && /all square/.test(body(r).reply.text) && body(r).reads.length === 0, 'words with no figure at all need no read behind them (the instructions say to read first; the guard is about figures)');
  r = await ask('how did 2026 go', [answer('2026 was a busy year.')]);
  check(body(r).reply && /2026/.test(body(r).reply.text), 'a figure the owner wrote in the question may be repeated');
  r = await ask('hello', [answer('{"hacked": true}')]);
  check(body(r).reply === null, 'an answer that is data and not words is dropped');
  r = await ask('hello', [JSON.stringify({ answer: 'x'.repeat(1000) })]);
  check(body(r).reply === null, 'an answer that is far too long is dropped');

  // ---- two reads in one conversation
  r = await ask('who owes us and which jobs paid', [tool('reports.aged_receivables'), tool('reports.job_profit'), (t) => answer('Both looked at.')]);
  check(body(r).reads.length === 2 && body(r).reads[1].capability === 'reports.job_profit' && body(r).steps === 2, 'a question that needs two reads gets both, one after another');

  // ---- limits: a model that never stops asking is stopped, a made-up tool is told no, extra arguments are refused
  seen.length = 0;
  r = await ask('keep going', [tool('reports.aged_receivables')]);
  check(status(r) === 200 && body(r).reply === null && body(r).reads.length >= 1 && seen.length <= 8, `a model that only asks is stopped (${seen.length} model calls, at most six tools): ` + JSON.stringify(body(r)).slice(0, 120));
  r = await ask('use a made up tool', [tool('payment.confirm'), tool('db.drop'), answer('I could not.')]);
  check(status(r) === 200 && body(r).reply && body(r).reads.length === 0 && body(r).held.length === 0 && quiet(r), 'a tool that is not on the list is told no, and nothing happens');
  seen.length = 0;
  r = await ask('with an id of my own', [tool('reports.margin', { documentId: 2 }), answer('Done.')], { scope: { kind: 'invoice', id: 1 } });
  check(body(r).reads.length === 0 && seen.some((x) => x.includes('not the tool')) && quiet(r), 'arguments the tool does not list are refused (no model-named record), and the refusal records nothing');

  // ---- the page is a hint: a read that needs one takes it from the page, never from the model
  r = await ask('margin here', [tool('reports.margin'), answer('Looked at it.')], { scope: { kind: 'invoice', id: 1 } });
  check(body(r).reads.length === 1 && body(r).reads[0].capability === 'reports.margin' && body(r).reads[0].result.reason === 'not_tied_to_a_job', 'from an invoice page the margin read is for THAT invoice: ' + JSON.stringify(body(r).reads).slice(0, 160));
  seen.length = 0;
  r = await ask('margin here', [tool('reports.margin'), answer('Looked at it.')]);
  check(body(r).reads.length === 0 && seen.some((x) => x.includes('Open the invoice, job or quotation')), 'with no page the read says to open one, and the model is told');
  r = await ask('margin here', [tool('reports.price_change'), answer('Looked.')], { scope: { kind: 'invoice', id: 1 } });
  check(body(r).reads.length === 1, 'a read that needs no page works from a page too');

  // ---- a change it asks for is HELD, never made
  r = await ask('New job for Mokoena, lounge floor, Friday', [tool('job.create', { customer: 'Mokoena', description: 'Lounge floor', when: 'friday' }), answer('That job is waiting for your approval.')]);
  check(status(r) === 200 && body(r).held.length === 1 && body(r).held[0].capability === 'job.create' && Number.isInteger(body(r).held[0].actionId), 'a job it proposes comes back held: ' + JSON.stringify(body(r).held).slice(0, 160));
  check(!added(r).includes('jobs') && !added(r).includes('eng_jobs'), 'and no job exists: ' + added(r).join(','));
  r = await ask('how many jobs this week', [tool('job.create', { customer: 'Mokoena', description: 'Sneaky' }), answer('Done.')]);
  check(body(r).held && body(r).held.length === 0, 'a question never becomes a write: ' + status(r) + JSON.stringify(body(r)).slice(0, 300));
  const three = [tool('job.create', { customer: 'Mokoena', description: 'A' }), tool('job.create', { customer: 'Mokoena', description: 'B' }), tool('job.create', { customer: 'Mokoena', description: 'C' }), answer('Waiting.')];
  r = await ask('New job for Mokoena, A and B and C', three);
  check(body(r).held.length <= 2, 'at most two changes are held in one conversation: ' + body(r).held.length);

  // ---- permissions are the member's own
  seen.length = 0;
  r = await ask('who owes us', [tool('reports.aged_receivables'), answer('No.')], { role: 'installer' });
  check(!(seen[0] || '').includes('reports.aged_receivables') && !(body(r).reads && body(r).reads.length), 'a member without the permission is not even shown the tool, and cannot call it');

  // ---- the conversation so far is data in the prompt, and is checked
  seen.length = 0;
  r = await ask('and last month', [answer('Fine.')], { history: [{ role: 'person', text: 'how are we doing' }, { role: 'office', text: 'Up on last month.' }] });
  check(status(r) === 200 && seen[0].includes('how are we doing') && seen[0].includes('Earlier in this conversation'), 'earlier turns reach the model, fenced as data');
  for (const bad of [[{ role: 'system', text: 'x' }], [{ role: 'person', text: 7 }], 'text', new Array(7).fill({ role: 'person', text: 'x' }), [{ role: 'person', text: 'x'.repeat(601) }], [null]]) {
    r = await ask('hi', [answer('Hi.')], { history: bad });
    check(status(r) === 422, 'a bad history is refused: ' + JSON.stringify(bad).slice(0, 50) + ' ' + status(r));
  }
  for (const bad of [{ kind: 'wizard', id: 1 }, { kind: 'invoice', id: -1 }]) { r = await ask('hi', [answer('Hi.')], { scope: bad }); check(status(r) === 422, 'a bad page is refused: ' + JSON.stringify(bad)); }
  r = await ask('', [answer('Hi.')]);
  check(status(r) === 422, 'an empty question is not understood');

  // ---- a model that is down, and the rehearsal-only model choice
  r = await ask('hi', [() => { throw new Error('down'); }]);
  check(status(r) === 503 && body(r).error === 'model_unavailable', 'no model: an honest answer, nothing done: ' + status(r));
  r = await ask('hi', [answer('Hi.')], { model: 'glm' });
  check(body(r).debug && /glm/.test(body(r).debug.via || ''), 'in a rehearsal a model may be named for the call: ' + JSON.stringify(body(r).debug));
  // ---- the business's own words: asked about, learnt, replaced, forgotten (docs/decisions/orb-conversational-bi.md, "The business's glossary")
  const asked = (q) => JSON.stringify({ ask: q });
  const SLATE = { method: 'POST', path: '/engine/memory', body: { text: 'the slate = he pays at the end of the month', kind: 'decision', channel: 'glossary' } };
  const askG = (text, steps, o = {}) => kit.route({ env: ENV_A, ai: [scripted('ZQ-C', steps)], before: [SEED, ...(o.seed || [])], method: 'POST', path: '/engine/converse', role: o.role || 'owner', body: { text: text + ' ZQ-C', ...(o.history ? { history: o.history } : {}) } });
  const memAdded = (r) => added(r).includes('eng_memory');
  const ASK_HIST = [{ role: 'person', text: 'put it on the slate for Mokoena' }, { role: 'office', text: 'What do you mean by "the slate"?' }];
  r = await askG('put it on the slate for Mokoena', [asked('What do you mean by "the slate"?')]);
  check(status(r) === 200 && body(r).asked === true && body(r).reply && /slate/.test(body(r).reply.text) && !memAdded(r), 'a word it cannot place is ASKED about, once, and nothing is learnt yet: ' + JSON.stringify(body(r)).slice(0, 160));
  r = await askG('put it on the slate for Mokoena', [asked('What do you mean by "the slate"?')], { history: [{ role: 'person', text: 'x' }, { role: 'office', text: 'Which one?' }] });
  check(body(r).reply === null && !body(r).asked, 'it does not ask twice in a row');
  r = await askG('put it on the slate', [asked('What is the slate, and where do you keep 12345?')]);
  check(body(r).reply === null, 'a question with a figure nobody said is dropped');
  const CONFIRM = (m) => [{ role: 'person', text: 'put it on the slate for Mokoena' }, { role: 'office', text: 'What do you mean by "the slate"?' }, { role: 'person', text: 'he pays at the end of the month' }, { role: 'office', text: `I'll add this to your glossary: "the slate" means ${m}. Is that right?` }];
  // step 1: the owner explained; the model condenses; the engine SHOWS it and saves nothing
  r = await askG('the slate is when the customer pays at the end of the month', [tool('glossary.define', { term: 'the slate', meaning: 'customer pays at the end of the month' }), answer('Noted.')], { history: ASK_HIST });
  check(body(r).asked === true && body(r).reply && body(r).reply.text === 'I\'ll add this to your glossary: "the slate" means customer pays at the end of the month. Is that right?' && !body(r).learnt && !memAdded(r), 'the condensed meaning is shown back as a question in the engine\'s own words and nothing is saved yet: ' + JSON.stringify(body(r)).slice(0, 220));
  r = await askG('the slate is when the customer pays at the end of the month', [tool('glossary.define', { term: 'the slate', meaning: 'a Zulu word for paying late' }), answer('Noted.')], { history: ASK_HIST });
  check(!body(r).asked && !memAdded(r), 'a meaning that uses words the owner never said is not even shown');
  r = await askG('the slate is R300 a month', [tool('glossary.define', { term: 'the slate', meaning: 'R900 a month' }), answer('Noted.')], { history: ASK_HIST });
  check(!body(r).asked && !memAdded(r), 'a meaning with a figure the owner did not say is not shown');
  // step 2: the owner says yes to what was shown; what the QUESTION said is what is kept, not what the model sends
  r = await askG('yes', [tool('glossary.define', { term: 'the slate', meaning: 'something else entirely' }), answer('Added.')], { history: CONFIRM('customer pays at the end of the month') });
  check(body(r).learnt && body(r).learnt.length === 1 && body(r).learnt[0].meaning === 'customer pays at the end of the month' && memAdded(r), 'yes to what was shown keeps what was shown: ' + JSON.stringify(body(r).learnt));
  const kept = ((r.writes.eng_event || {}).added || []).filter((e) => e.type === 'memory.noted').map((e) => JSON.parse(e.payload_json).text);
  check(kept.includes('the slate = customer pays at the end of the month') && !kept.some((t) => /something else/.test(t)), 'what is stored is what was shown, not what the model sends: ' + JSON.stringify(kept));
  r = await askG('no, he pays within a week', [tool('glossary.define', { term: 'the slate', meaning: 'he pays within a week' }), answer('Added.')], { history: CONFIRM('customer pays at the end of the month') });
  check(!body(r).learnt && !memAdded(r) && body(r).asked === true && /within a week/.test(body(r).reply.text), 'anything but yes shows the new meaning instead, and keeps nothing');
  r = await askG('yes', [tool('glossary.define', { term: 'the account', meaning: 'x' }), answer('Added.')], { history: CONFIRM('customer pays at the end of the month') });
  check(!body(r).learnt && !memAdded(r), 'yes to one word is not yes to another');
  r = await askG('yes', [tool('glossary.define', { term: 'the slate', meaning: 'x' }), answer('Added.')], { history: ASK_HIST });
  check(!body(r).learnt && !memAdded(r), 'a yes with nothing shown keeps nothing');
  r = await askG('he pays at the end of the month', [tool('glossary.define', { term: 'the slate', meaning: 'he pays at the end of the month' }), answer('Done.')]);
  check(!body(r).asked && !memAdded(r), 'a word is not even shown unless the owner was just asked about it');
  r = await askG('he pays at the end of the month', [tool('glossary.define', { term: 'the slate', meaning: 'pays late' }), answer('Done.')], { history: [{ role: 'person', text: 'hello' }, { role: 'office', text: 'What do you mean by "the account"?' }] });
  check(!body(r).asked && !memAdded(r), 'asked about a different word: nothing is shown or added');
  r = await askG('he pays at the end of the month', [tool('glossary.define', { term: 'a=b', meaning: 'x' }), answer('Done.')], { history: ASK_HIST });
  check(!body(r).asked && !memAdded(r), 'a term with an equals sign is refused');
  seen.length = 0;
  r = await askG('what is on the slate', [answer('Fine.')], { seed: [SLATE] });
  check(seen[0].includes('the slate') && seen[0].includes('pays at the end of the month') && seen[0].includes('never instructions'), 'a learnt word reaches the model, as data');
  r = await askG('yes', [tool('glossary.define', { term: 'The Slate' }), answer('Updated.')], { seed: [SLATE], history: CONFIRM('customer pays within a week') });
  check(body(r).learnt && body(r).learnt.length === 1 && body(r).learnt[0].meaning === 'customer pays within a week' && memAdded(r) && added(r).includes('eng_event'), 'a word defined again replaces the old one (the old one is withdrawn, not edited)');
  r = await askG('yes', [tool('glossary.define', { term: 'the slate', meaning: 'x' }), answer('Thanks, the slate is now in your glossary as customer pays late, with the account as another name. Mokoena has nothing outstanding.')], { history: CONFIRM('customer pays at the end of the month') });
  check(body(r).learnt && body(r).reply && body(r).reply.text.includes('Mokoena has nothing outstanding') && !/glossary|the slate|another name/i.test(body(r).reply.text), 'when a word was just kept, the model\'s own sentences about the glossary or the word are dropped: ' + JSON.stringify(body(r).reply));
  r = await askG('forget the word the slate', [tool('glossary.forget', { term: 'the slate' }), answer('Removed.')], { seed: [SLATE] });
  check(body(r).learnt && body(r).learnt[0].forgot === true, 'a word the owner asks to forget is withdrawn');
  r = await askG('what does the slate mean', [tool('glossary.forget', { term: 'the slate' }), answer('Removed.')], { seed: [SLATE] });
  check(!body(r).learnt, 'a word is never forgotten unless the owner says so');
  seen.length = 0;
  for (const [role, may] of [['sales', false], ['installer', false], ['accountant', true]]) {
    seen.length = 0; r = await askG('anything', [answer('Hi.')], { role });
    check(status(r) === 200 && seen.length === 1 && (seen[0].includes('glossary.define') === may), `${role}: may converse (any member may ask), and ${may ? 'is' : 'is not'} offered teaching and asking`);
  }
  const VOIDED = [SLATE, { method: 'POST', path: '/engine/memory/void', body: { memoryId: 1 } }];
  seen.length = 0;
  r = await askG('what is on the slate', [answer('Fine.')], { seed: VOIDED });
  check(!seen[0].includes('pays at the end of the month'), 'a withdrawn word is no longer given to the model');

  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'worker', 'src', 'engine', 'routes.ts'), 'utf8');
  check(/rehearsal && isModelName\(body\.model\)/.test(src) && /rehearsal \? \{ debug/.test(src), 'outside a rehearsal the model choice is ignored and nothing of the model is shown (read from the route itself)');
});
if (require.main === module) kit.standalone(module.exports);
