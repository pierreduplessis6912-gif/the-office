> **Status:** real. **Verified:** 2026-12-30. **Owns:** worker/src/engine/job-photos.ts, app/lib/core/ui/job_photos.dart, app/lib/data/job_photos.dart.

# Photos on a job: before, during and after

Pierre, 2026-12-30, 10:13: "There is nowhere to take before, during and after fotos on a job".

- On the job's page, above the money: Before, During and After, each with how many there are, its own camera button, and "Choose one" from the phone. It opens where the last photo stopped.
- A photo is kept with the job as soon as it is taken (`job.photo_added`). It changes no figure, so there is no approval; who and when are kept. It opens full size and can be taken off, after asking (`job.photo_removed`; the file itself stays kept).
- Whoever may see jobs may see its photos, and no other kept photo with them. At most 60 for a job; none can be added to a cancelled one.
- They are the business's own. Nothing here shows them to a customer or anywhere else. Showing finished work needs the owner's consent and is asked elsewhere (`quote-page.md`); the customer's sign-off of finished work is a separate project (marketing) and none of this touches it.

Not done, not proven: several photos chosen at once; keeping a photo while there is no signal; asking for "after" photos when the work is marked done; by voice; fitters on their own phones (Jobs opens for the owner only until its gate rules are decided). Not tried on a real phone.

Staged: `live-apk`, run 52729133822, commit `f692b6d`, 2026-12-30, passed.
