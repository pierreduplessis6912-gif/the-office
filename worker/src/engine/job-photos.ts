// PHOTOS OF A JOB, BEFORE, DURING AND AFTER (docs/decisions/job-photos.md). Pierre, 2026-12-30: "There is nowhere to take before, during and after fotos on a job". A photo is kept with the job and changes no figure, so adding one is the member's own act, recorded at once with who and when; taking one off is recorded too.
// They are the business's own: nothing here shows them to a customer. Whether finished work is shown to others is asked elsewhere, with the owner's consent (quote-photos.ts).
import type { Env } from "../types";
import { requirePhotos } from "./deliveries";
import { EngineError } from "./errors";
import { jobOrThrow } from "./jobs";
import { eventsAbout, once } from "./once";

export const WHEN: Record<string, string> = { before: "Before", during: "During", after: "After" };
export const MOST = 60;
export interface JobPhotoAct { jobId: number; photoId: number; of?: string; remove?: true }
export interface JobPhoto { photoId: number; of: string; on: string; by: string | null }
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
export function checkJobPhoto(v: unknown): { ok: true; value: JobPhotoAct } | { ok: false; reason: string } {
  const no = { ok: false as const, reason: "Say which job the photo is for, and whether it is before, during or after the work." };
  if (typeof v !== "object" || v === null || Array.isArray(v)) return no; const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => !["jobId", "photoId", "of", "remove"].includes(k)) || !whole(o.jobId) || !whole(o.photoId)) return no;
  if (o.remove === true && o.of === undefined) return { ok: true, value: { jobId: o.jobId, photoId: o.photoId, remove: true } };
  return o.remove === undefined && typeof o.of === "string" && Object.hasOwn(WHEN, o.of) ? { ok: true, value: { jobId: o.jobId, photoId: o.photoId, of: o.of } } : no;
}
/** The photos of a job as they stand, oldest first. Read once for all jobs, because a list of jobs asks for each. */
export async function photosOfJob(env: Env, jobId: number): Promise<JobPhoto[]> {
  const all = await once(env, "photos of jobs", async () => {
    const jobs = new Map<number, Map<number, JobPhoto>>();
    for (const r of (await env.OFFICE_DB.prepare("SELECT type, occurred_at, actor_email, payload_json FROM eng_event WHERE type IN ('job.photo_added', 'job.photo_removed') ORDER BY id").all<{ type: string; occurred_at: string; actor_email: string | null; payload_json: string }>()).results ?? []) {
      const p = JSON.parse(r.payload_json) as { jobId: number; photoId: number; of: string }, mine = jobs.get(p.jobId) ?? new Map<number, JobPhoto>(); jobs.set(p.jobId, mine);
      if (r.type === "job.photo_removed") mine.delete(p.photoId); else mine.set(p.photoId, { photoId: p.photoId, of: p.of, on: r.occurred_at.slice(0, 10), by: r.actor_email });
    }
    return new Map([...jobs].map(([id, m]) => [id, [...m.values()]]));
  });
  return all.get(jobId) ?? [];
}
export async function planJobPhoto(env: Env, v: JobPhotoAct): Promise<void> {
  const j = await jobOrThrow(env, v.jobId), mine = await photosOfJob(env, v.jobId), had = mine.some((p) => p.photoId === v.photoId);
  if (v.remove) { if (!had) throw new EngineError("not_found", "That photo is not kept with this job."); return; }
  if (j.cancelled) throw new EngineError("invalid_state", "That job is cancelled."); if (had) throw new EngineError("invalid_state", "That photo is kept with this job already."); if (mine.length >= MOST) throw new EngineError("invalid_state", `There are ${MOST} photos with this job already, which is as many as can be kept.`);
  await requirePhotos(env, [v.photoId]);
}
/** Whether a kept photo belongs to a job (or came with what its customer said is not right), so that whoever may see jobs may see it. */
export const isJobPhoto = async (env: Env, photoId: number): Promise<boolean> => (await eventsAbout(env, "job.photo_added", "photoId", photoId)).length > 0 || (await eventsAbout(env, "job.signoff_problem", "photoId", photoId)).length > 0;
