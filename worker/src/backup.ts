// Backup and restore of a business's data, from inside its own object.
//
// Added 2026-10-13, right after the cutover, because the real business now lives in ONE place (its object) and the old database is stale. A SNAPSHOT is every table (as compressed JSON lines), the id counters,
// the notes, an inventory of the files, and a fingerprint of all of it, stored in a SEPARATE bucket (`BACKUPS`) under the business's own folder. Each part is checksummed, and the manifest is written LAST, so a
// snapshot that did not finish has no manifest and is never mistaken for a good one. Files are mirrored INCREMENTALLY (they never change once written), so deleting one by accident is not permanent.
// RESTORE verifies the snapshot's checksums BEFORE it touches anything, first takes a safety snapshot of the current state (so the restore is itself reversible), locks the business to admins while it runs,
// rebuilds from the snapshot, and then compares the result with the fingerprint recorded at snapshot time. The memory index (derived data held by Cloudflare) is not covered.
import { atomically } from "./atomic";
import { compareFingerprints, fingerprint, hashRows, listFiles, listTables, notesFingerprint, readNotes, readRows, sequences, tableInfo, tableSizeEstimate, writeNotes, ensureSchema, rowStatements, tablesParentsFirst, type ColumnInfo, type Fingerprint } from "./migration";
import { returnSharedRows, sharedRows, type SharedRow } from "./shared-rows";
import type { Env } from "./types";

export const KEEP_SNAPSHOTS = 14;
export const SNAPSHOT_NAME = /^\d{8}T\d{6}Z(-pre-restore)?$/;

interface Part {
  key: string;
  bytes: number;
  sha256: string;
}
export interface Manifest {
  /** 2 when a table is in more than one part: code from before that refuses it, rather than bringing back only the first. */
  version: 1 | 2;
  business: string;
  name: string;
  startedAt: string;
  finishedAt: string;
  complete: true;
  tables: { name: string; sql: string; columns: ColumnInfo[]; rows: number; part: Part; more?: Part[] }[];
  sequences: { name: string; seq: number }[];
  notes: { count: number; part: Part };
  files: { count: number; bytes: number; inventory: Part; mirroredNow: number };
  /** This business's rows in the register all businesses share (shared-rows.ts). Not in a snapshot from before 2027. */
  shared?: { count: number; part: Part };
  fingerprint: Fingerprint;
}

const enc = new TextEncoder();
async function sha256(bytes: Uint8Array): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function gzip(text: string): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
}
async function gunzip(bytes: Uint8Array): Promise<string> {
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}
export const snapshotName = (when: Date, suffix = ""): string => when.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z") + suffix;

function bucketOf(env: Env): R2Bucket {
  if (!env.BACKUPS) throw new Error("no backup bucket is configured (BACKUPS)");
  return env.BACKUPS;
}
function businessOf(env: Env): string {
  if (!env.BUSINESS_ID) throw new Error("backups are per business: this is not a business's object");
  return env.BUSINESS_ID;
}
const keyOf = (business: string, name: string, rest: string): string => `${business}/${name}/${rest}`;

async function putPart(bucket: R2Bucket, key: string, text: string): Promise<Part> {
  const bytes = await gzip(text);
  await bucket.put(key, bytes, { httpMetadata: { contentType: "application/gzip" } });
  return { key, bytes: bytes.length, sha256: await sha256(bytes) };
}
// A part's COMPRESSED bytes, read from the bucket and checked against the size and SHA-256 the manifest recorded for them. Small: a table of 26,000 rows is a few hundred kilobytes here.
async function getVerifiedBytes(bucket: R2Bucket, part: Part): Promise<Uint8Array> {
  const object = await bucket.get(part.key);
  if (!object) throw new Error(`a part of the snapshot is missing: ${part.key}`);
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (bytes.length !== part.bytes || (await sha256(bytes)) !== part.sha256) throw new Error(`a part of the snapshot is damaged (its checksum does not match): ${part.key}`);
  return bytes;
}
async function getPart(bucket: R2Bucket, part: Part): Promise<string> {
  return gunzip(await getVerifiedBytes(bucket, part));
}

