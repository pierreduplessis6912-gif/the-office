// The read behind the finished work in the app: how the sign-off stands, which paper it goes with, the photos, and words for a post (sign-off.ts has the rules). Apart from them, so that neither file needs the other to begin.
import { businessProfile } from "./business";
import type { ReadCapability } from "./capabilities";
import { photosOfJob } from "./job-photos";
import { jobOrThrow } from "./jobs";
import { isEffective } from "./ledger";
import { partyProfile } from "./parties";
import { many, postWords, shortWords, signOffOf, whatToShow } from "./sign-off";

const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
export const jobSignOff: ReadCapability<{ jobId: number }> = {
  id: "job.signoff", label: "What the customer said of finished work", permissions: ["job.read"],
  validate(v) { const p = (v ?? {}) as Record<string, unknown>; return whole(p.jobId) && Object.keys(p).length === 1 ? { ok: true, value: { jobId: p.jobId } } : { ok: false, reason: "jobId must be a record number" }; },
  async run(env, _viewer, v) {
    const j = await jobOrThrow(env, v.jobId), all = await photosOfJob(env, j.id), who = (await partyProfile(env, j.partyId))?.name ?? "", profile = await businessProfile(env), what = whatToShow(j.description, who), days = j.scheduledOn && j.endsOn ? Math.round((Date.parse(j.endsOn) - Date.parse(j.scheduledOn)) / 86_400_000) + 1 : j.scheduledOn ? 1 : 0;
    const papers = await many<{ id: number; kind: string }>(env, "SELECT d.id, d.kind FROM eng_job_link l JOIN eng_document d ON d.id = l.document_id WHERE l.job_id = ? AND d.kind IN ('invoice', 'quotation') ORDER BY (d.kind = 'invoice') DESC, d.id DESC", j.id); let send: number | null = null; for (const d of papers) if (send === null && await isEffective(env, "document", d.id)) send = d.id;
    return { measure: "job_signoff", jobId: j.id, done: j.completed && !j.cancelled, customer: who, sendWith: send, ...(await signOffOf(env, j.id)), reviewLink: profile.reviewLink ?? null, business: profile.tradingName ?? profile.legalName ?? "", before: all.filter((p) => p.of === "before").map((p) => p.photoId), after: all.filter((p) => p.of === "after").map((p) => p.photoId), words: postWords(what, days > 6 ? 0 : days), shorts: shortWords(what, days > 6 ? 0 : days), derivedBy: "sign-off.signOffOf" };
  },
};
