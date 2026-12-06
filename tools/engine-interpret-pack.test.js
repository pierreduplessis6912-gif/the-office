// THE MODEL'S SENTENCES FOR THE REST OF THE PACK (docs/decisions/speech-table.md): a lead moved, won or lost; a case given to an installer or sorted; a van serviced or retired; an installer off. Scripted model, no real model.
// The model supplies WORDS (a name, a stage, a day word the sentence must say); the ENGINE finds the record by the name said (exact, or the one record holding every word), asks when it is none or several, works the date out, and only PROPOSES.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine interpret (pack writes)', async ({ check }) => {
  const ENV_A = { BUSINESS_ID: 'eng-a', ENGINE_REHEARSAL: '1' };
  const SEED = { admin: true, method: 'POST', path: '/admin/engine/provision-sample', body: { confirm: 'eng-a' } };
  const call = (capability, args) => JSON.stringify({ capability, arguments: args });
  const say = (re, reply) => ({ match: re, reply: () => reply });
  const prop = (capability, payload) => ({ method: 'POST', path: '/engine/proposals', role: 'owner', body: { capability, payload, transcript: 'seed' } });
  const confirm = (id) => ({ method: 'POST', path: `/actions/${id}/confirm`, role: 'owner', body: {} });
  const WORLD = []; let n = 0; const seed = (c, p) => { WORLD.push(prop(c, p), confirm(++n)); };
  seed('party.create', { kind: 'person', name: 'Themba Fitter', roles: ['installer'] });            // party 3
  seed('party.create', { kind: 'person', name: 'Themba Other', roles: ['installer'] });             // party 4
  seed('lead.create', { name: 'Zandile Ngcobo' });                                                  // lead 1
  seed('lead.create', { name: 'Zandile Dube' });                                                    // lead 2
  seed('lead.create', { name: 'Sipho Zulu' });                                                      // lead 3
  seed('case.open', { partyId: 1, description: 'Door sticks' });                                    // case 1 (Mokoena)
  seed('case.open', { partyId: 2, description: 'Floor lifting' });                                  // case 2 (Patel)
  seed('case.open', { partyId: 2, description: 'Skirting loose' });                                 // case 3 (Patel)
  seed('asset.register', { name: 'Hilux bakkie', kind: 'vehicle', serviceEveryDays: 180, since: '2026-01-02' });         // asset 1
  seed('asset.register', { name: 'Hilux double cab', kind: 'vehicle', since: '2026-01-02' });                            // asset 2
  seed('asset.register', { name: 'Table saw', kind: 'machine', since: '2026-01-02' });                                   // asset 3
  const SCRIPT = [
    say(/Sipho has been contacted/, call('lead.advance', { lead: 'Sipho', stage: 'contacted' })),
    say(/Sipho got a quote/, call('lead.advance', { lead: 'Sipho Zulu', stage: 'quoted' })),
    say(/Zandile has been contacted/, call('lead.advance', { lead: 'Zandile', stage: 'contacted' })),
    say(/Nobody has been contacted/, call('lead.advance', { lead: 'Nobody', stage: 'contacted' })),
    say(/Sipho is now won/, call('lead.advance', { lead: 'Sipho', stage: 'won' })),
    say(/Sipho became a customer, Patel Builders/, call('lead.win', { lead: 'Sipho', customer: 'Patel Builders' })),
    say(/Did Sipho become a customer, Patel Builders\?/, call('lead.win', { lead: 'Sipho', customer: 'Patel Builders' })),
    say(/Sipho became a customer, Nobody Ltd/, call('lead.win', { lead: 'Sipho', customer: 'Nobody Ltd' })),
    say(/Sipho went elsewhere, too expensive/, call('lead.lose', { lead: 'Sipho', reason: 'too expensive' })),
    say(/Sipho is on my mind/, call('lead.lose', { lead: 'Sipho', reason: 'too expensive' })),
    say(/Give Mokoena's case to Themba Fitter/, call('case.assign', { customer: 'Mokoena', installer: 'Themba Fitter' })),
    say(/Give Mokoena's case to Themba(?! Fitter)/, call('case.assign', { customer: 'Mokoena', installer: 'Themba' })),
    say(/Give Mokoena's case to Sipho Zulu/, call('case.assign', { customer: 'Mokoena', installer: 'Sipho Zulu' })),
    say(/Give Patel's case to Themba Fitter/, call('case.assign', { customer: 'Patel Builders', installer: 'Themba Fitter' })),
    say(/Mokoena's door is fixed, re-glued the edge/, call('case.resolve', { customer: 'Mokoena', resolution: 're-glued the edge' })),
    say(/Patel's case is fixed, done/, call('case.resolve', { customer: 'Patel Builders', resolution: 'done' })),
    say(/Mokoena's case is on my mind/, call('case.resolve', { customer: 'Mokoena', resolution: 'on my mind' })),
    say(/The Hilux bakkie was serviced, oil and filters/, call('asset.service', { asset: 'Hilux bakkie', note: 'oil and filters' })),
    say(/The Hilux was serviced/, call('asset.service', { asset: 'Hilux', })),
    say(/The table saw was serviced/, call('asset.service', { asset: 'table saw' })),
    say(/The Hilux bakkie was serviced today/, call('asset.service', { asset: 'the Hilux bakkie' })),
    say(/The crane was serviced/, call('asset.service', { asset: 'crane' })),
    say(/The table saw was serviced, wasn't it\?/, call('asset.service', { asset: 'table saw' })),
    say(/When was the table saw serviced\?/, call('asset.service', { asset: 'table saw' })),
    say(/We sold the table saw, upgraded/, call('asset.retire', { asset: 'Table saw', reason: 'sold, upgraded' })),
    say(/Look at the table saw/, call('asset.retire', { asset: 'Table saw', reason: 'looking' })),
    say(/Themba Fitter is off on Friday with a date/, JSON.stringify({ capability: 'timeoff.record', arguments: { installer: 'Themba Fitter', from: 'friday', partyId: 3 } })),
    say(/Themba Fitter is off on Friday/, call('timeoff.record', { installer: 'Themba Fitter', from: 'friday', note: 'doctor' })),
    say(/Themba Fitter is off from Monday to Wednesday/, call('timeoff.record', { installer: 'Themba Fitter', from: 'monday', to: 'wednesday' })),
    say(/Themba Fitter is off from Wednesday to Monday/, call('timeoff.record', { installer: 'Themba Fitter', from: 'wednesday', to: 'monday' })),
    say(/Themba Fitter is off on the 5th/, call('timeoff.record', { installer: 'Themba Fitter', from: '2026-12-05' })),
    say(/Zulu is off on Friday/, call('timeoff.record', { installer: 'Zulu', from: 'friday' })),
    say(/Is Themba Fitter in on Friday\?/, call('timeoff.record', { installer: 'Themba Fitter', from: 'friday' })),
    say(/Change Sipho's phone to 0821234567/, call('lead.edit', { lead: 'Sipho', phone: '0821234567' })),
    say(/Sipho's phone number is wrong/, call('lead.edit', { lead: 'Sipho' })),
    say(/Is Sipho's phone number changed\?/, call('lead.edit', { lead: 'Sipho', phone: '0821234567' })),
    say(/Sipho's phone is on my mind/, call('lead.edit', { lead: 'Sipho', phone: '0821234567' })),
    say(/Mokoena's case is actually about the gate/, call('case.edit', { customer: 'Mokoena', description: 'the gate' })),
    say(/Patel's case location is wrong, change it to Ballito/, call('case.edit', { customer: 'Patel Builders', site: 'Ballito' })),
    say(/The Hilux bakkie registration should be ND 123 456/, call('asset.edit', { asset: 'Hilux bakkie', identifier: 'ND 123 456' })),
  ];
  const as = (text, role = 'owner') => ({ method: 'POST', path: '/engine/interpret', role, body: { text } });
  const interpret = (text, role = 'owner') => kit.route({ env: ENV_A, ai: SCRIPT, before: [SEED, ...WORLD], method: 'POST', path: '/engine/interpret', role, body: { text } });
  const body = (res) => (res.result && res.result.body) || {};
  const status = (res) => res.result && res.result.status;
  const added = (res, t) => ((res.writes && res.writes[t] && res.writes[t].added) || []).length;
  const tables = (res) => Object.keys(res.writes || {}).filter((t) => added(res, t) > 0).sort();
  const NEWFACT = ['eng_lead', 'eng_case', 'eng_asset', 'eng_timeoff', 'eng_event', 'eng_party'];
  const noFacts = (res) => NEWFACT.every((t) => added(res, t) === 0);
  const NOT = (res) => status(res) === 422 && body(res).error === 'not_understood' && noFacts(res);
  const heldPayload = async (text) => { const res = await kit.route({ env: ENV_A, ai: SCRIPT, before: [SEED, ...WORLD, as(text)], method: 'GET', path: '/actions/pending', role: 'owner' }); try { const p = body(res).pending || []; let v = p[p.length - 1].payload; while (typeof v === 'string') v = JSON.parse(v); return v; } catch (e) { return null; } };
  const heldAs = async (text, cap) => { const res = await interpret(text); return status(res) === 200 && body(res).status === 'held' && body(res).understood.capability === cap && noFacts(res); };
  const asks = async (text, code, re) => { const res = await interpret(text); return status(res) !== 200 || body(res).status !== 'held' ? (noFacts(res) && (body(res).error === code || body(res).status === code) && re.test(JSON.stringify(body(res)))) : false; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const TODAY = (await (async () => { const r = await kit.route({ env: ENV_A, ai: [say(/today probe/, call('job.create', { customer: 'Mokoena', description: 'p', when: 'today' }))], before: [SEED, { method: 'POST', path: '/engine/interpret', role: 'owner', body: { text: 'today probe' } }], method: 'GET', path: '/actions/pending', role: 'owner' }); let v = (body(r).pending || [])[0].payload; while (typeof v === 'string') v = JSON.parse(v); return v.scheduledOn; })());
  const base = new Date(TODAY + 'T00:00:00Z'); const iso = (d) => d.toISOString().slice(0, 10);
  const mb = (base.getUTCDay() + 6) % 7; const nextDay = (wd) => iso(new Date(base.getTime() + (((wd - mb + 7) % 7) || 7) * 86400000));

  // ---- leads
  check(same(await heldPayload('Sipho has been contacted'), { leadId: 3, stage: 'contacted' }), 'a lead is moved on by the name said: the engine finds lead 3 (the model gave a name, never an id)');
  check(same(await heldPayload('Sipho got a quote'), { leadId: 3, stage: 'quoted' }), 'the full name finds it too');
  check(await asks('Zandile has been contacted', 'invalid_input', /Which open lead/), 'two leads called Zandile: the person is asked which, nothing is held');
  check(await asks('Nobody has been contacted', 'not_found', /no open lead called Nobody/), 'no such lead is said so, never guessed');
  check(NOT(await interpret('Sipho is now won')), 'a lead cannot be won by moving it: only contacted and quoted are offered');
  check(same(await heldPayload('Sipho became a customer, Patel Builders'), { leadId: 3, partyId: 2 }), 'winning a lead names the customer and finds both');
  check(!(await heldAs('Did Sipho become a customer, Patel Builders?', 'lead.win')), 'a question about winning a lead never wins it');
  check(!(await heldAs('Sipho is on my mind', 'lead.lose')), 'a sentence that does not say the lead is lost never loses it');
  check(same(await heldPayload("Change Sipho's phone to 0821234567"), { leadId: 3, phone: '0821234567' }), 'a lead\'s phone is corrected by the name said: the engine finds lead 3');
  check(await asks("Sipho's phone number is wrong", 'invalid_input', /What should be changed on that lead/), 'a correction that says nothing to change asks what, and holds nothing');
  check(!(await heldAs("Is Sipho's phone number changed?", 'lead.edit')), 'a question about a correction never makes one');
  check(!(await heldAs("Sipho's phone is on my mind", 'lead.edit')), 'a sentence that does not say something is being corrected never corrects');
  check(same(await heldPayload("Mokoena's case is actually about the gate"), { caseId: 1, description: 'the gate' }), 'a case is corrected through its customer\'s one open case');
  check(await asks("Patel's case location is wrong, change it to Ballito", 'invalid_input', /Which case/), 'two open cases for one customer: asked which, never guessed');
  check(same(await heldPayload('The Hilux bakkie registration should be ND 123 456'), { assetId: 1, identifier: 'ND 123 456' }), 'a vehicle\'s registration is corrected by the name said');
  check(await asks('Sipho became a customer, Nobody Ltd', 'not_found', /Nobody Ltd/), 'a customer that is not on the books is said so, the lead stays open');
  check(same(await heldPayload('Sipho went elsewhere, too expensive'), { leadId: 3, reason: 'too expensive' }), 'losing a lead carries the reason said');

  // ---- cases
  check(same(await heldPayload("Give Mokoena's case to Themba Fitter"), { caseId: 1, assigneeId: 3 }), "a customer's one open case is found, and the installer by name");
  check(await asks("Give Mokoena's case to Themba", 'invalid_input', /Which installer/), 'two installers called Themba: asked which');
  check(await asks("Give Mokoena's case to Sipho Zulu", 'not_found', /no installer called Sipho Zulu/), 'someone who is not an installer cannot be put on a case');
  check(await asks("Give Patel's case to Themba Fitter", 'invalid_input', /Which case/), 'a customer with two open cases is asked which, never guessed');
  check(same(await heldPayload("Mokoena's door is fixed, re-glued the edge"), { caseId: 1, resolution: 're-glued the edge' }), 'resolving carries what was done');
  check(!(await heldAs("Mokoena's case is on my mind", 'case.resolve')), 'a sentence that does not say it is sorted never resolves a case');

  // ---- assets
  check(same(await heldPayload('The Hilux bakkie was serviced, oil and filters'), { assetId: 1, on: TODAY, note: 'oil and filters' }), 'a service is dated today by the engine, and the exact name finds the right Hilux');
  check(await asks('The Hilux was serviced', 'invalid_input', /Which vehicle or tool/), 'two Hiluxes: asked which, never guessed');
  check(same(await heldPayload('The table saw was serviced'), { assetId: 3, on: TODAY }), 'a name in any case finds it');
  check(same(await heldPayload('The Hilux bakkie was serviced today'), { assetId: 1, on: TODAY }), 'a leading "the" is not part of the name');
  check(await asks('The crane was serviced', 'not_found', /no vehicle or tool called crane/), 'a tool that is not registered is said so');
  check(!(await heldAs("The table saw was serviced, wasn't it?", 'asset.service')), 'a question mark alone makes it a question');
  check(!(await heldAs('When was the table saw serviced?', 'asset.service')) , 'a question about a service never records one');
  check(same(await heldPayload('We sold the table saw, upgraded'), { assetId: 3, reason: 'sold, upgraded' }), 'retiring carries the reason');
  check(!(await heldAs('Look at the table saw', 'asset.retire')), 'a sentence that does not say it is gone never retires it');

  // ---- time off
  check(same(await heldPayload('Themba Fitter is off on Friday'), { partyId: 3, from: nextDay(4), to: nextDay(4), note: 'doctor' }), 'one day off: the engine works the date out from today (a single day is from and to the same day)');
  check(same(await heldPayload('Themba Fitter is off from Monday to Wednesday'), { partyId: 3, from: nextDay(0), to: nextDay(2) }), 'a stretch of days');
  check(await asks('Themba Fitter is off from Wednesday to Monday', 'invalid_input', /before the first day/) || await heldAs('Themba Fitter is off from Wednesday to Monday', 'timeoff.record'), 'days that run backwards are asked about or still obey the engine, never silently reordered');
  check(NOT(await interpret('Themba Fitter is off on the 5th')), 'a date said any way but a day word is not understood');
  check(NOT(await interpret('Themba Fitter is off on Friday with a date')), 'an id the model adds is not understood');
  check(await asks('Zulu is off on Friday', 'not_found', /no installer called Zulu/), 'someone who is not an installer has no time off recorded');
  check(!(await heldAs('Is Themba Fitter in on Friday?', 'timeoff.record')), 'a question about being in never records time off');

  // ---- all of it is only proposed: no fact is written by any sentence, and a role without the right is not offered these
  const sales = await interpret('Sipho has been contacted', 'installer');
  check(status(sales) === 403 || NOT(sales), 'an installer is not offered any of this');
});
if (require.main === module) kit.standalone(module.exports);