// The rows of a table's text, a page at a time: the same rows as splitting the whole text, dropping empty lines and parsing every one, without holding a whole table of parsed rows at once.
// A line that is not JSON still throws: a damaged part is never skipped over.
export function* jsonLinePages(text: string, pageSize: number): Generator<Record<string, unknown>[]> {
  let page: Record<string, unknown>[] = [];
  for (let start = 0; start <= text.length;) {
    let end = text.indexOf("\n", start);
    if (end === -1) end = text.length;
    if (end > start) page.push(JSON.parse(text.slice(start, end)) as Record<string, unknown>);
    start = end + 1;
    if (page.length === pageSize) {
      yield page;
      page = [];
    }
  }
  if (page.length > 0) yield page;
}
// ---- taking a snapshot -----------------------------------------------------------------------------------------------------------------------------------------------------------
/** How much of a table goes into one part, as text. A table of any size is written and read a part at a time, so no table can run the object out of memory. Until 2027-01-01 a table was one part, and one over 19 MB was refused: the events of a business with a quote a day come to that in five and a half years, and with three a day in two, after which it would have had no backup at all (docs/decisions/reliability.md). */
export const PART_TEXT = 1_000_000;
/** All tables together, as text, above which the health report speaks up: 146 MB was copied and put back on 2027-01-01 (not on Cloudflare); more has never been tried. Nothing is ever refused for it. */
export const SNAPSHOT_WARN_BYTES = 150_000_000;
/** How often a snapshot is started again when somebody was writing while it was taken. */
export const SNAPSHOT_TRIES = 3;

/** The tables with their estimated snapshot sizes, largest first: what the guard checks and the health report shows. */
export async function tableSizes(env: Env): Promise<{ table: string; rows: number; estimatedBytes: number }[]> {
  const out: { table: string; rows: number; estimatedBytes: number }[] = [];
  for (const table of await listTables(env)) out.push({ table, ...(await tableSizeEstimate(env, table)) });
  return out.sort((a, b) => b.estimatedBytes - a.estimatedBytes);
}

interface Taken { tables: Manifest["tables"]; notes: Manifest["notes"]; sequences: Manifest["sequences"]; fingerprint: Fingerprint }
/** Every table and note as it is now, in parts, and then what the business itself says it holds. */
async function writeParts(env: Env, bucket: R2Bucket, business: string, name: string): Promise<Taken> {
  const tables: Manifest["tables"] = [];
  for (const table of await listTables(env)) {
    const info = await tableInfo(env, table), parts: Part[] = []; let lines: string[] = [], size = 0, rows = 0;
    const put = async (): Promise<void> => { parts.push(await putPart(bucket, keyOf(business, name, `tables/${table}${parts.length ? `.${parts.length + 1}` : ""}.jsonl.gz`), lines.join("\n"))); lines = []; size = 0; };
    for (let after = 0; ;) {
      const page = await readRows(env, table, after, 500); if (page.last === null) break;
      for (const row of page.rows) { const line = JSON.stringify(row); if (size && size + line.length > PART_TEXT) await put(); size += line.length + 1; lines.push(line); rows++; }
      after = page.last;
    }
    if (lines.length || !parts.length) await put();
    tables.push({ name: table, sql: info.sql, columns: info.columns, rows, part: parts[0], ...(parts.length > 1 ? { more: parts.slice(1) } : {}) });
  }
  const noteLines: string[] = [];
  for (let cursor: string | null = null; ;) {
    const page = await readNotes(env, cursor); for (const e of page.entries) noteLines.push(JSON.stringify(e));
    cursor = page.cursor; if (!cursor) break;
  }
  const notes = { count: noteLines.length, part: await putPart(bucket, keyOf(business, name, "notes.jsonl.gz"), noteLines.join("\n")) };
  return { tables, notes, sequences: await sequences(env), fingerprint: await fingerprint(env, undefined, "listed") };
}
const partsOf = (t: { part: Part; more?: Part[] }): Part[] => [t.part, ...(t.more ?? [])];
/** What of it does not come back from the bucket as the business has it: empty when all of it does. */
async function readBack(bucket: R2Bucket, t: Taken): Promise<string[]> {
  const wrong: string[] = [], live = t.fingerprint.tables;
  for (const table of t.tables) {
    const sums: Array<{ count: number; hash: string }> = []; for (const p of partsOf(table)) sums.push(await hashRows(jsonLinePages(await getPart(bucket, p), 200)));
    const count = sums.reduce((n, x) => n + x.count, 0), hash = (sums.reduce((n, x) => n + BigInt("0x" + x.hash), 0n) & ((1n << 64n) - 1n)).toString(16).padStart(16, "0"), now = live[table.name];
    if (count !== table.rows || !now || now.count !== count || now.hash !== hash) wrong.push(table.name);
  }
  for (const n of Object.keys(live)) if (!t.tables.some((x) => x.name === n)) wrong.push(n);
  if ((await getPart(bucket, t.notes.part)).split("\n").filter(Boolean).length !== t.fingerprint.notes.count) wrong.push("notes");
  return wrong;
}
/** What is in the mirror already: one listing, where each file used to be asked for by itself every night. */
async function mirroredKeys(bucket: R2Bucket, business: string): Promise<Set<string>> {
  const out = new Set<string>();
  for (let cursor: string | undefined; ;) {
    const page = await bucket.list({ prefix: `${business}/files/`, ...(cursor ? { cursor } : {}) }); for (const o of page.objects) out.add(o.key);
    if (!page.truncated) return out; cursor = (page as unknown as { cursor?: string }).cursor;
  }
}

