// THE WEATHER, AND WHAT IT DOES TO WORK OUTSIDE (docs/decisions/weather.md). Pierre, 2026-12-31: "internet for things like the weather etc.". It comes from MET Norway (free, also for a business, with its name shown). Only a spot rounded to about a kilometre leaves here: no name, no address, no job. Nothing of it is kept in the books, and nothing is moved by it: a wet day is said, with a dry one to choose.
import type { Env } from "../types";
import { businessProfile } from "./business";
import type { ReadCapability } from "./capabilities";
import { nextDay, todayHere } from "./job-days";
import { allJobs, type JobView } from "./jobs";

const SOURCE = "MET Norway", URL = "https://api.met.no/weatherapi/locationforecast/2.0/compact", WHO = "TheOffice/1.0 https://websitehub.co.za";
/** Hours here are two after UTC (country settings are their own project). Work outside is between six and six. */
const HOURS_AHEAD = 2, WORK_FROM = 6, WORK_TO = 18, WET_MM = 2, SHOWN_DAYS = 7, OTHER_PLACES = 3, OLD_MS = 6 * 3_600_000, NEAR = 0.1;
/** Words of work that rain stops. A job without one of them is taken as inside, and nothing is said. */
const OUTSIDE = /\b(?:deck(?:s|ing)?|patios?|pav(?:e|ing|ers?)|roof(?:s|ing)?|gutters?|fenc(?:e|es|ing)|gates?|pools?|outside|outdoors?|exterior|fa[cç]ades?|awnings?|carports?|gardens?|pergolas?|driveways?|boundary|verandas?|balcon(?:y|ies)|waterproof\w*|turf|lawn|artificial grass|plaster(?:ing)? outside)\b/i;
export const isOutside = (words: string): boolean => OUTSIDE.test(words);

export type Sky = "sun" | "cloud" | "rain" | "storm";
export interface WeatherDay { on: string; maxC: number; minC: number; /** All day, in millimetres. */ rainMm: number; /** While people work outside. */ workMm: number; sky: Sky }
export interface Forecast { days: WeatherDay[]; /** When MET worked it out, as HH:MM here. */ at: string; madeAt: number }
export interface WetJob { jobId: number; customer: string; what: string; who: string | null; on: string; rainMm: number; /** The first dry days as long as the job, on which whoever does it has nothing else. */ to: { from: string; to: string } | null }
export interface Weather { known: boolean; /** Whose spot it is: the business. */ days: WeatherDay[]; at: string | null; source: string; jobs: WetJob[]; says: string }

interface Step { time?: string; data?: { instant?: { details?: { air_temperature?: number } }; next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } }; next_6_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } } } }
const round1 = (n: number): number => Math.round(n * 10) / 10;
/** The days in what MET sent. A day it says less than half of is left out, except today, of which only the rest is still to come. */
export function readForecast(body: unknown, today: string): Forecast | null {
  const p = (body as { properties?: { meta?: { updated_at?: string }; timeseries?: Step[] } } | null)?.properties, steps = p?.timeseries, made = Date.parse(p?.meta?.updated_at ?? "");
  if (!Array.isArray(steps) || !steps.length || Number.isNaN(made)) return null;
  const by = new Map<string, { t: number[]; rain: number; work: number; signs: string[]; hours: number }>();
  for (const s of steps) {
    const ms = Date.parse(s.time ?? ""), t = s.data?.instant?.details?.air_temperature; if (Number.isNaN(ms) || typeof t !== "number") continue;
    const here = new Date(ms + HOURS_AHEAD * 3_600_000).toISOString(), on = here.slice(0, 10), h = Number(here.slice(11, 13)), one = s.data?.next_1_hours, part = one ?? s.data?.next_6_hours, long = one ? 1 : 6, mm = part?.details?.precipitation_amount ?? 0;
    const d = by.get(on) ?? { t: [], rain: 0, work: 0, signs: [], hours: 0 }; by.set(on, d); d.t.push(t);
    if (!part) continue;
    d.rain += mm; d.hours += long; const inWork = Math.max(0, Math.min(h + long, WORK_TO) - Math.max(h, WORK_FROM)); d.work += (mm * inWork) / long; if (inWork > 0 && part.summary?.symbol_code) d.signs.push(part.summary.symbol_code);
  }
  const days: WeatherDay[] = [];
  for (const [on, d] of [...by].sort(([a], [b]) => a.localeCompare(b))) {
    if (on < today || (on !== today && d.hours < 12) || days.length >= SHOWN_DAYS) continue;
    const grey = d.signs.filter((s) => /^(?:cloudy|partlycloudy|fog)/.test(s)).length;
    days.push({ on, maxC: Math.round(Math.max(...d.t)), minC: Math.round(Math.min(...d.t)), rainMm: round1(d.rain), workMm: round1(d.work), sky: d.signs.some((s) => s.includes("thunder")) ? "storm" : d.rain >= 1 ? "rain" : grey * 2 > d.signs.length ? "cloud" : "sun" });
  }
  return days.length ? { days, at: new Date(made + HOURS_AHEAD * 3_600_000).toISOString().slice(11, 16), madeAt: made } : null;
}

