> **Status:** real. **Verified:** 2026-12-29. **Owns:** worker/src/engine/map-pin.ts, worker/src/engine/job-place.ts, worker/src/engine/place-speech.ts, app/lib/core/ui/where.dart, app/lib/data/where_choice.dart.

# An address is a place on the map

Pierre, 2026-12-29, 20:24: "in jobs there is a box for where when assigning a fitter. The where refers to the actual site or customers address, can we link that to a map, the same with wherever we have addresses".

## What it does

- **An address is a button.** On a job's page, in the list of jobs, and on a customer's or supplier's page, a tap opens the phone's own map there.
- **A job with no address of its own is at its customer's.** The page says so. When the job gets its own address, that one counts, and the customer's spot is never put on it.
- **"Where" takes a location somebody sent.** A Google Maps link, the location WhatsApp shares, or the two numbers, pasted into the box, becomes the exact spot; the words that stood beside it stay. "I'm there now" uses the phone's own position, asked for once and never in the background. "See it on the map" checks it before it is sent. The same box is on the page after a yes, on Make a job, on Change customer or supplier, and behind "Change where it is" on a job.
- **The exact spot goes before the words** whenever there is one: maps often stop close by for a farm or a new estate.

## What is kept

- `mapPin` ("latitude,longitude", at least four decimals, about ten metres) on a job and on a customer's or supplier's details. A location too rough to find a door by is refused.
- `job.place` says where a job is after it was made. It could not be changed before. It is held and approved like any change (event `job.placed`, the latest stands).
- **A new address takes the old spot off**, for a job and for a customer, unless a spot comes with it. The old spot is not at the new address.
- Whoever may plan jobs or change customers may have a pasted location read (`/engine/business/place`); it was the owner's alone.

## By voice

- "Take me to Mrs Naidoo", "where is Ward's job?", "take me to my next job", or "where is this?" on a job's page: the sentence, and one tap to the map (`place.find`). The map never opens by itself. Work at several places is told as several, never guessed.
- "Ward's lounge is at 12 Palm Road, Ballito" makes a card (`job.place`). Every word of the address must have been said by the person, or it asks.

## Not done, not proven

- No real phone has opened the map from here. The real model read the sentences in run 52615675998 (`stock-line.md`).
- Service cases keep an address in words, without an exact spot.
- No route over several jobs in a day, no travel time, no map inside The Office. No distance is worked out.