export async function takeSnapshot(env: Env, now: Date = new Date(), suffix = ""): Promise<Manifest> {
  const bucket = bucketOf(env), business = businessOf(env);
  const name = snapshotName(now, suffix);
  const startedAt = new Date().toISOString();
  // Everything is read from the live business while people work in it, so a snapshot can hold half of something. It is READ BACK from the bucket and must give exactly what the database gives afterwards: that finds a write in
  // between as well as a part that was not kept right. Then it is taken again, and only one that came back whole gets its manifest.
  let taken = await writeParts(env, bucket, business, name), wrong = await readBack(bucket, taken);
  for (let n = 1; wrong.length && n < SNAPSHOT_TRIES; n++) { taken = await writeParts(env, bucket, business, name); wrong = await readBack(bucket, taken); }
  if (wrong.length) throw new Error(`the snapshot does not match the business after ${SNAPSHOT_TRIES} tries (${wrong.slice(0, 3).join("; ")}): it was not kept`);
  const { tables, notes } = taken;

  // Files never change once written, so they are MIRRORED (only the ones not yet in the backup bucket), and the snapshot records an inventory of them.
  const inventory: { key: string; size: number }[] = [];
  let mirroredNow = 0;
  const mirrored = await mirroredKeys(bucket, business);
  for (let cursor: string | null = null; ;) {
    const page = await listFiles(env, cursor);
    for (const o of page.objects) {
      inventory.push(o);
      const mirror = `${business}/files/${o.key}`;
      if (!mirrored.has(mirror)) {
        const file = await env.OFFICE_VAULT.get(o.key);
        if (file) { await bucket.put(mirror, await file.arrayBuffer(), { httpMetadata: { contentType: file.httpMetadata?.contentType ?? "application/octet-stream" } }); mirroredNow++; }
      }
    }
    cursor = page.cursor;
    if (!cursor) break;
  }
  const own = await sharedRows(env, business), ownPart = await putPart(bucket, keyOf(business, name, "shared.jsonl.gz"), own.map((r) => JSON.stringify(r)).join("\n"));
  const manifest: Manifest = {
    version: tables.some((t) => t.more?.length) ? 2 : 1, business, name, startedAt, finishedAt: "", complete: true, tables, sequences: taken.sequences, notes, shared: { count: own.length, part: ownPart },
    files: { count: inventory.length, bytes: inventory.reduce((n, f) => n + f.size, 0), inventory: await putPart(bucket, keyOf(business, name, "files-inventory.json.gz"), JSON.stringify(inventory)), mirroredNow },
    fingerprint: taken.fingerprint,
  };
  manifest.finishedAt = new Date().toISOString();
  await bucket.put(keyOf(business, name, "manifest.json"), JSON.stringify(manifest), { httpMetadata: { contentType: "application/json" } });   // written LAST: no manifest, no snapshot
  await applyRetention(env);
  return manifest;
}

export async function listSnapshotNames(env: Env): Promise<string[]> {
  const bucket = bucketOf(env), business = businessOf(env);
  const names: string[] = [];
  for (let cursor: string | undefined; ;) {
    const page = await bucket.list({ prefix: `${business}/`, delimiter: "/", ...(cursor ? { cursor } : {}) });
    for (const p of page.delimitedPrefixes ?? []) { const n = p.slice(business.length + 1, -1); if (SNAPSHOT_NAME.test(n)) names.push(n); }
    if (!page.truncated) break;
    cursor = (page as unknown as { cursor?: string }).cursor;
  }
  return names.sort();
}

