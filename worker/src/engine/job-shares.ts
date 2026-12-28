// ONE BILL OVER SEVERAL JOBS (docs/decisions/papers.md, section 9). A document tied to one job is a link (eng_job_link, at most one a document). A bill or slip whose lines are for different jobs is instead SHARED: one event, job.shared, says how
// much of it each job carries, worked out from the lines a person gave to each. Everything that adds up a job's money reads both through jobDocuments, so a share counts once and the whole bill never does.
import type { Env } from "../types";
import { documentTotals } from "./ledger";
import { eventsAbout, oneOfMany } from "./once";

const many = async <T>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> => ((await env.OFFICE_DB.prepare(sql).bind(...binds).all<T>()).results ?? []);

export interface JobShare { jobId: number; grossMinor: number; netMinor: number }
export interface JobDocument { document_id: number; kind: string; number: number | null; share: { grossMinor: number; netMinor: number } | null }

/** Every document of a job, the links first; [share] is its part of a document it shares, null when all of it is this job's. */
export async function jobDocuments(env: Env, jobId: number): Promise<readonly JobDocument[]> {
  type Linked = { job_id: number; document_id: number; kind: string; number: number | null }; type Shared = Linked & { gross: number; net: number };
  const read = async (only: boolean): Promise<Map<number, JobDocument[]>> => {
    const out = new Map<number, JobDocument[]>(), b = only ? [jobId] : [], add = (job: number, d: JobDocument) => { const l = out.get(job); if (l) l.push(d); else out.set(job, [d]); };
    for (const d of await many<Linked>(env, `SELECT l.job_id, l.document_id, d.kind, n.number FROM eng_job_link l JOIN eng_document d ON d.id = l.document_id LEFT JOIN eng_document_number n ON n.document_id = d.id${only ? " WHERE l.job_id = ?" : ""} ORDER BY l.id`, ...b)) add(d.job_id, { document_id: d.document_id, kind: d.kind, number: d.number, share: null });
    for (const d of await many<Shared>(env, `SELECT json_extract(s.value, '$.jobId') AS job_id, d.id AS document_id, d.kind, n.number, json_extract(s.value, '$.grossMinor') AS gross, json_extract(s.value, '$.netMinor') AS net FROM eng_event e, json_each(e.payload_json, '$.shares') s JOIN eng_document d ON d.id = json_extract(e.payload_json, '$.documentId') LEFT JOIN eng_document_number n ON n.document_id = d.id WHERE e.type = 'job.shared'${only ? " AND json_extract(s.value, '$.jobId') = ?" : ""} ORDER BY e.id`, ...b)) add(d.job_id, { document_id: d.document_id, kind: d.kind, number: d.number, share: { grossMinor: Number(d.gross), netMinor: Number(d.net) } });
    return out;
  };
  return oneOfMany<readonly JobDocument[]>(env, "job documents", jobId, async () => (await read(true)).get(jobId) ?? [], () => read(false), []);
}
export async function sharesOf(env: Env, documentId: number): Promise<JobShare[]> {
  const e = (await eventsAbout(env, "job.shared", "documentId", documentId))[0];
  return e ? (JSON.parse(e.payload_json) as { shares: JobShare[] }).shares : [];
}
/** The integrity check: a shared document and its jobs exist, it is shared once and not linked as well, and the jobs together never carry more than all of it. */
export async function verifyShares(env: Env, jobs: ReadonlySet<number>, report: (code: string, detail: string) => void): Promise<void> {
  const seen = new Set((await many<{ document_id: number }>(env, "SELECT document_id FROM eng_job_link")).map((l) => Number(l.document_id)));
  for (const e of await many<{ id: number; payload_json: string }>(env, "SELECT id, payload_json FROM eng_event WHERE type = 'job.shared' ORDER BY id")) {
    const p = JSON.parse(e.payload_json) as { documentId: number; shares: JobShare[] };
    if (p.shares.some((s) => !jobs.has(s.jobId))) report("job_inconsistent", `event ${e.id} (job.shared) names a job that does not exist`);
    if (seen.has(p.documentId)) report("job_inconsistent", `document ${p.documentId} is tied to a job more than once`);
    seen.add(p.documentId);
    if (!(await many(env, "SELECT 1 AS x FROM eng_document WHERE id = ?", p.documentId)).length) { report("job_inconsistent", `event ${e.id} (job.shared) names a document that does not exist`); continue; }
    const all = await documentTotals(env, p.documentId), sum = (k: "grossMinor" | "netMinor") => p.shares.reduce((n, s) => n + s[k], 0);
    if (sum("grossMinor") > all.grossMinor || sum("netMinor") > all.netMinor) report("job_inconsistent", `the jobs that share document ${p.documentId} carry more than all of it`);
  }
}