/** What was fetched, until MET says that there is something newer. It is kept in memory only. */
const had = new Map<string, { until: number; got: Forecast }>();
const spot = (pin: string): [number, number] => { const [a, b] = pin.split(",").map(Number); return [Math.round(a * 100) / 100, Math.round(b * 100) / 100]; };
export async function forecastAt(pin: string, today: string, now = Date.now()): Promise<Forecast | null> {
  const [lat, lon] = spot(pin), key = `${lat},${lon}`, old = had.get(key), still = old && old.got.days[0]?.on >= today ? old : undefined; if (still && still.until > now) return still.got;
  try {
    const r = await fetch(`${URL}?lat=${lat}&lon=${lon}`, { headers: { "User-Agent": WHO, Accept: "application/json" }, signal: AbortSignal.timeout(4000) });
    const got = r.ok ? readForecast(await r.json(), today) : null;
    if (got) { const until = Date.parse(r.headers.get("Expires") ?? ""); if (had.size > 50) had.clear(); had.set(key, { until: Math.max(now + 10 * 60_000, Number.isNaN(until) ? 0 : Math.min(until, now + 2 * 3_600_000)), got }); return got; }
  } catch { /* no answer: what was fetched before, when it is not old */ }
  return still && now - still.got.madeAt < OLD_MS ? still.got : null;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], named = (on: string): string => DAYS[new Date(`${on}T00:00:00Z`).getUTCDay()];
export const dayName = (on: string, today: string): string => (on === today ? "today" : on === nextDay(today) ? "tomorrow" : named(on));
const wet = (d: WeatherDay): boolean => d.workMm >= WET_MM;
const saysOf = (d: WeatherDay): string => (d.sky === "storm" ? `thunder, ${d.rainMm} mm` : d.rainMm >= 1 ? `rain, ${d.rainMm} mm` : "dry");
/** The first run of [n] dry days after [after] on which [who] is on no other job; weekends only for a job that works on them. */
function dryRun(days: readonly WeatherDay[], n: number, after: string, job: JobView, jobs: readonly JobView[]): { from: string; to: string } | null {
  const busy = new Set(jobs.filter((x) => x.id !== job.id && x.assigneeId !== null && x.assigneeId === job.assigneeId).flatMap((x) => x.days)), open = days.filter((d) => job.weekends || ![0, 6].includes(new Date(`${d.on}T00:00:00Z`).getUTCDay()));
  for (let i = 0; i + n <= open.length; i++) { const run = open.slice(i, i + n); if (run[0].on > after && run.every((d) => !wet(d) && !busy.has(d.on))) return { from: run[0].on, to: run[n - 1].on }; }
  return null;
}