// ---- the manifest, validated BEFORE anything acts on it ------------------------------------------------------------------------------------------------------------------------------------------------------
// Until 2026-11-02 the manifest was parsed and cast: its checksums were verified but its SHAPE was trusted. A manifest missing the columns of a table that no longer exists, or its fingerprint, made restore REPLACE THE DATA and only then throw
// (so the caller was told it had failed after it had succeeded); its `version` was never read; one damaged manifest made listSnapshots throw for EVERY snapshot; and a part's key could point outside the snapshot's own folder.
// THE RULE: check exactly what restore and listing USE, before the lock, the safety snapshot or any schema change, and tolerate everything else (unknown extra fields are fine), so a good older snapshot is never made unrestorable by a
// validator stricter than the data. A manifest that is not complete, or names another business or snapshot, is "incomplete" (no complete snapshot), exactly as before; only a manifest that claims to be complete and cannot be trusted is "unreadable".
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
export type ManifestCheck = { status: "ok"; manifest: Manifest } | { status: "missing" } | { status: "incomplete" } | { status: "unreadable"; reason: string };
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// Never throws: undefined, a string, a half-written object all come back as a status.
export function validateManifest(raw: unknown, business: string, name: string): ManifestCheck {
  const bad = (reason: string): ManifestCheck => ({ status: "unreadable", reason });
  if (!isObject(raw)) return bad("the manifest is not a JSON object");
  if (raw.complete !== true || raw.business !== business || raw.name !== name) return { status: "incomplete" };
  if (raw.version !== 1 && raw.version !== 2) return bad(`unsupported manifest version ${JSON.stringify(raw.version) ?? "(missing)"}`);
  const folder = keyOf(business, name, "");
  // a part must be read from THIS snapshot's own folder, never from another business's or another snapshot's
  const partProblem = (v: unknown, where: string): string | null => {
    if (!isObject(v)) return `${where} is not a part`;
    if (typeof v.key !== "string" || v.key === "") return `${where}.key is missing`;
    if (!v.key.startsWith(folder)) return `${where}.key is outside this snapshot's folder`;
    if (!isCount(v.bytes)) return `${where}.bytes is not a size`;
    if (typeof v.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(v.sha256)) return `${where}.sha256 is not a SHA-256 checksum`;
    return null;
  };
  if (!Array.isArray(raw.tables)) return bad("tables is not an array");
  const seen = new Set<string>();
  for (const [i, t] of (raw.tables as unknown[]).entries()) {
    const w = `tables[${i}]`;
    if (!isObject(t)) return bad(`${w} is not an object`);
    if (typeof t.name !== "string" || !IDENT.test(t.name)) return bad(`${w}.name is not a table name`);
    if (seen.has(t.name)) return bad(`duplicate table name ${t.name}`);
    seen.add(t.name);
    if (typeof t.sql !== "string" || t.sql.trim() === "") return bad(`${w}.sql is missing`);
    if (!Array.isArray(t.columns)) return bad(`${w}.columns is not an array`);
    for (const [j, c] of (t.columns as unknown[]).entries()) {
      if (!isObject(c)) return bad(`${w}.columns[${j}] is not a column`);
      if (typeof c.name !== "string" || !IDENT.test(c.name)) return bad(`${w}.columns[${j}].name is not a column name`);
      if (typeof c.type !== "string") return bad(`${w}.columns[${j}].type is missing`);
    }
    if (!isCount(t.rows)) return bad(`${w}.rows is not a row count`);
    const p = partProblem(t.part, `${w}.part`); if (p) return bad(p);
    if (t.more !== undefined) {
      if (!Array.isArray(t.more) || raw.version !== 2) return bad(`${w}.more is not a list of parts of a version 2 manifest`);
      for (const [j, m] of (t.more as unknown[]).entries()) { const q = partProblem(m, `${w}.more[${j}]`); if (q) return bad(q); }
    }
  }
  if (!Array.isArray(raw.sequences)) return bad("sequences is not an array");
  for (const [i, s] of (raw.sequences as unknown[]).entries()) if (!isObject(s) || typeof s.name !== "string" || !isNumber(s.seq)) return bad(`sequences[${i}] is not {name, seq}`);
  if (!isObject(raw.notes) || !isCount(raw.notes.count)) return bad("notes is missing or has no count");
  { const p = partProblem(raw.notes.part, "notes.part"); if (p) return bad(p); }
  if (!isObject(raw.files) || !isCount(raw.files.count)) return bad("files is missing or has no count");
  { const p = partProblem(raw.files.inventory, "files.inventory"); if (p) return bad(p); }
  if (raw.shared !== undefined) { if (!isObject(raw.shared) || !isCount(raw.shared.count)) return bad("shared has no count"); const p = partProblem(raw.shared.part, "shared.part"); if (p) return bad(p); }
  const f = raw.fingerprint;
  if (!isObject(f)) return bad("fingerprint is missing");
  if (!isObject(f.tables)) return bad("fingerprint.tables is missing");
  for (const [k, v] of Object.entries(f.tables)) if (!isObject(v) || !isNumber(v.count) || typeof v.hash !== "string") return bad(`fingerprint.tables.${k} has no count and hash`);
  if (!isObject(f.sequences) || Object.values(f.sequences).some((v) => !isNumber(v))) return bad("fingerprint.sequences is missing or malformed");
  for (const k of ["notes", "files"] as const) { const v = f[k]; if (!isObject(v) || !isNumber(v.count) || typeof v.hash !== "string") return bad(`fingerprint.${k} is missing or malformed`); }
  return { status: "ok", manifest: raw as unknown as Manifest };
}

