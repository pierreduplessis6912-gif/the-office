// WORKED OUT ONCE, UNTIL SOMETHING CHANGES (docs/decisions/heavy-business.md). Found 2026-12-28 on a made-up business with a year of busy work: what a job has earned read every quotation there is, once for every job, so "What needs attention", which Home asks for each time it opens, took over a minute.
// A business's database lives in one object, and every statement goes through storage/do-d1.ts, which counts the ones that are not a plain read ([version]). So what was worked out is right for exactly as long as that count stands still, and is thrown away whole the moment it moves:
// after a write, and after a transaction ends (one that was undone leaves other figures than it saw). Nothing is ever kept beside the books, no figure is stored, and a database that does not count (a test's stand-in) simply works everything out each time, as before.
// What is kept must follow from the records alone: never from the clock, the person asking, or anything outside the database. It is frozen, so nobody can change what the next one reads.
import type { Env } from "../types";

interface Kept { version: number; known: Map<string, Promise<unknown>>; asked: Map<string, number> }
const all = new WeakMap<object, Kept>();
const MANY = 12;   // this many single lookups of one kind in a row, with nothing written between them, is a list being walked: from then on they come out of one read of them all

function keptFor(env: Env): Kept | null {
  const db = env.OFFICE_DB as unknown as { version?: unknown };
  if (typeof db.version !== "number") return null;
  let k = all.get(db); if (!k || k.version !== db.version) { k = { version: db.version, known: new Map(), asked: new Map() }; all.set(db, k); }
  return k;
}
function freeze<T>(v: T): T {
  if (typeof v !== "object" || v === null || Object.isFrozen(v)) return v;
  if (v instanceof Map) { for (const x of v.values()) freeze(x); return v; }
  for (const x of Object.values(v)) freeze(x);
  return Object.freeze(v);
}
/** [work], done once for as long as nothing changes. A failure is not kept. */
export function once<T>(env: Env, key: string, work: () => Promise<T>): Promise<T> {
  const k = keptFor(env); if (!k) return work();
  const had = k.known.get(key); if (had) return had as Promise<T>;
  const p = work().then(freeze); k.known.set(key, p); p.catch(() => { k.known.delete(key); });
  return p;
}
/** One thing by its number: looked up on its own when it is one, out of a single read of them all when a list is being walked. The two must give the same answer; [missing] is what a number that is not there gives. */
export async function oneOfMany<T>(env: Env, kind: string, id: number | string, single: () => Promise<T>, everything: () => Promise<Map<number | string, T>>, missing: T): Promise<T> {
  const k = keptFor(env); if (!k) return single();
  const n = (k.asked.get(kind) ?? 0) + 1; k.asked.set(kind, n);
  if (n <= MANY && !k.known.has(`${kind}*`)) return once(env, `${kind}#${id}`, single);
  return (await once(env, `${kind}*`, everything)).get(id) ?? missing;
}

export interface EventRow { id: number; payload_json: string }
/** The events of one kind about one thing, oldest first: `$.itemId` of 'item.revised', say. [key] and [type] are the engine's own words, never a person's. */
export async function eventsAbout(env: Env, type: string, key: string, id: number): Promise<readonly EventRow[]> {
  if (!/^[a-z_.]+$/.test(type) || !/^[a-zA-Z]+$/.test(key)) throw new Error(`not an event or a field: ${type} ${key}`);
  const rows = async <T>(sql: string, ...b: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...b).all<T>()).results ?? []);
  return oneOfMany<readonly EventRow[]>(env, `event:${type}:${key}`, id,
    () => rows<EventRow>(`SELECT id, payload_json FROM eng_event WHERE type = '${type}' AND json_extract(payload_json, '$.${key}') = ? ORDER BY id`, id),
    async () => { const out = new Map<number, EventRow[]>(); for (const e of await rows<EventRow & { about: number }>(`SELECT id, payload_json, json_extract(payload_json, '$.${key}') AS about FROM eng_event WHERE type = '${type}' ORDER BY id`)) { const l = out.get(e.about); if (l) l.push({ id: e.id, payload_json: e.payload_json }); else out.set(e.about, [{ id: e.id, payload_json: e.payload_json }]); } return out; }, []);
}

/** Rows that belong to numbered things (the lines of a document, say): [sql] is the read of them all, in order, with the number as `of`; [where] is what narrows it to one. */
export function rowsOf<T>(env: Env, kind: string, id: number, sql: string, where: string, tail = ""): Promise<readonly T[]> {
  const read = async (one: boolean): Promise<Array<T & { of: number }>> => ((await env.OFFICE_DB.prepare(`${sql}${one ? ` ${where}` : ""}${tail ? ` ${tail}` : ""}`).bind(...(one ? [id] : [])).all<T & { of: number }>()).results ?? []);
  return oneOfMany<readonly T[]>(env, kind, id, () => read(true), async () => { const out = new Map<number, T[]>(); for (const r of await read(false)) { const l = out.get(r.of); if (l) l.push(r); else out.set(r.of, [r]); } return out; }, []);
}