/** [on]: a day that was asked about. */
export async function weather(env: Env, today: string, on?: string, withJobs = true): Promise<Weather> {
  const none = (says: string): Weather => ({ known: false, days: [], at: null, source: SOURCE, jobs: [], says }), pin = (await businessProfile(env)).mapPin; if (!pin) return none("I do not know where you are. Put your business on the map, under Settings, Your business details, and I can tell you the weather.");
  const f = await forecastAt(pin, today); if (!f) return none("The weather could not be fetched just now. Try again in a while.");
  const jobs: WetJob[] = [], [lat, lon] = spot(pin); let places = 0; const there = new Map<string, Forecast | null>();
  if (withJobs) {
    const all = await allJobs(env, { status: "open" }, today), until = f.days[f.days.length - 1].on;
    for (const j of all) {
      if (j.markedDone || !isOutside(j.description) || !j.days.some((d) => d >= today && d <= until)) continue;
      let days = f.days; const at = j.place?.pin; if (at) { const [a, b] = spot(at), key = `${a},${b}`; if (Math.abs(a - lat) > NEAR || Math.abs(b - lon) > NEAR) { if (!there.has(key) && places < OTHER_PLACES) { places++; there.set(key, await forecastAt(at, today)); } const g = there.get(key); if (!g) continue; days = g.days; } }
      const bad = days.find((d) => j.days.includes(d.on) && wet(d)); if (!bad) continue;
      // one that has begun is not moved as a whole: the wet day is only said
      jobs.push({ jobId: j.id, customer: j.partyName, what: j.description, who: j.assigneeName, on: bad.on, rainMm: bad.workMm, to: j.scheduledOn !== null && j.scheduledOn >= today ? dryRun(days, j.days.length, bad.on, j, all) : null });
    }
  }
  const first = f.days[0], one = on === undefined ? undefined : f.days.find((d) => d.on === on), cap = (s: string): string => s[0].toUpperCase() + s.slice(1); let says: string;
  if (on !== undefined && !one) says = on < today ? "That day is past, and I only look ahead." : `I can only see up to ${dayName(f.days[f.days.length - 1].on, today)}.`;
  else if (one) says = `${cap(dayName(one.on, today))}: ${one.maxC} degrees, ${saysOf(one)}.`;
  else { const next = f.days.slice(1).find((d) => d.rainMm >= 1), clear = next && f.days.find((d) => d.on > next.on && d.rainMm < 1); says = `${first.maxC} degrees today, ${saysOf(first)}. ${next ? `${next.sky === "storm" ? "Thunder" : "Rain"} ${dayName(next.on, today) === "tomorrow" ? "tomorrow" : `on ${named(next.on)}`}${clear ? `, and it clears on ${named(clear.on)}` : ""}.` : "No rain in the days after."}`; }
  const mine = on === undefined ? jobs : jobs.filter((j) => j.on === on); if (mine.length) says += ` ${mine[0].customer}'s ${mine[0].what} is outside ${dayName(mine[0].on, today) === "today" || dayName(mine[0].on, today) === "tomorrow" ? dayName(mine[0].on, today) : `on ${named(mine[0].on)}`}${mine[0].to ? `; ${named(mine[0].to.from)} looks dry` : ""}.`;
  return { known: true, days: f.days, at: f.at, source: SOURCE, jobs, says };
}

export const weatherFind: ReadCapability<{ on?: string }> = {
  id: "weather.find", label: "The weather", permissions: ["job.read"],
  validate(v) {
    const p = (v ?? {}) as Record<string, unknown>, s = Object.keys(p).find((k) => k !== "on"); if (s) return { ok: false, reason: `${s} is not something this takes` };
    if (p.on !== undefined && (typeof p.on !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p.on) || Number.isNaN(Date.parse(`${p.on}T00:00:00Z`)))) return { ok: false, reason: "on must be a day, like 2027-01-31" };
    return { ok: true, value: p.on === undefined ? {} : { on: p.on as string } };
  },
  async run(env, _viewer, v) { return { measure: "weather", today: todayHere(), ...(await weather(env, todayHere(), v.on)), derivedBy: "weather.weather" }; },
};