export async function inspectManifest(env: Env, name: string): Promise<ManifestCheck> {
  if (!SNAPSHOT_NAME.test(name)) throw new Error("not a snapshot name");
  const business = businessOf(env);
  const object = await bucketOf(env).get(keyOf(business, name, "manifest.json"));
  if (!object) return { status: "missing" };
  let raw: unknown;
  try { raw = JSON.parse(await object.text()); } catch { return { status: "unreadable", reason: "the manifest is not valid JSON (truncated or damaged)" }; }
  return validateManifest(raw, business, name);
}

// Kept for its callers: the manifest of a complete, trustworthy snapshot, or null (no such snapshot, not complete, or not trustworthy; inspectManifest says which).
export async function readManifest(env: Env, name: string): Promise<Manifest | null> {
  const checked = await inspectManifest(env, name);
  return checked.status === "ok" ? checked.manifest : null;
}

// One snapshot whose manifest cannot be trusted is listed as unreadable, with the reason; it no longer makes the whole list throw (and so hides the good snapshots from the admin routes).
export async function listSnapshots(env: Env): Promise<{ name: string; complete: boolean; finishedAt: string | null; tables: number; rows: number; notes: number; files: number; unreadable?: string }[]> {
  const out = [];
  for (const name of await listSnapshotNames(env)) {
    const checked = await inspectManifest(env, name);
    const m = checked.status === "ok" ? checked.manifest : null;
    out.push({ name, complete: m !== null, ...(checked.status === "unreadable" ? { unreadable: checked.reason } : {}), finishedAt: m?.finishedAt ?? null, tables: m?.tables.length ?? 0, rows: m?.tables.reduce((n, t) => n + t.rows, 0) ?? 0, notes: m?.notes.count ?? 0, files: m?.files.count ?? 0 });
  }
  return out;
}

// Keep the newest KEEP_SNAPSHOTS; delete everything under the older ones (and only under this business's own folder).
export async function applyRetention(env: Env, keep: number = KEEP_SNAPSHOTS): Promise<string[]> {
  const bucket = bucketOf(env), business = businessOf(env);
  const old = (await listSnapshotNames(env)).slice(0, Math.max(0, (await listSnapshotNames(env)).length - keep));
  for (const name of old) {
    for (let cursor: string | undefined; ;) {
      const page = await bucket.list({ prefix: `${business}/${name}/`, ...(cursor ? { cursor } : {}) });
      if (page.objects.length) await bucket.delete(page.objects.map((o) => o.key));
      if (!page.truncated) break;
      cursor = (page as unknown as { cursor?: string }).cursor;
    }
  }
  return old;
}

// ---- restoring ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export interface RestoreReport {
  ok: boolean;
  snapshot: string;
  safetySnapshot: string | null;
  tablesRestored: number;
  rowsRestored: number;
  notesRestored: number;
  filesRestoredFromMirror: number;
  /** Sign-ins, links and the like that had gone from the shared register. */
  sharedRowsReturned: number;
  filesMissingEverywhere: string[];
  differences: string[];
}

