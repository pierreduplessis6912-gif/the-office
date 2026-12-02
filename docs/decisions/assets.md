> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# Assets and maintenance (2026-12-02, block 4 of docs/BLOCKS.md, third piece)

**Status:** BUILT and tested in CI (`tools/engine-assets.test.js`, 27 checks, five deliberate breakages caught). Not yet run on staging, no app screen.

## Why
`docs/CAPABILITY_MAP.md` listed "Assets and maintenance" as walked but not built. A van overdue for its service, or a saw nobody has serviced, was remembered by the owner, not recorded.

## What was decided (architect's call)
1. **An asset is a fact.** One `asset.registered` event plus one `eng_asset` row (migration 0016): name, kind (vehicle, machine, tool, other), identifier (registration or serial number), how often it is serviced, and the day it was got.
2. **Servicing and retirement are events.** `asset.serviced` records a service on a real date (not before the day it was got, and later than the last one); `asset.retired` closes it with a reason. A retired asset changes no more.
3. **Due dates are derived, never stored.** Next service is the last service (or the day it was got) plus the interval. Overdue means past that date; "due soon" means within seven days. No interval means nothing is scheduled.
4. **It is seen without being asked for.** Due-soon and overdue active assets are items in Needs attention (kind `asset_service_due`).
5. **Cost is not here.** Buying an asset is an ordinary expense or supplier bill; depreciation is not attempted. An asset is in no figure of the books.
6. Writes are held (`asset.register`, `asset.service`, `asset.retire`, job permission); reading (`assets.find`, `GET /engine/assets`) needs job-read.

## Not in this slice
- A sentence to record a service ("serviced the Hilux today"): needs an asset-by-name slot in `speech.ts`. Registering and asking are spoken.
- Mileage or hours-based servicing, who holds an asset, depreciation, an app screen.
