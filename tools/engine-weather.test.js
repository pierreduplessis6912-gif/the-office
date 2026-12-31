// THE WEATHER (docs/decisions/weather.md), with a made-up forecast and no internet. Pinned: only a rounded spot leaves, never a name; the days are the days here; rain at night does not stop work outside; a job outside on a wet day is said with dry days as long as the job, on which its installer has nothing else; a job inside says nothing; no answer is said, never guessed.
const kit = require('./engine-kit.js');

module.exports = kit.guard('weather', async ({ check }) => {
  const J = JSON.stringify, eng = kit.loadEngine(), { facts } = eng, W = kit.bundle('engine/weather.ts', 'weather-w'), auth = kit.bundle('auth.ts', 'weather-a'), contracts = kit.bundle('capability-contract.ts', 'weather-c'), I = kit.bundle('engine/interpret.ts', 'weather-i'), SP = kit.bundle('engine/speech.ts', 'weather-s');
  const w = kit.makeWorld(); w.configure({ mode: 'engine', available: eng.capabilities.CAPABILITY_IDS, currency: 'ZAR' }); w.env.SESSION_SECRET = 's'.repeat(40);
  const CTX = { actorEmail: 'owner@example.com', contract: 'test', contractVersion: 1 }, owner = { email: 'owner@example.com', caps: auth.ROLE_CAPABILITIES.owner };
  const doIt = async (capability, payload) => { const h = await contracts.proposeCapability(w.env, { capability, payload, transcript: 't', member: owner }); if (h.status !== 'held') throw new Error(`${capability}: ${J(h)}`); const a = await w.env.OFFICE_DB.prepare('SELECT id, type, payload FROM pending_actions WHERE id = ?').bind(h.actionId).first(); const r = await contracts.executeThroughContract(w.env, contracts.contractForHeldType(a.type), a, owner); return r.body.outcome ?? r.body; };
  const T = '2027-03-08', day = (n) => new Date(Date.parse(`${T}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);   // a Monday
  // hour by hour for three days, then every six hours: as MET sends it. rain: {'day,hour': mm} in hours here
  const forecast = (rain, extra = {}) => { const at = (d, h) => new Date(Date.parse(`${day(d)}T00:00:00Z`) + (h - 2) * 3600000).toISOString().replace('.000', ''), steps = [];
    for (let d = 0; d < 9; d++) for (let h = 0; h < 24; h += d < 3 ? 1 : 6) { const k = d < 3 ? 'next_1_hours' : 'next_6_hours', mm = rain[`${d},${h}`] ?? 0; steps.push({ time: at(d, h), data: { instant: { details: { air_temperature: 18 + (h > 9 && h < 17 ? 9 : 0) + d / 10 } }, [k]: { summary: { symbol_code: extra[`${d},${h}`] ?? (mm > 0 ? 'rain' : 'clearsky_day') }, details: { precipitation_amount: mm } } } }); }
    return { properties: { meta: { updated_at: `${T}T06:10:00Z` }, timeseries: steps } }; };

  const f = W.readForecast(forecast({ '1,10': 9, '1,11': 5, '2,23': 6, '4,6': 12 }, { '4,6': 'rainandthunder' }), T);
  check(f.days.length === 7 && f.at === '08:10' && f.days[0].maxC === 27 && f.days[0].sky === 'sun' && f.days[0].rainMm === 0, `seven days, with the time here (${J(f)})`);
  check(f.days[1].rainMm === 14 && f.days[1].workMm === 14 && f.days[1].sky === 'rain' && f.days[2].rainMm === 6 && f.days[2].workMm === 0, `rain at night is rain, and does not stop the work (${J(f.days)})`);
  check(f.days[4].sky === 'storm' && f.days[4].workMm === 12 && W.readForecast({ properties: {} }, T) === null && W.readForecast(null, T) === null, 'thunder is said; what cannot be read is nothing');
  check(W.isOutside('Pine deck') && W.isOutside('Paint the exterior walls') && !W.isOutside('Oak vinyl, lounge') && !W.isOutside('Decked out office carpet'), 'which work is outside, by its words');

  const real = global.fetch, asked = []; let answer = () => new Response(J(forecast({ '1,10': 9, '1,11': 5, '2,10': 8 })), { status: 200, headers: { Expires: new Date(Date.now() + 1800000).toUTCString() } });
  global.fetch = async (url, init) => { asked.push([String(url), init]); return answer(); };
  try {
    let x = await W.weather(w.env, T); check(x.known === false && /Put your business on the map/.test(x.says) && asked.length === 0, 'with no place nothing is asked of anybody');
    await facts.setBusinessProfile(w.env, { legalName: 'Zulu Floors', mapPin: '-28.783112,32.037654' }, CTX);
    const party = async (name, role) => (await facts.recordParty(w.env, { kind: 'person', name, roles: [role] }, CTX)).id, ward = await party('Mr Ward', 'customer'), sipho = await party('Sipho', 'installer');
    const deck = (await doIt('job.create', { partyId: ward, description: 'Pine deck', scheduledOn: day(1), endsOn: day(2), assigneeId: sipho })).jobId; await doIt('job.create', { partyId: ward, description: 'Oak vinyl', scheduledOn: day(1) });
    x = await W.weather(w.env, T);
    check(asked.length === 1 && /lat=-28\.78&lon=32\.04$/.test(asked[0][0]) && !/Ward|Zulu|Pine/.test(J(asked)) && /TheOffice/.test(J(asked)), `only a rounded spot goes out (${asked[0][0]})`);
    check(x.jobs.length === 1 && x.jobs[0].jobId === deck && x.jobs[0].on === day(1) && J(x.jobs[0].to) === J({ from: day(3), to: day(4) }), `the deck is on a wet day, with the first two dry ones after it (${J(x.jobs)})`);
    check(/^27 degrees today, dry\. Rain tomorrow, and it clears on Thursday\. Mr Ward's Pine deck is outside tomorrow; Thursday looks dry\.$/.test(x.says), `in one breath (${x.says})`);
    await doIt('job.create', { partyId: ward, description: 'Passage', scheduledOn: day(3), assigneeId: sipho }); x = await W.weather(w.env, T);
    check(x.jobs[0].to === null, `not on a day its installer is somewhere else, and no weekend (${J(x.jobs[0].to)})`);
    check(asked.length === 1, 'what was fetched is used until there is something newer');
    check(/^Tomorrow: 27 degrees, rain, 14 mm\./.test((await W.weather(w.env, T, day(1))).says) && /only see up to Sunday/.test((await W.weather(w.env, T, day(30))).says), 'one day that was asked about');
    await facts.setBusinessProfile(w.env, { mapPin: '-29.900001,31.000002' }, CTX); answer = () => new Response('no', { status: 503 });
    x = await W.weather(w.env, T); check(x.known === false && /could not be fetched/.test(x.says) && !x.days.length, 'no answer from them is said, never guessed');
    const o = await eng.operations.invokeRead(w.env, owner, 'weather.find', {}); check(o.status === 'ok' && o.result.measure === 'weather' && o.result.source === 'MET Norway' && auth.ROUTE_RULES.some((r) => r.method === 'GET' && r.path.test('/engine/weather')), 'the read answers and names where it is from');
    const said = await I.runSpeech(w.env, owner, SP.speechFor('weather.find'), { day: 'Thursday' }, 'will it rain on Thursday', T, { capability: 'weather.find', interpreter: 'model' }, undefined, true); check(/could not be fetched/.test(J(said)), `it can be asked (${J(said).slice(0, 200)})`);
  } finally { global.fetch = real; }
});
if (require.main === module) kit.standalone(module.exports);