async function setMeta(env: Env, key: string, value: string): Promise<void> {
  await env.OFFICE_DB.prepare("INSERT INTO object_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, value).run();
}

export async function restoreSnapshot(env: Env, name: string, confirm: string): Promise<RestoreReport> {
  const bucket = bucketOf(env), business = businessOf(env);
  if (confirm !== business) throw new Error(`to restore, confirm by sending this business's id (${business}) as "confirm"`);
  // The manifest is trusted, or the restore stops HERE: before the lock, the safety snapshot, any schema change or any data being replaced.
  const checked = await inspectManifest(env, name);
  if (checked.status === "unreadable") throw new Error(`the manifest of snapshot ${name} cannot be trusted (${checked.reason}); nothing was changed`);
  if (checked.status !== "ok") throw new Error("no complete snapshot of that name (a snapshot without its manifest never finished)");
  const manifest = checked.manifest;

  // 1. Everything the snapshot holds is read and CHECKSUMMED before anything is changed: a damaged snapshot must never be half-applied. What is KEPT is only each table's COMPRESSED bytes (small);
  // each table is also decompressed once here and the text dropped, so a part that will not decompress is found now, not half way through. Holding every table's decompressed text at once,
  // through the safety snapshot below and the apply, is what ran a Durable Object out of memory on 2026-10-28 (staging-co, 41,534 rows); tools/restore-memory.test.js pins it.
  const tableBytes = new Map<string, Uint8Array[]>();
  for (const t of manifest.tables) {
    const kept = [await getVerifiedBytes(bucket, t.part)];
    for (const p of t.more ?? []) kept.push(await getVerifiedBytes(bucket, p));
    for (const bytes of kept) await gunzip(bytes);
    tableBytes.set(t.name, kept);
  }
  const own = manifest.shared ? (await getPart(bucket, manifest.shared.part)).split("\n").filter(Boolean).map((l) => JSON.parse(l) as SharedRow) : [];
  const notesText = await getPart(bucket, manifest.notes.part);
  const inventory = JSON.parse(await getPart(bucket, manifest.files.inventory)) as { key: string; size: number }[];

  // 2. A safety snapshot of the current state, so the restore itself can be undone.
  const safety = await takeSnapshot(env, new Date(), "-pre-restore");

  // 3. The business is locked to admins while the data is replaced (business-object.ts refuses everything else with a 503).
  await setMeta(env, "restoring", "1");
  try {
    await ensureSchema(env, manifest.tables.map((t) => ({ name: t.name, sql: t.sql, columns: t.columns })));
    // The order tables can be emptied and filled in follows the schema's foreign keys (children first to empty, parents first to fill). It is worked out BEFORE anything changes: tables that point at each other in a circle
    // refuse the restore here, not half way through.
    const parentsFirst = await tablesParentsFirst(env, await listTables(env));
    const fillOrder = parentsFirst.filter((n) => manifest.tables.some((t) => t.name === n));
    // The business's data is replaced inside ONE transaction: if anything fails the database is exactly as it was. (The first real restore on production, 2026-10-14, emptied tables one statement at a time in alphabetical order
    // with no transaction, failed on a foreign key when it reached `customers` while `payments` still pointed at it, and left five tables, 423 rows, deleted.) Only the database is touched inside it; the notes and the files
    // live elsewhere and are handled after it commits.
    const rows = await atomically(env, async (tx) => {
      for (const table of [...parentsFirst].reverse()) await tx.OFFICE_DB.prepare(`DELETE FROM "${table}"`).run();
      let inserted = 0;
      for (const name of fillOrder) {
        // One table's text at a time, read a page of rows at a time. Nothing but the database is touched in here (no read from the bucket), and nothing outlives its table.
        const parts = tableBytes.get(name) ?? [];
        tableBytes.delete(name);
        for (const bytes of parts) for (const page of jsonLinePages(await gunzip(bytes), 200)) {
          for (const statement of await rowStatements(tx, name, page)) await statement.run();
          inserted += page.length;
        }
      }
      for (const s of manifest.sequences) {
        const done = await tx.OFFICE_DB.prepare("UPDATE sqlite_sequence SET seq = ? WHERE name = ?").bind(s.seq, s.name).run();   // EXACT, not the highest of the two: the old counters may be ahead of the snapshot's
        if (!done.meta.changes) await tx.OFFICE_DB.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)").bind(s.name, s.seq).run();
      }
      return inserted;
    });
    // notes: the business's notes are replaced by the snapshot's
    for (let cursor: string | null = null; ;) {
      const page = await readNotes(env, cursor);
      for (const e of page.entries) await env.CUSTOMER_NOTES.delete(e.key);
      cursor = page.cursor;
      if (!cursor) break;
    }
    const notes = notesText.split("\n").filter(Boolean).map((l) => JSON.parse(l) as { key: string; value: string });
    await writeNotes(env, notes);
    // files: nothing is deleted; any file the snapshot lists that is missing now is copied back from the mirror
    const present = new Set<string>();
    for (let cursor: string | null = null; ;) {
      const page = await listFiles(env, cursor);
      for (const o of page.objects) present.add(o.key);
      cursor = page.cursor;
      if (!cursor) break;
    }
    let fromMirror = 0;
    const missing: string[] = [];
    for (const f of inventory) {
      if (present.has(f.key)) continue;
      const mirror = await bucket.get(`${business}/files/${f.key}`);
      if (!mirror) { missing.push(f.key); continue; }
      await env.OFFICE_VAULT.put(f.key, await mirror.arrayBuffer(), { httpMetadata: { contentType: mirror.httpMetadata?.contentType ?? "application/octet-stream" } });
      fromMirror++;
    }
    const sharedBack = await returnSharedRows(env, business, own);
    // 4. Compare with what the snapshot recorded about itself.
    // (A restore deletes no file, so files ADDED since the snapshot are expected: the file comparison is left out and replaced by the explicit "missing from both" check above.)
    // Hashed over the SNAPSHOT'S columns (migration.ts fingerprint): a column a later migration added is not a difference; a changed value or a missing snapshot column still is.
    const snapshotColumns = Object.fromEntries(manifest.tables.map((t) => [t.name, t.columns.map((c) => c.name)]));
    const now = await fingerprint(env, snapshotColumns, "listed"), compare = () => compareFingerprints(manifest.fingerprint, now).filter((d) => !d.startsWith("files:"));
    let differences = compare();
    // The notes were written a moment ago. Cloudflare's notes store can go on showing what was there before for a minute or more, so a difference in the notes, and only that, is looked at again before it is believed.
    for (let i = 0; i < notesSettle.tries && differences.some((d) => d.startsWith("notes:")); i++) { await new Promise((r) => setTimeout(r, notesSettle.waitMs)); now.notes = await notesFingerprint(env); differences = compare(); }
    return { ok: differences.length === 0 && missing.length === 0, snapshot: name, safetySnapshot: safety.name, tablesRestored: manifest.tables.length, rowsRestored: rows, notesRestored: notes.length, filesRestoredFromMirror: fromMirror, sharedRowsReturned: sharedBack, filesMissingEverywhere: missing, differences };
  } finally {
    await setMeta(env, "restoring", "0");
  }
}

