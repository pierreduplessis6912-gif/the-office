// THE BLOCK 4 PACK, END TO END (docs/BLOCKS.md): leads, service cases, assets and field capacity working together with what already existed (the inbox, customers, jobs, Needs attention), as one story a small flooring
// business lives through. A message arrives from a stranger and waits for a person; it becomes a lead; the lead is quoted for and won as a customer; a job is booked with an installer who then has time off (a clash is shown,
// nothing is moved); the owner re-books it; the job is done; the customer reports a problem (a case) that is assigned and resolved; the van falls overdue for a service and is serviced. At every step the owner's one list of
// what needs attention says the right thing, and at the end the books are untouched and every integrity check is clean. Pinned: the pack adds no figure to the books, and nothing is ever moved for the owner.
const kit = require('./engine-kit.js');

module.exports = kit.guard('engine block 4 pack scenario', async ({ check }) => {
  const eng = kit.loadEngine();
  const { facts, capabilities, operations, verifyIntegrity } = eng;
  const auth = kit.bundle('auth.ts', 'authpack');
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 };
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: capabilities.CAPABILITY_IDS, currency: 'ZAR' });
  const owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const read = async (id, p = {}) => (await operations.invokeRead(w.env, owner, id, p));
  const attention = async (asOf) => (await read('attention.find', { asOf })).result.items || [];
  const kindsOf = async (asOf) => (await attention(asOf)).map((i) => i.kind);

  // Monday 1 June: the van was got on 2 January and is serviced every 180 days, so it falls due on 1 July.
  const themba = (await facts.recordParty(w.env, { kind: 'person', name: 'Themba Fitter', roles: ['installer'] }, CTX)).id;
  const lerato = (await facts.recordParty(w.env, { kind: 'person', name: 'Lerato Fitter', roles: ['installer'] }, CTX)).id;
  const van = (await facts.registerAsset(w.env, { name: 'Hilux', kind: 'vehicle', identifier: 'ND 123-456', serviceEveryDays: 180, since: '2026-01-02' }, CTX)).assetId;
  check(!(await kindsOf('2026-06-01')).some((k) => k !== 'asset_service_due' && k.startsWith('asset')) && (await kindsOf('2026-06-01')).length === 0, 'a quiet business has nothing in Needs attention');

  // A stranger messages: nobody knows them yet.
  const msg = await facts.addMessage(w.env, { channel: 'whatsapp', fromName: 'Nomsa Dlamini', fromAddress: '0835550199', body: 'Hi, I got your number from my sister. Can you quote for vinyl in my 3 bedroom flat?' }, CTX);
  let items = await attention('2026-06-01');
  check(items.length === 1 && items[0].kind === 'message_unmatched' && /Nomsa Dlamini/.test(items[0].title), 'a message from someone nobody knows waits for a person, and says so in Needs attention');
  check((await read('inbox.find', { status: 'unmatched' })).result.messages.length === 1, 'and is found with the other unmatched messages');

  // It becomes a lead, then a quoted lead.
  const lead = (await facts.createLead(w.env, { name: 'Nomsa Dlamini', phone: '083 555 0199', source: 'referral', description: 'Vinyl in a 3 bedroom flat', estimateMinor: 3800000 }, CTX)).leadId;
  await facts.advanceLead(w.env, { leadId: lead, stage: 'contacted' }, CTX);
  await facts.advanceLead(w.env, { leadId: lead, stage: 'quoted' }, CTX);
  let pipe = (await read('leads.find')).result;
  check(pipe.count === 1 && pipe.pipeline.quoted.count === 1 && pipe.pipeline.quoted.estimateMinor === 3800000, 'the lead is in the pipeline at quoted, with its rough value');

  // She says yes: she becomes a customer, the lead is won naming her, and the message is hers.
  const nomsa = (await facts.recordParty(w.env, { kind: 'person', name: 'Nomsa Dlamini', roles: ['customer'], contact: { phone: '083 555 0199' } }, CTX)).id;
  await facts.winLead(w.env, { leadId: lead, partyId: nomsa }, CTX);
  await facts.matchMessage(w.env, { messageId: msg.messageId, partyId: nomsa }, CTX);
  pipe = (await read('leads.find')).result;
  check(pipe.count === 0 && pipe.pipeline.quoted.count === 0 && (await read('leads.find', { status: 'won' })).result.leads[0].partyId === nomsa, 'the won lead leaves the pipeline and names the customer');
  check((await attention('2026-06-01')).length === 0 && (await read('inbox.find', { partyId: nomsa })).result.messages.length === 1, 'the message is now the customer\'s and has left Needs attention');

  // A job is booked for Themba on Friday 12 June; a second job is booked the same day, which is a double booking.
  const flat = (await facts.createJob(w.env, { partyId: nomsa, description: 'Vinyl, 3 bedroom flat', scheduledOn: '2026-06-12', assigneeId: themba }, CTX)).jobId;
  const other = (await facts.createJob(w.env, { partyId: nomsa, description: 'Balcony tiles', scheduledOn: '2026-06-12', assigneeId: themba }, CTX)).jobId;
  items = (await attention('2026-06-08')).filter((i) => i.kind === 'capacity_clash');
  check(items.length === 1 && /more than one job/.test(items[0].title) && items[0].dueOn === '2026-06-12', 'two jobs on one day for one installer is raised, a week ahead');
  await facts.assignJob(w.env, { jobId: other, assigneeId: lerato }, CTX);
  check((await attention('2026-06-08')).filter((i) => i.kind === 'capacity_clash').length === 0, 'the owner moves one to the other installer and the clash clears');

  // Themba then asks for Friday off: a clash is shown and nothing moves by itself.
  const off = (await facts.recordTimeOff(w.env, { partyId: themba, from: '2026-06-12', to: '2026-06-12', note: 'Doctor' }, CTX)).timeOffId;
  items = (await attention('2026-06-08')).filter((i) => i.kind === 'capacity_clash');
  const cap = (await read('capacity.find', { from: '2026-06-08', to: '2026-06-14', asOf: '2026-06-08' })).result;
  check(items.length === 1 && /time off/.test(items[0].title) && cap.conflicts.length === 1 && cap.conflicts[0].kind === 'off_but_booked' && cap.conflicts[0].jobIds.join() === String(flat), 'time off on a booked day is raised, and the job is still where it was');
  await facts.assignJob(w.env, { jobId: flat, assigneeId: lerato }, CTX);
  check((await read('capacity.find', { from: '2026-06-08', to: '2026-06-14', asOf: '2026-06-08' })).result.installers.find((i) => i.id === lerato).days.find((d) => d.date === '2026-06-12').state === 'double_booked', 'handing the job to the other installer only moves the clash to her day: it is not hidden');
  await facts.scheduleJob(w.env, { jobId: flat, scheduledOn: '2026-06-15' }, CTX);
  check((await attention('2026-06-08')).filter((i) => i.kind === 'capacity_clash').length === 0, 'moving it to another day clears it');
  void off;

  // The job is done. Two weeks later the customer reports a problem: a case.
  await facts.completeJob(w.env, { jobId: flat }, CTX);
  await facts.completeJob(w.env, { jobId: other }, CTX);
  const kase = (await facts.openCase(w.env, { partyId: nomsa, description: 'Vinyl lifting at the bedroom door', siteAddress: 'Flat 4, Palm Court', jobId: flat }, CTX)).caseId;
  items = (await attention('2026-06-29')).filter((i) => i.kind === 'case_open');
  check(items.length === 1 && /Vinyl lifting/.test(items[0].title) && /nobody is on it/.test(items[0].detail), 'the customer\'s report is in Needs attention, with nobody on it');
  await facts.assignCase(w.env, { caseId: kase, assigneeId: themba }, CTX);
  check(/Themba Fitter is on it/.test((await attention('2026-06-29')).find((i) => i.kind === 'case_open').detail), 'and then says who is');

  // The van is a day from due: it is raised; it is serviced late and the next one moves on.
  check((await attention('2026-06-29')).some((i) => i.kind === 'asset_service_due' && /soon/.test(i.title)), 'the van due on 1 July is raised before it is due');
  check((await attention('2026-07-04')).some((i) => i.kind === 'asset_service_due' && /overdue/.test(i.title)), 'and is overdue after it');
  await facts.serviceAsset(w.env, { assetId: van, on: '2026-07-04', note: 'Oil, filters, brakes' }, CTX);
  await facts.resolveCase(w.env, { caseId: kase, resolution: 'Re-glued the edge and rolled it' }, CTX);
  check((await attention('2026-07-04')).length === 0, 'once the van is serviced and the case resolved, Needs attention is empty again');
  check((await read('assets.find', { asOf: '2026-07-04' })).result.assets[0].nextServiceDue === '2026-12-31', 'the van\'s next service is 180 days on from the one just done');

  // What the pack never does.
  const n = async (sql) => Number((await w.env.OFFICE_DB.prepare(sql).first()).n);
  check(await n("SELECT COUNT(*) AS n FROM eng_journal_entry") === 0 && await n("SELECT COUNT(*) AS n FROM eng_document") === 0, 'none of it made a ledger entry or a document: the pack adds no figure to the books');
  check(await n("SELECT COUNT(*) AS n FROM eng_event WHERE type = 'job.assigned'") === 2 && await n("SELECT COUNT(*) AS n FROM eng_event WHERE type = 'job.scheduled'") === 1, 'every job move in the story was the owner\'s own act: two hand-overs and one re-booking, none made by the pack');
  check((await verifyIntegrity(w.env)).ok === true, 'every integrity check is clean after the whole story');
});

if (require.main === module) kit.standalone(module.exports);