/** How long a restore waits for the notes store to show what was just written: found 2027-01-02 on a real restore ("notes: 1 in the source, 0 in the target", 70 seconds after the same note had been deleted). */
export const notesSettle = { waitMs: 15_000, tries: 8 };

// What the daily job last did, kept in the object so it can be asked (and so an alert can tell a quiet failure from a healthy night).
export interface BackupMeta {
  lastSuccessAt: string | null;
  lastAttemptOk: boolean | null;
  lastError: string | null;
}
export async function readBackupMeta(env: Env): Promise<BackupMeta> {
  const get = async (key: string): Promise<string | null> => (await env.OFFICE_DB.prepare("SELECT value FROM object_meta WHERE key = ?").bind(key).first<{ value: string }>())?.value ?? null;
  const ok = await get("last_backup_ok");
  return { lastSuccessAt: (await get("last_backup_success_at")) || null, lastAttemptOk: ok === null ? null : ok === "1", lastError: (await get("last_backup_error")) || null };
}
export async function recordBackupResult(env: Env, error: string | null): Promise<void> {
  await setMeta(env, "last_backup_ok", error === null ? "1" : "0");
  await setMeta(env, "last_backup_error", error ?? "");
  if (error === null) await setMeta(env, "last_backup_success_at", new Date().toISOString());
}
export async function unlockBusiness(env: Env): Promise<void> {
  await setMeta(env, "restoring", "0");
}
